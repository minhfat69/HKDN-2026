// backend/src/routes/chatbotRoutes.js
const express = require('express');
const router = express.Router();
const chatbotController = require('../controllers/chatbotController');
const { verifyToken, optionalVerifyToken, isStaffOrAdmin } = require('../middlewares/authMiddleware');

// Public (nhận diện thêm tài khoản nếu khách đã đăng nhập để tra cứu đúng Hạng & Điểm)
router.get('/status', chatbotController.getStatus);
router.post('/ask', optionalVerifyToken, chatbotController.ask);

// Admin / Staff — AI Gemini dự báo món ăn bán chạy & nhắc nhở kho nguyên liệu ngày mai
router.post('/admin-forecast', verifyToken, isStaffOrAdmin, chatbotController.adminForecast);

module.exports = router;
