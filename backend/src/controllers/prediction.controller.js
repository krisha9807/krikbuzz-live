const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const predictionService = require('../services/prediction.service');
const { validatePredictionInput } = require('../validators/prediction.validator');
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
  const validation = validatePredictionInput(req.body);
  if (!validation.isValid) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Invalid prediction submission.',
      validation.errors
    );
  }

  const prediction = await predictionService.submitPrediction({
    matchId: req.params.id,
    userId: req.user.id,
    ...validation.data,
  });

  res.status(201).json({ prediction });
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
