import { describe, expect, it } from 'vitest';
import { createDefaultTemplateEngine } from '../problems/templates';
import { solve } from '../solver/solve';
import { verifyRoots } from './roots';

const OPTS = { now: () => 0 } as const;

describe('corpus guard (6.1): verified answer keys are never refuted', () => {
  it('2*x^2 - 3*x - 5 = 0 from test/competitive-accuracy.test.ts (test 01a)', () => {
    const equation = '2*x^2 - 3*x - 5 = 0';
    const r = verifyRoots(equation, 'x', solve(equation, 'x'), OPTS);
    expect(r.verdict).not.toBe('refuted');
  });

  it('every solutions template over seeds 1..200', () => {
    const engine = createDefaultTemplateEngine();
    const ids = engine
      .getAll()
      .filter(
        (t) =>
          t.canonical !== undefined &&
          t.canonical(engine.generate(t.id, 1).parameters).kind === 'solutions',
      )
      .map((t) => t.id);
    expect(ids.length).toBeGreaterThan(0);
    const refuted: string[] = [];
    let verified = 0;
    for (const id of ids) {
      for (let seed = 1; seed <= 200; seed++) {
        const graded = engine.generate(id, seed).graded;
        if (graded?.kind !== 'solutions') continue;
        verified++;
        const claim = {
          kind: 'set',
          roots: graded.values.map((value) => ({ value })),
          complete: true,
        } as const;
        const r = verifyRoots(graded.equation, graded.variable, claim, OPTS);
        if (r.verdict === 'refuted') {
          const failing = r.checks.filter((c) => c.status === 'fail').map((c) => c.checkId);
          refuted.push(
            `${id} seed ${seed}: ${graded.equation} -> ${r.claim} (${failing.join(', ')})`,
          );
        }
      }
    }
    expect(verified).toBeGreaterThan(0);
    expect(refuted).toEqual([]);
  }, 120_000);
});
