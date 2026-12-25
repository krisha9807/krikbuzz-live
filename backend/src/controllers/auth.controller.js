const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/auth.service');
const {
  validateSignupInput,
  validateLoginInput,
} = require('../validators/auth.validator');

const signup = asyncHandler(async (req, res) => {
  const validation = validateSignupInput(req.body);
  if (!validation.isValid) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Please correct the highlighted fields.',
      validation.errors
    );
  }

  const result = await authService.signup(validation.data);
  res.status(201).json(result);
});

const login = asyncHandler(async (req, res) => {
  const validation = validateLoginInput(req.body);
  if (!validation.isValid) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Please provide a valid email and password.',
      validation.errors
    );
  }

  const result = await authService.login(validation.data);
  res.status(200).json(result);
});

const getMe = (req, res) => {
  res.status(200).json({ user: req.user });
};

const adminCheck = (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'Admin access verified.',
    user: req.user,
  });
};

module.exports = {
  signup,
  login,
  getMe,
  adminCheck,
};
