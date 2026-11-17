/**
 * Marching Squares algorithm for implicit plot contours
 * Finds iso-contours where f(x,y) = isovalue
 * @module utils/marching-squares
 */

import type { Point2D } from '../types/index';
import type { ScalarGrid } from './implicit-field';

/**
 * Contour segment resulting from marching squares
 */
export interface ContourSegment {
  points: Point2D[];
}

/**
 * Configuration for viewport transformation
 */
interface Viewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/**
 * Marching squares lookup table.
 * Each entry lists edge pairs; every pair is one segment inside the cell.
 * Edges are numbered: 0=bottom, 1=right, 2=top, 3=left.
 *
 * The saddle cases (5 = 0101 and 10 = 1010) have two decompositions and are
 * resolved by `resolveSaddleEdges`; their entries here are empty.
 */
const MARCHING_SQUARES_CASES: readonly (readonly number[])[] = [
  [], // 0000: all outside
  [0, 3], // 0001: bottom-left corner inside
  [0, 1], // 0010: bottom-right corner inside
  [1, 3], // 0011: bottom edge inside
  [1, 2], // 0100: top-right corner inside
  [], // 0101: saddle, resolved by resolveSaddleEdges
  [0, 2], // 0110: right edge inside
  [2, 3], // 0111: top-left corner outside
  [2, 3], // 1000: top-left corner inside
  [0, 2], // 1001: left edge inside
  [], // 1010: saddle, resolved by resolveSaddleEdges
  [1, 2], // 1011: top-right corner outside
  [1, 3], // 1100: top edge inside
  [0, 1], // 1101: bottom-right corner outside
  [0, 3], // 1110: bottom-left corner outside
  [], // 1111: all inside
];

/** Saddle decomposition that cuts off the BR and TL corners. */
const CUT_BR_TL: readonly number[] = [0, 1, 2, 3];
/** Saddle decomposition that cuts off the BL and TR corners. */
const CUT_BL_TR: readonly number[] = [0, 3, 1, 2];

/** Mean of the four corner values of cell (i, j). */
function cellCenterValue({ values, cols }: ScalarGrid, i: number, j: number): number {
  const at = i * cols + j;
  return (values[at]! + values[at + 1]! + values[at + cols]! + values[at + cols + 1]!) / 4;
}

/**
 * Resolves the ambiguous saddle cases (5 and 10) with the average of the four
 * corners as the cell-centre value. Each result is two segments, and each
 * segment cuts off one corner.
 *
 * Case 5 (0101, BL and TR inside):
 *   centre inside  => the inside band joins BL and TR; cut off BR [0, 1] and TL [2, 3]
 *   centre outside => BL and TR are separate; cut off BL [0, 3] and TR [1, 2]
 *
 * Case 10 (1010, BR and TL inside):
 *   centre inside  => the inside band joins BR and TL; cut off BL [0, 3] and TR [1, 2]
 *   centre outside => BR and TL are separate; cut off BR [0, 1] and TL [2, 3]
 *
 * `marchingSquaresFilledTriangles` applies the same rule, so contours and fills agree.
 */
function resolveSaddleEdges(
  grid: ScalarGrid,
  i: number,
  j: number,
  cellCase: number,
  isovalue: number,
): readonly number[] {
  const centerValue = cellCenterValue(grid, i, j);
  const centerInside = centerValue >= isovalue;
  if (cellCase === 5) return centerInside ? CUT_BR_TL : CUT_BL_TR;
  return centerInside ? CUT_BL_TR : CUT_BR_TL;
}

/**
 * Global id of a cell edge, shared by the two cells that border it.
 * Horizontal edges get even ids, vertical edges odd ids.
 */
function edgeKey(i: number, j: number, edge: number, cols: number): number {
  switch (edge) {
    case 0:
      return 2 * (i * cols + j); // bottom: horizontal edge on grid row i
    case 2:
      return 2 * ((i + 1) * cols + j); // top: horizontal edge on grid row i + 1
    case 3:
      return 2 * (i * cols + j) + 1; // left: vertical edge on grid column j
    default:
      return 2 * (i * cols + j + 1) + 1; // right: vertical edge on grid column j + 1
  }
}

/**
 * Applies the Marching Squares algorithm to find iso-contours.
 *
 * Every cell emits its segments (saddles resolved by the centre value), and
 * each segment joins two edge crossings. Crossings are keyed by global edge
 * id, so neighbouring cells share them, and the segments are stitched into
 * polylines through those keys. A closed contour comes back as one polyline
 * whose last point repeats its first; an open one ends at the grid border or
 * next to a cell with a NaN corner.
 *
 * @param grid - Row-major function values; `values[i * cols + j]` is the value at
 *   `x = xMin + j * dx`, `y = yMin + i * dy`
 * @param isovalue - Target value for the contour (typically 0 for implicit plots)
 * @param dx - Grid spacing in x direction
 * @param dy - Grid spacing in y direction
 * @param viewport - Viewport bounds for coordinate transformation
 * @returns Array of contour polylines
 */
export function marchingSquares(
  grid: ScalarGrid,
  isovalue: number,
  dx: number,
  dy: number,
  viewport: Viewport,
): ContourSegment[] {
  const { rows, cols } = grid;
  if (rows === 0 || cols === 0) return [];

  // Segment s joins the edge crossings segA[s] and segB[s] (edge keys).
  const segA: number[] = [];
  const segB: number[] = [];
  const pointOf = new Map<number, Point2D>();
  // Edge key -> the segments that end on it (at most two: one per bordering cell).
  const incident = new Map<number, number[]>();

  const addEndpoint = (key: number, i: number, j: number, edge: number, seg: number): void => {
    if (!pointOf.has(key)) {
      const p = getEdgePoint(grid, i, j, edge, isovalue, dx, dy, viewport);
      if (p) pointOf.set(key, p);
    }
    const list = incident.get(key);
    if (list) list.push(seg);
    else incident.set(key, [seg]);
  };

  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const cellCase = getCellCase(grid, i, j, isovalue);
      if (cellCase === 0 || cellCase === 15) continue;

      const edges =
        cellCase === 5 || cellCase === 10
          ? resolveSaddleEdges(grid, i, j, cellCase, isovalue)
          : MARCHING_SQUARES_CASES[cellCase]!;

      for (let e = 0; e + 1 < edges.length; e += 2) {
        const e1 = edges[e]!;
        const e2 = edges[e + 1]!;
        const k1 = edgeKey(i, j, e1, cols);
        const k2 = edgeKey(i, j, e2, cols);
        const seg = segA.length;
        segA.push(k1);
        segB.push(k2);
        addEndpoint(k1, i, j, e1, seg);
        addEndpoint(k2, i, j, e2, seg);
      }
    }
  }

  const used = new Uint8Array(segA.length);

  /** The other end of segment `seg`, seen from edge key `from`. */
  const otherEnd = (seg: number, from: number): number =>
    segA[seg] === from ? segB[seg]! : segA[seg]!;

  /** An unused segment that ends on `key`, if any. */
  const nextSegment = (key: number): number | undefined =>
    incident.get(key)?.find((s) => used[s] === 0);

  /** Walks from `key` through unused segments, appending every key it reaches to `out`. */
  const walk = (key: number, out: number[]): void => {
    let current = key;
    for (let seg = nextSegment(current); seg !== undefined; seg = nextSegment(current)) {
      used[seg] = 1;
      current = otherEnd(seg, current);
      out.push(current);
    }
  };

  const contours: ContourSegment[] = [];
  for (let s = 0; s < segA.length; s++) {
    if (used[s] !== 0) continue;
    used[s] = 1;
    const start = segA[s]!;
    const end = segB[s]!;

    // Extend forward from `end`; unless that closed the loop, extend backward from `start`.
    const forward: number[] = [end];
    walk(end, forward);
    const backward: number[] = [];
    if (forward[forward.length - 1] !== start) walk(start, backward);

    const points: Point2D[] = [];
    for (const key of [...backward.reverse(), start, ...forward]) {
      const p = pointOf.get(key);
      if (p) points.push(p);
    }
    if (points.length >= 2) contours.push({ points });
  }

  return contours;
}

/**
 * Gets the cell case (0-15) based on which corners are inside the contour.
 * Cells with any NaN corner (singularities, domain holes) return 0 — they are
 * skipped instead of manufacturing fake contours through undefined regions.
 */
function getCellCase(
  { values, rows, cols }: ScalarGrid,
  i: number,
  j: number,
  isovalue: number,
): number {
  if (i >= rows - 1 || j >= cols - 1) return 0;

  const at = i * cols + j;
  const c00 = values[at]!;
  const c10 = values[at + 1]!;
  const c11 = values[at + cols + 1]!;
  const c01 = values[at + cols]!;

  if (Number.isNaN(c00) || Number.isNaN(c10) || Number.isNaN(c11) || Number.isNaN(c01)) {
    return 0;
  }

  const v00 = c00 >= isovalue ? 1 : 0; // bottom-left
  const v10 = c10 >= isovalue ? 1 : 0; // bottom-right
  const v11 = c11 >= isovalue ? 1 : 0; // top-right
  const v01 = c01 >= isovalue ? 1 : 0; // top-left

  return v00 | (v10 << 1) | (v11 << 2) | (v01 << 3);
}

/**
 * Calculates the intersection point on a cell edge using linear interpolation
 */
function getEdgePoint(
  { values, rows, cols }: ScalarGrid,
  i: number,
  j: number,
  edge: number,
  isovalue: number,
  dx: number,
  dy: number,
  viewport: Viewport,
): Point2D | null {
  if (i >= rows - 1 || j >= cols - 1) return null;

  const at = i * cols + j;
  let x = 0;
  let y = 0;

  // Get values at edge endpoints and interpolate
  switch (edge) {
    case 0: {
      // Bottom edge
      const v0 = values[at]!;
      const v1 = values[at + 1]!;
      const t = (isovalue - v0) / (v1 - v0);
      x = viewport.xMin + (j + t) * dx;
      y = viewport.yMin + i * dy;
      break;
    }
    case 1: {
      // Right edge
      const v0 = values[at + 1]!;
      const v1 = values[at + cols + 1]!;
      const t = (isovalue - v0) / (v1 - v0);
      x = viewport.xMin + (j + 1) * dx;
      y = viewport.yMin + (i + t) * dy;
      break;
    }
    case 2: {
      // Top edge
      const v0 = values[at + cols]!;
      const v1 = values[at + cols + 1]!;
      const t = (isovalue - v0) / (v1 - v0);
      x = viewport.xMin + (j + t) * dx;
      y = viewport.yMin + (i + 1) * dy;
      break;
    }
    case 3: {
      // Left edge
      const v0 = values[at]!;
      const v1 = values[at + cols]!;
      const t = (isovalue - v0) / (v1 - v0);
      x = viewport.xMin + j * dx;
      y = viewport.yMin + (i + t) * dy;
      break;
    }
  }

  return { x, y };
}

/**
 * Filled-region marching squares: emits a triangle list covering the region
 * where `grid >= isovalue`, with sub-cell accuracy at the boundary via the
 * same edge interpolation as the contour tracer.
 *
 * Per cell, the inside region is the cell polygon clipped by the isoline:
 * a perimeter walk collects inside corners and sign-change edge crossings in
 * order (every such polygon is the cell rectangle with corner chops — always
 * convex — so a triangle fan is exact). Saddle cells (cases 5/10) reuse the
 * contour tracer's center-average disambiguation: center inside yields the
 * connected hexagon band, center outside yields two separate corner
 * triangles. Cells with any NaN corner are skipped (holes at singularities).
 *
 * @param origin - Point subtracted from every vertex in f64 before the
 *   result narrows to f32, so a GPU renderer can draw relative to the
 *   viewport centre without losing precision at deep zoom. Defaults to (0, 0).
 * @returns Flat `[x, y, x, y, ...]` triangle list in math coordinates (minus
 *          `origin`), suitable for gl.TRIANGLES / WebGPU triangle-list / Path2D.
 */
export function marchingSquaresFilledTriangles(
  grid: ScalarGrid,
  isovalue: number,
  dx: number,
  dy: number,
  viewport: Viewport,
  origin: Point2D = { x: 0, y: 0 },
): Float32Array {
  const { rows, cols } = grid;
  if (rows === 0 || cols === 0) return new Float32Array(0);

  const out: number[] = [];

  const pushTriangle = (a: Point2D, b: Point2D, c: Point2D): void => {
    out.push(
      a.x - origin.x,
      a.y - origin.y,
      b.x - origin.x,
      b.y - origin.y,
      c.x - origin.x,
      c.y - origin.y,
    );
  };

  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const cellCase = getCellCase(grid, i, j, isovalue);
      if (cellCase === 0) continue;

      const x0 = viewport.xMin + j * dx;
      const x1 = viewport.xMin + (j + 1) * dx;
      const y0 = viewport.yMin + i * dy;
      const y1 = viewport.yMin + (i + 1) * dy;

      if (cellCase === 15) {
        // Fully inside: two triangles covering the whole cell
        pushTriangle({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 });
        pushTriangle({ x: x0, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 });
        continue;
      }

      const bl = (cellCase & 1) !== 0;
      const br = (cellCase & 2) !== 0;
      const tr = (cellCase & 4) !== 0;
      const tl = (cellCase & 8) !== 0;

      const edgePoint = (edge: number): Point2D | null =>
        getEdgePoint(grid, i, j, edge, isovalue, dx, dy, viewport);

      // Saddle cells: match resolveSaddleEdges' center-average rule. When the
      // center is outside, the two inside corners are disjoint triangles; when
      // inside, fall through to the perimeter walk (connected hexagon band).
      if (cellCase === 5 || cellCase === 10) {
        if (cellCenterValue(grid, i, j) < isovalue) {
          const e0 = edgePoint(0);
          const e1 = edgePoint(1);
          const e2 = edgePoint(2);
          const e3 = edgePoint(3);
          if (!e0 || !e1 || !e2 || !e3) continue;
          if (cellCase === 5) {
            // BL and TR inside
            pushTriangle({ x: x0, y: y0 }, e0, e3);
            pushTriangle({ x: x1, y: y1 }, e2, e1);
          } else {
            // BR and TL inside
            pushTriangle({ x: x1, y: y0 }, e1, e0);
            pushTriangle({ x: x0, y: y1 }, e3, e2);
          }
          continue;
        }
      }

      // Perimeter walk: inside corners + sign-change edge crossings, in
      // order around the cell. The result is the cell rectangle with corner
      // chops — always convex — so a fan from the first vertex is exact.
      const poly: Point2D[] = [];
      if (bl) poly.push({ x: x0, y: y0 });
      if (bl !== br) {
        const p = edgePoint(0);
        if (p) poly.push(p);
      }
      if (br) poly.push({ x: x1, y: y0 });
      if (br !== tr) {
        const p = edgePoint(1);
        if (p) poly.push(p);
      }
      if (tr) poly.push({ x: x1, y: y1 });
      if (tr !== tl) {
        const p = edgePoint(2);
        if (p) poly.push(p);
      }
      if (tl) poly.push({ x: x0, y: y1 });
      if (tl !== bl) {
        const p = edgePoint(3);
        if (p) poly.push(p);
      }

      for (let k = 1; k < poly.length - 1; k++) {
        pushTriangle(poly[0]!, poly[k]!, poly[k + 1]!);
      }
    }
  }

  return new Float32Array(out);
}
