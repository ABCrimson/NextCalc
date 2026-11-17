import { expect, test } from '@playwright/test';
import { message, messagePattern } from './messages';

test.describe('Complex Number Calculator Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/complex');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: message('complex.pageTitle') }),
    ).toBeVisible();
  });

  test('feature badges are displayed', async ({ page }) => {
    // The badges are spans in the hero; the Argand card repeats the title as an h3.
    const badge = (key: string) => page.locator('span').filter({ hasText: messagePattern(key) });
    await expect(badge('complex.badge.rectPolar')).toBeVisible();
    await expect(badge('complex.badge.argand')).toBeVisible();
  });

  test('supported operations section is visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 2, name: message('complex.supportedOps') }),
    ).toBeVisible();
  });

  test('binary operations card is visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 3, name: message('complex.binaryOps') }),
    ).toBeVisible();
  });

  test('example calculations section is visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 2, name: message('complex.exampleCalcs') }),
    ).toBeVisible();
  });

  test('multiplies (1+2i) by (3-i) and shows 5 + 5i with modulus 7.07107', async ({ page }) => {
    await page.getByRole('textbox', { name: 'z₁', exact: true }).fill('1+2i');
    await page.getByRole('textbox', { name: 'z₂', exact: true }).fill('3-i');
    await page
      .getByRole('button', { name: message('complexPanel.binaryOps.multiply'), exact: true })
      .click();
    await page
      .getByRole('button', { name: message('complexPanel.calculateBinary', { op: '×' }) })
      .click();

    // (1+2i)(3-i) = 3 - i + 6i - 2i^2 = 5 + 5i, so |z| = 5*sqrt(2) = 7.0710678...
    const result = page.getByRole('heading', { name: message('complexPanel.result.heading') });
    await expect(result).toBeVisible();
    const card = result.locator('..');
    // KaTeX keeps the TeX source in an <annotation>; the first one is the rectangular row.
    await expect(card.locator('annotation').first()).toHaveText('5 + 5i');
    const modulus = card.getByText(message('complexPanel.result.modulus'), { exact: true });
    await expect(modulus.locator('xpath=following-sibling::p')).toHaveText('7.07107');
    const argument = card.getByText(message('complexPanel.result.argument'), { exact: true });
    await expect(argument.locator('xpath=following-sibling::p')).toHaveText('45°');
  });
});
