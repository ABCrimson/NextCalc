import { expect, test } from '@playwright/test';
import { DB_TAG } from './database';

test.describe('Forum Detail Page', () => {
  test('navigating from forum list to a post detail page', { tag: DB_TAG }, async ({ page }) => {
    await page.goto('/forum');
    await page.waitForLoadState('domcontentloaded');

    // Post links carry the locale prefix; /forum/new and /forum/user/* are not posts.
    const firstPostLink = page
      .locator('a[href^="/en/forum/"]:not([href$="/new"]):not([href*="/user/"])')
      .first();
    await expect(firstPostLink).toBeVisible({ timeout: 10000 });

    // Click the first post link
    await firstPostLink.click();

    // The URL should now contain /en/forum/ followed by an id
    await expect(page).toHaveURL(/\/en\/forum\/.+/, { timeout: 10000 });
  });

  test('forum detail page loads directly', async ({ page }) => {
    // Navigate to a mock post detail page
    // This may show a "not found" or the post content depending on data availability
    await page.goto('/forum/1');
    await page.waitForLoadState('domcontentloaded');

    // The page should load without crashing - verify the main content area exists
    await expect(page.locator('#main-content')).toBeVisible({ timeout: 10000 });
  });
});
