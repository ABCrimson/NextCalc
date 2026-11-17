/**
 * Partial Differential Equation (PDE) Solvers
 *
 * Numerical methods for solving PDEs:
 * - Heat equation (parabolic)
 * - Wave equation (hyperbolic)
 * - Laplace equation (elliptic)
 * - Poisson equation
 *
 * Methods implemented:
 * - Finite Difference Method (FDM)
 * - Explicit and implicit schemes
 * - Boundary conditions for the 1-D time-dependent solvers: Dirichlet, Neumann
 *   (second-order ghost point) and periodic (wrap-around, cyclic tridiagonal
 *   system for Crank-Nicolson)
 *
 * @module differential/pde-solvers
 */

/**
 * 2D Grid for PDE solutions.
 * Time-dependent solvers: grid[n][i] is the value at (x_i, t_n).
 * Steady-state 2-D solvers: grid[j][i] is the value at (x_i, y_j).
 */
export type Grid2D = ReadonlyArray<ReadonlyArray<number>>;

/**
 * Boundary condition type
 */
export type BoundaryType = 'dirichlet' | 'neumann' | 'periodic';

/**
 * Boundary condition specification
 */
export interface BoundaryCondition {
  /** Boundary type; `periodic` must be given at both ends */
  readonly type: BoundaryType;
  /**
   * `dirichlet`: the value u at that end. `neumann`: the derivative ∂u/∂x at that
   * end (taken along +x at both ends, not along the outward normal).
   * `periodic`: ignored, since u(xMin) = u(xMax).
   */
  readonly value: number | ((x: number, t?: number) => number);
}

/**
 * PDE domain specification
 */
export interface PDEDomain {
  /** Spatial domain [xMin, xMax] */
  readonly xRange: readonly [number, number];
  /** Time domain [tMin, tMax] (for time-dependent PDEs) */
  readonly tRange?: readonly [number, number];
  /** Number of spatial grid points */
  readonly nx: number;
  /** Number of time steps (for time-dependent PDEs) */
  readonly nt?: number;
}

/**
 * PDE solution result
 */
export interface PDESolution {
  /** Solution grid */
  readonly solution: Grid2D;
  /** Spatial coordinates */
  readonly x: ReadonlyArray<number>;
  /** y coordinates of the rows (steady-state 2-D solvers) */
  readonly y?: ReadonlyArray<number>;
  /** Time coordinates (for time-dependent) */
  readonly t?: ReadonlyArray<number>;
  /**
   * Iterative solvers: the update fell below the tolerance. Time-dependent
   * solvers: the scheme's stability condition holds and every value is finite.
   */
  readonly converged: boolean;
  /** Number of iterations (for iterative methods) */
  readonly iterations?: number;
}

// ============================================================================
// HEAT EQUATION: ∂u/∂t = α ∂²u/∂x²
// ============================================================================

/**
 * Solves 1D heat equation using explicit (FTCS) scheme
 *
 * ∂u/∂t = α ∂²u/∂x²
 *
 * Forward Time, Centered Space (FTCS):
 * u[n+1,i] = u[n,i] + r(u[n,i+1] - 2u[n,i] + u[n,i-1])
 * where r = α*dt/dx²
 *
 * Stability condition: r ≤ 0.5; when it fails the result has `converged: false`.
 *
 * Time Complexity: O(nx × nt)
 * Space Complexity: O(nx × nt)
 *
 * @param domain - Spatial and temporal domain
 * @param alpha - Thermal diffusivity coefficient
 * @param initialCondition - u(x, 0) = f(x)
 * @param boundaryLeft - Left boundary condition
 * @param boundaryRight - Right boundary condition
 * @returns Solution grid
 *
 * @example
 * // Solve heat equation with initial Gaussian pulse
 * const solution = solveHeatEquationExplicit(
 *   { xRange: [0, 1], tRange: [0, 0.1], nx: 50, nt: 100 },
 *   0.01,
 *   (x) => Math.exp(-100 * (x - 0.5) ** 2),
 *   { type: 'dirichlet', value: 0 },
 *   { type: 'dirichlet', value: 0 }
 * );
 */
export function solveHeatEquationExplicit(
  domain: PDEDomain,
  alpha: number,
  initialCondition: (x: number) => number,
  boundaryLeft: BoundaryCondition,
  boundaryRight: BoundaryCondition,
): PDESolution {
  if (!domain.tRange || !domain.nt) {
    throw new Error('solveHeatEquationExplicit: Time domain required');
  }

  const [xMin, xMax] = domain.xRange;
  const [tMin, tMax] = domain.tRange;
  const { nx, nt } = domain;

  assertPeriodicPairing('solveHeatEquationExplicit', boundaryLeft, boundaryRight);

  const dx = (xMax - xMin) / (nx - 1);
  const dt = (tMax - tMin) / (nt - 1);
  const r = (alpha * dt) / (dx * dx);
  const ends: Ends = { left: boundaryLeft, right: boundaryRight, xMin, xMax, dx };

  const x = Array.from({ length: nx }, (_, i) => xMin + i * dx);
  const t = Array.from({ length: nt }, (_, n) => tMin + n * dt);
  const u: number[][] = Array.from({ length: nt }, () => new Array<number>(nx).fill(0));
  setInitialRow(u[0], x, initialCondition, ends);

  for (let n = 0; n < nt - 1; n++) {
    const currentRow = u[n];
    const nextRow = u[n + 1];
    if (!currentRow || !nextRow) continue;
    const time = t[n] ?? tMin;

    for (let i = 0; i < nx; i++) {
      nextRow[i] = (currentRow[i] ?? 0) + r * secondDifference(currentRow, i, ends, time);
    }
    closeBoundaryNodes(nextRow, ends, t[n + 1] ?? tMax);
  }

  return {
    solution: u,
    x,
    t,
    converged: r <= 0.5 && allFinite(u),
  };
}

/**
 * Solves 1D heat equation using implicit (Crank-Nicolson) scheme
 *
 * More stable than explicit scheme, unconditionally stable
 *
 * Crank-Nicolson method averages explicit and implicit schemes:
 * u[n+1,i] - u[n,i] = (r/2)(∇²u[n+1,i] + ∇²u[n,i])
 *
 * Requires solving tridiagonal system at each time step
 *
 * @param domain - Spatial and temporal domain
 * @param alpha - Thermal diffusivity coefficient
 * @param initialCondition - u(x, 0) = f(x)
 * @param boundaryLeft - Left boundary condition
 * @param boundaryRight - Right boundary condition
 * @returns Solution grid
 */
export function solveHeatEquationImplicit(
  domain: PDEDomain,
  alpha: number,
  initialCondition: (x: number) => number,
  boundaryLeft: BoundaryCondition,
  boundaryRight: BoundaryCondition,
): PDESolution {
  if (!domain.tRange || !domain.nt) {
    throw new Error('solveHeatEquationImplicit: Time domain required');
  }

  const [xMin, xMax] = domain.xRange;
  const [tMin, tMax] = domain.tRange;
  const { nx, nt } = domain;

  assertPeriodicPairing('solveHeatEquationImplicit', boundaryLeft, boundaryRight);

  const dx = (xMax - xMin) / (nx - 1);
  const dt = (tMax - tMin) / (nt - 1);
  const r = (alpha * dt) / (dx * dx);
  const ends: Ends = { left: boundaryLeft, right: boundaryRight, xMin, xMax, dx };
  const periodic = boundaryLeft.type === 'periodic';
  if (periodic && nx < 4) {
    throw new Error('solveHeatEquationImplicit: periodic boundaries need nx >= 4');
  }

  const x = Array.from({ length: nx }, (_, i) => xMin + i * dx);
  const t = Array.from({ length: nt }, (_, n) => tMin + n * dt);
  const u: number[][] = Array.from({ length: nt }, () => new Array<number>(nx).fill(0));
  setInitialRow(u[0], x, initialCondition, ends);

  // Unknown nodes lo..hi: Dirichlet ends are known; the periodic right end is a copy of node 0.
  const lo = boundaryLeft.type === 'dirichlet' ? 1 : 0;
  const hi = boundaryRight.type === 'neumann' ? nx - 1 : nx - 2;
  const m = hi - lo + 1;

  // Crank-Nicolson matrix (I - (r/2) D2): -r/2, 1 + r, -r/2 per row. A Neumann ghost
  // point u[-1] = u[1] - 2 dx g folds into the end row as a coefficient of -r.
  const sub = new Array<number>(m).fill(-r / 2);
  const diag = new Array<number>(m).fill(1 + r);
  const sup = new Array<number>(m).fill(-r / 2);
  if (boundaryLeft.type === 'neumann') sup[0] = -r;
  if (boundaryRight.type === 'neumann') sub[m - 1] = -r;

  for (let n = 0; n < nt - 1; n++) {
    const currentRow = u[n];
    const nextRow = u[n + 1];
    if (!currentRow || !nextRow) continue;
    const time = t[n] ?? tMin;
    const nextTime = t[n + 1] ?? tMax;

    // Right-hand side (I + (r/2) D2) u^n plus the boundary data at t[n+1]
    const rhs = new Array<number>(m);
    for (let k = 0; k < m; k++) {
      const i = lo + k;
      rhs[k] = (currentRow[i] ?? 0) + (r / 2) * secondDifference(currentRow, i, ends, time);
    }
    if (boundaryLeft.type === 'dirichlet') {
      rhs[0] = (rhs[0] ?? 0) + (r / 2) * boundaryValue(boundaryLeft, xMin, nextTime);
    } else if (boundaryLeft.type === 'neumann') {
      rhs[0] = (rhs[0] ?? 0) - r * dx * boundaryValue(boundaryLeft, xMin, nextTime);
    }
    if (boundaryRight.type === 'dirichlet') {
      rhs[m - 1] = (rhs[m - 1] ?? 0) + (r / 2) * boundaryValue(boundaryRight, xMax, nextTime);
    } else if (boundaryRight.type === 'neumann') {
      rhs[m - 1] = (rhs[m - 1] ?? 0) + r * dx * boundaryValue(boundaryRight, xMax, nextTime);
    }

    const solution = periodic
      ? solveCyclicTridiagonal(sub, diag, sup, -r / 2, -r / 2, rhs)
      : solveTridiagonal(sub, diag, sup, rhs);

    for (let k = 0; k < m; k++) {
      nextRow[lo + k] = solution[k] ?? 0;
    }
    closeBoundaryNodes(nextRow, ends, nextTime);
  }

  return {
    solution: u,
    x,
    t,
    converged: allFinite(u),
  };
}

// ============================================================================
// WAVE EQUATION: ∂²u/∂t² = c² ∂²u/∂x²
// ============================================================================

/**
 * Solves 1D wave equation using explicit scheme
 *
 * ∂²u/∂t² = c² ∂²u/∂x²
 *
 * Discretization:
 * u[n+1,i] = 2u[n,i] - u[n-1,i] + (c*dt/dx)²(u[n,i+1] - 2u[n,i] + u[n,i-1])
 *
 * Stability condition: |c|*dt/dx ≤ 1 (CFL condition); when it fails the result
 * has `converged: false`.
 *
 * @param domain - Spatial and temporal domain
 * @param c - Wave speed
 * @param initialDisplacement - u(x, 0) = f(x)
 * @param initialVelocity - ∂u/∂t(x, 0) = g(x)
 * @param boundaryLeft - Left boundary condition
 * @param boundaryRight - Right boundary condition
 * @returns Solution grid
 *
 * @example
 * // Plucked string with fixed ends
 * const solution = solveWaveEquation(
 *   { xRange: [0, 1], tRange: [0, 2], nx: 100, nt: 200 },
 *   1.0,
 *   (x) => Math.sin(Math.PI * x), // Initial sine wave
 *   (x) => 0, // Initially at rest
 *   { type: 'dirichlet', value: 0 },
 *   { type: 'dirichlet', value: 0 }
 * );
 */
export function solveWaveEquation(
  domain: PDEDomain,
  c: number,
  initialDisplacement: (x: number) => number,
  initialVelocity: (x: number) => number,
  boundaryLeft: BoundaryCondition,
  boundaryRight: BoundaryCondition,
): PDESolution {
  if (!domain.tRange || !domain.nt) {
    throw new Error('solveWaveEquation: Time domain required');
  }

  const [xMin, xMax] = domain.xRange;
  const [tMin, tMax] = domain.tRange;
  const { nx, nt } = domain;

  assertPeriodicPairing('solveWaveEquation', boundaryLeft, boundaryRight);

  const dx = (xMax - xMin) / (nx - 1);
  const dt = (tMax - tMin) / (nt - 1);
  const courant = Math.abs(c * dt) / dx;
  const r = courant ** 2;
  const ends: Ends = { left: boundaryLeft, right: boundaryRight, xMin, xMax, dx };

  const x = Array.from({ length: nx }, (_, i) => xMin + i * dx);
  const t = Array.from({ length: nt }, (_, n) => tMin + n * dt);
  const u: number[][] = Array.from({ length: nt }, () => new Array<number>(nx).fill(0));
  setInitialRow(u[0], x, initialDisplacement, ends);

  // First step from the Taylor expansion u(t1) = u0 + dt g + (dt²/2) c² u0''
  const initialRow = u[0];
  const firstRow = u[1];
  if (initialRow && firstRow) {
    for (let i = 0; i < nx; i++) {
      firstRow[i] =
        (initialRow[i] ?? 0) +
        dt * initialVelocity(x[i] ?? xMin) +
        (r / 2) * secondDifference(initialRow, i, ends, tMin);
    }
    closeBoundaryNodes(firstRow, ends, t[1] ?? tMax);
  }

  for (let n = 1; n < nt - 1; n++) {
    const prevRow = u[n - 1];
    const currentRow = u[n];
    const nextRow = u[n + 1];
    if (!prevRow || !currentRow || !nextRow) continue;
    const time = t[n] ?? tMin;

    for (let i = 0; i < nx; i++) {
      nextRow[i] =
        2 * (currentRow[i] ?? 0) -
        (prevRow[i] ?? 0) +
        r * secondDifference(currentRow, i, ends, time);
    }
    closeBoundaryNodes(nextRow, ends, t[n + 1] ?? tMax);
  }

  return {
    solution: u,
    x,
    t,
    converged: courant <= 1 && allFinite(u),
  };
}

// ============================================================================
// LAPLACE EQUATION: ∇²u = 0
// ============================================================================

/**
 * Solves 2D Laplace equation using Jacobi iteration
 *
 * ∂²u/∂x² + ∂²u/∂y² = 0
 *
 * Discretization (5-point stencil with spacings dx, dy):
 * u[j][i] = (dy² (u[j][i-1] + u[j][i+1]) + dx² (u[j-1][i] + u[j+1][i])) / (2(dx² + dy²))
 *
 * @param xRange - X domain [xMin, xMax]
 * @param yRange - Y domain [yMin, yMax]
 * @param nx - Number of x grid points
 * @param ny - Number of y grid points
 * @param boundaryConditions - Function returning boundary value at (x, y)
 * @param tolerance - Convergence tolerance
 * @param maxIterations - Maximum iterations
 * @returns Solution grid indexed solution[j][i] at (x[i], y[j])
 *
 * @example
 * // Solve Laplace equation on unit square with u=0 on three sides, u=1 on top
 * // (grid y values carry rounding, so compare with a tolerance)
 * const solution = solveLaplaceEquation(
 *   [0, 1], [0, 1], 50, 50,
 *   (x, y) => (Math.abs(y - 1) < 1e-12 ? 1 : 0),
 *   1e-6,
 *   10000
 * );
 */
export function solveLaplaceEquation(
  xRange: readonly [number, number],
  yRange: readonly [number, number],
  nx: number,
  ny: number,
  boundaryConditions: (x: number, y: number) => number,
  tolerance = 1e-6,
  maxIterations = 10000,
): PDESolution {
  const [xMin, xMax] = xRange;
  const [yMin, yMax] = yRange;

  const dx = (xMax - xMin) / (nx - 1);
  const dy = (yMax - yMin) / (ny - 1);

  const x = Array.from({ length: nx }, (_, i) => xMin + i * dx);
  const y = Array.from({ length: ny }, (_, j) => yMin + j * dy);
  const { wx, wy } = fivePointWeights(dx, dy);

  // Initialize grid with boundary conditions
  let u: number[][] = Array.from({ length: ny }, (_, j) =>
    Array.from({ length: nx }, (_, i) => {
      // Check if on boundary
      if (i === 0 || i === nx - 1 || j === 0 || j === ny - 1) {
        const xVal = x[i];
        const yVal = y[j];
        return boundaryConditions(xVal ?? xMin, yVal ?? yMin);
      }
      return 0; // Interior points initial guess
    }),
  );

  let converged = false;
  let iterations = 0;

  // Jacobi iteration
  while (!converged && iterations < maxIterations) {
    const uNew: number[][] = u.map((row) => [...row]);
    let maxDiff = 0;

    // Update interior points
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const uRow = u[j];
        const uAbove = u[j + 1];
        const uBelow = u[j - 1];

        if (!uRow || !uAbove || !uBelow) continue;

        const uLeft = uRow[i - 1] ?? 0;
        const uRight = uRow[i + 1] ?? 0;
        const uUp = uAbove[i] ?? 0;
        const uDown = uBelow[i] ?? 0;

        const newValue = wx * (uLeft + uRight) + wy * (uUp + uDown);
        const uNewRow = uNew[j];
        if (uNewRow) {
          uNewRow[i] = newValue;
          maxDiff = Math.max(maxDiff, Math.abs(newValue - (uRow[i] ?? 0)));
        }
      }
    }

    u = uNew;
    iterations++;
    converged = maxDiff < tolerance;
  }

  return {
    solution: u,
    x,
    y,
    converged,
    iterations,
  };
}

/**
 * Solves 2D Laplace equation using Gauss-Seidel iteration
 *
 * Faster convergence than Jacobi by using updated values immediately. Uses the
 * same anisotropic 5-point stencil as `solveLaplaceEquation`.
 *
 * @param xRange - X domain
 * @param yRange - Y domain
 * @param nx - Number of x grid points
 * @param ny - Number of y grid points
 * @param boundaryConditions - Boundary value function
 * @param tolerance - Convergence tolerance
 * @param maxIterations - Maximum iterations
 * @returns Solution grid indexed solution[j][i] at (x[i], y[j])
 */
export function solveLaplaceEquationGaussSeidel(
  xRange: readonly [number, number],
  yRange: readonly [number, number],
  nx: number,
  ny: number,
  boundaryConditions: (x: number, y: number) => number,
  tolerance = 1e-6,
  maxIterations = 10000,
): PDESolution {
  const [xMin, xMax] = xRange;
  const [yMin, yMax] = yRange;

  const dx = (xMax - xMin) / (nx - 1);
  const dy = (yMax - yMin) / (ny - 1);

  const x = Array.from({ length: nx }, (_, i) => xMin + i * dx);
  const y = Array.from({ length: ny }, (_, j) => yMin + j * dy);
  const { wx, wy } = fivePointWeights(dx, dy);

  // Initialize grid
  const u: number[][] = Array.from({ length: ny }, (_, j) =>
    Array.from({ length: nx }, (_, i) => {
      if (i === 0 || i === nx - 1 || j === 0 || j === ny - 1) {
        return boundaryConditions(x[i] ?? xMin, y[j] ?? yMin);
      }
      return 0;
    }),
  );

  let converged = false;
  let iterations = 0;

  // Gauss-Seidel iteration
  while (!converged && iterations < maxIterations) {
    let maxDiff = 0;

    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const uRow = u[j];
        const uAbove = u[j + 1];
        const uBelow = u[j - 1];

        if (!uRow || !uAbove || !uBelow) continue;

        const oldValue = uRow[i] ?? 0;
        const uLeft = uRow[i - 1] ?? 0;
        const uRight = uRow[i + 1] ?? 0;
        const uUp = uAbove[i] ?? 0;
        const uDown = uBelow[i] ?? 0;

        const newValue = wx * (uLeft + uRight) + wy * (uUp + uDown);
        uRow[i] = newValue;

        maxDiff = Math.max(maxDiff, Math.abs(newValue - oldValue));
      }
    }

    iterations++;
    converged = maxDiff < tolerance;
  }

  return {
    solution: u,
    x,
    y,
    converged,
    iterations,
  };
}

// ============================================================================
// POISSON EQUATION: ∇²u = f
// ============================================================================

/**
 * Solves 2D Poisson equation using Gauss-Seidel iteration
 *
 * ∂²u/∂x² + ∂²u/∂y² = f(x, y)
 *
 * @param xRange - X domain
 * @param yRange - Y domain
 * @param nx - Number of x grid points
 * @param ny - Number of y grid points
 * @param source - Source function f(x, y)
 * @param boundaryConditions - Boundary value function
 * @param tolerance - Convergence tolerance
 * @param maxIterations - Maximum iterations
 * @returns Solution grid indexed solution[j][i] at (x[i], y[j])
 *
 * @example
 * // Solve Poisson equation with a source concentrated near the centre
 * // (an odd point count puts a node exactly at 0.5)
 * const solution = solvePoissonEquation(
 *   [0, 1], [0, 1], 51, 51,
 *   (x, y) => (Math.abs(x - 0.5) < 1e-12 && Math.abs(y - 0.5) < 1e-12 ? 1 : 0),
 *   (x, y) => 0,
 *   1e-6,
 *   10000
 * );
 */
export function solvePoissonEquation(
  xRange: readonly [number, number],
  yRange: readonly [number, number],
  nx: number,
  ny: number,
  source: (x: number, y: number) => number,
  boundaryConditions: (x: number, y: number) => number,
  tolerance = 1e-6,
  maxIterations = 10000,
): PDESolution {
  const [xMin, xMax] = xRange;
  const [yMin, yMax] = yRange;

  const dx = (xMax - xMin) / (nx - 1);
  const dy = (yMax - yMin) / (ny - 1);

  const x = Array.from({ length: nx }, (_, i) => xMin + i * dx);
  const y = Array.from({ length: ny }, (_, j) => yMin + j * dy);
  const { wx, wy, wf } = fivePointWeights(dx, dy);

  // Compute source term on grid
  const f: number[][] = Array.from({ length: ny }, (_, j) =>
    Array.from({ length: nx }, (_, i) => source(x[i] ?? xMin, y[j] ?? yMin)),
  );

  // Initialize grid
  const u: number[][] = Array.from({ length: ny }, (_, j) =>
    Array.from({ length: nx }, (_, i) => {
      if (i === 0 || i === nx - 1 || j === 0 || j === ny - 1) {
        return boundaryConditions(x[i] ?? xMin, y[j] ?? yMin);
      }
      return 0;
    }),
  );

  let converged = false;
  let iterations = 0;

  // Gauss-Seidel iteration
  while (!converged && iterations < maxIterations) {
    let maxDiff = 0;

    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const uRow = u[j];
        const uAbove = u[j + 1];
        const uBelow = u[j - 1];
        const fRow = f[j];

        if (!uRow || !uAbove || !uBelow || !fRow) continue;

        const oldValue = uRow[i] ?? 0;
        const uLeft = uRow[i - 1] ?? 0;
        const uRight = uRow[i + 1] ?? 0;
        const uUp = uAbove[i] ?? 0;
        const uDown = uBelow[i] ?? 0;
        const fValue = fRow[i] ?? 0;

        const newValue = wx * (uLeft + uRight) + wy * (uUp + uDown) - wf * fValue;
        uRow[i] = newValue;

        maxDiff = Math.max(maxDiff, Math.abs(newValue - oldValue));
      }
    }

    iterations++;
    converged = maxDiff < tolerance;
  }

  return {
    solution: u,
    x,
    y,
    converged,
    iterations,
  };
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Weights of the 5-point stencil for u_xx + u_yy = f on a grid with spacings
 * dx and dy, solved for the centre node:
 * u[j][i] = wx (u[j][i-1] + u[j][i+1]) + wy (u[j-1][i] + u[j+1][i]) - wf f[j][i]
 * with wx = dy² / (2(dx² + dy²)), wy = dx² / (2(dx² + dy²)), wf = dx² dy² / (2(dx² + dy²)).
 * For dx = dy this is the familiar (sum of four neighbours - h² f) / 4.
 */
function fivePointWeights(dx: number, dy: number): { wx: number; wy: number; wf: number } {
  const dx2 = dx * dx;
  const dy2 = dy * dy;
  const denom = 2 * (dx2 + dy2);
  return { wx: dy2 / denom, wy: dx2 / denom, wf: (dx2 * dy2) / denom };
}

/** Boundary data shared by the 1-D time-dependent solvers */
interface Ends {
  readonly left: BoundaryCondition;
  readonly right: BoundaryCondition;
  readonly xMin: number;
  readonly xMax: number;
  readonly dx: number;
}

/**
 * Evaluates a boundary condition's value (u for Dirichlet, ∂u/∂x for Neumann)
 */
function boundaryValue(bc: BoundaryCondition, x: number, t: number): number {
  if (typeof bc.value === 'number') {
    return bc.value;
  }
  return bc.value(x, t);
}

/**
 * Periodicity identifies the two ends, so it is meaningless on one end only.
 */
function assertPeriodicPairing(
  solver: string,
  left: BoundaryCondition,
  right: BoundaryCondition,
): void {
  if ((left.type === 'periodic') !== (right.type === 'periodic')) {
    throw new Error(`${solver}: periodic boundary conditions must be set at both ends`);
  }
}

/**
 * Fills the t = tMin row from the initial condition. With periodic ends the last
 * node is the first node, so it takes node 0's value exactly.
 */
function setInitialRow(
  row: number[] | undefined,
  x: ReadonlyArray<number>,
  initial: (x: number) => number,
  ends: Ends,
): void {
  if (!row) return;
  for (let i = 0; i < row.length; i++) {
    row[i] = initial(x[i] ?? ends.xMin);
  }
  if (ends.left.type === 'periodic') {
    row[row.length - 1] = row[0] ?? 0;
  }
}

/**
 * u[i+1] - 2u[i] + u[i-1] at node i of `row`.
 *
 * Interior nodes use their neighbours (with periodic ends the last node holds a
 * copy of node 0, so node nx-2 needs no special case). A Neumann end closes the
 * stencil with the second-order ghost point from (u[1] - u[-1]) / (2dx) = g,
 * evaluated at time `t`. Node 0 of a periodic grid wraps to node nx-2. Nodes that
 * `closeBoundaryNodes` overwrites (Dirichlet ends, the periodic right end) return 0.
 */
function secondDifference(row: ReadonlyArray<number>, i: number, ends: Ends, t: number): number {
  const last = row.length - 1;
  const u = (k: number) => row[k] ?? 0;

  if (i > 0 && i < last) {
    return u(i + 1) - 2 * u(i) + u(i - 1);
  }
  if (i === 0) {
    switch (ends.left.type) {
      case 'neumann':
        return 2 * (u(1) - u(0)) - 2 * ends.dx * boundaryValue(ends.left, ends.xMin, t);
      case 'periodic':
        return u(1) - 2 * u(0) + u(last - 1);
      case 'dirichlet':
        return 0;
    }
  }
  if (ends.right.type === 'neumann') {
    return 2 * (u(last - 1) - u(last)) + 2 * ends.dx * boundaryValue(ends.right, ends.xMax, t);
  }
  return 0;
}

/**
 * Sets the end nodes that are not unknowns of the scheme: Dirichlet values at
 * `t` (the time of the row being written) and the periodic copy of node 0.
 */
function closeBoundaryNodes(row: number[], ends: Ends, t: number): void {
  const last = row.length - 1;
  if (ends.left.type === 'dirichlet') {
    row[0] = boundaryValue(ends.left, ends.xMin, t);
  }
  if (ends.right.type === 'dirichlet') {
    row[last] = boundaryValue(ends.right, ends.xMax, t);
  } else if (ends.right.type === 'periodic') {
    row[last] = row[0] ?? 0;
  }
}

/** True when every grid value is finite (an unstable scheme overflows to ±Infinity or NaN) */
function allFinite(grid: ReadonlyArray<ReadonlyArray<number>>): boolean {
  return grid.every((row) => row.every(Number.isFinite));
}

/**
 * Solves a cyclic tridiagonal system: a tridiagonal matrix plus the corner
 * entries A[n-1][0] = alpha and A[0][n-1] = beta, by the Sherman-Morrison
 * formula over two Thomas solves. Requires n >= 3.
 *
 * @param a - Lower diagonal (a[0] unused)
 * @param b - Main diagonal
 * @param c - Upper diagonal (c[n-1] unused)
 * @param alpha - Bottom-left corner entry
 * @param beta - Top-right corner entry
 * @param d - Right-hand side
 */
function solveCyclicTridiagonal(
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>,
  c: ReadonlyArray<number>,
  alpha: number,
  beta: number,
  d: ReadonlyArray<number>,
): ReadonlyArray<number> {
  const n = d.length;
  const b0 = b[0] ?? 1;
  const gamma = -b0;
  const bb = [...b];
  bb[0] = b0 - gamma;
  bb[n - 1] = (b[n - 1] ?? 1) - (alpha * beta) / gamma;

  const x = [...solveTridiagonal(a, bb, c, d)];
  const v = new Array<number>(n).fill(0);
  v[0] = gamma;
  v[n - 1] = alpha;
  const z = solveTridiagonal(a, bb, c, v);

  const fact =
    ((x[0] ?? 0) + (beta * (x[n - 1] ?? 0)) / gamma) /
    (1 + (z[0] ?? 0) + (beta * (z[n - 1] ?? 0)) / gamma);
  for (let i = 0; i < n; i++) {
    x[i] = (x[i] ?? 0) - fact * (z[i] ?? 0);
  }
  return x;
}

/**
 * Solves tridiagonal system Ax = b
 *
 * Thomas algorithm for tridiagonal matrices
 * Time Complexity: O(n)
 *
 * @param a - Lower diagonal
 * @param b - Main diagonal
 * @param c - Upper diagonal
 * @param d - Right-hand side
 * @returns Solution vector x
 */
function solveTridiagonal(
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>,
  c: ReadonlyArray<number>,
  d: ReadonlyArray<number>,
): ReadonlyArray<number> {
  const n = d.length;
  const cp = new Array<number>(n);
  const dp = new Array<number>(n);
  const x = new Array<number>(n);

  // Forward sweep
  cp[0] = (c[0] ?? 0) / (b[0] ?? 1);
  dp[0] = (d[0] ?? 0) / (b[0] ?? 1);

  for (let i = 1; i < n; i++) {
    const denom = (b[i] ?? 1) - (a[i] ?? 0) * (cp[i - 1] ?? 0);
    cp[i] = (c[i] ?? 0) / denom;
    dp[i] = ((d[i] ?? 0) - (a[i] ?? 0) * (dp[i - 1] ?? 0)) / denom;
  }

  // Back substitution
  x[n - 1] = dp[n - 1] ?? 0;
  for (let i = n - 2; i >= 0; i--) {
    x[i] = (dp[i] ?? 0) - (cp[i] ?? 0) * (x[i + 1] ?? 0);
  }

  return x;
}

/**
 * Exports solution to CSV-like format
 *
 * @param solution - PDE solution
 * @returns String representation
 */
export function exportSolutionToString(solution: PDESolution): string {
  const lines: string[] = [];

  // Header
  if (solution.t) {
    lines.push(`t,${solution.x.join(',')}`);

    // Time-dependent solution
    for (let n = 0; n < solution.solution.length; n++) {
      const row = solution.solution[n];
      if (row) {
        lines.push(`${solution.t[n]},${row.join(',')}`);
      }
    }
  } else {
    // Steady-state 2D solution
    lines.push(`y\\x,${solution.x.join(',')}`);

    for (let j = 0; j < solution.solution.length; j++) {
      const row = solution.solution[j];
      if (row) {
        lines.push(`${solution.y?.[j] ?? j},${row.join(',')}`);
      }
    }
  }

  return lines.join('\n');
}
