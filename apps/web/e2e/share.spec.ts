import { expect, test } from '@playwright/test';
import { AUTH_ENV_SKIP_REASON, AUTH_TAG, hasAuthEnv } from './auth-state';
import { message } from './messages';

const EXPRESSION = '6*7';

test.describe('Share a calculation', { tag: AUTH_TAG }, () => {
  test.skip(!hasAuthEnv, AUTH_ENV_SKIP_REASON);
  // Copy Link writes the permalink to the clipboard.
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('a signed-in user shares a permalink an anonymous visitor can open', async ({
    page,
    browser,
  }) => {
    await page.goto('/en');

    // Keystrokes before hydration are lost, so type until the display shows them.
    const expression = page.getByRole('group', { name: message('calc.expression'), exact: true });
    await expect(async () => {
      await page.keyboard.press('Escape');
      await page.keyboard.type(EXPRESSION);
      await expect(expression).toHaveText(EXPRESSION, { timeout: 2000 });
    }).toPass({ timeout: 20000 });

    await page.getByRole('button', { name: message('calc.sharePanel.triggerLabel') }).click();
    const panel = page.getByRole('dialog', { name: message('calc.sharePanel.panelLabel') });
    await panel.getByRole('button', { name: message('calc.sharePanel.copyLabel') }).click();

    // Once the share row exists the preview shows its permalink.
    const permalink = panel.getByText(/\/share\/[\w-]+$/);
    await expect(permalink).toBeVisible();
    const url = await permalink.textContent();
    if (!url) throw new Error('the share panel shows no permalink');

    // An explicit empty state: a new context otherwise inherits the project's
    // signed-in storage state.
    const anonymous = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      const visitor = await anonymous.newPage();
      await visitor.goto(url);
      await expect(visitor.getByText(EXPRESSION, { exact: true })).toBeVisible();
    } finally {
      await anonymous.close();
    }
  });
});
