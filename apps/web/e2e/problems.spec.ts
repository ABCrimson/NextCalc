import { expect, test } from '@playwright/test';
import { DB_TAG } from './database';
import { message } from './messages';

// The page server-renders the problem library from the database; without one the
// route renders the error boundary, so every test here needs it.
test.describe('Problems Page', { tag: DB_TAG }, () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/problems');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: message('problems.title') }),
    ).toBeVisible();
  });

  test('library statistics list is displayed', async ({ page }) => {
    const stats = page.getByRole('list', { name: message('problems.stats.label') });
    await expect(stats.getByRole('listitem')).toHaveCount(3);
  });

  test('problem cards are listed and each names its difficulty', async ({ page }) => {
    const cards = page.getByRole('article');
    await expect(cards.first()).toBeVisible();
    for (const card of await cards.all()) {
      await expect(card).toHaveAccessibleName(
        / - (?:beginner|intermediate|advanced|expert|master) difficulty$/,
      );
    }
  });

  test('search box and topic and difficulty filters are present', async ({ page }) => {
    const browser = page.getByRole('region', { name: 'Problem browser', exact: true });
    await expect(browser.getByRole('searchbox', { name: 'Search problems' })).toBeVisible();
    await expect(
      browser.getByRole('combobox', { name: 'Filter by topic', exact: true }),
    ).toBeVisible();
    await expect(
      browser.getByRole('combobox', { name: 'Filter by difficulty', exact: true }),
    ).toBeVisible();
  });

  test('click first problem card -> URL is /en/problems/<slug> and the h1 equals the card title', async ({
    page,
  }) => {
    const card = page.getByRole('article').first();
    await expect(card).toBeVisible({ timeout: 10000 });
    const title = (await card.locator('[data-slot="card-title"]').textContent())?.trim() ?? '';
    expect(title).not.toBe('');
    await card.click();

    // Cards link by the database slug (lowercase words and hyphens), never the row id
    await expect(page).toHaveURL(/\/en\/problems\/[a-z0-9]+(?:-[a-z0-9]+)*$/, { timeout: 10000 });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title, { timeout: 10000 });
  });
});
