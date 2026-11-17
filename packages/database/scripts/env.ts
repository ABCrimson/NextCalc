/**
 * The one env loader for every database script and for prisma.config.ts.
 *
 * Each file is read with `readFileSync` and parsed with `parseEnv` (Node's
 * built-in dotenv-compatible parser, `node:util`); a key already in `process.env`
 * (even an empty string) is never overridden, so a file loaded later never
 * overrides a key an earlier file set. Going through {@link DATABASE_ENV_FILES}
 * in order therefore gives this precedence: the shell, then `apps/web/.env.local`,
 * then the root `.env`, then `packages/database/.env`. A leading byte-order mark is
 * stripped before parsing, because `parseEnv` would keep it as part of the first key.
 * This matches dotenv's `config({ path: [...] })` except that `parseEnv` ignores a
 * `KEY: value` line (it neither loads nor rejects it), so env files use `KEY=value`; a
 * missing file is skipped (the loop skips exactly ENOENT and rethrows the rest).
 *
 * Statements that run before this call do not see the loaded values: ESM hoists
 * static imports, so a module that needs DATABASE_URL at import time (the
 * `@nextcalc/database` client) is imported dynamically after `loadDatabaseEnv()`.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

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
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      if (isMissingFile(error)) continue;
      throw error;
    }
    for (const [key, value] of Object.entries(parseEnv(text.replace(/^\uFEFF/, '')))) {
      if (!(key in process.env) && value !== undefined) process.env[key] = value;
    }
  }
}
