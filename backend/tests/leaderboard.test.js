process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_only_jwt_secret_key_that_is_over_32_characters_long';
process.env.BCRYPT_ROUNDS = '4';

const http = require('http');
const mongoose = require('mongoose');
const request = require('supertest');
const WebSocket = require('ws');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const User = require('../src/models/User');
const Match = require('../src/models/Match');
const Ball = require('../src/models/Ball');
const Prediction = require('../src/models/Prediction');
const OverSettlement = require('../src/models/OverSettlement');
const { SimulatorService, DEMO_MATCH_ID } = require('../src/services/simulator.service');
const { settleOverPredictions } = require('../src/services/prediction.service');
const { compareLeaderboardEntries } = require('../src/services/leaderboard.service');
const { MatchWebSocketManager } = require('../src/ws/wsManager');

let mongoServer;
let app;
let server;
let port;
let wsManager;
let simulator;

const signupFan = async (name, email) => {
  const res = await request(app).post('/api/auth/signup').send({
    name,
    email,
    password: 'Password123',
  });
  return { token: res.body.token, user: res.body.user };
};

const bowlOver = async (sim, runsPerBall) => {
  for (const runs of runsPerBall) {
    await sim.generateNextBall({
      extraType: 'none',
      batterRuns: runs,
      extraRuns: 0,
      wicket: false,
    });
  }
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    Prediction.deleteMany({}),
    OverSettlement.deleteMany({}),
  ]);

  app = createApp();
  server = http.createServer(app);
  wsManager = new MatchWebSocketManager({ heartbeatIntervalMs: 60000 });
  wsManager.attach(server);

  simulator = new SimulatorService({
    onBallPersisted: (ball) => wsManager.broadcastBall(ball),
    onMatchEvent: (matchId, payload) => wsManager.broadcastEvent(matchId, payload),
  });
  await simulator.ensureDemoMatch();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});

afterEach(async () => {
  if (wsManager) await wsManager.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Phase 6 Live Prediction Leaderboard', () => {
  test('pure comparator applies deterministic tie-breakers', () => {
    const entries = [
      { userId: 'u4', usernameLower: 'dave', totalPoints: 10, correctPredictions: 1, totalPredictions: 2, lastScoredAt: '2026-01-01T10:00:00Z' },
      { userId: 'u3', usernameLower: 'charlie', totalPoints: 10, correctPredictions: 1, totalPredictions: 1, lastScoredAt: '2026-01-01T10:05:00Z' },
      { userId: 'u2', usernameLower: 'bob', totalPoints: 10, correctPredictions: 1, totalPredictions: 1, lastScoredAt: '2026-01-01T10:00:00Z' },
      { userId: 'u1', usernameLower: 'alice', totalPoints: 10, correctPredictions: 1, totalPredictions: 1, lastScoredAt: '2026-01-01T10:00:00Z' },
      { userId: 'u5', usernameLower: 'eve', totalPoints: 13, correctPredictions: 1, totalPredictions: 2, lastScoredAt: '2026-01-01T10:10:00Z' },
    ];

    entries.sort(compareLeaderboardEntries);
    expect(entries.map((e) => e.usernameLower)).toEqual([
      'eve',     // 13 pts (highest points)
      'alice',   // 10 pts, 1/1, earliest, alpha before bob
      'bob',     // 10 pts, 1/1, earliest
      'charlie', // 10 pts, 1/1, later timestamp
      'dave',    // 10 pts, 1/2 (more attempts)
    ]);
  });

  test('ranks players accurately from MongoDB, resolves ties, prevents duplicate scoring, and broadcasts via WS', async () => {
    const alice = await signupFan('Alice', 'alice@example.com');
    const bob = await signupFan('Bob', 'bob@example.com');
    const carol = await signupFan('Carol', 'carol@example.com');

    // Connect a native WebSocket client to capture leaderboard_updated broadcast
    const wsEvents = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${DEMO_MATCH_ID}&since=0`);
    await new Promise((resolve) => ws.once('open', resolve));
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'leaderboard_updated') {
        wsEvents.push(msg);
      }
    });

    // Over 1 predictions (actual will be 8 -> "6-10")
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' }); // +10 exact
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' }); // +3 adjacent
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${carol.token}`)
      .send({ innings: 1, over: 1, bucket: '11+' }); // +3 adjacent

    // Over 2 predictions (actual will be 4 -> "0-5")
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ innings: 1, over: 2, bucket: '6-10' }); // +3 adjacent -> Alice total 13 (1 exact, 2 total)
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ innings: 1, over: 2, bucket: '0-5' }); // +10 exact -> Bob total 13 (1 exact, 2 total)
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${carol.token}`)
      .send({ innings: 1, over: 2, bucket: '11+' }); // +0 miss -> Carol total 3 (0 exact, 2 total)

    // Complete Over 1 (8 runs) & Over 2 (4 runs)
    await bowlOver(simulator, [4, 2, 1, 1, 0, 0]);
    await bowlOver(simulator, [1, 1, 1, 1, 0, 0]);

    // Attempt duplicate settlement on Over 1 and Over 2
    await Promise.all([
      settleOverPredictions({ matchId: DEMO_MATCH_ID, cycleNumber: 1, innings: 1, over: 1 }),
      settleOverPredictions({ matchId: DEMO_MATCH_ID, cycleNumber: 1, innings: 1, over: 2 }),
    ]);

    // Verify REST API with Bob authenticated (includes currentUserPosition)
    const lbRes = await request(app)
      .get(`/api/matches/${DEMO_MATCH_ID}/leaderboard`)
      .set('Authorization', `Bearer ${bob.token}`);

    expect(lbRes.status).toBe(200);
    expect(lbRes.body.totalPlayers).toBe(3);
    expect(lbRes.body.leaderboard.map((e) => ({
      rank: e.rank,
      username: e.username,
      totalPoints: e.totalPoints,
      correctPredictions: e.correctPredictions,
      totalPredictions: e.totalPredictions,
    }))).toEqual([
      { rank: 1, username: 'Alice', totalPoints: 13, correctPredictions: 1, totalPredictions: 2 },
      { rank: 2, username: 'Bob', totalPoints: 13, correctPredictions: 1, totalPredictions: 2 },
      { rank: 3, username: 'Carol', totalPoints: 3, correctPredictions: 0, totalPredictions: 2 },
    ]);
    expect(lbRes.body.currentUserPosition).toMatchObject({
      rank: 2,
      username: 'Bob',
      totalPoints: 13,
    });

    // Wait briefly for WS event flush
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(wsEvents.length).toBeGreaterThanOrEqual(2);
    const latestBroadcast = wsEvents[wsEvents.length - 1];
    expect(latestBroadcast.over).toBe(2);
    expect(latestBroadcast.leaderboard[0]).toMatchObject({
      rank: 1,
      username: 'Alice',
      totalPoints: 13,
    });

    ws.close();
  });

  test('returns 404 for unknown match leaderboard', async () => {
    const res = await request(app).get('/api/matches/does-not-exist/leaderboard');
    expect(res.status).toBe(404);
  });
});
