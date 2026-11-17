import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env['CI']);
const PORT = 3005;
const BASE_URL = `http://localhost:${PORT}`;

/**
 * Playwright E2E configuration for NextCalc Pro.
 *
 * CI exercises the production build (`pnpm build` must have run); locally the
 * dev server is reused or started. The `dev` script already pins the port.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  ...(isCI ? { workers: 2 } : {}),
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'html',

  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /mobile\.spec/,
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      testIgnore: /mobile\.spec/,
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
      testIgnore: /mobile\.spec/,
    },
    // Mobile coverage lives in mobile.spec.ts, which relies on the device
    // viewport these two projects provide.
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
      testMatch: /mobile\.spec/,
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
      testMatch: /mobile\.spec/,
    },
  ],

  webServer: {
    command: isCI ? `pnpm start --port ${PORT}` : 'pnpm dev',
    url: BASE_URL,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
