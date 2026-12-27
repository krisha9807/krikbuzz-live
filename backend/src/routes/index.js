const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const matchRoutes = require('./match.routes');
const cricketRoutes = require('./cricket.routes');
const adminRoutes = require('./admin.routes');

const router = express.Router();

router.use('/', healthRoutes);
router.use('/auth', authRoutes);
router.use('/matches', matchRoutes);
router.use('/cricket', cricketRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
