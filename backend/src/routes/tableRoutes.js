const express = require('express');
const router = express.Router();
const tableController = require('../controllers/tableController');
const { verifyToken, isAdmin, isHostOrStaffOrAdmin } = require('../middlewares/authMiddleware');

// Public: danh sách bàn & xác thực mã QR tại bàn
router.get('/', tableController.getAllTables);
router.get('/qr/:qrCode', tableController.getTableByQRCode);

// Chỉ Admin được tạo mới, tạo hàng loạt hoặc xóa bàn
router.post('/', verifyToken, isAdmin, tableController.createTable);
router.post('/bulk', verifyToken, isAdmin, tableController.bulkCreateTables);
router.delete('/:id', verifyToken, isAdmin, tableController.deleteTable);

// Lễ tân / Thu ngân / Admin được cập nhật thông tin & trạng thái bàn
router.put('/:id', verifyToken, isHostOrStaffOrAdmin, tableController.updateTable);
router.put('/:id/status', verifyToken, isHostOrStaffOrAdmin, tableController.updateTableStatus);

module.exports = router;
