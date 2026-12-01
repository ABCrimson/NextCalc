import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type SolveResult, solve } from '../solver/solve';
import { type RootsClaim, verifyRoots } from './roots';

const OPTS = { now: () => 0 } as const;
/** Fixed fast-check seed (the repository's property-test convention), so every run draws the same cases. */
const SEED = 20261116;

/** Integer coefficients a0..an of the product of (x - r). */
function expand(roots: readonly number[]): number[] {
  let c = [1];
  for (const r of roots) {
    const next = Array.from({ length: c.length + 1 }, () => 0);
    c.forEach((a, i) => {
      next[i + 1] = (next[i + 1] ?? 0) + a;
      next[i] = (next[i] ?? 0) - r * a;
    });
    c = next;
  }
  return c;
}

/** The expanded equation text, e.g. 'x^3 + (-3)*x^2 + (2)*x = 0'. */
function equationText(roots: readonly number[]): string {
  const c = expand(roots);
  const terms: string[] = [];
  for (let k = c.length - 1; k >= 0; k--) {
    const a = c[k] ?? 0;
    if (a === 0) continue;
    const power = k === 1 ? 'x' : `x^${k}`;
    terms.push(k === 0 ? `(${a})` : a === 1 ? power : `(${a})*${power}`);
  }
  return `${terms.join(' + ')} = 0`;
}

const distinct = (xs: readonly number[]): number[] => [...new Set(xs)];
const claimOf = (values: readonly number[]): RootsClaim => ({
  kind: 'set',
  roots: values.map((value) => ({ value })),
  complete: true,
});
const r8 = fc.integer({ min: -8, max: 8 });

describe('roots properties (6.1)', () => {
  it('(a) the exact distinct roots of an integer cubic are proved', async () => {
    await fc.assert(
      fc.property(r8, r8, r8, (a, b, c) => {
        const r = verifyRoots(equationText([a, b, c]), 'x', claimOf(distinct([a, b, c])), OPTS);
        expect(r.verdict).toBe('proved');
      }),
      { seed: SEED, numRuns: 500 },
    );
  }, 60_000);

  it('(b) dropping one distinct root is refuted by roots.sturmCount', async () => {
    await fc.assert(
      fc.property(r8, r8, r8, fc.nat(), (a, b, c, k) => {
        const roots = distinct([a, b, c]);
        const kept = roots.filter((_, i) => i !== k % roots.length);
        const r = verifyRoots(equationText([a, b, c]), 'x', claimOf(kept), OPTS);
        expect(r.verdict).toBe('refuted');
        expect(r.checks.find((x) => x.checkId === 'roots.sturmCount')?.status).toBe('fail');
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 60_000);

  it('(c) p/q is proved for q*x - p = 0 with q <= 12', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: -60, max: 60 }), fc.integer({ min: 1, max: 12 }), (p, q) => {
        const r = verifyRoots(`${q}*x - (${p}) = 0`, 'x', claimOf([p / q]), OPTS);
        expect(r.verdict).toBe('proved');
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 60_000);

  it('(d) a root moved by 1e-3 * max(1, abs(r)) is refuted', async () => {
    await fc.assert(
      fc.property(r8, r8, r8, fc.nat(), (a, b, c, k) => {
        const roots = distinct([a, b, c]);
        const i = k % roots.length;
        const moved = roots.map((r, j) => (j === i ? r + 1e-3 * Math.max(1, Math.abs(r)) : r));
        expect(verifyRoots(equationText([a, b, c]), 'x', claimOf(moved), OPTS).verdict).toBe(
          'refuted',
        );
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 60_000);

  it('(e) solve() on every (x - r1)^2 (x - r2) with r1 != r2 in [-8, 8] is complete and never refuted', () => {
    const refuted: string[] = [];
    for (let r1 = -8; r1 <= 8; r1++) {
      for (let r2 = -8; r2 <= 8; r2++) {
        if (r1 === r2) continue;
        const equation = equationText([r1, r1, r2]);
        // Rulings 2 and 7: the claim is solve()'s own SolveResult (its kind and complete).
        const answer = solve(equation, 'x');
        // A cubic with real integer roots has a closed form: an incomplete answer is a producer
        // regression the verifier would not see as a refutation.
        if (answer.kind === 'set' && !answer.complete) refuted.push(`${equation} -> incomplete`);
        const receipt = verifyRoots(equation, 'x', answer, OPTS);
        if (receipt.verdict === 'refuted') refuted.push(`${equation} -> ${receipt.claim}`);
      }
    }
    expect(refuted).toEqual([]);
  }, 60_000);

  it('(f) solve() on every (x - r)^3 (x - s) is never refuted by exactIsolation or substitute', () => {
    const verifierBugs: string[] = [];
    const producerBugs: string[] = [];
    for (let r = -6; r <= 6; r++) {
      for (let s = -6; s <= 6; s++) {
        if (r === s) continue;
        const equation = equationText([r, r, r, s]);
        let result: SolveResult;
        try {
          result = solve(equation, 'x');
        } catch (error) {
          producerBugs.push(`${equation}: solve threw ${String(error)}`);
          continue;
        }
        const receipt = verifyRoots(equation, 'x', result, OPTS);
        if (result.kind === 'set') {
          for (const t of [r, s]) {
            const near = result.roots.some(
              ({ value }) =>
                typeof value === 'number' && Math.abs(value - t) <= 1e-4 * Math.max(1, Math.abs(t)),
            );
            if (!near) producerBugs.push(`${equation} -> ${receipt.claim}: no value near ${t}`);
          }
        } else {
          producerBugs.push(
            `${equation} -> ${receipt.claim}: ${result.kind}, no value near ${r} or ${s}`,
          );
        }
        for (const check of receipt.checks.filter((c) => c.status === 'fail')) {
          const line = `${equation} -> ${receipt.claim}: ${check.checkId}`;
          if (check.checkId === 'roots.exactIsolation' || check.checkId === 'roots.substitute')
            verifierBugs.push(line);
          else producerBugs.push(line);
        }
      }
    }
    if (producerBugs.length > 0)
      process.stdout.write(`producer bugs (file each one):\n${producerBugs.join('\n')}\n`);
    expect(verifierBugs).toEqual([]);
  }, 60_000);
});
