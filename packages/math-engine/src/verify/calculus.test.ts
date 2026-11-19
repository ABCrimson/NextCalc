/**
 * verifyDerivative (spec 3.6.2 rows derivative.polynomialIdentity and derivative.dualNumber, 3.7, C1-C3).
 * Every fail this file produces has its witness re-evaluated by its route, without calling the verifier:
 * the exact derivative polynomial and the claim, each evaluated in rational arithmetic at the witness point.
 */
import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser';
import { verifyDerivative } from './calculus';
import { formatRational } from './format';
import { polyDerivative, polyEval, polyFromAst } from './poly';
import { cmp, evalRational, mul, type Rational, rat, sub } from './rational';
import type { CheckOutcome, Receipt, VerifyOptions, Witness } from './types';

/** A fixed clock: the budget never runs out, so every verdict is the same on any machine. */
const OPTS: VerifyOptions = { now: () => 0 };

const check = (receipt: Receipt, id: CheckOutcome['checkId']): CheckOutcome => {
  const found = receipt.checks.find((c) => c.checkId === id);
  if (found === undefined) throw new Error(`no ${id} in the receipt`);
  return found;
};
const statusOf = (c: CheckOutcome): string =>
  c.status === 'skipped' ? `skipped:${c.reason}` : c.status;

/**
 * C2 by route: re-evaluates a derivative.polynomialIdentity fail witness exactly. The derivative of f is
 * built by poly.ts and evaluated at the witness point; the claim is evaluated by evalRational on its own
 * AST; they must differ by more than 1e-6 * max(1, abs of either side), as the witness says.
 */
function expectWitnessReproduces(
  f: string,
  claimed: string,
  variable: string,
  witness: Witness,
): void {
  if (witness.kind !== 'point') throw new Error(`expected a point witness, got ${witness.kind}`);
  const fp = polyFromAst(parse(f));
  if (fp === null) throw new Error(`${f} is not a polynomial`);
  const at = Object.fromEntries(
    Object.entries(witness.at).map(([name, k]): [string, Rational] => [name, rat(BigInt(k))]),
  );
  const derivative = polyEval(polyDerivative(fp, variable), at);
  const claim = evalRational(parse(claimed), at);
  if (claim === null) throw new Error(`${claimed} is not rational-evaluable at the witness`);
  expect(formatRational(derivative)).toBe(witness.expected);
  expect(formatRational(claim)).toBe(witness.actual);
  const abs = (q: Rational): Rational => (q.n < 0n ? rat(-q.n, q.d) : q);
  const big = [rat(1n), abs(derivative), abs(claim)].reduce((m, q) => (cmp(q, m) > 0 ? q : m));
  expect(cmp(abs(sub(derivative, claim)), mul(rat(1n, 1_000_000n), big))).toBe(1);
}

describe('verifyDerivative: the receipt (spec 3.4, 3.6.2)', () => {
  it('records the operation, input, claim, readAs, obligation and the default seed', () => {
    const receipt = verifyDerivative('x^2', '2 * x', 'x', OPTS);
    expect(receipt).toMatchObject({
      v: 1,
      operation: 'differentiate',
      input: { f: 'x^2', variable: 'x' },
      claim: '2*x',
      readAs: 'x^2',
      verdict: 'proved',
      obligations: [{ id: 'derivative.equals', verdict: 'proved' }],
      seed: 'differentiate|x^2|2*x',
    });
    expect(receipt.checks.map((c) => c.checkId)).toEqual([
      'derivative.polynomialIdentity',
      'derivative.dualNumber',
    ]);
    expect(receipt.assumptions.map((a) => a.id)).toEqual([
      'domain.real',
      'domain.common',
      'precision.float64',
    ]);
  });

  it('gives a receipt whose only check is skipped unsupported for unreadable input (E2)', () => {
    for (const [f, claimed, variable] of [
      ['x^2 +', '2*x', 'x'],
      ['x^2', '2*x +', 'x'],
      ['x^2', '2*x', '2x'],
      ['', '0', 'x'],
    ] as const) {
      const receipt = verifyDerivative(f, claimed, variable, OPTS);
      expect(receipt.verdict).toBe('unverified');
      expect(receipt.checks).toHaveLength(1);
      expect(statusOf(check(receipt, 'derivative.polynomialIdentity'))).toBe('skipped:unsupported');
      expect(receipt.assumptions).toEqual([{ id: 'domain.real', params: {} }]);
    }
  });

  it('skips both checks for a bad tolerance or window, for an AST over the entry cap, and past the budget', () => {
    const badTolerance = verifyDerivative('x^2', '2*x', 'x', { ...OPTS, tolerance: 1e-3 });
    expect(badTolerance.checks.map(statusOf)).toEqual([
      'skipped:unsupported',
      'skipped:unsupported',
    ]);
    const badWindow = verifyDerivative('x^2', '2*x', 'x', { ...OPTS, domain: [1, 1] });
    expect(badWindow.checks.map(statusOf)).toEqual(['skipped:unsupported', 'skipped:unsupported']);
    const huge = Array.from({ length: 600 }, () => 'x').join(' + ');
    const tooLarge = verifyDerivative(huge, '600', 'x', OPTS);
    expect(tooLarge.checks.map(statusOf)).toEqual(['skipped:too-large', 'skipped:too-large']);
    const spent = verifyDerivative('x^2', '2*x', 'x', { now: () => 0, budgetMs: 0 });
    expect(spent.verdict).toBe('unverified');
    expect(spent.checks.map(statusOf)).toEqual(['skipped:budget', 'skipped:budget']);
  });

  it('reads an input with a literal the float cannot hold as unverified, whole (rulings 111, 112 and 115)', () => {
    const ALL_UNSUPPORTED = ['skipped:unsupported', 'skipped:unsupported'];
    // Each literal below spells a decimal that is not the shortest round-trip decimal of its float (ruling 112).
    // In the claim: the float reads 2, so without the guard the exact route proves, and the dual check
    // checks, a claim that is not 2*x (a false Proved, scratch probe of 2026-11-18).
    const inClaim = verifyDerivative('x^2', '2.0000000000000001*x', 'x', OPTS);
    expect(inClaim.checks.map(statusOf)).toEqual(ALL_UNSUPPORTED);
    expect(inClaim.verdict).toBe('unverified');
    // In f: the float reads 1e16, so the exact route would prove 2e16*x; the true derivative is
    // 20000000000000002*x.
    const inF = verifyDerivative('10000000000000001*x^2', '20000000000000000*x', 'x', OPTS);
    expect(inF.checks.map(statusOf)).toEqual(ALL_UNSUPPORTED);
    expect(inF.verdict).toBe('unverified');
    // Ruling 115 (P2): the name x0e is read whole, so its 0e does not take the next literal as an exponent
    // and 10000000000000001 is still read; a scan of digit runs saw one literal 0e+10000000000000001 and
    // let the exact route prove 2e16*x.
    const nameThenExponent = verifyDerivative(
      'x0e+10000000000000001*x^2',
      '20000000000000000*x',
      'x',
      OPTS,
    );
    expect(nameThenExponent.checks.map(statusOf)).toEqual(ALL_UNSUPPORTED);
    expect(nameThenExponent.verdict).toBe('unverified');
    // Ruling 115 (P3): a quoted string is never exact. This one spells 10000000000000001 in \u escapes,
    // which mathjs decodes and the kernels read with Number(); a scan of digit runs saw only 0031 and 0030
    // and the exact route proved 2e16*x (seat I, finding Ir-1).
    const BACKSLASH = String.fromCharCode(92);
    const escaped = [...'10000000000000001'].map((d) => `${BACKSLASH}u003${d}`).join('');
    const quoted = verifyDerivative(`"${escaped}"*x^2`, '20000000000000000*x', 'x', OPTS);
    expect(quoted.checks.map(statusOf)).toEqual(ALL_UNSUPPORTED);
    expect(quoted.verdict).toBe('unverified');
    // Tested before any check runs: it outranks too-large and a spent budget.
    const hugeInexact = `${Array.from({ length: 600 }, () => 'x').join(' + ')} + 0.30000000000000001`;
    expect(verifyDerivative(hugeInexact, '1', 'x', OPTS).checks.map(statusOf)).toEqual(
      ALL_UNSUPPORTED,
    );
    const spentInexact = verifyDerivative('x^2', '2.0000000000000001*x', 'x', {
      now: () => 0,
      budgetMs: 0,
    });
    expect(spentInexact.checks.map(statusOf)).toEqual(ALL_UNSUPPORTED);
  });
});

describe('derivative.polynomialIdentity (exact, spec 3.6.2)', () => {
  it('passes equal normal forms with params {} and proves the receipt', () => {
    const receipt = verifyDerivative('x^3 - 3*x^2 + 2*x', '3*x^2 - 6*x + 2', 'x', OPTS);
    expect(receipt.verdict).toBe('proved');
    expect(check(receipt, 'derivative.polynomialIdentity')).toMatchObject({
      status: 'pass',
      strength: 'exact',
      obligations: ['derivative.equals'],
      params: {},
    });
    expect(check(receipt, 'derivative.polynomialIdentity').params).toEqual({});
    expect(verifyDerivative('a*x^2 + b*x', '2*a*x + b', 'x', OPTS).verdict).toBe('proved');
  });

  it('skips inconclusive under the float-literal rule, and the dual check decides (fixture row 16)', () => {
    // Every literal here is the shortest round-trip decimal of its float, so the guard of rulings 111 and
    // 112 lets both checks run. 9.99999999999999 differs from 10 by 1e-15 relative.
    const nearlyEqual = verifyDerivative('5*x^2', '9.99999999999999*x', 'x', OPTS);
    expect(statusOf(check(nearlyEqual, 'derivative.polynomialIdentity'))).toBe(
      'skipped:inconclusive',
    );
    expect(statusOf(check(nearlyEqual, 'derivative.dualNumber'))).toBe('pass');
    expect(nearlyEqual.verdict).toBe('checked');
    expect(verifyDerivative('0.1*x^3 + 0.2*x^3', '0.9*x^2', 'x', OPTS).verdict).toBe('proved');
    // Row 16 (spec:184): the engine's own claim has 16 significant digits, and they are the shortest
    // round-trip decimal of its float, so it is exact by ruling 112: checked, never refuted.
    const folded = verifyDerivative(
      '0.1*x^3 + 0.2*x^3',
      '(0.9000000000000001 * (x)^(2))',
      'x',
      OPTS,
    );
    expect(statusOf(check(folded, 'derivative.polynomialIdentity'))).toBe('skipped:inconclusive');
    expect(statusOf(check(folded, 'derivative.dualNumber'))).toBe('pass');
    expect(folded.verdict).toBe('checked');
  });

  it('fails a differing pair at the first exact witness point past 1e-6, with the E4 params', () => {
    const receipt = verifyDerivative('x^2', '2*x + 1', 'x', OPTS);
    expect(receipt.verdict).toBe('refuted');
    const fail = check(receipt, 'derivative.polynomialIdentity');
    expect(fail).toMatchObject({
      status: 'fail',
      params: { x: '0', actual: '0', claimed: '1' },
      witness: { kind: 'point', at: { x: 0 }, expected: '0', actual: '1' },
    });
    if (fail.status === 'fail') expectWitnessReproduces('x^2', '2*x + 1', 'x', fail.witness);
  });

  it('refutes d/dx 10^-10*x^2 claimed 0 at x = 5001 (fixture row 17)', () => {
    const receipt = verifyDerivative('10^-10*x^2', '0', 'x', OPTS);
    expect(receipt.verdict).toBe('refuted');
    const fail = check(receipt, 'derivative.polynomialIdentity');
    expect(fail).toMatchObject({
      status: 'fail',
      params: { x: '5001', actual: '5001/5000000000', claimed: '0' },
      witness: { kind: 'point', at: { x: 5001 }, expected: '5001/5000000000', actual: '0' },
    });
    if (fail.status === 'fail') expectWitnessReproduces('10^-10*x^2', '0', 'x', fail.witness);
    // The dual check sees the same disagreement and, having no enclosure, never fails (C1).
    expect(statusOf(check(receipt, 'derivative.dualNumber'))).toBe('skipped:inconclusive');
  });

  it('searches several variables by max-norm, and skips past 3 variables', () => {
    const receipt = verifyDerivative('a*x^2 + b*x', '2*a*x', 'x', OPTS);
    const fail = check(receipt, 'derivative.polynomialIdentity');
    expect(fail).toMatchObject({
      status: 'fail',
      params: { x: '-1', actual: '1', claimed: '2' },
      witness: { kind: 'point', at: { a: -1, b: -1, x: -1 } },
    });
    if (fail.status === 'fail') expectWitnessReproduces('a*x^2 + b*x', '2*a*x', 'x', fail.witness);
    const wide = verifyDerivative('a*b*c*d*x', 'a*b*c*d + 1', 'x', OPTS);
    expect(statusOf(check(wide, 'derivative.polynomialIdentity'))).toBe('skipped:inconclusive');
    expect(wide.verdict).toBe('unverified');
  });

  it('skips unsupported for a non-polynomial side and too-large past the polynomial caps', () => {
    const trig = verifyDerivative('sin(x)^2', '2*sin(x)*cos(x)', 'x', OPTS);
    expect(statusOf(check(trig, 'derivative.polynomialIdentity'))).toBe('skipped:unsupported');
    const big = verifyDerivative('x^65', '65*x^64', 'x', OPTS);
    expect(statusOf(check(big, 'derivative.polynomialIdentity'))).toBe('skipped:too-large');
  });
});

describe('derivative.dualNumber (numeric, never fails: spec 3.6.2, 3.7 (b), C1)', () => {
  it('passes at 24 probes on [-5, 5] with exactly the E4 params', () => {
    const receipt = verifyDerivative('x^2', '2*x', 'x', OPTS);
    expect(check(receipt, 'derivative.dualNumber')).toMatchObject({
      status: 'pass',
      strength: 'numeric',
      obligations: ['derivative.equals'],
      samples: 24,
      params: { samples: 24, lo: '-5', hi: '5' },
    });
    expect(check(receipt, 'derivative.dualNumber').params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
    });
    const narrowed = verifyDerivative('x^2', '2*x', 'x', {
      ...OPTS,
      domain: [1, 2],
      tolerance: 1e-7,
    });
    expect(check(narrowed, 'derivative.dualNumber').params).toMatchObject({ lo: '1', hi: '2' });
    expect(check(narrowed, 'derivative.dualNumber').params).toHaveProperty('tolerance');
  });

  it('checks d/dx sin(x)^2 = 2*sin(x)*cos(x) (fixture row 18) and records radians', () => {
    const receipt = verifyDerivative('sin(x)^2', '2*sin(x)*cos(x)', 'x', OPTS);
    expect(receipt.verdict).toBe('checked');
    expect(receipt.assumptions.map((a) => a.id)).toContain('angle.radians');
  });

  it('drops the points outside the domain of f, needs 8 clean points and records domain.common', () => {
    const ln = verifyDerivative('ln(x)', '1/x', 'x', OPTS);
    expect(ln.verdict).toBe('checked');
    const dual = check(ln, 'derivative.dualNumber');
    // x <= 0 is outside the domain of ln, where the dual's derivative part 1/x is still finite.
    expect(dual.samples ?? 0).toBeGreaterThanOrEqual(8);
    expect(dual.samples ?? 24).toBeLessThan(24);
    expect(ln.assumptions.map((a) => a.id)).toContain('domain.common');
    const outside = verifyDerivative('sqrt(x - 10)', '1/(2*sqrt(x - 10))', 'x', OPTS);
    expect(check(outside, 'derivative.dualNumber')).toMatchObject({
      status: 'skipped',
      reason: 'insufficient-samples',
      samples: 0,
    });
  });

  it('never fails, however large the disagreement (C1)', () => {
    for (const [f, claimed] of [
      ['sin(x)', '-cos(x)'],
      ['sin(x)', '1000*cos(x)'],
      ['exp(x)', 'exp(x) + 1'],
      ['ln(x)', 'x'],
    ] as const) {
      const receipt = verifyDerivative(f, claimed, 'x', OPTS);
      expect(receipt.verdict).toBe('unverified');
      expect(statusOf(check(receipt, 'derivative.dualNumber'))).toBe('skipped:inconclusive');
      expect(receipt.checks.some((c) => c.status === 'fail')).toBe(false);
    }
  });

  it('counts an agreement only where f and the claim are localized (rulings 116 and 122)', () => {
    // Every literal is exact (ruling 112), but x + 10^20 - 10^20 is 0 in float64 at every probe, so the
    // dual number of f reads 1 where the derivative is cos(x): without the rule this reads checked.
    const absorbed = verifyDerivative('sin(x + 10^20 - 10^20)', '1', 'x', OPTS);
    expect(statusOf(check(absorbed, 'derivative.dualNumber'))).toBe('skipped:inconclusive');
    expect(absorbed.verdict).toBe('unverified');
    for (const [f, claimed] of [
      // A small factor brings the root's enclosure under the floor of 1; the absorbed node stays wide.
      ['10^-6*sin(x + 10^20 - 10^20)', '10^-6'],
      // The same absorption in the claim: cos(x + 10^20 - 10^20) reads 1, the dual number of x ...
      ['x', 'cos(x + 10^20 - 10^20)'],
      // ... and behind a small factor, where only the inner node of the claim is wide.
      ['x', '1 + 10^-6*sin(x + 10^20 - 10^20)'],
      // Every value is tight relative to its size; the dual part loses 2x to cancellation.
      ['(x + 10^20)*(x - 10^20) + sin(x)', 'cos(x)'],
      // Ruling 122: every node is tight and the claim's value is cos(x) + 100, but the cancelling pair makes
      // the term scale T 2e11, so approxEqual alone admits it; the claim's value is outside the band.
      ['sin(x)', 'cos(x) + 100 + 10^11 - 10^11'],
      // ... and from f's side: T sums the derivative parts 10^6 and 10^6 of the cancelling terms.
      ['10^6*x - 10^6*x + sin(x)', 'cos(x) + 0.01'],
    ] as const) {
      const receipt = verifyDerivative(f, claimed, 'x', OPTS);
      expect(statusOf(check(receipt, 'derivative.dualNumber'))).toBe('skipped:inconclusive');
      expect(receipt.verdict).toBe('unverified');
    }
  });

  it('makes a would-be pass inconclusive for floor, ceil and round (3.7)', () => {
    const receipt = verifyDerivative('floor(x)', '0', 'x', OPTS);
    expect(statusOf(check(receipt, 'derivative.dualNumber'))).toBe('skipped:inconclusive');
    expect(receipt.verdict).toBe('unverified');
  });

  it('compares in the angle unit it is given', () => {
    const deg = verifyDerivative('sin(x)', 'cos(x)', 'x', { ...OPTS, angleUnit: 'deg' });
    expect(deg.verdict).toBe('unverified');
    expect(deg.assumptions.map((a) => a.id)).toContain('angle.degrees');
    expect(verifyDerivative('sin(x)', 'cos(x)', 'x', OPTS).verdict).toBe('checked');
  });
});
