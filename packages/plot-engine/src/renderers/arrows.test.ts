import { describe, expect, it } from 'vitest';
import type { Point2D } from '../types/index';
import { pushArrowSegments } from './arrows';

describe('pushArrowSegments (plot-engine-14)', () => {
  it('emits the shaft and two barbs as three line-list segments', () => {
    const out: Point2D[] = [];
    pushArrowSegments(out, 0, 0, 2, 0, 0.5);

    expect(out).toHaveLength(6);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[1]).toEqual({ x: 2, y: 0 });
    // Both barbs start at the tip.
    expect(out[2]).toEqual({ x: 2, y: 0 });
    expect(out[4]).toEqual({ x: 2, y: 0 });
  });

  it('places barbs headSize * |shaft| from the tip, 30 degrees off the shaft', () => {
    const out: Point2D[] = [];
    pushArrowSegments(out, 1, 1, 1, 5, 0.25);

    const tip = out[1]!;
    for (const barb of [out[3]!, out[5]!]) {
      // Barb length is 0.25 * 4 = 1.
      expect(Math.hypot(barb.x - tip.x, barb.y - tip.y)).toBeCloseTo(1, 12);
      // Angle between barb and the reversed shaft direction (0, -1) is 30 degrees.
      const cos = -(barb.y - tip.y) / Math.hypot(barb.x - tip.x, barb.y - tip.y);
      expect(Math.acos(cos)).toBeCloseTo(Math.PI / 6, 12);
    }
    // The barbs are mirror images across the shaft.
    expect(out[3]!.x - tip.x).toBeCloseTo(-(out[5]!.x - tip.x), 12);
    expect(out[3]!.y).toBeCloseTo(out[5]!.y, 12);
  });

  it('appends to existing vertices without disturbing them', () => {
    const out: Point2D[] = [{ x: 9, y: 9 }];
    pushArrowSegments(out, 0, 0, 1, 1, 0.2);
    expect(out).toHaveLength(7);
    expect(out[0]).toEqual({ x: 9, y: 9 });
  });
});
