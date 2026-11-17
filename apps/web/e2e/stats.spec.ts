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
    const features = page.getByRole('listitem');
    await expect(features.filter({ hasText: message('stats.badge.descriptive') })).toBeVisible();
    await expect(features.filter({ hasText: message('stats.badge.regression') })).toBeVisible();
  });

  test('the calculate button enables once data is entered', async ({ page }) => {
    const dataInput = page.getByRole('region', { name: message('stats.dataInput') });
    const calculate = dataInput.getByRole('button', { name: message('stats.calculateStatistics') });
    await expect(calculate).toBeDisabled();
    await dataInput.getByRole('textbox').fill('1, 2, 3, 4, 5');
    await expect(calculate).toBeEnabled();
  });

  test('computes the mean 2 of the data 1, 2, 3', async ({ page }) => {
    const dataInput = page.getByRole('region', { name: message('stats.dataInput') });
    const calculate = dataInput.getByRole('button', { name: message('stats.calculateStatistics') });
    await dataInput.getByRole('textbox').fill('1, 2, 3');
    await calculate.click();

    const descriptive = page.getByRole('region', { name: message('stats.descriptive') });
    const mean = descriptive
      .getByText(message('stats.mean'), { exact: true })
      .locator('xpath=following-sibling::p');
    await expect(mean).toHaveText(/^2(?:\.0+)?$/);
  });
});
