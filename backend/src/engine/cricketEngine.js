/**
 * Pure, side-effect-free Cricket Scoring Engine.
 * Uses integer legalBalls (6 legal deliveries per completed over) as the
 * single source of truth — never floating-point base-10 arithmetic.
 */

const WIDE_ALLOWED_WICKETS = new Set(['stumped', 'run_out', 'hit_wicket']);
const NO_BALL_ALLOWED_WICKETS = new Set(['run_out']);
const VALID_EXTRAS = new Set(['none', 'wide', 'no_ball', 'bye', 'leg_bye']);
const VALID_WICKET_TYPES = new Set([
  'bowled',
  'caught',
  'lbw',
  'run_out',
  'stumped',
  'hit_wicket',
]);

const formatOvers = (legalBalls = 0) => {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
};

const calculateRunRate = (runs = 0, legalBalls = 0) => {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
};

const createEmptyExtras = () => ({
  total: 0,
  wides: 0,
  noBalls: 0,
  byes: 0,
  legByes: 0,
});

const buildBallLabel = ({ extraType, batterRuns, extraRuns, wicket }) => {
  if (wicket) {
    if (extraType === 'wide') return 'WD+W';
    if (extraType === 'no_ball') return 'NB+W';
    return 'W';
  }
  switch (extraType) {
    case 'wide':
      return extraRuns > 1 ? `WD+${extraRuns - 1}` : 'WD';
    case 'no_ball':
      return batterRuns > 0
        ? `NB+${batterRuns}`
        : extraRuns > 1
          ? `NB+${extraRuns - 1}`
          : 'NB';
    case 'bye':
      return `B${extraRuns}`;
    case 'leg_bye':
      return `LB${extraRuns}`;
    default:
      return String(batterRuns);
  }
};

/**
 * Validate and apply a single delivery to an innings state snapshot.
 * Returns { ball, nextState, overCompleted, inningsEnded, matchEnded }.
 */
const applyDelivery = (state, input = {}) => {
  const extraType = input.extraType || 'none';
  if (!VALID_EXTRAS.has(extraType)) {
    throw new Error(`Invalid extraType: ${extraType}`);
  }

  let batterRuns = Number(input.batterRuns ?? 0);
  let extraRuns = Number(input.extraRuns ?? 0);
  const wicket = Boolean(input.wicket);
  const wicketType = wicket ? input.wicketType || 'bowled' : null;

  if (!Number.isInteger(batterRuns) || batterRuns < 0) {
    throw new Error('batterRuns must be a non-negative integer.');
  }
  if (!Number.isInteger(extraRuns) || extraRuns < 0) {
    throw new Error('extraRuns must be a non-negative integer.');
  }

  let isLegalDelivery = true;
  let physicalRunsForStrike = 0;
  const extrasDelta = createEmptyExtras();

  switch (extraType) {
    case 'none':
      isLegalDelivery = true;
      extraRuns = 0;
      physicalRunsForStrike = batterRuns;
      break;

    case 'wide':
      isLegalDelivery = false;
      batterRuns = 0;
      extraRuns = Math.max(1, extraRuns);
      physicalRunsForStrike = extraRuns - 1;
      extrasDelta.wides = extraRuns;
      extrasDelta.total = extraRuns;
      break;

    case 'no_ball':
      isLegalDelivery = false;
      extraRuns = Math.max(1, extraRuns);
      physicalRunsForStrike = batterRuns + (extraRuns - 1);
      extrasDelta.noBalls = extraRuns;
      extrasDelta.total = extraRuns;
      break;

    case 'bye':
      isLegalDelivery = true;
      batterRuns = 0;
      extraRuns = Math.max(1, extraRuns);
      physicalRunsForStrike = extraRuns;
      extrasDelta.byes = extraRuns;
      extrasDelta.total = extraRuns;
      break;

    case 'leg_bye':
      isLegalDelivery = true;
      batterRuns = 0;
      extraRuns = Math.max(1, extraRuns);
      physicalRunsForStrike = extraRuns;
      extrasDelta.legByes = extraRuns;
      extrasDelta.total = extraRuns;
      break;

    default:
      break;
  }

  if (wicket) {
    if (!VALID_WICKET_TYPES.has(wicketType)) {
      throw new Error(`Invalid wicketType: ${wicketType}`);
    }
    if (extraType === 'wide' && !WIDE_ALLOWED_WICKETS.has(wicketType)) {
      throw new Error(`Dismissal type "${wicketType}" is not allowed on a wide.`);
    }
    if (extraType === 'no_ball' && !NO_BALL_ALLOWED_WICKETS.has(wicketType)) {
      throw new Error(`Dismissal type "${wicketType}" is not allowed on a no-ball.`);
    }
  }

  const prevLegalBalls = state.legalBalls || 0;
  const totalRuns = batterRuns + extraRuns;
  const nextLegalBalls = prevLegalBalls + (isLegalDelivery ? 1 : 0);
  const nextScore = (state.currentScore || 0) + totalRuns;
  const nextWickets = Math.min(10, (state.wickets || 0) + (wicket ? 1 : 0));

  const overNumber = Math.floor(prevLegalBalls / 6) + 1;
  const ballNumber = isLegalDelivery
    ? (prevLegalBalls % 6) + 1
    : prevLegalBalls % 6;
  const oversDisplay = formatOvers(nextLegalBalls);
  const runRate = calculateRunRate(nextScore, nextLegalBalls);

  const prevExtras = state.extras || createEmptyExtras();
  const nextExtras = {
    total: (prevExtras.total || 0) + extrasDelta.total,
    wides: (prevExtras.wides || 0) + extrasDelta.wides,
    noBalls: (prevExtras.noBalls || 0) + extrasDelta.noBalls,
    byes: (prevExtras.byes || 0) + extrasDelta.byes,
    legByes: (prevExtras.legByes || 0) + extrasDelta.legByes,
  };

  let striker = input.batter || state.striker || '';
  let nonStriker = state.nonStriker || '';
  const bowler = input.bowler || state.currentBowler || '';
  const dismissedBatter = wicket ? striker : null;

  // Replace dismissed batter before strike rotation (MCC 2022 caught rule defaults new batter to striker)
  if (wicket && input.incomingBatter) {
    striker = input.incomingBatter;
  }

  // Rotate strike on odd physical runs
  if (physicalRunsForStrike % 2 === 1 && nonStriker) {
    const tmp = striker;
    striker = nonStriker;
    nonStriker = tmp;
  }

  // Check over completion: exactly 6 legal deliveries
  const overCompleted = isLegalDelivery && nextLegalBalls % 6 === 0;
  let nextBowler = bowler;
  let lastBowler = state.lastBowler || '';

  if (overCompleted && nonStriker) {
    const tmp = striker;
    striker = nonStriker;
    nonStriker = tmp;
    lastBowler = bowler;
    if (input.nextBowler) {
      nextBowler = input.nextBowler;
    }
  }

  const totalOvers = state.totalOvers || 20;
  const maxLegalBalls = totalOvers * 6;
  const innings = state.innings || 1;
  const target = state.target ?? null;

  const allOut = nextWickets >= 10;
  const oversExhausted = nextLegalBalls >= maxLegalBalls;
  const targetChased = innings === 2 && target !== null && nextScore >= target;

  const inningsEnded = allOut || oversExhausted || targetChased;
  const matchEnded = innings === 2 && inningsEnded;

  const ball = {
    innings,
    overNumber,
    ballNumber,
    oversDisplay,
    batter: input.batter || state.striker || '',
    bowler,
    batterRuns,
    extraRuns,
    extraType,
    totalRuns,
    wicket,
    wicketType,
    dismissedBatter,
    isLegalDelivery,
    label: buildBallLabel({ extraType, batterRuns, extraRuns, wicket }),
    scoreAfter: {
      currentScore: nextScore,
      wickets: nextWickets,
      legalBalls: nextLegalBalls,
      overs: oversDisplay,
      runRate,
    },
  };

  const nextState = {
    innings,
    currentScore: nextScore,
    wickets: nextWickets,
    legalBalls: nextLegalBalls,
    overs: oversDisplay,
    runRate,
    extras: nextExtras,
    striker,
    nonStriker,
    currentBowler: nextBowler,
    lastBowler,
    totalOvers,
    target,
  };

  return {
    ball,
    nextState,
    overCompleted,
    inningsEnded,
    matchEnded,
    targetChased,
  };
};

/**
 * Recompute scoreboard strictly from an ordered array of persisted Ball records.
 */
const computeScoreboardFromBalls = (balls = []) => {
  let currentScore = 0;
  let wickets = 0;
  let legalBalls = 0;
  let lastSeq = 0;
  const extras = createEmptyExtras();

  for (const ball of balls) {
    currentScore += ball.totalRuns || 0;
    if (ball.wicket) wickets += 1;
    if (ball.isLegalDelivery) legalBalls += 1;
    if (ball.seq > lastSeq) lastSeq = ball.seq;

    if (ball.extraRuns > 0) {
      extras.total += ball.extraRuns;
      if (ball.extraType === 'wide') extras.wides += ball.extraRuns;
      else if (ball.extraType === 'no_ball') extras.noBalls += ball.extraRuns;
      else if (ball.extraType === 'bye') extras.byes += ball.extraRuns;
      else if (ball.extraType === 'leg_bye') extras.legByes += ball.extraRuns;
    }
  }

  wickets = Math.min(10, wickets);

  return {
    currentScore,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(currentScore, legalBalls),
    extras,
    lastSeq,
    ballCount: balls.length,
  };
};

module.exports = {
  formatOvers,
  calculateRunRate,
  createEmptyExtras,
  applyDelivery,
  computeScoreboardFromBalls,
};
