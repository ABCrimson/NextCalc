import { describe, expect, it } from 'vitest';
import type { ExpressionNode } from '../parser/ast';
import { isFunctionNode } from '../parser/ast';
import { parse } from '../parser/parser';
import { certifiedValue, verifyEvaluation } from './evaluation';
import { formatRational } from './format';
import { evalInterval } from './interp';
import { cmp, div, evalRational, exactRational, rat } from './rational';
import type { AngleUnit, CheckId, CheckOutcome, Receipt, VerifyOptions } from './types';

const OPTS = { now: () => 0 } as const;
const DEG = { now: () => 0, angleUnit: 'deg' } as const;

const check = (r: Receipt, id: CheckId): CheckOutcome | undefined =>
  r.checks.find((c) => c.checkId === id);
const status = (r: Receipt, id: CheckId) => check(r, id)?.status;
const reason = (r: Receipt, id: CheckId) => {
  const c = check(r, id);
  return c?.status === 'skipped' ? c.reason : undefined;
};

/** The argument of a one-argument call at the root of `ast`. */
function soleArgument(ast: ExpressionNode): ExpressionNode {
  const [arg] = isFunctionNode(ast) ? ast.args : [];
  if (arg === undefined) throw new Error('expected a one-argument call');
  return arg;
}

/** True when the rational r is an odd integer. */
const isOddInteger = (r: { readonly n: bigint; readonly d: bigint } | null): boolean =>
  r !== null && r.d === 1n && r.n % 2n !== 0n;

/**
 * C2 and P1: a value check's fail re-evaluated by its route, without calling the verifier.
 * value.exactRational: rational.ts gives q, and the claim's exact binary value differs from it.
 * value.specialAngle at 'undefined': the argument is exactly an odd multiple of 90 degrees (DEG:
 * evalRational(a)/90; RAD: a = c·pi with 2c odd, read by evalRational with pi bound to 1).
 * Every other fail: the evalInterval enclosure of the expression excludes the claim.
 */
function reproduces(expression: string, angleUnit: AngleUnit, fail: CheckOutcome): boolean {
  if (fail.status !== 'fail' || fail.witness.kind !== 'value') return false;
  const ast = parse(expression);
  const claimed = Number(fail.witness.actual);
  if (fail.checkId === 'value.exactRational') {
    const q = evalRational(ast, {});
    const c = exactRational(claimed);
    return (
      q !== null &&
      fail.witness.expected.startsWith(formatRational(q)) &&
      (c === null || cmp(q, c) !== 0)
    );
  }
  if (fail.checkId === 'value.specialAngle' && fail.witness.expected === 'undefined') {
    if (!isFunctionNode(ast) || ast.fn !== 'tan') return false;
    const arg = soleArgument(ast);
    return angleUnit === 'deg'
      ? isOddInteger(div(evalRational(arg, {}) ?? rat(1n, 3n), rat(90n)))
      : isOddInteger(div(evalRational(arg, { pi: rat(1n) }) ?? rat(1n, 3n), rat(1n, 2n)));
  }
  const enclosure = evalInterval(ast, { vars: {}, angleUnit });
  return claimed < enclosure.lo || claimed > enclosure.hi;
}

/** The fail of `id` in `receipt`, asserted to reproduce by its route. */
function expectReproducingFail(
  expression: string,
  claimed: number,
  options: VerifyOptions,
  id: CheckId,
): CheckOutcome {
  const receipt = verifyEvaluation(expression, claimed, options);
  expect(receipt.verdict).toBe('refuted');
  const fail = check(receipt, id);
  expect(fail?.status).toBe('fail');
  if (fail === undefined) throw new Error(`no ${id} outcome`);
  expect(reproduces(expression, options.angleUnit ?? 'rad', fail)).toBe(true);
  return fail;
}

describe('verifyEvaluation: value.exactRational (spec:643)', () => {
  it('0.1 + 0.2 passes with the exact value 3/10, and the receipt is proved', () => {
    const r = verifyEvaluation('0.1 + 0.2', 0.1 + 0.2, OPTS);
    expect(r).toMatchObject({
      v: 1,
      operation: 'evaluate',
      input: { expression: '0.1 + 0.2' },
      claim: '0.30000000000000004',
      readAs: '0.1 + 0.2',
      verdict: 'proved',
      obligations: [{ id: 'value.equals', verdict: 'proved' }],
    });
    expect(check(r, 'value.exactRational')).toStrictEqual({
      checkId: 'value.exactRational',
      obligations: ['value.equals'],
      strength: 'exact',
      params: { exact: '3/10 = 0.3' },
      status: 'pass',
    });
  });

  it('the float sum of one hundred 0.1 terms lies in the enclosure and reads 10', () => {
    const expression = Array.from({ length: 100 }, () => '0.1').join(' + ');
    let sum = 0;
    for (let i = 0; i < 100; i++) sum += 0.1;
    expect(sum).toBe(9.99999999999998);
    const r = verifyEvaluation(expression, sum, OPTS);
    expect(r.verdict).toBe('proved');
    expect(check(r, 'value.exactRational')?.params).toStrictEqual({ exact: '10' });
  });

  it('(10^16 + 1) - 10^16 claimed 0 passes and the exact value is 1', () => {
    const r = verifyEvaluation('(10^16 + 1) - 10^16', 0, OPTS);
    expect(status(r, 'value.exactRational')).toBe('pass');
    expect(check(r, 'value.exactRational')?.params).toStrictEqual({ exact: '1' });
    expect(r.verdict).toBe('proved');
  });

  it('3.6 for 7/2 fails with a value witness that rational.ts reproduces', () => {
    const fail = expectReproducingFail('7/2', 3.6, OPTS, 'value.exactRational');
    expect(fail).toMatchObject({
      params: { exact: '7/2 = 3.5', actual: '7/2 = 3.5', claimed: '3.6' },
      witness: { kind: 'value', expected: '7/2 = 3.5', actual: '3.6' },
    });
    expect(Object.keys(fail.params).sort()).toEqual(['actual', 'claimed', 'exact']);
    // Ruling 120: `=` joins the exact decimal, written without an exponent; `≈` joins a rounded one.
    const third = expectReproducingFail('1/3', 0.3, OPTS, 'value.exactRational');
    const rounded = '1/3 ≈ 0.3333333333333333';
    expect(third).toMatchObject({
      params: { exact: rounded, actual: rounded, claimed: '0.3' },
      witness: { kind: 'value', expected: rounded, actual: '0.3' },
    });
    const exactParam = (expression: string, claimed: number) =>
      check(verifyEvaluation(expression, claimed, OPTS), 'value.exactRational')?.params;
    expect(exactParam('1/3', 1 / 3)).toStrictEqual({ exact: rounded });
    expect(exactParam('10^-10', 1e-10)).toStrictEqual({ exact: '1/10000000000 = 0.0000000001' });
    expect(exactParam('2^53 + 0.5', 2 ** 53)).toStrictEqual({
      exact: '18014398509481985/2 = 9007199254740992.5',
    });
  });

  it('a claim that is not finite is not the rational value', () => {
    expectReproducingFail('2^10', Number.POSITIVE_INFINITY, OPTS, 'value.exactRational');
  });

  it('division by zero is skipped unsupported, a fold over the size cap too-large', () => {
    const byZero = verifyEvaluation('1/0', Number.POSITIVE_INFINITY, OPTS);
    expect(reason(byZero, 'value.exactRational')).toBe('unsupported');
    expect(byZero.verdict).toBe('unverified');
    const huge = verifyEvaluation('(1 + 1/3^64)^64 * (1 + 1/5^64)^64', 1, OPTS);
    expect(reason(huge, 'value.exactRational')).toBe('too-large');
  });

  it('an input with a literal the float cannot hold is unverified, whole (ruling 111)', () => {
    // Without the rule: both literals of the first read as 10^16, so the false claim 0 reads proved
    // (the value is 1); 9007199254740993 reads as 2^53, so the interval refutes the true claim 1.
    for (const [expression, claimed, options] of [
      ['10000000000000001 - 10000000000000000', 0, OPTS],
      ['9007199254740993 - 9007199254740992', 1, OPTS],
      ['sin(30.000000000000001)', 0.49999999999999994, DEG],
    ] as const) {
      const r = verifyEvaluation(expression, claimed, options);
      expect(r.checks.map((c) => (c.status === 'skipped' ? c.reason : c.status))).toEqual([
        'unsupported',
        'unsupported',
        'unsupported',
      ]);
      expect(r).toMatchObject({
        readAs: expression,
        verdict: 'unverified',
        assumptions: [{ id: 'domain.real', params: {} }],
      });
    }
    expect(
      certifiedValue('10000000000000001 - 10000000000000000', 'rad', 'value.exactRational'),
    ).toBeNull();
    expect(certifiedValue('sin(30.000000000000001)', 'deg', 'value.specialAngle')).toBeNull();
  });

  it('does not apply to a function, a constant or %', () => {
    for (const expression of ['sqrt(4)', 'pi - pi', '7 % 3']) {
      const r = verifyEvaluation(expression, 2, OPTS);
      expect(reason(r, 'value.exactRational')).toBe('unsupported');
    }
  });
});

describe('verifyEvaluation: value.specialAngle (spec:644)', () => {
  it('passes within 4·EPSILON·max(1, abs(θ)) of the table value', () => {
    expect(verifyEvaluation('sin(pi)', Math.sin(Math.PI), OPTS).verdict).toBe('proved');
    // Argument reduction: Math.sin(1000*Math.PI) is -3.2e-13, inside 4·EPSILON·1000π.
    const far = verifyEvaluation('sin(1000*pi)', Math.sin(1000 * Math.PI), OPTS);
    expect(status(far, 'value.specialAngle')).toBe('pass');
    expect(check(far, 'value.specialAngle')?.params).toStrictEqual({ exact: '0' });
    const deg = verifyEvaluation('sin(60)', Math.sqrt(3) / 2, DEG);
    expect(deg.verdict).toBe('proved');
    expect(check(deg, 'value.specialAngle')?.params).toStrictEqual({
      exact: '√3/2 ≈ 0.8660254038',
    });
  });

  it('between the tolerance and 1e3 times it the check is skipped inconclusive', () => {
    const tolerance = 4 * Number.EPSILON; // θ = π/6 < 1
    const r = verifyEvaluation('sin(30)', 0.5 + 3 * tolerance, DEG);
    expect(reason(r, 'value.specialAngle')).toBe('inconclusive');
    expect(r.verdict).not.toBe('refuted');
  });

  it('Math.tan(-8025*(Math.PI/180)) is never refuted (about twice the tolerance off)', () => {
    const r = verifyEvaluation('tan(-8025*pi/180)', Math.tan(-8025 * (Math.PI / 180)), OPTS);
    expect(r.verdict).not.toBe('refuted');
    expect(check(r, 'value.specialAngle')?.status).not.toBe('fail');
  });

  it.each([
    ['tan(90)', 'deg', 16331239353195370],
    ['tan(90)', 'deg', Number.POSITIVE_INFINITY],
    ['tan(270)', 'deg', Number.NEGATIVE_INFINITY],
    ['tan(pi/2)', 'rad', Math.tan(Math.PI / 2)],
  ] as const)(
    '%s in %s claimed %s fails structurally (tan is undefined there)',
    (expression, angleUnit, claimed) => {
      const fail = expectReproducingFail(
        expression,
        claimed,
        { now: () => 0, angleUnit },
        'value.specialAngle',
      );
      expect(fail.params).toStrictEqual({
        exact: 'undefined',
        actual: 'undefined',
        claimed: String(claimed),
      });
      expect(fail).toMatchObject({ witness: { kind: 'value', expected: 'undefined' } });
    },
  );

  // Final review A-3 (ruling 153): a NaN claim at a pole states no value, yet the pole branch fails every
  // claim; the Line's value view never shows NaN, and this pins today's verdict, not a new rule.
  it('tan(90) in deg claimed NaN is refuted by value.specialAngle (expected undefined, actual NaN)', () => {
    const r = verifyEvaluation('tan(90)', Number.NaN, DEG);
    expect(r.verdict).toBe('refuted');
    expect(r.checks.map((c) => [c.checkId, c.status === 'skipped' ? c.reason : c.status])).toEqual([
      ['value.exactRational', 'unsupported'],
      ['value.specialAngle', 'fail'],
      ['value.dualEvaluation', 'inconclusive'],
    ]);
    expect(check(r, 'value.specialAngle')).toMatchObject({
      witness: { kind: 'value', expected: 'undefined', actual: 'NaN' },
    });
  });

  it('a DEG claim far from the table value fails, and its witness reproduces by interval (d-truth 27)', () => {
    const fail = expectReproducingFail('sin(30)', -0.9880316240928618, DEG, 'value.specialAngle');
    expect(fail).toMatchObject({
      params: { exact: '1/2', actual: '1/2', claimed: '-0.9880316240928618' },
      witness: { kind: 'value', expected: '1/2', actual: '-0.9880316240928618' },
    });
  });

  it('applies to sin, cos and tan of k*pi/n in RAD and of multiples of 15 in DEG only', () => {
    expect(reason(verifyEvaluation('sin(1)', Math.sin(1), OPTS), 'value.specialAngle')).toBe(
      'unsupported',
    );
    expect(
      reason(verifyEvaluation('sin(10)', Math.sin(Math.PI / 18), DEG), 'value.specialAngle'),
    ).toBe('unsupported');
    expect(reason(verifyEvaluation('sec(pi)', -1, OPTS), 'value.specialAngle')).toBe('unsupported');
    expect(
      status(verifyEvaluation('cos(-3*pi/4)', -Math.SQRT2 / 2, OPTS), 'value.specialAngle'),
    ).toBe('pass');
    expect(
      status(verifyEvaluation('tan(5*pi/12)', 2 + Math.sqrt(3), OPTS), 'value.specialAngle'),
    ).toBe('pass');
  });

  it('a very large angle is skipped too-large: no table pass beyond 1e6 radians', () => {
    // 3*10^20 degrees is a multiple of 15; its tolerance would be 4.7e3, so any claim would pass.
    const r = verifyEvaluation('sin(3*10^20)', 0.9, DEG);
    expect(reason(r, 'value.specialAngle')).toBe('too-large');
    expect(check(r, 'value.specialAngle')?.params).toStrictEqual({ exact: '√3/2 ≈ 0.8660254038' }); // 3*10^20 ≡ 120 (mod 360)
    expect(r.verdict).toBe('unverified');
  });
});

describe('verifyEvaluation: value.dualEvaluation (spec:645)', () => {
  it('passes a claim inside a narrow enclosure (checked)', () => {
    const r = verifyEvaluation('sqrt(2)', Math.SQRT2, OPTS);
    expect(r.verdict).toBe('checked');
    const pass = check(r, 'value.dualEvaluation');
    expect(pass?.status).toBe('pass');
    expect(Object.keys(pass?.params ?? {}).sort()).toEqual(['hi', 'lo']);
  });

  it('a claim outside by less than 1e-6 relative is skipped inconclusive', () => {
    const r = verifyEvaluation('sqrt(2)', Math.SQRT2 * (1 + 1e-8), OPTS);
    expect(reason(r, 'value.dualEvaluation')).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
  });

  it('a wide enclosure is skipped unstable: sqrt(10^16+1) - 10^8 claimed 0', () => {
    const r = verifyEvaluation('sqrt(10^16+1) - 10^8', 0, OPTS);
    expect(reason(r, 'value.dualEvaluation')).toBe('unstable');
    expect(r.verdict).toBe('unverified');
  });

  it('fails beyond 1e-6 relative with an interval witness that reproduces', () => {
    const fail = expectReproducingFail('log(100)', 2, OPTS, 'value.dualEvaluation');
    expect(Object.keys(fail.params).sort()).toEqual(['claimed', 'hi', 'lo']);
    expect(fail).toMatchObject({ witness: { kind: 'value', actual: '2' } });
    if (fail.status === 'fail' && fail.witness.kind === 'value') {
      expect(fail.witness.expected).toBe(`[${fail.params['lo']}, ${fail.params['hi']}]`);
    }
    expectReproducingFail('sin(10^-10)', 0, OPTS, 'value.dualEvaluation');
  });

  it('ruling 108 j: a degree-mode sine of a tiny angle that is wrong in the fourth digit is refuted', () => {
    // 1.7451123734747543e-12 is wrong in the fourth digit: the value is 1.7453292519943296e-12, which the engine's
    // degree sine returns. The interval check refutes the wrong number and reads the engine's as checked.
    expectReproducingFail('sin(10^-10)', 1.7451123734747543e-12, DEG, 'value.dualEvaluation');
    const right = verifyEvaluation('sin(10^-10)', 1.7453292519943296e-12, DEG);
    expect(status(right, 'value.dualEvaluation')).toBe('pass');
    expect(right.verdict).toBe('checked');
  });

  it('skips erf as unsupported while the engine erf is the 1.5e-7 approximation', () => {
    const r = verifyEvaluation('erf(1)', 0.8427007929497149, OPTS);
    expect(reason(r, 'value.dualEvaluation')).toBe('unsupported');
    expect(r.verdict).toBe('unverified');
  });

  it('csc(pi), cot(pi) and 1/sin(pi) at the engine values are skipped unstable (pole in the enclosure)', () => {
    for (const [expression, claimed] of [
      ['csc(pi)', 8165619676597685],
      ['cot(pi)', -8165619676597685],
      ['1/sin(pi)', 8165619676597685],
    ] as const) {
      const r = verifyEvaluation(expression, claimed, OPTS);
      expect(reason(r, 'value.dualEvaluation')).toBe('unstable');
      expect(r.verdict).toBe('unverified');
    }
  });
});

describe('verifyEvaluation: entry, assumptions, budget (spec 3.6, P6, P8)', () => {
  it('a parse error gives one check, skipped unsupported, and readAs the raw text', () => {
    const r = verifyEvaluation('2 +', 2, OPTS);
    expect(r.checks).toStrictEqual([
      {
        checkId: 'value.dualEvaluation',
        obligations: ['value.equals'],
        strength: 'numeric',
        params: {},
        status: 'skipped',
        reason: 'unsupported',
      },
    ]);
    expect(r).toMatchObject({ readAs: '2 +', verdict: 'unverified', seed: 'evaluate|2 +|2' });
    expect(r.assumptions).toStrictEqual([{ id: 'domain.real', params: {} }]);
  });

  it('a free variable or a bad tolerance skips every check unsupported', () => {
    for (const r of [
      verifyEvaluation('x + 1', 2, OPTS),
      verifyEvaluation('1 + 1', 2, { now: () => 0, tolerance: 1e-3 }),
    ]) {
      expect(r.checks.map((c) => (c.status === 'skipped' ? c.reason : c.status))).toEqual([
        'unsupported',
        'unsupported',
        'unsupported',
      ]);
      expect(r.verdict).toBe('unverified');
    }
  });

  it('records the angle unit for trig, log.natural for log, and precision.float64 when the interval check ran', () => {
    const ids = (r: Receipt) => r.assumptions.map((a) => a.id);
    expect(ids(verifyEvaluation('sin(30)', 0.49999999999999994, DEG))).toEqual([
      'angle.degrees',
      'domain.real',
      'precision.float64',
    ]);
    expect(ids(verifyEvaluation('sin(pi)', Math.sin(Math.PI), OPTS))).toEqual([
      'angle.radians',
      'domain.real',
      'precision.float64',
    ]);
    expect(ids(verifyEvaluation('log(100)', Math.log(100), OPTS))).toEqual([
      'log.natural',
      'domain.real',
      'precision.float64',
    ]);
    expect(ids(verifyEvaluation('erf(1)', 0.8427007929497149, OPTS))).toEqual(['domain.real']);
  });

  it('budgetMs 0 skips every check as budget (the verdict is unverified)', () => {
    const r = verifyEvaluation('0.1 + 0.2', 0.1 + 0.2, { now: () => 0, budgetMs: 0 });
    expect(r.checks.map((c) => (c.status === 'skipped' ? c.reason : c.status))).toEqual([
      'budget',
      'budget',
      'budget',
    ]);
    expect(r.verdict).toBe('unverified');
  });

  it('is deterministic apart from elapsedMs (P6)', () => {
    const strip = (r: Receipt) => JSON.stringify({ ...r, elapsedMs: 0 });
    expect(strip(verifyEvaluation('sin(45)', Math.SQRT1_2, DEG))).toBe(
      strip(verifyEvaluation('sin(45)', Math.SQRT1_2, DEG)),
    );
  });

  it('requests every obligation its checks cover (ledger d-truth 3)', () => {
    for (const r of [
      verifyEvaluation('7/2', 3.6, OPTS),
      verifyEvaluation('tan(90)', Number.POSITIVE_INFINITY, DEG),
      verifyEvaluation('sqrt(2)', Math.SQRT2, OPTS),
      verifyEvaluation('2 +', 2, OPTS),
    ]) {
      const requested = new Set(r.obligations.map((o) => o.id));
      for (const c of r.checks)
        for (const id of c.obligations) expect(requested.has(id)).toBe(true);
    }
  });
});

describe('certifiedValue (the value view display, spec 3.9.3)', () => {
  it('gives the fraction and the exact decimal for value.exactRational', () => {
    expect(certifiedValue('0.1 + 0.2', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '3/10',
      plain: '0.3',
      rounded: false,
    });
    expect(certifiedValue('(10^16 + 1) - 10^16', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '1',
      plain: '1',
      rounded: false,
    });
  });

  it('gives the closed form and the table value for value.specialAngle', () => {
    expect(certifiedValue('sin(60)', 'deg', 'value.specialAngle')).toStrictEqual({
      exact: '√3/2',
      plain: String(Math.sqrt(3) / 2),
      rounded: true,
    });
    expect(certifiedValue('sin(pi)', 'rad', 'value.specialAngle')).toStrictEqual({
      exact: '0',
      plain: '0',
      rounded: false,
    });
  });

  it('shows the exact decimal beside =, and marks a value it cannot show exactly rounded (rulings 117, 120)', () => {
    // An integer past 2^53 prints its digits, not its float (9007199254740992).
    expect(certifiedValue('9007199254740992 + 1', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '9007199254740993',
      plain: '9007199254740993',
      rounded: false,
    });
    expect(certifiedValue('10^29 + 1', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '100000000000000000000000000001',
      plain: '100000000000000000000000000001',
      rounded: false,
    });
    // A terminating decimal of at most 40 characters is exact, its sign included.
    expect(certifiedValue('1/8', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '1/8',
      plain: '0.125',
      rounded: false,
    });
    expect(certifiedValue('-1/8', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '-1/8',
      plain: '-0.125',
      rounded: false,
    });
    expect(certifiedValue('(2^53 + 1)/10', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '9007199254740993/10',
      plain: '900719925474099.3',
      rounded: false,
    });
    // The exact decimal is written without an exponent (ruling 120), the float's form is not used.
    expect(certifiedValue('10^-10', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '1/10000000000',
      plain: '0.0000000001',
      rounded: false,
    });
    expect(certifiedValue('2^53 + 0.5', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '18014398509481985/2',
      plain: '9007199254740992.5',
      rounded: false,
    });
    // A repeating decimal, or one longer than 40 characters, shows a float within 1 ulp of q
    // (`toNumber`, `verify/rational.ts:89`), rounded.
    expect(certifiedValue('1/3', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '1/3',
      plain: '0.3333333333333333',
      rounded: true,
    });
    expect(certifiedValue('2^-60', 'rad', 'value.exactRational')).toStrictEqual({
      exact: '1/1152921504606846976',
      plain: String(2 ** -60),
      rounded: true,
    });
    // A table value: irrational is rounded, rational is exact.
    expect(certifiedValue('sin(60)', 'deg', 'value.specialAngle')?.rounded).toBe(true);
    expect(certifiedValue('sin(30)', 'deg', 'value.specialAngle')).toStrictEqual({
      exact: '1/2',
      plain: '0.5',
      rounded: false,
    });
  });

  it('is null where the check does not apply', () => {
    expect(certifiedValue('sin(30)', 'deg', 'value.exactRational')).toBeNull();
    expect(certifiedValue('sqrt(2)', 'rad', 'value.specialAngle')).toBeNull();
    expect(certifiedValue('tan(90)', 'deg', 'value.specialAngle')).toBeNull();
    expect(certifiedValue('2 +', 'rad', 'value.exactRational')).toBeNull();
  });
});
