const Ball = require('../../models/Ball');
const { generateContent, logGeminiError } = require('./gemini.client');

const MAX_COMMENTARY_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 250;

const COMMENTARY_SYSTEM_INSTRUCTION = `You are a concise live cricket commentator.
Write EXACTLY ONE energetic broadcast commentary sentence (max 24 words) describing ONLY the persisted ball facts provided inside <BALL_DATA>...</BALL_DATA>.
Strict rules:
- Use ONLY the provided player names, runs, extras, wicket type, overs, and score.
- Copy player names VERBATIM exactly as given (keep initials like "A. Patel" or "M. Wade"; NEVER expand or guess full first names).
- Do NOT invent shot names, speeds, stadium details, crowd size, or future predictions unless directly implied by the score/wicket/extra.
- Return plain text only (no quotes, no JSON, no markdown).`;

let customCommentaryGenerator = null;
let commentaryBroadcaster = null;
let retryDelayMs = RETRY_BASE_DELAY_MS;

const setCommentaryGenerator = (fn) => {
  customCommentaryGenerator = typeof fn === 'function' ? fn : null;
};

const setCommentaryBroadcaster = (fn) => {
  commentaryBroadcaster = typeof fn === 'function' ? fn : null;
};

const setCommentaryRetryDelay = (ms) => {
  retryDelayMs = Math.max(0, Number(ms) || 0);
};

/**
 * Deterministic fallback commentary generated strictly from persisted Ball fields.
 */
const buildFallbackCommentary = (ball) => {
  const overPrefix = `${ball.oversDisplay}: ${ball.bowler} to ${ball.batter}`;
  const scoreSuffix = `Score is ${ball.scoreAfter?.currentScore ?? 0}/${ball.scoreAfter?.wickets ?? 0}.`;

  if (ball.wicket) {
    return `${overPrefix} — WICKET (${ball.wicketType || 'out'})! ${scoreSuffix}`;
  }
  if (ball.extraType === 'wide') {
    return `${overPrefix} — wide ball, ${ball.extraRuns} extra run${ball.extraRuns === 1 ? '' : 's'}. ${scoreSuffix}`;
  }
  if (ball.extraType === 'no_ball') {
    return `${overPrefix} — no-ball, ${ball.totalRuns} total run${ball.totalRuns === 1 ? '' : 's'} added. ${scoreSuffix}`;
  }
  if (ball.extraType === 'bye' || ball.extraType === 'leg_bye') {
    return `${overPrefix} — ${ball.totalRuns} ${ball.extraType.replace('_', '-')} run${ball.totalRuns === 1 ? '' : 's'}. ${scoreSuffix}`;
  }
  if (ball.batterRuns === 6) {
    return `${overPrefix} — SIX! ${scoreSuffix}`;
  }
  if (ball.batterRuns === 4) {
    return `${overPrefix} — FOUR! ${scoreSuffix}`;
  }
  if (ball.batterRuns === 0) {
    return `${overPrefix} — dot ball. ${scoreSuffix}`;
  }
  return `${overPrefix} — ${ball.batterRuns} run${ball.batterRuns === 1 ? '' : 's'} taken. ${scoreSuffix}`;
};

const validateCommentaryText = (text) => {
  if (typeof text !== 'string') return null;
  const singleLine = text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  if (singleLine.length < 6 || singleLine.length > 260) return null;
  return singleLine;
};

const callGeminiCommentary = async (ball) => {
  const facts = {
    innings: ball.innings,
    overs: ball.oversDisplay,
    batter: ball.batter,
    bowler: ball.bowler,
    batterRuns: ball.batterRuns,
    extraType: ball.extraType,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    scoreAfter: ball.scoreAfter,
  };

  const raw = await generateContent({
    systemInstruction: COMMENTARY_SYSTEM_INSTRUCTION,
    userPrompt: `<BALL_DATA>\n${JSON.stringify(facts)}\n</BALL_DATA>`,
    temperature: 0.3,
    maxOutputTokens: 70,
    responseMimeType: 'text/plain',
  });

  const validated = validateCommentaryText(raw);
  if (!validated) {
    throw new Error('Gemini commentary failed length/format validation.');
  }
  return validated;
};

/**
 * Generate and persist exactly one commentary line for a ball document.
 * - Uses atomic CAS on commentaryStatus so duplicate workers NEVER process the same ball.
 * - Retries transient failures up to MAX_COMMENTARY_ATTEMPTS.
 * - Falls back cleanly to deterministic ball-fact commentary if AI is unavailable.
 */
const processBallCommentary = async (ballId) => {
  // Atomic claim prevents duplicate processing across concurrent calls/workers.
  const claimed = await Ball.findOneAndUpdate(
    {
      _id: ballId,
      commentaryStatus: { $in: ['pending', 'failed'] },
      commentaryAttempts: { $lt: MAX_COMMENTARY_ATTEMPTS },
    },
    {
      $set: { commentaryStatus: 'processing' },
      $inc: { commentaryAttempts: 1 },
    },
    { new: true }
  );

  if (!claimed) {
    return { skipped: true, reason: 'already_claimed_or_completed' };
  }

  let commentaryText = null;
  let finalStatus = 'ready';
  let lastError = null;
  let attemptsMade = claimed.commentaryAttempts;

  const generateFn = customCommentaryGenerator || callGeminiCommentary;

  while (attemptsMade <= MAX_COMMENTARY_ATTEMPTS) {
    try {
      const candidate = await generateFn(claimed);
      const validated = validateCommentaryText(candidate);
      if (!validated) {
        throw new Error('Invalid commentary text.');
      }
      commentaryText = validated;
      finalStatus = 'ready';
      lastError = null;
      break;
    } catch (err) {
      lastError = err?.code || err?.message || 'AI_ERROR';
      logGeminiError('COMMENTARY', err);

      const shouldRetry =
        err?.retryable !== false && attemptsMade < MAX_COMMENTARY_ATTEMPTS;

      if (!shouldRetry) {
        break;
      }

      if (retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attemptsMade));
      }

      attemptsMade += 1;
      await Ball.updateOne(
        { _id: claimed._id },
        { $set: { commentaryAttempts: attemptsMade, commentaryError: String(lastError).slice(0, 120) } }
      );
    }
  }

  if (!commentaryText) {
    commentaryText = buildFallbackCommentary(claimed);
    finalStatus = 'fallback';
  }

  const updated = await Ball.findByIdAndUpdate(
    claimed._id,
    {
      $set: {
        commentary: commentaryText,
        commentaryStatus: finalStatus,
        commentaryError: lastError ? String(lastError).slice(0, 120) : null,
        commentaryUpdatedAt: new Date(),
      },
    },
    { new: true }
  );

  if (updated && commentaryBroadcaster) {
    try {
      commentaryBroadcaster(updated.matchId, {
        type: 'commentary_updated',
        ballId: String(updated._id),
        seq: updated.seq,
        commentary: updated.commentary,
        commentaryStatus: updated.commentaryStatus,
      });
    } catch (err) {
      console.error(`[AI:COMMENTARY] Broadcast error: ${err.message}`);
    }
  }

  return {
    skipped: false,
    ballId: String(updated._id),
    seq: updated.seq,
    commentary: updated.commentary,
    commentaryStatus: updated.commentaryStatus,
    attempts: updated.commentaryAttempts,
  };
};

/**
 * Non-blocking fire-and-forget scheduler so WebSocket ball broadcast NEVER waits on Gemini.
 */
const enqueueBallCommentary = (ballDoc) => {
  const id = ballDoc?._id || ballDoc?.id;
  if (!id) return;
  setImmediate(() => {
    processBallCommentary(id).catch((err) => {
      logGeminiError('COMMENTARY_QUEUE', err);
    });
  });
};

module.exports = {
  MAX_COMMENTARY_ATTEMPTS,
  buildFallbackCommentary,
  validateCommentaryText,
  processBallCommentary,
  enqueueBallCommentary,
  setCommentaryGenerator,
  setCommentaryBroadcaster,
  setCommentaryRetryDelay,
};
