/**
 * Scalar-field sampling for implicit curves and inequality regions.
 *
 * `sampleScalarField` evaluates F(x, y) on a regular grid using an adaptive
 * two-level scheme. A coarse pass (48 cells per axis) marks a cell active when
 * F changes sign across its corners, a corner is NaN, or F comes near zero:
 * the smallest |corner| is within twice a local Lipschitz estimate (the
 * steepest coarse slope over the cell and its neighbours) times half the
 * cell diagonal. Active cells receive exact fine-grid evaluations; the rest
 * is bilinearly interpolated from the coarse corners, which keeps their sign.
 * The near-zero test catches closed features smaller than a coarse cell and
 * curves that enter and leave a cell through one edge, while the number of
 * field evaluations still drops by a large factor for typical curves.
 *
 * Limit: the Lipschitz estimate comes from coarse samples, so a feature
 * whose F is near zero over a region much smaller than a coarse cell while
 * F is large at every surrounding coarse corner (a narrow, deep spike) can
 * still be missed; contours are exact up to that limit and to the fine-grid
 * resolution.
 *
 * Non-finite samples stay NaN — they are *not* zeroed. Zeroing manufactured
 * fake F = 0 contours along every singularity/domain hole (the historical
 * behaviour of both renderImplicit implementations); NaN cells are instead
 * skipped by the (NaN-aware) marching squares and masked out by shaders.
 *
 * @module utils/implicit-field
 */

import type { Viewport } from '../types/index';
import { getFunctionId } from './fn-identity';

/** Scalar values on a regular grid, stored row-major in one typed array. */
export interface ScalarGrid {
  /** `values[i * cols + j]` = F(xMin + j·dx, yMin + i·dy); NaN marks an undefined sample */
  values: Float64Array;
  /** Number of columns (samples along x) */
  cols: number;
  /** Number of rows (samples along y) */
  rows: number;
}

/** A sampled scalar field over a viewport-aligned regular grid. */
export interface ScalarField extends ScalarGrid {
  /** Number of cells in x (the grid has nx + 1 columns) */
  nx: number;
  /** Number of cells in y (the grid has ny + 1 rows) */
  ny: number;
  /** Grid spacing in x */
  dx: number;
  /** Grid spacing in y */
  dy: number;
}

type FieldViewport = Omit<Viewport, 'zMin' | 'zMax'>;

/** Number of coarse cells per axis in the first sampling pass. */
const COARSE_CELLS = 48;

/** Default fine-grid resolution (cells per axis). */
export const DEFAULT_FIELD_RESOLUTION = { x: 256, y: 256 } as const;

function safeEval(fn: (x: number, y: number) => number, x: number, y: number): number {
  try {
    const v = fn(x, y);
    return Number.isFinite(v) ? v : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

/**
 * Samples F(x, y) over the viewport on a (resolution.y + 1) × (resolution.x + 1)
 * grid using coarse-then-refine adaptive evaluation. See module docs.
 */
export function sampleScalarField(
  fn: (x: number, y: number) => number,
  viewport: FieldViewport,
  resolution: { x: number; y: number } = DEFAULT_FIELD_RESOLUTION,
): ScalarField {
  const nx = Math.max(1, Math.floor(resolution.x));
  const ny = Math.max(1, Math.floor(resolution.y));
  const dx = (viewport.xMax - viewport.xMin) / nx;
  const dy = (viewport.yMax - viewport.yMin) / ny;

  const cols = nx + 1;
  const rows = ny + 1;
  const values = new Float64Array(rows * cols);

  const xAt = (j: number) => viewport.xMin + j * dx;
  const yAt = (i: number) => viewport.yMin + i * dy;

  // Small grids: exact evaluation everywhere, no adaptivity needed.
  if (nx <= COARSE_CELLS || ny <= COARSE_CELLS) {
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        values[i * cols + j] = safeEval(fn, xAt(j), yAt(i));
      }
    }
    return { values, cols, rows, nx, ny, dx, dy };
  }

  // --- Coarse pass -----------------------------------------------------
  // Coarse corners are snapped onto fine grid indices so their exact values
  // can be written straight into the fine grid.
  const coarseJ: number[] = new Array(COARSE_CELLS + 1);
  const coarseI: number[] = new Array(COARSE_CELLS + 1);
  for (let k = 0; k <= COARSE_CELLS; k++) {
    coarseJ[k] = Math.round((k * nx) / COARSE_CELLS);
    coarseI[k] = Math.round((k * ny) / COARSE_CELLS);
  }

  const coarse: number[][] = new Array(COARSE_CELLS + 1);
  for (let ci = 0; ci <= COARSE_CELLS; ci++) {
    coarse[ci] = new Array<number>(COARSE_CELLS + 1);
    for (let cj = 0; cj <= COARSE_CELLS; cj++) {
      coarse[ci]![cj] = safeEval(fn, xAt(coarseJ[cj]!), yAt(coarseI[ci]!));
    }
  }

  // --- Local Lipschitz estimate per coarse cell ------------------------
  // slope[ci][cj] is the steepest finite-difference slope |ΔF| / length over
  // the four edges of coarse cell (ci, cj); NaN corners are skipped.
  const slope: Float64Array[] = new Array(COARSE_CELLS);
  for (let ci = 0; ci < COARSE_CELLS; ci++) {
    const row = new Float64Array(COARSE_CELLS);
    const hy = (coarseI[ci + 1]! - coarseI[ci]!) * Math.abs(dy);
    for (let cj = 0; cj < COARSE_CELLS; cj++) {
      const hx = (coarseJ[cj + 1]! - coarseJ[cj]!) * Math.abs(dx);
      const v00 = coarse[ci]![cj]!;
      const v01 = coarse[ci]![cj + 1]!;
      const v10 = coarse[ci + 1]![cj]!;
      const v11 = coarse[ci + 1]![cj + 1]!;
      let s = 0;
      const edge = (a: number, b: number, h: number) => {
        const d = Math.abs(b - a) / h;
        if (d > s) s = d; // false for NaN, so NaN edges never count
      };
      edge(v00, v01, hx);
      edge(v10, v11, hx);
      edge(v00, v10, hy);
      edge(v01, v11, hy);
      row[cj] = s;
    }
    slope[ci] = row;
  }

  // --- Refine / interpolate per coarse cell -----------------------------
  for (let ci = 0; ci < COARSE_CELLS; ci++) {
    const i0 = coarseI[ci]!;
    const i1 = coarseI[ci + 1]!;
    for (let cj = 0; cj < COARSE_CELLS; cj++) {
      const j0 = coarseJ[cj]!;
      const j1 = coarseJ[cj + 1]!;

      const v00 = coarse[ci]![cj]!;
      const v01 = coarse[ci]![cj + 1]!;
      const v10 = coarse[ci + 1]![cj]!;
      const v11 = coarse[ci + 1]![cj + 1]!;

      const hasNaN =
        Number.isNaN(v00) || Number.isNaN(v01) || Number.isNaN(v10) || Number.isNaN(v11);
      const allPositive = v00 > 0 && v01 > 0 && v10 > 0 && v11 > 0;
      const allNegative = v00 < 0 && v01 < 0 && v10 < 0 && v11 < 0;

      // A sign-constant cell can still hide a zero: with |∇F| <= L inside the
      // cell, F keeps its sign only if every point is farther than
      // min|corner| / L from the nearest corner, and no point is farther than
      // half the diagonal from one. L is estimated as the steepest slope over
      // this cell and its 8 neighbours, doubled because finite differences
      // underestimate the true gradient.
      let lipschitz = 0;
      for (let ni = Math.max(0, ci - 1); ni <= Math.min(COARSE_CELLS - 1, ci + 1); ni++) {
        for (let nj = Math.max(0, cj - 1); nj <= Math.min(COARSE_CELLS - 1, cj + 1); nj++) {
          lipschitz = Math.max(lipschitz, slope[ni]![nj]!);
        }
      }
      const halfDiagonal = 0.5 * Math.hypot((j1 - j0) * dx, (i1 - i0) * dy);
      const minCorner = Math.min(Math.abs(v00), Math.abs(v01), Math.abs(v10), Math.abs(v11));
      const nearZero = minCorner <= 2 * lipschitz * halfDiagonal;

      const active = hasNaN || !(allPositive || allNegative) || nearZero;

      // The cell owns fine rows [i0, i1) and cols [j0, j1); the final coarse
      // row/column also owns its trailing fine boundary line.
      const iEnd = ci === COARSE_CELLS - 1 ? i1 : i1 - 1;
      const jEnd = cj === COARSE_CELLS - 1 ? j1 : j1 - 1;

      if (active) {
        for (let i = i0; i <= iEnd; i++) {
          for (let j = j0; j <= jEnd; j++) {
            values[i * cols + j] = safeEval(fn, xAt(j), yAt(i));
          }
        }
      } else {
        const di = i1 - i0;
        const dj = j1 - j0;
        for (let i = i0; i <= iEnd; i++) {
          const ty = di === 0 ? 0 : (i - i0) / di;
          const left = v00 + (v10 - v00) * ty;
          const right = v01 + (v11 - v01) * ty;
          for (let j = j0; j <= jEnd; j++) {
            const tx = dj === 0 ? 0 : (j - j0) / dj;
            values[i * cols + j] = left + (right - left) * tx;
          }
        }
      }
    }
  }

  return { values, cols, rows, nx, ny, dx, dy };
}

/**
 * Maximum retained (fn, viewport, resolution) entries per cache instance.
 * Each 256² field is ~0.5 MB, so 64 entries bound worst-case memory to ~32 MB
 * while keeping recent pan/zoom steps for several relations warm.
 */
export const SCALAR_FIELD_CACHE_MAX_ENTRIES = 64;

/**
 * Per-renderer-instance LRU cache of sampled scalar fields, keyed by function
 * closure identity (see utils/fn-identity) + viewport + resolution. Mirrors
 * the CartesianSampleCache Map-reinsert LRU pattern.
 */
export class ScalarFieldCache {
  /** Insertion-ordered: first key = least recently used (hits re-insert). */
  private cache = new Map<string, ScalarField>();

  get(
    fn: (x: number, y: number) => number,
    viewport: FieldViewport,
    resolution: { x: number; y: number } = DEFAULT_FIELD_RESOLUTION,
  ): ScalarField {
    const key = `${getFunctionId(fn)}:${viewport.xMin}:${viewport.xMax}:${viewport.yMin}:${viewport.yMax}:${resolution.x}:${resolution.y}`;
    const cached = this.cache.get(key);
    if (cached) {
      // LRU touch: re-insert so this key moves to the most-recent position
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }

    const field = sampleScalarField(fn, viewport, resolution);
    if (this.cache.size >= SCALAR_FIELD_CACHE_MAX_ENTRIES) {
      const lru = this.cache.keys().next().value;
      if (lru !== undefined) this.cache.delete(lru);
    }
    this.cache.set(key, field);
    return field;
  }

  /** Drops all cached fields. Call on renderer dispose to release memory. */
  clear(): void {
    this.cache.clear();
  }
}

/** One field of an intersection and the sign that makes its inside positive. */
export interface DirectedField {
  field: ScalarGrid;
  /** `1` shades where F > 0, `-1` where F < 0 */
  dir: 1 | -1;
}

/** One memoised intersection: the layers it was built from and its result. */
interface CombinedEntry {
  layers: readonly DirectedField[];
  result: ScalarGrid;
}

/** Combined grids kept per first layer; a relation set rarely has more than a few variants. */
const COMBINED_ENTRIES_PER_FIELD = 4;

/**
 * Combined grids by the identity of their first layer's values. A sampled
 * field never changes after sampling (ScalarFieldCache hands out the same
 * object while it is warm), so the same tuple of fields and directions always
 * yields the same grid and a frame that repeats it skips the rebuild. The
 * entries die with their first field.
 */
const combinedGrids = new WeakMap<Float64Array, CombinedEntry[]>();

function sameLayers(a: readonly DirectedField[], b: readonly DirectedField[]): boolean {
  return (
    a.length === b.length &&
    a.every((layer, k) => layer.field.values === b[k]!.field.values && layer.dir === b[k]!.dir)
  );
}

/**
 * Combines several directed scalar fields into a single intersection mask
 * field: elementwise `min(dir_k · values_k)`. The result is positive exactly
 * where every relation holds (dir·F > 0), so the combined grid can be fed to
 * the same fill/contour machinery as a single field. NaN propagates — a hole
 * in any layer is a hole in the intersection.
 *
 * Results are memoised per (field objects, directions) tuple; callers must
 * not mutate the returned grid.
 */
export function combineIntersectionGrids(layers: readonly DirectedField[]): ScalarGrid {
  const first = layers[0];
  if (!first) return { values: new Float64Array(0), cols: 0, rows: 0 };

  const known = combinedGrids.get(first.field.values);
  const hit = known?.find((entry) => sameLayers(entry.layers, layers));
  if (hit) return hit.result;

  const { rows, cols } = first.field;
  const out = new Float64Array(rows * cols);
  for (let at = 0; at < out.length; at++) {
    let min = Number.POSITIVE_INFINITY;
    for (const layer of layers) {
      const v = layer.dir * (layer.field.values[at] ?? Number.NaN);
      if (Number.isNaN(v)) {
        min = Number.NaN;
        break;
      }
      if (v < min) min = v;
    }
    out[at] = min;
  }

  const result: ScalarGrid = { values: out, cols, rows };
  const entry: CombinedEntry = { layers: [...layers], result };
  if (known) {
    known.push(entry);
    if (known.length > COMBINED_ENTRIES_PER_FIELD) known.shift();
  } else {
    combinedGrids.set(first.field.values, [entry]);
  }
  return result;
}
