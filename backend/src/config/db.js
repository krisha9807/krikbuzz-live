const mongoose = require('mongoose');
const env = require('./env');

const READY_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;

const registerConnectionListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    console.log(
      `[DB] MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`
    );
  });

  mongoose.connection.on('error', (err) => {
    console.error(`[DB] MongoDB connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[DB] MongoDB disconnected');
  });
};

const connectDB = async () => {
  registerConnectionListeners();

  try {
    await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: !env.isProduction,
    });
    return { connected: true, error: null };
  } catch (err) {
    console.error(`[DB] Failed to connect to MongoDB: ${err.message}`);
    if (env.mongoRequired) {
      throw err;
    }
    return { connected: false, error: err.message };
  }
};

const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
};

const getDBStatus = () => READY_STATES[mongoose.connection.readyState] || 'unknown';

module.exports = {
  connectDB,
  disconnectDB,
  getDBStatus,
};
