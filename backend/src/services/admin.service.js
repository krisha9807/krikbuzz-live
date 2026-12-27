const User = require('../models/User');
const Prediction = require('../models/Prediction');
const ChatMessage = require('../models/ChatMessage');
const { getRecentErrors } = require('../utils/errorTracker');
const { getGeminiConfig } = require('./ai/gemini.client');
const { listMatches } = require('./match.service');
const { getProviderConfigStatus } = require('./sportscore.service');
const liveCricketStream = require('./liveCricketStream.service');
const wsManager = require('../ws/wsManager');

const listUsersSafe = async () => {
  const docs = await User.find({})
    .select('name email role createdAt updatedAt')
    .sort({ createdAt: -1 })
    .lean();

  return docs.map((u) => ({
    id: String(u._id),
    name: u.name,
    email: u.email,
    role: u.role,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  }));
};

const getMonitoredMatches = async () => {
  const matches = await listMatches();

  const enriched = await Promise.all(
    matches.map(async (m) => {
      const id = m.slug || m.matchId;
      const [predictions, chatMessages] = await Promise.all([
        Prediction.countDocuments({ matchId: id }),
        ChatMessage.countDocuments({ matchId: id }),
      ]);
      return {
        ...m,
        matchId: id,
        stats: {
          deliveries: Array.isArray(m.ballByBall) ? m.ballByBall.length : 0,
          predictions,
          chatMessages,
        },
      };
    })
  );

  return enriched;
};

const getAdminOverview = async () => {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

  const [
    totalUsers,
    fanUsers,
    adminUsers,
    totalPredictions,
    totalChatMessages,
    chatLastHour,
    matches,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ role: 'fan' }),
    User.countDocuments({ role: 'admin' }),
    Prediction.countDocuments({}),
    ChatMessage.countDocuments({}),
    ChatMessage.countDocuments({ createdAt: { $gte: oneHourAgo } }),
    getMonitoredMatches(),
  ]);

  const wsStats = wsManager.getStats();
  const geminiCfg = getGeminiConfig();

  return {
    stats: {
      totalUsers,
      fanUsers,
      adminUsers,
      activeConnections: wsStats.totalClients,
      liveMatchCount: matches.length,
      totalPredictions,
      totalChatMessages,
      chatLastHour,
    },
    matches,
    liveProvider: {
      ...getProviderConfigStatus(),
      stream: liveCricketStream.getStatus(),
    },
    ws: wsStats,
    aiService: {
      configured: geminiCfg.configured,
      model: geminiCfg.model,
      timeoutMs: geminiCfg.timeoutMs,
    },
    predictionsEnabled: false,
    recentErrors: getRecentErrors(20),
    checkedAt: new Date().toISOString(),
  };
};

module.exports = {
  listUsersSafe,
  getMonitoredMatches,
  getAdminOverview,
};
