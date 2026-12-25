const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const adminService = require('../services/admin.service');
const simulatorService = require('../services/simulator.service');
const { DEMO_MATCH_ID } = require('../services/simulator.service');

const ALLOWED_SIM_ACTIONS = new Set(['start', 'stop', 'step']);
const ALLOWED_EXTRAS = new Set(['none', 'wide', 'no_ball', 'bye', 'leg_bye']);
const ALLOWED_WICKETS = new Set([
  'bowled',
  'caught',
  'lbw',
  'run_out',
  'stumped',
  'hit_wicket',
]);

const getOverview = asyncHandler(async (_req, res) => {
  const overview = await adminService.getAdminOverview();
  res.status(200).json(overview);
});

const getUsers = asyncHandler(async (_req, res) => {
  const users = await adminService.listUsersSafe();
  res.status(200).json({ total: users.length, users });
});

const getMatches = asyncHandler(async (_req, res) => {
  const matches = await adminService.getMonitoredMatches();
  res.status(200).json({ total: matches.length, matches });
});

/**
 * Admin-only simulation endpoint:
 * POST /api/matches/:id/simulate
 * Body: { action?: "start" | "stop" | "step", intervalMs?: 1000..15000, delivery?: {...} }
 */
const simulateMatch = asyncHandler(async (req, res) => {
  const matchId = req.params.id;
  if (matchId !== DEMO_MATCH_ID) {
    throw new ApiError(
      404,
      'NOT_FOUND',
      `Simulator currently supports match "${DEMO_MATCH_ID}" only.`
    );
  }

  const body = req.body || {};
  const action = body.action ? String(body.action).trim().toLowerCase() : 'step';

  if (!ALLOWED_SIM_ACTIONS.has(action)) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Invalid simulation action. Use "start", "stop", or "step".'
    );
  }

  if (action === 'start') {
    let intervalMs = null;
    if (body.intervalMs !== undefined) {
      const parsed = Number(body.intervalMs);
      if (!Number.isInteger(parsed) || parsed < 1000 || parsed > 15000) {
        throw new ApiError(
          400,
          'VALIDATION_ERROR',
          'intervalMs must be an integer between 1000 and 15000.'
        );
      }
      intervalMs = parsed;
    }

    const result = await simulatorService.start(intervalMs);
    if (result.alreadyRunning) {
      res.status(409).json({
        status: 'already_running',
        action: 'start',
        matchId,
        reason: result.reason,
        simulator: simulatorService.getStatus(),
      });
      return;
    }

    res.status(200).json({
      status: 'ok',
      action: 'start',
      matchId,
      simulator: simulatorService.getStatus(),
    });
    return;
  }

  if (action === 'stop') {
    await simulatorService.stop();
    res.status(200).json({
      status: 'ok',
      action: 'stop',
      matchId,
      simulator: simulatorService.getStatus(),
    });
    return;
  }

  // action === 'step'
  let forcedDelivery = null;
  if (body.delivery !== undefined && body.delivery !== null) {
    const d = body.delivery;
    const extraType = d.extraType || 'none';
    const batterRuns = Number(d.batterRuns ?? 0);
    const extraRuns = Number(d.extraRuns ?? 0);
    const wicket = Boolean(d.wicket);
    const wicketType = wicket ? d.wicketType || 'bowled' : null;

    if (!ALLOWED_EXTRAS.has(extraType)) {
      throw new ApiError(400, 'VALIDATION_ERROR', `Invalid extraType: ${extraType}`);
    }
    if (!Number.isInteger(batterRuns) || batterRuns < 0 || batterRuns > 6) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'batterRuns must be an integer 0..6.');
    }
    if (!Number.isInteger(extraRuns) || extraRuns < 0 || extraRuns > 5) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'extraRuns must be an integer 0..5.');
    }
    if (wicket && !ALLOWED_WICKETS.has(wicketType)) {
      throw new ApiError(400, 'VALIDATION_ERROR', `Invalid wicketType: ${wicketType}`);
    }

    forcedDelivery = { extraType, batterRuns, extraRuns, wicket, wicketType };
  }

  await simulatorService.ensureDemoMatch();
  const { ball, match } = await simulatorService.generateNextBall(forcedDelivery);

  res.status(201).json({
    status: 'ok',
    action: 'step',
    matchId,
    ball: {
      id: String(ball._id),
      seq: ball.seq,
      innings: ball.innings,
      oversDisplay: ball.oversDisplay,
      label: ball.label,
      totalRuns: ball.totalRuns,
      wicket: ball.wicket,
      scoreAfter: ball.scoreAfter,
    },
    match: {
      matchId: match.matchId,
      currentScore: match.currentScore,
      wickets: match.wickets,
      overs: match.overs,
      lastSeq: match.lastSeq,
      status: match.status,
    },
    simulator: simulatorService.getStatus(),
  });
});

module.exports = {
  getOverview,
  getUsers,
  getMatches,
  simulateMatch,
};
