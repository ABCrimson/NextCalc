import type { Locator, Page } from '@playwright/test';
import { CANVAS_ONLY, inkedFraction } from './canvas-ink';
import { collectCspViolations, cspViolations } from './csp-probe';
import { lineText, message, messagePattern } from './messages';
import { expect, test } from './test';

/**
 * The Line on home (spec 6.3): the E2E rows E1-E7, the status-region row (Y2), the browser halves
 * of acceptance 1, 2, 6, 7 and 12, R10 and R13, the install prompt's elevation (register item
 * T8-1, ruling 105 c), the cold-load layout shift (CLS, register row 34) and the worker path (W,
 * register row 38). The hooks are the S3 plan's E18 table. The axe row (Y1, acceptance 11) is
 * the existing `axe / ` and `axe /solver ` cases of visual/foundation.spec.ts, re-run, not copied.
 */

const SHOWN_VERDICTS: readonly string[] = ['proved', 'checked'];
const RUN_TIMEOUT = { timeout: 20_000 } as const;

/** Opens home and waits for the example run to settle, which it does only after hydration. */
async function openHome(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('line')).toHaveAttribute(
    'data-line-status',
    'settled',
    RUN_TIMEOUT,
  );
}

/** Replaces the input with `text` (one input event) and waits for that run to reach `status`. */
async function typeLine(
  page: Page,
  text: string,
  status: 'settled' | 'error' | 'unsupported' = 'settled',
): Promise<void> {
  await page.locator('#line-input').fill(text);
  const line = page.getByTestId('line');
  // The first input event ends the example run (E12), so a `settled` read after this is the new run's.
  await expect(line).toHaveAttribute('data-example', 'false');
  await expect(line).toHaveAttribute('data-line-status', status, RUN_TIMEOUT);
}

function view(page: Page, id: string): Locator {
  return page.getByTestId('line-views').locator(`li[data-view-id="${id}"]`);
}

/** The roots view's decimals, ascending (a U+2212 minus is read as '-'). */
async function rootValues(page: Page): Promise<number[]> {
  const texts = await view(page, 'roots').locator('[data-root]').allTextContents();
  return texts.map((text) => Number(text.trim().replace('−', '-'))).sort((a, b) => a - b);
}

/** P7 in the browser: every rendered view carries a shown verdict. */
async function expectOnlyShownVerdicts(page: Page): Promise<void> {
  const verdicts = await page
    .getByTestId('line-views')
    .locator('li[data-view-id]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-verdict')));
  for (const verdict of verdicts) expect(SHOWN_VERDICTS).toContain(verdict);
}

test.describe('the Line on home (spec 6.3)', () => {
  test('E1: before any keystroke home shows the example run; one character replaces it (acceptance 12)', async ({
    page,
  }) => {
    await openHome(page);
    const line = page.getByTestId('line');
    await expect(line).toHaveAttribute('data-example', 'true');
    await expect(page.getByTestId('line-example')).toHaveText(lineText('example'));
    await expect(view(page, 'graph').locator('canvas').first()).toBeVisible();
    await expect(view(page, 'roots')).toHaveAttribute('data-verdict', 'proved');
    await expect(view(page, 'roots')).toContainText(message('witness.verdict.proved.label'));
    const input = page.locator('#line-input');
    await expect(input).toHaveValue('');
    await expect(input).toHaveAttribute('placeholder', lineText('input.placeholder'));
    await input.pressSequentially('x');
    await expect(page.getByTestId('line-example')).toBeHidden();
    await expect(line).toHaveAttribute('data-example', 'false');
  });

  test('E2: the cubic shows a graph, the roots 0, 1, 2 and a derivative, each sealed; the markers are the roots (acceptance 7)', async ({
    page,
  }) => {
    await openHome(page);
    await typeLine(page, 'x^3 - 3x^2 + 2x');
    await expect(view(page, 'graph').locator('canvas').first()).toBeVisible();
    await expect(view(page, 'roots')).toHaveAttribute('data-verdict', 'proved');
    await expect(view(page, 'roots')).toContainText(message('witness.verdict.proved.label'));
    expect(await rootValues(page)).toEqual([0, 1, 2]);
    // The printed derivative is the producer's and is not pinned (spec:1750); its seal is.
    await expect(view(page, 'derivative')).toHaveAttribute('data-verdict', 'proved');
    await expect(view(page, 'derivative')).toContainText(message('witness.verdict.proved.label'));
    const markers = (await page.getByTestId('graph-markers').getAttribute('data-markers')) ?? '';
    expect(markers.split(',').map(Number)).toEqual(await rootValues(page));
    await expectOnlyShownVerdicts(page);
  });

  test('E3: `sin 30` is read as a function call and is 0.5 in degrees', async ({ page }) => {
    // The calculator store's angle mode defaults to 'deg' (spec 4.3 Angle unit; ruling 103).
    await openHome(page);
    await typeLine(page, 'sin 30');
    await expect(
      page.getByTestId('line-read-as').locator('[data-rewrite-reason="function-space"]'),
    ).toHaveCount(1);
    await expect(view(page, 'value').getByTestId('value-plain')).toHaveText('0.5');
    await expect(
      page.getByTestId('line-assumptions').locator('[data-assumption="angle.degrees"]'),
    ).toHaveText(lineText('angle.deg'));
    await expectOnlyShownVerdicts(page);
  });

  test('E4: in degrees, `sin(x) = 1/2` runs in radians and finds the root near 0.5236', async ({
    page,
  }) => {
    await openHome(page);
    await typeLine(page, 'sin(x) = 1/2');
    await expect(
      page.getByTestId('line-assumptions').locator('[data-assumption="angle.radians"]'),
    ).toHaveText(lineText('angle.rad'));
    const roots = await rootValues(page);
    expect(roots.some((root) => Math.abs(root - Math.PI / 6) < 1e-3)).toBe(true);
    await expectOnlyShownVerdicts(page);
  });

  test('E5: `1,5` shows the decimal-comma hint and no views', async ({ page }) => {
    await openHome(page);
    await typeLine(page, '1,5', 'error');
    const error = page.getByTestId('line-error');
    await expect(error).toHaveAttribute('data-error-code', 'decimal-comma');
    // hint = the input with that comma replaced by a point (spec:1052 step 8).
    await expect(error).toContainText(lineText('errors.decimal-comma', { hint: '1.5' }));
    await expect(page.locator('[data-testid="line-views"] li').visible()).toHaveCount(0);
  });

  test('E6: `/` from the page body focuses the Line', async ({ page }) => {
    await openHome(page);
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await page.keyboard.press('/');
    await expect(page.locator('#line-input')).toBeFocused();
    await expect(page.locator('#line-input')).toHaveValue('');
  });

  test('E7: Escape clears a non-empty Line', async ({ page }) => {
    await openHome(page);
    const input = page.locator('#line-input');
    await input.pressSequentially('2+');
    await expect(input).toHaveValue('2+');
    await input.press('Escape');
    await expect(input).toHaveValue('');
  });

  test('Y2: six quick characters give one announcement in the polite region (spec 4.5)', async ({
    page,
  }) => {
    // The fake clock comes before the page loads (time still flows); runFor below fires the held timer.
    await page.clock.install();
    await openHome(page);
    // The example run announces nothing (4.3 Empty); record every later non-empty change.
    await page.locator('#line-status').evaluate((region) => {
      const heard: string[] = [];
      Reflect.set(window, '__lineHeard', heard);
      new MutationObserver(() => {
        const text = region.textContent?.trim() ?? '';
        if (text !== '' && text !== heard.at(-1)) heard.push(text);
      }).observe(region, { childList: true, characterData: true, subtree: true });
    });
    // Hold the clock while typing, so the 80 ms trailing debounce (LINE_DEBOUNCE_MS) cannot fire between two keys
    // however slowly the browser receives them: the six characters make exactly one run.
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
    await page.locator('#line-input').pressSequentially('x^2+2x', { delay: 15 });
    await page.clock.resume();
    const line = page.getByTestId('line');
    await expect(line).toHaveAttribute('data-example', 'false');
    await expect(line).toHaveAttribute('data-line-status', 'settled', RUN_TIMEOUT);
    // The announcement is a later commit than `settled` (an effect, then a timer): WebKit lands it about 60 ms and
    // Firefox about 130 ms after the attribute, so wait for it before reading.
    await expect(page.locator('#line-status')).not.toBeEmpty();
    // LINE_ANNOUNCE_MIN_INTERVAL_MS is 1000 (E12): fire any announcement the throttle still holds.
    await page.clock.runFor(1_500);
    const heard = await page.evaluate(() => Reflect.get(window, '__lineHeard') as string[]);
    expect(heard).toHaveLength(1);
  });

  test('acceptance 1: a run makes no request to an API route or the GraphQL endpoint', async ({
    page,
  }) => {
    await openHome(page);
    const serverCalls: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/')) serverCalls.push(request.url());
    });
    // GraphQL is the same-origin /api/graphql (lib/graphql/client.ts, the HttpLink
    // uri): one rule covers both.
    await page.route('**/api/**', (route) => route.abort());
    await typeLine(page, 'x^3 - 3x^2 + 2x');
    await expect(view(page, 'roots')).toHaveAttribute('data-verdict', 'proved');
    expect(serverCalls).toEqual([]);
  });

  test('acceptance 2: a withheld view is named in the withheld note and shows no value', async ({
    page,
  }) => {
    await openHome(page);
    // Spec 6.3 row: `sqrt(10^16+1) - 10^8` is never checked, so its value view is withheld.
    await typeLine(page, 'sqrt(10^16+1) - 10^8');
    await expect(view(page, 'value')).toHaveCount(0);
    const item = page.getByTestId('line-withheld').locator('[data-withheld-view="value"]');
    await expect(item).toHaveCount(1);
    expect(['unverified', 'refuted']).toContain(await item.getAttribute('data-withheld-reason'));
    expect((await item.textContent()) ?? '').not.toMatch(/\d/);
    await expectOnlyShownVerdicts(page);
  });

  test('acceptance 6: `x(x-1)(x-2)` is read as a product, shown and in the input description', async ({
    page,
  }) => {
    await openHome(page);
    await typeLine(page, 'x(x-1)(x-2)');
    await expect(
      page.getByTestId('line-read-as').locator('[data-rewrite-reason="implicit-multiply"]').first(),
    ).toBeVisible();
    // messagePattern is anchored; the description holds more than the rewrite sentence.
    const rewrite = new RegExp(
      messagePattern('line.rewrites.implicit-multiply').source.slice(1, -1),
    );
    await expect(page.locator('#line-input')).toHaveAccessibleDescription(rewrite);
  });

  test('R13: an input three lines wide makes the textarea taller', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openHome(page);
    const input = page.locator('#line-input');
    const before = await input.evaluate((el) => el.getBoundingClientRect().height);
    const { perLine, lineHeight } = await input.evaluate((el) => {
      const style = getComputedStyle(el);
      const context = document.createElement('canvas').getContext('2d');
      if (!context) throw new Error('no 2d canvas');
      // The `font` shorthand computes to '' in some engines: build it from its longhands.
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const inner =
        el.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight);
      const size = Number.parseFloat(style.fontSize);
      const line = Number.parseFloat(style.lineHeight);
      return {
        perLine: Math.floor(inner / (context.measureText('1+').width / 2)),
        lineHeight: Number.isNaN(line) ? 1.2 * size : line,
      };
    });
    // At least three full lines of `1+1+...`, far below the 500-character `too-long` limit (spec:1052).
    await input.fill(`${'1+'.repeat(Math.ceil((3 * perLine) / 2) + 2)}1`);
    await expect
      .poll(() => input.evaluate((el) => el.getBoundingClientRect().height))
      .toBeGreaterThanOrEqual(before + 2 * lineHeight - 1);
  });

  test('R10: with WebGPU enabled the example Graph view is not blank (chromium)', async ({
    browserName,
    playwright,
    baseURL,
  }) => {
    test.skip(browserName !== 'chromium', 'R10 is the chromium WebGPU path (spec 8 R10)');
    // A browser of its own: launch flags given through test.use would reach firefox and webkit too.
    const args = [
      '--enable-unsafe-webgpu',
      ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : ['--enable-features=Vulkan']),
    ];
    // channel 'chromium': the full build in new headless mode, not the headless shell (playwright-core types.d.ts).
    const browser = await playwright.chromium.launch({ args, channel: 'chromium' });
    try {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        ...(baseURL === undefined ? {} : { baseURL }),
      });
      const page = await context.newPage();
      // A context of its own is outside the cspGuard fixture (e2e/test.ts).
      await collectCspViolations(page);
      await page.goto('/');
      await expect(page.getByTestId('line')).toHaveAttribute(
        'data-line-status',
        'settled',
        RUN_TIMEOUT,
      );
      const hasAdapter = await page.evaluate(async () => {
        const gpu = Reflect.get(navigator, 'gpu') as
          | { requestAdapter(): Promise<unknown> }
          | undefined;
        return gpu !== undefined && (await gpu.requestAdapter()) !== null;
      });
      test.skip(!hasAdapter, 'this chromium exposes no WebGPU adapter, so R10 cannot be observed');
      // The renderer draws into the last canvas (a spent one keeps its place before it,
      // Plot2D.tsx, createFallbackCanvas).
      const canvas = view(page, 'graph').locator('canvas').last();
      await expect(canvas).toBeVisible(RUN_TIMEOUT);
      // Visible on the mount frame; the renderer initializes asynchronously before its first draw
      // (Plot2D.tsx,
      // initRenderer), so the screenshot is polled until it holds ink or the timeout ends.
      // CANVAS_ONLY hides the DOM laid over the canvas and its border, which read as ink on a blank canvas,
      // and turns transitions off: without reduced motion a transition on `visibility` keeps painting.
      await expect
        .poll(
          async () => inkedFraction(page, await canvas.screenshot({ style: CANVAS_ONLY })),
          RUN_TIMEOUT,
        )
        .toBeGreaterThan(0.005);
      expect(await cspViolations(page)).toEqual([]);
    } finally {
      await browser.close();
    }
  });

  test('T8-1: the install prompt is elevated as an overlay, with a 1 px border (ruling 105 c)', async ({
    page,
  }) => {
    await openHome(page);
    // The prompt shows on the browser's beforeinstallprompt (install-pwa.tsx, the
    // beforeinstallprompt effect); a fresh
    // context has no recent dismissal. InstallPWA is a client-only dynamic import
    // (_components/home-calculator.tsx,
    // InstallPWA), so the event is sent again until its listener has mounted.
    const panel = page.locator('aside[aria-labelledby="install-pwa-title"] > div').first();
    await expect(async () => {
      await page.evaluate(() =>
        window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })),
      );
      await expect(panel).toBeVisible({ timeout: 1_000 });
    }).toPass(RUN_TIMEOUT);
    await expect(panel).toHaveCSS('border-top-width', '1px');
    expect(await panel.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none');
  });

  test('CLS: a cold load of home shifts its layout by less than 0.1 while the example lands (register row 34)', async ({
    browser,
    browserName,
    baseURL,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'layout-shift entries (the Layout Instability API) exist only in Chromium; Firefox and WebKit have no such entry type',
    );
    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
    ]) {
      const context = await browser.newContext({
        viewport,
        ...(baseURL === undefined ? {} : { baseURL }),
      });
      try {
        // Layout shifts without recent input, summed from the first paint on.
        await context.addInitScript(() => {
          Reflect.set(globalThis, '__lineCls', 0);
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (!('value' in entry) || typeof entry.value !== 'number') continue;
              if ('hadRecentInput' in entry && entry.hadRecentInput === true) continue;
              Reflect.set(
                globalThis,
                '__lineCls',
                Number(Reflect.get(globalThis, '__lineCls')) + entry.value,
              );
            }
          }).observe({ type: 'layout-shift', buffered: true });
        });
        const page = await context.newPage();
        // A context of its own is outside the cspGuard fixture (e2e/test.ts).
        await collectCspViolations(page);
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        await page.goto('/en');
        await expect(page.getByTestId('line')).toHaveAttribute(
          'data-line-status',
          'settled',
          RUN_TIMEOUT,
        );
        // The fonts' swap and the frame after the last view are part of the load.
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
        });
        const cls = await page.evaluate(() => Number(Reflect.get(globalThis, '__lineCls')));
        expect(cls, `CLS at ${viewport.width}x${viewport.height}`).toBeLessThan(0.1);
        expect(await cspViolations(page)).toEqual([]);
      } finally {
        await context.close();
      }
    }
  });

  test('W: the example runs in the compute worker, and no worker failure is logged (register row 38)', async ({
    page,
  }) => {
    const failures: string[] = [];
    page.on('console', (entry) => {
      if (
        (entry.type() === 'error' || entry.type() === 'warning') &&
        /Failed to initialize compute worker|keeps failing/.test(entry.text())
      )
        failures.push(entry.text());
    });
    await openHome(page);
    // page.workers() lists dedicated workers only, never the service worker (playwright-core types.d.ts).
    expect(page.workers().length).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });
});
