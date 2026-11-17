/**
 * Finite-difference PDE solvers for the PDE page.
 *
 * Both solvers use homogeneous Dirichlet boundaries (u = 0 on the grid edge)
 * and return one frame per output step, starting with the initial state.
 * Each frame is one row-major `Float32Array` of `width * height` values
 * (cell (i, j) of the input grid is at `i * width + j`), so the frames can be
 * transferred out of a worker without copying.
 *
 * @module app/pde/pde-solvers
 */

/** Largest stable value of r = α·dt/dx² for the explicit 2D heat scheme (FTCS). */
export const HEAT_STABLE_R = 0.25;

/** Per-sub-step diffusion number target, leaving headroom below the stability limit. */
const HEAT_R_TARGET = 0.24;

/** Heat time advanced per output frame, in units where dx = 1 and α is the slider value. */
export const HEAT_FRAME_DT = 1;

/** Fraction of the 2D CFL limit 1/√2 used for the wave time step. */
const WAVE_CFL_FRACTION = 0.5;

export interface HeatStepPlan {
  /** Diffusion number r = α·dt/dx² of one whole output frame. */
  r: number;
  /** Stable explicit sub-steps run per frame. */
  substeps: number;
  /** Diffusion number of each sub-step; at most {@link HEAT_STABLE_R}. */
  rPerSubstep: number;
}

/** Splits one output frame into the fewest explicit sub-steps that keep r stable. */
export function planHeatStep(dx: number, dt: number, alpha: number): HeatStepPlan {
  const r = (alpha * dt) / (dx * dx);
  const substeps = Math.max(1, Math.ceil(r / HEAT_R_TARGET));
  return { r, substeps, rPerSubstep: r / substeps };
}

/** Wave time step: a fixed fraction of the 2D CFL limit, dt = f·dx/(c·√2). */
export function waveTimeStep(dx: number, c: number): number {
  return (WAVE_CFL_FRACTION * dx) / (c * Math.SQRT2);
}

/** Courant number c·dt/dx; the 2D scheme is stable for values up to 1/√2. */
export function waveCfl(dx: number, dt: number, c: number): number {
  return (c * dt) / dx;
}

/** Simulation output: `frames[k]` holds the grid after `k` output steps. */
export interface PdeFrames {
  /** Cells per row (the inner length of the input grid). */
  width: number;
  /** Rows (the outer length of the input grid). */
  height: number;
  /** One row-major `width * height` grid per output frame. */
  frames: Float32Array<ArrayBuffer>[];
}

/** Flattens a rectangular grid into a row-major Float64Array working buffer. */
function toWorkingGrid(grid: readonly (readonly number[])[], width: number, height: number) {
  const out = new Float64Array(width * height);
  for (let i = 0; i < height; i++) {
    const row = grid[i];
    if (row) out.set(row.slice(0, width), i * width);
  }
  return out;
}

/** Zeroes the edge cells (homogeneous Dirichlet boundary). */
function applyDirichlet(grid: Float64Array, width: number, height: number): void {
  if (height === 0 || width === 0) return;
  grid.fill(0, 0, width);
  grid.fill(0, (height - 1) * width, height * width);
  for (let i = 0; i < height; i++) {
    grid[i * width] = 0;
    grid[i * width + width - 1] = 0;
  }
}

/** Five-point Laplacian (unit spacing) at interior cell k of a row-major grid. */
function laplacian(u: Float64Array, k: number, width: number): number {
  return (
    (u[k + width] ?? 0) + (u[k - width] ?? 0) + (u[k + 1] ?? 0) + (u[k - 1] ?? 0) - 4 * (u[k] ?? 0)
  );
}

/**
 * 2D heat equation ∂u/∂t = α(∂²u/∂x² + ∂²u/∂y²), explicit FTCS.
 *
 * Each of the `numSteps` output frames advances time by `dt`; the frame is split
 * into as many sub-steps as the stability limit α·dt/dx² ≤ 1/4 requires.
 */
export function solveHeatPDE2D(
  initial: readonly (readonly number[])[],
  dx: number,
  dt: number,
  alpha: number,
  numSteps: number,
): PdeFrames {
  const height = initial.length;
  const width = initial[0]?.length ?? 0;
  const { substeps, rPerSubstep } = planHeatStep(dx, dt, alpha);

  let current = toWorkingGrid(initial, width, height);
  let next = new Float64Array(width * height);
  const frames = [Float32Array.from(current)];

  for (let step = 0; step < numSteps; step++) {
    for (let sub = 0; sub < substeps; sub++) {
      for (let i = 1; i < height - 1; i++) {
        for (let j = 1; j < width - 1; j++) {
          const k = i * width + j;
          next[k] = (current[k] ?? 0) + rPerSubstep * laplacian(current, k, width);
        }
      }
      applyDirichlet(next, width, height);
      [current, next] = [next, current];
    }
    frames.push(Float32Array.from(current));
  }

  return { width, height, frames };
}

/**
 * 2D wave equation ∂²u/∂t² = c²(∂²u/∂x² + ∂²u/∂y²), leapfrog scheme.
 *
 * Stable while c·dt/dx ≤ 1/√2 (see {@link waveTimeStep}). A missing
 * `initialVelocity` means the field starts at rest.
 */
export function solveWavePDE2D(
  initial: readonly (readonly number[])[],
  initialVelocity: readonly (readonly number[])[] | undefined,
  dx: number,
  dt: number,
  c: number,
  numSteps: number,
): PdeFrames {
  const height = initial.length;
  const width = initial[0]?.length ?? 0;
  const r = waveCfl(dx, dt, c) ** 2;

  let uPrev = toWorkingGrid(initial, width, height);
  const velocity = initialVelocity
    ? toWorkingGrid(initialVelocity, width, height)
    : new Float64Array(width * height);
  const frames = [Float32Array.from(uPrev)];
  if (numSteps < 1) return { width, height, frames };

  // First step from the initial velocity: u1 = u0 + dt*v0 + (r/2)*laplacian(u0)
  let uCurr = new Float64Array(width * height);
  for (let i = 1; i < height - 1; i++) {
    for (let j = 1; j < width - 1; j++) {
      const k = i * width + j;
      uCurr[k] = (uPrev[k] ?? 0) + dt * (velocity[k] ?? 0) + 0.5 * r * laplacian(uPrev, k, width);
    }
  }
  frames.push(Float32Array.from(uCurr));

  // Leapfrog: u(n+1) = 2u(n) - u(n-1) + r*laplacian(u(n)); the u(n-1) buffer is reused for u(n+1).
  for (let step = 1; step < numSteps; step++) {
    const next = uPrev;
    for (let i = 1; i < height - 1; i++) {
      for (let j = 1; j < width - 1; j++) {
        const k = i * width + j;
        next[k] = 2 * (uCurr[k] ?? 0) - (next[k] ?? 0) + r * laplacian(uCurr, k, width);
      }
    }
    applyDirichlet(next, width, height);
    uPrev = uCurr;
    uCurr = next;
    frames.push(Float32Array.from(uCurr));
  }

  return { width, height, frames };
}

/** Reads cell (row, col) of a row-major frame; 0 outside the grid. */
export function frameValue(frame: Float32Array, width: number, row: number, col: number): number {
  return frame[row * width + col] ?? 0;
}

/** Expands a row-major frame into rows, the layout the heatmap renderer takes. */
export function frameToRows(frame: Float32Array, width: number, height: number): number[][] {
  return Array.from({ length: height }, (_, i) =>
    Array.from(frame.subarray(i * width, (i + 1) * width)),
  );
}
