/**
 * Navigation under Activity (spec 6.4, 6.6; spec 7 "Navigation" row; R55, R56). Every test
 * collects Content-Security-Policy violations and page problems from before its first load
 * and ends with none (K1). Later tasks append their describe blocks below this one.
 */
import { expect, type Page, test } from '@playwright/test';
import {
  collectPageProblems,
  frameSnapshot,
  pickLocale,
  settle,
  setWindowMarker,
  windowMarker,
} from './activity-probes';
import { collectCspViolations, cspViolations } from './csp-probe';

// Each test waits for several settled document loads and the menu's hydration retries, which Playwright's
// 30 s default does not cover; this binds every block of the file.
test.describe.configure({ timeout: 90_000 });

/** The frame one document of /matrix has after a load (R56; `cc/N` test B). */
function frameAfterLoad(lang: string, dataTheme: string) {
  return {
    lang,
    htmlCount: 1,
    mainCount: 1,
    mainContentCount: 1,
    hiddenMainCount: 0,
    dataTheme,
    inlineThemeScripts: 2,
  };
}

/** English to Deutsch and back on /matrix; each switch must be a document load with a clean frame. */
async function switchRound(page: Page, dataTheme: string): Promise<void> {
  await collectCspViolations(page);
  const problems = collectPageProblems(page);
  await page.goto('/en/matrix');
  await expect(page.locator('#main-content')).toBeVisible();
  await settle(page);

  await setWindowMarker(page, 'kept');
  await pickLocale(page, 'English', 'Deutsch', /[/]de[/]matrix$/);
  // One assertion for the marker and the frame, so a failure shows every field at once.
  // A document load drops the marker; the soft switch of R55 keeps it.
  expect({ marker: await windowMarker(page), frame: await frameSnapshot(page) }).toEqual({
    marker: undefined,
    frame: frameAfterLoad('de', dataTheme),
  });
  expect(await cspViolations(page)).toEqual([]);

  await setWindowMarker(page, 'kept');
  await pickLocale(page, 'Deutsch', 'English', /[/]en[/]matrix$/);
  expect({ marker: await windowMarker(page), frame: await frameSnapshot(page) }).toEqual({
    marker: undefined,
    frame: frameAfterLoad('en', dataTheme),
  });
  // The collector is per document, so each document's violations are read before leaving it.
  expect(await cspViolations(page)).toEqual([]);
  expect(problems).toEqual({ pageErrors: [], consoleErrors: [] });
}

test.describe('language switch is a document navigation (spec 6.4, R55, R56)', () => {
  test('en to de and back on /matrix without a theme cookie', async ({ page }) => {
    // With no cookie the inline init script paints the OS scheme, which is light in the test browser.
    await switchRound(page, 'light');
  });

  test('the same with the theme=dark cookie', async ({ page, context, baseURL }) => {
    if (baseURL === undefined) throw new Error('playwright.config.ts sets use.baseURL');
    await context.addCookies([{ name: 'theme', value: 'dark', url: baseURL }]);
    await switchRound(page, 'dark');
  });
});
