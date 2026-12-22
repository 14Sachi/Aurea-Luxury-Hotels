import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/app.ts';
import { getEnv } from './server/env.ts';
import { completeFinishedBookings, expireStalePendingBookings } from './server/lib/jobs.ts';
import { getLogger } from './server/lib/logger.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function start(): Promise<void> {
  const env = getEnv();
  const logger = getLogger();
  const app = createApiApp();

  if (!env.isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Periodic background sweep for 15-min pending hold expiry & stay completion
  const sweepTimer = setInterval(() => {
    void (async () => {
      try {
        const expired = await expireStalePendingBookings();
        const completed = await completeFinishedBookings();
        if (expired > 0 || completed.completed > 0) {
          logger.info(
            { expired, completed: completed.completed, pointsAwarded: completed.pointsAwarded },
            'Scheduled booking sweep completed',
          );
        }
      } catch (err) {
        logger.error({ err }, 'Scheduled booking sweep failed');
      }
    })();
  }, 5 * 60 * 1000);
  sweepTimer.unref();

  app.listen(env.port, '0.0.0.0', () => {
    logger.info({ port: env.port, nodeEnv: env.nodeEnv }, 'AUREA server listening');
  });
}

start().catch((err) => {
  getLogger().fatal({ err }, 'Failed to start AUREA server');
  process.exit(1);
});
