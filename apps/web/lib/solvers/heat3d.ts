/**
 * 3D Heat Equation Solver (FTCS Explicit Scheme)
 *
 * Solves the heat equation in three dimensions:
 *   du/dt = alpha * (d2u/dx2 + d2u/dy2 + d2u/dz2)
 *
 * Uses a flat Float32Array grid of N x N x N with Dirichlet boundary
 * conditions (zero at all boundaries).
 *
 * Stability condition: r = alpha * dt / dx^2 <= 1/6
 * A step whose r exceeds 0.16 is split into ceil(r / 0.16) equal sub-steps, so
 * the simulated diffusion always matches the requested alpha and dt.
 *
 * @module lib/solvers/heat3d
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Heat3DParams {
  /** Thermal diffusivity coefficient */
  alpha: number;
  /** Time step */
  dt: number;
  /** Spatial step (uniform in x, y, z) */
  dx: number;
}

export type InitialCondition3D = 'gaussian' | 'randomHotspots' | 'planeWave';

// ---------------------------------------------------------------------------
// Index helpers
// ---------------------------------------------------------------------------

/** Convert 3D indices to flat array index */
function idx(i: number, j: number, k: number, N: number): number {
  return i * N * N + j * N + k;
}

// ---------------------------------------------------------------------------
// Initial condition generators
// ---------------------------------------------------------------------------

/**
 * Create a Gaussian blob centered at (cx, cy, cz) with spread sigma.
 * Values are normalized to a peak of 1.0.
 */
export function gaussianBlob(
  N: number,
  cx: number,
  cy: number,
  cz: number,
  sigma: number,
): Float32Array {
  const grid = new Float32Array(N * N * N);
  const invTwoSigmaSq = 1 / (2 * sigma * sigma);

  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      for (let k = 0; k < N; k++) {
        const di = i - cx;
        const dj = j - cy;
        const dk = k - cz;
        grid[idx(i, j, k, N)] = Math.exp(-(di * di + dj * dj + dk * dk) * invTwoSigmaSq);
      }
    }
  }
  return grid;
}

/**
 * Create several random hot spots scattered through the domain.
 * Each hotspot is a small Gaussian blob with random center and fixed sigma.
 */
export function randomHotspots(N: number, count: number): Float32Array {
  const grid = new Float32Array(N * N * N);
  const sigma = N / 10;
  const invTwoSigmaSq = 1 / (2 * sigma * sigma);

  for (let h = 0; h < count; h++) {
    const cx = Math.random() * (N - 2) + 1;
    const cy = Math.random() * (N - 2) + 1;
    const cz = Math.random() * (N - 2) + 1;

    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        for (let k = 0; k < N; k++) {
          const di = i - cx;
          const dj = j - cy;
          const dk = k - cz;
          const val = Math.exp(-(di * di + dj * dj + dk * dk) * invTwoSigmaSq);
          const index = idx(i, j, k, N);
          grid[index] = Math.min(1.0, grid[index]! + val);
        }
      }
    }
  }
  return grid;
}

/**
 * Create a plane wave initial condition:
 *   u(x, y, z) = sin(2 * pi * freq * coord / N)
 * where coord is determined by axis ('x', 'y', or 'z').
 */
export function planeWave(N: number, axis: 'x' | 'y' | 'z', freq: number): Float32Array {
  const grid = new Float32Array(N * N * N);
  const scale = (2 * Math.PI * freq) / N;

  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      for (let k = 0; k < N; k++) {
        let coord: number;
        if (axis === 'x') coord = i;
        else if (axis === 'y') coord = j;
        else coord = k;

        // Use sin^2 to keep values non-negative and smooth
        const s = Math.sin(coord * scale);
        grid[idx(i, j, k, N)] = s * s;
      }
    }
  }
  return grid;
}

// ---------------------------------------------------------------------------
// Solver
// ---------------------------------------------------------------------------

/** Largest per-sub-step r = alpha * dt / dx^2 (the FTCS limit is 1/6 ~ 0.1667). */
const MAX_STABLE_R = 0.16;

/** One FTCS sweep with a stable r; writes the interior of `dst`, zeroes the boundary. */
function sweepHeat3D(src: Float32Array, dst: Float32Array, N: number, r: number): void {
  dst.fill(0);
  for (let i = 1; i < N - 1; i++) {
    for (let j = 1; j < N - 1; j++) {
      for (let k = 1; k < N - 1; k++) {
        const c = idx(i, j, k, N);
        const u = src[c]!;

        const laplacian =
          src[idx(i + 1, j, k, N)]! +
          src[idx(i - 1, j, k, N)]! +
          src[idx(i, j + 1, k, N)]! +
          src[idx(i, j - 1, k, N)]! +
          src[idx(i, j, k + 1, N)]! +
          src[idx(i, j, k - 1, N)]! -
          6 * u;

        dst[c] = u + r * laplacian;
      }
    }
  }
}

/**
 * Advance the 3D heat equation by `dt` with the FTCS (Forward-Time
 * Central-Space) explicit finite difference scheme.
 *
 * When r = alpha * dt / dx^2 exceeds 0.16 (the theoretical limit is 1/6) the
 * step is split into n = ceil(r / 0.16) sub-steps of dt / n, so the field
 * evolves at the requested diffusivity. Dirichlet boundary conditions: u = 0
 * on all faces.
 *
 * Pass `out` (a buffer of N^3 values, distinct from `grid`) to reuse memory
 * between frames, e.g. by swapping `grid` and `out` after every call. Without
 * `out` a new Float32Array is allocated. The result is the buffer that holds
 * the updated field; `grid` is never modified.
 */
export function stepHeat3D(
  grid: Float32Array,
  N: number,
  alpha: number,
  dt: number,
  dx: number,
  out: Float32Array = new Float32Array(N * N * N),
): Float32Array {
  const r = (alpha * dt) / (dx * dx);
  if (!Number.isFinite(r)) throw new RangeError('stepHeat3D: alpha * dt / dx^2 must be finite');
  const subSteps = Math.max(1, Math.ceil(r / MAX_STABLE_R));
  const rSub = r / subSteps;

  // Sub-steps ping-pong between `out` and a scratch buffer so the final sweep
  // lands in `out`; the scratch exists only when sub-stepping.
  const scratch = subSteps > 1 ? new Float32Array(N * N * N) : null;
  let src = grid;
  for (let s = 0; s < subSteps; s++) {
    const dst = (subSteps - 1 - s) % 2 === 0 ? out : scratch!;
    sweepHeat3D(src, dst, N, rSub);
    src = dst;
  }
  return out;
}

/**
 * Generate a default initial condition by type.
 */
export function createInitialCondition3D(type: InitialCondition3D, N: number): Float32Array {
  const center = N / 2;
  switch (type) {
    case 'gaussian':
      return gaussianBlob(N, center, center, center, N / 6);
    case 'randomHotspots':
      return randomHotspots(N, 5);
    case 'planeWave':
      return planeWave(N, 'x', 2);
  }
}
