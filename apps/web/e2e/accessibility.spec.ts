import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/** Every routable page; each gets its own axe scan against real rendering. */
const ROUTES = [
  '/',
  '/algorithms',
  '/auth/signin',
  '/chaos',
  '/complex',
  '/formulas',
  '/forum',
  '/fourier',
  '/game-theory',
  '/gpu-lab',
  '/graphs-full',
  '/learn',
  '/matrix',
  '/ml-algorithms',
  '/pde',
  '/plot',
  '/practice',
  '/problems',
  '/profile',
  '/settings',
  '/solver',
  '/stats',
  '/symbolic',
  '/templates',
  '/units',
  '/worksheet',
  '/worksheets',
] as const;

test.describe('Axe scan (WCAG 2.x A/AA, including colour contrast)', () => {
  for (const route of ROUTES) {
    test(`axe ${route}`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator('#main-content')).toBeVisible();

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();

      expect(results.violations).toEqual([]);
    });
  }
});

/** Feature pages whose headings and accents come from the theme tokens. */
const THEMED_ROUTES = [
  '/en',
  '/en/matrix',
  '/en/solver',
  '/en/forum',
  '/en/settings',
  '/en/plot',
] as const;

for (const theme of ['light', 'dark'] as const) {
  test.describe(`Axe scan in the ${theme} theme (colour contrast enforced)`, () => {
    test.beforeEach(async ({ page, context, baseURL }) => {
      if (!baseURL) throw new Error('playwright.config.ts must set use.baseURL');
      // The theme preference lives in the `theme` cookie: the server reads it for the first
      // paint and the inline init script reads it before falling back to the OS scheme, so
      // the cookie and the emulated scheme agree on the theme under test.
      await context.addCookies([{ name: 'theme', value: theme, url: baseURL }]);
      await page.emulateMedia({ colorScheme: theme });
    });

    for (const route of THEMED_ROUTES) {
      test(`axe ${route} (${theme})`, async ({ page }) => {
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('#main-content')).toBeVisible();

        // options() replaces the run options, so it comes before withTags().
        const results = await new AxeBuilder({ page })
          .options({ rules: { 'color-contrast': { enabled: true } } })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();

        const ran = [...results.passes, ...results.violations, ...results.incomplete];
        expect(ran.map((r) => r.id)).toContain('color-contrast');
        expect(results.violations).toEqual([]);
      });
    }
  });
}

test.describe('Accessibility', () => {
  test('calculator page has proper ARIA landmarks', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Navigation landmark
    const nav = page.locator('[role="navigation"], nav');
    await expect(nav.first()).toBeVisible({ timeout: 10000 });

    // Main content landmark
    const main = page.locator('[role="main"], main');
    await expect(main.first()).toBeVisible({ timeout: 10000 });

    // Heading hierarchy: h1 should exist
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1.first()).toBeVisible({ timeout: 10000 });
  });

  test('matrix page has proper heading hierarchy', async ({ page }) => {
    await page.goto('/matrix');
    await page.waitForLoadState('domcontentloaded');

    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1.first()).toBeVisible({ timeout: 10000 });

    // Should have h2 for subsections
    const h2 = page.getByRole('heading', { level: 2 });
    const h2Count = await h2.count();
    expect(h2Count).toBeGreaterThanOrEqual(1);
  });

  test('forum page has proper heading hierarchy', async ({ page }) => {
    await page.goto('/forum');
    await page.waitForLoadState('domcontentloaded');

    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1.first()).toBeVisible({ timeout: 10000 });
  });

  test('plot page has proper heading hierarchy', async ({ page }) => {
    await page.goto('/plot');
    await page.waitForLoadState('domcontentloaded');

    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1.first()).toBeVisible({ timeout: 10000 });
  });

  test('focus is visible when tabbing through interactive elements', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Tab to first focusable element
    await page.keyboard.press('Tab');
    const focused = page.locator(':focus');
    await expect(focused).toBeVisible({ timeout: 5000 });
  });

  test('buttons have accessible names', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    for (const button of await page.getByRole('button').all()) {
      if (await button.isVisible()) {
        await expect(button).toHaveAccessibleName(/.+/);
      }
    }
  });

  test('PDE page has labeled form controls', async ({ page }) => {
    await page.goto('/pde');
    await page.waitForLoadState('domcontentloaded');

    // Sliders should have associated labels
    const labels = page.locator('label[for]');
    const count = await labels.count();
    expect(count).toBeGreaterThanOrEqual(1);
  });

  test('game theory page has proper table semantics', async ({ page }) => {
    await page.goto('/game-theory');
    await page.waitForLoadState('domcontentloaded');

    // The payoff matrix uses role="table" for accessibility
    const table = page.locator('[role="table"]');
    await expect(table.first()).toBeVisible({ timeout: 10000 });
  });

  test('settings page theme controls are keyboard accessible', async ({ page }) => {
    await page.goto('/settings');
    await page.waitForLoadState('domcontentloaded');

    // Tab to interactive elements
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');

    const focused = page.locator(':focus');
    await expect(focused).toBeVisible({ timeout: 5000 });
  });

  test('key pages have no duplicate h1 elements', async ({ page }) => {
    const pages = ['/', '/plot', '/matrix', '/forum', '/stats'];

    for (const path of pages) {
      await page.goto(path);
      await page.waitForLoadState('domcontentloaded');

      const h1Count = await page.getByRole('heading', { level: 1 }).count();
      expect(h1Count).toBeLessThanOrEqual(1);
    }
  });
});
