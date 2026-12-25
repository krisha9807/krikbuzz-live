const crypto = require('crypto');
const Redis = require('ioredis');
const env = require('../config/env');

const BALL_CHANNEL_PREFIX = 'krikbuzz:balls:';
const EVENT_CHANNEL_PREFIX = 'krikbuzz:events:';

/**
 * Redis Pub/Sub adapter enabling horizontal scaling across multiple
 * WebSocket backend instances (Bonus G1).
 *
 * - Gracefully stays disabled when REDIS_ENABLED !== 'true'.
 * - Uses origin instanceId to prevent echoing a node's own broadcasts back to itself.
 * - Subscribes via pattern (PSUBSCRIBE) so any matchId fans out cleanly across pods.
 */
class RedisEventBus {
  constructor(options = {}) {
    this.instanceId =
      options.instanceId ||
      `inst_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
    this.redisUrl = options.redisUrl || env.redisUrl;
    this.enabled = options.enabled ?? env.redisEnabled;

    this.pub = null;
    this.sub = null;
    this.status = this.enabled ? 'disconnected' : 'disabled';
    this.onRemoteBall = null;
    this.onRemoteEvent = null;
  }

  setHandlers({ onRemoteBall, onRemoteEvent } = {}) {
    this.onRemoteBall = typeof onRemoteBall === 'function' ? onRemoteBall : null;
    this.onRemoteEvent = typeof onRemoteEvent === 'function' ? onRemoteEvent : null;
  }

  async connect() {
    if (!this.enabled) {
      this.status = 'disabled';
      return { connected: false, status: 'disabled' };
    }

    const clientOptions = {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    };

    try {
      this.pub = new Redis(this.redisUrl, clientOptions);
      this.sub = new Redis(this.redisUrl, clientOptions);

      this.pub.on('error', (err) => {
        console.error(`[REDIS:PUB] ${err.message}`);
        this.status = 'degraded';
      });
      this.sub.on('error', (err) => {
        console.error(`[REDIS:SUB] ${err.message}`);
        this.status = 'degraded';
      });

      await Promise.all([this.pub.connect(), this.sub.connect()]);

      this.sub.on('pmessage', (_pattern, channel, rawMessage) => {
        this.handleIncomingMessage(channel, rawMessage);
      });

      await this.sub.psubscribe(`${BALL_CHANNEL_PREFIX}*`, `${EVENT_CHANNEL_PREFIX}*`);
      this.status = 'connected';
      console.log(`[REDIS] Pub/Sub connected (instance=${this.instanceId})`);
      return { connected: true, status: 'connected' };
    } catch (err) {
      console.warn(`[REDIS] Unavailable — running in single-node mode: ${err.message}`);
      this.status = 'degraded';
      await this.disconnect();
      return { connected: false, status: 'degraded', error: err.message };
    }
  }

  handleIncomingMessage(channel, rawMessage) {
    let envelope;
    try {
      envelope = JSON.parse(rawMessage);
    } catch (_err) {
      return;
    }

    // Ignore our own published messages (already delivered to local sockets)
    if (!envelope || envelope.originInstanceId === this.instanceId) {
      return;
    }

    if (channel.startsWith(BALL_CHANNEL_PREFIX) && this.onRemoteBall) {
      this.onRemoteBall(envelope.ball);
      return;
    }

    if (channel.startsWith(EVENT_CHANNEL_PREFIX) && this.onRemoteEvent) {
      this.onRemoteEvent(envelope.matchId, envelope.payload);
    }
  }

  async publishBall(matchId, ballData) {
    if (!this.pub || this.status !== 'connected') return false;
    try {
      await this.pub.publish(
        `${BALL_CHANNEL_PREFIX}${matchId}`,
        JSON.stringify({
          originInstanceId: this.instanceId,
          matchId,
          ball: ballData,
        })
      );
      return true;
    } catch (err) {
      console.error(`[REDIS:PUB] publishBall failed: ${err.message}`);
      return false;
    }
  }

  async publishEvent(matchId, payload) {
    if (!this.pub || this.status !== 'connected') return false;
    try {
      await this.pub.publish(
        `${EVENT_CHANNEL_PREFIX}${matchId}`,
        JSON.stringify({
          originInstanceId: this.instanceId,
          matchId,
          payload,
        })
      );
      return true;
    } catch (err) {
      console.error(`[REDIS:PUB] publishEvent failed: ${err.message}`);
      return false;
    }
  }

  getStatus() {
    return this.status;
  }

  async disconnect() {
    const closers = [];
    if (this.sub) {
      closers.push(this.sub.quit().catch(() => this.sub.disconnect()));
      this.sub = null;
    }
    if (this.pub) {
      closers.push(this.pub.quit().catch(() => this.pub.disconnect()));
      this.pub = null;
    }
    await Promise.all(closers);
    if (this.enabled && this.status === 'connected') {
      this.status = 'disconnected';
    }
  }
}

const redisBus = new RedisEventBus();

module.exports = redisBus;
module.exports.RedisEventBus = RedisEventBus;
module.exports.BALL_CHANNEL_PREFIX = BALL_CHANNEL_PREFIX;
module.exports.EVENT_CHANNEL_PREFIX = EVENT_CHANNEL_PREFIX;
