/**
 * Environment loading and host guard shared by the seed scripts.
 *
 * `@nextcalc/database` builds its Prisma client when the module is first
 * evaluated and falls back to a mock client when DATABASE_URL is unset. ESM
 * hoists static imports above any statement, so a script that calls
 * `dotenv.config()` and statically imports the client gets the mock. The seeds
 * therefore call `openSeedDatabase()`, which loads the env files first and only
 * then imports the client dynamically.
 */

import path from 'node:path';
import dotenv from 'dotenv';

const repoRoot = path.join(import.meta.dirname, '..', '..', '..');

/** Env files the seeds read, in the order prisma.config.ts reads them (first value wins per variable). */
export const SEED_ENV_FILES: readonly string[] = [
  path.join(repoRoot, 'apps', 'web', '.env.local'),
  path.join(repoRoot, '.env'),
  path.join(repoRoot, 'packages', 'database', '.env'),
];

/** CLI flag that lets a seed with `requireLocalHost` write to a non-local database. */
export const ALLOW_REMOTE_FLAG = '--allow-remote-database';

/**
 * True when the connection string points at this machine: `localhost`, a
 * `*.localhost` name, an IPv4 loopback address (127.0.0.0/8) or `::1`.
 * Anything unparseable or without a host counts as not local.
 */
export function isLocalDatabaseUrl(connectionString: string | undefined): boolean {
  if (!connectionString) return false;
  let hostname: string;
  try {
    hostname = new URL(connectionString).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    /^127(?:\.\d{1,3}){3}$/.test(hostname) ||
    hostname === '[::1]'
  );
}

export interface OpenSeedDatabaseOptions {
  /** Env files to load before the client is created. Defaults to {@link SEED_ENV_FILES}. */
  envFiles?: readonly string[];
  /** Refuse to return a client unless DATABASE_URL points at a local host. */
  requireLocalHost?: boolean;
}

/**
 * Loads the seed env files, checks the database host when asked to, and then
 * imports `@nextcalc/database`, so its client sees the loaded DATABASE_URL.
 * Throws before the import when DATABASE_URL is unset or the host check fails.
 */
export async function openSeedDatabase(
  options: OpenSeedDatabaseOptions = {},
): Promise<typeof import('@nextcalc/database')> {
  const { envFiles = SEED_ENV_FILES, requireLocalHost = false } = options;
  dotenv.config({ path: [...envFiles], quiet: true });

  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) {
    throw new Error(
      `DATABASE_URL is not set. Add it to one of: ${envFiles.join(', ')}, or export it in the shell.`,
    );
  }
  if (requireLocalHost && !isLocalDatabaseUrl(connectionString)) {
    throw new Error(
      `Refusing to seed: DATABASE_URL does not point at a local host. Pass ${ALLOW_REMOTE_FLAG} to seed a non-local database on purpose. The Neon client reaches no plain local Postgres, so seed a Neon development branch.`,
    );
  }

  return import('@nextcalc/database');
}
