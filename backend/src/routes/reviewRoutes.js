const express = require('express');
const router = express.Router();
const reviewController = require('../controllers/reviewController');
const { verifyToken, optionalVerifyToken, isAdmin, isStaffOrAdmin } = require('../middlewares/authMiddleware');

// Lấy danh sách đánh giá (ẩn SĐT khách hàng ở luồng công khai; Admin/Staff xem được đầy đủ)
router.get('/', optionalVerifyToken, reviewController.getAllReviews);

// Gửi đánh giá mới (kiểm tra nội dung bắt buộc & giới hạn tần suất spam)
router.post('/', optionalVerifyToken, reviewController.createReview);

// Nhà hàng phản hồi (reply) đánh giá — chỉ Admin/Staff đã đăng nhập
router.put('/:id/reply', verifyToken, isStaffOrAdmin, reviewController.replyReview);
router.post('/:id/reply', verifyToken, isStaffOrAdmin, reviewController.replyReview);

// Ẩn / Hiện đánh giá (kiểm duyệt UC33) — chỉ Admin/Staff đã đăng nhập
router.put('/:id/status', verifyToken, isStaffOrAdmin, reviewController.updateReviewStatus);
router.post('/:id/status', verifyToken, isStaffOrAdmin, reviewController.updateReviewStatus);

// Admin xóa đánh giá — chỉ Admin đã đăng nhập
router.delete('/:id', verifyToken, isAdmin, reviewController.deleteReview);

module.exports = router;
