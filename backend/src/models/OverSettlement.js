const mongoose = require('mongoose');

/**
 * Unique idempotent settlement ledger guaranteeing each prediction round
 * can be settled and award points AT MOST ONCE even under concurrent requests.
 */
const overSettlementSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    roundKey: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      required: true,
    },
    verifiedValue: {
      type: Number,
      required: true,
    },
    winningOption: {
      type: String,
      required: true,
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
  {
    timestamps: true,
    collection: 'settlement_ledger',
  }
);

overSettlementSchema.index({ matchId: 1, roundKey: 1 }, { unique: true });

const OverSettlement =
  mongoose.models.OverSettlement ||
  mongoose.model('OverSettlement', overSettlementSchema);

module.exports = OverSettlement;
