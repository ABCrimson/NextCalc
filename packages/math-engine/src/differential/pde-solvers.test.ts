/**
 * PDE solver accuracy tests against closed-form solutions: Neumann and periodic
 * boundaries, anisotropic 2-D grids, boundary timing and stability reporting.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  exportSolutionToString,
  type PDESolution,
  solveHeatEquationExplicit,
  solveHeatEquationImplicit,
  solveLaplaceEquation,
  solveLaplaceEquationGaussSeidel,
  solvePoissonEquation,
  solveWaveEquation,
} from './pde-solvers';

/** Largest |u - exact(x, t)| over the last time row. */
function lastRowError(sol: PDESolution, exact: (x: number, t: number) => number): number {
  const n = sol.solution.length - 1;
  const row = sol.solution[n]!;
  const t = sol.t![n]!;
  let err = 0;
  for (let i = 0; i < row.length; i++) {
    err = Math.max(err, Math.abs(row[i]! - exact(sol.x[i]!, t)));
  }
  return err;
}

/** Largest |u - exact| over every node of the whole space-time grid. */
function gridError(sol: PDESolution, exact: (x: number, t: number) => number): number {
  let err = 0;
  sol.solution.forEach((row, n) => {
    row.forEach((v, i) => {
      err = Math.max(err, Math.abs(v - exact(sol.x[i]!, sol.t![n]!)));
    });
  });
  return err;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Neumann boundaries (me-core-23)', () => {
  // Insulated rod: u = exp(-alpha pi^2 t) cos(pi x) has u_x = 0 at x = 0 and x = 1.
  const alpha = 0.1;
  const insulated = (x: number, t: number) =>
    Math.exp(-alpha * Math.PI ** 2 * t) * Math.cos(Math.PI * x);
  const domain = { xRange: [0, 1] as const, tRange: [0, 0.5] as const, nx: 41, nt: 2001 };

  it('explicit heat: zero-flux ends follow the cosine mode instead of being pinned to 0', () => {
    const sol = solveHeatEquationExplicit(
      domain,
      alpha,
      (x) => Math.cos(Math.PI * x),
      { type: 'neumann', value: 0 },
      { type: 'neumann', value: 0 },
    );
    expect(sol.converged).toBe(true);
    // The exact end value is exp(-0.1 pi^2 0.5) = 0.6105..., not 0.
    expect(sol.solution.at(-1)![0]!).toBeCloseTo(Math.exp(-alpha * Math.PI ** 2 * 0.5), 3);
    expect(lastRowError(sol, insulated)).toBeLessThan(1e-3);
  });

  it('Crank-Nicolson heat: zero-flux ends follow the cosine mode', () => {
    const sol = solveHeatEquationImplicit(
      { ...domain, nt: 101 },
      alpha,
      (x) => Math.cos(Math.PI * x),
      { type: 'neumann', value: 0 },
      { type: 'neumann', value: 0 },
    );
    expect(lastRowError(sol, insulated)).toBeLessThan(1e-3);
  });

  it('non-zero flux: u = x + exp(-alpha pi^2 t) cos(pi x) has u_x = 1 at both ends', () => {
    const exact = (x: number, t: number) => x + insulated(x, t);
    const explicit = solveHeatEquationExplicit(
      domain,
      alpha,
      (x) => exact(x, 0),
      { type: 'neumann', value: 1 },
      { type: 'neumann', value: 1 },
    );
    const implicit = solveHeatEquationImplicit(
      { ...domain, nt: 101 },
      alpha,
      (x) => exact(x, 0),
      { type: 'neumann', value: () => 1 },
      { type: 'neumann', value: 1 },
    );
    expect(lastRowError(explicit, exact)).toBeLessThan(1e-3);
    expect(lastRowError(implicit, exact)).toBeLessThan(1e-3);
  });

  it('wave: zero-slope ends follow cos(pi x) cos(pi c t)', () => {
    const c = 1;
    const exact = (x: number, t: number) => Math.cos(Math.PI * x) * Math.cos(Math.PI * c * t);
    const sol = solveWaveEquation(
      { xRange: [0, 1], tRange: [0, 1], nx: 101, nt: 201 },
      c,
      (x) => Math.cos(Math.PI * x),
      () => 0,
      { type: 'neumann', value: 0 },
      { type: 'neumann', value: 0 },
    );
    expect(sol.converged).toBe(true);
    // At t = 1 the exact solution is -cos(pi x): u(0, 1) = -1.
    expect(sol.solution.at(-1)![0]!).toBeCloseTo(-1, 2);
    expect(gridError(sol, exact)).toBeLessThan(5e-3);
  });
});

describe('periodic boundaries (me-core-23)', () => {
  const alpha = 0.05;
  const mode = (x: number, t: number) =>
    Math.exp(-4 * Math.PI ** 2 * alpha * t) * Math.sin(2 * Math.PI * x + 0.3);
  const domain = { xRange: [0, 1] as const, tRange: [0, 0.5] as const, nx: 41, nt: 2001 };
  const periodic = { type: 'periodic', value: 0 } as const;

  it('explicit heat decays the shifted sine mode and keeps u(0) = u(1)', () => {
    const sol = solveHeatEquationExplicit(domain, alpha, (x) => mode(x, 0), periodic, periodic);
    expect(lastRowError(sol, mode)).toBeLessThan(1e-3);
    for (const row of sol.solution) {
      expect(row[0]).toBe(row[row.length - 1]);
    }
  });

  it('Crank-Nicolson heat decays the shifted sine mode (cyclic system)', () => {
    const sol = solveHeatEquationImplicit(
      { ...domain, nt: 101 },
      alpha,
      (x) => mode(x, 0),
      periodic,
      periodic,
    );
    expect(lastRowError(sol, mode)).toBeLessThan(1e-3);
  });

  it('wave transports sin(2 pi (x - c t)) once around the ring', () => {
    const c = 1;
    const exact = (x: number, t: number) => Math.sin(2 * Math.PI * (x - c * t));
    const sol = solveWaveEquation(
      { xRange: [0, 1], tRange: [0, 1], nx: 201, nt: 401 },
      c,
      (x) => exact(x, 0),
      (x) => -2 * Math.PI * c * Math.cos(2 * Math.PI * x),
      periodic,
      periodic,
    );
    expect(gridError(sol, exact)).toBeLessThan(1e-2);
  });

  it('rejects a periodic condition on one end only', () => {
    expect(() =>
      solveHeatEquationExplicit(domain, alpha, () => 0, periodic, { type: 'dirichlet', value: 0 }),
    ).toThrow(/periodic/);
    expect(() =>
      solveHeatEquationImplicit(domain, alpha, () => 0, { type: 'dirichlet', value: 0 }, periodic),
    ).toThrow(/periodic/);
    expect(() =>
      solveWaveEquation(
        domain,
        1,
        () => 0,
        () => 0,
        periodic,
        { type: 'neumann', value: 0 },
      ),
    ).toThrow(/periodic/);
  });
});

describe('anisotropic 2-D grids (me-core-24)', () => {
  // x^2 - y^2 is harmonic and the 5-point stencil is exact for quadratics, so the
  // converged discrete field must match it to the iteration tolerance.
  const harmonic = (x: number, y: number) => x * x - y * y;

  function maxError(sol: PDESolution, exact: (x: number, y: number) => number): number {
    let err = 0;
    sol.solution.forEach((row, j) => {
      row.forEach((v, i) => {
        err = Math.max(err, Math.abs(v - exact(sol.x[i]!, sol.y![j]!)));
      });
    });
    return err;
  }

  it('Jacobi Laplace on [0,2]x[0,1] with dx = 2 dy reproduces x^2 - y^2', () => {
    const sol = solveLaplaceEquation([0, 2], [0, 1], 11, 11, harmonic, 1e-12, 50000);
    expect(sol.converged).toBe(true);
    expect(sol.y).toHaveLength(11);
    expect(sol.y![10]).toBe(1);
    expect(maxError(sol, harmonic)).toBeLessThan(1e-8);
  });

  it('Gauss-Seidel Laplace on [0,2]x[0,1] reproduces x^2 - y^2', () => {
    const sol = solveLaplaceEquationGaussSeidel([0, 2], [0, 1], 11, 11, harmonic, 1e-12, 50000);
    expect(sol.converged).toBe(true);
    expect(maxError(sol, harmonic)).toBeLessThan(1e-8);
  });

  it('Poisson on [0,1]x[0,3] with f = 4 reproduces x^2 + y^2', () => {
    const exact = (x: number, y: number) => x * x + y * y;
    const sol = solvePoissonEquation([0, 1], [0, 3], 9, 13, () => 4, exact, 1e-12, 50000);
    expect(sol.converged).toBe(true);
    expect(sol.y).toHaveLength(13);
    expect(maxError(sol, exact)).toBeLessThan(1e-8);
  });
});

describe('boundary timing and stability reporting (me-core-25)', () => {
  it('explicit heat applies time-dependent Dirichlet values at t[n+1]', () => {
    // u = t + x^2 / 2 solves u_t = u_xx exactly, and FTCS is exact for it.
    const exact = (x: number, t: number) => t + (x * x) / 2;
    const sol = solveHeatEquationExplicit(
      { xRange: [0, 1], tRange: [0, 0.01], nx: 11, nt: 101 },
      1,
      (x) => exact(x, 0),
      { type: 'dirichlet', value: (_x, t = 0) => t },
      { type: 'dirichlet', value: (_x, t = 0) => t + 0.5 },
    );
    expect(gridError(sol, exact)).toBeLessThan(1e-12);
  });

  it('Crank-Nicolson applies time-dependent Dirichlet values at t[n+1]', () => {
    const exact = (x: number, t: number) => t + (x * x) / 2;
    const sol = solveHeatEquationImplicit(
      { xRange: [0, 1], tRange: [0, 0.1], nx: 11, nt: 11 },
      1,
      (x) => exact(x, 0),
      { type: 'dirichlet', value: (_x, t = 0) => t },
      { type: 'dirichlet', value: (_x, t = 0) => t + 0.5 },
    );
    expect(gridError(sol, exact)).toBeLessThan(1e-12);
  });

  it('wave sets both boundaries on the first step and at t[n+1]', () => {
    // u = x + t solves u_tt = u_xx; the scheme is exact for it.
    const exact = (x: number, t: number) => x + t;
    const sol = solveWaveEquation(
      { xRange: [0, 1], tRange: [0, 0.5], nx: 11, nt: 51 },
      1,
      (x) => x,
      () => 1,
      { type: 'dirichlet', value: (_x, t = 0) => t },
      { type: 'dirichlet', value: (_x, t = 0) => 1 + t },
    );
    expect(sol.solution[1]![0]).toBeCloseTo(0.01, 12);
    expect(sol.solution[1]![10]).toBeCloseTo(1.01, 12);
    expect(gridError(sol, exact)).toBeLessThan(1e-12);
  });

  it('reports converged: false without console output when r > 0.5', () => {
    const warn = vi.spyOn(console, 'warn');
    const sol = solveHeatEquationExplicit(
      { xRange: [0, 1], tRange: [0, 1], nx: 21, nt: 11 },
      1,
      (x) => Math.sin(Math.PI * x),
      { type: 'dirichlet', value: 0 },
      { type: 'dirichlet', value: 0 },
    );
    expect(sol.converged).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reports converged: false without console output when the CFL number exceeds 1', () => {
    const warn = vi.spyOn(console, 'warn');
    const sol = solveWaveEquation(
      { xRange: [0, 1], tRange: [0, 1], nx: 51, nt: 11 },
      1,
      (x) => Math.sin(Math.PI * x),
      () => 0,
      { type: 'dirichlet', value: 0 },
      { type: 'dirichlet', value: 0 },
    );
    expect(sol.converged).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('exportSolutionToString steady-state row labels', () => {
  it('labels each row with its y coordinate', () => {
    const sol = solveLaplaceEquation([0, 1], [2, 3], 3, 5, () => 0, 1e-6, 100);
    const lines = exportSolutionToString(sol).split('\n');

    expect(lines[0]).toBe('y\\x,0,0.5,1');
    expect(lines.slice(1).map((line) => Number(line.split(',')[0]))).toEqual([...(sol.y ?? [])]);
    expect(sol.y).toEqual([2, 2.25, 2.5, 2.75, 3]);
  });

  it('falls back to the row index when the solution has no y grid', () => {
    const lines = exportSolutionToString({
      solution: [
        [1, 2],
        [3, 4],
      ],
      x: [0, 1],
      converged: true,
    }).split('\n');

    expect(lines).toEqual(['y\\x,0,1', '0,1,2', '1,3,4']);
  });
});
