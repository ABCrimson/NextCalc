/**
 * Navigation under Activity (spec 6.4, 6.6; spec 7 "Navigation" row; R55, R56). Every test
 * collects Content-Security-Policy violations and page problems from before its first load
 * and ends with none (K1). Later tasks append their describe blocks below this one.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import {
  collectPageProblems,
  duplicateIds,
  frameSnapshot,
  framesInOneSecond,
  globalListeners,
  installListenerLedger,
  pickLocale,
  settle,
  setWindowMarker,
  windowMarker,
} from './activity-probes';
import { collectCspViolations, cspViolations } from './csp-probe';
import { en, toolsMenuItem } from './nav-locators';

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

test.describe('hidden route: /en/graphs-full (A2 batch 1)', () => {
  // Both keys exist only while the graphs-full context menu is open (graphs-full/page.tsx:743-758), and this test
  // does not open it: they read 0 on both pages, and stay listed so that a listener the page adds outside the
  // menu later is caught. The particle loop (cancelled at page.tsx:1080) is what this block tells apart.
  const KEYS = ['document:mousedown', 'document:keydown'] as const;

  test('leaving /en/graphs-full releases its window and document listeners and its animation frames', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await collectCspViolations(page);
    const problems = collectPageProblems(page);

    const ref = await context.newPage();
    await installListenerLedger(ref);
    await ref.goto('/en/solver');
    await settle(ref);
    const reference = await globalListeners(ref, KEYS);
    const referenceFrames = await framesInOneSecond(ref);
    await ref.close();
    // Every frame count in this file must read fewer than 5, not exactly 0: an animation loop that survives
    // a hide reads about 60 in the second, while one late callback on a loaded machine is not a loop. A loop
    // slower than 5 frames a second is caught by the module's Vitest cleanup test (cancelAnimationFrame).
    expect(referenceFrames, 'the reference page /en/solver must not animate (E6)').toBeLessThan(5);

    await installListenerLedger(page);
    await page.goto('/en/graphs-full');
    await settle(page);
    await (await toolsMenuItem(page, en.nav.solver)).click();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);

    expect(await globalListeners(page, KEYS)).toEqual(reference);
    expect(await framesInOneSecond(page)).toBeLessThan(5);
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  });
});

test.describe('hidden route: /en/algorithms/dijkstra (A2 batch 2)', () => {
  // DijkstraVisualizer renders UnifiedGraphRenderer, whose effect adds a document visibilitychange listener
  // (UnifiedGraphRenderer.tsx:887) and removes it on hide (:901).
  const KEYS = ['document:visibilitychange'] as const;

  test('leaving /en/algorithms/dijkstra releases its window and document listeners and its animation frames', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await collectCspViolations(page);
    const problems = collectPageProblems(page);

    const ref = await context.newPage();
    await installListenerLedger(ref);
    await ref.goto('/en/solver');
    await settle(ref);
    const reference = await globalListeners(ref, KEYS);
    const referenceFrames = await framesInOneSecond(ref);
    await ref.close();
    expect(referenceFrames, 'the reference page /en/solver must not animate (E6)').toBeLessThan(5);

    await installListenerLedger(page);
    await page.goto('/en/algorithms/dijkstra');
    await settle(page);
    await (await toolsMenuItem(page, en.nav.solver)).click();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);

    expect(await globalListeners(page, KEYS)).toEqual(reference);
    expect(await framesInOneSecond(page)).toBeLessThan(5);
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  });
});

test.describe('hidden route: /en/plot (A2 batch 3)', () => {
  // The plot page passes enableAnnotations to Plot2D (plot/page.tsx:968, :1318), so its window keydown listener
  // (Plot2D.tsx:502) is live at rest and must leave with the page (:503). Frames are counted on /en/solver, which
  // does not animate (the reference's precondition), so a frame counted there comes from the hidden page.
  const KEYS = ['window:keydown'] as const;

  test('leaving /en/plot releases its window and document listeners and its animation frames', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await collectCspViolations(page);
    const problems = collectPageProblems(page);

    const ref = await context.newPage();
    await installListenerLedger(ref);
    await ref.goto('/en/solver');
    await settle(ref);
    const reference = await globalListeners(ref, KEYS);
    const referenceFrames = await framesInOneSecond(ref);
    await ref.close();
    expect(referenceFrames, 'the reference page /en/solver must not animate (E6)').toBeLessThan(5);

    await installListenerLedger(page);
    await page.goto('/en/plot');
    await settle(page);
    await (await toolsMenuItem(page, en.nav.solver)).click();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);

    expect(await globalListeners(page, KEYS)).toEqual(reference);
    expect(await framesInOneSecond(page)).toBeLessThan(5);
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  });
});

test.describe('hidden route: /en (A2 batch 4)', () => {
  // Home carries the Line's document keydown capture listener (line.tsx:129) and the install prompt's two window
  // listeners (InstallPWA, rendered by HomeInstallPrompt,
  // app/[locale]/_components/home-calculator.tsx:39-40). The frame's own document keydown listeners (the
  // command palette, the theme toggle) are on the reference page too, which is why the block compares against
  // /en/solver rather than against 0.
  const KEYS = ['document:keydown', 'window:beforeinstallprompt', 'window:appinstalled'] as const;

  test('leaving /en releases its window and document listeners and its animation frames', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await collectCspViolations(page);
    const problems = collectPageProblems(page);

    const ref = await context.newPage();
    await installListenerLedger(ref);
    await ref.goto('/en/solver');
    await settle(ref);
    const reference = await globalListeners(ref, KEYS);
    const referenceFrames = await framesInOneSecond(ref);
    await ref.close();
    expect(referenceFrames, 'the reference page /en/solver must not animate (E6)').toBeLessThan(5);

    await installListenerLedger(page);
    await page.goto('/en');
    await settle(page);
    await (await toolsMenuItem(page, en.nav.solver)).click();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);

    expect(await globalListeners(page, KEYS)).toEqual(reference);
    expect(await framesInOneSecond(page)).toBeLessThan(5);
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  });

  test("the Line's slash shortcut does not act from the hidden home page", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await collectCspViolations(page);
    const problems = collectPageProblems(page);

    // React hides an Activity subtree with display: none, so a leaked handler's field.focus() on the hidden
    // textarea does nothing; its observable act is event.preventDefault() (line.tsx:118). The probe blurs the
    // focused element, so the Line's editable-target guard (line.tsx:116) does not apply, then records in a
    // bubble-phase window listener, which runs after every document capture listener, whether the slash was
    // prevented.
    const installSlashProbe = (target: Page) =>
      target.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        window.addEventListener('keydown', (event) => {
          if (event.code === 'Slash')
            Reflect.set(window, '__slashPrevented', event.defaultPrevented);
        });
      });
    const slashPrevented = (target: Page) =>
      target.evaluate(() => Reflect.get(window, '__slashPrevented'));

    const ref = await context.newPage();
    await ref.goto('/en/solver');
    await settle(ref);
    await installSlashProbe(ref);
    await ref.keyboard.press('/');
    const reference = await slashPrevented(ref);
    await ref.close();
    expect(reference, 'no handler on /en/solver prevents the slash (E6)').toBe(false);

    await page.goto('/en');
    // LINE_INPUT_ID (components/line/line-input.tsx:31) is 'line-input'.
    await expect(page.locator('#line-input')).toBeVisible();
    await settle(page);
    await (await toolsMenuItem(page, en.nav.solver)).click();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);
    await installSlashProbe(page);
    await page.keyboard.press('/');

    expect(await slashPrevented(page)).toBe(reference);
    await expect(page.locator('#line-input')).not.toBeFocused();
    expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('line-input');
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  });
});

test.describe('no duplicate id after a navigation chain (spec 6.6 A3)', () => {
  test('home, /matrix, /solver and home again leave no id value twice in the document', async ({
    page,
  }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en');
    await expect(page.locator('#main-content')).toBeVisible();
    await settle(page);
    // Each hop is a client navigation, so the routes left behind stay mounted and hidden (Activity).
    await (await toolsMenuItem(page, en.nav.matrix)).click();
    await page.waitForURL(/[/]en[/]matrix$/);
    await settle(page);
    await (await toolsMenuItem(page, en.nav.solver)).click();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);
    await page.getByRole('link', { name: en.nav.home, exact: true }).click();
    await page.waitForURL(/[/]en$/);
    await settle(page);

    expect(await duplicateIds(page)).toEqual([]);
    // axe-core 4.14.1-canary.2bd3ec7 marks duplicate-id-aria reviewOnFail, so a duplicate can land in `incomplete`.
    const axe = await new AxeBuilder({ page }).withRules(['duplicate-id-aria']).analyze();
    const flagged = [...axe.violations, ...axe.incomplete]
      .filter((result) => result.id === 'duplicate-id-aria')
      .flatMap((result) => result.nodes.map((node) => node.html));
    expect(flagged).toEqual([]);

    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  });
});
