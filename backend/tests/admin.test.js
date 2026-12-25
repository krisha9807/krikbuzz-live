process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_only_jwt_secret_key_that_is_over_32_characters_long';
process.env.BCRYPT_ROUNDS = '4';
process.env.COMMENTARY_AUTO_ENQUEUE = 'false';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const User = require('../src/models/User');
const Match = require('../src/models/Match');
const Ball = require('../src/models/Ball');
const Prediction = require('../src/models/Prediction');
const ChatMessage = require('../src/models/ChatMessage');
const simulatorService = require('../src/services/simulator.service');
const { recordError, clearRecentErrors } = require('../src/utils/errorTracker');

let mongoServer;
let app;
let fanToken;
let adminToken;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = createApp();
});

beforeEach(async () => {
  await simulatorService.stop();
  clearRecentErrors();
  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    Prediction.deleteMany({}),
    ChatMessage.deleteMany({}),
  ]);

  await simulatorService.ensureDemoMatch();

  const fanSignup = await request(app).post('/api/auth/signup').send({
    name: 'Regular Fan',
    email: 'fan@example.com',
    password: 'Password123',
  });
  fanToken = fanSignup.body.token;

  const adminHash = await bcrypt.hash('AdminPass123!', 4);
  await User.create({
    name: 'Chief Admin',
    email: 'admin@example.com',
    password: adminHash,
    role: 'admin',
  });
  const adminLogin = await request(app).post('/api/auth/login').send({
    email: 'admin@example.com',
    password: 'AdminPass123!',
  });
  adminToken = adminLogin.body.token;
});

afterEach(async () => {
  await simulatorService.stop();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Phase 10 Secure Admin Dashboard & RBAC', () => {
  test('unauthenticated requests receive 401 on all admin endpoints and /simulate', async () => {
    expect((await request(app).get('/api/admin/overview')).status).toBe(401);
    expect((await request(app).get('/api/admin/users')).status).toBe(401);
    expect((await request(app).get('/api/admin/matches')).status).toBe(401);
    expect(
      (await request(app).post('/api/matches/demo/simulate').send({ action: 'step' })).status
    ).toBe(401);
  });

  test('fan receives 403 FORBIDDEN on every admin endpoint and /simulate', async () => {
    const auth = `Bearer ${fanToken}`;

    const ov = await request(app).get('/api/admin/overview').set('Authorization', auth);
    expect(ov.status).toBe(403);
    expect(ov.body.error.code).toBe('FORBIDDEN');

    const users = await request(app).get('/api/admin/users').set('Authorization', auth);
    expect(users.status).toBe(403);

    const matches = await request(app).get('/api/admin/matches').set('Authorization', auth);
    expect(matches.status).toBe(403);

    const simStep = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', auth)
      .send({ action: 'step' });
    expect(simStep.status).toBe(403);

    const simStart = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', auth)
      .send({ action: 'start' });
    expect(simStart.status).toBe(403);
  });

  test('admin gets overview stats, redacted errors, and users list with zero password exposure', async () => {
    recordError({
      scope: 'AI:TEST',
      code: 'MOCK_ERR',
      message: 'Failed with key AIzaSySecretKey1234567890abcdef',
    });

    const ovRes = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ovRes.status).toBe(200);
    expect(ovRes.body.stats).toMatchObject({
      totalUsers: 2,
      fanUsers: 1,
      adminUsers: 1,
      totalDeliveries: 0,
      totalPredictions: 0,
      totalChatMessages: 0,
    });
    expect(ovRes.body.aiService).not.toHaveProperty('apiKey');
    expect(ovRes.body.recentErrors[0].message).not.toContain('AIzaSySecretKey');

    const usersRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.total).toBe(2);
    for (const user of usersRes.body.users) {
      expect(user.password).toBeUndefined();
      expect(user).toHaveProperty('email');
      expect(user).toHaveProperty('role');
    }
  });

  test('admin simulation controls persist deliveries, validate inputs, and prevent duplicate instances', async () => {
    const auth = `Bearer ${adminToken}`;

    // Invalid action -> 400
    const badAction = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', auth)
      .send({ action: 'destroy' });
    expect(badAction.status).toBe(400);

    // Invalid intervalMs -> 400
    const badInterval = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', auth)
      .send({ action: 'start', intervalMs: 50 });
    expect(badInterval.status).toBe(400);

    // Step +1 ball -> 201 and persisted
    const step = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', auth)
      .send({
        action: 'step',
        delivery: { extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false },
      });
    expect(step.status).toBe(201);
    expect(step.body.ball.seq).toBe(1);
    expect(step.body.match.currentScore).toBe(4);
    expect(await Ball.countDocuments({ matchId: 'demo' })).toBe(1);

    // Start simulator -> 200
    const start1 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', auth)
      .send({ action: 'start', intervalMs: 5000 });
    expect(start1.status).toBe(200);
    expect(start1.body.simulator.isRunning).toBe(true);

    // Duplicate start -> 409 already_running
    const start2 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', auth)
      .send({ action: 'start', intervalMs: 5000 });
    expect(start2.status).toBe(409);
    expect(start2.body.status).toBe('already_running');

    // Stop simulator -> 200
    const stop = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', auth)
      .send({ action: 'stop' });
    expect(stop.status).toBe(200);
    expect(stop.body.simulator.isRunning).toBe(false);
  });
});
