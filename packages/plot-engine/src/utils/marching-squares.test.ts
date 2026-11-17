import { describe, expect, it } from 'vitest';
import type { Point2D } from '../types/index';
import type { ScalarGrid } from './implicit-field';
import { marchingSquares, marchingSquaresFilledTriangles } from './marching-squares';

/** Packs rows of values (`rows[i][j]` is the sample at column j, row i) into a ScalarGrid. */
function gridOf(rows: number[][]): ScalarGrid {
  const cols = rows[0]?.length ?? 0;
  return { values: Float64Array.from(rows.flat()), cols, rows: rows.length };
}

/** Samples `fn` on an (n+1) x (n+1) grid; `grid[i][j]` is f(x_j, y_i). */
function sampleGrid(
  fn: (x: number, y: number) => number,
  viewport: { xMin: number; xMax: number; yMin: number; yMax: number },
  n: number,
): { grid: ScalarGrid; dx: number; dy: number } {
  const dx = (viewport.xMax - viewport.xMin) / n;
  const dy = (viewport.yMax - viewport.yMin) / n;
  const grid: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const row: number[] = [];
    for (let j = 0; j <= n; j++) {
      row.push(fn(viewport.xMin + j * dx, viewport.yMin + i * dy));
    }
    grid.push(row);
  }
  return { grid: gridOf(grid), dx, dy };
}

const UNIT = { xMin: 0, xMax: 1, yMin: 0, yMax: 1 };

/** Sorts each segment's endpoints so the comparison ignores direction and order. */
function endpointPairs(segments: { points: Point2D[] }[]): string[] {
  return segments
    .map((s) => {
      const ends = [s.points[0]!, s.points[s.points.length - 1]!]
        .map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)
        .sort();
      return ends.join(' | ');
    })
    .sort();
}

describe('marchingSquares saddle cells', () => {
  // grid[i][j]: i is the row (y), j the column (x). BL = [0][0], BR = [0][1],
  // TL = [1][0], TR = [1][1]. Positive corners are inside (>= isovalue).

  it('case 5, centre inside: cuts off BR and TL with two segments', () => {
    // BL = 2, TR = 2 inside; BR = -1, TL = -1 outside; centre average 0.5 >= 0.
    const grid = gridOf([
      [2, -1],
      [-1, 2],
    ]);
    const result = marchingSquares(grid, 0, 1, 1, UNIT);
    // Crossings: bottom at x = 2/3, right at y = 1/3, top at x = 1/3, left at y = 2/3.
    // BR chord joins bottom and right; TL chord joins top and left.
    expect(endpointPairs(result)).toEqual(
      ['0.000,0.667 | 0.333,1.000', '0.667,0.000 | 1.000,0.333'].sort(),
    );
  });

  it('case 5, centre outside: cuts off BL and TR with two segments', () => {
    // BL = 1, TR = 1 inside; BR = -2, TL = -2 outside; centre average -0.5 < 0.
    const grid = gridOf([
      [1, -2],
      [-2, 1],
    ]);
    const result = marchingSquares(grid, 0, 1, 1, UNIT);
    // Crossings: bottom x = 1/3, left y = 1/3, right y = 2/3, top x = 2/3.
    expect(endpointPairs(result)).toEqual(
      ['0.000,0.333 | 0.333,0.000', '0.667,1.000 | 1.000,0.667'].sort(),
    );
  });

  it('case 10, centre inside: cuts off BL and TR with two segments', () => {
    // BR = 2, TL = 2 inside; BL = -1, TR = -1 outside; centre average 0.5 >= 0.
    const grid = gridOf([
      [-1, 2],
      [2, -1],
    ]);
    const result = marchingSquares(grid, 0, 1, 1, UNIT);
    // Crossings: bottom x = 1/3, left y = 1/3, right y = 2/3, top x = 2/3.
    expect(endpointPairs(result)).toEqual(
      ['0.000,0.333 | 0.333,0.000', '0.667,1.000 | 1.000,0.667'].sort(),
    );
  });

  it('case 10, centre outside: cuts off BR and TL with two segments', () => {
    // BR = 1, TL = 1 inside; BL = -2, TR = -2 outside; centre average -0.5 < 0.
    const grid = gridOf([
      [-2, 1],
      [1, -2],
    ]);
    const result = marchingSquares(grid, 0, 1, 1, UNIT);
    // Crossings: bottom x = 2/3, right y = 1/3, top x = 1/3, left y = 2/3.
    expect(endpointPairs(result)).toEqual(
      ['0.000,0.667 | 0.333,1.000', '0.667,0.000 | 1.000,0.333'].sort(),
    );
  });

  it('separates the two branches of the hyperbola x*y = 0.5 without crossing quadrants', () => {
    const viewport = { xMin: -2, xMax: 2, yMin: -2, yMax: 2 };
    const { grid, dx, dy } = sampleGrid((x, y) => x * y - 0.5, viewport, 40);
    const result = marchingSquares(grid, 0, dx, dy, viewport);
    expect(result).toHaveLength(2);
    for (const segment of result) {
      const signs = new Set(segment.points.map((p) => Math.sign(p.x)));
      expect(signs.size).toBe(1);
      // Every vertex lies on (or within one cell of) the true curve x*y = 0.5.
      for (const p of segment.points) {
        expect(Math.abs(p.x * p.y - 0.5)).toBeLessThan(0.25);
      }
    }
  });
});

describe('marchingSquares tracing continuity', () => {
  it('never jumps further than one cell diagonal between consecutive points (unit circle)', () => {
    const viewport = { xMin: -2, xMax: 2, yMin: -2, yMax: 2 };
    const n = 40;
    const { grid, dx, dy } = sampleGrid((x, y) => x * x + y * y - 1, viewport, n);
    const result = marchingSquares(grid, 0, dx, dy, viewport);
    const diagonal = Math.hypot(dx, dy);

    // One closed loop: the unit circle.
    expect(result).toHaveLength(1);
    const pts = result[0]!.points;
    for (let k = 1; k < pts.length; k++) {
      const d = Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y);
      expect(d).toBeLessThanOrEqual(diagonal + 1e-12);
    }
    // The loop is closed: last point repeats the first.
    expect(pts[pts.length - 1]).toEqual(pts[0]);

    // Polyline length approximates the circumference 2*pi (inscribed polygon, cell 0.1).
    let length = 0;
    for (let k = 1; k < pts.length; k++) {
      length += Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y);
    }
    expect(Math.abs(length - 2 * Math.PI)).toBeLessThan(0.05);
  });

  it('traces sin(x)*sin(y) = 0 grid lines as continuous chains', () => {
    const viewport = { xMin: -4, xMax: 4, yMin: -4, yMax: 4 };
    const { grid, dx, dy } = sampleGrid(
      (x, y) => Math.sin(x + 0.05) * Math.sin(y + 0.07),
      viewport,
      64,
    );
    const result = marchingSquares(grid, 0, dx, dy, viewport);
    const diagonal = Math.hypot(dx, dy);
    expect(result.length).toBeGreaterThan(0);
    for (const segment of result) {
      for (let k = 1; k < segment.points.length; k++) {
        const a = segment.points[k - 1]!;
        const b = segment.points[k]!;
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(diagonal + 1e-12);
      }
    }
  });
});

describe('marchingSquaresFilledTriangles origin (plot-engine-31)', () => {
  it('subtracts the origin in f64 before narrowing to f32', () => {
    // A unit cell far from the origin: its corners (1e6, 1e6) .. (1e6 + 1, 1e6 + 1)
    // are exactly representable in f64 but 1e6 + 0.1 style offsets are not in f32.
    const base = 1_000_000;
    const view = { xMin: base, xMax: base + 1, yMin: base, yMax: base + 1 };
    const grid = gridOf([
      [1, 1],
      [1, 1],
    ]);
    const absolute = marchingSquaresFilledTriangles(grid, 0, 1, 1, view);
    const relative = marchingSquaresFilledTriangles(grid, 0, 1, 1, view, {
      x: base + 0.5,
      y: base + 0.5,
    });
    expect(relative).toHaveLength(12);
    expect(absolute).toHaveLength(12);
    for (const v of relative) expect(Math.abs(v)).toBe(0.5);
  });
});
