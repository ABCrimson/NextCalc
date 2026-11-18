import { type Receipt, verifyRoots } from '@nextcalc/math-engine/verify';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import ru from '@/messages/ru.json';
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

// test/setup.ts mocks next-intl; the ru rows below need the real createTranslator.
vi.unmock('next-intl');
/** The real ru catalogue as a WitnessTranslator; a missing key or ICU argument throws. */
const tRu: WitnessTranslator = (key, values) =>
  createTranslator({
    locale: 'ru',
    messages: ru,
    namespace: 'witness',
    onError: (error) => {
      throw error;
    },
    // Reason for the casts: the key is a runtime string and the values a shared bag; next-intl types
    // both from en.json, which a WitnessTranslator argument cannot satisfy.
  })(key as never, values as never);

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

  it('names the reason a check that applied could not decide, not an exact check that never applied (Ruling 89)', () => {
    // e^x = 2 with {ln 2} complete: sturmCount is unsupported, signScan ran and was inconclusive.
    const solved = verifyRoots(
      'e^x = 2',
      'x',
      { kind: 'set', roots: [{ value: Math.LN2 }], complete: true },
      OPTS,
    );
    expect(verdictLabel(solved, t)).toEqual({
      word: 'verdict.unverified.label',
      summary: 'skip.inconclusive',
      points: null,
    });
    const none = verifyRoots('1/(x - 0.005) = 0', 'x', { kind: 'none' }, OPTS);
    expect(verdictLabel(none, t)).toEqual({
      word: 'verdict.unverified.label',
      summary: 'skip.inconclusive',
      points: null,
    });
    const identity = verifyRoots('sin(2*x) = 2*sin(x)*cos(x)', 'x', { kind: 'allReals' }, OPTS);
    expect(verdictLabel(identity, t).summary).not.toBe('skip.unsupported');
  });

  it('maps an allReals checked receipt to its sampling summary, far and points (P5)', () => {
    const r = verifyRoots('sin(x)^2 + cos(x)^2 = 1', 'x', { kind: 'allReals' }, OPTS);
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.checked.label',
      summary:
        'checks.roots.allRealsProbe.summary {"far":"±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15","hi":"5","lo":"-5","samples":24}',
      points: 'verdict.checked.summary {"samples":24}',
    });
  });

  it('decides by the obligation filter and strength, not by check order', () => {
    const base = verifyRoots(
      'x^2 + 1 = 0',
      'x',
      { kind: 'set', roots: [{ value: { real: 0, imag: 1 } }], complete: false },
      OPTS,
    );
    const [first] = base.checks;
    if (first === undefined) throw new Error('expected a check');
    const receipt: Receipt = {
      ...base,
      verdict: 'checked',
      obligations: [
        { id: 'roots.members', verdict: 'proved' },
        { id: 'roots.complete', verdict: 'checked' },
      ],
      checks: [
        // A numeric pass on a proved obligation comes first: the obligation filter skips it.
        {
          ...first,
          status: 'pass',
          checkId: 'roots.substitute',
          strength: 'numeric',
          obligations: ['roots.members'],
          params: { count: 1 },
          samples: 5,
        },
        // An exact pass on the checked obligation: the strength filter skips it.
        {
          ...first,
          status: 'pass',
          checkId: 'roots.exactIsolation',
          strength: 'exact',
          obligations: ['roots.complete'],
          params: { roots: 1 },
        },
        {
          ...first,
          status: 'pass',
          checkId: 'roots.signScan',
          strength: 'numeric',
          obligations: ['roots.complete'],
          params: { samples: 2001, lo: '-5', hi: '5' },
          samples: 2001,
        },
      ],
    };
    expect(verdictLabel(receipt, t)).toEqual({
      word: 'verdict.checked.label',
      summary: 'checks.roots.signScan.summary {"hi":"5","lo":"-5","samples":2001}',
      points: 'verdict.checked.summary {"samples":2001}',
    });
    // The unverified rule filters by obligation too: a skipped check on a proved obligation is no reason.
    const unverified: Receipt = {
      ...receipt,
      verdict: 'unverified',
      obligations: [
        { id: 'roots.members', verdict: 'proved' },
        { id: 'roots.complete', verdict: 'unverified' },
      ],
      checks: [
        {
          ...first,
          status: 'skipped',
          checkId: 'roots.substitute',
          obligations: ['roots.members'],
          reason: 'budget',
        },
        {
          ...first,
          status: 'skipped',
          checkId: 'roots.signScan',
          obligations: ['roots.complete'],
          reason: 'inconclusive',
        },
      ],
    };
    expect(verdictLabel(unverified, t).summary).toBe('skip.inconclusive');
  });

  it('never shows the engine English literal "undefined" in another locale (Ruling 90)', () => {
    const everywhere = (r: Receipt) => {
      const texts = [verdictLabel(r, tRu).summary];
      for (const c of r.checks) {
        texts.push(receiptLineMessage(c, tRu).text);
        if (c.status === 'fail') texts.push(witnessMessage(c.witness, tRu));
      }
      return texts.join('\n');
    };
    const sqrt = verifyRoots('sqrt(x)^2 = x', 'x', { kind: 'allReals' }, OPTS);
    const tan = verifyRoots(
      'tan(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: Math.PI / 2 }], complete: false },
      OPTS,
    );
    const ln = verifyRoots(
      'ln(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: -1 }], complete: false },
      OPTS,
    );
    for (const r of [sqrt, tan, ln]) {
      expect(r.checks.some((c) => c.status === 'fail')).toBe(true);
      expect(everywhere(r)).not.toContain('undefined');
    }
    expect(everywhere(sqrt)).toContain('не определено');
    // en keeps the word, through the key.
    expect(
      witnessMessage({ kind: 'point', at: { x: 1 }, expected: '0', actual: 'undefined' }, t),
    ).toBe('witnessKind.point {"actual":"witnessKind.undefinedValue","at":"x = 1","expected":"0"}');
  });
});
