const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { USER_ROLES } = require('../models/User');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { signToken } = require('../utils/jwt');

const getBcryptRounds = () => {
  const rounds = Number.parseInt(process.env.BCRYPT_ROUNDS, 10) || env.bcryptRounds || 12;
  return Math.min(Math.max(rounds, 4), 14);
};

const signup = async ({ name, email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await User.findOne({ email: normalizedEmail }).lean();
  if (existing) {
    throw new ApiError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
  }

  const hashedPassword = await bcrypt.hash(password, getBcryptRounds());

  let user;
  try {
    // Public signup ALWAYS defaults to fan; client-supplied roles are never trusted.
    user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: USER_ROLES.FAN,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      throw new ApiError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }
    throw err;
  }

  const publicUser = user.toPublicJSON();
  const token = signToken(user);

  return { token, user: publicUser };
};

const login = async ({ email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  if (!user) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const passwordMatches = await bcrypt.compare(password, user.password);
  if (!passwordMatches) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const publicUser = user.toPublicJSON();
  const token = signToken(user);

  return { token, user: publicUser };
};

module.exports = {
  signup,
  login,
  getBcryptRounds,
};
