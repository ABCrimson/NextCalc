/**
 * Per-sample evaluators for polar and parametric curves shared by the GPU
 * renderers. A sample whose function throws or returns a non-finite value
 * becomes a break marker (NaN y, see `isSampleBreak`), so callers split the
 * result with `splitSampleSegments` and never bridge a gap with a chord.
 * @module renderers/curve-samples
 */

import type { Point2D, Point3D } from '../types/index';

const BREAK: Readonly<Point2D> = Object.freeze({ x: Number.NaN, y: Number.NaN });

/** Evaluates `fn` safely: a throw or a non-finite result yields NaN. */
function finiteOrNaN(fn: (t: number) => number, t: number): number {
  try {
    const v = fn(t);
    return Number.isFinite(v) ? v : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

/**
 * Samples the polar curve r = fn(θ) at `theta` as a Cartesian point, or a
 * break marker where r is undefined.
 */
export function polarSample(fn: (theta: number) => number, theta: number): Point2D {
  const r = finiteOrNaN(fn, theta);
  if (Number.isNaN(r)) return { ...BREAK };
  return { x: r * Math.cos(theta), y: r * Math.sin(theta) };
}

/**
 * Samples the polar curve r = fn(θ) at `theta` in polar form (`x` = r,
 * `y` = θ) for renderers that convert in the shader, or a break marker
 * where r is undefined.
 */
export function polarSampleRaw(fn: (theta: number) => number, theta: number): Point2D {
  const r = finiteOrNaN(fn, theta);
  if (Number.isNaN(r)) return { ...BREAK };
  return { x: r, y: theta };
}

/** Samples (x(t), y(t)), or a break marker where either coordinate is undefined. */
export function parametricSample(
  xFn: (t: number) => number,
  yFn: (t: number) => number,
  t: number,
): Point2D {
  const x = finiteOrNaN(xFn, t);
  const y = finiteOrNaN(yFn, t);
  if (Number.isNaN(x) || Number.isNaN(y)) return { ...BREAK };
  return { x, y };
}

/**
 * Samples a 3D curve at `t` and splits it into runs of finite points: a
 * sample whose coordinate throws or is non-finite ends the current run.
 * Runs with fewer than 2 points are dropped.
 */
export function sampleCurve3DRuns(
  xFn: (t: number) => number,
  yFn: (t: number) => number,
  zFn: (t: number) => number,
  tMin: number,
  tMax: number,
  samples: number,
): Point3D[][] {
  const runs: Point3D[][] = [];
  let current: Point3D[] = [];
  const dt = (tMax - tMin) / samples;
  for (let i = 0; i <= samples; i++) {
    const t = tMin + i * dt;
    const x = finiteOrNaN(xFn, t);
    const y = finiteOrNaN(yFn, t);
    const z = finiteOrNaN(zFn, t);
    if (Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(z)) {
      if (current.length >= 2) runs.push(current);
      current = [];
    } else {
      current.push({ x, y, z });
    }
  }
  if (current.length >= 2) runs.push(current);
  return runs;
}
