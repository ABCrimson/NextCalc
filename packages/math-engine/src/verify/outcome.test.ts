import { describe, expect, it } from 'vitest';
import {
  type CheckSpec,
  failed,
  passed,
  RAN_REASONS,
  ran,
  reemitAfterBudget,
  skipped,
} from './outcome';
import type { CheckOutcome, Witness } from './types';

const EXACT: CheckSpec = {
  id: 'roots.exactIsolation',
  obligations: ['roots.members'],
  strength: 'exact',
};
const NUMERIC: CheckSpec = {
  id: 'roots.substitute',
  obligations: ['roots.members'],
  strength: 'numeric',
};
const OTHER: CheckSpec = {
  id: 'roots.signScan',
  obligations: ['roots.complete'],
  strength: 'numeric',
};
const WITNESS: Witness = { kind: 'point', at: { x: 2 }, expected: '0', actual: '1' };

describe('outcome builders (ruling 95)', () => {
  it('passed copies the spec and params and omits samples when absent', () => {
    const params = { count: 3 };
    const o = passed(NUMERIC, params);
    expect(o).toEqual({
      checkId: 'roots.substitute',
      obligations: ['roots.members'],
      strength: 'numeric',
      params: { count: 3 },
      status: 'pass',
    });
    expect('samples' in o).toBe(false);
    expect(o.params).toBe(params);
    expect(o.obligations).toBe(NUMERIC.obligations);
  });

  it('passed records samples when given, including 0', () => {
    expect(passed(NUMERIC, {}, 24)).toMatchObject({ status: 'pass', samples: 24 });
    expect(passed(NUMERIC, {}, 0)).toMatchObject({ samples: 0 });
  });

  it('failed carries the witness', () => {
    const o = failed(EXACT, { x: '2' }, WITNESS);
    expect(o).toEqual({
      checkId: 'roots.exactIsolation',
      obligations: ['roots.members'],
      strength: 'exact',
      params: { x: '2' },
      status: 'fail',
      witness: WITNESS,
    });
    expect('samples' in o).toBe(false);
    expect(failed(NUMERIC, {}, WITNESS, 9)).toMatchObject({ status: 'fail', samples: 9 });
  });

  it('skipped carries the reason', () => {
    const o = skipped(OTHER, { lo: '-5' }, 'insufficient-samples', 3);
    expect(o).toEqual({
      checkId: 'roots.signScan',
      obligations: ['roots.complete'],
      strength: 'numeric',
      params: { lo: '-5' },
      samples: 3,
      status: 'skipped',
      reason: 'insufficient-samples',
    });
    expect('samples' in skipped(OTHER, {}, 'budget')).toBe(false);
  });

  it('accepts any object with id, obligations and strength (a RootsStep stays assignable)', () => {
    const step = { ...EXACT, applies: () => true, extra: 1 };
    expect(passed(step, {}).checkId).toBe('roots.exactIsolation');
  });
});

describe('ran (contract 7)', () => {
  it('RAN_REASONS are exactly the three reasons reached by computing', () => {
    expect([...RAN_REASONS].sort()).toEqual(['inconclusive', 'insufficient-samples', 'unstable']);
  });

  it('a pass, a fail and a skip for a RAN reason computed', () => {
    expect(ran(passed(NUMERIC, {}))).toBe(true);
    expect(ran(failed(NUMERIC, {}, WITNESS))).toBe(true);
    expect(ran(skipped(NUMERIC, {}, 'inconclusive'))).toBe(true);
    expect(ran(skipped(NUMERIC, {}, 'insufficient-samples'))).toBe(true);
    expect(ran(skipped(NUMERIC, {}, 'unstable'))).toBe(true);
  });

  it('a skip for budget, unsupported, too-large or domain-mismatch did not', () => {
    expect(ran(skipped(NUMERIC, {}, 'budget'))).toBe(false);
    expect(ran(skipped(NUMERIC, {}, 'unsupported'))).toBe(false);
    expect(ran(skipped(NUMERIC, {}, 'too-large'))).toBe(false);
    expect(ran(skipped(NUMERIC, {}, 'domain-mismatch'))).toBe(false);
  });
});

describe('reemitAfterBudget (P6, controller ruling 63)', () => {
  it('re-emits every unskipped numeric check on an obligation of a budget-skipped exact check', () => {
    const exactBudget = skipped(EXACT, { count: 1 }, 'budget');
    const numericPass = passed(NUMERIC, { count: 1 }, 24);
    const numericFail = failed({ ...NUMERIC, id: 'roots.allRealsProbe' }, { x: '2' }, WITNESS);
    const otherObligation = passed(OTHER, { lo: '-5' }, 30);
    const numericSkipped = skipped(NUMERIC, {}, 'inconclusive');
    const exactPass = passed({ ...EXACT, id: 'roots.sturmCount' }, {});
    const checks: readonly CheckOutcome[] = [
      exactBudget,
      numericPass,
      numericFail,
      otherObligation,
      numericSkipped,
      exactPass,
    ];
    const out = reemitAfterBudget(checks);
    expect(out).not.toBe(checks);
    expect(out[0]).toBe(exactBudget);
    expect(out[1]).toEqual({
      checkId: 'roots.substitute',
      obligations: ['roots.members'],
      strength: 'numeric',
      params: { count: 1 },
      samples: 24,
      status: 'skipped',
      reason: 'budget',
    });
    expect(out[2]).toEqual({
      checkId: 'roots.allRealsProbe',
      obligations: ['roots.members'],
      strength: 'numeric',
      params: { x: '2' },
      status: 'skipped',
      reason: 'budget',
    });
    expect(out[3]).toBe(otherObligation);
    expect(out[4]).toBe(numericSkipped);
    expect(out[5]).toBe(exactPass);
  });

  it('changes nothing when no exact check was skipped budget', () => {
    const checks: readonly CheckOutcome[] = [
      skipped(EXACT, {}, 'too-large'),
      skipped(NUMERIC, {}, 'budget'),
      passed(NUMERIC, {}, 24),
      failed(OTHER, {}, WITNESS),
    ];
    const out = reemitAfterBudget(checks);
    expect(out).toHaveLength(4);
    out.forEach((c, i) => {
      expect(c).toBe(checks[i]);
    });
  });
});
