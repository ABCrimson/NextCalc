/**
 * 3D Wave Equation Solver (Verlet / Leapfrog Scheme)
 *
 * Solves the wave equation in three dimensions:
 *   d2u/dt2 = c^2 * (d2u/dx2 + d2u/dy2 + d2u/dz2)
 *
 * Uses two flat Float32Array buffers (prev, curr) to produce next.
 * Dirichlet boundary conditions (zero at all boundaries).
 *
 * CFL condition: c * dt / dx <= 1 / sqrt(3)
 * A step whose r^2 = (c * dt / dx)^2 exceeds 0.33 is split into
 * ceil(sqrt(r^2 / 0.33)) equal sub-steps, so the simulated wave speed always
 * matches the requested c and dt. The caller carries the field one sub-step
 * before the current one (`outPrev`) from frame to frame.
 *
 * @module lib/solvers/wave3d
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Wave3DParams {
  /** Wave propagation speed */
  c: number;
  /** Time step */
  dt: number;
  /** Spatial step (uniform in x, y, z) */
  dx: number;
}

// ---------------------------------------------------------------------------
// Index helper
// ---------------------------------------------------------------------------

function idx(i: number, j: number, k: number, N: number): number {
  return i * N * N + j * N + k;
}

// ---------------------------------------------------------------------------
// Solver
// ---------------------------------------------------------------------------

/** Largest per-sub-step r^2 = (c * dt / dx)^2 (the CFL limit is 1/3). */
const MAX_STABLE_R2 = 0.33;

/** Laplacian (unscaled sum of the six neighbours minus 6u) of `u`. */
function laplacianAt(u: Float32Array, i: number, j: number, k: number, N: number): number {
  return (
    u[idx(i + 1, j, k, N)]! +
    u[idx(i - 1, j, k, N)]! +
    u[idx(i, j + 1, k, N)]! +
    u[idx(i, j - 1, k, N)]! +
    u[idx(i, j, k + 1, N)]! +
    u[idx(i, j, k - 1, N)]! -
    6 * u[idx(i, j, k, N)]!
  );
}

/** One leapfrog sweep with a stable r2; writes the interior of `next`, zeroes the boundary. */
function sweepWave3D(
  prev: Float32Array,
  curr: Float32Array,
  next: Float32Array,
  N: number,
  r2: number,
): void {
  next.fill(0);
  for (let i = 1; i < N - 1; i++) {
    for (let j = 1; j < N - 1; j++) {
      for (let k = 1; k < N - 1; k++) {
        const ci = idx(i, j, k, N);
        next[ci] = 2 * curr[ci]! - prev[ci]! + r2 * laplacianAt(curr, i, j, k, N);
      }
    }
  }
}

/** Number of equal leapfrog sub-steps a frame of `(c, dt, dx)` is split into. */
export function waveSubSteps(c: number, dt: number, dx: number): number {
  const r2 = ((c * dt) / dx) * ((c * dt) / dx);
  if (!Number.isFinite(r2)) throw new RangeError('waveSubSteps: (c * dt / dx)^2 must be finite');
  return Math.max(1, Math.ceil(Math.sqrt(r2 / MAX_STABLE_R2)));
}

/**
 * Advance the 3D wave equation by `dt` with the Verlet (leapfrog) explicit
 * finite difference scheme:
 *
 * u_next[i,j,k] = 2 * u_curr - u_prev + r2 * (laplacian of u_curr)
 *
 * where r2 = (c * dt / dx)^2. When r2 exceeds 0.33 (the CFL limit is 1/3) the
 * frame is split into n = `waveSubSteps(c, dt, dx)` leapfrog sweeps of dt / n
 * with r2 / n^2 each. `prev` is the field one sub-step (h = dt / n) before
 * `curr`; for n = 1 that is the previous frame. The sub-step field just before
 * the result is copied into `outPrev` (when given), so chaining
 * `(prev, curr) = (outPrev, out)` keeps the leapfrog history exact and stable
 * over any number of frames.
 * Dirichlet boundary conditions: u = 0 on all faces.
 *
 * Pass `out` (a buffer of N^3 values, distinct from `prev`, `curr` and
 * `outPrev`) to reuse memory between frames. Without `out` a new Float32Array
 * is allocated. `prev` and `curr` are never modified.
 */
export function stepWave3D(
  prev: Float32Array,
  curr: Float32Array,
  N: number,
  c: number,
  dt: number,
  dx: number,
  out: Float32Array = new Float32Array(N * N * N),
  outPrev?: Float32Array,
): Float32Array {
  const subSteps = waveSubSteps(c, dt, dx);
  const r2 = ((c * dt) / dx) * ((c * dt) / dx);
  const r2Sub = r2 / (subSteps * subSteps);
  const pool: Float32Array[] =
    subSteps === 1 ? [] : [0, 1, 2].map(() => new Float32Array(N * N * N));

  let p: Float32Array = prev;
  let q: Float32Array = curr;
  for (let s = 0; s < subSteps; s++) {
    const last = s === subSteps - 1;
    if (last) outPrev?.set(q);
    const dst = last ? out : pool.find((b) => b !== p && b !== q)!;
    sweepWave3D(p, q, dst, N, r2Sub);
    p = q;
    q = dst;
  }
  return out;
}
