import { expect, test } from '@playwright/test';
import { en, navLabel } from './nav-locators';

// Runs only in the Mobile Chrome and Mobile Safari projects (see playwright.config.ts),
// which supply the device viewport.
test.describe('Mobile Responsiveness', () => {
  test('calculator page renders at mobile viewport', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 10000 });

    // Verify no horizontal overflow
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(bodyWidth).toBeLessThanOrEqual(viewportWidth + 5); // 5px tolerance
  });

  test('forum page renders at mobile viewport', async ({ page }) => {
    await page.goto('/forum');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: en.forum.title, level: 1 })).toBeVisible({
      timeout: 10000,
    });

    // Verify no horizontal overflow
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(bodyWidth).toBeLessThanOrEqual(viewportWidth + 5);
  });

  test('plot page renders at mobile viewport', async ({ page }) => {
    await page.goto('/plot');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: /interactive plots/i })).toBeVisible({
      timeout: 10000,
    });

    // Canvas should still render
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 10000 });

    // Verify no horizontal overflow
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(bodyWidth).toBeLessThanOrEqual(viewportWidth + 5);
  });

  test('navigation hamburger menu is visible on mobile', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // On mobile, the nav should show a hamburger/menu toggle button
    await expect(page.getByRole('button', { name: en.nav.openMenu })).toBeVisible({
      timeout: 10000,
    });
  });

  test('mobile menu can be opened', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // The hamburger menu button is always present at the mobile viewport.
    const btn = page.getByRole('button', { name: en.nav.openMenu });
    await expect(btn).toBeVisible({ timeout: 10000 });

    await btn.click();
    // After opening, the menu lists the locale-prefixed navigation links
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: navLabel(en.nav.matrix) })).toHaveAttribute(
      'href',
      /\/en\/matrix$/,
    );
  });

  test('matrix page is usable at mobile viewport', async ({ page }) => {
    await page.goto('/matrix');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: en.matrix.pageTitle, level: 1 })).toBeVisible({
      timeout: 10000,
    });

    // Matrix inputs should be accessible
    const matrixInputs = page.locator('input[type="number"]');
    const count = await matrixInputs.count();
    expect(count).toBeGreaterThanOrEqual(4);
  });
});
