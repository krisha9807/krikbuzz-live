const jwt = require('jsonwebtoken');
const env = require('../config/env');

const signToken = (user) => {
  const secret = process.env.JWT_SECRET || env.jwtSecret;
  if (!secret || secret.trim().length < 16) {
    throw new Error('JWT_SECRET is not configured properly.');
  }

  return jwt.sign(
    {
      sub: String(user._id || user.id),
      role: user.role,
    },
    secret,
    {
      algorithm: 'HS256',
      expiresIn: process.env.JWT_EXPIRES_IN || env.jwtExpiresIn,
      issuer: 'krikbuzz-live',
    }
  );
};

const verifyToken = (token) => {
  const secret = process.env.JWT_SECRET || env.jwtSecret;
  if (!secret || secret.trim().length < 16) {
    throw new Error('JWT_SECRET is not configured properly.');
  }

  return jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer: 'krikbuzz-live',
  });
};

module.exports = {
  signToken,
  verifyToken,
};
