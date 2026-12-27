const request = require('supertest');
const createApp = require('../src/app');
const { clearSportScoreCache } = require('../src/services/sportscore.service');

const MOCK_LIVE_PAYLOAD = {
  sport: 'cricket',
  date: '2026-12-27',
  count: 1,
  matches: [
    {
      home: 'Australia',
      away: 'New Zealand',
      home_logo: 'https://img.thesports.com/v2/team/aus.png',
      away_logo: 'https://img.thesports.com/v2/team/nzl.png',
      home_score: '228/10',
      away_score: '109/3',
      home_score_text: '228/10',
      away_score_text: '109/3',
      status: 'live',
      status_text: 'End of day',
      time: '2026-12-25T23:30:00+00:00',
      competition: 'Test Series Australia vs New Zealand',
      competition_popular: true,
      url: '/cricket/match/australia-vs-new-zealand/',
      home_slug: 'australia',
      away_slug: 'new-zealand',
      competition_slug: 'test-series-australia-vs-new-zealand',
      country: '',
      home_innings: [{ runs: 228, wickets: 10, overs: '75.4', super_over: false }],
      away_innings: [{ runs: 109, wickets: 3, overs: '45', super_over: false }],
      result_text: '',
      winner: '',
    },
  ],
};

const MOCK_FIXTURES_PAYLOAD = {
  sport: 'cricket',
  date: '2026-12-27',
  count: 1,
  matches: [
    {
      home: 'Central Stags',
      away: 'Wellington Firebirds',
      home_score: '194/6',
      away_score: '67/10',
      home_score_text: '194/6',
      away_score_text: '67/10',
      status: 'finished',
      status_text: 'Finished',
      time: '2026-12-27T02:45:00+00:00',
      competition: 'Super Smash',
      url: '/cricket/match/wellington-firebirds-vs-central-stags/',
      home_innings: [{ runs: 194, wickets: 6, overs: '20', super_over: false }],
      away_innings: [{ runs: 67, wickets: 10, overs: '12.4', super_over: false }],
      result_text: 'Central Stags won by 127 runs',
      winner: 'home',
      country: 'New Zealand',
    },
  ],
};

const MOCK_MATCH_DETAIL_PAYLOAD = {
  sport: 'cricket',
  updated: '2026-12-27T09:00:00+00:00',
  match: {
    ...MOCK_LIVE_PAYLOAD.matches[0],
    id: 'dn1m1kcg891xqoe',
    venue: 'Melbourne Cricket Ground (MCG)',
    venue_city: 'Melbourne',
    incidents: [],
    cricket: {
      home: { runs: 228, wickets: 10, overs: '75.4' },
      away: { runs: 109, wickets: 3, overs: '45' },
    },
    scorecard: {
      innings: [
        {
          inning: 1,
          batting_runs: 228,
          batting_balls: 457,
          extras: 21,
          batting: [
            {
              name: 'Travis Head',
              runs: 48,
              balls: 68,
              fours: 5,
              sixes: 0,
              sr: '70.59',
              out: true,
              dismissal: 'c Latham b Jamieson',
            },
          ],
          bowling: [
            {
              name: 'Kyle Jamieson',
              overs: 15,
              maidens: 3,
              runs: 44,
              wickets: 3,
              econ: '2.93',
            },
          ],
        },
      ],
    },
  },
};

const mockJsonResponse = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload,
});

describe('SportScore Cricket API Proxy & 60s Cache', () => {
  let app;
  let originalFetch;

  beforeAll(() => {
    app = createApp();
    originalFetch = global.fetch;
  });

  beforeEach(() => {
    clearSportScoreCache();
    global.fetch = jest.fn(async (url) => {
      if (String(url).includes('/cricket/live/')) {
        return mockJsonResponse(MOCK_LIVE_PAYLOAD);
      }
      if (String(url).includes('/fixtures/')) {
        return mockJsonResponse(MOCK_FIXTURES_PAYLOAD);
      }
      if (String(url).includes('/match/')) {
        return mockJsonResponse(MOCK_MATCH_DETAIL_PAYLOAD);
      }
      return mockJsonResponse({ error: 'Not found' }, 404);
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  test('sends User-Agent: KrikbuzzLive/1.0 and normalizes real match list with attribution', async () => {
    const res = await request(app).get('/api/cricket/matches?date=2026-12-27');

    expect(res.status).toBe(200);
    expect(res.body.provider).toBe('SportScore');
    expect(res.body.attribution).toBe('Powered by SportScore');
    expect(res.body.cacheTtlSeconds).toBe(60);
    expect(res.body.cached).toBe(false);
    expect(res.body.liveCount).toBe(1);
    expect(res.body.fixturesCount).toBe(1);
    expect(res.body.count).toBe(2);

    const liveMatch = res.body.live[0];
    expect(liveMatch.home).toBe('Australia');
    expect(liveMatch.away).toBe('New Zealand');
    expect(liveMatch.homeScore).toBe('228/10');
    expect(liveMatch.awayScore).toBe('109/3');
    expect(liveMatch.homeInnings[0]).toEqual(
      expect.objectContaining({ runs: 228, wickets: 10, overs: '75.4' })
    );
    expect(liveMatch.slug).toBe('australia-vs-new-zealand');

    const fixture = res.body.fixtures[0];
    expect(fixture.resultText).toBe('Central Stags won by 127 runs');
    expect(fixture.status).toBe('finished');

    // Verify required User-Agent header on every upstream request
    expect(global.fetch).toHaveBeenCalledTimes(2);
    for (const call of global.fetch.mock.calls) {
      expect(call[1]?.headers?.['User-Agent']).toBe('KrikbuzzLive/1.0');
    }
  });

  test('caches responses for 60 seconds and re-fetches only after expiry', async () => {
    let now = 1_700_000_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);

    const first = await request(app).get('/api/cricket/live');
    expect(first.status).toBe(200);
    expect(first.body.cached).toBe(false);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // 30s later -> cache hit
    now += 30_000;
    const second = await request(app).get('/api/cricket/live');
    expect(second.status).toBe(200);
    expect(second.body.cached).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // 61s after initial fetch -> cache expired, re-fetches
    now += 31_000;
    const third = await request(app).get('/api/cricket/live');
    expect(third.status).toBe(200);
    expect(third.body.cached).toBe(false);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('returns real match detail scorecard without fabricating ball-by-ball data', async () => {
    const res = await request(app).get('/api/cricket/matches/australia-vs-new-zealand');

    expect(res.status).toBe(200);
    expect(res.body.attribution).toBe('Powered by SportScore');
    expect(res.body.match.venue).toBe('Melbourne Cricket Ground (MCG)');
    expect(res.body.match.ballByBallAvailable).toBe(false);
    expect(res.body.match.ballByBall).toEqual([]);
    expect(res.body.match.scorecard.innings).toHaveLength(1);
    expect(res.body.match.scorecard.innings[0].batting[0].name).toBe('Travis Head');
    expect(res.body.match.scorecard.innings[0].bowling[0].wickets).toBe(3);
  });

  test('validates date and slug query parameters strictly', async () => {
    const badDate = await request(app).get('/api/cricket/fixtures?date=27-12-2026');
    expect(badDate.status).toBe(400);

    const invalidCalendar = await request(app).get('/api/cricket/fixtures?date=2026-02-31');
    expect(invalidCalendar.status).toBe(400);

    const badSlug = await request(app).get('/api/cricket/matches/bad$slug!here');
    expect(badSlug.status).toBe(400);

    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('fails gracefully with 502 on upstream failure when cache is empty', async () => {
    global.fetch = jest.fn(async () => mockJsonResponse({}, 503));

    const res = await request(app).get('/api/cricket/live');
    expect(res.status).toBe(502);
    expect(res.body.error?.code).toBe('SPORTSCORE_UPSTREAM_ERROR');
  });

  test('serves stale cache with warning if upstream fails after cache expiry', async () => {
    let now = 1_700_000_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);

    const first = await request(app).get('/api/cricket/live');
    expect(first.status).toBe(200);
    expect(first.body.stale).toBe(false);

    // Expire cache and simulate upstream outage
    now += 65_000;
    global.fetch = jest.fn(async () => {
      throw new Error('Network down');
    });

    const fallback = await request(app).get('/api/cricket/live');
    expect(fallback.status).toBe(200);
    expect(fallback.body.stale).toBe(true);
    expect(fallback.body.cached).toBe(true);
    expect(fallback.body.warning).toMatch(/temporarily unavailable/i);
    expect(fallback.body.matches[0].home).toBe('Australia');
  });

  test('preserves null and empty innings fields instead of coercing them to 0', async () => {
    global.fetch = jest.fn(async () =>
      mockJsonResponse({
        sport: 'cricket',
        date: '2026-12-27',
        matches: [
          {
            home: 'India',
            away: 'England',
            slug: 'india-vs-england',
            status: 'notstarted',
            home_innings: [{ runs: null, wickets: '', overs: '' }],
            away_innings: [],
          },
        ],
      })
    );

    const res = await request(app).get('/api/cricket/live');
    expect(res.status).toBe(200);
    expect(res.body.matches[0].slug).toBe('india-vs-england');
    expect(res.body.matches[0].homeInnings[0]).toEqual({
      index: 1,
      runs: null,
      wickets: null,
      overs: null,
      superOver: false,
    });
  });
});

