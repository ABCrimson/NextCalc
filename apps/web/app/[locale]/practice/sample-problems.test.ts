import { describe, expect, it } from 'vitest';
import { sampleWithoutReplacement } from './sample-problems';

/** Mulberry32: a small seeded PRNG so the statistical check is reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('sampleWithoutReplacement', () => {
  it('returns count distinct items from the pool without mutating it', () => {
    const pool = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
    const sample = sampleWithoutReplacement(pool, 5, mulberry32(1));
    expect(sample).toHaveLength(5);
    expect(new Set(sample).size).toBe(5);
    for (const item of sample) expect(pool).toContain(item);
    expect(pool).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('caps the sample at the pool size', () => {
    expect(sampleWithoutReplacement(['a', 'b'], 10, mulberry32(2)).toSorted()).toEqual(['a', 'b']);
    expect(sampleWithoutReplacement([], 3, mulberry32(3))).toEqual([]);
  });

  it('maps every random draw sequence to a distinct permutation (exactly n! outcomes, each once)', () => {
    // A Fisher-Yates shuffle of n items consumes n-1 draws; draw k picks one of
    // (n-k) slots. Feeding the midpoint of every slot combination enumerates
    // the whole draw space, which for an unbiased shuffle hits each of the
    // n! permutations exactly once.
    const n = 4;
    const outcomes = new Map<string, number>();
    const enumerate = (draws: number[]) => {
      if (draws.length === n - 1) {
        let i = 0;
        const sample = sampleWithoutReplacement([0, 1, 2, 3], n, () => draws[i++] ?? 0);
        const key = sample.join('');
        outcomes.set(key, (outcomes.get(key) ?? 0) + 1);
        return;
      }
      const slots = n - draws.length;
      for (let s = 0; s < slots; s++) enumerate([...draws, (s + 0.5) / slots]);
    };
    enumerate([]);
    expect(outcomes.size).toBe(24);
    expect([...outcomes.values()].every((c) => c === 1)).toBe(true);
  });

  it('puts every item first with probability 1/n (chi-square, 6 items, 60 000 trials)', () => {
    const n = 6;
    const trials = 60_000;
    const random = mulberry32(20261116);
    const firstCounts = new Array<number>(n).fill(0);
    for (let t = 0; t < trials; t++) {
      const [first] = sampleWithoutReplacement([0, 1, 2, 3, 4, 5], 1, random);
      firstCounts[first ?? 0]! += 1;
    }
    const expected = trials / n;
    const chiSquare = firstCounts.reduce((sum, c) => sum + (c - expected) ** 2 / expected, 0);
    // 5 degrees of freedom: P(chi^2 > 20.52) = 0.001
    expect(chiSquare).toBeLessThan(20.52);
  });
});
