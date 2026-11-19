import { render } from '@testing-library/react';
import { renderToString } from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import {
  chooseMathOutput,
  detectMathEngine,
  ENCLOSURE_MARKERS,
  MATH_PARITY,
  type MathEngine,
  MathTex,
  PARITY_ENCLOSURE_TEX,
  warmMathFont,
} from './math';

const FRACTION = String.raw`\frac{1}{2}`;
const BROKEN = String.raw`\frac{1}{`;
/** Marker TeX outside the MathML parity corpus (spec 5.3): htmlAndMathml in every engine. */
const CANCEL = String.raw`\cancel{x}`;
const CASES = String.raw`|x|=\begin{cases}x&x\ge 0\\-x&x<0\end{cases}`;

function mathmlOf(tex: string): string {
  return renderToString(tex, { output: 'mathml', throwOnError: true });
}

describe('MathTex (spec 5.3, 4.5)', () => {
  it('renders \\frac{1}{2} as a <math> with no role="math" and no label', () => {
    const { container } = render(<MathTex tex={FRACTION} />);
    const math = container.querySelector('math');
    expect(math).not.toBeNull();
    expect(math?.querySelector('mfrac')).not.toBeNull();
    expect(container.querySelector('[role="math"]')).toBeNull();
    expect(container.firstElementChild).not.toHaveAttribute('aria-label');
  });

  it('renders \\frac{1}{ as its TeX in a <code> and the KaTeX message as text, no .katex-error', () => {
    const { container } = render(<MathTex tex={BROKEN} />);
    expect(container.querySelector('code')?.textContent).toBe(BROKEN);
    expect(container.querySelector('.katex-error')).toBeNull();
    expect(container.querySelector('math')).toBeNull();
    expect(container.textContent).toContain('KaTeX parse error: Unexpected end of input');
  });

  it('keeps hostile TeX and its error message as text, never markup (design-system-ux-01)', () => {
    const tex = String.raw`\frac{<img src=x onerror=alert(1)>}{`;
    const { container } = render(<MathTex tex={tex} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('code')?.textContent).toBe(tex);
  });

  it.each([
    String.raw`\text{<img src=x onerror=alert(1)>}`,
    String.raw`\href{javascript:alert(1)}{x}`,
    String.raw`\includegraphics{x.png}`,
  ])(
    'typesets hostile TeX that parses as escaped text with trust off: %s (design-system-ux-01)',
    (tex) => {
      const { container } = render(<MathTex tex={tex} />);
      expect(container.querySelector('math')).not.toBeNull();
      expect(container.querySelector('img, script, [onerror], [href]')).toBeNull();
    },
  );

  it.each([
    ['\\cancel{x}', CANCEL],
    ['a cases block', CASES],
  ])('routes %s through htmlAndMathml: KaTeX HTML with its MathML layer', (_name, tex) => {
    expect(ENCLOSURE_MARKERS.some((marker) => mathmlOf(tex).includes(marker))).toBe(true);
    const { container } = render(<MathTex tex={tex} />);
    expect(container.querySelector('.katex-html')).not.toBeNull();
    expect(container.querySelector('.katex-mathml math')).not.toBeNull();
  });

  it('lays display maths out as a block <math>, inline maths without the attribute', () => {
    const block = render(<MathTex tex={FRACTION} display />).container.querySelector('math');
    const inline = render(<MathTex tex={FRACTION} />).container.querySelector('math');
    expect(block).toHaveAttribute('display', 'block');
    expect(inline).not.toHaveAttribute('display');
  });

  it('names the expression only with the caller label, on a role that supports it', () => {
    const { container } = render(<MathTex tex={FRACTION} label="one half" />);
    expect(container.firstElementChild).toHaveAttribute('aria-label', 'one half');
    expect(container.firstElementChild).toHaveAttribute('role', 'math');
    expect(container.querySelector('math')).not.toBeNull();
  });

  it('chooses htmlAndMathml on the server and in an engine that has not passed parity', () => {
    const notPassed = { chromium: false, firefox: false, webkit: false } as const;
    expect(chooseMathOutput(FRACTION, mathmlOf(FRACTION), null)).toBe('htmlAndMathml');
    for (const engine of ['chromium', 'firefox', 'webkit'] as const) {
      expect(chooseMathOutput(FRACTION, mathmlOf(FRACTION), engine, notPassed)).toBe(
        'htmlAndMathml',
      );
    }
  });
});

describe('warmMathFont (spec 5.3)', () => {
  afterEach(() => {
    Reflect.deleteProperty(document, 'fonts');
  });

  it('asks for STIX Two Math once, by its next/font family, and ignores a failed load', async () => {
    // A plain function, not vi.fn: a spy settles the promises it returns, which would hide a
    // rejection the warm-up left unhandled.
    const requested: string[] = [];
    const load = (font: string): Promise<FontFace[]> => {
      requested.push(font);
      return Promise.reject(new Error('offline'));
    };
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load } });
    warmMathFont();
    warmMathFont();
    await new Promise((settle) => setTimeout(settle, 0));
    expect(requested).toEqual(["1em 'STIX Two Math', 'STIX Two Math Fallback'"]);
  });
});

/** e2e/math-parity.spec.ts PARITY_FAILS on win32 (Task 29 Step 5): true exactly for []. */
const RECORDED: Readonly<Record<MathEngine, boolean>> = {
  chromium: false,
  firefox: false,
  webkit: false,
};
const ALL_PASSED: Readonly<Record<MathEngine, boolean>> = {
  chromium: true,
  firefox: true,
  webkit: true,
};
const NONE_PASSED: Readonly<Record<MathEngine, boolean>> = {
  chromium: false,
  firefox: false,
  webkit: false,
};

describe('per-engine MathML routing (spec 5.3, acceptance 8)', () => {
  it.each([
    [
      'Chrome',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
      'chromium',
    ],
    [
      'Edge',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0',
      'chromium',
    ],
    [
      'Firefox',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:159.0) Gecko/20100101 Firefox/159.0',
      'firefox',
    ],
    [
      'Safari',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15',
      'webkit',
    ],
    [
      'Chrome on iOS',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.0.0 Mobile/15E148 Safari/604.1',
      'webkit',
    ],
    [
      'Firefox on iOS',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/159.0 Mobile/15E148 Safari/605.1.15',
      'webkit',
    ],
    ['curl', 'curl/8.11.0', null],
  ] as const)('detectMathEngine reads %s', (_name, userAgent, engine) => {
    expect(detectMathEngine(userAgent)).toBe(engine);
  });

  it('MATH_PARITY is the parity recorded by e2e/math-parity.spec.ts', () => {
    expect(MATH_PARITY).toEqual(RECORDED);
  });

  it('every PARITY_ENCLOSURE_TEX row carries an enclosure marker in its MathML', () => {
    expect(PARITY_ENCLOSURE_TEX).toHaveLength(4);
    for (const tex of PARITY_ENCLOSURE_TEX) {
      const mathml = mathmlOf(tex);
      expect(ENCLOSURE_MARKERS.some((marker) => mathml.includes(marker))).toBe(true);
    }
  });

  it('the server and an unknown engine get htmlAndMathml', () => {
    expect(chooseMathOutput(FRACTION, mathmlOf(FRACTION), null, ALL_PASSED)).toBe('htmlAndMathml');
  });

  it('an engine that has not passed gets htmlAndMathml for every expression', () => {
    for (const engine of ['chromium', 'firefox', 'webkit'] as const) {
      expect(chooseMathOutput(FRACTION, mathmlOf(FRACTION), engine, NONE_PASSED)).toBe(
        'htmlAndMathml',
      );
    }
  });

  it('a passed engine gets MathML for TeX without markers', () => {
    expect(chooseMathOutput(FRACTION, mathmlOf(FRACTION), 'firefox', ALL_PASSED)).toBe('mathml');
  });

  it('a passed engine keeps marker TeX on htmlAndMathml unless it is a passed corpus row', () => {
    const cancelY = String.raw`\cancel{y}`;
    expect(chooseMathOutput(cancelY, mathmlOf(cancelY), 'chromium', ALL_PASSED)).toBe(
      'htmlAndMathml',
    );
    for (const tex of PARITY_ENCLOSURE_TEX) {
      expect(chooseMathOutput(tex, mathmlOf(tex), 'chromium', ALL_PASSED)).toBe('mathml');
    }
  });

  it('MathTex follows the table for the engine of this environment', () => {
    const engine = detectMathEngine(navigator.userAgent);
    const { container } = render(<MathTex tex={FRACTION} />);
    expect(container.querySelector('math')).not.toBeNull();
    const fallback = engine === null || !MATH_PARITY[engine];
    expect(container.querySelector('.katex-html') !== null).toBe(fallback);
  });
});
