const mongoose = require('mongoose');
const { PREDICTION_BUCKETS } = require('../engine/predictionEngine');

/**
 * Unique settlement ledger guaranteeing each over can be settled at most once,
 * even under retries or concurrent execution.
 */
const overSettlementSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    cycleNumber: {
      type: Number,
      default: 1,
      min: 1,
    },
    innings: {
      type: Number,
      required: true,
      enum: [1, 2],
    },
    over: {
      type: Number,
      required: true,
      min: 1,
      max: 50,
    },
    actualRuns: {
      type: Number,
      required: true,
      min: 0,
    },
    actualBucket: {
      type: String,
      required: true,
      enum: PREDICTION_BUCKETS,
    },
    ballCount: {
      type: Number,
      required: true,
      min: 0,
    },
    predictionsScored: {
      type: Number,
      default: 0,
    },
    settledAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

overSettlementSchema.index(
  { matchId: 1, cycleNumber: 1, innings: 1, over: 1 },
  { unique: true }
);

const OverSettlement =
  mongoose.models.OverSettlement ||
  mongoose.model('OverSettlement', overSettlementSchema);

module.exports = OverSettlement;
