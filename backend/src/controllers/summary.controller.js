const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const summaryService = require('../services/ai/summary.service');
const wsManager = require('../ws/wsManager');

const listSummaries = asyncHandler(async (req, res) => {
  const rawInnings = req.query.innings;
  let inningsFilter = null;
  if (rawInnings !== undefined) {
    const parsed = Number(rawInnings);
    if (parsed !== 1 && parsed !== 2) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Query param "innings" must be 1 or 2.');
    }
    inningsFilter = parsed;
  }

  const data = await summaryService.getMatchSummaries(req.params.id, inningsFilter);
  res.status(200).json(data);
});

const createSummary = asyncHandler(async (req, res) => {
  const rawInnings = req.body?.innings;
  let targetInnings = null;
  if (rawInnings !== undefined) {
    const parsed = Number(rawInnings);
    if (parsed !== 1 && parsed !== 2) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Innings must be 1 or 2.');
    }
    targetInnings = parsed;
  }

  const summary = await summaryService.generateInningsSummary({
    matchId: req.params.id,
    innings: targetInnings,
  });

  wsManager.broadcastEvent(req.params.id, {
    type: 'summary_ready',
    innings: summary.innings,
    summary,
  });

  res.status(201).json({ summary });
});

module.exports = {
  listSummaries,
  createSummary,
};
