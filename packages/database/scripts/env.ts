/**
 * The one env loader for every database script and for prisma.config.ts.
 *
 * `process.loadEnvFile` (Node built-in) never overrides a key that is already
 * in `process.env`, and a file loaded later never overrides a key an earlier
 * file set. Calling it per file in {@link DATABASE_ENV_FILES} order therefore
 * gives this precedence: the shell, then `apps/web/.env.local`, then the root
 * `.env`, then `packages/database/.env`. This matches dotenv's
 * `config({ path: [...] })` except for two differences: a missing file throws
 * ENOENT (the loop skips exactly that error and rethrows the rest), and Node's
 * parser rejects the `KEY: value` form that dotenv accepts, so env files use `KEY=value`.
 *
 * Statements that run before this call do not see the loaded values: ESM hoists
 * static imports, so a module that needs DATABASE_URL at import time (the
 * `@nextcalc/database` client) is imported dynamically after `loadDatabaseEnv()`.
 */

import path from 'node:path';

const repoRoot = path.join(import.meta.dirname, '..', '..', '..');

/** Env files in precedence order: the first file that defines a variable wins. */
export const DATABASE_ENV_FILES: readonly string[] = [
  path.join(repoRoot, 'apps', 'web', '.env.local'),
  path.join(repoRoot, '.env'),
  path.join(repoRoot, 'packages', 'database', '.env'),
];

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/**
 * Loads each file into `process.env`, in order, without overriding a variable
 * that is already set. A file that does not exist is skipped; any other error
 * (a directory, no read permission) propagates.
 */
export function loadDatabaseEnv(files: readonly string[] = DATABASE_ENV_FILES): void {
  for (const file of files) {
    try {
      process.loadEnvFile(file);
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
  }
}
