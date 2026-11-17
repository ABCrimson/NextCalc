/**
 * Comprehensive tests for Computer Algebra System
 */

import { assert, describe, expect, it } from 'vitest';
import {
  createConstantNode,
  createOperatorNode,
  createSymbolNode,
  type ExpressionNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse, parseRelationSystem } from '../parser/parser';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import { astToString } from '../symbolic/integrate';
import {
  createComputerAlgebraSystem,
  type RewriteRule,
  RuleCategory,
} from './computer-algebra-system';

describe('ComputerAlgebraSystem', () => {
  describe('Pattern Matching', () => {
    it('should create pattern with wildcards', () => {
      const cas = createComputerAlgebraSystem();
      const pattern = cas.createPattern('A + B');

      expect(pattern.wildcards.has('A')).toBe(true);
      expect(pattern.wildcards.has('B')).toBe(true);
      expect(pattern.wildcards.size).toBe(2);
    });

    it('should match simple patterns', () => {
      const cas = createComputerAlgebraSystem();
      const pattern = cas.createPattern('A + B');
      const expr = parse('x + y');

      const result = cas.match(pattern, expr);

      expect(result.matched).toBe(true);
      expect(result.bindings.size).toBe(2);
      expect(result.confidence).toBe(1.0);
    });

    it('should match patterns with same wildcard multiple times', () => {
      const cas = createComputerAlgebraSystem();
      const pattern = cas.createPattern('A + A');
      const expr = parse('x + x');

      const result = cas.match(pattern, expr);

      expect(result.matched).toBe(true);
      expect(result.bindings.size).toBe(1);
    });

    it('should not match when same wildcard has different values', () => {
      const cas = createComputerAlgebraSystem();
      const pattern = cas.createPattern('A + A');
      const expr = parse('x + y');

      const result = cas.match(pattern, expr);

      expect(result.matched).toBe(false);
    });

    it('should match nested expressions', () => {
      const cas = createComputerAlgebraSystem();
      const pattern = cas.createPattern('A * (B + C)');
      const expr = parse('2 * (x + 3)');

      const result = cas.match(pattern, expr);

      expect(result.matched).toBe(true);
      expect(result.bindings.size).toBe(3);
    });

    it('should match function patterns', () => {
      const cas = createComputerAlgebraSystem();
      const pattern = cas.createPattern('sin(A)');
      const expr = parse('sin(x)');

      const result = cas.match(pattern, expr);

      expect(result.matched).toBe(true);
      expect(result.bindings.has('A')).toBe(true);
    });

    it('should not match different operators', () => {
      const cas = createComputerAlgebraSystem();
      const pattern = cas.createPattern('A + B');
      const expr = parse('x * y');

      const result = cas.match(pattern, expr);

      expect(result.matched).toBe(false);
    });

    it('should match complex patterns', () => {
      const cas = createComputerAlgebraSystem();
      const pattern = cas.createPattern('sin(A)^2 + cos(A)^2');
      const expr = parse('sin(x)^2 + cos(x)^2');

      const result = cas.match(pattern, expr);

      expect(result.matched).toBe(true);
    });
  });

  describe('Expression Comparison', () => {
    it('compares unary-minus and relational trees structurally (me-core-15)', () => {
      const cas = createComputerAlgebraSystem();
      expect(cas.expressionEquals(parse('-x'), parse('-x'))).toBe(true);
      expect(cas.expressionEquals(parse('-x'), parse('-y'))).toBe(false);
      expect(cas.isEquivalent(parse('-x'), parse('-x'))).toBe(true);
      const [r1] = parseRelationSystem('x < 2');
      const [r2] = parseRelationSystem('x < 2');
      const [r3] = parseRelationSystem('x <= 2');
      expect(cas.expressionEquals(r1!, r2!)).toBe(true);
      expect(cas.expressionEquals(r1!, r3!)).toBe(false);
    });

    it('substitutes under unary minus and relations (me-core-15)', () => {
      const cas = createComputerAlgebraSystem();
      const two = createConstantNode(2);
      expect(evaluate(cas.substitute(parse('-x + 1'), 'x', two))).toEqual({
        success: true,
        value: -1,
      });
      const [rel] = parseRelationSystem('-x = y');
      expect(astToString(cas.substitute(rel!, 'x', two))).not.toContain('x');
    });

    it('does not count a no-op rewrite under unary minus as a change (me-core-15)', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify(parse('-x'));
      expect(result.rulesApplied).toBe(0);
      expect(result.complexityReduction).toBe(0);
    });

    it('detects wildcards and complexity under unary minus (me-core-15)', () => {
      const cas = createComputerAlgebraSystem();
      expect([...cas.createPattern('-A + B').wildcards].sort()).toEqual(['A', 'B']);
      const match = cas.match(cas.createPattern('-A'), parse('-(x + 1)'));
      expect(match.matched).toBe(true);
      expect(astToString(match.bindings.get('A')!)).toBe(astToString(parse('x + 1')));
      // -(x * 1) has 4 nodes and simplifies under the minus to -x, 2 nodes
      const result = cas.simplify(parse('-(x * 1)'));
      expect(astToString(result.expression)).toBe(astToString(parse('-x')));
      expect(result.complexityReduction).toBe(2);
    });

    it('should identify equal constants', () => {
      const cas = createComputerAlgebraSystem();
      const a = createConstantNode(5);
      const b = createConstantNode(5);

      expect(cas.expressionEquals(a, b)).toBe(true);
    });

    it('should identify unequal constants', () => {
      const cas = createComputerAlgebraSystem();
      const a = createConstantNode(5);
      const b = createConstantNode(7);

      expect(cas.expressionEquals(a, b)).toBe(false);
    });

    it('should identify equal symbols', () => {
      const cas = createComputerAlgebraSystem();
      const a = createSymbolNode('x');
      const b = createSymbolNode('x');

      expect(cas.expressionEquals(a, b)).toBe(true);
    });

    it('should identify unequal symbols', () => {
      const cas = createComputerAlgebraSystem();
      const a = createSymbolNode('x');
      const b = createSymbolNode('y');

      expect(cas.expressionEquals(a, b)).toBe(false);
    });

    it('should identify equal operator expressions', () => {
      const cas = createComputerAlgebraSystem();
      const a = parse('x + y');
      const b = parse('x + y');

      expect(cas.expressionEquals(a, b)).toBe(true);
    });

    it('should identify structurally different expressions', () => {
      const cas = createComputerAlgebraSystem();
      const a = parse('x + y');
      const b = parse('x * y');

      expect(cas.expressionEquals(a, b)).toBe(false);
    });

    it('should check equivalence after simplification', () => {
      const cas = createComputerAlgebraSystem();
      const a = parse('x + 0');
      const b = parse('x');

      expect(cas.isEquivalent(a, b)).toBe(true);
    });
  });

  describe('Algebraic Simplification', () => {
    it('should simplify x + 0 to x', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('x + 0');

      expect(result.rulesApplied).toBeGreaterThan(0);
      expect(result.complexityReduction).toBeGreaterThanOrEqual(0);
    });

    it('should simplify x * 0 to 0', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('x * 0');

      expect(result.rulesApplied).toBeGreaterThan(0);
      // Result should be constant 0
      expect(result.expression.type).toBe('ConstantNode');
    });

    it('should simplify x * 1 to x', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('x * 1');

      expect(result.rulesApplied).toBeGreaterThan(0);
    });

    it('should simplify x^0 to 1', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('x ^ 0');

      expect(result.rulesApplied).toBeGreaterThan(0);
      expect(result.expression.type).toBe('ConstantNode');
    });

    it('should simplify x^1 to x', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('x ^ 1');

      expect(result.rulesApplied).toBeGreaterThan(0);
    });

    it('should track time taken', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('(x + 0) * 1');

      expect(result.timeMs).toBeGreaterThanOrEqual(0);
    });

    it('should handle multiple simplification steps', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('(x + 0) * (y * 1)');

      expect(result.rulesApplied).toBeGreaterThan(1);
    });
  });

  describe('Trigonometric Simplification', () => {
    it('should simplify sin^2 + cos^2 to 1', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('sin(x)^2 + cos(x)^2');

      expect(result.rulesApplied).toBeGreaterThan(0);
      // Should simplify to constant 1
      const expr = result.expression;
      expect(expr.type).toBe('ConstantNode');
      if (expr.type === 'ConstantNode') {
        expect(expr.value).toBe(1);
      }
    });

    it('should expand sin(2*x) using double angle formula', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('sin(2 * x)');

      expect(result.rulesApplied).toBeGreaterThan(0);
    });
  });

  describe('Exponential Simplification', () => {
    it('should simplify exp(a) * exp(b) to exp(a+b)', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('exp(a) * exp(b)');

      expect(result.rulesApplied).toBeGreaterThan(0);
    });

    it('should simplify exp(a)^b to exp(a*b)', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('exp(a) ^ b');

      expect(result.rulesApplied).toBeGreaterThan(0);
    });
  });

  describe('Logarithmic Simplification', () => {
    const simplified = (expr: string) =>
      astToString(createComputerAlgebraSystem().simplify(expr).expression);

    it('should simplify log(a*b) to log(a) + log(b) for provably positive a, b', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('log(2 * exp(x))');

      expect(result.rulesApplied).toBeGreaterThan(0);
      const evaluated = evaluate(result.expression, { variables: { x: 0.7 } });
      assert(evaluated.success);
      expect(evaluated.value).toBeCloseTo(Math.log(2) + 0.7, 12);
    });

    it('should simplify log(a/b) to log(a) - log(b) for provably positive a, b', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('log(exp(x) / 3)');

      expect(result.rulesApplied).toBeGreaterThan(0);
      const evaluated = evaluate(result.expression, { variables: { x: 0.7 } });
      assert(evaluated.success);
      expect(evaluated.value).toBeCloseTo(0.7 - Math.log(3), 12);
    });

    it('should simplify log(a^b) to b*log(a) for a provably positive base', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('log(pi ^ b)');

      expect(result.rulesApplied).toBeGreaterThan(0);
      const evaluated = evaluate(result.expression, { variables: { b: 1.5 } });
      assert(evaluated.success);
      expect(evaluated.value).toBeCloseTo(1.5 * Math.log(Math.PI), 12);
    });

    it('keeps log(x^2), log(a*b) and log(a/b) when the operands may be negative (me-core-16)', () => {
      // log(x^2) is defined for x < 0, 2*log(x) is not
      expect(simplified('log(x ^ 2)')).toBe(astToString(parse('log(x ^ 2)')));
      expect(simplified('log(a * b)')).toBe(astToString(parse('log(a * b)')));
      expect(simplified('log(a / b)')).toBe(astToString(parse('log(a / b)')));
      expect(simplified('log(-2 * x)')).toBe(astToString(parse('log(-2 * x)')));
    });
  });

  describe('Polynomial Expansion', () => {
    const expectSameValue = (
      actual: string | ExpressionNode,
      expected: string,
      variables: Record<string, number>,
    ) => {
      const a = evaluate(actual, { variables });
      const b = evaluate(expected, { variables });
      if (!a.success || !b.success) throw new Error('evaluation failed');
      expect(Number(a.value)).toBeCloseTo(Number(b.value), 9);
    };

    it('should expand (x + y)*(a + b)', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.expand('(x + y) * (a + b)');

      // Distribution: no product of sums remains, and the value is unchanged.
      expect(astToString(result)).not.toContain('(x + y)');
      expectSameValue(result, '(x + y) * (a + b)', { x: 1.3, y: -0.7, a: 2.1, b: 0.4 });
    });

    it('should expand (x + 1)^2', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.expand('(x + 1) ^ 2');

      expectSameValue(result, 'x^2 + 2*x + 1', { x: 1.9 });
      expectSameValue(result, 'x^2 + 2*x + 1', { x: -3.2 });
    });

    it('should expand (x + 1)^3', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.expand('(x + 1) ^ 3');

      expectSameValue(result, 'x^3 + 3*x^2 + 3*x + 1', { x: 1.9 });
      expectSameValue(result, 'x^3 + 3*x^2 + 3*x + 1', { x: -3.2 });
    });

    it('should expand nested expressions', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.expand('(x + y) * (a + (b + c))');

      expectSameValue(result, '(x + y) * (a + b + c)', { x: 1.1, y: 2.3, a: -0.4, b: 5, c: 0.6 });
    });

    it('should handle high powers efficiently', () => {
      const cas = createComputerAlgebraSystem();
      const startTime = performance.now();
      const result = cas.expand('(x + 1) ^ 5');
      const endTime = performance.now();

      expectSameValue(result, '(x + 1) ^ 5', { x: 0.7 });
      expect(endTime - startTime).toBeLessThan(100); // Should be fast
    });
  });

  describe('Polynomial Factoring', () => {
    it('should attempt to factor polynomials', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.factor('x^2 - 5*x + 6', 'x');

      expect(astToString(result)).toBe(astToString(parse('(x - 2) * (x - 3)')));
    });

    it('should handle irreducible polynomials', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.factor('x^2 + 1', 'x');

      // Irreducible over the reals: returned unchanged.
      expect(astToString(result)).toBe(astToString(parse('x^2 + 1')));
    });

    // me-core-13: factor(p) and expand(factor(p)) must equal p as functions of x.
    const samplePoints = [-3, -1.5, -0.25, 0, 0.5, 1, 2.75, 4];
    const valueAt = (expr: string | ExpressionNode, x: number): number => {
      const result = evaluate(expr, { variables: { x } });
      if (!result.success) throw new Error(`evaluation failed at x = ${x}`);
      return Number(result.value);
    };
    const polynomials = [
      'x^2 - 5*x + 6',
      'x^3 - x^2 + x - 1',
      '2*x^2 - 2',
      'x^2 - 2*x + 1',
      'x^2 - x',
      '6*x^2 - 5*x + 1',
      'x^4 - 2*x^2 + 1',
      '3*x^3 - 3*x',
      '-x^2 + 4',
      'x^5 - x^4',
      '(x - 2)^3 * (x^2 + x + 1)',
    ];

    it.each(polynomials)('factor(%s) and expand(factor(p)) equal p', (p) => {
      const cas = createComputerAlgebraSystem();
      const factored = cas.factor(p, 'x');
      const expanded = cas.expand(factored);
      for (const x of samplePoints) {
        const expected = valueAt(p, x);
        expect(valueAt(factored, x)).toBeCloseTo(expected, 9);
        expect(valueAt(expanded, x)).toBeCloseTo(expected, 9);
      }
    });

    it('keeps the leading coefficient, multiplicities and irreducible cofactors', () => {
      const cas = createComputerAlgebraSystem();
      const factorsTo = (p: string, expected: string) =>
        expect(astToString(cas.factor(p, 'x'))).toBe(astToString(parse(expected)));
      factorsTo('2*x^2 - 2', '2 * (x + 1) * (x - 1)');
      factorsTo('x^2 - 2*x + 1', '(x - 1)^2');
      factorsTo('x^3 - x^2 + x - 1', '(x - 1) * (x^2 + 1)');
      factorsTo('x^2 - x', 'x * (x - 1)');
      factorsTo('6*x^2 - 5*x + 1', '(3*x - 1) * (2*x - 1)');
      expect(astToString(cas.factor('-x^2 + 4', 'x'))).toBe('((-1 * (x + 2)) * (x - 2))');
      factorsTo('x^5 - x^4', 'x^4 * (x - 1)');
    });

    it('returns an irreducible polynomial unchanged', () => {
      const cas = createComputerAlgebraSystem();
      expect(astToString(cas.factor('x^2 + 1', 'x'))).toBe(astToString(parse('x^2 + 1')));
    });
  });

  describe('Polynomial Division', () => {
    it('keeps quotient terms when a step drops the remainder by several degrees', () => {
      const cas = createComputerAlgebraSystem();
      // (x^4 + 2x^2 + 1) / (x^3 + x) = x remainder x^2 + 1
      const { quotient, remainder } = cas.dividePolynomials(
        { coefficients: [1, 0, 2, 0, 1], variable: 'x', degree: 4 },
        { coefficients: [0, 1, 0, 1], variable: 'x', degree: 3 },
      );
      expect(quotient.coefficients).toEqual([0, 1]);
      expect(remainder.coefficients).toEqual([1, 0, 1]);
    });

    it('should divide polynomials', () => {
      const cas = createComputerAlgebraSystem();

      const dividend = {
        coefficients: [6, -5, 1], // x^2 - 5x + 6
        variable: 'x',
        degree: 2,
      };

      const divisor = {
        coefficients: [-2, 1], // x - 2
        variable: 'x',
        degree: 1,
      };

      const result = cas.dividePolynomials(dividend, divisor);

      // (x^2 - 5x + 6) / (x - 2) = x - 3 exactly — ascending coefficients
      expect(result.quotient.coefficients).toEqual([-3, 1]);
      expect(result.quotient.degree).toBe(1);
      expect(result.remainder.coefficients).toEqual([0]);
      expect(result.remainder.degree).toBe(0);
    });

    it('should throw when dividing by the zero polynomial', () => {
      const cas = createComputerAlgebraSystem();

      const dividend = {
        coefficients: [1, 1],
        variable: 'x',
        degree: 1,
      };

      // Zero polynomial in a non-canonical shape (empty coefficients) —
      // regression: this used to enter an infinite loop instead of throwing.
      expect(() =>
        cas.dividePolynomials(dividend, { coefficients: [], variable: 'x', degree: -1 }),
      ).toThrow('zero polynomial');
      expect(() =>
        cas.dividePolynomials(dividend, { coefficients: [0], variable: 'x', degree: 0 }),
      ).toThrow('zero polynomial');
    });

    it('should terminate GCD of coprime polynomials with a constant', () => {
      const cas = createComputerAlgebraSystem();

      // gcd(x - 2, x - 3): the Euclidean remainder collapses to a constant,
      // then to the zero polynomial — regression for the infinite loop when
      // the zero remainder was represented as an empty coefficient array.
      const gcd = cas.gcdPolynomials(
        { coefficients: [-2, 1], variable: 'x', degree: 1 },
        { coefficients: [-3, 1], variable: 'x', degree: 1 },
      );

      expect(gcd.degree).toBe(0);
      expect(gcd.coefficients).toHaveLength(1);
      expect(gcd.coefficients[0]).not.toBe(0);
    });

    it('should compute GCD of polynomials', () => {
      const cas = createComputerAlgebraSystem();

      const a = {
        coefficients: [6, -5, 1],
        variable: 'x',
        degree: 2,
      };

      const b = {
        coefficients: [-2, 1],
        variable: 'x',
        degree: 1,
      };

      const gcd = cas.gcdPolynomials(a, b);

      // x^2 - 5x + 6 = (x - 2)(x - 3), so the monic gcd with x - 2 is x - 2.
      expect(gcd.degree).toBe(1);
      expect(gcd.coefficients[0]).toBeCloseTo(-2, 12);
      expect(gcd.coefficients[1]).toBeCloseTo(1, 12);
    });

    // me-core-32: the gcd is monic and independent of argument order and scaling.
    it('returns the same monic gcd for gcd(2x-2, x-1) and gcd(x-1, 2x-2)', () => {
      const cas = createComputerAlgebraSystem();
      const twice = { coefficients: [-2, 2], variable: 'x', degree: 1 };
      const once = { coefficients: [-1, 1], variable: 'x', degree: 1 };
      for (const gcd of [cas.gcdPolynomials(twice, once), cas.gcdPolynomials(once, twice)]) {
        expect(gcd.degree).toBe(1);
        expect(gcd.coefficients[0]).toBeCloseTo(-1, 12);
        expect(gcd.coefficients[1]).toBeCloseTo(1, 12);
      }
    });

    it('is independent of the relative scale of the two inputs', () => {
      const cas = createComputerAlgebraSystem();
      const big = { coefficients: [-2e6, 1e6, 1e6], variable: 'x', degree: 2 };
      const small = { coefficients: [-1e-6, 1e-6], variable: 'x', degree: 1 };
      for (const gcd of [cas.gcdPolynomials(big, small), cas.gcdPolynomials(small, big)]) {
        expect(gcd.degree).toBe(1);
        expect(gcd.coefficients[0]).toBeCloseTo(-1, 9);
        expect(gcd.coefficients[1]).toBeCloseTo(1, 9);
      }
    });

    it('treats a tiny non-zero constant as a unit, not as zero', () => {
      const cas = createComputerAlgebraSystem();
      const gcd = cas.gcdPolynomials(
        { coefficients: [0, 0, 1000], variable: 'x', degree: 2 },
        { coefficients: [1e-7], variable: 'x', degree: 0 },
      );
      expect(gcd.degree).toBe(0);
      expect(gcd.coefficients[0]).toBeCloseTo(1, 12);
    });

    it('finds a non-trivial gcd of float-coefficient polynomials', () => {
      const cas = createComputerAlgebraSystem();
      const mul = (p: number[], q: number[]): number[] => {
        const out = new Array<number>(p.length + q.length - 1).fill(0);
        p.forEach((pc, i) => {
          q.forEach((qc, j) => {
            out[i + j] = (out[i + j] ?? 0) + pc * qc;
          });
        });
        return out;
      };
      const poly = (coefficients: number[]) => ({
        coefficients,
        variable: 'x',
        degree: coefficients.length - 1,
      });
      const a = poly(mul([-1.1, 1], [0.3, 1]));
      const b = poly(mul([-1.1, 1], [-0.7, 1]));

      const gcd = cas.gcdPolynomials(a, b);
      expect(gcd.degree).toBe(1);
      expect(gcd.coefficients[0]).toBeCloseTo(-1.1, 9);
      expect(gcd.coefficients[1]).toBeCloseTo(1, 12);

      // lcm = (x - 1.1)(x + 0.3)(x - 0.7): degree 3, not the degree-4 product.
      expect(cas.lcmPolynomials(a, b).degree).toBe(3);
    });

    it('should compute LCM of polynomials', () => {
      const cas = createComputerAlgebraSystem();

      const a = {
        coefficients: [-2, 1],
        variable: 'x',
        degree: 1,
      };

      const b = {
        coefficients: [-3, 1],
        variable: 'x',
        degree: 1,
      };

      const lcm = cas.lcmPolynomials(a, b);

      // lcm(x - 2, x - 3) = (x - 2)(x - 3) = x^2 - 5x + 6
      expect(lcm.degree).toBe(2);
      expect(lcm.coefficients).toEqual([6, -5, 1]);
    });
  });

  describe('Partial Fractions', () => {
    it('should decompose rational functions', () => {
      const cas = createComputerAlgebraSystem();

      const rational = {
        numerator: {
          coefficients: [1, 1],
          variable: 'x',
          degree: 1,
        },
        denominator: {
          coefficients: [6, -5, 1],
          variable: 'x',
          degree: 2,
        },
      };

      const result = cas.partialFractions(rational);

      // (x + 1)/((x - 2)(x - 3)) = -3/(x - 2) + 4/(x - 3)
      expect(result.fractions).toHaveLength(2);
      expect(result.polynomialPart).toBeUndefined();
      expectRecombines(result.fractions, [1, 1], [6, -5, 1]);
      const residueAt = (root: number) =>
        result.fractions.find((f) => Math.abs(evalPoly(f.denominator, root)) < 1e-9)?.numerator
          .coefficients[0];
      expect(residueAt(2)).toBeCloseTo(-3, 9);
      expect(residueAt(3)).toBeCloseTo(4, 9);
    });

    it('should handle improper fractions', () => {
      const cas = createComputerAlgebraSystem();

      const rational = {
        numerator: {
          coefficients: [1, 1, 1],
          variable: 'x',
          degree: 2,
        },
        denominator: {
          coefficients: [1, 1],
          variable: 'x',
          degree: 1,
        },
      };

      const result = cas.partialFractions(rational);

      // (x^2 + x + 1)/(x + 1) = x + 1/(x + 1)
      expect(result.polynomialPart?.degree).toBe(1);
      expect(result.polynomialPart?.coefficients[0]).toBeCloseTo(0, 9);
      expect(result.polynomialPart?.coefficients[1]).toBeCloseTo(1, 9);
      expect(result.fractions).toHaveLength(1);
      expect(result.fractions[0]?.numerator.coefficients[0]).toBeCloseTo(1, 9);
      for (const x of [0.37, 1.7, -2.3, 6.1]) {
        const sum =
          evalPoly(result.polynomialPart ?? { coefficients: [0] }, x) +
          result.fractions.reduce(
            (acc, f) => acc + evalPoly(f.numerator, x) / evalPoly(f.denominator, x),
            0,
          );
        expect(sum).toBeCloseTo((x * x + x + 1) / (x + 1), 9);
      }
    });

    it('recombines seeded random decompositions with distinct integer roots (me-core-33)', () => {
      const cas = createComputerAlgebraSystem();
      const rng = createSeededRandom('me-core-33-partial-fractions');
      const mulLinear = (p: number[], root: number): number[] => {
        const out = new Array<number>(p.length + 1).fill(0);
        p.forEach((c, i) => {
          out[i + 1] = (out[i + 1] ?? 0) + c;
          out[i] = (out[i] ?? 0) - root * c;
        });
        return out;
      };
      for (let trial = 0; trial < 25; trial++) {
        const count = 2 + Math.floor(rng() * 3); // 2..4 roots
        const roots = new Set<number>();
        while (roots.size < count) roots.add(Math.floor(rng() * 11) - 5);
        const den = [...roots].reduce(mulLinear, [1]);
        const num = Array.from({ length: count }, () => Math.floor(rng() * 9) - 4);
        if (!num.some((c) => c !== 0)) num[0] = 1;
        const { fractions, polynomialPart } = cas.partialFractions({
          numerator: poly(num),
          denominator: poly(den),
        });

        expect(polynomialPart).toBeUndefined();
        expect(fractions).toHaveLength(count);
        for (const x of [0.37, 5.5, -5.5, 8.25]) {
          const sum = fractions.reduce(
            (acc, f) => acc + evalPoly(f.numerator, x) / evalPoly(f.denominator, x),
            0,
          );
          const expected = evalPoly({ coefficients: num }, x) / evalPoly({ coefficients: den }, x);
          expect(sum).toBeCloseTo(expected, 7);
        }
      }
    });

    const poly = (coefficients: number[]) => ({
      coefficients,
      variable: 'x',
      degree: coefficients.length - 1,
    });
    const evalPoly = (p: { coefficients: readonly number[] }, x: number) =>
      p.coefficients.reduceRight((acc, c) => acc * x + c, 0);
    /** Sum of the decomposition at x, compared with P(x)/Q(x) at off-pole probes. */
    const expectRecombines = (
      fractions: ReadonlyArray<{
        numerator: { coefficients: readonly number[] };
        denominator: { coefficients: readonly number[] };
      }>,
      numerator: number[],
      denominator: number[],
    ) => {
      for (const x of [0.37, 1.7, -2.3, 6.1, 2.55]) {
        const sum = fractions.reduce(
          (acc, f) => acc + evalPoly(f.numerator, x) / evalPoly(f.denominator, x),
          0,
        );
        expect(sum).toBeCloseTo(
          evalPoly({ coefficients: numerator }, x) / evalPoly({ coefficients: denominator }, x),
          9,
        );
      }
    };

    it('decomposes four distinct linear factors (me-core-14)', () => {
      const cas = createComputerAlgebraSystem();
      // (x-2)(x-3)(x-4)(x-5); residues 1/Q'(r) = -1/6, 1/2, -1/2, 1/6
      const den = [120, -154, 71, -14, 1];
      const { fractions } = cas.partialFractions({ numerator: poly([1]), denominator: poly(den) });

      expect(fractions).toHaveLength(4);
      const byRoot = fractions
        .map((f) => ({
          root: -(f.denominator.coefficients[0] ?? 0),
          a: f.numerator.coefficients[0] ?? 0,
        }))
        .sort((p, q) => p.root - q.root);
      const expected = [-1 / 6, 1 / 2, -1 / 2, 1 / 6];
      byRoot.forEach((p, i) => {
        expect(p.root).toBeCloseTo(i + 2, 9);
        expect(p.a).toBeCloseTo(expected[i]!, 9);
      });
      expectRecombines(fractions, [1], den);
    });

    it('decomposes 1/(x-1)^3 into the single term 1/(x-1)^3 (me-core-17)', () => {
      const cas = createComputerAlgebraSystem();
      const den = [-1, 3, -3, 1];
      const { fractions } = cas.partialFractions({ numerator: poly([1]), denominator: poly(den) });

      expect(fractions).toHaveLength(3);
      fractions.forEach((f, i) => {
        // (x - 1)^(i+1) has root 1 exactly and degree i + 1
        expect(f.denominator.degree).toBe(i + 1);
        expect(evalPoly(f.denominator, 1)).toBe(0);
        expect(f.numerator.coefficients[0]).toBeCloseTo(i === 2 ? 1 : 0, 9);
      });
      expectRecombines(fractions, [1], den);
    });

    it('decomposes a repeated irreducible quadratic 1/(x^2+1)^2 (me-core-14, me-core-17)', () => {
      const cas = createComputerAlgebraSystem();
      const den = [1, 0, 2, 0, 1];
      const num = [3, 1, 0, 2]; // 2x^3 + x + 3 = (2x)(x^2+1) + (3 - x)
      const { fractions } = cas.partialFractions({ numerator: poly(num), denominator: poly(den) });

      expect(fractions).toHaveLength(2);
      expect(fractions[0]!.denominator.degree).toBe(2);
      expect(fractions[1]!.denominator.degree).toBe(4);
      expect(fractions[0]!.numerator.coefficients[1]).toBeCloseTo(2, 9);
      expect(fractions[0]!.numerator.coefficients[0]).toBeCloseTo(0, 9);
      expect(fractions[1]!.numerator.coefficients[1]).toBeCloseTo(-1, 9);
      expect(fractions[1]!.numerator.coefficients[0]).toBeCloseTo(3, 9);
      expectRecombines(fractions, num, den);
    });

    it('decomposes mixed multiplicities (x-1)^2 (x+2)', () => {
      const cas = createComputerAlgebraSystem();
      // (x-1)^2 (x+2) = x^3 - 3x + 2; 1/den = (1/9)/(x+2) - (1/9)/(x-1) + (1/3)/(x-1)^2
      const den = [2, -3, 0, 1];
      const { fractions } = cas.partialFractions({ numerator: poly([1]), denominator: poly(den) });

      expect(fractions).toHaveLength(3);
      expectRecombines(fractions, [1], den);
    });

    it('decomposes non-integer repeated roots (x-0.5)^3 (x^2+2x+5)^2 (me-core-17)', () => {
      const cas = createComputerAlgebraSystem();
      const mul = (a: number[], b: number[]) =>
        a
          .flatMap((ai, i) => b.map((bj, j) => ({ k: i + j, v: ai * bj })))
          .reduce<number[]>((acc, { k, v }) => {
            acc[k] = (acc[k] ?? 0) + v;
            return acc;
          }, []);
      const lin = [-0.5, 1];
      const quad = [5, 2, 1];
      const den = [lin, lin, lin, quad, quad].reduce(mul, [1]);
      const num = [2, -1, 0, 3];
      const { fractions } = cas.partialFractions({ numerator: poly(num), denominator: poly(den) });

      // 3 linear powers + 2 quadratic powers
      expect(fractions).toHaveLength(5);
      expectRecombines(fractions, num, den);
    });

    /** |sum - P/Q| <= 1e-6 * max(1, |P/Q|) at off-pole probes, for numerator 1. */
    const expectRecombinesRelative = (
      fractions: ReadonlyArray<{
        numerator: { coefficients: readonly number[] };
        denominator: { coefficients: readonly number[] };
      }>,
      den: number[],
    ) => {
      for (const x of [0.37, 1.7, -2.3, 6.1, 2.55]) {
        const sum = fractions.reduce(
          (acc, f) => acc + evalPoly(f.numerator, x) / evalPoly(f.denominator, x),
          0,
        );
        const exact = 1 / evalPoly({ coefficients: den }, x);
        expect(Math.abs(sum - exact)).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(exact)));
      }
    };

    it('keeps distinct roots 2e-5 apart distinct: 1/((x-1)(x-1.00002)) (me-core-17)', () => {
      const cas = createComputerAlgebraSystem();
      const den = [1.00002, -2.00002, 1];
      const { fractions } = cas.partialFractions({ numerator: poly([1]), denominator: poly(den) });
      expectRecombinesRelative(fractions, den);
    });

    // Known defect: the roots-of-Q fallback turns the double root at 1 into a
    // near-real conjugate pair whose decomposition passes the probe check at
    // -1, 2, -2 but is off by 1.7e-6 (relative) at x = 1.7.
    it.fails('decomposes 1/((x-1)^2 (x-1.00002)) within 1e-6 (me-core-17)', () => {
      const cas = createComputerAlgebraSystem();
      // (x-1)^2 (x-1.00002) = x^3 - 3.00002x^2 + 3.00004x - 1.00002
      const den = [-1.00002, 3.00004, -3.00002, 1];
      const { fractions } = cas.partialFractions({ numerator: poly([1]), denominator: poly(den) });
      expectRecombinesRelative(fractions, den);
    });
  });

  describe('Substitution', () => {
    it('should substitute variable with value', () => {
      const cas = createComputerAlgebraSystem();
      const expr = parse('x + y');
      const value = createConstantNode(5);

      const result = cas.substitute(expr, 'x', value);

      expect(astToString(result)).toBe(astToString(parse('5 + y')));
    });

    it('should substitute in nested expressions', () => {
      const cas = createComputerAlgebraSystem();
      const expr = parse('sin(x) + cos(x)');
      const value = createConstantNode(0);

      const result = cas.substitute(expr, 'x', value);

      expect(astToString(result)).toBe(astToString(parse('sin(0) + cos(0)')));
    });

    it('should substitute with expressions', () => {
      const cas = createComputerAlgebraSystem();
      const expr = parse('x^2');
      const value = parse('y + 1');

      const result = cas.substitute(expr, 'x', value);

      expect(astToString(result)).toBe(astToString(parse('(y + 1)^2')));
    });

    it('substitute-then-evaluate equals evaluate-with-binding on seeded values (me-core-33)', () => {
      const cas = createComputerAlgebraSystem();
      const rng = createSeededRandom('me-core-33-substitute');
      const templates = [
        'x^2 + 3*x - 1',
        'sin(x) * x + 2',
        'exp(x / 4) - x',
        '(x + 1) / (x^2 + 2)',
      ];
      for (const template of templates) {
        for (let trial = 0; trial < 8; trial++) {
          const x = Math.round((rng() * 8 - 4) * 100) / 100;
          const substituted = cas.substitute(parse(template), 'x', createConstantNode(x));
          const direct = evaluate(template, { variables: { x } });
          const viaSubstitution = evaluate(substituted);
          if (!direct.success || !viaSubstitution.success) throw new Error('evaluation failed');
          expect(Number(viaSubstitution.value)).toBeCloseTo(Number(direct.value), 9);
        }
      }
    });
  });

  describe('Custom Rules', () => {
    it('should accept custom rewrite rules', () => {
      const customRule: RewriteRule = {
        name: 'custom_rule',
        description: 'Custom test rule',
        category: RuleCategory.Algebraic,
        priority: 90,
        pattern: {
          expr: parse('A + A'),
          wildcards: new Set(['A']),
        },
        replacement: (bindings) => {
          const a = bindings.get('A')!;
          return createOperatorNode('*', 'multiply', [createConstantNode(2), a] as const);
        },
      };

      const cas = createComputerAlgebraSystem([customRule]);
      const result = cas.simplify('x + x');

      expect(result.rulesApplied).toBeGreaterThan(0);
    });

    it('should prioritize high-priority rules', () => {
      const highPriorityRule: RewriteRule = {
        name: 'high_priority',
        description: 'High priority rule',
        category: RuleCategory.Algebraic,
        priority: 200,
        pattern: {
          expr: parse('A * 1'),
          wildcards: new Set(['A']),
        },
        replacement: (bindings) => bindings.get('A')!,
      };

      const cas = createComputerAlgebraSystem([highPriorityRule]);
      const result = cas.simplify('x * 1');

      expect(result.rulesApplied).toBeGreaterThan(0);
    });
  });

  describe('Performance and Edge Cases', () => {
    it('should handle deeply nested expressions', () => {
      const cas = createComputerAlgebraSystem();
      const deepExpr = '((((x + 1) + 1) + 1) + 1)';

      const result = cas.simplify(deepExpr);

      expect(result).toBeDefined();
      expect(result.timeMs).toBeLessThan(1000);
    });

    it('should prevent infinite loops with max iterations', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('x + y');

      expect(result).toBeDefined();
      expect(result.timeMs).toBeLessThan(1000);
    });

    it('should handle expressions with no simplification', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('a * b + c');

      expect(result.rulesApplied).toBeGreaterThanOrEqual(0);
    });

    it('should work with string inputs', () => {
      const cas = createComputerAlgebraSystem();
      const result = cas.simplify('x + 0');

      expect(result).toBeDefined();
    });

    it('should work with expression node inputs', () => {
      const cas = createComputerAlgebraSystem();
      const expr = parse('x + 0');
      const result = cas.simplify(expr);

      expect(result).toBeDefined();
    });
  });
});
