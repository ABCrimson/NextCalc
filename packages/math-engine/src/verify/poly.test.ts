import { describe, expect, it } from 'vitest';
import { createOperatorNode, createSymbolNode, type ExpressionNode } from '../parser/ast';
import { parse } from '../parser/parser';
import {
  findWitnessPoint,
  type Poly,
  polyDerivative,
  polyEquals,
  polyEval,
  polyFromAst,
  polyMul,
  polyNearlyEqual,
  polySub,
  polyVariables,
  univariate,
} from './poly';
import { cmp, mul, type Rational, rat } from './rational';

const P = (s: string): Poly => {
  const p = polyFromAst(parse(s));
  if (p === null) throw new Error(`not a polynomial: ${s}`);
  return p;
};
const coeff = (p: Poly, key: string): Rational | undefined => p.terms.get(key);

describe('polyFromAst (3.8)', () => {
  it('expands (x-1)^3', () => {
    const p = P('(x-1)^3');
    expect(coeff(p, 'x^3')).toEqual(rat(1n));
    expect(coeff(p, 'x^2')).toEqual(rat(-3n));
    expect(coeff(p, 'x')).toEqual(rat(3n));
    expect(coeff(p, '')).toEqual(rat(-1n));
    expect(polyEquals(p, P('x^3 - 3*x^2 + 3*x - 1'))).toBe(true);
  });

  it('folds variable-free subtrees exactly and keys monomials by code point', () => {
    expect(coeff(P('10^-10*x^2'), 'x^2')).toEqual(rat(1n, 10n ** 10n));
    expect(coeff(P('x/2'), 'x')).toEqual(rat(1n, 2n));
    expect(coeff(P('x*a'), 'a*x')).toEqual(rat(1n));
    const sq = P('(x + y)^2');
    expect([...sq.terms.keys()].sort()).toEqual(['x*y', 'x^2', 'y^2']);
    expect(coeff(sq, 'x*y')).toEqual(rat(2n));
    expect(polyVariables(sq)).toEqual(['x', 'y']);
  });

  it('rejects everything that is not a polynomial', () => {
    for (const s of [
      'sin(x)',
      'pi*x',
      'e^x',
      'x^0.5',
      'x^65',
      '1/x',
      'x % 2',
      'x^x',
      '2^x',
      'x/(1-1)',
    ]) {
      expect(polyFromAst(parse(s))).toBeNull();
    }
  });
});

describe('derivative, evaluation and the dense form', () => {
  it('differentiates term by term', () => {
    expect(polyEquals(polyDerivative(P('x^3*y + y'), 'x'), P('3*x^2*y'))).toBe(true);
  });

  it('evaluates exactly', () => {
    expect(polyEval(P('x^2 + 1'), { x: rat(1n, 2n) })).toEqual(rat(5n, 4n));
    expect(() => polyEval(P('x + y'), { x: rat(1n) })).toThrow(RangeError);
  });

  it('gives dense coefficients a0..an', () => {
    expect(univariate(P('x^3 - 2*x'), 'x')).toEqual([rat(0n), rat(-2n), rat(0n), rat(1n)]);
    expect(univariate(P('x*y'), 'x')).toBeNull();
    expect(univariate(P('x - x'), 'x')).toEqual([rat(0n)]);
    expect(univariate(P('7'), 'x')).toEqual([rat(7n)]);
  });
});

describe('polyNearlyEqual (the float-literal rule)', () => {
  it('accepts float64 rounding of literals only', () => {
    expect(polyNearlyEqual(P('0.30000000000000004*x'), P('0.3*x'))).toBe(true);
    expect(polyNearlyEqual(P('0.3*x'), P('0.31*x'))).toBe(false);
    expect(polyNearlyEqual(P('x'), P('2*x'))).toBe(false);
    expect(polyNearlyEqual(P('x + 1'), P('x'))).toBe(false);
    expect(polyNearlyEqual(P('x^2 + 1'), P('x^2 + 1'))).toBe(true);
  });
});

describe('findWitnessPoint (the exact witness search)', () => {
  it('visits 0, 1, -1, 2, -2 for one variable', () => {
    const seen: number[] = [];
    const found = findWitnessPoint(['x'], (at) => {
      const k = Number(at['x']?.n ?? 0n);
      seen.push(k);
      return k === -2;
    });
    expect(seen).toEqual([0, 1, -1, 2, -2]);
    expect(found).toEqual({ x: -2 });
  });

  it('finds x = 5001 for the derivative of 10^-10 x^2 claimed 0 (2.1 row 17)', () => {
    const threshold = rat(1n, 10n ** 6n);
    const found = findWitnessPoint(['x'], (at) => {
      const x = at['x'] ?? rat(0n);
      const diff = mul(rat(2n, 10n ** 10n), x);
      return cmp(diff.n < 0n ? rat(-diff.n, diff.d) : diff, threshold) > 0;
    });
    expect(found).toEqual({ x: 5001 });
  });

  it('enumerates (a, x) by max-norm, lexicographically, up to m = 8', () => {
    const seen: string[] = [];
    const none = findWitnessPoint(['x', 'a'], (at) => {
      seen.push(`${at['a']?.n ?? 'none'},${at['x']?.n ?? 'none'}`);
      return false;
    });
    expect(none).toBeNull();
    expect(seen.slice(0, 3)).toEqual(['0,0', '-1,-1', '-1,0']);
    expect(seen).toHaveLength(17 * 17);
  });

  it('separates 2a + 4 from 2x + 4 at (a, x) = (-1, 0) (me-symbolic-06)', () => {
    const left = P('2*a + 4');
    const right = P('2*x + 4');
    const found = findWitnessPoint(
      ['a', 'x'],
      (at) => cmp(polyEval(left, at), polyEval(right, at)) !== 0,
    );
    expect(found).toEqual({ a: -1, x: 0 });
  });

  it('gives up above 3 variables', () => {
    expect(findWitnessPoint(['a', 'b', 'c', 'd'], () => true)).toBeNull();
  });
});

describe('polyEval raises powers exactly (fix round 1, C1)', () => {
  it('does not fall back to zero for exponents above 64', () => {
    expect(polyEval(polyMul(P('x^64'), P('x')), { x: rat(2n) })).toEqual(rat(2n ** 65n));
    const x66 = polyMul(P('x^33'), P('x^33'));
    expect(polyEval(polySub(x66, P('x^2')), { x: rat(1n) })).toEqual(rat(0n));
  });
});

describe('polyFromAst bounds (fix round 1, I1)', () => {
  it('returns null for a degree bomb and an over-degree product, and quickly', () => {
    expect(polyFromAst(parse('((x+1)^64)^64'))).toBeNull();
    expect(polyFromAst(parse('x*x^64'))).toBeNull();
  });

  it('still accepts every plan need', () => {
    for (const s of ['x^25', '(x-1)^3*(x-2)', '10^-10*x^2', 'x + 10^20', '(x+1)^64']) {
      expect(polyFromAst(parse(s))).not.toBeNull();
    }
  });
});

describe('polyFromAst per-call budget and constant caps (fix round 2)', () => {
  const PRIMES = [
    3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97,
    101, 103, 107, 109, 113, 127, 131, 137, 139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193,
    197, 199, 211, 223, 227, 229, 233, 239, 241, 251, 257, 263, 269, 271, 277, 281, 283, 293, 307,
    311, 313, 317, 331, 337, 347, 349, 353, 359, 367, 373, 379, 383, 389, 397, 401, 409, 419, 421,
    431, 433, 439, 443, 449, 457, 461, 463, 467, 479, 487, 491, 499, 503, 509, 521, 523,
  ];
  // p^k with every exponent at most 64 so that evalRational folds it: (p^a)^b
  const bigPow = (p: number, bits: number): string => {
    const k = Math.max(1, Math.floor(bits / Math.log2(p)));
    const a = Math.min(64, k);
    return `(${p}^${a})^${Math.max(1, Math.floor(k / a))}`;
  };

  it('returns null for a 64-term sum with ~1950-bit rational coefficients, squared', () => {
    // Stopped by the 72-bit denominator cap at the first folded coefficient, within the default timeout.
    const terms = Array.from(
      { length: 64 },
      (_, i) => `${bigPow(PRIMES[2 * i] ?? 3, 1950)}/${bigPow(PRIMES[2 * i + 1] ?? 5, 1950)}*a${i}`,
    );
    expect(polyFromAst(parse(`(${terms.join(' + ')})^2`))).toBeNull();
  });

  it('returns null once the cumulative pairs of one call exceed 8192', () => {
    // 100 distinct variables squared: 100 * 100 = 10000 pairs, over POLY_MAX_PAIRS (degree is only 2).
    const sum = Array.from({ length: 100 }, (_, i) => `a${i}`).join('+');
    expect(polyFromAst(parse(`(${sum})^2`))).toBeNull();
  });

  it('returns null for a denominator over 72 bits', () => {
    expect(polyFromAst(parse('(x/7+1)^30'))).toBeNull();
  });

  it('caps numerators at 4096 bits', () => {
    expect(polyFromAst(parse('(2^64)^64*x'))).toBeNull();
    expect(polyFromAst(parse('(2^64)^63*x'))).not.toBeNull();
  });
});

describe('polyFromAst node cap and 72-bit denominators (fix round 3)', () => {
  // Built node by node, left-deep: parse() itself overflows the stack on thousands of terms.
  const sumOf = (n: number): ExpressionNode => {
    let node: ExpressionNode = createSymbolNode('a0');
    for (let i = 1; i < n; i++) {
      node = createOperatorNode('+', 'add', [node, createSymbolNode(`a${i}`)]);
    }
    return node;
  };

  it('admits 10^-20 (67 bits) as a constant term', () => {
    const p = polyFromAst(parse('x + 10^-20'));
    expect(p).not.toBeNull();
    expect(p?.terms.get('')).toEqual(rat(1n, 10n ** 20n));
  });

  it('returns null for an 8000-term sum without a stack overflow', () => {
    expect(polyFromAst(sumOf(8000))).toBeNull();
  });

  it('returns null quickly for a 4000-term sum', () => {
    expect(polyFromAst(sumOf(4000))).toBeNull();
  });

  it('still accepts a 500-variable sum', () => {
    expect(polyFromAst(sumOf(500))?.terms.size).toBe(500);
  });
});
