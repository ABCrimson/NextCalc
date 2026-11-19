import { type Receipt, verifyEvaluation, verifyRoots } from '@nextcalc/math-engine/verify';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import ru from '@/messages/ru.json';
import zh from '@/messages/zh.json';
import {
  assumptionMessage,
  claimMessage,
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
/** A real catalogue as a WitnessTranslator; a missing key or ICU argument throws. */
const realTranslator =
  (locale: 'en' | 'ru' | 'zh', messages: typeof en | typeof ru | typeof zh): WitnessTranslator =>
  (key, values) =>
    createTranslator({
      locale,
      messages,
      namespace: 'witness',
      onError: (error) => {
        throw error;
      },
      // Reason for the casts: the key is a runtime string and the values a shared bag; next-intl types
      // both from en.json, which a WitnessTranslator argument cannot satisfy.
    })(key as never, values as never);
const tEn = realTranslator('en', en);
const tRu = realTranslator('ru', ru);
const tZh = realTranslator('zh', zh);

describe('witness message mapping', () => {
  it('maps a refuted receipt to its failing check', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.refuted.label',
      summary: 'checks.roots.identicallyZero.fail {"actual":"-6","variable":"x","x":"-1"}',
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
      summary: 'checks.roots.substitute.summary {"count":1,"variable":"x"}',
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
      text: 'checks.roots.finite.fail {"count":1,"value":"NaN","variable":"x"}',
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
    // Ruling 89 takes the FIRST covering skip that is not 'unsupported' (sturmCount too-large, then
    // signScan inconclusive), so a last-wins mutant gives 'inconclusive' here.
    const big = verifyRoots(
      'x^70 - 2 = 0',
      'x',
      {
        kind: 'set',
        roots: [{ value: -(2 ** (1 / 70)) }, { value: 2 ** (1 / 70) }],
        complete: true,
      },
      OPTS,
    );
    expect(verdictLabel(big, t).summary).toBe('skip.too-large');
    const identity = verifyRoots('sin(2*x) = 2*sin(x)*cos(x)', 'x', { kind: 'allReals' }, OPTS);
    expect(verdictLabel(identity, t).summary).not.toBe('skip.unsupported');
  });

  it('maps an allReals checked receipt to its sampling summary, far and points (P5)', () => {
    const r = verifyRoots('sin(x)^2 + cos(x)^2 = 1', 'x', { kind: 'allReals' }, OPTS);
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.checked.label',
      summary:
        'checks.roots.allRealsProbe.summary {"far":"±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15","hi":"5","lo":"-5","samples":24,"variable":"x"}',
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
      summary: 'checks.roots.signScan.summary {"hi":"5","lo":"-5","samples":2001,"variable":"x"}',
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

describe('the receipt names its own variable (ruling 45 d, WI-1)', () => {
  const y4 = verifyRoots(
    'y^2 = 9',
    'y',
    { kind: 'set', roots: [{ value: 4 }], complete: false },
    OPTS,
  );

  it('passes the variable of receipt.input to the refuted summary', () => {
    expect(verdictLabel(y4, t).summary).toBe(
      'checks.roots.substitute.fail {"actual":"7","count":1,"variable":"y","x":"4"}',
    );
    expect(verdictLabel(y4, tRu).summary).toContain('y = 4');
    expect(verdictLabel(y4, tRu).summary).not.toContain('x = 4');
  });

  it('passes it to a receipt line, defaulting to x', () => {
    const failing = y4.checks.find((c) => c.status === 'fail');
    if (failing === undefined) throw new Error('expected a failing check');
    expect(receiptLineMessage(failing, t, 'y').text).toBe(
      'checks.roots.substitute.fail {"actual":"7","count":1,"variable":"y","x":"4"}',
    );
    expect(receiptLineMessage(failing, t).text).toContain('"variable":"x"');
  });
});

describe('plural count messages (WI-2)', () => {
  it('reads one root and one value in the singular', () => {
    const params = { count: 1, roots: 1, claims: 1, halfWidth: '2e-9' };
    expect(tEn('checks.roots.sturmCount.line', params)).toBe(
      'A Sturm sequence counts 1 real root; the answer lists 1',
    );
    expect(tEn('checks.roots.substitute.line', params)).toBe('Substituted 1 claimed value');
    expect(tEn('checks.roots.exactIsolation.line', params)).toBe(
      '1 claimed value has exactly one root within 2e-9',
    );
    expect(tEn('checks.roots.substitute.line', { ...params, count: 2 })).toBe(
      'Substituted 2 claimed values',
    );
  });
});

describe('a point the equation is not defined at (WI-3)', () => {
  const ln = verifyRoots(
    'ln(x) = 0',
    'x',
    { kind: 'set', roots: [{ value: -1 }], complete: false },
    OPTS,
  );
  const sqrt = verifyRoots('sqrt(x)^2 = x', 'x', { kind: 'allReals' }, OPTS);

  it('has a sentence of its own in the substitute and allRealsProbe fail lines', () => {
    expect(verdictLabel(ln, t).summary).toBe(
      'checks.roots.substitute.failUndefined {"actual":"witnessKind.undefinedValue","count":1,"variable":"x","x":"-1"}',
    );
    expect(verdictLabel(sqrt, t).summary).toMatch(/^checks\.roots\.allRealsProbe\.failUndefined /);
    expect(verdictLabel(ln, tRu).summary).toBe('При x = -1 уравнение не определено');
    expect(verdictLabel(sqrt, tZh).summary).toMatch(/无定义$/);
  });
});

describe('infinite values (WI-8)', () => {
  const inf = (value: number) =>
    verifyRoots('ln(x) = 0', 'x', { kind: 'set', roots: [{ value }], complete: false }, OPTS);

  it('writes the engine literals Infinity and -Infinity as the symbols, and keeps NaN', () => {
    const plus = inf(Number.POSITIVE_INFINITY);
    const minus = inf(Number.NEGATIVE_INFINITY);
    expect(verdictLabel(plus, t).summary).toBe(
      'checks.roots.finite.fail {"count":1,"value":"∞","variable":"x"}',
    );
    expect(verdictLabel(minus, t).summary).toContain('"value":"−∞"');
    for (const r of [plus, minus]) {
      const failing = r.checks.find((c) => c.status === 'fail');
      if (failing === undefined || failing.status !== 'fail') throw new Error('expected a failure');
      expect(witnessMessage(failing.witness, tRu)).toMatch(/[∞]/);
      expect(witnessMessage(failing.witness, tRu)).not.toContain('Infinity');
      expect(verdictLabel(r, tRu).summary).not.toContain('Infinity');
    }
  });

  it('writes an infinite claimed param as its symbol (spec 4.4, G-5)', () => {
    for (const [claimed, symbol] of [
      [Number.POSITIVE_INFINITY, '∞'],
      [Number.NEGATIVE_INFINITY, '−∞'],
    ] as const) {
      const receipt = verifyEvaluation('tan(90)', claimed, { angleUnit: 'deg', ...OPTS });
      const failing = receipt.checks.find((c) => c.checkId === 'value.specialAngle');
      if (failing === undefined || failing.status !== 'fail') throw new Error('expected a failure');
      expect(failing.params['claimed']).toBe(String(claimed));
      const { text } = receiptLineMessage(failing, tEn);
      expect(text).toContain(symbol);
      expect(text).not.toContain('Infinity');
    }
  });
});

describe('claimMessage (controller ruling 92)', () => {
  const set = (roots: readonly number[], complete: boolean) =>
    ({ kind: 'set', roots: roots.map((value) => ({ value })), complete }) as const;
  const rows = [
    {
      name: 'set, complete',
      receipt: verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', set([0, 1], true), OPTS),
      engine: 'x = 0, 1 (all real solutions)',
      mapped: 'claim.qualified {"kind":"claim.inline.complete","maths":"x = 0, 1"}',
    },
    {
      name: 'set, some',
      receipt: verifyRoots('sin(x) = 0', 'x', set([0], false), OPTS),
      engine: 'x = 0 (solutions found)',
      mapped: 'claim.qualified {"kind":"claim.inline.some","maths":"x = 0"}',
    },
    {
      name: 'set, complete, complex values',
      receipt: verifyRoots(
        'x^2 + 1 = 0',
        'x',
        {
          kind: 'set',
          roots: [{ value: { real: 0, imag: -1 } }, { value: { real: 0, imag: 1 } }],
          complete: true,
        },
        OPTS,
      ),
      engine: 'x = -1i, 1i (all solutions, complex included)',
      mapped: 'claim.qualified {"kind":"claim.inline.completeComplex","maths":"x = -1i, 1i"}',
    },
    {
      name: 'all reals',
      receipt: verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS),
      engine: 'every real x',
      mapped: 'claim.allReals {"variable":"x"}',
    },
    {
      name: 'none',
      receipt: verifyRoots('x^2 = -1', 'x', { kind: 'none' }, OPTS),
      engine: 'no real solution',
      mapped: 'claim.none',
    },
    {
      name: 'empty set, complete',
      receipt: verifyRoots('x^2 = -1', 'x', set([], true), OPTS),
      engine: 'x: no solution (all real solutions)',
      mapped:
        'claim.qualified {"kind":"claim.inline.complete","maths":"claim.noSolution {\\"variable\\":\\"x\\"}"}',
    },
    {
      name: 'empty set, some',
      receipt: verifyRoots('x^2 = -1', 'x', set([], false), OPTS),
      engine: 'x: none found (solutions found)',
      // Ruling 96: an empty set claims nothing, so it carries no 'Solutions found' label.
      mapped: 'claim.noneFound {"variable":"x"}',
    },
  ] as const;

  it.each(rows)('pins the engine wording and maps it: $name', ({ receipt, engine, mapped }) => {
    // A change of the engine's claimTextOf constants breaks this row.
    expect(receipt.claim).toBe(engine);
    expect(claimMessage(receipt, t)).toBe(mapped);
  });

  it('leaves an unrecognised claim unchanged', () => {
    const r = verifyRoots('x^2 = -1', 'x', { kind: 'none' }, OPTS);
    expect(claimMessage({ ...r, claim: 'something else' }, t)).toBe('something else');
  });

  it('puts no English claim word into ru', () => {
    for (const { receipt } of rows) {
      expect(claimMessage(receipt, tRu).replace(/[xi]/g, '')).not.toMatch(/[A-Za-z]/);
    }
    expect(claimMessage(rows[3].receipt, tRu)).toBe('любое действительное x');
  });

  it('writes the kind in lower case inside the locale parentheses (WI-4)', () => {
    expect(claimMessage(rows[0].receipt, tEn)).toBe('x = 0, 1 (all real solutions)');
    expect(claimMessage(rows[0].receipt, tRu)).toBe('x = 0, 1 (все действительные решения)');
    expect(claimMessage(rows[2].receipt, tZh)).toBe('x = -1i, 1i（所有解，含复数解）');
  });
});
