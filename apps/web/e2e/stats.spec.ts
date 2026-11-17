import { expect, test } from '@playwright/test';
import { message } from './messages';

test.describe('Statistical Analysis Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/stats');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: message('stats.pageTitle') }),
    ).toBeVisible();
  });

  test('feature badges are displayed', async ({ page }) => {
    await expect(page.getByText(message('stats.badge.descriptive'), { exact: true })).toBeVisible();
    await expect(page.getByText(message('stats.badge.regression'), { exact: true })).toBeVisible();
  });

  test('the calculate button enables once data is entered', async ({ page }) => {
    // The data-input section's first button runs the descriptive statistics; the
    // tabs above it have the tab role, so it is the calculate button.
    const dataInput = page.locator('section[aria-labelledby="data-input-heading"]');
    const calculate = dataInput.getByRole('button').first();
    await expect(calculate).toBeDisabled();
    await dataInput.getByRole('textbox').fill('1, 2, 3, 4, 5');
    await expect(calculate).toBeEnabled();
  });

  test('computes the mean 2 of the data 1, 2, 3', async ({ page }) => {
    const dataInput = page.locator('section[aria-labelledby="data-input-heading"]');
    await dataInput.getByRole('textbox').fill('1, 2, 3');
    await dataInput.getByRole('button').first().click();

    const descriptive = page.locator('section[aria-labelledby="descriptive-stats-heading"]');
    const mean = descriptive
      .getByText(message('stats.mean'), { exact: true })
      .locator('xpath=following-sibling::p');
    await expect(mean).toHaveText(/^2(?:\.0+)?$/);
  });
});
