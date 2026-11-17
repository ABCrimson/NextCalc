/**
 * Adaptive sampling algorithm for mathematical functions
 * Uses recursive subdivision with a turning-angle tolerance, measured in
 * screen pixels when the caller passes the {@link SampleView} it draws into.
 *
 * Discontinuities are preserved: where the function throws or evaluates
 * non-finite, the samplers emit explicit break markers (`{x, y: NaN}`, see
 * {@link isSampleBreak}) instead of silently dropping the sample, so
 * consumers can split their strokes at poles and domain gaps rather than
 * bridging them with a chord. `adaptiveSample1D` also marks poles that fall
 * between samples: a finest-level cell whose values change sign is bisected,
 * and a jump that does not shrink with the bracket is marked as a break.
 *
 * @module sampling/adaptive
 */

import type { ParametricPoint2D, Point2D, SamplingConfig } from '../types/index';

export interface SamplingResult {
  points: Point2D[];
  sampleCount: number;
  elapsedTime: number;
}

/**
 * Golden-ratio conjugate (1/φ). Interior probe/split position used by
 * recursive subdivision, as a fraction of the cell width.
 *
 * A midpoint probe (0.5) is blind to any feature whose period is commensurate
 * with the sampling grid: y = sin(10πx) sampled with 100 uniform cells on
 * [-10, 10] is exactly zero at every grid point AND at every dyadic midpoint,
 * so midpoint refinement sees collinear points everywhere and renders a flat
 * line. Probing at an irrational fraction of the cell — and splitting there,
 * so every deeper probe also lands at an irrational fraction — makes it
 * impossible for a grid-commensurate oscillation to hide from refinement at
 * any recursion depth. Deterministic: same input always yields same output.
 */
const PROBE_FRACTION = 0.618033988749895;

/**
 * True when a sampled point is a discontinuity break marker rather than a
 * drawable sample. Markers are emitted where the plotted function throws or
 * returns a non-finite value; polylines/strips must be split at them.
 */
export function isSampleBreak(point: Point2D): boolean {
  return Number.isNaN(point.y);
}

/**
 * Splits a marker-bearing sample array into contiguous drawable segments.
 * Runs with fewer than 2 points (nothing to stroke) are dropped.
 */
export function splitSampleSegments(points: Point2D[]): Point2D[][] {
  const segments: Point2D[][] = [];
  let current: Point2D[] = [];
  for (const point of points) {
    if (isSampleBreak(point)) {
      if (current.length >= 2) segments.push(current);
      current = [];
    } else {
      current.push(point);
    }
  }
  if (current.length >= 2) segments.push(current);
  return segments;
}

/**
 * Computes the turning angle at p1 between segments p0→p1 and p1→p2:
 * 0 for collinear samples, growing with curvature, π for a full reversal.
 */
function computeAngle(p0: Point2D, p1: Point2D, p2: Point2D): number {
  const v1x = p1.x - p0.x;
  const v1y = p1.y - p0.y;
  const v2x = p2.x - p1.x;
  const v2y = p2.y - p1.y;

  const dot = v1x * v2x + v1y * v2y;
  const len1 = Math.sqrt(v1x * v1x + v1y * v1y);
  const len2 = Math.sqrt(v2x * v2x + v2y * v2y);

  if (len1 === 0 || len2 === 0) return 0;

  const cosAngle = dot / (len1 * len2);
  return Math.acos(Math.max(-1, Math.min(1, cosAngle)));
}

/** Upper bound on bisection steps in {@link locatePole} (≈ float64 resolution). */
const POLE_BISECTION_STEPS = 64;

/**
 * Decides whether a finest-level cell whose endpoint values have opposite
 * signs straddles a pole (or a sign-changing jump) rather than a steep but
 * continuous zero crossing, and returns the located discontinuity's x, or
 * `null` when the cell is continuous.
 *
 * Bisects towards the sign change. For a continuous function the jump across
 * the bracket shrinks with the bracket (|Δy| ≤ max|f'|·width → 0), so it
 * falls below half the starting jump within a few steps. Across a pole it
 * grows without bound, and across a jump discontinuity it never drops below
 * the jump height, so it survives every bisection down to float resolution.
 */
function locatePole(
  fn: (x: number) => number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): number | null {
  const initialJump = Math.abs(y1 - y0);
  let a = x0;
  let b = x1;
  let ya = y0;
  let yb = y1;
  for (let step = 0; step < POLE_BISECTION_STEPS; step++) {
    const m = a + (b - a) / 2;
    if (m <= a || m >= b) break; // bracket is down to adjacent doubles
    let ym: number;
    try {
      ym = fn(m);
    } catch {
      return m;
    }
    if (!Number.isFinite(ym)) return m;
    if (ym === 0) return null; // a genuine root: continuous crossing
    if (Math.sign(ym) === Math.sign(ya)) {
      a = m;
      ya = ym;
    } else {
      b = m;
      yb = ym;
    }
    if (Math.abs(yb - ya) < initialJump / 2) return null;
  }
  return a + (b - a) / 2;
}

/**
 * The screen a curve is sampled for. With a view, curvature is judged in
 * pixels: the turning angle is measured on screen, where a curve that is
 * nearly straight in data units can fill the plot (and vice versa), and no
 * chord shorter than {@link MIN_SEGMENT_PIXELS} is subdivided.
 */
export interface SampleView {
  /** Visible y-range of the plot, in data units. */
  yMin: number;
  yMax: number;
  /** Plot area size in CSS pixels; the x-range spans `width`, the y-range `height`. */
  width: number;
  height: number;
}

/** Chords shorter than this many pixels are drawn as-is, never subdivided. */
const MIN_SEGMENT_PIXELS = 0.5;

/** Per-call constants of one recursive subdivision run. */
interface SubdivisionContext {
  fn: (x: number) => number;
  maxDepth: number;
  tolerance: number;
  /** Screen pixels per data unit along x and y (1 when sampling in data units). */
  scaleX: number;
  scaleY: number;
  /** Shortest chord, in scaled units, that may still be subdivided. */
  minLength: number;
  result: Point2D[];
}

/**
 * Recursively subdivides a function between two points based on curvature
 */
function subdivide(
  ctx: SubdivisionContext,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  depth: number,
): void {
  const { fn, result } = ctx;

  // Base case: max depth reached. Cells only get this deep where the curve
  // keeps bending, which is exactly where poles hide between samples (tan at
  // π/2 + kπ, 1/(x − c) off the grid). A sign change there is checked for a
  // discontinuity so the stroke breaks instead of drawing a vertical chord.
  if (depth >= ctx.maxDepth) {
    if (y0 * y1 < 0) {
      const pole = locatePole(fn, x0, x1, y0, y1);
      if (pole !== null) result.push({ x: pole, y: Number.NaN });
    }
    result.push({ x: x1, y: y1 });
    return;
  }

  // A chord too short to show any refinement on screen is accepted as-is
  if (Math.hypot((x1 - x0) * ctx.scaleX, (y1 - y0) * ctx.scaleY) < ctx.minLength) {
    result.push({ x: x1, y: y1 });
    return;
  }

  // Probe at an irrational (golden-ratio) fraction of the cell — never the
  // midpoint — so grid-commensurate oscillations cannot alias to a flat line
  // at any recursion depth (see PROBE_FRACTION).
  const xProbe = x0 + PROBE_FRACTION * (x1 - x0);
  let yProbe: number;

  try {
    yProbe = fn(xProbe);
  } catch {
    yProbe = Number.NaN;
  }

  if (!Number.isFinite(yProbe)) {
    // Function undefined inside the cell (pole or domain edge) — emit an
    // explicit break marker so consumers split the stroke instead of drawing
    // a chord across the gap.
    result.push({ x: xProbe, y: Number.NaN }, { x: x1, y: y1 });
    return;
  }

  // Turning angle at the probe point, measured in screen space: 0 when the
  // three samples are collinear, growing with curvature. Refine while the
  // polyline bends beyond tolerance.
  const { scaleX: sx, scaleY: sy } = ctx;
  const angle = computeAngle(
    { x: x0 * sx, y: y0 * sy },
    { x: xProbe * sx, y: yProbe * sy },
    { x: x1 * sx, y: y1 * sy },
  );

  if (angle > ctx.tolerance) {
    subdivide(ctx, x0, xProbe, y0, yProbe, depth + 1);
    subdivide(ctx, xProbe, x1, yProbe, y1, depth + 1);
  } else {
    // Bend is below tolerance — accept this segment as-is
    result.push({ x: x1, y: y1 });
  }
}

/**
 * Samples a 1D function adaptively using recursive subdivision
 *
 * Where `fn` throws or evaluates non-finite, and at sign-changing poles that
 * lie between samples, the output contains explicit break markers
 * (`{x, y: NaN}`, collapsed when consecutive) instead of silently omitting
 * the sample — split strokes there ({@link splitSampleSegments}) so
 * asymptotes and domain gaps are never bridged.
 *
 * @param fn Function to sample
 * @param xMin Minimum x value
 * @param xMax Maximum x value
 * @param config Sampling configuration
 * @param view Screen the curve is drawn on. Given a view, curvature is
 *   judged in pixels and chords under half a pixel are not subdivided;
 *   without one, curvature is judged in data units.
 * @returns Adaptively sampled points
 */
export function adaptiveSample1D(
  fn: (x: number) => number,
  xMin: number,
  xMax: number,
  config: SamplingConfig,
  view?: SampleView,
): SamplingResult {
  const startTime = performance.now();

  // Initial uniform sampling (grid positions exact, including endpoints, so
  // poles at "nice" x values — 1/x at 0 on a symmetric range — are hit and
  // become break markers rather than being straddled silently)
  const initialPoints: Point2D[] = [];
  const dx = (xMax - xMin) / config.initialSamples;

  for (let i = 0; i <= config.initialSamples; i++) {
    const x = xMin + i * dx;
    let y: number;
    try {
      y = fn(x);
    } catch {
      y = Number.NaN;
    }
    if (Number.isFinite(y)) {
      initialPoints.push({ x, y });
    } else {
      // Break marker; consecutive invalid samples collapse into one marker
      const last = initialPoints.at(-1);
      if (!last || !isSampleBreak(last)) {
        initialPoints.push({ x, y: Number.NaN });
      }
    }
  }

  if (initialPoints.length < 2) {
    return {
      points: initialPoints,
      sampleCount: initialPoints.length,
      elapsedTime: performance.now() - startTime,
    };
  }

  // Apply adaptive refinement between consecutive points
  const result: Point2D[] = [initialPoints[0]!];
  const ySpan = view ? view.yMax - view.yMin : 0;
  const screen = view && xMax > xMin && ySpan > 0 && view.width > 0 && view.height > 0;
  const ctx: SubdivisionContext = {
    fn,
    maxDepth: config.maxDepth,
    tolerance: config.angleTolerance,
    scaleX: screen ? view.width / (xMax - xMin) : 1,
    scaleY: screen ? view.height / ySpan : 1,
    minLength: screen ? MIN_SEGMENT_PIXELS : 0,
    result,
  };

  for (let i = 0; i < initialPoints.length - 1; i++) {
    const p0 = initialPoints[i]!;
    const p1 = initialPoints[i + 1]!;

    if (isSampleBreak(p0) || isSampleBreak(p1)) {
      // Never refine across a discontinuity marker — keep the gap
      result.push(p1);
      continue;
    }

    subdivide(ctx, p0.x, p1.x, p0.y, p1.y, 0);
  }

  return {
    points: result,
    sampleCount: result.length,
    elapsedTime: performance.now() - startTime,
  };
}

/**
 * The screen a parametric curve is sampled for. Unlike {@link SampleView},
 * both ranges are needed: x(t) is not monotonic, so the x-range does not
 * follow from the parameter range.
 */
export interface ParametricSampleView {
  /** Visible x- and y-ranges of the plot, in data units. */
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  /** Plot area size in CSS pixels; the x-range spans `width`, the y-range `height`. */
  width: number;
  height: number;
}

/** Result of {@link adaptiveSampleParametric2D}: every point carries its parameter. */
export interface ParametricSamplingResult extends SamplingResult {
  points: ParametricPoint2D[];
}

/** Per-call constants of one parametric subdivision run. */
interface ParametricSubdivisionContext {
  evaluate: (t: number) => ParametricPoint2D;
  maxDepth: number;
  tolerance: number;
  /** Screen pixels per data unit along x and y (1 when sampling in data units). */
  scaleX: number;
  scaleY: number;
  /** Shortest chord, in scaled units, that may still be subdivided. */
  minLength: number;
  result: ParametricPoint2D[];
}

/**
 * Recursively subdivides a parametric curve between two finite samples at
 * the parameter midpoint while the turning angle exceeds the tolerance.
 * Appends p1 (and any refinement points before it) to the result, in
 * increasing t.
 */
function subdivideParametric(
  ctx: ParametricSubdivisionContext,
  p0: ParametricPoint2D,
  p1: ParametricPoint2D,
  depth: number,
): void {
  const { result, scaleX: sx, scaleY: sy } = ctx;

  if (depth >= ctx.maxDepth) {
    result.push(p1);
    return;
  }

  // A chord too short to show any refinement on screen is accepted as-is
  if (Math.hypot((p1.x - p0.x) * sx, (p1.y - p0.y) * sy) < ctx.minLength) {
    result.push(p1);
    return;
  }

  const mid = ctx.evaluate((p0.t + p1.t) / 2);
  if (isSampleBreak(mid)) {
    // Curve undefined inside the cell: break the stroke instead of bridging it
    result.push(mid, p1);
    return;
  }

  const angle = computeAngle(
    { x: p0.x * sx, y: p0.y * sy },
    { x: mid.x * sx, y: mid.y * sy },
    { x: p1.x * sx, y: p1.y * sy },
  );

  if (angle > ctx.tolerance) {
    subdivideParametric(ctx, p0, mid, depth + 1);
    subdivideParametric(ctx, mid, p1, depth + 1);
  } else {
    result.push(p1);
  }
}

/**
 * Samples a 2D parametric curve (x(t), y(t)) adaptively.
 *
 * Samples t on the uniform grid `tMin + i·dt` (i = 0..initialSamples), then
 * refines between consecutive finite samples at the parameter midpoint, up to
 * `config.maxDepth` levels, while the turning angle exceeds
 * `config.angleTolerance`. Every output point carries its `t`, and the output
 * is in increasing t. Where either coordinate throws or is non-finite the
 * output holds a break marker `{x: NaN, y: NaN, t}` (consecutive markers
 * collapse into one); split strokes there with {@link splitSampleSegments}.
 *
 * @param xFn x-coordinate of the curve
 * @param yFn y-coordinate of the curve
 * @param tMin Start of the parameter range
 * @param tMax End of the parameter range
 * @param config Sampling configuration
 * @param view Screen the curve is drawn on. Given a view, the turning angle
 *   is measured in pixels and chords under half a pixel are not subdivided;
 *   without one, it is measured in data units.
 * @returns Adaptively sampled points, each with its parameter value
 */
export function adaptiveSampleParametric2D(
  xFn: (t: number) => number,
  yFn: (t: number) => number,
  tMin: number,
  tMax: number,
  config: SamplingConfig,
  view?: ParametricSampleView,
): ParametricSamplingResult {
  const startTime = performance.now();

  const evaluate = (t: number): ParametricPoint2D => {
    let x: number;
    let y: number;
    try {
      x = xFn(t);
      y = yFn(t);
    } catch {
      return { x: Number.NaN, y: Number.NaN, t };
    }
    return Number.isFinite(x) && Number.isFinite(y)
      ? { x, y, t }
      : { x: Number.NaN, y: Number.NaN, t };
  };

  const initialPoints: ParametricPoint2D[] = [];
  const dt = (tMax - tMin) / config.initialSamples;
  for (let i = 0; i <= config.initialSamples; i++) {
    const point = evaluate(tMin + i * dt);
    const last = initialPoints.at(-1);
    if (isSampleBreak(point) && last && isSampleBreak(last)) continue;
    initialPoints.push(point);
  }

  if (initialPoints.length < 2) {
    return {
      points: initialPoints,
      sampleCount: initialPoints.length,
      elapsedTime: performance.now() - startTime,
    };
  }

  const result: ParametricPoint2D[] = [initialPoints[0]!];
  const xSpan = view ? view.xMax - view.xMin : 0;
  const ySpan = view ? view.yMax - view.yMin : 0;
  const screen = view && xSpan > 0 && ySpan > 0 && view.width > 0 && view.height > 0;
  const ctx: ParametricSubdivisionContext = {
    evaluate,
    maxDepth: config.maxDepth,
    tolerance: config.angleTolerance,
    scaleX: screen ? view.width / xSpan : 1,
    scaleY: screen ? view.height / ySpan : 1,
    minLength: screen ? MIN_SEGMENT_PIXELS : 0,
    result,
  };

  for (let i = 0; i < initialPoints.length - 1; i++) {
    const p0 = initialPoints[i]!;
    const p1 = initialPoints[i + 1]!;
    if (isSampleBreak(p0) || isSampleBreak(p1)) {
      // Never refine across a discontinuity marker — keep the gap
      result.push(p1);
      continue;
    }
    subdivideParametric(ctx, p0, p1, 0);
  }

  return {
    points: result,
    sampleCount: result.length,
    elapsedTime: performance.now() - startTime,
  };
}

/**
 * Uniform sampling (fallback for simple cases)
 */
export function uniformSample1D(
  fn: (x: number) => number,
  xMin: number,
  xMax: number,
  samples: number,
): SamplingResult {
  const startTime = performance.now();
  const points: Point2D[] = [];
  const dx = (xMax - xMin) / samples;

  for (let i = 0; i <= samples; i++) {
    const x = xMin + i * dx;
    try {
      const y = fn(x);
      if (Number.isFinite(y)) {
        points.push({ x, y });
      }
    } catch {
      // Skip invalid points
    }
  }

  return {
    points,
    sampleCount: points.length,
    elapsedTime: performance.now() - startTime,
  };
}

/**
 * Default sampling configuration
 */
export const defaultSamplingConfig: SamplingConfig = {
  // 256 uniform cells before refinement. With up to 2^maxDepth points per
  // cell where curvature demands, 256 adaptive cells match or exceed ~1000
  // blind uniform samples while staying cheap on smooth regions, and a
  // power-of-two count keeps dx exactly
  // representable on binary-friendly ranges so grid samples land on "nice"
  // x values (e.g. the pole of 1/x at 0 on a symmetric domain).
  initialSamples: 256,
  maxDepth: 5,
  angleTolerance: 0.1, // max turning angle (~5.7°) accepted without refinement
};
