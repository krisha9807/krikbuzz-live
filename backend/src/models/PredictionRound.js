const mongoose = require('mongoose');

const PREDICTION_TYPES = [
  'next_over_runs',
  'innings_total_runs',
  'innings_total_wickets',
  'next_wicket_method',
];

const predictionRoundSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    roundKey: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      required: true,
      enum: PREDICTION_TYPES,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    innings: {
      type: Number,
      required: true,
      min: 1,
      max: 4,
    },
    battingSide: {
      type: String,
      enum: ['home', 'away', null],
      default: null,
    },
    battingTeam: {
      type: String,
      default: '',
    },
    targetOver: {
      type: Number,
      default: null,
    },
    options: {
      type: [String],
      required: true,
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    settlementMode: {
      type: String,
      enum: ['verified_innings', 'verified_over_snapshot', 'ball_by_ball'],
      required: true,
    },
    status: {
      type: String,
      enum: ['open', 'locked', 'settled', 'unverified'],
      default: 'open',
      index: true,
    },
    deadlineAt: {
      type: Date,
      required: true,
    },
    startSnapshot: {
      runs: { type: Number, default: null },
      wickets: { type: Number, default: null },
      overs: { type: String, default: null },
      recordedAt: { type: Date, default: null },
    },
    endSnapshot: {
      runs: { type: Number, default: null },
      wickets: { type: Number, default: null },
      overs: { type: String, default: null },
      recordedAt: { type: Date, default: null },
    },
    verifiedValue: {
      type: Number,
      default: null,
    },
    winningOption: {
      type: String,
      default: null,
    },
    settlementNote: {
      type: String,
      default: '',
    },
    lockReason: {
      type: String,
      default: '',
    },
    deadlinePolicy: {
      type: String,
      default: '',
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    settledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'prediction_rounds',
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

predictionRoundSchema.index({ matchId: 1, roundKey: 1 }, { unique: true });

const PredictionRound =
  mongoose.models.PredictionRound ||
  mongoose.model('PredictionRound', predictionRoundSchema);

module.exports = PredictionRound;
module.exports.PREDICTION_TYPES = PREDICTION_TYPES;
