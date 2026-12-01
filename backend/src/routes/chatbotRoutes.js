// backend/src/routes/chatbotRoutes.js
const express = require('express');
const router = express.Router();
const chatbotController = require('../controllers/chatbotController');

// Public — khách không cần đăng nhập vẫn hỏi đáp được với trợ lý AI
router.get('/status', chatbotController.getStatus);
router.post('/ask', chatbotController.ask);

module.exports = router;
