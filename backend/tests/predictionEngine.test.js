const {
  isValidBucket,
  getBucketForRuns,
  calculateOverRunsFromBalls,
  scorePrediction,
} = require('../src/engine/predictionEngine');

describe('Prediction Rules Engine', () => {
  test('validates allowed buckets strictly', () => {
    expect(isValidBucket('0-5')).toBe(true);
    expect(isValidBucket('6-10')).toBe(true);
    expect(isValidBucket('11+')).toBe(true);
    expect(isValidBucket('0-4')).toBe(false);
    expect(isValidBucket('11-15')).toBe(false);
    expect(isValidBucket('')).toBe(false);
    expect(isValidBucket(null)).toBe(false);
  });

  test('maps run totals including boundary values to exact buckets', () => {
    expect(getBucketForRuns(0)).toBe('0-5');
    expect(getBucketForRuns(5)).toBe('0-5');
    expect(getBucketForRuns(6)).toBe('6-10');
    expect(getBucketForRuns(10)).toBe('6-10');
    expect(getBucketForRuns(11)).toBe('11+');
    expect(getBucketForRuns(24)).toBe('11+');
  });

  test('scores exact bucket = 10, adjacent = 3, other = 0', () => {
    expect(scorePrediction('0-5', 4)).toMatchObject({
      actualBucket: '0-5',
      pointsAwarded: 10,
      outcome: 'exact',
    });
    expect(scorePrediction('6-10', 8)).toMatchObject({
      actualBucket: '6-10',
      pointsAwarded: 10,
      outcome: 'exact',
    });
    expect(scorePrediction('11+', 15)).toMatchObject({
      actualBucket: '11+',
      pointsAwarded: 10,
      outcome: 'exact',
    });

    // Adjacent pairs
    expect(scorePrediction('0-5', 7).pointsAwarded).toBe(3);
    expect(scorePrediction('6-10', 3).pointsAwarded).toBe(3);
    expect(scorePrediction('6-10', 12).pointsAwarded).toBe(3);
    expect(scorePrediction('11+', 10).pointsAwarded).toBe(3);

    // Opposite buckets -> 0 points
    expect(scorePrediction('0-5', 14).pointsAwarded).toBe(0);
    expect(scorePrediction('11+', 2).pointsAwarded).toBe(0);
  });

  test('calculateOverRunsFromBalls counts all runs including extras', () => {
    const balls = [
      { totalRuns: 0, extraType: 'none' },
      { totalRuns: 1, extraType: 'wide' },
      { totalRuns: 5, extraType: 'no_ball' },
      { totalRuns: 2, extraType: 'leg_bye' },
      { totalRuns: 1, extraType: 'bye' },
    ];
    expect(calculateOverRunsFromBalls(balls)).toBe(9);
  });
});
