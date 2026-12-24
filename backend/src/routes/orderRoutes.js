const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const {
    verifyToken,
    optionalVerifyToken,
    isAdmin,
    isStaffOrAdmin,
    isHostOrStaffOrAdmin,
    isKitchenOrStaffOrAdmin,
    isAnyStaff
} = require('../middlewares/authMiddleware');

// Khách hàng đã đăng nhập xem lịch sử đơn của chính mình
router.get('/my-orders', verifyToken, orderController.getMyOrders);

// Khách tại bàn (QR) xem tiến độ món đang phục vụ tại bàn mình, kiểm tra trạng thái đã thanh toán & gửi yêu cầu thanh toán
router.get('/table/:tableId/payment-status', orderController.getTablePaymentStatus);
router.get('/table/:tableId', orderController.getCurrentOrderByTable);
router.post('/', optionalVerifyToken, orderController.createOrder);
router.post('/:id/request-payment', optionalVerifyToken, orderController.requestPayment);

// Thu ngân / Admin thanh toán hóa đơn
router.put('/table/:tableId/pay-all', verifyToken, isStaffOrAdmin, orderController.payAllOrdersByTable);
router.put('/:id/pay', verifyToken, isStaffOrAdmin, orderController.payOrder);

// Nhân sự nội bộ xem danh sách & chi tiết đơn hàng
router.get('/', verifyToken, isAnyStaff, orderController.getAllOrders);
router.get('/:id', verifyToken, isAnyStaff, orderController.getOrderById);

// Lễ tân / Thu ngân / Admin duyệt đơn khách tự gọi QR chuyển xuống Bếp
router.put('/:id/approve-to-kitchen', verifyToken, isHostOrStaffOrAdmin, orderController.approveOrderToKitchen);

// Bếp / Thu ngân / Admin cập nhật trạng thái chế biến; Lễ tân (HOST) chỉ được phép hủy đơn chờ duyệt (kiểm tra trong controller)
router.put('/:id/status', verifyToken, isAnyStaff, orderController.updateOrderStatus);
router.put('/:id/rounds/:roundNumber/status', verifyToken, isKitchenOrStaffOrAdmin, orderController.updateRoundStatus);
router.put('/:id/items/:itemId/status', verifyToken, isKitchenOrStaffOrAdmin, orderController.updateOrderItemStatus);
router.put('/:id/items/:itemId/cancel', verifyToken, isKitchenOrStaffOrAdmin, orderController.cancelOrderItemFromKitchen);
router.post('/:id/items/:itemId/cancel', verifyToken, isKitchenOrStaffOrAdmin, orderController.cancelOrderItemFromKitchen);

// Chỉ Admin được phép xóa cứng đơn hàng
router.delete('/:id', verifyToken, isAdmin, orderController.deleteOrder);

module.exports = router;
