const http = require('http');
const env = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');
const createApp = require('./src/app');
const wsManager = require('./src/ws/wsManager');
const liveCricketStream = require('./src/services/liveCricketStream.service');
const { getGeminiConfig } = require('./src/services/ai/gemini.client');
const { getProviderConfigStatus } = require('./src/services/sportscore.service');
const redisBus = require('./src/services/redisBus.service');

const startServer = async () => {
  env.assertJwtConfig();
  const dbStatus = await connectDB();
  if (!dbStatus.connected) {
    console.warn(
      '[DB] MongoDB is not connected — real live cricket scores continue streaming via SportScore + in-memory WebSocket buffer. Auth/chat require MongoDB.'
    );
  }

  const providerCfg = getProviderConfigStatus();
  if (providerCfg.configured) {
    console.log(
      `[CRICKET] Live provider configured (${providerCfg.provider}, poll=${providerCfg.pollIntervalSeconds}s, cache=${providerCfg.cacheTtlSeconds}s, mode=${providerCfg.updateMode})`
    );
  } else {
    console.error(
      '[CRICKET] ERROR: SPORTSCORE_BASE_URL is not configured. Live cricket endpoints will return 503.'
    );
  }

  const geminiCfg = getGeminiConfig();
  if (geminiCfg.configured) {
    console.log(
      `[AI] Gemini configured (model=${geminiCfg.model}, timeout=${geminiCfg.timeoutMs}ms)`
    );
  } else {
    console.warn(
      '[AI] WARN: GEMINI_API_KEY is not set in backend/.env. AI commentary, Ask the Match AI formatting, and chat moderation will report unavailable.'
    );
  }

  const app = createApp();
  const server = http.createServer(app);

  // Attach native WebSocket server (/ws?channel=live&since=0 or /ws?channel=<slug>&since=0)
  wsManager.attach(server);
  if (env.redisEnabled) {
    wsManager.setEventBus(redisBus);
    await redisBus.connect();
  }

  server.on('error', async (err) => {
    console.error(`[SERVER] Failed to bind port ${env.port}: ${err.message}`);
    try {
      liveCricketStream.stop();
      await wsManager.close();
      await disconnectDB();
    } catch (_cleanupErr) {
      // Ignore cleanup errors on failed bind
    }
    process.exit(1);
  });

  server.listen(env.port, () => {
    console.log(
      `[SERVER] Krikbuzz Live API listening on http://localhost:${env.port} (${env.nodeEnv})`
    );
    console.log(`[SERVER] Live matches endpoint: http://localhost:${env.port}/api/cricket/live`);
    console.log(`[SERVER] WebSocket endpoint: ws://localhost:${env.port}/ws?channel=live&since=0`);

    liveCricketStream.start();
  });

  const shutdown = async (signal) => {
    console.log(`[SERVER] Received ${signal}. Shutting down gracefully...`);
    liveCricketStream.stop();
    await wsManager.close();
    await redisBus.disconnect();
    server.close(async () => {
      try {
        await disconnectDB();
        console.log('[SERVER] Shutdown complete.');
        process.exit(0);
      } catch (err) {
        console.error(`[SERVER] Error during shutdown: ${err.message}`);
        process.exit(1);
      }
    });

    setTimeout(() => {
      console.error('[SERVER] Forced exit after shutdown timeout.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  process.on('unhandledRejection', (reason) => {
    console.error('[SERVER] Unhandled promise rejection:', reason);
  });
};

startServer().catch((err) => {
  console.error(`[SERVER] Startup failed: ${err.message}`);
  process.exit(1);
});
