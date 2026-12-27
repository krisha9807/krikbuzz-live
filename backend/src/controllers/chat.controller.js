const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const chatService = require('../services/chat.service');
const wsManager = require('../ws/wsManager');
const { validateChatMessage } = require('../validators/chat.validator');

let activeWsBroadcaster = (matchId, payload) =>
  wsManager.broadcastEvent(matchId, payload);

const setChatBroadcaster = (fn) => {
  activeWsBroadcaster = typeof fn === 'function' ? fn : (m, p) => wsManager.broadcastEvent(m, p);
};

const createChatMessage = asyncHandler(async (req, res) => {
  const validation = validateChatMessage(req.body);
  if (!validation.isValid) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      validation.errors[0]?.message || 'Invalid chat message.',
      validation.errors
    );
  }

  const message = await chatService.postChatMessage({
    matchId: req.params.id,
    user: req.user,
    text: validation.data.text,
  });

  // Only approved, persisted messages are ever broadcast!
  activeWsBroadcaster(req.params.id, {
    type: 'chat_message',
    message,
  });
  if (req.params.id !== 'live') {
    activeWsBroadcaster('live', {
      type: 'chat_message',
      message,
    });
  }

  res.status(201).json({ message });
});

const listChatMessages = asyncHandler(async (req, res) => {
  const result = await chatService.getMatchChatMessages(req.params.id, {
    limit: req.query.limit,
    before: req.query.before || null,
  });
  res.status(200).json(result);
});

module.exports = {
  createChatMessage,
  listChatMessages,
  setChatBroadcaster,
};
