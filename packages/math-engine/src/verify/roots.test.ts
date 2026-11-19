import { describe, expect, it, vi } from 'vitest';
import type { ExpressionNode } from '../parser/ast';
import * as parser from '../parser/parser';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import { solve } from '../solver/solve';
import { ProblemType, solveWithSteps } from '../symbolic/step-solver';
import { witnessReproduces } from './fixtures/receipts';
import { sturmSequence } from './poly';
import { cmp, rat } from './rational';
import {
  certifiedDecimal,
  claimKindLabel,
  findUnclaimedRoot,
  MAX_BISECTION_INTERVALS,
  MAX_CLAIMS,
  MAX_SCAN_MINIMA,
  type RootsClaim,
  rootsClaimFromSolveResult,
  scanMinima,
  verifyRoots,
} from './roots';
import type { CheckId, CheckOutcome, Receipt } from './types';

const OPTS = { now: () => 0 } as const;
const set = (
  values: ReadonlyArray<number | { real: number; imag: number }>,
  complete: boolean,
): RootsClaim => ({
  kind: 'set',
  roots: values.map((value) => ({ value })),
  complete,
});
const check = (r: Receipt, id: CheckId): CheckOutcome | undefined =>
  r.checks.find((c) => c.checkId === id);
const status = (r: Receipt, id: CheckId) => check(r, id)?.status;
const reason = (r: Receipt, id: CheckId) => {
  const c = check(r, id);
  return c?.status === 'skipped' ? c.reason : undefined;
};
const witness = (r: Receipt, id: CheckId) => {
  const c = check(r, id);
  return c?.status === 'fail' ? c.witness : undefined;
};

describe('rootsClaimFromSolveResult (the claim is what solve() states)', () => {
  it('copies the live solve() result kind, roots and complete flag as plain data', () => {
    // A test file may import the solver (the import fence of Task 12 scans non-test files only).
    expect(rootsClaimFromSolveResult(solve('x - x', 'x'))).toStrictEqual({ kind: 'allReals' });
    expect(rootsClaimFromSolveResult(solve('x - x + 3', 'x'))).toStrictEqual({ kind: 'none' });
    expect(rootsClaimFromSolveResult(solve('e^x = -1', 'x'))).toStrictEqual({
      kind: 'set',
      roots: [],
      complete: false,
    });
    expect(rootsClaimFromSolveResult(solve('x^2 + 1 = 0', 'x'))).toStrictEqual({
      kind: 'set',
      roots: [
        { value: { real: 0, imag: 1 }, multiplicity: 1 },
        { value: { real: 0, imag: -1 }, multiplicity: 1 },
      ],
      complete: true,
    });
    expect(
      rootsClaimFromSolveResult({ kind: 'set', roots: [{ value: 2 }], complete: false }),
    ).toStrictEqual({
      kind: 'set',
      roots: [{ value: 2 }],
      complete: false,
    });
  });

  it('labels each claim kind (P15)', () => {
    expect(claimKindLabel(set([0, 1], true))).toBe('complete');
    expect(claimKindLabel(set([{ real: 0, imag: 1 }], true))).toBe('completeComplex');
    expect(claimKindLabel(set([{ real: 2, imag: 0 }], true))).toBe('complete');
    expect(claimKindLabel(set([0], false))).toBe('some');
    expect(claimKindLabel({ kind: 'allReals' })).toBe('allReals');
    expect(claimKindLabel({ kind: 'none' })).toBe('none');
  });
});

describe('verifyRoots: the receipt envelope', () => {
  it('reads the input back, states the claim and seeds from it', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(r.v).toBe(1);
    expect(r.operation).toBe('solve');
    expect(r.input).toEqual({ equation: 'x^3 - 3x^2 + 2x = 0', variable: 'x' });
    expect(r.readAs).toBe('x^3 - 3*x^2 + 2*x = 0');
    expect(r.claim).toBe('every real x');
    expect(r.seed).toBe('solve|x^3 - 3*x^2 + 2*x - 0|every real x');
    expect(r.elapsedMs).toBe(0);
  });

  it('writes the claim text per kind', () => {
    expect(verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', set([0, 1, 2], true), OPTS).claim).toBe(
      'x = 0, 1, 2 (all real solutions)',
    );
    expect(
      verifyRoots(
        'x^2 + 1 = 0',
        'x',
        set(
          [
            { real: 0, imag: 1 },
            { real: 0, imag: -1 },
          ],
          true,
        ),
        OPTS,
      ).claim,
    ).toBe('x = 1i, -1i (all solutions, complex included)');
    expect(verifyRoots('sin(x) = 0', 'x', set([0], false), OPTS).claim).toBe(
      'x = 0 (solutions found)',
    );
    expect(verifyRoots('e^x = -1', 'x', set([], false), OPTS).claim).toBe(
      'x: none found (solutions found)',
    );
    expect(verifyRoots('x^2 + 1 = 0', 'x', { kind: 'none' }, OPTS).claim).toBe('no real solution');
  });

  it('records the assumptions in ASSUMPTION_IDS order', () => {
    const tan = verifyRoots('tan(x) = 0', 'x', set([-Math.PI / 2, Math.PI / 2], false), OPTS);
    expect(tan.assumptions.map((a) => a.id)).toEqual([
      'angle.radians',
      'domain.real',
      'precision.float64',
      'claim.some',
    ]);
    const cubic = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(cubic.assumptions.map((a) => a.id)).toEqual(['domain.real', 'precision.float64']);
    const log = verifyRoots('log(x) = 0', 'x', set([1], false), OPTS);
    expect(log.assumptions.map((a) => a.id)).toContain('log.natural');
  });

  it('records precision.float64 only when a float computation took part (review DT-19)', () => {
    const i = { real: 0, imag: 1 };
    const minusI = { real: 0, imag: -1 };
    // Decided by the exact root disk alone: no float check decided anything.
    const exact = verifyRoots('x^2 + 1 = 0', 'x', set([i, minusI], true), OPTS);
    expect(exact.verdict).toBe('checked');
    expect(exact.assumptions.map((a) => a.id)).toEqual(['domain.real']);
    // One real claim is evaluated in floats.
    const real = verifyRoots('x^2 - 4 = 0', 'x', set([2, -2], true), OPTS);
    expect(real.assumptions.map((a) => a.id)).toContain('precision.float64');
    // A non-real claim the float pre-filter refuses is a float decision.
    const refused = verifyRoots('x^2 + 1 = 0', 'x', set([{ real: 0, imag: 1.5 }], false), OPTS);
    expect(refused.assumptions.map((a) => a.id)).toContain('precision.float64');
  });
});

describe('verifyRoots: the 3.6.1 rows decided by steps 1 to 4', () => {
  it('refutes the pre-fix cubic allReals output by identicallyZero at x = -1 (me-core-01)', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.identicallyZero')).toEqual({
      kind: 'point',
      at: { x: -1 },
      expected: '0',
      actual: '-6',
    });
    expect(check(r, 'roots.identicallyZero')?.params).toEqual({ x: '-1', actual: '-6' });
    expect(status(r, 'roots.allRealsProbe')).toBe('fail');
    expect(r.obligations).toEqual([
      { id: 'roots.wellFormed', verdict: 'proved' },
      { id: 'roots.identity', verdict: 'refuted' },
    ]);
  });

  it('refutes ln(x) = 0 claimed [NaN] by roots.finite (me-core-02)', () => {
    const r = verifyRoots('ln(x) = 0', 'x', set([Number.NaN], false), OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.finite')).toEqual({
      kind: 'value',
      expected: 'a finite number',
      actual: 'NaN',
    });
    expect(check(r, 'roots.finite')?.params).toEqual({ count: 1, value: 'NaN' });
    expect(reason(r, 'roots.substitute')).toBe('inconclusive');
  });

  it('refutes tan(x) = 0 claimed +-pi/2 by substitute step (iv) (workers-08, 2.1 row 4)', () => {
    const r = verifyRoots('tan(x) = 0', 'x', set([-Math.PI / 2, Math.PI / 2], false), OPTS);
    expect(r.verdict).toBe('refuted');
    const w = witness(r, 'roots.substitute');
    expect(w?.kind).toBe('point');
    if (w?.kind === 'point') {
      expect(w.at).toEqual({ x: -Math.PI / 2 });
      expect(w.expected).toBe('0');
      expect(Math.abs(Number(w.actual))).toBeGreaterThan(1e16);
    }
    expect(check(r, 'roots.substitute')?.params['x']).toBe(String(-Math.PI / 2));
  });

  it('proves 2x - 2x = 0 claimed allReals by identicallyZero', () => {
    const r = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('proved');
    expect(status(r, 'roots.identicallyZero')).toBe('pass');
    // Controller ruling 81: at 10^15 the enclosure of 2x - 2x is about ±0.5, beyond the absolute
    // tolerance 1e-9, so the probe is no evidence; the exact step proves the claim.
    expect(reason(r, 'roots.allRealsProbe')).toBe('inconclusive');
    // Revision ruling 37: the range line also names the far abscissae.
    expect(check(r, 'roots.allRealsProbe')?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: '±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15',
    });
  });

  it('refutes sqrt(x)^2 = x claimed allReals by the structural probe route (2.1 row 7)', () => {
    const r = verifyRoots('sqrt(x)^2 = x', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('refuted');
    expect(reason(r, 'roots.identicallyZero')).toBe('unsupported');
    const w = witness(r, 'roots.allRealsProbe');
    expect(w?.kind).toBe('point');
    if (w?.kind === 'point') {
      expect(w.actual).toBe('undefined');
      expect(w.at['x']).toBeLessThan(0);
    }
  });

  it('never refutes sin((x + 10^11) - 10^11) = sin(x) claimed allReals (2.1 row 40)', () => {
    const r = verifyRoots('sin((x + 10^11) - 10^11) = sin(x)', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.identicallyZero')).toBe('unsupported');
    expect(reason(r, 'roots.allRealsProbe')).toBe('inconclusive');
  });

  it('checks sin(x) = 0 claimed {0} as some', () => {
    const r = verifyRoots('sin(x) = 0', 'x', set([0], false), OPTS);
    expect(r.verdict).toBe('checked');
    expect(status(r, 'roots.substitute')).toBe('pass');
    expect(r.obligations.map((o) => o.id)).toEqual(['roots.wellFormed', 'roots.members']);
  });

  it('leaves e^x = -1 with an empty some set unverified', () => {
    const r = verifyRoots('e^x = -1', 'x', set([], false), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.substitute')).toBe('unsupported');
  });
});

describe('verifyRoots: Review Focus inputs', () => {
  it('a parse error returns one skipped check and never throws (Review Focus 3)', () => {
    const r = verifyRoots('x^^2 = 1', 'x', set([1, -1], true), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(r.readAs).toBe('x^^2 = 1');
    expect(r.checks).toEqual([
      {
        checkId: 'roots.finite',
        obligations: ['roots.wellFormed'],
        strength: 'exact',
        params: { count: 2 },
        status: 'skipped',
        reason: 'unsupported',
      },
    ]);
    expect(r.assumptions.map((a) => a.id)).toEqual(['domain.real']);
    // Ruling 37 (M7, M9): a variable that is not a plain symbol, and empty input, read as a parse error.
    for (const [equation, variable] of [
      ['x^2 = 1', '\\theta'],
      ['x^2 = 1', '{x}'],
      ['', 'x'],
      ['   ', 'x'],
    ] as const) {
      const bad = verifyRoots(equation, variable, set([1, -1], true), OPTS);
      expect([equation, variable, bad.verdict, bad.readAs]).toEqual([
        equation,
        variable,
        'unverified',
        equation,
      ]);
      expect(bad.checks.map((c) => [c.checkId, c.status === 'skipped' && c.reason])).toEqual([
        ['roots.finite', 'unsupported'],
      ]);
    }
  });

  it('a second free variable skips everything but roots.finite (Review Focus 1)', () => {
    const r = verifyRoots('x + a = 0', 'x', set([0], true), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(status(r, 'roots.finite')).toBe('pass');
    for (const c of r.checks.filter((c) => c.checkId !== 'roots.finite')) {
      expect(c.status === 'skipped' && c.reason).toBe('unsupported');
    }
  });

  it('accepts a plain expression as "= 0"', () => {
    const r = verifyRoots('x^2 - 4', 'x', set([2, -2], false), OPTS);
    expect(r.readAs).toBe('x^2 - 4 = 0');
    expect(status(r, 'roots.substitute')).toBe('pass');
    expect(r.obligations.map((o) => o.id)).toEqual(['roots.wellFormed', 'roots.members']);
  });
});

describe('verifyRoots: revision rulings 30 to 32', () => {
  it('never checks exp(-x) = 0 claimed {30, 1000}: no floor, no underflow (ruling 30, 2.1 row 42)', () => {
    // At 30, abs(F) = T = 9.4e-14 > 1e-9*T; at 1000, F = 0 only because exp(-1000) underflowed.
    const r = verifyRoots('exp(-x) = 0', 'x', set([30, 1000], false), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.substitute')).toBe('inconclusive');
  });

  it('never checks exp(-x-30) = 0 claimed allReals: a far probe refutes it (ruling 30, step 3, 2.1 row 42, controller ruling 79)', () => {
    const r = verifyRoots('exp(-x-30) = 0', 'x', { kind: 'allReals' }, OPTS);
    // Controller ruling 79: at -100, F = exp(70) is certified non-zero though above 1e12.
    expect(r.verdict).toBe('refuted');
    expect(reason(r, 'roots.identicallyZero')).toBe('unsupported');
    expect(status(r, 'roots.allRealsProbe')).toBe('fail');
  });

  it('passes rule (ii) on no zero reached by underflow, and decides a non-real claim exactly (rulings 30, 32, controller ruling 22, revision ruling 38)', () => {
    const real = verifyRoots('exp(-1000*x^2) + 1 = 1', 'x', set([1], false), OPTS); // F = 0, T = 2
    expect(real.verdict).toBe('unverified');
    expect(reason(real, 'roots.substitute')).toBe('inconclusive');
    // Revision ruling 38: no float underflows in the exact disk. About 1e-200i the disk of G = x has
    // r = 1e-200, within 1e-9 * max(1, abs(z)), so the claim is a member (controller ruling 22 read
    // it unverified when the float Horner value and term sum underflowed to 0).
    const complex = verifyRoots('x^2 = 0', 'x', set([{ real: 0, imag: 1e-200 }], false), OPTS);
    expect(complex.verdict).toBe('checked');
    expect(status(complex, 'roots.substitute')).toBe('pass');
    // Ruling 32 named these for overflowing float evaluations (`x^2 + 1` at 1e200 + 1e200i, and the
    // coefficient 2^1100 of `(2^55)^20*x^2 + (2^55)^20`); revision ruling 38 reads them exactly, and
    // each disk is far wider than 1e-9 * max(1, abs(z)) (r about 1.4e200 and 1.6), so neither passes.
    for (const [equation, z] of [
      ['x^2 + 1 = 0', { real: 1e200, imag: 1e200 }],
      ['(2^55)^20*x^2 + (2^55)^20 = 0', { real: 1, imag: 1 }],
    ] as const) {
      const overflow = verifyRoots(equation, 'x', set([z], false), OPTS);
      expect([equation, overflow.verdict]).toEqual([equation, 'unverified']);
      expect(reason(overflow, 'roots.substitute')).toBe('inconclusive');
    }
    // Ruling 37 (M4): a term sum that overflows to Infinity is no pass tolerance (F = 5 at 1). F is
    // exactly the constant 5, so Task 10's exact isolation finds no root near 1 and refutes.
    const sumOverflow = verifyRoots('1.7e308*x - 1.7e308*x + 5 = 0', 'x', set([1], false), OPTS);
    expect(reason(sumOverflow, 'roots.substitute')).toBe('inconclusive');
    expect(sumOverflow.verdict).toBe('refuted');
    expect(status(sumOverflow, 'roots.exactIsolation')).toBe('fail');
  });

  it('never refutes where only the float divisor is 0, and still refutes a proved pole (ruling 31, 2.1 row 43)', () => {
    for (const [equation, at] of [
      ['1/((x + 10^-17) - x) = 0', 1],
      ['1/(sqrt(x^2+1) - 1) = 0', 1e-9],
      ['1/ln(1 + exp(-1/x^2)) = 0', 0.1],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, r.verdict, reason(r, 'roots.substitute')]).toEqual([
        equation,
        'unverified',
        'inconclusive',
      ]);
    }
    const pole = verifyRoots('1/(x-1) = 0', 'x', set([1], false), OPTS);
    expect(pole.verdict).toBe('refuted');
    expect(witness(pole, 'roots.substitute')).toEqual({
      kind: 'point',
      at: { x: 1 },
      expected: '0',
      actual: 'undefined',
    });
  });

  it('skips an F over 1024 nodes as too-large at entry and reads a polynomial size cap as too-large (ruling 32)', () => {
    const sum = (n: number): string => Array.from({ length: n }, () => 'x').join(' + ');
    const big = verifyRoots(`${sum(512)} = 0`, 'x', set([0], false), OPTS); // F has 1025 nodes
    expect(big.verdict).toBe('unverified');
    expect(big.readAs).toBe(`${sum(512)} = 0`);
    expect(big.checks.length).toBeGreaterThan(0);
    expect(big.checks.every((c) => c.status === 'skipped' && c.reason === 'too-large')).toBe(true);
    expect(check(big, 'roots.finite')?.params).toEqual({ count: 1 });
    expect(status(verifyRoots(`${sum(511)} = 0`, 'x', set([0], false), OPTS), 'roots.finite')).toBe(
      'pass',
    ); // 1023 nodes
    const capped = verifyRoots('10^-22*x - 10^-22*x = 0', 'x', { kind: 'allReals' }, OPTS); // a 74-bit denominator
    expect(reason(capped, 'roots.identicallyZero')).toBe('too-large');
  });

  it('skips every check as unsupported when the tolerance is not a finite positive number at most 1e-6, or the domain is not a finite window (rulings 32, 37)', () => {
    for (const tolerance of [Number.NaN, 0, -1e-9, Number.POSITIVE_INFINITY, 1e-5]) {
      const r = verifyRoots('x^2 = 1', 'x', set([1, -1], true), { ...OPTS, tolerance });
      expect(r.verdict).toBe('unverified');
      expect(r.checks.every((c) => c.status === 'skipped' && c.reason === 'unsupported')).toBe(
        true,
      );
      expect(check(r, 'roots.finite')?.params).toEqual({ count: 2 });
    }
    const loose = verifyRoots('x^2 = 1', 'x', set([1, -1], true), { ...OPTS, tolerance: 1e-6 });
    expect(status(loose, 'roots.substitute')).toBe('pass');
    // Ruling 37 (M5): a given tolerance is shown on the checks it governs.
    expect(check(loose, 'roots.substitute')?.params).toEqual({ count: 2, tolerance: '0.000001' });
    const probe = verifyRoots(
      '2x - 2x = 0',
      'x',
      { kind: 'allReals' },
      { ...OPTS, tolerance: 1e-6 },
    );
    expect(check(probe, 'roots.allRealsProbe')?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: '±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15',
      tolerance: '0.000001',
    });
    // Ruling 37 (M6): the complex pass uses the given tolerance (revision ruling 38: the disk about
    // 1e-7 + i has r = 2e-7, outside 1e-9 and inside 1e-6).
    const near = set([{ real: 1e-7, imag: 1 }], false);
    expect(reason(verifyRoots('x^2 + 1 = 0', 'x', near, OPTS), 'roots.substitute')).toBe(
      'inconclusive',
    );
    expect(
      status(
        verifyRoots('x^2 + 1 = 0', 'x', near, { ...OPTS, tolerance: 1e-6 }),
        'roots.substitute',
      ),
    ).toBe('pass');
    // Ruling 37 (M8): the probe window must be finite with lo < hi and a finite width.
    for (const domain of [
      [-1.7e308, 1.7e308],
      [1, 0],
      [Number.NaN, 1],
      [0, Number.POSITIVE_INFINITY],
    ] as const) {
      const r = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, { ...OPTS, domain });
      expect([domain, r.verdict]).toEqual([domain, 'unverified']);
      expect(r.checks.every((c) => c.status === 'skipped' && c.reason === 'unsupported')).toBe(
        true,
      );
    }
  });
});

describe('verifyRoots: the % discontinuity guard (review q-code F8)', () => {
  it('refuses the continuity certificate of a sign change when F has a %', () => {
    // x % 1 jumps at every integer and the interval of the cell stays finite, so only the `%`
    // guard of hasDiscontinuity keeps the certified sign change at 0.5 from reading Checked
    // (without the guard this claim passes roots.substitute).
    const r = verifyRoots('x % 1 - 0.5 = 0', 'x', set([0.5], false), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.substitute')).toBe('inconclusive');
  });
});

describe('verifyRoots: rulings 34 to 36', () => {
  it('never checks a sign change across a jump or a pole: rule (iii) needs a continuity certificate (ruling 34)', () => {
    const justAbove1 = 1.0000000000000002;
    for (const [equation, at] of [
      ['floor(x) - 0.5 = 0', 1],
      ['round(x) - 0.5 = 0', 0.5],
      ['ceil(x) - 0.5 = 0', 0],
      ['abs(x-1)/(x-1) = 0', justAbove1],
      ['(x-1)/abs(x-1) = 0', justAbove1],
      ['sqrt((x-1)^2)/(x-1) + (x-1) = 0', justAbove1],
      ['atan(1/(x-1)) + 2*(x-1) = 0', justAbove1],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
    }
    // The quotients by x - 1 are about +-1 at 1 + 2^-52 and at r + h alike, so abs(F(r)) is not the
    // peak of the cell and rule (iv) leaves them undecided: never checked (controller ruling 41).
    for (const equation of [
      'abs(x-1)/(x-1) = 0',
      '(x-1)/abs(x-1) = 0',
      'sqrt((x-1)^2)/(x-1) + (x-1) = 0',
    ]) {
      const r = verifyRoots(equation, 'x', set([justAbove1], false), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
    }
    // A simple root of a continuous F still passes by (iii): F = T = 1.2e-16 at the float pi.
    expect(
      status(verifyRoots('sin(x) = 0', 'x', set([Math.PI], false), OPTS), 'roots.substitute'),
    ).toBe('pass');
  });

  it('never checks a residual whose point enclosure exceeds the pass tolerance (ruling 35)', () => {
    for (const [equation, claim] of [
      ['2*(x + 10^20 - 10^20) = 0', set([5000], false)],
      ['sin(x + 10^20 - 10^20) = 0', set([3], false)],
      ['sin(x + 10^20 - 10^20) = 0', { kind: 'allReals' }],
      ['exp(x + 10^20 - 10^20) = 1', { kind: 'allReals' }],
    ] as const) {
      const r = verifyRoots(equation, 'x', claim, OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
      expect([equation, r.verdict]).not.toEqual([equation, 'proved']);
    }
    // Ruling 29 revised: F = T = 0 in float at 1e-17 but the enclosure is wider, so (ii) no longer
    // passes; the true root 0 lies within h and F is continuous there, so (iii) passes instead.
    expect(
      status(verifyRoots('ln(1 + x) = 0', 'x', set([1e-17], false), OPTS), 'roots.substitute'),
    ).toBe('pass');
    // Controller ruling 38: an exact zero keeps its pass (the enclosure gets a 2^-1022 slack); an
    // approximate double root at a float near a non-dyadic root stays undecided by substitution.
    // Task 10: a polynomial claim is also isolated exactly, so the polynomial rows are proved.
    for (const [equation, at, verdict] of [
      ['x^2 = 0', 0, 'proved'],
      ['(x-1)^2 = 0', 1, 'proved'],
      ['abs(x-1) = 0', 1, 'checked'],
      ['acos(x) = 0', 1, 'checked'],
      ['x - sin(x) = 0', 0, 'checked'],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, status(r, 'roots.substitute'), r.verdict]).toEqual([
        equation,
        'pass',
        verdict,
      ]);
    }
    const nearDouble = verifyRoots('(x-0.1)^2 = 0', 'x', set([0.1], false), OPTS);
    expect(reason(nearDouble, 'roots.substitute')).toBe('inconclusive');
    // The bracket (0.1 - 1e-9, 0.1 + 1e-9] holds exactly one root, 1/10: exact isolation proves it.
    expect(nearDouble.verdict).toBe('proved');
  });

  it('refutes by rule (iv) only when no root is within h, or the cell is unbounded with F finite at both ends and peaking at the claim (rulings 36, 39, 41)', () => {
    // Controller ruling 39: a claim within h of a root at a domain edge is never refuted (the cell's
    // enclosure is unbounded, but F is undefined at one end).
    for (const [equation, at] of [
      ['sqrt(x - 1) = 0', 1 + 1e-11],
      ['sqrt(2 - x) = 0', 2 - 1e-11],
      ['sqrt(x^2 - 2) = 0', Math.SQRT2 + 1e-12],
      ['sqrt(x)*1e6 = 0', 1e-20],
      ['x^(1/4) = 0', 1e-16],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'refuted']);
    }
    // Controller ruling 41: interval dependency alone makes these cells unbounded (the denominator
    // (x - c)^2 + eps never vanishes) and a root lies 1e-6 or 1e-5 away; F does not peak at the
    // claim, so (iv) does not refute. The float nearest pi/2 (2.1 row 4) peaks and stays refuted.
    for (const [equation, at] of [
      ['(x - 10000.000001)/(x^2 - 20000*x + 100000000.001) = 0', 10000],
      ['(x - 100000.00001)/(x^2 - 200000*x + 10000000000.01) = 0', 100000],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'refuted']);
    }
    expect(verifyRoots('tan(x) = 0', 'x', set([Math.PI / 2], false), OPTS).verdict).toBe('refuted');
    // The solver's root of sin(10^10*x) = 0, 3.1e-13 from a true root: never refuted.
    const near = verifyRoots('sin(10^10*x) = 0', 'x', set([-9.499999999227446], false), OPTS);
    expect(near.verdict).not.toBe('refuted');
    expect(reason(near, 'roots.substitute')).toBe('inconclusive');
    // 1.41422 is 6e-6 from sqrt(2), far beyond h: rule (iv) still fails it. Task 10's exact isolation
    // passes it at j = 4 on the same obligation, so combineVerdict rule 1a re-emits that numeric fail
    // as skipped `unstable` and the receipt is unverified (plan contract 9, the P6 example).
    const far = verifyRoots('x^2 = 2', 'x', set([1.41422], false), OPTS);
    expect(reason(far, 'roots.substitute')).toBe('unstable');
    expect(status(far, 'roots.exactIsolation')).toBe('pass');
    expect(far.verdict).toBe('unverified');
  });

  it('certifies continuity in one pass per cell: 40 claims on a 1003-node F read at most 1,800,000 node operand lists (ruling 40)', () => {
    // A work count, not a clock: the parsed relation is replaced by a copy whose every operand list
    // (`args`) is a counting getter, so every read of an operand list below F's root by any walk of
    // the call counts once (a walk reads a node's list one to three times per visit). 334 sin(x)
    // terms give F 1003 nodes; each claim k*pi passes by rule (iii), which certifies the cell. One
    // pass per cell reads 449,001 lists; the bound is 4 times that, rounded up. A walk that
    // re-evaluates every node's subtree per cell (O(n^2)) reads 7,189,001.
    let reads = 0;
    const counted = <T extends ExpressionNode>(node: T): T => {
      const copy = { ...node };
      const args = node.args?.map(counted);
      if (args !== undefined) {
        Object.defineProperty(copy, 'args', {
          enumerable: true,
          get: () => {
            reads += 1;
            return args;
          },
        });
      }
      return copy;
    };
    const parseRelationSystem = parser.parseRelationSystem;
    using _spy = vi
      .spyOn(parser, 'parseRelationSystem')
      .mockImplementation((text) => parseRelationSystem(text).map(counted));
    const equation = `${Array.from({ length: 334 }, () => 'sin(x)').join(' + ')} = 0`;
    const claims = set(
      Array.from({ length: 40 }, (_, k) => (k + 1) * Math.PI),
      false,
    );
    const r = verifyRoots(equation, 'x', claims, OPTS); // now() is 0: the budget never cuts the check
    expect(status(r, 'roots.substitute')).toBe('pass');
    expect(reads).toBeGreaterThan(0); // the counted copy is the F the call walks
    expect(reads).toBeLessThanOrEqual(1_800_000);
  });
});

describe('verifyRoots: the 3.6.1 rows decided by steps 5 to 7', () => {
  it('proves the cubic {0, 1, 2} complete by exact isolation and the Sturm count', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', set([0, 1, 2], true), OPTS);
    expect(r.verdict).toBe('proved');
    expect(status(r, 'roots.exactIsolation')).toBe('pass');
    expect(check(r, 'roots.sturmCount')?.params).toEqual({ roots: 3, claims: 3 });
    expect(r.certifiedRoots?.map((c) => c.decimal)).toEqual([
      '0.00000000',
      '1.0000000',
      '2.00000000',
    ]);
  });

  it('refutes (x-2)(x-3) = 0 claimed {2} complete with a bracket around 3', () => {
    const r = verifyRoots('(x-2)(x-3) = 0', 'x', set([2], true), OPTS);
    expect(r.verdict).toBe('refuted');
    const w = witness(r, 'roots.sturmCount');
    expect(w?.kind).toBe('bracket');
    if (w?.kind === 'bracket') {
      expect(w.variable).toBe('x');
      expect(w.lo < 3 && 3 <= w.hi).toBe(true);
      expect(w.hi - w.lo).toBeLessThanOrEqual(2e-6);
    }
    // exactIsolation passed for the claim 2, but the receipt is not proved, so no decimal (3.6.1).
    expect(r.certifiedRoots?.[0]?.decimal).toBeNull();
  });

  it('proves x^2 = 2 claimed +-sqrt(2) complete', () => {
    const r = verifyRoots('x^2 = 2', 'x', set([-Math.SQRT2, Math.SQRT2], true), OPTS);
    expect(r.verdict).toBe('proved');
    expect(check(r, 'roots.sturmCount')?.params).toEqual({ roots: 2, claims: 2 });
    expect(verifyRoots('x^2 - 4', 'x', set([2, -2], false), OPTS).verdict).toBe('proved');
  });

  it("proves today's closed-form output for (x - 1)^2(x - 2) with certified multiplicities", () => {
    // solve('x^3 - 4x^2 + 5x - 2 = 0', 'x') on the 2026-11-17 tree (closed form since fix wave C).
    const claim: RootsClaim = {
      kind: 'set',
      roots: [
        { value: 1, multiplicity: 2 },
        { value: 2, multiplicity: 1 },
      ],
      complete: true,
    };
    const r = verifyRoots('x^3 - 4x^2 + 5x - 2 = 0', 'x', claim, OPTS);
    expect(r.verdict).toBe('proved');
    expect(r.certifiedRoots).toEqual([
      { value: 1, decimal: '1.0000000', multiplicity: 2 },
      { value: 2, decimal: '2.00000000', multiplicity: 1 },
    ]);
  });

  it('proves the pre-fix solver double roots and shows 1.000000 (2.1 rows 1 and 2)', () => {
    // The 2026-11-16 multi-start outputs, kept as direct claims (spec 3.6.1 rows); today's solve()
    // returns the exact 1 with multiplicity 2 for both equations.
    const a = verifyRoots('x^3 - 4x^2 + 5x - 2 = 0', 'x', set([1.000000001379327, 2], true), OPTS);
    expect(a.verdict).toBe('proved');
    expect(check(a, 'roots.exactIsolation')?.params['halfWidth']).toBe(
      String(10 ** 1 * 1e-9 * Math.max(1, Math.abs(1.000000001379327))),
    );
    expect(a.certifiedRoots?.[0]?.decimal).toBe('1.000000');
    const b = verifyRoots('x^3 - 3x + 2 = 0', 'x', set([-2, 1.0000000045317594], true), OPTS);
    expect(b.verdict).toBe('proved');
    expect(b.certifiedRoots?.[1]?.decimal).toBe('1.000000');
  });

  it('proves the triple root of (x + 5)^3(x + 6) and shows -5.00 (2.1 row 3)', () => {
    const eq = 'x^4 + 21x^3 + 165x^2 + 575x + 750 = 0';
    const spec = verifyRoots(eq, 'x', set([-4.999929508921385, -6], true), OPTS);
    expect(spec.verdict).toBe('proved');
    expect(spec.certifiedRoots?.[0]?.decimal).toBe('-5.00');
    // solve(eq, 'x') on the 2026-11-17 tree: these two values with complete: false (a quartic goes
    // to the multi-start search). An incomplete claim still gets each member proved.
    const tree = verifyRoots(eq, 'x', set([-5.999999999998961, -4.999929508921385], false), OPTS);
    expect(tree.verdict).toBe('proved');
    expect(tree.certifiedRoots?.[1]?.decimal).toBe('-5.00');
  });

  it("proves today's solve() output for the acceptance-2 equations (spec-delta 10)", () => {
    // Live, not a snapshot: a solver change that this verifier cannot prove fails here.
    for (const eq of [
      'x^3 - 4x^2 + 5x - 2 = 0',
      'x^3 - 3x + 2 = 0',
      'x^4 + 21x^3 + 165x^2 + 575x + 750 = 0',
    ]) {
      expect(verifyRoots(eq, 'x', rootsClaimFromSolveResult(solve(eq, 'x')), OPTS).verdict).toBe(
        'proved',
      );
    }
  });

  it('proves (x - 2.00052)^3 = 0 claimed {2.000496} and shows 2.00 (2.1 row 41)', () => {
    const r = verifyRoots('(x - 2.00052)^3 = 0', 'x', set([2.000496], true), OPTS);
    expect(r.verdict).toBe('proved');
    expect(r.certifiedRoots?.[0]?.decimal).toBe('2.00');
    // Ruling 30: abs(F) = T = 1.4e-14 misses the pass tolerance 1e-9*T, so exact isolation alone decides.
    expect(reason(r, 'roots.substitute')).toBe('inconclusive');
  });

  it('brackets a claim with the half-open (r - h, r + h]: a root at r - h is outside, at r + h inside (review F3)', () => {
    // x^3 = 0 has its root at 0, exactly r - h5 for the claim 0.0001 (h5 = 1e-4) and exactly
    // r + h5 for -0.0001. The interval is (lo, hi], so the first claim isolates no root and is
    // refuted, while the second is proved with a certified multiplicity of 3.
    const right = verifyRoots(
      'x^3 = 0',
      'x',
      { kind: 'set', roots: [{ value: 0.0001, multiplicity: 3 }], complete: true },
      OPTS,
    );
    expect(right.verdict).toBe('refuted');
    expect(status(right, 'roots.exactIsolation')).toBe('fail');
    expect(right.certifiedRoots?.[0]?.decimal).toBeNull();

    const left = verifyRoots(
      'x^3 = 0',
      'x',
      { kind: 'set', roots: [{ value: -0.0001, multiplicity: 3 }], complete: true },
      OPTS,
    );
    expect(left.verdict).toBe('proved');
    expect(status(left, 'roots.exactIsolation')).toBe('pass');
    expect(left.certifiedRoots?.[0]).toEqual({ value: -0.0001, decimal: '0.000', multiplicity: 3 });
  });

  it('may show a certified decimal in e-notation for a large root (review F5)', () => {
    const r = verifyRoots('(x - 1000000000.5) = 0', 'x', set([1000000000.5], true), OPTS);
    expect(r.verdict).toBe('proved');
    expect(r.certifiedRoots?.[0]?.decimal).toBe('1.00000000e+9');
  });

  it('shows a multiplicity only when it is certified (2.1 row 8)', () => {
    const eq = 'x^3 - 4x^2 + 5x - 2 = 0';
    const withMultiplicity = (m: number): RootsClaim => ({
      kind: 'set',
      roots: [{ value: 1, multiplicity: m }, { value: 2 }],
      complete: true,
    });
    expect(
      verifyRoots(eq, 'x', withMultiplicity(2), OPTS).certifiedRoots?.map((c) => c.multiplicity),
    ).toEqual([2, null]);
    expect(
      verifyRoots(eq, 'x', withMultiplicity(1), OPTS).certifiedRoots?.[0]?.multiplicity,
    ).toBeNull();
    expect(
      verifyRoots(eq, 'x', withMultiplicity(3), OPTS).certifiedRoots?.[0]?.multiplicity,
    ).toBeNull();
  });

  it('checks x^2 + 1 = 0 claimed {i, -i} complete', () => {
    const r = verifyRoots(
      'x^2 + 1 = 0',
      'x',
      set(
        [
          { real: 0, imag: 1 },
          { real: 0, imag: -1 },
        ],
        true,
      ),
      OPTS,
    );
    expect(r.verdict).toBe('checked');
    expect(status(r, 'roots.substitute')).toBe('pass');
    expect(status(r, 'roots.sturmCount')).toBe('pass');
    expect(reason(r, 'roots.exactIsolation')).toBe('unsupported');
    expect(
      claimKindLabel(
        set(
          [
            { real: 0, imag: 1 },
            { real: 0, imag: -1 },
          ],
          true,
        ),
      ),
    ).toBe('completeComplex');
  });

  it('checks x^2 + 1e-10 = 0 with the solver complex pair and never refutes (2.1 row 6)', () => {
    const r = verifyRoots(
      'x^2 + 1e-10 = 0',
      'x',
      set(
        [
          { real: 0, imag: 1e-5 },
          { real: 0, imag: -1e-5 },
        ],
        true,
      ),
      OPTS,
    );
    expect(r.verdict).toBe('checked');
    expect(status(r, 'roots.sturmCount')).toBe('pass');
  });

  it('fails a complete complex claim that lists fewer values than D0', () => {
    const r = verifyRoots('x^2 + 1 = 0', 'x', set([{ real: 0, imag: 1 }], true), OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.sturmCount')).toEqual({ kind: 'value', expected: '2', actual: '1' });
  });

  it('never refutes 1/(x - 0.005) = 0 claimed none (2.1 row 5)', () => {
    const r = verifyRoots('1/(x - 0.005) = 0', 'x', { kind: 'none' }, OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.sturmCount')).toBe('unsupported');
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
    expect(r.assumptions.map((a) => a.id)).toContain('domain.window');
  });

  it('never refutes atan(1/(x-1)) + 2*(x-1) = 0 claimed none: a jump is no root (controller ruling 34)', () => {
    // F is bounded across its jump at 1 and has no real root; only a continuity certificate over the
    // cell (every node finite: 1/(x - 1) is not) keeps the sign change there from refuting.
    const r = verifyRoots('atan(1/(x-1)) + 2*(x-1) = 0', 'x', { kind: 'none' }, OPTS);
    expect(r.verdict).not.toBe('refuted');
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
  });

  it('proves none for x^2 + 1 = 0 and refutes none for x^2 - 1 = 0', () => {
    expect(verifyRoots('x^2 + 1 = 0', 'x', { kind: 'none' }, OPTS).verdict).toBe('proved');
    const r = verifyRoots('x^2 - 1 = 0', 'x', { kind: 'none' }, OPTS);
    expect(r.verdict).toBe('refuted');
    const w = witness(r, 'roots.sturmCount');
    expect(w?.kind === 'bracket' && w.lo < -1 && -1 <= w.hi).toBe(true);
  });

  it('refutes a root moved by 1e-3 through exactIsolation', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', set([0, 1.001, 2], true), OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.exactIsolation')?.kind).toBe('point');
    expect(check(r, 'roots.exactIsolation')?.params['x']).toBe('1.001');
  });
});

describe('verifyRoots: Review Focus inputs for steps 5 to 7', () => {
  it('a NaN beside good roots fails only roots.finite and leaves the rest undecided (Review Focus 2)', () => {
    const r = verifyRoots('x^2 = 1', 'x', set([1, Number.NaN, -1], true), OPTS);
    expect(r.verdict).toBe('refuted');
    expect(r.checks.filter((c) => c.status === 'fail').map((c) => c.checkId)).toEqual([
      'roots.finite',
    ]);
    expect(reason(r, 'roots.substitute')).toBe('inconclusive');
    expect(reason(r, 'roots.exactIsolation')).toBe('inconclusive');
    expect(reason(r, 'roots.sturmCount')).toBe('inconclusive');
  });

  it('the zero polynomial skips the exact kernels (Review Focus 5)', () => {
    const r = verifyRoots('x - x = 0', 'x', set([1], true), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.exactIsolation')).toBe('unsupported');
    expect(reason(r, 'roots.sturmCount')).toBe('unsupported');
    expect(check(r, 'roots.signScan')).toBeUndefined();
  });

  it('a non-polynomial complete claim runs the sign scan instead of the Sturm count', () => {
    const r = verifyRoots('sin(x) = 0', 'x', set([0], true), OPTS);
    expect(reason(r, 'roots.sturmCount')).toBe('unsupported');
    expect(status(r, 'roots.signScan')).toBe('fail');
    expect(witness(r, 'roots.signScan')?.kind).toBe('bracket');
  });

  it('a polynomial above degree 24 skips the exact kernels and the sign scan passes on the Cauchy window', () => {
    const r = verifyRoots('x^25 - 1 = 0', 'x', set([1], true), OPTS);
    expect(reason(r, 'roots.exactIsolation')).toBe('too-large');
    expect(reason(r, 'roots.sturmCount')).toBe('too-large');
    expect(status(r, 'roots.signScan')).toBe('pass');
    expect(r.assumptions.find((a) => a.id === 'domain.window')?.params).toEqual({
      lo: '-2',
      hi: '2',
    });
    expect(r.verdict).toBe('checked');
  });

  it('a zero exactly on a sign-scan grid point is never passed over (rule 2a)', () => {
    // Window [-2, 2], step 0.002: grid point 500 is exactly -1, where F = 0 and F changes sign.
    const r = verifyRoots('x^25 - x = 0', 'x', set([0, 1], true), OPTS);
    expect(status(r, 'roots.signScan')).not.toBe('pass');
    expect(r.verdict).not.toBe('checked');
  });
});

describe('certifiedDecimal (3.6.1 displayed digits)', () => {
  it('keeps the digits both ends agree on, else fixed point, else the bracket', () => {
    expect(certifiedDecimal(rat(99999999138n, 10n ** 11n), rat(100000001138n, 10n ** 11n))).toBe(
      '1.000000',
    );
    expect(certifiedDecimal(rat(-500043n, 100000n), rat(-499943n, 100000n))).toBe('-5.00');
    expect(certifiedDecimal(rat(200030n, 100000n), rat(200070n, 100000n))).toBe('2.00');
    expect(certifiedDecimal(rat(-1n, 10n ** 9n), rat(1n, 10n ** 9n))).toBe('0.00000000');
    expect(certifiedDecimal(rat(-1n), rat(1n))).toBe('[-1, 1]');
  });
});

describe('verifyRoots: Task 10 fix round 1 (controller rulings 45 to 49)', () => {
  it('passes a complete count only when the R real groups sit at R different roots (ruling 46)', () => {
    // Two claims h apart around one root and none at the other: R = N = 2, but one root is unclaimed.
    for (const [equation, roots] of [
      ['x^2 - 4x + 3 = 0', [1, 1.000000003]],
      ['x^2 - 201x + 10100 = 0', [100, 100.00002]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([...roots], true), OPTS);
      expect([equation, reason(r, 'roots.sturmCount')]).toEqual([equation, 'inconclusive']);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
      expect([equation, r.verdict]).not.toEqual([equation, 'proved']);
    }
    // A complex claim skips step 5, yet step 6 still isolates the real groups: x^3 + x {0, +-i}.
    const mixed = set([0, { real: 0, imag: 1 }, { real: 0, imag: -1 }], true);
    expect(status(verifyRoots('x^3 + x = 0', 'x', mixed, OPTS), 'roots.sturmCount')).toBe('pass');
  });

  it('passes a polynomial sign scan only when every sample is clean (ruling 47)', () => {
    // The double root 1.9 hides where abs(F) > 1e12: only 401 of 2001 samples are clean.
    const r = verifyRoots('10^12*(x-1.9)^2*(x^23 - 0.5^23) = 0', 'x', set([0.5], true), OPTS);
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
    expect(r.verdict).not.toBe('checked');
  });

  it('never bisects to a root that a step-5 bracket already isolates (ruling 48)', () => {
    // The claim -4.999929508921385 is 7e-5 from the triple root -5: its j = 5 bracket isolates it.
    const r = verifyRoots(
      '(x+5)^3*(x+6)*(x-1) = 0',
      'x',
      set([-4.999929508921385, -6], true),
      OPTS,
    );
    expect(status(r, 'roots.exactIsolation')).toBe('pass');
    expect(r.verdict).toBe('refuted');
    const w = witness(r, 'roots.sturmCount');
    expect(w?.kind === 'bracket' && w.lo < 1 && 1 <= w.hi).toBe(true);
    // Every root listed (1 and 1 + 1e-10 merge into one group within h): never refuted.
    const listed = verifyRoots(
      '(x+5)^3*(x-1)*(x-1-10^-10) = 0',
      'x',
      set([-4.999929508921385, 1, 1.0000000001], true),
      OPTS,
    );
    expect(listed.verdict).not.toBe('refuted');
    // A root 5e-5 beyond the only claim's bracket is still found: a claim whose bracket isolates its own
    // root never stands for a second one (controller ruling 69, refining ruling 60).
    expect(verifyRoots('(x-1)*(x-1.00005) = 0', 'x', set([1], true), OPTS).verdict).toBe('refuted');
    expect(verifyRoots('(x-1)*(x-1.0002) = 0', 'x', set([1], true), OPTS).verdict).toBe('refuted');
    // A merged claim of a bracketed group belongs to that group: it gets h, never the 1e-4 width.
    expect(
      verifyRoots('(x-1)*(x-1.00005) = 0', 'x', set([1, 1.0000000005], true), OPTS).verdict,
    ).toBe('refuted');
  });

  it('bounds the sign scan: rule 3 refines at most MAX_SCAN_MINIMA minima (ruling 49)', () => {
    // At most 2001 grid values plus 32 golden-section evaluations per minimum.
    expect(2001 + MAX_SCAN_MINIMA * 32).toBeLessThanOrEqual(4001);
    // A plateau of equal abs(F) bounded by larger values is one minimum; a run falling on one side is none.
    const values = [5, 3, 3, 3, 4, 2, 2, 1, 6];
    expect(
      scanMinima(
        values,
        values.map(() => true),
      ),
    ).toEqual([
      { from: 1, to: 3 },
      { from: 7, to: 7 },
    ]);
    // An unclean neighbour, or a sign change across the run, rules a point out.
    expect(scanMinima([5, 1, 5], [true, true, false])).toEqual([]);
    expect(scanMinima([5, 1, -5], [true, true, true])).toEqual([]);
    // x^25 - 1 on its Cauchy window [-2, 2]: abs(F) = 1 on a plateau around 0 that falls toward 1.
    const xs = Array.from({ length: 2001 }, (_, i) => -2 + (i * 4) / 2000);
    const flat = xs.map((x) => x ** 25 - 1);
    expect(
      scanMinima(
        flat,
        flat.map((v) => Math.abs(v) <= 1e12),
      ).length,
    ).toBeLessThanOrEqual(MAX_SCAN_MINIMA);
    // The 1605-character non-polynomial F of the review: rules 2a and 3 never run for it.
    const terms = Array.from({ length: 110 }, (_, k) => `cos(${k + 50}*x)^2`).join(' + ');
    const start = performance.now();
    const slow = verifyRoots(`${terms} + 1 = 0`, 'x', { kind: 'none' }, OPTS);
    const elapsed = performance.now() - start;
    expect(reason(slow, 'roots.signScan')).toBe('inconclusive');
    expect(elapsed).toBeLessThan(1000);
  });

  it('pins D2: a polynomial sign change that is not interval-certified is never passed over', () => {
    // Root 1e-4 between the grid points 0 and 0.002: abs(F(0)) = 1e-7 is under the 1e3 bar.
    const r = verifyRoots('x^25 + 0.001*x - 0.0000001 = 0', 'x', { kind: 'none' }, OPTS);
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
  });

  it('pins D4: a domain narrower than the Cauchy window gives no completeness pass', () => {
    const empty = set([], true);
    const r = verifyRoots('x^25 - 1 = 0', 'x', empty, { ...OPTS, domain: [-0.5, 0.5] });
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
    expect(r.verdict).not.toBe('checked');
  });

  it('pins D5: the bisection gives up at its interval cap (a stubbed cap)', () => {
    // (x - 2)(x - 3) claimed {2}: the search reaches the root 3 in a few dozen intervals; a stubbed cap
    // of 10 stops it first, and a null search is skipped `inconclusive` by roots.sturmCount (rule 2).
    const dense = [rat(6n), rat(-5n), rat(1n)];
    const seq = sturmSequence(dense) ?? [];
    expect(MAX_BISECTION_INTERVALS).toBe(4096);
    const found = findUnclaimedRoot(dense, seq, [{ at: 2, width: 2e-4 }], []);
    expect(found !== null && cmp(found.lo, rat(3n)) < 0 && cmp(rat(3n), found.hi) <= 0).toBe(true);
    expect(findUnclaimedRoot(dense, seq, [{ at: 2, width: 2e-4 }], [], 10)).toBeNull();
  });
});

describe('verifyRoots: Task 10 fix round 2 (controller ruling 51)', () => {
  it('never exempts a near-zero scan minimum because a claim lies beside it (ruling 51)', () => {
    // 0.3001 and 0.3004 fall between the same two grid points: no sign change, one minimum span.
    for (const roots of [[0.3001], [0.3004]]) {
      const r = verifyRoots(
        '(x - 0.3001)*(x - 0.3004)*(x^24 + 0.5) = 0',
        'x',
        set(roots, true),
        OPTS,
      );
      expect([roots, reason(r, 'roots.signScan')]).toEqual([roots, 'inconclusive']);
      expect([roots, r.verdict]).not.toEqual([roots, 'checked']);
    }
    // The root 1 of x^25 - 1 sits on a grid sign change; its plateau minimum is 1: still checked.
    expect(verifyRoots('x^25 - 1 = 0', 'x', set([1], true), OPTS).verdict).toBe('checked');
  });
});

describe('verifyRoots: complex completeness by disjoint root disks (revision ruling 33)', () => {
  type Value = number | { real: number; imag: number };
  const c = (real: number, imag: number): Value => ({ real, imag });

  it('never checks x^4 + 5x^2 + 4 claimed {i, 1.0000000015i, 2i, -2i} with -i missing', () => {
    const start = performance.now();
    const r = verifyRoots(
      'x^4 + 5x^2 + 4 = 0',
      'x',
      set([c(0, 1), c(0, 1.0000000015), c(0, 2), c(0, -2)], true),
      OPTS,
    );
    const elapsed = performance.now() - start;
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.sturmCount')).toBe('inconclusive');
    expect(elapsed).toBeLessThan(1000);
    // The complete set {+-i, +-2i} stays checked.
    const full = verifyRoots(
      'x^4 + 5x^2 + 4 = 0',
      'x',
      set([c(0, 1), c(0, -1), c(0, 2), c(0, -2)], true),
      OPTS,
    );
    expect([full.verdict, status(full, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });

  it("keeps x^2 + 1 {i, -i} and x^2 + 10^-10 at the solver's output checked", () => {
    const unit = verifyRoots('x^2 + 1 = 0', 'x', set([c(0, 1), c(0, -1)], true), OPTS);
    expect([unit.verdict, status(unit, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
    const solved = rootsClaimFromSolveResult(solve('x^2 + 10^-10 = 0', 'x'));
    const small = verifyRoots('x^2 + 10^-10 = 0', 'x', solved, OPTS);
    expect([small.verdict, status(small, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });

  it('never counts a claim with a tiny imaginary part beside a real root as a non-real root', () => {
    // (x - 1)(x^2 + 1): the disk of 1 + 1e-20i reaches the real axis, so it certifies no non-real root.
    for (const roots of [
      [1, c(1, 1e-20), c(0, 1)], // -i missing: only the off-axis test catches it
      [1, c(1, 1e-20), c(0, 1), c(0, -1)],
    ]) {
      const r = verifyRoots('(x - 1)*(x^2 + 1) = 0', 'x', set(roots, true), OPTS);
      expect([roots.length, reason(r, 'roots.sturmCount')]).toEqual([roots.length, 'inconclusive']);
      expect([roots.length, r.verdict]).toEqual([roots.length, 'unverified']);
    }
    const exact = verifyRoots(
      '(x - 1)*(x^2 + 1) = 0',
      'x',
      set([1, c(0, 1), c(0, -1)], true),
      OPTS,
    );
    expect([exact.verdict, status(exact, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });

  it('needs D0 - N disks: a near-duplicate real claim does not stand in for -i (fix round 1, I1)', () => {
    // U = 3 = D0 and R = 1 = N (1 and 1 + 1e-12 are one group within h): only the count sees -i missing.
    const r = verifyRoots('(x - 1)*(x^2 + 1) = 0', 'x', set([1, 1 + 1e-12, c(0, 1)], true), OPTS);
    expect([r.verdict, reason(r, 'roots.sturmCount')]).toEqual(['unverified', 'inconclusive']);
  });

  it('skips the step too-large when a disk value passes the 4096-bit cap (fix round 1, I2)', () => {
    // 1e-300 has a 1049-bit denominator; abs(G(z))^2 at 1e-300 + i needs about 4196 bits.
    const r = verifyRoots('x^2 + 1 = 0', 'x', set([c(1e-300, 1), c(0, 1.0000000001)], true), OPTS);
    expect([r.verdict, reason(r, 'roots.sturmCount')]).toEqual(['unverified', 'too-large']);
  });

  it("skips the step when G' vanishes at a claim that is not a root (fix round 1, M3)", () => {
    // x^3 + 3x at i: G(i) = 2i, G'(i) = 0, so i gets no disk; the root i*sqrt(3) is unclaimed.
    const r = verifyRoots('x^3 + 3*x = 0', 'x', set([0, c(0, 1), c(0, -Math.sqrt(3))], true), OPTS);
    expect(reason(r, 'roots.sturmCount')).toBe('inconclusive');
  });

  it('reads an exactly repeated non-real claim as one disk (controller ruling 52)', () => {
    const r = verifyRoots('x^2 + 1 = 0', 'x', set([c(0, 1), c(0, 1), c(0, -1)], true), OPTS);
    expect([r.verdict, status(r, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });

  it('property: random quartics with Gaussian-rational roots (seeded, 240 cases)', () => {
    const rng = createSeededRandom('witness-s1#revision-ruling-33');
    const halfInt = (): number => (Math.floor(rng() * 13) - 6) / 2; // -3, -2.5, ..., 3
    const nonZero = (): number => ((rng() < 0.5 ? -1 : 1) * (1 + Math.floor(rng() * 6))) / 2;
    const pair = (p: number, q: number): { text: string; roots: Value[] } => ({
      text: `(x^2 + (${-2 * p})*x + (${p * p + q * q}))`,
      roots: [c(p, q), c(p, -q)],
    });
    const key = (v: Value): string => (typeof v === 'number' ? `${v},0` : `${v.real},${v.imag}`);
    const bad: string[] = [];
    const start = performance.now();
    for (let n = 0; n < 240; n++) {
      const first = pair(halfInt(), nonZero());
      let text: string;
      let all: Value[];
      if (n % 3 === 0) {
        // One complex pair and one real pair (a = b gives a double real root).
        const a = halfInt();
        const b = halfInt();
        text = `${first.text}*(x + (${-a}))*(x + (${-b}))`;
        all = [...first.roots, a, b];
      } else {
        // Two complex pairs ((p, abs(q)) = (s, abs(t)) gives F = Q^2, D0 = 2).
        const second = pair(halfInt(), nonZero());
        text = `${first.text}*${second.text}`;
        all = [...first.roots, ...second.roots];
      }
      // The correct complete claim lists each distinct root once, so its size is D0.
      const distinct = [...new Map(all.map((v) => [key(v), v])).values()];
      const equation = `${text} = 0`;
      const sturm = (roots: readonly Value[]) =>
        status(verifyRoots(equation, 'x', set(roots, true), OPTS), 'roots.sturmCount');
      if (sturm(distinct) !== 'pass') bad.push(`complete ${equation}`);
      // The counter-example's shape: drop a non-real root, add a perturbed copy of another one.
      const nonReal = distinct.filter(
        (v): v is { real: number; imag: number } => typeof v !== 'number',
      );
      const source = nonReal[0];
      const dropped = nonReal.at(-1);
      if (source === undefined || dropped === undefined || source === dropped) {
        bad.push(`no two non-real roots ${equation}`);
        continue;
      }
      const shifted = c(source.real, source.imag + 1.5e-9 * Math.max(1, Math.abs(source.imag)));
      if (sturm([...distinct.filter((v) => v !== dropped), shifted]) === 'pass') {
        bad.push(`perturbed ${equation}`);
      }
      const drop = Math.floor(rng() * distinct.length);
      if (sturm(distinct.filter((_, k) => k !== drop)) === 'pass') {
        bad.push(`dropped ${drop} ${equation}`);
      }
    }
    const elapsed = performance.now() - start;
    expect(bad).toEqual([]);
    expect(elapsed).toBeLessThan(4000);
  });
});

describe('verifyRoots: the whole-file soundness pass (controller rulings 56 to 65)', () => {
  type Value = number | { real: number; imag: number };
  const c = (real: number, imag: number): Value => ({ real, imag });
  const verdictOf = (equation: string, claim: RootsClaim): string =>
    verifyRoots(equation, 'x', claim, OPTS).verdict;

  it('never passes the sign scan for a claim that holds a non-real value (ruling 56)', () => {
    // x^26 + 1: degree 26 skips the exact kernels; a real-axis scan says nothing about i and -i.
    for (const roots of [[c(0, 1), c(0, -1)], [c(0, 1)]]) {
      const r = verifyRoots('x^26 + 1 = 0', 'x', set(roots, true), OPTS);
      expect([roots.length, reason(r, 'roots.signScan')]).toEqual([roots.length, 'unsupported']);
      expect([roots.length, r.verdict]).toEqual([roots.length, 'unverified']);
    }
    expect(verdictOf('x^26 + 1 = 0', { kind: 'none' })).toBe('checked');
  });

  it('certifies no continuity across the jump of ^ at base 0 and exponent 0 (ruling 57)', () => {
    for (const [equation, claim] of [
      ['x + 0^abs(x) = 0', set([0], false)], // F(0) = 1, F(+-h) = +-h: a false Checked by rule (iii)
      ['0^(x^2) + x = 0', set([0], false)],
      ['0^x = 0.5', { kind: 'none' }], // a false Refuted by step 7 rule 2
      ['0^abs(x) = 0.5', { kind: 'none' }],
      ['((abs(x) - x)^2)^abs(x) = 0.5', { kind: 'none' }],
    ] as const) {
      expect([equation, verdictOf(equation, claim)]).toEqual([equation, 'unverified']);
    }
    // A point exponent stays certified: rule (iii) passes 1.000001e-12 (F = 1e-18 misses the pass
    // tolerance 2e-21) over a cell where the base x of x^2 encloses 0.
    expect(verdictOf('x^2 + sin(x) = 10^-12', set([1.000001e-12], false))).toBe('checked');
  });

  it('passes rule (iii) only on certified opposite signs, never on float noise (ruling 58)', () => {
    for (const [equation, root] of [
      ['(1 - cos(x))/x^2 = 0.50001', 0.000001007437], // the left side is at most 1/2
      ['(sin(x)^2 + cos(x)^2 - 1)/10^-16 = 0.3', 3.0326250000000003],
      ['ln(sin(x)^2 + cos(x)^2) = 10^-20', 3.0326250000000003],
    ] as const) {
      expect([equation, verdictOf(equation, set([root], false))]).toEqual([equation, 'unverified']);
    }
  });

  it('passes a polynomial sign scan only when every grid cell is certified (ruling 59)', () => {
    for (const [equation, claim] of [
      ['(x-0.2990)*(x-0.2992)*(x-0.2994)*(x^24+0.5) = 0', set([0.2992], true)],
      ['(x-0.2990)*(x-0.2992)*(x-0.2994)*(x^24+0.5) = 0', set([0.299], true)],
      ['10^6*(x-0.3001)*(x-0.3004)*(x^24+0.5) = 0', { kind: 'none' }],
      ['10^6*(x-0.3001)*(x-0.3004)*(x+1)*(x^24+0.5) = 0', set([-1], true)],
      // A monotone cell with a sign change and no claim within h of it (the no-claim guard).
      ['x^25 - 1.000000000025 + 17500000 - 17500000 = 0', set([1.001], true)],
      // A monotone cell whose end enclosure holds 0 with no claim within h of that end.
      ['x^25 - 1 + 17500000 - 17500000 = 0', set([1.001], true)],
    ] as const) {
      const r = verifyRoots(equation, 'x', claim, OPTS);
      expect([equation, reason(r, 'roots.signScan')]).toEqual([equation, 'inconclusive']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
    // Monotone cells around a claimed root and root-free cells elsewhere: still checked.
    expect(verdictOf('x^25 - 1 = 0', set([1], true))).toBe('checked');
    expect(verdictOf('x^26 + 1 = 0', { kind: 'none' })).toBe('checked');
    // Degree 64, the polyFromAst cap (B = 1.5, so every sample is clean): the certificate stays bounded.
    const root = 0.5 ** (1 / 64);
    const start = performance.now();
    const wide = verifyRoots('x^64 - 0.5 = 0', 'x', set([root, -root], true), OPTS);
    const elapsed = performance.now() - start;
    expect([wide.verdict, status(wide, 'roots.signScan')]).toEqual(['checked', 'pass']);
    expect(elapsed).toBeLessThan(1000);
  });

  it('never refutes a root within the ladder top 1e-4 relative of a claim whose group has no bracket (ruling 60)', () => {
    const r = verifyRoots(
      '(x-1)*(x-1.0000000001)*(x+5)^3*(x+5.0003) = 0',
      'x',
      set([1, 1.0000000001, -4.999929508921385, -5.0003], true),
      OPTS,
    );
    expect(status(r, 'roots.sturmCount')).not.toBe('fail');
    expect(r.verdict).toBe('unverified');
  });

  it('keeps every claim its own h in the unclaimed-root test, merged or bracketed (ruling 70)', () => {
    // 1.0000000009 merges into 1's group (1's rung-0 bracket isolates 1); the root 1.0000000018 is
    // within h of that merged claim, so it is claimed (3.6.1 step 6: "no claim within h").
    // A claim within h of two distinct claims joins the lower group; either way no root is unclaimed.
    // 2.9999999985 merges into 3's bracketed group; the root 2.99999999625 lies within h of it but
    // outside 3's own h: the merged claim keeps its own h, never 0 and never dropped.
    for (const [equation, roots] of [
      ['(x-1)*(x-1.0000000018) = 0', [1, 1.0000000009]],
      ['(x-1)*(x-1.0000000018) = 0', [1, 1.0000000018, 1.0000000009]],
      ['(x-1)*(x-1.0000000018) = 0', [1.0000000018, 1, 1.0000000009]],
      ['(x - 3)*(x - 2.99999999625) = 0', [3, 2.9999999985]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([...roots], true), OPTS);
      expect([roots, status(r, 'roots.sturmCount')]).not.toEqual([roots, 'fail']);
      expect([roots, r.verdict]).toEqual([roots, 'unverified']);
    }
  });

  it('never refutes a real root claimed with a negligible imaginary part (ruling 61)', () => {
    for (const [equation, roots] of [
      ['(x - 1)*(x^2 + 1) = 0', [c(1, 1e-20), c(0, 1), c(0, -1)]],
      ['x^2 - 1 = 0', [c(1, 1e-17), -1]],
      // 1.00001 is 1e-5 from the root 1: a near-real claim claims the ladder's top 1e-4, not h.
      ['x^2 - 1 = 0', [c(1.00001, 1e-17), -1]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([...roots], true), OPTS);
      expect([equation, status(r, 'roots.sturmCount')]).not.toEqual([equation, 'fail']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
  });

  it('needs a non-real root disk within the ladder top 1e-4 relative (ruling 62)', () => {
    // The disk of 3.5 + i about G = (x-3)^2 + 1 has r^2 = 0.85, above 1e-8 * abs(z)^2 = 1.3e-7.
    for (const [equation, roots] of [
      ['((x-3)^2+1)^6 = 0', [c(3.5, 1), c(3.5, -1)]],
      ['((x-10)^2+1)^4 = 0', [c(10.5, 1), c(10, -1)]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([...roots], true), OPTS);
      expect([equation, reason(r, 'roots.substitute')]).toEqual([equation, 'inconclusive']);
      expect([equation, reason(r, 'roots.sturmCount')]).toEqual([equation, 'inconclusive']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
    // Ruling 62's width is relative to abs(z): about 1e6 + i it is 100, and these disks are inside it
    // (r = 0.76 about 1000000.4 + i; r = 50 about 1000050 + i), so they are near a root (not refuted,
    // not a missing root). Revision ruling 38: membership needs r <= 1e-9 * abs(z) = 0.001, so step 4
    // leaves both undecided and they read unverified.
    expect(verdictOf('(x - 10^6)^2 + 1 = 0', set([c(1000000.4, 1), c(1000000, -1)], true))).toBe(
      'unverified',
    );
    expect(verdictOf('(x - 10^6)^2 + 1 = 0', set([c(1000050, 1)], false))).toBe('unverified');
  });

  it('re-emits a numeric pass whose obligation lost its exact check to the budget (ruling 63)', () => {
    expect(verdictOf('x^3 - 3*x^2 + 3*x - 1 = 0', set([1.001], false))).toBe('refuted');
    // Revision ruling 36 (a): x^3 - 3x^2 + 3x - 1 at 1.001 (F = 1e-9 <= 1e-9 * T) and x + 10^9 at 2
    // (F = 1 <= 2) have enclosures away from 0, so step 4 no longer passes them: skipped
    // `inconclusive`, nothing to re-emit. Controller ruling 76: x^2 + 0.1 - 0.1 + 10^-18 at 0 (F = 1e-8
    // at +-1e-4 on both sides, no sign change) no longer passes rule (ii) either; step 5 still refutes
    // it. A real numeric pass now locates a root within 1e-4 relative, so the re-emission is pinned on
    // x^2 = 2 at its float root (a certified sign change across +-1.4e-4), whose exact check lost to
    // the budget.
    expect(verdictOf('x^2 + 0.1 - 0.1 + 10^-18 = 0', set([0], false))).toBe('refuted');
    for (const [equation, root, substitute] of [
      ['x^3 - 3*x^2 + 3*x - 1 = 0', 1.001, 'inconclusive'],
      ['x + 10^9 = 10^9 + 1', 2, 'inconclusive'],
      ['x^2 + 0.1 - 0.1 + 10^-18 = 0', 0, 'inconclusive'],
      ['x^2 = 2', Math.SQRT2, 'budget'],
    ] as const) {
      let calls = 0;
      const now = (): number => (calls++ < 3 ? 0 : 1000); // the budget runs out before step 5
      const r = verifyRoots(equation, 'x', set([root], false), { now, budgetMs: 40 });
      expect([equation, reason(r, 'roots.exactIsolation')]).toEqual([equation, 'budget']);
      expect([equation, reason(r, 'roots.substitute')]).toEqual([equation, substitute]);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
    expect(verdictOf('x^2 = 2', set([Math.SQRT2], false))).toBe('proved');
  });

  it('skips every step after roots.finite as too-large above MAX_CLAIMS claims (ruling 65)', () => {
    expect(MAX_CLAIMS).toBe(1024);
    const many = Array.from({ length: 2000 }, (_, k) => k / 7);
    for (const equation of ['x^2 - 2 = 0', 'sin(x) = 2']) {
      const r = verifyRoots(equation, 'x', set(many, true), OPTS);
      expect(status(r, 'roots.finite')).toBe('pass');
      const rest = r.checks.filter((k) => k.checkId !== 'roots.finite');
      expect(rest.length).toBeGreaterThan(0);
      expect(rest.every((k) => k.status === 'skipped' && k.reason === 'too-large')).toBe(true);
      expect(r.verdict).toBe('unverified');
    }
    // The O(n log n) grouping counts the groups the 3.6.1 walk counts (seeded clusters a few h wide).
    const rng = createSeededRandom('witness-s1#controller-ruling-65');
    const naive = (values: readonly number[]): number => {
      const groups: number[] = [];
      for (const v of values) {
        if (!groups.some((g) => Math.abs(v - g) <= 1e-9 * Math.max(1, Math.abs(v)))) groups.push(v);
      }
      return groups.length;
    };
    for (let n = 0; n < 40; n++) {
      const centres = [-3, 0, 1, 7, 1e6];
      const values = Array.from({ length: 1 + Math.floor(rng() * 300) }, () => {
        const centre = centres[Math.floor(rng() * centres.length)] ?? 0;
        return centre + Math.floor(rng() * 8) * 0.6e-9 * Math.max(1, Math.abs(centre));
      });
      const scan = verifyRoots('sin(x) = 0', 'x', set(values, true), OPTS);
      expect([n, check(scan, 'roots.sturmCount')?.params['claims']]).toEqual([n, naive(values)]);
    }
    // 130000 claims threw RangeError from a spread in scanWindow; the grouping stays near-linear.
    const huge = Array.from({ length: 130_000 }, (_, k) => 20 + k);
    const start = performance.now();
    const r = verifyRoots('sin(x) = 2', 'x', set(huge, true), OPTS);
    const elapsed = performance.now() - start;
    expect(r.verdict).toBe('unverified');
    expect(elapsed).toBeLessThan(3000);
  });
});

describe('verifyRoots: a Checked residual locates a root (revision rulings 36 to 38)', () => {
  type Value = number | { real: number; imag: number };
  const c = (real: number, imag: number): Value => ({ real, imag });
  const ALL_REALS: RootsClaim = { kind: 'allReals' };

  it('never checks a residual that is small only against cancelling terms, or zero only in floats (revision ruling 36)', () => {
    // solve() reads tanh(x) = 1 as 17 claims from 25.8 to 2.4e8, a some set; tanh(x) < 1 for every
    // real x, so the equation has no solution, yet F rounds to 0 at every claim.
    const tanh = rootsClaimFromSolveResult(solve('tanh(x) = 1', 'x'));
    expect(tanh.kind).toBe('set');
    const rows: ReadonlyArray<readonly [string, RootsClaim]> = [
      ['sin(x) + 10^9 = 10^9', set([0.5], false)], // abs(F) = 0.48 <= 1e-9*T = 2, enclosure away from 0
      ['tanh(x) = 1', tanh],
      ['x^25 - 1.000000000025 + 17500000 - 17500000 = 0', set([0.999], true)], // abs(F) = 0.025 <= 0.035
      ['sin(x) + 10^20 - 10^20 = 0', set([0.5], false)], // F = 0 in floats at every x near the claim
      ['sin(x) + 10^20 - 10^20 = 0', set([3], false)],
    ];
    for (const [equation, claim] of rows) {
      const r = verifyRoots(equation, 'x', claim, OPTS);
      expect([equation, r.claim, r.verdict]).toEqual([equation, r.claim, 'unverified']);
      expect([equation, r.claim, status(r, 'roots.substitute')]).not.toEqual([
        equation,
        r.claim,
        'pass',
      ]);
    }
  });

  it('keeps exact roots and simple float roots checked or better (revision ruling 36)', () => {
    // Controller ruling 76: `cos(x) = 1` at 0 (a double root) has an enclosure [-2.2e-16, 5e-324],
    // wider than the slack, and F < 0 on both sides of 0 +- 1e-4: no sign change, and cos(1e-9)
    // rounds to 1, so rule (iii) has none either. It now reads unverified (recorded, not forced).
    const even = verifyRoots('cos(x) = 1', 'x', set([0], false), OPTS);
    expect([even.verdict, reason(even, 'roots.substitute')]).toEqual([
      'unverified',
      'inconclusive',
    ]);
    for (const [equation, root] of [
      ['x - sin(x) = 0', 0], // a triple root at 0: F = 0 and the enclosure is within the slack
      ['x^2 = 2', Math.SQRT2],
      ['sin(x) = 0', 0],
      ['sin(x) = 0', Math.PI], // abs(F) = 1.2e-16 with an enclosure away from 0: rule (iii) passes it
    ] as const) {
      const r = verifyRoots(equation, 'x', set([root], false), OPTS);
      expect([equation, root, status(r, 'roots.substitute')]).toEqual([equation, root, 'pass']);
      expect([equation, root, r.verdict === 'checked' || r.verdict === 'proved']).toEqual([
        equation,
        root,
        true,
      ]);
    }
  });

  it('passes an allReals probe only when its enclosure holds 0 (revision ruling 36)', () => {
    // F = -10^-3 at every probe: within 1e-9*T = 2, far below the 1e3 bar, and certified non-zero.
    const r = verifyRoots('sin(x) + 10^9 - sin(x) = 10^9 + 10^-3', 'x', ALL_REALS, OPTS);
    expect(reason(r, 'roots.identicallyZero')).toBe('unsupported');
    expect(reason(r, 'roots.allRealsProbe')).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
  });

  it('probes the 16 far abscissae +-10^k besides the window, and names them (revision ruling 37)', () => {
    const FAR = '±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15';
    // The solutions are x <= 100; every window probe lies in [-5, 5]. At 1000, F = 1800 against a
    // 1e3 bar of 1e3 * 1e-9 * T(1000) = 0.002, and the enclosure of F excludes 0.
    const equation = 'abs(x-100) + x - 100 = 0';
    const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.allRealsProbe')).toEqual({
      kind: 'point',
      at: { x: 1000 },
      expected: '0',
      actual: '1800',
    });
    const probe = check(r, 'roots.allRealsProbe');
    expect(probe?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: FAR,
      x: '1000',
      actual: '1800',
    });
    expect(probe !== undefined && witnessReproduces(equation, 'x', ALL_REALS, probe)).toBe(true);
    // True identities keep their verdicts with the far probes.
    const square = verifyRoots('(x+1)^2 = x^2 + 2x + 1', 'x', ALL_REALS, OPTS);
    expect([square.verdict, status(square, 'roots.identicallyZero')]).toEqual(['proved', 'pass']);
    // Controller ruling 81: the enclosures at 10^12 and 10^15 exceed the absolute tolerance.
    expect(reason(square, 'roots.allRealsProbe')).toBe('inconclusive');
    const pythagoras = verifyRoots('sin(x)^2 + cos(x)^2 = 1', 'x', ALL_REALS, OPTS);
    expect([pythagoras.verdict, status(pythagoras, 'roots.allRealsProbe')]).toEqual([
      'checked',
      'pass',
    ]);
    // The far probes do not count toward the clean samples; the params name them.
    expect(check(pythagoras, 'roots.allRealsProbe')?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: FAR,
    });
  });

  it('reads a non-real polynomial claim as a member only by its certified disk radius (revision ruling 38)', () => {
    // The float Horner residual at 1000000.4 + i passed against a term scale of 4e12; its disk has
    // r = 0.76, above 1e-9 * abs(z) = 0.001. Never refuted: there is no complex fail route.
    const far = verifyRoots(
      '(x - 10^6)^2 + 1 = 0',
      'x',
      set([c(1000000.4, 1), c(1000000, -1)], true),
      OPTS,
    );
    expect([far.verdict, reason(far, 'roots.substitute')]).toEqual(['unverified', 'inconclusive']);
    expect(far.checks.some((k) => k.status === 'fail')).toBe(false);
    const unit = verifyRoots('x^2 + 1 = 0', 'x', set([c(0, 1), c(0, -1)], true), OPTS);
    expect([unit.verdict, status(unit, 'roots.substitute')]).toEqual(['checked', 'pass']);
    const solved = rootsClaimFromSolveResult(solve('x^2 + 10^-10 = 0', 'x'));
    const small = verifyRoots('x^2 + 10^-10 = 0', 'x', solved, OPTS);
    expect([small.verdict, status(small, 'roots.substitute')]).toEqual(['checked', 'pass']);
    // 1e-6 + i is 1e-6 from the root i: inside the 1e-4 zone (its disk, r = 2e-6, certifies the
    // count), outside the membership radius 1e-9. Undecided, so unverified, and never refuted.
    const zone = verifyRoots('x^2 + 1 = 0', 'x', set([c(1e-6, 1), c(0, -1)], true), OPTS);
    expect([zone.verdict, reason(zone, 'roots.substitute')]).toEqual([
      'unverified',
      'inconclusive',
    ]);
    expect(status(zone, 'roots.sturmCount')).toBe('pass');
    expect(zone.checks.some((k) => k.status === 'fail')).toBe(false);
  });

  it('keeps x^12 - 1 complete at the cos/sin floats unverified: the cross-multiplied products still pass 4096 bits (ledger minor M5 stays open)', () => {
    // Re-derived on 2026-11-17: each claim's membership fits (top up to 2541 bits, bottom 2336), but
    // the disjointness products reach 4841 bits (abs(z_j - z_k)^2 * bottom_j * bottom_k), so step 6 is
    // skipped too-large, as before the cross-multiplication. Never refuted.
    const unity = (n: number): Value[] =>
      Array.from({ length: n }, (_, k) =>
        k === 0
          ? 1
          : n % 2 === 0 && k === n / 2
            ? -1
            : c(Math.cos((2 * Math.PI * k) / n), Math.sin((2 * Math.PI * k) / n)),
      );
    const r = verifyRoots('x^12 - 1 = 0', 'x', set(unity(12), true), OPTS);
    expect([r.verdict, status(r, 'roots.substitute'), reason(r, 'roots.sturmCount')]).toEqual([
      'unverified',
      'pass',
      'too-large',
    ]);
    // Where the products fit (x^11 - 1: up to 2283 bits), the same certificate reads checked.
    const eleven = verifyRoots('x^11 - 1 = 0', 'x', set(unity(11), true), OPTS);
    expect([eleven.verdict, status(eleven, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });
});

describe('verifyRoots: localization needs a certified sign change (controller ruling 76)', () => {
  it('never checks a positive minimum below the enclosure width, nor a domain-edge side', () => {
    for (const equation of [
      'x^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0',
      'x^2 + 10^-18 + 0.1*exp(0*x) - 0.1 = 0',
      'sin(x)^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0', // no real root at all
      'sqrt(x) + 10^-18 + 0.1 - 0.1 = 0', // positive on its whole domain; the side 0 - 1e-4 is a domain error
    ]) {
      const r = verifyRoots(equation, 'x', set([0], false), OPTS);
      expect([equation, status(r, 'roots.substitute')]).not.toEqual([equation, 'pass']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
  });

  it('leaves a true even-multiplicity root unverified when its enclosure is wider than the slack', () => {
    // sin(x - 1)^2 has a double root at 1; F rounds to 0 with an enclosure about 1e-16 wide and is
    // positive on both sides, so neither (ii) nor (iii) locates it (the cost ruling 76 accepts).
    const r = verifyRoots('sin(x - 1)^2 + 0.5 - 0.5 = 0', 'x', set([1], false), OPTS);
    expect([r.verdict, reason(r, 'roots.substitute')]).toEqual(['unverified', 'inconclusive']);
  });

  it('leaves a simple root unverified where the floats cannot sign F within h (controller ruling 80)', () => {
    // Beside 10^8 the float spacing is 1.5e-8: at 0 +- 1e-9 F rounds to 0, so neither rule (iii) nor
    // the localization of rule (ii), both at h since controller ruling 80, has a sign (at +-1e-4 it
    // had one, and read checked).
    const r = verifyRoots('sin(x) + 10^8 - 10^8 = 0', 'x', set([0], false), OPTS);
    expect([r.verdict, reason(r, 'roots.substitute')]).toEqual(['unverified', 'inconclusive']);
  });
});

describe('verifyRoots: the step C review (controller rulings 79 to 84)', () => {
  const ALL_REALS: RootsClaim = { kind: 'allReals' };
  const c = (real: number, imag: number) => ({ real, imag });

  it('fails an allReals probe on a certified non-zero at any finite magnitude (ruling 79)', () => {
    // At 1000 F = 1.8e12 and 9e14: above the 1e12 cleanliness bound, certified non-zero all the same.
    for (const equation of [
      '10^9*abs(x-100) + 10^9*x - 10^11 = 0',
      'abs(x-100)^5 + (x-100)*abs(x-100)^4 = 0',
    ]) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      const probe = check(r, 'roots.allRealsProbe');
      expect([equation, r.verdict, probe?.status]).toEqual([equation, 'refuted', 'fail']);
      expect([
        equation,
        probe !== undefined && witnessReproduces(equation, 'x', ALL_REALS, probe),
      ]).toEqual([equation, true]);
    }
  });

  it('localizes rule (ii) within h, not within the 1e-4 zone (ruling 80)', () => {
    // Each claim is certified off its root by the same F without the cancelling terms.
    expect(verifyRoots('sin(x) = 0', 'x', set([0.00001], false), OPTS).verdict).toBe('refuted');
    for (const [equation, root] of [
      ['sin(x) + 10^11 - 10^11 = 0', 0.00001],
      ['abs(x) - 1000000 + 10^17 - 10^17 = 0', 1000010],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([root], false), OPTS);
      expect([equation, status(r, 'roots.substitute')]).not.toEqual([equation, 'pass']);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
    }
  });

  it('passes an allReals probe only within an absolute tolerance too (ruling 81)', () => {
    for (const equation of ['sin(x) + 10^40 - 10^40 = 0', 'x + 10^40*cos(x)^0 - 10^40 = 0']) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, status(r, 'roots.allRealsProbe')]).not.toEqual([equation, 'pass']);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
    }
    expect(verifyRoots('sin(x)^2 + cos(x)^2 = 1', 'x', ALL_REALS, OPTS).verdict).toBe('checked');
    // exp(-x-30) = 0 stays never checked; controller ruling 79 refutes it at -100 (exp(70)).
    expect(verifyRoots('exp(-x-30) = 0', 'x', ALL_REALS, OPTS).verdict).toBe('refuted');
  });

  it('records true identities the far abscissae leave unverified (ruling 82)', () => {
    // Interval trig is wide at 10^12 and 10^15; exp underflows at -10^3 and below.
    for (const equation of ['sin(2*x) = 2*sin(x)*cos(x)', 'exp(x)^2 = exp(2*x)']) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict, reason(r, 'roots.allRealsProbe')]).toEqual([
        equation,
        'unverified',
        'inconclusive',
      ]);
    }
  });

  it('refuses a far non-real claim by the float residual without its exact disk (ruling 83 (b))', () => {
    // 1024 points on the unit circle, none a root of x^24 - 1: each is refused by the float
    // pre-filter, so no exact disk is built (they took about 20 s by exact disks alone).
    const circle = Array.from({ length: 1024 }, (_, k) =>
      c(Math.cos(2.399963 * k + 0.1), Math.sin(2.399963 * k + 0.1)),
    );
    const r = verifyRoots('x^24 - 1 = 0', 'x', set(circle, false), OPTS);
    expect([r.verdict, reason(r, 'roots.substitute')]).toEqual(['unverified', 'inconclusive']);
    expect(verifyRoots('x^2 + 1 = 0', 'x', set([c(0, 1), c(0, -1)], true), OPTS).verdict).toBe(
      'checked',
    );
  });

  it('skips the non-real membership step on budget between claims (ruling 83 (a))', () => {
    // 1024 claims at the cos/sin floats of the 24th roots of unity: each passes the float pre-filter
    // and needs a degree-24 exact disk (about 15 ms each, 15 s in all). The clock runs out once step 4
    // has started (readings: entry, the roots.finite gate, the roots.substitute gate, then one per
    // claim), so step 4 stops at its first claim instead of overrunning the budget; without the
    // per-claim reading this test runs past vitest's timeout.
    const roots = Array.from({ length: 1024 }, (_, k) =>
      c(Math.cos((Math.PI * (k % 24)) / 12), Math.sin((Math.PI * (k % 24)) / 12)),
    );
    let calls = 0;
    const now = (): number => (calls++ < 3 ? 0 : 1000);
    const r = verifyRoots('x^24 - 1 = 0', 'x', set(roots, false), { now, budgetMs: 40 });
    expect([r.verdict, reason(r, 'roots.substitute')]).toEqual(['unverified', 'budget']);
  });

  it('lets a non-real claim in the 1e-4 zone of a real root cover it in the drop test (ruling 84)', () => {
    for (const [equation, claim] of [
      ['x - 1 = 0', [c(1, 1e-6)]],
      ['x^2 - 2 = 0', [c(Math.SQRT2, 1e-7), -Math.SQRT2]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set(claim, true), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'refuted']);
    }
    expect(verifyRoots('x - 1 = 0', 'x', set([c(1, 0.01)], true), OPTS).verdict).toBe('refuted');
  });
});

describe('verifyRoots: the S1 final review (orchestrator rulings 40 to 44)', () => {
  const ALL_REALS: RootsClaim = { kind: 'allReals' };
  const NONE: RootsClaim = { kind: 'none' };
  const probeLine = (r: Receipt) => {
    const c = check(r, 'roots.allRealsProbe');
    return c?.status === 'skipped' ? `skipped ${c.reason}` : c?.status;
  };

  it('passes an allReals probe only for an F total by construction (ruling 41)', () => {
    // Each is undefined at a point no probe reaches (0, or a pole of tan): sampling cannot see it.
    for (const equation of [
      '(1/x)^0 = 1',
      '(x^(-1))^0 = 1',
      '0/(1/x) = 0',
      'x/x = 1',
      'tan(x)*cos(x) - sin(x) = 0',
    ]) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict, probeLine(r)]).toEqual([
        equation,
        'unverified',
        'skipped inconclusive',
      ]);
    }
    // abs and cbrt are total: identities built from total functions still pass.
    for (const equation of [
      'sin(x)^2 + cos(x)^2 = 1',
      'exp(x)*exp(-x) = 1',
      'abs(x) - abs(-x) = 0',
    ]) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict, probeLine(r)]).toEqual([equation, 'checked', 'pass']);
    }
    // Every fail path is unchanged: rows 7, 45, 58 and 60 stay refuted.
    for (const equation of [
      'sqrt(x)^2 = x',
      'exp(x + 10^20 - 10^20) = 1',
      'abs(x-100) + x - 100 = 0',
      '10^9*abs(x-100) + 10^9*x - 10^11 = 0',
      'abs(x-100)^5 + (x-100)*abs(x-100)^4 = 0',
    ]) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict, probeLine(r)]).toEqual([equation, 'refuted', 'fail']);
    }
  });

  it('passes no allReals probe on a variable-free F the exact step leaves open (ruling 42)', () => {
    // 24 evaluations of one constant are one evaluation; an enclosure holding 0 does not show it is 0.
    for (const equation of ['pi + 10^-15 = pi', 'sqrt(2)^2 = 2', 'pi = 3.141592653589793']) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict, probeLine(r)]).toEqual([
        equation,
        'unverified',
        'skipped inconclusive',
      ]);
    }
    for (const equation of ['1/3 = 1/3', '0*x = 0']) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict, status(r, 'roots.identicallyZero')]).toEqual([
        equation,
        'proved',
        'pass',
      ]);
    }
  });

  it('passes no allReals probe through a ^ whose exponent holds the variable on a base not positive (ruling 48)', () => {
    // 0^(abs(x) - 0^abs(x)) is 0^-1 at x = 0, undefined at a point no probe reaches;
    // 0^abs(x - x%1 - 7) is 1, not 0, on [7, 8), which no probe reaches either.
    for (const equation of [
      '0^(abs(x) - 0^abs(x)) = 0',
      '0^(x^2 - 0^(x^2)) = 0',
      '0^abs(x - x%1 - 7) = 0',
    ]) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict, probeLine(r)]).toEqual([
        equation,
        'unverified',
        'skipped inconclusive',
      ]);
    }
    // A positive constant base is total: 2^x*2^(-x) = 1 stays checked.
    const r = verifyRoots('2^x*2^(-x) = 1', 'x', ALL_REALS, OPTS);
    expect([r.verdict, probeLine(r)]).toEqual(['checked', 'pass']);
  });

  it('documents the accepted limitation of sampled allReals passes (ruling 40)', () => {
    // Accepted limitation (2.1): a claim false only between the probes, or only by less than
    // float64 resolution, can read Checked. tanh(x - 30)^2 is below 1 everywhere yet rounds to 1 at
    // every probe; 10^-280*(x^2+1)^33 is positive everywhere yet absorbed by the + 1 - 1. Never a
    // required checked: the row asserts only that neither is refuted.
    for (const equation of ['tanh(x - 30)^2 = 1', '10^-280*(x^2+1)^33 + 1 - 1 = 0']) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'refuted']);
    }
  });

  it('asserts row 61 as it reads after ruling 41 (review U5)', () => {
    // Tight at every far abscissa and total: checked. log restricts the real domain: unverified.
    for (const [equation, verdict, line] of [
      ['exp(x)*exp(-x) = 1', 'checked', 'pass'],
      ['abs(x) - abs(-x) = 0', 'checked', 'pass'],
      ['log(exp(x)) = x', 'unverified', 'skipped inconclusive'],
    ] as const) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict, probeLine(r)]).toEqual([equation, verdict, line]);
    }
  });

  it('never refutes a right claim across a 0/0 hole, nor checks a wrong one (ruling 44)', () => {
    // F equals x - c off the hole and is undefined at it: the step-7 cell over the hole holds 0/0,
    // so it certifies no continuity and the sign change across it refutes nothing.
    for (const [equation, claim] of [
      ['0/x^2 + x = 0', NONE],
      ['0/(x-1)^2 + x - 1 = 0', NONE],
      ['0/x^2 + x = 0', set([], true)],
    ] as const) {
      const r = verifyRoots(equation, 'x', claim, { budgetMs: 40, now: () => 0 });
      expect([equation, claim.kind, r.verdict]).not.toEqual([equation, claim.kind, 'refuted']);
    }
    // No root at all: a sign change across the hole locates none.
    for (const [equation, value] of [
      ['0/abs(x) + exp(x) - 1 = 0', 7.783745890945912e-17],
      ['0/abs(x) + x = 0', 5e-324],
      ['0/abs(x) + x = 0', 1e-12],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([value], false), { budgetMs: 40, now: () => 0 });
      expect([equation, value, r.verdict]).not.toEqual([equation, value, 'checked']);
    }
  });
});

describe('verifyRoots on the Solver panel claim, solveWithSteps(...).answer (review F2)', () => {
  // The panel claims the step solver's answer, whose rational path states `none` and complete sets
  // for a non-polynomial F; only roots.substitute and roots.signScan decide those. Each row also pins
  // the claim, so a producer change fails here and the row is re-read.
  const c = (real: number, imag: number) => ({ real, imag });
  const S3 = 1.7320508075688772;
  it.each([
    { equation: '1/(x-2) = 4', kind: 'set', complete: true, values: [2.25], never: 'refuted' },
    {
      equation: '(x^3-8)/(x-2) = 0',
      kind: 'set',
      complete: true,
      values: [c(-1, S3), c(-1, -S3)],
      never: 'refuted',
    },
    // False: 1 + 5e-10 solves it.
    { equation: '1/(x-1) = 2*10^9', kind: 'none', never: 'checked' },
    // Right (F is x off 0, undefined at 0); holds only since ruling 44.
    { equation: '0/x^2 + x = 0', kind: 'none', never: 'refuted' },
  ] as const)('$equation: claim $kind, never $never', (row) => {
    const solution = solveWithSteps(row.equation, ProblemType.Equation, { variable: 'x' });
    expect(solution.problemType).toBe(ProblemType.Equation);
    // Narrows the answer to SolveResult; the expect above has already failed otherwise.
    if (solution.problemType !== ProblemType.Equation) return;
    const claim = rootsClaimFromSolveResult(solution.answer);
    const stated =
      claim.kind === 'set'
        ? {
            kind: claim.kind,
            complete: claim.complete,
            values: claim.roots.map((root) => root.value),
          }
        : { kind: claim.kind };
    const { equation, never, ...expected } = row;
    expect(stated).toEqual(expected);
    const r = verifyRoots(equation, 'x', claim, { budgetMs: 40, now: () => 0 });
    expect(r.verdict).not.toBe(never);
  });
});

describe('verifyRoots: a pre-filter that never refuses a member (controller ruling 86)', () => {
  it('admits members near the origin, whose residual is tiny against a tiny term sum', () => {
    // Each exact disk lies within the membership radius 1e-9·max(1, abs(z)); the 1e-6 term-sum
    // filter of ruling 83 (b) refused them, while the mean-value bound admits them.
    for (const [equation, z] of [
      ['x^2 = 0', { real: 0, imag: 1e-9 }],
      ['x^20 = 0', { real: 0, imag: 5e-10 }],
      ['x^2 + 10^-12 = 0', { real: 4e-10, imag: 1e-6 }],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([z], false), OPTS);
      expect([equation, r.verdict, status(r, 'roots.substitute')]).toEqual([
        equation,
        'checked',
        'pass',
      ]);
    }
  });
});

describe('verifyRoots: a literal the float cannot hold (ruling 111)', () => {
  it('is unverified, whole: every check skipped unsupported, read as the raw text', () => {
    for (const [equation, claim] of [
      // (10^16 + 1)x - 10^16 x = 1 has the one root 1; the float reading is -1 = 0 (the true claim was refuted).
      ['10000000000000001*x - 10000000000000000*x = 1', set([1], true)],
      // x(10^16 + 1 - 10^16) = 0 has the one root 0; the float reading is 0 = 0 (allReals was proved).
      ['x*(10000000000000001 - 10000000000000000) = 0', { kind: 'allReals' }],
      // x = 10^16 + 1 claimed 10^16 (proved through an isolation of half-width 1e7).
      ['x = 10000000000000001', set([10000000000000000], true)],
      // x0e + 10^16 + 1 = 10^16 has the one root -1; the float reading x0e = 0 was proved (ruling 115).
      ['x0e+10000000000000001 = 10000000000000000', set([0], true)],
    ] as const) {
      const r = verifyRoots(equation, equation.startsWith('x0e') ? 'x0e' : 'x', claim, OPTS);
      expect(r).toMatchObject({ verdict: 'unverified', readAs: equation });
      expect(r.checks.length).toBeGreaterThan(0);
      for (const c of r.checks)
        expect(c.status === 'skipped' ? c.reason : c.status).toBe('unsupported');
    }
  });
});
