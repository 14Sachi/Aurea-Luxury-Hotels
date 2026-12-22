import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { getSslConfig } from './index.ts';

async function runMigrations(): Promise<void> {
  const connectionString = process.env['DATABASE_URL']?.trim();
  if (!connectionString) {
    throw new Error('Migration aborted: DATABASE_URL must be set.');
  }

  const pool = new Pool({
    connectionString,
    ssl: getSslConfig(connectionString),
    max: 1,
    connectionTimeoutMillis: 15000,
  });

  try {
    const db = drizzle(pool);
    const migrationsFolder = path.resolve(process.cwd(), 'drizzle');

    console.log(`Applying Drizzle migrations from ${migrationsFolder}...`);
    await migrate(db, { migrationsFolder });

    const extraSqlPath = path.resolve(
      process.cwd(),
      'database/migrations/0001_constraints_and_triggers.sql',
    );
    if (fs.existsSync(extraSqlPath)) {
      console.log(`Applying idempotent SQL constraints & triggers from ${extraSqlPath}...`);
      const extraSql = fs.readFileSync(extraSqlPath, 'utf8');
      await pool.query(extraSql);
    }

    console.log('Database migrations completed successfully.');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((err) => {
  console.error('Database migration failed:', err);
  process.exit(1);
});
