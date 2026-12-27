const http = require('http');
const WebSocket = require('ws');
const request = require('supertest');
const createApp = require('../src/app');
const env = require('../src/config/env');
const {
  clearSportScoreCache,
  oversToBalls,
  calculateRunRate,
  UNAVAILABLE_MESSAGE,
  NO_LIVE_MESSAGE,
} = require('../src/services/sportscore.service');
const { MatchWebSocketManager } = require('../src/ws/wsManager');
const {
  setCommentaryGenerator,
  INSUFFICIENT_DATA_MESSAGE,
} = require('../src/services/ai/commentary.service');
const {
  setAskFormatter,
  INSUFFICIENT_DATA_MESSAGE: ASK_UNAVAILABLE_MESSAGE,
} = require('../src/services/ai/askMatch.service');

const MOCK_MIXED_RESPONSE = {
  sport: 'cricket',
  matches: [
    {
      home: 'India',
      away: 'Australia',
      home_score_text: '162/4',
      away_score_text: '185/8',
      status: 'live',
      status_text: '2nd Innings',
      competition: 'T20I Series',
      url: '/cricket/match/india-vs-australia/',
      total_overs: 20,
      batting_team: 'home',
      home_innings: [{ runs: 162, wickets: 4, overs: '17.2' }],
      away_innings: [{ runs: 185, wickets: 8, overs: '20' }],
    },
    {
      home: 'England',
      away: 'Pakistan',
      status: 'notstarted',
      status_text: 'Scheduled',
      url: '/cricket/match/england-vs-pakistan/',
    },
    {
      home: 'Sri Lanka',
      away: 'Bangladesh',
      status: 'finished',
      status_text: 'Finished',
      url: '/cricket/match/sri-lanka-vs-bangladesh/',
    },
    {
      home: 'Zimbabwe',
      away: 'Ireland',
      status: 'abandoned',
      status_text: 'Abandoned',
      url: '/cricket/match/zimbabwe-vs-ireland/',
    },
  ],
};

const MOCK_DETAIL_RESPONSE = {
  sport: 'cricket',
  updated: '2026-12-27T10:30:00+00:00',
  match: {
    ...MOCK_MIXED_RESPONSE.matches[0],
    venue: 'Wankhede Stadium',
    venue_city: 'Mumbai',
    scorecard: {
      innings: [
        {
          inning: 1,
          team: 'Australia',
          batting_runs: 185,
          batting_balls: 120,
          extras: 9,
          batting: [{ name: 'Travis Head', runs: 64, balls: 38, fours: 7, sixes: 3, sr: '168.42', out: true, dismissal: 'c Gill b Bumrah' }],
          bowling: [{ name: 'Jasprit Bumrah', overs: 4, maidens: 0, runs: 26, wickets: 3, econ: '6.50' }],
        },
      ],
    },
  },
};

const mockJson = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload,
});

describe('Krikbuzz Live — Real Live Cricket Only', () => {
  let app;
  let originalFetch;
  let originalBaseUrl;

  beforeAll(() => {
    app = createApp();
    originalFetch = global.fetch;
    originalBaseUrl = env.sportScoreBaseUrl;
  });

  beforeEach(() => {
    clearSportScoreCache();
    env.sportScoreBaseUrl = originalBaseUrl;
    setCommentaryGenerator(null);
    setAskFormatter(null);
    global.fetch = jest.fn(async (url) => {
      if (String(url).includes('/cricket/live/')) return mockJson(MOCK_MIXED_RESPONSE);
      if (String(url).includes('/match/')) return mockJson(MOCK_DETAIL_RESPONSE);
      return mockJson({}, 404);
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    setCommentaryGenerator(null);
    setAskFormatter(null);
    env.sportScoreBaseUrl = originalBaseUrl;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  test('returns ONLY ongoing LIVE/IN PROGRESS matches and excludes scheduled/finished/abandoned', async () => {
    const res = await request(app).get('/api/cricket/live');
    expect(res.status).toBe(200);
    expect(res.body.liveOnly).toBe(true);
    expect(res.body.updateMode).toBe('periodic');
    expect(res.body.count).toBe(1);
    expect(res.body.matches[0].home).toBe('India');
    expect(res.body.matches[0].currentRunRate).toBe(9.35);
    expect(res.body.matches[0].target).toBe(186);
    expect(res.body.matches[0].requiredRunRate).toBe(9);
    expect(global.fetch.mock.calls[0][1].headers['User-Agent']).toBe('KrikbuzzLive/1.0');
  });

  test('returns exact empty-state message when no real matches are live', async () => {
    global.fetch = jest.fn(async () =>
      mockJson({
        sport: 'cricket',
        matches: [{ home: 'A', away: 'B', status: 'finished' }],
      })
    );
    const res = await request(app).get('/api/cricket/live');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(0);
    expect(res.body.matches).toEqual([]);
    expect(res.body.message).toBe(NO_LIVE_MESSAGE);
  });

  test('returns unavailable error when provider fails with empty cache (never demo data)', async () => {
    global.fetch = jest.fn(async () => mockJson({}, 503));
    const res = await request(app).get('/api/cricket/live');
    expect(res.status).toBe(502);
    expect(res.body.error.message).toBe(UNAVAILABLE_MESSAGE);
  });

  test('returns 503 configuration error when SPORTSCORE_BASE_URL is missing', async () => {
    env.sportScoreBaseUrl = '';
    const res = await request(app).get('/api/cricket/live');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SPORTSCORE_NOT_CONFIGURED');
  });

  test('demo simulate route and fixtures route are removed (404)', async () => {
    const sim = await request(app).post('/api/matches/demo/simulate').send({ action: 'start' });
    expect(sim.status).toBe(404);
    const fixtures = await request(app).get('/api/cricket/fixtures?date=2026-12-27');
    expect(fixtures.status).toBe(404);
  });

  test('predictions are honestly disabled and leaderboard returns no fake points', async () => {
    const win = await request(app).get('/api/matches/india-vs-australia/predictions/window');
    expect(win.status).toBe(200);
    expect(win.body.enabled).toBe(false);

    const lb = await request(app).get('/api/matches/india-vs-australia/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.predictionsEnabled).toBe(false);
    expect(lb.body.leaderboard).toEqual([]);
  });

  test('Gemini commentary & Ask the Match use strictly verified data and block hallucinations', async () => {
    // Missing API key -> 503 unavailable
    const noKey = await request(app).post('/api/cricket/matches/india-vs-australia/commentary');
    expect(noKey.status).toBe(503);

    // Verified commentary accepted
    setCommentaryGenerator(async () => 'India are 162/4 after 17.2 overs chasing 186 against Australia.');
    const ok = await request(app).post('/api/cricket/matches/india-vs-australia/commentary');
    expect(ok.status).toBe(200);
    expect(ok.body.groundedOnBallByBall).toBe(false);

    // Hallucinated number blocked
    setCommentaryGenerator(async () => 'India raced to 299/1 in 12 overs.');
    const bad = await request(app).post('/api/cricket/matches/india-vs-australia/commentary');
    expect(bad.status).toBe(502);
    expect(bad.body.error.code).toBe('AI_GROUNDING_FAILED');

    // Insufficient data for Ask the Match -> exact message
    const askEmpty = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the score?' });
    expect(askEmpty.status).toBe(200);
    expect(askEmpty.body.answer).toBe(ASK_UNAVAILABLE_MESSAGE);

    // Ask the Match with verified facts
    setAskFormatter(async () => 'India are 162/4 in 17.2 overs chasing 186.');
    const askOk = await request(app)
      .post('/api/matches/india-vs-australia/ask')
      .send({ question: 'What is India score?' });
    expect(askOk.status).toBe(200);
    expect(askOk.body.answer).toContain('162/4');

    // Out-of-scope prediction blocked
    const askPredict = await request(app)
      .post('/api/matches/india-vs-australia/ask')
      .send({ question: 'Who will win?' });
    expect(askPredict.status).toBe(200);
    expect(askPredict.body.answer).toBe(ASK_UNAVAILABLE_MESSAGE);
  });

  test('health readiness confirms zero simulated matches and SportScore provider', async () => {
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.liveOnly).toBe(true);
    expect(res.body.simulatedMatchesEnabled).toBe(false);
    expect(res.body.provider.provider).toBe('SportScore');
  });

  test('overs/run-rate utilities reject invalid overs strictly', () => {
    expect(oversToBalls('17.2')).toBe(104);
    expect(oversToBalls('5.6')).toBeNull();
    expect(calculateRunRate(162, '17.2')).toBe(9.35);
    expect(calculateRunRate(null, '5')).toBeNull();
  });
});

describe('WebSocket Reconnection & Duplicate Prevention', () => {
  let server;
  let wsMgr;
  let port;

  beforeEach(async () => {
    server = http.createServer();
    wsMgr = new MatchWebSocketManager({ replayDelayMs: 30 });
    wsMgr.attach(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
  });

  afterEach(async () => {
    await wsMgr.close();
    await new Promise((resolve) => server.close(resolve));
  });

  const collect = (url) =>
    new Promise((resolve, reject) => {
      const msgs = [];
      const ws = new WebSocket(url);
      ws.on('message', (d) => {
        const parsed = JSON.parse(d.toString());
        msgs.push(parsed);
        if (parsed.type === 'replay_complete') {
          ws.close();
          resolve(msgs);
        }
      });
      ws.on('error', reject);
    });

  test('replays missed updates in order and drops duplicate seq numbers', async () => {
    wsMgr.broadcastEvent('live', { type: 'live_matches_updated', seq: 1, count: 1 });
    wsMgr.broadcastEvent('live', { type: 'live_matches_updated', seq: 2, count: 2 });
    expect(
      wsMgr.broadcastEvent('live', { type: 'live_matches_updated', seq: 2, count: 99 })
    ).toBe(false);
    wsMgr.broadcastEvent('live', { type: 'live_matches_updated', seq: 3, count: 3 });

    const msgs = await collect(`ws://127.0.0.1:${port}/ws?channel=live&since=1`);
    const updates = msgs.filter((m) => m.type === 'live_matches_updated');
    expect(updates.map((u) => u.seq)).toEqual([2, 3]);
    expect(updates[0].count).toBe(2);
  });
});
