import { Complex } from '@nextcalc/math-engine/complex';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { argumentOf, ComplexPanel, complexPower, parseRectangular } from './complex-panel';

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

  it('rejects a zero base with an exponent whose real part is not positive', () => {
    expect(() => complexPower(new Complex(0, 0), new Complex(-0.5, 0))).toThrow(/undefined/);
    expect(() => complexPower(new Complex(0, 0), new Complex(0, 1))).toThrow(/undefined/);
  });
});

describe('ComplexPanel unary Argand diagram', () => {
  async function openUnaryAndCalculate(op: RegExp | string, z = '1+1i') {
    const user = userEvent.setup();
    render(<ComplexPanel />);
    await user.click(screen.getByRole('tab', { name: 'Unary Functions' }));
    fireEvent.change(screen.getByLabelText(/^z/), { target: { value: z } });
    await user.click(screen.getByRole('button', { name: op, pressed: false }));
    await user.click(screen.getByRole('button', { name: /^Calculate / }));
  }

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
