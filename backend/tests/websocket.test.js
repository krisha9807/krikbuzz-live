process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_only_jwt_secret_key_that_is_over_32_characters_long';

const http = require('http');
const mongoose = require('mongoose');
const WebSocket = require('ws');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const Match = require('../src/models/Match');
const Ball = require('../src/models/Ball');
const { SimulatorService, DEMO_MATCH_ID } = require('../src/services/simulator.service');
const { MatchWebSocketManager } = require('../src/ws/wsManager');

let mongoServer;
let server;
let port;
let wsManager;
let simulator;

const connectWsClient = (query) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws${query}`);
    const received = [];
    const control = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        received.push(msg);
      } else {
        control.push(msg);
      }
    });

    ws.once('open', () => resolve({ ws, received, control }));
    ws.once('error', reject);
  });

const waitFor = (predicate, timeoutMs = 5000, stepMs = 20) =>
  new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      if (predicate()) return resolve();
      if (Date.now() - start > timeoutMs) {
        return reject(new Error('Timed out waiting for condition.'));
      }
      return setTimeout(check, stepMs);
    };
    check();
  });

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

beforeEach(async () => {
  await Ball.deleteMany({});
  await Match.deleteMany({});

  const app = createApp();
  server = http.createServer(app);
  wsManager = new MatchWebSocketManager({ heartbeatIntervalMs: 60000 });
  wsManager.attach(server);

  simulator = new SimulatorService({
    onBallPersisted: (ball) => wsManager.broadcastBall(ball),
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

describe('Phase 4 Native WebSocket (/ws)', () => {
  test('50 simultaneous clients receive every persisted ball in ascending seq order under 1s', async () => {
    const clientCount = 50;
    const clients = await Promise.all(
      Array.from({ length: clientCount }, () =>
        connectWsClient(`?matchId=${DEMO_MATCH_ID}&since=0`)
      )
    );

    await waitFor(() =>
      clients.every((c) => c.control.some((m) => m.type === 'replay_complete'))
    );

    const ballCount = 5;
    const sendStart = Date.now();
    for (let i = 0; i < ballCount; i += 1) {
      await simulator.generateNextBall({
        extraType: 'none',
        batterRuns: i % 4,
        extraRuns: 0,
        wicket: false,
      });
    }

    await waitFor(() =>
      clients.every((c) => c.received.length === ballCount)
    );
    const totalLatencyMs = Date.now() - sendStart;

    expect(totalLatencyMs).toBeLessThan(1000);

    for (const c of clients) {
      const seqs = c.received.map((m) => m.seq);
      expect(seqs).toEqual([1, 2, 3, 4, 5]);
      expect(c.received[0].type).toBe('ball');
      expect(c.received[0].ball).toMatchObject({
        matchId: DEMO_MATCH_ID,
        seq: 1,
      });
      c.ws.close();
    }

    await waitFor(() => wsManager.getStats().totalClients === 0);
  });

  test('disconnect & reconnect replays exact missed balls in ascending order without duplicates', async () => {
    const client1 = await connectWsClient(`?matchId=${DEMO_MATCH_ID}&since=0`);
    await waitFor(() => client1.control.some((m) => m.type === 'replay_complete'));

    // Deliver balls 1 & 2 while connected
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 1, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    await waitFor(() => client1.received.length === 2);

    const lastSeenSeq = client1.received[client1.received.length - 1].seq;
    expect(lastSeenSeq).toBe(2);
    client1.ws.close();
    await waitFor(() => wsManager.getStats().totalClients === 0);

    // Deliver balls 3, 4, 5 while disconnected
    await simulator.generateNextBall({ extraType: 'wide', batterRuns: 0, extraRuns: 1, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 6, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: true, wicketType: 'bowled' });

    // Reconnect with since=2
    const client2 = await connectWsClient(`?matchId=${DEMO_MATCH_ID}&since=${lastSeenSeq}`);
    await waitFor(() => client2.control.some((m) => m.type === 'replay_complete'));

    // Receive live ball 6
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 2, extraRuns: 0, wicket: false });
    await waitFor(() => client2.received.length === 4);

    const seqs = client2.received.map((m) => m.seq);
    expect(seqs).toEqual([3, 4, 5, 6]);
    expect(client2.received.slice(0, 3).every((m) => m.replayed === true)).toBe(true);
    expect(client2.received[3].replayed).toBe(false);
    client2.ws.close();
  });

  test('replay/live race condition buffers concurrent live events without loss or duplicates', async () => {
    // Reconfigure manager with deterministic replay delay
    await wsManager.close();
    wsManager = new MatchWebSocketManager({ replayDelayMs: 120, heartbeatIntervalMs: 60000 });
    wsManager.attach(server);
    simulator.setBallListener((ball) => wsManager.broadcastBall(ball));

    // Persist historical balls 1..3
    for (let i = 0; i < 3; i += 1) {
      await simulator.generateNextBall({ extraType: 'none', batterRuns: 1, extraRuns: 0, wicket: false });
    }

    // Connect client requesting replay since=0 (stays in REPLAYING for ~120ms)
    const client = await connectWsClient(`?matchId=${DEMO_MATCH_ID}&since=0`);

    // Fire live balls 4 & 5 RIGHT IN THE MIDDLE of historical replay!
    await new Promise((resolve) => setTimeout(resolve, 30));
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 6, extraRuns: 0, wicket: false });

    await waitFor(() => client.control.some((m) => m.type === 'replay_complete'));

    // Fire live ball 6 after replay completes
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 2, extraRuns: 0, wicket: false });
    await waitFor(() => client.received.length === 6);

    const seqs = client.received.map((m) => m.seq);
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6]);
    // Ensure strictly zero duplicates
    expect(new Set(seqs).size).toBe(6);

    const replayDone = client.control.find((m) => m.type === 'replay_complete');
    expect(replayDone.lastSeq).toBe(5);
    client.ws.close();
  });

  test('rejects malformed upgrade connections safely and cleans up heartbeat-dead clients', async () => {
    await expect(
      new Promise((resolve, reject) => {
        const bad = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=-1`);
        bad.once('open', () => reject(new Error('Should have been rejected')));
        bad.once('unexpected-response', (_req, res) => {
          expect(res.statusCode).toBe(400);
          res.resume();
          resolve();
        });
      })
    ).resolves.toBeUndefined();

    // Verify malformed inbound JSON does not crash server
    const client = await connectWsClient(`?matchId=${DEMO_MATCH_ID}&since=0`);
    await waitFor(() => client.control.some((m) => m.type === 'replay_complete'));
    client.ws.send('{not-json');
    await waitFor(() =>
      client.control.some((m) => m.type === 'error' && m.code === 'MALFORMED_JSON')
    );

    // Manually trigger two heartbeat cycles without pong response check
    for (const room of wsManager.rooms.values()) {
      for (const state of room) {
        state.ws.isAlive = false;
      }
    }
    wsManager.runHeartbeat();
    await waitFor(() => wsManager.getStats().totalClients === 0);
    expect(wsManager.getStats().metrics.terminatedDeadClients).toBe(1);
  });

  test('rejects disallowed browser Origin header with HTTP 403 (CSWSH protection)', async () => {
    await expect(
      new Promise((resolve, reject) => {
        const evil = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
          headers: { origin: 'https://evil-attacker.example' },
        });
        evil.once('open', () => reject(new Error('Disallowed origin should have been blocked')));
        evil.once('unexpected-response', (_req, res) => {
          expect(res.statusCode).toBe(403);
          res.resume();
          resolve();
        });
      })
    ).resolves.toBeUndefined();
  });
});
