const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { verifyToken } = require('../utils/jwt');

const extractBearerToken = (authHeader) => {
  if (typeof authHeader !== 'string') return null;
  const parts = authHeader.trim().split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
};

const authenticate = async (req, _res, next) => {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Authentication token is required.');
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch (_err) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token.');
    }

    // Re-read user from MongoDB so server-side role is always authoritative.
    const user = await User.findById(payload.sub);
    if (!user) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Account no longer exists.');
    }

    req.user = user.toPublicJSON();
    next();
  } catch (err) {
    next(err);
  }
};

const authorize = (...allowedRoles) => (req, _res, next) => {
  if (!req.user) {
    next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required.'));
    return;
  }

  if (!allowedRoles.includes(req.user.role)) {
    next(
      new ApiError(
        403,
        'FORBIDDEN',
        'You do not have permission to access this resource.'
      )
    );
    return;
  }

  next();
};

module.exports = {
  authenticate,
  authorize,
  extractBearerToken,
};
