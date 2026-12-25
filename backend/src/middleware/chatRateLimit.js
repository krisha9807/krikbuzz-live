const ApiError = require('../utils/ApiError');
const env = require('../config/env');

/**
 * In-memory sliding-window rate limiter keyed per userId.
 * Enforces maximum 5 chat messages per user per 10 seconds by default.
 */
class SlidingWindowRateLimiter {
  constructor({ maxRequests = 5, windowMs = 10000 } = {}) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.buckets = new Map(); // userId -> Array<timestampMs>
  }

  check(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    const existing = this.buckets.get(key) || [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0];
      const retryAfterMs = Math.max(100, oldest + this.windowMs - now);
      this.buckets.set(key, active);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    active.push(now);
    this.buckets.set(key, active);

    // Opportunistic pruning when map grows large
    if (this.buckets.size > 5000) {
      for (const [bucketKey, timestamps] of this.buckets.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          this.buckets.delete(bucketKey);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterMs: 0,
      retryAfterSeconds: 0,
    };
  }

  reset() {
    this.buckets.clear();
  }
}

const chatRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: env.chatRateLimitMax,
  windowMs: env.chatRateLimitWindowMs,
});

const enforceChatRateLimit = (req, res, next) => {
  const userId = req.user?.id;
  if (!userId) {
    next(new ApiError(401, 'UNAUTHORIZED', 'Authentication is required.'));
    return;
  }

  const result = chatRateLimiter.check(String(userId));
  res.setHeader('X-RateLimit-Limit', String(chatRateLimiter.maxRequests));
  res.setHeader('X-RateLimit-Remaining', String(result.remaining));

  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    next(
      new ApiError(
        429,
        'RATE_LIMITED',
        `Rate limit exceeded. Maximum ${chatRateLimiter.maxRequests} messages per ${Math.round(chatRateLimiter.windowMs / 1000)} seconds. Try again in ${result.retryAfterSeconds}s.`,
        [{ retryAfterMs: result.retryAfterMs, retryAfterSeconds: result.retryAfterSeconds }]
      )
    );
    return;
  }

  next();
};

module.exports = {
  SlidingWindowRateLimiter,
  chatRateLimiter,
  enforceChatRateLimit,
};
