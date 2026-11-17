/**
 * Tests for symbolic simplification engine
 */

import { assert, describe, expect, it } from 'vitest';
import {
  createConstantNode,
  createRelationalNode,
  createSymbolNode,
  type ExpressionNode,
  isConstantNode,
  isOperatorNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { someNode } from './ast-walk';
import { differentiate } from './differentiate';
import { astToString } from './integrate';
import { taylorSeries } from './series';
import { astEquals, expand, factor, simplify, substitute } from './simplify';

/** Evaluate an expression with no free variables; throws if evaluation fails. */
function evalClosed(expr: ExpressionNode): number {
  const result = evaluate(expr);
  if (!result.success) throw result.error;
  return Number(result.value);
}

/** Evaluate an expression at x; NaN when the evaluator rejects the point. */
function evalAt(expr: ExpressionNode, x: number): number {
  const result = evaluate(expr, { variables: { x } });
  return result.success ? Number(result.value) : Number.NaN;
}

describe('Symbolic Simplification', () => {
  describe('simplify()', () => {
    it('should perform constant folding', () => {
      const expr = parse('2 + 3');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('5');
    });

    it('should apply addition identity: x + 0 = x', () => {
      const expr = parse('x + 0');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('x');
    });

    it('should apply addition identity: 0 + x = x', () => {
      const expr = parse('0 + x');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('x');
    });

    it('should apply multiplication identity: x * 1 = x', () => {
      const expr = parse('x * 1');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('x');
    });

    it('should apply multiplication identity: 1 * x = x', () => {
      const expr = parse('1 * x');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('x');
    });

    it('should apply multiplication zero property: x * 0 = 0', () => {
      const expr = parse('x * 0');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('0');
    });

    it('should apply multiplication zero property: 0 * x = 0', () => {
      const expr = parse('0 * x');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('0');
    });

    it('should apply power identity: x^0 = 1', () => {
      const expr = parse('x ^ 0');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('1');
    });

    it('should apply power identity: x^1 = x', () => {
      const expr = parse('x ^ 1');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('x');
    });

    it('should simplify subtraction: x - x = 0', () => {
      const expr = parse('x - x');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('0');
    });

    it('should simplify division: x / x = 1', () => {
      const expr = parse('x / x');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('1');
    });

    it('should simplify nested expressions', () => {
      const expr = parse('(x + 0) * 1 + 0');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('x');
    });

    it('should combine powers: x * x = x^2', () => {
      const expr = parse('x * x');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('(x)^(2)');
    });

    it('should cancel division: x^2 / x = x', () => {
      const expr = parse('x ^ 2 / x');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('x');
    });

    it('should simplify power of power: (x^2)^3 = x^6', () => {
      const expr = parse('(x ^ 2) ^ 3');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('(x)^(6)');
    });

    it('should simplify exp(0) = 1', () => {
      const expr = parse('exp(0)');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('1');
    });

    it('should simplify log(1) = 0', () => {
      const expr = parse('log(1)');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('0');
    });

    it('should simplify sin(0) = 0', () => {
      const expr = parse('sin(0)');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('0');
    });

    it('should simplify cos(0) = 1', () => {
      const expr = parse('cos(0)');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('1');
    });

    it('should handle complex expressions', () => {
      const expr = parse('2 * x + 3 * 0 + 1 * y');
      const simplified = simplify(expr);
      // Should simplify to 2*x + y
      expect(astToString(simplified)).toContain('x');
      expect(astToString(simplified)).toContain('y');
    });
  });

  describe('expand()', () => {
    it('should expand (a + b) * c', () => {
      const expr = parse('(x + 1) * 2');
      const expanded = expand(expr);
      const result = astToString(expanded);
      // Should contain x and 2
      expect(result).toContain('x');
    });

    it('should expand (x + 1) * (x - 1)', () => {
      const expr = parse('(x + 1) * (x - 1)');
      const expanded = expand(expr);
      const simplified = simplify(expanded);
      const result = astToString(simplified);
      // Should expand to x^2 - 1
      expect(result).toContain('x');
    });

    it('should expand (x + 1)^2', () => {
      const expr = parse('(x + 1) ^ 2');
      const expanded = expand(expr);
      const result = astToString(expanded);
      // Should contain x^2, x, and constant terms
      expect(result).toContain('x');
    });

    it('should expand (x - 1)^2', () => {
      const expr = parse('(x - 1) ^ 2');
      const expanded = expand(expr);
      const result = astToString(expanded);
      // Should contain x^2, -2x, and 1
      expect(result).toContain('x');
    });

    it('should expand (x + 2)^3', () => {
      const expr = parse('(x + 2) ^ 3');
      const expanded = expand(expr);
      const result = astToString(expanded);
      // Should be a polynomial
      expect(result).toContain('x');
    });

    it('should not expand high powers', () => {
      const expr = parse('(x + 1) ^ 20');
      const expanded = expand(expr);
      const result = astToString(expanded);
      // Should remain as power
      expect(result).toContain('^');
    });

    it('should expand distributive property', () => {
      const expr = parse('x * (y + z)');
      const expanded = expand(expr);
      const result = astToString(expanded);
      // Should contain x*y and x*z
      expect(result).toContain('x');
      expect(result).toContain('y');
    });
  });

  describe('factor()', () => {
    it('should factor difference of squares: x^2 - 4', () => {
      const expr = parse('x ^ 2 - 4');
      const factored = factor(expr, 'x');
      const result = astToString(factored);
      // Should factor to (x - 2)(x + 2)
      expect(result).toContain('*');
    });

    it('should factor difference of squares: x^2 - 1', () => {
      const expr = parse('x ^ 2 - 1');
      const factored = factor(expr, 'x');
      const result = astToString(factored);
      // Should factor to (x - 1)(x + 1)
      expect(result).toContain('*');
    });

    it('should simplify if cannot factor', () => {
      const expr = parse('x ^ 2 + 1');
      const factored = factor(expr, 'x');
      const result = astToString(factored);
      // Cannot factor over reals, should return simplified
      expect(result).toBeDefined();
    });

    it('should handle already factored expressions', () => {
      const expr = parse('(x + 1) * (x - 1)');
      const factored = factor(expr, 'x');
      const result = astToString(factored);
      expect(result).toContain('*');
    });

    it('factors the GCF out of 2*x + 4 to an equivalent product', () => {
      const original = parse('2*x + 4');
      const factored = factor(original, 'x');
      expect(astToString(factored)).toContain('*');
      for (const x of [-3, 0.5, 7]) {
        expect(evalAt(factored, x)).toBeCloseTo(evalAt(original, x), 12);
      }
    });

    // me-symbolic-06: a symbol other than the factoring variable is not that variable
    it('does not rename a foreign symbol: factor(2*a + 4, x) keeps a', () => {
      const factored = factor(parse('2*a + 4'), 'x');
      const result = astToString(factored);
      expect(result).toContain('a');
      expect(result).not.toContain('x');
      const original = evaluate(parse('2*a + 4'), { variables: { a: 5 } });
      const after = evaluate(factored, { variables: { a: 5 } });
      expect(after).toEqual(original);
    });

    // me-symbolic-06: an addend that is not a polynomial term must not be dropped
    it('does not drop a non-polynomial addend: 2*x + 4 + sin(x)', () => {
      const original = parse('2*x + 4 + sin(x)');
      const factored = factor(original, 'x');
      expect(astToString(factored)).toContain('sin');
      for (const x of [-2, 0.7, 3]) {
        expect(evalAt(factored, x)).toBeCloseTo(evalAt(original, x), 12);
      }
    });

    it('does not factor a quadratic in a foreign symbol as one in x', () => {
      const original = parse('y^2 + 5*y + 6');
      const factored = factor(original, 'x');
      expect(astToString(factored)).not.toContain('x');
    });
  });

  // me-symbolic-16: (x^a)^b equals x^(a*b) only when that is true for negative x too
  describe('power of a power', () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ['(x ^ 2) ^ (1/2)', 'abs(x)'],
      ['(x ^ 2) ^ (3/2)', 'abs(x)^3'],
      ['(x ^ 4) ^ (1/2)', 'x^2'],
      ['(x ^ 2) ^ 3', 'x^6'],
      ['(x ^ 3) ^ 2', 'x^6'],
    ];

    for (const [input, closedForm] of cases) {
      it(`simplifies ${input} to a form equal to ${closedForm} for negative and positive x`, () => {
        const simplified = simplify(parse(input));
        const reference = parse(closedForm);
        for (const x of [-3, -0.5, 0.5, 2]) {
          expect(evalAt(simplified, x)).toBeCloseTo(evalAt(reference, x), 12);
        }
      });
    }

    it('simplifies (x^2)^(1/2) to abs(x), matching sqrt(x^2)', () => {
      expect(astToString(simplify(parse('(x ^ 2) ^ (1/2)')))).toBe(
        astToString(simplify(parse('sqrt(x ^ 2)'))),
      );
    });
  });

  describe('substitute()', () => {
    it('should substitute x with a number', () => {
      const expr = parse('x + 1');
      const substituted = substitute(expr, 'x', 5);
      const simplified = simplify(substituted);
      expect(astToString(simplified)).toBe('6');
    });

    it('should substitute x with an expression', () => {
      const expr = parse('x ^ 2');
      const value = parse('y + 1');
      const substituted = substitute(expr, 'x', value);
      const result = astToString(substituted);
      // Should be (y + 1)^2
      expect(result).toContain('y');
      expect(result).toContain('^');
    });

    it('should substitute multiple occurrences', () => {
      const expr = parse('x + x');
      const substituted = substitute(expr, 'x', 3);
      const simplified = simplify(substituted);
      expect(astToString(simplified)).toBe('6');
    });

    it('should not affect other variables', () => {
      const expr = parse('x + y');
      const substituted = substitute(expr, 'x', 2);
      const result = astToString(substituted);
      // Should be 2 + y
      expect(result).toContain('y');
      expect(result).toContain('2');
    });

    it('should substitute in nested expressions', () => {
      const expr = parse('sin(x) + cos(x)');
      const substituted = substitute(expr, 'x', 0);
      const simplified = simplify(substituted);
      const result = astToString(simplified);
      // sin(0) + cos(0) = 0 + 1 = 1
      expect(result).toBe('1');
    });

    it('should substitute with complex expressions', () => {
      const expr = parse('2 * x + 3');
      const value = parse('a + b');
      const substituted = substitute(expr, 'x', value);
      const result = astToString(substituted);
      // Should be 2*(a+b) + 3
      expect(result).toContain('a');
      expect(result).toContain('b');
    });

    // me-symbolic-01: the unary minus node must be walked, not returned unchanged
    it('substitutes inside a unary minus: -x at x = 2 is -2', () => {
      const substituted = substitute(parse('-x'), 'x', 2);
      expect(evalClosed(substituted)).toBe(-2);
    });

    it('substitutes inside exp(-x): exp(-x) at x = 0 is 1', () => {
      const substituted = substitute(parse('exp(-x)'), 'x', 0);
      expect(evalClosed(substituted)).toBe(1);
    });

    it('substitutes inside -(x + 1): at x = 3 it is -4', () => {
      const substituted = substitute(parse('-(x + 1)'), 'x', 3);
      expect(evalClosed(substituted)).toBe(-4);
    });

    it('lets taylorSeries expand exp(-x) about 0 as 1 - x + x^2/2 - ...', () => {
      const series = taylorSeries(parse('exp(-x)'), 'x', { terms: 4 });
      // Maclaurin series of exp(-x): sum (-x)^n / n!; check the polynomial at x = 0.1
      const at = evaluate(series.polynomial, { variables: { x: 0.1 } });
      expect(at.success).toBe(true);
      const expected = 1 - 0.1 + 0.01 / 2 - 0.001 / 6;
      expect(Number(at.success ? at.value : Number.NaN)).toBeCloseTo(expected, 12);
    });
  });

  describe('Integration with other symbolic operations', () => {
    it('should simplify then expand', () => {
      const expr = parse('(x + 0) * (x + 1)');
      const simplified = simplify(expr);
      const expanded = expand(simplified);
      const result = astToString(expanded);
      expect(result).toContain('x');
    });

    it('should expand then simplify', () => {
      const expr = parse('(x + 1) * (x - 1)');
      const expanded = expand(expr);
      const simplified = simplify(expanded);
      const result = astToString(simplified);
      // Should simplify to x^2 - 1
      expect(result).toBeDefined();
    });

    it('should substitute then simplify', () => {
      const expr = parse('x * 0 + y');
      const substituted = substitute(expr, 'y', 5);
      const simplified = simplify(substituted);
      expect(astToString(simplified)).toBe('5');
    });
  });

  describe('Edge cases', () => {
    it('should handle constants', () => {
      const expr = parse('42');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('42');
    });

    it('should handle single variable', () => {
      const expr = parse('x');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBe('x');
    });

    it('leaves a quotient by a constant zero unfolded', () => {
      expect(astToString(simplify(parse('5 / 0')))).toBe('(5 / 0)');
    });

    it('leaves a remainder by a constant zero unfolded', () => {
      expect(astToString(simplify(parse('5 % 0')))).toBe('(5 % 0)');
    });

    it('should handle negative exponents', () => {
      // x ^ -1 parses as OperatorNode(^, [x, UnaryOperatorNode(-, [1])])
      // The simplifier folds the unary minus into a ConstantNode(-1), producing x^(-1)
      const expr = parse('x ^ -1');
      const simplified = simplify(expr);
      const result = astToString(simplified);
      // Should produce x raised to the power -1 without error
      expect(result).toBeDefined();
      expect(result).toContain('x');
      expect(result).toContain('-1');
    });

    it('should handle fractional exponents', () => {
      const expr = parse('x ^ 0.5');
      const simplified = simplify(expr);
      expect(astToString(simplified)).toBeDefined();
    });
  });
});

describe('like-term and like-factor collection', () => {
  it.each([
    ['1 + x - x', '1'],
    ['x - x', '0'],
    ['2*x + 3*x', '(5 * x)'],
    ['x - 2*x', '(-x)'],
    ['2 + x + 3', '(x + 5)'],
    ['x + y - x + 2*y', '(3 * y)'],
    ['x*y/x', 'y'],
    ['2*x*3', '(6 * x)'],
    ['(1+x)/(1+x)^4', '((1 + x))^(-3)'],
    ['x*y/x^2', '(y / x)'],
    ['-2*(1+x)/(1+x)^4', '(-(2 / ((1 + x))^(3)))'],
  ])('simplify(%s) = %s', (source, expected) => {
    expect(astToString(simplify(parse(source)))).toBe(expected);
  });

  it('keeps sums and products with nothing to combine unchanged', () => {
    expect(astToString(simplify(parse('x + y')))).toBe('(x + y)');
    expect(astToString(simplify(parse('x * y')))).toBe('(x * y)');
    expect(astToString(simplify(parse('x / y')))).toBe('(x / y)');
  });

  it('preserves the value of a collected sum and quotient', () => {
    const source = parse('3*x - (x + 1) + 2*(x*y)/y - 4');
    const simplified = simplify(source);
    for (const [x, y] of [
      [0.5, 2],
      [-3, 7],
    ] as const) {
      const before = evaluate(source, { variables: { x, y } });
      const after = evaluate(simplified, { variables: { x, y } });
      expect(after.success && Number(after.value)).toBeCloseTo(
        before.success ? Number(before.value) : Number.NaN,
        12,
      );
    }
  });

  it('cancels a numeric divisor exactly: x/49*49 = x', () => {
    expect(astToString(simplify(parse('x/49*49')))).toBe('x');
  });

  it.each(['2*x/3', '6*x/4', 'x/7+x/7'])(
    'keeps the numeric coefficients of %s exact (integer constants only)',
    (source) => {
      const original = parse(source);
      const simplified = simplify(original);
      expect(someNode(simplified, (n) => isConstantNode(n) && !Number.isInteger(n.value))).toBe(
        false,
      );
      expect(evalAt(simplified, 0.37)).toBeCloseTo(evalAt(original, 0.37), 15);
    },
  );

  it('simplifies raw repeated derivatives of x^2 to 2x, 2, 0 without hitting the iteration cap', () => {
    let derivative: ExpressionNode = parse('x^2');
    const expected = ['(2 * x)', '2', '0', '0', '0', '0'];
    for (const want of expected) {
      derivative = differentiate(derivative, 'x');
      expect(astToString(simplify(derivative))).toBe(want);
    }
  });
});

describe('astEquals', () => {
  it('compares relations by operator and both sides', () => {
    const a = createRelationalNode('=', [parse('x + 1'), createSymbolNode('y')]);
    const b = createRelationalNode('=', [parse('x + 1'), createSymbolNode('y')]);
    const c = createRelationalNode('<', [parse('x + 1'), createSymbolNode('y')]);
    const d = createRelationalNode('=', [parse('x + 2'), createSymbolNode('y')]);
    expect(astEquals(a, b)).toBe(true);
    expect(astEquals(a, c)).toBe(false);
    expect(astEquals(a, d)).toBe(false);
  });
});

describe('abs of a numeric constant', () => {
  it('folds to the absolute value', () => {
    expect(simplify(parse('abs(-3)'))).toEqual(parse('3'));
    expect(simplify(parse('abs(2.5)'))).toEqual(parse('2.5'));
  });

  it('does not fold 0 / abs(0) to 0: the denominator is zero', () => {
    expect(astToString(simplify(parse('0 / abs(0)')))).toBe('(0 / 0)');
    expect(astToString(simplify(substitute(parse('(1-cos(x))/abs(x)^2'), 'x', parse('0'))))).toBe(
      '(0 / 0)',
    );
  });
});

describe('exact constant arithmetic', () => {
  /** The exact rational `p/q` a simplified constant denotes, or null for any other node. */
  function exactValue(node: ExpressionNode): { p: number; q: number } | null {
    if (isConstantNode(node) && typeof node.value === 'number' && Number.isInteger(node.value)) {
      return { p: node.value, q: 1 };
    }
    if (isOperatorNode(node) && node.op === '/') {
      const [num, den] = node.args;
      if (
        isConstantNode(num) &&
        isConstantNode(den) &&
        typeof num.value === 'number' &&
        typeof den.value === 'number' &&
        Number.isInteger(num.value) &&
        Number.isInteger(den.value)
      ) {
        return { p: num.value, q: den.value };
      }
    }
    return null;
  }

  it.each([
    // Hand-computed reference values, reduced to lowest terms with the sign on p.
    ['1/3', { p: 1, q: 3 }],
    ['1/3 + 1/6', { p: 1, q: 2 }],
    ['1/3 - 1/2', { p: -1, q: 6 }],
    ['2/3 * 9/4', { p: 3, q: 2 }],
    ['(1/3) / (2/9)', { p: 3, q: 2 }],
    ['-(1/3)', { p: -1, q: 3 }],
    ['(2/3)^2', { p: 4, q: 9 }],
    ['2^(-3)', { p: 1, q: 8 }],
    ['(2/3)^(-2)', { p: 9, q: 4 }],
    ['abs(-1/3)', { p: 1, q: 3 }],
    ['7/2 % 2', { p: 3, q: 2 }],
    ['6/3', { p: 2, q: 1 }],
    ['1/3 + 1/3 + 1/3', { p: 1, q: 1 }],
  ])('simplify(%s) is exactly %o', (source, expected) => {
    const simplified = simplify(parse(source));
    expect(exactValue(simplified)).toEqual(expected);
    expect(evalClosed(simplified)).toBeCloseTo(expected.p / expected.q, 15);
  });

  it('folds 6/3 to the integer constant 2', () => {
    expect(simplify(parse('6/3'))).toEqual(createConstantNode(2));
  });

  it('prints 1/3 as a quotient and evaluates it to one third', () => {
    const simplified = simplify(parse('1/3'));
    expect(astToString(simplified)).toBe('(1 / 3)');
    expect(evalClosed(simplified)).toBe(1 / 3);
  });

  it('keeps the coefficient of 2/4*x exact: x/2', () => {
    expect(astToString(simplify(parse('2/4*x')))).toBe('(x / 2)');
  });

  it('collects fractional coefficients exactly: x/3 + x/6 = x/2, x/3 - x/3 = 0', () => {
    expect(astToString(simplify(parse('x/3 + x/6')))).toBe('(x / 2)');
    expect(astToString(simplify(parse('2*x/3 + x/6')))).toBe('((5 * x) / 6)');
    expect(astToString(simplify(parse('x/3 - (1/3)*x')))).toBe('0');
  });

  it('keeps a constant zero divisor as a quotient node without throwing', () => {
    const simplified = simplify(parse('x/0'));
    assert(isOperatorNode(simplified));
    expect(simplified.op).toBe('/');
    expect(simplified.args[1]).toEqual(createConstantNode(0));
    expect(() => simplify(parse('5 % 0'))).not.toThrow();
    expect(() => simplify(parse('x % 0'))).not.toThrow();
  });

  it('keeps a non-integer float constant a float', () => {
    expect(simplify(parse('0.5 + 1/4'))).toEqual(createConstantNode(0.75));
    expect(simplify(parse('1.5 * x * 2'))).toEqual(parse('3 * x'));
  });

  it('falls back to a float when the exact value leaves the safe-integer range', () => {
    const simplified = simplify(parse('1 / 3^40'));
    expect(isConstantNode(simplified)).toBe(true);
    expect(evalClosed(simplified)).toBeCloseTo(3 ** -40, 30);
  });

  it('keeps 0^negative as before: Infinity', () => {
    expect(simplify(parse('0^(-1)'))).toEqual(createConstantNode(Number.POSITIVE_INFINITY));
  });

  it.each([
    ['(3/2)^700', 1.5 ** 700],
    ['(2/3)^700', (2 / 3) ** 700],
    ['(3/2)^1024', 1.5 ** 1024],
  ])('converts %s to a finite float when both parts exceed the double range', (source, ref) => {
    expect(() => simplify(parse(source))).not.toThrow();
    expect(evalClosed(simplify(parse(source))) / ref).toBeCloseTo(1, 12);
  });
});
