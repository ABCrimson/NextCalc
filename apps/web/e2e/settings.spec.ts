import { expect, test } from '@playwright/test';
import { AUTH_ENV_SKIP_REASON, AUTH_TAG, hasAuthEnv } from './auth-state';

// /settings is a protected route (proxy.ts), so a signed-out visitor is sent to sign-in.
test('signed out: /settings redirects to sign-in with a callback to settings', async ({ page }) => {
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/en\/auth\/signin\?callbackUrl=%2Fen%2Fsettings/);
});

test.describe('Settings Page', { tag: AUTH_TAG }, () => {
  test.skip(!hasAuthEnv, AUTH_ENV_SKIP_REASON);

  test.beforeEach(async ({ page }) => {
    await page.goto('/settings');
    await page.waitForLoadState('domcontentloaded');
    await expect(page).toHaveURL(/\/en\/settings$/);
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 10000 });
  });

  test('theme toggle is present', async ({ page }) => {
    // The settings page has theme selection (dark/light/system)
    const themeControl = page
      .getByText(/dark/i)
      .or(page.getByText(/light/i))
      .or(page.getByText(/system/i))
      .or(page.locator('[aria-label*="theme" i]'));
    await expect(themeControl.first()).toBeVisible({ timeout: 10000 });
  });

  test('angle mode setting is present', async ({ page }) => {
    await expect(page.getByText(/angle|degrees|radians/i).first()).toBeVisible({ timeout: 10000 });
  });

  test('compute mode setting is present', async ({ page }) => {
    await expect(page.getByText(/exact|approximate|compute mode/i).first()).toBeVisible({
      timeout: 10000,
    });
  });

  test('settings form has interactive controls', async ({ page }) => {
    // Should have inputs, selects, or switches for settings
    const controls = page.locator(
      'input, select, [role="combobox"], [role="switch"], button[role="switch"]',
    );
    const count = await controls.count();
    expect(count).toBeGreaterThanOrEqual(2);
  });

  test('save or apply action is available', async ({ page }) => {
    // Settings page may auto-save or have a save button
    const saveButton = page.getByRole('button', { name: /save|apply|update/i });
    const autoSaveText = page.getByText(/auto.*sav|saved/i);
    const hasSave = await saveButton
      .first()
      .isVisible()
      .catch(() => false);
    const hasAutoSave = await autoSaveText
      .first()
      .isVisible()
      .catch(() => false);
    // The settings page must offer either an explicit save action or auto-save feedback.
    expect(hasSave || hasAutoSave).toBe(true);
  });
});
