import { render } from '@testing-library/react';
import { renderToString } from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { chooseMathOutput, ENCLOSURE_MARKERS, MathTex, warmMathFont } from './math';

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
