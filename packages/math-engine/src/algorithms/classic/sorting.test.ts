/**
 * Tests for quickSort: correctness against the built-in sort, and the O(n log n) behaviour on the
 * inputs that break a last-element Lomuto pivot (sorted, reversed, all-equal).
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compareSortingAlgorithms, generateTestArray, quickSort } from './sorting';

/** Comparison budget: a small constant times n log₂ n. */
const budget = (n: number): number => 4 * n * Math.log2(n);

describe('quickSort', () => {
  it('sorts like Array.prototype.toSorted for arbitrary number arrays', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -50, max: 50 }), { maxLength: 300 }), (arr) => {
        expect(quickSort(arr).sorted).toEqual(arr.toSorted((a, b) => a - b));
      }),
    );
  });

  it.each(['sorted', 'reverse'] as const)(
    'sorts 50000 %s numbers without a stack overflow in O(n log n) comparisons',
    (kind) => {
      const n = 50_000;
      const input = generateTestArray(n, kind);
      const result = quickSort(input);
      expect(result.sorted).toEqual(Array.from({ length: n }, (_, i) => i));
      expect(result.comparisons).toBeLessThan(budget(n));
    },
  );

  it('sorts 50000 equal values in O(n log n) comparisons', () => {
    const n = 50_000;
    const result = quickSort(new Array<number>(n).fill(7));
    expect(result.sorted.every((v) => v === 7)).toBe(true);
    expect(result.sorted).toHaveLength(n);
    expect(result.comparisons).toBeLessThan(budget(n));
  });

  it('sorts non-numbers with an explicit comparator', () => {
    const words = ['pear', 'apple', 'fig', 'banana', 'apple'];
    expect(quickSort(words, (a, b) => a.localeCompare(b)).sorted).toEqual([
      'apple',
      'apple',
      'banana',
      'fig',
      'pear',
    ]);
  });

  it('refuses to sort non-numbers with the default numeric comparator', () => {
    // A caller that bypasses the types must not get a silently unsorted (NaN-compared) result.
    const sortUntyped = quickSort as (arr: ReadonlyArray<unknown>) => unknown;
    expect(() => sortUntyped(['b', 'a', 'c'])).toThrow(TypeError);
  });

  it('does not mutate its input', () => {
    const input = [3, 1, 2];
    quickSort(input);
    expect(input).toEqual([3, 1, 2]);
  });

  it('agrees with merge sort and heap sort through compareSortingAlgorithms', () => {
    const input = [5, -2, 9, 0, 5, 3];
    const all = compareSortingAlgorithms(input);
    expect(all.quickSort.sorted).toEqual(all.mergeSort.sorted);
    expect(all.quickSort.sorted).toEqual(all.heapSort.sorted);
  });
});
