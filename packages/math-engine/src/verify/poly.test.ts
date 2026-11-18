import { describe, expect, it } from 'vitest';
import {
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  type ExpressionNode,
} from '../parser/ast';
import { parse } from '../parser/parser';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import type { Interval } from './interp';
import {
  complexHorner,
  countRealRoots,
  type Dense,
  type DiskRadius,
  denseDerivative,
  denseDivide,
  denseEnclosure,
  denseEval,
  diskOffAxis,
  disksDisjoint,
  diskWithin,
  findWitnessPoint,
  type Gaussian,
  gaussianEval,
  hornerEnclosure,
  type Poly,
  polyDerivative,
  polyEquals,
  polyEval,
  polyFromAst,
  polyFromAstChecked,
  polyGcd,
  polyMul,
  polyNearlyEqual,
  polySub,
  polyVariables,
  rationalFunctionLimit,
  rootDisk,
  STURM_MAX_BITS,
  sturmSequence,
  univariate,
} from './poly';
import {
  bitLength,
  cmp,
  div,
  exactRational,
  mul,
  type Rational,
  rat,
  rationalFromNumber,
} from './rational';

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
    // The upper edge: 2^-71 has a 72-bit denominator (accepted), 2^-72 a 73-bit one, 10^-22 a 74-bit one.
    expect(polyFromAst(parse('x + 1/(2^64*2^7)'))).not.toBeNull();
    expect(polyFromAst(parse('x + 1/(2^64*2^8)'))).toBeNull();
    expect(polyFromAst(parse('x + 10^-22'))).toBeNull();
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

  it('returns null for a 4000-term sum', () => {
    expect(polyFromAst(sumOf(4000))).toBeNull();
    // The upper edge of the 1024-node cap: a sum of n symbols has 2n - 1 nodes, so 512 terms are 1023
    // nodes (accepted), the negation of that sum is exactly 1024 nodes (accepted), and 513 terms are
    // 1025 nodes (null).
    expect(polyFromAst(sumOf(512))?.terms.size).toBe(512);
    const negated = createUnaryOperatorNode('-', 'unaryMinus', [sumOf(512)]);
    expect(polyFromAst(negated)?.terms.size).toBe(512);
    expect(polyFromAst(sumOf(513))).toBeNull();
  });

  it('still accepts a 500-variable sum', () => {
    expect(polyFromAst(sumOf(500))?.terms.size).toBe(500);
  });
});

const D = (s: string): Dense => {
  const u = univariate(P(s), 'x');
  if (u === null) throw new Error(`not univariate: ${s}`);
  return u;
};
const R = (x: number): Rational => {
  const r = rationalFromNumber(x);
  if (r === null) throw new Error(`not finite: ${x}`);
  return r;
};

/** sturmSequence without a cap cannot return null; a null here would be a test-setup error. */
const seqOf = (c: Dense): readonly Dense[] => {
  const seq = sturmSequence(c);
  if (seq === null) throw new Error('sturmSequence returned null without a cap');
  return seq;
};

describe('Sturm counts (3.8)', () => {
  const cubic = seqOf(D('(x-1)*(x-2)*(x-3)'));

  it('counts the three roots of (x-1)(x-2)(x-3) per interval', () => {
    expect(countRealRoots(cubic, null, null)).toBe(3);
    expect(countRealRoots(cubic, R(1.5), R(2.5))).toBe(1);
    expect(countRealRoots(cubic, R(3), null)).toBe(0);
  });

  it('counts a root at the right end and not at the left end: (lo, hi]', () => {
    expect(countRealRoots(cubic, R(1), R(2))).toBe(1);
    expect(countRealRoots(cubic, R(0), R(1))).toBe(1);
    expect(countRealRoots(cubic, R(2), R(3))).toBe(1);
    expect(countRealRoots(cubic, R(2), R(2))).toBe(0);
  });

  it('counts distinct roots: x^2 counts 1, (x-1)^3*(x+2)^2 counts 2', () => {
    expect(countRealRoots(seqOf(D('x^2')), null, null)).toBe(1);
    expect(countRealRoots(seqOf(D('(x-1)^3*(x+2)^2')), null, null)).toBe(2);
  });

  it('counts no real roots of x^2 + 1 and of a nonzero constant', () => {
    expect(countRealRoots(seqOf(D('x^2 + 1')), null, null)).toBe(0);
    expect(countRealRoots(seqOf(D('7')), null, null)).toBe(0);
  });

  it('isolates the solver double root 1.000000001379327 at h1 = 1e-8 (3.6.1)', () => {
    const seq = seqOf(D('x^3 - 4*x^2 + 5*x - 2'));
    const r = 1.000000001379327;
    expect(countRealRoots(seq, R(r - 1e-9), R(r + 1e-9))).toBe(0);
    expect(countRealRoots(seq, R(r - 1e-8), R(r + 1e-8))).toBe(1);
  });
});

describe('gcd, division and complex Horner', () => {
  it('gives the monic gcd', () => {
    const f = D('(x-1)^2*(x-2)');
    const g = polyGcd(f, D('3*x^2 - 8*x + 5'));
    expect(g).toEqual([rat(-1n), rat(1n)]);
    expect(polyGcd(D('2*x + 4'), D('0'))).toEqual([rat(2n), rat(1n)]);
    expect(polyGcd(D('0'), D('0'))).toEqual([rat(0n)]);
  });

  it('divides exactly', () => {
    const { q, r } = denseDivide(D('x^3 - 1'), D('x - 1'));
    expect(q).toEqual([rat(1n), rat(1n), rat(1n)]);
    expect(r).toEqual([]);
    expect(() => denseDivide(D('x'), D('0'))).toThrow(RangeError);
  });

  it('evaluates x^2 + 1 at i to 0', () => {
    expect(complexHorner(D('x^2 + 1'), { re: 0, im: 1 })).toEqual({ re: 0, im: 0 });
    expect(complexHorner(D('x^2 + 1'), { re: 1, im: 0 })).toEqual({ re: 2, im: 0 });
    // Overflow (ruling 32): NaN components, so no pass rule can read the value as zero. The first
    // repro overflows inside the evaluation (re*re - im*im = Infinity - Infinity), the second has a
    // coefficient (2^1100) that is not a finite double.
    const huge = complexHorner(D('x^2 + 1'), { re: 1e200, im: 1e200 });
    expect([Number.isNaN(huge.re), Number.isNaN(huge.im)]).toEqual([true, true]);
    const bigCoeff = complexHorner(D('(2^55)^20*x^2 + (2^55)^20'), { re: 1, im: 1 });
    expect([Number.isNaN(bigCoeff.re), Number.isNaN(bigCoeff.im)]).toEqual([true, true]);
  });
});

describe('the bit cap stops the work (fix round 1, I1)', () => {
  // A deterministic 64-bit LCG over BigInt (no Math.random): 16 outputs make one 1024-bit coefficient.
  const dense1024 = (): Dense => {
    let state = 0x9e3779b97f4a7c15n;
    const mask = (1n << 64n) - 1n;
    const next = (): bigint => {
      state = (state * 6364136223846793005n + 1442695040888963407n) & mask;
      return state;
    };
    return Array.from({ length: 25 }, () => {
      let n = 0n;
      for (let i = 0; i < 16; i++) n = (n << 64n) | next();
      return rat(n | (1n << 1023n)); // the top bit set: exactly 1024 bits
    });
  };

  it('returns null from sturmSequence and polyGcd for degree 24 at 1024 bits, each under 1000 ms', () => {
    const p = dense1024();
    const startSturm = performance.now();
    const seq = sturmSequence(p, STURM_MAX_BITS);
    const sturmMs = performance.now() - startSturm;
    const startGcd = performance.now();
    const g = polyGcd(p, denseDerivative(p), STURM_MAX_BITS);
    const gcdMs = performance.now() - startGcd;
    expect([seq, g]).toEqual([null, null]);
    expect(sturmMs).toBeLessThan(1000);
    expect(gcdMs).toBeLessThan(1000);
  });

  it('gives the same result with and without a cap that is not reached', () => {
    const f = D('(x-1)^2*(x-2)*(x^2+1)');
    expect(sturmSequence(f, STURM_MAX_BITS)).toEqual(sturmSequence(f));
    expect(polyGcd(f, denseDerivative(f), STURM_MAX_BITS)).toEqual(polyGcd(f, denseDerivative(f)));
    expect(sturmSequence(D('x^3 - 3*x + 1'), 2)).toBeNull();
  });
});

describe('rationalFunctionLimit (3.8)', () => {
  it('pins the six reference limits', () => {
    expect(rationalFunctionLimit(D('1'), D('x'), rat(0n), 'both')).toEqual({ kind: 'dne' });
    expect(rationalFunctionLimit(D('1'), D('x'), rat(0n), 'right')).toEqual({ kind: '+inf' });
    expect(rationalFunctionLimit(D('x^2 - 1'), D('x - 1'), rat(1n), 'both')).toEqual({
      kind: 'value',
      value: rat(2n),
    });
    expect(rationalFunctionLimit(D('2*x + 1'), D('x - 3'), '+inf', 'both')).toEqual({
      kind: 'value',
      value: rat(2n),
    });
    expect(rationalFunctionLimit(D('10^20'), D('x + 10^20'), '+inf', 'both')).toEqual({
      kind: 'value',
      value: rat(0n),
    });
    expect(rationalFunctionLimit(D('1'), D('x + 10^-20'), rat(0n), 'both')).toEqual({
      kind: 'value',
      value: rat(10n ** 20n),
    });
  });

  it('reads one-sided signs from the zero order of the denominator', () => {
    expect(rationalFunctionLimit(D('1'), D('x'), rat(0n), 'left')).toEqual({ kind: '-inf' });
    expect(rationalFunctionLimit(D('1'), D('x^2'), rat(0n), 'both')).toEqual({ kind: '+inf' });
    expect(rationalFunctionLimit(D('x^3'), D('x'), '-inf', 'both')).toEqual({ kind: '+inf' });
    expect(rationalFunctionLimit(D('x^3'), D('x^2'), '-inf', 'both')).toEqual({ kind: '-inf' });
    expect(rationalFunctionLimit(D('x'), D('0'), rat(0n), 'both')).toEqual({ kind: 'dne' });
  });
});

describe('root disks for complex completeness (revision ruling 33)', () => {
  const z = (re: Rational, im: Rational): Gaussian => ({ re, im });
  const i = z(rat(0n), rat(1n));

  it('evaluates a polynomial at a Gaussian rational exactly', () => {
    // (1 + 2i)^2 + 1 = -2 + 4i.
    expect(gaussianEval(D('x^2 + 1'), z(rat(1n), rat(2n)), STURM_MAX_BITS)).toEqual(
      z(rat(-2n), rat(4n)),
    );
    // 3z^2 - z + 1/2 at z = 1/2 + i/3: 3z^2 = 5/12 + i, so the value is 5/12 + 2i/3.
    expect(gaussianEval(D('3*x^2 - x + 1/2'), z(rat(1n, 2n), rat(1n, 3n)), STURM_MAX_BITS)).toEqual(
      z(rat(5n, 12n), rat(2n, 3n)),
    );
    expect(gaussianEval(D('x^2 + 1'), i, STURM_MAX_BITS)).toEqual(z(rat(0n), rat(0n)));
  });

  it("gives r^2 = n^2 abs(G(z))^2 / abs(G'(z))^2, and 0 at an exact root", () => {
    expect(rootDisk(D('x^2 + 1'), i, STURM_MAX_BITS)).toEqual({
      kind: 'radius',
      top: rat(0n),
      bottom: rat(1n),
    });
    // G(2i) = -3, G'(2i) = 4i: r^2 = 4 * 9 / 16 as top / bottom; the root i lies 1 <= 3/2 away.
    expect(rootDisk(D('x^2 + 1'), z(rat(0n), rat(2n)), STURM_MAX_BITS)).toEqual({
      kind: 'radius',
      top: rat(36n),
      bottom: rat(16n),
    });
  });

  it('reports a vanishing derivative at a non-root', () => {
    // G = x^3 + 3x: G(i) = 2i, G'(i) = 3i^2 + 3 = 0.
    expect(rootDisk(D('x^3 + 3*x'), i, STURM_MAX_BITS)).toEqual({ kind: 'zero-derivative' });
  });

  it('stops at the bit cap (too-large), never a radius', () => {
    // The real part 5e-324 = 2^-1074: its fourth power has a 4296-bit denominator.
    const tiny = exactRational(5e-324);
    if (tiny === null) throw new Error('5e-324 is finite');
    expect(gaussianEval(D('x^4 + 1'), z(tiny, rat(1n)), STURM_MAX_BITS)).toBeNull();
    expect(rootDisk(D('x^4 + 1'), z(tiny, rat(1n)), STURM_MAX_BITS)).toEqual({
      kind: 'too-large',
    });
    expect(rootDisk(D('1000*x^2 + 1'), z(rat(0n), rat(2n)), 8)).toEqual({ kind: 'too-large' });
  });

  it('certifies off-axis and disjoint disks only by strict inequalities', () => {
    // A squared radius q read as the disk fraction q / 1 (revision ruling 38 passes top and bottom).
    const r2 = (q: Rational): DiskRadius => ({ top: q, bottom: rat(1n) });
    expect(diskOffAxis(i, r2(rat(1n)), STURM_MAX_BITS)).toBe(false); // Im^2 = r^2: touches the axis
    expect(diskOffAxis(i, r2(rat(99n, 100n)), STURM_MAX_BITS)).toBe(true);
    expect(diskOffAxis(z(rat(0n), rat(-1n)), r2(rat(99n, 100n)), STURM_MAX_BITS)).toBe(true);
    const zero = z(rat(0n), rat(0n));
    const two = z(rat(2n), rat(0n));
    // abs(z1 - z2)^2 = 4 = 2 * (1 + 1): not certified (the disks touch).
    expect(disksDisjoint(zero, r2(rat(1n)), two, r2(rat(1n)), STURM_MAX_BITS)).toBe(false);
    expect(disksDisjoint(zero, r2(rat(99n, 100n)), two, r2(rat(99n, 100n)), STURM_MAX_BITS)).toBe(
      true,
    );
    // True exactly, false in floats (1 - 2^-60 rounds to 1): the predicates never use toNumber.
    expect(diskOffAxis(i, r2(rat(2n ** 60n - 1n, 2n ** 60n)), STURM_MAX_BITS)).toBe(true);
    expect(
      disksDisjoint(zero, r2(rat(2n ** 60n - 1n, 2n ** 60n)), two, r2(rat(1n)), STURM_MAX_BITS),
    ).toBe(true);
    // abs(z1 - z2) = 2 > 1.4 + 0.5 = r1 + r2, yet 4 <= 2 * (1.96 + 0.25): the sufficient test declines.
    expect(disksDisjoint(zero, r2(rat(49n, 25n)), two, r2(rat(1n, 4n)), STURM_MAX_BITS)).toBe(
      false,
    );
    // A built value over the cap: null (the caller reads too-large).
    expect(diskOffAxis(z(rat(0n), rat(1000n)), r2(rat(1n)), 8)).toBeNull();
    expect(disksDisjoint(zero, r2(rat(1n)), z(rat(1000n), rat(0n)), r2(rat(1n)), 8)).toBeNull();
  });
});

describe('cross-multiplied disk predicates (revision ruling 38, ledger minor M5)', () => {
  const z = (re: Rational, im: Rational): Gaussian => ({ re, im });
  const i = z(rat(0n), rat(1n));

  it('admits a disk exactly at the membership radius and refuses one a 2^-60 ratio beyond it', () => {
    // G = x^2 + 1 at 2i: top = n^2 abs(G)^2 = 4 * 9, bottom = abs(G')^2 = 16 (r^2 = 9/4, never divided).
    const two = z(rat(0n), rat(2n));
    const disk = rootDisk(D('x^2 + 1'), two, STURM_MAX_BITS);
    expect(disk).toEqual({ kind: 'radius', top: rat(36n), bottom: rat(16n) });
    if (disk.kind !== 'radius') throw new Error('x^2 + 1 has a disk about 2i');
    // r^2 <= scale2 * max(1, abs(z)^2) read as top <= scale2 * 4 * bottom: 36 <= (9/16) * 4 * 16.
    expect(diskWithin(two, disk, rat(9n, 16n), STURM_MAX_BITS)).toBe(true);
    expect(diskWithin(two, disk, rat(9n * 2n ** 60n - 1n, 16n * 2n ** 60n), STURM_MAX_BITS)).toBe(
      false,
    );
    // Inside the unit disk max(1, abs(z)^2) is 1: about i/2, G = 3/4 and G' = i, so r^2 = 4 * 9/16 / 1.
    const half = z(rat(0n), rat(1n, 2n));
    const inner = rootDisk(D('x^2 + 1'), half, STURM_MAX_BITS);
    if (inner.kind !== 'radius') throw new Error('x^2 + 1 has a disk about i/2');
    expect(diskWithin(half, inner, rat(9n, 4n), STURM_MAX_BITS)).toBe(true);
    expect(diskWithin(half, inner, rat(9n * 2n ** 60n - 1n, 4n * 2n ** 60n), STURM_MAX_BITS)).toBe(
      false,
    );
    // An exact root has top 0 and passes at any scale; a built value over the cap is null.
    const root = rootDisk(D('x^2 + 1'), i, STURM_MAX_BITS);
    if (root.kind !== 'radius') throw new Error('i is a root of x^2 + 1');
    expect(diskWithin(i, root, rat(1n, 10n ** 30n), STURM_MAX_BITS)).toBe(true);
    expect(diskWithin(z(rat(0n), rat(1000n)), { top: rat(1n), bottom: rat(1n) }, rat(1n), 8)).toBe(
      null,
    );
  });

  it('decides off-axis without the quotient top / bottom; disjointness needs the products (M5)', () => {
    // Each part fits in 40 bits; the quotient r^2 = top / bottom needs 73-bit parts, so a 64-bit cap
    // on r^2 lost this disk before the comparisons were cross-multiplied.
    const disk = { top: rat(3n ** 24n, 2n ** 39n + 1n), bottom: rat(5n ** 16n, 2n ** 38n + 5n) };
    for (const part of [disk.top.n, disk.top.d, disk.bottom.n, disk.bottom.d]) {
      expect(bitLength(part)).toBeLessThanOrEqual(40);
    }
    const quotient = div(disk.top, disk.bottom);
    expect(quotient !== null && Math.max(bitLength(quotient.n), bitLength(quotient.d))).toBe(73);
    // r^2 = 0.925: Im(i)^2 * bottom > top, so the disk about i misses the axis, while about i/2 it
    // reaches it. Both are decided under the 64-bit cap.
    expect(diskOffAxis(i, disk, 64)).toBe(true);
    expect(diskOffAxis(z(rat(0n), rat(1n, 2n)), disk, 64)).toBe(false);
    // Disjointness multiplies two bottoms (77 bits here), as many bits as the old sum of two
    // quotients: under 64 bits it stops (null), and with room the disks about 0 and 2 are disjoint
    // (4 * bottom^2 > 2 * (top * bottom + top * bottom)) while those about 0 and 1 are not certified.
    const zero = z(rat(0n), rat(0n));
    expect(disksDisjoint(zero, disk, z(rat(2n), rat(0n)), disk, 64)).toBeNull();
    expect(disksDisjoint(zero, disk, z(rat(2n), rat(0n)), disk, 160)).toBe(true);
    expect(disksDisjoint(zero, disk, z(rat(1n), rat(0n)), disk, 160)).toBe(false);
    // The same answers with no cap: the cap only stops the work, never flips an answer.
    expect(diskOffAxis(i, disk, Number.POSITIVE_INFINITY)).toBe(true);
    expect(disksDisjoint(zero, disk, z(rat(2n), rat(0n)), disk, Number.POSITIVE_INFINITY)).toBe(
      true,
    );
  });
});

describe('polyFromAstChecked (ruling 32)', () => {
  const reason = (s: string): string => {
    const built = polyFromAstChecked(parse(s));
    return 'poly' in built ? 'poly' : built.reason;
  };

  it('reads what is no polynomial as not-polynomial, as polyFromAst reads it as null', () => {
    for (const s of ['sin(x)', 'x^0.5', 'x^-1', '1/x', 'x/0', 'x % 2', 'pi*x', 'x^65 + sin(x)']) {
      expect([s, reason(s)]).toEqual([s, 'not-polynomial']);
      expect(polyFromAst(parse(s))).toBeNull();
    }
    expect(reason('(x-1)^3')).toBe('poly');
  });

  it('reads each size cap as too-large, never as not-polynomial', () => {
    const sum = (n: number): string => Array.from({ length: n }, () => 'x').join(' + ');
    for (const s of [
      'x^65', // degree: an integer exponent above 64
      '(x^8)^9', // degree: 72 before the power is built
      'x^40*x^40', // degree: 80 before the product is built
      '(x + y + z + w + 1)^10', // the 8192 term-pair budget
      '(2^64*x)^64', // a 4097-bit numerator
      '10^-22*x', // a 74-bit denominator
      sum(513), // 1025 nodes
      '((2^64)^64)^2*x', // a constant fold over 8192 bits
    ]) {
      expect([s.slice(0, 32), reason(s)]).toEqual([s.slice(0, 32), 'too-large']);
      expect(polyFromAst(parse(s))).toBeNull();
    }
    expect(reason('(x + y + z + w + 1)^9')).toBe('poly');
    expect(reason(sum(512))).toBe('poly');
  });
});

describe('interval Horner (step 7 cell certificate, controller ruling 59)', () => {
  /** v lies in e, compared exactly (an infinite end bounds nothing). */
  const holds = (e: Interval, v: Rational): boolean => {
    const lo = exactRational(e.lo);
    const hi = exactRational(e.hi);
    return (lo === null || cmp(lo, v) <= 0) && (hi === null || cmp(v, hi) <= 0);
  };

  it('encloses every coefficient exactly, and p(t) at every point of the cell (seeded, 300 cases)', () => {
    const rng = createSeededRandom('witness-s1#controller-ruling-59');
    const bad: string[] = [];
    for (let n = 0; n < 300; n++) {
      const degree = 1 + Math.floor(rng() * 30);
      const p: Dense = Array.from({ length: degree + 1 }, () =>
        rat(BigInt(Math.floor(rng() * 101) - 50), BigInt(1 + Math.floor(rng() * 9))),
      );
      const coeffs = denseEnclosure(p);
      p.forEach((c, i) => {
        if (!holds(coeffs[i] ?? { lo: 0, hi: 0 }, c)) bad.push(`coefficient ${n}:${i}`);
      });
      const a = (rng() - 0.5) * 4;
      const width = rng() * 10 ** -Math.floor(rng() * 6);
      const cell = { lo: a, hi: a + width };
      const over = hornerEnclosure(coeffs, cell);
      for (const t of [cell.lo, cell.hi, a + width / 3, a + width / 2]) {
        const exact = exactRational(t);
        if (exact === null) continue;
        const v = denseEval(p, exact);
        if (!holds(over, v)) bad.push(`cell ${n} at ${t}`);
        if (!holds(hornerEnclosure(coeffs, { lo: t, hi: t }), v)) bad.push(`point ${n} at ${t}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('never reads an underflowed product as 0, and stays tight at an exact root', () => {
    // x^2 at 1e-200 is 1e-400, which underflows to 0 as a float: the enclosure still holds it.
    const square = hornerEnclosure(denseEnclosure([rat(0n), rat(0n), rat(1n)]), {
      lo: 1e-200,
      hi: 1e-200,
    });
    expect(square.hi).toBeGreaterThan(0);
    const unit = hornerEnclosure(denseEnclosure([rat(-1n), rat(0n), rat(1n)]), { lo: 1, hi: 1 });
    expect(unit.lo <= 0 && 0 <= unit.hi && unit.hi - unit.lo < 1e-15).toBe(true);
    // A coefficient outside the floats encloses to the whole line.
    expect(denseEnclosure([rat(10n ** 400n)])).toEqual([
      { lo: Number.NEGATIVE_INFINITY, hi: Number.POSITIVE_INFINITY },
    ]);
  });
});
