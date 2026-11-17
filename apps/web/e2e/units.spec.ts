import { expect, test } from '@playwright/test';
import { message } from './messages';

test.describe('Unit Converter Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/units');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: message('units.pageTitle') }),
    ).toBeVisible();
  });

  test('feature badges are displayed', async ({ page }) => {
    await expect(page.getByText(message('units.badge.categories'), { exact: true })).toBeVisible();
    await expect(page.getByText(message('units.badge.units'), { exact: true })).toBeVisible();
  });

  test('converter widget is present with a value input', async ({ page }) => {
    await expect(
      page.getByRole('spinbutton', { name: message('unitConverter.valueAria') }),
    ).toBeVisible();
  });

  test('supported categories section lists the categories', async ({ page }) => {
    const categories = page.getByRole('region', { name: message('units.supportedCategories') });
    await expect(categories).toBeVisible();
    for (const key of ['length', 'mass', 'temperature']) {
      await expect(categories).toContainText(message(`units.category.${key}`));
    }
  });

  test('example conversions section is visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 2, name: message('units.exampleConversions') }),
    ).toBeVisible();
  });

  test('converts 1 km to 1000 m', async ({ page }) => {
    // The conversion is live, so entering the value and the units is the whole action.
    await page.getByRole('spinbutton', { name: message('unitConverter.valueAria') }).fill('1');
    // The option values are the converter's stable unit names, not translated labels.
    await page
      .getByRole('listbox', { name: message('unitConverter.selectFromAria') })
      .selectOption('kilometer');
    await page
      .getByRole('listbox', { name: message('unitConverter.selectToAria') })
      .selectOption('meter');

    const result = page.getByRole('region', { name: message('unitConverter.resultAria') });
    await expect(result).toContainText(/1\D?000\s*m(?![a-z])/);
  });
});
