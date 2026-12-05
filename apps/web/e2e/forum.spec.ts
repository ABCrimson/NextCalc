import type { Page } from '@playwright/test';
import { DB_TAG } from './database';
import { en } from './nav-locators';
import { expect, test } from './test';

const postLinks = (page: Page) =>
  page.locator('a[href^="/en/forum/"]:not([href$="/new"]):not([href*="/user/"])');

test.describe('Forum Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/forum');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with Community heading', async ({ page }) => {
    await expect(page.getByRole('heading', { name: en.forum.title, level: 1 })).toBeVisible({
      timeout: 10000,
    });
  });

  test('search input is present', async ({ page }) => {
    await expect(page.getByPlaceholder(/search discussions/i)).toBeVisible({ timeout: 10000 });
  });

  test('sort tabs (Hot/New/Top) are present and clickable', async ({ page }) => {
    const hotButton = page.getByRole('button', { name: en.forum.sort.hot, exact: true });
    const newButton = page.getByRole('button', { name: en.forum.sort.new, exact: true });
    const topButton = page.getByRole('button', { name: en.forum.sort.top, exact: true });

    await expect(hotButton).toBeVisible({ timeout: 10000 });
    await expect(newButton).toBeVisible();
    await expect(topButton).toBeVisible();

    // Click the "New" sort tab
    await newButton.click();
    await expect(newButton).toHaveAttribute('aria-pressed', 'true');
    await expect(hotButton).toHaveAttribute('aria-pressed', 'false');
  });

  test('New Post button is visible', async ({ page }) => {
    await expect(page.getByRole('button', { name: /new post/i })).toBeVisible({ timeout: 10000 });
  });

  test('post cards are displayed', { tag: DB_TAG }, async ({ page }) => {
    // The list is served from the database through the GraphQL API.
    await expect(postLinks(page).first()).toBeVisible({ timeout: 10000 });
  });

  test('stats badges show discussion count', async ({ page }) => {
    await expect(page.getByText(/discussions/i).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/contributors/i).first()).toBeVisible();
  });

  test('popular topics sidebar is visible', async ({ page }) => {
    await expect(page.getByText(/popular topics/i)).toBeVisible({ timeout: 10000 });
  });

  test('community guidelines card is visible', async ({ page }) => {
    await expect(page.getByText(/community guidelines/i)).toBeVisible({ timeout: 10000 });
  });

  test('search filters posts', { tag: DB_TAG }, async ({ page }) => {
    // Filtering needs at least one post from the database to start from.
    await expect(postLinks(page).first()).toBeVisible({ timeout: 10000 });
    await page.getByPlaceholder(/search discussions/i).fill('nonexistent-query-xyz123');
    await expect(page.getByText(en.forum.noDiscussions, { exact: true })).toBeVisible();
  });
});
