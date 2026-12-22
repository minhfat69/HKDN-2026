const { Review, User } = require('../models');
const { Op } = require('sequelize');

// Che số điện thoại khách hàng để bảo mật thông tin (VD: 0912345678 -> 09xx678)
function maskPhoneNumber(raw) {
    if (raw === null || raw === undefined) return raw;
    return String(raw).replace(/(?:\+84|0)\d{6,10}/g, (match) => {
        const normalized = match.startsWith('+84') ? `0${match.slice(3)}` : match;
        if (normalized.length < 6) return match;
        return `${normalized.slice(0, 2)}xx${normalized.slice(-3)}`;
    });
}

exports.getAllReviews = async (req, res, next) => {
    try {
        const { page = 1, limit = 10, date, includeHidden } = req.query;
        const offset = (page - 1) * limit;
        const callerRole = String(req.user?.role || '').toUpperCase();
        const isInternalStaff = ['ADMIN', 'STAFF', 'HOST'].includes(callerRole);

        const whereClause = {};
        if (!(isInternalStaff && includeHidden === 'true')) {
            whereClause[Op.or] = [
                { status: 'VISIBLE' },
                { status: null }
            ];
        }
        if (date) {
            const startDate = new Date(date);
            startDate.setHours(0, 0, 0, 0);

            const endDate = new Date(date);
            endDate.setHours(23, 59, 59, 999);

            whereClause.created_at = {
                [Op.between]: [startDate, endDate]
            };
        }

        const { count, rows } = await Review.findAndCountAll({
            where: whereClause,
            include: [{
                model: User,
                as: 'user',
                attributes: ['fullName', 'phone']
            }],
            limit: parseInt(limit),
            offset: parseInt(offset),
            order: [['created_at', 'DESC']]
        });

        const safeReviews = rows.map(row => {
            const plain = typeof row.get === 'function' ? row.get({ plain: true }) : { ...row };
            if (!isInternalStaff) {
                if (plain.phone) plain.phone = maskPhoneNumber(plain.phone);
                if (plain.user) {
                    plain.user = {
                        ...plain.user,
                        fullName: plain.user.fullName ? maskPhoneNumber(plain.user.fullName) : plain.user.fullName,
                        phone: plain.user.phone ? maskPhoneNumber(plain.user.phone) : plain.user.phone
                    };
                }
            }
            return plain;
        });

        res.json({
            totalItems: count,
            totalPages: Math.ceil(count / limit),
            currentPage: parseInt(page),
            reviews: safeReviews
        });
    } catch (error) {
        next(error);
    }
};

// Bộ đếm giới hạn tần suất gửi đánh giá chống spam (theo IP / userId)
const reviewRateLimitMap = new Map();
const REVIEW_WINDOW_MS = 60 * 1000; // 1 phút
const REVIEW_MAX_PER_WINDOW = 5;

exports.createReview = async (req, res, next) => {
    try {
        const { user_id, phone, dish_name, content, rating } = req.body;

        // 1. Kiểm tra số sao hợp lệ (1-5)
        const numRating = Number(rating);
        if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
            return res.status(400).json({ message: "Số sao đánh giá không hợp lệ (phải là số nguyên từ 1 đến 5)!" });
        }

        // 2. Bắt buộc nhập nội dung đánh giá (không được để trống / chỉ có khoảng trắng)
        const cleanContent = String(content || '').trim();
        if (!cleanContent || cleanContent.length < 2) {
            return res.status(400).json({ message: "Nội dung đánh giá không được để trống (tối thiểu 2 ký tự)!" });
        }

        // 3. Kiểm tra SĐT nếu có gửi kèm
        const cleanPhone = phone ? String(phone).trim().replace(/[\s.-]/g, '') : null;
        if (cleanPhone && !/^(0|\+84)[0-9]{8,10}$/.test(cleanPhone)) {
            return res.status(400).json({ message: "Số điện thoại đính kèm đánh giá không hợp lệ!" });
        }

        // 4. Giới hạn tần suất gửi đánh giá (Rate limiting chống spam)
        const rateKey = `${req.ip || 'unknown'}:${req.user?.id || cleanPhone || 'guest'}`;
        const now = Date.now();
        const history = (reviewRateLimitMap.get(rateKey) || []).filter(ts => now - ts < REVIEW_WINDOW_MS);
        if (history.length >= REVIEW_MAX_PER_WINDOW) {
            return res.status(429).json({
                message: "Bạn đang gửi đánh giá quá nhanh! Vui lòng đợi 1 phút trước khi gửi tiếp."
            });
        }
        history.push(now);
        reviewRateLimitMap.set(rateKey, history);

        const resolvedUserId = req.user?.id || user_id || null;
        const cleanDishName = dish_name ? String(dish_name).trim() : null;

        const newReview = await Review.create({
            user_id: resolvedUserId,
            phone: cleanPhone,
            dish_name: cleanDishName,
            content: cleanContent,
            rating: numRating,
            status: 'VISIBLE'
        });

        res.status(201).json({
            message: "Cảm ơn bạn đã gửi đánh giá!",
            review: newReview
        });
    } catch (error) {
        next(error);
    }
};

exports.replyReview = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { reply } = req.body;
        const review = await Review.findByPk(id);

        if (!review) {
            return res.status(404).json({ message: "Không tìm thấy đánh giá" });
        }

        await review.update({
            reply: reply ? String(reply).trim() : null,
            replied_at: reply ? new Date() : null
        });

        res.json({
            message: "Đã gửi phản hồi của nhà hàng thành công!",
            review
        });
    } catch (error) {
        next(error);
    }
};

exports.updateReviewStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const review = await Review.findByPk(id);

        if (!review) {
            return res.status(404).json({ message: "Không tìm thấy đánh giá" });
        }

        const nextStatus = String(status || '').toUpperCase() === 'HIDDEN' ? 'HIDDEN' : 'VISIBLE';
        await review.update({ status: nextStatus });

        res.json({
            message: nextStatus === 'HIDDEN' ? "Đã ẩn đánh giá khỏi trang khách hàng" : "Đã hiển thị lại đánh giá",
            review
        });
    } catch (error) {
        next(error);
    }
};

exports.deleteReview = async (req, res, next) => {
    try {
        const { id } = req.params;
        const review = await Review.findByPk(id);

        if (!review) {
            return res.status(404).json({ message: "Không tìm thấy đánh giá" });
        }

        await review.destroy();
        res.json({ message: "Đã xóa đánh giá thành công" });
    } catch (error) {
        next(error);
    }
};
