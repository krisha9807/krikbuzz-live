const User = require('../models/User');
const Match = require('../models/Match');
const Ball = require('../models/Ball');
const Prediction = require('../models/Prediction');
const ChatMessage = require('../models/ChatMessage');
const { getRecentErrors } = require('../utils/errorTracker');
const { getGeminiConfig } = require('./ai/gemini.client');
const { listMatches } = require('./match.service');
const simulatorService = require('./simulator.service');
const wsManager = require('../ws/wsManager');

const listUsersSafe = async () => {
  // Explicit projection guarantees password hash is NEVER selected or exposed.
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
      const [deliveries, predictions, chatMessages] = await Promise.all([
        Ball.countDocuments({ matchId: m.matchId }),
        Prediction.countDocuments({ matchId: m.matchId }),
        ChatMessage.countDocuments({ matchId: m.matchId }),
      ]);
      return {
        ...m,
        stats: {
          deliveries,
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
    totalDeliveries,
    totalPredictions,
    totalChatMessages,
    chatLastHour,
    commentaryReady,
    commentaryFallback,
    commentaryPending,
    matches,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ role: 'fan' }),
    User.countDocuments({ role: 'admin' }),
    Ball.countDocuments({}),
    Prediction.countDocuments({}),
    ChatMessage.countDocuments({}),
    ChatMessage.countDocuments({ createdAt: { $gte: oneHourAgo } }),
    Ball.countDocuments({ commentaryStatus: 'ready' }),
    Ball.countDocuments({ commentaryStatus: 'fallback' }),
    Ball.countDocuments({ commentaryStatus: { $in: ['pending', 'processing'] } }),
    getMonitoredMatches(),
  ]);

  const wsStats = wsManager.getStats();
  const geminiCfg = getGeminiConfig();
  const simStatus = simulatorService.getStatus();

  return {
    stats: {
      totalUsers,
      fanUsers,
      adminUsers,
      activeConnections: wsStats.totalClients,
      totalDeliveries,
      totalPredictions,
      totalChatMessages,
      chatLastHour,
    },
    matches,
    simulator: simStatus,
    ws: wsStats,
    aiService: {
      configured: geminiCfg.configured,
      model: geminiCfg.model,
      timeoutMs: geminiCfg.timeoutMs,
      commentary: {
        ready: commentaryReady,
        fallback: commentaryFallback,
        pending: commentaryPending,
      },
    },
    recentErrors: getRecentErrors(20),
    checkedAt: new Date().toISOString(),
  };
};

module.exports = {
  listUsersSafe,
  getMonitoredMatches,
  getAdminOverview,
};
