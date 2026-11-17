import { describe, expect, it } from 'vitest';
import { findExtrema, findRoots } from './PlotAnalysisPanel';

const TWO_PI = 2 * Math.PI;

describe('findRoots', () => {
  it('finds the sign-change roots of sin(x)', () => {
    const roots = findRoots(Math.sin, -TWO_PI + 0.1, TWO_PI - 0.1, 400);
    expect(roots).toHaveLength(3);
    for (const [i, r] of roots.entries()) {
      expect(r).toBeCloseTo((i - 1) * Math.PI, 6);
    }
  });

  it('does not report the poles of tan(x) as x-intercepts', () => {
    const roots = findRoots(Math.tan, -TWO_PI + 0.1, TWO_PI - 0.1, 400);
    for (const r of roots) {
      const nearestMultiple = Math.round(r / Math.PI) * Math.PI;
      expect(Math.abs(r - nearestMultiple)).toBeLessThan(1e-6);
      expect(Math.abs(Math.tan(r))).toBeLessThan(1e-5);
    }
    expect(roots).toHaveLength(3); // -pi, 0, pi (the poles at +-pi/2, +-3pi/2 are skipped)
  });

  it('does not report the pole of 1/x as an intercept', () => {
    expect(findRoots((x) => 1 / x, -3, 3.1, 400)).toEqual([]);
  });

  it('finds the even-multiplicity root of x^2 and (x-1)^2', () => {
    const r0 = findRoots((x) => x * x, -3.01, 3.07, 400);
    expect(r0).toHaveLength(1);
    expect(r0[0]).toBeCloseTo(0, 6);

    const r1 = findRoots((x) => (x - 1) ** 2, -3.01, 3.07, 400);
    expect(r1).toHaveLength(1);
    expect(r1[0]).toBeCloseTo(1, 6);
  });

  it('finds the touching roots of sin(x)^2', () => {
    const roots = findRoots((x) => Math.sin(x) ** 2, -4.01, 4.07, 400);
    expect(roots).toHaveLength(3);
    for (const [i, r] of roots.entries()) {
      expect(r).toBeCloseTo((i - 1) * Math.PI, 5);
    }
  });

  it('does not report x^2 + 0.001 (near miss) as a root', () => {
    expect(findRoots((x) => x * x + 1e-3, -3, 3, 400)).toEqual([]);
  });

  it('reports a sample that lands exactly on a root', () => {
    // grid over [-2, 2] with 4 samples hits x = 0 exactly
    const roots = findRoots((x) => (x === 0 ? 0 : x), -2, 2, 4);
    expect(roots).toEqual([0]);
  });

  it('does not report the underflow plateau of exp(-x^2) as roots', () => {
    expect(findRoots((x) => Math.exp(-x * x), -40, 40, 200)).toEqual([]);
  });

  it('does not report x^2 + 1e-10 (near miss) as a root', () => {
    expect(findRoots((x) => x * x + 1e-10, -5.03, 5, 200)).toEqual([]);
  });
});

describe('findExtrema', () => {
  it('finds no extremum at the pole of 1/x^2', () => {
    const { minima, maxima } = findExtrema((x) => 1 / (x * x), -3.01, 3.07, 400);
    expect(minima).toEqual([]);
    expect(maxima).toEqual([]);
  });

  it('still finds the true extremum of cos(x)', () => {
    const { minima, maxima } = findExtrema(Math.cos, -1, 4.1, 400);
    expect(maxima).toHaveLength(1);
    expect(maxima[0]).toBeCloseTo(0, 4);
    expect(minima).toHaveLength(1);
    expect(minima[0]).toBeCloseTo(Math.PI, 4);
  });
});
