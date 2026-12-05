import { expect, test } from '@playwright/test';
import sitemap, { PRIVATE_ROUTES } from '../app/sitemap';
import { isProtectedPath } from '../lib/auth/protected-routes';
import {
  collectCspViolations,
  cspViolations,
  inlineScripts,
  isExecutable,
  scriptNonce,
} from './csp-probe';
import { en, toolsMenuItem } from './nav-locators';

/**
 * CSP gate (spec 7 "CSP" row; spec 10 item 3; K1's guard). Every document of the app is rendered
 * for its request, so each carries a `content-security-policy` whose `script-src` holds a fresh
 * nonce (proxy.ts), and every inline script of the served HTML whose text script-src governs must
 * carry that nonce. The JSON-LD data block is exempt by its type. No `securitypolicyviolation` event
 * may fire through a load or through one client navigation. It judges a production server: build
 * and run it as DEVELOPMENT.md's Browser Smoke Check shows (CI=1 and the dummy service
 * variables; CI=1 makes playwright.config.ts serve `next start`, as the smoke job in
 * .github/workflows/ci.yml does); the development server's policy allows 'unsafe-eval'
 * (proxy.ts), so every case fails against it.
 *
 * The paths are the sitemap's own in `en` and one more locale, `de`, so a route the sitemap gains
 * joins the gate without an edit, the pages it leaves out on purpose (sign-in and the offline page),
 * plus one URL of each route that the Cache Components build marks
 * partially prerendered (spec 10 item 6). No status is asserted: an unknown page answers 200 and
 * `/en/forum/1` renders the forum's error state without a database; both are documents with the
 * policy header.
 */

/** The locales the gate loads: the default one and `de`. */
const GATE_LOCALES: ReadonlySet<string> = new Set(['en', 'de']);

/** Every sitemap path whose first segment is a gate locale (50 routes in 2 locales at a363840). */
const SITEMAP_PATHS: readonly string[] = sitemap()
  .map((entry) => new URL(entry.url).pathname)
  .filter((path) => GATE_LOCALES.has(path.split('/')[1] ?? ''));

/**
 * The pages the sitemap leaves out on purpose (app/sitemap.ts `PRIVATE_ROUTES`), in each gate
 * locale. Signed out, a protected route redirects to the sign-in page, so only sign-in and the
 * offline page are loaded.
 */
const PRIVATE_PATHS: readonly string[] = [...GATE_LOCALES].flatMap((locale) =>
  PRIVATE_ROUTES.filter((route) => !isProtectedPath(route)).map((route) => `/${locale}${route}`),
);

/** One URL of each partially prerendered route of spec 10 item 6 (all `ƒ` before the flag). */
const PARTIAL_URLS = [
  '/en/no-such-page',
  '/en/forum/1',
  '/en/forum/user/nonexistent',
  '/en/problems/nonexistent',
  '/en/share/nonexistent-code',
] as const;

for (const path of [...SITEMAP_PATHS, ...PRIVATE_PATHS, ...PARTIAL_URLS]) {
  test(`${path}: policy nonce on every executable inline script, no violation`, async ({
    page,
  }) => {
    await collectCspViolations(page);
    const response = await page.goto(path);
    if (response === null) throw new Error(`${path}: page.goto returned no response`);
    // headerValue, not headers(): Playwright's headers() leaves out security-related headers.
    const policy = await response.headerValue('content-security-policy');
    expect(policy, `${path}: the content-security-policy header`).not.toBeNull();
    const nonce = scriptNonce(policy ?? '');
    expect(nonce, `${path}: a nonce in script-src`).not.toBeNull();
    expect(
      policy,
      `${path}: a production policy (next start; the dev policy allows 'unsafe-eval')`,
    ).not.toContain("'unsafe-eval'");
    // The offenders' first characters, so that a failure names each script without the nonce.
    const offenders = inlineScripts(await response.text())
      .filter((script) => isExecutable(script.type) && script.nonce !== nonce)
      .map((script) => script.head);
    expect(offenders).toEqual([]);
    await page.waitForLoadState('networkidle');
    expect(await cspViolations(page)).toEqual([]);
  });
}

test('no violation through one client navigation', async ({ page }) => {
  await collectCspViolations(page);
  await page.goto('/en/matrix');
  await expect(page.locator('#main-content')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => Reflect.set(window, '__cspNavigationMarker', 'kept'));
  await (await toolsMenuItem(page, en.nav.solver)).click();
  await page.waitForURL(/[/]en[/]solver$/);
  await page.waitForLoadState('networkidle');
  // The marker survives only a client navigation; a document load would drop it with the window.
  expect(await page.evaluate(() => Reflect.get(window, '__cspNavigationMarker'))).toBe('kept');
  expect(await cspViolations(page)).toEqual([]);
});
