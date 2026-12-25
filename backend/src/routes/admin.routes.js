const express = require('express');
const { getOverview, getUsers, getMatches } = require('../controllers/admin.controller');
const { authenticate, authorize } = require('../middleware/auth');
const { USER_ROLES } = require('../models/User');

const router = express.Router();

// Every admin route requires server-side authentication + admin role.
router.use(authenticate, authorize(USER_ROLES.ADMIN));

router.get('/overview', getOverview);
router.get('/users', getUsers);
router.get('/matches', getMatches);

module.exports = router;
