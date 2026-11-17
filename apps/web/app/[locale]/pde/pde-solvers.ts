/**
 * Finite-difference PDE solvers for the PDE page.
 *
 * Both solvers use homogeneous Dirichlet boundaries (u = 0 on the grid edge)
 * and return one frame per output step, starting with the initial state.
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

function zeroGrid(nx: number, ny: number): number[][] {
  return Array.from({ length: nx }, () => new Array<number>(ny).fill(0));
}

function applyDirichlet(grid: number[][], nx: number, ny: number): void {
  for (let i = 0; i < nx; i++) {
    grid[i]![0] = 0;
    grid[i]![ny - 1] = 0;
  }
  for (let j = 0; j < ny; j++) {
    grid[0]![j] = 0;
    grid[nx - 1]![j] = 0;
  }
}

/**
 * 2D heat equation ∂u/∂t = α(∂²u/∂x² + ∂²u/∂y²), explicit FTCS.
 *
 * Each of the `numSteps` output frames advances time by `dt`; the frame is split
 * into as many sub-steps as the stability limit α·dt/dx² ≤ 1/4 requires.
 */
export function solveHeatPDE2D(
  initial: number[][],
  dx: number,
  dt: number,
  alpha: number,
  numSteps: number,
): number[][][] {
  const nx = initial.length;
  const ny = initial[0]?.length ?? 0;
  const { substeps, rPerSubstep } = planHeatStep(dx, dt, alpha);

  const results: number[][][] = [initial.map((row) => [...row])];
  let current = initial.map((row) => [...row]);
  let next = zeroGrid(nx, ny);

  for (let step = 0; step < numSteps; step++) {
    for (let sub = 0; sub < substeps; sub++) {
      for (let i = 1; i < nx - 1; i++) {
        for (let j = 1; j < ny - 1; j++) {
          const center = current[i]![j]!;
          const laplacian =
            current[i + 1]![j]! +
            current[i - 1]![j]! +
            current[i]![j + 1]! +
            current[i]![j - 1]! -
            4 * center;
          next[i]![j] = center + rPerSubstep * laplacian;
        }
      }
      applyDirichlet(next, nx, ny);
      const tmp = current;
      current = next;
      next = tmp;
    }
    results.push(current.map((row) => [...row]));
  }

  return results;
}

/**
 * 2D wave equation ∂²u/∂t² = c²(∂²u/∂x² + ∂²u/∂y²), leapfrog scheme.
 *
 * Stable while c·dt/dx ≤ 1/√2 (see {@link waveTimeStep}).
 */
export function solveWavePDE2D(
  initial: number[][],
  initialVelocity: number[][],
  dx: number,
  dt: number,
  c: number,
  numSteps: number,
): number[][][] {
  const nx = initial.length;
  const ny = initial[0]?.length ?? 0;
  const r = waveCfl(dx, dt, c) ** 2;

  const results: number[][][] = [initial.map((row) => [...row])];
  let uPrev = initial.map((row) => [...row]);
  let uCurr = initial.map((row) => [...row]);

  // First step from the initial velocity: u1 = u0 + dt*v0 + (r/2)*laplacian(u0)
  const uNext = zeroGrid(nx, ny);
  for (let i = 1; i < nx - 1; i++) {
    for (let j = 1; j < ny - 1; j++) {
      const laplacian =
        (uCurr[i + 1]?.[j] ?? 0) +
        (uCurr[i - 1]?.[j] ?? 0) +
        (uCurr[i]?.[j + 1] ?? 0) +
        (uCurr[i]?.[j - 1] ?? 0) -
        4 * (uCurr[i]?.[j] ?? 0);
      uNext[i]![j] =
        (uCurr[i]?.[j] ?? 0) + dt * (initialVelocity[i]?.[j] ?? 0) + 0.5 * r * laplacian;
    }
  }
  results.push(uNext.map((row) => [...row]));

  uPrev = uCurr;
  uCurr = uNext;

  for (let step = 1; step < numSteps; step++) {
    const next = zeroGrid(nx, ny);

    for (let i = 1; i < nx - 1; i++) {
      for (let j = 1; j < ny - 1; j++) {
        const laplacian =
          (uCurr[i + 1]?.[j] ?? 0) +
          (uCurr[i - 1]?.[j] ?? 0) +
          (uCurr[i]?.[j + 1] ?? 0) +
          (uCurr[i]?.[j - 1] ?? 0) -
          4 * (uCurr[i]?.[j] ?? 0);
        next[i]![j] = 2 * (uCurr[i]?.[j] ?? 0) - (uPrev[i]?.[j] ?? 0) + r * laplacian;
      }
    }
    applyDirichlet(next, nx, ny);

    uPrev = uCurr;
    uCurr = next;
    results.push(uCurr.map((row) => [...row]));
  }

  return results;
}
