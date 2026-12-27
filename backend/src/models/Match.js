const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    shortName: { type: String, required: true, trim: true, uppercase: true },
    colorHex: { type: String, default: '#16A34A' },
    players: { type: [String], default: [] },
  },
  { _id: false }
);

const extrasSchema = new mongoose.Schema(
  {
    total: { type: Number, default: 0 },
    wides: { type: Number, default: 0 },
    noBalls: { type: Number, default: 0 },
    byes: { type: Number, default: 0 },
    legByes: { type: Number, default: 0 },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    teams: {
      home: { type: teamSchema, required: true },
      away: { type: teamSchema, required: true },
    },
    innings: {
      type: Number,
      enum: [1, 2],
      default: 1,
    },
    status: {
      type: String,
      enum: ['UPCOMING', 'LIVE', 'INNINGS_BREAK', 'COMPLETED'],
      default: 'LIVE',
    },
    battingTeam: {
      type: String,
      enum: ['home', 'away'],
      default: 'home',
    },
    bowlingTeam: {
      type: String,
      enum: ['home', 'away'],
      default: 'away',
    },
    currentScore: {
      type: Number,
      default: 0,
      min: 0,
    },
    wickets: {
      type: Number,
      default: 0,
      min: 0,
      max: 10,
    },
    legalBalls: {
      type: Number,
      default: 0,
      min: 0,
    },
    overs: {
      type: String,
      default: '0.0',
    },
    runRate: {
      type: Number,
      default: 0,
    },
    totalOvers: {
      type: Number,
      default: 20,
      min: 1,
      max: 50,
    },
    target: {
      type: Number,
      default: null,
    },
    extras: {
      type: extrasSchema,
      default: () => ({}),
    },
    striker: { type: String, default: '' },
    nonStriker: { type: String, default: '' },
    currentBowler: { type: String, default: '' },
    lastBowler: { type: String, default: '' },
    lastSeq: {
      type: Number,
      default: 0,
      min: 0,
    },
    cycleNumber: {
      type: Number,
      default: 1,
      min: 1,
    },
    result: {
      type: String,
      default: null,
    },
    isSimulated: {
      type: Boolean,
      default: false,
    },
    provider: {
      type: String,
      default: 'sportscore',
      trim: true,
    },
    providerMatchId: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    // Cross-process simulator lease fields
    simulatorOwnerId: {
      type: String,
      default: null,
      select: false,
    },
    simulatorLeaseUntil: {
      type: Date,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.simulatorOwnerId;
        delete ret.simulatorLeaseUntil;
        return ret;
      },
    },
  }
);

matchSchema.methods.toPublicJSON = function toPublicJSON(overrides = {}) {
  return {
    matchId: this.matchId,
    title: this.title,
    teams: this.teams,
    innings: this.innings,
    status: this.status,
    battingTeam: this.battingTeam,
    bowlingTeam: this.bowlingTeam,
    currentScore: this.currentScore,
    wickets: this.wickets,
    legalBalls: this.legalBalls,
    overs: this.overs,
    runRate: this.runRate,
    totalOvers: this.totalOvers,
    target: this.target,
    extras: this.extras,
    striker: this.striker,
    nonStriker: this.nonStriker,
    currentBowler: this.currentBowler,
    lastSeq: this.lastSeq,
    cycleNumber: this.cycleNumber,
    result: this.result,
    isSimulated: this.isSimulated,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
    ...overrides,
  };
};

const Match = mongoose.models.Match || mongoose.model('Match', matchSchema);

module.exports = Match;
