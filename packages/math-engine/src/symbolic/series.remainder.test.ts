/**
 * Lagrange remainder of taylorSeries: size of the symbolic remainder and its
 * value against the closed form for f(x) = x/(1+x) = 1 - 1/(1+x).
 *
 * f^(k)(x) = (-1)^(k+1) k! / (1+x)^(k+1) for k >= 1, so with 8 terms (degree 7)
 * the Lagrange remainder is R(x, ξ) = f^(8)(ξ)/8! x^8 = -x^8/(1+ξ)^9, and the exact
 * remainder is f(x) - P_7(x) = sum_{k>=8} (-1)^(k+1) x^k = -x^8/(1+x).
 */

import { describe, expect, it } from 'vitest';
import type { ExpressionNode } from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { taylorSeries } from './series';

function nodeCount(node: ExpressionNode): number {
  return 1 + (node.args ?? []).reduce((sum, child) => sum + nodeCount(child), 0);
}

function evalWith(expr: ExpressionNode, variables: Record<string, number>): number {
  const result = evaluate(expr, { variables });
  if (!result.success) throw result.error;
  return Number(result.value);
}

describe('taylorSeries remainder of x/(1+x), 8 terms', () => {
  const result = taylorSeries(parse('x/(1+x)'), 'x', { terms: 8, includeRemainder: true });
  const remainder = result.remainder;
  const x = 0.1;

  it('returns a small symbolic remainder', () => {
    expect(remainder).toBeDefined();
    if (!remainder) return;
    expect(nodeCount(remainder)).toBeLessThan(5000);
  });

  it('matches the closed form -x^8/(1+ξ)^9', () => {
    if (!remainder) throw new Error('no remainder');
    for (const xi of [0, 0.05, 0.1]) {
      const expected = -(x ** 8) / (1 + xi) ** 9;
      expect(evalWith(remainder, { x, ξ: xi })).toBeCloseTo(expected, 18);
      expect(evalWith(remainder, { x, ξ: xi }) / expected).toBeCloseTo(1, 9);
    }
  });

  it('brackets the exact remainder f(x) - P_7(x) = -x^8/(1+x) for ξ in [0, x]', () => {
    if (!remainder) throw new Error('no remainder');
    const exact = -(x ** 8) / (1 + x);
    // The polynomial and the exact remainder add up to f(0.1) = 1/11.
    expect(evalWith(result.polynomial, { x }) + exact).toBeCloseTo(1 / 11, 14);
    const atCenter = evalWith(remainder, { x, ξ: 0 });
    const atX = evalWith(remainder, { x, ξ: x });
    expect(exact).toBeGreaterThanOrEqual(Math.min(atCenter, atX));
    expect(exact).toBeLessThanOrEqual(Math.max(atCenter, atX));
  });
});
