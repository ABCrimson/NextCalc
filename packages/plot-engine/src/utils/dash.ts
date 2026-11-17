/**
 * CPU polyline dashing for GPU line-list rendering.
 *
 * WebGL/WebGPU line primitives have no native dash support, so dashed
 * boundaries (strict inequalities) are emitted as independent segment pairs
 * by walking the polyline's arc length. The walk happens in a scaled space:
 * pass the viewport's pixels-per-unit on each axis and the dash and gap
 * lengths are measured in pixels, so horizontal and vertical dashes have the
 * same on-screen length on non-square viewports.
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
 * start, odd index = segment end). The arc length is walked in the space
 * defined by `scale`, and `dashLength` / `gapLength` are measured there; the
 * returned points stay in the polyline's own units.
 *
 * Dash phase is continuous across polyline joints, and a dash that spans a
 * joint follows it: the joint vertex is emitted inside the dash, so corners
 * are not cut. Segments with non-finite coordinates end the current dash and
 * restart the pattern after the break.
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
  if (points.length < 2 || !(dashLength > 0) || !(gapLength >= 0)) return [];
  if (!(scale.x > 0) || !(scale.y > 0) || !Number.isFinite(scale.x + scale.y)) return [];

  const out: Point2D[] = [];
  const period = dashLength + gapLength;

  /** Distance already travelled within the current dash/gap period. */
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

  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s]!;
    const b = points[s + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.hypot(dx * scale.x, dy * scale.y);

    if (!Number.isFinite(segLen)) {
      // A break in the curve: a dash cannot cross it and the pattern restarts after it
      flush();
      phase = 0;
      needsStart = true;
      continue;
    }
    if (segLen === 0) continue;

    if (needsStart) {
      run = [a];
      phase = 0;
      needsStart = false;
    }

    let travelled = 0;
    while (travelled < segLen) {
      const inDash = phase < dashLength;
      // Distance until the current dash or gap ends
      const boundary = inDash ? dashLength - phase : period - phase;
      const remaining = segLen - travelled;
      const step = Math.min(boundary, remaining);

      // Reaching the segment end lands exactly on its vertex
      travelled = step === remaining ? segLen : travelled + step;
      // Land exactly on a boundary instead of accumulating rounding error
      phase = step === boundary ? (inDash ? dashLength : period) : phase + step;

      const t = travelled / segLen;
      const p = travelled === segLen ? b : { x: a.x + dx * t, y: a.y + dy * t };

      if (run && phase >= dashLength) {
        // Dash ended here
        run.push(p);
        flush();
      }
      if (phase >= period) {
        // Gap ended (or a zero-length gap): the next dash starts here
        phase = 0;
        run = [p];
      }
    }

    // A dash still open at the joint follows the polyline through it
    if (run) {
      const tail = run[run.length - 1]!;
      if (tail.x !== b.x || tail.y !== b.y) run.push(b);
    }
  }

  // Trailing partial dash reaches the polyline end
  flush();

  return out;
}
