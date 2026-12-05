import type { Page } from '@playwright/test';
import { collectCspViolations, cspViolations } from './csp-probe';
import inputs from './fixtures/line-inputs.json';
import { expect, test } from './test';

/**
 * The Line's latency (spec 6.3 Performance, P8, acceptance 4). The gate: over the 20 inputs of
 * fixtures/line-inputs.json, the p75 of `line:first-view` minus the last `line:input` mark before
 * the run (keystroke to first view, debounce included) is at most 150 ms. Benchmarks, reported
 * and never gating: the p75 of `line:first-view` minus `line:run` (target 70 ms), and both p75
 * values with STIX Two Math not yet loaded. The example run marks no `line:input` and is never a
 * sample. Nothing here emulates reduced motion or waits for an axe settle before measuring.
 */

const GATE_P75_MS = 150;
const DISPATCH_TARGET_MS = 70;
const TYPE_DELAY_MS = 30; // under the 80 ms debounce: one run per input
const RUN_TIMEOUT = { timeout: 20_000 } as const;

interface Mark {
  readonly name: string;
  readonly startTime: number;
}
interface Sample {
  readonly input: string;
  readonly keystrokeMs: number;
  readonly dispatchMs: number;
}

/** Nearest-rank percentile: the value at rank ceil(p * n) of the ascending list. */
function percentile(values: readonly number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const value = sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
  if (value === undefined) throw new Error('percentile of an empty list');
  return value;
}

async function marks(page: Page): Promise<Mark[]> {
  return page.evaluate(() =>
    performance.getEntriesByType('mark').map(({ name, startTime }) => ({ name, startTime })),
  );
}

async function openHome(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('line')).toHaveAttribute(
    'data-line-status',
    'settled',
    RUN_TIMEOUT,
  );
  // Ruling 130: the example run (settled on mount, before any keystroke) sets no `line:input` mark.
  expect((await marks(page)).filter((mark) => mark.name.startsWith('line:input:'))).toEqual([]);
}

/** Clears the Line, types each input and takes one sample from the run that settles. */
async function measure(page: Page): Promise<Sample[]> {
  const line = page.getByTestId('line');
  const input = page.locator('#line-input');
  const samples: Sample[] = [];
  for (const text of inputs) {
    // The first input starts on the example run (status `settled`, the textarea already empty):
    // filling '' there fires no input event, so only a non-empty field is cleared; the first
    // keystroke then ends the example run (E12), and each later input starts from `empty`.
    if ((await input.inputValue()) !== '') {
      await input.fill('');
      await expect(line).toHaveAttribute('data-line-status', 'empty', RUN_TIMEOUT);
    }
    await input.pressSequentially(text, { delay: TYPE_DELAY_MS });
    await expect(line).toHaveAttribute('data-line-status', 'settled', RUN_TIMEOUT);
    const run = (await marks(page)).filter((mark) => mark.name.startsWith('line:run:')).at(-1);
    if (run === undefined) throw new Error(`no line:run mark after typing ${text}`);
    const firstViewName = `line:first-view:${run.name.slice('line:run:'.length)}`;
    // line:first-view is marked in an effect after the commit that shows the view (E12).
    await expect
      .poll(async () => (await marks(page)).some((mark) => mark.name === firstViewName), {
        message: `${text} showed no view (a withheld-only input cannot be a sample)`,
      })
      .toBe(true);
    const all = await marks(page);
    const firstView = all.find((mark) => mark.name === firstViewName);
    const inputMarks = all.filter((mark) => mark.name.startsWith('line:input:'));
    const lastInput = inputMarks.filter((mark) => mark.startTime <= run.startTime).at(-1);
    if (firstView === undefined || lastInput === undefined) {
      throw new Error(`incomplete marks for ${text}`);
    }
    // Ruling 130: the browser's own order of the marks is line:input -> line:run -> line:first-view:
    // the run that settled follows the input's last keystroke (no line:input mark comes after it).
    expect(inputMarks.at(-1)?.name, `${text}: line:run after the last line:input`).toBe(
      lastInput.name,
    );
    expect(firstView.startTime, `${text}: line:first-view after line:run`).toBeGreaterThanOrEqual(
      run.startTime,
    );
    samples.push({
      input: text,
      keystrokeMs: firstView.startTime - lastInput.startTime,
      dispatchMs: firstView.startTime - run.startTime,
    });
  }
  return samples;
}

/** Records one condition's numbers on the test (the HTML and JSON reports carry them). */
async function report(condition: 'warm' | 'cold', samples: readonly Sample[]): Promise<number> {
  const keystrokeP75 = percentile(
    samples.map((sample) => sample.keystrokeMs),
    0.75,
  );
  const dispatchP75 = percentile(
    samples.map((sample) => sample.dispatchMs),
    0.75,
  );
  const summary = {
    condition,
    keystrokeP75,
    gateMs: GATE_P75_MS,
    dispatchP75,
    dispatchTargetMs: DISPATCH_TARGET_MS,
    samples,
  };
  test.info().annotations.push({ type: 'line-performance', description: JSON.stringify(summary) });
  await test.info().attach(`line-performance-${condition}.json`, {
    body: JSON.stringify(summary, null, 2),
    contentType: 'application/json',
  });
  return keystrokeP75;
}

/** The STIX Two Math face of the page: the family `--font-stix-math` names and the URL of its file. */
async function stixFace(page: Page): Promise<{ family: string; url: string } | null> {
  return page.evaluate(() => {
    const unquote = (text: string) => text.replaceAll('"', '').replaceAll("'", '').trim();
    const family = unquote(
      getComputedStyle(document.documentElement)
        .getPropertyValue('--font-stix-math')
        .split(',')[0] ?? '',
    );
    for (const sheet of document.styleSheets) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of rules) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        if (unquote(rule.style.getPropertyValue('font-family')) !== family) continue;
        const src = /url\(["']?([^"')]+)/.exec(rule.style.getPropertyValue('src'))?.[1];
        if (src !== undefined)
          return { family, url: new URL(src, sheet.href ?? location.href).href };
      }
    }
    return null;
  });
}

test.describe('the Line performance gate (spec 6.3, P8)', () => {
  // One worker, in order: the gate never measures beside the benchmark's page (playwright.config.ts
  // sets fullyParallel), and it measures only in a one-worker run, so no other spec file runs
  // beside it (the nightly runs every spec with CI's two workers and skips the gate). A retried
  // gate could pass on a lucky second run (CI sets retries: 2 in playwright.config.ts). Each case
  // types about 200 characters and waits 20 runs: 120 s, not 30 s.
  test.describe.configure({ mode: 'default', retries: 0, timeout: 120_000 });

  test('PF: p75 keystroke to first view is at most 150 ms over the 20 inputs', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'the performance gate runs in chromium (spec 6.3)');
    test.skip(
      test.info().config.workers !== 1,
      'the gate measures only in a one-worker run (the line-e2e step and Step 4 pass --workers=1)',
    );
    expect(inputs).toHaveLength(20);
    await openHome(page);
    const keystrokeP75 = await report('warm', await measure(page));
    expect(keystrokeP75).toBeLessThanOrEqual(GATE_P75_MS);
  });

  test('PF benchmarks: the same numbers with STIX Two Math not yet loaded (never gating)', async ({
    page,
    browser,
    browserName,
    baseURL,
  }) => {
    test.skip(browserName !== 'chromium', 'the benchmarks run in chromium (spec 6.3)');
    await openHome(page);
    const face = await stixFace(page);
    if (face === null) throw new Error('no @font-face for --font-stix-math on home');
    const context = await browser.newContext(baseURL === undefined ? {} : { baseURL });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    // The file is requested and left unanswered until the end: cold for every keystroke.
    await context.route(face.url, async (route) => {
      await held;
      await route.continue();
    });
    try {
      const cold = await context.newPage();
      // A context of its own is outside the cspGuard fixture (e2e/test.ts).
      await collectCspViolations(cold);
      await openHome(cold);
      expect(
        await cold.evaluate((family) => document.fonts.check(`16px "${family}"`), face.family),
      ).toBe(false);
      await report('cold', await measure(cold));
      expect(await cspViolations(cold)).toEqual([]);
    } finally {
      release();
      await context.close();
    }
  });
});
