process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_only_jwt_secret_key_that_is_over_32_characters_long';
process.env.BCRYPT_ROUNDS = '4';
process.env.COMMENTARY_AUTO_ENQUEUE = 'false';
process.env.SUMMARY_AUTO_GENERATE = 'false';

const http = require('http');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const WebSocket = require('ws');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const User = require('../src/models/User');
const Match = require('../src/models/Match');
const Ball = require('../src/models/Ball');
const InningsSummary = require('../src/models/InningsSummary');
const { SimulatorService, DEMO_MATCH_ID } = require('../src/services/simulator.service');
const { MatchWebSocketManager } = require('../src/ws/wsManager');
const { RedisEventBus, BALL_CHANNEL_PREFIX } = require('../src/services/redisBus.service');
const { setSummaryFormatter } = require('../src/services/ai/summary.service');

let mongoServer;
let app;
let simulator;
let fanToken;
let adminToken;

/**
 * In-memory Pub/Sub broker replicating Redis PSUBSCRIBE behavior across two
 * independent RedisEventBus + MatchWebSocketManager backend instances.
 */
class MockPubSubBroker {
  constructor() {
    this.buses = [];
  }

  register(bus, instanceId) {
    bus.instanceId = instanceId;
    this.buses.push(bus);

    bus.publishBall = async (matchId, ballData) => {
      const channel = `${BALL_CHANNEL_PREFIX}${matchId}`;
      const raw = JSON.stringify({
        originInstanceId: bus.instanceId,
        matchId,
        ball: ballData,
      });
      for (const target of this.buses) {
        target.handleIncomingMessage(channel, raw);
      }
      return true;
    };

    bus.publishEvent = async (matchId, payload) => {
      const channel = `krikbuzz:events:${matchId}`;
      const raw = JSON.stringify({
        originInstanceId: bus.instanceId,
        matchId,
        payload,
      });
      for (const target of this.buses) {
        target.handleIncomingMessage(channel, raw);
      }
      return true;
    };
  }
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = createApp();
});

beforeEach(async () => {
  setSummaryFormatter(null);
  delete process.env.GEMINI_API_KEY;
  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    InningsSummary.deleteMany({}),
  ]);

  simulator = new SimulatorService();
  await simulator.ensureDemoMatch();

  const fanRes = await request(app).post('/api/auth/signup').send({
    name: 'Fan One',
    email: 'fan1@example.com',
    password: 'Password123',
  });
  fanToken = fanRes.body.token;

  const adminHash = await bcrypt.hash('AdminPass123!', 4);
  await User.create({
    name: 'Admin One',
    email: 'admin1@example.com',
    password: adminHash,
    role: 'admin',
  });
  const adminRes = await request(app).post('/api/auth/login').send({
    email: 'admin1@example.com',
    password: 'AdminPass123!',
  });
  adminToken = adminRes.body.token;
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Bonus Features (G1 Redis Pub/Sub & G2 AI Innings Summary)', () => {
  test('Bonus G1: RedisEventBus stays disabled by default and suppresses self-echo messages', async () => {
    const bus = new RedisEventBus({ enabled: false, instanceId: 'node_A' });
    const connectRes = await bus.connect();
    expect(connectRes.status).toBe('disabled');

    const remoteReceived = [];
    bus.setHandlers({ onRemoteBall: (b) => remoteReceived.push(b) });

    // Own origin message must be ignored
    bus.handleIncomingMessage(
      `${BALL_CHANNEL_PREFIX}demo`,
      JSON.stringify({ originInstanceId: 'node_A', matchId: 'demo', ball: { seq: 1 } })
    );
    expect(remoteReceived).toHaveLength(0);

    // Other instance message must be delivered
    bus.handleIncomingMessage(
      `${BALL_CHANNEL_PREFIX}demo`,
      JSON.stringify({ originInstanceId: 'node_B', matchId: 'demo', ball: { seq: 2 } })
    );
    expect(remoteReceived).toHaveLength(1);
    expect(remoteReceived[0].seq).toBe(2);
  });

  test('Bonus G1: two WebSocket backend instances synchronize persisted balls via Pub/Sub with zero duplicates', async () => {
    const serverA = http.createServer(createApp());
    const serverB = http.createServer(createApp());
    const wsA = new MatchWebSocketManager({ heartbeatIntervalMs: 60000 });
    const wsB = new MatchWebSocketManager({ heartbeatIntervalMs: 60000 });

    const broker = new MockPubSubBroker();
    const busA = new RedisEventBus({ enabled: false });
    const busB = new RedisEventBus({ enabled: false });
    broker.register(busA, 'instance_A');
    broker.register(busB, 'instance_B');

    wsA.setEventBus(busA);
    wsB.setEventBus(busB);
    wsA.attach(serverA);
    wsB.attach(serverB);

    await new Promise((r) => serverA.listen(0, '127.0.0.1', r));
    await new Promise((r) => serverB.listen(0, '127.0.0.1', r));

    const portA = serverA.address().port;
    const portB = serverB.address().port;

    const receivedA = [];
    const receivedB = [];
    const clientA = new WebSocket(`ws://127.0.0.1:${portA}/ws?matchId=${DEMO_MATCH_ID}&since=0`);
    const clientB = new WebSocket(`ws://127.0.0.1:${portB}/ws?matchId=${DEMO_MATCH_ID}&since=0`);

    await Promise.all([
      new Promise((r) => clientA.once('open', r)),
      new Promise((r) => clientB.once('open', r)),
    ]);

    clientA.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'ball') receivedA.push(m.seq);
    });
    clientB.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'ball') receivedB.push(m.seq);
    });

    await new Promise((r) => setTimeout(r, 50));

    // Persist balls and broadcast ONLY from Instance A!
    const { ball: b1 } = await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    wsA.broadcastBall(b1);
    const { ball: b2 } = await simulator.generateNextBall({ extraType: 'none', batterRuns: 6, extraRuns: 0, wicket: false });
    wsA.broadcastBall(b2);

    await new Promise((r) => setTimeout(r, 80));

    expect(receivedA).toEqual([1, 2]);
    expect(receivedB).toEqual([1, 2]);
    expect(wsB.getStats().metrics.remoteDeliveries).toBe(2);

    clientA.close();
    clientB.close();
    await wsA.close();
    await wsB.close();
    await new Promise((r) => serverA.close(r));
    await new Promise((r) => serverB.close(r));
  });

  test('Bonus G2: generates & persists AI innings summary with strictly 3 verified highlights (admin-only)', async () => {
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 6, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: true, wicketType: 'bowled' });

    // RBAC checks
    expect((await request(app).post(`/api/matches/${DEMO_MATCH_ID}/summary/generate`)).status).toBe(401);
    expect(
      (await request(app)
        .post(`/api/matches/${DEMO_MATCH_ID}/summary/generate`)
        .set('Authorization', `Bearer ${fanToken}`)).status
    ).toBe(403);

    setSummaryFormatter(async (payload) =>
      JSON.stringify({
        summary: `${payload.battingTeam} reached ${payload.score}/${payload.wickets} in ${payload.overs} overs.`,
        highlights: payload.highlights.map((h) => ({
          title: h.title,
          detail: h.detail,
        })),
      })
    );

    const createRes = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/summary/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ innings: 1 });

    expect(createRes.status).toBe(201);
    expect(createRes.body.summary.aiGenerated).toBe(true);
    expect(createRes.body.summary.highlights).toHaveLength(3);
    expect(createRes.body.summary.score).toBe(10);
    expect(createRes.body.summary.wickets).toBe(1);

    // Every cited ballSeq must actually exist in MongoDB
    const persistedSeqs = new Set((await Ball.find({ matchId: DEMO_MATCH_ID }).lean()).map((b) => b.seq));
    for (const h of createRes.body.summary.highlights) {
      for (const seq of h.ballSeqs) {
        expect(persistedSeqs.has(seq)).toBe(true);
      }
    }

    // Public GET reads persisted summary
    const getRes = await request(app).get(`/api/matches/${DEMO_MATCH_ID}/summary?innings=1`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.summaries).toHaveLength(1);
    expect(getRes.body.summaries[0].highlights).toHaveLength(3);
  });

  test('Bonus G2: falls back cleanly to 3 verified DB highlights when Gemini fails & schema enforces length 3', async () => {
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 2, extraRuns: 0, wicket: false });

    // No GEMINI_API_KEY and no custom formatter -> deterministic fallback with strictly 3 highlights
    const res = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/summary/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ innings: 1 });

    expect(res.status).toBe(201);
    expect(res.body.summary.aiGenerated).toBe(false);
    expect(res.body.summary.highlights).toHaveLength(3);

    // Mongoose schema rejects non-3 highlight count
    await expect(
      InningsSummary.create({
        matchId: 'bad',
        cycleNumber: 1,
        innings: 1,
        battingTeam: 'IND',
        score: 2,
        wickets: 0,
        overs: '0.1',
        runRate: 12,
        summary: 'Short summary',
        highlights: [{ title: 'Only one', detail: 'Invalid count', category: 'TEAM' }],
      })
    ).rejects.toThrow(/strictly 3/i);
  });
});
