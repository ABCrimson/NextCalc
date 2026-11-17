import { describe, expect, it } from 'vitest';
import { verifyGroupAxioms } from './groups';

describe('verifyGroupAxioms', () => {
  it('tests associativity beyond the first five elements', () => {
    // Z_7 addition with 5 + 6 = 6 + 5 changed from 4 to 3 keeps closure, the identity 0
    // and every inverse, but (5 + 6) + 1 = 4 while 5 + (6 + 1) = 5.
    const operation = (a: number, b: number) =>
      (a === 5 && b === 6) || (a === 6 && b === 5) ? 3 : (a + b) % 7;
    const result = verifyGroupAxioms([0, 1, 2, 3, 4, 5, 6], operation, 0, (a) => (7 - a) % 7);

    expect(result.closure).toBe(true);
    expect(result.identityValid).toBe(true);
    expect(result.inverseValid).toBe(true);
    expect(result.associativity).toBe(false);
    expect(result.isGroup).toBe(false);
  });

  it('tests triples that contain the falsy element 0', () => {
    // On {0, 1, 2} with identity 1: 0·0 = 2 and 0·2 = 2·0 = 1, 2·2 = 0 (a Z_3 relabelling)
    // except 0·0 changed to 0, which breaks (0·0)·2 = 0·2 = 1 vs 0·(0·2) = 0·1 = 0.
    const table: Record<string, number> = {
      '0,0': 0,
      '0,1': 0,
      '1,0': 0,
      '0,2': 1,
      '2,0': 1,
      '1,1': 1,
      '1,2': 2,
      '2,1': 2,
      '2,2': 0,
    };
    const result = verifyGroupAxioms<number>(
      [0, 1, 2],
      (a, b) => table[`${a},${b}`] ?? -1,
      1,
      (a) => (a === 1 ? 1 : a === 0 ? 2 : 0),
    );

    expect(result.associativity).toBe(false);
    expect(result.isGroup).toBe(false);
  });

  it('accepts Z_8', () => {
    const result = verifyGroupAxioms<number>(
      [0, 1, 2, 3, 4, 5, 6, 7],
      (a, b) => (a + b) % 8,
      0,
      (a) => (8 - a) % 8,
    );

    expect(result.isGroup).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});
