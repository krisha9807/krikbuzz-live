const request = require('supertest');
const createApp = require('../src/app');
const { clearSportScoreCache } = require('../src/services/sportscore.service');
const {
  setAskFormatter,
  INSUFFICIENT_DATA_MESSAGE,
} = require('../src/services/ai/askMatch.service');

const MATCHES = {
  'india-vs-england': {
    id: 'prov_ind_eng',
    home: 'India',
    away: 'England',
    home_score_text: '210/3',
    away_score_text: '142/5',
    status: 'live',
    status_text: '2nd Innings',
    competition: 'T20I Series',
    url: '/cricket/match/india-vs-england/',
    batting_team: 'away',
    total_overs: 20,
    home_innings: [{ runs: 210, wickets: 3, overs: '20' }],
    away_innings: [{ runs: 142, wickets: 5, overs: '15.0' }],
    scorecard: {
      innings: [
        {
          inning: 1,
          team: 'India',
          batting_runs: 210,
          extras: 8,
          batting: [{ name: 'Virat Kohli', runs: 92, balls: 54, fours: 8, sixes: 4, out: false }],
          bowling: [{ name: 'Jofra Archer', overs: 4, runs: 36, wickets: 2, econ: '9.00' }],
        },
      ],
    },
  },
  'south-africa-vs-pakistan': {
    id: 'prov_sa_pak',
    home: 'South Africa',
    away: 'Pakistan',
    home_score_text: '175/6',
    away_score_text: '88/2',
    status: 'live',
    status_text: '2nd Innings',
    competition: 'ODI Cup',
    url: '/cricket/match/south-africa-vs-pakistan/',
    batting_team: 'away',
    total_overs: 50,
    home_innings: [{ runs: 175, wickets: 6, overs: '32.0' }],
    away_innings: [{ runs: 88, wickets: 2, overs: '16.0' }],
    scorecard: {
      innings: [
        {
          inning: 1,
          team: 'South Africa',
          batting_runs: 175,
          extras: 5,
          batting: [{ name: 'Aiden Markram', runs: 71, balls: 62, fours: 6, sixes: 2, out: true }],
          bowling: [{ name: 'Shaheen Afridi', overs: 7, runs: 31, wickets: 3, econ: '4.43' }],
        },
      ],
    },
  },
  'west-indies-vs-sri-lanka': {
    id: 'prov_wi_sl',
    home: 'West Indies',
    away: 'Sri Lanka',
    home_score_text: '134/4',
    away_score_text: '',
    status: 'live',
    status_text: '1st Innings',
    competition: 'Test Match',
    url: '/cricket/match/west-indies-vs-sri-lanka/',
    batting_team: 'home',
    home_innings: [{ runs: 134, wickets: 4, overs: '41.0' }],
    away_innings: [],
    scorecard: {
      innings: [
        {
          inning: 1,
          team: 'West Indies',
          batting_runs: 134,
          extras: 4,
          batting: [{ name: 'Nicholas Pooran', runs: 58, balls: 74, fours: 7, sixes: 1, out: false }],
          bowling: [{ name: 'Wanindu Hasaranga', overs: 12, runs: 42, wickets: 2, econ: '3.50' }],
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

describe('Ask Match AI — Dynamic Multi-Match Grounding', () => {
  let app;
  let originalFetch;

  beforeAll(() => {
    app = createApp();
    originalFetch = global.fetch;
  });

  beforeEach(() => {
    clearSportScoreCache();
    setAskFormatter(null);
    global.fetch = jest.fn(async (url) => {
      const str = String(url);
      if (str.includes('/cricket/live/')) {
        return mockJson({ sport: 'cricket', matches: Object.values(MATCHES) });
      }
      if (str.includes('/match/')) {
        const parsed = new URL(str);
        const slug = parsed.searchParams.get('slug');
        if (slug && MATCHES[slug]) {
          return mockJson({
            sport: 'cricket',
            updated: '2026-12-27T12:00:00+00:00',
            match: MATCHES[slug],
          });
        }
        return mockJson({}, 404);
      }
      return mockJson({}, 404);
    });
  });

  afterEach(() => {
    setAskFormatter(null);
    jest.restoreAllMocks();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  test('switches AI context cleanly across 3 distinct live matches without mixing data', async () => {
    const seenContexts = [];
    setAskFormatter(async (_q, facts) => {
      seenContexts.push(facts);
      const top = facts.scorecard.innings[0].batting[0];
      return `${facts.home} vs ${facts.away}: ${top.name} scored ${top.runs} runs.`;
    });

    const cases = [
      { slug: 'india-vs-england', expectHome: 'India', expectPlayer: 'Virat Kohli', expectRuns: '92' },
      { slug: 'south-africa-vs-pakistan', expectHome: 'South Africa', expectPlayer: 'Aiden Markram', expectRuns: '71' },
      { slug: 'west-indies-vs-sri-lanka', expectHome: 'West Indies', expectPlayer: 'Nicholas Pooran', expectRuns: '58' },
    ];

    for (const c of cases) {
      const res = await request(app)
        .post(`/api/matches/${c.slug}/ask`)
        .send({ question: 'Who is the top scorer?' });

      expect(res.status).toBe(200);
      expect(res.body.answer).toContain(c.expectHome);
      expect(res.body.answer).toContain(c.expectPlayer);
      expect(res.body.answer).toContain(c.expectRuns);
      expect(res.body.match.slug).toBe(c.slug);
      expect(res.body.match.home).toBe(c.expectHome);
    }

    // Verify no cross-match contamination
    expect(seenContexts).toHaveLength(3);
    expect(JSON.stringify(seenContexts[0])).not.toContain('Aiden Markram');
    expect(JSON.stringify(seenContexts[1])).not.toContain('Nicholas Pooran');
    expect(JSON.stringify(seenContexts[2])).not.toContain('Virat Kohli');
  });

  test('blocks hallucinated numbers and returns exact provider unavailability message', async () => {
    setAskFormatter(async () => 'Virat Kohli scored 250 runs in this match.');
    const res = await request(app)
      .post('/api/matches/india-vs-england/ask')
      .send({ question: 'Who is the top scorer?' });

    expect(res.status).toBe(200);
    expect(res.body.unavailable).toBe(true);
    expect(res.body.answer).toBe(INSUFFICIENT_DATA_MESSAGE);
  });

  test('handles unknown match slug and out-of-scope questions with exact fallback', async () => {
    const unknown = await request(app)
      .post('/api/matches/nonexistent-slug/ask')
      .send({ question: 'What is the current score?' });
    expect(unknown.status).toBe(200);
    expect(unknown.body.answer).toBe(INSUFFICIENT_DATA_MESSAGE);

    const weather = await request(app)
      .post('/api/matches/india-vs-england/ask')
      .send({ question: 'Will it rain tomorrow?' });
    expect(weather.status).toBe(200);
    expect(weather.body.answer).toBe(INSUFFICIENT_DATA_MESSAGE);
  });

  test('surfaces AI service unavailable error cleanly when Gemini fails', async () => {
    setAskFormatter(async () => {
      const err = new Error('Quota hit');
      err.code = 'GEMINI_QUOTA_EXCEEDED';
      throw err;
    });

    const res = await request(app)
      .post('/api/matches/india-vs-england/ask')
      .send({ question: 'What is the current score?' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('GEMINI_QUOTA_EXCEEDED');
  });
});
