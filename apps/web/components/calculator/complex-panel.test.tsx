import { Complex } from '@nextcalc/math-engine/complex';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { argumentOf, ComplexPanel, complexPower, parseRectangular } from './complex-panel';
import {
  duplicateIds,
  readPanelSource,
  themeBlindColours,
  themeBlindSourceLines,
  unresolvedReferences,
  urlReferenceCount,
} from './test-dom-audit';

vi.unmock('next-intl');

/** English strings of the `complexPanel` namespace; the shipped catalogue gains them when the i18n request is merged. */
const complexPanel = {
  title: 'Complex Number Calculator',
  subtitle: 'Perform arithmetic and functions on complex numbers',
  tabs: {
    binary: 'Binary Operations',
    unary: 'Unary Functions',
    history: 'History',
  },
  operation: 'Operation',
  calculateBinary: 'Calculate z₁ {op} z₂',
  calculateUnary: 'Calculate {operation}',
  unaryExampleConjugate: 'Conjugate of {z}',
  swap: {
    label: 'Swap z1 and z2',
    title: 'Swap operands',
  },
  binaryOps: {
    add: 'Add',
    subtract: 'Subtract',
    multiply: 'Multiply',
    divide: 'Divide',
    power: 'Power',
  },
  unaryOps: {
    conjugate: 'Conjugate z̅',
    modulus: 'Modulus |z|',
    argument: 'Argument arg(z)',
    sqrt: 'Square Root √z',
    exp: 'Exponential e^z',
    ln: 'Natural Log ln(z)',
    sin: 'Sine sin(z)',
    cos: 'Cosine cos(z)',
    negate: 'Negate −z',
  },
  input: {
    rectangularPlaceholder: 'e.g. 3+4i or -2-i',
    rectangularHint: 'Format: a+bi, a-bi, 3i, -2.5+1.5i',
    magnitudePlaceholder: 'r (magnitude)',
    anglePlaceholder: 'θ in degrees',
    magnitudeLabel: '{label} magnitude',
    angleLabel: '{label} angle in degrees',
    polarHint: 'r ∠ θ° (magnitude and angle in degrees)',
    invalidComplex: 'Invalid complex number',
    invalidPolar: 'Invalid polar form',
  },
  errors: {
    invalidZ1: 'Invalid value for z₁',
    invalidZ2: 'Invalid value for z₂',
    divisionByZero: 'Cannot divide by zero',
    zeroPower: '0 raised to a power whose real part is not positive is undefined',
    logOfZero: 'The logarithm of zero is undefined',
    calculation: 'Calculation error',
    overflow: 'The result overflows: its magnitude is too large to show.',
  },
  result: {
    heading: 'Result',
    rectangular: 'Rectangular',
    polar: 'Polar',
    exponential: 'Exponential',
    copy: 'Copy {form} form',
    copyFailed: 'Could not copy to the clipboard',
    modulus: 'Modulus |z|',
    argument: 'Argument arg(z)',
  },
  argand: {
    title: 'Argand Diagram',
    subtitle: 'Complex Plane',
    summary: 'Argand diagram: {points}',
    noPoints: 'no points',
    result: 'Result',
  },
  history: {
    empty: 'No calculations yet.',
    emptyHint: 'Perform operations in the Binary or Unary tabs.',
    count: '{count, plural, one {# calculation} other {# calculations}}',
    clear: 'Clear',
    polar: 'Polar: {value}',
  },
  reference: {
    title: 'Complex Number Reference',
    forms: {
      title: 'Forms',
      rectangular: 'Rectangular: a + bi',
      polar: 'Polar: r∠θ (r=|z|, θ=arg z)',
      exponential: 'Exponential: r·e^(iθ)',
    },
    identities: {
      title: 'Key Identities',
      euler: 'e^(iπ) = −1 (Euler)',
    },
    arithmetic: {
      title: 'Arithmetic Rules',
      add: 'Add: real and imag parts separately',
      multiply: 'Multiply: FOIL then use i²=−1',
      divide: 'Divide: multiply by conjugate of denominator',
    },
    conjugate: {
      title: 'Conjugate & Modulus',
    },
  },
} as const;

const messages = { ...en, complexPanel };

/** The panel as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <ComplexPanel />
    </Activity>
  );
}

describe('parseRectangular', () => {
  it.each([
    ['1e3', { real: 1000, imag: 0 }],
    ['.5', { real: 0.5, imag: 0 }],
    ['-.5', { real: -0.5, imag: 0 }],
    ['3.', { real: 3, imag: 0 }],
    ['2.5e-1', { real: 0.25, imag: 0 }],
    ['1E3', { real: 1000, imag: 0 }],
    ['i', { real: 0, imag: 1 }],
    ['-i', { real: 0, imag: -1 }],
    ['.5i', { real: 0, imag: 0.5 }],
    ['2e2i', { real: 0, imag: 200 }],
    ['3+4i', { real: 3, imag: 4 }],
    ['3 - 4i', { real: 3, imag: -4 }],
    ['1e3-2.5e-1i', { real: 1000, imag: -0.25 }],
    ['.5+.25i', { real: 0.5, imag: 0.25 }],
    ['2+i', { real: 2, imag: 1 }],
    ['2-i', { real: 2, imag: -1 }],
  ])('parses %s', (input, expected) => {
    expect(parseRectangular(input)).toEqual(expected);
  });

  it.each(['', '.', 'e3', '1e', '1+', 'abc', '1+2', '1..2'])('rejects %j', (input) => {
    expect(parseRectangular(input)).toBeNull();
  });
});

describe('argumentOf', () => {
  it('reports degrees as the primary angle and radians as the secondary one', () => {
    const { degrees, radians } = argumentOf(new Complex(0, 2));
    expect(degrees).toBeCloseTo(90, 12);
    expect(radians).toBeCloseTo(Math.PI / 2, 12);
  });

  it('uses the principal value (-180, 180]', () => {
    expect(argumentOf(new Complex(-1, 0)).degrees).toBeCloseTo(180, 12);
    expect(argumentOf(new Complex(1, -1)).degrees).toBeCloseTo(-45, 12);
  });
});

describe('complexPower', () => {
  it('raises i to an integer power', () => {
    const r = complexPower(new Complex(0, 1), new Complex(4, 0));
    expect(r.real).toBeCloseTo(1, 12);
    expect(r.imag).toBeCloseTo(0, 12);
  });

  it('matches exp(w ln z) for a non-integer exponent: i^i = e^(-pi/2)', () => {
    const r = complexPower(new Complex(0, 1), new Complex(0, 1));
    expect(r.real).toBeCloseTo(Math.exp(-Math.PI / 2), 12);
    expect(r.imag).toBeCloseTo(0, 12);
  });

  it('gives 0 for a zero base and an exponent with positive real part, never NaN', () => {
    for (const exponent of [new Complex(0.5, 0), new Complex(2.5, 0), new Complex(1, 3)]) {
      const r = complexPower(new Complex(0, 0), exponent);
      expect(r.real).toBe(0);
      expect(r.imag).toBe(0);
    }
  });

  it('keeps integer powers of zero exact', () => {
    expect(complexPower(new Complex(0, 0), new Complex(3, 0)).real).toBe(0);
    expect(complexPower(new Complex(0, 0), new Complex(0, 0)).real).toBe(1);
  });

  it('rejects a zero base with a negative integer exponent as undefined', () => {
    expect(() => complexPower(new Complex(0, 0), new Complex(-2, 0))).toThrow(/undefined/);
  });

  it('rejects a zero base with an exponent whose real part is not positive', () => {
    expect(() => complexPower(new Complex(0, 0), new Complex(-0.5, 0))).toThrow(/undefined/);
    expect(() => complexPower(new Complex(0, 0), new Complex(0, 1))).toThrow(/undefined/);
  });
});

describe('ComplexPanel', () => {
  function renderPanel() {
    return renderWithIntl(<ComplexPanel />, { messages });
  }

  async function openUnaryAndCalculate(op: RegExp | string, z = '1+1i') {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('tab', { name: 'Unary Functions' }));
    fireEvent.change(screen.getByLabelText(/^z/), { target: { value: z } });
    await user.click(screen.getByRole('button', { name: op, pressed: false }));
    await user.click(screen.getByRole('button', { name: /^Calculate / }));
  }

  describe('unary Argand diagram', () => {
    it('lists every plotted point in the svg label and exposes no unlabelled interactive points', async () => {
      await openUnaryAndCalculate(/^Modulus/);
      const svg = await screen.findByRole('img', { name: /Argand diagram: z = / });
      expect(svg.getAttribute('aria-label')).toContain('Result = ');
      expect(svg.querySelectorAll('[role="button"], [tabindex]')).toHaveLength(0);
    });

    it('keeps the angle out of the diagram when the operation is Argument', async () => {
      await openUnaryAndCalculate(/^Argument/);
      const svg = await screen.findByRole('img', { name: /Argand diagram: z = / });
      expect(screen.getAllByText(/45/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/°/).length).toBeGreaterThan(0);
      const labels = [...svg.querySelectorAll('text')].map((t) => t.textContent);
      expect(labels).not.toContain('Result');
      expect(svg.getAttribute('aria-label')).not.toContain('Result');
    });
  });

  describe('legend', () => {
    it('keeps the series colour on the swatch and the label text in the foreground colour', async () => {
      const user = userEvent.setup();
      const { container } = renderPanel();
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      await screen.findByRole('img', { name: /^Argand diagram: / });
      const labels = [...container.querySelectorAll('span.font-bold')].filter((el) =>
        el.textContent?.trim().endsWith(':'),
      );
      expect(labels.length).toBeGreaterThanOrEqual(3);
      for (const label of labels) {
        expect(label.hasAttribute('style'), label.textContent ?? '').toBe(false);
        expect(label.classList.contains('text-foreground')).toBe(true);
      }
    });
  });

  describe('diagram text', () => {
    it('draws every svg label in a theme token, never in a series hue', async () => {
      const user = userEvent.setup();
      renderPanel();
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      const svg = await screen.findByRole('img', { name: /^Argand diagram: / });
      const texts = [...svg.querySelectorAll('text')];
      expect(texts.length).toBeGreaterThan(3);
      for (const text of texts) {
        expect(text.getAttribute('fill'), text.textContent ?? '').toMatch(
          /^var\(--color-(muted-)?foreground\)$/,
        );
      }
    });
  });

  describe('error announcements', () => {
    it('announces a binary calculation error through a live alert region with a localized message', async () => {
      const user = userEvent.setup();
      renderPanel();
      fireEvent.change(screen.getByLabelText('z₂'), { target: { value: '0' } });
      await user.click(screen.getByRole('button', { name: 'Divide' }));
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      const alert = await screen.findByRole('alert');
      expect(alert.getAttribute('data-slot')).toBe('alert');
      expect(alert.textContent).toBe(complexPanel.errors.divisionByZero);
    });

    it('announces a unary calculation error through a live alert region', async () => {
      const user = userEvent.setup();
      renderPanel();
      await user.click(screen.getByRole('tab', { name: 'Unary Functions' }));
      fireEvent.change(screen.getByLabelText(/^z/), { target: { value: '0' } });
      await user.click(screen.getByRole('button', { name: /^Natural Log/ }));
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      const alerts = await screen.findAllByRole('alert');
      expect(alerts.some((a) => a.getAttribute('data-slot') === 'alert')).toBe(true);
    });

    it('maps 0 raised to a non-positive power to the localized message, not engine text', async () => {
      const user = userEvent.setup();
      renderPanel();
      fireEvent.change(screen.getByLabelText('z₁'), { target: { value: '0' } });
      fireEvent.change(screen.getByLabelText('z₂'), { target: { value: '-0.5' } });
      await user.click(screen.getByRole('button', { name: 'Power' }));
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe(complexPanel.errors.zeroPower);
    });
  });

  describe('zero-base errors', () => {
    it('shows the zero-power message for 0 raised to a negative integer', async () => {
      const user = userEvent.setup();
      renderPanel();
      fireEvent.change(screen.getByLabelText('z₁'), { target: { value: '0' } });
      fireEvent.change(screen.getByLabelText('z₂'), { target: { value: '-2' } });
      await user.click(screen.getByRole('button', { name: 'Power' }));
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe(complexPanel.errors.zeroPower);
    });

    it('shows the logarithm-of-zero message for ln(0)', async () => {
      const user = userEvent.setup();
      renderPanel();
      await user.click(screen.getByRole('tab', { name: 'Unary Functions' }));
      fireEvent.change(screen.getByLabelText(/^z/), { target: { value: '0' } });
      await user.click(screen.getByRole('button', { name: /^Natural Log/ }));
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      const alerts = await screen.findAllByRole('alert');
      expect(alerts.some((a) => a.textContent === complexPanel.errors.logOfZero)).toBe(true);
    });
  });

  describe('overflow', () => {
    it('shows the overflow message for exp(1000) instead of a crash or a generic error', async () => {
      await openUnaryAndCalculate(/^Exponential/, '1000');
      const alerts = await screen.findAllByRole('alert');
      expect(alerts.some((a) => a.textContent === complexPanel.errors.overflow)).toBe(true);
      expect(screen.queryByRole('heading', { name: 'Result' })).toBeNull();
    });

    it('rejects an input that overflows to Infinity as invalid', async () => {
      await openUnaryAndCalculate(/^Exponential/, '1e400');
      expect(screen.getAllByText(complexPanel.input.invalidComplex).length).toBeGreaterThan(0);
    });
  });

  describe('copy feedback', () => {
    it('leaves no pending timer after unmounting following a copy', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        const { unmount } = renderPanel();
        await user.click(screen.getByRole('button', { name: /^Calculate / }));
        await user.click(await screen.findByRole('button', { name: 'Copy Rectangular form' }));
        unmount();
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('re-arms a single timer when copying twice in a row', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        renderPanel();
        await user.click(screen.getByRole('button', { name: /^Calculate / }));
        const copy = await screen.findByRole('button', { name: 'Copy Rectangular form' });
        await user.click(copy);
        const afterFirst = vi.getTimerCount();
        await user.click(copy);
        expect(vi.getTimerCount()).toBe(afterFirst);
      } finally {
        vi.useRealTimers();
      }
    });

    it('surfaces a clipboard failure in the panel instead of the console', async () => {
      const user = userEvent.setup();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      renderPanel();
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      const copy = await screen.findByRole('button', { name: 'Copy Rectangular form' });
      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));
      await user.click(copy);
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe(complexPanel.result.copyFailed);
      expect(consoleError).not.toHaveBeenCalled();
    });

    async function hideAndShow(rerender: (ui: ReactNode) => void) {
      await act(async () => {
        rerender(<Route mode="hidden" />);
      });
      await act(async () => {
        rerender(<Route mode="visible" />);
      });
    }

    it('drops the copy-failed alert when Activity hides the panel', async () => {
      const user = userEvent.setup();
      const { rerender } = renderWithIntl(<Route mode="visible" />, { messages });
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      const copy = await screen.findByRole('button', { name: 'Copy Rectangular form' });
      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));
      await user.click(copy);
      await screen.findByRole('alert');
      await hideAndShow(rerender);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('drops the copied highlight when Activity hides the panel within two seconds', async () => {
      const user = userEvent.setup();
      const { rerender } = renderWithIntl(<Route mode="visible" />, { messages });
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      await user.click(await screen.findByRole('button', { name: 'Copy Rectangular form' }));
      expect(screen.getByRole('button', { name: 'Copy Rectangular form' }).className).toContain(
        'bg-background',
      );
      await hideAndShow(rerender);
      expect(screen.getByRole('button', { name: 'Copy Rectangular form' }).className).not.toContain(
        'bg-background',
      );
    });
  });

  describe('two instances on one page', () => {
    it('share no DOM id, resolve every reference inside their own instance and use theme-aware colours', async () => {
      const user = userEvent.setup();
      const { container } = renderWithIntl(
        <>
          <section aria-label="first">
            <ComplexPanel />
          </section>
          <section aria-label="second">
            <ComplexPanel />
          </section>
        </>,
        { messages },
      );
      for (const button of screen.getAllByRole('button', { name: /^Calculate / })) {
        await user.click(button);
      }
      expect(await screen.findAllByRole('img', { name: /^Argand diagram: / })).toHaveLength(2);

      expect(duplicateIds(container)).toEqual([]);
      for (const name of ['first', 'second']) {
        const instance = screen.getByRole('region', { name });
        expect(urlReferenceCount(instance)).toBeGreaterThan(0);
        expect(unresolvedReferences(instance)).toEqual([]);
      }
      expect(themeBlindColours(container)).toEqual([]);
    });

    it('holds no dark-only or pale colour literal in its source', () => {
      expect(themeBlindSourceLines(readPanelSource('complex-panel.tsx'))).toEqual([]);
    });
  });

  describe('localized text', () => {
    it('renders history sentences, counts and the diagram summary from the catalogue', async () => {
      const user = userEvent.setup();
      renderPanel();
      await user.click(screen.getByRole('button', { name: /^Calculate / }));
      expect(
        await screen.findByRole('img', { name: /^Argand diagram: z₁ = .*Result = / }),
      ).toBeTruthy();
      await user.click(screen.getByRole('tab', { name: 'History' }));
      expect(await screen.findByText('1 calculation')).toBeTruthy();
      expect(screen.getByText(/^\(3 \+ 4i\) × \(1 - 2i\)$/)).toBeTruthy();
    });
  });
});
