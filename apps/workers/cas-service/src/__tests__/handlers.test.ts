/**
 * Unit tests for CAS service handlers
 * Tests equation solving, differentiation, and integration
 */

import { derivative, evaluate } from 'mathjs';
import { describe, expect, it } from 'vitest';
import {
  differentiateMathExpression,
  expressionContainsVariable,
} from '../handlers/differentiate.js';
import { computeArcLength, integrateMathExpression } from '../handlers/integrate.js';
import { solveMathExpression, verifySolution } from '../handlers/solve.js';

/**
 * Asserts that `antiderivative` is an antiderivative of `integrand` in `x`:
 * d/dx antiderivative equals the integrand at every sample point where the
 * integrand is a finite real number.
 */
function expectAntiderivative(antiderivative: string | undefined, integrand: string): void {
  expect(antiderivative).toBeTypeOf('string');
  const d = derivative(antiderivative as string, 'x');
  let checked = 0;
  for (const x of [-2.3, -0.7, 0.4, 1.1, 2.9]) {
    const expected = evaluate(integrand, { x }) as unknown;
    if (typeof expected !== 'number' || !Number.isFinite(expected)) continue;
    const actual = d.evaluate({ x }) as number;
    expect(actual).toBeCloseTo(expected, 8);
    checked++;
  }
  expect(checked).toBeGreaterThanOrEqual(2);
}

async function solveFor(expression: string, precision = 10) {
  return solveMathExpression({ expression, variable: 'x', precision });
}

describe('Solve Handler', () => {
  it('should solve a linear equation', async () => {
    const result = await solveMathExpression({
      expression: '2*x + 5 = 13',
      variable: 'x',
      precision: 10,
    });

    expect(result.success).toBe(true);
    expect(result.data?.solutions).toContain(4);
  });

  it('should solve a quadratic equation', async () => {
    const result = await solveMathExpression({
      expression: 'x^2 - 5*x + 6 = 0',
      variable: 'x',
      precision: 10,
    });

    expect(result.success).toBe(true);
    expect(result.data?.solutions.length).toBeGreaterThan(0);
  });

  it('should return error for invalid equation', async () => {
    const result = await solveMathExpression({
      expression: '2*x + 5',
      variable: 'x',
      precision: 10,
    });

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('INVALID_EQUATION');
  });

  it('should verify solutions correctly', () => {
    expect(verifySolution('2*x + 5 = 13', 'x', 4)).toBe(true);
    expect(verifySolution('2*x + 5 = 13', 'x', 5)).toBe(false);
  });

  it('does not report the poles of tan(x) as roots', async () => {
    const result = await solveFor('tan(x) = 0');
    expect(result.success).toBe(true);
    const roots = result.data?.solutions as number[];
    // Roots are k*pi; the poles (k + 1/2)*pi must be absent.
    expect(roots).toContain(0);
    expect(roots.some((r) => Math.abs(r - Math.PI) < 1e-9)).toBe(true);
    for (const r of roots) {
      expect(Math.abs(Math.tan(r))).toBeLessThan(1e-8);
    }
  });

  it('finds no root for 1/x = 0 (x = 0 is a pole)', async () => {
    const result = await solveFor('1/x = 0');
    expect(result.success).toBe(false);
  });

  it('reports x = x as an identity, not as the single solution 0', async () => {
    const result = await solveFor('x = x');
    expect(result.success).toBe(true);
    expect(result.data?.solutionType).toBe('identity');
    expect(result.data?.solutions).toEqual([]);
  });

  it('does not mistake sin(pi*x), which vanishes at every integer, for an identity', async () => {
    const result = await solveFor('sin(pi*x) = 0');
    expect(result.success).toBe(true);
    expect(result.data?.solutionType).not.toBe('identity');
    expect(result.data?.solutions).toContain(0);
    expect(result.data?.solutions).toContain(1);
  });

  it('rounds only the output, not the coefficients, at low precision', async () => {
    // x^2 = 0.04 has roots +-0.2; rounding the coefficient 0.04 to 1 decimal
    // first would solve x^2 = 0 instead.
    const result = await solveFor('x^2 = 0.04', 1);
    expect(result.success).toBe(true);
    expect(result.data?.solutions).toContain(0.2);
    expect(result.data?.solutions).toContain(-0.2);
  });

  it('finds touching roots that have no sign change and reports the search interval', async () => {
    const result = await solveFor('sin(x)^2 = 0');
    expect(result.success).toBe(true);
    const roots = result.data?.solutions as number[];
    expect(roots).toContain(0);
    expect(roots.some((r) => Math.abs(r - Math.PI) < 1e-6)).toBe(true);
    expect(roots.some((r) => Math.abs(r + Math.PI) < 1e-6)).toBe(true);
    expect(result.data?.searchInterval).toEqual({ lower: -100, upper: 100 });
  });
});

describe('Differentiate Handler', () => {
  it('should differentiate a polynomial', async () => {
    const result = await differentiateMathExpression({
      expression: 'x^2 + 3*x + 2',
      variable: 'x',
      order: 1,
      simplify: true,
    });

    expect(result.success).toBe(true);
    // d/dx(x^2 + 3x + 2) = 2x + 3. mathjs renders this as "2 * x + 3".
    // Assert the actual content (whitespace-insensitive) rather than mere existence.
    const derivative = result.data?.derivative ?? '';
    const compact = derivative.replace(/\s+/g, '');
    // Leading coefficient 2 multiplied by a single x.
    expect(compact).toMatch(/2\*?x/);
    // Constant term 3 from differentiating 3x; the +2 constant vanishes.
    expect(compact).toMatch(/3/);
    // Exactly one occurrence of the variable x in the linear result.
    expect((compact.match(/x/g) ?? []).length).toBe(1);
    // The constant 2 must NOT survive differentiation as a standalone term.
    expect(compact).not.toMatch(/\+2$/);
  });

  it('should compute second derivative', async () => {
    const result = await differentiateMathExpression({
      expression: 'x^3',
      variable: 'x',
      order: 2,
      simplify: true,
    });

    expect(result.success).toBe(true);
    // d^2/dx^2(x^3) = 6x. mathjs renders this as "6 * x".
    const derivative = result.data?.derivative ?? '';
    const compact = derivative.replace(/\s+/g, '');
    // Coefficient 6 multiplied by a single x, with no remaining power.
    expect(compact).toMatch(/^6\*?x$/);
  });

  it('should return error for invalid expression', async () => {
    const result = await differentiateMathExpression({
      expression: 'invalid@#$',
      variable: 'x',
      order: 1,
      simplify: true,
    });

    expect(result.success).toBe(false);
  });

  it('should detect variable presence', () => {
    expect(expressionContainsVariable('x^2 + 3*x', 'x')).toBe(true);
    expect(expressionContainsVariable('5 + 2', 'x')).toBe(false);
    expect(expressionContainsVariable('y^2', 'x')).toBe(false);
  });
});

describe('Integrate Handler', () => {
  it('should integrate a polynomial indefinitely', async () => {
    const result = await integrateMathExpression({
      expression: 'x^2',
      variable: 'x',
      simplify: true,
    });

    expect(result.success).toBe(true);
    expectAntiderivative(result.data?.integral, 'x^2');
    expect(result.data?.definite).toBe(false);
  });

  it.each([
    'x^2 + 3*x',
    '2*x^3',
    '1/x^2',
    '1/x',
    'sin(x)',
    'cos(3*x)',
    'exp(2*x + 1)',
    'sqrt(x)',
    'exp(1)',
    '5 - 4*x^3 + x/2',
    '(2*x - 1)^4',
    '3 / (2*x + 1)',
    '-sin(x)',
  ])('returns a verified antiderivative of %s', async (expression) => {
    const result = await integrateMathExpression({ expression, variable: 'x', simplify: true });
    expect(result.success).toBe(true);
    expectAntiderivative(result.data?.integral, expression);
  });

  it('returns a verified antiderivative without simplification as well', async () => {
    const result = await integrateMathExpression({
      expression: 'x^2 + 3*x',
      variable: 'x',
      simplify: false,
    });
    expect(result.success).toBe(true);
    expectAntiderivative(result.data?.integral, 'x^2 + 3*x');
  });

  it('returns NO_CLOSED_FORM instead of a wrong antiderivative', async () => {
    for (const expression of ['x^2*exp(x)', 'sin(x)*cos(x)/(x^2 + 1)', 'exp(x^2)']) {
      const result = await integrateMathExpression({ expression, variable: 'x', simplify: true });
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('NO_CLOSED_FORM');
    }
  });

  it('still integrates numerically when no closed form exists and bounds are given', async () => {
    const result = await integrateMathExpression({
      expression: 'exp(-x^2)',
      variable: 'x',
      lowerBound: 0,
      upperBound: 1,
      simplify: true,
    });
    expect(result.success).toBe(true);
    // Reference: (sqrt(pi)/2) * erf(1) = 0.7468241328124270 (A&S 7.1).
    expect(result.data?.numericValue).toBeCloseTo(0.746824132812427, 9);
  });

  it('reports an error estimate for definite integrals', async () => {
    const result = await integrateMathExpression({
      expression: 'sin(x)',
      variable: 'x',
      lowerBound: 0,
      upperBound: Math.PI,
      simplify: true,
    });
    expect(result.success).toBe(true);
    // Closed form: -cos(pi) + cos(0) = 2.
    expect(result.data?.numericValue).toBeCloseTo(2, 10);
    expect(result.data?.estimatedError).toBeTypeOf('number');
    expect(result.data?.estimatedError).toBeLessThan(1e-8);
  });

  it.each([
    ['1/x', -1, 1, 'NON_REAL_OR_SINGULAR'],
    ['sqrt(x)', -1, 1, 'NON_REAL_OR_SINGULAR'],
    ['log(x)', -2, 1, 'NON_REAL_OR_SINGULAR'],
    // No sample lands on the pole at 0, but the integral diverges there.
    ['1/x', -1, 2, 'NOT_CONVERGED'],
  ])(
    'rejects the integrand %s on [%d, %d] with %s',
    async (expression, lowerBound, upperBound, code) => {
      const result = await integrateMathExpression({
        expression,
        variable: 'x',
        lowerBound,
        upperBound,
        simplify: true,
      });
      expect(result.success).toBe(false);
      expect(result.data).toBeUndefined();
      expect(result.error?.code).toBe(code);
    },
  );

  it('rejects an arc length whose integrand is not real on the interval', async () => {
    const result = await computeArcLength('sqrt(x)', 'x', -1, 1);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('NON_REAL_OR_SINGULAR');
  });

  it('should compute definite integral', async () => {
    const result = await integrateMathExpression({
      expression: 'x^2',
      variable: 'x',
      lowerBound: 0,
      upperBound: 1,
      simplify: true,
    });

    expect(result.success).toBe(true);
    expect(result.data?.definite).toBe(true);
    expect(result.data?.numericValue).toBeCloseTo(0.333333, 4);
  });

  it('should return error for invalid expression', async () => {
    const result = await integrateMathExpression({
      expression: 'invalid@#$',
      variable: 'x',
      simplify: true,
    });

    expect(result.success).toBe(false);
  });

  it('should handle constant integration', async () => {
    const result = await integrateMathExpression({
      expression: '5',
      variable: 'x',
      lowerBound: 0,
      upperBound: 2,
      simplify: true,
    });

    expect(result.success).toBe(true);
    expect(result.data?.numericValue).toBeCloseTo(10, 4);
  });
});
