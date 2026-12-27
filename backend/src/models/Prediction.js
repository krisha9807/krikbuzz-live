const mongoose = require('mongoose');

const predictionSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    matchTitle: {
      type: String,
      default: '',
    },
    roundId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PredictionRound',
      default: null,
    },
    roundKey: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    type: {
      type: String,
      required: true,
      enum: [
        'next_over_runs',
        'innings_total_runs',
        'innings_total_wickets',
        'next_wicket_method',
      ],
    },
    innings: {
      type: Number,
      required: true,
      min: 1,
      max: 4,
    },
    teamId: {
      type: String,
      default: null,
      trim: true,
    },
    over: {
      type: Number,
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    username: {
      type: String,
      default: 'Fan',
      trim: true,
    },
    option: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'locked', 'settled'],
      default: 'pending',
    },
    actualValue: {
      type: Number,
      default: null,
    },
    winningOption: {
      type: String,
      default: null,
    },
    outcome: {
      type: String,
      enum: ['exact', 'adjacent', 'miss', null],
      default: null,
    },
    pointsAwarded: {
      type: Number,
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

// Guarantees strictly ONE prediction per user per match & round (updates allowed only before lock).
predictionSchema.index({ matchId: 1, roundKey: 1, userId: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, roundKey: 1, option: 1 });
predictionSchema.index({ userId: 1, status: 1 });

const Prediction =
  mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);

module.exports = Prediction;
