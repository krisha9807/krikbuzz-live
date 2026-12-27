const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { recordError } = require('../utils/errorTracker');

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,160}$/i;
const LIVE_STATUSES = new Set(['live', 'inprogress', 'in_progress']);

const ATTRIBUTION = 'Powered by SportScore';
const ATTRIBUTION_URL = 'https://sportscore.com';
const UNAVAILABLE_MESSAGE = 'Live cricket data temporarily unavailable.';
const NO_LIVE_MESSAGE = 'No live cricket matches currently.';

// In-memory TTL cache + in-flight request deduplication (no fake fallback!)
const cache = new Map();
const inFlight = new Map();

const clearSportScoreCache = () => {
  cache.clear();
  inFlight.clear();
};

const isLiveStatus = (status) =>
  LIVE_STATUSES.has(String(status || '').trim().toLowerCase());

const toFiniteNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const validateSlug = (rawSlug) => {
  const value = String(rawSlug || '').trim();
  if (!SLUG_REGEX.test(value)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid match slug format.');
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

const oversToBalls = (oversValue) => {
  if (oversValue === null || oversValue === undefined || oversValue === '') {
    return null;
  }
  const str = String(oversValue).trim();
  if (!/^\d+(\.\d+)?$/.test(str)) return null;
  const [wholePart, fracPart] = str.split('.');
  const completedOvers = Number.parseInt(wholePart, 10);
  const extraBalls = fracPart ? Number.parseInt(fracPart[0], 10) : 0;
  if (
    !Number.isFinite(completedOvers) ||
    completedOvers < 0 ||
    !Number.isFinite(extraBalls) ||
    extraBalls < 0 ||
    extraBalls > 5
  ) {
    return null;
  }
  return completedOvers * 6 + extraBalls;
};

const calculateRunRate = (runs, oversValue) => {
  const numericRuns = toFiniteNumber(runs);
  const balls = oversToBalls(oversValue);
  if (numericRuns === null || balls === null || balls <= 0) return null;
  return Number(((numericRuns / balls) * 6).toFixed(2));
};

const normalizeInningsList = (innings) => {
  if (!Array.isArray(innings)) return [];
  return innings.map((inn, index) => {
    const runs = toFiniteNumber(inn?.runs);
    const wickets = toFiniteNumber(inn?.wickets);
    const overs = inn?.overs != null && inn?.overs !== '' ? String(inn.overs) : null;
    return {
      index: index + 1,
      runs,
      wickets,
      overs,
      runRate: calculateRunRate(runs, overs),
      superOver: Boolean(inn?.super_over),
    };
  });
};

const resolveBattingTeam = (raw, homeInnings, awayInnings) => {
  const explicit = String(raw?.batting_team || raw?.cricket?.batting_team || '')
    .trim()
    .toLowerCase();
  if (explicit === 'home' || explicit === 'away') return explicit;
  if (explicit && raw?.home && explicit === String(raw.home).trim().toLowerCase()) {
    return 'home';
  }
  if (explicit && raw?.away && explicit === String(raw.away).trim().toLowerCase()) {
    return 'away';
  }
  if (homeInnings.length > 0 && awayInnings.length === 0) return 'home';
  if (awayInnings.length > 0 && homeInnings.length === 0) return 'away';
  if (homeInnings.length === 1 && awayInnings.length === 1) {
    const homeLast = homeInnings[0];
    const awayLast = awayInnings[0];
    if (homeLast.wickets === 10 && awayLast.wickets !== null && awayLast.wickets < 10) {
      return 'away';
    }
    if (awayLast.wickets === 10 && homeLast.wickets !== null && homeLast.wickets < 10) {
      return 'home';
    }
  }
  return null;
};

const deriveLiveMetrics = (raw, homeInnings, awayInnings) => {
  const battingTeam = resolveBattingTeam(raw, homeInnings, awayInnings);
  const bowlingTeam =
    battingTeam === 'home' ? 'away' : battingTeam === 'away' ? 'home' : null;
  const totalInningsCount = homeInnings.length + awayInnings.length;
  const currentInnings = totalInningsCount > 0 ? totalInningsCount : null;

  const activeInningsList =
    battingTeam === 'home'
      ? homeInnings
      : battingTeam === 'away'
        ? awayInnings
        : [];
  const activeInning =
    activeInningsList.length > 0
      ? activeInningsList[activeInningsList.length - 1]
      : null;

  const currentRunRate =
    toFiniteNumber(raw?.crr ?? raw?.run_rate ?? raw?.cricket?.crr) ??
    (activeInning ? activeInning.runRate : null);

  const totalOvers = toFiniteNumber(
    raw?.total_overs ?? raw?.overs_limit ?? raw?.cricket?.total_overs
  );

  let target = toFiniteNumber(raw?.target ?? raw?.cricket?.target);
  let runsNeeded = toFiniteNumber(raw?.runs_needed ?? raw?.cricket?.runs_needed);
  let ballsRemaining = toFiniteNumber(
    raw?.balls_remaining ?? raw?.cricket?.balls_remaining
  );
  let requiredRunRate = toFiniteNumber(
    raw?.rrr ?? raw?.required_run_rate ?? raw?.cricket?.rrr
  );

  if (
    homeInnings.length === 1 &&
    awayInnings.length === 1 &&
    battingTeam &&
    bowlingTeam
  ) {
    const firstInning = bowlingTeam === 'home' ? homeInnings[0] : awayInnings[0];
    const chaseInning = battingTeam === 'home' ? homeInnings[0] : awayInnings[0];

    if (target === null && firstInning.runs !== null) {
      target = firstInning.runs + 1;
    }
    if (runsNeeded === null && target !== null && chaseInning.runs !== null) {
      runsNeeded = Math.max(0, target - chaseInning.runs);
    }
    if (
      ballsRemaining === null &&
      totalOvers !== null &&
      totalOvers > 0 &&
      chaseInning.overs !== null
    ) {
      const bowledBalls = oversToBalls(chaseInning.overs);
      if (bowledBalls !== null) {
        ballsRemaining = Math.max(0, Math.round(totalOvers * 6) - bowledBalls);
      }
    }
    if (
      requiredRunRate === null &&
      runsNeeded !== null &&
      ballsRemaining !== null &&
      ballsRemaining > 0
    ) {
      requiredRunRate = Number(((runsNeeded / ballsRemaining) * 6).toFixed(2));
    }
  }

  return {
    currentInnings,
    battingTeam,
    bowlingTeam,
    currentRunRate,
    requiredRunRate,
    target,
    runsNeeded,
    ballsRemaining,
    totalOvers,
  };
};

const normalizeMatchSummary = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const rawSlug = typeof raw.slug === 'string' ? raw.slug.trim() : '';
  const slug =
    extractSlugFromUrl(raw.url) || (SLUG_REGEX.test(rawSlug) ? rawSlug : '');
  const status = String(raw.status || 'unknown').trim().toLowerCase();
  const homeInnings = normalizeInningsList(raw.home_innings);
  const awayInnings = normalizeInningsList(raw.away_innings);
  const metrics = deriveLiveMetrics(raw, homeInnings, awayInnings);

  return {
    slug,
    providerId: raw.id || null,
    home: raw.home || '',
    away: raw.away || '',
    homeSlug: raw.home_slug || '',
    awaySlug: raw.away_slug || '',
    homeLogo: raw.home_logo || null,
    awayLogo: raw.away_logo || null,
    homeScore: raw.home_score_text || raw.home_score || '',
    awayScore: raw.away_score_text || raw.away_score || '',
    homeInnings,
    awayInnings,
    status,
    isLive: isLiveStatus(status),
    statusText: raw.status_text || '',
    time: raw.time || null,
    competition: raw.competition || '',
    competitionSlug: raw.competition_slug || '',
    competitionLogo: raw.competition_logo || null,
    country: raw.country || '',
    countryLogo: raw.country_logo || null,
    resultText: raw.result_text || '',
    winner: raw.winner || '',
    providerUrl: raw.url || null,
    source: 'sportscore',
    ...metrics,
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
      team: inn?.team || inn?.batting_team || '',
      battingRuns: toFiniteNumber(inn?.batting_runs),
      battingBalls: toFiniteNumber(inn?.batting_balls),
      extras: toFiniteNumber(inn?.extras),
      batting: Array.isArray(inn?.batting)
        ? inn.batting.map((b) => ({
            name: b?.name || 'Unknown',
            runs: toFiniteNumber(b?.runs),
            balls: toFiniteNumber(b?.balls),
            fours: toFiniteNumber(b?.fours),
            sixes: toFiniteNumber(b?.sixes),
            strikeRate: b?.sr ?? null,
            out: Boolean(b?.out),
            dismissal: b?.dismissal || '',
          }))
        : [],
      bowling: Array.isArray(inn?.bowling)
        ? inn.bowling.map((bw) => ({
            name: bw?.name || 'Unknown',
            overs: bw?.overs ?? null,
            maidens: toFiniteNumber(bw?.maidens),
            runs: toFiniteNumber(bw?.runs),
            wickets: toFiniteNumber(bw?.wickets),
            economy: bw?.econ ?? null,
          }))
        : [],
    })),
  };
};

const assertConfigured = () => {
  if (!env.sportScoreBaseUrl) {
    throw new ApiError(
      503,
      'SPORTSCORE_NOT_CONFIGURED',
      'Cricket API base URL (SPORTSCORE_BASE_URL) is not configured on the backend.'
    );
  }
};

const fetchWithCache = async (cacheKey, endpointPath, { bypassCache = false } = {}) => {
  assertConfigured();

  const now = Date.now();
  const cachedEntry = cache.get(cacheKey);
  if (!bypassCache && cachedEntry && now < cachedEntry.expiresAt) {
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
        if (response.status === 404) {
          throw new ApiError(404, 'NOT_FOUND', 'Live match not found on SportScore.');
        }
        if (response.status === 429) {
          throw new ApiError(
            429,
            'SPORTSCORE_RATE_LIMITED',
            'Live cricket API rate limit exceeded. Please try again shortly.'
          );
        }
        throw new ApiError(
          502,
          'SPORTSCORE_UPSTREAM_ERROR',
          UNAVAILABLE_MESSAGE
        );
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
      if (err instanceof ApiError && err.statusCode === 404) {
        throw err;
      }

      const safeCode = err?.code || (err?.name === 'TimeoutError' ? 'SPORTSCORE_TIMEOUT' : 'SPORTSCORE_UNAVAILABLE');
      recordError({
        scope: 'SPORTSCORE',
        code: safeCode,
        message: `${endpointPath}: ${err?.message || 'Upstream request failed'}`,
      });

      if (cachedEntry) {
        return {
          data: cachedEntry.data,
          cached: true,
          stale: true,
          fetchedAt: cachedEntry.fetchedAt,
          warning: `${UNAVAILABLE_MESSAGE} Showing last verified update.`,
        };
      }

      if (err instanceof ApiError) {
        throw err;
      }
      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new ApiError(
        isTimeout ? 504 : 502,
        isTimeout ? 'SPORTSCORE_TIMEOUT' : 'SPORTSCORE_UNAVAILABLE',
        UNAVAILABLE_MESSAGE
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
  updateMode: 'periodic',
  pollIntervalSeconds: Math.round(env.sportScorePollIntervalMs / 1000),
  cacheTtlSeconds: Math.round(env.sportScoreCacheTtlMs / 1000),
  cached: meta.cached,
  stale: meta.stale,
  fetchedAt: meta.fetchedAt,
  ...(meta.warning ? { warning: meta.warning } : {}),
});

/**
 * Retrieve strictly ongoing LIVE / IN PROGRESS cricket matches only.
 * Upcoming, scheduled, completed, abandoned, or demo matches are NEVER returned.
 */
const getLiveCricketMatches = async ({ bypassCache = false } = {}) => {
  const result = await fetchWithCache('live', '/cricket/live/', { bypassCache });
  const rawMatches = Array.isArray(result.data?.matches) ? result.data.matches : [];
  const matches = rawMatches
    .map(normalizeMatchSummary)
    .filter((m) => m && m.isLive);

  return {
    ...buildAttributionMeta(result),
    liveOnly: true,
    count: matches.length,
    message: matches.length === 0 ? NO_LIVE_MESSAGE : null,
    matches,
  };
};

/**
 * Fetch detailed verified data for a real cricket match from SportScore.
 * Never fabricates missing ball-by-ball, batting, or bowling fields.
 */
const getCricketMatchDetails = async (rawSlug, { bypassCache = false } = {}) => {
  const slug = validateSlug(rawSlug);
  const result = await fetchWithCache(
    `match:${slug.toLowerCase()}`,
    `/match/?sport=cricket&slug=${encodeURIComponent(slug)}`,
    { bypassCache }
  );

  const rawMatch = result.data?.match;
  if (!rawMatch || typeof rawMatch !== 'object') {
    throw new ApiError(404, 'NOT_FOUND', `Live match "${slug}" not found on SportScore.`);
  }

  const summary = normalizeMatchSummary(rawMatch);
  const scorecard = normalizeScorecard(rawMatch.scorecard);
  const ballByBall = Array.isArray(rawMatch.ball_by_ball)
    ? rawMatch.ball_by_ball
    : Array.isArray(rawMatch.commentary)
      ? rawMatch.commentary
      : [];
  const overByOver = Array.isArray(rawMatch.over_by_over)
    ? rawMatch.over_by_over
    : Array.isArray(rawMatch.overs_summary)
      ? rawMatch.overs_summary
      : [];
  const fallOfWickets = Array.isArray(rawMatch.fall_of_wickets)
    ? rawMatch.fall_of_wickets
    : Array.isArray(rawMatch.fow)
      ? rawMatch.fow
      : [];
  const currentBatters = Array.isArray(rawMatch.current_batters)
    ? rawMatch.current_batters
    : Array.isArray(rawMatch.current_batsmen)
      ? rawMatch.current_batsmen
      : Array.isArray(rawMatch.cricket?.batters)
        ? rawMatch.cricket.batters
        : [];
  const currentBowler = rawMatch.current_bowler || rawMatch.cricket?.bowler || null;
  const partnership =
    rawMatch.partnership ||
    rawMatch.current_partnership ||
    rawMatch.cricket?.partnership ||
    null;

  return {
    ...buildAttributionMeta(result),
    updated: result.data?.updated || result.fetchedAt,
    match: {
      ...summary,
      slug: summary.slug || slug,
      providerId: rawMatch.id || null,
      venue: rawMatch.venue || '',
      venueCity: rawMatch.venue_city || '',
      cricket: rawMatch.cricket || null,
      scorecard,
      partnership: partnership || null,
      fallOfWickets,
      overByOver,
      currentBatters,
      currentBowler,
      // Explicitly never fabricate ball-by-ball updates
      ballByBallAvailable: ballByBall.length > 0,
      ballByBall,
    },
  };
};

const getProviderConfigStatus = () => ({
  provider: 'SportScore',
  configured: Boolean(env.sportScoreBaseUrl),
  requiresApiKey: false,
  baseUrl: env.sportScoreBaseUrl || null,
  cacheTtlSeconds: Math.round(env.sportScoreCacheTtlMs / 1000),
  pollIntervalSeconds: Math.round(env.sportScorePollIntervalMs / 1000),
  updateMode: 'periodic',
});

module.exports = {
  getLiveCricketMatches,
  getCricketMatchDetails,
  getProviderConfigStatus,
  clearSportScoreCache,
  isLiveStatus,
  oversToBalls,
  calculateRunRate,
  ATTRIBUTION,
  ATTRIBUTION_URL,
  UNAVAILABLE_MESSAGE,
  NO_LIVE_MESSAGE,
};
