const ApiError = require('../utils/ApiError');
const sportScoreService = require('./sportscore.service');

/**
 * Returns ONLY real ongoing live cricket matches from the configured provider.
 * Never returns simulated, demo, upcoming, or completed matches.
 */
const listMatches = async () => {
  try {
    const result = await sportScoreService.getLiveCricketMatches();
    return result.matches.map((m) => ({
      ...m,
      matchId: m.slug,
      isSimulated: false,
      title: `${m.home} vs ${m.away}`,
    }));
  } catch (_err) {
    return [];
  }
};

/**
 * Returns ball-by-ball updates ONLY if the real provider supplies them.
 * Never fabricates fake deliveries.
 */
const getMatchBallsSince = async (matchId, since = 0) => {
  const detail = await sportScoreService.getCricketMatchDetails(matchId);
  if (!detail?.match) {
    throw new ApiError(404, 'NOT_FOUND', `Live match "${matchId}" not found.`);
  }

  const balls = Array.isArray(detail.match.ballByBall)
    ? detail.match.ballByBall.slice(since)
    : [];

  return {
    matchId: detail.match.slug,
    since,
    lastSeq: Array.isArray(detail.match.ballByBall) ? detail.match.ballByBall.length : 0,
    ballByBallAvailable: detail.match.ballByBallAvailable,
    updateMode: 'periodic',
    balls,
  };
};

module.exports = {
  listMatches,
  getMatchBallsSince,
};
