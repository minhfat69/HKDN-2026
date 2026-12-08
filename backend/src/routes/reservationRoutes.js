const express = require('express');
const router = express.Router();
const reservationController = require('../controllers/reservationController');
const { verifyToken, optionalVerifyToken, isHostOrStaffOrAdmin } = require('../middlewares/authMiddleware');

router.get('/available-tables', reservationController.getAvailableTablesForSlot);
router.get('/my-reservations', verifyToken, reservationController.getMyReservations);

router.post('/', optionalVerifyToken, reservationController.createReservation);
router.get('/', reservationController.getAllReservations);
router.put('/:id/confirm', verifyToken, isHostOrStaffOrAdmin, reservationController.confirmReservation);
router.put('/:id/status', verifyToken, isHostOrStaffOrAdmin, reservationController.updateReservationStatus);
router.put('/:id/check-in', verifyToken, isHostOrStaffOrAdmin, reservationController.checkIn);
router.put('/:id/cancel', verifyToken, reservationController.cancelReservation);

module.exports = router;
