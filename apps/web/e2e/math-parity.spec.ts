import { expect, type Locator, type Page, test } from '@playwright/test';
import { renderToString } from 'katex';
import type { Locale } from '../i18n/routing';
import { localeMessage } from './messages';

/**
 * MathML parity (spec 5.3, R7, R14). Each corpus row is rendered in Node by the KaTeX version
 * and options MathTex uses, then laid out by the app's own CSS on /units: once as KaTeX HTML (the
 * reference) and once as MathML. Per row and engine: (a) a reviewed baseline of the MathML;
 * (b) the MathML box within 8 % of the reference box in width and height, and an ink difference
 * under INK_DIFF_MAX after scaling both to one width; (c) no glyph from a fallback face and no
 * missing-glyph box. An engine passes when all 30 rows hold; components/math/math.tsx carries
 * the result as MATH_PARITY and PARITY_ENCLOSURE_TEX.
 */

type Engine = 'chromium' | 'firefox' | 'webkit';
interface ParityRow {
  readonly id: string;
  readonly tex: string;
  readonly display: boolean;
}

/** Fractions, roots, sums, integrals, a pmatrix, a cases block, \cancel and \boxed (spec 5.3). */
const ROWS: readonly ParityRow[] = [
  { id: 'fraction', tex: String.raw`\frac{1}{2}`, display: true },
  { id: 'fraction-rational', tex: String.raw`\frac{x+1}{x-1}`, display: true },
  { id: 'fraction-nested', tex: String.raw`\frac{\frac{1}{2}}{3}`, display: true },
  { id: 'root-nested', tex: String.raw`\sqrt{1+\sqrt{x}}`, display: true },
  { id: 'root-cube', tex: String.raw`\sqrt[3]{x^{2}+1}`, display: true },
  { id: 'sum-limits', tex: String.raw`\sum_{k=1}^{n} k^{2}`, display: true },
  { id: 'product-limits', tex: String.raw`\prod_{i=1}^{n} i`, display: true },
  { id: 'integral-bounds', tex: String.raw`\int_{0}^{1} x^{2}\,dx`, display: true },
  {
    id: 'integral-infinite',
    tex: String.raw`\int_{-\infty}^{\infty} e^{-x^{2}}\,dx`,
    display: true,
  },
  { id: 'limit', tex: String.raw`\lim_{x \to 0} \frac{\sin x}{x}`, display: true },
  { id: 'pmatrix', tex: String.raw`\begin{pmatrix}1&2\\3&4\end{pmatrix}`, display: true },
  { id: 'cases', tex: String.raw`f(x)=\begin{cases}x&x>0\\-x&x\le 0\end{cases}`, display: true },
  { id: 'cancel', tex: String.raw`\frac{\cancel{x}\,y}{\cancel{x}}`, display: true },
  { id: 'boxed', tex: String.raw`\boxed{x=2}`, display: true },
  { id: 'powers', tex: 'x^{2}+y^{2}=r^{2}', display: false },
  { id: 'greek', tex: String.raw`\alpha+\beta=\gamma\,\theta\pi`, display: false },
  { id: 'derivative', tex: String.raw`\frac{d}{dx}\sin(x)^{2}=2\sin(x)\cos(x)`, display: true },
  { id: 'quadratic-formula', tex: String.raw`x=\frac{-b\pm\sqrt{b^{2}-4ac}}{2a}`, display: true },
  { id: 'relations', tex: String.raw`x\le 3\ne 4\approx 3.99`, display: false },
  { id: 'infinity', tex: String.raw`-\infty<x<\infty`, display: false },
];

/** Ten localized step lines: a solver step title of messages/<locale>.json, then its maths. */
const STEP_LINES: ReadonlyArray<readonly [Locale, string, string]> = [
  ['en', 'linear.isolate', '2x+3-3=7-3'],
  ['ru', 'quadratic.factor', 'x^{2}-3x+2=(x-1)(x-2)'],
  ['es', 'quadratic.formula', String.raw`x=\frac{3\pm\sqrt{1}}{2}`],
  ['uk', 'cubic.depress', 'x=t+1'],
  ['de', 'trig.inverse', String.raw`x=\arcsin\frac{1}{2}`],
  ['fr', 'rational.multiplyLcd', String.raw`\frac{1}{x}+\frac{1}{2}=1`],
  ['ja', 'linear.divide', String.raw`x=\frac{4}{2}`],
  ['zh', 'quadratic.zeroProduct', '(x-1)(x-2)=0'],
  ['ru', 'numeric.newton', String.raw`x_{n+1}=x_{n}-\frac{f(x_{n})}{f'(x_{n})}`],
  ['zh', 'equation.moveTermsLeft', '2x+3-7=0'],
];

const CORPUS: readonly ParityRow[] = [
  ...ROWS,
  ...STEP_LINES.map(([locale, rule, maths]) => ({
    id: `step-${locale}-${rule.replace('.', '-')}`,
    tex: `\\text{${localeMessage(locale, `solver.stepRules.${rule}.title`)}}:\\;${maths}`,
    display: false,
  })),
];

/**
 * The rows that fail per engine, recorded from this spec's runs on win32 (Task 29 Step 5) and
 * transcribed into MATH_PARITY in components/math/math.tsx (an engine passes only with []).
 * 'not-run': no browser build of that engine on the recording host (ruling 99).
 */
const PARITY_FAILS: Readonly<Record<Engine, readonly string[] | 'not-run'>> = {
  chromium: [
    'fraction',
    'fraction-rational',
    'fraction-nested',
    'root-nested',
    'root-cube',
    'sum-limits',
    'product-limits',
    'integral-bounds',
    'integral-infinite',
    'limit',
    'pmatrix',
    'cases',
    'cancel',
    'boxed',
    'powers',
    'greek',
    'derivative',
    'quadratic-formula',
    'relations',
    'infinity',
    'step-en-linear-isolate',
    'step-ru-quadratic-factor',
    'step-es-quadratic-formula',
    'step-uk-cubic-depress',
    'step-de-trig-inverse',
    'step-fr-rational-multiplyLcd',
    'step-ja-linear-divide',
    'step-zh-quadratic-zeroProduct',
    'step-ru-numeric-newton',
    'step-zh-equation-moveTermsLeft',
  ],
  firefox: [
    'fraction',
    'fraction-rational',
    'fraction-nested',
    'root-nested',
    'root-cube',
    'sum-limits',
    'product-limits',
    'integral-bounds',
    'integral-infinite',
    'limit',
    'pmatrix',
    'cases',
    'cancel',
    'boxed',
    'powers',
    'greek',
    'derivative',
    'quadratic-formula',
    'relations',
    'infinity',
    'step-en-linear-isolate',
    'step-ru-quadratic-factor',
    'step-es-quadratic-formula',
    'step-uk-cubic-depress',
    'step-de-trig-inverse',
    'step-fr-rational-multiplyLcd',
    'step-ja-linear-divide',
    'step-zh-quadratic-zeroProduct',
    'step-ru-numeric-newton',
    'step-zh-equation-moveTermsLeft',
  ],
  webkit: [
    'fraction',
    'fraction-rational',
    'fraction-nested',
    'root-nested',
    'root-cube',
    'sum-limits',
    'product-limits',
    'integral-bounds',
    'integral-infinite',
    'limit',
    'pmatrix',
    'cases',
    'cancel',
    'boxed',
    'powers',
    'greek',
    'derivative',
    'quadratic-formula',
    'relations',
    'infinity',
    'step-en-linear-isolate',
    'step-ru-quadratic-factor',
    'step-es-quadratic-formula',
    'step-uk-cubic-depress',
    'step-de-trig-inverse',
    'step-fr-rational-multiplyLcd',
    'step-ja-linear-divide',
    'step-zh-quadratic-zeroProduct',
    'step-ru-numeric-newton',
    'step-zh-equation-moveTermsLeft',
  ],
};

const SIZE_TOLERANCE = 0.08; // spec 5.3 (b): within 8 % in width and in height
/** Fixed with the first committed baselines (spec 5.3 (b)): see Task 29's judgment notes. */
const INK_DIFF_MAX = 0.35;
const SCALED_WIDTH = 256;
const SHOT = { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.01 } as const;

function markup(row: ParityRow, output: 'html' | 'mathml'): string {
  return renderToString(row.tex, { output, throwOnError: true, displayMode: row.display });
}

/**
 * Lays out one row twice in a fixed white panel above the page: KaTeX HTML, then MathML. The
 * MathML sits in a frame padded by half an em: Firefox paints scripts and inline fractions past
 * the <math> box, so the baseline shoots the frame, never the bare <math> (Task 29 Step 4).
 */
async function mount(
  page: Page,
  row: ParityRow,
): Promise<{ reference: Locator; mathml: Locator; frame: Locator }> {
  await page.evaluate(
    async ([html, mathml]) => {
      document.getElementById('parity-host')?.remove();
      const host = document.createElement('div');
      host.id = 'parity-host';
      host.style.cssText =
        'position:fixed;top:0;left:0;z-index:2147483647;background:#fff;color:#000;font-size:32px;' +
        'padding:16px;display:flex;flex-direction:column;align-items:flex-start;gap:32px';
      host.innerHTML =
        `<div data-parity="reference" style="display:inline-block">${html}</div>` +
        `<div data-parity="mathml" style="display:inline-block;padding:0.5em">${mathml}</div>`;
      document.body.append(host);
      host.getBoundingClientRect();
      await document.fonts.ready;
    },
    [markup(row, 'html'), markup(row, 'mathml')] as const,
  );
  return {
    reference: page.locator('[data-parity="reference"] .katex-html'),
    mathml: page.locator('[data-parity="mathml"] math'),
    frame: page.locator('[data-parity="mathml"]'),
  };
}

/**
 * Ink difference of two PNGs scaled to one width: sum |ink a - ink b| over sum max(ink a, ink b),
 * where ink = 1 - relative luminance; 0 is identical, 1 is disjoint. Decoded through a Blob, which
 * no img-src policy governs.
 */
async function inkDifference(page: Page, a: Buffer, b: Buffer): Promise<number> {
  return page.evaluate(
    async ([first, second, width]) => {
      const decode = (base64: string) =>
        createImageBitmap(
          new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], {
            type: 'image/png',
          }),
        );
      const images = [await decode(first), await decode(second)];
      const heights = images.map((image) => Math.round((width * image.height) / image.width));
      const height = Math.max(...heights);
      const inks = images.map((image, index) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error('no 2d canvas');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, heights[index] ?? height);
        const { data } = context.getImageData(0, 0, width, height);
        const ink = new Float64Array(width * height);
        for (let i = 0; i < ink.length; i += 1) {
          const r = data[4 * i] ?? 255;
          const g = data[4 * i + 1] ?? 255;
          const b = data[4 * i + 2] ?? 255;
          ink[i] = 1 - (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        }
        return ink;
      });
      const [inkA, inkB] = inks;
      if (!inkA || !inkB) throw new Error('two images expected');
      let differ = 0;
      let union = 0;
      for (let i = 0; i < inkA.length; i += 1) {
        const p = inkA[i] ?? 0;
        const q = inkB[i] ?? 0;
        differ += Math.abs(p - q);
        union += Math.max(p, q);
      }
      return union === 0 ? 0 : differ / union;
    },
    [a.toString('base64'), b.toString('base64'), SCALED_WIDTH] as const,
  );
}

/**
 * Spec 5.3 (c) and R14: the characters of the MathML tokens that the math face does not draw.
 * A character falls back when its width with the math face first equals its width in the bare
 * generic family, for both serif and monospace (a covered glyph cannot match both, whose widths
 * differ); it is a missing-glyph box when its width equals the sentinel's, a code point no font has.
 * Whitespace and default-ignorable code points (U+2061 after a function name) are not tested.
 */
async function fallbackGlyphs(mathml: Locator): Promise<string[]> {
  return mathml.evaluate(async (math) => {
    const face = getComputedStyle(math).fontFamily.split(',')[0]?.trim() ?? '';
    const text = [...math.querySelectorAll('mi, mn, mo, mtext, ms')]
      .map((node) => node.textContent ?? '')
      .join('');
    // U+2061 (KaTeX's <mo> after \sin, \lim, \arcsin) and every other default-ignorable code point
    // is drawn by no face, so it can neither fall back nor be a missing-glyph box.
    const chars = [...new Set(text)].filter(
      (char) => char.trim() !== '' && !/\p{Default_Ignorable_Code_Point}/u.test(char),
    );
    await document.fonts.load(`40px ${face}`, chars.join(''));
    const context = document.createElement('canvas').getContext('2d');
    if (!context) throw new Error('no 2d canvas');
    const width = (font: string, sample: string): number => {
      context.font = font;
      return context.measureText(sample).width;
    };
    const sentinel = width(`40px ${face}`, '\u{10FFFD}');
    return chars.filter((char) => {
      const fellBack =
        width(`40px ${face}, serif`, char) === width('40px serif', char) &&
        width(`40px ${face}, monospace`, char) === width('40px monospace', char);
      return fellBack || width(`40px ${face}`, char) === sentinel;
    });
  });
}

test.describe('MathML parity (spec 5.3, R7, R14)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/units');
    await expect(page.locator('#main-content')).toBeVisible();
  });

  for (const row of CORPUS) {
    test(`MP ${row.id}: baseline of the MathML`, async ({ page }) => {
      const { mathml, frame } = await mount(page, row);
      await expect(mathml).toBeVisible();
      await expect(frame).toHaveScreenshot(`${row.id}.png`, SHOT);
    });

    test(`MP ${row.id}: MathML matches KaTeX HTML in this engine, no fallback glyph`, async ({
      page,
      browserName,
    }) => {
      const recorded = PARITY_FAILS[browserName];
      if (recorded === 'not-run') {
        test.skip(true, `${browserName} parity was not recorded on win32 (ruling 99)`);
        return;
      }
      test.fail(recorded.includes(row.id), `recorded as failing in ${browserName} (PARITY_FAILS)`);
      const { reference, mathml } = await mount(page, row);
      const [referenceBox, mathmlBox] = [await reference.boundingBox(), await mathml.boundingBox()];
      if (!referenceBox || !mathmlBox) throw new Error(`${row.id}: a rendering has no box`);
      const widthRatio = mathmlBox.width / referenceBox.width;
      const heightRatio = mathmlBox.height / referenceBox.height;
      const ink = await inkDifference(
        page,
        await reference.screenshot(),
        await mathml.screenshot(),
      );
      const fallback = await fallbackGlyphs(mathml);
      test.info().annotations.push({
        type: 'parity',
        description: JSON.stringify({
          engine: browserName,
          id: row.id,
          widthRatio,
          heightRatio,
          ink,
          fallback,
        }),
      });
      const failures = [
        ...(Math.abs(widthRatio - 1) > SIZE_TOLERANCE
          ? [`width ratio ${widthRatio.toFixed(3)}`]
          : []),
        ...(Math.abs(heightRatio - 1) > SIZE_TOLERANCE
          ? [`height ratio ${heightRatio.toFixed(3)}`]
          : []),
        ...(ink > INK_DIFF_MAX ? [`ink difference ${ink.toFixed(3)}`] : []),
        ...(fallback.length > 0 ? [`fallback glyphs ${fallback.join(' ')}`] : []),
      ];
      expect(failures).toEqual([]);
    });
  }
});
