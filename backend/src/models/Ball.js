const mongoose = require('mongoose');

const EXTRA_TYPES = ['none', 'wide', 'no_ball', 'bye', 'leg_bye'];
const WICKET_TYPES = [
  'bowled',
  'caught',
  'lbw',
  'run_out',
  'stumped',
  'hit_wicket',
];

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    seq: {
      type: Number,
      required: true,
      min: 1,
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
    overNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    ballNumber: {
      type: Number,
      required: true,
      min: 0,
      max: 6,
    },
    oversDisplay: {
      type: String,
      required: true,
    },
    batter: {
      type: String,
      required: true,
      trim: true,
    },
    bowler: {
      type: String,
      required: true,
      trim: true,
    },
    batterRuns: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    extraRuns: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    extraType: {
      type: String,
      enum: EXTRA_TYPES,
      default: 'none',
    },
    totalRuns: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    wicket: {
      type: Boolean,
      required: true,
      default: false,
    },
    wicketType: {
      type: String,
      enum: [...WICKET_TYPES, null],
      default: null,
    },
    dismissedBatter: {
      type: String,
      default: null,
    },
    isLegalDelivery: {
      type: Boolean,
      required: true,
    },
    label: {
      type: String,
      required: true,
    },
    commentaryStatus: {
      type: String,
      enum: ['pending', 'processing', 'ready', 'failed', 'fallback'],
      default: 'pending',
    },
    commentary: {
      type: String,
      default: '',
    },
    commentaryAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    commentaryError: {
      type: String,
      default: null,
    },
    commentaryUpdatedAt: {
      type: Date,
      default: null,
    },
    scoreAfter: {
      currentScore: { type: Number, required: true },
      wickets: { type: Number, required: true },
      legalBalls: { type: Number, required: true },
      overs: { type: String, required: true },
      runRate: { type: Number, required: true },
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

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycleNumber: 1, innings: 1, seq: 1 });

const Ball = mongoose.models.Ball || mongoose.model('Ball', ballSchema);

module.exports = Ball;
module.exports.EXTRA_TYPES = EXTRA_TYPES;
module.exports.WICKET_TYPES = WICKET_TYPES;
