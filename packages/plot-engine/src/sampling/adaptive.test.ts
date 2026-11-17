/**
 * Tests for adaptive sampling algorithm
 * @module sampling/adaptive.test
 */

import { describe, expect, it } from 'vitest';
import { CartesianSampleCache } from '../utils/sample-cache';
import {
  adaptiveSample1D,
  adaptiveSampleParametric2D,
  defaultSamplingConfig,
  isSampleBreak,
  type SampleView,
  splitSampleSegments,
  uniformSample1D,
} from './adaptive';

describe('Adaptive Sampling', () => {
  describe('uniformSample1D', () => {
    it('should sample a linear function uniformly', () => {
      const fn = (x: number) => 2 * x + 1;
      const result = uniformSample1D(fn, 0, 10, 10);

      expect(result.points.length).toBe(11); // 0 to 10 inclusive
      expect(result.points[0]).toEqual({ x: 0, y: 1 });
      expect(result.points[10]).toEqual({ x: 10, y: 21 });
    });

    it('should handle discontinuous functions', () => {
      const fn = (x: number) => (x === 0 ? Number.NaN : 1 / x);
      const result = uniformSample1D(fn, -2, 2, 10);

      // Should skip invalid points
      expect(result.points.length).toBeLessThan(11);
      expect(result.points.every((p) => Number.isFinite(p.y))).toBe(true);
    });
  });

  describe('adaptiveSample1D', () => {
    it('should sample a smooth function with adaptive behavior', () => {
      // Use a linear function (zero curvature) for predictable adaptive behavior
      const fn = (x: number) => 2 * x + 1;
      const adaptive = adaptiveSample1D(fn, -5, 5, {
        ...defaultSamplingConfig,
        initialSamples: 10,
        maxDepth: 2, // Limit subdivision to keep points reasonable
        angleTolerance: 0.5, // Higher tolerance for smoother curves
      });

      // With limited maxDepth, output should be bounded
      // maxDepth=2 means at most 10 * 2^2 = 40 points per segment
      expect(adaptive.points.length).toBeGreaterThan(10);
      expect(adaptive.points.length).toBeLessThan(500);
    });

    it('should sample a highly curved function with more detail', () => {
      const fn = (x: number) => Math.sin(10 * x);
      const result = adaptiveSample1D(fn, 0, 2 * Math.PI, {
        ...defaultSamplingConfig,
        initialSamples: 10,
        maxDepth: 5,
        angleTolerance: 0.1,
      });

      // High curvature should trigger subdivision
      expect(result.points.length).toBeGreaterThan(50);
    });

    it('should handle edge cases gracefully', () => {
      const fn = (x: number) => (x === 0 ? 0 : Math.sin(1 / x));
      const result = adaptiveSample1D(fn, -1, 1, defaultSamplingConfig);

      expect(result.points.length).toBeGreaterThan(0);
      expect(result.points.every((p) => Number.isFinite(p.y))).toBe(true);
    });

    it('should complete in reasonable time', () => {
      const fn = (x: number) => Math.exp(-x * x) * Math.sin(5 * x);
      const result = adaptiveSample1D(fn, -5, 5, defaultSamplingConfig);

      expect(result.elapsedTime).toBeLessThan(100); // <100ms
    });
  });

  describe('grid resonance (aliasing regression)', () => {
    it('resolves sin(10πx) on [-10, 10] even when the period equals the grid step', () => {
      // With 100 uniform cells on [-10, 10], dx = 0.2 = the exact period of
      // sin(10πx): every grid point AND every dyadic midpoint evaluates to 0,
      // so midpoint-probe refinement rendered a flat line at y = 0. The
      // golden-ratio probe must recover the oscillation deterministically.
      const fn = (x: number) => Math.sin(10 * Math.PI * x);
      const result = adaptiveSample1D(fn, -10, 10, {
        ...defaultSamplingConfig,
        initialSamples: 100,
      });

      const finite = result.points.filter((p) => Number.isFinite(p.y));
      const maxAbsY = Math.max(...finite.map((p) => Math.abs(p.y)));
      expect(maxAbsY).toBeGreaterThan(0.9);
    });

    it('resolves even-harmonic resonance (period = dx/2) as well', () => {
      // A constant grid shift only fixes odd harmonics; the irrational probe
      // fraction must also catch sin(20πx) (two full periods per cell).
      const fn = (x: number) => Math.sin(20 * Math.PI * x);
      const result = adaptiveSample1D(fn, -10, 10, {
        ...defaultSamplingConfig,
        initialSamples: 100,
      });

      const finite = result.points.filter((p) => Number.isFinite(p.y));
      const maxAbsY = Math.max(...finite.map((p) => Math.abs(p.y)));
      expect(maxAbsY).toBeGreaterThan(0.9);
    });

    it('does not blow the sample budget on smooth low-frequency functions', () => {
      const cap = defaultSamplingConfig.initialSamples * 2 ** defaultSamplingConfig.maxDepth;

      for (const fn of [(x: number) => Math.sin(x), (x: number) => x * x]) {
        const result = adaptiveSample1D(fn, -10, 10, defaultSamplingConfig);
        // Smooth functions must stay FAR under the cap — the inverted
        // turning-angle criterion used to subdivide straight segments to
        // full depth (hitting the cap exactly), while pruning sharp spikes.
        expect(result.points.length).toBeLessThan(cap / 4);
      }
    });

    it('leaves a perfectly linear function at the initial grid resolution', () => {
      // Regression for the inverted criterion: a line has zero turning angle
      // everywhere and must accept every cell without subdivision.
      const result = adaptiveSample1D((x: number) => 2 * x + 1, -5, 5, defaultSamplingConfig);
      expect(result.points.length).toBe(defaultSamplingConfig.initialSamples + 1);
    });

    it('refines a sharp corner instead of accepting it as smooth', () => {
      // The inverted criterion read a near-reversal (spike) as "collinear"
      // and pruned it. A corner placed OFF the uniform grid (0.01 is not a
      // multiple of dx) must now gain refinement samples around it.
      const fn = (x: number) => Math.abs(x - 0.01);
      const result = adaptiveSample1D(fn, -5, 5, defaultSamplingConfig);
      expect(result.points.length).toBeGreaterThan(defaultSamplingConfig.initialSamples + 1);
    });
  });

  describe('discontinuity break markers', () => {
    it('splits 1/x on [-5, 5] into segments that never bridge the pole at x = 0', () => {
      const result = adaptiveSample1D((x: number) => 1 / x, -5, 5, defaultSamplingConfig);

      // The pole itself is marked, not silently dropped
      expect(result.points.some((p) => isSampleBreak(p))).toBe(true);

      const segments = splitSampleSegments(result.points);
      expect(segments.length).toBeGreaterThanOrEqual(2);
      for (const segment of segments) {
        const crossesPole = segment.some((p) => p.x < 0) && segment.some((p) => p.x > 0);
        expect(crossesPole).toBe(false);
      }
    });

    it('keeps the domain gap of sqrt(x²−1) open: no finite samples and no segment inside (−1, 1)', () => {
      const fn = (x: number) => Math.sqrt(x * x - 1);
      const result = adaptiveSample1D(fn, -5, 5, defaultSamplingConfig);

      const finite = result.points.filter((p) => Number.isFinite(p.y));
      expect(finite.some((p) => p.x > -1 && p.x < 1)).toBe(false);

      const segments = splitSampleSegments(result.points);
      expect(segments.length).toBeGreaterThanOrEqual(2);
      for (const segment of segments) {
        // No segment may connect the two branches across the gap
        const bridgesGap = segment.some((p) => p.x <= -1) && segment.some((p) => p.x >= 1);
        expect(bridgesGap).toBe(false);
      }
    });

    it('marks samples where the function throws', () => {
      const fn = (x: number) => {
        if (x >= 0) throw new RangeError('domain');
        return x;
      };
      const result = adaptiveSample1D(fn, -5, 5, defaultSamplingConfig);

      expect(result.points.some((p) => isSampleBreak(p))).toBe(true);
      const segments = splitSampleSegments(result.points);
      expect(segments).toHaveLength(1);
      expect(segments[0]!.every((p) => p.x < 0)).toBe(true);
    });

    /** True when some segment draws a chord whose x-interval contains a pole. */
    const bridgesAPole = (points: { x: number; y: number }[], poles: number[]) =>
      splitSampleSegments(points).some((segment) =>
        segment.some((p, i) => {
          const q = segment[i + 1];
          return q !== undefined && poles.some((pole) => p.x < pole && pole < q.x);
        }),
      );

    it('breaks tan(x) on [-5, 5] at every off-grid pole x = π/2 + kπ', () => {
      const poles = [-1.5, -0.5, 0.5, 1.5].map((k) => k * Math.PI);
      const result = adaptiveSample1D(Math.tan, -5, 5, defaultSamplingConfig);

      expect(result.points.filter((p) => isSampleBreak(p))).toHaveLength(poles.length);
      expect(bridgesAPole(result.points, poles)).toBe(false);
      expect(splitSampleSegments(result.points)).toHaveLength(poles.length + 1);
    });

    it('breaks 1/(x − 0.3) on [-1, 1] at its off-grid pole', () => {
      const result = adaptiveSample1D((x: number) => 1 / (x - 0.3), -1, 1, defaultSamplingConfig);

      expect(bridgesAPole(result.points, [0.3])).toBe(false);
      expect(splitSampleSegments(result.points)).toHaveLength(2);
      // The marker sits on the located pole, not just somewhere in the cell
      const marker = result.points.find((p) => isSampleBreak(p));
      expect(marker?.x).toBeCloseTo(0.3, 9);
    });

    it('does not break a steep but continuous zero crossing', () => {
      // tanh(1000x) flips sign across x = 0.0123 within ~0.005 — the sampler
      // reaches max depth there, but the jump shrinks under bisection, so the
      // curve stays one connected stroke.
      const result = adaptiveSample1D(
        (x: number) => Math.tanh(1000 * (x - 0.0123)),
        -1,
        1,
        defaultSamplingConfig,
      );
      expect(result.points.some((p) => isSampleBreak(p))).toBe(false);
    });

    it('collapses consecutive invalid samples into a single marker', () => {
      const fn = (x: number) => Math.log(x); // -Infinity at 0, NaN for x < 0
      const result = adaptiveSample1D(fn, -5, 5, defaultSamplingConfig);

      let previousWasBreak = false;
      for (const point of result.points) {
        const isBreak = isSampleBreak(point);
        expect(isBreak && previousWasBreak).toBe(false);
        previousWasBreak = isBreak;
      }
    });
  });

  describe('screen-space refinement (SampleView)', () => {
    /**
     * Largest distance, in screen pixels, from the true curve to the drawn
     * polyline (perpendicular distance to the nearest chord), checked on a
     * dense grid of x values.
     */
    const maxPixelError = (
      points: { x: number; y: number }[],
      fn: (x: number) => number,
      xMin: number,
      xMax: number,
      view: SampleView,
    ) => {
      const sx = view.width / (xMax - xMin);
      const sy = view.height / (view.yMax - view.yMin);
      const px = points.map((p) => ({ x: p.x * sx, y: p.y * sy }));
      let worst = 0;
      for (let i = 0; i <= 4000; i++) {
        const x = xMin + ((xMax - xMin) * i) / 4000;
        const qx = x * sx;
        const qy = fn(x) * sy;
        let best = Number.POSITIVE_INFINITY;
        for (let k = 0; k < px.length - 1; k++) {
          const a = px[k]!;
          const b = px[k + 1]!;
          if (Math.max(a.x, b.x) < qx - 50 || Math.min(a.x, b.x) > qx + 50) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len2 = dx * dx + dy * dy;
          const t = len2 ? Math.max(0, Math.min(1, ((qx - a.x) * dx + (qy - a.y) * dy) / len2)) : 0;
          best = Math.min(best, Math.hypot(a.x + t * dx - qx, a.y + t * dy - qy));
        }
        worst = Math.max(worst, best);
      }
      return worst;
    };

    // 0.001·sin(20πx) on [-1, 1] fills a ±0.002 viewport: 100 px of amplitude
    // and a 40 px period on screen, but in data units its polyline is nearly
    // straight (|Δy| ≪ |Δx|), so data-space angles never ask for refinement.
    const fn = (x: number) => 0.001 * Math.sin(20 * Math.PI * x);
    const view: SampleView = { yMin: -0.002, yMax: 0.002, width: 800, height: 400 };

    it('measures curvature in pixels, so a flat-in-data but tall-on-screen curve is refined', () => {
      const result = adaptiveSample1D(fn, -1, 1, defaultSamplingConfig, view);
      expect(result.points.length).toBeGreaterThan(defaultSamplingConfig.initialSamples * 2);
      expect(maxPixelError(result.points, fn, -1, 1, view)).toBeLessThan(1);

      // Judged in data units the same curve keeps its 257 grid samples and
      // misses the true curve by pixels on screen
      const unscaled = adaptiveSample1D(fn, -1, 1, defaultSamplingConfig);
      expect(unscaled.points.length).toBe(defaultSamplingConfig.initialSamples + 1);
      expect(maxPixelError(unscaled.points, fn, -1, 1, view)).toBeGreaterThan(2);
    });

    it('does not refine the same curve when it is flat on screen too', () => {
      const tallView: SampleView = { yMin: -10, yMax: 10, width: 800, height: 400 };
      const result = adaptiveSample1D(fn, -1, 1, defaultSamplingConfig, tallView);
      expect(result.points.length).toBe(defaultSamplingConfig.initialSamples + 1);
    });

    it('stops subdividing below half a pixel', () => {
      // 256 cells across 64 px are a quarter pixel wide, and this wiggle is
      // 0.03 px tall on a ±100 axis 64 px high: it bends sharply between
      // samples (the angle test alone refines every cell), but no chord spans
      // half a pixel, so refining would add nothing visible.
      const wiggle = (x: number) => 0.1 * Math.sin(400 * x);
      const tiny: SampleView = { yMin: -100, yMax: 100, width: 64, height: 64 };
      const result = adaptiveSample1D(wiggle, -10, 10, defaultSamplingConfig, tiny);
      expect(result.points.length).toBe(defaultSamplingConfig.initialSamples + 1);
      // Without a view the same wiggle is refined (it bends in data units)
      const unscaled = adaptiveSample1D(wiggle, -10, 10, defaultSamplingConfig);
      expect(unscaled.points.length).toBeGreaterThan(defaultSamplingConfig.initialSamples + 1);
    });

    it('still breaks poles in screen space', () => {
      const poleView: SampleView = { yMin: -10, yMax: 10, width: 800, height: 600 };
      const result = adaptiveSample1D(Math.tan, -5, 5, defaultSamplingConfig, poleView);
      expect(result.points.filter((p) => isSampleBreak(p))).toHaveLength(4);
    });
  });

  describe('CartesianSampleCache with a SampleView', () => {
    const view: SampleView = { yMin: -1, yMax: 1, width: 800, height: 600 };

    it('reuses samples when only the y offset pans (same pixel scale)', () => {
      const cache = new CartesianSampleCache();
      const fn = (x: number) => Math.sin(x);
      const a = cache.get(fn, -5, 5, view);
      const b = cache.get(fn, -5, 5, { ...view, yMin: 3, yMax: 5 });
      expect(b).toBe(a);
    });

    it('resamples when the y span or the pixel size changes', () => {
      const cache = new CartesianSampleCache();
      const fn = (x: number) => Math.sin(x);
      const a = cache.get(fn, -5, 5, view);
      expect(cache.get(fn, -5, 5, { ...view, yMax: 3 })).not.toBe(a);
      expect(cache.get(fn, -5, 5, { ...view, height: 300 })).not.toBe(a);
      expect(cache.get(fn, -5, 5)).not.toBe(a);
    });
  });

  describe('splitSampleSegments', () => {
    it('returns a single segment when there are no break markers', () => {
      const points = [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 4 },
      ];
      expect(splitSampleSegments(points)).toEqual([points]);
    });

    it('splits at markers and drops runs shorter than 2 points', () => {
      const segments = splitSampleSegments([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: Number.NaN },
        { x: 3, y: 3 }, // isolated single point — nothing to stroke
        { x: 4, y: Number.NaN },
        { x: 5, y: 5 },
        { x: 6, y: 6 },
      ]);

      expect(segments).toEqual([
        [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        [
          { x: 5, y: 5 },
          { x: 6, y: 6 },
        ],
      ]);
    });
  });

  describe('adaptiveSampleParametric2D', () => {
    it('does not add refinement points to a straight parametric line', () => {
      const result = adaptiveSampleParametric2D(
        (t) => t,
        (t) => 2 * t,
        0,
        1,
        { ...defaultSamplingConfig, initialSamples: 20 },
      );
      expect(result.points.length).toBe(21);
    });

    it('adds refinement points on a curved path', () => {
      const result = adaptiveSampleParametric2D(
        (t) => Math.cos(t),
        (t) => Math.sin(t),
        0,
        2 * Math.PI,
        { ...defaultSamplingConfig, initialSamples: 20 },
      );
      expect(result.points.length).toBeGreaterThan(21);
    });

    it('breaks the curve at a pole and keeps every finite run increasing in t', () => {
      // x = t, y = 1/t on [-1, 1]: the grid hits t = 0, where y is infinite
      const result = adaptiveSampleParametric2D(
        (t) => t,
        (t) => 1 / t,
        -1,
        1,
        { ...defaultSamplingConfig, initialSamples: 4 },
      );
      const points = result.points;
      const breaks = points.filter(isSampleBreak);
      expect(breaks.length).toBeGreaterThanOrEqual(1);
      expect(breaks.some((p) => Math.abs(p.t) < 1e-9)).toBe(true);

      for (let i = 1; i < points.length; i++) {
        expect(points[i]!.t).toBeGreaterThan(points[i - 1]!.t);
      }
      // No drawable segment bridges the pole: each run stays on one side of t = 0
      const runs = splitSampleSegments(points);
      expect(runs).toHaveLength(2);
      for (const run of runs) {
        const signs = new Set(run.map((p) => Math.sign(p.x)));
        expect(signs.size).toBe(1);
      }
    });

    it('evaluates refinement points at t strictly between their neighbours after a throwing sample', () => {
      const tMax = 2 * Math.PI;
      const initialSamples = 8;
      const dt = tMax / initialSamples;
      const xFn = (t: number): number => {
        if (t === dt) throw new Error('undefined at the second sample');
        return Math.cos(t);
      };
      const yFn = (t: number): number => Math.sin(t);
      const result = adaptiveSampleParametric2D(xFn, yFn, 0, tMax, {
        ...defaultSamplingConfig,
        initialSamples,
      });
      const points = result.points;

      expect(points.some((p) => p.t === dt && isSampleBreak(p))).toBe(true);
      const grid = new Set(Array.from({ length: initialSamples + 1 }, (_, i) => i * dt));
      const refinements = points.filter((p) => !grid.has(p.t));
      expect(refinements.length).toBeGreaterThan(0);

      for (let i = 1; i < points.length - 1; i++) {
        const p = points[i]!;
        expect(p.t).toBeGreaterThan(points[i - 1]!.t);
        expect(p.t).toBeLessThan(points[i + 1]!.t);
        // Every drawable point lies on the curve at its own t
        if (!isSampleBreak(p)) {
          expect(p.x).toBeCloseTo(Math.cos(p.t), 12);
          expect(p.y).toBeCloseTo(Math.sin(p.t), 12);
        }
      }
    });

    it('judges curvature in pixels when given a view', () => {
      // A flat ellipse in data units that fills the plot on screen
      const xFn = (t: number): number => Math.cos(t);
      const yFn = (t: number): number => 0.001 * Math.sin(t);
      const config = { ...defaultSamplingConfig, initialSamples: 16 };
      const view = { xMin: -1.5, xMax: 1.5, yMin: -0.002, yMax: 0.002, width: 400, height: 400 };

      const dataUnits = adaptiveSampleParametric2D(xFn, yFn, 0, 2 * Math.PI, config);
      const pixels = adaptiveSampleParametric2D(xFn, yFn, 0, 2 * Math.PI, config, view);
      expect(pixels.points.length).toBeGreaterThan(dataUnits.points.length);
    });

    it('does not subdivide chords shorter than half a pixel', () => {
      // The whole circle spans 0.1 px on screen: no refinement at all
      const config = { ...defaultSamplingConfig, initialSamples: 16 };
      const view = { xMin: -2000, xMax: 2000, yMin: -2000, yMax: 2000, width: 400, height: 400 };
      const result = adaptiveSampleParametric2D(Math.cos, Math.sin, 0, 2 * Math.PI, config, view);
      expect(result.points).toHaveLength(17);
    });
  });
});
