const Match = require('../../models/Match');
const Ball = require('../../models/Ball');
const InningsSummary = require('../../models/InningsSummary');
const ApiError = require('../../utils/ApiError');
const { computeMatchStatistics } = require('./matchStats.service');
const { generateContent, logGeminiError } = require('./gemini.client');

const SUMMARY_SYSTEM_INSTRUCTION = `You are a concise cricket analyst summarizing a completed or in-progress innings.
Using ONLY the verified statistics and 3 pre-computed highlights inside <VERIFIED_INNINGS_DATA>, return valid JSON matching:
{
  "summary": "2-3 factual sentences summarizing the innings (max 80 words)",
  "highlights": [
    { "title": "short headline", "detail": "1 factual sentence using only provided numbers and names" },
    { "title": "short headline", "detail": "1 factual sentence using only provided numbers and names" },
    { "title": "short headline", "detail": "1 factual sentence using only provided numbers and names" }
  ]
}
STRICT RULES:
- Return EXACTLY 3 highlights in the exact same order as the input highlights.
- Keep player names verbatim (never expand initials).
- Do NOT invent any number, wicket, boundary, or over reference not present in the input.`;

let customSummaryFormatter = null;

const setSummaryFormatter = (fn) => {
  customSummaryFormatter = typeof fn === 'function' ? fn : null;
};

/**
 * Compute strictly 3 deterministic, DB-verified highlights directly from persisted Ball documents.
 */
const buildVerifiedHighlights = (stats, balls) => {
  const highlights = [];

  // Highlight 1: Top Batter / Scoring Effort
  if (stats.topScorer) {
    const t = stats.topScorer;
    const batterSeqs = balls
      .filter((b) => b.batter === t.name && (b.batterRuns === 4 || b.batterRuns === 6))
      .slice(-5)
      .map((b) => b.seq);
    highlights.push({
      title: `Top Scorer: ${t.name}`,
      detail: `${t.name} led ${stats.battingTeam} with ${t.runs} runs off ${t.balls} balls (${t.fours} fours, ${t.sixes} sixes).`,
      category: 'BATTING',
      oversRef: stats.overs,
      ballSeqs: batterSeqs,
    });
  } else {
    highlights.push({
      title: 'Innings Total',
      detail: `${stats.battingTeam} finished at ${stats.score}/${stats.wickets} in ${stats.overs} overs.`,
      category: 'TEAM',
      oversRef: stats.overs,
      ballSeqs: balls.slice(-2).map((b) => b.seq),
    });
  }

  // Highlight 2: Biggest Over (turning point / acceleration)
  const overMap = new Map();
  for (const ball of balls) {
    const ov = overMap.get(ball.overNumber) || {
      overNumber: ball.overNumber,
      runs: 0,
      wickets: 0,
      seqs: [],
    };
    ov.runs += ball.totalRuns || 0;
    if (ball.wicket) ov.wickets += 1;
    ov.seqs.push(ball.seq);
    overMap.set(ball.overNumber, ov);
  }
  const biggestOver = Array.from(overMap.values()).sort(
    (a, b) => b.runs - a.runs || a.overNumber - b.overNumber
  )[0];

  if (biggestOver) {
    highlights.push({
      title: `Biggest Over: Over ${biggestOver.overNumber}`,
      detail: `Over ${biggestOver.overNumber} produced ${biggestOver.runs} runs${biggestOver.wickets > 0 ? ` and ${biggestOver.wickets} wicket${biggestOver.wickets === 1 ? '' : 's'}` : ''}.`,
      category: 'TURNING_POINT',
      oversRef: `Over ${biggestOver.overNumber}`,
      ballSeqs: biggestOver.seqs.slice(0, 6),
    });
  } else {
    highlights.push({
      title: 'Boundary Count',
      detail: `Recorded ${stats.fours} fours and ${stats.sixes} sixes across ${stats.overs} overs.`,
      category: 'TEAM',
      oversRef: stats.overs,
      ballSeqs: [],
    });
  }

  // Highlight 3: Bowling / Wickets or Extras Summary
  if (stats.topWicketTaker && stats.topWicketTaker.wickets > 0) {
    const bw = stats.topWicketTaker;
    const wicketSeqs = balls
      .filter((b) => b.bowler === bw.name && b.wicket && b.wicketType !== 'run_out')
      .map((b) => b.seq);
    highlights.push({
      title: `Bowling Lead: ${bw.name}`,
      detail: `${bw.name} claimed ${bw.wickets} wicket${bw.wickets === 1 ? '' : 's'} for ${bw.runsConceded} runs.`,
      category: 'BOWLING',
      oversRef: stats.overs,
      ballSeqs: wicketSeqs.slice(0, 5),
    });
  } else {
    highlights.push({
      title: 'Disciplined Start & Powerplay',
      detail: `${stats.battingTeam} scored ${stats.powerplay.runs}/${stats.powerplay.wickets} in the powerplay with ${stats.extras.total} total extras.`,
      category: 'POWERPLAY',
      oversRef: stats.overs,
      ballSeqs: balls.slice(0, 6).map((b) => b.seq),
    });
  }

  return highlights; // Strictly length === 3
};

const buildFallbackSummaryText = (stats) => {
  const topText = stats.topScorer
    ? ` ${stats.topScorer.name} top-scored with ${stats.topScorer.runs} off ${stats.topScorer.balls} balls.`
    : '';
  return `${stats.battingTeam} posted ${stats.score}/${stats.wickets} in ${stats.overs} overs at a run rate of ${stats.runRate.toFixed(2)}.${topText} The innings featured ${stats.fours} fours, ${stats.sixes} sixes, and ${stats.extras.total} extras.`;
};

const parseSummaryJSON = (rawText) => {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  if (
    typeof parsed.summary !== 'string' ||
    !parsed.summary.trim() ||
    !Array.isArray(parsed.highlights) ||
    parsed.highlights.length !== 3
  ) {
    throw new Error('Invalid innings summary JSON structure (must include summary and exactly 3 highlights).');
  }
  return parsed;
};

/**
 * Generate & persist an innings summary with STRICTLY 3 verified highlights.
 */
const generateInningsSummary = async ({ matchId, cycleNumber = null, innings = null }) => {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw new ApiError(404, 'NOT_FOUND', `Match "${matchId}" not found.`);
  }

  const targetCycle = cycleNumber ?? (match.cycleNumber || 1);
  const targetInnings = innings ?? (match.innings || 1);

  const balls = await Ball.find({
    matchId,
    cycleNumber: targetCycle,
    innings: targetInnings,
  })
    .sort({ seq: 1 })
    .lean();

  if (balls.length === 0) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      `No deliveries found for Innings ${targetInnings} to summarize.`
    );
  }

  const stats = computeMatchStatistics({ ...match, innings: targetInnings }, balls);
  const verifiedHighlights = buildVerifiedHighlights(stats, balls);
  const fallbackSummary = buildFallbackSummaryText(stats);

  let finalSummary = fallbackSummary;
  let finalHighlights = verifiedHighlights;
  let aiGenerated = false;

  const validSeqSet = new Set(balls.map((b) => b.seq));

  try {
    const formatter =
      customSummaryFormatter ||
      ((payload) =>
        generateContent({
          systemInstruction: SUMMARY_SYSTEM_INSTRUCTION,
          userPrompt: `<VERIFIED_INNINGS_DATA>\n${JSON.stringify(payload)}\n</VERIFIED_INNINGS_DATA>`,
          temperature: 0.2,
          maxOutputTokens: 320,
          responseMimeType: 'application/json',
        }));

    const raw = await formatter({
      battingTeam: stats.battingTeam,
      score: stats.score,
      wickets: stats.wickets,
      overs: stats.overs,
      runRate: stats.runRate,
      fours: stats.fours,
      sixes: stats.sixes,
      extras: stats.extras,
      highlights: verifiedHighlights.map((h) => ({
        title: h.title,
        detail: h.detail,
        category: h.category,
      })),
    });

    const parsed = parseSummaryJSON(raw);

    // Keep verified category, oversRef, and ballSeqs strictly anchored to MongoDB
    finalSummary = parsed.summary.trim().slice(0, 600);
    finalHighlights = verifiedHighlights.map((base, idx) => ({
      title: String(parsed.highlights[idx]?.title || base.title).trim().slice(0, 80),
      detail: String(parsed.highlights[idx]?.detail || base.detail).trim().slice(0, 280),
      category: base.category,
      oversRef: base.oversRef,
      ballSeqs: base.ballSeqs.filter((seq) => validSeqSet.has(seq)),
    }));
    aiGenerated = true;
  } catch (err) {
    logGeminiError('SUMMARY', err);
    aiGenerated = false;
  }

  const saved = await InningsSummary.findOneAndUpdate(
    { matchId, cycleNumber: targetCycle, innings: targetInnings },
    {
      $set: {
        battingTeam: stats.battingTeam,
        score: stats.score,
        wickets: stats.wickets,
        overs: stats.overs,
        runRate: stats.runRate,
        summary: finalSummary,
        highlights: finalHighlights,
        aiGenerated,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  return saved.toJSON();
};

const getMatchSummaries = async (matchId, inningsFilter = null) => {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw new ApiError(404, 'NOT_FOUND', `Match "${matchId}" not found.`);
  }

  const query = {
    matchId,
    cycleNumber: match.cycleNumber || 1,
  };
  if (inningsFilter === 1 || inningsFilter === 2) {
    query.innings = inningsFilter;
  }

  const docs = await InningsSummary.find(query).sort({ innings: 1 });
  return {
    matchId,
    cycleNumber: match.cycleNumber || 1,
    summaries: docs.map((d) => d.toJSON()),
  };
};

module.exports = {
  buildVerifiedHighlights,
  parseSummaryJSON,
  generateInningsSummary,
  getMatchSummaries,
  setSummaryFormatter,
};
