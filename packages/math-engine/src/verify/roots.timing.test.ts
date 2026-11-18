import { describe, expect, it } from 'vitest';
import { verifyRoots } from './roots';

describe('verifyRoots timing (6.1)', () => {
  it('has a median under 5 ms on the cubic (20 ms when CI is set)', () => {
    const claim = {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    } as const;
    // Ruling 8: the budget clock is injected (it never runs out), so only the measurement below
    // reads the real clock; the receipt itself never depends on it.
    const opts = { now: () => 0 } as const;
    for (let i = 0; i < 5; i++) verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', claim, opts);
    const times: number[] = [];
    for (let i = 0; i < 50; i++) {
      const start = performance.now();
      verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', claim, opts);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    const median = ((times[24] ?? 0) + (times[25] ?? 0)) / 2;
    expect(median).toBeLessThan(process.env['CI'] ? 20 : 5);
  });

  it('decides 1024 far non-real claims of x^24 - 1 and of a degree-60 polynomial under 1000 ms each (controller ruling 83)', () => {
    // The float pre-filter refuses each claim without its exact disk (about 15 ms each at degree 24;
    // 20 s and 220 s in all before ruling 83). The budget clock is injected and never runs out.
    const circle = Array.from({ length: 1024 }, (_, k) => ({
      value: { real: Math.cos(2.399963 * k + 0.1), imag: Math.sin(2.399963 * k + 0.1) },
    }));
    const claim = { kind: 'set', roots: circle, complete: false } as const;
    for (const equation of ['x^24 - 1 = 0', 'x^60 + 3*x^31 - 7*x^17 + x - 1/3 = 0']) {
      const start = performance.now();
      const r = verifyRoots(equation, 'x', claim, { now: () => 0 });
      const elapsed = performance.now() - start;
      expect([equation, r.verdict, elapsed < 1000]).toEqual([equation, 'unverified', true]);
    }
  });

  // The linear-cost bounds are not repeated here: roots.test.ts holds the continuity certificate's
  // (ruling 40: 334 sin terms, 40 claims, under 1000 ms), the sign scan's, the Sturm count's and the
  // degree-64 polynomial cell certificate's (ruling 59), each under 1000 ms.
});
