process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_only_jwt_secret_key_that_is_over_32_characters_long';
process.env.BCRYPT_ROUNDS = '4';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const User = require('../src/models/User');
const Match = require('../src/models/Match');
const Ball = require('../src/models/Ball');
const Prediction = require('../src/models/Prediction');
const OverSettlement = require('../src/models/OverSettlement');
const { SimulatorService, DEMO_MATCH_ID } = require('../src/services/simulator.service');
const { settleOverPredictions } = require('../src/services/prediction.service');

let mongoServer;
let app;
let simulator;
let fanAToken;
let fanBToken;
let fanCToken;
let adminToken;

const createAndLoginFan = async (name, email) => {
  const res = await request(app).post('/api/auth/signup').send({
    name,
    email,
    password: 'Password123',
  });
  return res.body.token;
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = createApp();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    Prediction.deleteMany({}),
    OverSettlement.deleteMany({}),
  ]);

  simulator = new SimulatorService();
  await simulator.ensureDemoMatch();

  fanAToken = await createAndLoginFan('Fan A', 'fana@example.com');
  fanBToken = await createAndLoginFan('Fan B', 'fanb@example.com');
  fanCToken = await createAndLoginFan('Fan C', 'fanc@example.com');

  const adminHash = await bcrypt.hash('AdminPass123!', 4);
  await User.create({
    name: 'Admin User',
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

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Phase 5 Next-Over Predictions API & Idempotent Scoring', () => {
  test('only authenticated fans can submit predictions (unauth 401, admin 403)', async () => {
    const unauth = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(unauth.status).toBe(401);

    const adminRes = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(adminRes.status).toBe(403);
    expect(adminRes.body.error.code).toBe('FORBIDDEN');

    const fanRes = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(fanRes.status).toBe(201);
    expect(fanRes.body.prediction.bucket).toBe('6-10');
    expect(fanRes.body.prediction.status).toBe('pending');
  });

  test('rejects invalid bucket values on backend', async () => {
    const res = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 2, bucket: '12-20' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('enforces one prediction per fan per innings per over (duplicate -> 409)', async () => {
    const first = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 2, bucket: '0-5' });
    expect(first.status).toBe(201);

    const dup = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 2, bucket: '11+' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_PREDICTION');

    // Same fan CAN predict a different over
    const otherOver = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 3, bucket: '11+' });
    expect(otherOver.status).toBe(201);
  });

  test('locks predictions on first delivery (even wide) and rejects late submissions', async () => {
    const early = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(early.status).toBe(201);

    // First delivery of over 1 is a wide — over 1 has now started!
    await simulator.generateNextBall({
      extraType: 'wide',
      batterRuns: 0,
      extraRuns: 1,
      wicket: false,
    });

    const lockedPred = await Prediction.findById(early.body.prediction.id);
    expect(lockedPred.status).toBe('locked');
    expect(lockedPred.lockedAt).toBeTruthy();

    // Late submission for over 1 must be rejected
    const late = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanBToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('PREDICTION_LOCKED');

    // Next over (over 2) is still open!
    const nextOver = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanBToken}`)
      .send({ innings: 1, over: 2, bucket: '11+' });
    expect(nextOver.status).toBe(201);
  });

  test('scores exact (10), adjacent (3), and miss (0) including extras, and settlement is idempotent', async () => {
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' }); // Expected exact (10)
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanBToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' }); // Expected adjacent (3)
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanCToken}`)
      .send({ innings: 1, over: 1, bucket: '11+' }); // Wait: make total 8 -> adjacent (3)

    // Over 1 deliveries: wide(1) + 4 + 1 + 0 + 0 + 2(leg_bye) + 0 = 8 runs (bucket "6-10")
    await simulator.generateNextBall({ extraType: 'wide', batterRuns: 0, extraRuns: 1, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 1, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'leg_bye', batterRuns: 0, extraRuns: 2, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: false });

    const fanAMe = await request(app)
      .get(`/api/matches/${DEMO_MATCH_ID}/predictions/me`)
      .set('Authorization', `Bearer ${fanAToken}`);
    expect(fanAMe.body.predictions[0]).toMatchObject({
      status: 'scored',
      actualRuns: 8,
      actualBucket: '6-10',
      pointsAwarded: 10,
      outcome: 'exact',
    });

    const fanBMe = await request(app)
      .get(`/api/matches/${DEMO_MATCH_ID}/predictions/me`)
      .set('Authorization', `Bearer ${fanBToken}`);
    expect(fanBMe.body.predictions[0]).toMatchObject({
      status: 'scored',
      actualRuns: 8,
      actualBucket: '6-10',
      pointsAwarded: 3,
      outcome: 'adjacent',
    });

    // Re-running settlement concurrently must be strictly idempotent (zero duplicate scoring!)
    const [retry1, retry2] = await Promise.all([
      settleOverPredictions({ matchId: DEMO_MATCH_ID, cycleNumber: 1, innings: 1, over: 1 }),
      settleOverPredictions({ matchId: DEMO_MATCH_ID, cycleNumber: 1, innings: 1, over: 1 }),
    ]);
    expect(retry1.alreadySettled).toBe(true);
    expect(retry2.alreadySettled).toBe(true);
    expect(await OverSettlement.countDocuments({ matchId: DEMO_MATCH_ID, innings: 1, over: 1 })).toBe(1);
  });

  test('awards 0 points when prediction is neither exact nor adjacent', async () => {
    await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });

    // 6 legal balls: 4 + 4 + 4 + 0 + 0 + 0 = 12 runs (bucket "11+")
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: false });

    const fanAMe = await request(app)
      .get(`/api/matches/${DEMO_MATCH_ID}/predictions/me`)
      .set('Authorization', `Bearer ${fanAToken}`);
    expect(fanAMe.body.predictions[0]).toMatchObject({
      status: 'scored',
      actualRuns: 12,
      actualBucket: '11+',
      pointsAwarded: 0,
      outcome: 'miss',
    });
  });
});
