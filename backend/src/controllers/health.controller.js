const { getDBStatus } = require('../config/db');
const { getGeminiConfig } = require('../services/ai/gemini.client');
const wsManager = require('../ws/wsManager');
const redisBus = require('../services/redisBus.service');

/**
 * Liveness health check controller.
 * Returns the exact Phase 1 health contract: { "status": "ok" }.
 */
const getHealth = (_req, res) => {
  res.status(200).json({ status: 'ok' });
};

/**
 * Production readiness probe for hosting platforms (Render, Railway, K8s).
 */
const getReadiness = (_req, res) => {
  const dbStatus = getDBStatus();
  const isReady = dbStatus === 'connected';
  const geminiCfg = getGeminiConfig();
  const wsStats = wsManager.getStats();

  res.status(isReady ? 200 : 503).json({
    status: isReady ? 'ready' : 'not_ready',
    db: dbStatus,
    redis: redisBus.getStatus(),
    wsClients: wsStats.totalClients,
    aiConfigured: geminiCfg.configured,
    uptimeSeconds: Math.floor(process.uptime()),
  });
};

module.exports = {
  getHealth,
  getReadiness,
};
