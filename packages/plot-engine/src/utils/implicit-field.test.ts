import { describe, expect, it } from 'vitest';
import {
  combineIntersectionGrids,
  DEFAULT_FIELD_RESOLUTION,
  sampleScalarField,
} from './implicit-field';
import { marchingSquares } from './marching-squares';

const VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

describe('sampleScalarField small features (plot-engine-07)', () => {
  it('keeps a circle smaller than one coarse cell (radius 0.1 on [-10, 10]^2)', () => {
    const cx = 0.2;
    const cy = 0.2;
    const r = 0.1;
    const f = (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2 - r * r;

    const field = sampleScalarField(f, VIEW);
    const contours = marchingSquares(field, 0, field.dx, field.dy, VIEW);

    // The circle is found and every contour vertex lies close to it. The fine
    // cell is 20/256 = 0.078 wide, so linear interpolation of the quadratic
    // across a cell is accurate to a few hundredths.
    expect(contours.length).toBeGreaterThan(0);
    for (const contour of contours) {
      for (const p of contour.points) {
        expect(Math.abs(Math.hypot(p.x - cx, p.y - cy) - r)).toBeLessThan(0.04);
      }
    }

    // The inside of the circle is negative in the sampled grid (region fills).
    const negatives = Array.from(field.values).filter((v) => v < 0).length;
    expect(negatives).toBeGreaterThan(0);
  });

  it('keeps a curve that enters and leaves a coarse cell through the same edge', () => {
    // The parabola cap y = 0.2 - 8 (x - 0.195)^2 rises above the coarse grid
    // line y = 0 only for x in (0.037, 0.353), inside the coarse cell
    // [0, 0.39]^2, so it enters and leaves that cell through its bottom edge
    // and all four of its corners are positive.
    const g = (x: number, y: number) => y - (0.2 - 8 * (x - 0.195) ** 2);

    const field = sampleScalarField(g, VIEW);
    let capSamples = 0;
    for (let i = 0; i <= field.ny; i++) {
      const y = VIEW.yMin + i * field.dy;
      if (y <= 0.01) continue;
      for (let j = 0; j <= field.nx; j++) {
        const x = VIEW.xMin + j * field.dx;
        if (field.values[i * field.cols + j]! < 0) {
          capSamples++;
          // Every negative sample above the grid line is truly under the cap.
          expect(g(x, y)).toBeLessThan(0);
        }
      }
    }
    // Fine samples under the cap: x in {0.078, 0.156, 0.234, 0.313} at y = 0.078,
    // and x in {0.156, 0.234} at y = 0.156.
    expect(capSamples).toBe(6);
  });

  it('still interpolates cells far from the curve instead of evaluating everything', () => {
    let calls = 0;
    const f = (x: number, y: number) => {
      calls++;
      return x * x + y * y - 25;
    };

    sampleScalarField(f, VIEW);

    const full = (DEFAULT_FIELD_RESOLUTION.x + 1) * (DEFAULT_FIELD_RESOLUTION.y + 1);
    expect(calls).toBeLessThan(full / 2);
  });
});

describe('ScalarField storage and intersections (plot-engine-30)', () => {
  const small = { xMin: 0, xMax: 4, yMin: 0, yMax: 2 };

  it('stores one row-major Float64Array with cols and rows', () => {
    const field = sampleScalarField((x, y) => x + 10 * y, small, { x: 4, y: 2 });
    expect(field.values).toBeInstanceOf(Float64Array);
    expect(field.cols).toBe(5);
    expect(field.rows).toBe(3);
    expect(field.values).toHaveLength(15);
    // values[i * cols + j] = F(xMin + j·dx, yMin + i·dy)
    expect(field.values[2 * field.cols + 3]).toBe(3 + 10 * 2 * field.dy);
  });

  it('combines layers as min(dir·F), propagating NaN', () => {
    const a = sampleScalarField((x) => x - 2, small, { x: 4, y: 2 });
    const b = sampleScalarField((_x, y) => (y === 1 ? Number.NaN : y - 0.5), small, {
      x: 4,
      y: 2,
    });
    const combined = combineIntersectionGrids([
      { field: a, dir: 1 },
      { field: b, dir: -1 },
    ]);
    expect(combined.cols).toBe(5);
    expect(combined.rows).toBe(3);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 5; j++) {
        const at = i * 5 + j;
        const expected = Number.isNaN(b.values[at]!)
          ? Number.NaN
          : Math.min(a.values[at]!, -b.values[at]!);
        expect(combined.values[at]).toBe(expected);
      }
    }
  });

  it('returns the same combined grid for the same fields and directions', () => {
    const a = sampleScalarField((x) => x - 2, small, { x: 4, y: 2 });
    const b = sampleScalarField((_x, y) => y - 1, small, { x: 4, y: 2 });
    const layers = [
      { field: a, dir: 1 as const },
      { field: b, dir: 1 as const },
    ];
    const first = combineIntersectionGrids(layers);
    expect(combineIntersectionGrids([...layers])).toBe(first);
    // A flipped direction is a different intersection, not a stale hit.
    const flipped = combineIntersectionGrids([layers[0]!, { field: b, dir: -1 }]);
    expect(flipped).not.toBe(first);
    expect(flipped.values[0]).toBe(Math.min(a.values[0]!, -b.values[0]!));
  });

  it('is empty for no layers', () => {
    expect(combineIntersectionGrids([]).values).toHaveLength(0);
  });
});
