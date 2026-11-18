import { expect, test } from '@playwright/test';
import { message } from './messages';

const EQUATION = 'x^2 - 5*x + 6 = 0';

test.describe('Equation Solver Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/solver');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: message('solver.title') }),
    ).toBeVisible();
  });

  test('equation input field exists and accepts an equation', async ({ page }) => {
    const input = page.getByRole('tabpanel').getByRole('textbox');
    await expect(input).toBeVisible();
    await input.fill(EQUATION);
    await expect(input).toHaveValue(EQUATION);
  });

  test('solves x^2 - 5x + 6 = 0 to x = 2 and x = 3', async ({ page }) => {
    const panel = page.getByRole('tabpanel');
    await panel.getByRole('textbox').fill(EQUATION);
    // The solve button's accessible name is its visible label (WCAG 2.5.3); the
    // mode and the entered equation are its accessible description.
    await panel.getByRole('button', { name: message('solver.showSteps'), exact: true }).click();

    // The solution renders below the tabs in the same card; its final-answer callout is the last region there.
    const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole('tablist') });
    const answer = card.getByRole('region').last();
    await expect(answer).toContainText(/x\s*=\s*2(?:[.]0+)?(?![\d.])/);
    await expect(answer).toContainText(/x\s*=\s*3(?:[.]0+)?(?![\d.])/);
  });

  test('a polynomial equation earns a Proved seal and the complete-claim label (S1)', async ({
    page,
  }) => {
    const panel = page.getByRole('tabpanel');
    await panel.getByRole('textbox').fill('x^3 - 3*x^2 + 2*x = 0');
    await panel.getByRole('button', { name: message('solver.showSteps'), exact: true }).click();
    await expect(
      page.getByRole('status', { name: new RegExp(message('witness.verdict.proved.label')) }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(message('witness.claim.complete'), { exact: true })).toBeVisible();
  });
});
