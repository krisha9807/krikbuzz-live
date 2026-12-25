const { isValidBucket } = require('../engine/predictionEngine');

const validatePredictionInput = (body = {}) => {
  const errors = [];
  const innings = Number(body.innings);
  const over = Number(body.over);
  const bucket = typeof body.bucket === 'string' ? body.bucket.trim() : '';

  if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
    errors.push({ field: 'innings', message: 'Innings must be 1 or 2.' });
  }

  if (!Number.isInteger(over) || over < 1 || over > 50) {
    errors.push({ field: 'over', message: 'Over must be an integer between 1 and 50.' });
  }

  if (!isValidBucket(bucket)) {
    errors.push({
      field: 'bucket',
      message: 'Bucket must be one of: "0-5", "6-10", "11+".',
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: { innings, over, bucket },
  };
};

module.exports = {
  validatePredictionInput,
};
