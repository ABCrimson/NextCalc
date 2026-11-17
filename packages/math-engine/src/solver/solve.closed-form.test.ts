/**
 * Closed forms of solve() for polynomials of degree 1 to 3, checked against a backward-error
 * oracle: every returned root r of a(x) = Σ a_i x^i satisfies
 * |a(r)| ≤ 16 · ε · Σ |a_i| · |r|^i (ε = Number.EPSILON), with a(r) evaluated exactly in binary
 * rationals, so the oracle measures the root and not the rounding of the check. The number of real
 * roots is compared with the sign of the discriminant wherever that sign is outside its rounding
 * bound.
 */

import { assert, describe, expect, it } from 'vitest';
import { type Complex, type Solution, type SolveResult, solve } from './solve';

/** A binary rational m · 2^e. */
interface Dyadic {
  readonly m: bigint;
  readonly e: number;
}

function dyadic(value: number): Dyadic {
  let m = value;
  let e = 0;
  while (!Number.isInteger(m)) {
    m *= 2;
    e -= 1;
  }
  return { m: BigInt(m), e };
}

function addDyadic(x: Dyadic, y: Dyadic): Dyadic {
  const e = Math.min(x.e, y.e);
  return { m: (x.m << BigInt(x.e - e)) + (y.m << BigInt(y.e - e)), e };
}

function mulDyadic(x: Dyadic, y: Dyadic): Dyadic {
  return { m: x.m * y.m, e: x.e + y.e };
}

function dyadicToNumber({ m, e }: Dyadic): number {
  const bits = (m < 0n ? -m : m).toString(2).length;
  const shift = Math.max(0, bits - 60);
  const mantissa = Number(m >> BigInt(shift));
  const exponent = e + shift;
  const half = Math.trunc(exponent / 2);
  return mantissa * 2 ** half * 2 ** (exponent - half);
}

/** |a(z)| evaluated exactly at z = re + i·im (coefficients ascending), rounded once at the end. */
function exactResidual(coefficients: readonly number[], re: number, im: number): number {
  const zRe = dyadic(re);
  const zIm = dyadic(im);
  let accRe: Dyadic = { m: 0n, e: 0 };
  let accIm: Dyadic = { m: 0n, e: 0 };
  for (let i = coefficients.length - 1; i >= 0; i--) {
    const nextRe = addDyadic(
      addDyadic(mulDyadic(accRe, zRe), mulDyadic({ m: -accIm.m, e: accIm.e }, zIm)),
      dyadic(coefficients[i] ?? 0),
    );
    const nextIm = addDyadic(mulDyadic(accRe, zIm), mulDyadic(accIm, zRe));
    accRe = nextRe;
    accIm = nextIm;
  }
  return Math.hypot(dyadicToNumber(accRe), dyadicToNumber(accIm));
}

/** The backward-error oracle: |a(r)| ≤ 16 ε Σ |a_i| |r|^i. */
function passesBackwardBound(coefficients: readonly number[], root: number | Complex): boolean {
  const [re, im] = typeof root === 'number' ? [root, 0] : [root.real, root.imag];
  const modulus = Math.hypot(re, im);
  const scale = coefficients.reduce((sum, a, i) => sum + Math.abs(a) * modulus ** i, 0);
  return exactResidual(coefficients, re, im) <= 16 * Number.EPSILON * scale;
}

/** The equation text for ascending coefficients. */
function polynomialText(coefficients: readonly number[]): string {
  return coefficients.map((a, i) => `(${a})*x^${i}`).join(' + ');
}

function rootsOf(result: SolveResult): readonly Solution[] {
  assert(result.kind === 'set', `expected a root set, got ${result.kind}`);
  return result.roots;
}

/**
 * Distinct real roots of a·x³ + b·x² + c·x + d (a ≠ 0) from the discriminant sign: 3 when it is
 * positive, 1 when negative, null when its rounding bound does not decide the sign.
 */
function realRootCountByDiscriminant([d, c, b, a]: readonly number[]): 1 | 3 | null {
  if (a === undefined || b === undefined || c === undefined || d === undefined) return null;
  const terms = [
    18 * a * b * c * d,
    -4 * b ** 3 * d,
    b ** 2 * c ** 2,
    -4 * a * c ** 3,
    -27 * a ** 2 * d ** 2,
  ];
  const delta = terms.reduce((sum, t) => sum + t, 0);
  const bound = 32 * Number.EPSILON * terms.reduce((sum, t) => sum + Math.abs(t), 0);
  if (delta > bound) return 3;
  if (delta < -bound) return 1;
  return null;
}

function expectSoundCubic(coefficients: readonly number[]): void {
  const label = polynomialText(coefficients);
  const result = solve(label, 'x');
  const roots = rootsOf(result);
  for (const { value } of roots) {
    expect(passesBackwardBound(coefficients, value), `${label}: root ${String(value)}`).toBe(true);
  }
  assert(result.kind === 'set');
  const expected = realRootCountByDiscriminant(coefficients);
  if (expected === null) return;
  expect(result.complete, label).toBe(true);
  expect(
    roots.reduce((n, s) => n + (s.multiplicity ?? 1), 0),
    label,
  ).toBe(3);
  expect(roots.filter((s) => typeof s.value === 'number').length, label).toBe(expected);
}

describe('solve: cubic closed form (stable)', () => {
  it('x^3 + 3x = 10^11 has the real root near 4641.59, not 2.5e10', () => {
    const roots = rootsOf(solve('x^3 + 3*x = 10^11', 'x'));
    const real = roots.flatMap((s) => (typeof s.value === 'number' ? [s.value] : []));
    expect(real).toHaveLength(1);
    // Reference: Newton on x^3 + 3x - 1e11 from 1e11^(1/3), where the root is cbrt(1e11) - 1/x + ...
    let reference = Math.cbrt(1e11);
    for (let i = 0; i < 5; i++) {
      reference -= (reference ** 3 + 3 * reference - 1e11) / (3 * reference ** 2 + 3);
    }
    expect(real[0]).toBeCloseTo(4641.59, 2);
    expect(real[0]).toBeCloseTo(reference, 9);
    for (const { value } of roots) {
      expect(passesBackwardBound([-1e11, 3, 0, 1], value)).toBe(true);
    }
  });

  // 1372 cubics with exact back-substitution: the budget covers a loaded parallel run.
  it('returns complete sets with the backward-error bound over a grid of coefficients', {
    timeout: 30_000,
  }, () => {
    const magnitudes = [1e-12, 1, 1e12];
    const values = [0, ...magnitudes, ...magnitudes.map((m) => -m)];
    for (const a of [1e-12, 1, -1, 1e12]) {
      for (const b of values) {
        for (const c of values) {
          for (const d of values) expectSoundCubic([d, c, b, a]);
        }
      }
    }
  });

  it('keeps the backward-error bound for middle magnitudes (1e-6, 1e6)', () => {
    const values = [0, 1e-6, 1e6, -1e-6, -1e6, 1];
    for (const b of values) {
      for (const c of values) {
        for (const d of values) expectSoundCubic([d, c, b, 1]);
      }
    }
  });

  it('handles repeated, clustered and widely spread roots', () => {
    // Ascending coefficients of the monic product of (x - r): multiply by (x - r) one root at a time.
    const product = (roots: readonly number[]): number[] => {
      let poly = [1];
      for (const r of roots) {
        const shifted = [0, ...poly];
        poly = shifted.map((p, i) => p - r * (poly[i] ?? 0));
      }
      return poly;
    };
    const cases: readonly (readonly number[])[] = [
      [1, 1, 2],
      [2, 2, 2],
      [-3, 5, 5],
      [1, 1.000001, 1.000002],
      [1e6, 1e6 + 1, 1e6 + 2],
      [1e12, 1e-6, 2e-6],
      [-1e12, 1e-6, -2e-6],
      [1e-9, 2e-9, 3e-9],
      [0, 0, 1],
      [0, 0, 0],
    ];
    for (const roots of cases) expectSoundCubic(product(roots));
  });

  it('solves exact repeated roots with their multiplicities', () => {
    expect(solve('x^3 - 3*x^2 + 3*x - 1', 'x')).toEqual({
      kind: 'set',
      roots: [{ value: 1, multiplicity: 3 }],
      complete: true,
    });
    const doubleRoot = rootsOf(solve('(x - 1)^2*(x - 2)', 'x'));
    expect(doubleRoot).toEqual(
      expect.arrayContaining([
        { value: 1, multiplicity: 2 },
        { value: 2, multiplicity: 1 },
      ]),
    );
    expect(doubleRoot).toHaveLength(2);
  });
});

describe('solve: quadratic closed form (sign-stable)', () => {
  it('keeps both roots of x^2 + 1e8 x + 1 accurate (no cancellation in the small root)', () => {
    const roots = rootsOf(solve('x^2 + 100000000*x + 1', 'x'))
      .flatMap((s) => (typeof s.value === 'number' ? [s.value] : []))
      .sort((p, q) => p - q);
    const [large, small] = roots;
    assert(large !== undefined && small !== undefined, 'two real roots');
    expect(large / -99999999.99999999).toBeCloseTo(1, 14);
    // The small root is -1e-8 - 1e-24, which rounds to -1e-8 (c / q with q = -(b + sqrt(disc)) / 2)
    expect(small / -1e-8).toBeCloseTo(1, 14);
    for (const r of roots) expect(passesBackwardBound([1, 1e8, 1], r)).toBe(true);
  });

  it('returns roots that pass the backward-error bound over a grid of coefficients', () => {
    const magnitudes = [1e-12, 1e-6, 1, 1e6, 1e12];
    const values = [0, ...magnitudes, ...magnitudes.map((m) => -m)];
    for (const a of [...magnitudes, -1]) {
      for (const b of values) {
        for (const c of values) {
          const coefficients = [c, b, a];
          const result = solve(polynomialText(coefficients), 'x');
          for (const { value } of rootsOf(result)) {
            expect(passesBackwardBound(coefficients, value), polynomialText(coefficients)).toBe(
              true,
            );
          }
          expect(result, polynomialText(coefficients)).toMatchObject({ complete: true });
        }
      }
    }
  });

  it('solves a quadratic with a 1e49 discriminant without walking the square root', () => {
    expect(solve('(-71*10^10)*(x - (-55/10^1))*(x - (75*10^12)) = 0', 'x')).toEqual({
      kind: 'set',
      roots: [
        { value: -5.5, multiplicity: 1 },
        { value: 75000000000000, multiplicity: 1 },
      ],
      complete: true,
    });
  });

  it('keeps the discriminant of x^2 + 10^200 x + 1 in range (roots near -1e200 and -1e-200)', () => {
    const result = solve('x^2 + 10^200*x + 1 = 0', 'x');
    expect(result).toMatchObject({ kind: 'set', complete: true });
    const roots = rootsOf(result)
      .flatMap((s) => (typeof s.value === 'number' ? [s.value] : []))
      .sort((p, q) => p - q);
    const [large, small] = roots;
    assert(roots.length === 2 && large !== undefined && small !== undefined, 'two real roots');
    expect(large / -1e200).toBeCloseTo(1, 12);
    expect(small / -1e-200).toBeCloseTo(1, 12);
  });

  it('keeps the discriminant of 10^300 x^2 + 10^300 x + 1 in range (roots near -1 and -1e-300)', () => {
    const result = solve('10^300*x^2 + 10^300*x + 1 = 0', 'x');
    expect(result).toMatchObject({ kind: 'set', complete: true });
    const roots = rootsOf(result)
      .flatMap((s) => (typeof s.value === 'number' ? [s.value] : []))
      .sort((p, q) => p - q);
    const [large, small] = roots;
    assert(roots.length === 2 && large !== undefined && small !== undefined, 'two real roots');
    expect(large / -1).toBeCloseTo(1, 12);
    expect(small / -1e-300).toBeCloseTo(1, 12);
  });
});
