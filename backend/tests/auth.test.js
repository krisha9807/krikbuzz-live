process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_only_jwt_secret_key_that_is_over_32_characters_long';
process.env.JWT_EXPIRES_IN = '1h';
process.env.BCRYPT_ROUNDS = '4';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const User = require('../src/models/User');

let mongoServer;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = createApp();
});

afterEach(async () => {
  await User.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('Phase 1 & Phase 2 API Suite', () => {
  test('GET /api/health returns exact { status: "ok" }', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['x-powered-by']).toBeUndefined();

    const ready = await request(app).get('/api/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe('ready');
    expect(ready.body.db).toBe('connected');
  });

  test('POST /api/auth/signup registers fan, hashes password, returns { token, user } without hash', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Virat Fan',
      email: 'Fan@Example.COM',
      password: 'Password123',
      role: 'admin', // Attempted privilege escalation must be ignored
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toMatchObject({
      name: 'Virat Fan',
      email: 'fan@example.com',
      role: 'fan',
    });
    expect(res.body.user.password).toBeUndefined();

    const stored = await User.findOne({ email: 'fan@example.com' }).select('+password');
    expect(stored).not.toBeNull();
    expect(stored.role).toBe('fan');
    expect(stored.password).not.toBe('Password123');
    expect(stored.password.startsWith('$2')).toBe(true);
  });

  test('POST /api/auth/signup rejects duplicate email (case-insensitive)', async () => {
    await request(app).post('/api/auth/signup').send({
      name: 'First User',
      email: 'dup@example.com',
      password: 'Password123',
    });

    const dup = await request(app).post('/api/auth/signup').send({
      name: 'Second User',
      email: 'DUP@example.com',
      password: 'Password456',
    });

    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_EXISTS');
  });

  test('POST /api/auth/signup validates name, email, and password', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'A',
      email: 'not-an-email',
      password: 'short',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBe(3);
  });

  test('POST /api/auth/login succeeds with valid credentials and returns { token, user }', async () => {
    await request(app).post('/api/auth/signup').send({
      name: 'Login Fan',
      email: 'login@example.com',
      password: 'Password123',
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'LOGIN@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('login@example.com');
    expect(res.body.user.password).toBeUndefined();
  });

  test('POST /api/auth/login rejects wrong password and unknown email identically', async () => {
    await request(app).post('/api/auth/signup').send({
      name: 'Login Fan',
      email: 'login@example.com',
      password: 'Password123',
    });

    const wrongPass = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'WrongPassword1',
    });
    const unknownEmail = await request(app).post('/api/auth/login').send({
      email: 'ghost@example.com',
      password: 'Password123',
    });

    expect(wrongPass.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPass.body.error.message).toBe(unknownEmail.body.error.message);
  });

  test('Fan user can access /me but is forbidden (403) on /admin-check', async () => {
    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Regular Fan',
      email: 'regular@example.com',
      password: 'Password123',
    });
    const fanToken = signup.body.token;

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.role).toBe('fan');
    expect(meRes.body.user.password).toBeUndefined();

    const adminRes = await request(app)
      .get('/api/auth/admin-check')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(adminRes.status).toBe(403);
    expect(adminRes.body.error.code).toBe('FORBIDDEN');
  });

  test('Admin user created directly via DB can log in and pass /admin-check', async () => {
    const passwordHash = await bcrypt.hash('AdminPass123!', 4);
    await User.create({
      name: 'System Admin',
      email: 'admin@example.com',
      password: passwordHash,
      role: 'admin',
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'AdminPass123!',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('admin');

    const adminRes = await request(app)
      .get('/api/auth/admin-check')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.status).toBe('ok');
    expect(adminRes.body.user.role).toBe('admin');
  });

  test('Unauthenticated and tampered tokens are rejected with 401', async () => {
    const noToken = await request(app).get('/api/auth/me');
    expect(noToken.status).toBe(401);

    const badToken = await request(app)
      .get('/api/auth/admin-check')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(badToken.status).toBe(401);
  });
});
