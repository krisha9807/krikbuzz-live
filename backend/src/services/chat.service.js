const mongoose = require('mongoose');
const Match = require('../models/Match');
const ChatMessage = require('../models/ChatMessage');
const ApiError = require('../utils/ApiError');
const { moderateChatMessage } = require('./moderation.service');

const toPublicMessage = (doc) => ({
  id: String(doc._id || doc.id),
  matchId: doc.matchId,
  userId: String(doc.userId),
  username: doc.username,
  text: doc.text,
  createdAt: doc.createdAt,
});

const postChatMessage = async ({ matchId, user, text }) => {
  const matchExists = await Match.exists({ matchId });
  if (!matchExists) {
    throw new ApiError(404, 'NOT_FOUND', `Match "${matchId}" not found.`);
  }

  // Required AI moderation (fail-closed: 503 if unavailable, 422 if rejected).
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

/**
 * Paginated message history (returns messages oldest-to-newest inside page for natural chat UI).
 */
const getMatchChatMessages = async (matchId, { limit = 30, before = null } = {}) => {
  const matchExists = await Match.exists({ matchId });
  if (!matchExists) {
    throw new ApiError(404, 'NOT_FOUND', `Match "${matchId}" not found.`);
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
