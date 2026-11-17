import { describe, expect, it } from 'vitest';
import { s1FixtureReceipts, witnessReproduces } from './fixtures/receipts';
import type { CheckId, CheckOutcome, ObligationId, SkipReason, Strength, Witness } from './types';
import { combineVerdict } from './verdict';

const WITNESS: Witness = { kind: 'value', expected: 'a finite number', actual: 'NaN' };

function pass(
  checkId: CheckId,
  obligations: readonly ObligationId[],
  strength: Strength,
): CheckOutcome {
  return { checkId, obligations, strength, params: {}, status: 'pass' };
}
function fail(
  checkId: CheckId,
  obligations: readonly ObligationId[],
  strength: Strength,
): CheckOutcome {
  return {
    checkId,
    obligations,
    strength,
    params: { x: '1' },
    samples: 12,
    status: 'fail',
    witness: WITNESS,
  };
}
function skip(
  checkId: CheckId,
  obligations: readonly ObligationId[],
  strength: Strength,
  reason: SkipReason = 'inconclusive',
): CheckOutcome {
  return { checkId, obligations, strength, params: {}, status: 'skipped', reason };
}

const SET_COMPLETE: readonly ObligationId[] = [
  'roots.wellFormed',
  'roots.members',
  'roots.complete',
];

describe('combineVerdict (spec 3.5)', () => {
  it('all exact passes give proved', () => {
    const r = combineVerdict(
      [
        pass('roots.finite', ['roots.wellFormed'], 'exact'),
        pass('roots.exactIsolation', ['roots.members'], 'exact'),
        pass('roots.sturmCount', ['roots.complete'], 'exact'),
      ],
      SET_COMPLETE,
    );
    expect(r.verdict).toBe('proved');
    expect(r.obligations.map((o) => o.verdict)).toEqual(['proved', 'proved', 'proved']);
  });

  it('an exact pass on one obligation and a numeric pass on another give checked', () => {
    const r = combineVerdict(
      [
        pass('roots.finite', ['roots.wellFormed'], 'exact'),
        pass('roots.substitute', ['roots.members'], 'numeric'),
      ],
      ['roots.wellFormed', 'roots.members'],
    );
    expect(r.verdict).toBe('checked');
    expect(r.obligations).toEqual([
      { id: 'roots.wellFormed', verdict: 'proved' },
      { id: 'roots.members', verdict: 'checked' },
    ]);
  });

  it('an obligation with only skipped checks is unverified, and so is the receipt', () => {
    const r = combineVerdict(
      [
        pass('roots.finite', ['roots.wellFormed'], 'exact'),
        skip('roots.substitute', ['roots.members'], 'numeric'),
      ],
      ['roots.wellFormed', 'roots.members'],
    );
    expect(r.verdict).toBe('unverified');
    expect(r.obligations[1]).toEqual({ id: 'roots.members', verdict: 'unverified' });
  });

  it('any fail anywhere gives refuted, even beside exact passes on other obligations', () => {
    const r = combineVerdict(
      [
        fail('roots.finite', ['roots.wellFormed'], 'exact'),
        pass('roots.exactIsolation', ['roots.members'], 'exact'),
        pass('roots.sturmCount', ['roots.complete'], 'exact'),
      ],
      SET_COMPLETE,
    );
    expect(r.verdict).toBe('refuted');
    expect(r.obligations.map((o) => o.verdict)).toEqual(['refuted', 'proved', 'proved']);
  });

  it('rule 1a: an exact pass and a numeric fail on one obligation re-emit the fail as skipped unstable', () => {
    const r = combineVerdict(
      [
        pass('roots.finite', ['roots.wellFormed'], 'exact'),
        pass('roots.sturmCount', ['roots.complete'], 'exact'),
        fail('roots.signScan', ['roots.complete'], 'numeric'),
      ],
      ['roots.wellFormed', 'roots.complete'],
    );
    expect(r.verdict).toBe('unverified');
    expect(r.obligations[1]).toEqual({ id: 'roots.complete', verdict: 'unverified' });
    expect(r.checks[2]).toEqual({
      checkId: 'roots.signScan',
      obligations: ['roots.complete'],
      strength: 'numeric',
      params: { x: '1' },
      samples: 12,
      status: 'skipped',
      reason: 'unstable',
    });
    expect(r.checks.slice(0, 2)).toEqual([
      pass('roots.finite', ['roots.wellFormed'], 'exact'),
      pass('roots.sturmCount', ['roots.complete'], 'exact'),
    ]);
  });

  it('an exact fail beside an exact pass on one obligation stays refuted', () => {
    const r = combineVerdict(
      [
        pass('roots.exactIsolation', ['roots.members'], 'exact'),
        fail('roots.sturmCount', ['roots.members'], 'exact'),
      ],
      ['roots.members'],
    );
    expect(r.verdict).toBe('refuted');
  });

  it('a numeric fail with no exact pass on its obligation refutes', () => {
    const r = combineVerdict(
      [fail('roots.substitute', ['roots.members'], 'numeric')],
      ['roots.members'],
    );
    expect(r.verdict).toBe('refuted');
    expect(r.checks[0]?.status).toBe('fail');
  });

  it('empty checks give unverified', () => {
    expect(combineVerdict([], ['roots.wellFormed']).verdict).toBe('unverified');
    expect(combineVerdict([], []).verdict).toBe('unverified');
  });

  it('a check whose obligations list is empty never decides anything', () => {
    const r = combineVerdict(
      [pass('roots.finite', [], 'exact'), skip('roots.substitute', ['roots.members'], 'numeric')],
      ['roots.members'],
    );
    expect(r.verdict).toBe('unverified');
  });
});

describe('P1 and C2: every fail in every fixture receipt carries a reproducing witness', () => {
  const all = s1FixtureReceipts();

  it('re-evaluates every witness by its route', () => {
    for (const { call, receipt } of all) {
      for (const check of receipt.checks.filter((c) => c.status === 'fail')) {
        expect({
          name: call.name,
          check: check.checkId,
          ok: witnessReproduces(call.equation, call.variable, call.claim, check),
        }).toEqual({ name: call.name, check: check.checkId, ok: true });
      }
    }
  });

  it('a refuted receipt always holds a fail, and only a refuted one does', () => {
    for (const { receipt } of all) {
      expect(receipt.checks.some((c) => c.status === 'fail')).toBe(receipt.verdict === 'refuted');
    }
  });
});
