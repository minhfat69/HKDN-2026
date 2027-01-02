const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { verifyToken } = require('../middlewares/authMiddleware');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.put('/change-password', verifyToken, authController.changePassword);
router.get('/test', (req, res) => res.send('Auth route is working!'));

module.exports = router;
