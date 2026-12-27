const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const parseOrigins = (value) => {
  if (!value) {
    return ['http://localhost:5173'];
  }
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: Number.parseInt(process.env.PORT, 10) || 5000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz_live',
  mongoRequired: process.env.MONGODB_REQUIRED === 'true',
  allowedOrigins: parseOrigins(process.env.CLIENT_ORIGIN),
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  bcryptRounds: Number.parseInt(process.env.BCRYPT_ROUNDS, 10) || 12,
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL || '',
  geminiTimeoutMs: Number.parseInt(process.env.GEMINI_TIMEOUT_MS, 10) || 15000,
  chatRateLimitMax: Number.parseInt(process.env.CHAT_RATE_LIMIT_MAX, 10) || 5,
  chatRateLimitWindowMs:
    Number.parseInt(process.env.CHAT_RATE_LIMIT_WINDOW_MS, 10) || 10000,
  redisEnabled: process.env.REDIS_ENABLED === 'true',
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  // Real Cricket Live Score API (SportScore — free public API, no key required)
  sportScoreBaseUrl: (
    process.env.SPORTSCORE_BASE_URL ?? 'https://sportscore.com/api/v1'
  )
    .trim()
    .replace(/\/+$/, ''),
  sportScoreUserAgent: (
    process.env.SPORTSCORE_USER_AGENT || 'KrikbuzzLive/1.0'
  ).trim(),
  sportScoreCacheTtlMs:
    Number.parseInt(process.env.SPORTSCORE_CACHE_TTL_MS, 10) || 60000,
  sportScorePollIntervalMs:
    Number.parseInt(process.env.SPORTSCORE_POLL_INTERVAL_MS, 10) || 60000,
  sportScoreTimeoutMs:
    Number.parseInt(process.env.SPORTSCORE_TIMEOUT_MS, 10) || 10000,
  predictionsEnabled: false,
};

const assertJwtConfig = () => {
  if (!env.jwtSecret || env.jwtSecret.trim().length < 16) {
    throw new Error(
      'JWT_SECRET is missing or too short (minimum 16 characters; 32+ recommended). Set it in backend/.env.'
    );
  }
};

module.exports = env;
module.exports.assertJwtConfig = assertJwtConfig;
