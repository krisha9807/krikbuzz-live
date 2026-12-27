const asyncHandler = require('../utils/asyncHandler');

const DISABLED_MESSAGE =
  'Leaderboard scoring is paused because simulated matches were removed and no fake points are generated.';

const getLeaderboard = asyncHandler(async (req, res) => {
  res.status(200).json({
    matchId: req.params.id,
    predictionsEnabled: false,
    message: DISABLED_MESSAGE,
    leaderboard: [],
    entries: [],
    currentUserPosition: null,
    totalParticipants: 0,
  });
});

module.exports = {
  getLeaderboard,
};
