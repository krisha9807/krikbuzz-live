const ApiError = require('../../utils/ApiError');
const { generateContent, getGeminiConfig, logGeminiError } = require('./gemini.client');

const INSUFFICIENT_DATA_MESSAGE = 'Not enough verified match data available.';

const COMMENTARY_SYSTEM_INSTRUCTION = `You are a concise, factual live cricket commentator.
Write 1 to 2 crisp broadcast sentences describing ONLY the verified live cricket match data inside <LIVE_MATCH_DATA>...</LIVE_MATCH_DATA>.
Strict rules:
- Use ONLY team names, player names, scores, wickets, overs, run rates, targets, and ball-by-ball events explicitly present in <LIVE_MATCH_DATA>.
- Copy player and team names verbatim.
- NEVER invent scores, wickets, boundaries, shot names, player statistics, partnerships, or match events.
- If data is insufficient, respond exactly: Not enough verified match data available.
- Return plain text only (no markdown, no JSON, no quotes).`;

let customCommentaryGenerator = null;

const setCommentaryGenerator = (fn) => {
  customCommentaryGenerator = typeof fn === 'function' ? fn : null;
};

const collectAllowedNumbers = (value, out = new Set()) => {
  if (value === null || value === undefined) return out;
  if (typeof value === 'number' && Number.isFinite(value)) {
    out.add(String(value));
    out.add(String(Math.round(value)));
    if (Number.isInteger(value) && value >= 0 && value <= 999) {
      out.add(value.toFixed(0));
    }
    return out;
  }
  if (typeof value === 'string') {
    const matches = value.match(/\d+(?:\.\d+)?/g);
    if (matches) {
      for (const m of matches) {
        out.add(m);
        const asNum = Number(m);
        if (Number.isFinite(asNum)) out.add(String(asNum));
      }
    }
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAllowedNumbers(item, out);
    return out;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value)) collectAllowedNumbers(v, out);
  }
  return out;
};

const buildVerifiedFactsPayload = (match) => {
  const latestScorecard = (match.scorecard?.innings || [])
    .slice(-1)
    .map((inn) => ({
      inning: inn.inning,
      team: inn.team || '',
      battingRuns: inn.battingRuns,
      extras: inn.extras,
      topBatters: (inn.batting || []).slice(0, 5).map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        out: b.out,
        dismissal: b.dismissal,
      })),
      topBowlers: (inn.bowling || []).slice(0, 4).map((bw) => ({
        name: bw.name,
        overs: bw.overs,
        runs: bw.runs,
        wickets: bw.wickets,
        economy: bw.economy,
      })),
    }));

  const recentBalls = Array.isArray(match.ballByBall)
    ? match.ballByBall.slice(-6)
    : [];

  return {
    home: match.home,
    away: match.away,
    homeScore: match.homeScore,
    awayScore: match.awayScore,
    homeInnings: match.homeInnings,
    awayInnings: match.awayInnings,
    status: match.status,
    statusText: match.statusText,
    competition: match.competition,
    currentInnings: match.currentInnings,
    currentRunRate: match.currentRunRate,
    requiredRunRate: match.requiredRunRate,
    target: match.target,
    runsNeeded: match.runsNeeded,
    ballsRemaining: match.ballsRemaining,
    recentBalls,
    latestScorecard,
  };
};

const hasMinimumVerifiedData = (match) =>
  Boolean(
    match &&
      (match.home || match.away) &&
      (match.homeScore ||
        match.awayScore ||
        (Array.isArray(match.homeInnings) && match.homeInnings.length > 0) ||
        (Array.isArray(match.awayInnings) && match.awayInnings.length > 0) ||
        (Array.isArray(match.scorecard?.innings) &&
          match.scorecard.innings.length > 0))
  );

const validateGroundedCommentary = (text, facts) => {
  if (typeof text !== 'string') return { ok: false, reason: 'EMPTY_TEXT' };
  const cleaned = text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  if (cleaned.length < 10 || cleaned.length > 420) {
    return { ok: false, reason: 'INVALID_LENGTH' };
  }

  const allowed = collectAllowedNumbers(facts);
  const foundNumbers = cleaned.match(/\d+(?:\.\d+)?/g) || [];
  for (const num of foundNumbers) {
    const normalized = String(Number(num));
    if (!allowed.has(num) && !allowed.has(normalized)) {
      return { ok: false, reason: `UNVERIFIED_NUMBER:${num}` };
    }
  }

  return { ok: true, text: cleaned };
};

const generateLiveMatchCommentary = async (match) => {
  if (!hasMinimumVerifiedData(match)) {
    return {
      commentary: INSUFFICIENT_DATA_MESSAGE,
      insufficientData: true,
      groundedOnBallByBall: false,
      model: null,
      generatedAt: new Date().toISOString(),
    };
  }

  const cfg = getGeminiConfig();
  if (!customCommentaryGenerator && !cfg.configured) {
    throw new ApiError(
      503,
      'GEMINI_NOT_CONFIGURED',
      'AI commentary is unavailable because GEMINI_API_KEY is not configured on the backend.'
    );
  }

  const facts = buildVerifiedFactsPayload(match);
  const prompt = `<LIVE_MATCH_DATA>\n${JSON.stringify(facts)}\n</LIVE_MATCH_DATA>`;

  try {
    const raw = customCommentaryGenerator
      ? await customCommentaryGenerator(facts)
      : await generateContent({
          systemInstruction: COMMENTARY_SYSTEM_INSTRUCTION,
          userPrompt: prompt,
          temperature: 0.2,
          maxOutputTokens: 120,
          responseMimeType: 'text/plain',
        });

    const validation = validateGroundedCommentary(raw, facts);
    if (!validation.ok) {
      logGeminiError('COMMENTARY_GUARDRAIL', {
        code: validation.reason,
        message: `Blocked ungrounded commentary (${validation.reason}).`,
      });
      throw new ApiError(
        502,
        'AI_GROUNDING_FAILED',
        'AI commentary could not be verified against live match data and was blocked.'
      );
    }

    return {
      commentary: validation.text,
      insufficientData: false,
      groundedOnBallByBall: facts.recentBalls.length > 0,
      model: cfg.model,
      generatedAt: new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    logGeminiError('COMMENTARY', err);
    const status =
      err?.code === 'GEMINI_NOT_CONFIGURED'
        ? 503
        : err?.code === 'GEMINI_TIMEOUT'
          ? 504
          : err?.code === 'GEMINI_RATE_LIMITED'
            ? 429
            : 502;
    throw new ApiError(
      status,
      err?.code || 'GEMINI_UNAVAILABLE',
      'AI commentary is temporarily unavailable.'
    );
  }
};

module.exports = {
  INSUFFICIENT_DATA_MESSAGE,
  generateLiveMatchCommentary,
  validateGroundedCommentary,
  buildVerifiedFactsPayload,
  hasMinimumVerifiedData,
  setCommentaryGenerator,
};
