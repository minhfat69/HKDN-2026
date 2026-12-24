const express = require('express');
const router = express.Router();
const { Notification } = require('../models');
const { verifyToken, isAdmin, isHostOrStaffOrAdmin } = require('../middlewares/authMiddleware');

// Khách hàng gửi form Liên hệ thật -> lưu vào bảng notifications (type: SYSTEM)
router.post('/contact', async (req, res) => {
    try {
        const { fullName, email, phone, subject, message } = req.body || {};
        const cleanName = String(fullName || '').trim();
        const cleanEmail = String(email || '').trim();
        const cleanMsg = String(message || '').trim();
        const cleanSubject = String(subject || 'Góp ý / Liên hệ khách hàng').trim();
        const cleanPhone = String(phone || '').trim();

        if (!cleanName || cleanName.length < 2) {
            return res.status(400).json({ message: 'Vui lòng nhập họ và tên hợp lệ!' });
        }
        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ message: 'Vui lòng nhập địa chỉ Email hợp lệ!' });
        }
        if (!cleanMsg || cleanMsg.length < 5) {
            return res.status(400).json({ message: 'Vui lòng nhập nội dung liên hệ (ít nhất 5 ký tự)!' });
        }

        const saved = await Notification.create({
            title: `[LIÊN HỆ] ${cleanSubject} — ${cleanName}`,
            content: `Họ tên: ${cleanName}\nEmail: ${cleanEmail}${cleanPhone ? `\nSĐT: ${cleanPhone}` : ''}\nNội dung: ${cleanMsg}`,
            type: 'SYSTEM',
            isRead: false
        });

        res.status(201).json({
            message: 'Cảm ơn bạn đã liên hệ FutureSuShi! Chúng tôi đã tiếp nhận và sẽ phản hồi trong thời gian sớm nhất.',
            data: saved
        });
    } catch (error) {
        res.status(500).json({ message: 'Không thể gửi liên hệ lúc này: ' + error.message });
    }
});

// Admin xem danh sách liên hệ khách hàng gửi về
router.get('/contact', verifyToken, isAdmin, async (req, res) => {
    try {
        const list = await Notification.findAll({
            where: { type: 'SYSTEM' },
            order: [['createdAt', 'DESC']],
            limit: 50
        });
        res.json(list.filter(item => String(item.title || '').startsWith('[LIÊN HỆ]')));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Lấy thông báo theo đúng bộ phận:
// - STAFF (Thu ngân): type = PAYMENT (yêu cầu thanh toán từ bàn)
// - HOST (Lễ tân / Phục vụ): type = ORDER (bàn cần dọn CLEANING)
router.get('/notifications/role/:role', verifyToken, isHostOrStaffOrAdmin, async (req, res) => {
    try {
        const targetRole = String(req.params.role || '').toUpperCase();
        const typeFilter = targetRole === 'STAFF' ? 'PAYMENT' : targetRole === 'HOST' ? 'ORDER' : null;
        const where = typeFilter ? { type: typeFilter, isRead: false } : { isRead: false };
        const items = await Notification.findAll({
            where,
            order: [['createdAt', 'DESC']],
            limit: 20
        });
        res.json(items);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Đánh dấu đã xử lý tất cả thông báo liên hệ (Admin)
router.put('/notifications/read-all-contacts', verifyToken, isAdmin, async (req, res) => {
    try {
        await Notification.update(
            { isRead: true },
            { where: { type: 'SYSTEM', isRead: false } }
        );
        res.json({ message: 'Đã đánh dấu tất cả liên hệ khách hàng là đã đọc' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Đánh dấu đã xử lý thông báo
router.put('/notifications/:id/read', verifyToken, isHostOrStaffOrAdmin, async (req, res) => {
    try {
        const item = await Notification.findByPk(req.params.id);
        if (!item) return res.status(404).json({ message: 'Không tìm thấy thông báo' });
        await item.update({ isRead: true });
        res.json({ message: 'Đã đánh dấu đã đọc' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
