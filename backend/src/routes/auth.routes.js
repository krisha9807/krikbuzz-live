const express = require('express');
const {
  signup,
  login,
  getMe,
  adminCheck,
} = require('../controllers/auth.controller');
const { authenticate, authorize } = require('../middleware/auth');
const { USER_ROLES } = require('../models/User');

const router = express.Router();

router.post('/signup', signup);
router.post('/login', login);
router.get('/me', authenticate, getMe);
router.get('/admin-check', authenticate, authorize(USER_ROLES.ADMIN), adminCheck);

module.exports = router;
