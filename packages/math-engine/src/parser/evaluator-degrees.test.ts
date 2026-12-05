/**
 * Degree-mode sin, cos, tan, sec, csc and cot of the evaluator against mathjs BigNumber at 64
 * digits. The angle is reduced by quadrant without adding a constant first, so a small angle and
 * an angle beside a multiple of 90 keep their low bits; the references below are computed here
 * from the exact binary value of each double, never copied by hand.
 */
import * as fc from 'fast-check';
import { all, type BigNumber, create } from 'mathjs';
import { describe, expect, it } from 'vitest';
import { verifyGraphSamples } from '../verify';
import { evaluate } from './evaluator';

// mathjs types `all` as possibly undefined under noUncheckedIndexedAccess (interp.test.ts, its `all` guard):
// the guard narrows it, no `!`.
if (all === undefined) throw new Error('mathjs exports no `all` factory map');
const big = create(all, { number: 'BigNumber', precision: 64 });
const PI = big.bignumber(big.pi);
const DEG = big.bignumber(180);

type Trig = 'sin' | 'cos' | 'tan' | 'sec' | 'csc' | 'cot';
const TRIG: readonly Trig[] = ['sin', 'cos', 'tan', 'sec', 'csc', 'cot'];

/** The engine's degree-mode value of fn(x), x bound as a variable so no literal is re-read. */
function deg(fn: Trig, x: number): number {
  const r = evaluate(`${fn}(x)`, { angleMode: 'deg', variables: { x } });
  if (!r.success) throw r.error;
  return Number(r.value);
}

/** The exact decimal expansion of a finite double (Decimal.js would read its shortest string). */
function exactDecimal(x: number): string {
  if (x === 0) return '0';
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const sign = bits >> 63n ? '-' : '';
  const expBits = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & ((1n << 52n) - 1n);
  const mant = expBits === 0 ? fraction : fraction | (1n << 52n);
  const e = expBits === 0 ? -1074 : expBits - 1075;
  if (e >= 0) return sign + (mant << BigInt(e)).toString();
  const digits = (mant * 5n ** BigInt(-e)).toString().padStart(-e + 1, '0');
  return `${sign}${digits.slice(0, digits.length + e)}.${digits.slice(digits.length + e)}`;
}

const exact = (x: number): BigNumber => big.bignumber(exactDecimal(x));

/** The true value of fn(x * pi / 180) at 64 digits. */
function truth(fn: Trig, x: number): BigNumber {
  const t = exact(x).times(PI).div(DEG);
  const s = t.sin();
  const c = t.cos();
  switch (fn) {
    case 'sin':
      return s;
    case 'cos':
      return c;
    case 'tan':
      return s.div(c);
    case 'sec':
      return big.bignumber(1).div(c);
    case 'csc':
      return big.bignumber(1).div(s);
    case 'cot':
      return c.div(s);
  }
}

const relativeError = (got: number, want: BigNumber): BigNumber =>
  exact(got).minus(want).abs().div(want.abs());

/** One unit in the last place of the double nearest `want` (a normal number). */
function ulp(want: BigNumber): BigNumber {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, want.toNumber());
  const expBits = Number((view.getBigUint64(0) >> 52n) & 0x7ffn);
  return big.bignumber(2).pow(expBits - 1075);
}

const D = [1e-3, 1e-6, 1e-9, 1e-12, -1e-3, -1e-6, -1e-9, -1e-12];
const K = Array.from({ length: 17 }, (_, i) => i - 8);
const GRID = K.flatMap((k) => D.map((d) => [k, d, 90 * k + d] as const));

describe('degree-mode trig keeps the low bits of the angle', () => {
  it('reads the reference pi at 64 digits', () => {
    expect(big.isBigNumber(PI)).toBe(true);
    expect(PI.toString().startsWith('3.14159265358979323846264338327950288419716939937510')).toBe(
      true,
    );
  });

  it.each([
    ['tan', -3.767544822767373e-8],
    ['csc', 1.807310292497282e-8],
  ] as const)('%s(%s) in degrees is within 1e-15 relative of the truth', (fn, x) => {
    expect(relativeError(deg(fn, x), truth(fn, x)).lte(1e-15)).toBe(true);
  });

  it.each(['sin', 'cos'] as const)('%s is within 4 ulp at 90k + d over the P1 grid', (fn) => {
    const misses = GRID.filter(([, , x]) => {
      const want = truth(fn, x);
      return exact(deg(fn, x)).minus(want).abs().gt(ulp(want).times(4));
    }).map(([k, d]) => `k=${k} d=${d}`);
    expect(misses).toEqual([]);
  });

  it.each(['tan', 'sec', 'csc', 'cot'] as const)(
    '%s is within 1e-15 relative at 90k + d over the P1 grid',
    (fn) => {
      const misses = GRID.filter(([, , x]) => {
        const got = deg(fn, x);
        return !Number.isFinite(got) || relativeError(got, truth(fn, x)).gt(1e-15);
      }).map(([k, d]) => `k=${k} d=${d}`);
      expect(misses).toEqual([]);
    },
  );

  it.each(K)('keeps the exact quadrant values at 90 * %d', (k) => {
    const x = 90 * k;
    const quadrant = ((k % 4) + 4) % 4;
    const s = [0, 1, 0, -1][quadrant] ?? Number.NaN;
    const c = [1, 0, -1, 0][quadrant] ?? Number.NaN;
    expect(deg('sin', x)).toBe(s);
    expect(deg('cos', x)).toBe(c);
    expect(deg('tan', x)).toBe(s / c);
    expect(deg('sec', x)).toBe(1 / c);
    expect(deg('csc', x)).toBe(1 / s);
    expect(deg('cot', x)).toBe(c / s);
  });

  it('keeps the signs of the pole values and of the zero tangent', () => {
    expect(deg('tan', 90)).toBe(Number.POSITIVE_INFINITY);
    expect(deg('tan', -90)).toBe(Number.NEGATIVE_INFINITY);
    expect(deg('tan', 270)).toBe(Number.NEGATIVE_INFINITY);
    expect(deg('tan', 180)).toBe(-0);
    expect(deg('sin', -0)).toBe(0);
    expect(deg('sin', -180)).toBe(0);
  });

  // An exact quadrant zero is +0 whatever the sign of the angle (sin(-180) is 0, as before), so
  // the odd symmetry is compared after mapping every zero result to +0 (the -0 that Math.sin
  // gives for a tiny negative angle included); every non-zero result is compared bit for bit.
  const plusZero = (v: number) => (v === 0 ? 0 : v);

  it('sin is odd and cos is even for every finite angle', async () => {
    await fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (x) => {
        expect(plusZero(deg('sin', -x))).toBe(plusZero(-deg('sin', x)));
        expect(deg('cos', -x)).toBe(deg('cos', x));
      }),
      { numRuns: 500 },
    );
  });

  it('reduces large angles exactly: fn(x) is fn(x % 360)', async () => {
    await fc.assert(
      fc.property(fc.double({ min: 1e15, max: 1e300, noNaN: true }), fc.boolean(), (a, neg) => {
        const x = neg ? -a : a;
        for (const fn of TRIG) expect(deg(fn, x)).toBe(deg(fn, x % 360));
      }),
      { numRuns: 300 },
    );
    // 1e300 is a multiple of 360 (1e300 % 360 is 0), so its sine is exactly 0.
    expect(deg('sin', 1e300)).toBe(0);
    expect(1.2345e300 % 360).toBe(352);
    expect(relativeError(deg('sin', 1.2345e300), truth('sin', 352)).lte(8.9e-16)).toBe(true);
    expect(relativeError(deg('cos', 1e15), truth('cos', 1e15 % 360)).lte(8.9e-16)).toBe(true);
  });

  it.each([Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN])(
    'gives NaN for every function at %s',
    (x) => {
      for (const fn of TRIG) expect(deg(fn, x)).toBeNaN();
    },
  );

  it('passes the graph check of its own tan(x) on [-1e-6, 1e-6]', () => {
    const r = verifyGraphSamples('tan(x)', 'x', [-1e-6, 1e-6], (x) => deg('tan', x), {
      now: () => 0,
      angleUnit: 'deg',
    });
    expect(r.checks).toHaveLength(1);
    expect(r.checks[0]).toMatchObject({ checkId: 'graph.samples', status: 'pass' });
    expect(r.verdict).toBe('checked');
  });
});
