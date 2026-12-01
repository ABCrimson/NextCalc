/**
 * Tests for symbolic integration
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ExpressionNode } from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { differentiate } from './differentiate';
import { astToString, integrate, integrateDefinite } from './integrate';

describe('integrate', () => {
  describe('power rule', () => {
    it('integrates x to x^2/2', () => {
      const result = integrate('x', 'x');
      const resultStr = astToString(result);
      expect(resultStr).toContain('2');
      expect(resultStr).toContain('^');
    });

    it('integrates x^2 to x^3/3', () => {
      const result = integrate(parse('x^2'), 'x');
      const resultStr = astToString(result);
      expect(resultStr).toContain('3');
    });

    it('integrates x^5 to x^6/6', () => {
      const result = integrate('x^5', 'x');
      const resultStr = astToString(result);
      expect(resultStr).toContain('6');
    });
  });

  describe('constant rule', () => {
    it('integrates constant 5', () => {
      const result = integrate('5', 'x');
      const resultStr = astToString(result);
      expect(resultStr).toContain('5');
      expect(resultStr).toContain('x');
    });
  });

  describe('exponential functions', () => {
    it('integrates exp(x) to exp(x)', () => {
      const result = integrate('exp(x)', 'x');
      const resultStr = astToString(result);
      expect(resultStr).toContain('exp');
    });
  });

  describe('trigonometric functions', () => {
    it('integrates sin(x) to -cos(x)', () => {
      const result = integrate('sin(x)', 'x');
      const resultStr = astToString(result);
      expect(resultStr).toContain('cos');
      expect(resultStr).toBe('(-cos(x))');
    });

    it('integrates cos(x) to sin(x)', () => {
      const result = integrate('cos(x)', 'x');
      const resultStr = astToString(result);
      expect(resultStr).toContain('sin');
    });
  });

  describe('linearity', () => {
    it('integrates sum x + 5', () => {
      const result = integrate('x + 5', 'x');
      const resultStr = astToString(result);
      // Should be x^2/2 + 5x
      expect(resultStr).toBeTruthy();
    });

    it('integrates 2*x', () => {
      const result = integrate('2 * x', 'x');
      const resultStr = astToString(result);
      expect(resultStr).toContain('2');
    });
  });

  describe('definite integrals', () => {
    it('calculates ∫₀¹ x^2 dx = 1/3', () => {
      const result = integrateDefinite('x^2', 'x', 0, 1, 'numerical');
      expect(result).toBeCloseTo(1 / 3, 3);
    });

    it('calculates ∫₀^π sin(x) dx ≈ 2', () => {
      const result = integrateDefinite('sin(x)', 'x', 0, Math.PI, 'numerical');
      expect(result).toBeCloseTo(2, 3);
    });

    it('calculates ∫₁² x dx = 1.5', () => {
      const result = integrateDefinite('x', 'x', 1, 2, 'numerical');
      expect(result).toBeCloseTo(1.5, 3);
    });
  });

  describe('integration by parts', () => {
    it('integrates x*ln(x) to (x^2/2)*ln(x) - x^2/4', () => {
      const result = integrate('x*ln(x)', 'x');
      const resultStr = astToString(result);

      // The result should contain ln(x) and x^2 terms
      expect(resultStr).toContain('ln');
      expect(resultStr).toContain('^');

      // Verify numerically: the definite integral ∫₁ᵉ x*ln(x) dx
      // = [(x²/2)*ln(x) - x²/4]₁ᵉ
      // = (e²/2)*1 - e²/4 - (1/2)*0 + 1/4
      // = e²/4 + 1/4
      const definiteResult = integrateDefinite('x*ln(x)', 'x', 1, Math.E, 'symbolic');
      const expected = Math.E ** 2 / 4 + 1 / 4;
      expect(definiteResult).toBeCloseTo(expected, 6);
    });
  });

  describe('variable-free factors and by-parts arity (me-symbolic-04)', () => {
    /** Central-difference check that d/dx F(x) equals f(x) at several points, with a = 3. */
    const expectAntiderivative = (integrand: string, antiderivative: ExpressionNode) => {
      const at = (expr: string | ExpressionNode, x: number): number => {
        const result = evaluate(expr, { variables: { x, a: 3 } });
        if (!result.success) throw new Error(`evaluation failed at x = ${x}`);
        return Number(result.value);
      };
      const h = 1e-5;
      for (const x of [0.3, 0.9, 1.7, 2.4]) {
        const slope = (at(antiderivative, x + h) - at(antiderivative, x - h)) / (2 * h);
        expect(slope).toBeCloseTo(at(integrand, x), 5);
      }
    };

    it.each(['2*a*x', 'a*x', 'a*sin(x)', 'x*a*2', '3*a*x*exp(x)', '2*(-x)', 'a*(-x)*3'])(
      'keeps every variable-free factor of %s',
      (integrand) => {
        expectAntiderivative(integrand, integrate(integrand, 'x'));
      },
    );

    it('declines x*exp(x)*sin(x) rather than dropping a factor', () => {
      let result: ExpressionNode | undefined;
      try {
        result = integrate('x*exp(x)*sin(x)', 'x');
      } catch {
        return; // declining is correct
      }
      expectAntiderivative('x*exp(x)*sin(x)', result);
    });
  });

  describe('definite integrals across poles (me-symbolic-05)', () => {
    it('reports ∫₋₁¹ 1/x² dx as divergent instead of returning -2', () => {
      expect(() => integrateDefinite('1/x^2', 'x', -1, 1)).toThrow(/diverge/i);
    });

    it('reports ∫ tan(x) across π/2 as divergent', () => {
      expect(() => integrateDefinite('tan(x)', 'x', 1, 2)).toThrow(/diverge/i);
    });

    it('reports ∫₋₁¹ 1/x dx as divergent', () => {
      expect(() => integrateDefinite('1/x', 'x', -1, 1)).toThrow(/diverge/i);
    });

    it('evaluates ∫₋₁¹ √(1−x²) dx = π/2 although quadrature reaches its depth cap', () => {
      expect(integrateDefinite('sqrt(1-x^2)', 'x', -1, 1)).toBeCloseTo(Math.PI / 2, 6);
    });

    it('evaluates the oscillatory ∫₀¹⁰⁰ sin(50x) dx = (1 − cos 5000)/50', () => {
      expect(integrateDefinite('sin(50*x)', 'x', 0, 100)).toBeCloseTo((1 - Math.cos(5000)) / 50, 6);
    });

    it('still returns the exact symbolic value away from poles: ∫₁² 1/x² dx = 1/2', () => {
      expect(integrateDefinite('1/x^2', 'x', 1, 2)).toBeCloseTo(0.5, 10);
    });

    it('integrates a pole-free case exactly: ∫₀¹ x^2 dx = 1/3', () => {
      expect(integrateDefinite('x^2', 'x', 0, 1)).toBeCloseTo(1 / 3, 12);
    });

    it('keeps convergent endpoint singularities finite: ∫₀¹ 1/sqrt(x) dx = 2, ∫₀¹ ln(x) dx = -1', () => {
      expect(integrateDefinite('1/sqrt(x)', 'x', 0, 1)).toBeCloseTo(2, 5);
      expect(integrateDefinite('ln(x)', 'x', 0, 1)).toBeCloseTo(-1, 5);
    });

    it('integrates sin(x) over [0, π] exactly', () => {
      expect(integrateDefinite('sin(x)', 'x', 0, Math.PI)).toBeCloseTo(2, 12);
    });
  });

  describe('textbook forms (me-symbolic-13)', () => {
    /**
     * Central-difference check that d/dx F(x) equals f(x) at every sample point where the
     * integrand is finite, negative points included, with a = 3.
     */
    const expectAntiderivative = (integrand: string, antiderivative: ExpressionNode) => {
      const at = (expr: string | ExpressionNode, x: number): number => {
        const result = evaluate(expr, { variables: { x, a: 3 } });
        return result.success ? Number(result.value) : Number.NaN;
      };
      const h = 1e-6;
      let checked = 0;
      for (const x of [-2.2, -0.7, 0.3, 0.9, 1.7, 2.4]) {
        const f = at(integrand, x);
        if (!Number.isFinite(f)) continue;
        const slope = (at(antiderivative, x + h) - at(antiderivative, x - h)) / (2 * h);
        expect(slope, `${integrand} at x = ${x}`).toBeCloseTo(f, 4);
        checked++;
      }
      expect(checked).toBeGreaterThanOrEqual(4);
    };

    it.each([
      '1/x',
      'x/2',
      '1/x^2',
      '3/x',
      '-x',
      '-sin(x)',
      'exp(-x)',
      '-exp(-2*x)',
      'sin(-x)',
      'a',
      'e^x',
      'e^(2*x)',
      'sin(2*x)',
      'cos(x/2)',
      'exp(3*x-1)',
      '(x+1)^2',
      '(2*x-1)^(-2)',
      '1/(2*x+1)',
      '2^(3*x)',
      'sec(2*x)',
      'log(2*x+5)',
      '1/(x+4)^3',
      'x^2/3 - 4/x',
    ])('integrates %s', (integrand) => {
      expectAntiderivative(integrand, integrate(integrand, 'x'));
    });

    it('integrates a constant-base exponential with a linear exponent: ∫ 2^(3x) = 2^(3x)/(3 ln 2)', () => {
      expect(integrateDefinite('2^(3*x)', 'x', 0, 1)).toBeCloseTo(7 / (3 * Math.LN2), 10);
    });
  });

  describe('1/x antiderivative (me-symbolic-14)', () => {
    it('returns ln|x|, defined for negative x', () => {
      const result = integrate('x^(-1)', 'x');
      expect(astToString(result)).toContain('abs');
      const at = (x: number) =>
        Number((evaluate(result, { variables: { x } }) as { value: number }).value);
      expect(at(-2)).toBeCloseTo(Math.log(2), 12);
      expect(at(2)).toBeCloseTo(Math.log(2), 12);
    });

    it('gives ∫₋₃⁻¹ 1/x dx = −ln 3 exactly from the antiderivative', () => {
      expect(integrateDefinite('1/x', 'x', -3, -1)).toBeCloseTo(-Math.log(3), 12);
    });
  });

  describe('Gaussian integrand (me-symbolic-15)', () => {
    // Reference: ∫₀¹ e^(−x²) dx = (√π/2) erf(1) = 0.746824132812427 (Abramowitz & Stegun 7.1);
    // the evaluator's erf approximation is accurate to 1.5e-7.
    it('integrates exp(-x^2) to (√π/2) erf(x)', () => {
      const result = integrate('exp(-x^2)', 'x');
      expect(astToString(result)).toContain('erf');
      const at = (x: number) =>
        Number((evaluate(result, { variables: { x } }) as { value: number }).value);
      expect(at(1) - at(0)).toBeCloseTo(0.746824132812427, 6);
    });

    it('integrates exp(-4*x^2) to (√π/4) erf(2x)', () => {
      const result = integrate('exp(-4*x^2)', 'x');
      const at = (x: number) =>
        Number((evaluate(result, { variables: { x } }) as { value: number }).value);
      // ∫₀^½ e^(−4x²) dx = ½ ∫₀¹ e^(−u²) du
      expect(at(0.5) - at(0)).toBeCloseTo(0.746824132812427 / 2, 6);
    });

    it.each(['exp(-x^2)', 'exp(-4*x^2)', 'sin(x)/x', 'cos(x)/x', '1/ln(x)'])(
      'differentiates the special-function antiderivative of %s back to the integrand',
      (integrand) => {
        const back = differentiate(integrate(integrand, 'x'), 'x');
        for (const x of [0.4, 1.7, 3.2]) {
          const got = evaluate(back, { variables: { x } });
          const want = evaluate(integrand, { variables: { x } });
          expect(Number(got.success && got.value)).toBeCloseTo(
            Number(want.success && want.value),
            12,
          );
        }
      },
    );

    it('returns the quadrature value, not the approximate erf, for a Gaussian definite integral', () => {
      expect(integrateDefinite('exp(-x^2)', 'x', 0, 2)).toBeCloseTo(0.882081390762422, 10);
      expect(integrateDefinite('exp(-x^2)', 'x', 0, 1)).toBeCloseTo(0.746824132812427, 10);
    });

    it('declines exp(x^2), naming erfi rather than claiming an erf identity', () => {
      expect(() => integrate('exp(x^2)', 'x')).toThrow(/erfi/);
    });
  });

  describe('error handling', () => {
    it('throws on unsupported function', () => {
      expect(() => integrate('factorial(x)', 'x')).toThrow();
    });
  });
});

describe('error causes (me-symbolic-39)', () => {
  it('keeps the original failure as the cause of an integration error', () => {
    let thrown: unknown;
    try {
      integrate('factorial(x)', 'x');
    } catch (error) {
      thrown = error;
    }
    expect(Error.isError(thrown)).toBe(true);
    const cause = (thrown as Error).cause;
    expect(Error.isError(cause)).toBe(true);
    expect((thrown as Error).message).toContain((cause as Error).message);
  });

  it('keeps the quadrature failure as the cause of a definite-integral error', () => {
    let thrown: unknown;
    try {
      integrateDefinite('log(x)', 'x', -2, -1);
    } catch (error) {
      thrown = error;
    }
    expect(Error.isError(thrown)).toBe(true);
    expect(Error.isError((thrown as Error).cause)).toBe(true);
  });
});

describe('antiderivative property (me-symbolic-36)', () => {
  /** A number as a parseable literal: negatives are parenthesised. */
  const literal = (n: number): string => (n < 0 ? `(${n})` : `${n}`);
  /** Round to four decimals so the literal never prints in exponent notation. */
  const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

  const slope = fc
    .tuple(fc.double({ min: 0.25, max: 2, noNaN: true }), fc.boolean())
    .map(([magnitude, negative]) => round4(negative ? -magnitude : magnitude));
  const offset = fc.double({ min: -1, max: 1, noNaN: true }).map(round4);

  /** c * x^n * f(a*x + b) with f one of sin, cos, exp or the constant 1. */
  const term = fc
    .record({
      coefficient: fc.integer({ min: -5, max: 5 }).filter((c) => c !== 0),
      power: fc.integer({ min: 0, max: 3 }),
      fn: fc.constantFrom('sin', 'cos', 'exp', 'one'),
      a: slope,
      b: offset,
    })
    .map(({ coefficient, power, fn, a, b }) => {
      const factors = [
        ...(coefficient === 1 ? [] : [literal(coefficient)]),
        ...(power === 0 ? [] : [`x^${power}`]),
        ...(fn === 'one' ? [] : [`${fn}(${literal(a)}*x+${literal(b)})`]),
      ];
      return factors.length === 0 ? '1' : factors.join('*');
    });

  const integrand = fc.array(term, { minLength: 1, maxLength: 4 });

  const at = (expr: string | ExpressionNode, x: number): number => {
    const result = evaluate(expr, { variables: { x } });
    return result.success ? Number(result.value) : Number.NaN;
  };

  it('d/dx of integrate(f) equals f at random points in [0.5, 2] to 1e-6', async () => {
    await fc.assert(
      fc.property(integrand, fc.double({ min: 0.5, max: 2, noNaN: true }), (terms, x) => {
        const f = terms.join(' + ');
        const antiderivative = integrate(f, 'x');
        const h = 1e-4;
        const derivative = (at(antiderivative, x + h) - at(antiderivative, x - h)) / (2 * h);
        // Relative to the summed term magnitudes, so a sum whose terms
        // cancel near x is not held to a relative error of its tiny total.
        const scale = Math.max(1, ...terms.map((t) => Math.abs(at(t, x))));
        const expected = at(f, x);
        expect(Number.isFinite(derivative), `${f} at x = ${x}`).toBe(true);
        expect(Math.abs(derivative - expected) / scale, `${f} at x = ${x}`).toBeLessThan(1e-6);
      }),
      { seed: 20261116, numRuns: 200 },
    );
  });
});

describe('a factor of 1 beside a single variable factor', () => {
  const at = (expr: string | ExpressionNode, x: number): number => {
    const result = evaluate(expr, { variables: { x } });
    return result.success ? Number(result.value) : Number.NaN;
  };

  it.each(['1*sin(x)', '1*x^2*1', 'sin(2*x+0.5)*1'])(
    'integrates %s like the factor without the 1',
    (f) => {
      const antiderivative = integrate(f, 'x');
      for (const x of [0.5, 1.25, 2]) {
        const h = 1e-4;
        const derivative = (at(antiderivative, x + h) - at(antiderivative, x - h)) / (2 * h);
        expect(Math.abs(derivative - at(f, x)), `${f} at x = ${x}`).toBeLessThan(1e-6);
      }
    },
  );
});

describe('nested integration by parts (me-symbolic-32)', () => {
  const at = (expr: string | ExpressionNode, x: number): number => {
    const result = evaluate(expr, { variables: { x } });
    return result.success ? Number(result.value) : Number.NaN;
  };

  /** d/dx of the antiderivative (central difference) equals the integrand at five points. */
  const expectAntiderivative = (f: string) => {
    const antiderivative = integrate(f, 'x');
    for (const x of [0.5, 0.9, 1.25, 1.6, 2]) {
      const h = 1e-4;
      const derivative = (at(antiderivative, x + h) - at(antiderivative, x - h)) / (2 * h);
      const scale = Math.max(1, Math.abs(at(f, x)));
      expect(Math.abs(derivative - at(f, x)) / scale, `${f} at x = ${x}`).toBeLessThan(1e-6);
    }
    return antiderivative;
  };

  it('integrates x^2*sin(x) to -x^2 cos x + 2x sin x + 2 cos x', () => {
    const antiderivative = expectAntiderivative('x^2*sin(x)');
    for (const x of [0.5, 1, 2]) {
      const closedForm = -(x ** 2) * Math.cos(x) + 2 * x * Math.sin(x) + 2 * Math.cos(x);
      // The antiderivative is fixed up to a constant; compare differences against x = 0.
      const delta = at(antiderivative, x) - at(antiderivative, 0);
      expect(delta).toBeCloseTo(closedForm - 2 * Math.cos(0), 9);
    }
  });

  it('integrates x^4*e^x through four by-parts levels', () => {
    expectAntiderivative('x^4*exp(x)');
  });

  it('still rejects x^6*e^x with the depth error', () => {
    expect(() => integrate('x^6*exp(x)', 'x')).toThrow(/integration by parts failed/);
    let cause: unknown;
    try {
      integrate('x^6*exp(x)', 'x');
    } catch (error) {
      cause = error;
    }
    let root = cause;
    while (root instanceof Error && root.cause !== undefined) root = root.cause;
    expect(root instanceof Error ? root.message : root).toBe(
      'Integration by parts exceeded maximum depth',
    );
  });

  it('integrates a sum whose terms each recurse into by parts', () => {
    expectAntiderivative('(x^2*sin(x)) + (x*exp(x))');
  });

  it('is reentrant: repeated and interleaved integrations agree', () => {
    const first = astToString(integrate('x^2*sin(x)', 'x'));
    integrate('x*exp(x)', 'x');
    expect(astToString(integrate('x^2*sin(x)', 'x'))).toBe(first);
  });
});
