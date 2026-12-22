import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEnv } from '../env.ts';
import { getSslConfig } from '../../src/db/index.ts';

test('strict/production mode throws when required variables are missing', () => {
  assert.throws(() => {
    validateEnv({ NODE_ENV: 'production' });
  }, /missing required environment variables/i);
});

test('rejects wildcard CORS origin', () => {
  assert.throws(() => {
    validateEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-very-strong-secret-key-at-least-16-chars',
      FRONTEND_ORIGIN: '*',
      DATABASE_URL: 'postgresql://aurea:secret@db.example.com:5432/aurea',
    });
  }, /wildcard/i);
});

test('normalizes valid production env config', () => {
  const env = validateEnv({
    NODE_ENV: 'production',
    JWT_SECRET: 'a-very-strong-secret-key-at-least-16-chars',
    FRONTEND_ORIGIN: 'https://aurea.example.com/',
    DATABASE_URL: 'postgresql://aurea:secret@db.example.com:5432/aurea',
    ADMIN_EMAILS: 'Admin@Aurea.example.com ',
  });
  assert.deepEqual(env.allowedOrigins, ['https://aurea.example.com']);
  assert.equal(env.adminEmails.has('admin@aurea.example.com'), true);
  assert.equal(env.databaseUrl, 'postgresql://aurea:secret@db.example.com:5432/aurea');
});

test('non-strict mode safely ignores invalid placeholder env values', () => {
  const env = validateEnv({
    NODE_ENV: 'development',
    JWT_SECRET: 'short',
    ACCESS_TOKEN_TTL: '"token"',
    REFRESH_TOKEN_DAYS: 'days',
    FRONTEND_ORIGIN: 'frontend',
    STRIPE_SECRET_KEY: 'stripe_placeholder',
    STRIPE_WEBHOOK_SECRET: 'webhook_placeholder',
    VITE_STRIPE_PUBLISHABLE_KEY: 'vite_placeholder',
    ADMIN_EMAILS: 'not-an-email',
  });
  assert.equal(env.accessTokenTtl, '15m');
  assert.equal(env.refreshTokenDays, 7);
  assert.equal(env.jwtSecret.length >= 32, true);
  assert.equal(env.allowedOrigins.includes('frontend'), false);
  assert.equal(env.allowedOrigins.includes('http://localhost:3000'), true);
  assert.equal(env.stripeSecretKey, null);
  assert.equal(env.stripeWebhookSecret, null);
  assert.equal(env.stripePublishableKey, null);
  assert.equal(env.adminEmails.has('not-an-email'), false);
});

test('enables verified SSL for non-local hosts and disables only for local hosts', () => {
  assert.equal(getSslConfig('postgresql://aurea:pw@localhost:5432/aurea'), false);
  assert.equal(getSslConfig('postgresql://aurea:pw@127.0.0.1:5432/aurea'), false);
  assert.equal(getSslConfig('postgresql://aurea:pw@db:5432/aurea'), false);
  assert.equal(getSslConfig('postgresql://aurea:pw@/aurea?host=/var/run/postgresql'), false);
  assert.deepEqual(getSslConfig('postgresql://aurea:pw@aws-0.pooler.supabase.com:5432/postgres'), {
    rejectUnauthorized: true,
  });
  assert.deepEqual(getSslConfig('postgresql://aurea:pw@ep-cool.neon.tech/neondb'), {
    rejectUnauthorized: true,
  });
});

test('DEMO_LOGIN_ENABLED defaults to false and normalizes custom guest email', () => {
  const defaultEnv = validateEnv({ NODE_ENV: 'development' });
  assert.equal(defaultEnv.demoLoginEnabled, false);
  assert.equal(defaultEnv.demoGuestEmail, 'demo@aurea.local');

  const enabledEnv = validateEnv({
    NODE_ENV: 'development',
    DEMO_LOGIN_ENABLED: 'true',
    DEMO_GUEST_EMAIL: ' Preview-Guest@Aurea.Example ',
  });
  assert.equal(enabledEnv.demoLoginEnabled, true);
  assert.equal(enabledEnv.demoGuestEmail, 'preview-guest@aurea.example');
});

test('ignores non-URL DATABASE_URL placeholder in dev and rejects it in production', async () => {
  const { resolveDatabaseUrl } = await import('../../src/db/index.ts');

  const devEnv = validateEnv({ NODE_ENV: 'development', DATABASE_URL: 'base' });
  assert.equal(devEnv.databaseUrl, null);

  assert.throws(() => {
    validateEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-very-strong-secret-key-at-least-16-chars',
      FRONTEND_ORIGIN: 'https://aurea.example.com',
      DATABASE_URL: 'base',
    });
  }, /DATABASE_URL/);

  assert.equal(
    resolveDatabaseUrl({
      NODE_ENV: 'development',
      DATABASE_URL: 'base',
      SQL_USER: 'app',
      SQL_PASSWORD: 'p@ss:word',
      SQL_DB_NAME: 'aurea',
      SQL_HOST: '/cloudsql/proj:reg:inst',
    }),
    'postgresql://app:p%40ss%3Aword@/aurea?host=%2Fcloudsql%2Fproj%3Areg%3Ainst',
  );
  assert.equal(
    resolveDatabaseUrl({
      NODE_ENV: 'production',
      DATABASE_URL: 'base',
      SQL_USER: 'app',
      SQL_PASSWORD: 'secret',
      SQL_DB_NAME: 'aurea',
      SQL_HOST: '/cloudsql/proj:reg:inst',
    }),
    undefined,
  );
  assert.equal(
    resolveDatabaseUrl({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://real:pw@db.example.com:5432/aurea',
    }),
    'postgresql://real:pw@db.example.com:5432/aurea',
  );
});
