import { describe, expect, it } from 'vitest';
import { solve } from '../solver/solve';
import { claimKindLabel, type RootsClaim, rootsClaimFromSolveResult, verifyRoots } from './roots';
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
    expect(status(r, 'roots.allRealsProbe')).toBe('pass');
    expect(check(r, 'roots.allRealsProbe')?.params).toEqual({ samples: 24, lo: '-5', hi: '5' });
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

  it('never checks exp(-x-30) = 0 claimed allReals (ruling 30, step 3, 2.1 row 42)', () => {
    const r = verifyRoots('exp(-x-30) = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.identicallyZero')).toBe('unsupported');
    expect(reason(r, 'roots.allRealsProbe')).toBe('inconclusive');
  });

  it('passes neither rule (ii) nor complex Horner on a zero reached by underflow or a non-finite evaluation (rulings 30, 32, controller ruling 22)', () => {
    const real = verifyRoots('exp(-1000*x^2) + 1 = 1', 'x', set([1], false), OPTS); // F = 0, T = 2
    expect(real.verdict).toBe('unverified');
    expect(reason(real, 'roots.substitute')).toBe('inconclusive');
    const complex = verifyRoots('x^2 = 0', 'x', set([{ real: 0, imag: 1e-200 }], false), OPTS);
    expect(complex.verdict).toBe('unverified');
    expect(reason(complex, 'roots.substitute')).toBe('inconclusive');
    // Ruling 32: a non-finite float evaluation is never a pass. `x^2 + 1` at 1e200 + 1e200i overflows
    // inside complexHorner (NaN components); `(2^55)^20*x^2 + (2^55)^20` (2^1100) has a coefficient
    // that is no finite double.
    for (const [equation, z] of [
      ['x^2 + 1 = 0', { real: 1e200, imag: 1e200 }],
      ['(2^55)^20*x^2 + (2^55)^20 = 0', { real: 1, imag: 1 }],
    ] as const) {
      const overflow = verifyRoots(equation, 'x', set([z], false), OPTS);
      expect([equation, overflow.verdict]).toEqual([equation, 'unverified']);
      expect(reason(overflow, 'roots.substitute')).toBe('inconclusive');
    }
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

  it('skips every check as unsupported when the tolerance is not a finite positive number (ruling 32)', () => {
    for (const tolerance of [Number.NaN, 0, -1e-9, Number.POSITIVE_INFINITY]) {
      const r = verifyRoots('x^2 = 1', 'x', set([1, -1], true), { ...OPTS, tolerance });
      expect(r.verdict).toBe('unverified');
      expect(r.checks.every((c) => c.status === 'skipped' && c.reason === 'unsupported')).toBe(
        true,
      );
      expect(check(r, 'roots.finite')?.params).toEqual({ count: 2 });
    }
    expect(
      status(
        verifyRoots('x^2 = 1', 'x', set([1, -1], true), { ...OPTS, tolerance: 1e-6 }),
        'roots.substitute',
      ),
    ).toBe('pass');
  });
});
