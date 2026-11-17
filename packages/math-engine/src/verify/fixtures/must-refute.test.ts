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

/** A hand-made bracket fail of `checkId` on `lo`, `hi` (variable x). */
function bracketFail(
  checkId: 'roots.signScan' | 'roots.sturmCount',
  lo: number,
  hi: number,
): CheckOutcome {
  return {
    checkId,
    obligations: ['roots.complete'],
    status: 'fail',
    strength: 'exact',
    params: {},
    witness: { kind: 'bracket', variable: 'x', lo, hi, fLo: '0', fHi: '0' },
  };
}
const signScanFail = (lo: number, hi: number): CheckOutcome =>
  bracketFail('roots.signScan', lo, hi);
const sturmFail = (lo: number, hi: number): CheckOutcome => bracketFail('roots.sturmCount', lo, hi);

/** A hand-made point fail of `checkId` at x = `at`. */
function pointFail(
  checkId: 'roots.substitute' | 'roots.exactIsolation' | 'roots.allRealsProbe',
  at: number,
  actual: string,
): CheckOutcome {
  return {
    checkId,
    obligations: ['roots.members'],
    status: 'fail',
    strength: 'exact',
    params: {},
    witness: { kind: 'point', at: { x: at }, expected: '0', actual },
  };
}

/** The producer's own fail of `checkId` for a call; throws when there is none. */
function producerFail(
  equation: string,
  claim: RootsClaim,
  checkId: CheckOutcome['checkId'],
): CheckOutcome {
  const receipt = verifyRoots(equation, 'x', claim, { now: () => 0 });
  const fail = receipt.checks.find((c) => c.checkId === checkId);
  if (fail?.status !== 'fail') throw new Error(`no ${checkId} fail for ${equation}`);
  return fail;
}

describe('witnessReproduces re-certifies continuity over a step-7 bracket (rulings 43, 57)', () => {
  const none: RootsClaim = { kind: 'none' };

  it('a bracket across floor(x) jump does not reproduce, a continuous one does', () => {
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

describe('nonFiniteCause reads a point exactly (rulings 28, 30)', () => {
  const tanClaim: RootsClaim = { kind: 'set', roots: [{ value: Math.PI / 2 }], complete: false };

  it('tan(x) at Math.PI/2 is a rule (iv) point witness, not a pole', () => {
    const fail = producerFail('tan(x) = 0', tanClaim, 'roots.substitute');
    expect(fail.status).toBe('fail');
    expect(fail).toMatchObject({ witness: { kind: 'point', at: { x: Math.PI / 2 } } });
    expect(fail).not.toMatchObject({ witness: { actual: 'undefined' } });
    expect(witnessReproduces('tan(x) = 0', 'x', tanClaim, fail)).toBe(true);
  });

  it('1/(x-3) at 3 is a pole: the producer witness is undefined and reproduces', () => {
    const claim: RootsClaim = { kind: 'set', roots: [{ value: 3 }], complete: false };
    const fail = producerFail('1/(x-3) = 0', claim, 'roots.substitute');
    expect(fail.status).toBe('fail');
    expect(fail).toMatchObject({ witness: { kind: 'point', actual: 'undefined' } });
    expect(witnessReproduces('1/(x-3) = 0', 'x', claim, fail)).toBe(true);
  });

  it('a point that is not structural but claims undefined does not reproduce', () => {
    const fake = pointFail('roots.substitute', Math.PI / 2, 'undefined');
    expect(witnessReproduces('tan(x) = 0', 'x', tanClaim, fake)).toBe(false);
  });
});

describe('point and value witnesses are tied to the claim (fix round 1, I1)', () => {
  const sqrt2: RootsClaim = {
    kind: 'set',
    roots: [{ value: -Math.SQRT2 }, { value: Math.SQRT2 }],
    complete: true,
  };

  it('a substitute witness moved off the claimed values does not reproduce (mutation A)', () => {
    const claim: RootsClaim = {
      kind: 'set',
      roots: [{ value: -Math.PI / 2 }, { value: Math.PI / 2 }],
      complete: false,
    };
    const fail = producerFail('tan(x) = 0', claim, 'roots.substitute');
    expect(witnessReproduces('tan(x) = 0', 'x', claim, fail)).toBe(true);
    expect(fail).toMatchObject({ witness: { kind: 'point' } });
    const moved = pointFail('roots.substitute', -Math.PI / 2 + 1, '1');
    expect(witnessReproduces('tan(x) = 0', 'x', claim, moved)).toBe(false);
  });

  it('substitute and exactIsolation witnesses at 0 for x^2 = 2 {+-sqrt 2} do not reproduce', () => {
    expect(witnessReproduces('x^2 = 2', 'x', sqrt2, pointFail('roots.substitute', 0, '-2'))).toBe(
      false,
    );
    expect(
      witnessReproduces('x^2 = 2', 'x', sqrt2, pointFail('roots.exactIsolation', 0, '-2')),
    ).toBe(false);
  });

  it('an allRealsProbe witness reproduces against allReals only, not against a set claim', () => {
    const allReals: RootsClaim = { kind: 'allReals' };
    const probe = producerFail('sin(pi*x) = 0', allReals, 'roots.allRealsProbe');
    expect(witnessReproduces('sin(pi*x) = 0', 'x', allReals, probe)).toBe(true);
    const set: RootsClaim = { kind: 'set', roots: [{ value: 0 }], complete: false };
    expect(witnessReproduces('sin(pi*x) = 0', 'x', set, probe)).toBe(false);
  });

  it('a roots.finite witness against an all-finite claim does not reproduce', () => {
    const finite: RootsClaim = { kind: 'set', roots: [{ value: 1 }], complete: false };
    const nan: RootsClaim = { kind: 'set', roots: [{ value: Number.NaN }], complete: false };
    const fail = producerFail('ln(x) = 0', nan, 'roots.finite');
    expect(witnessReproduces('ln(x) = 0', 'x', nan, fail)).toBe(true);
    expect(witnessReproduces('ln(x) = 0', 'x', finite, fail)).toBe(false);
  });
});

describe('completeness witnesses need a claim that asserts completeness (fix round 1, I2)', () => {
  it('a sturmCount bracket against {2} with complete: false does not reproduce', () => {
    const equation = '(x-2)*(x-3) = 0';
    const some: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: false };
    const complete: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: true };
    expect(witnessReproduces(equation, 'x', complete, sturmFail(2.9999995, 3.0000005))).toBe(true);
    expect(witnessReproduces(equation, 'x', some, sturmFail(2.9999995, 3.0000005))).toBe(false);
  });

  it('a signScan bracket and a sturmCount value witness are gated the same way', () => {
    const some: RootsClaim = { kind: 'set', roots: [], complete: false };
    expect(witnessReproduces('x - 0.5 = 0', 'x', some, signScanFail(0.4, 0.6))).toBe(false);
    const complete: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: true };
    const fail = producerFail('(x-2)(x-3) = 0', complete, 'roots.sturmCount');
    expect(witnessReproduces('(x-2)(x-3) = 0', 'x', complete, fail)).toBe(true);
    const some2: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: false };
    expect(witnessReproduces('(x-2)(x-3) = 0', 'x', some2, fail)).toBe(false);
  });
});

describe('the sturmCount claim exclusion is at least as strict as the producer (fix round 1, I3)', () => {
  const real = (values: readonly number[]): RootsClaim => ({
    kind: 'set',
    roots: values.map((value) => ({ value })),
    complete: true,
  });
  const triple = 'x^4 + 21x^3 + 165x^2 + 575x + 750 = 0';

  it.each([
    ['spec values', real([-4.999929508921385, -6])],
    ['tree values', real([-5.999999999998961, -4.999929508921385])],
  ])(
    'triple root, %s: a bracket around -5 beside a claim within 1e-4 does not reproduce',
    (_name, claim) => {
      expect(witnessReproduces(triple, 'x', claim, sturmFail(-5.0000005, -4.9999995))).toBe(false);
    },
  );

  it('spec 2.1 row 52: a bracket beside the close claims does not reproduce', () => {
    const claim = real([1, 1.0000000001, -4.999929508921385, -5.0003]);
    const eq = '(x-1)*(x-1.0000000001)*(x+5)^3*(x+5.0003) = 0';
    expect(witnessReproduces(eq, 'x', claim, sturmFail(-5.0000005, -4.9999995))).toBe(false);
    expect(witnessReproduces(eq, 'x', claim, sturmFail(0.9999995, 1.0000005))).toBe(false);
  });

  it('spec 2.1 row 53: a near-real complex claim holds its real part', () => {
    const first: RootsClaim = {
      kind: 'set',
      roots: [
        { value: { real: 1, imag: 1e-20 } },
        { value: { real: 0, imag: 1 } },
        { value: { real: 0, imag: -1 } },
      ],
      complete: true,
    };
    const eq1 = '(x - 1)*(x^2 + 1) = 0';
    expect(witnessReproduces(eq1, 'x', first, sturmFail(0.9999995, 1.0000005))).toBe(false);
    const second: RootsClaim = {
      kind: 'set',
      roots: [{ value: { real: 1, imag: 1e-17 } }, { value: -1 }],
      complete: true,
    };
    expect(witnessReproduces('x^2 - 1 = 0', 'x', second, sturmFail(0.9999995, 1.0000005))).toBe(
      false,
    );
  });
});
