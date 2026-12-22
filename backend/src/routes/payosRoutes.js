const express = require('express');
const router = express.Router();
const payosController = require('../controllers/payosController');
const { verifyToken, isAdmin, isStaffOrAdmin } = require('../middlewares/authMiddleware');

// Debug PayOS (chỉ Admin)
router.get('/debug', verifyToken, isAdmin, payosController.debugPayOS);

// Thu ngân / Admin tạo link thanh toán & kiểm tra trạng thái PayOS
router.post('/create-payment-link', verifyToken, isStaffOrAdmin, payosController.createPaymentLink);
router.get('/order-status/:orderId', verifyToken, isStaffOrAdmin, payosController.checkOrderStatus);

// PayOS gọi về thông báo kết quả (IPN) & trang chuyển hướng sau thanh toán
router.post('/webhook', payosController.payosWebhook);
router.get('/payment-success', payosController.paymentSuccess);
router.get('/payment-cancel', payosController.paymentCancel);

module.exports = router;
