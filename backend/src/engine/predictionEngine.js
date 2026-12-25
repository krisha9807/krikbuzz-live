/**
 * Pure Next-Over Prediction Rules & Scoring Engine.
 * Buckets: "0-5" (0), "6-10" (1), "11+" (2).
 */

const PREDICTION_BUCKETS = Object.freeze(['0-5', '6-10', '11+']);

const BUCKET_INDEX = Object.freeze({
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
});

const POINTS = Object.freeze({
  EXACT: 10,
  ADJACENT: 3,
  OTHER: 0,
});

const isValidBucket = (bucket) =>
  typeof bucket === 'string' && Object.prototype.hasOwnProperty.call(BUCKET_INDEX, bucket);

const getBucketForRuns = (runs) => {
  if (!Number.isFinite(runs) || runs < 0) {
    throw new Error('Runs must be a non-negative number.');
  }
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
};

/**
 * Calculate total runs scored in an over INCLUDING all extras.
 */
const calculateOverRunsFromBalls = (balls = []) =>
  balls.reduce((sum, ball) => sum + (ball.totalRuns || 0), 0);

/**
 * Score a prediction bucket against actual over runs.
 * - Exact bucket: 10 points
 * - Adjacent bucket: 3 points
 * - Other bucket: 0 points
 */
const scorePrediction = (predictedBucket, actualRuns) => {
  if (!isValidBucket(predictedBucket)) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket}`);
  }
  const actualBucket = getBucketForRuns(actualRuns);
  const diff = Math.abs(BUCKET_INDEX[predictedBucket] - BUCKET_INDEX[actualBucket]);

  if (diff === 0) {
    return { actualRuns, actualBucket, pointsAwarded: POINTS.EXACT, outcome: 'exact' };
  }
  if (diff === 1) {
    return { actualRuns, actualBucket, pointsAwarded: POINTS.ADJACENT, outcome: 'adjacent' };
  }
  return { actualRuns, actualBucket, pointsAwarded: POINTS.OTHER, outcome: 'miss' };
};

module.exports = {
  PREDICTION_BUCKETS,
  BUCKET_INDEX,
  POINTS,
  isValidBucket,
  getBucketForRuns,
  calculateOverRunsFromBalls,
  scorePrediction,
};
