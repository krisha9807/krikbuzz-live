const ApiError = require('../../utils/ApiError');
const { INSUFFICIENT_DATA_MESSAGE } = require('./commentary.service');

const getMatchSummaries = async (matchId) => ({
  matchId,
  summaries: [],
  available: false,
  message: INSUFFICIENT_DATA_MESSAGE,
});

const generateInningsSummary = async () => {
  throw new ApiError(503, 'INSUFFICIENT_DATA', INSUFFICIENT_DATA_MESSAGE);
};

module.exports = {
  getMatchSummaries,
  generateInningsSummary,
};
