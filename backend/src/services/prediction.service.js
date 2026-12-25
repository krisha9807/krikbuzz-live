const Match = require('../models/Match');
const Ball = require('../models/Ball');
const Prediction = require('../models/Prediction');
const OverSettlement = require('../models/OverSettlement');
const ApiError = require('../utils/ApiError');
const {
  calculateOverRunsFromBalls,
  getBucketForRuns,
  scorePrediction,
} = require('../engine/predictionEngine');

const toPublicPrediction = (doc) => ({
  id: String(doc._id || doc.id),
  matchId: doc.matchId,
  cycleNumber: doc.cycleNumber,
  innings: doc.innings,
  over: doc.over,
  userId: String(doc.userId),
  bucket: doc.bucket,
  status: doc.status,
  actualRuns: doc.actualRuns,
  actualBucket: doc.actualBucket,
  pointsAwarded: doc.pointsAwarded,
  outcome: doc.outcome,
  lockedAt: doc.lockedAt,
  scoredAt: doc.scoredAt,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

const getTargetOverStarted = async ({ matchId, cycleNumber, innings, over }) => {
  const startedBall = await Ball.exists({
    matchId,
    cycleNumber,
    innings,
    overNumber: over,
  });
  return Boolean(startedBall);
};

const submitPrediction = async ({ matchId, userId, innings, over, bucket }) => {
  const match = await Match.findOne({ matchId });
  if (!match) {
    throw new ApiError(404, 'NOT_FOUND', `Match "${matchId}" not found.`);
  }

  const cycleNumber = match.cycleNumber || 1;
  const maxOvers = match.totalOvers || 20;

  if (over > maxOvers) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      `Over must be between 1 and ${maxOvers} for this match.`
    );
  }

  // Reject predictions for past innings
  if (innings < match.innings) {
    throw new ApiError(
      409,
      'PREDICTION_LOCKED',
      `Innings ${innings} has already completed. Predictions are locked.`
    );
  }

  // Determine whether target over has already started in the current innings
  const currentOverNumber = Math.floor((match.legalBalls || 0) / 6) + 1;
  if (innings === match.innings) {
    if (over < currentOverNumber) {
      throw new ApiError(
        409,
        'PREDICTION_LOCKED',
        `Over ${over} has already finished. Predictions are locked.`
      );
    }

    const alreadyStarted = await getTargetOverStarted({
      matchId,
      cycleNumber,
      innings,
      over,
    });
    if (alreadyStarted) {
      throw new ApiError(
        409,
        'PREDICTION_LOCKED',
        `Over ${over} has already started. Predictions are locked.`
      );
    }
  }

  // Reject duplicate submission explicitly before relying on unique index
  const duplicate = await Prediction.findOne({
    matchId,
    cycleNumber,
    innings,
    over,
    userId,
  }).lean();

  if (duplicate) {
    throw new ApiError(
      409,
      'DUPLICATE_PREDICTION',
      `You have already submitted a prediction for Innings ${innings}, Over ${over}.`
    );
  }

  let prediction;
  try {
    prediction = await Prediction.create({
      matchId,
      cycleNumber,
      innings,
      over,
      userId,
      bucket,
      status: 'pending',
    });
  } catch (err) {
    if (err && err.code === 11000) {
      throw new ApiError(
        409,
        'DUPLICATE_PREDICTION',
        `You have already submitted a prediction for Innings ${innings}, Over ${over}.`
      );
    }
    throw err;
  }

  return toPublicPrediction(prediction);
};

/**
 * Lock all pending predictions for an over as soon as its first delivery begins.
 */
const lockOverPredictions = async ({ matchId, cycleNumber, innings, over }) => {
  const result = await Prediction.updateMany(
    {
      matchId,
      cycleNumber,
      innings,
      over,
      status: 'pending',
    },
    {
      $set: {
        status: 'locked',
        lockedAt: new Date(),
      },
    }
  );

  return {
    matchId,
    cycleNumber,
    innings,
    over,
    lockedCount: result.modifiedCount || 0,
  };
};

/**
 * Idempotently settle all predictions for a completed over.
 * Uses OverSettlement unique index + conditional Prediction status updates
 * so duplicate or concurrent settlement calls never double-score.
 */
const settleOverPredictions = async ({ matchId, cycleNumber, innings, over }) => {
  // Check existing settlement first (fast idempotent return)
  const existingSettlement = await OverSettlement.findOne({
    matchId,
    cycleNumber,
    innings,
    over,
  }).lean();

  if (existingSettlement) {
    return {
      alreadySettled: true,
      matchId,
      cycleNumber,
      innings,
      over,
      actualRuns: existingSettlement.actualRuns,
      actualBucket: existingSettlement.actualBucket,
      predictionsScored: 0,
    };
  }

  const overBalls = await Ball.find({
    matchId,
    cycleNumber,
    innings,
    overNumber: over,
  }).lean();

  const actualRuns = calculateOverRunsFromBalls(overBalls);
  const actualBucket = getBucketForRuns(actualRuns);

  // Claim settlement atomically via unique index on OverSettlement
  let settlement;
  try {
    settlement = await OverSettlement.create({
      matchId,
      cycleNumber,
      innings,
      over,
      actualRuns,
      actualBucket,
      ballCount: overBalls.length,
      predictionsScored: 0,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return {
        alreadySettled: true,
        matchId,
        cycleNumber,
        innings,
        over,
        actualRuns,
        actualBucket,
        predictionsScored: 0,
      };
    }
    throw err;
  }

  const unscored = await Prediction.find({
    matchId,
    cycleNumber,
    innings,
    over,
    status: { $in: ['pending', 'locked'] },
  });

  const now = new Date();
  let scoredCount = 0;

  for (const pred of unscored) {
    const scored = scorePrediction(pred.bucket, actualRuns);
    const updated = await Prediction.findOneAndUpdate(
      {
        _id: pred._id,
        status: { $in: ['pending', 'locked'] },
      },
      {
        $set: {
          status: 'scored',
          actualRuns: scored.actualRuns,
          actualBucket: scored.actualBucket,
          pointsAwarded: scored.pointsAwarded,
          outcome: scored.outcome,
          lockedAt: pred.lockedAt || now,
          scoredAt: now,
        },
      },
      { new: true }
    );
    if (updated) scoredCount += 1;
  }

  settlement.predictionsScored = scoredCount;
  await settlement.save();

  return {
    alreadySettled: false,
    matchId,
    cycleNumber,
    innings,
    over,
    actualRuns,
    actualBucket,
    predictionsScored: scoredCount,
  };
};

const getPredictionWindow = async (matchId, userId = null) => {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw new ApiError(404, 'NOT_FOUND', `Match "${matchId}" not found.`);
  }

  const cycleNumber = match.cycleNumber || 1;
  const innings = match.innings || 1;
  const maxOvers = match.totalOvers || 20;
  const currentOver = Math.min(maxOvers, Math.floor((match.legalBalls || 0) / 6) + 1);

  const currentOverBalls = await Ball.find({
    matchId,
    cycleNumber,
    innings,
    overNumber: currentOver,
  }).lean();

  const currentOverStarted = currentOverBalls.length > 0;
  const currentOverRuns = calculateOverRunsFromBalls(currentOverBalls);

  const upcomingOver = currentOverStarted
    ? currentOver < maxOvers
      ? currentOver + 1
      : null
    : currentOver;

  const myPredictions = userId
    ? (
        await Prediction.find({ matchId, cycleNumber, userId })
          .sort({ innings: -1, over: -1 })
          .lean()
      ).map(toPublicPrediction)
    : [];

  const totalPoints = myPredictions.reduce(
    (sum, p) => sum + (p.pointsAwarded || 0),
    0
  );

  return {
    matchId,
    cycleNumber,
    innings,
    totalOvers: maxOvers,
    currentOver,
    currentOverStarted,
    currentOverRuns,
    upcomingOver,
    upcomingOverLocked: false,
    myPredictions,
    totalPoints,
  };
};

const getUserMatchPredictions = async (matchId, userId) => {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw new ApiError(404, 'NOT_FOUND', `Match "${matchId}" not found.`);
  }

  const cycleNumber = match.cycleNumber || 1;
  const docs = await Prediction.find({ matchId, cycleNumber, userId })
    .sort({ innings: -1, over: -1 })
    .lean();

  const predictions = docs.map(toPublicPrediction);
  const totalPoints = predictions.reduce(
    (sum, p) => sum + (p.pointsAwarded || 0),
    0
  );

  return { matchId, cycleNumber, totalPoints, predictions };
};

module.exports = {
  submitPrediction,
  lockOverPredictions,
  settleOverPredictions,
  getPredictionWindow,
  getUserMatchPredictions,
  toPublicPrediction,
};
