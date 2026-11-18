import { verifyRoots } from '@nextcalc/math-engine/verify';
import { describe, expect, it } from 'vitest';
import {
  assumptionMessage,
  receiptLineMessage,
  verdictLabel,
  type WitnessTranslator,
  witnessMessage,
} from './messages';

/** The values as JSON with sorted keys, so no expectation depends on the order Task 9 builds params in. */
const sorted = (v: Readonly<Record<string, string | number>>) =>
  JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))));
/** Echoes the key and its values, so the mapping is visible without ICU. */
const t: WitnessTranslator = (key, values) =>
  values === undefined ? key : `${key} ${sorted(values)}`;
const OPTS = { now: () => 0 } as const;

describe('witness message mapping', () => {
  it('maps a refuted receipt to its failing check', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.refuted.label',
      summary: 'checks.roots.identicallyZero.fail {"actual":"-6","x":"-1"}',
      points: null,
    });
  });

  it('maps a checked receipt to its deciding numeric check', () => {
    const some = verifyRoots(
      'sin(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: 0 }], complete: false },
      OPTS,
    );
    expect(verdictLabel(some, t)).toEqual({
      word: 'verdict.checked.label',
      summary: 'checks.roots.substitute.summary {"count":1}',
      points: null,
    });
  });

  it('maps an unverified receipt to the skip reason (P4)', () => {
    const r = verifyRoots('e^x = -1', 'x', { kind: 'set', roots: [], complete: false }, OPTS);
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.unverified.label',
      summary: 'skip.unsupported',
      points: null,
    });
  });

  it('maps a proved receipt to the proved summary', () => {
    const r = verifyRoots(
      'x^2 = 2',
      'x',
      {
        kind: 'set',
        roots: [{ value: -Math.SQRT2 }, { value: Math.SQRT2 }],
        complete: true,
      },
      OPTS,
    );
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.proved.label',
      summary: 'verdict.proved.summary',
      points: null,
    });
  });

  it('maps each check status to its line, fail or skip message', () => {
    const r = verifyRoots(
      'ln(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: Number.NaN }], complete: false },
      OPTS,
    );
    const [finite, substitute] = r.checks;
    if (finite === undefined || substitute === undefined) throw new Error('expected two checks');
    expect(receiptLineMessage(finite, t)).toEqual({
      title: 'checks.roots.finite.title',
      text: 'checks.roots.finite.fail {"count":1,"value":"NaN"}',
    });
    expect(receiptLineMessage(substitute, t)).toEqual({
      title: 'checks.roots.substitute.title',
      text: 'skip.inconclusive',
    });
  });

  it('formats witnesses and assumptions with plain values', () => {
    expect(witnessMessage({ kind: 'point', at: { x: -1 }, expected: '0', actual: '-6' }, t)).toBe(
      'witnessKind.point {"actual":"-6","at":"x = -1","expected":"0"}',
    );
    expect(
      witnessMessage(
        { kind: 'bracket', variable: 'x', lo: 2.5, hi: 3.5, fLo: '-0.25', fHi: '0.75' },
        t,
      ),
    ).toBe('witnessKind.bracket {"fHi":"0.75","fLo":"-0.25","hi":"3.5","lo":"2.5","variable":"x"}');
    expect(witnessMessage({ kind: 'value', expected: 'zero', actual: '1' }, t)).toBe(
      'witnessKind.value {"actual":"1","expected":"zero"}',
    );
    expect(assumptionMessage({ id: 'domain.window', params: { lo: '-10', hi: '10' } }, t)).toBe(
      'assumptions.domain.window {"hi":"10","lo":"-10"}',
    );
  });

  it('renders the engine finite-number witness through witnessKind.notFinite (controller ruling 88)', () => {
    // The witness is built by the engine, so a change of its 'a finite number' constant breaks this row.
    const r = verifyRoots(
      'ln(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: Number.NaN }], complete: false },
      OPTS,
    );
    const failing = r.checks.find((c) => c.status === 'fail');
    if (failing === undefined || failing.status !== 'fail')
      throw new Error('expected a failing check');
    expect(failing.witness).toEqual({ kind: 'value', expected: 'a finite number', actual: 'NaN' });
    expect(witnessMessage(failing.witness, t)).toBe('witnessKind.notFinite {"actual":"NaN"}');
  });
});
