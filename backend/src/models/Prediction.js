const mongoose = require('mongoose');
const { PREDICTION_BUCKETS } = require('../engine/predictionEngine');

const predictionSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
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
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    bucket: {
      type: String,
      required: true,
      enum: PREDICTION_BUCKETS,
    },
    status: {
      type: String,
      enum: ['pending', 'locked', 'scored'],
      default: 'pending',
    },
    actualRuns: {
      type: Number,
      default: null,
    },
    actualBucket: {
      type: String,
      enum: [...PREDICTION_BUCKETS, null],
      default: null,
    },
    pointsAwarded: {
      type: Number,
      default: null,
    },
    outcome: {
      type: String,
      enum: ['exact', 'adjacent', 'miss', null],
      default: null,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    scoredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Guarantees strictly ONE prediction per fan per match cycle, innings, and over.
predictionSchema.index(
  { matchId: 1, cycleNumber: 1, innings: 1, over: 1, userId: 1 },
  { unique: true }
);

predictionSchema.index({ matchId: 1, cycleNumber: 1, innings: 1, over: 1, status: 1 });

const Prediction =
  mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);

module.exports = Prediction;
