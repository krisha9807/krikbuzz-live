const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const PredictionRound = require('../models/PredictionRound');
const Prediction = require('../models/Prediction');
const OverSettlement = require('../models/OverSettlement');
const sportScoreService = require('./sportscore.service');
const liveCricketStream = require('./liveCricketStream.service');
const wsManager = require('../ws/wsManager');

const NEXT_OVER_RUNS_OPTIONS = ['0-5', '6-10', '11-15', '16+'];
const INNINGS_RUNS_OPTIONS = ['0-120', '121-150', '151-180', '181+'];
const INNINGS_WICKETS_OPTIONS = ['0-3', '4-6', '7-8', '9-10'];
const NEXT_WICKET_METHOD_OPTIONS = ['Bowled', 'Caught', 'LBW', 'Run Out', 'Other'];

const NEXT_OVER_WINDOW_MS = 10 * 60 * 1000; // 10-minute safe fallback window (locks earlier if over starts)
const INNINGS_WINDOW_MS = 60 * 60 * 1000; // 60-minute safe window for innings totals (locks earlier when innings ends)

const isMatchPausedStatus = (statusText = '') =>
  /\b(end of day|stumps|rain|delay|lunch|tea|dinner|drinks|innings break|bad light|wet outfield|suspended)\b/i.test(
    String(statusText || '')
  );

/**
 * Exact base-6 check determining whether a target over has ACTUALLY started.
 * Example: targetOver = 46 starts after 45.0 (270 balls).
 * - "45"   (270 balls) -> false (upcoming)
 * - "45.1" (271 balls) -> true  (started!)
 * - "46.0" (276 balls) -> true  (completed!)
 */
const hasOverStarted = (oversValue, targetOver) => {
  if (!Number.isInteger(targetOver) || targetOver < 1) return false;
  const currentBalls = sportScoreService.oversToBalls(oversValue);
  if (currentBalls === null) return false;
  return currentBalls > (targetOver - 1) * 6;
};

const hasOverCompleted = (oversValue, targetOver) => {
  if (!Number.isInteger(targetOver) || targetOver < 1) return false;
  const currentBalls = sportScoreService.oversToBalls(oversValue);
  if (currentBalls === null) return false;
  return currentBalls >= targetOver * 6;
};

const POINTS = {
  exact: 10,
  adjacent: 3,
  miss: 0,
};

const ensureDbReady = () => {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(
      503,
      'DATABASE_UNAVAILABLE',
      'Database is temporarily unavailable. Predictions could not be loaded.'
    );
  }
};

// Automatically drop stale legacy demo-era unique indexes on older MongoDB instances
let legacyIndexesCleaned = false;
const ensureLegacyIndexesRemoved = async () => {
  if (legacyIndexesCleaned || mongoose.connection.readyState !== 1) return;
  legacyIndexesCleaned = true;
  try {
    const col = mongoose.connection.db.collection('predictions');
    const existing = await col.indexes();
    const staleNames = [
      'matchId_1_cycleNumber_1_innings_1_over_1_userId_1',
      'matchId_1_cycleNumber_1_innings_1_over_1_status_1',
    ];
    for (const name of staleNames) {
      if (existing.some((idx) => idx.name === name)) {
        await col.dropIndex(name);
        console.log(`[PREDICTIONS] Dropped stale legacy index: ${name}`);
      }
    }
  } catch (err) {
    // Non-fatal; log clearly without exposing secrets
    console.warn(`[PREDICTIONS] Legacy index cleanup skipped: ${err.message}`);
  }
};

const mapDatabaseError = (err) => {
  if (err instanceof ApiError) return err;
  if (err?.code === 11000) {
    return new ApiError(
      409,
      'DUPLICATE_PREDICTION',
      'You have already submitted a prediction for this round.'
    );
  }
  if (err?.name === 'ValidationError') {
    const first = Object.values(err.errors || {})[0]?.message;
    return new ApiError(
      400,
      'VALIDATION_ERROR',
      first || 'Invalid prediction data submitted.'
    );
  }
  if (err?.name === 'CastError') {
    return new ApiError(
      400,
      'VALIDATION_ERROR',
      `Invalid value for field "${err.path}".`
    );
  }
  console.error(`[PREDICTIONS] Unexpected DB error: ${err?.stack || err?.message}`);
  return new ApiError(
    503,
    'DATABASE_ERROR',
    'Database operation failed while saving prediction. Please try again.'
  );
};

const mapNextOverRunsBucket = (runs) => {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  if (runs <= 15) return '11-15';
  return '16+';
};

const mapInningsRunsBucket = (runs) => {
  if (runs <= 120) return '0-120';
  if (runs <= 150) return '121-150';
  if (runs <= 180) return '151-180';
  return '181+';
};

const mapInningsWicketsBucket = (wickets) => {
  if (wickets <= 3) return '0-3';
  if (wickets <= 6) return '4-6';
  if (wickets <= 8) return '7-8';
  return '9-10';
};

const scorePrediction = (options, selectedOption, winningOption) => {
  const selectedIdx = options.indexOf(selectedOption);
  const winningIdx = options.indexOf(winningOption);
  if (selectedIdx === -1 || winningIdx === -1) {
    return { outcome: 'miss', pointsAwarded: POINTS.miss };
  }
  const distance = Math.abs(selectedIdx - winningIdx);
  if (distance === 0) return { outcome: 'exact', pointsAwarded: POINTS.exact };
  if (distance === 1) return { outcome: 'adjacent', pointsAwarded: POINTS.adjacent };
  return { outcome: 'miss', pointsAwarded: POINTS.miss };
};

const getActiveInningsSnapshot = (match) => {
  const side = match.battingTeam || (match.homeInnings?.length ? 'home' : 'away');
  const list = side === 'away' ? match.awayInnings || [] : match.homeInnings || [];
  const last = list[list.length - 1] || null;
  const completedOvers =
    last?.overs != null ? Math.floor(Number.parseFloat(last.overs) || 0) : null;
  const teamName = side === 'away' ? match.away : match.home;
  return {
    battingSide: last ? side : null,
    battingTeam: teamName || '',
    inningsNumber: match.currentInnings || (list.length > 0 ? 1 : 1),
    runs: last?.runs ?? null,
    wickets: last?.wickets ?? null,
    overs: last?.overs ?? null,
    completedOvers,
    recordedAt: new Date(),
  };
};

const resolveLiveMatch = async (matchId) => {
  const slug = String(matchId || '').trim();
  if (!slug || slug.toLowerCase() === 'demo') {
    throw new ApiError(404, 'NOT_FOUND', 'Valid live match ID is required.');
  }

  const snapshot = liveCricketStream.getLatestSnapshot('live');
  if (Array.isArray(snapshot?.matches)) {
    const found = snapshot.matches.find((m) => m.slug === slug && m.isLive);
    if (found) return found;
  }

  const detail = await sportScoreService.getCricketMatchDetails(slug);
  if (!detail?.match) {
    throw new ApiError(404, 'NOT_FOUND', `Match "${slug}" not found.`);
  }
  return detail.match;
};

const broadcastToMatch = (matchId, payload) => {
  wsManager.broadcastEvent(matchId, payload);
  if (matchId !== 'live') {
    wsManager.broadcastEvent('live', payload);
  }
};

const buildParticipationForRounds = async (matchId, roundKeys = []) => {
  if (!roundKeys.length) return new Map();

  const rows = await Prediction.aggregate([
    { $match: { matchId, roundKey: { $in: roundKeys } } },
    {
      $group: {
        _id: { roundKey: '$roundKey', option: '$option' },
        count: { $sum: 1 },
      },
    },
  ]);

  const byRound = new Map();
  for (const row of rows) {
    const rk = row._id.roundKey;
    if (!byRound.has(rk)) byRound.set(rk, {});
    byRound.get(rk)[row._id.option] = row.count;
  }
  return byRound;
};

const formatRoundWithStats = (round, optionCounts = {}, userPick = null) => {
  const options = round.options || [];
  let totalParticipants = 0;
  for (const opt of options) {
    totalParticipants += optionCounts[opt] || 0;
  }

  const breakdown = options.map((opt) => {
    const count = optionCounts[opt] || 0;
    const percentage =
      totalParticipants > 0 ? Math.round((count / totalParticipants) * 100) : 0;
    return { option: opt, count, percentage };
  });

  const now = Date.now();
  const isDeadlinePassed =
    round.deadlineAt && new Date(round.deadlineAt).getTime() <= now;
  const effectiveStatus =
    round.status === 'open' && isDeadlinePassed ? 'locked' : round.status;

  return {
    id: String(round._id || round.id),
    matchId: round.matchId,
    roundKey: round.roundKey,
    type: round.type,
    title: round.title,
    description: round.description,
    innings: round.innings,
    battingTeam: round.battingTeam,
    targetOver: round.targetOver,
    options,
    breakdown,
    totalParticipants,
    enabled: Boolean(round.enabled),
    settlementMode: round.settlementMode,
    status: effectiveStatus,
    deadlineAt: round.deadlineAt,
    verifiedValue: round.verifiedValue,
    winningOption: round.winningOption,
    settlementNote: round.settlementNote || '',
    lockReason:
      round.lockReason ||
      (effectiveStatus === 'locked'
        ? isDeadlinePassed
          ? 'Locked because the submission deadline expired (periodic update policy).'
          : 'Prediction window is closed.'
        : ''),
    deadlinePolicy: round.deadlinePolicy || '',
    lockedAt: round.lockedAt,
    settledAt: round.settledAt,
    userPrediction: userPick
      ? {
          option: userPick.option,
          status: userPick.status,
          outcome: userPick.outcome,
          pointsAwarded: userPick.pointsAwarded,
          updatedAt: userPick.updatedAt,
        }
      : null,
  };
};

const ensureActiveRoundsForMatch = async (match) => {
  if (!match?.slug || !match.isLive) return;
  const matchId = match.slug;
  const snap = getActiveInningsSnapshot(match);
  const innNum = snap.inningsNumber || 1;
  const now = Date.now();

  const candidateRounds = [];

  // 1. Next Over Runs:
  // Pick the genuinely upcoming over (completedOvers + 1).
  // Never reopen an already-locked round; if completedOvers + 1 already locked (e.g., deadline passed
  // while match paused), open the next upcoming over (completedOvers + 2) within totalOvers limit.
  const baseTargetOver =
    snap.completedOvers !== null ? snap.completedOvers + 1 : null;
  let chosenTargetOver = baseTargetOver;
  if (baseTargetOver !== null) {
    const baseKey = `inn${innNum}_over_${baseTargetOver}`;
    const existingBase = await PredictionRound.findOne({
      matchId,
      roundKey: baseKey,
    })
      .select('status')
      .lean();

    const maxOvers = Number.isFinite(match.totalOvers) ? match.totalOvers : null;
    const withinLimit = (ov) => maxOvers === null || ov <= maxOvers;

    if (
      existingBase &&
      existingBase.status !== 'open' &&
      withinLimit(baseTargetOver + 1)
    ) {
      chosenTargetOver = baseTargetOver + 1;
    } else if (!withinLimit(chosenTargetOver)) {
      chosenTargetOver = null;
    }
  }

  const paused = isMatchPausedStatus(match.statusText);
  if (chosenTargetOver !== null || baseTargetOver === null) {
    const overRoundKey = `inn${innNum}_over_${chosenTargetOver ?? 'next'}`;
    candidateRounds.push({
      matchId,
      roundKey: overRoundKey,
      type: 'next_over_runs',
      title: chosenTargetOver
        ? `Innings ${innNum} · Over ${chosenTargetOver} Runs`
        : `Innings ${innNum} · Next Over Runs`,
      description: paused
        ? `Match paused (${match.statusText}). Predict runs for this upcoming over; locks when play resumes and the over begins.`
        : 'Predict total runs scored in this upcoming over. Locks automatically once the over starts or the safe window expires.',
      innings: innNum,
      battingSide: snap.battingSide,
      battingTeam: snap.battingTeam,
      targetOver: chosenTargetOver,
      options: NEXT_OVER_RUNS_OPTIONS,
      enabled: true,
      settlementMode: 'verified_over_snapshot',
      deadlinePolicy:
        'Locks when the target over starts (verified SportScore overs) or after the 10-minute periodic safety deadline.',
      deadlineAt: new Date(now + NEXT_OVER_WINDOW_MS),
      startSnapshot:
        snap.runs !== null && snap.overs !== null
          ? {
              runs: snap.runs,
              wickets: snap.wickets,
              overs: snap.overs,
              recordedAt: snap.recordedAt,
            }
          : undefined,
    });
  }

  // 2. Total Runs in Current Innings (verifiable from SportScore once innings finishes)
  candidateRounds.push({
    matchId,
    roundKey: `inn${innNum}_total_runs`,
    type: 'innings_total_runs',
    title: `Innings ${innNum} · Total Runs${snap.battingTeam ? ` (${snap.battingTeam})` : ''}`,
    description:
      'Predict the final total runs scored in this innings. Settles automatically from verified SportScore innings total.',
    innings: innNum,
    battingSide: snap.battingSide,
    battingTeam: snap.battingTeam,
    targetOver: null,
    options: INNINGS_RUNS_OPTIONS,
    enabled: true,
    settlementMode: 'verified_innings',
    deadlineAt: new Date(now + INNINGS_WINDOW_MS),
  });

  // 3. Total Wickets in Current Innings (verifiable from SportScore once innings finishes)
  candidateRounds.push({
    matchId,
    roundKey: `inn${innNum}_total_wickets`,
    type: 'innings_total_wickets',
    title: `Innings ${innNum} · Total Wickets${snap.battingTeam ? ` (${snap.battingTeam})` : ''}`,
    description:
      'Predict total wickets falling in this innings. Settles automatically from verified SportScore wicket count.',
    innings: innNum,
    battingSide: snap.battingSide,
    battingTeam: snap.battingTeam,
    targetOver: null,
    options: INNINGS_WICKETS_OPTIONS,
    enabled: true,
    settlementMode: 'verified_innings',
    deadlineAt: new Date(now + INNINGS_WINDOW_MS),
  });

  // 4. Next Wicket Method (honestly surfaced as disabled — requires ball-by-ball feed)
  candidateRounds.push({
    matchId,
    roundKey: `inn${innNum}_next_wicket_method`,
    type: 'next_wicket_method',
    title: 'Next Wicket Method',
    description:
      'Requires real-time ball-by-ball dismissal events not included in the free SportScore live endpoint.',
    innings: innNum,
    battingSide: snap.battingSide,
    battingTeam: snap.battingTeam,
    targetOver: null,
    options: NEXT_WICKET_METHOD_OPTIONS,
    enabled: false,
    settlementMode: 'ball_by_ball',
    status: 'unverified',
    settlementNote:
      'Requires a ball-by-ball cricket API subscription to verify individual dismissals.',
    deadlineAt: new Date(now + INNINGS_WINDOW_MS),
  });

  for (const r of candidateRounds) {
    try {
      const { startSnapshot, status, ...setOnInsert } = r;
      const update = {
        $setOnInsert: {
          ...setOnInsert,
          status: status || 'open',
          ...(startSnapshot ? { startSnapshot } : {}),
        },
      };
      await PredictionRound.updateOne(
        { matchId: r.matchId, roundKey: r.roundKey },
        update,
        { upsert: true }
      );
    } catch (err) {
      if (err?.code !== 11000) {
        // Non-fatal single-round upsert error
      }
    }
  }
};

const settleRoundIdempotently = async ({
  round,
  verifiedValue,
  winningOption,
  settlementNote,
}) => {
  // Unique ledger insert guarantees each round settles and awards points AT MOST ONCE
  try {
    await OverSettlement.create({
      matchId: round.matchId,
      roundKey: round.roundKey,
      type: round.type,
      verifiedValue,
      winningOption,
      predictionsScored: 0,
    });
  } catch (err) {
    if (err?.code === 11000) {
      return { alreadySettled: true, scoredCount: 0 };
    }
    throw err;
  }

  const now = new Date();
  const preds = await Prediction.find({
    matchId: round.matchId,
    roundKey: round.roundKey,
    status: { $in: ['pending', 'locked'] },
  });

  let scoredCount = 0;
  for (const p of preds) {
    const { outcome, pointsAwarded } = scorePrediction(
      round.options,
      p.option,
      winningOption
    );
    await Prediction.updateOne(
      { _id: p._id, status: { $ne: 'settled' } },
      {
        $set: {
          status: 'settled',
          actualValue: verifiedValue,
          winningOption,
          outcome,
          pointsAwarded,
          scoredAt: now,
        },
      }
    );
    scoredCount += 1;
  }

  await OverSettlement.updateOne(
    { matchId: round.matchId, roundKey: round.roundKey },
    { $set: { predictionsScored: scoredCount } }
  );

  await PredictionRound.updateOne(
    { _id: round._id },
    {
      $set: {
        status: 'settled',
        verifiedValue,
        winningOption,
        settlementNote: settlementNote || 'Settled from verified SportScore data.',
        settledAt: now,
      },
    }
  );

  broadcastToMatch(round.matchId, {
    type: 'prediction_settled',
    matchId: round.matchId,
    roundKey: round.roundKey,
    roundType: round.type,
    verifiedValue,
    winningOption,
    predictionsScored: scoredCount,
  });

  broadcastToMatch(round.matchId, {
    type: 'leaderboard_updated',
    matchId: round.matchId,
    roundKey: round.roundKey,
  });

  return { alreadySettled: false, scoredCount };
};

/**
 * Lock expired rounds and attempt verified settlement from genuine SportScore data.
 * Never fabricates results when the provider lacks verified data.
 */
const syncAndSettleMatchRounds = async (match) => {
  if (mongoose.connection.readyState !== 1 || !match?.slug) return;
  const matchId = match.slug;

  if (match.isLive) {
    await ensureActiveRoundsForMatch(match);
  }

  const now = new Date();
  const snap = getActiveInningsSnapshot(match);

  const activeRounds = await PredictionRound.find({
    matchId,
    enabled: true,
    status: { $in: ['open', 'locked'] },
  });

  for (const round of activeRounds) {
    // 1. Determine exact lock reason (never reopen already-locked rounds!)
    let lockReason = '';
    if (round.status === 'open') {
      if (!match.isLive) {
        lockReason = `Locked because the match is no longer live (${match.statusText || match.status}).`;
      } else if (match.currentInnings && match.currentInnings > round.innings) {
        lockReason = `Locked because Innings ${round.innings} has ended.`;
      } else if (
        round.targetOver !== null &&
        hasOverCompleted(snap.overs, round.targetOver)
      ) {
        lockReason = `Locked because Over ${round.targetOver} is already completed (${snap.overs} ov).`;
      } else if (
        round.targetOver !== null &&
        hasOverStarted(snap.overs, round.targetOver)
      ) {
        lockReason = `Locked because Over ${round.targetOver} has already started (${snap.overs} ov).`;
      } else if (new Date(round.deadlineAt).getTime() <= now.getTime()) {
        lockReason = isMatchPausedStatus(match.statusText)
          ? `Submission deadline expired while match is paused (${match.statusText}).`
          : 'Submission deadline expired (periodic update policy).';
      }
    }

    if (lockReason) {
      const locked = await PredictionRound.findOneAndUpdate(
        { _id: round._id, status: 'open' },
        { $set: { status: 'locked', lockedAt: now, lockReason } },
        { new: true }
      );
      if (locked) {
        await Prediction.updateMany(
          { matchId, roundKey: round.roundKey, status: 'pending' },
          { $set: { status: 'locked', lockedAt: now } }
        );
        broadcastToMatch(matchId, {
          type: 'prediction_locked',
          matchId,
          roundKey: round.roundKey,
          roundType: round.type,
          lockReason,
        });
        round.status = 'locked';
        round.lockReason = lockReason;
      }
    } else if (round.status === 'locked' && !round.lockReason) {
      // Backfill clear lockReason on legacy locked rounds
      const inferred =
        new Date(round.deadlineAt).getTime() <= now.getTime()
          ? isMatchPausedStatus(match.statusText)
            ? `Submission deadline expired while match is paused (${match.statusText}).`
            : 'Submission deadline expired (periodic update policy).'
          : 'Prediction window is closed.';
      await PredictionRound.updateOne(
        { _id: round._id, lockReason: { $in: ['', null] } },
        { $set: { lockReason: inferred } }
      );
      round.lockReason = inferred;
    }

    // 2. Attempt verified settlement ONLY when genuine SportScore data proves the outcome
    if (round.settlementMode === 'verified_innings') {
      const sideList =
        round.battingSide === 'away'
          ? match.awayInnings || []
          : match.homeInnings || [];
      const innRecord = sideList[sideList.length - 1] || null;
      const inningsFinished =
        innRecord &&
        (innRecord.wickets === 10 ||
          (match.currentInnings && match.currentInnings > round.innings) ||
          !match.isLive);

      if (inningsFinished) {
        if (round.type === 'innings_total_runs' && innRecord.runs !== null) {
          await settleRoundIdempotently({
            round,
            verifiedValue: innRecord.runs,
            winningOption: mapInningsRunsBucket(innRecord.runs),
            settlementNote: `Verified final innings total: ${innRecord.runs} runs (SportScore).`,
          });
        } else if (
          round.type === 'innings_total_wickets' &&
          innRecord.wickets !== null
        ) {
          await settleRoundIdempotently({
            round,
            verifiedValue: innRecord.wickets,
            winningOption: mapInningsWicketsBucket(innRecord.wickets),
            settlementNote: `Verified final innings wickets: ${innRecord.wickets} (SportScore).`,
          });
        }
      }
    } else if (
      round.settlementMode === 'verified_over_snapshot' &&
      round.targetOver !== null &&
      snap.completedOvers !== null &&
      snap.completedOvers >= round.targetOver
    ) {
      const startRuns = round.startSnapshot?.runs;
      const startOvers = round.startSnapshot?.overs;
      const startCompleted =
        startOvers != null ? Math.floor(Number.parseFloat(startOvers) || 0) : null;
      const exactOverStart =
        startRuns !== null &&
        startCompleted === round.targetOver - 1 &&
        String(startOvers).replace(/\.0$/, '') === String(round.targetOver - 1);
      const exactOverEnd =
        snap.runs !== null &&
        snap.overs != null &&
        String(snap.overs).replace(/\.0$/, '') === String(round.targetOver);

      if (exactOverStart && exactOverEnd && snap.runs >= startRuns) {
        const overRuns = snap.runs - startRuns;
        await PredictionRound.updateOne(
          { _id: round._id },
          {
            $set: {
              endSnapshot: {
                runs: snap.runs,
                wickets: snap.wickets,
                overs: snap.overs,
                recordedAt: now,
              },
            },
          }
        );
        await settleRoundIdempotently({
          round,
          verifiedValue: overRuns,
          winningOption: mapNextOverRunsBucket(overRuns),
          settlementNote: `Verified from SportScore snapshots (${startRuns} → ${snap.runs} in over ${round.targetOver}).`,
        });
      } else {
        // Never fabricate missing over-by-over results!
        await PredictionRound.updateOne(
          { _id: round._id, status: { $in: ['open', 'locked'] } },
          {
            $set: {
              status: 'unverified',
              settlementNote:
                'Unsettled: exact start/end over snapshot was not available from SportScore periodic polling.',
            },
          }
        );
      }
    }
  }
};

const getPredictionWindow = async (matchId, userId = null) => {
  ensureDbReady();
  await ensureLegacyIndexesRemoved();
  let match;
  try {
    match = await resolveLiveMatch(matchId);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      502,
      'MATCH_UNAVAILABLE',
      'Match information is temporarily unavailable.'
    );
  }
  await syncAndSettleMatchRounds(match);

  const rounds = await PredictionRound.find({ matchId: match.slug })
    .sort({ enabled: -1, createdAt: -1 })
    .limit(12)
    .lean();

  const roundKeys = rounds.map((r) => r.roundKey);
  const countsMap = await buildParticipationForRounds(match.slug, roundKeys);

  let userPickMap = new Map();
  if (userId && roundKeys.length > 0) {
    const picks = await Prediction.find({
      matchId: match.slug,
      roundKey: { $in: roundKeys },
      userId,
    }).lean();
    userPickMap = new Map(picks.map((p) => [p.roundKey, p]));
  }

  const formattedRounds = rounds.map((r) =>
    formatRoundWithStats(r, countsMap.get(r.roundKey) || {}, userPickMap.get(r.roundKey))
  );

  return {
    matchId: match.slug,
    matchTitle: `${match.home} vs ${match.away}`,
    isLive: Boolean(match.isLive),
    matchStatusText: match.statusText || '',
    matchPaused: isMatchPausedStatus(match.statusText),
    serverTime: new Date().toISOString(),
    enabled: true,
    scoringRules: POINTS,
    updateMode: 'periodic',
    capabilityNote:
      'Live participation updates in real time via WebSocket. Over rounds lock immediately when SportScore shows the over has started (or at the 10-min safety deadline) and never reopen after locking.',
    rounds: formattedRounds,
  };
};

const submitPrediction = async ({ matchId, user, roundKey, option }) => {
  ensureDbReady();
  await ensureLegacyIndexesRemoved();
  const cleanOption = String(option || '').trim();
  const cleanRoundKey = String(roundKey || '').trim();

  if (!cleanRoundKey || !cleanOption) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'roundKey and option are required.');
  }

  if (!user?.id || !mongoose.Types.ObjectId.isValid(user.id)) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Valid authenticated user is required.');
  }

  let match;
  try {
    match = await resolveLiveMatch(matchId);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      502,
      'MATCH_UNAVAILABLE',
      'Match information is temporarily unavailable.'
    );
  }

  if (!match.isLive) {
    throw new ApiError(
      409,
      'MATCH_NOT_LIVE',
      'Prediction window is closed because this match is no longer live.'
    );
  }

  const round = await PredictionRound.findOne({
    matchId: match.slug,
    roundKey: cleanRoundKey,
  });

  if (!round) {
    throw new ApiError(404, 'NOT_FOUND', 'Prediction round not found for this match.');
  }

  if (!round.enabled) {
    throw new ApiError(
      503,
      'PREDICTION_TYPE_UNAVAILABLE',
      round.settlementNote || 'Required verified data is not available for this prediction type.'
    );
  }

  const now = Date.now();
  if (round.status !== 'open' || new Date(round.deadlineAt).getTime() <= now) {
    throw new ApiError(
      409,
      'ROUND_LOCKED',
      round.lockReason ||
        'Prediction window is closed. Picks can no longer be submitted or changed.'
    );
  }

  // Defense in depth: verify against latest real overs before accepting an over prediction
  if (round.targetOver !== null) {
    const snap = getActiveInningsSnapshot(match);
    if (hasOverStarted(snap.overs, round.targetOver)) {
      const reason = `Locked because Over ${round.targetOver} has already started (${snap.overs} ov).`;
      await PredictionRound.updateOne(
        { _id: round._id, status: 'open' },
        { $set: { status: 'locked', lockedAt: new Date(now), lockReason: reason } }
      );
      broadcastToMatch(match.slug, {
        type: 'prediction_locked',
        matchId: match.slug,
        roundKey: round.roundKey,
        roundType: round.type,
        lockReason: reason,
      });
      throw new ApiError(409, 'ROUND_LOCKED', reason);
    }
  }

  if (!round.options.includes(cleanOption)) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      `Invalid option "${cleanOption}". Allowed: ${round.options.join(', ')}`
    );
  }

  const teamId =
    round.battingSide === 'away'
      ? match.awaySlug || match.away || null
      : match.homeSlug || match.home || null;

  let saved;
  try {
    saved = await Prediction.findOneAndUpdate(
      { matchId: match.slug, roundKey: round.roundKey, userId: user.id },
      {
        $set: {
          option: cleanOption,
          username: user.name || 'Fan',
          matchTitle: `${match.home} vs ${match.away}`,
          teamId,
        },
        $setOnInsert: {
          roundId: round._id,
          type: round.type,
          innings: round.innings,
          over: round.targetOver ?? null,
          status: 'pending',
        },
      },
      { upsert: true, new: true, runValidators: true }
    );
  } catch (err) {
    throw mapDatabaseError(err);
  }

  // Immediately aggregate & broadcast real-time participation updates via WebSocket
  const countsMap = await buildParticipationForRounds(match.slug, [round.roundKey]);
  const updatedRound = formatRoundWithStats(
    round.toObject(),
    countsMap.get(round.roundKey) || {},
    null
  );

  broadcastToMatch(match.slug, {
    type: 'prediction_participation_updated',
    matchId: match.slug,
    roundKey: round.roundKey,
    totalParticipants: updatedRound.totalParticipants,
    breakdown: updatedRound.breakdown,
  });

  return {
    prediction: saved.toJSON(),
    round: updatedRound,
  };
};

const getUserMatchPredictions = async (matchId, userId) => {
  ensureDbReady();
  const query = { userId };
  if (matchId && matchId !== 'all' && matchId !== 'global') {
    query.matchId = matchId;
  }

  const docs = await Prediction.find(query)
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();

  const totalPoints = docs.reduce(
    (sum, p) => sum + (Number.isFinite(p.pointsAwarded) ? p.pointsAwarded : 0),
    0
  );

  return {
    matchId,
    enabled: true,
    totalPoints,
    predictions: docs.map((p) => ({
      id: String(p._id),
      matchId: p.matchId,
      matchTitle: p.matchTitle || p.matchId,
      roundKey: p.roundKey,
      type: p.type,
      innings: p.innings,
      over: p.over,
      option: p.option,
      status: p.status,
      actualValue: p.actualValue,
      winningOption: p.winningOption,
      outcome: p.outcome,
      pointsAwarded: p.pointsAwarded,
      updatedAt: p.updatedAt,
      scoredAt: p.scoredAt,
    })),
  };
};

module.exports = {
  NEXT_OVER_RUNS_OPTIONS,
  INNINGS_RUNS_OPTIONS,
  INNINGS_WICKETS_OPTIONS,
  POINTS,
  mapNextOverRunsBucket,
  mapInningsRunsBucket,
  mapInningsWicketsBucket,
  scorePrediction,
  hasOverStarted,
  hasOverCompleted,
  isMatchPausedStatus,
  ensureActiveRoundsForMatch,
  settleRoundIdempotently,
  syncAndSettleMatchRounds,
  getPredictionWindow,
  submitPrediction,
  getUserMatchPredictions,
};
