const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const DISABLED_MESSAGE =
  'Predictions are disabled because simulated matches were removed and the real cricket API does not provide live ball-by-ball over settlement events. No fake prediction results or points are generated.';

const createPrediction = asyncHandler(async () => {
  throw new ApiError(503, 'PREDICTIONS_DISABLED', DISABLED_MESSAGE);
});

const getPredictionWindow = asyncHandler(async (req, res) => {
  res.status(200).json({
    matchId: req.params.id,
    enabled: false,
    status: 'disabled',
    reason: DISABLED_MESSAGE,
    window: null,
    userPrediction: null,
  });
});

const getMyPredictions = asyncHandler(async (req, res) => {
  res.status(200).json({
    matchId: req.params.id,
    enabled: false,
    reason: DISABLED_MESSAGE,
    predictions: [],
    totalPoints: 0,
  });
});

module.exports = {
  createPrediction,
  getPredictionWindow,
  getMyPredictions,
};
