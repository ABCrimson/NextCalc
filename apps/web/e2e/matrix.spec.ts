import { expect, test } from '@playwright/test';
import { message, messagePattern } from './messages';

test.describe('Matrix Operations Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/matrix');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: message('matrix.pageTitle') }),
    ).toBeVisible();
  });

  test('feature badges are displayed', async ({ page }) => {
    await expect(page.getByText(message('matrix.badge.lu'), { exact: true })).toBeVisible();
    await expect(
      page.getByText(message('matrix.badge.gaussJordan'), { exact: true }),
    ).toBeVisible();
  });

  test('eigenvalue section shows an editable 2x2 grid', async ({ page }) => {
    const eigen = page.getByRole('region', { name: message('matrix.eigenSection') });
    await expect(eigen.getByRole('textbox')).toHaveCount(4);
  });

  test('example usage section is visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 2, name: message('matrix.exampleUsage') }),
    ).toBeVisible();
  });

  test('computes the eigenvalues 2 and 3 of [[2, 0], [0, 3]]', async ({ page }) => {
    const eigen = page.getByRole('region', { name: message('matrix.eigenSection') });
    const cell = (row: number, col: number) =>
      eigen.getByRole('textbox', {
        name: message('eigenPanel.cellLabel', { row, col }),
        exact: true,
      });

    await cell(1, 1).fill('2');
    await cell(1, 2).fill('0');
    await cell(2, 1).fill('0');
    await cell(2, 2).fill('3');
    await eigen.getByRole('button', { name: message('eigenPanel.compute'), exact: true }).click();

    const eigenvalues = eigen.getByRole('list', {
      name: message('eigenPanel.eigenvaluesListLabel'),
    });
    await expect(eigenvalues.getByRole('listitem')).toHaveCount(2);
    for (const value of ['2', '3']) {
      await expect(
        eigenvalues.getByRole('math', {
          name: messagePattern('eigenPanel.eigenvalueLabel', { value }),
        }),
      ).toHaveCount(1);
    }
  });
});
