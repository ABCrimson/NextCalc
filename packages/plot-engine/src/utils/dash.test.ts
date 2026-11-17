import { describe, expect, it } from 'vitest';
import type { Point2D } from '../types/index';
import { dashPolyline, dashScaleFor } from './dash';

function segmentLength(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

describe('dashPolyline', () => {
  it('emits 5 pairs for a 10-unit segment with dash 1 / gap 1', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    const out = dashPolyline(points, 1, 1);
    expect(out).toHaveLength(10); // 5 pairs
    for (let i = 0; i < out.length; i += 2) {
      expect(segmentLength(out[i]!, out[i + 1]!)).toBeCloseTo(1, 10);
      expect(out[i]!.x).toBeCloseTo(i, 10); // dashes start at 0, 2, 4, 6, 8
    }
  });

  it('keeps dash/gap ratio over long polylines', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const out = dashPolyline(points, 3, 2);
    let dashTotal = 0;
    for (let i = 0; i < out.length; i += 2) {
      dashTotal += segmentLength(out[i]!, out[i + 1]!);
    }
    // 100 units of period-5 pattern => 20 dashes x 3 units
    expect(dashTotal).toBeCloseTo(60, 6);
  });

  it('continues dash phase across polyline joints', () => {
    // Two 0.75-length segments with dash 1 / gap 1: the first dash spans the
    // corner and ends 0.25 into the second segment.
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 0.75, y: 0 },
      { x: 0.75, y: 0.75 },
    ];
    const out = dashPolyline(points, 1, 1);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    const end = out[out.length - 1]!;
    expect(end.x).toBeCloseTo(0.75, 10);
    expect(end.y).toBeCloseTo(0.25, 10);
  });

  it('emits a trailing partial dash', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 2.5, y: 0 },
    ];
    const out = dashPolyline(points, 1, 1);
    expect(out).toHaveLength(4); // [0,1] and [2,2.5]
    expect(out[2]!.x).toBeCloseTo(2, 10);
    expect(out[3]!.x).toBeCloseTo(2.5, 10);
  });

  it('returns [] for degenerate inputs', () => {
    expect(dashPolyline([], 1, 1)).toEqual([]);
    expect(dashPolyline([{ x: 0, y: 0 }], 1, 1)).toEqual([]);
    expect(
      dashPolyline(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        0,
        1,
      ),
    ).toEqual([]);
    expect(
      dashPolyline(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        -1,
        1,
      ),
    ).toEqual([]);
  });

  it('skips zero-length and non-finite segments', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: Number.NaN, y: 0 },
      { x: 2, y: 0 },
    ];
    // No crash; NaN segments contribute nothing
    const out = dashPolyline(points, 1, 1);
    expect(out.length % 2).toBe(0);
    for (const p of out) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });

  it('follows the polyline through a joint inside a dash instead of cutting the corner', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 0.75, y: 0 },
      { x: 0.75, y: 0.75 },
    ];
    const out = dashPolyline(points, 1, 1);
    // One dash of arc length 1: 0.75 along x, joint vertex, then 0.25 up y
    expect(out).toHaveLength(4);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[1]).toEqual({ x: 0.75, y: 0 });
    expect(out[2]).toEqual({ x: 0.75, y: 0 });
    expect(out[3]!.x).toBeCloseTo(0.75, 10);
    expect(out[3]!.y).toBeCloseTo(0.25, 10);
    let arc = 0;
    for (let i = 0; i < out.length; i += 2) arc += segmentLength(out[i]!, out[i + 1]!);
    expect(arc).toBeCloseTo(1, 10);
  });

  it('measures dash length in pixels with separate x and y scales', () => {
    // 100 px per x-unit and 10 px per y-unit (a viewport 1 wide and 10 tall on a 100x100 canvas):
    // both a horizontal and a vertical line get 10 px dashes.
    const scale = { x: 100, y: 10 };
    const horizontal = dashPolyline(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      10,
      10,
      scale,
    );
    const vertical = dashPolyline(
      [
        { x: 0, y: 0 },
        { x: 0, y: 10 },
      ],
      10,
      10,
      scale,
    );
    expect(horizontal).toHaveLength(10); // 100 px of pattern period 20 px => 5 dashes
    expect(vertical).toHaveLength(10);
    for (let i = 0; i < horizontal.length; i += 2) {
      expect(Math.abs(horizontal[i + 1]!.x - horizontal[i]!.x) * scale.x).toBeCloseTo(10, 8);
    }
    for (let i = 0; i < vertical.length; i += 2) {
      expect(Math.abs(vertical[i + 1]!.y - vertical[i]!.y) * scale.y).toBeCloseTo(10, 8);
    }
  });

  it('keeps the dash when the gap is zero', () => {
    const out = dashPolyline(
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
      ],
      1,
      0,
    );
    let total = 0;
    for (let i = 0; i < out.length; i += 2) total += segmentLength(out[i]!, out[i + 1]!);
    expect(total).toBeCloseTo(4, 10);
  });

  it('does not let a dash bridge a non-finite break', () => {
    const out = dashPolyline(
      [
        { x: 0, y: 0 },
        { x: 0.5, y: 0 },
        { x: Number.NaN, y: 0 },
        { x: 3, y: 0 },
        { x: 3.5, y: 0 },
      ],
      1,
      1,
    );
    expect(out).toHaveLength(4);
    expect(out[1]!.x).toBeCloseTo(0.5, 10);
    expect(out[2]!.x).toBeCloseTo(3, 10);
    expect(out[3]!.x).toBeCloseTo(3.5, 10);
  });

  it('rejects a non-positive or non-finite scale', () => {
    const line: Point2D[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ];
    expect(dashPolyline(line, 1, 1, { x: 0, y: 1 })).toEqual([]);
    expect(dashPolyline(line, 1, 1, { x: 1, y: Number.POSITIVE_INFINITY })).toEqual([]);
  });

  it('scales x and y separately for a non-square canvas', () => {
    expect(dashScaleFor(800, 400, { xMin: -10, xMax: 10, yMin: -10, yMax: 10 })).toEqual({
      x: 40,
      y: 20,
    });
  });
});
