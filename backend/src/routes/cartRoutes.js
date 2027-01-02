const express = require('express');
const router = express.Router();
const cartController = require('../controllers/cartController');
const { verifyToken } = require('../middlewares/authMiddleware');

router.get('/', verifyToken, cartController.getMyCart);
router.put('/', verifyToken, cartController.syncMyCart);
router.delete('/', verifyToken, cartController.clearMyCart);

module.exports = router;
