import { describe, expect, it } from 'vitest';
import { type RootsClaim, verifyRoots } from '../roots';
import type { CheckOutcome } from '../types';
import { MUST_REFUTE } from './audit-2026-11-16';
import { isRootsClaim, s1FixtureReceipts, witnessReproduces } from './receipts';

describe('MUST_REFUTE, S1 rows (6.1 acceptance 3)', () => {
  const solveRows = MUST_REFUTE.filter((row) => row.operation === 'solve');

  it('holds the four S1 rows', () => {
    expect(solveRows.map((row) => `${row.id}:${row.decidingCheck}`)).toEqual([
      'me-core-01:roots.identicallyZero',
      'me-core-01:roots.allRealsProbe',
      'me-core-02:roots.finite',
      'workers-08:roots.substitute',
    ]);
  });

  it.each(solveRows)(
    '$id ($args.equation) is refuted by $decidingCheck with a reproducing witness',
    (row) => {
      const equation = String(row.args['equation']);
      const variable = String(row.args['variable']);
      if (!isRootsClaim(row.claim)) throw new Error(`fixture ${row.id} has no roots claim`);
      const receipt = verifyRoots(equation, variable, row.claim, { now: () => 0 });
      expect(receipt.verdict).toBe('refuted');
      const deciding = receipt.checks.find((c) => c.checkId === row.decidingCheck);
      expect(deciding?.status).toBe('fail');
      if (deciding !== undefined) {
        expect(witnessReproduces(equation, variable, row.claim, deciding)).toBe(true);
      }
    },
  );
});

describe('S1 fixture calls (C4)', () => {
  it.each(
    s1FixtureReceipts().map(({ call, receipt }) => ({
      name: call.name,
      want: call.verdict,
      got: receipt.verdict,
    })),
  )('$name gives $want', ({ want, got }) => {
    expect(got).toBe(want);
  });
});

describe('witnessReproduces judges a witness against the claim (C2)', () => {
  it('a sturmCount bracket around the claimed root does not reproduce', () => {
    const equation = '(x-2)(x-3) = 0';
    const claim: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: true };
    const receipt = verifyRoots(equation, 'x', claim, { now: () => 0 });
    const fail = receipt.checks.find((c) => c.checkId === 'roots.sturmCount');
    if (fail?.status !== 'fail' || fail.witness.kind !== 'bracket') {
      throw new Error('expected a sturmCount bracket');
    }
    expect(witnessReproduces(equation, 'x', claim, fail)).toBe(true);
    // (1.5, 2.5] holds exactly one root, so only the claim check rejects it: it is the claimed 2.
    const onClaim = { ...fail, witness: { ...fail.witness, lo: 1.5, hi: 2.5 } };
    expect(witnessReproduces(equation, 'x', claim, onClaim)).toBe(false);
  });
});

/** A hand-made step-7 sign-scan bracket fail on `lo`, `hi`; the claim is the empty some-claim. */
function signScanFail(lo: number, hi: number): CheckOutcome {
  return {
    checkId: 'roots.signScan',
    obligations: ['roots.complete'],
    status: 'fail',
    strength: 'exact',
    params: {},
    witness: { kind: 'bracket', variable: 'x', lo, hi, fLo: '0', fHi: '0' },
  };
}

describe('witnessReproduces re-certifies continuity over a step-7 bracket (rulings 43, 57)', () => {
  const none: RootsClaim = { kind: 'set', roots: [], complete: false };

  it('a bracket across floor(x)s jump does not reproduce, a continuous one does', () => {
    expect(witnessReproduces('floor(x) - 0.5 = 0', 'x', none, signScanFail(0.9, 1.1))).toBe(false);
    expect(witnessReproduces('x - 0.5 = 0', 'x', none, signScanFail(0.4, 0.6))).toBe(true);
  });

  it('a bracket across 0^x - 0.5 at [0, 0.01] does not reproduce', () => {
    expect(witnessReproduces('0^x - 0.5 = 0', 'x', none, signScanFail(0, 0.01))).toBe(false);
  });

  it('a bracket across a pole does not reproduce, though atan keeps the whole enclosure finite', () => {
    expect(witnessReproduces('atan(1/(x - 1)) = 0', 'x', none, signScanFail(0.5, 1.5))).toBe(false);
  });
});

describe('nonFiniteCause reads a point exactly (ruling 28, 30)', () => {
  it('tan(x) at Math.PI/2 is a rule (iv) point witness, 1/(x-3) at 3 a pole', () => {
    const tan = verifyRoots('tan(x) = 0', 'x', {
      kind: 'set',
      roots: [{ value: Math.PI / 2 }],
      complete: false,
    });
    const sub = tan.checks.find((c) => c.checkId === 'roots.substitute');
    expect(sub?.status).toBe('fail');
    if (sub?.status === 'fail' && sub.witness.kind === 'point') {
      expect(sub.witness.actual).not.toBe('undefined');
    }
    const pole = verifyRoots('1/(x-3) = 0', 'x', {
      kind: 'set',
      roots: [{ value: 3 }],
      complete: false,
    });
    const poleSub = pole.checks.find((c) => c.checkId === 'roots.substitute');
    expect(poleSub?.status).toBe('fail');
    if (poleSub?.status === 'fail' && poleSub.witness.kind === 'point') {
      expect(poleSub.witness.actual).toBe('undefined');
    }
  });
});
