const crypto = require('crypto');
const Match = require('../models/Match');
const Ball = require('../models/Ball');
const {
  applyDelivery,
  computeScoreboardFromBalls,
  createEmptyExtras,
} = require('../engine/cricketEngine');
const {
  lockOverPredictions,
  settleOverPredictions,
} = require('./prediction.service');
const { getMatchLeaderboard } = require('./leaderboard.service');
const { enqueueBallCommentary } = require('./ai/commentary.service');
const { generateInningsSummary } = require('./ai/summary.service');

const DEMO_MATCH_ID = 'demo';
const LEASE_TTL_MS = 10000;

const DEFAULT_HOME_TEAM = {
  name: 'India XI',
  shortName: 'IND',
  colorHex: '#2563EB',
  players: [
    'R. Sharma',
    'Y. Jaiswal',
    'V. Kohli',
    'S. Yadav',
    'R. Pant',
    'H. Pandya',
    'R. Jadeja',
    'A. Patel',
    'K. Yadav',
    'J. Bumrah',
    'A. Singh',
  ],
};

const DEFAULT_AWAY_TEAM = {
  name: 'Australia XI',
  shortName: 'AUS',
  colorHex: '#EAB308',
  players: [
    'T. Head',
    'M. Marsh',
    'S. Smith',
    'G. Maxwell',
    'M. Stoinis',
    'T. David',
    'M. Wade',
    'P. Cummins',
    'M. Starc',
    'A. Zampa',
    'J. Hazlewood',
  ],
};

const pickWeightedOutcome = () => {
  const roll = Math.random();
  if (roll < 0.24) return { extraType: 'none', batterRuns: 0, extraRuns: 0, wicket: false };
  if (roll < 0.56) return { extraType: 'none', batterRuns: 1, extraRuns: 0, wicket: false };
  if (roll < 0.67) return { extraType: 'none', batterRuns: 2, extraRuns: 0, wicket: false };
  if (roll < 0.69) return { extraType: 'none', batterRuns: 3, extraRuns: 0, wicket: false };
  if (roll < 0.80) return { extraType: 'none', batterRuns: 4, extraRuns: 0, wicket: false };
  if (roll < 0.86) return { extraType: 'none', batterRuns: 6, extraRuns: 0, wicket: false };
  if (roll < 0.90) return { extraType: 'wide', batterRuns: 0, extraRuns: 1, wicket: false };
  if (roll < 0.925) return { extraType: 'no_ball', batterRuns: Math.random() < 0.5 ? 0 : 1, extraRuns: 1, wicket: false };
  if (roll < 0.945) return { extraType: 'leg_bye', batterRuns: 0, extraRuns: 1, wicket: false };
  if (roll < 0.96) return { extraType: 'bye', batterRuns: 0, extraRuns: 1, wicket: false };

  const wicketTypes = ['bowled', 'caught', 'lbw', 'run_out', 'stumped'];
  return {
    extraType: 'none',
    batterRuns: 0,
    extraRuns: 0,
    wicket: true,
    wicketType: wicketTypes[Math.floor(Math.random() * wicketTypes.length)],
  };
};

class SimulatorService {
  constructor(options = {}) {
    this.ownerId = `node_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
    this.timerId = null;
    this.isRunning = false;
    this.isTickInFlight = false;
    this.onBallPersisted = options.onBallPersisted || null;
    this.onMatchEvent = options.onMatchEvent || null;
    this.intervalMs = Math.max(
      1000,
      Number.parseInt(process.env.SIMULATOR_INTERVAL_MS, 10) || 3000
    );
  }

  setBallListener(listener) {
    this.onBallPersisted = typeof listener === 'function' ? listener : null;
  }

  setEventListener(listener) {
    this.onMatchEvent = typeof listener === 'function' ? listener : null;
  }

  getTeamPlayers(match, side) {
    return match.teams?.[side]?.players || [];
  }

  pickNextBowler(match, currentBowler) {
    const bowlers = this.getTeamPlayers(match, match.bowlingTeam).slice(-5);
    if (bowlers.length === 0) return 'Bowler';
    const candidates = bowlers.filter((b) => b !== currentBowler);
    if (candidates.length === 0) return bowlers[0];
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  pickIncomingBatter(match, wicketsBefore) {
    const batters = this.getTeamPlayers(match, match.battingTeam);
    const nextIdx = Math.min(batters.length - 1, wicketsBefore + 2);
    return batters[nextIdx] || `Batter ${wicketsBefore + 3}`;
  }

  /**
   * Ensure the demo match exists and its scoreboard + lastSeq are reconciled
   * strictly from persisted Ball records (handles clean restart recovery).
   */
  async ensureDemoMatch() {
    let match = await Match.findOne({ matchId: DEMO_MATCH_ID });

    if (!match) {
      const homePlayers = DEFAULT_HOME_TEAM.players;
      const awayPlayers = DEFAULT_AWAY_TEAM.players;

      match = await Match.create({
        matchId: DEMO_MATCH_ID,
        title: 'India XI vs Australia XI — Live Demo T20',
        teams: { home: DEFAULT_HOME_TEAM, away: DEFAULT_AWAY_TEAM },
        innings: 1,
        status: 'LIVE',
        battingTeam: 'home',
        bowlingTeam: 'away',
        currentScore: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        runRate: 0,
        totalOvers: 20,
        target: null,
        extras: createEmptyExtras(),
        striker: homePlayers[0],
        nonStriker: homePlayers[1],
        currentBowler: awayPlayers[awayPlayers.length - 1],
        lastSeq: 0,
        cycleNumber: 1,
        isSimulated: true,
      });
      return match;
    }

    // Reconcile lastSeq across ALL balls for this match (strictly monotonic forever)
    const latestBall = await Ball.findOne({ matchId: DEMO_MATCH_ID })
      .sort({ seq: -1 })
      .lean();
    const persistedMaxSeq = latestBall ? latestBall.seq : 0;

    // Reconcile current innings scoreboard strictly from persisted balls of active cycle & innings
    const inningsBalls = await Ball.find({
      matchId: DEMO_MATCH_ID,
      cycleNumber: match.cycleNumber || 1,
      innings: match.innings || 1,
    })
      .sort({ seq: 1 })
      .lean();

    const scoreboard = computeScoreboardFromBalls(inningsBalls);
    match.currentScore = scoreboard.currentScore;
    match.wickets = scoreboard.wickets;
    match.legalBalls = scoreboard.legalBalls;
    match.overs = scoreboard.overs;
    match.runRate = scoreboard.runRate;
    match.extras = scoreboard.extras;
    match.lastSeq = Math.max(match.lastSeq || 0, persistedMaxSeq);

    if (inningsBalls.length > 0 && match.status !== 'LIVE') {
      match.status = 'LIVE';
    }

    await match.save();
    return match;
  }

  /**
   * Acquire or renew a cross-process MongoDB lease so multiple Node processes
   * cannot run duplicate simulator instances against `demo`.
   */
  async acquireLease() {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + LEASE_TTL_MS);

    const locked = await Match.findOneAndUpdate(
      {
        matchId: DEMO_MATCH_ID,
        $or: [
          { simulatorOwnerId: null },
          { simulatorOwnerId: this.ownerId },
          { simulatorLeaseUntil: { $lt: now } },
          { simulatorLeaseUntil: { $exists: false } },
        ],
      },
      {
        $set: {
          simulatorOwnerId: this.ownerId,
          simulatorLeaseUntil: expiresAt,
        },
      },
      { new: true }
    );

    return Boolean(locked);
  }

  async releaseLease() {
    await Match.updateOne(
      { matchId: DEMO_MATCH_ID, simulatorOwnerId: this.ownerId },
      { $set: { simulatorOwnerId: null, simulatorLeaseUntil: null } }
    );
  }

  /**
   * Generate and persist exactly one delivery for the demo match.
   * Exposed for deterministic integration testing.
   */
  async generateNextBall(forcedInput = null) {
    const match = await Match.findOne({ matchId: DEMO_MATCH_ID });
    if (!match) {
      throw new Error('Demo match not initialized.');
    }

    const latestBall = await Ball.findOne({ matchId: DEMO_MATCH_ID })
      .sort({ seq: -1 })
      .lean();
    const nextSeq = Math.max(match.lastSeq || 0, latestBall ? latestBall.seq : 0) + 1;

    const deliveryInput = forcedInput || pickWeightedOutcome();
    const incomingBatter = deliveryInput.wicket
      ? this.pickIncomingBatter(match, match.wickets)
      : undefined;
    const nextBowler = this.pickNextBowler(match, match.currentBowler);

    const { ball, nextState, inningsEnded, matchEnded, targetChased } =
      applyDelivery(
        {
          innings: match.innings,
          currentScore: match.currentScore,
          wickets: match.wickets,
          legalBalls: match.legalBalls,
          extras: match.extras,
          striker: match.striker,
          nonStriker: match.nonStriker,
          currentBowler: match.currentBowler,
          lastBowler: match.lastBowler,
          totalOvers: match.totalOvers,
          target: match.target,
        },
        {
          ...deliveryInput,
          batter: match.striker,
          bowler: match.currentBowler,
          incomingBatter,
          nextBowler,
        }
      );

    const savedBall = await Ball.create({
      matchId: DEMO_MATCH_ID,
      seq: nextSeq,
      cycleNumber: match.cycleNumber || 1,
      ...ball,
      commentaryStatus: 'pending',
    });

    const ballCycle = match.cycleNumber || 1;
    const ballInnings = ball.innings;
    const ballOver = ball.overNumber;

    // Track over start & completion for prediction locking / idempotent settlement
    const overCompleted =
      ball.isLegalDelivery && ball.scoreAfter.legalBalls % 6 === 0;

    // Lock predictions immediately when the over begins (even on a wide/no-ball)
    const lockResult = await lockOverPredictions({
      matchId: DEMO_MATCH_ID,
      cycleNumber: ballCycle,
      innings: ballInnings,
      over: ballOver,
    });

    // Settle predictions idempotently once 6 legal balls finish the over
    let settlementResult = null;
    if (overCompleted) {
      settlementResult = await settleOverPredictions({
        matchId: DEMO_MATCH_ID,
        cycleNumber: ballCycle,
        innings: ballInnings,
        over: ballOver,
      });
    }

    // Update match snapshot from delivery
    match.lastSeq = nextSeq;

    if (matchEnded) {
      // Transition seamlessly to a fresh match cycle to continue indefinitely
      // while preserving strictly increasing seq numbers forever.
      const winner = targetChased
        ? match.teams[match.battingTeam].name
        : nextState.currentScore === (match.target || 0) - 1
          ? 'Match tied'
          : match.teams[match.bowlingTeam].name;

      match.result =
        winner === 'Match tied' ? 'Match tied' : `${winner} won the previous match`;
      match.cycleNumber = (match.cycleNumber || 1) + 1;
      match.innings = 1;
      match.battingTeam = 'home';
      match.bowlingTeam = 'away';
      match.target = null;
      match.currentScore = 0;
      match.wickets = 0;
      match.legalBalls = 0;
      match.overs = '0.0';
      match.runRate = 0;
      match.extras = createEmptyExtras();
      match.status = 'LIVE';

      const homePlayers = this.getTeamPlayers(match, 'home');
      const awayPlayers = this.getTeamPlayers(match, 'away');
      match.striker = homePlayers[0] || 'Batter 1';
      match.nonStriker = homePlayers[1] || 'Batter 2';
      match.currentBowler = awayPlayers[awayPlayers.length - 1] || 'Bowler 1';
      match.lastBowler = '';
    } else if (inningsEnded && match.innings === 1) {
      // Start Innings 2 automatically with target = innings 1 score + 1
      match.target = nextState.currentScore + 1;
      match.innings = 2;
      match.battingTeam = 'away';
      match.bowlingTeam = 'home';
      match.currentScore = 0;
      match.wickets = 0;
      match.legalBalls = 0;
      match.overs = '0.0';
      match.runRate = 0;
      match.extras = createEmptyExtras();
      match.status = 'LIVE';

      const battingPlayers = this.getTeamPlayers(match, 'away');
      const bowlingPlayers = this.getTeamPlayers(match, 'home');
      match.striker = battingPlayers[0] || 'Batter 1';
      match.nonStriker = battingPlayers[1] || 'Batter 2';
      match.currentBowler = bowlingPlayers[bowlingPlayers.length - 1] || 'Bowler 1';
      match.lastBowler = '';
      match.result = null;
    } else {
      match.currentScore = nextState.currentScore;
      match.wickets = nextState.wickets;
      match.legalBalls = nextState.legalBalls;
      match.overs = nextState.overs;
      match.runRate = nextState.runRate;
      match.extras = nextState.extras;
      match.striker = nextState.striker;
      match.nonStriker = nextState.nonStriker;
      match.currentBowler = nextState.currentBowler;
      match.lastBowler = nextState.lastBowler;
      match.status = 'LIVE';
    }

    await match.save();

    if (this.onBallPersisted) {
      try {
        this.onBallPersisted(savedBall, match);
      } catch (err) {
        console.error(`[SIM] Ball listener error: ${err.message}`);
      }
    }

    // Generate AI commentary asynchronously AFTER WS broadcast (never blocks delivery!)
    if (process.env.COMMENTARY_AUTO_ENQUEUE !== 'false') {
      enqueueBallCommentary(savedBall);
    }

    // Auto-generate innings summary with 3 verified highlights on innings completion
    if (inningsEnded && process.env.SUMMARY_AUTO_GENERATE !== 'false') {
      setImmediate(() => {
        generateInningsSummary({
          matchId: DEMO_MATCH_ID,
          cycleNumber: ballCycle,
          innings: ballInnings,
        })
          .then((summary) => {
            if (this.onMatchEvent) {
              this.onMatchEvent(DEMO_MATCH_ID, {
                type: 'summary_ready',
                innings: ballInnings,
                summary,
              });
            }
          })
          .catch((err) => {
            console.error(`[SIM] Auto innings summary error: ${err.message}`);
          });
      });
    }

    if (this.onMatchEvent) {
      try {
        if (lockResult && lockResult.lockedCount > 0) {
          this.onMatchEvent(DEMO_MATCH_ID, {
            type: 'prediction_locked',
            innings: ballInnings,
            over: ballOver,
            cycleNumber: ballCycle,
          });
        }
        if (settlementResult && !settlementResult.alreadySettled) {
          this.onMatchEvent(DEMO_MATCH_ID, {
            type: 'prediction_settled',
            innings: ballInnings,
            over: ballOver,
            cycleNumber: ballCycle,
            actualRuns: settlementResult.actualRuns,
            actualBucket: settlementResult.actualBucket,
            predictionsScored: settlementResult.predictionsScored,
          });

          const freshLeaderboard = await getMatchLeaderboard(DEMO_MATCH_ID, {
            ensureMatchExists: false,
          });
          this.onMatchEvent(DEMO_MATCH_ID, {
            type: 'leaderboard_updated',
            innings: ballInnings,
            over: ballOver,
            totalPlayers: freshLeaderboard.totalPlayers,
            leaderboard: freshLeaderboard.leaderboard,
          });
        }
      } catch (err) {
        console.error(`[SIM] Match event listener error: ${err.message}`);
      }
    }

    return { ball: savedBall, match };
  }

  async tick() {
    if (!this.isRunning || this.isTickInFlight) return;
    this.isTickInFlight = true;

    try {
      const hasLease = await this.acquireLease();
      if (!hasLease) {
        return;
      }

      const { ball } = await this.generateNextBall();
      console.log(
        `[SIM] ${DEMO_MATCH_ID} seq=${ball.seq} Inn ${ball.innings} ${ball.oversDisplay} | ${ball.label} | ${ball.scoreAfter.currentScore}/${ball.scoreAfter.wickets}`
      );
    } catch (err) {
      console.error(`[SIM] Tick error: ${err.message}`);
    } finally {
      this.isTickInFlight = false;
    }
  }

  async start(customIntervalMs = null) {
    if (this.isRunning) {
      console.warn('[SIM] Simulator is already running in this process.');
      return { started: false, alreadyRunning: true, reason: 'already_running_in_process' };
    }

    if (customIntervalMs !== null && customIntervalMs !== undefined) {
      const parsed = Number.parseInt(customIntervalMs, 10);
      if (Number.isInteger(parsed) && parsed >= 1000 && parsed <= 15000) {
        this.intervalMs = parsed;
      }
    }

    await this.ensureDemoMatch();
    const hasLease = await this.acquireLease();
    if (!hasLease) {
      console.warn('[SIM] Another instance holds the demo simulator lease. Skipping start.');
      return { started: false, alreadyRunning: true, reason: 'lease_held_by_another_instance' };
    }

    this.isRunning = true;
    this.timerId = setInterval(() => {
      this.tick();
    }, this.intervalMs);

    console.log(
      `[SIM] Demo match simulator started (matchId="${DEMO_MATCH_ID}", interval=${this.intervalMs}ms, owner=${this.ownerId})`
    );
    return { started: true, alreadyRunning: false, intervalMs: this.intervalMs };
  }

  getStatus() {
    return {
      matchId: DEMO_MATCH_ID,
      isRunning: this.isRunning,
      isTickInFlight: this.isTickInFlight,
      intervalMs: this.intervalMs,
      ownerId: this.ownerId,
    };
  }

  async stop() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.isRunning = false;
    try {
      await this.releaseLease();
    } catch (_err) {
      // Ignore release errors during forced disconnect
    }
    console.log('[SIM] Demo match simulator stopped.');
  }
}

const simulatorService = new SimulatorService();

module.exports = simulatorService;
module.exports.SimulatorService = SimulatorService;
module.exports.DEMO_MATCH_ID = DEMO_MATCH_ID;
