import { expect, test } from '@playwright/test';
import { message } from './messages';

test.describe('Game Theory Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/game-theory');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /game theory/i }).first()).toBeVisible({
      timeout: 10000,
    });
  });

  test('Nash equilibrium badge is displayed', async ({ page }) => {
    await expect(page.getByText(/Nash Equilibrium/i).first()).toBeVisible({ timeout: 10000 });
  });

  test('payoff matrix inputs are present', async ({ page }) => {
    // A 2x2 game with two players has 8 payoff cells, each a text input.
    await expect(
      page
        .getByRole('table', { name: message('gameTheory.payoffMatrixAria') })
        .getByRole('textbox'),
    ).toHaveCount(8);
  });

  test('matrix size options (2x2/3x3) are present', async ({ page }) => {
    const group = page.getByRole('radiogroup', { name: message('gameTheory.matrixSize') });
    await expect(group.getByRole('radio', { name: /2.*2/i })).toBeVisible({ timeout: 10000 });
    await expect(group.getByRole('radio', { name: /3.*3/i })).toBeVisible();
    await expect(group.getByRole('radio', { name: /2.*2/i })).toBeChecked();
  });

  test('preset games are listed', async ({ page }) => {
    await expect(page.getByText(/Prisoner.*Dilemma/i).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Battle of the Sexes/i)).toBeVisible();
  });

  test('Find Nash Equilibrium button is present', async ({ page }) => {
    await expect(page.getByRole('button', { name: /find nash equilibrium/i })).toBeVisible({
      timeout: 10000,
    });
  });

  test('can click a preset to load it', async ({ page }) => {
    const chickenButton = page.getByText(/Chicken Game/i).first();
    await expect(chickenButton).toBeVisible({ timeout: 10000 });
    await chickenButton.click();
  });

  test('educational content section is present', async ({ page }) => {
    await expect(page.getByText(/About Game Theory/i)).toBeVisible({ timeout: 10000 });
  });
});
