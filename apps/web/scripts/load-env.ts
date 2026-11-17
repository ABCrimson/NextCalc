/**
 * Side-effect module: loads apps/web/.env.local into process.env.
 * Import it first so later imports see DATABASE_URL.
 */

import { loadEnvFile } from 'node:process';

try {
  loadEnvFile(new URL('../.env.local', import.meta.url));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw error;
  }
}
