const Match = require('../models/Match');
const Ball = require('../models/Ball');
const ApiError = require('../utils/ApiError');
const { computeScoreboardFromBalls } = require('../engine/cricketEngine');

const buildMatchWithPersistedScoreboard = async (matchDoc) => {
  const inningsBalls = await Ball.find({
    matchId: matchDoc.matchId,
    cycleNumber: matchDoc.cycleNumber || 1,
    innings: matchDoc.innings || 1,
  })
    .sort({ seq: 1 })
    .lean();

  const latestBall = await Ball.findOne({ matchId: matchDoc.matchId })
    .sort({ seq: -1 })
    .select('seq')
    .lean();

  const scoreboard = computeScoreboardFromBalls(inningsBalls);

  return matchDoc.toPublicJSON({
    currentScore: scoreboard.currentScore,
    wickets: scoreboard.wickets,
    legalBalls: scoreboard.legalBalls,
    overs: scoreboard.overs,
    runRate: scoreboard.runRate,
    extras: scoreboard.extras,
    lastSeq: Math.max(matchDoc.lastSeq || 0, latestBall ? latestBall.seq : 0),
    ballCount: scoreboard.ballCount,
  });
};

const listMatches = async () => {
  const docs = await Match.find({}).sort({ updatedAt: -1 });
  return Promise.all(docs.map((doc) => buildMatchWithPersistedScoreboard(doc)));
};

const getMatchBallsSince = async (matchId, since = 0) => {
  const match = await Match.findOne({ matchId });
  if (!match) {
    throw new ApiError(404, 'NOT_FOUND', `Match "${matchId}" not found.`);
  }

  const balls = await Ball.find({
    matchId,
    seq: { $gt: since },
  })
    .sort({ seq: 1 })
    .lean();

  const normalizedBalls = balls.map((ball) => ({
    id: String(ball._id),
    matchId: ball.matchId,
    seq: ball.seq,
    cycleNumber: ball.cycleNumber,
    innings: ball.innings,
    overNumber: ball.overNumber,
    ballNumber: ball.ballNumber,
    oversDisplay: ball.oversDisplay,
    batter: ball.batter,
    bowler: ball.bowler,
    batterRuns: ball.batterRuns,
    extraRuns: ball.extraRuns,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    isLegalDelivery: ball.isLegalDelivery,
    label: ball.label,
    commentaryStatus: ball.commentaryStatus,
    commentary: ball.commentary,
    scoreAfter: ball.scoreAfter,
    createdAt: ball.createdAt,
    updatedAt: ball.updatedAt,
  }));

  const scoreboardMatch = await buildMatchWithPersistedScoreboard(match);

  return {
    matchId,
    since,
    lastSeq: scoreboardMatch.lastSeq,
    balls: normalizedBalls,
  };
};

module.exports = {
  listMatches,
  getMatchBallsSince,
  buildMatchWithPersistedScoreboard,
};
