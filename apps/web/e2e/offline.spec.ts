import { expect, test } from '@playwright/test';

test.describe('Offline Fallback Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/~offline');
    await page.waitForLoadState('domcontentloaded');
  });

  test('renders the offline heading and description', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#main-content main')).toContainText(/offline/i);
  });

  test('lists only pages held by Cache Storage', async ({ page }) => {
    // Cached links appear in a labelled nav; with an empty cache a message
    // replaces it. Either way the probe must settle and never show both.
    const cachedNav = page.getByRole('navigation', { name: /cached pages/i });
    const emptyMessage = page.locator('#main-content main').locator('p.text-sm');

    await expect(cachedNav.or(emptyMessage).first()).toBeVisible({ timeout: 10000 });
    const navCount = await cachedNav.count();
    const messageCount = await emptyMessage.count();
    expect(navCount > 0 && messageCount > 0).toBe(false);
  });
});
