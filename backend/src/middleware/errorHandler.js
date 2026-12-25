const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const { recordError } = require('../utils/errorTracker');

const notFoundHandler = (req, _res, next) => {
  next(
    new ApiError(
      404,
      'NOT_FOUND',
      `Route not found: ${req.method} ${req.originalUrl}`
    )
  );
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, _next) => {
  const isCorsError = err.message === 'Not allowed by CORS';
  const statusCode = err.statusCode || (isCorsError ? 403 : 500);
  const code = err.code || (isCorsError ? 'CORS_FORBIDDEN' : 'INTERNAL_ERROR');
  const isClientVisible = statusCode < 500 || err.isOperational;

  const message = isClientVisible
    ? err.message
    : 'An unexpected internal server error occurred.';

  if (statusCode >= 500) {
    console.error(`[ERROR] (${req.requestId || 'n/a'}) ${err.stack || err.message}`);
    recordError({
      scope: 'HTTP',
      code,
      message: `${req.method} ${req.originalUrl}: ${err.message}`,
    });
  }

  const payload = {
    success: false,
    error: {
      code,
      message,
      ...(Array.isArray(err.details) && err.details.length > 0
        ? { details: err.details }
        : {}),
      ...(!env.isProduction && statusCode >= 500 ? { stack: err.stack } : {}),
    },
    meta: {
      requestId: req.requestId || null,
      timestamp: new Date().toISOString(),
    },
  };

  res.status(statusCode).json(payload);
};

module.exports = {
  notFoundHandler,
  errorHandler,
};
