const mongoose = require('mongoose');
const Prediction = require('../models/Prediction');
const ApiError = require('../utils/ApiError');

const getLeaderboard = async (matchId = 'global', currentUserId = null) => {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(
      503,
      'DATABASE_UNAVAILABLE',
      'Leaderboard requires MongoDB connection.'
    );
  }

  const isGlobal = !matchId || matchId === 'global' || matchId === 'all';
  const matchStage = {
    status: 'settled',
    matchId: isGlobal ? { $ne: 'demo' } : matchId,
  };
  const pendingStage = {
    status: { $in: ['pending', 'locked'] },
    matchId: isGlobal ? { $ne: 'demo' } : matchId,
  };

  const [aggregated, pendingPredictionsCount] = await Promise.all([
    Prediction.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: '$userId',
          fallbackUsername: { $last: '$username' },
          totalPoints: { $sum: { $ifNull: ['$pointsAwarded', 0] } },
          exactCount: {
            $sum: { $cond: [{ $eq: ['$outcome', 'exact'] }, 1, 0] },
          },
          adjacentCount: {
            $sum: { $cond: [{ $eq: ['$outcome', 'adjacent'] }, 1, 0] },
          },
          missCount: {
            $sum: { $cond: [{ $eq: ['$outcome', 'miss'] }, 1, 0] },
          },
          settledCount: { $sum: 1 },
        },
      },
      // Join genuine registered User accounts only (zero fake/deleted/orphan users)
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'userDoc',
        },
      },
      { $unwind: '$userDoc' },
      {
        $project: {
          _id: 1,
          username: { $ifNull: ['$userDoc.name', '$fallbackUsername'] },
          totalPoints: 1,
          exactCount: 1,
          adjacentCount: 1,
          missCount: 1,
          settledCount: 1,
        },
      },
      {
        $sort: {
          totalPoints: -1,
          exactCount: -1,
          adjacentCount: -1,
          settledCount: 1,
          username: 1,
        },
      },
    ]),
    Prediction.countDocuments(pendingStage),
  ]);

  const entries = aggregated.map((row, idx) => ({
    rank: idx + 1,
    userId: String(row._id),
    username: row.username || 'Fan',
    totalPoints: row.totalPoints,
    exactCount: row.exactCount,
    adjacentCount: row.adjacentCount,
    missCount: row.missCount,
    settledCount: row.settledCount,
    accuracyPercentage:
      row.settledCount > 0
        ? Math.round((row.exactCount / row.settledCount) * 100)
        : 0,
  }));

  const currentUserPosition = currentUserId
    ? entries.find((e) => e.userId === String(currentUserId)) || null
    : null;

  return {
    matchId: isGlobal ? 'global' : matchId,
    predictionsEnabled: true,
    totalParticipants: entries.length,
    pendingPredictionsCount,
    entries,
    leaderboard: entries,
    currentUserPosition,
    note: 'Rankings include strictly verified, settled predictions from registered users. Unsettled predictions await verified SportScore results.',
  };
};

module.exports = {
  getLeaderboard,
};
