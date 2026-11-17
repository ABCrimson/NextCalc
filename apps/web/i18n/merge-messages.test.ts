import { describe, expect, it } from 'vitest';
import { mergeMessages } from './merge-messages';

describe('mergeMessages', () => {
  it('falls back to the base value for keys missing from the locale, at any depth', () => {
    const base = { a: 'A', nested: { b: 'B', c: 'C' }, only: { x: 'X' } };
    const locale = { a: 'a-loc', nested: { b: 'b-loc' } };
    expect(mergeMessages(base, locale)).toEqual({
      a: 'a-loc',
      nested: { b: 'b-loc', c: 'C' },
      only: { x: 'X' },
    });
  });

  it('keeps locale-only keys and never mutates its inputs', () => {
    const base = { a: 'A', nested: { b: 'B' } };
    const locale = { extra: 'E', nested: { z: 'Z' } };
    const snapshot = structuredClone({ base, locale });
    expect(mergeMessages(base, locale)).toEqual({
      a: 'A',
      extra: 'E',
      nested: { b: 'B', z: 'Z' },
    });
    expect({ base, locale }).toEqual(snapshot);
  });
});
