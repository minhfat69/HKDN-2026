// backend/src/routes/chatbotRoutes.js
const express = require('express');
const router = express.Router();
const chatbotController = require('../controllers/chatbotController');
const { verifyToken, isStaffOrAdmin } = require('../middlewares/authMiddleware');

// Public — khách không cần đăng nhập vẫn hỏi đáp được với trợ lý AI
router.get('/status', chatbotController.getStatus);
router.post('/ask', chatbotController.ask);

// Admin / Staff — AI Gemini dự báo món ăn bán chạy & nhắc nhở kho nguyên liệu ngày mai
router.post('/admin-forecast', verifyToken, isStaffOrAdmin, chatbotController.adminForecast);

module.exports = router;
