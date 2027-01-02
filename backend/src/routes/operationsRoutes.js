const express = require('express');
const router = express.Router();
const operationsController = require('../controllers/operationsController');
const {
    verifyToken,
    optionalVerifyToken,
    isAdmin,
    isStaffOrAdmin,
    isHostOrStaffOrAdmin,
    isKitchenOrStaffOrAdmin
} = require('../middlewares/authMiddleware');

// Khách hàng & nhân viên tra cứu thành viên theo SĐT chính xác, xem voucher khả dụng & xem trước giảm giá
router.get('/members/lookup', operationsController.lookupMemberByPhone);
router.post('/discount/preview', operationsController.previewDiscount);
router.get('/vouchers', optionalVerifyToken, operationsController.getAllVouchers);

// L02: Đặt đơn giao hàng bắt buộc đăng nhập (tạo đơn PENDING/UNPAID) & kiểm tra / tạo QR thanh toán cho đơn của chính mình
router.post('/delivery/order', verifyToken, operationsController.createDeliveryOrder);
router.get('/delivery/my-orders/:id/payment-status', verifyToken, operationsController.getMyDeliveryPaymentStatus);
router.post('/delivery/my-orders/:id/payment-qr', verifyToken, operationsController.getMyDeliveryPaymentQr);

// Tìm kiếm danh sách thành viên (chỉ Lễ tân / Thu ngân / Admin — tránh lộ danh bạ khách hàng)
router.get('/members/search', verifyToken, isHostOrStaffOrAdmin, operationsController.searchMembers);

// Quản lý Voucher: chỉ Admin được tạo mã giảm giá
router.post('/vouchers', verifyToken, isAdmin, operationsController.createVoucher);

// Nghiệp vụ Thu ngân (Void/Waste & Mở/Đóng Ca)
router.post('/orders/:id/void-waste', verifyToken, isStaffOrAdmin, operationsController.voidOrWasteOrder);
router.get('/shifts/current', verifyToken, isStaffOrAdmin, operationsController.getCurrentShift);
router.get('/shifts/logs', verifyToken, isStaffOrAdmin, operationsController.getShiftLogs);
router.post('/shifts/open', verifyToken, isStaffOrAdmin, operationsController.openShift);
router.post('/shifts/close', verifyToken, isStaffOrAdmin, operationsController.closeShift);

// Kho FEFO, Lịch sử giao dịch kho (L07), Công thức định lượng (Recipe) & Báo cáo P&L
router.get('/inventory', verifyToken, isKitchenOrStaffOrAdmin, operationsController.getInventory);
router.get('/inventory/transactions', verifyToken, isKitchenOrStaffOrAdmin, operationsController.getInventoryTransactions);
router.post('/inventory/import-barcode', verifyToken, isAdmin, operationsController.importStockByBarcode);
router.put('/inventory/ingredients/:id', verifyToken, isAdmin, operationsController.updateIngredient);
router.delete('/inventory/ingredients/:id', verifyToken, isAdmin, operationsController.deleteIngredient);
router.put('/inventory/batches/:id', verifyToken, isAdmin, operationsController.updateBatch);
router.delete('/inventory/batches/:id', verifyToken, isAdmin, operationsController.deleteBatch);
router.get('/recipes', verifyToken, isKitchenOrStaffOrAdmin, operationsController.getRecipes);
router.post('/recipes', verifyToken, isAdmin, operationsController.saveRecipe);
router.delete('/recipes/:id', verifyToken, isAdmin, operationsController.deleteRecipe);
router.get('/analytics/pnl', verifyToken, isAdmin, operationsController.getPnLAndForecast);

module.exports = router;
