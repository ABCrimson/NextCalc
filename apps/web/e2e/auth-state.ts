import path from 'node:path';

/**
 * Shared facts of the signed-in Playwright flows. `auth.setup.ts` writes the
 * storage state; the `chromium-auth` project in `playwright.config.ts` loads it
 * for every test tagged {@link AUTH_TAG}.
 */

/**
 * Storage state (session cookie) of the e2e user, git-ignored by `apps/web/.gitignore`.
 * Playwright loads this package's TypeScript as CommonJS (package.json has no
 * `"type": "module"`), so `__dirname` is defined and `import.meta` is not.
 */
export const AUTH_STORAGE_STATE = path.join(__dirname, '..', 'playwright', '.auth', 'user.json');

/** Tag of the tests that need the signed-in storage state. */
export const AUTH_TAG = '@auth';

/** The dedicated e2e account; the `.test` TLD is reserved and never delivers mail. */
export const E2E_USER = { email: 'e2e-user@nextcalc.test', name: 'E2E User' } as const;

/**
 * Auth.js session cookie on plain-http localhost; secure origins prefix it with
 * `__Secure-`. The cookie name is also the salt of the session JWT.
 */
export const SESSION_COOKIE = 'authjs.session-token';

/**
 * The signed-in flows need the same `DATABASE_URL` (a Neon dev branch: the app
 * uses the PrismaNeon adapter) and `AUTH_SECRET` as the dev server, exported in
 * the shell that runs Playwright.
 */
export const hasAuthEnv = Boolean(process.env['DATABASE_URL'] && process.env['AUTH_SECRET']);

export const AUTH_ENV_SKIP_REASON = 'needs a database and AUTH_SECRET';
