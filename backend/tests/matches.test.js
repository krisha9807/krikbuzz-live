process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_only_jwt_secret_key_that_is_over_32_characters_long';

const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const Match = require('../src/models/Match');
const Ball = require('../src/models/Ball');
const { SimulatorService, DEMO_MATCH_ID } = require('../src/services/simulator.service');

let mongoServer;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = createApp();
});

afterEach(async () => {
  await Ball.deleteMany({});
  await Match.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('Phase 3 Matches, Ball Persistence & Simulator', () => {
  test('persists deliveries with strictly increasing seq and serves /balls?since=N ascending', async () => {
    const sim = new SimulatorService();
    await sim.ensureDemoMatch();

    await sim.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    await sim.generateNextBall({ extraType: 'wide', batterRuns: 0, extraRuns: 1, wicket: false });
    await sim.generateNextBall({ extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: true, wicketType: 'caught' });
    await sim.generateNextBall({ extraType: 'leg_bye', batterRuns: 0, extraRuns: 2, wicket: false });

    const allRes = await request(app).get('/api/matches/demo/balls?since=0');
    expect(allRes.status).toBe(200);
    expect(allRes.body.lastSeq).toBe(4);
    expect(allRes.body.balls.map((b) => b.seq)).toEqual([1, 2, 3, 4]);

    const deltaRes = await request(app).get('/api/matches/demo/balls?since=2');
    expect(deltaRes.status).toBe(200);
    expect(deltaRes.body.balls.map((b) => b.seq)).toEqual([3, 4]);

    const matchesRes = await request(app).get('/api/matches');
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches).toHaveLength(1);
    const demo = matchesRes.body.matches[0];
    expect(demo.matchId).toBe(DEMO_MATCH_ID);
    expect(demo.currentScore).toBe(7); // 4 + 1 (wd) + 0 (W) + 2 (lb)
    expect(demo.wickets).toBe(1);
    expect(demo.legalBalls).toBe(3); // wide does not advance legal ball count
    expect(demo.overs).toBe('0.3');
    expect(demo.lastSeq).toBe(4);
  });

  test('prevents multiple simulator instances via cross-process MongoDB lease', async () => {
    const simA = new SimulatorService();
    const simB = new SimulatorService();

    await simA.ensureDemoMatch();
    expect(await simA.acquireLease()).toBe(true);
    expect(await simB.acquireLease()).toBe(false);

    await simA.releaseLease();
    expect(await simB.acquireLease()).toBe(true);
    await simB.releaseLease();
  });

  test('resumes correctly after simulated server restart without resetting seq or score', async () => {
    const simBefore = new SimulatorService();
    await simBefore.ensureDemoMatch();
    await simBefore.generateNextBall({ extraType: 'none', batterRuns: 6, extraRuns: 0, wicket: false });
    await simBefore.generateNextBall({ extraType: 'none', batterRuns: 1, extraRuns: 0, wicket: false });

    // Corrupt cached match doc score/lastSeq to prove restart reconciles from Ball collection
    await Match.updateOne(
      { matchId: DEMO_MATCH_ID },
      { $set: { currentScore: 0, lastSeq: 0, legalBalls: 0 } }
    );

    const simAfterRestart = new SimulatorService();
    await simAfterRestart.ensureDemoMatch();
    const { ball } = await simAfterRestart.generateNextBall({
      extraType: 'none',
      batterRuns: 2,
      extraRuns: 0,
      wicket: false,
    });

    expect(ball.seq).toBe(3);
    expect(ball.scoreAfter.currentScore).toBe(9);
    expect(ball.scoreAfter.overs).toBe('0.3');
  });

  test('rejects invalid since query param with 400', async () => {
    const sim = new SimulatorService();
    await sim.ensureDemoMatch();

    const res = await request(app).get('/api/matches/demo/balls?since=-5');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
