process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_only_jwt_secret_key_that_is_over_32_characters_long';
process.env.BCRYPT_ROUNDS = '4';
process.env.COMMENTARY_AUTO_ENQUEUE = 'false';

const http = require('http');
const mongoose = require('mongoose');
const request = require('supertest');
const WebSocket = require('ws');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const Match = require('../src/models/Match');
const Ball = require('../src/models/Ball');
const { SimulatorService, DEMO_MATCH_ID } = require('../src/services/simulator.service');
const { MatchWebSocketManager } = require('../src/ws/wsManager');
const {
  processBallCommentary,
  setCommentaryGenerator,
  setCommentaryBroadcaster,
  setCommentaryRetryDelay,
} = require('../src/services/ai/commentary.service');
const {
  ASK_REFUSAL_MESSAGE,
  containsUnverifiedNumber,
  setAskFormatter,
} = require('../src/services/ai/askMatch.service');
const { callGeminiModeration } = require('../src/services/moderation.service');
const {
  GeminiError,
  generateContent,
  isPlaceholderKey,
  redactSecrets,
} = require('../src/services/ai/gemini.client');

let mongoServer;
let app;
let server;
let port;
let wsManager;
let simulator;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

beforeEach(async () => {
  await Promise.all([Match.deleteMany({}), Ball.deleteMany({})]);
  delete process.env.GEMINI_API_KEY;
  setCommentaryGenerator(null);
  setCommentaryBroadcaster(null);
  setCommentaryRetryDelay(0);
  setAskFormatter(null);

  app = createApp();
  server = http.createServer(app);
  wsManager = new MatchWebSocketManager({ heartbeatIntervalMs: 60000 });
  wsManager.attach(server);

  setCommentaryBroadcaster((matchId, payload) =>
    wsManager.broadcastEvent(matchId, payload)
  );

  simulator = new SimulatorService({
    onBallPersisted: (ball) => wsManager.broadcastBall(ball),
  });
  await simulator.ensureDemoMatch();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});

afterEach(async () => {
  setCommentaryGenerator(null);
  setCommentaryBroadcaster(null);
  setAskFormatter(null);
  if (wsManager) await wsManager.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Phase 8 Google Gemini AI Features', () => {
  test('Feature A: generates one commentary line per ball, prevents duplicates, retries transient errors, and broadcasts commentary_updated', async () => {
    const { ball } = await simulator.generateNextBall({
      extraType: 'none',
      batterRuns: 6,
      extraRuns: 0,
      wicket: false,
    });

    const events = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${DEMO_MATCH_ID}&since=0`);
    await new Promise((resolve) => ws.once('open', resolve));
    ws.on('message', (raw) => {
      events.push(JSON.parse(raw.toString()));
    });
    await new Promise((resolve) => setTimeout(resolve, 40));

    let calls = 0;
    setCommentaryGenerator(async (b) => {
      calls += 1;
      if (calls === 1) {
        throw new GeminiError('GEMINI_RATE_LIMITED', 'HTTP 429', { status: 429, retryable: true });
      }
      return `${b.batter} launches a massive six off ${b.bowler} to reach ${b.scoreAfter.currentScore}/${b.scoreAfter.wickets}!`;
    });

    // Run two concurrent workers against the same ball — CAS must prevent duplicate processing!
    const [res1, res2] = await Promise.all([
      processBallCommentary(ball._id),
      processBallCommentary(ball._id),
    ]);

    const skippedCount = [res1, res2].filter((r) => r.skipped).length;
    expect(skippedCount).toBe(1);
    expect(calls).toBe(2); // 1 transient failure + 1 retry success

    const stored = await Ball.findById(ball._id).lean();
    expect(stored.commentaryStatus).toBe('ready');
    expect(stored.commentary).toContain('massive six');

    await new Promise((resolve) => setTimeout(resolve, 60));
    const commentaryEvt = events.find((e) => e.type === 'commentary_updated');
    expect(commentaryEvt).toMatchObject({
      type: 'commentary_updated',
      seq: ball.seq,
      commentaryStatus: 'ready',
    });

    ws.close();
  });

  test('Feature A: falls back safely to deterministic commentary when Gemini is unavailable', async () => {
    const { ball } = await simulator.generateNextBall({
      extraType: 'none',
      batterRuns: 0,
      extraRuns: 0,
      wicket: true,
      wicketType: 'bowled',
    });

    // No GEMINI_API_KEY and no custom generator -> GEMINI_NOT_CONFIGURED
    const result = await processBallCommentary(ball._id);
    expect(result.commentaryStatus).toBe('fallback');
    expect(result.commentary).toContain('WICKET (bowled)');

    const stored = await Ball.findById(ball._id).lean();
    expect(stored.commentaryStatus).toBe('fallback');
    expect(stored.commentary).toBe(result.commentary);
  });

  test('Feature B: Ask the Match returns verified DB stats and refuses unsupported questions', async () => {
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 6, extraRuns: 0, wicket: false });
    await simulator.generateNextBall({ extraType: 'wide', batterRuns: 0, extraRuns: 1, wicket: false });

    // Format with mock Gemini strictly using verified facts
    setAskFormatter(async (_q, facts) =>
      `${facts.topScorer.name} leads with ${facts.topScorer.runs} runs off ${facts.topScorer.balls} balls.`
    );

    const topRes = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/ask`)
      .send({ question: 'Who is the top scorer?' });
    expect(topRes.status).toBe(200);
    expect(Object.keys(topRes.body)).toEqual(['answer']);
    expect(topRes.body.answer).toContain('R. Sharma');
    expect(topRes.body.answer).toContain('10 runs');

    // Unsupported question -> refused deterministically
    const weatherRes = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/ask`)
      .send({ question: 'What is the weather forecast tomorrow?' });
    expect(weatherRes.status).toBe(200);
    expect(weatherRes.body.answer).toBe(ASK_REFUSAL_MESSAGE);

    // Validation error for too-short question
    const shortRes = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/ask`)
      .send({ question: 'hi' });
    expect(shortRes.status).toBe(400);
  });

  test('Feature B: hallucination guard rejects invented numbers & missing API key falls back to verified DB text', async () => {
    await simulator.generateNextBall({ extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false });

    expect(
      containsUnverifiedNumber('He scored 99 runs', { runs: 4 }, '4 runs')
    ).toBe(true);
    expect(
      containsUnverifiedNumber('He scored 4 runs', { runs: 4 }, '4 runs')
    ).toBe(false);

    // Simulate Gemini inventing "85 runs" -> backend MUST discard and return verified text (4 runs)
    setAskFormatter(async () => 'R. Sharma is dominating with 85 runs!');
    const guarded = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/ask`)
      .send({ question: 'Who is the top scorer?' });
    expect(guarded.status).toBe(200);
    expect(guarded.body.answer).not.toContain('85');
    expect(guarded.body.answer).toContain('4 runs');

    // Simulate unavailable AI (no key) -> still returns verified DB answer cleanly
    setAskFormatter(null);
    const unavailableRes = await request(app)
      .post(`/api/matches/${DEMO_MATCH_ID}/ask`)
      .send({ question: 'Who is the top scorer?' });
    expect(unavailableRes.status).toBe(200);
    expect(unavailableRes.body.answer).toContain('4 runs');
  });

  test('Feature C: shared Gemini moderation fails closed (503) when GEMINI_API_KEY is missing', async () => {
    await expect(callGeminiModeration('Great shot!')).rejects.toMatchObject({
      statusCode: 503,
      code: 'MODERATION_UNAVAILABLE',
    });
  });

  test('Gemini client handles placeholder keys, invalid API keys, rate limits, unsupported models, timeouts, and redacts secrets', async () => {
    expect(isPlaceholderKey('')).toBe(true);
    expect(isPlaceholderKey('your_api_key_here')).toBe(true);
    expect(isPlaceholderKey('replace_with_key')).toBe(true);
    expect(isPlaceholderKey('AIzaSyRealLookingKey1234567890')).toBe(false);

    expect(redactSecrets('Error with key AIzaSySecretKey1234567890abcdef')).not.toContain(
      'AIzaSySecretKey'
    );

    const originalFetch = global.fetch;
    try {
      // Invalid API key (HTTP 400 API_KEY_INVALID) -> non-retryable GEMINI_INVALID_API_KEY
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          error: {
            message: 'API key not valid. Please pass a valid API key.',
            details: [{ reason: 'API_KEY_INVALID' }],
          },
        }),
      });
      await expect(
        generateContent({
          systemInstruction: 'test',
          userPrompt: 'hello',
          apiKeyOverride: 'AIzaSyFakeInvalidKey1234567890',
        })
      ).rejects.toMatchObject({
        code: 'GEMINI_INVALID_API_KEY',
        retryable: false,
      });

      // Unsupported model (HTTP 404) -> non-retryable GEMINI_MODEL_NOT_FOUND
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'Model not found' } }),
      });
      await expect(
        generateContent({
          systemInstruction: 'test',
          userPrompt: 'hello',
          apiKeyOverride: 'AIzaSyFakeValidKey1234567890',
          modelOverride: 'unsupported-model',
        })
      ).rejects.toMatchObject({
        code: 'GEMINI_MODEL_NOT_FOUND',
        retryable: false,
      });

      // Rate limit (HTTP 429) -> retryable GEMINI_RATE_LIMITED
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({ error: { message: 'Quota exceeded' } }),
      });
      await expect(
        generateContent({
          systemInstruction: 'test',
          userPrompt: 'hello',
          apiKeyOverride: 'AIzaSyFakeValidKey1234567890',
        })
      ).rejects.toMatchObject({
        code: 'GEMINI_RATE_LIMITED',
        retryable: true,
      });

      // Timeout (AbortError) -> retryable GEMINI_TIMEOUT
      global.fetch = jest.fn().mockRejectedValue(
        Object.assign(new Error('Aborted'), { name: 'AbortError' })
      );
      await expect(
        generateContent({
          systemInstruction: 'test',
          userPrompt: 'hello',
          apiKeyOverride: 'AIzaSyFakeValidKey1234567890',
        })
      ).rejects.toMatchObject({
        code: 'GEMINI_TIMEOUT',
        retryable: true,
      });
    } finally {
      global.fetch = originalFetch;
    }
  });
});
