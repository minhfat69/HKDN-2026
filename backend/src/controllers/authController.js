const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User } = require("../models");
const { Op } = require("sequelize");
require("dotenv").config();

const PHONE_REGEX = /^(?:\+84|0)[0-9]{8,10}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

exports.register = async (req, res) => {
    try {
        const fullName = String(req.body?.fullName || "").trim();
        const username = String(req.body?.username || "").trim();
        const phone = String(req.body?.phone || "").trim();
        const emailRaw = req.body?.email !== undefined && req.body?.email !== null ? String(req.body.email).trim() : "";
        const email = emailRaw || null;
        const password = String(req.body?.password || "");

        if (!fullName || !username || !phone || !password) {
            return res.status(400).json({ message: "Vui lòng nhập đầy đủ họ tên, tên đăng nhập, số điện thoại và mật khẩu!" });
        }
        if (fullName.length < 2 || fullName.length > 100) {
            return res.status(400).json({ message: "Họ tên phải từ 2 đến 100 ký tự!" });
        }
        if (username.length < 3 || username.length > 40 || /\s/.test(username)) {
            return res.status(400).json({ message: "Tên đăng nhập phải từ 3–40 ký tự và không chứa khoảng trắng!" });
        }
        if (!PHONE_REGEX.test(phone)) {
            return res.status(400).json({ message: "Số điện thoại không hợp lệ (VD: 0912345678)!" });
        }
        if (email && !EMAIL_REGEX.test(email)) {
            return res.status(400).json({ message: "Địa chỉ email không hợp lệ!" });
        }
        if (password.length < 6) {
            return res.status(400).json({ message: "Mật khẩu phải có ít nhất 6 ký tự!" });
        }

        const orConditions = [{ phone }, { username }];
        if (email) orConditions.push({ email });

        const userExists = await User.findOne({
            where: { [Op.or]: orConditions }
        });

        if (userExists) {
            let message = "Tên đăng nhập này đã tồn tại!";
            if (userExists.phone === phone) message = "Số điện thoại này đã được đăng ký!";
            else if (email && userExists.email === email) message = "Email này đã được đăng ký!";
            return res.status(400).json({ message });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const user = await User.create({
            fullName,
            email,
            phone,
            username,
            password: hashedPassword
        });

        return res.status(201).json({
            message: "Đăng ký thành công!",
            user: {
                id: user.id,
                fullName: user.fullName,
                username: user.username,
                phone: user.phone
            }
        });

    } catch (error) {
        if (error.name === "SequelizeUniqueConstraintError" || error.name === "SequelizeValidationError") {
            return res.status(400).json({ message: error.errors?.[0]?.message || "Dữ liệu đăng ký không hợp lệ!" });
        }
        return res.status(500).json({
            message: "Lỗi server",
            error: error.message
        });
    }
};

exports.login = async (req, res) => {
    try {
        const account = String(req.body?.account || "").trim();
        const password = String(req.body?.password || "");

        if (!account || !password) {
            return res.status(400).json({ message: "Vui lòng nhập đầy đủ thông tin!" });
        }

        const user = await User.findOne({
            where: {
                [Op.or]: [
                    { username: account },
                    { phone: account },
                    { email: account }
                ]
            }
        });

        if (!user) {
            return res.status(404).json({ message: "Tài khoản không tồn tại!" });
        }

        const userStatus = String(user.status || "ACTIVE").toUpperCase();
        if (userStatus === "BLOCKED" || userStatus === "INACTIVE") {
            return res.status(403).json({ message: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên!" });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: "Mật khẩu không chính xác!" });
        }

        const token = jwt.sign(
            { id: user.id, role: user.role },
            process.env.JWT_SECRET || "secret_key",
            { expiresIn: "7d" }
        );

        return res.status(200).json({
            message: "Đăng nhập thành công!",
            token,
            user: {
                id: user.id,
                fullName: user.fullName,
                username: user.username,
                email: user.email,
                phone: user.phone,
                role: user.role,
                points: Number(user.points || 0),
                totalSpent: Number(user.totalSpent || 0),
                tier: user.tier || "MEMBER",
                membershipTier: user.membershipTier || "BAC"
            }
        });

    } catch (error) {
        return res.status(500).json({
            message: "Lỗi server",
            error: error.message
        });
    }
};

// L03: Bổ sung API Đổi mật khẩu cho người dùng đã đăng nhập
exports.changePassword = async (req, res) => {
    try {
        const userId = req.user?.id;
        if (!userId) {
            return res.status(401).json({ message: "Vui lòng đăng nhập để đổi mật khẩu!" });
        }

        const currentPassword = String(req.body?.currentPassword || "");
        const newPassword = String(req.body?.newPassword || "");

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ message: "Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới!" });
        }
        if (newPassword.length < 6) {
            return res.status(400).json({ message: "Mật khẩu mới phải có ít nhất 6 ký tự!" });
        }
        if (currentPassword === newPassword) {
            return res.status(400).json({ message: "Mật khẩu mới không được trùng với mật khẩu hiện tại!" });
        }

        const user = await User.findByPk(userId);
        if (!user) {
            return res.status(404).json({ message: "Không tìm thấy tài khoản!" });
        }

        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: "Mật khẩu hiện tại không chính xác!" });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(newPassword, salt);
        await user.update({ password: hashedPassword });

        return res.status(200).json({ message: "Đổi mật khẩu thành công!" });
    } catch (error) {
        return res.status(500).json({
            message: "Lỗi server khi đổi mật khẩu",
            error: error.message
        });
    }
};
