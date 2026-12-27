const asyncHandler = require('../utils/asyncHandler');
const predictionService = require('../services/prediction.service');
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

const createPrediction = asyncHandler(async (req, res) => {
  const result = await predictionService.submitPrediction({
    matchId: req.params.id,
    user: req.user,
    roundKey: req.body?.roundKey,
    option: req.body?.option,
  });

  res.status(201).json(result);
});

const getPredictionWindow = asyncHandler(async (req, res) => {
  const userId = await resolveOptionalUserId(req);
  const windowData = await predictionService.getPredictionWindow(
    req.params.id,
    userId
  );
  res.status(200).json(windowData);
});

const getMyPredictions = asyncHandler(async (req, res) => {
  const result = await predictionService.getUserMatchPredictions(
    req.params.id,
    req.user.id
  );
  res.status(200).json(result);
});

module.exports = {
  createPrediction,
  getPredictionWindow,
  getMyPredictions,
};
