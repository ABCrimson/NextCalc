/**
 * WGSL Compute Shaders for GPU-Accelerated PDE Solvers
 *
 * Implements finite difference stencils for:
 *   - Heat equation:    u_t  = α∇²u
 *   - Wave equation:    u_tt = c²∇²u  (leapfrog)
 *   - Laplace equation: ∇²u  = 0      (Jacobi iteration)
 *
 * Buffer rotation: heat and Laplace use two storage buffers that alternate
 * as source and destination; the wave equation uses three buffers that
 * rotate through the prev / curr / next roles. `pdeStepBuffers` and
 * `pdeCurrentBuffer` define that schedule; the host builds one bind group
 * per phase from them. The CPU mirrors `waveInitialPrev` and
 * `waveLeapfrogStep` follow the WGSL wave stencil line for line, so the
 * schedule and the scheme are unit-testable without a GPU.
 *
 * Grid layout: row-major Float32 flat buffers of length (gridW * gridH).
 * Cell (i, j) is at index (j * gridW + i).  (i = column, j = row)
 *
 * @module components/plots/pde-compute-shaders
 */

// ---------------------------------------------------------------------------
// Uniform block shared across all compute shaders
//
// Offset  Size  Field
//   0      4    gridW      (u32)
//   4      4    gridH      (u32)
//   8      4    dt         (f32)  – time step
//  12      4    dx         (f32)  – spatial step
//  16      4    alpha      (f32)  – heat diffusivity OR c² for wave
//  20      4    _pad0      (u32)
//  24      4    _pad1      (u32)
//  28      4    _pad2      (u32)
// Total: 32 bytes (2× 16-byte rows)
// ---------------------------------------------------------------------------

export const PDE_UNIFORM_SIZE = 32; // bytes

// ---------------------------------------------------------------------------
// Heat equation compute shader
//
// Forward Euler (FTCS):
//   u_new[i,j] = u[i,j] + alpha*dt/dx² * (u[i+1,j] + u[i-1,j]
//                                          + u[i,j+1] + u[i,j-1]
//                                          - 4*u[i,j])
//
// Stability: alpha*dt/dx² <= 0.25 must be satisfied by the caller.
// Boundary cells are held at 0 (Dirichlet).
// ---------------------------------------------------------------------------
export const WGSL_HEAT_COMPUTE = /* wgsl */ `
struct Uniforms {
  gridW : u32,
  gridH : u32,
  dt    : f32,
  dx    : f32,
  alpha : f32,
  _pad0 : u32,
  _pad1 : u32,
  _pad2 : u32,
}

@group(0) @binding(0) var<uniform>            u    : Uniforms;
@group(0) @binding(1) var<storage, read>       src  : array<f32>;
@group(0) @binding(2) var<storage, read_write> dst  : array<f32>;

// Boundary check helper
fn idx(col: u32, row: u32) -> u32 {
  return row * u.gridW + col;
}

fn safe(col: u32, row: u32) -> f32 {
  if col >= u.gridW || row >= u.gridH { return 0.0; }
  return src[idx(col, row)];
}

@compute @workgroup_size(16, 16)
fn cs_heat(@builtin(global_invocation_id) gid: vec3<u32>) {
  let col = gid.x;
  let row = gid.y;
  if col >= u.gridW || row >= u.gridH { return; }

  // Dirichlet: boundary cells stay at 0
  if col == 0u || col == u.gridW - 1u || row == 0u || row == u.gridH - 1u {
    dst[idx(col, row)] = 0.0;
    return;
  }

  let center = safe(col,     row    );
  let right  = safe(col + 1u, row   );
  let left   = safe(col - 1u, row   );
  let up     = safe(col,     row + 1u);
  let down   = safe(col,     row - 1u);

  let laplacian = right + left + up + down - 4.0 * center;
  let r = clamp(u.alpha * u.dt / (u.dx * u.dx), 0.0, 0.24);
  dst[idx(col, row)] = center + r * laplacian;
}
`;

// ---------------------------------------------------------------------------
// Wave equation compute shader  (Verlet / leapfrog)
//
// u_next[i,j] = 2*u_curr[i,j] - u_prev[i,j]
//             + c²*dt²/dx² * (u_curr[i+1,j] + u_curr[i-1,j]
//                             + u_curr[i,j+1] + u_curr[i,j-1]
//                             - 4*u_curr[i,j])
//
// Requires THREE buffers that rotate roles every step (see pdeStepBuffers).
// Binding layout:
//   binding 1 – u_prev (read)
//   binding 2 – u_curr (read)
//   binding 3 – u_next (read_write)
//
// Stability (2D five-point stencil, CFL): c·dt/dx <= 1/√2, i.e.
// r² = c²dt²/dx² <= 1/2. The shader clamps r² to WAVE_MAX_R2 so a caller
// cannot drive the scheme unstable.
// ---------------------------------------------------------------------------

/**
 * Time step of the wave solver in grid units (dx = 1). With the largest wave
 * speed the worksheet allows (c = 2) the Courant number is c·dt = 0.5, below
 * the 2D limit 1/√2 ≈ 0.707; at c = 1 a crest moves a quarter cell per step.
 */
export const WAVE_DT = 0.25;

/** Upper bound for r² = c²dt²/dx², just inside the 2D CFL limit of 1/2. */
export const WAVE_MAX_R2 = 0.49;

export const WGSL_WAVE_COMPUTE = /* wgsl */ `
struct Uniforms {
  gridW : u32,
  gridH : u32,
  dt    : f32,
  dx    : f32,
  c2    : f32,   // wave speed squared (c²)
  _pad0 : u32,
  _pad1 : u32,
  _pad2 : u32,
}

@group(0) @binding(0) var<uniform>            u    : Uniforms;
@group(0) @binding(1) var<storage, read>       prev : array<f32>;
@group(0) @binding(2) var<storage, read>       curr : array<f32>;
@group(0) @binding(3) var<storage, read_write> next : array<f32>;

fn idx(col: u32, row: u32) -> u32 {
  return row * u.gridW + col;
}

fn safeC(col: u32, row: u32) -> f32 {
  if col >= u.gridW || row >= u.gridH { return 0.0; }
  return curr[idx(col, row)];
}

@compute @workgroup_size(16, 16)
fn cs_wave(@builtin(global_invocation_id) gid: vec3<u32>) {
  let col = gid.x;
  let row = gid.y;
  if col >= u.gridW || row >= u.gridH { return; }

  // Dirichlet: boundary cells stay at 0
  if col == 0u || col == u.gridW - 1u || row == 0u || row == u.gridH - 1u {
    next[idx(col, row)] = 0.0;
    return;
  }

  let center = safeC(col,      row    );
  let right  = safeC(col + 1u, row    );
  let left   = safeC(col - 1u, row    );
  let up     = safeC(col,      row + 1u);
  let down   = safeC(col,      row - 1u);

  let r2    = min((u.c2 * u.dt * u.dt) / (u.dx * u.dx), ${WAVE_MAX_R2});
  let prevV = prev[idx(col, row)];

  next[idx(col, row)] = 2.0 * center - prevV + r2 * (right + left + up + down - 4.0 * center);
}
`;

// ---------------------------------------------------------------------------
// Laplace equation compute shader  (Jacobi iteration)
//
// u_new[i,j] = (u[i+1,j] + u[i-1,j] + u[i,j+1] + u[i,j-1]) / 4
//
// Run many iterations per frame for convergence.
// Boundary cells are held at their initial values (kept in src).
// ---------------------------------------------------------------------------
export const WGSL_LAPLACE_COMPUTE = /* wgsl */ `
struct Uniforms {
  gridW : u32,
  gridH : u32,
  dt    : f32,
  dx    : f32,
  alpha : f32,
  _pad0 : u32,
  _pad1 : u32,
  _pad2 : u32,
}

@group(0) @binding(0) var<uniform>            u    : Uniforms;
@group(0) @binding(1) var<storage, read>       src  : array<f32>;
@group(0) @binding(2) var<storage, read_write> dst  : array<f32>;
// Boundary mask: non-zero means the cell is a boundary (keep original value)
@group(0) @binding(3) var<storage, read>       mask : array<u32>;

fn idx(col: u32, row: u32) -> u32 {
  return row * u.gridW + col;
}

fn safe(col: u32, row: u32) -> f32 {
  if col >= u.gridW || row >= u.gridH { return 0.0; }
  return src[idx(col, row)];
}

@compute @workgroup_size(16, 16)
fn cs_laplace(@builtin(global_invocation_id) gid: vec3<u32>) {
  let col = gid.x;
  let row = gid.y;
  if col >= u.gridW || row >= u.gridH { return; }

  let i = idx(col, row);

  // Keep boundary values fixed
  if mask[i] != 0u {
    dst[i] = src[i];
    return;
  }

  // Jacobi: average of four neighbors
  let right = safe(col + 1u, row    );
  let left  = safe(col - 1u, row    );
  let up    = safe(col,      row + 1u);
  let down  = safe(col,      row - 1u);

  dst[i] = (right + left + up + down) * 0.25;
}
`;

// ---------------------------------------------------------------------------
// Buffer schedule shared by the host and the CPU mirrors
// ---------------------------------------------------------------------------

export type PdeKind = 'heat' | 'wave' | 'laplace';

/** Buffer indices one solver step reads and writes. */
export interface PdeStepBuffers {
  /** Wave only: u at the previous time level. */
  prev: number | null;
  /** Field the stencil reads (u_curr for the wave equation). */
  src: number;
  /** Field the stencil writes. */
  dst: number;
}

/** Number of field buffers the solver rotates through. */
export function pdeBufferCount(kind: PdeKind): 2 | 3 {
  return kind === 'wave' ? 3 : 2;
}

/**
 * Buffer roles for solver step number `step` (0-based). Heat and Laplace
 * alternate two buffers; the wave equation rotates prev ← curr ← next across
 * three buffers, so each step reads the two latest time levels.
 */
export function pdeStepBuffers(kind: PdeKind, step: number): PdeStepBuffers {
  if (kind === 'wave') {
    return { prev: step % 3, src: (step + 1) % 3, dst: (step + 2) % 3 };
  }
  return { prev: null, src: step % 2, dst: (step + 1) % 2 };
}

/** Index of the buffer that holds the latest field after `stepsDone` steps. */
export function pdeCurrentBuffer(kind: PdeKind, stepsDone: number): number {
  return kind === 'wave' ? (stepsDone + 1) % 3 : stepsDone % 2;
}

// ---------------------------------------------------------------------------
// CPU mirrors of the wave scheme (same stencil, boundaries and clamp as WGSL)
// ---------------------------------------------------------------------------

/** r² = c²dt²/dx² as the wave shader computes it (dx = 1), clamped to WAVE_MAX_R2. */
export function waveR2(c: number, dt: number = WAVE_DT): number {
  return Math.min(c * c * dt * dt, WAVE_MAX_R2);
}

/**
 * u at time −dt for a field released from rest: u(−dt) = u0 + ½r²∇²u0 + O(dt⁴).
 * Seeding the prev buffer with it makes the first leapfrog step second-order
 * accurate (u1 = u0 + ½r²∇²u0) instead of the first-order u0 + r²∇²u0.
 */
export function waveInitialPrev(
  u0: Float32Array,
  gridW: number,
  gridH: number,
  r2: number,
): Float32Array<ArrayBuffer> {
  const prev = Float32Array.from(u0);
  for (let row = 1; row < gridH - 1; row++) {
    for (let col = 1; col < gridW - 1; col++) {
      const i = row * gridW + col;
      const lap =
        (u0[i + 1] ?? 0) +
        (u0[i - 1] ?? 0) +
        (u0[i + gridW] ?? 0) +
        (u0[i - gridW] ?? 0) -
        4 * (u0[i] ?? 0);
      prev[i] = (u0[i] ?? 0) + 0.5 * r2 * lap;
    }
  }
  return prev;
}

/** One leapfrog step, identical to `cs_wave`: Dirichlet-zero border, interior update. */
export function waveLeapfrogStep(
  prev: Float32Array,
  curr: Float32Array,
  next: Float32Array,
  gridW: number,
  gridH: number,
  r2: number,
): void {
  for (let row = 0; row < gridH; row++) {
    for (let col = 0; col < gridW; col++) {
      const i = row * gridW + col;
      if (col === 0 || col === gridW - 1 || row === 0 || row === gridH - 1) {
        next[i] = 0;
        continue;
      }
      const center = curr[i] ?? 0;
      const lap =
        (curr[i + 1] ?? 0) +
        (curr[i - 1] ?? 0) +
        (curr[i + gridW] ?? 0) +
        (curr[i - gridW] ?? 0) -
        4 * center;
      next[i] = 2 * center - (prev[i] ?? 0) + r2 * lap;
    }
  }
}

/**
 * Initial contents of the solver's field buffers, indexed like the schedule:
 * the buffer that `pdeStepBuffers(kind, 0)` reads as `src` holds u0 and, for
 * the wave equation, the `prev` buffer holds `waveInitialPrev(u0)`.
 */
export function pdeInitialBuffers(
  kind: PdeKind,
  u0: Float32Array,
  gridW: number,
  gridH: number,
  r2: number,
): Float32Array<ArrayBuffer>[] {
  const bufs = Array.from({ length: pdeBufferCount(kind) }, () => Float32Array.from(u0));
  const { prev } = pdeStepBuffers(kind, 0);
  if (prev !== null) bufs[prev] = waveInitialPrev(u0, gridW, gridH, r2);
  return bufs;
}
