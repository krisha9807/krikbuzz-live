const mongoose = require('mongoose');

const highlightSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    detail: {
      type: String,
      required: true,
      trim: true,
      maxlength: 280,
    },
    category: {
      type: String,
      enum: ['BATTING', 'BOWLING', 'WICKET', 'POWERPLAY', 'TURNING_POINT', 'EXTRAS', 'TEAM'],
      default: 'TEAM',
    },
    oversRef: {
      type: String,
      default: '',
    },
    ballSeqs: {
      type: [Number],
      default: [],
    },
  },
  { _id: false }
);

const inningsSummarySchema = new mongoose.Schema(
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
    battingTeam: {
      type: String,
      required: true,
    },
    score: {
      type: Number,
      required: true,
    },
    wickets: {
      type: Number,
      required: true,
    },
    overs: {
      type: String,
      required: true,
    },
    runRate: {
      type: Number,
      required: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    highlights: {
      type: [highlightSchema],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 3,
        message: 'Innings summary must contain strictly 3 verified highlights.',
      },
    },
    aiGenerated: {
      type: Boolean,
      default: false,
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

inningsSummarySchema.index(
  { matchId: 1, cycleNumber: 1, innings: 1 },
  { unique: true }
);

const InningsSummary =
  mongoose.models.InningsSummary ||
  mongoose.model('InningsSummary', inningsSummarySchema);

module.exports = InningsSummary;
