const Match = require('../models/Match');
const Prediction = require('../models/Prediction');
const ApiError = require('../utils/ApiError');

/**
 * Pure deterministic comparator for leaderboard entries.
 * Tie-breaker order:
 *  1. totalPoints DESC
 *  2. correctPredictions DESC
 *  3. totalPredictions ASC (fewer attempts / higher accuracy)
 *  4. lastScoredAt ASC (achieved earlier)
 *  5. usernameLower ASC
 *  6. userId ASC
 */
const compareLeaderboardEntries = (a, b) => {
  if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
  if (b.correctPredictions !== a.correctPredictions) {
    return b.correctPredictions - a.correctPredictions;
  }
  if (a.totalPredictions !== b.totalPredictions) {
    return a.totalPredictions - b.totalPredictions;
  }

  const aTime = a.lastScoredAt ? new Date(a.lastScoredAt).getTime() : Number.MAX_SAFE_INTEGER;
  const bTime = b.lastScoredAt ? new Date(b.lastScoredAt).getTime() : Number.MAX_SAFE_INTEGER;
  if (aTime !== bTime) return aTime - bTime;

  const nameCmp = (a.usernameLower || '').localeCompare(b.usernameLower || '');
  if (nameCmp !== 0) return nameCmp;

  return String(a.userId).localeCompare(String(b.userId));
};

/**
 * Build the live leaderboard strictly from persisted scored Prediction records
 * in MongoDB (guarantees zero drift and zero duplicate scoring).
 */
const getMatchLeaderboard = async (matchId, options = {}) => {
  const { userId = null, ensureMatchExists = true } = options;

  if (ensureMatchExists) {
    const matchExists = await Match.exists({ matchId });
    if (!matchExists) {
      throw new ApiError(404, 'NOT_FOUND', `Match "${matchId}" not found.`);
    }
  }

  const rows = await Prediction.aggregate([
    {
      $match: {
        matchId,
        status: 'scored',
      },
    },
    {
      $group: {
        _id: '$userId',
        totalPoints: { $sum: { $ifNull: ['$pointsAwarded', 0] } },
        correctPredictions: {
          $sum: {
            $cond: [{ $eq: ['$pointsAwarded', 10] }, 1, 0],
          },
        },
        adjacentPredictions: {
          $sum: {
            $cond: [{ $eq: ['$pointsAwarded', 3] }, 1, 0],
          },
        },
        totalPredictions: { $sum: 1 },
        lastScoredAt: { $max: '$scoredAt' },
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'user',
      },
    },
    {
      $unwind: {
        path: '$user',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        _id: 0,
        userId: { $toString: '$_id' },
        username: { $ifNull: ['$user.name', 'Unknown Fan'] },
        totalPoints: 1,
        correctPredictions: 1,
        adjacentPredictions: 1,
        totalPredictions: 1,
        lastScoredAt: 1,
      },
    },
  ]);

  const enriched = rows.map((row) => ({
    ...row,
    usernameLower: (row.username || '').toLowerCase(),
  }));

  enriched.sort(compareLeaderboardEntries);

  const leaderboard = enriched.map((entry, idx) => ({
    rank: idx + 1,
    userId: entry.userId,
    username: entry.username,
    totalPoints: entry.totalPoints,
    correctPredictions: entry.correctPredictions,
    adjacentPredictions: entry.adjacentPredictions,
    totalPredictions: entry.totalPredictions,
    accuracy:
      entry.totalPredictions > 0
        ? Math.round((entry.correctPredictions / entry.totalPredictions) * 100)
        : 0,
    lastScoredAt: entry.lastScoredAt || null,
  }));

  const currentUserPosition = userId
    ? leaderboard.find((entry) => entry.userId === String(userId)) || null
    : null;

  return {
    matchId,
    totalPlayers: leaderboard.length,
    leaderboard,
    currentUserPosition,
    updatedAt: new Date().toISOString(),
  };
};

module.exports = {
  compareLeaderboardEntries,
  getMatchLeaderboard,
};
