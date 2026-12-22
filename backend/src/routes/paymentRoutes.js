const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { verifyToken, isAdmin, isStaffOrAdmin } = require('../middlewares/authMiddleware');

// Chỉ Thu ngân / Admin được xem lịch sử thanh toán; chỉ Admin được xóa
router.get('/', verifyToken, isStaffOrAdmin, paymentController.getAllPayments);
router.get('/:id', verifyToken, isStaffOrAdmin, paymentController.getPaymentById);
router.delete('/:id', verifyToken, isAdmin, paymentController.deletePayment);

module.exports = router;
