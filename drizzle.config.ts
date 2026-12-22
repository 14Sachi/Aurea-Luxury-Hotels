import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { getSslConfig } from './src/db/index.ts';

dotenv.config();

const connectionString = process.env['DATABASE_URL']?.trim() || 'postgresql://aurea:aurea@127.0.0.1:5432/aurea';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    url: connectionString,
    ssl: getSslConfig(connectionString),
  },
  verbose: true,
});
