const express = require('express');
const router = express.Router();
const reservationController = require('../controllers/reservationController');
const { verifyToken, optionalVerifyToken, isHostOrStaffOrAdmin } = require('../middlewares/authMiddleware');

// Public: kiểm tra bàn trống theo khung giờ & gửi yêu cầu đặt bàn
router.get('/available-tables', reservationController.getAvailableTablesForSlot);
router.post('/', optionalVerifyToken, reservationController.createReservation);

// Khách hàng đã đăng nhập xem lịch đặt bàn của chính mình & hủy bàn
router.get('/my-reservations', verifyToken, reservationController.getMyReservations);
router.put('/:id/cancel', verifyToken, reservationController.cancelReservation);

// Chỉ Lễ tân / Thu ngân / Admin được xem toàn bộ lịch đặt bàn & duyệt/nhận bàn
router.get('/', verifyToken, isHostOrStaffOrAdmin, reservationController.getAllReservations);
router.put('/:id/confirm', verifyToken, isHostOrStaffOrAdmin, reservationController.confirmReservation);
router.put('/:id/status', verifyToken, isHostOrStaffOrAdmin, reservationController.updateReservationStatus);
router.put('/:id/check-in', verifyToken, isHostOrStaffOrAdmin, reservationController.checkIn);

module.exports = router;
