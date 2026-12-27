const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { validateQuestion, askTheMatch } = require('../services/ai/askMatch.service');

const askMatch = asyncHandler(async (req, res) => {
  const validation = validateQuestion(req.body);
  if (!validation.isValid) {
    throw new ApiError(400, 'VALIDATION_ERROR', validation.message, [
      { field: 'question', message: validation.message },
    ]);
  }

  const result = await askTheMatch(req.params.id, validation.question);
  res.status(200).json({
    answer: result.answer,
    match: result.match || null,
    unavailable: Boolean(result.unavailable),
  });
});

module.exports = {
  askMatch,
};
