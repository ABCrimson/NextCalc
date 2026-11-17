/**
 * Tests for limit computation engine
 */

import { describe, expect, it } from 'vitest';
import { parse } from '../parser';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
} from '../parser/ast';
import { TraceCollector } from '../trace/step-trace';
import { type LimitResult, limit } from './limits';

/** The value of a finite limit; fails the test for any other kind. */
function finiteValue(result: LimitResult): number {
  if (result.kind !== 'finite') throw new Error(`expected a finite limit, got ${result.kind}`);
  return result.value;
}

describe('Limits - Direct Substitution', () => {
  it('should compute simple polynomial limit', () => {
    // lim (x→2) x^2 = 4
    const expr = createOperatorNode('^', 'pow', [createSymbolNode('x'), createConstantNode(2)]);

    const result = limit(expr, 'x', { point: 2 });

    expect(finiteValue(result)).toBe(4);
    expect(result.method).toBe('direct');
  });

  it('should compute limit of constant', () => {
    // lim (x→5) 42 = 42
    const expr = createConstantNode(42);
    const result = limit(expr, 'x', { point: 5 });

    expect(finiteValue(result)).toBe(42);
    expect(result.method).toBe('direct');
  });

  it('should compute limit of linear function', () => {
    // lim (x→3) 2x + 1 = 7
    const expr = createOperatorNode('+', 'add', [
      createOperatorNode('*', 'multiply', [createConstantNode(2), createSymbolNode('x')]),
      createConstantNode(1),
    ]);

    const result = limit(expr, 'x', { point: 3 });

    expect(finiteValue(result)).toBe(7);
  });
});

describe('Limits - Known Patterns', () => {
  it('should recognize sin(x)/x → 1 as x → 0', () => {
    // lim (x→0) sin(x)/x = 1
    const expr = createOperatorNode('/', 'divide', [
      createFunctionNode('sin', [createSymbolNode('x')]),
      createSymbolNode('x'),
    ]);

    const result = limit(expr, 'x', { point: 0 });

    expect(finiteValue(result)).toBe(1);
    expect(result.method).toBe('pattern');
  });

  it('should recognize (1-cos(x))/x → 0 as x → 0', () => {
    // lim (x→0) (1-cos(x))/x = 0
    const expr = createOperatorNode('/', 'divide', [
      createOperatorNode('-', 'subtract', [
        createConstantNode(1),
        createFunctionNode('cos', [createSymbolNode('x')]),
      ]),
      createSymbolNode('x'),
    ]);

    const result = limit(expr, 'x', { point: 0 });

    expect(finiteValue(result)).toBe(0);
    expect(result.method).toBe('pattern');
  });

  it('should recognize tan(x)/x → 1 as x → 0', () => {
    // lim (x→0) tan(x)/x = 1
    const expr = createOperatorNode('/', 'divide', [
      createFunctionNode('tan', [createSymbolNode('x')]),
      createSymbolNode('x'),
    ]);

    const result = limit(expr, 'x', { point: 0 });

    expect(finiteValue(result)).toBe(1);
    expect(result.method).toBe('pattern');
  });

  it('should recognize (1+1/x)^x → e as x → ∞', () => {
    // lim (x→∞) (1 + 1/x)^x = e
    const expr = createOperatorNode('^', 'pow', [
      createOperatorNode('+', 'add', [
        createConstantNode(1),
        createOperatorNode('/', 'divide', [createConstantNode(1), createSymbolNode('x')]),
      ]),
      createSymbolNode('x'),
    ]);

    const result = limit(expr, 'x', { point: 'infinity' });

    expect(finiteValue(result)).toBeCloseTo(Math.E, 5);
    expect(result.method).toBe('pattern');
  });
});

describe("Limits - L'Hôpital's Rule", () => {
  it("should apply L'Hôpital for x/sin(x) as x → 0", () => {
    // lim (x→0) x/sin(x) = 1
    // This is 0/0, so L'Hôpital applies: 1/cos(x) → 1
    const expr = createOperatorNode('/', 'divide', [
      createSymbolNode('x'),
      createFunctionNode('sin', [createSymbolNode('x')]),
    ]);

    const result = limit(expr, 'x', { point: 0, includeSteps: true });

    expect(finiteValue(result)).toBeCloseTo(1, 5);
  });

  it("should handle x²/(1-cos(x)) with multiple L'Hôpital applications", () => {
    // lim (x→0) x²/(1-cos(x)) = 2
    // First L'Hôpital: 2x/sin(x) (still 0/0)
    // Second L'Hôpital: 2/cos(x) → 2
    const expr = createOperatorNode('/', 'divide', [
      createOperatorNode('^', 'pow', [createSymbolNode('x'), createConstantNode(2)]),
      createOperatorNode('-', 'subtract', [
        createConstantNode(1),
        createFunctionNode('cos', [createSymbolNode('x')]),
      ]),
    ]);

    const result = limit(expr, 'x', { point: 0 });

    expect(result.kind).toBe('finite');
  });
});

describe('Limits - At Infinity', () => {
  it('should compute limit of 1/x as x → ∞', () => {
    // lim (x→∞) 1/x = 0
    const expr = createOperatorNode('/', 'divide', [createConstantNode(1), createSymbolNode('x')]);

    const result = limit(expr, 'x', { point: 'infinity' });

    expect(finiteValue(result)).toBeCloseTo(0, 5);
  });

  it('should compute limit of polynomial as x → ∞', () => {
    // lim (x→∞) x² → ∞
    const expr = createOperatorNode('^', 'pow', [createSymbolNode('x'), createConstantNode(2)]);

    const result = limit(expr, 'x', { point: 'infinity' });

    expect(result).toMatchObject({ kind: 'infinite', sign: 1 });
  });

  it('should compute limit at negative infinity', () => {
    // lim (x→-∞) 1/x = 0
    const expr = createOperatorNode('/', 'divide', [createConstantNode(1), createSymbolNode('x')]);

    const result = limit(expr, 'x', { point: '-infinity' });

    expect(finiteValue(result)).toBeCloseTo(0, 5);
  });
});

describe('Limits - One-sided Limits', () => {
  it('should compute left-hand limit', () => {
    // Simple case: lim (x→2⁻) x = 2
    const expr = createSymbolNode('x');
    const result = limit(expr, 'x', { point: 2, direction: 'left' });

    expect(finiteValue(result)).toBeCloseTo(2, 5);
  });

  it('should compute right-hand limit', () => {
    // Simple case: lim (x→2⁺) x = 2
    const expr = createSymbolNode('x');
    const result = limit(expr, 'x', { point: 2, direction: 'right' });

    expect(finiteValue(result)).toBeCloseTo(2, 5);
  });
});

describe('Limits - Trigonometric Functions', () => {
  it('should compute limit of sin(x) as x → 0', () => {
    // lim (x→0) sin(x) = 0
    const expr = createFunctionNode('sin', [createSymbolNode('x')]);
    const result = limit(expr, 'x', { point: 0 });

    expect(finiteValue(result)).toBeCloseTo(0, 5);
  });

  it('should compute limit of cos(x) as x → 0', () => {
    // lim (x→0) cos(x) = 1
    const expr = createFunctionNode('cos', [createSymbolNode('x')]);
    const result = limit(expr, 'x', { point: 0 });

    expect(finiteValue(result)).toBeCloseTo(1, 5);
  });
});

describe('Limits - Edge Cases', () => {
  it('should handle division by zero limit', () => {
    // lim (x→0) 1/x (from both sides - undefined)
    const expr = createOperatorNode('/', 'divide', [createConstantNode(1), createSymbolNode('x')]);

    const result = limit(expr, 'x', { point: 0 });

    // Left and right limits differ (-∞ and ∞), so the two-sided limit does not exist
    expect(result.kind).toBe('dne');
  });

  it('should provide steps when requested', () => {
    const expr = createOperatorNode('+', 'add', [createSymbolNode('x'), createConstantNode(1)]);

    const result = limit(expr, 'x', { point: 2, includeSteps: true });

    expect(result.steps).toBeDefined();
    expect(result.steps!.length).toBeGreaterThan(0);
  });
});

const x = () => createSymbolNode('x');
const over = (num: Parameters<typeof limit>[0], den: Parameters<typeof limit>[0]) =>
  createOperatorNode('/', 'divide', [num, den]);
const pow = (base: Parameters<typeof limit>[0], n: number) =>
  createOperatorNode('^', 'pow', [base, createConstantNode(n)]);

describe('Limits - Poles (series stage respects direction and order parity)', () => {
  it('1/x at 0 from the left is -infinity', () => {
    const result = limit(over(createConstantNode(1), x()), 'x', { point: 0, direction: 'left' });
    expect(result).toMatchObject({ kind: 'infinite', sign: -1 });
  });

  it('1/x at 0 from the right is +infinity', () => {
    const result = limit(over(createConstantNode(1), x()), 'x', { point: 0, direction: 'right' });
    expect(result).toMatchObject({ kind: 'infinite', sign: 1 });
  });

  it('1/x^2 at 0 is +infinity from both sides (even order gap)', () => {
    const result = limit(over(createConstantNode(1), pow(x(), 2)), 'x', { point: 0 });
    expect(result).toMatchObject({ kind: 'infinite', sign: 1 });
  });

  it('-1/x^2 at 0 is -infinity from the left (even order gap keeps the sign)', () => {
    const result = limit(over(createConstantNode(-1), pow(x(), 2)), 'x', {
      point: 0,
      direction: 'left',
    });
    expect(result).toMatchObject({ kind: 'infinite', sign: -1 });
  });

  it('sin(x)/x^2 at 0 does not exist two-sided (odd order gap)', () => {
    const result = limit(over(createFunctionNode('sin', [x()]), pow(x(), 2)), 'x', { point: 0 });
    expect(result.kind).toBe('dne');
  });
});

describe('Limits - Discontinuous functions', () => {
  it('floor(x) at 0 does not exist two-sided (jump from -1 to 0)', () => {
    const result = limit(createFunctionNode('floor', [x()]), 'x', { point: 0 });
    expect(result.kind).toBe('dne');
  });

  it('floor(x) at 0 from the left is -1 and from the right is 0', () => {
    const fx = createFunctionNode('floor', [x()]);
    expect(finiteValue(limit(fx, 'x', { point: 0, direction: 'left' }))).toBe(-1);
    expect(finiteValue(limit(fx, 'x', { point: 0, direction: 'right' }))).toBe(0);
  });

  it('ceil(x) at 2 from the right is 3', () => {
    const result = limit(createFunctionNode('ceil', [x()]), 'x', { point: 2, direction: 'right' });
    expect(finiteValue(result)).toBe(3);
  });

  it('floor(x) at 0.5 is 0 (continuous there)', () => {
    const result = limit(createFunctionNode('floor', [x()]), 'x', { point: 0.5 });
    expect(finiteValue(result)).toBe(0);
  });
});

describe('Limits - Numerical fallback', () => {
  it('x*sin(1/x) at 0 is 0 (squeeze theorem)', () => {
    const expr = createOperatorNode('*', 'multiply', [
      x(),
      createFunctionNode('sin', [over(createConstantNode(1), x())]),
    ]);
    const result = limit(expr, 'x', { point: 0 });
    expect(finiteValue(result)).toBeCloseTo(0, 6);
  });

  it('log(x) at 0 from the right diverges to -infinity', () => {
    const result = limit(createFunctionNode('log', [x()]), 'x', { point: 0, direction: 'right' });
    expect(result).toMatchObject({ kind: 'infinite', sign: -1 });
  });

  it('log(x) at infinity diverges to infinity', () => {
    expect(limit(parse('log(x)'), 'x', { point: 'infinity' })).toMatchObject({
      kind: 'infinite',
      sign: 1,
    });
  });

  it('slowly converging tails are not reported as divergent', () => {
    // (x - x^0.9)/x = 1 - x^-0.1 -> 1 as x -> infinity; ceil(x) - x^0.1 -> 1 as x -> 0+
    expect(limit(parse('(x - x^0.9)/x'), 'x', { point: 'infinity' })).not.toMatchObject({
      kind: 'infinite',
    });
    expect(
      limit(parse('ceil(x) - x^0.1'), 'x', { point: 0, direction: 'right' }),
    ).not.toMatchObject({
      kind: 'infinite',
    });
  });

  it("abs away from its corner keeps L'Hôpital: abs(x+5)*(1-cos(x))/x^2 at 0 is 2.5", () => {
    // |0 + 5| * lim (1 - cos x)/x^2 = 5 * 1/2
    const result = limit(parse('abs(x+5)*(1-cos(x))/x^2'), 'x', { point: 0 });
    expect(finiteValue(result)).toBeCloseTo(2.5, 10);
    expect(result.method).toBe('lhopital');
  });

  it('abs(x)/x at 0 does not exist (sides converge to -1 and 1)', () => {
    const result = limit(over(createFunctionNode('abs', [x()]), x()), 'x', { point: 0 });
    expect(result.kind).toBe('dne');
  });

  it('abs(x)/x at 0 from the right is 1', () => {
    const result = limit(over(createFunctionNode('abs', [x()]), x()), 'x', {
      point: 0,
      direction: 'right',
    });
    expect(finiteValue(result)).toBeCloseTo(1, 8);
  });
});

describe('Limits - Poles reached after cancellation', () => {
  it('x/x^2 at 0 does not exist two-sided (simplifies to a simple pole)', () => {
    const result = limit(over(x(), pow(x(), 2)), 'x', { point: 0 });
    expect(result.kind).toBe('dne');
  });

  it('x/x^3 at 0 is +infinity (double pole)', () => {
    const result = limit(over(x(), pow(x(), 3)), 'x', { point: 0 });
    expect(result).toMatchObject({ kind: 'infinite', sign: 1 });
  });
});

describe('Limits - quotients whose denominator vanishes are never direct', () => {
  it('(1-cos(x))/abs(x)^2 at 0 is 1/2 (abs(x)^2 = x^2 is smooth)', () => {
    // Taylor: 1 - cos(x) = x^2/2 - x^4/24 + ..., so the ratio tends to 1/2.
    const result = limit(parse('(1-cos(x))/abs(x)^2'), 'x', { point: 0 });
    expect(finiteValue(result)).toBeCloseTo(0.5, 10);
    expect(result.method).not.toBe('direct');
  });

  it('abs(x)^4/x^4 at 0 is 1 by the same identity', () => {
    const result = limit(parse('abs(x)^4/x^4'), 'x', { point: 0 });
    expect(finiteValue(result)).toBeCloseTo(1, 10);
  });

  it('sin(x)/abs(x) at 0 does not exist two-sided (sides tend to -1 and 1)', () => {
    const result = limit(parse('sin(x)/abs(x)'), 'x', { point: 0 });
    expect(result.kind).toBe('dne');
  });

  it('a vanishing quotient nested in a sum is not substituted: 1 + sin(x)/abs(x) from the right is 2', () => {
    const result = limit(parse('1 + sin(x)/abs(x)'), 'x', { point: 0, direction: 'right' });
    expect(finiteValue(result)).toBeCloseTo(2, 5);
  });

  // Negative powers divide just as '/' does. Taylor references at 0:
  // sin(x)^2 = x^2 - x^4/3 + ..., 1 - cos(x) = x^2/2 - x^4/24 + ...
  it('sin(x)^2*abs(x)^(-2) at 0 is 1', () => {
    const result = limit(parse('sin(x)^2*abs(x)^(-2)'), 'x', { point: 0 });
    expect(finiteValue(result)).toBeCloseTo(1, 10);
    expect(result.method).not.toBe('direct');
  });

  it('(1-cos(x))*abs(x)^(-2) at 0 is 1/2', () => {
    const result = limit(parse('(1-cos(x))*abs(x)^(-2)'), 'x', { point: 0 });
    expect(finiteValue(result)).toBeCloseTo(0.5, 10);
    expect(result.method).not.toBe('direct');
  });

  it('(1-cos(x))/abs(x^2) at 0 is 1/2 (abs(x^2) = x^2)', () => {
    const result = limit(parse('(1-cos(x))/abs(x^2)'), 'x', { point: 0 });
    expect(finiteValue(result)).toBeCloseTo(0.5, 10);
    expect(result.method).not.toBe('direct');
  });

  it('sin(x)*abs(x)^(-1) at 0 does not exist two-sided (sides tend to -1 and 1)', () => {
    const result = limit(parse('sin(x)*abs(x)^(-1)'), 'x', { point: 0 });
    expect(result.kind).toBe('dne');
    expect(result.method).not.toBe('direct');
  });
});

describe('a small nonzero denominator is substituted', () => {
  it('1/x^2 at 1e-7 is 1e14', () => {
    const result = limit(parse('1/x^2'), 'x', { point: 1e-7 });
    expect(result.method).toBe('direct');
    expect(finiteValue(result) / 1e14).toBeCloseTo(1, 9);
  });

  it('sin(x)/x^2 at 1e-7 is sin(1e-7)/1e-14', () => {
    const result = limit(parse('sin(x)/x^2'), 'x', { point: 1e-7 });
    expect(result.method).toBe('direct');
    expect(finiteValue(result) / (Math.sin(1e-7) / 1e-14)).toBeCloseTo(1, 9);
  });

  it('1/exp(-x^2) at 6 is e^36', () => {
    const result = limit(parse('1/exp(-x^2)'), 'x', { point: 6 });
    expect(result.method).toBe('direct');
    expect(finiteValue(result) / Math.exp(36)).toBeCloseTo(1, 9);
  });

  it('1/(x-1) at 1+1e-13 is 1/((1+1e-13)-1)', () => {
    const point = 1 + 1e-13;
    const result = limit(parse('1/(x-1)'), 'x', { point });
    expect(result.method).toBe('direct');
    expect(finiteValue(result) / (1 / (point - 1))).toBeCloseTo(1, 9);
  });
});

describe('Limits - unary minus', () => {
  it('-x at 3 is -3 by substitution', () => {
    const result = limit(parse('-x'), 'x', { point: 3 });
    expect(finiteValue(result)).toBe(-3);
    expect(result.method).toBe('direct');
  });

  it('-sin(x)/x at 0 is -1', () => {
    const result = limit(parse('-sin(x)/x'), 'x', { point: 0 });
    expect(finiteValue(result)).toBeCloseTo(-1, 10);
  });

  it('exp(-x) at infinity is 0', () => {
    const result = limit(parse('exp(-x)'), 'x', { point: 'infinity' });
    expect(finiteValue(result)).toBe(0);
  });

  it('-1/x at 0 from the right is -infinity', () => {
    const result = limit(parse('-1/x'), 'x', { point: 0, direction: 'right' });
    expect(result).toMatchObject({ kind: 'infinite', sign: -1 });
  });
});

describe('the limit.setup trace step shows the input expression', () => {
  it('emits the caller’s tree as before, not the internally rewritten one', () => {
    for (const source of ['(1-cos(x))/abs(x)^2', 'sin(x)*x^(-1)']) {
      const input = parse(source);
      const trace = new TraceCollector();
      limit(input, 'x', { point: 0, trace });
      const setup = trace.steps.find((s) => s.ruleId === 'limit.setup');
      expect(setup?.before, source).toBe(input);
    }
  });
});

describe('result kinds (me-symbolic-42)', () => {
  it('gives each kind only its own fields: 1/x at 0 does not exist, from the right it is +infinity', () => {
    const twoSided = limit(parse('1/x'), 'x', { point: 0 });
    expect(twoSided.kind).toBe('dne');
    expect(twoSided).not.toHaveProperty('value');
    expect(twoSided).not.toHaveProperty('exists');
    const right = limit(parse('1/x'), 'x', { point: 0, direction: 'right' });
    expect(right).toMatchObject({ kind: 'infinite', sign: 1 });
    expect(right).not.toHaveProperty('value');
  });

  it('reports 1/x^2 at 0 as +infinity and sin(x)/x at 0 as the finite value 1', () => {
    expect(limit(parse('1/x^2'), 'x', { point: 0 })).toMatchObject({ kind: 'infinite', sign: 1 });
    expect(limit(parse('sin(x)/x'), 'x', { point: 0 })).toMatchObject({
      kind: 'finite',
      value: 1,
    });
  });

  it('reports the oscillating sin(1/x) at 0 as unknown, not as dne', () => {
    expect(limit(parse('sin(1/x)'), 'x', { point: 0 }).kind).toBe('unknown');
  });
});
