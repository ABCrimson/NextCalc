import { describe, expect, it } from 'vitest';
import { difficultyBadgeVariant, difficultyName, toDifficultyRank } from './difficulty';

describe('toDifficultyRank', () => {
  it.each([
    [0, 1],
    [-3, 1],
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 5],
    [6, 5],
    [2.6, 3],
    [2.4, 2],
    [Number.NaN, 1],
    [Number.POSITIVE_INFINITY, 5],
    [Number.NEGATIVE_INFINITY, 1],
  ])('%s -> %s', (input, expected) => {
    expect(toDifficultyRank(input)).toBe(expected);
  });
});

describe('difficultyName and difficultyBadgeVariant', () => {
  it.each([
    [1, 'beginner'],
    [2, 'intermediate'],
    [3, 'advanced'],
    [4, 'expert'],
    [5, 'master'],
  ] as const)('rank %s is %s for both name and badge variant', (rank, name) => {
    expect(difficultyName(rank)).toBe(name);
    expect(difficultyBadgeVariant(rank)).toBe(name);
  });
});
