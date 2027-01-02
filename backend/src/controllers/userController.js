const { User } = require('../models');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');

const ALLOWED_ROLES = ['CUSTOMER', 'HOST', 'STAFF', 'KITCHEN', 'ADMIN'];
const ALLOWED_STATUSES = ['ACTIVE', 'BLOCKED'];
const PHONE_REGEX = /^(?:\+84|0)[0-9]{8,10}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getAllUsers = async (req, res) => {
    try {
        const { search, role, status } = req.query;
        let where = {};

        if (search) {
            where = {
                [Op.or]: [
                    { fullName: { [Op.like]: `%${search}%` } },
                    { username: { [Op.like]: `%${search}%` } },
                    { email: { [Op.like]: `%${search}%` } },
                    { phone: { [Op.like]: `%${search}%` } }
                ]
            };
        }

        if (role) where.role = role;
        if (status) where.status = status;

        const users = await User.findAll({
            where,
            attributes: { exclude: ['password'] },
            order: [['id', 'DESC']]
        });
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: "Lỗi server", error: error.message });
    }
};

const getUserById = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ message: "Mã người dùng không hợp lệ" });
        }

        const user = await User.findByPk(id, {
            attributes: { exclude: ['password'] }
        });

        if (!user) {
            return res.status(404).json({ message: "Không tìm thấy người dùng" });
        }

        res.json(user);
    } catch (error) {
        res.status(500).json({ message: "Lỗi server", error: error.message });
    }
};

const getUserProfile = async (req, res) => {
    try {
        const userId = req.user.id;
        const user = await User.findByPk(userId, {
            attributes: { exclude: ['password'] }
        });

        if (!user) {
            return res.status(404).json({ message: "Không tìm thấy người dùng" });
        }

        res.json(user);
    } catch (error) {
        res.status(500).json({ message: "Lỗi server", error: error.message });
    }
};

const updateProfile = async (req, res) => {
    try {
        const userId = req.user.id;
        const { fullName, email, phone, avatar } = req.body;
        const user = await User.findByPk(userId);

        if (!user) {
            return res.status(404).json({ message: "Không tìm thấy người dùng" });
        }

        const updatePayload = {};
        if (fullName !== undefined) {
            const cleanName = String(fullName).trim();
            if (cleanName.length < 2 || cleanName.length > 100) {
                return res.status(400).json({ message: "Họ tên phải từ 2–100 ký tự" });
            }
            updatePayload.fullName = cleanName;
        }
        if (email !== undefined && String(email).trim() !== '') {
            const cleanEmail = String(email).trim();
            if (!EMAIL_REGEX.test(cleanEmail)) {
                return res.status(400).json({ message: "Địa chỉ email không hợp lệ" });
            }
            updatePayload.email = cleanEmail;
        }
        if (phone !== undefined && String(phone).trim() !== '') {
            const cleanPhone = String(phone).trim();
            if (!PHONE_REGEX.test(cleanPhone)) {
                return res.status(400).json({ message: "Số điện thoại không hợp lệ" });
            }
            updatePayload.phone = cleanPhone;
        }
        if (avatar !== undefined) updatePayload.avatar = avatar;

        await user.update(updatePayload);

        const safeUser = await User.findByPk(userId, {
            attributes: { exclude: ['password'] }
        });

        res.json({ message: "Cập nhật hồ sơ thành công", user: safeUser || user });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError' || error.name === 'SequelizeValidationError') {
            return res.status(400).json({ message: error.errors?.[0]?.message || "Email hoặc số điện thoại đã được sử dụng" });
        }
        res.status(500).json({ message: "Lỗi server", error: error.message });
    }
};

const createUser = async (req, res) => {
    try {
        const fullName = String(req.body?.fullName || '').trim();
        const username = String(req.body?.username || '').trim();
        const phone = String(req.body?.phone || '').trim();
        const emailRaw = req.body?.email !== undefined && req.body?.email !== null ? String(req.body.email).trim() : '';
        const email = emailRaw || null;
        const password = String(req.body?.password || '');
        const role = String(req.body?.role || 'CUSTOMER').trim().toUpperCase();

        if (!fullName || !username || !phone || !password) {
            return res.status(400).json({ message: "Vui lòng nhập đầy đủ họ tên, tên đăng nhập, số điện thoại và mật khẩu" });
        }
        if (fullName.length < 2 || fullName.length > 100) {
            return res.status(400).json({ message: "Họ tên phải từ 2–100 ký tự" });
        }
        if (username.length < 3 || username.length > 40 || /\s/.test(username)) {
            return res.status(400).json({ message: "Tên đăng nhập phải từ 3–40 ký tự và không chứa khoảng trắng" });
        }
        if (!PHONE_REGEX.test(phone)) {
            return res.status(400).json({ message: "Số điện thoại không hợp lệ" });
        }
        if (email && !EMAIL_REGEX.test(email)) {
            return res.status(400).json({ message: "Địa chỉ email không hợp lệ" });
        }
        if (password.length < 6) {
            return res.status(400).json({ message: "Mật khẩu phải có ít nhất 6 ký tự" });
        }
        if (!ALLOWED_ROLES.includes(role)) {
            return res.status(400).json({ message: `Vai trò không hợp lệ. Chỉ chấp nhận: ${ALLOWED_ROLES.join(', ')}` });
        }

        const orConditions = [{ username }, { phone }];
        if (email) orConditions.push({ email });

        const userExists = await User.findOne({
            where: { [Op.or]: orConditions }
        });

        if (userExists) {
            return res.status(400).json({ message: "Tài khoản, email hoặc số điện thoại đã tồn tại" });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const newUser = await User.create({
            fullName,
            email,
            phone,
            username,
            password: hashedPassword,
            role
        });

        res.status(201).json({
            message: "Tạo người dùng thành công",
            user: {
                id: newUser.id,
                fullName: newUser.fullName,
                username: newUser.username,
                role: newUser.role
            }
        });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError' || error.name === 'SequelizeValidationError') {
            return res.status(400).json({ message: error.errors?.[0]?.message || "Dữ liệu tài khoản không hợp lệ" });
        }
        res.status(500).json({ message: "Lỗi server", error: error.message });
    }
};

const updateUser = async (req, res) => {
    try {
        const targetUserId = Number(req.params.id);
        if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
            return res.status(400).json({ message: "Mã người dùng không hợp lệ" });
        }
        const currentUserId = req.user ? req.user.id : null;
        const currentUserRole = req.user ? String(req.user.role).toUpperCase() : 'STAFF';

        const user = await User.findByPk(targetUserId);

        if (!user) {
            return res.status(404).json({ message: "Không tìm thấy người dùng" });
        }

        // BUG-USR-02 Defense: Prevent admin from blocking self
        const requestedStatus = req.body.status !== undefined ? String(req.body.status).toUpperCase() : undefined;
        if (currentUserId && currentUserId === targetUserId && (requestedStatus === 'INACTIVE' || requestedStatus === 'BLOCKED')) {
            return res.status(400).json({ message: "Bạn không thể tự khóa tài khoản của chính mình" });
        }

        if (currentUserRole === 'ADMIN') {
            if (requestedStatus !== undefined && !ALLOWED_STATUSES.includes(requestedStatus)) {
                return res.status(400).json({ message: `Trạng thái tài khoản không hợp lệ. Chỉ chấp nhận: ${ALLOWED_STATUSES.join(', ')}` });
            }

            if (req.body.role !== undefined) {
                const reqRole = String(req.body.role).toUpperCase();
                if (!ALLOWED_ROLES.includes(reqRole)) {
                    return res.status(400).json({ message: `Vai trò không hợp lệ. Chỉ chấp nhận: ${ALLOWED_ROLES.join(', ')}` });
                }
            }

            if (req.body.email !== undefined && String(req.body.email || '').trim() !== '' && !EMAIL_REGEX.test(String(req.body.email).trim())) {
                return res.status(400).json({ message: "Địa chỉ email không hợp lệ" });
            }
        }
        if (req.body.phone !== undefined && String(req.body.phone || '').trim() !== '' && !PHONE_REGEX.test(String(req.body.phone).trim())) {
            return res.status(400).json({ message: "Số điện thoại không hợp lệ" });
        }

        // Chặn lỗi tràn số nguyên 32-bit (2.147.483.647) khi chỉnh sửa điểm thưởng
        const MAX_SAFE_POINTS = 100000000;
        if (req.body.points !== undefined && req.body.points !== '') {
            const parsedPts = Number(req.body.points);
            if (!Number.isFinite(parsedPts) || !Number.isInteger(parsedPts) || parsedPts < 0 || parsedPts > MAX_SAFE_POINTS) {
                return res.status(400).json({
                    message: `Điểm thưởng không hợp lệ! Vui lòng nhập số nguyên từ 0 đến ${MAX_SAFE_POINTS.toLocaleString('vi-VN')} điểm.`
                });
            }
        }

        // BUG-USR-01 Defense: DTO Sanitization & Mass Assignment Prevention
        const updateData = {};
        const effectiveRole = currentUserRole === 'ADMIN'
            ? String(req.body.role || user.role || 'CUSTOMER').toUpperCase()
            : String(user.role || 'CUSTOMER').toUpperCase();

        if (currentUserRole === 'ADMIN') {
            if (req.body.fullName !== undefined) {
                const cleanName = String(req.body.fullName).trim();
                if (!cleanName || cleanName.length < 2) {
                    return res.status(400).json({ message: "Họ tên phải có ít nhất 2 ký tự" });
                }
                updateData.fullName = cleanName;
            }
            if (req.body.email !== undefined) updateData.email = String(req.body.email || '').trim() || null;
            if (req.body.phone !== undefined) updateData.phone = String(req.body.phone).trim();
            if (req.body.username !== undefined) updateData.username = String(req.body.username).trim();
            if (req.body.avatar !== undefined) updateData.avatar = req.body.avatar;
            if (req.body.role !== undefined) updateData.role = String(req.body.role).toUpperCase();
            if (requestedStatus !== undefined) updateData.status = requestedStatus;
            if (req.body.pinCode !== undefined) updateData.pinCode = req.body.pinCode;
            // Chỉ lưu điểm thưởng & hạng thẻ cho vai trò CUSTOMER
            if (effectiveRole === 'CUSTOMER') {
                if (req.body.points !== undefined && req.body.points !== '') updateData.points = Number(req.body.points);
                if (req.body.tier !== undefined && req.body.tier !== '') updateData.tier = req.body.tier;
            }
            // Chỉ đổi mật khẩu khi Admin chủ động nhập mật khẩu mới; bỏ trống thì giữ nguyên mật khẩu cũ
            if (req.body.password !== undefined && String(req.body.password).trim() !== '') {
                const newPw = String(req.body.password).trim();
                if (newPw.length < 6) {
                    return res.status(400).json({ message: "Mật khẩu mới phải có ít nhất 6 ký tự" });
                }
                const salt = await bcrypt.genSalt(10);
                updateData.password = await bcrypt.hash(newPw, salt);
            }
        } else {
            // Non-admin roles (e.g. STAFF) can ONLY update points, fullName, phone, avatar
            if (effectiveRole === 'CUSTOMER' && req.body.points !== undefined && req.body.points !== '') {
                updateData.points = Number(req.body.points);
            }
            if (req.body.fullName !== undefined) updateData.fullName = String(req.body.fullName).trim();
            if (req.body.phone !== undefined) updateData.phone = String(req.body.phone).trim();
            if (req.body.avatar !== undefined) updateData.avatar = req.body.avatar;
        }

        // Tự động xét thăng hạng nếu điểm được cập nhật đạt ngưỡng hạng cao hơn (không bao giờ tuột hạng)
        if (effectiveRole === 'CUSTOMER' && updateData.points !== undefined && !req.body.tier) {
            const { computeLoyaltyStatus } = require('./pointController');
            const loyalty = computeLoyaltyStatus(updateData.points, user.totalSpent || 0);
            updateData.tier = loyalty.tier;
            updateData.membershipTier = loyalty.membershipTier;
        }

        await user.update(updateData);

        const updatedUser = await User.findByPk(targetUserId, {
            attributes: { exclude: ['password'] }
        });

        res.json({ message: "Cập nhật thành công", user: updatedUser });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError' || error.name === 'SequelizeValidationError') {
            return res.status(400).json({ message: error.errors?.[0]?.message || "Thông tin tài khoản bị trùng lặp hoặc không hợp lệ" });
        }
        res.status(500).json({ message: "Lỗi server", error: error.message });
    }
};

const deleteUser = async (req, res) => {
    try {
        const targetUserId = Number(req.params.id);
        if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
            return res.status(400).json({ message: "Mã người dùng không hợp lệ" });
        }
        const currentUserId = req.user ? req.user.id : null;

        // BUG-USR-02 Defense: Prevent self deletion
        if (currentUserId && currentUserId === targetUserId) {
            return res.status(400).json({ message: "Bạn không thể tự xóa tài khoản của chính mình" });
        }

        const user = await User.findByPk(targetUserId);

        if (!user) {
            return res.status(404).json({ message: "Không tìm thấy người dùng" });
        }

        await user.destroy();
        res.json({ message: "Xóa người dùng thành công" });
    } catch (error) {
        if (error.name === 'SequelizeForeignKeyConstraintError') {
            return res.status(400).json({ message: "Không thể xóa tài khoản đã phát sinh đơn hàng/đặt bàn. Hãy chuyển trạng thái sang Khóa tài khoản!" });
        }
        res.status(500).json({ message: "Lỗi server", error: error.message });
    }
};

module.exports = {
    getAllUsers,
    getUserById,
    getUserProfile,
    updateProfile,
    createUser,
    updateUser,
    deleteUser
};
