const asyncHandler = require('../utils/asyncHandler');
const adminService = require('../services/admin.service');

const getOverview = asyncHandler(async (_req, res) => {
  const overview = await adminService.getAdminOverview();
  res.status(200).json(overview);
});

const getUsers = asyncHandler(async (_req, res) => {
  const users = await adminService.listUsersSafe();
  res.status(200).json({ total: users.length, users });
});

const getMatches = asyncHandler(async (_req, res) => {
  const matches = await adminService.getMonitoredMatches();
  res.status(200).json({ total: matches.length, matches });
});

module.exports = {
  getOverview,
  getUsers,
  getMatches,
};
