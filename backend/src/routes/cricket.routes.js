const express = require('express');
const {
  getRealMatches,
  getLiveMatches,
  getFixtures,
  getMatchDetails,
} = require('../controllers/sportscore.controller');

const router = express.Router();

router.get('/live', getLiveMatches);
router.get('/fixtures', getFixtures);
router.get('/matches', getRealMatches);
router.get('/matches/:slug', getMatchDetails);

module.exports = router;
