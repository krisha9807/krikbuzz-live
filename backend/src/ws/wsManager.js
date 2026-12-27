const { WebSocketServer, WebSocket } = require('ws');
const { URL } = require('url');
const env = require('../config/env');

const CHANNEL_REGEX = /^[a-zA-Z0-9_-]{1,160}$/;
const DEFAULT_RING_BUFFER_SIZE = 500;
const DEFAULT_HEARTBEAT_MS = 30000;
const MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure cap
const MAX_LIVE_BUFFER_SIZE = 1000;

class MatchWebSocketManager {
  constructor(options = {}) {
    this.wss = null;
    this.rooms = new Map(); // channel -> Set<clientState>
    this.ringBuffers = new Map(); // channel -> Array<{ seq, rawLive, rawReplay }>
    this.heartbeatTimer = null;

    this.ringBufferSize = options.ringBufferSize || DEFAULT_RING_BUFFER_SIZE;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs || DEFAULT_HEARTBEAT_MS;
    this.maxBufferedBytes = options.maxBufferedBytes || MAX_BUFFERED_BYTES;
    this.replayDelayMs = options.replayDelayMs || 0;
    this.eventBus = options.eventBus || null;
    this.snapshotProvider = options.snapshotProvider || null;
    this.metrics = {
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
        onRemoteBall: (payload) => {
          if (payload?.channel && payload?.event) {
            this.broadcastEvent(payload.channel, payload.event, { fromRemote: true });
          }
        },
        onRemoteEvent: (channel, payload) =>
          this.broadcastEvent(channel, payload, { fromRemote: true }),
      });
    }
  }

  setSnapshotProvider(fn) {
    this.snapshotProvider = typeof fn === 'function' ? fn : null;
  }

  attach(httpServer) {
    if (this.wss) return this.wss;

    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: MAX_PAYLOAD_BYTES,
      perMessageDeflate: false,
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

    const channel = (
      parsedUrl.searchParams.get('channel') ||
      parsedUrl.searchParams.get('matchId') ||
      'live'
    ).trim();
    const rawSince = parsedUrl.searchParams.get('since') ?? '0';

    if (!CHANNEL_REGEX.test(channel)) {
      this.rejectUpgrade(socket, 400, 'Invalid channel or matchId');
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
      this.handleConnection(ws, channel, since);
    });
  }

  getRoom(channel) {
    let room = this.rooms.get(channel);
    if (!room) {
      room = new Set();
      this.rooms.set(channel, room);
    }
    return room;
  }

  getRingBuffer(channel) {
    let buffer = this.ringBuffers.get(channel);
    if (!buffer) {
      buffer = [];
      this.ringBuffers.set(channel, buffer);
    }
    return buffer;
  }

  appendToRingBuffer(channel, eventPayload) {
    const buffer = this.getRingBuffer(channel);
    const seq = Number(eventPayload.seq);

    if (Number.isInteger(seq) && seq > 0) {
      if (buffer.some((entry) => entry.seq === seq)) {
        return null; // Duplicate seq suppressed
      }
    }

    const timestamp = eventPayload.timestamp || new Date().toISOString();
    const rawLive = JSON.stringify({
      ...eventPayload,
      channel,
      matchId: channel,
      replayed: false,
      timestamp,
    });
    const rawReplay = JSON.stringify({
      ...eventPayload,
      channel,
      matchId: channel,
      replayed: true,
      timestamp,
    });

    if (Number.isInteger(seq) && seq > 0) {
      buffer.push({ seq, rawLive, rawReplay });
      buffer.sort((a, b) => a.seq - b.seq);
      if (buffer.length > this.ringBufferSize) {
        buffer.splice(0, buffer.length - this.ringBufferSize);
      }
    }

    return { seq, rawLive, rawReplay };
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

    const room = this.rooms.get(clientState.channel);
    if (room) {
      room.delete(clientState);
      if (room.size === 0) {
        this.rooms.delete(clientState.channel);
      }
    }
  }

  async loadMissedEvents(channel, since) {
    const buffer = this.ringBuffers.get(channel);
    if (buffer && buffer.length > 0) {
      this.metrics.memoryReplayHits += 1;
      return buffer
        .filter((entry) => entry.seq > since)
        .map((entry) => ({ seq: entry.seq, raw: entry.rawReplay }));
    }
    return [];
  }

  async handleConnection(ws, channel, since) {
    ws.isAlive = true;

    const clientState = {
      ws,
      channel,
      state: 'REPLAYING',
      lastSentSeq: since,
      liveBuffer: [],
      cleanedUp: false,
    };

    // Register synchronously before any await to prevent replay/live race gaps.
    this.getRoom(channel).add(clientState);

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
      if (this.replayDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.replayDelayMs));
      }

      const replayEntries = await this.loadMissedEvents(channel, since);

      if (clientState.cleanedUp || ws.readyState !== WebSocket.OPEN) {
        this.cleanupClient(clientState);
        return;
      }

      let replayedCount = 0;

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

      // Send latest verified snapshot if client is behind and ring buffer had no newer entries
      if (replayedCount === 0 && this.snapshotProvider) {
        const snapshot = this.snapshotProvider(channel);
        if (snapshot && (!snapshot.seq || snapshot.seq > clientState.lastSentSeq)) {
          const payload = JSON.stringify({
            ...snapshot,
            channel,
            matchId: channel,
            replayed: true,
            timestamp: new Date().toISOString(),
          });
          if (this.safeSend(ws, payload)) {
            if (Number.isInteger(snapshot.seq) && snapshot.seq > clientState.lastSentSeq) {
              clientState.lastSentSeq = snapshot.seq;
            }
            replayedCount += 1;
          }
        }
      }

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
          channel,
          matchId: channel,
          lastSeq: clientState.lastSentSeq,
          replayedCount,
          timestamp: new Date().toISOString(),
        })
      );
    } catch (err) {
      console.error(`[WS] Replay failed for channel=${channel}: ${err.message}`);
      this.safeSend(
        ws,
        JSON.stringify({
          type: 'error',
          code: 'REPLAY_FAILED',
          message: 'Unable to replay missed live score events.',
        })
      );
      this.cleanupClient(clientState);
      ws.close(1011, 'Replay failed');
    }
  }

  broadcastEvent(channel, eventPayload, { fromRemote = false } = {}) {
    if (!channel || !eventPayload) return false;

    const seq = Number(eventPayload.seq);
    const hasSeq = Number.isInteger(seq) && seq > 0;

    let rawLive;
    if (hasSeq) {
      const entry = this.appendToRingBuffer(channel, eventPayload);
      if (!entry) {
        return false; // Duplicate seq ignored
      }
      rawLive = entry.rawLive;
    } else {
      rawLive = JSON.stringify({
        ...eventPayload,
        channel,
        matchId: channel,
        replayed: false,
        timestamp: eventPayload.timestamp || new Date().toISOString(),
      });
    }

    if (fromRemote) {
      this.metrics.remoteDeliveries += 1;
    } else {
      this.metrics.broadcastCount += 1;
      if (this.eventBus && typeof this.eventBus.publishEvent === 'function') {
        Promise.resolve(this.eventBus.publishEvent(channel, eventPayload)).catch(() => {});
      }
    }

    const room = this.rooms.get(channel);
    if (!room || room.size === 0) return true;

    for (const clientState of Array.from(room)) {
      if (clientState.cleanedUp || clientState.ws.readyState !== WebSocket.OPEN) {
        this.cleanupClient(clientState);
        continue;
      }

      if (hasSeq && clientState.state === 'REPLAYING') {
        if (clientState.liveBuffer.length >= MAX_LIVE_BUFFER_SIZE) {
          clientState.ws.close(1013, 'Buffer overflow; reconnect with last seq');
          this.cleanupClient(clientState);
          continue;
        }
        clientState.liveBuffer.push({ seq, raw: rawLive });
        continue;
      }

      if (hasSeq && seq <= clientState.lastSentSeq) {
        continue;
      }

      if (this.safeSend(clientState.ws, rawLive)) {
        if (hasSeq) clientState.lastSentSeq = seq;
      } else {
        this.cleanupClient(clientState);
      }
    }

    return true;
  }

  getActiveMatchChannels() {
    const active = [];
    for (const [channel, room] of this.rooms.entries()) {
      if (channel !== 'live' && room.size > 0) {
        active.push(channel);
      }
    }
    return active;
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
    for (const [channel, room] of this.rooms.entries()) {
      rooms[channel] = room.size;
      totalClients += room.size;
    }
    return {
      totalClients,
      rooms,
      metrics: { ...this.metrics },
    };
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
