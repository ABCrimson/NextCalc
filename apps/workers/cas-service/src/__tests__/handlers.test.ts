/**
 * Unit tests for CAS service handlers
 * Tests equation solving, differentiation, and integration
 */

import { derivative, evaluate } from 'mathjs';
import { describe, expect, it } from 'vitest';
import { differentiateMathExpression } from '../handlers/differentiate.js';
import { computeArcLength, integrateMathExpression } from '../handlers/integrate.js';
import { solveMathExpression } from '../handlers/solve.js';
import { MAX_NODES, parse, parseUntrusted, UNSUPPORTED_EXPRESSION_MESSAGE } from '../math.js';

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

describe('Untrusted input (one hardened mathjs instance)', () => {
  const attacks = [
    'import({pi: 4}, {override: true})',
    'createUnit("u")',
    'ones(20000, 20000)',
    'sum(1:1e9)',
    'evaluate("2+2")',
    'f(t) = t^2',
    'a = 3',
    'x; x',
    '[1, 2, 3]',
    'y * x',
  ];

  it.each(attacks)('solve rejects %s with PARSE_ERROR before evaluating it', async (attack) => {
    // A side containing "=" splits differently; put the attack on the left.
    const result = await solveFor(attack.includes('=') ? attack : `${attack} = x`);
    expect(result.success).toBe(false);
    if (!attack.includes('=')) expect(result.error?.code).toBe('PARSE_ERROR');
  });

  it.each(attacks)('differentiate rejects %s with PARSE_ERROR', async (attack) => {
    const result = await differentiateMathExpression({
      expression: attack,
      variable: 'x',
      order: 1,
      simplify: true,
    });
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('PARSE_ERROR');
  });

  it.each(attacks)('integrate rejects %s with PARSE_ERROR', async (attack) => {
    const result = await integrateMathExpression({
      expression: attack,
      variable: 'x',
      lowerBound: 0,
      upperBound: 1,
      simplify: true,
    });
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('PARSE_ERROR');
  });

  it('rejects ones(20000,20000) = x with the fixed message, before any allocation', async () => {
    const result = await solveFor('ones(20000,20000) = x');
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('PARSE_ERROR');
    expect(result.error?.message).toBe(UNSUPPORTED_EXPRESSION_MESSAGE);
  });

  it('keeps pi intact for later requests after attempts to redefine it', async () => {
    await solveFor('pi = x');
    await solveFor('import({pi: 4}, {override: true}) + x = 1');
    await differentiateMathExpression({
      expression: 'import({pi: 4}, {override: true})',
      variable: 'x',
      order: 1,
      simplify: true,
    });
    await integrateMathExpression({
      expression: 'import({pi: 4}, {override: true})',
      variable: 'x',
      lowerBound: 0,
      upperBound: 1,
      simplify: true,
    });
    const result = await integrateMathExpression({
      expression: 'pi',
      variable: 'x',
      lowerBound: 0,
      upperBound: 1,
      simplify: true,
    });
    expect(result.success).toBe(true);
    // The integral of the constant pi over [0, 1] is pi.
    expect(result.data?.numericValue).toBeCloseTo(Math.PI, 10);
  });

  it('disables mutating, evaluating and allocating functions on the instance itself', () => {
    // Defence below the allow-list: even a compiled tree cannot reach them.
    for (const source of ['createUnit("zz")', 'evaluate("1")', 'ones(3, 3)', '1:5', 'import({})']) {
      expect(() => parse(source).compile().evaluate({})).toThrow(/is disabled/);
    }
    expect(parse('pi').compile().evaluate({})).toBe(Math.PI);
  });

  it('accepts elementary functions, constants and the request variable', () => {
    for (const expression of ['sin(x)^2 + log(x, 2) - sqrt(abs(x))', 'e^(i*pi) + PI*E', '2x + 3']) {
      expect(parseUntrusted(expression, 'x').ok).toBe(true);
    }
    expect(parseUntrusted('t^2', 't').ok).toBe(true);
    expect(parseUntrusted('t^2', 'x').ok).toBe(false);
  });

  it('rejects trees larger than MAX_NODES', () => {
    const large = Array.from({ length: MAX_NODES }, () => 'x').join(' + ');
    const outcome = parseUntrusted(large, 'x');
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? '' : outcome.message).toBe(UNSUPPORTED_EXPRESSION_MESSAGE);
  });

  it('keeps the parser message for a syntax error in the user text', () => {
    const outcome = parseUntrusted('2 +* x', 'x');
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? '' : outcome.message).toMatch(/^Failed to parse expression: /);
  });
});

describe('Error messages do not leak internals', () => {
  it('reports a differentiation failure with a fixed message', async () => {
    // mathjs itself throws: Cannot process function "sign" in derivative ...
    const result = await differentiateMathExpression({
      expression: 'sign(x)',
      variable: 'x',
      order: 1,
      simplify: true,
    });
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('DIFFERENTIATION_ERROR');
    expect(result.error?.message).not.toMatch(/Cannot process|derivative:/);
    expect(result.error?.details).toBeUndefined();
  });

  it('reports an arc length whose derivative mathjs cannot form with a fixed message', async () => {
    const result = await computeArcLength('sign(x)', 'x', 0, 1);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('ARC_LENGTH_ERROR');
    expect(result.error?.message).not.toMatch(/Cannot process/);
  });

  it('reports quadrature failures with fixed wording and no evaluation details', async () => {
    const result = await integrateMathExpression({
      expression: 'sqrt(x)',
      variable: 'x',
      lowerBound: -1,
      upperBound: 1,
      simplify: true,
    });
    expect(result.error?.code).toBe('NON_REAL_OR_SINGULAR');
    expect(result.error?.message).toBe(
      'The integrand is not a finite real number everywhere on the interval',
    );
  });
});

describe('Solve tolerances follow the scale of the equation', () => {
  it.each(['1e-9*x = 0', 'x/1e9 = 0'])('solves %s as a linear equation with root 0', async (eq) => {
    const result = await solveFor(eq, 12);
    expect(result.success).toBe(true);
    expect(result.data?.solutionType).not.toBe('identity');
    expect(result.data?.solutions).toEqual([0]);
  });

  it('reports 0.1*x + 0.2*x = 0.3*x as an identity despite rounding', async () => {
    const result = await solveFor('0.1*x + 0.2*x = 0.3*x');
    expect(result.success).toBe(true);
    expect(result.data?.solutionType).toBe('identity');
  });

  it('finds no solution for x = x + 1e-9 (a non-zero constant difference)', async () => {
    const result = await solveFor('x = x + 1e-9', 12);
    expect(result.success).toBe(false);
  });

  it('does not report the tiny values of (x-0.3)^2*exp(x) for negative x as roots', async () => {
    const result = await solveFor('(x-0.3)^2*exp(x) = 0', 6);
    expect(result.success).toBe(true);
    expect(result.data?.solutions).toEqual([0.3]);
  });

  it('finds no root for exp(-x^2) = 0, which only underflows far from 0', async () => {
    const result = await solveFor('exp(-x^2) = 0', 6);
    expect(result.success).toBe(false);
  });

  it('finds only x = 0 for x*exp(-x^2) = 0, despite its underflowing tails', async () => {
    const result = await solveFor('x*exp(-x^2) = 0', 6);
    expect(result.success).toBe(true);
    expect(result.data?.solutions).toEqual([0]);
  });

  it('finds the sign-change root of 1e-15*exp(x)*(x-0.3) = 0 whatever the scale', async () => {
    const result = await solveFor('1e-15*exp(x)*(x-0.3) = 0', 6);
    expect(result.success).toBe(true);
    expect(result.data?.solutions).toEqual([0.3]);
  });

  it('finds the same roots for 1e-12*sin(x) = 0 as for sin(x) = 0', async () => {
    const scaled = await solveFor('1e-12*sin(x) = 0');
    const plain = await solveFor('sin(x) = 0');
    expect(plain.success).toBe(true);
    // k*pi on [-100, 100]: k = -31..31
    expect(plain.data?.solutions).toHaveLength(63);
    expect(scaled.success).toBe(true);
    expect(scaled.data?.solutions).toEqual(plain.data?.solutions);
  });

  it('finds all 201 integer roots of sin(pi*x) = 0 on [-100, 100]', async () => {
    const result = await solveFor('sin(pi*x) = 0');
    expect(result.success).toBe(true);
    const roots = result.data?.solutions as number[];
    expect(roots).toHaveLength(201);
    expect(roots).toContain(-100);
    expect(roots).toContain(100);
  });

  // A grid root at the edge of the domain or of the interval has one finite neighbour
  it.each([
    ['sqrt(x) = 0', [0]],
    ['x*sqrt(x) = 0', [0]],
    ['acos(x) = 0', [1]],
    ['sqrt(1 - x^2) = 0', [-1, 1]],
    ['exp(x)*(x-100) = 0', [100]],
  ])('finds the root of %s with only one finite neighbour', async (eq, expected) => {
    const result = await solveFor(eq, 6);
    expect(result.success).toBe(true);
    expect(result.data?.solutions).toEqual(expected);
  });

  // Smooth enough on the samples 0..10 to pass as a degree-9 polynomial there
  it.each([
    ['sin(pi*x/200) = 0', [0]],
    ['2^(x/200) = 1', [0]],
    ['pow(2, x/200) = 1', [0]],
  ])('solves %s by the numeric scan, not as a polynomial', async (eq, expected) => {
    const result = await solveFor(eq, 6);
    expect(result.success).toBe(true);
    expect(result.data?.solutionType).toBe('numeric');
    expect(result.data?.searchInterval).toEqual({ lower: -100, upper: 100 });
    expect(result.data?.solutions).toEqual(expected);
  });

  it.each([
    ['pow(x, 2) + 1 = 0', 'x^2 + 1 = 0'],
    ['pow(x, 3) + 8 = 0', 'x^3 + 8 = 0'],
  ])('solves %s like %s', async (p, c) => {
    const viaPow = await solveFor(p, 6);
    const viaCaret = await solveFor(c, 6);
    expect(viaPow.success).toBe(true);
    expect(viaPow.data).toEqual({ ...viaCaret.data, expression: p });
  });

  it('finds all 201 touching roots of sin(pi*x)^2 = 0, including the interval ends', async () => {
    const result = await solveFor('sin(pi*x)^2 = 0');
    expect(result.success).toBe(true);
    const roots = result.data?.solutions as number[];
    expect(roots).toHaveLength(201);
    expect(roots).toContain(-100);
    expect(roots).toContain(100);
  });
});
