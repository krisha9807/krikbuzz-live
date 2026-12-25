const express = require('express');
const { getMatches, getMatchBalls } = require('../controllers/match.controller');
const {
  createPrediction,
  getPredictionWindow,
  getMyPredictions,
} = require('../controllers/prediction.controller');
const { getLeaderboard } = require('../controllers/leaderboard.controller');
const {
  createChatMessage,
  listChatMessages,
} = require('../controllers/chat.controller');
const { askMatch } = require('../controllers/ask.controller');
const { simulateMatch } = require('../controllers/admin.controller');
const { listSummaries, createSummary } = require('../controllers/summary.controller');
const { enforceChatRateLimit } = require('../middleware/chatRateLimit');
const { authenticate, authorize } = require('../middleware/auth');
const { USER_ROLES } = require('../models/User');

const router = express.Router();

router.get('/', getMatches);
router.get('/:id/balls', getMatchBalls);
router.get('/:id/leaderboard', getLeaderboard);
router.get('/:id/summary', listSummaries);
router.post('/:id/summary/generate', authenticate, authorize(USER_ROLES.ADMIN), createSummary);
router.post('/:id/ask', askMatch);
router.post('/:id/simulate', authenticate, authorize(USER_ROLES.ADMIN), simulateMatch);
router.get('/:id/chat', listChatMessages);
router.post(
  '/:id/chat',
  authenticate,
  authorize(USER_ROLES.FAN),
  enforceChatRateLimit,
  createChatMessage
);
router.get('/:id/predictions/window', getPredictionWindow);
router.get('/:id/predictions/me', authenticate, authorize(USER_ROLES.FAN), getMyPredictions);
router.post('/:id/predictions', authenticate, authorize(USER_ROLES.FAN), createPrediction);

module.exports = router;
