const asyncHandler = require('../utils/asyncHandler');
const leaderboardService = require('../services/leaderboard.service');
const { extractBearerToken } = require('../middleware/auth');
const { verifyToken } = require('../utils/jwt');
const User = require('../models/User');

const resolveOptionalUserId = async (req) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return null;
  try {
    const payload = verifyToken(token);
    const user = await User.findById(payload.sub).select('_id').lean();
    return user ? user._id : null;
  } catch (_err) {
    return null;
  }
};

const getLeaderboard = asyncHandler(async (req, res) => {
  const userId = await resolveOptionalUserId(req);
  const result = await leaderboardService.getLeaderboard(req.params.id, userId);
  res.status(200).json(result);
});

module.exports = {
  getLeaderboard,
};
