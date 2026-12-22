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
router.get('/vouchers', operationsController.getAllVouchers);
router.post('/delivery/order', optionalVerifyToken, operationsController.createDeliveryOrder);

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

// Kho FEFO, Công thức định lượng (Recipe) & Báo cáo P&L
router.get('/inventory', verifyToken, isKitchenOrStaffOrAdmin, operationsController.getInventory);
router.post('/inventory/import-barcode', verifyToken, isAdmin, operationsController.importStockByBarcode);
router.get('/recipes', verifyToken, isKitchenOrStaffOrAdmin, operationsController.getRecipes);
router.post('/recipes', verifyToken, isAdmin, operationsController.saveRecipe);
router.get('/analytics/pnl', verifyToken, isAdmin, operationsController.getPnLAndForecast);

module.exports = router;
