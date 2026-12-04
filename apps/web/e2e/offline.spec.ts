import { expect, test } from '@playwright/test';

test.describe('Offline Fallback Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/~offline');
    await page.waitForLoadState('domcontentloaded');
  });

  test('renders the offline heading and description', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#main-content')).toContainText(/offline/i);
  });

  test('renders inside the layout landmark without a main of its own', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 10000 });
    // A bare count on purpose: <main> belongs to the frame, outside the Activity boundary.
    await expect(page.locator('main')).toHaveCount(1);
  });

  test('lists only pages held by Cache Storage', async ({ page }) => {
    // Cached links appear in a labelled nav; with an empty cache a message
    // replaces it. Either way the probe must settle and never show both.
    const cachedNav = page.getByRole('navigation', { name: /cached pages/i });
    const emptyMessage = page.locator('#main-content p.text-sm');

    await expect(cachedNav.or(emptyMessage).first()).toBeVisible({ timeout: 10000 });
    const navCount = await cachedNav.count();
    const messageCount = await emptyMessage.count();
    expect(navCount > 0 && messageCount > 0).toBe(false);
  });
});

test.describe('Service worker offline fallback', () => {
  // next.config.ts disables the service worker in development, and CI is where
  // playwright.config.ts serves the production build. Chromium is the engine
  // whose service worker honours context.setOffline in Playwright.
  test.skip(!process.env['CI'], 'The service worker only exists in the production build');
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');

  test('serves the precached localized offline page for a never-visited route', async ({
    page,
    context,
  }) => {
    await page.goto('/de');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    await context.setOffline(true);
    await page.goto('/de/plot-never-visited');

    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    // de: offline.title is "Du bist offline".
    await expect(page.getByRole('heading', { level: 1, name: /offline/i })).toBeVisible({
      timeout: 10000,
    });
  });
});
