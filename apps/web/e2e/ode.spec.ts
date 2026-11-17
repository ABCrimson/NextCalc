import { expect, test } from '@playwright/test';

test.describe('ODE Solver Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/solver/ode');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with a single level-one heading', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1, { timeout: 10000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('render backend badge names the active drawing backend', async ({ page }) => {
    // The phase plane canvas labels itself with the backend it drew with:
    // "WebGPU" when navigator.gpu is available, otherwise "Canvas 2D".
    const badge = page
      .locator('span.font-mono')
      .filter({ hasText: /^(WebGPU|Canvas 2D)$/ })
      .first();
    await expect(badge).toBeVisible({ timeout: 15000 });

    const hasAdapter = await page.evaluate(async () =>
      Boolean(await navigator.gpu?.requestAdapter()),
    );
    if (!hasAdapter) {
      await expect(badge).toHaveText('Canvas 2D');
    }
  });

  test('WebGPU header badge appears only when the browser exposes WebGPU', async ({ page }) => {
    const hasWebGpu = await page.evaluate(() => 'gpu' in navigator);
    const headerBadge = page.locator('header').getByText('WebGPU', { exact: true });
    if (hasWebGpu) {
      await expect(headerBadge).toBeVisible({ timeout: 10000 });
    } else {
      await expect(headerBadge).toHaveCount(0);
    }
  });
});
