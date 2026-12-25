const { WebSocketServer, WebSocket } = require('ws');
const { URL } = require('url');
const Ball = require('../models/Ball');
const Match = require('../models/Match');
const env = require('../config/env');

const MATCH_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const DEFAULT_RING_BUFFER_SIZE = 500;
const DEFAULT_HEARTBEAT_MS = 30000;
const MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure cap
const MAX_LIVE_BUFFER_SIZE = 1000;

const serializeBallRecord = (ball) => ({
  id: String(ball._id || ball.id),
  matchId: ball.matchId,
  seq: ball.seq,
  cycleNumber: ball.cycleNumber,
  innings: ball.innings,
  overNumber: ball.overNumber,
  ballNumber: ball.ballNumber,
  oversDisplay: ball.oversDisplay,
  batter: ball.batter,
  bowler: ball.bowler,
  batterRuns: ball.batterRuns,
  extraRuns: ball.extraRuns,
  extraType: ball.extraType,
  totalRuns: ball.totalRuns,
  wicket: ball.wicket,
  wicketType: ball.wicketType,
  dismissedBatter: ball.dismissedBatter,
  isLegalDelivery: ball.isLegalDelivery,
  label: ball.label,
  commentaryStatus: ball.commentaryStatus,
  commentary: ball.commentary || '',
  scoreAfter: ball.scoreAfter,
  createdAt: ball.createdAt,
  updatedAt: ball.updatedAt,
});

const buildBallEnvelope = (ballData, replayed = false) => ({
  type: 'ball',
  matchId: ballData.matchId,
  seq: ballData.seq,
  replayed,
  ball: ballData,
  timestamp: new Date().toISOString(),
});

class MatchWebSocketManager {
  constructor(options = {}) {
    this.wss = null;
    this.rooms = new Map(); // matchId -> Set<clientState>
    this.ringBuffers = new Map(); // matchId -> Array<{ seq, ballData, rawLive, rawReplay }>
    this.heartbeatTimer = null;

    this.ringBufferSize = options.ringBufferSize || DEFAULT_RING_BUFFER_SIZE;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs || DEFAULT_HEARTBEAT_MS;
    this.maxBufferedBytes = options.maxBufferedBytes || MAX_BUFFERED_BYTES;
    this.replayDelayMs = options.replayDelayMs || 0; // Test hook to deterministically exercise replay/live race
    this.eventBus = options.eventBus || null;
    this.metrics = {
      dbReplayQueries: 0,
      memoryReplayHits: 0,
      broadcastCount: 0,
      remoteDeliveries: 0,
      terminatedSlowClients: 0,
      terminatedDeadClients: 0,
    };
  }

  setEventBus(bus) {
    this.eventBus = bus || null;
    if (this.eventBus && typeof this.eventBus.setHandlers === 'function') {
      this.eventBus.setHandlers({
        onRemoteBall: (ballData) => this.broadcastBall(ballData, { fromRemote: true }),
        onRemoteEvent: (matchId, payload) =>
          this.broadcastEvent(matchId, payload, { fromRemote: true }),
      });
    }
  }

  attach(httpServer) {
    if (this.wss) return this.wss;

    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: MAX_PAYLOAD_BYTES,
      perMessageDeflate: false, // Predictable low CPU/RAM for high fan-out
    });

    this.httpServer = httpServer;
    this.upgradeListener = (req, socket, head) => {
      this.handleUpgrade(req, socket, head);
    };
    httpServer.on('upgrade', this.upgradeListener);

    this.heartbeatTimer = setInterval(() => {
      this.runHeartbeat();
    }, this.heartbeatIntervalMs);
    if (typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }

    console.log('[WS] Native WebSocket server attached on path /ws');
    return this.wss;
  }

  rejectUpgrade(socket, statusCode, message) {
    if (socket.destroyed) return;
    socket.write(
      `HTTP/1.1 ${statusCode} ${message}\r\n` +
        'Content-Type: text/plain\r\n' +
        'Connection: close\r\n\r\n' +
        `${message}\n`
    );
    socket.destroy();
  }

  handleUpgrade(req, socket, head) {
    // CSWSH protection: validate browser Origin header against allowlist
    const origin = req.headers?.origin;
    if (origin && !env.allowedOrigins.includes(origin)) {
      this.rejectUpgrade(socket, 403, 'Forbidden Origin');
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || '', 'http://localhost');
    } catch (_err) {
      this.rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    if (parsedUrl.pathname !== '/ws') {
      this.rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    const matchId = (parsedUrl.searchParams.get('matchId') || '').trim();
    const rawSince = parsedUrl.searchParams.get('since') ?? '0';

    if (!MATCH_ID_REGEX.test(matchId)) {
      this.rejectUpgrade(socket, 400, 'Invalid or missing matchId');
      return;
    }

    if (!/^\d+$/.test(rawSince)) {
      this.rejectUpgrade(socket, 400, 'Invalid since parameter');
      return;
    }

    const since = Number.parseInt(rawSince, 10);
    if (!Number.isSafeInteger(since) || since < 0) {
      this.rejectUpgrade(socket, 400, 'Invalid since parameter');
      return;
    }

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.handleConnection(ws, matchId, since);
    });
  }

  getRoom(matchId) {
    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(matchId, room);
    }
    return room;
  }

  getRingBuffer(matchId) {
    let buffer = this.ringBuffers.get(matchId);
    if (!buffer) {
      buffer = [];
      this.ringBuffers.set(matchId, buffer);
    }
    return buffer;
  }

  appendToRingBuffer(matchId, ballData) {
    const buffer = this.getRingBuffer(matchId);
    if (buffer.length > 0 && buffer[buffer.length - 1].seq >= ballData.seq) {
      // Avoid duplicates or out-of-order entries in ring buffer
      const exists = buffer.some((entry) => entry.seq === ballData.seq);
      if (exists) return buffer[buffer.length - 1];
    }

    const rawLive = JSON.stringify(buildBallEnvelope(ballData, false));
    const rawReplay = JSON.stringify(buildBallEnvelope(ballData, true));
    const entry = { seq: ballData.seq, ballData, rawLive, rawReplay };

    buffer.push(entry);
    if (buffer.length > this.ringBufferSize) {
      buffer.shift();
    }
    return entry;
  }

  safeSend(ws, data) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    if (ws.bufferedAmount > this.maxBufferedBytes) {
      this.metrics.terminatedSlowClients += 1;
      ws.terminate();
      return false;
    }
    ws.send(data);
    return true;
  }

  cleanupClient(clientState) {
    if (clientState.cleanedUp) return;
    clientState.cleanedUp = true;
    clientState.liveBuffer.length = 0;

    const room = this.rooms.get(clientState.matchId);
    if (room) {
      room.delete(clientState);
      if (room.size === 0) {
        this.rooms.delete(clientState.matchId);
      }
    }
  }

  async loadMissedBalls(matchId, since) {
    // 1. Fast path: serve from shared per-match ring buffer (zero DB queries per client!)
    const buffer = this.ringBuffers.get(matchId);
    if (buffer && buffer.length > 0) {
      const oldestSeq = buffer[0].seq;
      const latestSeq = buffer[buffer.length - 1].seq;

      if (since >= latestSeq) {
        this.metrics.memoryReplayHits += 1;
        return [];
      }

      if (since >= oldestSeq - 1) {
        this.metrics.memoryReplayHits += 1;
        return buffer
          .filter((entry) => entry.seq > since)
          .map((entry) => ({ seq: entry.seq, raw: entry.rawReplay }));
      }
    }

    // 2. Cold/deep replay fallback: query MongoDB once for this range
    this.metrics.dbReplayQueries += 1;
    const docs = await Ball.find({
      matchId,
      seq: { $gt: since },
    })
      .sort({ seq: 1 })
      .lean();

    return docs.map((doc) => {
      const ballData = serializeBallRecord(doc);
      return {
        seq: ballData.seq,
        raw: JSON.stringify(buildBallEnvelope(ballData, true)),
      };
    });
  }

  async handleConnection(ws, matchId, since) {
    ws.isAlive = true;

    const clientState = {
      ws,
      matchId,
      state: 'REPLAYING',
      lastSentSeq: since,
      liveBuffer: [],
      cleanedUp: false,
    };

    // CRITICAL: Register in room synchronously BEFORE any await so live events
    // arriving during historical replay are captured in clientState.liveBuffer.
    this.getRoom(matchId).add(clientState);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('close', () => {
      this.cleanupClient(clientState);
    });

    ws.on('error', () => {
      this.cleanupClient(clientState);
    });

    ws.on('message', (rawMessage) => {
      try {
        const parsed = JSON.parse(rawMessage.toString());
        if (parsed && parsed.type === 'ping') {
          this.safeSend(
            ws,
            JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() })
          );
          return;
        }
        this.safeSend(
          ws,
          JSON.stringify({
            type: 'error',
            code: 'UNSUPPORTED_MESSAGE',
            message: 'Unsupported client message type.',
          })
        );
      } catch (_err) {
        this.safeSend(
          ws,
          JSON.stringify({
            type: 'error',
            code: 'MALFORMED_JSON',
            message: 'Inbound WebSocket messages must be valid JSON.',
          })
        );
      }
    });

    try {
      const matchExists = await Match.exists({ matchId });
      if (!matchExists) {
        this.safeSend(
          ws,
          JSON.stringify({
            type: 'error',
            code: 'MATCH_NOT_FOUND',
            message: `Match "${matchId}" not found.`,
          })
        );
        this.cleanupClient(clientState);
        ws.close(1008, 'Match not found');
        return;
      }

      if (this.replayDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.replayDelayMs));
      }

      const replayEntries = await this.loadMissedBalls(matchId, since);

      if (clientState.cleanedUp || ws.readyState !== WebSocket.OPEN) {
        this.cleanupClient(clientState);
        return;
      }

      let replayedCount = 0;

      // Step 1: Send historical replay strictly in ascending seq order
      for (const entry of replayEntries) {
        if (entry.seq > clientState.lastSentSeq) {
          if (!this.safeSend(ws, entry.raw)) {
            this.cleanupClient(clientState);
            return;
          }
          clientState.lastSentSeq = entry.seq;
          replayedCount += 1;
        }
      }

      // Step 2 (synchronous, no await!): Drain buffered live events in ascending seq order,
      // deduplicating any event already covered by replay, then switch state to LIVE.
      while (clientState.liveBuffer.length > 0) {
        const pending = clientState.liveBuffer.splice(0);
        pending.sort((a, b) => a.seq - b.seq);

        for (const buffered of pending) {
          if (buffered.seq > clientState.lastSentSeq) {
            if (!this.safeSend(ws, buffered.raw)) {
              this.cleanupClient(clientState);
              return;
            }
            clientState.lastSentSeq = buffered.seq;
            replayedCount += 1;
          }
        }
      }

      clientState.state = 'LIVE';

      this.safeSend(
        ws,
        JSON.stringify({
          type: 'replay_complete',
          matchId,
          lastSeq: clientState.lastSentSeq,
          replayedCount,
          timestamp: new Date().toISOString(),
        })
      );
    } catch (err) {
      console.error(`[WS] Replay failed for match=${matchId}: ${err.message}`);
      this.safeSend(
        ws,
        JSON.stringify({
          type: 'error',
          code: 'REPLAY_FAILED',
          message: 'Unable to replay missed match events.',
        })
      );
      this.cleanupClient(clientState);
      ws.close(1011, 'Replay failed');
    }
  }

  /**
   * Broadcast a newly persisted Ball document to all connected clients for its match.
   * Pre-serializes the JSON payload ONCE across all sockets.
   */
  broadcastBall(ballDoc, { fromRemote = false } = {}) {
    const ballData = serializeBallRecord(ballDoc);
    const { rawLive } = this.appendToRingBuffer(ballData.matchId, ballData);
    if (fromRemote) {
      this.metrics.remoteDeliveries += 1;
    } else {
      this.metrics.broadcastCount += 1;
      if (this.eventBus && typeof this.eventBus.publishBall === 'function') {
        Promise.resolve(this.eventBus.publishBall(ballData.matchId, ballData)).catch(() => {});
      }
    }

    const room = this.rooms.get(ballData.matchId);
    if (!room || room.size === 0) return;

    for (const clientState of Array.from(room)) {
      if (clientState.cleanedUp || clientState.ws.readyState !== WebSocket.OPEN) {
        this.cleanupClient(clientState);
        continue;
      }

      if (clientState.state === 'REPLAYING') {
        if (clientState.liveBuffer.length >= MAX_LIVE_BUFFER_SIZE) {
          clientState.ws.close(1013, 'Buffer overflow; reconnect with last seq');
          this.cleanupClient(clientState);
          continue;
        }
        clientState.liveBuffer.push({ seq: ballData.seq, raw: rawLive });
        continue;
      }

      if (ballData.seq > clientState.lastSentSeq) {
        if (this.safeSend(clientState.ws, rawLive)) {
          clientState.lastSentSeq = ballData.seq;
        } else {
          this.cleanupClient(clientState);
        }
      }
    }
  }

  runHeartbeat() {
    for (const room of Array.from(this.rooms.values())) {
      for (const clientState of Array.from(room)) {
        const { ws } = clientState;
        if (ws.readyState !== WebSocket.OPEN) {
          this.cleanupClient(clientState);
          continue;
        }
        if (ws.isAlive === false) {
          this.metrics.terminatedDeadClients += 1;
          this.cleanupClient(clientState);
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        ws.ping();
      }
    }
  }

  getStats() {
    let totalClients = 0;
    const rooms = {};
    for (const [matchId, room] of this.rooms.entries()) {
      rooms[matchId] = room.size;
      totalClients += room.size;
    }
    return {
      totalClients,
      rooms,
      metrics: { ...this.metrics },
    };
  }

  /**
   * Broadcast a non-ball real-time match event (e.g., prediction_locked, prediction_settled)
   * to all connected sockets for the given matchId.
   */
  broadcastEvent(matchId, eventPayload, { fromRemote = false } = {}) {
    if (!fromRemote && this.eventBus && typeof this.eventBus.publishEvent === 'function') {
      Promise.resolve(this.eventBus.publishEvent(matchId, eventPayload)).catch(() => {});
    }
    if (fromRemote) {
      this.metrics.remoteDeliveries += 1;
    }

    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    const raw = JSON.stringify({
      ...eventPayload,
      matchId,
      timestamp: new Date().toISOString(),
    });

    for (const clientState of Array.from(room)) {
      if (clientState.cleanedUp || clientState.ws.readyState !== WebSocket.OPEN) {
        this.cleanupClient(clientState);
        continue;
      }
      this.safeSend(clientState.ws, raw);
    }
  }

  async close() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (this.httpServer && this.upgradeListener) {
      this.httpServer.removeListener('upgrade', this.upgradeListener);
      this.upgradeListener = null;
    }

    for (const room of Array.from(this.rooms.values())) {
      for (const clientState of Array.from(room)) {
        clientState.ws.terminate();
        this.cleanupClient(clientState);
      }
    }
    this.rooms.clear();

    if (this.wss) {
      await new Promise((resolve) => this.wss.close(() => resolve()));
      this.wss = null;
    }
  }
}

const wsManager = new MatchWebSocketManager();

module.exports = wsManager;
module.exports.MatchWebSocketManager = MatchWebSocketManager;
module.exports.serializeBallRecord = serializeBallRecord;
module.exports.buildBallEnvelope = buildBallEnvelope;
