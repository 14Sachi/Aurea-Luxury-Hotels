import crypto from 'node:crypto';

export interface AppEnv {
  nodeEnv: string;
  isProduction: boolean;
  strictMode: boolean;
  port: number;
  databaseUrl: string | null;
  jwtSecret: string;
  accessTokenTtl: string;
  refreshTokenDays: number;
  allowedOrigins: string[];
  adminEmails: Set<string>;
  stripeSecretKey: string | null;
  stripeWebhookSecret: string | null;
  stripePublishableKey: string | null;
  demoLoginEnabled: boolean;
  demoGuestEmail: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error' | 'silent';
  sentryDsn: string | null;
}

const DEFAULT_DEV_ORIGIN = 'http://localhost:3000';
const VALID_TTL_RE = /^\d+[smhd]?$/;

function stripMatchingQuotes(value: string | undefined): string {
  const trimmed = (value ?? '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isHttpOrigin(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isPostgresUrl(value: string): boolean {
  return /^postgres(?:ql)?:\/\//i.test(value);
}

export function validateEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const nodeEnv = stripMatchingQuotes(source['NODE_ENV']) || 'development';
  const isProduction = nodeEnv === 'production';
  const strictMode = isProduction || source['STRICT_ENV'] === 'true';

  const missing: string[] = [];

  const rawJwtSecret = stripMatchingQuotes(source['JWT_SECRET']);
  const rawFrontendOrigin = stripMatchingQuotes(source['FRONTEND_ORIGIN']);
  const rawDatabaseUrl = stripMatchingQuotes(source['DATABASE_URL']);
  const validDatabaseUrl = isPostgresUrl(rawDatabaseUrl) ? rawDatabaseUrl : '';

  if (strictMode) {
    if (!rawJwtSecret || rawJwtSecret.length < 16) missing.push('JWT_SECRET');
    if (!rawFrontendOrigin) missing.push('FRONTEND_ORIGIN');
    if (!validDatabaseUrl) missing.push('DATABASE_URL');
  }

  if (missing.length > 0) {
    throw new Error(`Startup aborted: missing required environment variables: ${missing.join(', ')}`);
  }

  if (rawFrontendOrigin === '*') {
    throw new Error('Startup aborted: FRONTEND_ORIGIN must not be wildcard "*".');
  }

  const originCandidates = [
    ...(rawFrontendOrigin ? rawFrontendOrigin.split(',') : []),
    ...(!isProduction ? [DEFAULT_DEV_ORIGIN, 'http://127.0.0.1:3000'] : []),
  ]
    .map((o) => stripMatchingQuotes(o).replace(/\/+$/, ''))
    .filter((o) => o.length > 0 && o !== '*' && isHttpOrigin(o));

  const allowedOrigins = Array.from(new Set(originCandidates));
  if (allowedOrigins.length === 0) {
    throw new Error('Startup aborted: at least one explicit allowed origin must be configured.');
  }

  const jwtSecret =
    rawJwtSecret.length >= 16
      ? rawJwtSecret
      : crypto.randomBytes(32).toString('hex');

  const rawTtl = stripMatchingQuotes(source['ACCESS_TOKEN_TTL']);
  if (strictMode && rawTtl && !VALID_TTL_RE.test(rawTtl)) {
    throw new Error('Startup aborted: ACCESS_TOKEN_TTL must match a valid timespan (e.g. "15m").');
  }
  const accessTokenTtl = VALID_TTL_RE.test(rawTtl) ? rawTtl : '15m';

  const portNum = Number.parseInt(stripMatchingQuotes(source['PORT']) || '3000', 10);
  const refreshDays = Number.parseInt(stripMatchingQuotes(source['REFRESH_TOKEN_DAYS']) || '7', 10);

  const adminEmails = new Set(
    (source['ADMIN_EMAILS'] ?? '')
      .split(',')
      .map((e) => stripMatchingQuotes(e).toLowerCase())
      .filter((e) => e.includes('@')),
  );

  const rawStripeSecret = stripMatchingQuotes(source['STRIPE_SECRET_KEY']);
  const rawStripeWebhook = stripMatchingQuotes(source['STRIPE_WEBHOOK_SECRET']);
  const rawStripePk = stripMatchingQuotes(source['VITE_STRIPE_PUBLISHABLE_KEY']);
  const demoLoginEnabled = stripMatchingQuotes(source['DEMO_LOGIN_ENABLED']).toLowerCase() === 'true';
  const rawDemoEmail = stripMatchingQuotes(source['DEMO_GUEST_EMAIL']).toLowerCase();
  const demoGuestEmail = rawDemoEmail.includes('@') ? rawDemoEmail : 'demo@aurea.local';

  const rawLogLevel = stripMatchingQuotes(source['LOG_LEVEL']).toLowerCase();
  const allowedLevels = new Set(['debug', 'info', 'warn', 'error', 'silent']);
  const logLevel = (allowedLevels.has(rawLogLevel) ? rawLogLevel : 'info') as AppEnv['logLevel'];

  const rawSentryDsn = stripMatchingQuotes(source['SENTRY_DSN']);
  let sentryDsn: string | null = null;
  if (rawSentryDsn) {
    try {
      const parsed = new URL(rawSentryDsn);
      if (parsed.protocol === 'https:') {
        sentryDsn = rawSentryDsn;
      }
    } catch {
      sentryDsn = null;
    }
  }

  return {
    nodeEnv,
    isProduction,
    strictMode,
    port: Number.isFinite(portNum) && portNum > 0 ? portNum : 3000,
    databaseUrl: validDatabaseUrl || null,
    jwtSecret,
    accessTokenTtl,
    refreshTokenDays: Number.isFinite(refreshDays) && refreshDays > 0 ? refreshDays : 7,
    allowedOrigins,
    adminEmails,
    stripeSecretKey:
      rawStripeSecret.startsWith('sk_test_') || rawStripeSecret.startsWith('sk_live_')
        ? rawStripeSecret
        : null,
    stripeWebhookSecret: rawStripeWebhook.startsWith('whsec_') ? rawStripeWebhook : null,
    stripePublishableKey:
      rawStripePk.startsWith('pk_test_') || rawStripePk.startsWith('pk_live_')
        ? rawStripePk
        : null,
    demoLoginEnabled,
    demoGuestEmail,
    logLevel,
    sentryDsn,
  };
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = validateEnv(process.env);
  }
  return cachedEnv;
}
