import type { Page } from '@playwright/test';
import { isProtectedPath, PROTECTED_ROUTES } from '@/lib/auth/protected-routes';
import { type Locale, routing } from '../i18n/routing';
import { NAV_ROUTES } from '../lib/nav/routes';
import { DB_TAG } from './database';
import { localeMessage } from './messages';
import { expect, test } from './test';

/**
 * Smoke gate: every destination of the navigation registry renders without
 * falling into the `[locale]` error boundary (`app/[locale]/error.tsx`, marked
 * `data-testid="locale-error-boundary"` and headed by `error.title`), keeps the `<main>` landmark of the locale layout, and fires no
 * uncaught page error. The home page is checked in every locale, the other
 * routes in English. A root-layout failure renders `app/global-error.tsx`, which
 * has no `<main>`, so the landmark check covers it too.
 *
 * The protected routes (`PROTECTED_ROUTES` in lib/auth/protected-routes.ts,
 * enforced by `proxy.ts`) must instead redirect a signed-out visitor to sign-in
 * with a callback to the page.
 */

/** Registry routes that render from the database and, by design (problems/page.tsx), show the error boundary without one; they run only with E2E_DATABASE=1. */
const DATABASE_ROUTES: ReadonlySet<string> = new Set(['/problems']);

/** Opens `path` and returns the uncaught errors the page threw while loading. */
async function load(page: Page, path: string): Promise<Error[]> {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.goto(path, { waitUntil: 'load' });
  return errors;
}

async function expectRendered(page: Page, locale: Locale, errors: readonly Error[]) {
  await expect(page.getByRole('main')).toBeVisible();
  // A server failure under a Suspense boundary streams the fallback with a `<!--$!-->` marker; error.tsx replaces it only after hydration. Wait until React has resolved every streamed boundary ($? pending, $~ queued, $! client-render; react-dom removes the marker when it renders the boundary).
  await page.waitForFunction(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node.nodeValue === '$!' || node.nodeValue === '$?' || node.nodeValue === '$~')
        return false;
    }
    return true;
  });
  // A bare count on purpose: each case starts with page.goto, so no hidden route exists.
  await expect(page.getByTestId('locale-error-boundary')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: localeMessage(locale, 'error.title'), exact: true }),
  ).toHaveCount(0);
  expect(errors.map((error) => error.message)).toEqual([]);
}

/** `/` and `/en/x` style paths: the locale prefix followed by the registry href. */
function localized(locale: Locale, href: string): string {
  return href === '/' ? `/${locale}` : `/${locale}${href}`;
}

test.describe('Smoke: protected routes (en, signed out)', () => {
  for (const route of PROTECTED_ROUTES) {
    const path = localized('en', route);
    test(`${path} redirects a signed-out visitor to sign-in`, async ({ page }) => {
      const errors = await load(page, path);
      await expect(page).toHaveURL(
        new RegExp(`/en/auth/signin\\?callbackUrl=${encodeURIComponent(path)}$`),
      );
      await expectRendered(page, 'en', errors);
    });
  }
});

test.describe('Smoke: navigation registry routes (en)', () => {
  for (const route of NAV_ROUTES) {
    // Protected destinations run in the signed-out redirect suite above.
    if (isProtectedPath(route.href)) continue;
    const path = localized('en', route.href);

    test(`${path} renders without the error boundary`, {
      tag: DATABASE_ROUTES.has(route.href) ? [DB_TAG] : [],
    }, async ({ page }) => {
      const errors = await load(page, path);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expectRendered(page, 'en', errors);
    });
  }
});

test.describe('Smoke: home page in every locale', () => {
  for (const locale of routing.locales) {
    const path = localized(locale, '/');
    test(`${path} renders without the error boundary`, async ({ page }) => {
      const errors = await load(page, path);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expectRendered(page, locale, errors);
    });
  }
});
