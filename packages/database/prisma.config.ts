/**
 * Prisma 8 Configuration File
 *
 * Shared database package for the NextCalc Pro monorepo.
 * Loads credentials from apps/web/.env.local, the root .env or packages/database/.env
 * (see scripts/env.ts for the precedence).
 *
 * @see https://pris.ly/d/config-datasource
 */

import path from 'node:path';
import { defineConfig } from 'prisma/config';
import { loadDatabaseEnv } from './scripts/env';

// Load env from multiple locations (first match wins for each var)
loadDatabaseEnv();

// Prefer DIRECT_DATABASE_URL for CLI operations (bypasses PgBouncer).
// Fall back to DATABASE_URL for general use.
const url = process.env['DIRECT_DATABASE_URL'] || process.env['DATABASE_URL'];

// Allow prisma generate to run without a real database URL (e.g. in CI).
// Only actual database operations (migrate, push) need a real connection string.
const datasourceUrl = url || 'postgresql://placeholder:placeholder@localhost:5432/placeholder';

export default defineConfig({
  schema: path.join(import.meta.dirname, 'prisma', 'schema.prisma'),
  migrations: {
    path: path.join(import.meta.dirname, 'prisma', 'migrations'),
  },
  datasource: {
    url: datasourceUrl,
  },
});
