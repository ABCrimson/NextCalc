/**
 * Navigation under Activity (spec 6.4, 6.6; spec 7 "Navigation" row; R55, R56). Every test
 * collects Content-Security-Policy violations and page problems from before its first load
 * and ends with none (K1). Later tasks append their describe blocks below this one.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import {
  collectPageProblems,
  duplicateIds,
  frameSnapshot,
  framesInOneSecond,
  globalListeners,
  installListenerLedger,
  type PageProblems,
  pickLocale,
  settle,
  setWindowMarker,
  windowMarker,
} from './activity-probes';
import { collectCspViolations, cspViolations } from './csp-probe';
import { message } from './messages';
import { en, mainNav, navLabel, toolsMenuItem } from './nav-locators';
import { expect, test } from './test';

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
  // Both keys exist only while the graphs-full context menu is open (graphs-full/page.tsx,
  // ContextMenu's mousedown and keydown effect), and this test does not open it: they read 0 on
  // both pages, and stay listed so that a listener the page adds outside the menu later is
  // caught. The particle loop (cancelled in graphs-full/page.tsx, the effect that sets
  // particleRafRef) is what this block tells apart.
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
  // (UnifiedGraphRenderer.tsx, the "Pause while the page is hidden" effect) and removes it on hide.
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
  // The plot page passes enableAnnotations to Plot2D (plot/page.tsx, both enableAnnotations={true}
  // props), so its window keydown listener (Plot2D.tsx, the handleGlobalKeyDown effect) is live at
  // rest and must leave with the page. Frames are counted on /en/solver, which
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
  // Home carries the Line's document keydown capture listener (line.tsx, the onDocumentKeyDown
  // effect) and the install prompt's two window
  // listeners (InstallPWA, rendered by HomeInstallPrompt,
  // app/[locale]/_components/home-calculator.tsx). The frame's own document keydown listeners (the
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
    // textarea does nothing; its observable act is event.preventDefault() (line.tsx,
    // onDocumentKeyDown's Slash branch). The probe blurs the focused element, so the Line's
    // editable-target guard (line.tsx, isEditableTarget) does not apply, then records in a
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
    // LINE_INPUT_ID (components/line/line-input.tsx) is 'line-input'.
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
    // axe-core 4.14.1-canary.f0d05bb marks duplicate-id-aria reviewOnFail, so a duplicate can land in `incomplete`.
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

test.describe('state on return (spec 6.6 A4)', () => {
  /** Leaves by a client navigation to /en/solver and returns by the history, which shows the hidden route again. */
  async function leaveAndReturn(page: Page, url: RegExp): Promise<void> {
    await (await toolsMenuItem(page, en.nav.solver)).click();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);
    await page.goBack();
    await page.waitForURL(url);
    await settle(page);
  }

  /**
   * A modal dialog makes the rest of the page inert, so the Tools menu cannot be reached: the page is entered by a
   * client navigation from /en/solver, left by going back and shown again by going forward (E9 A4).
   */
  async function backAndForward(page: Page, url: RegExp): Promise<void> {
    await page.goBack();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);
    await page.goForward();
    await page.waitForURL(url);
    await settle(page);
  }

  /**
   * Inserts a math cell after the first cell, as addMathCellAfterFirst in e2e/worksheet.spec.ts
   * does (the controls are the component's own copy).
   */
  async function addMathCellAfterFirst(page: Page): Promise<void> {
    const toolbar = page.getByRole('toolbar', { name: 'Add cell after cell 1', exact: true });
    // The editor is loaded with ssr: false, so its controls arrive after hydration.
    await expect(toolbar).toBeVisible({ timeout: 15_000 });
    await toolbar
      .getByRole('button', { name: 'Add math cell after current cell', exact: true })
      .click();
  }

  async function expectNoProblems(page: Page, problems: PageProblems): Promise<void> {
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  }

  test('/en/learn/calculus BookmarkExplorerClient: the bookmark error is gone on return', async ({
    page,
  }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/learn/calculus');
    await settle(page);
    const main = page.locator('#main-content');
    // The button's name is the component's own copy (knowledge-explorer.tsx, the
    // bookmark button's aria-label); signed out the
    // action answers with an error.
    await main.getByRole('button', { name: 'Add bookmark', exact: true }).first().click();
    await expect(main.getByRole('alert')).toBeVisible();
    await leaveAndReturn(page, /[/]en[/]learn[/]calculus$/);
    // A role locator leaves hidden elements out, so the count is that of the shown page.
    await expect(main.getByRole('alert')).toHaveCount(0);
    await expect(
      main.getByRole('button', { name: 'Add bookmark', exact: true }).first(),
    ).toBeVisible();
    await expectNoProblems(page, problems);
  });

  test('/en/worksheet WorksheetClientWrapper: the save error is gone on return and the cells stay', async ({
    page,
  }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/worksheet');
    await settle(page);
    await addMathCellAfterFirst(page);
    // Signed out, the debounced autosave fails with UNAUTHENTICATED (client-wrapper.tsx,
    // ERROR_KEYS; lib/actions/worksheet.ts, the save action's UNAUTHENTICATED return).
    const saveError = page
      .getByRole('alert')
      .filter({ hasText: message('worksheet.autosave.signIn') });
    await expect(saveError).toBeVisible({ timeout: 10_000 });
    await leaveAndReturn(page, /[/]en[/]worksheet$/);
    await expect(saveError).toHaveCount(0);
    await expect(
      page.getByRole('textbox', { name: 'Math cell 2 input', exact: true }),
    ).toBeVisible();
    await expectNoProblems(page, problems);
  });

  test('/en ShortcutsModal: the shortcuts dialog is closed on return', async ({ page }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/solver');
    await settle(page);
    await page.getByRole('link', { name: en.nav.home, exact: true }).click();
    await page.waitForURL(/[/]en$/);
    await expect(page.getByTestId('line')).toHaveAttribute('data-line-status', 'settled', {
      timeout: 20_000,
    });
    await settle(page);
    // The `?` key acts only with focus inside the keypad disclosure (the Witness S3 key scope, ruling 106).
    const disclosure = page.getByTestId('keypad-disclosure');
    if (!(await disclosure.evaluate((el) => (el as HTMLDetailsElement).open))) {
      await disclosure.locator('summary').click();
    }
    const keypad = page.getByRole('group', { name: message('calc.keyboard'), exact: true });
    await keypad.getByRole('button').first().focus();
    await page.keyboard.press('?');
    const dialog = page.getByRole('dialog', { name: message('calc.shortcuts.title'), exact: true });
    await expect(dialog).toBeVisible();
    await backAndForward(page, /[/]en$/);
    await expect(dialog).toBeHidden();
    await expectNoProblems(page, problems);
  });

  test('/en/worksheet ShareDialog (CollabBar): the share dialog is closed on return', async ({
    page,
  }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/solver');
    await settle(page);
    await mainNav(page)
      .getByRole('link', { name: navLabel(en.nav.worksheet) })
      .click();
    await page.waitForURL(/[/]en[/]worksheet$/);
    // The button's name is the component's own copy (collab-bar.tsx, the share button's
    // label, signed out: no session).
    const share = page.getByRole('button', {
      name: 'Open share and collaborate panel',
      exact: true,
    });
    await expect(share).toBeVisible({ timeout: 15_000 });
    await settle(page);
    await share.click();
    const dialog = page.getByRole('dialog', {
      // The title names the dialog: Radix sets aria-labelledby to the DialogTitle (react-dialog dist/index.mjs:287),
      // which wins over the content's aria-label (share-dialog.tsx, the dialog content).
      name: 'Share & Collaborate',
      exact: true,
    });
    await expect(dialog).toBeVisible();
    await backAndForward(page, /[/]en[/]worksheet$/);
    await expect(dialog).toBeHidden();
    await expectNoProblems(page, problems);
  });
});

test.describe('kept on return (F2)', () => {
  /** Leaves by a client navigation to /en/solver and returns by the history, which shows the hidden route again. */
  async function awayAndBack(page: Page, url: RegExp): Promise<void> {
    await (await toolsMenuItem(page, en.nav.solver)).click();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);
    await page.goBack();
    await page.waitForURL(url);
    await settle(page);
  }

  test('the Line keeps its expression and its value view', async ({ page }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en');
    const line = page.getByTestId('line');
    await expect(line).toHaveAttribute('data-line-status', 'settled', { timeout: 20_000 });
    await page.locator('#line-input').fill('2+2');
    // The first input event ends the example run (e2e/line.spec.ts, typeLine), so this `settled` is
    // the new run's.
    await expect(line).toHaveAttribute('data-example', 'false');
    await expect(line).toHaveAttribute('data-line-status', 'settled', { timeout: 20_000 });
    const value = page
      .getByTestId('line-views')
      .locator('li[data-view-id="value"]')
      .getByTestId('value-plain');
    await expect(value).toHaveText('4');
    await awayAndBack(page, /[/]en$/);
    await expect(page.locator('#line-input')).toHaveValue('2+2');
    await expect(value).toHaveText('4');
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  });

  test('the plot keeps its viewport', async ({ page }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/plot');
    await settle(page);
    // The tick-label layer names the visible ranges (e2e/visual/foundation.spec.ts, the tick-label
    // summary locator).
    const summary = page.locator('#main-content [role="img"]:has([data-tick-axis])').visible();
    await expect(summary).toHaveAttribute('aria-label', /y from/);
    const before = await summary.getAttribute('aria-label');
    await page.locator('#main-content canvas[tabindex="0"]').visible().last().hover();
    await page.mouse.wheel(0, -100);
    await expect(summary).not.toHaveAttribute('aria-label', before ?? '');
    const zoomed = await summary.getAttribute('aria-label');
    const ticks = await summary.locator('[data-tick-axis]').allTextContents();
    await awayAndBack(page, /[/]en[/]plot$/);
    await expect(summary).toHaveAttribute('aria-label', zoomed ?? '');
    expect(await summary.locator('[data-tick-axis]').allTextContents()).toEqual(ticks);
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  });
});

test.describe('a solve in flight holds neither the way out nor the way back (Z1)', () => {
  // page.route does not see a request the service worker answers (playwright-core
  // types/types.d.ts:4445-4449), and app/sw.ts claims its clients on install, so no page of this
  // block registers the worker. Playwright's `serviceWorkers: 'block'` makes `register` resolve to
  // undefined (playwright-core lib/coreBundle.js:54427), which @serwist/window reads as a
  // registration and throws on (dist/index.js:95 and :104); here `register` stays pending
  // instead, as a registration that has not finished.
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      ServiceWorkerContainer.prototype.register = () =>
        new Promise<ServiceWorkerRegistration>(() => {});
    });
  });

  test('/en/solver: a solve held in flight; leave, come back, then the solve settles', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    const solverHeading = (target: Page) =>
      target.getByRole('heading', { level: 1, name: message('solver.title') });
    const matrixHeading = (target: Page) =>
      target.getByRole('heading', { level: 1, name: message('matrix.pageTitle') });
    // The section's name is the component's own copy (solver-panel.tsx, "Final answer callout").
    const finalAnswer = (target: Page) =>
      target.getByRole('region', { name: 'Final answer', exact: true });
    const solve = async (target: Page) => {
      const panel = target.getByRole('tabpanel');
      await panel.getByRole('textbox').fill('x^2 - 5*x + 6 = 0');
      await panel.getByRole('button', { name: message('solver.showSteps'), exact: true }).click();
    };
    const isStaticAsset = (url: string) => new URL(url).pathname.startsWith('/_next/static/');

    // The solve's request is the dynamic import of the math engine in SolverPanel's handleSolve.
    // The reference page goes to /en/matrix and back first, so the set holds only the chunks the
    // solve fetches and the round trip does not: holding them cannot hold the destination's own
    // scripts.
    const ref = await context.newPage();
    await ref.goto('/en/solver');
    await settle(ref);
    await (await toolsMenuItem(ref, en.nav.matrix)).click();
    await expect(matrixHeading(ref)).toBeVisible({ timeout: 15_000 });
    await settle(ref);
    await ref.goBack();
    await ref.waitForURL(/[/]en[/]solver$/);
    await settle(ref);
    const solveChunks = new Set<string>();
    ref.on('request', (request) => {
      if (isStaticAsset(request.url())) solveChunks.add(request.url());
    });
    await solve(ref);
    await expect(finalAnswer(ref)).toBeVisible({ timeout: 15_000 });
    await ref.close();
    expect(solveChunks.size, 'a solve fetches a chunk the round trip does not').toBeGreaterThan(0);

    // Routing disables the HTTP cache (playwright-core types/types.d.ts:4497), so this page fetches
    // every solve chunk again, and each one waits here until the test releases it.
    const held: string[] = [];
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => solveChunks.has(url.href),
      async (route) => {
        held.push(route.request().url());
        await released;
        await route.continue();
      },
    );

    await page.goto('/en/solver');
    await settle(page);
    await solve(page);
    await expect
      .poll(() => held.length, { message: 'the solve requested a held chunk' })
      .toBeGreaterThan(0);

    // The case asserts an order of events, never a time budget: the test releases the held chunks
    // only after (1) and (2) have passed, so each of them happens while the solve is in flight. The
    // milliseconds are recorded as a 'timing' annotation and asserted nowhere.

    // (1) The way out: the destination's URL and heading appear while the solve is held. No
    // settle() here: a held request keeps the network from going idle.
    const item = await toolsMenuItem(page, en.nav.matrix);
    const leftAt = Date.now();
    await item.click();
    await expect(page, 'the /en/matrix URL while the solve is held').toHaveURL(/[/]en[/]matrix$/);
    const outUrlMs = Date.now() - leftAt;
    await expect(
      matrixHeading(page),
      'the /en/matrix heading while the solve is held',
    ).toBeVisible();
    const outMs = Date.now() - leftAt;

    // (2) The way back: the solver's heading and its panel are shown again while the solve is
    // still held, with no answer.
    const backAt = Date.now();
    await page.evaluate(() => history.back());
    await expect(solverHeading(page), 'the solver heading while the solve is held').toBeVisible();
    await expect(
      page.getByRole('tabpanel'),
      'the solver panel while the solve is held',
    ).toBeVisible();
    const backMs = Date.now() - backAt;
    await expect(finalAnswer(page), 'no answer while the solve is held').toHaveCount(0);

    // (3) Only now the test releases the solve: its answer appears, once.
    const releasedAt = Date.now();
    release();
    await expect(finalAnswer(page)).toBeVisible({ timeout: 15_000 });
    const settleMs = Date.now() - releasedAt;
    test.info().annotations.push({
      type: 'timing',
      description: JSON.stringify({ held: held.length, outUrlMs, outMs, backMs, settleMs }),
    });
    await expect(finalAnswer(page)).toHaveCount(1);
    await expect(finalAnswer(page)).toContainText(/x\s*=\s*2(?:[.]0+)?(?![\d.])/);
    await expect(finalAnswer(page)).toContainText(/x\s*=\s*3(?:[.]0+)?(?![\d.])/);
    await expect(page).toHaveURL(/[/]en[/]solver$/);
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  });
});

test.describe('an overlay a hide closed is gone on return, not animating out (P2)', () => {
  // The overlays exit through `@utility pop` (app/globals.css): a `pop-out` keyframe animation on
  // `[data-state='closed']`, during which Radix Presence keeps the closed element mounted. A web-first
  // assertion waits that exit out, so these cases read every animation frame instead.

  /**
   * One animation frame: whether the page's marker had a layout box, how many held overlay elements were
   * still in the document, how many had a layout box, and the animations those ran.
   */
  type ExitSample = { shown: boolean; connected: number; boxed: number; animations: string[] };

  /** The window property the sampler lives in; a client navigation keeps it. */
  const SAMPLER_KEY = '__overlayExitSampler';

  /**
   * Holds `marker` (an element of the page that is hidden and shown again; held before the overlay opens,
   * because a modal overlay hides the rest of the page from the accessibility tree) and starts a
   * requestAnimationFrame loop that records nothing until armed. Once armed it records one ExitSample per
   * frame, and stops 600 ms after the first frame in which the marker has a layout box.
   */
  async function installExitSampler(page: Page, marker: Locator): Promise<void> {
    await page.evaluate((key) => {
      Reflect.set(window, key, {
        armed: false,
        done: false,
        shownAt: null,
        marker: null,
        parts: [],
        samples: [],
      });
    }, SAMPLER_KEY);
    await marker.evaluate((element, key) => {
      Reflect.get(window, key).marker = element;
    }, SAMPLER_KEY);
    await page.evaluate((key) => {
      const state = Reflect.get(window, key);
      const hasBox = (element: Element) =>
        element.isConnected && element.getClientRects().length > 0;
      const frame = (now: number) => {
        if (state.armed) {
          const shown = hasBox(state.marker);
          if (shown && state.shownAt === null) state.shownAt = now;
          const parts: Element[] = state.parts;
          const boxed = parts.filter(hasBox);
          state.samples.push({
            shown,
            connected: parts.filter((element) => element.isConnected).length,
            boxed: boxed.length,
            animations: boxed.flatMap((element) =>
              element
                .getAnimations()
                .map((animation) =>
                  animation instanceof CSSAnimation ? animation.animationName : 'transition',
                ),
            ),
          });
          if (state.shownAt !== null && now - state.shownAt >= 600) {
            state.done = true;
            return;
          }
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }, SAMPLER_KEY);
  }

  /**
   * Holds every `parts` element of the open overlay (its content, and its backdrop for a dialog) for the
   * sampler. Each must have a layout box now: the overlay is open.
   */
  async function holdOverlay(page: Page, parts: Locator[]): Promise<void> {
    for (const part of parts) {
      await part.evaluate((element, key) => {
        Reflect.get(window, key).parts.push(element);
      }, SAMPLER_KEY);
    }
    const open = await page.evaluate((key) => {
      const parts: Element[] = Reflect.get(window, key).parts;
      return parts.map((element) => element.getClientRects().length > 0);
    }, SAMPLER_KEY);
    expect(open, 'every held overlay element has a layout box before leaving').toEqual(
      parts.map(() => true),
    );
  }

  async function armExitSampler(page: Page): Promise<void> {
    await page.evaluate((key) => {
      Reflect.get(window, key).armed = true;
    }, SAMPLER_KEY);
  }

  /** Waits until the sampler stopped and returns its frames. */
  async function exitSamples(page: Page): Promise<ExitSample[]> {
    await expect
      .poll(() => page.evaluate((key) => Reflect.get(window, key).done, SAMPLER_KEY), {
        message: 'the sampler saw the page shown again',
      })
      .toBe(true);
    return page.evaluate((key) => Reflect.get(window, key).samples, SAMPLER_KEY);
  }

  /**
   * An open overlay makes the rest of the page inert, so it is left by going back and shown again by going
   * forward; the sampler is armed while the page is hidden.
   */
  async function hideAndShow(page: Page, away: RegExp, url: RegExp): Promise<ExitSample[]> {
    await page.goBack();
    await page.waitForURL(away);
    await settle(page);
    await armExitSampler(page);
    await page.goForward();
    await page.waitForURL(url);
    return exitSamples(page);
  }

  /**
   * Every frame from the arming, while the page is hidden, until the sampler stops: the page is shown again in
   * some, and no held overlay element has a layout box in any.
   */
  function expectGoneOnReturn(samples: ExitSample[]): void {
    test.info().annotations.push({ type: 'samples', description: JSON.stringify(samples) });
    expect(
      samples.some((sample) => sample.shown),
      'the page is shown again',
    ).toBe(true);
    expect(samples.filter((sample) => sample.boxed > 0)).toEqual([]);
  }

  async function expectNoProblems(page: Page, problems: PageProblems): Promise<void> {
    expect(await cspViolations(page)).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
    expect(problems.consoleErrors).toEqual([]);
  }

  /** Clicks `trigger` until `content` shows: the first click can land before hydration. */
  async function openOverlay(trigger: Locator, content: Locator): Promise<void> {
    await expect(async () => {
      await trigger.click();
      await expect(content).toBeVisible({ timeout: 1_000 });
    }).toPass();
  }

  test('Dialog, open state owned by its caller (/en ShortcutsModal)', async ({ page }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/solver');
    await settle(page);
    await page.getByRole('link', { name: en.nav.home, exact: true }).click();
    await page.waitForURL(/[/]en$/);
    await expect(page.getByTestId('line')).toHaveAttribute('data-line-status', 'settled', {
      timeout: 20_000,
    });
    await settle(page);
    // The `?` key acts only with focus inside the keypad disclosure (the Witness S3 key scope, ruling 106).
    const disclosure = page.getByTestId('keypad-disclosure');
    // The cast: the test id names the keypad's <details> element (evaluate types its argument as Element).
    if (!(await disclosure.evaluate((el) => (el as HTMLDetailsElement).open))) {
      await disclosure.locator('summary').click();
    }
    const key = page
      .getByRole('group', { name: message('calc.keyboard'), exact: true })
      .getByRole('button')
      .first();
    await key.focus();
    await installExitSampler(page, page.getByTestId('line'));
    await page.keyboard.press('?');
    const dialog = page.getByRole('dialog', { name: message('calc.shortcuts.title'), exact: true });
    await expect(dialog).toBeVisible();
    const backdrop = page.locator('[data-slot="dialog-overlay"]').filter({ visible: true });
    await holdOverlay(page, [dialog, backdrop]);
    expectGoneOnReturn(await hideAndShow(page, /[/]en[/]solver$/, /[/]en$/));
    await expect(dialog).toBeHidden();
    await expectNoProblems(page, problems);
  });

  test('DropdownMenu, open state owned by its caller (/en/matrix preset menu)', async ({
    page,
  }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/solver');
    await settle(page);
    await (await toolsMenuItem(page, en.nav.matrix)).click();
    await page.waitForURL(/[/]en[/]matrix$/);
    await settle(page);
    const trigger = page.getByRole('button', {
      name: message('matrixPanel.preset.aria', { label: 'A' }),
      exact: true,
    });
    const menu = page.getByRole('menu');
    await installExitSampler(page, trigger);
    await openOverlay(trigger, menu);
    await holdOverlay(page, [menu]);
    expectGoneOnReturn(await hideAndShow(page, /[/]en[/]solver$/, /[/]en[/]matrix$/));
    await expect(menu).toHaveCount(0);
    await expectNoProblems(page, problems);
  });

  test('DropdownMenu, open state held by the wrapper (/en/plot export menu)', async ({ page }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/solver');
    await settle(page);
    await (await toolsMenuItem(page, en.nav.plot)).click();
    await page.waitForURL(/[/]en[/]plot$/);
    await settle(page);
    const trigger = page
      .getByRole('button', { name: message('plots.exportMenu.label'), exact: true })
      .first();
    const menu = page.getByRole('menu');
    await installExitSampler(page, trigger);
    await openOverlay(trigger, menu);
    await holdOverlay(page, [menu]);
    expectGoneOnReturn(await hideAndShow(page, /[/]en[/]solver$/, /[/]en[/]plot$/));
    await expect(menu).toHaveCount(0);
    await expectNoProblems(page, problems);
  });

  test('Select, open state held by the wrapper (/en/solver variable)', async ({ page }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/matrix');
    await settle(page);
    await (await toolsMenuItem(page, en.nav.solver)).click();
    await page.waitForURL(/[/]en[/]solver$/);
    await settle(page);
    // The trigger's name is the component's own copy (solver-panel.tsx, the variable selector).
    const trigger = page.getByRole('combobox', { name: 'Variable to solve for', exact: true });
    const listbox = page.getByRole('listbox');
    await installExitSampler(page, trigger);
    await openOverlay(trigger, listbox);
    await holdOverlay(page, [listbox]);
    expectGoneOnReturn(await hideAndShow(page, /[/]en[/]matrix$/, /[/]en[/]solver$/));
    await expect(listbox).toHaveCount(0);
    await expectNoProblems(page, problems);
  });

  test('a close the visitor makes still plays the exit animation (/en/plot export menu)', async ({
    page,
  }) => {
    await collectCspViolations(page);
    const problems = collectPageProblems(page);
    await page.goto('/en/plot');
    await settle(page);
    const trigger = page
      .getByRole('button', { name: message('plots.exportMenu.label'), exact: true })
      .first();
    const menu = page.getByRole('menu');
    await installExitSampler(page, trigger);
    await openOverlay(trigger, menu);
    await holdOverlay(page, [menu]);
    await armExitSampler(page);
    await page.keyboard.press('Escape');
    const samples = await exitSamples(page);
    // The closed menu keeps a layout box in the frames `pop-out` runs in, then is gone: the same
    // sampler sees an exit, so an overlay that animated out on return would fail the cases above.
    expect(samples.some((sample) => sample.animations.includes('pop-out'))).toBe(true);
    await expect(menu).toHaveCount(0);
    await expectNoProblems(page, problems);
  });
});
