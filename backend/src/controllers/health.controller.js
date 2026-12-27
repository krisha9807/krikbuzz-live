const { getDBStatus } = require('../config/db');
const { getGeminiConfig } = require('../services/ai/gemini.client');
const { getProviderConfigStatus } = require('../services/sportscore.service');
const liveCricketStream = require('../services/liveCricketStream.service');
const wsManager = require('../ws/wsManager');
const redisBus = require('../services/redisBus.service');

const getHealth = (_req, res) => {
  res.status(200).json({ status: 'ok' });
};

const getReadiness = (_req, res) => {
  const dbStatus = getDBStatus();
  const geminiCfg = getGeminiConfig();
  const wsStats = wsManager.getStats();

  res.status(200).json({
    status: 'ready',
    liveOnly: true,
    simulatedMatchesEnabled: false,
    db: dbStatus,
    redis: redisBus.getStatus(),
    provider: getProviderConfigStatus(),
    stream: liveCricketStream.getStatus(),
    wsClients: wsStats.totalClients,
    aiConfigured: geminiCfg.configured,
    uptimeSeconds: Math.floor(process.uptime()),
  });
};

module.exports = {
  getHealth,
  getReadiness,
};
