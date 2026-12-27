const express = require('express');
const {
  getLiveMatches,
  getMatchDetails,
  getMatchCommentary,
} = require('../controllers/sportscore.controller');

const router = express.Router();

// Strictly LIVE cricket matches only (no upcoming, scheduled, completed, or demo matches)
router.get('/live', getLiveMatches);
router.get('/matches', getLiveMatches);
router.get('/matches/:slug', getMatchDetails);
router.post('/matches/:slug/commentary', getMatchCommentary);

module.exports = router;
