const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const matchService = require('../services/match.service');

const getMatches = asyncHandler(async (_req, res) => {
  const matches = await matchService.listMatches();
  res.status(200).json({ matches });
});

const getMatchBalls = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const rawSince = req.query.since ?? '0';
  const since = Number(rawSince);

  if (!Number.isInteger(since) || since < 0) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Query parameter "since" must be a non-negative integer.'
    );
  }

  const result = await matchService.getMatchBallsSince(id, since);
  res.status(200).json(result);
});

module.exports = {
  getMatches,
  getMatchBalls,
};
