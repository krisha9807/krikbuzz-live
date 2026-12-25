const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const matchRoutes = require('./match.routes');
const adminRoutes = require('./admin.routes');

const router = express.Router();

router.use('/', healthRoutes);
router.use('/auth', authRoutes);
router.use('/matches', matchRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
