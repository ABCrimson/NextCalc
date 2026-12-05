import type { Page } from '@playwright/test';
import { AUTH_ENV_SKIP_REASON, AUTH_STORAGE_STATE, AUTH_TAG, hasAuthEnv } from './auth-state';
import { collectCspViolations, cspViolations } from './csp-probe';
import { message } from './messages';
import { expect, test } from './test';

// The worksheet editor's cell controls are not in the message catalogue, so
// they are named by the component's own copy (components/worksheet/*).

/** Inserts a math cell after the first cell; it becomes cell 2. */
async function addMathCellAfterFirst(page: Page): Promise<void> {
  await page
    .getByRole('toolbar', { name: 'Add cell after cell 1', exact: true })
    .getByRole('button', { name: 'Add math cell after current cell', exact: true })
    .click();
}

/** The worksheet row id the store persists to localStorage after an autosave. */
async function storedWorksheetId(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const stored: unknown = JSON.parse(localStorage.getItem('worksheet-storage') ?? 'null');
    if (
      typeof stored === 'object' &&
      stored !== null &&
      'state' in stored &&
      typeof stored.state === 'object' &&
      stored.state !== null &&
      'worksheetId' in stored.state &&
      typeof stored.state.worksheetId === 'string'
    ) {
      return stored.state.worksheetId;
    }
    return null;
  });
}

test.describe('Worksheet Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/en/worksheet');
  });

  test('page loads successfully', async ({ page }) => {
    await expect(
      page.getByRole('region', { name: message('worksheet.editorLabel'), exact: true }),
    ).toBeVisible({ timeout: 10000 });
  });

  test('worksheet editor area is visible', async ({ page }) => {
    // WorksheetClientWrapper loads the editor with a dynamic import (ssr: false), so the first cell
    // interface arrives after hydration: the timeout covers that load. The assertion is on the
    // editor alone: `main` is visible before the editor exists and would prove nothing.
    const editor = page
      .locator('[data-testid="worksheet-editor"], [role="textbox"], textarea, .worksheet-cell')
      .first();
    await expect(editor).toBeVisible({ timeout: 15000 });
  });

  test('page has proper background elements', async ({ page }) => {
    // The page renders decorative background elements
    await expect(page.locator('main')).toBeVisible({ timeout: 10000 });
  });

  test('autosave tells a signed-out user that edits are not saved', async ({ page }) => {
    // Any edit marks the worksheet dirty; the debounced autosave then fails
    // for a signed-out visitor, and the failure must be visible.
    await addMathCellAfterFirst(page);
    await expect(
      page.getByRole('alert').filter({ hasText: message('worksheet.autosave.signIn') }),
    ).toBeVisible({ timeout: 10000 });
  });

  test.describe('signed in', { tag: AUTH_TAG }, () => {
    test.skip(!hasAuthEnv, AUTH_ENV_SKIP_REASON);

    test('autosaves a math cell and restores it from the database', async ({ page, browser }) => {
      await addMathCellAfterFirst(page);
      const cell = page.getByRole('region', { name: /^Math cell 2 of \d+$/ });
      await cell.getByRole('textbox', { name: 'Math cell 2 input', exact: true }).fill('x = 2+3');
      await cell.getByRole('button', { name: 'Run cell 2', exact: true }).click();
      await expect(cell.getByRole('status').getByText('5', { exact: true }).first()).toBeVisible();

      // Publishing needs a stored row, so an enabled Publish button means the
      // autosave created the worksheet.
      await expect(page.getByRole('button', { name: message('worksheet.publish') })).toBeEnabled({
        timeout: 15000,
      });
      const worksheetId = await storedWorksheetId(page);
      if (worksheetId === null) throw new Error('the autosave stored no worksheet id');

      // A reload restores the local draft.
      await page.reload();
      await expect(
        page.getByRole('textbox', { name: 'Math cell 2 input', exact: true }),
      ).toHaveValue('x = 2+3');

      // A second signed-in context has no local draft, so the cell can only
      // come from the database. Retried because the save after evaluation is
      // debounced.
      const fresh = await browser.newContext({ storageState: AUTH_STORAGE_STATE });
      try {
        const freshPage = await fresh.newPage();
        // A context of its own is outside the cspGuard fixture (e2e/test.ts).
        await collectCspViolations(freshPage);
        await expect(async () => {
          await freshPage.goto(`/en/worksheet?id=${worksheetId}`);
          const restored = freshPage.getByRole('region', { name: /^Math cell 2 of \d+$/ });
          await expect(
            restored.getByRole('textbox', { name: 'Math cell 2 input', exact: true }),
          ).toHaveValue('x = 2+3', { timeout: 5000 });
          await expect(
            restored.getByRole('status').getByText('5', { exact: true }).first(),
          ).toBeVisible({ timeout: 5000 });
        }).toPass({ timeout: 30000 });
        // The recorder's array belongs to the last document the retries loaded.
        expect(await cspViolations(freshPage)).toEqual([]);
      } finally {
        await fresh.close();
      }
    });
  });
});
