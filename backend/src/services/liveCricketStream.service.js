const mongoose = require('mongoose');
const env = require('../config/env');
const sportScoreService = require('./sportscore.service');
const wsManager = require('../ws/wsManager');
const Match = require('../models/Match');

const buildLiveListFingerprint = (matches = []) =>
  JSON.stringify(
    matches.map((m) => ({
      slug: m.slug,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      status: m.status,
      statusText: m.statusText,
      homeInnings: m.homeInnings,
      awayInnings: m.awayInnings,
      currentRunRate: m.currentRunRate,
      requiredRunRate: m.requiredRunRate,
      target: m.target,
    }))
  );

const buildMatchFingerprint = (match) =>
  JSON.stringify({
    homeScore: match.homeScore,
    awayScore: match.awayScore,
    status: match.status,
    statusText: match.statusText,
    homeInnings: match.homeInnings,
    awayInnings: match.awayInnings,
    currentRunRate: match.currentRunRate,
    requiredRunRate: match.requiredRunRate,
    target: match.target,
    inningsCount: match.scorecard?.innings?.length || 0,
    ballCount: match.ballByBall?.length || 0,
  });

const shortCode = (name = '') =>
  String(name)
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase()
    .slice(0, 3) || 'TM';

class LiveCricketStreamService {
  constructor() {
    this.timer = null;
    this.isPolling = false;
    this.liveSeq = 0;
    this.lastLiveFingerprint = '';
    this.lastLivePayload = null;
    this.lastError = null;
    this.lastPolledAt = null;
    this.matchStates = new Map(); // slug -> { seq, fingerprint, payload, seenBallKeys }
  }

  getLatestSnapshot(channel) {
    if (channel === 'live') {
      if (!this.lastLivePayload) return null;
      return {
        type: 'live_matches_updated',
        seq: this.liveSeq,
        ...this.lastLivePayload,
      };
    }

    const state = this.matchStates.get(channel.toLowerCase());
    if (!state || !state.payload) return null;
    return {
      type: 'match_updated',
      seq: state.seq,
      ...state.payload,
    };
  }

  async syncRealMatchesToDb(liveMatches = []) {
    if (mongoose.connection.readyState !== 1) return;
    const activeSlugs = [];

    for (const m of liveMatches) {
      if (!m.slug) continue;
      activeSlugs.push(m.slug);
      try {
        const homeInn = m.homeInnings?.[m.homeInnings.length - 1];
        const awayInn = m.awayInnings?.[m.awayInnings.length - 1];
        const activeInn =
          m.battingTeam === 'away' ? awayInn : homeInn || awayInn;

        await Match.findOneAndUpdate(
          { matchId: m.slug },
          {
            $set: {
              title: `${m.home} vs ${m.away}`,
              status: 'LIVE',
              isSimulated: false,
              provider: 'sportscore',
              providerMatchId: m.providerId || null,
              innings: m.currentInnings || 1,
              battingTeam: m.battingTeam || 'home',
              bowlingTeam: m.bowlingTeam || 'away',
              currentScore: activeInn?.runs ?? 0,
              wickets: activeInn?.wickets ?? 0,
              overs: activeInn?.overs ?? '0.0',
              runRate: m.currentRunRate ?? 0,
              totalOvers: m.totalOvers ?? 20,
              target: m.target ?? null,
              lastSeq: this.liveSeq,
              teams: {
                home: { name: m.home, shortName: shortCode(m.home), colorHex: '#16A34A' },
                away: { name: m.away, shortName: shortCode(m.away), colorHex: '#3B82F6' },
              },
            },
          },
          { upsert: true }
        );
      } catch (_err) {
        // Non-fatal DB sync failure; live WS updates continue unaffected
      }
    }

    try {
      // Remove any old simulated/demo matches & mark ended real matches COMPLETED
      await Match.deleteMany({ isSimulated: true });
      await Match.updateMany(
        { matchId: { $nin: activeSlugs }, status: 'LIVE' },
        { $set: { status: 'COMPLETED' } }
      );
    } catch (_err) {
      // Non-fatal
    }
  }

  async pollLiveMatches({ bypassCache = false } = {}) {
    this.lastPolledAt = new Date().toISOString();
    try {
      const result = await sportScoreService.getLiveCricketMatches({ bypassCache });
      const fingerprint = buildLiveListFingerprint(result.matches);
      this.lastError = null;

      const changed = fingerprint !== this.lastLiveFingerprint;
      if (changed) {
        this.liveSeq += 1;
        this.lastLiveFingerprint = fingerprint;
        this.lastLivePayload = result;

        wsManager.broadcastEvent('live', {
          type: 'live_matches_updated',
          seq: this.liveSeq,
          ...result,
        });

        await this.syncRealMatchesToDb(result.matches);
      } else {
        this.lastLivePayload = result;
      }

      // Sync prediction round locks & verified settlements from real SportScore snapshots
      try {
        const predictionService = require('./prediction.service');
        for (const m of result.matches) {
          await predictionService.syncAndSettleMatchRounds(m);
        }
      } catch (_err) {
        // Non-fatal; live score streaming continues unaffected
      }

      const activeSlugs = new Set(result.matches.map((m) => m.slug.toLowerCase()));
      for (const slug of Array.from(this.matchStates.keys())) {
        if (
          !activeSlugs.has(slug) &&
          !wsManager.getActiveMatchChannels().includes(slug)
        ) {
          this.matchStates.delete(slug);
        }
      }

      return { ok: true, seq: this.liveSeq, changed, count: result.count };
    } catch (err) {
      this.lastError = err.message || sportScoreService.UNAVAILABLE_MESSAGE;
      wsManager.broadcastEvent('live', {
        type: 'provider_error',
        code: err.code || 'SPORTSCORE_UNAVAILABLE',
        message: err.message || sportScoreService.UNAVAILABLE_MESSAGE,
      });
      return { ok: false, error: this.lastError };
    }
  }

  async pollMatchChannel(slug, { bypassCache = false } = {}) {
    const key = slug.toLowerCase();
    try {
      const result = await sportScoreService.getCricketMatchDetails(slug, {
        bypassCache,
      });
      const match = result.match;
      const fingerprint = buildMatchFingerprint(match);

      let state = this.matchStates.get(key);
      if (!state) {
        state = {
          seq: 0,
          fingerprint: '',
          payload: null,
          seenBallKeys: new Set(),
        };
        this.matchStates.set(key, state);
      }

      if (fingerprint !== state.fingerprint) {
        state.seq += 1;
        state.fingerprint = fingerprint;
        state.payload = result;

        // Broadcast ONLY verified provider ball-by-ball items — never fabricate balls!
        if (Array.isArray(match.ballByBall) && match.ballByBall.length > 0) {
          for (let i = 0; i < match.ballByBall.length; i += 1) {
            const ball = match.ballByBall[i];
            const ballKey =
              ball && typeof ball === 'object'
                ? String(ball.id ?? ball.seq ?? `${ball.over ?? ''}:${i}:${ball.label ?? ball.runs ?? ''}`)
                : `${i}:${String(ball)}`;
            if (!state.seenBallKeys.has(ballKey)) {
              state.seenBallKeys.add(ballKey);
              state.seq += 1;
              wsManager.broadcastEvent(slug, {
                type: 'ball',
                seq: state.seq,
                ball,
              });
            }
          }
          if (state.seenBallKeys.size > 1000) {
            state.seenBallKeys = new Set(Array.from(state.seenBallKeys).slice(-600));
          }
        }

        wsManager.broadcastEvent(slug, {
          type: 'match_updated',
          seq: state.seq,
          ...result,
        });
      } else {
        state.payload = result;
      }

      return { ok: true, seq: state.seq };
    } catch (err) {
      wsManager.broadcastEvent(slug, {
        type: 'provider_error',
        code: err.code || 'SPORTSCORE_UNAVAILABLE',
        message: err.message || sportScoreService.UNAVAILABLE_MESSAGE,
      });
      return { ok: false, error: err.message };
    }
  }

  async tick() {
    if (this.isPolling) return;
    this.isPolling = true;
    try {
      await this.pollLiveMatches({ bypassCache: true });
      const activeChannels = wsManager.getActiveMatchChannels();
      for (const slug of activeChannels) {
        await this.pollMatchChannel(slug, { bypassCache: true });
      }
    } finally {
      this.isPolling = false;
    }
  }

  start() {
    if (this.timer) return;
    wsManager.setSnapshotProvider((channel) => this.getLatestSnapshot(channel));

    const intervalMs = Math.max(15000, env.sportScorePollIntervalMs || 60000);
    this.tick().catch(() => {});

    this.timer = setInterval(() => {
      this.tick().catch(() => {});
    }, intervalMs);
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
    console.log(
      `[STREAM] Real live cricket polling started (SportScore, interval=${intervalMs}ms)`
    );
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      console.log('[STREAM] Real live cricket polling stopped.');
    }
  }

  getStatus() {
    return {
      isRunning: Boolean(this.timer),
      provider: 'SportScore',
      updateMode: 'periodic',
      liveSeq: this.liveSeq,
      liveMatchCount: this.lastLivePayload?.count ?? 0,
      trackedMatchChannels: this.matchStates.size,
      pollIntervalMs: env.sportScorePollIntervalMs,
      lastPolledAt: this.lastPolledAt,
      lastError: this.lastError,
    };
  }
}

const liveCricketStream = new LiveCricketStreamService();

module.exports = liveCricketStream;
module.exports.LiveCricketStreamService = LiveCricketStreamService;
