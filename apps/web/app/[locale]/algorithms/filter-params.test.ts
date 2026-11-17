import { describe, expect, it } from 'vitest';
import { parseFilterParams, withFilterParams } from './filter-params';

describe('parseFilterParams', () => {
  it('reads a breadcrumb category link', () => {
    expect(parseFilterParams(new URLSearchParams('category=graph-theory'))).toEqual({
      categories: ['graph-theory'],
      difficulties: [],
    });
  });

  it('accepts repeated and comma-separated values and drops unknown or duplicate ones', () => {
    const parsed = parseFilterParams(
      new URLSearchParams('category=quantum&category=cryptography,bogus,quantum&difficulty=expert'),
    );
    expect(parsed.categories).toEqual(['quantum', 'cryptography']);
    expect(parsed.difficulties).toEqual(['expert']);
  });

  it('ignores Object.prototype-style values', () => {
    expect(parseFilterParams(new URLSearchParams('category=constructor')).categories).toEqual([]);
  });
});

describe('withFilterParams', () => {
  it('round-trips through parseFilterParams and keeps unrelated parameters', () => {
    const next = withFilterParams(
      new URLSearchParams('utm=1&category=old'),
      ['quantum'],
      ['expert'],
    );
    expect(next.get('utm')).toBe('1');
    expect(parseFilterParams(next)).toEqual({ categories: ['quantum'], difficulties: ['expert'] });
  });

  it('removes the parameters for an empty selection', () => {
    expect(withFilterParams(new URLSearchParams('category=quantum'), [], []).toString()).toBe('');
  });
});
