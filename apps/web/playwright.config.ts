import { defineConfig, devices, type Project } from '@playwright/test';
import { AUTH_STORAGE_STATE, AUTH_TAG } from './e2e/auth-state';
import { DB_TAG, hasTestDatabase } from './e2e/database';

/**
 * Playwright E2E configuration for NextCalc Pro.
 *
 * CI exercises the production build (`pnpm build` must have run); locally the
 * dev server is reused or started. The `dev` script already pins the port.
 *
 * Environment:
 * - `E2E_DATABASE=1` declares a reachable, seeded test database shared by the
 *   server under test and this shell (`DATABASE_URL`, plus `AUTH_SECRET` for the
 *   signed-in flows). Only then do the tests tagged `@db` run and the `setup` and
 *   `chromium-auth` projects exist. Without it a signed-out run leaves exactly
 *   those out, so it is green with no database and skips nothing else.
 * - `CI` selects the production server, retries, two workers and the GitHub reporter.
 */

const isCI = Boolean(process.env['CI']);
const AUTH_GREP = new RegExp(AUTH_TAG);
const DB_GREP = new RegExp(DB_TAG);
/** Signed-out projects leave out the signed-in tests, and the database tests when there is no database. */
const SIGNED_OUT_GREP_INVERT = hasTestDatabase ? [AUTH_GREP] : [AUTH_GREP, DB_GREP];
const PORT = 3005;
const BASE_URL = `http://localhost:${PORT}`;

/**
 * The signed-in projects: `setup` writes the e2e user row and its session
 * cookie, so both need the database.
 */
const signedInProjects: Project[] = [
  {
    name: 'setup',
    testMatch: /auth\.setup\.ts$/,
  },
  {
    name: 'chromium-auth',
    use: { ...devices['Desktop Chrome'], storageState: AUTH_STORAGE_STATE },
    dependencies: ['setup'],
    testMatch: /(worksheet|forum-new|share|settings|accessibility|foundation)\.spec\.ts$/,
    grep: AUTH_GREP,
  },
];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  ...(isCI ? { workers: 2 } : {}),
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'html',
  // A run that hangs (a worker that never exits after its last case held a local run for 30 minutes) fails
  // with "Timed out waiting" instead of holding the gate. Locally the whole chromium suite takes about 150 s
  // and the three-engine Line run about 25 s, so 15 minutes is several times the longest run. CI runs two
  // workers with retries, so it is slower; 45 minutes ends the nightly's run inside its 60-minute job, so
  // the report is still uploaded (the 30-minute jobs are bounded by their own timeout-minutes first).
  globalTimeout: isCI ? 45 * 60_000 : 15 * 60_000,

  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  // Tests tagged @auth run only in `chromium-auth`, signed in through the
  // storage state that the `setup` project writes; every other project runs
  // signed out and leaves them out.
  projects: [
    ...(hasTestDatabase ? signedInProjects : []),
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /mobile\.spec/,
      grepInvert: SIGNED_OUT_GREP_INVERT,
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      testIgnore: /mobile\.spec/,
      grepInvert: SIGNED_OUT_GREP_INVERT,
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
      testIgnore: /mobile\.spec/,
      grepInvert: SIGNED_OUT_GREP_INVERT,
    },
    // Mobile coverage lives in mobile.spec.ts, which relies on the device
    // viewport these two projects provide.
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
      testMatch: /mobile\.spec/,
      grepInvert: SIGNED_OUT_GREP_INVERT,
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
      testMatch: /mobile\.spec/,
      grepInvert: SIGNED_OUT_GREP_INVERT,
    },
  ],

  webServer: {
    command: isCI ? `pnpm start --port ${PORT}` : 'pnpm dev',
    url: BASE_URL,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
