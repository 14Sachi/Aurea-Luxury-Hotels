import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function getSslConfig(databaseUrl: string): { rejectUnauthorized: true } | false {
  try {
    const parsed = new URL(databaseUrl);
    const sslmode = parsed.searchParams.get('sslmode')?.toLowerCase();
    if (sslmode === 'disable') return false;
    const queryHost = parsed.searchParams.get('host')?.toLowerCase() ?? '';
    const hostname = parsed.hostname.toLowerCase();
    const isUnixSocket = queryHost.startsWith('/') || hostname.startsWith('/');
    const isLocal =
      isUnixSocket ||
      hostname === '' ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === 'db' ||
      hostname === 'postgres' ||
      hostname.endsWith('.local');
    return isLocal ? false : { rejectUnauthorized: true };
  } catch {
    return false;
  }
}

export function resolveDatabaseUrl(
  source: Record<string, string | undefined> = process.env,
): string | undefined {
  const raw = source['DATABASE_URL']?.trim();
  if (raw && /^postgres(?:ql)?:\/\//i.test(raw)) {
    return raw;
  }

  // Strictly only use runtime-injected dev socket parameters when not in production/strict mode.
  const isStrict = source['NODE_ENV'] === 'production' || source['STRICT_ENV'] === 'true';
  if (isStrict) return undefined;

  const user = source['SQL_USER']?.trim();
  const password = source['SQL_PASSWORD']?.trim();
  const dbName = source['SQL_DB_NAME']?.trim();
  const host = source['SQL_HOST']?.trim();
  if (!user || !password || !dbName || !host) return undefined;

  const encUser = encodeURIComponent(user);
  const encPass = encodeURIComponent(password);
  const encDb = encodeURIComponent(dbName);
  if (host.startsWith('/')) {
    return `postgresql://${encUser}:${encPass}@/${encDb}?host=${encodeURIComponent(host)}`;
  }
  return `postgresql://${encUser}:${encPass}@${host}/${encDb}`;
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const connectionString = resolveDatabaseUrl(process.env);
    global._postgresPool = new Pool({
      connectionString,
      ssl: connectionString ? getSslConfig(connectionString) : false,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err: Error) => {
      console.error('Unexpected error on idle PostgreSQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
