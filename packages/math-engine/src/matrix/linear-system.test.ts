/**
 * Tests for the standalone linear-system solver and its pivot tolerance
 */

import { describe, expect, it } from 'vitest';
import { pivotTolerance, solveLinearSystem } from './linear-system';

describe('solveLinearSystem', () => {
  it('solves a well-conditioned system', () => {
    const x = solveLinearSystem(
      [
        [2, 1],
        [1, 3],
      ],
      [3, 5],
    );
    expect(x?.[0]).toBeCloseTo(0.8, 14);
    expect(x?.[1]).toBeCloseTo(1.4, 14);
  });

  it('returns null for a singular system', () => {
    expect(
      solveLinearSystem(
        [
          [1, 1],
          [1, 1],
        ],
        [1, 2],
      ),
    ).toBeNull();
  });

  it('solves a uniformly tiny system (me-numeric-03)', () => {
    const x = solveLinearSystem(
      [
        [1e-11, 0],
        [0, 1e-11],
      ],
      [1e-11, 2e-11],
    );
    expect(x).not.toBeNull();
    expect(x?.[0]).toBeCloseTo(1, 14);
    expect(x?.[1]).toBeCloseTo(2, 14);
  });

  it('detects singularity of a uniformly huge rank-1 system', () => {
    expect(
      solveLinearSystem(
        [
          [1e12, 3e12, 7e12],
          [2e12, 6e12, 14e12],
          [3e12, 9e12, 21e12],
        ],
        [1, 2, 3],
      ),
    ).toBeNull();
  });
});

describe('pivotTolerance', () => {
  it('is 4096 · max(rows, cols) · ε · max|a_ij|', () => {
    expect(
      pivotTolerance([
        [1, -8, 2],
        [0, 3, 4],
      ]),
    ).toBe(4096 * 3 * Number.EPSILON * 8);
    expect(pivotTolerance([[0, 0]])).toBe(0);
  });
});
