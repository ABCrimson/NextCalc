import { expect, test } from '@playwright/test';

/**
 * The root layout sets the title template '%s | NextCalc Pro', so a page that
 * also writes the brand into its own title renders it twice.
 */
const ROUTES = [
  '/en',
  '/en/learn',
  '/en/formulas',
  '/en/algorithms',
  '/en/algorithms/astar',
  '/en/units',
  '/en/stats',
  '/en/forum',
  '/en/problems',
] as const;

test.describe('Document titles', () => {
  for (const route of ROUTES) {
    test(`${route} names the brand at most once`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState('domcontentloaded');
      const title = await page.title();
      expect(title.split('NextCalc Pro').length - 1, `title was "${title}"`).toBeLessThanOrEqual(1);
    });
  }
});
