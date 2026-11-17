/**
 * Chaos Theory and Dynamical Systems
 *
 * Implementation of chaotic systems and nonlinear dynamics:
 * - Logistic map and bifurcation diagrams
 * - Lorenz attractor
 * - Rössler attractor
 * - Lyapunov exponents
 * - Strange attractors
 * - Fractal dimensions
 * - Poincaré maps
 *
 * @module chaos-theory
 *
 * @example
 * ```typescript
 * // Simulate Lorenz attractor
 * const lorenz = new LorenzAttractor();
 * const trajectory = lorenz.simulate(1000, 0.01);
 *
 * // Compute Lyapunov exponent
 * const logistic = new LogisticMap(3.8);
 * const lyapunov = logistic.lyapunovExponent(1000);
 *
 * // Generate bifurcation diagram
 * const bifurcation = logistic.bifurcationDiagram(2.5, 4.0, 1000);
 * ```
 */

import { fft } from '../fourier/fourier-analysis';
import { linearRegression } from '../stats/regression';

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

/**
 * 3D point in phase space
 */
export interface Point3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Time series data
 */
export type TimeSeries = ReadonlyArray<number>;

/**
 * Trajectory in phase space
 */
export type Trajectory = ReadonlyArray<Point3D>;

/**
 * Bifurcation diagram data point
 */
export interface BifurcationPoint {
  readonly parameter: number;
  readonly value: number;
}

/**
 * Lyapunov exponent result
 */
export interface LyapunovResult {
  readonly exponent: number;
  readonly convergence: ReadonlyArray<number>;
  readonly chaotic: boolean;
}

// ============================================================================
// RUNGE-KUTTA 4 (shared)
// ============================================================================

/** Writes the derivative of `state` into `out` (both of the system dimension). */
type Derivative = (state: Float64Array, out: Float64Array) => void;

/** In-place RK4 step of length `dt` on a state vector. */
type Rk4Stepper = (state: Float64Array, dt: number) => void;

/**
 * Build a classical fourth-order Runge-Kutta stepper for an autonomous system of dimension
 * `dim`. The stage buffers are allocated once, so a step allocates nothing. The stepper is
 * synchronous and not re-entrant.
 */
function createRk4Stepper(f: Derivative, dim: number): Rk4Stepper {
  const k1 = new Float64Array(dim);
  const k2 = new Float64Array(dim);
  const k3 = new Float64Array(dim);
  const k4 = new Float64Array(dim);
  const tmp = new Float64Array(dim);

  return (state, dt) => {
    f(state, k1);
    for (let i = 0; i < dim; i++) tmp[i] = state[i]! + 0.5 * dt * k1[i]!;
    f(tmp, k2);
    for (let i = 0; i < dim; i++) tmp[i] = state[i]! + 0.5 * dt * k2[i]!;
    f(tmp, k3);
    for (let i = 0; i < dim; i++) tmp[i] = state[i]! + dt * k3[i]!;
    f(tmp, k4);
    for (let i = 0; i < dim; i++) {
      state[i] = state[i]! + (dt / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!);
    }
  };
}

/** Advance a `Point3D` by one step of a 3-dimensional stepper. */
function stepPoint3D(stepper: Rk4Stepper, p: Point3D, dt: number): Point3D {
  const state = Float64Array.of(p.x, p.y, p.z);
  stepper(state, dt);
  return { x: state[0]!, y: state[1]!, z: state[2]! };
}

// ============================================================================
// LOGISTIC MAP
// ============================================================================

/**
 * Logistic map: x_{n+1} = r * x_n * (1 - x_n)
 *
 * Classic example of chaotic dynamics
 */
export class LogisticMap {
  private readonly r: number; // Growth parameter

  constructor(r = 3.5) {
    this.r = r;
  }

  /**
   * Iterate the logistic map
   */
  iterate(x: number): number {
    return this.r * x * (1 - x);
  }

  /**
   * Generate time series
   */
  timeSeries(initial: number, steps: number, transient = 100): TimeSeries {
    let x = initial;

    // Discard transient
    for (let i = 0; i < transient; i++) {
      x = this.iterate(x);
    }

    // Collect data
    const series: number[] = [];
    for (let i = 0; i < steps; i++) {
      series.push(x);
      x = this.iterate(x);
    }

    return series;
  }

  /**
   * Generate bifurcation diagram
   */
  bifurcationDiagram(
    rMin: number,
    rMax: number,
    steps: number,
    iterations = 1000,
    samples = 100,
  ): Array<BifurcationPoint> {
    const points: Array<BifurcationPoint> = [];
    const dr = (rMax - rMin) / steps;

    for (let i = 0; i < steps; i++) {
      const r = rMin + i * dr;

      // Inline logistic iteration to avoid allocating a new LogisticMap per step
      let x = 0.5;

      // Discard transient
      for (let t = 0; t < iterations; t++) {
        x = r * x * (1 - x);
      }

      // Collect samples
      for (let s = 0; s < samples; s++) {
        points.push({ parameter: r, value: x });
        x = r * x * (1 - x);
      }
    }

    return points;
  }

  /**
   * Compute the Lyapunov exponent λ = lim (1/N) Σ ln|f'(x_n)|, f'(x) = r(1 - 2x)
   *
   * Starts from a generic x0 and discards `transient` iterations so λ describes the
   * attractor. An orbit that lands exactly on an unstable fixed point (a measure-zero
   * event that float64 rounding makes reachable, e.g. 0.5 → 1 → 0 at r = 4) is nudged off
   * it. An exactly zero derivative (a superstable orbit through x = 1/2) makes λ = -Infinity.
   *
   * @param iterations - Number of orbit points averaged (N)
   * @param x0 - Initial condition; the default avoids the special orbits through 1/2
   * @param transient - Iterations discarded before averaging
   */
  lyapunovExponent(
    iterations = 10000,
    x0 = 0.1 + Math.SQRT2 * 1e-3,
    transient = 1000,
  ): LyapunovResult {
    const derivativeAt = (value: number): number => Math.abs(this.r * (1 - 2 * value));
    const leaveUnstableFixedPoint = (value: number): number =>
      this.iterate(value) === value && derivativeAt(value) > 1
        ? value + (value < 0.5 ? 1e-7 : -1e-7)
        : value;

    let x = x0;
    for (let i = 0; i < transient; i++) {
      x = this.iterate(leaveUnstableFixedPoint(x));
    }

    let sum = 0;
    const convergence: number[] = [];

    for (let i = 1; i <= iterations; i++) {
      x = leaveUnstableFixedPoint(x);
      const derivative = derivativeAt(x);

      if (derivative === 0) {
        convergence.push(Number.NEGATIVE_INFINITY);
        return { exponent: Number.NEGATIVE_INFINITY, convergence, chaotic: false };
      }

      sum += Math.log(derivative);
      x = this.iterate(x);

      if (i % 100 === 0) {
        convergence.push(sum / i);
      }
    }

    const exponent = sum / iterations;

    return {
      exponent,
      convergence,
      chaotic: exponent > 0,
    };
  }

  /**
   * Find the attracting periodic orbits of minimal period `period`.
   *
   * Samples initial conditions, lets each settle onto its attractor, and keeps a cycle
   * only when its minimal period is exactly `period` (a fixed point is not a period-2
   * orbit). Each cycle is reported once, rotated to start at its smallest point.
   *
   * @param period - Minimal period of the cycles to report
   * @param tolerance - Distance below which two points count as equal
   */
  findPeriodicOrbits(period: number, tolerance = 1e-6): Array<TimeSeries> {
    const orbits: Array<TimeSeries> = [];
    const samples = 1000;

    for (let i = 0; i < samples; i++) {
      let x = i / samples;

      // Iterate to get on attractor
      for (let j = 0; j < 1000; j++) {
        x = this.iterate(x);
      }

      const orbit: number[] = [x];
      for (let j = 1; j < period; j++) {
        x = this.iterate(x);
        orbit.push(x);
      }

      // The cycle must close after exactly `period` steps...
      x = this.iterate(x);
      if (Math.abs(x - orbit[0]!) >= tolerance) continue;

      // ...and must not close earlier (minimal period)
      let returnsEarly = false;
      for (let d = 1; d < period; d++) {
        if (Math.abs(orbit[d]! - orbit[0]!) < tolerance) {
          returnsEarly = true;
          break;
        }
      }
      if (returnsEarly) continue;

      // Canonical phase: start at the smallest point so every phase of a cycle compares equal
      let minIndex = 0;
      for (let k = 1; k < orbit.length; k++) {
        if (orbit[k]! < orbit[minIndex]!) minIndex = k;
      }
      const canonical = [...orbit.slice(minIndex), ...orbit.slice(0, minIndex)];

      const isNew = orbits.every((existing) => Math.abs(existing[0]! - canonical[0]!) > tolerance);
      if (isNew) {
        orbits.push(canonical);
      }
    }

    return orbits;
  }
}

// ============================================================================
// LORENZ ATTRACTOR
// ============================================================================

/**
 * Lorenz system:
 * dx/dt = σ(y - x)
 * dy/dt = x(ρ - z) - y
 * dz/dt = xy - βz
 */
export class LorenzAttractor {
  private readonly sigma: number;
  private readonly rho: number;
  private readonly beta: number;

  constructor(sigma = 10, rho = 28, beta = 8 / 3) {
    this.sigma = sigma;
    this.rho = rho;
    this.beta = beta;
    this.stepper = createRk4Stepper((s, out) => {
      out[0] = this.sigma * (s[1]! - s[0]!);
      out[1] = s[0]! * (this.rho - s[2]!) - s[1]!;
      out[2] = s[0]! * s[1]! - this.beta * s[2]!;
    }, 3);
  }

  private readonly stepper: Rk4Stepper;

  /**
   * One RK4 step from a phase-space point
   */
  private rk4Step(state: Point3D, dt: number): Point3D {
    return stepPoint3D(this.stepper, state, dt);
  }

  /**
   * Simulate Lorenz attractor
   */
  simulate(steps: number, dt = 0.01, initial: Point3D = { x: 1, y: 1, z: 1 }): Trajectory {
    const trajectory: Point3D[] = [initial];
    let state = initial;

    for (let i = 0; i < steps; i++) {
      state = this.rk4Step(state, dt);
      trajectory.push(state);
    }

    return trajectory;
  }

  /**
   * Compute Lyapunov exponents (largest)
   */
  lyapunovExponent(
    steps = 10000,
    dt = 0.01,
    initial: Point3D = { x: 1, y: 1, z: 1 },
  ): LyapunovResult {
    const epsilon = 1e-8;
    let state1 = initial;
    let state2 = {
      x: initial.x + epsilon,
      y: initial.y,
      z: initial.z,
    };

    let sum = 0;
    const convergence: number[] = [];

    for (let i = 1; i <= steps; i++) {
      state1 = this.rk4Step(state1, dt);
      state2 = this.rk4Step(state2, dt);

      // Compute separation
      const dx = state2.x - state1.x;
      const dy = state2.y - state1.y;
      const dz = state2.z - state1.z;
      const separation = Math.sqrt(dx * dx + dy * dy + dz * dz);

      // Accumulate log of separation rate
      sum += Math.log(separation / epsilon);

      // Renormalize
      const scale = epsilon / separation;
      state2 = {
        x: state1.x + dx * scale,
        y: state1.y + dy * scale,
        z: state1.z + dz * scale,
      };

      if (i % 100 === 0) {
        convergence.push(sum / (i * dt));
      }
    }

    const exponent = sum / (steps * dt);

    return {
      exponent,
      convergence,
      chaotic: exponent > 0,
    };
  }

  /**
   * Compute the Poincaré section on the plane z = z0, recording only upward
   * crossings (z passes from below z0 to at or above z0) so that a single
   * section is returned rather than two overlaid ones.
   *
   * @param z0 - Section plane height
   * @param steps - Number of integration steps recorded after the transient
   * @param dt - RK4 step size
   * @param options.initial - Initial condition (default `{ x: 1, y: 1, z: 1 }`)
   * @param options.transient - Integration steps discarded before recording (default 0)
   */
  poincareSection(
    z0 = 27,
    steps = 100000,
    dt = 0.01,
    options: { initial?: Point3D; transient?: number } = {},
  ): Array<{ x: number; y: number }> {
    const { initial = { x: 1, y: 1, z: 1 }, transient = 0 } = options;
    const points: Array<{ x: number; y: number }> = [];
    let state = initial;

    for (let i = 0; i < transient; i++) {
      state = this.rk4Step(state, dt);
    }

    let prev = state;
    for (let i = 0; i < steps; i++) {
      state = this.rk4Step(prev, dt);

      if (prev.z < z0 && state.z >= z0) {
        // Linear interpolation to find exact crossing point
        const t = (z0 - prev.z) / (state.z - prev.z);
        points.push({
          x: prev.x + t * (state.x - prev.x),
          y: prev.y + t * (state.y - prev.y),
        });
      }

      prev = state;
    }

    return points;
  }
}

// ============================================================================
// RÖSSLER ATTRACTOR
// ============================================================================

/**
 * Rössler system:
 * dx/dt = -y - z
 * dy/dt = x + ay
 * dz/dt = b + z(x - c)
 */
export class RosslerAttractor {
  private readonly a: number;
  private readonly b: number;
  private readonly c: number;

  constructor(a = 0.2, b = 0.2, c = 5.7) {
    this.a = a;
    this.b = b;
    this.c = c;
    this.stepper = createRk4Stepper((s, out) => {
      out[0] = -s[1]! - s[2]!;
      out[1] = s[0]! + this.a * s[1]!;
      out[2] = this.b + s[2]! * (s[0]! - this.c);
    }, 3);
  }

  private readonly stepper: Rk4Stepper;

  /**
   * One RK4 step from a phase-space point
   */
  private rk4Step(state: Point3D, dt: number): Point3D {
    return stepPoint3D(this.stepper, state, dt);
  }

  /**
   * Simulate Rössler attractor
   */
  simulate(steps: number, dt = 0.01, initial: Point3D = { x: 1, y: 1, z: 1 }): Trajectory {
    const trajectory: Point3D[] = [initial];
    let state = initial;

    for (let i = 0; i < steps; i++) {
      state = this.rk4Step(state, dt);
      trajectory.push(state);
    }

    return trajectory;
  }
}

// ============================================================================
// FRACTAL DIMENSIONS
// ============================================================================

/**
 * Compute box-counting (Minkowski) dimension as the least-squares slope of
 * log N(ε) against log(1/ε) over `steps + 1` geometrically spaced box sizes from
 * `minBoxSize` to `maxBoxSize` inclusive.
 *
 * @throws {RangeError} unless `0 < minBoxSize < maxBoxSize` (finite) and `steps` is an integer >= 1
 */
export function boxCountingDimension(
  points: Trajectory,
  minBoxSize: number,
  maxBoxSize: number,
  steps = 10,
): number {
  if (
    !Number.isFinite(minBoxSize) ||
    !Number.isFinite(maxBoxSize) ||
    !(minBoxSize > 0) ||
    !(maxBoxSize > minBoxSize)
  ) {
    throw new RangeError('boxCountingDimension: require 0 < minBoxSize < maxBoxSize (finite)');
  }
  if (!Number.isInteger(steps) || steps < 1) {
    throw new RangeError('boxCountingDimension: steps must be an integer >= 1');
  }

  const logSizes: number[] = [];
  const logCounts: number[] = [];

  const scale = Math.log(maxBoxSize / minBoxSize) / steps;

  for (let i = 0; i <= steps; i++) {
    const boxSize = minBoxSize * Math.exp(i * scale);
    const count = countBoxes(points, boxSize);

    logSizes.push(Math.log(1 / boxSize));
    logCounts.push(Math.log(count));
  }

  return linearRegression(logSizes, logCounts).slope;
}

/**
 * Count boxes occupied by points
 */
function countBoxes(points: Trajectory, boxSize: number): number {
  const boxes = new Set<string>();

  for (const point of points) {
    const ix = Math.floor(point.x / boxSize);
    const iy = Math.floor(point.y / boxSize);
    const iz = Math.floor(point.z / boxSize);
    boxes.add(`${ix},${iy},${iz}`);
  }

  return boxes.size;
}

// ============================================================================
// HENON MAP
// ============================================================================

/**
 * Hénon map (2D discrete chaotic system)
 * x_{n+1} = 1 - a*x_n^2 + y_n
 * y_{n+1} = b*x_n
 */
export class HenonMap {
  private readonly a: number;
  private readonly b: number;

  constructor(a = 1.4, b = 0.3) {
    this.a = a;
    this.b = b;
  }

  /**
   * Single iteration
   */
  iterate(x: number, y: number): { x: number; y: number } {
    return {
      x: 1 - this.a * x * x + y,
      y: this.b * x,
    };
  }

  /**
   * Generate trajectory
   */
  trajectory(
    steps: number,
    initial: { x: number; y: number } = { x: 0, y: 0 },
  ): Array<{ x: number; y: number }> {
    const points: Array<{ x: number; y: number }> = [initial];
    let current = initial;

    for (let i = 0; i < steps; i++) {
      current = this.iterate(current.x, current.y);
      points.push(current);
    }

    return points;
  }

  /**
   * Lyapunov exponent
   */
  lyapunovExponent(iterations = 10000): LyapunovResult {
    const epsilon = 1e-8;
    let x1 = 0;
    let y1 = 0;
    let x2 = epsilon;
    let y2 = 0;

    let sum = 0;
    const convergence: number[] = [];

    for (let i = 1; i <= iterations; i++) {
      const next1 = this.iterate(x1, y1);
      const next2 = this.iterate(x2, y2);

      x1 = next1.x;
      y1 = next1.y;
      x2 = next2.x;
      y2 = next2.y;

      // Compute separation
      const dx = x2 - x1;
      const dy = y2 - y1;
      const separation = Math.sqrt(dx * dx + dy * dy);

      sum += Math.log(separation / epsilon);

      // Renormalize
      const scale = epsilon / separation;
      x2 = x1 + dx * scale;
      y2 = y1 + dy * scale;

      if (i % 100 === 0) {
        convergence.push(sum / i);
      }
    }

    const exponent = sum / iterations;

    return {
      exponent,
      convergence,
      chaotic: exponent > 0,
    };
  }
}

// ============================================================================
// UTILITIES
// ============================================================================

/**
 * Sample autocorrelation function of a time series, using the standard biased
 * estimator r_k = sum_{i<n-k} (x_i - m)(x_{i+k} - m) / sum_i (x_i - m)^2, so
 * |r_k| <= 1 for every lag. (fourier's `autocorrelation` returns un-normalised
 * sums of a signal; this one returns the normalised ACF.)
 *
 * @param series - Time series (non-empty)
 * @param maxLag - Largest lag, an integer with 0 <= maxLag < series.length
 * @throws RangeError when the series is empty or maxLag is not an integer in [0, n)
 */
export function acf(series: TimeSeries, maxLag: number): number[] {
  const n = series.length;
  if (n === 0 || !Number.isInteger(maxLag) || maxLag < 0 || maxLag >= n) {
    throw new RangeError(`acf requires an integer maxLag in [0, ${n}) for a non-empty series`);
  }
  const mean = series.reduce((a, b) => a + b, 0) / n;
  const denominator = series.reduce((sum, x) => sum + (x - mean) ** 2, 0);

  // Guard against zero-variance (constant series)
  if (denominator === 0) {
    return Array.from({ length: maxLag + 1 }, (_, i) => (i === 0 ? 1 : 0));
  }

  const result: number[] = [];
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < n - lag; i++) {
      sum += (series[i]! - mean) * (series[i + lag]! - mean);
    }
    result.push(sum / denominator);
  }

  return result;
}

/**
 * Compute power spectrum using FFT (O(n log n))
 */
export function powerSpectrum(series: TimeSeries): number[] {
  // Delegate to the O(n log n) FFT from fourier-analysis
  const result = fft(Array.from(series));
  const halfLen = Math.floor(result.real.length / 2);
  const spectrum: number[] = [];

  for (let k = 0; k < halfLen; k++) {
    const re = result.real[k]!;
    const im = result.imag[k]!;
    spectrum.push(re * re + im * im);
  }

  return spectrum;
}
