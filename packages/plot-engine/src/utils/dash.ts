/**
 * CPU polyline dashing for GPU line-list rendering.
 *
 * WebGL/WebGPU line primitives have no native dash support, so dashed lines
 * (strict-inequality boundaries, dashed series) are emitted as independent
 * segment pairs by walking the polyline's arc length. The walk happens in a
 * scaled space: pass the viewport's pixels-per-unit on each axis and the
 * pattern lengths are measured in pixels, so horizontal and vertical dashes
 * have the same on-screen length on non-square viewports.
 *
 * @module utils/dash
 */

import type { Point2D } from '../types/index';

/** Scale factors that map polyline units to the space the dash lengths are measured in. */
export interface DashScale {
  /** Dash-space units per polyline x unit (for example pixels per math unit). */
  x: number;
  /** Dash-space units per polyline y unit. */
  y: number;
}

const UNIT_SCALE: DashScale = { x: 1, y: 1 };

/** Axis-aligned rectangle in polyline units. */
export interface DashClip {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** Pixels per math unit on each axis for a viewport drawn across the whole canvas. */
export function dashScaleFor(
  width: number,
  height: number,
  v: { xMin: number; xMax: number; yMin: number; yMax: number },
): DashScale {
  return { x: width / (v.xMax - v.xMin), y: height / (v.yMax - v.yMin) };
}

/**
 * Converts a polyline into dashed line-list pairs (even index = segment
 * start, odd index = segment end) for a dash pattern: `pattern` alternates
 * dash and gap lengths, measured in the space defined by `scale`, and an
 * odd-length pattern is repeated once, as `setLineDash` does. The returned
 * points stay in the polyline's own units.
 *
 * Pattern phase is continuous across polyline joints, and a dash that spans a
 * joint follows it: the joint vertex is emitted inside the dash, so corners
 * are not cut and the pairs of one dash share their joint points. Segments
 * with non-finite coordinates end the current dash and restart the pattern
 * after the break. A zero-length dash or gap is skipped. Returns `[]` when
 * the pattern has no positive dash or a negative or NaN length.
 *
 * With `clip`, only the part of each segment inside the rectangle is walked
 * and emitted: the pattern advances over the hidden part by arithmetic, so the
 * phase is the one the unclipped walk has and the work is bounded by what is
 * visible (a sampled curve can run 1e11 pixels off screen).
 *
 * @param points Polyline vertices.
 * @param pattern Dash and gap lengths in scaled units.
 * @param scale Scaled units per polyline unit on each axis (default 1:1).
 * @param clip Rectangle in polyline units outside which nothing is emitted.
 */
export function dashPattern(
  points: Point2D[],
  pattern: readonly number[],
  scale: DashScale = UNIT_SCALE,
  clip?: DashClip,
): Point2D[] {
  const lengths = pattern.length % 2 === 1 ? [...pattern, ...pattern] : [...pattern];
  if (points.length < 2 || lengths.some((length) => !(length >= 0))) return [];
  if (!lengths.some((length, i) => i % 2 === 0 && length > 0)) return [];
  if (!(scale.x > 0) || !(scale.y > 0) || !Number.isFinite(scale.x + scale.y)) return [];

  const out: Point2D[] = [];
  /** Pattern element being walked: even = dash, odd = gap. */
  let index = 0;
  /** Distance already travelled within element `index`. */
  let phase = 0;
  /** Vertices of the dash being drawn (null while inside a gap or before a start). */
  let run: Point2D[] | null = null;
  /** True until the pattern is (re)started at the next valid segment. */
  let needsStart = true;

  const flush = (): void => {
    if (run) {
      for (let i = 1; i < run.length; i++) out.push(run[i - 1]!, run[i]!);
    }
    run = null;
  };
  /** The first element from `from` on (cyclically) that is not empty. */
  const nextElement = (from: number): number => {
    let i = from % lengths.length;
    while (lengths[i] === 0) i = (i + 1) % lengths.length;
    return i;
  };

  const period = lengths.reduce((sum, length) => sum + length, 0);
  /** Moves the pattern `dist` scaled units on without emitting. */
  const advance = (dist: number): void => {
    let left = dist;
    if (left < lengths[index]! - phase) {
      phase += left;
      return;
    }
    left = (left - (lengths[index]! - phase)) % period;
    index = nextElement(index + 1);
    while (left >= lengths[index]!) {
      left -= lengths[index]!;
      index = nextElement(index + 1);
    }
    phase = left;
  };

  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s]!;
    const b = points[s + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.hypot(dx * scale.x, dy * scale.y);

    if (!Number.isFinite(segLen)) {
      // A break in the curve: a dash cannot cross it and the pattern restarts after it
      flush();
      needsStart = true;
      continue;
    }
    if (segLen === 0) continue;

    if (needsStart) {
      index = nextElement(0);
      phase = 0;
      run = index % 2 === 0 ? [a] : null;
      needsStart = false;
    }

    // The walk covers the piece `from`-`to` of the segment, measured from `from`: with `clip` only its visible
    // piece, so a segment that starts 1e16 px off screen walks a few hundred pixels from its entry point
    let from = a;
    let to = b;
    let pieceLen = segLen;
    let hiddenAfter = 0;
    if (clip) {
      const span = visibleSpan(a, b, clip);
      if (span === null) {
        // Wholly hidden: a dash cannot be open here (the walk left the rectangle)
        flush();
        advance(segLen);
        continue;
      }
      if (span.t0 > 0) {
        // Hidden prefix: a dash cannot be open here (the walk left the rectangle)
        flush();
        advance(span.t0 * segLen);
      }
      if (span.t1 < 1) hiddenAfter = (1 - span.t1) * segLen;
      // The piece ends come from the span even where t0 = 0 or t1 = 1: a vertex an ulp past an edge leaves the
      // parameter at 0 or 1 and is clamped in there (K3)
      from = span.from;
      to = span.to;
      pieceLen = Math.hypot((to.x - from.x) * scale.x, (to.y - from.y) * scale.y);
      if (run === null && index % 2 === 0 && pieceLen > 0) run = [from];
    }
    const px = to.x - from.x;
    const py = to.y - from.y;
    let travelled = 0;
    while (travelled < pieceLen) {
      const length = lengths[index]!;
      // Distance until the current dash or gap ends
      const boundary = length - phase;
      const remaining = pieceLen - travelled;
      const step = Math.min(boundary, remaining);

      // Reaching the piece end lands exactly on its vertex
      travelled = step === remaining ? pieceLen : travelled + step;
      // Land exactly on a boundary instead of accumulating rounding error
      phase = step === boundary ? length : phase + step;
      if (phase < length) continue;

      const t = travelled / pieceLen;
      const p = travelled === pieceLen ? to : { x: from.x + px * t, y: from.y + py * t };
      if (run) {
        // Dash ended here
        run.push(p);
        flush();
      }
      index = nextElement(index + 1);
      phase = 0;
      run = index % 2 === 0 ? [p] : null;
    }

    if (hiddenAfter > 0) {
      // Hidden suffix: end the open dash at the exit point, then advance over the rest
      if (run) {
        const tail = run[run.length - 1]!;
        if (tail.x !== to.x || tail.y !== to.y) run.push(to);
      }
      flush();
      advance(hiddenAfter);
      continue;
    }

    // A dash still open at the joint follows the polyline through it (`to` is `b` unless a clip clamped it)
    if (run) {
      const tail = run[run.length - 1]!;
      if (tail.x !== to.x || tail.y !== to.y) run.push(to);
    }
  }

  // Trailing partial dash reaches the polyline end
  flush();

  return out;
}

/** The part of segment a-b inside `r`, or null when none (Liang-Barsky). */
interface VisibleSpan {
  /** Parameters of the visible part in [0, 1] (they can round to one value on a very long segment). */
  t0: number;
  t1: number;
  /** Its end points; a point cut by an edge lies on that edge exactly, whatever the far end's rounding. */
  from: Point2D;
  to: Point2D;
}

function visibleSpan(a: Point2D, b: Point2D, r: DashClip): VisibleSpan | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  let e0 = -1;
  let e1 = -1;
  const edges: Array<[number, number]> = [
    [-dx, a.x - r.xMin],
    [dx, r.xMax - a.x],
    [-dy, a.y - r.yMin],
    [dy, r.yMax - a.y],
  ];
  for (const [e, [p, q]] of edges.entries()) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t0) {
        t0 = t;
        e0 = e;
      }
    } else if (t < t1) {
      t1 = t;
      e1 = e;
    }
  }
  const onEdge = (t: number, e: number): Point2D =>
    e < 2
      ? { x: e === 0 ? r.xMin : r.xMax, y: a.y + dy * t }
      : { x: a.x + dx * t, y: e === 2 ? r.yMin : r.yMax };
  const from = e0 < 0 ? a : onEdge(t0, e0);
  const to = e1 < 0 ? b : onEdge(t1, e1);
  // Where t0 < t1 the parameters resolve the piece, but the coordinate an edge does not fix can round past the
  // rectangle (a segment that crosses a corner): clamp it in rather than drop the piece. Where they do not (on a
  // segment 1e17 times the rectangle the two round to one float while the piece between the edges is the whole
  // height), the ends cut by the edges decide
  const inside = (p: Point2D): boolean =>
    p.x >= r.xMin && p.x <= r.xMax && p.y >= r.yMin && p.y <= r.yMax;
  const clamp = (p: Point2D): Point2D => ({
    x: Math.min(Math.max(p.x, r.xMin), r.xMax),
    y: Math.min(Math.max(p.y, r.yMin), r.yMax),
  });
  const resolved = t0 < t1;
  if (!resolved && (!inside(from) || !inside(to))) return null;
  const head = resolved ? clamp(from) : from;
  const tail = resolved ? clamp(to) : to;
  if (head.x === tail.x && head.y === tail.y) return null;
  return { t0, t1, from: head, to: tail };
}

/**
 * Converts a polyline into dashed line-list pairs with one dash/gap pair:
 * `dashPattern(points, [dashLength, gapLength], scale)`.
 *
 * @param points Polyline vertices.
 * @param dashLength Length of a drawn dash, in scaled units (> 0).
 * @param gapLength Length of a gap, in scaled units (>= 0).
 * @param scale Scaled units per polyline unit on each axis (default 1:1).
 */
export function dashPolyline(
  points: Point2D[],
  dashLength: number,
  gapLength: number,
  scale: DashScale = UNIT_SCALE,
): Point2D[] {
  return dashPattern(points, [dashLength, gapLength], scale);
}

/**
 * Shortens every dash of a {@link dashPattern} line list by `cap` scaled units
 * at both ends, so a GPU segment with round caps of radius `cap` covers exactly
 * the dash: the extent a butt-capped dash has, which keeps a short gap open
 * (ruling 98). A dash no longer than `2 * cap` becomes one zero-length pair at
 * its middle, which the line shaders draw as a dot of diameter `2 * cap`.
 * Consecutive pairs that share a point belong to one dash.
 *
 * @param dashes Line-list pairs from dashPattern.
 * @param cap Cap radius in scaled units; 0 or less returns a copy.
 * @param scale Scaled units per polyline unit on each axis (default 1:1).
 */
export function buttCapDashes(
  dashes: readonly Point2D[],
  cap: number,
  scale: DashScale = UNIT_SCALE,
): Point2D[] {
  if (!(cap > 0)) return dashes.slice(0, dashes.length - (dashes.length % 2));
  const out: Point2D[] = [];
  let i = 0;
  while (i + 1 < dashes.length) {
    const path: Point2D[] = [dashes[i]!, dashes[i + 1]!];
    let j = i + 2;
    while (
      j + 1 < dashes.length &&
      dashes[j]!.x === path.at(-1)!.x &&
      dashes[j]!.y === path.at(-1)!.y
    ) {
      path.push(dashes[j + 1]!);
      j += 2;
    }
    i = j;
    trimDash(path, cap, scale, out);
  }
  return out;
}

/** Pushes the pairs of `path` without its first and last `cap` scaled units (or its middle dot) onto `out`. */
function trimDash(path: Point2D[], cap: number, scale: DashScale, out: Point2D[]): void {
  const along = [0];
  for (let k = 1; k < path.length; k++) {
    const a = path[k - 1]!;
    const b = path[k]!;
    along.push(along[k - 1]! + Math.hypot((b.x - a.x) * scale.x, (b.y - a.y) * scale.y));
  }
  const total = along[along.length - 1]!;
  const pointAt = (s: number): Point2D => {
    let k = 1;
    while (k < path.length - 1 && along[k]! < s) k++;
    const a = path[k - 1]!;
    const b = path[k]!;
    const span = along[k]! - along[k - 1]!;
    const t = span > 0 ? (s - along[k - 1]!) / span : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };

  if (total <= 2 * cap) {
    const middle = pointAt(total / 2);
    out.push(middle, middle);
    return;
  }
  const kept = [pointAt(cap)];
  for (let k = 1; k < path.length - 1; k++) {
    if (along[k]! > cap && along[k]! < total - cap) kept.push(path[k]!);
  }
  kept.push(pointAt(total - cap));
  for (let k = 1; k < kept.length; k++) out.push(kept[k - 1]!, kept[k]!);
}
