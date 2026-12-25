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
const ChatMessage = require('../src/models/ChatMessage');
const { SimulatorService, DEMO_MATCH_ID } = require('../src/services/simulator.service');
const { MatchWebSocketManager } = require('../src/ws/wsManager');
const { setChatBroadcaster } = require('../src/controllers/chat.controller');
const { setModerationHandler, parseModerationJSON } = require('../src/services/moderation.service');
const { chatRateLimiter } = require('../src/middleware/chatRateLimit');

let mongoServer;
let app;
let server;
let port;
let wsManager;
let fanAToken;
let fanBToken;

const signupFan = async (name, email) => {
  const res = await request(app).post('/api/auth/signup').send({
    name,
    email,
    password: 'Password123',
  });
  return res.body.token;
};

const connectChatClient = () =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${DEMO_MATCH_ID}&since=0`);
    const chatEvents = [];
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'chat_message') {
        chatEvents.push(msg);
      }
    });
    ws.once('open', () => resolve({ ws, chatEvents }));
    ws.once('error', reject);
  });

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    ChatMessage.deleteMany({}),
  ]);
  chatRateLimiter.reset();
  setModerationHandler(null);
  delete process.env.GEMINI_API_KEY;

  app = createApp();
  server = http.createServer(app);
  wsManager = new MatchWebSocketManager({ heartbeatIntervalMs: 60000 });
  wsManager.attach(server);
  setChatBroadcaster((matchId, payload) => wsManager.broadcastEvent(matchId, payload));

  const sim = new SimulatorService();
  await sim.ensureDemoMatch();

  fanAToken = await signupFan('Aarav', 'aarav@example.com');
  fanBToken = await signupFan('Maya', 'maya@example.com');

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});

afterEach(async () => {
  setModerationHandler(null);
  if (wsManager) await wsManager.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Phase 7 Real-Time Fan Chat & AI Moderation', () => {
  test('parses fenced and raw Gemini moderation JSON cleanly', () => {
    expect(parseModerationJSON('{"allowed": true, "category": "none", "reason": "ok"}')).toEqual({
      allowed: true,
      category: 'none',
      reason: 'ok',
    });
    expect(
      parseModerationJSON('```json\n{"allowed": false, "category": "harassment", "reason": "Targeted abuse"}\n```')
    ).toEqual({
      allowed: false,
      category: 'harassment',
      reason: 'Targeted abuse',
    });
  });

  test('broadcasts approved message to multiple WS clients and supports cursor pagination', async () => {
    setModerationHandler(async () => ({
      allowed: true,
      category: 'none',
      reason: 'Clean cricket banter',
    }));

    const client1 = await connectChatClient();
    const client2 = await connectChatClient();
    await new Promise((resolve) => setTimeout(resolve, 40));

    const res = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ text: 'Great six!' });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({
      matchId: DEMO_MATCH_ID,
      username: 'Aarav',
      text: 'Great six!',
    });

    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(client1.chatEvents).toHaveLength(1);
    expect(client2.chatEvents).toHaveLength(1);
    expect(client1.chatEvents[0].message.text).toBe('Great six!');

    // Post two more messages to test pagination (limit=2)
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
      .set('Authorization', `Bearer ${fanBToken}`)
      .send({ text: 'What a shot!' });
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ text: 'Massive boundary!' });

    const page1 = await request(app).get(`/api/matches/${DEMO_MATCH_ID}/chat?limit=2`);
    expect(page1.status).toBe(200);
    expect(page1.body.messages.map((m) => m.text)).toEqual(['What a shot!', 'Massive boundary!']);
    expect(page1.body.hasMore).toBe(true);
    expect(page1.body.nextCursor).toBeTruthy();

    const page2 = await request(app).get(
      `/api/matches/${DEMO_MATCH_ID}/chat?limit=2&before=${page1.body.nextCursor}`
    );
    expect(page2.status).toBe(200);
    expect(page2.body.messages.map((m) => m.text)).toEqual(['Great six!']);
    expect(page2.body.hasMore).toBe(false);

    client1.ws.close();
    client2.ws.close();
  });

  test('rejects unsafe messages with HTTP 422 and NEVER persists or broadcasts them', async () => {
    setModerationHandler(async () => ({
      allowed: false,
      category: 'targeted_insult',
      reason: 'Message contains targeted abusive language.',
    }));

    const client = await connectChatClient();
    await new Promise((resolve) => setTimeout(resolve, 40));

    const res = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ text: 'You are worthless garbage' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('MODERATION_REJECTED');

    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(client.chatEvents).toHaveLength(0);
    expect(await ChatMessage.countDocuments({})).toBe(0);
    client.ws.close();
  });

  test('fails CLOSED (503) when Gemini moderation is unavailable and never silently accepts', async () => {
    // No GEMINI_API_KEY and no custom handler -> real callGeminiModeration fails closed!
    const client = await connectChatClient();
    await new Promise((resolve) => setTimeout(resolve, 40));

    const res = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ text: 'Nice bowling' });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('MODERATION_UNAVAILABLE');

    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(client.chatEvents).toHaveLength(0);
    expect(await ChatMessage.countDocuments({})).toBe(0);
    client.ws.close();
  });

  test('enforces max 5 messages per user per 10 seconds with HTTP 429 and Retry-After', async () => {
    const moderationCalls = [];
    setModerationHandler(async (text) => {
      moderationCalls.push(text);
      return { allowed: true, category: 'none', reason: 'ok' };
    });

    for (let i = 1; i <= 5; i += 1) {
      const ok = await request(app)
        .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
        .set('Authorization', `Bearer ${fanAToken}`)
        .send({ text: `Cheer ${i}` });
      expect(ok.status).toBe(201);
    }

    const blocked = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ text: 'Cheer 6' });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBeTruthy();
    // Rate limit must block BEFORE calling Gemini!
    expect(moderationCalls).toHaveLength(5);

    // Another user (Fan B) has an independent rate-limit bucket
    const fanBOk = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
      .set('Authorization', `Bearer ${fanBToken}`)
      .send({ text: 'Go team!' });
    expect(fanBOk.status).toBe(201);
  });

  test('validates empty and oversized messages (max 300 chars) with HTTP 400', async () => {
    setModerationHandler(async () => ({ allowed: true, category: 'none', reason: 'ok' }));

    const empty = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ text: '   ' });
    expect(empty.status).toBe(400);

    const tooLong = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/chat`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ text: 'x'.repeat(301) });
    expect(tooLong.status).toBe(400);
  });
});
