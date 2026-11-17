/**
 * Classic Sorting Algorithms
 *
 * Educational implementations of fundamental sorting algorithms with
 * complexity analysis and step tracking.
 */

/**
 * Sorting result with step tracking
 */
export interface SortResult<T> {
  /** Sorted array */
  readonly sorted: ReadonlyArray<T>;
  /** Number of comparisons */
  readonly comparisons: number;
  /** Number of swaps */
  readonly swaps: number;
  /** Time taken in milliseconds */
  readonly timeMs: number;
}

/**
 * Comparison function type
 */
export type CompareFn<T> = (a: T, b: T) => number;

// ============================================================================
// QUICK SORT
// ============================================================================

/**
 * Default comparator for number arrays: ascending, with NaN ordered after every other number so
 * the order is total and all three sorts agree. It throws on anything else, because `a - b` on
 * non-numbers is NaN and would leave the array silently unsorted.
 */
function numericCompare(a: unknown, b: unknown): number {
  if (typeof a !== 'number' || typeof b !== 'number') {
    throw new TypeError('pass a compareFn to sort values that are not numbers');
  }
  if (Number.isNaN(a)) return Number.isNaN(b) ? 0 : 1;
  if (Number.isNaN(b)) return -1;
  return a === b ? 0 : a < b ? -1 : 1;
}

/**
 * QuickSort - Divide and Conquer Algorithm
 *
 * Median-of-three pivot with a Hoare partition: sorted, reversed and all-equal inputs take
 * O(n log n) comparisons. The loop recurses only into the smaller side and iterates
 * over the larger one, so the recursion depth stays O(log n) on every input.
 *
 * Time Complexity:
 * - Best: O(n log n)
 * - Average: O(n log n)
 * - Worst: O(n²) - inputs built to defeat the median-of-three pivot
 *
 * Space Complexity: O(log n) - recursion stack
 *
 * Properties:
 * - Not stable (relative order of equal elements may change)
 * - Sorts a copy in place; the input array is not modified
 * - Typically faster than merge sort in practice
 *
 * The compare function is optional only for number arrays.
 */
export function quickSort(
  arr: ReadonlyArray<number>,
  compareFn?: CompareFn<number>,
): SortResult<number>;
export function quickSort<T>(arr: ReadonlyArray<T>, compareFn: CompareFn<T>): SortResult<T>;
export function quickSort<T>(arr: ReadonlyArray<T>, compareFn?: CompareFn<T>): SortResult<T> {
  return quickSortWith(arr, compareFn ?? numericCompare);
}

function quickSortWith<T>(arr: ReadonlyArray<T>, compareFn: CompareFn<T>): SortResult<T> {
  const startTime = performance.now();
  let comparisons = 0;
  let swaps = 0;

  const result = [...arr];

  const compare = (a: T, b: T): number => {
    comparisons++;
    return compareFn(a, b);
  };

  const swap = (i: number, j: number): void => {
    const temp = result[i]!;
    result[i] = result[j]!;
    result[j] = temp;
    swaps++;
  };

  /** Median of result[low], result[mid], result[high] by value. */
  function medianOfThree(low: number, high: number): T {
    const a = result[low]!;
    const b = result[low + ((high - low) >> 1)]!;
    const c = result[high]!;
    if (compare(a, b) < 0) {
      if (compare(b, c) < 0) return b;
      return compare(a, c) < 0 ? c : a;
    }
    if (compare(a, c) < 0) return a;
    return compare(b, c) < 0 ? c : b;
  }

  /**
   * Hoare partition of [low, high] around `pivot` (a value taken from the range): returns j with
   * every element of [low, j] ≤ pivot ≤ every element of [j + 1, high], low ≤ j < high. Both
   * scans stop on elements equal to the pivot, so runs of equal keys split in the middle.
   */
  function partition(low: number, high: number, pivot: T): number {
    let i = low - 1;
    let j = high + 1;
    for (;;) {
      do i++;
      while (compare(result[i]!, pivot) < 0);
      do j--;
      while (compare(result[j]!, pivot) > 0);
      if (i >= j) return j;
      swap(i, j);
    }
  }

  function sortRange(low: number, high: number): void {
    while (low < high) {
      const split = partition(low, high, medianOfThree(low, high));
      // Recurse into the smaller side, loop on the larger one.
      if (split - low < high - split) {
        sortRange(low, split);
        low = split + 1;
      } else {
        sortRange(split + 1, high);
        high = split;
      }
    }
  }

  sortRange(0, result.length - 1);

  const endTime = performance.now();

  return {
    sorted: result,
    comparisons,
    swaps,
    timeMs: endTime - startTime,
  };
}

// ============================================================================
// MERGE SORT
// ============================================================================

/**
 * MergeSort - Divide and Conquer Algorithm
 *
 * Time Complexity:
 * - Best: O(n log n)
 * - Average: O(n log n)
 * - Worst: O(n log n)
 *
 * Space Complexity: O(n) - temporary arrays
 *
 * Properties:
 * - Stable (preserves relative order of equal elements)
 * - Predictable performance
 * - Good for linked lists
 *
 * The compare function is optional only for number arrays (NaN sorts last).
 */
export function mergeSort(
  arr: ReadonlyArray<number>,
  compareFn?: CompareFn<number>,
): SortResult<number>;
export function mergeSort<T>(arr: ReadonlyArray<T>, compareFn: CompareFn<T>): SortResult<T>;
export function mergeSort<T>(arr: ReadonlyArray<T>, compareFn?: CompareFn<T>): SortResult<T> {
  return mergeSortWith(arr, compareFn ?? numericCompare);
}

function mergeSortWith<T>(arr: ReadonlyArray<T>, compareFn: CompareFn<T>): SortResult<T> {
  const startTime = performance.now();
  let comparisons = 0;
  let swaps = 0;

  function merge(left: T[], right: T[]): T[] {
    const result: T[] = [];
    let i = 0;
    let j = 0;

    while (i < left.length && j < right.length) {
      comparisons++;
      if (compareFn(left[i]!, right[j]!) <= 0) {
        result.push(left[i]!);
        i++;
      } else {
        result.push(right[j]!);
        j++;
      }
      swaps++;
    }

    return result.concat(left.slice(i)).concat(right.slice(j));
  }

  function mergeSortRecursive(arr: T[]): T[] {
    if (arr.length <= 1) {
      return arr;
    }

    const mid = Math.floor(arr.length / 2);
    const left = mergeSortRecursive(arr.slice(0, mid));
    const right = mergeSortRecursive(arr.slice(mid));

    return merge(left, right);
  }

  const sorted = mergeSortRecursive([...arr]);
  const endTime = performance.now();

  return {
    sorted,
    comparisons,
    swaps,
    timeMs: endTime - startTime,
  };
}

// ============================================================================
// HEAP SORT
// ============================================================================

/**
 * HeapSort - Heap-based Selection Sort
 *
 * Time Complexity:
 * - Best: O(n log n)
 * - Average: O(n log n)
 * - Worst: O(n log n)
 *
 * Space Complexity: O(1) - in-place
 *
 * Properties:
 * - Not stable
 * - In-place sorting
 * - Guaranteed O(n log n) performance
 *
 * The compare function is optional only for number arrays (NaN sorts last).
 */
export function heapSort(
  arr: ReadonlyArray<number>,
  compareFn?: CompareFn<number>,
): SortResult<number>;
export function heapSort<T>(arr: ReadonlyArray<T>, compareFn: CompareFn<T>): SortResult<T>;
export function heapSort<T>(arr: ReadonlyArray<T>, compareFn?: CompareFn<T>): SortResult<T> {
  return heapSortWith(arr, compareFn ?? numericCompare);
}

function heapSortWith<T>(arr: ReadonlyArray<T>, compareFn: CompareFn<T>): SortResult<T> {
  const startTime = performance.now();
  let comparisons = 0;
  let swaps = 0;

  const result = [...arr];
  const n = result.length;

  function heapify(n: number, i: number): void {
    let largest = i;
    const left = 2 * i + 1;
    const right = 2 * i + 2;

    if (left < n) {
      comparisons++;
      if (compareFn(result[left]!, result[largest]!) > 0) {
        largest = left;
      }
    }

    if (right < n) {
      comparisons++;
      if (compareFn(result[right]!, result[largest]!) > 0) {
        largest = right;
      }
    }

    if (largest !== i) {
      const temp = result[i]!;
      result[i] = result[largest]!;
      result[largest] = temp;
      swaps++;
      heapify(n, largest);
    }
  }

  // Build max heap
  for (let i = Math.floor(n / 2) - 1; i >= 0; i--) {
    heapify(n, i);
  }

  // Extract elements from heap
  for (let i = n - 1; i > 0; i--) {
    const temp = result[0]!;
    result[0] = result[i]!;
    result[i] = temp;
    swaps++;
    heapify(i, 0);
  }

  const endTime = performance.now();

  return {
    sorted: result,
    comparisons,
    swaps,
    timeMs: endTime - startTime,
  };
}

// ============================================================================
// COMPARISON AND BENCHMARKING
// ============================================================================

/**
 * Compare multiple sorting algorithms
 */
export function compareSortingAlgorithms<T>(
  arr: ReadonlyArray<T>,
  compareFn?: CompareFn<T>,
): {
  quickSort: SortResult<T>;
  mergeSort: SortResult<T>;
  heapSort: SortResult<T>;
} {
  return {
    quickSort: quickSortWith(arr, compareFn ?? numericCompare),
    mergeSort: mergeSortWith(arr, compareFn ?? numericCompare),
    heapSort: heapSortWith(arr, compareFn ?? numericCompare),
  };
}

/**
 * Generate test arrays
 */
export function generateTestArray(size: number, type: 'random' | 'sorted' | 'reverse'): number[] {
  const arr = Array.from({ length: size }, (_, i) => i);

  switch (type) {
    case 'random': {
      // Fisher-Yates shuffle: O(n), unbiased
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const temp = arr[i]!;
        arr[i] = arr[j]!;
        arr[j] = temp;
      }
      return arr;
    }
    case 'sorted':
      return arr;
    case 'reverse':
      return arr.reverse();
    default:
      return arr;
  }
}
