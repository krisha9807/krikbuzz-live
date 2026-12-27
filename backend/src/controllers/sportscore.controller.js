const asyncHandler = require('../utils/asyncHandler');
const sportScoreService = require('../services/sportscore.service');
const liveCricketStream = require('../services/liveCricketStream.service');
const { generateLiveMatchCommentary } = require('../services/ai/commentary.service');

const getLiveMatches = asyncHandler(async (_req, res) => {
  const result = await sportScoreService.getLiveCricketMatches();
  res.status(200).json({
    ...result,
    seq: liveCricketStream.liveSeq,
  });
});

const getMatchDetails = asyncHandler(async (req, res) => {
  const result = await sportScoreService.getCricketMatchDetails(req.params.slug);
  res.status(200).json(result);
});

const getMatchCommentary = asyncHandler(async (req, res) => {
  const detail = await sportScoreService.getCricketMatchDetails(req.params.slug);
  const commentary = await generateLiveMatchCommentary(detail.match);
  res.status(200).json({
    slug: detail.match.slug,
    provider: 'SportScore',
    attribution: detail.attribution,
    ...commentary,
  });
});

module.exports = {
  getLiveMatches,
  getMatchDetails,
  getMatchCommentary,
};
