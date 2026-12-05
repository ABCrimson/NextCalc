/**
 * Per-page density (spec 5.4). It measures a `.density-row` probe element appended inside each
 * page root because no product row reads the class yet: S2 ships the mechanism and S3 applies
 * `.density-row` to the matrix, stats and worksheet rows when it rebuilds them (ruling 82).
 */
import type { Page } from '@playwright/test';
import { en } from './nav-locators';
import { expect, test } from './test';

const COMPACT_ROOT = '#main-content [data-density="compact"]';

/** Height of a `.density-row` probe appended inside `selector`; the probe is removed again. */
async function rowHeightIn(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const host = document.querySelector(sel);
    if (host === null) throw new Error(`no element matches ${sel}`);
    const probe = document.createElement('div');
    probe.className = 'density-row';
    host.append(probe);
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return height;
  }, selector);
}

test.describe('per-page density (spec 5.4, acceptance 15)', () => {
  for (const route of ['/matrix', '/stats', '/worksheet']) {
    test(`${route} renders compact rows (28 px)`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator(COMPACT_ROOT).visible()).toHaveCount(1);
      expect(await rowHeightIn(page, COMPACT_ROOT)).toBe(28);
      expect(await page.evaluate(() => document.documentElement.hasAttribute('data-density'))).toBe(
        false,
      );
    });
  }

  test('/solver renders comfortable rows (36 px)', async ({ page }) => {
    await page.goto('/solver');
    await expect(page.locator('#main-content')).toBeVisible();
    await expect(page.locator('[data-density]').visible()).toHaveCount(0);
    expect(await rowHeightIn(page, '#main-content')).toBe(36);
  });

  // No data-density attribute anywhere on this host: only the
  // @container style(--density: compact) rule can make the row 28 px.
  test('the style query alone gives compact rows', async ({ page }) => {
    await page.goto('/solver');
    await expect(page.locator('#main-content')).toBeVisible();
    const height = await page.evaluate(() => {
      const host = document.createElement('div');
      host.style.setProperty('--density', 'compact');
      const probe = document.createElement('div');
      probe.className = 'density-row';
      host.append(probe);
      document.querySelector('#main-content')?.append(host);
      const h = probe.getBoundingClientRect().height;
      host.remove();
      return h;
    });
    expect(height).toBe(28);
  });

  test('compact never carries over a client-side navigation from /matrix to /solver', async ({
    page,
  }) => {
    await page.goto('/matrix');
    await expect(page.locator(COMPACT_ROOT).visible()).toHaveCount(1);
    await page.evaluate(() => document.documentElement.setAttribute('data-nav-marker', 'kept'));
    // The palette's keydown listener attaches on hydration, and the shortcut toggles it:
    // press again only while the dialog is still closed.
    await expect(async () => {
      await page.keyboard.press('ControlOrMeta+k');
      await expect(page.getByRole('dialog')).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await page.keyboard.type(en.nav.solver);
    const option = new RegExp(`^${en.nav.solver} ?${en.nav.solverDescription}$`);
    await page.getByRole('option', { name: option }).click();
    await page.waitForURL(/[/]solver$/);
    // The marker survives only a client-side navigation; a full load would drop it.
    expect(
      await page.evaluate(() => document.documentElement.getAttribute('data-nav-marker')),
    ).toBe('kept');
    await expect(page.locator('[data-density]').visible()).toHaveCount(0);
    const density = await page.evaluate(() =>
      getComputedStyle(document.querySelector('#main-content') ?? document.body)
        .getPropertyValue('--density')
        .trim(),
    );
    expect(density).toBe('comfortable');
    expect(await rowHeightIn(page, '#main-content')).toBe(36);
  });
});
