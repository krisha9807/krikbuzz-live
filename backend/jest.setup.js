/**
 * Global Jest test environment isolation.
 * Prevents automated unit/integration tests from calling the live Google Gemini API,
 * burning real API quota, or leaving dangling background commentary tasks after teardown.
 */
process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = '';
process.env.COMMENTARY_AUTO_ENQUEUE = 'false';
process.env.SUMMARY_AUTO_GENERATE = 'false';
process.env.REDIS_ENABLED = 'false';
