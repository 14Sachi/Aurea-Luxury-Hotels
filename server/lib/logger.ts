import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as Sentry from '@sentry/node';
import pino, { type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { getEnv } from '../env.ts';

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

let cachedLogger: Logger | null = null;
let sentryInitialized = false;

export function getLogger(): Logger {
  if (!cachedLogger) {
    const env = getEnv();
    cachedLogger = pino({
      level: env.logLevel,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          'password',
          'passwordHash',
          'accessToken',
          'refreshToken',
          'clientSecret',
          'stripeSecretKey',
          'stripeWebhookSecret',
        ],
        censor: '[REDACTED]',
      },
      base: {
        service: 'aurea-api',
        env: env.nodeEnv,
      },
    });
  }
  return cachedLogger;
}

export function initSentry(): boolean {
  if (sentryInitialized) return true;
  const env = getEnv();
  if (!env.sentryDsn) return false;

  Sentry.init({
    dsn: env.sentryDsn,
    environment: env.nodeEnv,
    tracesSampleRate: env.isProduction ? 0.1 : 1.0,
  });
  sentryInitialized = true;
  return true;
}

export function captureServerException(err: unknown, requestId?: string): void {
  if (!sentryInitialized) return;
  Sentry.withScope((scope) => {
    if (requestId) scope.setTag('request_id', requestId);
    Sentry.captureException(err);
  });
}

export function resolveRequestId(headerValue: string | string[] | undefined): string {
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (candidate && SAFE_REQUEST_ID_RE.test(candidate.trim())) {
    return candidate.trim();
  }
  return crypto.randomUUID();
}

export function createHttpLogger() {
  const logger = getLogger();
  return pinoHttp({
    logger,
    genReqId(req: IncomingMessage, res: ServerResponse) {
      const id = resolveRequestId(req.headers['x-request-id']);
      res.setHeader('x-request-id', id);
      return id;
    },
    customLogLevel(req: IncomingMessage, res: ServerResponse, err?: Error) {
      const url = req.url ?? '';
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      if (url === '/api/health' || url === '/api/ready') return 'silent';
      return 'info';
    },
    serializers: {
      req(req: IncomingMessage) {
        return {
          id: (req as IncomingMessage & { id?: string }).id,
          method: req.method,
          url: req.url,
          remoteAddress: req.socket?.remoteAddress,
        };
      },
      res(res: ServerResponse) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  });
}
