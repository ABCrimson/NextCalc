import { AUTH_ENV_SKIP_REASON, AUTH_TAG, hasAuthEnv } from './auth-state';
import { collectCspViolations, cspViolations } from './csp-probe';
import { message } from './messages';
import { expect, test } from './test';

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
    // The keypad sits in the home Keypad disclosure, closed above 40rem (ruling 92).
    await expect(page.getByTestId('line')).toHaveAttribute('data-line-status', 'settled');
    const disclosure = page.getByTestId('keypad-disclosure');
    if (!(await disclosure.evaluate((el) => (el as HTMLDetailsElement).open))) {
      await disclosure.locator('summary').click();
    }

    // Keystrokes before hydration are lost, so type until the display shows them. Keys act
    // only with focus inside the keypad scope (ruling 106), so focus a keypad key first.
    const expression = page.getByRole('group', { name: message('calc.expression'), exact: true });
    await expect(async () => {
      await page
        .getByRole('group', { name: message('calc.keyboard'), exact: true })
        .getByRole('button')
        .first()
        .focus();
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
      // A context of its own is outside the cspGuard fixture (e2e/test.ts).
      await collectCspViolations(visitor);
      await visitor.goto(url);
      await expect(visitor.getByText(EXPRESSION, { exact: true })).toBeVisible();
      expect(await cspViolations(visitor)).toEqual([]);
    } finally {
      await anonymous.close();
    }
  });
});
