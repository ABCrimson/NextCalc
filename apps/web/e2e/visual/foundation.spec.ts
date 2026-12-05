import { existsSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { settleForAxe } from '../a11y-settle';
import { AUTH_ENV_SKIP_REASON, AUTH_TAG, hasAuthEnv } from '../auth-state';
import { CANVAS_ONLY, inkedFraction } from '../canvas-ink';
import { DB_TAG } from '../database';
import { localeMessage, message, messagePattern } from '../messages';
import { en } from '../nav-locators';
import { expect, test } from '../test';

/** The spec's five pages (6.2); `/settings` is protected, so it runs signed in (see below). */
const SIGNED_OUT_PAGES = ['/', '/solver', '/plot', '/forum'] as const;
const SCHEMES = ['light', 'dark'] as const;
type Scheme = (typeof SCHEMES)[number];
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
] as const;
const SHOT = { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.01 } as const;
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
/** Reduced motion runs every transition once in 0.01 ms, so it lands on its end state (globals.css, the reduced-motion rule). */
const INSTANT_MS = 0.01;

function slug(route: string): string {
  return route === '/' ? 'home' : route.slice(1).replaceAll('/', '-');
}

/**
 * The stored theme is the `theme` cookie (lib/theme-constants.ts): the server reads it for
 * `data-theme` and the inline `color-scheme`, and the init script falls back to the OS scheme
 * only without it. `os` is the emulated `prefers-color-scheme`.
 */
async function useScheme(
  context: BrowserContext,
  page: Page,
  baseURL: string | undefined,
  stored: Scheme,
  os: Scheme = stored,
): Promise<void> {
  if (!baseURL) throw new Error('playwright.config.ts must set use.baseURL');
  await context.addCookies([{ name: 'theme', value: stored, url: baseURL }]);
  await page.emulateMedia({ colorScheme: os });
}

/** Paints a theme the way the toggle does (lib/theme.ts): `data-theme` and the inline `color-scheme`. */
async function paintTheme(page: Page, theme: Scheme): Promise<void> {
  await page.evaluate((value) => {
    document.documentElement.setAttribute('data-theme', value);
    document.documentElement.style.colorScheme = value;
  }, theme);
}

/**
 * Screenshot against a reviewed baseline. Baselines carry the platform suffix; under CI a
 * platform with no reviewed baseline skips, naming the missing file, instead of writing one.
 */
async function shot(page: Page, name: string): Promise<void> {
  const baseline = test.info().snapshotPath(name, { kind: 'screenshot' });
  test.skip(
    Boolean(process.env['CI']) && !existsSync(baseline),
    `no reviewed baseline: ${baseline}`,
  );
  await expect(page).toHaveScreenshot(name, SHOT);
}

/** `shot` for one element, with the same CI skip when no reviewed baseline exists. */
async function shotOf(target: Locator, name: string): Promise<void> {
  const baseline = test.info().snapshotPath(name, { kind: 'screenshot' });
  test.skip(
    Boolean(process.env['CI']) && !existsSync(baseline),
    `no reviewed baseline: ${baseline}`,
  );
  await expect(target).toHaveScreenshot(name, SHOT);
}

async function severeViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id} (${violation.impact}): ${violation.nodes.length} nodes`);
}

interface FaceReport {
  readonly family: string;
  readonly loadedFaces: number;
  readonly check: boolean;
}

/** Loads `sample` in the first family of a next/font variable and reports what covered it. */
async function faceFor(page: Page, variable: string, sample: string): Promise<FaceReport> {
  return page.evaluate(
    async ([name, text]) => {
      const family =
        getComputedStyle(document.documentElement)
          .getPropertyValue(name)
          .split(',')
          .at(0)
          ?.trim() ?? '';
      if (family === '') return { family, loadedFaces: 0, check: false };
      const font = `16px ${family}`;
      const faces = await document.fonts.load(font, text);
      return {
        family,
        loadedFaces: faces.filter((face) => face.status === 'loaded').length,
        check: document.fonts.check(font, text),
      };
    },
    [variable, sample] as const,
  );
}

function unquote(family: string): string {
  return family.replaceAll('"', '').replaceAll("'", '').trim();
}

async function bodyPaint(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

/** Opens the palette on a hydrated home page (the example run settles only after hydration). */
async function openPalette(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('line')).toHaveAttribute('data-line-status', 'settled');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('dialog')).toBeVisible();
}

/** Opens the home Keypad disclosure after hydration (it is closed above 40rem, ruling 92). */
async function openKeypad(page: Page): Promise<void> {
  await expect(page.getByTestId('line')).toHaveAttribute('data-line-status', 'settled');
  const disclosure = page.getByTestId('keypad-disclosure');
  if (!(await disclosure.evaluate((el) => (el as HTMLDetailsElement).open))) {
    await disclosure.locator('summary').click();
  }
}

/** Longest transition duration on the open palette surface, in ms. */
async function paletteTransitionMs(page: Page): Promise<number> {
  await openPalette(page);
  return popTransitionMs(page.getByRole('dialog'));
}

/** Longest transition duration on an open overlay surface that carries `pop`, in ms. */
async function popTransitionMs(surface: Locator): Promise<number> {
  await expect(surface).toHaveClass(/(?:^|\s)pop(?:\s|$)/);
  return surface.evaluate((el) =>
    Math.max(
      ...getComputedStyle(el)
        .transitionDuration.split(',')
        .map((part) => part.trim())
        .map((part) =>
          part.endsWith('ms') ? Number.parseFloat(part) : Number.parseFloat(part) * 1000,
        ),
    ),
  );
}

/**
 * The `--dur-pop` a `pop` surface computes, in ms: the duration its closing `pop-out` animation
 * is declared with (globals.css). Under reduced motion the global rule still runs it in INSTANT_MS.
 */
async function popExitMs(surface: Locator): Promise<number> {
  await expect(surface).toHaveClass(/(?:^|\s)pop(?:\s|$)/);
  return surface.evaluate((el) => {
    const value = getComputedStyle(el).getPropertyValue('--dur-pop').trim();
    return value.endsWith('ms') ? Number.parseFloat(value) : Number.parseFloat(value) * 1000;
  });
}

/**
 * The computed value a CSS colour expression resolves to on this page, read from a probe
 * element, so a rendered colour is compared with a token in the same serialisation.
 */
async function tokenColour(page: Page, expression: string): Promise<string> {
  return page.evaluate((value) => {
    const probe = document.createElement('div');
    probe.style.color = value;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }, expression);
}

/** WCAG 2 contrast ratio of two opaque computed colours, rasterised to sRGB through a canvas. */
async function contrastOf(page: Page, foreground: string, background: string): Promise<number> {
  return page.evaluate(
    ([fg, bg]) => {
      const context = document.createElement('canvas').getContext('2d', {
        willReadFrequently: true,
      });
      if (!context) throw new Error('no 2d canvas');
      const luminance = (colour: string): number => {
        context.fillStyle = '#010203';
        context.fillStyle = colour;
        if (context.fillStyle === '#010203') throw new Error(`canvas cannot parse ${colour}`);
        context.clearRect(0, 0, 1, 1);
        context.fillRect(0, 0, 1, 1);
        const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
        const linear = (channel: number): number => {
          const c = channel / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      };
      const [high, low] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
      return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
    },
    [foreground, background] as const,
  );
}

/** The opacity an element is painted with: its own times every ancestor's. */
function effectiveOpacity(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    let product = 1;
    for (let node: Element | null = el; node; node = node.parentElement) {
      product *= Number.parseFloat(getComputedStyle(node).opacity);
    }
    return product;
  });
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function computed(locator: Locator, property: 'borderTopColor' | 'backgroundColor') {
  return locator.evaluate((el, key) => getComputedStyle(el)[key], property);
}

/**
 * The share of a canvas screenshot's pixels that differ by more than 24 in a channel from the
 * screenshot's most common colour. The forced-colours cases measure ink this way, not with
 * `inkedFraction`, whose paper reference is the first pixel: the canvas's rounded corner leaves
 * that pixel showing the page behind it, which is Canvas under forced colours, so a canvas filled
 * edge to edge with CanvasText (the blank canvas of ruling 144) measured 0.996 on `/` and 0.998
 * on `/plot` against it.
 */
async function inkAgainstMostCommon(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('no 2d canvas');
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const counts = new Map<number, number>();
    for (let i = 0; i < data.length; i += 4) {
      const key = ((data[i] ?? 0) << 16) | ((data[i + 1] ?? 0) << 8) | (data[i + 2] ?? 0);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    let paper = 0;
    let most = -1;
    for (const [key, count] of counts) {
      if (count > most) [paper, most] = [key, count];
    }
    const [r0, g0, b0] = [paper >> 16, (paper >> 8) & 255, paper & 255];
    let inked = 0;
    for (let i = 0; i < data.length; i += 4) {
      const differs =
        Math.abs((data[i] ?? 0) - r0) > 24 ||
        Math.abs((data[i + 1] ?? 0) - g0) > 24 ||
        Math.abs((data[i + 2] ?? 0) - b0) > 24;
      if (differs) inked += 1;
    }
    return inked / (data.length / 4);
  }, png.toString('base64'));
}

test.describe('S2 foundation (spec 6.2)', () => {
  test.skip(
    ({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
    'baselines and font checks are chromium desktop only (spec 6.2)',
  );

  for (const scheme of SCHEMES) {
    for (const route of SIGNED_OUT_PAGES) {
      for (const viewport of VIEWPORTS) {
        test(`screenshot ${route} ${scheme} ${viewport.name}`, async ({
          context,
          page,
          baseURL,
        }) => {
          await useScheme(context, page, baseURL, scheme);
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await page.goto(route);
          await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
          await expect(page.locator('#main-content')).toBeVisible();
          if (route === '/') {
            // The example run (spec 4.3 Empty) settles only after hydration: wait for its graph
            // and seal before the settle window, so the baseline never catches a half-drawn Line.
            await expect(page.getByTestId('line')).toHaveAttribute('data-line-status', 'settled', {
              timeout: 20_000,
            });
          }
          await settleForAxe(page);
          await shot(page, `${slug(route)}-${scheme}-${viewport.name}.png`);
          if (route === '/') {
            const roots = page.getByTestId('line-views').locator('li[data-view-id="roots"]');
            await expect(roots).toHaveAttribute('data-verdict', 'proved');
            await shotOf(roots, `home-roots-${scheme}-${viewport.name}.png`);
            const fullPage = test
              .info()
              .outputPath(`${slug(route)}-${scheme}-${viewport.name}-full-page.png`);
            await page.screenshot({
              path: fullPage,
              fullPage: true,
              animations: 'disabled',
              caret: 'hide',
            });
            await test
              .info()
              .attach('full page, review only', { path: fullPage, contentType: 'image/png' });
          }
        });
      }

      test(`axe ${route} ${scheme}: no serious or critical violation`, async ({
        context,
        page,
        baseURL,
      }) => {
        await useScheme(context, page, baseURL, scheme);
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        await expect(page.locator('#main-content')).toBeVisible();
        if (route === '/') {
          // Acceptance 11 is about the Line: scan it settled, with the example's views and seals drawn.
          await expect(page.getByTestId('line')).toHaveAttribute('data-line-status', 'settled', {
            timeout: 20_000,
          });
        }
        await settleForAxe(page);
        expect(await severeViolations(page)).toEqual([]);
      });
    }

    test(`axe / with the receipt and the values open ${scheme}: no serious or critical violation`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      await expect(page.locator('#main-content')).toBeVisible();
      await expect(page.getByTestId('line')).toHaveAttribute('data-line-status', 'settled', {
        timeout: 20_000,
      });
      // The example's Roots receipt and the Graph's value table are closed by default: open both,
      // so the scan covers their bodies too.
      const roots = page.getByTestId('line-views').locator('li[data-view-id="roots"]');
      // The receipt is a <details>: its summary carries the "Show receipt" text.
      await roots.getByText('Show receipt').click();
      await expect(roots.locator('details')).toHaveAttribute('open', '');
      await page.getByRole('button', { name: 'Show values' }).click();
      await expect(page.getByRole('button', { name: 'Hide values' })).toBeVisible();
      await settleForAxe(page);
      expect(await severeViolations(page)).toEqual([]);
    });

    test(`axe /solver solved ${scheme}: no serious or critical violation (spec 4.5, WL-7)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/solver');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      const panel = page.getByRole('tabpanel');
      await panel.getByRole('textbox').fill('x^3 - 3*x^2 + 2*x = 0');
      await panel.getByRole('button', { name: message('solver.showSteps'), exact: true }).click();
      await expect(
        page.getByRole('status', { name: new RegExp(message('witness.verdict.proved.label')) }),
      ).toBeVisible({ timeout: 15_000 });
      await page.locator('details:has(li[data-check]) > summary').click();
      await settleForAxe(page);
      expect(await severeViolations(page)).toEqual([]);
    });

    test(`/plot ${scheme} under reduced motion: the canvas holds ink and the two swatches differ`, async ({
      context,
      page,
      baseURL,
    }) => {
      // Reduced motion from the first paint: globals.css then gives every element a 0.01 ms
      // transition, which the plot token probe (lib/plot/plot-theme.ts) must not read through.
      await useScheme(context, page, baseURL, scheme);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/plot');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      // A swatch input exists once the token theme has resolved (FunctionInput functionSwatchHex).
      const swatches = page.locator('#main-content input[type="color"]');
      await expect(swatches).toHaveCount(2);
      // Series 1 and 2 have different tokens; read through a transition both are the paper colour.
      const values = await swatches.evaluateAll((els) =>
        els.map((el) => (el instanceof HTMLInputElement ? el.value : '')),
      );
      expect(new Set(values).size).toBe(2);
      // The renderer draws into the last canvas of the plot (a spent one keeps its place before it).
      const canvas = page.locator('#main-content canvas').last();
      // CANVAS_ONLY hides the DOM laid over the canvas and its border, which read as ink on a blank
      // canvas, and turns transitions off, so nothing keeps painting through the hiding.
      await expect
        .poll(async () => inkedFraction(page, await canvas.screenshot({ style: CANVAS_ONLY })))
        .toBeGreaterThan(0.005);
    });

    for (const route of ['/', '/plot'] as const) {
      test(`${route} ${scheme} under forced colours: the canvas holds ink (ruling 144 a)`, async ({
        context,
        page,
        baseURL,
      }) => {
        // Forced colours force the token probe's colour to CanvasText; lib/plot/plot-theme.ts
        // then draws in the system colours, so the curve, axes and grid stand off the Canvas paper.
        await useScheme(context, page, baseURL, scheme);
        await page.emulateMedia({ forcedColors: 'active' });
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        // The renderer draws into the last canvas of the plot (a spent one keeps its place before it).
        const canvas = page.locator('#main-content canvas').last();
        // No reduced motion here: CANVAS_ONLY turns transitions off, without which the /plot
        // annotation toolbar's buttons keep painting through the hiding transition (on the blank
        // forced-colours canvas they measured 0.013, above the threshold, the canvas alone 0.002).
        await expect
          .poll(async () =>
            inkAgainstMostCommon(page, await canvas.screenshot({ style: CANVAS_ONLY })),
          )
          .toBeGreaterThan(0.005);
      });
    }

    test(`/solver hairlines are the rule token and the card dot ink-muted, ${scheme} (Task 2 review)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/solver');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      await settleForAxe(page);
      const rule = await tokenColour(page, 'var(--color-rule)');
      const ink = await tokenColour(page, 'var(--color-ink)');
      const main = page.locator('#main-content');
      const hairlines = {
        card: main.locator('div.group.border').first(),
        badge: main.locator('div.group.border p.rounded-full.border').first(),
        tips: main.locator('section[aria-labelledby="solver-tips-heading"] div.border').first(),
      };
      for (const [name, element] of Object.entries(hairlines)) {
        expect(await computed(element, 'borderTopColor'), name).toBe(rule);
      }
      expect(rule).not.toBe(ink);
      const dot = main.locator('div.group.border div.size-2.rounded-full').first();
      expect(await computed(dot, 'backgroundColor')).toBe(
        await tokenColour(page, 'var(--color-ink-muted)'),
      );
    });

    test(`/game-theory equilibrium P2 caption reads at 4.5:1 on its cell, ${scheme} (Task 10 review)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/game-theory');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      await page.getByRole('button', { name: message('gameTheory.findNashEquilibrium') }).click();
      const cell = page.getByLabel(/, Nash equilibrium$/).first();
      await expect(cell).toBeVisible({ timeout: 10_000 });
      await settleForAxe(page);
      const caption = cell.getByText(message('gameTheory.player2Short'), { exact: true });
      const ink = await caption.evaluate((el) => getComputedStyle(el).color);
      const fill = await computed(cell, 'backgroundColor');
      expect(await contrastOf(page, ink, fill)).toBeGreaterThanOrEqual(4.5);
    });

    test(`/worksheet editors draw the field boundary and an ink border on focus, ${scheme} (Task 11 review)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/worksheet');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      await settleForAxe(page);
      const field = await tokenColour(page, 'var(--color-field)');
      const ring = await tokenColour(page, 'var(--color-ring)');
      const paper = await tokenColour(page, 'var(--color-background)');
      // The math editor at rest, then focused (a textarea matches :focus-visible on focus).
      const math = page.getByRole('textbox', { name: / input$/ }).first();
      await expect(math).toBeVisible();
      await expect(math).toHaveCSS('border-top-color', field);
      await expect(math).toHaveCSS('background-color', paper);
      await math.focus();
      await expect(math).toHaveCSS('border-top-color', ring);
      // The markdown editor mounts focused and unmounts on blur (components/worksheet/cell.tsx),
      // so it is read in its focused state; it is the same Textarea primitive as the math editor.
      await page
        .getByRole('toolbar', { name: 'Add cell after cell 1', exact: true })
        .getByRole('button', { name: 'Add text cell after current cell', exact: true })
        .click();
      const markdown = page.getByRole('textbox', { name: / — markdown editor$/ }).first();
      if (!(await markdown.isVisible())) {
        await page
          .getByRole('button', { name: / — edit$/ })
          .first()
          .click();
      }
      await expect(markdown).toBeFocused();
      await expect(markdown).toHaveCSS('border-top-color', ring);
      await expect(markdown).toHaveCSS('background-color', paper);
      expect(field).not.toBe(ring);
    });
  }

  for (const scheme of SCHEMES) {
    for (const viewport of VIEWPORTS) {
      test(`screenshot / typed 2x+3=7 ${scheme} ${viewport.name} (spec 6.3)`, async ({
        context,
        page,
        baseURL,
      }) => {
        await useScheme(context, page, baseURL, scheme);
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto('/');
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        const line = page.getByTestId('line');
        await expect(line).toHaveAttribute('data-line-status', 'settled', { timeout: 20_000 });
        await page.locator('#line-input').fill('2x+3=7');
        await expect(line).toHaveAttribute('data-example', 'false');
        await expect(line).toHaveAttribute('data-line-status', 'settled', { timeout: 20_000 });
        await settleForAxe(page);
        await shot(page, `home-typed-${scheme}-${viewport.name}.png`);
        const roots = page.getByTestId('line-views').locator('li[data-view-id="roots"]');
        await expect(roots).toHaveAttribute('data-verdict', 'proved');
        await shotOf(roots, `home-typed-roots-${scheme}-${viewport.name}.png`);
      });
    }
  }

  for (const scheme of SCHEMES) {
    test(`/plot preset chips are ruled, not elevated, ${scheme} (register T8-3, ruling 105 c)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/plot');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      const chips = page.locator('#main-content button[aria-label^="Load "][aria-pressed]');
      const idle = chips.and(page.locator('[aria-pressed="false"]'));
      await expect(idle.first()).toBeVisible();
      await settleForAxe(page);
      const rule = await tokenColour(page, 'var(--color-rule)');
      const chip = idle.first();
      await expect(chip).toHaveCSS('border-top-width', '1px');
      await expect(chip).toHaveCSS('border-top-style', 'solid');
      await expect(chip).toHaveCSS('box-shadow', 'none');
      expect(await computed(chip, 'borderTopColor')).toBe(rule);
      // The pressed chip draws its edge in ink (PresetChip's active state).
      const label = await chip.getAttribute('aria-label');
      await chip.click();
      const pressed = page.locator(`#main-content button[aria-label="${label}"]`);
      await expect(pressed).toHaveAttribute('aria-pressed', 'true');
      const ink = await tokenColour(page, 'var(--color-foreground)');
      // The chip transitions its colours (transition-all duration-200): poll, do not read once.
      await expect.poll(() => computed(pressed, 'borderTopColor')).toBe(ink);
    });
  }

  for (const width of [375, 1024, 1440]) {
    test(`home content and nav share the page-gutter edge at ${width} px (Task 9 and 10 reviews)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expect(page.locator('#main-content')).toBeVisible();
      await settleForAxe(page);
      const edges = await page.evaluate(() => {
        const inner = (el: Element | null): number => {
          if (!el) return Number.NaN;
          return (
            el.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(el).paddingLeft)
          );
        };
        return {
          nav: inner(document.querySelector('nav .page-gutter')),
          content: document.querySelector('#main-content header')?.getBoundingClientRect().left,
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth,
        };
      });
      expect(edges.content, 'hero header left edge').toBeCloseTo(edges.nav, 1);
      expect(edges.scroll, 'no horizontal scroll').toBeLessThanOrEqual(edges.client);
    });
  }

  test('the display toolbar keeps the format tabs and the actions apart at 390 px (ruling 70)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const display = page.getByRole('region', { name: message('calc.display'), exact: true });
    // Page-rooted on purpose: a `has` locator is resolved inside each candidate element.
    const exportButton = page.getByRole('button', { name: message('calc.exportLabel') });
    const shareButton = page.getByRole('button', {
      name: message('calc.sharePanel.triggerLabel'),
    });
    await expect(display.getByRole('button', { name: message('calc.exportLabel') })).toBeVisible();
    await settleForAxe(page);
    const tabs = await display.getByRole('tablist').boundingBox();
    // The action group: the innermost box that holds both the Export and the Share trigger.
    const actions = await display
      .locator('div')
      .filter({ has: exportButton })
      .filter({ has: shareButton })
      .last()
      .boundingBox();
    if (!tabs || !actions) throw new Error('the tab list or the action group has no box');
    const overlap =
      tabs.x < actions.x + actions.width &&
      actions.x < tabs.x + tabs.width &&
      tabs.y < actions.y + actions.height &&
      actions.y < tabs.y + tabs.height;
    expect(overlap, `tabs ${JSON.stringify(tabs)} actions ${JSON.stringify(actions)}`).toBe(false);
  });

  test('/forum shows its header, filter bar and aside under reduced motion from load (ruling 66)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/forum');
    const parts = {
      header: page.getByRole('heading', { level: 1, name: message('forum.title'), exact: true }),
      filter: page.getByRole('searchbox', { name: message('forum.search'), exact: true }),
      aside: page.getByText(message('forum.popularTopics'), { exact: true }),
    };
    for (const [name, part] of Object.entries(parts)) {
      await expect(part, name).toBeVisible();
      // The opacity the part is painted with: its own times every ancestor's. Reduced motion
      // keeps Motion's opacity fade (MotionConfig reducedMotion="user"), so the entrance is
      // polled to its end; before 3fbcdbb it stayed at the server's inline opacity 0.
      await expect
        .poll(
          () =>
            part.evaluate((el) => {
              let product = 1;
              for (let node: Element | null = el; node; node = node.parentElement) {
                product *= Number.parseFloat(getComputedStyle(node).opacity);
              }
              return product;
            }),
          { message: name, timeout: 5_000 },
        )
        .toBe(1);
    }
  });

  test('/algorithms/dijkstra shows its title and visualizer under reduced motion from load (ruling 72)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/algorithms/dijkstra');
    const parts = {
      title: page.getByRole('heading', { level: 1 }),
      visualizer: page.locator('section').filter({
        has: page.getByRole('heading', {
          level: 2,
          name: message('algorithms.page.tryItYourself'),
          exact: true,
        }),
      }),
    };
    for (const [name, part] of Object.entries(parts)) {
      await expect(part, name).toHaveCount(1);
      // Polled: MotionConfig reducedMotion="user" keeps the opacity fade, so 1 is its end.
      // A part whose entrance props were dropped on the client keeps the server's opacity 0.
      await expect.poll(() => effectiveOpacity(part), { message: name, timeout: 5_000 }).toBe(1);
    }
  });

  test('/plot: no horizontal overflow at 360 px; the plot-type tabs scroll inside themselves (ruling 77)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/plot');
    await expect(page.locator('#main-content')).toBeVisible();
    await settleForAxe(page);
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, '/plot scrollWidth').toBeLessThanOrEqual(client);
    // Every trigger stays reachable by keyboard: End moves focus to the last one, which the
    // strip scrolls into its own visible box.
    const list = page.getByRole('tablist').first();
    await list.getByRole('tab', { selected: true }).focus();
    await page.keyboard.press('End');
    const last = list.getByRole('tab').last();
    await expect(last).toBeFocused();
    await expect
      .poll(async () => {
        const [strip, tab] = [await list.boundingBox(), await last.boundingBox()];
        if (!strip || !tab) return 'no box';
        return tab.x >= strip.x - 1 && tab.x + tab.width <= strip.x + strip.width + 1
          ? 'inside'
          : `tab ${JSON.stringify(tab)} strip ${JSON.stringify(strip)}`;
      })
      .toBe('inside');
  });

  test('/plot: three ArrowDown presses move the tick labels three times', async ({ page }) => {
    await page.goto('/plot');
    // The renderer draws into the last canvas of the plot (a spent one keeps its place before it);
    // the controller makes it focusable, and its arrow keys act only while it has focus.
    const canvas = page.locator('#main-content canvas[tabindex="0"]').last();
    // The tick-label layer names the visible ranges ("x from … to …, y from … to …").
    const summary = page.locator('#main-content [role="img"]:has([data-tick-axis])');
    await expect(summary).toHaveAttribute('aria-label', /y from/);
    await canvas.focus();
    const seen = [await summary.getAttribute('aria-label')];
    for (let press = 1; press <= 3; press++) {
      await page.keyboard.press('ArrowDown');
      await expect(summary, `after press ${press}`).not.toHaveAttribute(
        'aria-label',
        seen.at(-1) ?? '',
      );
      seen.push(await summary.getAttribute('aria-label'));
    }
    expect(new Set(seen).size).toBe(4);
  });

  for (const width of [390, 768, 1024, 1280]) {
    test(`/ at ${width} px: the shortcuts button and its tip cover no keypad key (rulings 78, 85)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await openKeypad(page);
      const keypad = page.getByRole('group', { name: message('calc.keyboard'), exact: true });
      await expect(keypad.getByRole('button').first()).toBeVisible();
      await settleForAxe(page);
      // A hidden button has no box and covers nothing (`includeHidden` still finds it).
      const button = await page
        .getByRole('button', {
          name: message('calc.shortcuts.openLabel'),
          exact: true,
          includeHidden: true,
        })
        .boundingBox();
      const keys = await keypad.getByRole('button').evaluateAll((els) =>
        els.map((el) => {
          const { x, y, width: w, height: h } = el.getBoundingClientRect();
          return { name: el.getAttribute('aria-label') ?? '', x, y, width: w, height: h };
        }),
      );
      const covered = button ? keys.filter((key) => intersects(button, key)) : [];
      expect(
        covered.map((key) => key.name),
        `button ${JSON.stringify(button)}`,
      ).toEqual([]);
      if (width >= 1024) {
        // The first-visit tip mounts 1.5 s after the keypad mounts, which is when openKeypad opens
        // the disclosure (settleForAxe has emulated reduced motion, so it only fades), and unmounts
        // 6 s later; measured while mounted. A tip hidden by its
        // breakpoint has no box and covers nothing (ruling 85).
        const tip = page.getByRole('status', {
          name: message('calc.shortcuts.tipLabel'),
          exact: true,
          includeHidden: true,
        });
        await expect(tip).toBeAttached();
        if (await tip.boundingBox()) await expect.poll(() => effectiveOpacity(tip)).toBe(1);
        const tipBox = await tip.boundingBox();
        const underTip = tipBox ? keys.filter((key) => intersects(tipBox, key)) : [];
        expect(
          underTip.map((key) => key.name),
          `tip ${JSON.stringify(tipBox)}`,
        ).toEqual([]);
      }
      if (width === 390) {
        // The `?` key still opens the dialog where the button is hidden; it acts only with focus
        // inside the keypad scope (ruling 106).
        await keypad.getByRole('button').first().focus();
        await page.keyboard.press('?');
        await expect(
          page.getByRole('dialog', { name: message('calc.shortcuts.title'), exact: true }),
        ).toBeVisible();
      }
    });
  }

  test('/ at 1280 px: the onboarding tip and its dismiss button lie inside the viewport (ruling 78)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await openKeypad(page);
    // The tip shows 1.5 s after the keypad mounts on a first visit and hides itself 6 s later.
    const tip = page.getByRole('status', { name: message('calc.shortcuts.tipLabel'), exact: true });
    await expect(tip).toBeVisible();
    const dismiss = page.getByRole('button', {
      name: message('calc.shortcuts.dismissTip'),
      exact: true,
    });
    const inside = (box: Box | null): string => {
      if (!box) return 'no box';
      return box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 800
        ? 'inside'
        : JSON.stringify(box);
    };
    await expect
      .poll(async () => inside(await tip.boundingBox()), { message: 'tip' })
      .toBe('inside');
    await expect
      .poll(async () => inside(await dismiss.boundingBox()), { message: 'dismiss' })
      .toBe('inside');
  });

  test('forced colours keep the selected tab apart from the others (ruling 81)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/plot');
    const list = page.getByRole('tablist').first();
    const active = list.locator('[role="tab"][data-state="active"]');
    const inactive = list.locator('[role="tab"][data-state="inactive"]').first();
    await expect(active).toBeVisible();
    const edge = (tab: Locator) => tab.evaluate((el) => getComputedStyle(el).borderBottomColor);
    const [on, off] = [await edge(active), await edge(inactive)];
    expect(on, `active ${on}, inactive ${off}`).not.toBe(off);
  });

  test('forced colours keep the Switch thumb apart from its track (ruling 81)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/algorithms/transformers');
    const root = page.getByRole('switch', {
      name: message('algorithms.transformer.config.heatmapToggleLabel'),
      exact: true,
    });
    await expect(root).toBeVisible();
    const thumb = root.locator('[data-slot="switch-thumb"]');
    const fill = (el: Locator) => el.evaluate((node) => getComputedStyle(node).backgroundColor);
    const [track, knob] = [await fill(root), await fill(thumb)];
    expect(knob, `thumb ${knob}, track ${track}`).not.toBe(track);
  });

  test('forced colours keep the pressed ToggleGroup item apart from the others (carry A5, ruling 89)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/fourier');
    const group = page.locator('[aria-labelledby="fourier-algorithm-label"]');
    const pressed = group.locator('[data-state="on"]');
    const unpressed = group.locator('[data-state="off"]').first();
    await expect(pressed).toBeVisible();
    await expect(unpressed).toBeVisible();
    const edge = (item: Locator) => item.evaluate((el) => getComputedStyle(el).borderTopColor);
    const [on, off] = [await edge(pressed), await edge(unpressed)];
    expect(on, `pressed ${on}, unpressed ${off}`).not.toBe(off);
    expect(on).toBe(await tokenColour(page, 'Highlight'));
  });

  test('under reduced motion the select and the menu appear and leave with no transition (ruling 104 a)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/solver/ode');
    await page.locator('#ode-method').click();
    const listbox = page.getByRole('listbox');
    await expect(listbox).toBeVisible();
    expect(await popTransitionMs(listbox)).toBeLessThanOrEqual(INSTANT_MS);
    expect(await popExitMs(listbox)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(listbox).toHaveCount(0);

    await page.goto('/');
    await openKeypad(page);
    await page
      .getByRole('group', { name: message('calc.keyboard'), exact: true })
      .getByRole('button')
      .first()
      .focus();
    await page.keyboard.type('2+3');
    await page.keyboard.press('Enter');
    const display = page.getByRole('region', { name: message('calc.display'), exact: true });
    await display.getByRole('button', { name: message('calc.exportLabel') }).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    expect(await popTransitionMs(menu)).toBeLessThanOrEqual(INSTANT_MS);
    expect(await popExitMs(menu)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('under reduced motion the tooltip appears and leaves with no transition (ruling 104 a)', {
    tag: DB_TAG,
  }, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/forum');
    const post = page
      .locator('a[href^="/en/forum/"]:not([href$="/new"]):not([href*="/user/"])')
      .first();
    await expect(post).toBeVisible();
    await post.click();
    await expect(page).toHaveURL(/\/en\/forum\/.+/);
    // Signed out, the upvote button carries the one TooltipContent in the tree (upvote-button.tsx).
    const trigger = page.getByRole('button', { name: messagePattern('forum.upvoteAria') }).first();
    await trigger.focus();
    const tip = page.getByRole('tooltip');
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText(message('forum.signInToUpvote'));
    // role="tooltip" sits on the `pop` content itself (radix tooltip with no aria-label: upvote-button.tsx).
    expect(await popTransitionMs(tip)).toBeLessThanOrEqual(INSTANT_MS);
    expect(await popExitMs(tip)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
  });

  // Ruling 84: the browser-only checks the S2 task reviews left open.

  test('/algorithms/zero-knowledge Range Proof says it is a simulation in en, de and ja (Task 13 review)', async ({
    page,
  }) => {
    for (const locale of ['en', 'de', 'ja'] as const) {
      await page.goto(`/${locale}/algorithms/zero-knowledge`);
      // The protocol tab labels are the component's own copy, not catalogue strings.
      await page.getByRole('tab', { name: 'Range Proof', exact: true }).click();
      await expect(
        page.getByText(localeMessage(locale, 'algorithms.zkpDemo.rangeSimulationNote'), {
          exact: true,
        }),
        locale,
      ).toBeVisible();
    }
  });

  for (const locale of ['ru', 'de'] as const) {
    test(`/${locale}/units: the feature badges fit their row at 375 px (Task 13 review)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(`/${locale}/units`);
      const first = page.getByText(localeMessage(locale, 'units.badge.categories'), {
        exact: true,
      });
      await expect(first).toBeVisible();
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      const row = first.locator('..');
      const rowBox = await row.boundingBox();
      if (!rowBox) throw new Error('the badge row has no box');
      for (const key of ['categories', 'units', 'precision', 'accessibility']) {
        const badge = row.getByText(localeMessage(locale, `units.badge.${key}`), { exact: true });
        const box = await badge.boundingBox();
        const fits =
          box !== null &&
          box.x >= rowBox.x - 0.5 &&
          box.x + box.width <= rowBox.x + rowBox.width + 0.5 &&
          (await badge.evaluate((el) => el.scrollWidth <= el.clientWidth));
        expect(fits, `${key} ${JSON.stringify(box)} row ${JSON.stringify(rowBox)}`).toBe(true);
      }
      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(scroll, `/${locale}/units scrollWidth`).toBeLessThanOrEqual(client);
    });
  }

  for (const scheme of SCHEMES) {
    test(`/plot: the active mode tab is the muted fill over a 2 px ink edge, ${scheme} (Task 14 review)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/plot');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      const list = page.getByRole('tablist').first();
      const active = list.getByRole('tab', { selected: true });
      const inactive = list.getByRole('tab', { selected: false }).first();
      await expect(active).toBeVisible();
      // toHaveCSS retries: the triggers transition their colours for 200 ms.
      await expect(active).toHaveCSS(
        'background-color',
        await tokenColour(page, 'var(--color-muted)'),
      );
      await expect(active).toHaveCSS(
        'border-bottom-color',
        await tokenColour(page, 'var(--color-foreground)'),
      );
      await expect(active).toHaveCSS('border-bottom-width', '2px');
      await expect(inactive).not.toHaveCSS(
        'border-bottom-color',
        await tokenColour(page, 'var(--color-foreground)'),
      );
    });

    for (const { verdict, equation } of [
      { verdict: 'proved', equation: 'x^3 - 3*x^2 + 2*x = 0' },
      { verdict: 'refuted', equation: 'x^4 - 4*x^3 + 6*x^2 - 4*x + 1 = 0' },
    ] as const) {
      test(`/solver ${verdict} solve paints the seal and the receipt lines in their verdict tokens, ${scheme} (Task 15 review)`, async ({
        context,
        page,
        baseURL,
      }) => {
        await useScheme(context, page, baseURL, scheme);
        await page.goto('/solver');
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        const panel = page.getByRole('tabpanel');
        await panel.getByRole('textbox').fill(equation);
        await panel.getByRole('button', { name: message('solver.showSteps'), exact: true }).click();
        const seal = page.getByRole('status', {
          name: new RegExp(`^${message(`witness.verdict.${verdict}.label`)}`),
        });
        await expect(seal).toBeVisible({ timeout: 15_000 });
        const tone = {
          proved: await tokenColour(page, 'var(--color-proved)'),
          refuted: await tokenColour(page, 'var(--color-refuted)'),
          inkMuted: await tokenColour(page, 'var(--color-ink-muted)'),
        };
        expect(tone.proved).not.toBe(tone.refuted);
        await expect(seal).toHaveCSS('color', tone[verdict]);
        // A refuted receipt opens by default; a proved one is opened here.
        const receipt = page.locator('details:has(li[data-check])');
        if (verdict === 'proved') await receipt.locator('> summary').click();
        await expect(receipt.locator('li[data-check]').first()).toBeVisible();
        // Each line glyph's colour by its shape: pass, fail, inconclusive.
        const glyphs = await receipt
          .locator('li[data-check] > svg[data-glyph]')
          .evaluateAll((els) =>
            els.map((el) => ({
              glyph: el.getAttribute('data-glyph'),
              colour: getComputedStyle(el).color,
            })),
          );
        const expected: Readonly<Record<string, string>> = {
          check: tone.proved,
          cross: tone.refuted,
          'dotted-ring': tone.inkMuted,
        };
        for (const { glyph, colour } of glyphs) {
          expect(colour, `${glyph} glyph`).toBe(
            expected[glyph ?? ''] ?? `a known glyph, not ${glyph}`,
          );
        }
        const lineGlyph = verdict === 'proved' ? 'check' : 'cross';
        expect(
          glyphs.some(({ glyph }) => glyph === lineGlyph),
          `a ${lineGlyph} line`,
        ).toBe(true);
        if (verdict === 'refuted') {
          // The struck output: each KaTeX base draws a 1.5 px line in the refuted ink (P7).
          const struck = receipt.locator('p > s');
          await expect(struck).toHaveCSS('color', tone.refuted);
          const strike = await struck
            .locator('.katex-base')
            .first()
            .evaluate((el) => {
              const after = getComputedStyle(el, '::after');
              return { height: after.height, background: after.backgroundColor };
            });
          expect(strike).toEqual({ height: '1.5px', background: tone.refuted });
          await settleForAxe(page);
          expect(await severeViolations(page)).toEqual([]);
        }
      });
    }
  }

  for (const route of ['/practice', '/forum/new']) {
    test(`${route} shows its text and controls at full opacity under reduced motion (Task 10 review)`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(route);
      await expect(page.locator('#main-content')).toBeVisible();
      // Signed out, /forum/new sends the visitor to sign-in: the page that loads is the one read.
      if (route === '/forum/new') await expect(page).toHaveURL(/\/en\/auth\/signin\?/);
      await settleForAxe(page);
      // Every rendered element with its own text or a control role, painted with its own opacity
      // times every ancestor's; a disabled control is dimmed on purpose and is left out.
      const faded = await page.locator('#main-content').evaluate((root) => {
        const controls =
          'a[href], button, input, select, textarea, [role="button"], [role="tab"], [role="link"], [role="combobox"], [role="checkbox"], [role="radio"], [role="switch"]';
        const found: string[] = [];
        for (const el of root.querySelectorAll('*')) {
          const hasText = Array.from(el.childNodes).some(
            (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '',
          );
          if (!hasText && !el.matches(controls)) continue;
          if (el.matches(':disabled, [aria-disabled="true"]') || el.getClientRects().length === 0) {
            continue;
          }
          let product = 1;
          for (let node: Element | null = el; node; node = node.parentElement) {
            product *= Number.parseFloat(getComputedStyle(node).opacity);
          }
          if (product < 1)
            found.push(`${el.tagName} "${(el.textContent ?? '').trim().slice(0, 40)}" ${product}`);
        }
        return found;
      });
      expect(faded).toEqual([]);
    });
  }

  for (const { route, name } of [
    { route: '/', name: message('nav.home') },
    { route: '/auth/signin', name: message('auth.goHome') },
  ]) {
    test(`the ${route === '/' ? 'nav' : 'sign-in'} logo has no glow on hover (Task 10 review)`, async ({
      page,
    }) => {
      await page.goto(route);
      const logo = page.getByRole('link', { name, exact: true }).first();
      await expect(logo).toBeVisible();
      await logo.hover();
      // Polled past the hover transitions (300 ms): the link and everything inside it.
      await expect
        .poll(() =>
          logo.evaluate((el) =>
            [el, ...el.querySelectorAll('*')]
              .map((node) => getComputedStyle(node))
              .filter((style) => style.boxShadow !== 'none' || style.filter !== 'none')
              .map((style) => `${style.boxShadow} | ${style.filter}`),
          ),
        )
        .toEqual([]);
    });
  }

  test('/ at 390 px: a long result scrolls inside the display, never the page (Task 16 review)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await openKeypad(page);
    const keypad = page.getByRole('group', { name: message('calc.keyboard'), exact: true });
    await expect(keypad.getByRole('button').first()).toBeVisible();
    await keypad.getByRole('button').first().focus();
    await page.keyboard.type('2^300');
    await page.keyboard.press('Enter');
    const display = page.getByRole('region', { name: message('calc.display'), exact: true });
    const result = display.getByRole('group', { name: messagePattern('calc.result') });
    await expect(result).toBeVisible();
    await settleForAxe(page);
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, 'page scrollWidth').toBeLessThanOrEqual(client);
    // Wider than its box, the result scrolls inside it to its last digit.
    const reach = await result.evaluate((el) => {
      const wider = el.scrollWidth > el.clientWidth;
      el.scrollLeft = el.scrollWidth;
      return {
        wider,
        overflowX: getComputedStyle(el).overflowX,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
      };
    });
    expect(reach).toEqual({ wider: true, overflowX: 'auto', end: true });
  });

  for (const locale of ['en', 'ru', 'es', 'uk', 'de', 'fr', 'ja', 'zh'] as const) {
    test(`/${locale}/solver: no horizontal overflow at 360 px (WL-8)`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(`/${locale}/solver`);
      await expect(page.locator('#main-content')).toBeVisible();
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      await settleForAxe(page);
      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(scroll, `/${locale}/solver scrollWidth`).toBeLessThanOrEqual(client);
    });
  }

  test('/ru/solver sets Cyrillic and Greek in IBM Plex Sans (acceptance 4)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.goto('/ru/solver');
    for (const sample of ['Д', 'α']) {
      const report = await faceFor(page, '--font-plex-sans', sample);
      expect(report.family, sample).not.toBe('');
      expect(report.loadedFaces, sample).toBeGreaterThan(0);
      expect(report.check, sample).toBe(true);
    }
    const plex = await faceFor(page, '--font-plex-sans', 'Д');
    const bodyFirst = await page.evaluate(
      () => getComputedStyle(document.body).fontFamily.split(',').at(0) ?? '',
    );
    expect(unquote(bodyFirst)).toBe(unquote(plex.family));
    await settleForAxe(page);
    await shot(page, 'ru-solver-light-desktop.png');
  });

  for (const { locale, variable, han } of [
    { locale: 'ja', variable: '--font-cjk-ja', han: '漢' },
    { locale: 'zh', variable: '--font-cjk-zh', han: '汉' },
  ] as const) {
    test(`/${locale} renders Han in the loaded CJK face (acceptance 12)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, 'light');
      await page.goto(`/${locale}`);
      const report = await faceFor(page, variable, han);
      expect(report.family).not.toBe('');
      expect(report.loadedFaces).toBeGreaterThan(0);
      expect(report.check).toBe(true);
      await expect(page.getByTestId('line')).toHaveAttribute('data-line-status', 'settled', {
        timeout: 20_000,
      });
      await settleForAxe(page);
      await shot(page, `${locale}-home-light-desktop.png`);
    });
  }

  test('kbd sets the slashed mono zero (spec 5.3; Task 3 review)', async ({ page }) => {
    await page.goto('/');
    const kbd = page.locator('kbd').first();
    await expect(kbd).toBeVisible();
    expect(await kbd.evaluate((el) => getComputedStyle(el).fontFeatureSettings)).toContain('zero');
  });

  test('overlays pop on --dur-pop (acceptance 7)', async ({ context, page, baseURL }) => {
    await useScheme(context, page, baseURL, 'light');
    expect(await paletteTransitionMs(page)).toBeCloseTo(180, 3);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('overlays do not animate under reduced motion (acceptance 7)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await paletteTransitionMs(page)).toBeLessThan(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('the share popover and the palette are elevated; the export menu pops and unmounts (Tasks 6 and 8 reviews)', async ({
    page,
  }) => {
    await openPalette(page);
    expect(
      await page.getByRole('dialog').evaluate((el) => getComputedStyle(el).boxShadow),
    ).not.toBe('none');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await openKeypad(page);
    await page
      .getByRole('group', { name: message('calc.keyboard'), exact: true })
      .getByRole('button')
      .first()
      .focus();
    // An expression enables the Share and Export triggers (both are disabled while it is empty).
    await page.keyboard.type('2+3');
    await page.keyboard.press('Enter');
    const display = page.getByRole('region', { name: message('calc.display'), exact: true });
    await display.getByRole('button', { name: message('calc.sharePanel.triggerLabel') }).click();
    const popover = page.getByRole('dialog');
    await expect(popover).toBeVisible();
    // The popover paints its shadow on the panel inside the Radix content (share-button.tsx).
    const shadows = await popover.evaluate((el) =>
      [el, ...el.querySelectorAll('*')]
        .map((node) => getComputedStyle(node).boxShadow)
        .filter((shadow) => shadow !== 'none'),
    );
    expect(shadows.length).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    await display.getByRole('button', { name: message('calc.exportLabel') }).click();
    const menu = page.getByRole('menu');
    expect(await popTransitionMs(menu)).toBeCloseTo(180, 3);
    await page.keyboard.press('ArrowDown');
    const item = menu.locator('[role="menuitem"]:focus');
    await expect(item).toHaveCSS('outline-style', 'solid');
    await expect(item).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('the select content pops and unmounts (Task 6 review)', async ({ page }) => {
    await page.goto('/solver/ode');
    const trigger = page.locator('#ode-method');
    await expect(trigger).toBeVisible();
    await trigger.click();
    const listbox = page.getByRole('listbox');
    expect(await popTransitionMs(listbox)).toBeCloseTo(180, 3);
    await page.keyboard.press('ArrowDown');
    const option = listbox.locator('[role="option"]:focus');
    await expect(option).toHaveCSS('outline-style', 'solid');
    await expect(option).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Escape');
    await expect(listbox).toHaveCount(0);
  });

  test('the toggle beats the OS scheme (Review Focus 1)', async ({ context, page, baseURL }) => {
    await useScheme(context, page, baseURL, 'dark', 'light');
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const chosenDark = await bodyPaint(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    const osDark = await bodyPaint(page);
    await paintTheme(page, 'light');
    const chosenLight = await bodyPaint(page);
    expect(chosenDark).toBe(osDark);
    expect(chosenDark).not.toBe(chosenLight);
  });

  test('print is light (Review Focus 2)', async ({ context, page, baseURL }) => {
    await useScheme(context, page, baseURL, 'dark');
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const screenDark = await bodyPaint(page);
    await page.emulateMedia({ media: 'print' });
    const printed = await bodyPaint(page);
    await page.emulateMedia({ media: 'screen' });
    await paintTheme(page, 'light');
    const screenLight = await bodyPaint(page);
    expect(printed).toBe(screenLight);
    expect(printed).not.toBe(screenDark);
  });

  test('print hides the nav and opens closed details (spec 4.5; Task 1 review)', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('nav').first()).toBeVisible();
    await page.evaluate(() => {
      const details = document.createElement('details');
      details.id = 'print-probe';
      const summary = document.createElement('summary');
      summary.textContent = 'probe';
      const paragraph = document.createElement('p');
      paragraph.textContent = 'receipt body';
      details.append(summary, paragraph);
      document.body.append(details);
    });
    // The closed body's own box still lays out under content-visibility, so the open state is
    // read on the details box: taller than its summary only when ::details-content shows.
    const probe = page.locator('#print-probe');
    const openHeight = () =>
      probe.evaluate((el) => {
        const summary = el.querySelector('summary');
        if (!summary) throw new Error('probe has no summary');
        return el.getBoundingClientRect().height - summary.getBoundingClientRect().height;
      });
    expect(await openHeight()).toBe(0);
    await page.emulateMedia({ media: 'print' });
    expect(await openHeight()).toBeGreaterThan(0);
    const shown = await page.evaluate(
      () =>
        Array.from(document.querySelectorAll('nav')).filter(
          (nav) => getComputedStyle(nav).display !== 'none',
        ).length,
    );
    expect(shown).toBe(0);
  });

  test('forced colours keep the item outline (Review Focus 4)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.emulateMedia({ forcedColors: 'active' });
    await openPalette(page);
    await page.keyboard.type(en.nav.solver);
    const active = page.locator('[role="option"][data-active]').first();
    await expect(active).toBeVisible();
    // toHaveCSS retries: typing re-filters the list, so a one-shot read can hit a detached item.
    await expect(active).toHaveCSS('outline-style', 'solid');
    await expect(active).toHaveCSS('outline-width', '2px');
  });

  // /settings is protected (proxy.ts): it runs only in the signed-in `chromium-auth` project.
  test.describe('/settings, signed in', { tag: AUTH_TAG }, () => {
    test.skip(!hasAuthEnv, AUTH_ENV_SKIP_REASON);

    for (const scheme of SCHEMES) {
      for (const viewport of VIEWPORTS) {
        test(`screenshot /settings ${scheme} ${viewport.name}`, async ({
          context,
          page,
          baseURL,
        }) => {
          await useScheme(context, page, baseURL, scheme);
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await page.goto('/settings');
          await expect(page).toHaveURL(/\/en\/settings$/);
          await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
          await settleForAxe(page);
          await shot(page, `settings-${scheme}-${viewport.name}.png`);
        });
      }

      test(`axe /settings ${scheme}: no serious or critical violation`, async ({
        context,
        page,
        baseURL,
      }) => {
        await useScheme(context, page, baseURL, scheme);
        await page.goto('/settings');
        await expect(page).toHaveURL(/\/en\/settings$/);
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        await settleForAxe(page);
        expect(await severeViolations(page)).toEqual([]);
      });
    }
  });
});
