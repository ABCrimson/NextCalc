import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TOLERANCE,
  isPlainVariable,
  isValidTolerance,
  isValidWindow,
  MAX_TOLERANCE,
  startVerifierBudget,
  toleranceOf,
  toleranceParam,
} from './entry';
import { DEFAULT_BUDGET_MS } from './types';

/** A clock that returns the given readings in order, then repeats the last one. */
function readings(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)] ?? Number.NaN;
}

describe('isPlainVariable (ruling 37)', () => {
  it('accepts a name that parses back to that symbol', () => {
    expect(isPlainVariable('x')).toBe(true);
    expect(isPlainVariable('t')).toBe(true);
  });

  it('rejects an expression, padding, a number and the empty string', () => {
    expect(isPlainVariable('x+1')).toBe(false);
    expect(isPlainVariable('2x')).toBe(false);
    expect(isPlainVariable(' x')).toBe(false);
    expect(isPlainVariable('2')).toBe(false);
    expect(isPlainVariable('')).toBe(false);
  });
});

describe('tolerance gate (controller ruling 37)', () => {
  it('MAX_TOLERANCE is 1e-6 and DEFAULT_TOLERANCE is 1e-9', () => {
    expect(MAX_TOLERANCE).toBe(1e-6);
    expect(DEFAULT_TOLERANCE).toBe(1e-9);
  });

  it('accepts a finite positive tolerance up to 1e-6', () => {
    expect(isValidTolerance(1e-6)).toBe(true);
    expect(isValidTolerance(1e-9)).toBe(true);
    expect(isValidTolerance(Number.MIN_VALUE)).toBe(true);
  });

  it('rejects 0, a negative, a looser, NaN and an infinite tolerance', () => {
    expect(isValidTolerance(0)).toBe(false);
    expect(isValidTolerance(-1e-9)).toBe(false);
    expect(isValidTolerance(1.0000000000000002e-6)).toBe(false);
    expect(isValidTolerance(Number.NaN)).toBe(false);
    expect(isValidTolerance(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('toleranceOf reads options.tolerance, else the default', () => {
    expect(toleranceOf({})).toBe(1e-9);
    expect(toleranceOf({ tolerance: 1e-7 })).toBe(1e-7);
  });

  it('toleranceParam shows a given tolerance only (P5)', () => {
    expect(toleranceParam({})).toEqual({});
    expect(toleranceParam({ tolerance: 1e-7 })).toEqual({ tolerance: '1e-7' });
  });
});

describe('isValidWindow (controller ruling 37)', () => {
  it('accepts finite ends with lo < hi', () => {
    expect(isValidWindow([-10, 10])).toBe(true);
    expect(isValidWindow([0, Number.MIN_VALUE])).toBe(true);
  });

  it('rejects an empty, reversed, non-finite or overflowing window', () => {
    expect(isValidWindow([1, 1])).toBe(false);
    expect(isValidWindow([2, 1])).toBe(false);
    expect(isValidWindow([Number.NaN, 1])).toBe(false);
    expect(isValidWindow([Number.NEGATIVE_INFINITY, 0])).toBe(false);
    expect(isValidWindow([-1.7e308, 1.7e308])).toBe(false);
  });
});

describe('startVerifierBudget (3.7)', () => {
  it('reads a NaN budgetMs as DEFAULT_BUDGET_MS', () => {
    expect(DEFAULT_BUDGET_MS).toBe(40);
    const under = startVerifierBudget({ budgetMs: Number.NaN, now: readings(0, 39) });
    expect(under.exhausted()).toBe(false);
    const at = startVerifierBudget({ budgetMs: Number.NaN, now: readings(0, 40) });
    expect(at.exhausted()).toBe(true);
  });

  it('uses a given budgetMs and the injected clock', () => {
    const clock = startVerifierBudget({ budgetMs: 5, now: readings(100, 104, 105) });
    expect(clock.exhausted()).toBe(false);
    expect(clock.exhausted()).toBe(true);
    expect(clock.elapsed()).toBe(5);
  });

  it('defaults the clock to performance.now', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1030);
    const clock = startVerifierBudget({});
    expect(clock.exhausted()).toBe(false);
    expect(now).toHaveBeenCalledTimes(2);
  });
});
