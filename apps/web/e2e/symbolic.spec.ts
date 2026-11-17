import { expect, test } from '@playwright/test';
import { message } from './messages';

const functionLabel = () => message('symbolicPanel.functionLabel', { variable: 'x' });

test.describe('Symbolic Mathematics Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/symbolic');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: message('symbolic.title') }),
    ).toBeVisible();
  });

  test('expression input accepts an expression', async ({ page }) => {
    const input = page.getByRole('textbox', { name: functionLabel() });
    await expect(input).toBeVisible();
    await input.fill('x^2 + 3*x');
    await expect(input).toHaveValue('x^2 + 3*x');
  });

  test('differentiate and integrate tabs are present', async ({ page }) => {
    await expect(page.getByRole('tab', { name: message('symbolic.differentiate') })).toBeVisible();
    await expect(page.getByRole('tab', { name: message('symbolic.integrate') })).toBeVisible();
  });

  test('differentiates sin(x) to cos(x)', async ({ page }) => {
    await page.getByRole('textbox', { name: functionLabel() }).fill('sin(x)');
    await page
      .getByRole('button', {
        name: message('symbolicPanel.derivativeAriaLabel', {
          expression: 'sin(x)',
          variable: 'x',
        }),
        exact: true,
      })
      .click();

    const result = page.getByRole('region', { name: message('symbolicPanel.calculationResult') });
    await expect(result.getByText('cos(x)', { exact: true })).toBeVisible();
  });
});
