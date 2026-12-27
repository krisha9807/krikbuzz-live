const asyncHandler = require('../utils/asyncHandler');
const sportScoreService = require('../services/sportscore.service');

const getRealMatches = asyncHandler(async (req, res) => {
  const result = await sportScoreService.getRealCricketOverview(req.query.date);
  res.status(200).json(result);
});

const getLiveMatches = asyncHandler(async (_req, res) => {
  const result = await sportScoreService.getLiveCricketMatches();
  res.status(200).json(result);
});

const getFixtures = asyncHandler(async (req, res) => {
  const result = await sportScoreService.getCricketFixtures(req.query.date);
  res.status(200).json(result);
});

const getMatchDetails = asyncHandler(async (req, res) => {
  const result = await sportScoreService.getCricketMatchDetails(req.params.slug);
  res.status(200).json(result);
});

module.exports = {
  getRealMatches,
  getLiveMatches,
  getFixtures,
  getMatchDetails,
};
