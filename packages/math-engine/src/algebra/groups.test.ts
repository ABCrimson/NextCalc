import { describe, expect, it } from 'vitest';
import {
  allLeftCosets,
  createSymmetricGroup,
  elementOrder,
  isSubgroup,
  verifyGroupAxioms,
} from './groups';

describe('verifyGroupAxioms', () => {
  it('tests associativity beyond the first five elements', () => {
    // Z_7 addition with 5 + 6 = 6 + 5 changed from 4 to 3 keeps closure, the identity 0
    // and every inverse, but (5 + 6) + 1 = 4 while 5 + (6 + 1) = 5.
    const operation = (a: number, b: number) =>
      (a === 5 && b === 6) || (a === 6 && b === 5) ? 3 : (a + b) % 7;
    const result = verifyGroupAxioms(
      [0, 1, 2, 3, 4, 5, 6],
      operation,
      0,
      (a) => (7 - a) % 7,
      (a) => a,
    );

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
      (a) => a,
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
      (a) => a,
    );

    expect(result.isGroup).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

describe('groups of array-valued elements (S_3)', () => {
  const s3 = createSymmetricGroup(3);

  it('is a Group<Permutation> keyed by the comma-joined array', () => {
    expect(s3.key([2, 0, 1])).toBe('2,0,1');
    expect(s3.order).toBe(6);
  });

  it('a transposition has order 2 and a 3-cycle has order 3', () => {
    expect(elementOrder(s3, [1, 0, 2])).toBe(2);
    expect(elementOrder(s3, [1, 2, 0])).toBe(3);
    expect(elementOrder(s3, [0, 1, 2])).toBe(1);
  });

  it('rejects an array that is not a member', () => {
    expect(() => elementOrder(s3, [0, 0, 0])).toThrow('Element not in group');
  });

  it('isSubgroup recognises A_3 and rejects a non-closed set, with fresh array instances', () => {
    expect(
      isSubgroup(s3, [
        [0, 1, 2],
        [1, 2, 0],
        [2, 0, 1],
      ]),
    ).toBe(true);
    expect(
      isSubgroup(s3, [
        [0, 1, 2],
        [1, 0, 2],
        [0, 2, 1],
      ]),
    ).toBe(false);
    expect(isSubgroup(s3, [[1, 2, 0]])).toBe(false);
  });

  it('allLeftCosets of A_3 in S_3 gives index 2 (Lagrange)', () => {
    const cosets = allLeftCosets(s3, [
      [0, 1, 2],
      [1, 2, 0],
      [2, 0, 1],
    ]);
    expect(cosets).toHaveLength(2);
  });

  it('verifyGroupAxioms accepts S_3', () => {
    const result = verifyGroupAxioms(
      [...s3.elements],
      s3.operation,
      s3.identity,
      s3.inverse,
      s3.key,
    );
    expect(result.isGroup).toBe(true);
  });
});
