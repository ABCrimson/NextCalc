import { describe, expect, it } from 'vitest';
import { type RootsClaim, verifyRoots } from './roots';

/** A clock that advances 10 ms on every call: 0, 10, 20, ... */
function steppingClock(): { readonly now: () => number; readonly calls: () => number } {
  let t = -10;
  let n = 0;
  return {
    now: () => {
      n++;
      t += 10;
      return t;
    },
    calls: () => n,
  };
}

const CUBIC = 'x^3 - 3x^2 + 2x = 0';
const COMPLETE: RootsClaim = {
  kind: 'set',
  roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
  complete: true,
};

describe('budget (3.7, P8)', () => {
  it('skips every check from the first one that starts after the deadline', () => {
    const clock = steppingClock();
    const r = verifyRoots(CUBIC, 'x', COMPLETE, { now: clock.now, budgetMs: 25 });
    // roots.substitute reads skipped 'budget': its pass on roots.members lost roots.exactIsolation
    // to the budget, and verifyRoots re-emits such a numeric pass as a budget skip (ruling 63).
    expect(r.checks.map((c) => [c.checkId, c.status === 'skipped' ? c.reason : c.status])).toEqual([
      ['roots.finite', 'pass'],
      ['roots.substitute', 'budget'],
      ['roots.exactIsolation', 'budget'],
      ['roots.sturmCount', 'budget'],
    ]);
    expect(r.verdict).toBe('unverified');
    expect(r.elapsedMs).toBe(40);
    expect(clock.calls()).toBe(5);
  });

  it('latches: now() is read at entry, once per step until the budget hits, and at the end', () => {
    // Four steps apply to the cubic with a complete set (roots.finite, roots.substitute,
    // roots.exactIsolation, roots.sturmCount). The counts are asserted for the cubic because the
    // number of applicable steps depends on the claim and the equation. `budgetHit ||=
    // clock.exhausted()` short-circuits, so once the budget latches no read happens before the
    // final elapsed().
    const readsFor = (budgetMs: number): number => {
      const clock = steppingClock();
      verifyRoots(CUBIC, 'x', COMPLETE, { now: clock.now, budgetMs });
      return clock.calls();
    };
    expect(readsFor(0)).toBe(3); // entry, the first step (hits), the end
    expect(readsFor(25)).toBe(5); // entry, three steps (the third hits at 30), the end
    expect(readsFor(Number.POSITIVE_INFINITY)).toBe(6); // entry, four steps, the end
  });

  it('never passes a check after a budget skip', () => {
    for (const budgetMs of [5, 15, 25, 35, 45]) {
      const r = verifyRoots(CUBIC, 'x', COMPLETE, { now: steppingClock().now, budgetMs });
      const first = r.checks.findIndex((c) => c.status === 'skipped' && c.reason === 'budget');
      if (first >= 0) {
        expect(
          r.checks.slice(first).every((c) => c.status === 'skipped' && c.reason === 'budget'),
        ).toBe(true);
      }
    }
  });

  it.each<[string, RootsClaim]>([
    ['a complete set', COMPLETE],
    ['allReals', { kind: 'allReals' }],
    ['none', { kind: 'none' }],
  ])('budgetMs 0 skips every check of %s and is never proved (acceptance 7)', (_name, claim) => {
    const r = verifyRoots(CUBIC, 'x', claim, { now: () => 0, budgetMs: 0 });
    expect(r.checks.length).toBeGreaterThan(0);
    expect(r.checks.every((c) => c.status === 'skipped' && c.reason === 'budget')).toBe(true);
    expect(r.verdict).toBe('unverified');
  });

  it('a budget skip of an exact check never turns rule 1a unverified into refuted (P6)', () => {
    const c: RootsClaim = {
      kind: 'set',
      roots: [{ value: -1.41422 }, { value: 1.41422 }],
      complete: true,
    };
    expect(verifyRoots('x^2 - 2 = 0', 'x', c, { now: () => 0 }).verdict).toBe('unverified');
    const clock = steppingClock();
    expect(verifyRoots('x^2 - 2 = 0', 'x', c, { now: clock.now, budgetMs: 25 }).verdict).toBe(
      'unverified',
    );
  });

  describe('a budget or clock that cannot be trusted (review EK-2)', () => {
    const budgetSkipsAfterFinite = (r: ReturnType<typeof verifyRoots>): void => {
      expect(r.checks[0]?.checkId).toBe('roots.finite');
      expect(r.checks.slice(1).every((c) => c.status === 'skipped' && c.reason === 'budget')).toBe(
        true,
      );
      expect(Number.isFinite(r.elapsedMs)).toBe(true);
      expect(r.verdict).toBe('unverified');
    };

    it('a NaN budgetMs reads as the default budget, not as no budget', () => {
      const clock = steppingClock();
      const r = verifyRoots(CUBIC, 'x', COMPLETE, { now: clock.now, budgetMs: Number.NaN });
      // The default (40 ms) on the 10 ms stepping clock: entry 0, steps at 10, 20, 30, end at 40.
      expect(
        r.checks.map((c) => [c.checkId, c.status === 'skipped' ? c.reason : c.status]),
      ).toEqual(
        verifyRoots(CUBIC, 'x', COMPLETE, { now: steppingClock().now }).checks.map((c) => [
          c.checkId,
          c.status === 'skipped' ? c.reason : c.status,
        ]),
      );
      expect(Number.isFinite(r.elapsedMs)).toBe(true);
    });

    it('a now() that returns NaN exhausts the budget and keeps elapsedMs finite', () => {
      budgetSkipsAfterFinite(verifyRoots(CUBIC, 'x', COMPLETE, { now: () => Number.NaN }));
    });

    it('a now() that returns Infinity exhausts the budget and keeps elapsedMs finite', () => {
      const readings = [0, Number.POSITIVE_INFINITY];
      let i = 0;
      const r = verifyRoots(CUBIC, 'x', COMPLETE, {
        now: () => readings[Math.min(i++, readings.length - 1)] ?? 0,
      });
      budgetSkipsAfterFinite(r);
    });

    it('a clock that runs backwards exhausts the budget and keeps elapsedMs finite', () => {
      let t = 100;
      budgetSkipsAfterFinite(verifyRoots(CUBIC, 'x', COMPLETE, { now: () => (t -= 10) }));
    });
  });
});
