import { describe, expect, it } from 'vitest';
import {
  ARCHITECT_LEVEL,
  getLevelTier,
  LEVEL_TIERS,
  levelFromXp,
  levelProgress,
  MAX_EARNED_LEVEL,
  resolveDisplayLevel,
  xpForLevel,
  xpForLevelCached,
} from './level-utils';

// Reference values of the adapted RS3 curve: floor(sum_{i<L} floor(i + 300 * 2^(i/7)) / 4).
// L2 = floor(floor(1 + 300 * 2^(1/7)) / 4) = floor(332 / 4) = 83.
describe('xpForLevel', () => {
  it.each([
    [-5, 0],
    [0, 0],
    [1, 0],
    [2, 83],
  ])('level %i needs %i xp', (level, xp) => {
    expect(xpForLevel(level)).toBe(xp);
  });

  it('agrees with an independent evaluation of the closed-form sum', () => {
    for (const level of [10, 25, 50, 92, 99, 100]) {
      let sum = 0;
      for (let i = 1; i < level; i++) sum += Math.floor(i + 300 * 2 ** (i / 7));
      expect(xpForLevel(level)).toBe(Math.floor(sum / 4));
    }
  });

  it('is strictly increasing from level 1 through 101', () => {
    for (let l = 2; l <= 101; l++) {
      expect(xpForLevel(l)).toBeGreaterThan(xpForLevel(l - 1));
    }
  });

  it('matches the cached table for every level, clamping outside it', () => {
    for (let l = 0; l <= 101; l++) expect(xpForLevelCached(l)).toBe(xpForLevel(l));
    expect(xpForLevelCached(-1)).toBe(0);
    expect(xpForLevelCached(500)).toBe(xpForLevel(101));
  });
});

describe('levelFromXp boundaries', () => {
  it('stays at level 1 below the level 2 threshold', () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(xpForLevel(2) - 1)).toBe(1);
  });

  it('reaches each level exactly at its threshold and not one xp earlier', () => {
    for (let l = 2; l <= MAX_EARNED_LEVEL; l++) {
      expect(levelFromXp(xpForLevel(l))).toBe(l);
      expect(levelFromXp(xpForLevel(l) - 1)).toBe(l - 1);
    }
  });

  it('caps at MAX_EARNED_LEVEL however much xp there is', () => {
    expect(MAX_EARNED_LEVEL).toBe(100);
    expect(levelFromXp(xpForLevel(101))).toBe(MAX_EARNED_LEVEL);
    expect(levelFromXp(Number.MAX_SAFE_INTEGER)).toBe(MAX_EARNED_LEVEL);
  });

  it('treats negative xp as level 1', () => {
    expect(levelFromXp(-10)).toBe(1);
  });
});

describe('levelProgress', () => {
  it('is 0 at a threshold, 0.5 midway, and below 1 one xp before the next', () => {
    const lo = xpForLevel(10);
    const hi = xpForLevel(11);
    expect(levelProgress(lo)).toBe(0);
    expect(levelProgress((lo + hi) / 2)).toBeCloseTo(0.5, 1);
    expect(levelProgress(hi - 1)).toBeLessThan(1);
    expect(levelProgress(hi)).toBe(0);
  });

  it('is 1 at and beyond the maximum earned level', () => {
    expect(levelProgress(xpForLevel(MAX_EARNED_LEVEL))).toBe(1);
    expect(levelProgress(xpForLevel(MAX_EARNED_LEVEL) * 3)).toBe(1);
  });
});

describe('tiers and display level', () => {
  it('covers levels 1-101 without gaps or overlaps', () => {
    expect(LEVEL_TIERS[0]?.minLevel).toBe(1);
    for (let i = 1; i < LEVEL_TIERS.length; i++) {
      expect(LEVEL_TIERS[i]?.minLevel).toBe((LEVEL_TIERS[i - 1]?.maxLevel ?? 0) + 1);
    }
    expect(LEVEL_TIERS.at(-1)?.maxLevel).toBe(ARCHITECT_LEVEL);
  });

  it.each([
    [1, 'Novice'],
    [10, 'Novice'],
    [11, 'Apprentice'],
    [90, 'Mythic'],
    [91, 'Transcendent'],
    [100, 'Transcendent'],
    [101, 'Architect'],
    [0, 'Novice'],
  ])('level %i is tier %s', (level, name) => {
    expect(getLevelTier(level).name).toBe(name);
  });

  it('shows Architect for ADMIN only and clamps everyone else to the earned maximum', () => {
    expect(resolveDisplayLevel(3, 'ADMIN')).toBe(ARCHITECT_LEVEL);
    expect(resolveDisplayLevel(null, 'USER')).toBe(1);
    expect(resolveDisplayLevel(undefined, undefined)).toBe(1);
    expect(resolveDisplayLevel(101, 'USER')).toBe(MAX_EARNED_LEVEL);
    expect(resolveDisplayLevel(42, 'USER')).toBe(42);
  });
});
