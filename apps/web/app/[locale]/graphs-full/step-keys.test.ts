import { describe, expect, it } from 'vitest';
import { keyRepeatedLines } from './step-keys';

describe('keyRepeatedLines', () => {
  it('gives repeated proof lines distinct keys and keeps their text and order', () => {
    const lines = ['Visit A.', 'Backtrack to A.', 'Visit C.', 'Backtrack to A.'];
    const keyed = keyRepeatedLines(lines);

    expect(keyed.map((l) => l.text)).toEqual(lines);
    expect(new Set(keyed.map((l) => l.key)).size).toBe(lines.length);
    expect(keyed.map((l) => l.key)).toEqual([
      'Visit A.#0',
      'Backtrack to A.#0',
      'Visit C.#0',
      'Backtrack to A.#1',
    ]);
  });
});
