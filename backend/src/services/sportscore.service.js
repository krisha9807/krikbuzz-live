const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,160}$/i;

const ATTRIBUTION = 'Powered by SportScore';
const ATTRIBUTION_URL = 'https://sportscore.com';

// In-memory TTL cache + in-flight request deduplication
const cache = new Map();
const inFlight = new Map();

const clearSportScoreCache = () => {
  cache.clear();
  inFlight.clear();
};

const getTodayIsoDate = () => new Date().toISOString().slice(0, 10);

const validateDate = (rawDate) => {
  const value = rawDate ? String(rawDate).trim() : getTodayIsoDate();
  if (!DATE_REGEX.test(value)) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Query parameter "date" must be formatted as YYYY-MM-DD.'
    );
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Query parameter "date" is not a valid calendar date.'
    );
  }
  return value;
};

const validateSlug = (rawSlug) => {
  const value = String(rawSlug || '').trim();
  if (!SLUG_REGEX.test(value)) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Invalid match slug format.'
    );
  }
  return value;
};

const extractSlugFromUrl = (urlPath) => {
  if (typeof urlPath !== 'string') return '';
  const match = urlPath.match(/\/cricket\/match\/([^/?#]+)/i);
  if (!match) return '';
  const candidate = match[1].trim();
  return SLUG_REGEX.test(candidate) ? candidate : '';
};

const toFiniteNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const normalizeInningsList = (innings) => {
  if (!Array.isArray(innings)) return [];
  return innings.map((inn, index) => ({
    index: index + 1,
    runs: toFiniteNumber(inn?.runs),
    wickets: toFiniteNumber(inn?.wickets),
    overs: inn?.overs != null && inn?.overs !== '' ? String(inn.overs) : null,
    superOver: Boolean(inn?.super_over),
  }));
};

const normalizeMatchSummary = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const rawSlug = typeof raw.slug === 'string' ? raw.slug.trim() : '';
  const slug =
    extractSlugFromUrl(raw.url) || (SLUG_REGEX.test(rawSlug) ? rawSlug : '');
  return {
    slug,
    home: raw.home || '',
    away: raw.away || '',
    homeSlug: raw.home_slug || '',
    awaySlug: raw.away_slug || '',
    homeLogo: raw.home_logo || null,
    awayLogo: raw.away_logo || null,
    homeScore: raw.home_score_text || raw.home_score || '',
    awayScore: raw.away_score_text || raw.away_score || '',
    homeInnings: normalizeInningsList(raw.home_innings),
    awayInnings: normalizeInningsList(raw.away_innings),
    status: String(raw.status || 'unknown').toLowerCase(),
    statusText: raw.status_text || '',
    time: raw.time || null,
    competition: raw.competition || '',
    competitionSlug: raw.competition_slug || '',
    competitionLogo: raw.competition_logo || null,
    competitionPopular: Boolean(raw.competition_popular),
    country: raw.country || '',
    countryLogo: raw.country_logo || null,
    resultText: raw.result_text || '',
    winner: raw.winner || '',
    providerUrl: raw.url || null,
    source: 'sportscore',
  };
};

const normalizeScorecard = (rawScorecard) => {
  const rawInnings = rawScorecard?.innings;
  if (!Array.isArray(rawInnings) || rawInnings.length === 0) {
    return null;
  }

  return {
    innings: rawInnings.map((inn, idx) => ({
      inning: toFiniteNumber(inn?.inning) ?? idx + 1,
      battingRuns: toFiniteNumber(inn?.batting_runs),
      battingBalls: toFiniteNumber(inn?.batting_balls),
      extras: toFiniteNumber(inn?.extras),
      batting: Array.isArray(inn?.batting)
        ? inn.batting.map((b) => ({
            name: b?.name || 'Unknown',
            runs: b?.runs ?? null,
            balls: b?.balls ?? null,
            fours: b?.fours ?? null,
            sixes: b?.sixes ?? null,
            strikeRate: b?.sr ?? null,
            out: Boolean(b?.out),
            dismissal: b?.dismissal || '',
          }))
        : [],
      bowling: Array.isArray(inn?.bowling)
        ? inn.bowling.map((bw) => ({
            name: bw?.name || 'Unknown',
            overs: bw?.overs ?? null,
            maidens: bw?.maidens ?? null,
            runs: bw?.runs ?? null,
            wickets: bw?.wickets ?? null,
            economy: bw?.econ ?? null,
          }))
        : [],
    })),
  };
};

const fetchWithCache = async (cacheKey, endpointPath) => {
  const now = Date.now();
  const cachedEntry = cache.get(cacheKey);
  if (cachedEntry && now < cachedEntry.expiresAt) {
    return {
      data: cachedEntry.data,
      cached: true,
      stale: false,
      fetchedAt: cachedEntry.fetchedAt,
      warning: null,
    };
  }

  if (inFlight.has(cacheKey)) {
    return inFlight.get(cacheKey);
  }

  const url = `${env.sportScoreBaseUrl}${endpointPath}`;
  const promise = (async () => {
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': env.sportScoreUserAgent,
        },
        signal: AbortSignal.timeout(env.sportScoreTimeoutMs),
      });

      if (!response.ok) {
        const err = new ApiError(
          response.status === 404 ? 404 : 502,
          response.status === 404 ? 'NOT_FOUND' : 'SPORTSCORE_UPSTREAM_ERROR',
          response.status === 404
            ? 'Match not found on SportScore.'
            : `SportScore API responded with HTTP ${response.status}.`
        );
        throw err;
      }

      const payload = await response.json();
      const fetchedAt = new Date().toISOString();
      cache.set(cacheKey, {
        data: payload,
        fetchedAt,
        expiresAt: Date.now() + env.sportScoreCacheTtlMs,
      });

      return {
        data: payload,
        cached: false,
        stale: false,
        fetchedAt,
        warning: null,
      };
    } catch (err) {
      // Do not turn upstream 404 into stale data or retry
      if (err instanceof ApiError && err.statusCode === 404) {
        throw err;
      }

      if (cachedEntry) {
        return {
          data: cachedEntry.data,
          cached: true,
          stale: true,
          fetchedAt: cachedEntry.fetchedAt,
          warning: 'SportScore is temporarily unavailable. Showing last cached data.',
        };
      }

      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      if (err instanceof ApiError) {
        throw err;
      }
      throw new ApiError(
        isTimeout ? 504 : 502,
        isTimeout ? 'SPORTSCORE_TIMEOUT' : 'SPORTSCORE_UNAVAILABLE',
        isTimeout
          ? 'SportScore API request timed out.'
          : 'Unable to reach the SportScore cricket API right now.'
      );
    } finally {
      inFlight.delete(cacheKey);
    }
  })();

  inFlight.set(cacheKey, promise);
  return promise;
};

const buildAttributionMeta = (meta) => ({
  provider: 'SportScore',
  attribution: ATTRIBUTION,
  attributionUrl: ATTRIBUTION_URL,
  cacheTtlSeconds: Math.round(env.sportScoreCacheTtlMs / 1000),
  cached: meta.cached,
  stale: meta.stale,
  fetchedAt: meta.fetchedAt,
  ...(meta.warning ? { warning: meta.warning } : {}),
});

const getLiveCricketMatches = async () => {
  const result = await fetchWithCache('live', '/cricket/live/');
  const rawMatches = Array.isArray(result.data?.matches) ? result.data.matches : [];
  const matches = rawMatches.map(normalizeMatchSummary).filter(Boolean);

  return {
    ...buildAttributionMeta(result),
    date: result.data?.date || getTodayIsoDate(),
    count: matches.length,
    matches,
  };
};

const getCricketFixtures = async (rawDate) => {
  const date = validateDate(rawDate);
  const result = await fetchWithCache(
    `fixtures:${date}`,
    `/fixtures/?sport=cricket&date=${encodeURIComponent(date)}`
  );
  const rawMatches = Array.isArray(result.data?.matches) ? result.data.matches : [];
  const matches = rawMatches.map(normalizeMatchSummary).filter(Boolean);

  return {
    ...buildAttributionMeta(result),
    date: result.data?.date || date,
    count: matches.length,
    matches,
  };
};

const getRealCricketOverview = async (rawDate) => {
  const date = validateDate(rawDate);
  const [liveSettled, fixturesSettled] = await Promise.allSettled([
    getLiveCricketMatches(),
    getCricketFixtures(date),
  ]);

  const liveOk = liveSettled.status === 'fulfilled';
  const fixturesOk = fixturesSettled.status === 'fulfilled';

  if (!liveOk && !fixturesOk) {
    throw liveSettled.reason || fixturesSettled.reason;
  }

  const liveMatches = liveOk ? liveSettled.value.matches : [];
  const fixtureMatches = fixturesOk ? fixturesSettled.value.matches : [];

  const warnings = [];
  if (!liveOk) warnings.push('Live cricket feed temporarily unavailable.');
  if (!fixturesOk) warnings.push('Fixtures feed temporarily unavailable.');
  if (liveOk && liveSettled.value.warning) warnings.push(liveSettled.value.warning);
  if (fixturesOk && fixturesSettled.value.warning) warnings.push(fixturesSettled.value.warning);

  // Deduplicate combined list by slug (falling back to home+away+time)
  const seen = new Set();
  const combined = [];
  for (const m of [...liveMatches, ...fixtureMatches]) {
    const key = m.slug || `${m.home}|${m.away}|${m.time || ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(m);
    }
  }

  const primaryMeta = liveOk ? liveSettled.value : fixturesSettled.value;

  return {
    provider: 'SportScore',
    attribution: ATTRIBUTION,
    attributionUrl: ATTRIBUTION_URL,
    cacheTtlSeconds: Math.round(env.sportScoreCacheTtlMs / 1000),
    date,
    cached: Boolean(
      (liveOk ? liveSettled.value.cached : true) &&
        (fixturesOk ? fixturesSettled.value.cached : true)
    ),
    stale: Boolean(
      (liveOk && liveSettled.value.stale) ||
        (fixturesOk && fixturesSettled.value.stale) ||
        !liveOk ||
        !fixturesOk
    ),
    fetchedAt: primaryMeta.fetchedAt,
    ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
    liveCount: liveMatches.length,
    fixturesCount: fixtureMatches.length,
    count: combined.length,
    live: liveMatches,
    fixtures: fixtureMatches,
    matches: combined,
  };
};

const getCricketMatchDetails = async (rawSlug) => {
  const slug = validateSlug(rawSlug);
  const result = await fetchWithCache(
    `match:${slug.toLowerCase()}`,
    `/match/?sport=cricket&slug=${encodeURIComponent(slug)}`
  );

  const rawMatch = result.data?.match;
  if (!rawMatch || typeof rawMatch !== 'object') {
    throw new ApiError(404, 'NOT_FOUND', `Match "${slug}" not found on SportScore.`);
  }

  const summary = normalizeMatchSummary(rawMatch);
  const scorecard = normalizeScorecard(rawMatch.scorecard);
  const hasBallByBall = Array.isArray(rawMatch.ball_by_ball) && rawMatch.ball_by_ball.length > 0;

  return {
    ...buildAttributionMeta(result),
    updated: result.data?.updated || null,
    match: {
      ...summary,
      slug: summary.slug || slug,
      providerId: rawMatch.id || null,
      venue: rawMatch.venue || '',
      venueCity: rawMatch.venue_city || '',
      cricket: rawMatch.cricket || null,
      scorecard,
      // Explicitly never fabricate ball-by-ball data
      ballByBallAvailable: hasBallByBall,
      ballByBall: hasBallByBall ? rawMatch.ball_by_ball : [],
    },
  };
};

module.exports = {
  getLiveCricketMatches,
  getCricketFixtures,
  getRealCricketOverview,
  getCricketMatchDetails,
  clearSportScoreCache,
  ATTRIBUTION,
};
