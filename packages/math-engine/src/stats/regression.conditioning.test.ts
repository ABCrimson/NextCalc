/**
 * Conditioning tests for regression: offset and small-scale x data.
 *
 * Reference values are closed forms: (x - 2000)^2 = x^2 - 4000x + 4e6 and
 * (x - 2000)^3 = x^3 - 6000x^2 + 1.2e7x - 8e9, so an exact fit must
 * reproduce those monomial coefficients and every data point.
 */

import { describe, expect, it } from 'vitest';
import { linearRegression, polynomialRegression, predict } from './regression';

const years = Array.from({ length: 11 }, (_, i) => 2000 + i);

function relErr(actual: number | undefined, expected: number): number {
  return Math.abs((actual ?? Number.NaN) - expected) / Math.abs(expected);
}

describe('polynomialRegression on offset x (calendar years)', () => {
  it('recovers the exact quadratic (x - 2000)^2', () => {
    const y = years.map((x) => (x - 2000) ** 2);
    const result = polynomialRegression(years, y, 2);

    expect(relErr(result.coefficients[0], 4e6)).toBeLessThan(1e-9);
    expect(relErr(result.coefficients[1], -4000)).toBeLessThan(1e-9);
    expect(relErr(result.coefficients[2], 1)).toBeLessThan(1e-9);
    const fitted = predict(result, years) as number[];
    fitted.forEach((v, i) => {
      expect(Math.abs(v - (y[i] ?? Number.NaN))).toBeLessThan(1e-6);
    });
    expect(result.r2).toBeCloseTo(1, 12);
  });

  it('recovers the exact cubic (x - 2000)^3', () => {
    const y = years.map((x) => (x - 2000) ** 3);
    const result = polynomialRegression(years, y, 3);

    expect(relErr(result.coefficients[0], -8e9)).toBeLessThan(1e-9);
    expect(relErr(result.coefficients[1], 1.2e7)).toBeLessThan(1e-9);
    expect(relErr(result.coefficients[2], -6000)).toBeLessThan(1e-9);
    expect(relErr(result.coefficients[3], 1)).toBeLessThan(1e-9);
    const fitted = predict(result, years) as number[];
    fitted.forEach((v, i) => {
      expect(Math.abs(v - (y[i] ?? Number.NaN))).toBeLessThan(1e-3);
    });
  });

  it('reports a small condition number for the centred, scaled design', () => {
    const y = years.map((x) => (x - 2000) ** 2);
    const result = polynomialRegression(years, y, 2);
    expect(result.conditionNumber).toBeGreaterThanOrEqual(1);
    expect(result.conditionNumber).toBeLessThan(10);
  });

  it('fits tiny-scale x without declaring the system singular', () => {
    const x = [1e-6, 2e-6, 3e-6, 4e-6];
    const y = x.map((v) => 3e6 * v + 1);
    const result = polynomialRegression(x, y, 1);
    expect(relErr(result.coefficients[1], 3e6)).toBeLessThan(1e-9);
    expect(relErr(result.coefficients[0], 1)).toBeLessThan(1e-9);
  });

  it('still throws when x has fewer distinct values than parameters', () => {
    expect(() => polynomialRegression([1, 1, 1, 2], [1, 2, 3, 4], 2)).toThrow(/singular/);
  });
});

describe('linearRegression degeneracy test is scale-invariant', () => {
  it('fits x on the 1e-6 scale', () => {
    const x = [1e-6, 2e-6, 3e-6, 4e-6];
    const y = x.map((v) => 3e6 * v + 1);
    const result = linearRegression(x, y);
    expect(relErr(result.slope, 3e6)).toBeLessThan(1e-9);
    expect(relErr(result.intercept, 1)).toBeLessThan(1e-9);
  });

  it('fits x offset by 1e9 with unit spacing', () => {
    const x = [1e9, 1e9 + 1, 1e9 + 2];
    const result = linearRegression(x, [1, 2, 3]);
    expect(result.slope).toBeCloseTo(1, 9);
  });

  it('throws when every x is identical', () => {
    expect(() => linearRegression([1e-7, 1e-7, 1e-7], [1, 2, 3])).toThrow(/identical/);
    expect(() => linearRegression([0.1, 0.1, 0.1], [1, 2, 3])).toThrow(/identical/);
  });
});
