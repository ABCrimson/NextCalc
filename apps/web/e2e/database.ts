/**
 * Shared facts of the database-backed Playwright flows. Tests that need data a
 * reachable database serves (forum posts, the problem library) and the signed-in
 * flows (whose setup writes the e2e user row) carry {@link DB_TAG} or run in the
 * signed-in projects; `playwright.config.ts` leaves them out unless
 * `E2E_DATABASE` says a seeded test database is available.
 */

/** Tag of the tests that need a reachable, seeded test database. */
export const DB_TAG = '@db';

/**
 * `E2E_DATABASE=1` declares that the server under test and this shell share a
 * reachable test database (`DATABASE_URL`) holding at least one forum post and
 * one published problem.
 */
export const hasTestDatabase = process.env['E2E_DATABASE'] === '1';
