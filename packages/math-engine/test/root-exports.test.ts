import { describe, expect, it } from 'vitest';
import {
  factorizeBigInt,
  GraphValidationError,
  isPrimeBigInt,
  MAX_SHOR_N,
  type PageRankOptions,
  pageRank,
  pollardRhoBigInt,
} from '../src/index';

describe('root barrel exports', () => {
  it('exposes MAX_SHOR_N as the Shor input bound', () => {
    expect(MAX_SHOR_N).toBe(94_906_266);
  });

  it('exposes the PageRankOptions type alongside pageRank', () => {
    const options: PageRankOptions = {};
    expect(typeof pageRank).toBe('function');
    expect(options).toEqual({});
  });

  it('exposes GraphValidationError as a RangeError subclass for instanceof checks', () => {
    expect(GraphValidationError).toBeDefined();
    expect(GraphValidationError.prototype).toBeInstanceOf(RangeError);
  });

  it('exposes the bigint number-theory API', () => {
    expect(isPrimeBigInt(2n ** 61n - 1n)).toBe(true);
    expect(isPrimeBigInt(2n ** 61n + 1n)).toBe(false);
    const d = pollardRhoBigInt(91n);
    expect(d === 7n || d === 13n).toBe(true);
    expect(factorizeBigInt(360n)).toEqual([
      { factor: 2n, exponent: 3 },
      { factor: 3n, exponent: 2 },
      { factor: 5n, exponent: 1 },
    ]);
  });
});
