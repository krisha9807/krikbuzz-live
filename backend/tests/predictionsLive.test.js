const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const predictionService = require('../src/services/prediction.service');
const leaderboardService = require('../src/services/leaderboard.service');
const PredictionRound = require('../src/models/PredictionRound');
const Prediction = require('../src/models/Prediction');
const OverSettlement = require('../src/models/OverSettlement');
const User = require('../src/models/User');
const wsManager = require('../src/ws/wsManager');
const liveCricketStream = require('../src/services/liveCricketStream.service');

const makeLiveMatch = (overrides = {}) => ({
  slug: 'india-vs-england',
  home: 'India',
  away: 'England',
  homeScore: '140/4',
  awayScore: '',
  status: 'live',
  isLive: true,
  statusText: '1st Innings',
  competition: 'T20I',
  currentInnings: 1,
  battingTeam: 'home',
  bowlingTeam: 'away',
  homeInnings: [{ index: 1, runs: 140, wickets: 4, overs: '15.0' }],
  awayInnings: [],
  ...overrides,
});

describe('Real-Time Cricket Predictions & Idempotent Settlement', () => {
  let mongoServer;
  let userA;
  let userB;
  let userC;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  beforeEach(async () => {
    await Promise.all([
      PredictionRound.deleteMany({}),
      Prediction.deleteMany({}),
      OverSettlement.deleteMany({}),
      User.deleteMany({}),
    ]);

    jest.spyOn(liveCricketStream, 'getLatestSnapshot').mockReturnValue({
      matches: [
        makeLiveMatch(),
        makeLiveMatch({
          slug: 'south-africa-vs-pakistan',
          home: 'South Africa',
          away: 'Pakistan',
          homeScore: '92/2',
          homeInnings: [{ index: 1, runs: 92, wickets: 2, overs: '11.0' }],
        }),
      ],
    });

    userA = await User.create({ name: 'Alice', email: 'alice@test.com', password: 'password123', role: 'fan' });
    userB = await User.create({ name: 'Bob', email: 'bob@test.com', password: 'password123', role: 'fan' });
    userC = await User.create({ name: 'Cara', email: 'cara@test.com', password: 'password123', role: 'fan' });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  test('scores exact = 10, adjacent = 3, incorrect = 0', () => {
    const opts = ['0-5', '6-10', '11-15', '16+'];
    expect(predictionService.scorePrediction(opts, '6-10', '6-10')).toEqual({
      outcome: 'exact',
      pointsAwarded: 10,
    });
    expect(predictionService.scorePrediction(opts, '11-15', '6-10')).toEqual({
      outcome: 'adjacent',
      pointsAwarded: 3,
    });
    expect(predictionService.scorePrediction(opts, '16+', '6-10')).toEqual({
      outcome: 'miss',
      pointsAwarded: 0,
    });
  });

  test('creates live rounds, prevents duplicates, allows updates before lock, and broadcasts participation', async () => {
    const wsSpy = jest.spyOn(wsManager, 'broadcastEvent');
    const win = await predictionService.getPredictionWindow('india-vs-england', userA._id);

    expect(win.enabled).toBe(true);
    expect(win.rounds.some((r) => r.type === 'next_over_runs' && r.enabled)).toBe(true);
    expect(win.rounds.some((r) => r.type === 'innings_total_runs' && r.enabled)).toBe(true);
    expect(win.rounds.some((r) => r.type === 'innings_total_wickets' && r.enabled)).toBe(true);
    expect(win.rounds.some((r) => r.type === 'next_wicket_method' && !r.enabled)).toBe(true);

    // User A submits, then updates pick before lock -> still 1 participant
    await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_total_runs',
      option: '121-150',
    });
    await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_total_runs',
      option: '151-180',
    });
    await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userB._id), name: userB.name },
      roundKey: 'inn1_total_runs',
      option: '181+',
    });

    const count = await Prediction.countDocuments({
      matchId: 'india-vs-england',
      roundKey: 'inn1_total_runs',
    });
    expect(count).toBe(2);

    const updated = await predictionService.getPredictionWindow('india-vs-england', userA._id);
    const runsRound = updated.rounds.find((r) => r.roundKey === 'inn1_total_runs');
    expect(runsRound.totalParticipants).toBe(2);
    expect(runsRound.userPrediction.option).toBe('151-180');
    expect(runsRound.breakdown.find((b) => b.option === '151-180')).toEqual({
      option: '151-180',
      count: 1,
      percentage: 50,
    });

    expect(
      wsSpy.mock.calls.some((c) => c[1]?.type === 'prediction_participation_updated')
    ).toBe(true);
  });

  test('rejects submissions after deadline locks the round', async () => {
    await predictionService.getPredictionWindow('india-vs-england', userA._id);
    await PredictionRound.updateOne(
      { matchId: 'india-vs-england', roundKey: 'inn1_total_runs' },
      { $set: { deadlineAt: new Date(Date.now() - 5000) } }
    );

    await expect(
      predictionService.submitPrediction({
        matchId: 'india-vs-england',
        user: { id: String(userA._id), name: userA.name },
        roundKey: 'inn1_total_runs',
        option: '151-180',
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'ROUND_LOCKED' });
  });

  test('settles verified innings total idempotently and updates live leaderboard', async () => {
    await predictionService.getPredictionWindow('india-vs-england', userA._id);

    await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_total_runs',
      option: '151-180', // exact (168) -> 10 pts
    });
    await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userB._id), name: userB.name },
      roundKey: 'inn1_total_runs',
      option: '181+', // adjacent -> 3 pts
    });
    await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userC._id), name: userC.name },
      roundKey: 'inn1_total_runs',
      option: '0-120', // miss -> 0 pts
    });

    // Verified innings complete (all out for 168)
    const completedInningsMatch = makeLiveMatch({
      homeScore: '168/10',
      homeInnings: [{ index: 1, runs: 168, wickets: 10, overs: '19.4' }],
    });

    // Run sync TWICE to verify strict idempotency (zero duplicate points!)
    await predictionService.syncAndSettleMatchRounds(completedInningsMatch);
    await predictionService.syncAndSettleMatchRounds(completedInningsMatch);

    const ledgerCount = await OverSettlement.countDocuments({
      matchId: 'india-vs-england',
      roundKey: 'inn1_total_runs',
    });
    expect(ledgerCount).toBe(1);

    const lb = await leaderboardService.getLeaderboard('india-vs-england', userB._id);
    expect(lb.totalParticipants).toBe(3);
    expect(lb.pendingPredictionsCount).toBe(0);
    expect(
      lb.entries.map((e) => ({
        name: e.username,
        pts: e.totalPoints,
        accuracy: e.accuracyPercentage,
      }))
    ).toEqual([
      { name: 'Alice', pts: 10, accuracy: 100 },
      { name: 'Bob', pts: 3, accuracy: 0 },
      { name: 'Cara', pts: 0, accuracy: 0 },
    ]);
    expect(lb.currentUserPosition.rank).toBe(2);
    expect(lb.currentUserPosition.totalPoints).toBe(3);
    expect(lb.currentUserPosition.settledCount).toBe(1);

    // Ensure old demo records never leak into global leaderboard
    await Prediction.create({
      matchId: 'demo',
      roundKey: 'demo_round',
      type: 'next_over_runs',
      innings: 1,
      userId: userC._id,
      username: userC.name,
      option: '0-5',
      status: 'settled',
      outcome: 'exact',
      pointsAwarded: 999,
    });
    const globalLb = await leaderboardService.getLeaderboard('global', userA._id);
    expect(globalLb.entries.find((e) => e.userId === String(userC._id)).totalPoints).toBe(0);
  });

  test('marks over round unverified instead of faking results when exact snapshots are missing', async () => {
    await predictionService.getPredictionWindow('india-vs-england', userA._id);
    await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_over_16',
      option: '6-10',
    });

    // Jump straight from 15.0 to 17.3 (missing exact 16.0 boundary snapshot)
    const skippedOverMatch = makeLiveMatch({
      homeScore: '162/4',
      homeInnings: [{ index: 1, runs: 162, wickets: 4, overs: '17.3' }],
    });

    await predictionService.syncAndSettleMatchRounds(skippedOverMatch);

    const round = await PredictionRound.findOne({
      matchId: 'india-vs-england',
      roundKey: 'inn1_over_16',
    }).lean();
    expect(round.status).toBe('unverified');

    const pick = await Prediction.findOne({
      matchId: 'india-vs-england',
      roundKey: 'inn1_over_16',
      userId: userA._id,
    }).lean();
    expect(pick.pointsAwarded).toBeNull();
  });

  test('isolates predictions cleanly across multiple live matches', async () => {
    await predictionService.getPredictionWindow('india-vs-england', userA._id);
    await predictionService.getPredictionWindow('south-africa-vs-pakistan', userA._id);

    await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_total_runs',
      option: '181+',
    });
    await predictionService.submitPrediction({
      matchId: 'south-africa-vs-pakistan',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_total_runs',
      option: '121-150',
    });

    const w1 = await predictionService.getPredictionWindow('india-vs-england', userA._id);
    const w2 = await predictionService.getPredictionWindow('south-africa-vs-pakistan', userA._id);

    expect(w1.rounds.find((r) => r.roundKey === 'inn1_total_runs').userPrediction.option).toBe('181+');
    expect(w2.rounds.find((r) => r.roundKey === 'inn1_total_runs').userPrediction.option).toBe('121-150');
  });

  test('allows same user to submit over runs, total runs, AND total wickets in the same innings without E11000', async () => {
    await predictionService.getPredictionWindow('india-vs-england', userA._id);

    const overRes = await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_over_16',
      option: '6-10',
    });
    const runsRes = await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_total_runs',
      option: '151-180',
    });
    const wktsRes = await predictionService.submitPrediction({
      matchId: 'india-vs-england',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_total_wickets',
      option: '4-6',
    });

    expect(overRes.prediction.teamId).toBe('India');
    expect(runsRes.prediction.over).toBeNull();
    expect(wktsRes.prediction.over).toBeNull();

    // All 3 saved distinctly for the same user & same innings
    const userDocs = await Prediction.find({
      matchId: 'india-vs-england',
      userId: userA._id,
    }).lean();
    expect(userDocs).toHaveLength(3);

    // Next wicket method cleanly reports 503 (never 500!)
    await expect(
      predictionService.submitPrediction({
        matchId: 'india-vs-england',
        user: { id: String(userA._id), name: userA.name },
        roundKey: 'inn1_next_wicket_method',
        option: 'Caught',
      })
    ).rejects.toMatchObject({ statusCode: 503, code: 'PREDICTION_TYPE_UNAVAILABLE' });
  });

  test('handles upcoming, started, locked (never reopened), and completed overs accurately', async () => {
    expect(predictionService.hasOverStarted('45', 46)).toBe(false);
    expect(predictionService.hasOverStarted('45.0', 46)).toBe(false);
    expect(predictionService.hasOverStarted('45.1', 46)).toBe(true);
    expect(predictionService.hasOverCompleted('45.5', 46)).toBe(false);
    expect(predictionService.hasOverCompleted('46', 46)).toBe(true);

    // Match paused at End of day, overs = 45 -> Over 46 is upcoming & OPEN
    const pausedMatch = makeLiveMatch({
      slug: 'aus-test-match',
      statusText: 'End of day',
      homeInnings: [{ index: 1, runs: 109, wickets: 3, overs: '45' }],
    });
    jest.spyOn(liveCricketStream, 'getLatestSnapshot').mockReturnValue({
      matches: [pausedMatch],
    });

    const openWin = await predictionService.getPredictionWindow('aus-test-match', userA._id);
    expect(openWin.serverTime).toBeTruthy();
    expect(openWin.matchPaused).toBe(true);
    const over46 = openWin.rounds.find((r) => r.roundKey === 'inn1_over_46');
    expect(over46.status).toBe('open');

    // User can submit while Over 46 is genuinely upcoming
    await predictionService.submitPrediction({
      matchId: 'aus-test-match',
      user: { id: String(userA._id), name: userA.name },
      roundKey: 'inn1_over_46',
      option: '0-5',
    });

    // Once SportScore reports 45.1 ov, Over 46 has STARTED -> locks immediately with exact reason!
    const startedMatch = makeLiveMatch({
      slug: 'aus-test-match',
      statusText: 'Live',
      homeInnings: [{ index: 1, runs: 111, wickets: 3, overs: '45.1' }],
    });
    jest.spyOn(liveCricketStream, 'getLatestSnapshot').mockReturnValue({
      matches: [startedMatch],
    });

    await expect(
      predictionService.submitPrediction({
        matchId: 'aus-test-match',
        user: { id: String(userA._id), name: userA.name },
        roundKey: 'inn1_over_46',
        option: '6-10',
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'ROUND_LOCKED' });

    // Never reopened; exact lock reason persisted; next upcoming Over 47 opens automatically!
    const afterStart = await predictionService.getPredictionWindow('aus-test-match', userA._id);
    const lockedOver46 = afterStart.rounds.find((r) => r.roundKey === 'inn1_over_46');
    expect(lockedOver46.status).toBe('locked');
    expect(lockedOver46.lockReason).toMatch(/Over 46 has already started/i);
    expect(lockedOver46.userPrediction.option).toBe('0-5'); // Existing pick preserved!

    const openOver47 = afterStart.rounds.find((r) => r.roundKey === 'inn1_over_47');
    expect(openOver47).toBeTruthy();
    expect(openOver47.status).toBe('open');
  });
});
