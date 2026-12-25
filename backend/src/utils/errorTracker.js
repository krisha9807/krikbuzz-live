const MAX_ERRORS = 50;
const recentErrors = [];

const redact = (value) => {
  if (typeof value !== 'string') return '';
  return value
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, '[REDACTED]')
    .replace(/AQ\.[0-9A-Za-z_-]{20,}/g, '[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
};

const recordError = ({ scope = 'SERVER', code = 'INTERNAL_ERROR', message = 'Error' }) => {
  const entry = {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    scope: String(scope).slice(0, 32),
    code: String(code).slice(0, 48),
    message: redact(String(message)).slice(0, 200),
    timestamp: new Date().toISOString(),
  };
  recentErrors.unshift(entry);
  if (recentErrors.length > MAX_ERRORS) {
    recentErrors.length = MAX_ERRORS;
  }
  return entry;
};

const getRecentErrors = (limit = 20) => {
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), MAX_ERRORS);
  return recentErrors.slice(0, safeLimit);
};

const clearRecentErrors = () => {
  recentErrors.length = 0;
};

module.exports = {
  recordError,
  getRecentErrors,
  clearRecentErrors,
};
