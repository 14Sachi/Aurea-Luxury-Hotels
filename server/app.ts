import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { sql } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { getEnv } from './env.ts';
import { ApiError, errorHandler } from './errors.ts';
import { createHttpLogger, getLogger, initSentry } from './lib/logger.ts';
import { apiRateLimiter } from './middleware/rateLimit.ts';
import { openApiSpec, renderDocsHtml } from './openapi.ts';
import adminRouter from './routes/admin.ts';
import authRouter from './routes/auth.ts';
import bookingsRouter from './routes/bookings.ts';
import destinationsRouter from './routes/destinations.ts';
import hotelsRouter from './routes/hotels.ts';
import notificationsRouter from './routes/notifications.ts';
import paymentsRouter, { handleStripeWebhook } from './routes/payments.ts';
import profileRouter from './routes/profile.ts';
import reviewsRouter from './routes/reviews.ts';
import { handleRobotsTxt, handleSitemapXml } from './routes/seo.ts';
import wishlistRouter from './routes/wishlist.ts';

export function createApiApp(): Express {
  const env = getEnv();
  initSentry();
  const app = express();

  app.set('trust proxy', 1);
  app.use(createHttpLogger());

  const scriptSrc = env.isProduction
    ? ["'self'", 'https://js.stripe.com']
    : ["'self'", "'unsafe-inline'", 'https://js.stripe.com'];
  const connectSrc = env.isProduction
    ? ["'self'", 'https://api.stripe.com']
    : ["'self'", 'https://api.stripe.com', 'ws:', 'wss:'];

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc,
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'", 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org'],
          connectSrc,
          frameSrc: ['https://js.stripe.com', 'https://hooks.stripe.com'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
    }),
  );

  // Strict origin allowlist — never wildcard "*"
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        if (env.allowedOrigins.includes(normalized)) {
          callback(null, true);
          return;
        }
        callback(new ApiError(403, 'Origin not permitted by CORS policy.', 'CORS_FORBIDDEN'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    }),
  );

  // Stripe webhook MUST receive raw JSON buffer before express.json()
  app.post(
    '/api/payments/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    (req, res) => {
      void handleStripeWebhook(req, res);
    },
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', apiRateLimiter);

  app.get('/robots.txt', handleRobotsTxt);
  app.get('/sitemap.xml', (req, res, next) => {
    void handleSitemapXml(req, res).catch(next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/ready', (_req, res) => {
    void (async () => {
      try {
        await db.execute(sql`SELECT 1`);
        res.json({ status: 'ready', db: 'ok' });
      } catch (err) {
        getLogger().error({ err }, 'Readiness probe database check failed');
        res.status(503).json({ status: 'not_ready', db: 'unavailable' });
      }
    })();
  });

  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  app.get('/api/docs', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderDocsHtml());
  });

  app.use('/api/auth', authRouter);
  app.use('/api/destinations', destinationsRouter);
  app.use('/api/hotels', hotelsRouter);
  app.use('/api/bookings', bookingsRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/reviews', reviewsRouter);
  app.use('/api/wishlist', wishlistRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/admin', adminRouter);

  app.use('/api/*', (_req, _res, next) => {
    next(new ApiError(404, 'API endpoint not found.', 'NOT_FOUND'));
  });

  app.use(errorHandler);
  return app;
}
