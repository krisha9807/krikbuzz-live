const mongoose = require('mongoose');
const ChatMessage = require('../models/ChatMessage');
const ApiError = require('../utils/ApiError');
const { moderateChatMessage } = require('./moderation.service');
const sportScoreService = require('./sportscore.service');
const liveCricketStream = require('./liveCricketStream.service');

const toPublicMessage = (doc) => ({
  id: String(doc._id || doc.id),
  matchId: doc.matchId,
  userId: String(doc.userId),
  username: doc.username,
  text: doc.text,
  createdAt: doc.createdAt,
});

const ensureRealMatchExists = async (matchId) => {
  if (!matchId || matchId === 'demo') {
    throw new ApiError(404, 'NOT_FOUND', 'No live cricket match selected.');
  }
  // Fast path: check already-cached live match stream before making an extra upstream HTTP call
  const snapshot = liveCricketStream.getLatestSnapshot('live');
  if (
    Array.isArray(snapshot?.matches) &&
    snapshot.matches.some((m) => m.slug === matchId && m.isLive)
  ) {
    return;
  }
  const detail = await sportScoreService.getCricketMatchDetails(matchId);
  if (!detail?.match || !detail.match.isLive) {
    throw new ApiError(
      404,
      'NOT_FOUND',
      'Fan chat is only available for currently live cricket matches.'
    );
  }
};

const postChatMessage = async ({ matchId, user, text }) => {
  await ensureRealMatchExists(matchId);

  const verdict = await moderateChatMessage(text);
  if (!verdict.allowed) {
    throw new ApiError(
      422,
      'MODERATION_REJECTED',
      verdict.reason || 'Message rejected by moderation.',
      [{ category: verdict.category || 'policy_violation' }]
    );
  }

  const saved = await ChatMessage.create({
    matchId,
    userId: user.id,
    username: user.name,
    text,
    moderationStatus: 'approved',
    moderationSource: 'gemini',
  });

  return toPublicMessage(saved);
};

const getMatchChatMessages = async (matchId, { limit = 30, before = null } = {}) => {
  if (!matchId || matchId === 'demo') {
    return { matchId, messages: [], hasMore: false, nextCursor: null };
  }

  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 30, 1), 100);
  const query = { matchId, moderationStatus: 'approved' };

  if (before) {
    if (!mongoose.Types.ObjectId.isValid(before)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid "before" cursor.');
    }
    query._id = { $lt: new mongoose.Types.ObjectId(before) };
  }

  const docs = await ChatMessage.find(query)
    .sort({ _id: -1 })
    .limit(safeLimit + 1)
    .lean();

  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const oldestDoc = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;

  return {
    matchId,
    messages: pageDocs.reverse().map(toPublicMessage),
    hasMore,
    nextCursor: hasMore && oldestDoc ? String(oldestDoc._id) : null,
  };
};

module.exports = {
  postChatMessage,
  getMatchChatMessages,
  toPublicMessage,
};
