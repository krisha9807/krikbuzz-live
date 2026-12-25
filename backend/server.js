const http = require('http');
const env = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');
const createApp = require('./src/app');
const simulatorService = require('./src/services/simulator.service');
const wsManager = require('./src/ws/wsManager');
const { setCommentaryBroadcaster } = require('./src/services/ai/commentary.service');
const { getGeminiConfig } = require('./src/services/ai/gemini.client');
const redisBus = require('./src/services/redisBus.service');

const startServer = async () => {
  env.assertJwtConfig();
  const dbStatus = await connectDB();

  const geminiCfg = getGeminiConfig();
  if (geminiCfg.configured) {
    console.log(
      `[AI] Gemini configured (model=${geminiCfg.model}, timeout=${geminiCfg.timeoutMs}ms)`
    );
  } else {
    console.warn(
      '[AI] WARN: GEMINI_API_KEY is not set in backend/.env. Chat moderation returns 503, commentary uses fallback, and Ask the Match returns verified DB facts.'
    );
  }

  const app = createApp();
  const server = http.createServer(app);

  // Attach native WebSocket server (/ws?matchId=demo&since=0) + optional Redis Pub/Sub (G1)
  wsManager.attach(server);
  if (env.redisEnabled) {
    wsManager.setEventBus(redisBus);
    await redisBus.connect();
  }
  setCommentaryBroadcaster((matchId, payload) => {
    wsManager.broadcastEvent(matchId, payload);
  });
  simulatorService.setBallListener((savedBall) => {
    wsManager.broadcastBall(savedBall);
  });
  simulatorService.setEventListener((matchId, eventPayload) => {
    wsManager.broadcastEvent(matchId, eventPayload);
  });

  server.on('error', async (err) => {
    console.error(`[SERVER] Failed to bind port ${env.port}: ${err.message}`);
    try {
      await wsManager.close();
      await disconnectDB();
    } catch (_cleanupErr) {
      // Ignore cleanup errors on failed bind
    }
    process.exit(1);
  });

  let simRetryTimer = null;

  server.listen(env.port, async () => {
    console.log(
      `[SERVER] Krikbuzz Live API listening on http://localhost:${env.port} (${env.nodeEnv})`
    );
    console.log(`[SERVER] Health endpoint: http://localhost:${env.port}/api/health`);
    console.log(`[SERVER] WebSocket endpoint: ws://localhost:${env.port}/ws?matchId=demo&since=0`);

    // Start simulator ONLY after successfully binding the server port.
    // If a previous crashed/restarting instance briefly holds the MongoDB lease,
    // retry automatically until the lease expires instead of giving up permanently.
    if (dbStatus.connected && process.env.SIMULATOR_AUTO_START !== 'false') {
      const tryStartSimulator = async () => {
        try {
          const result = await simulatorService.start();
          if (result && result.started) {
            if (simRetryTimer) {
              clearInterval(simRetryTimer);
              simRetryTimer = null;
            }
          } else if (result?.reason === 'lease_held_by_another_instance') {
            console.log('[SIM] Waiting for previous simulator lease to expire before retrying...');
          }
        } catch (err) {
          console.error(`[SIM] Failed to start simulator: ${err.message}`);
        }
      };

      await tryStartSimulator();
      if (!simulatorService.getStatus().isRunning) {
        simRetryTimer = setInterval(tryStartSimulator, 5000);
        if (typeof simRetryTimer.unref === 'function') simRetryTimer.unref();
      }
    } else if (!dbStatus.connected) {
      console.warn(
        '[SIM] MongoDB is not connected — skipping demo match simulator start until database is available.'
      );
    }
  });

  const shutdown = async (signal) => {
    console.log(`[SERVER] Received ${signal}. Shutting down gracefully...`);
    if (simRetryTimer) {
      clearInterval(simRetryTimer);
      simRetryTimer = null;
    }
    await simulatorService.stop();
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
