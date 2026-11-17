import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser';
import {
  integrateDouble,
  integrateDoubleTransformed,
  integrateOverDisk,
  integrateOverSphere,
  integrateTriple,
} from './integrate-multi';

const polar = { u: 'r*cos(theta)', v: 'r*sin(theta)', jacobian: 'r' };
const rBounds = { min: 0, max: 1 };
const thetaBounds = { min: 0, max: 2 * Math.PI };

describe('integrateDoubleTransformed', () => {
  it('area of the unit disk in polar coordinates is pi', () => {
    const result = integrateDoubleTransformed(
      '1',
      { x: 'x', y: 'y' },
      { s: 'r', t: 'theta' },
      rBounds,
      thetaBounds,
      polar,
    );
    expect(result.value).toBeCloseTo(Math.PI, 8);
    expect(result.converged).toBe(true);
  });

  it('substitutes x and y: integral of x^2 + y^2 over the unit disk is pi/2', () => {
    const result = integrateDoubleTransformed(
      'x^2 + y^2',
      { x: 'x', y: 'y' },
      { s: 'r', t: 'theta' },
      rBounds,
      thetaBounds,
      polar,
    );
    // ∫₀^{2π} ∫₀¹ r² · r dr dθ = 2π · 1/4
    expect(result.value).toBeCloseTo(Math.PI / 2, 8);
  });

  it('integral of x^2 over the unit disk is pi/4 (x actually becomes r cos(theta))', () => {
    const result = integrateDoubleTransformed(
      'x^2',
      { x: 'x', y: 'y' },
      { s: 'r', t: 'theta' },
      rBounds,
      thetaBounds,
      polar,
    );
    // ∫₀^{2π} cos²θ dθ · ∫₀¹ r³ dr = π · 1/4
    expect(result.value).toBeCloseTo(Math.PI / 4, 8);
  });

  it('accepts function-valued u, v and Jacobian', () => {
    const result = integrateDoubleTransformed(
      'x^2 + y^2',
      { x: 'x', y: 'y' },
      { s: 'r', t: 'theta' },
      rBounds,
      thetaBounds,
      {
        u: (r, theta) => r * Math.cos(theta),
        v: (r, theta) => r * Math.sin(theta),
        jacobian: (r) => r,
      },
    );
    expect(result.value).toBeCloseTo(Math.PI / 2, 8);
  });

  it('takes the absolute value of the Jacobian determinant', () => {
    // Swapping the roles of s and t flips the sign of J; the area element is |J| ds dt
    const result = integrateDoubleTransformed(
      '1',
      { x: 'x', y: 'y' },
      { s: 'r', t: 'theta' },
      rBounds,
      thetaBounds,
      { ...polar, jacobian: '-r' },
    );
    expect(result.value).toBeCloseTo(Math.PI, 8);
  });

  it('honours custom original variable names', () => {
    // Linear map p = 2s, q = 3t has J = 6; ∫₀¹∫₀¹ p·q · 6 ds dt = 6 · 2 · 3 · 1/4 = 9
    const result = integrateDoubleTransformed(
      'p*q',
      { x: 'p', y: 'q' },
      { s: 's', t: 't' },
      { min: 0, max: 1 },
      { min: 0, max: 1 },
      { u: '2*s', v: '3*t', jacobian: '6' },
    );
    expect(result.value).toBeCloseTo(9, 10);
  });
});

describe('iterated integration accuracy and diagnostics', () => {
  it('an odd subdivision count still gives the right answer', () => {
    // ∫₀¹ ∫₀¹ x² dy dx = 1/3
    const result = integrateDouble(parse('x^2'), 'x', 0, 1, 'y', 0, 1, { subdivisions: 3 });
    expect(result.value).toBeCloseTo(1 / 3, 10);
  });

  it('triple integral with an odd subdivision count and variable bounds', () => {
    // ∫₀¹ ∫₀^x ∫₀^y 1 dz dy dx = 1/6 (volume of the simplex 0 ≤ z ≤ y ≤ x ≤ 1)
    const result = integrateTriple(
      parse('1'),
      'x',
      0,
      1,
      'y',
      0,
      (v) => v['x'] ?? 0,
      'z',
      0,
      (v) => v['y'] ?? 0,
      { subdivisions: 5 },
    );
    expect(result.value).toBeCloseTo(1 / 6, 10);
  });

  it('reports a real error estimate within tolerance for an exact case', () => {
    const tolerance = 1e-6;
    const result = integrateDouble(parse('x*y'), 'x', 0, 1, 'y', 0, 1, { tolerance });
    expect(result.value).toBeCloseTo(1 / 4, 12);
    expect(result.converged).toBe(true);
    expect(result.error).toBeLessThanOrEqual(tolerance);
  });

  it('reports converged: false when the refinement budget is exhausted', () => {
    const result = integrateDouble(parse('sin(200*x)*y'), 'x', 0, 1, 'y', 0, 1, {
      tolerance: 1e-12,
      maxIterations: 4,
      subdivisions: 1,
    });
    expect(result.converged).toBe(false);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('converges on an oscillatory integrand with enough budget', () => {
    // ∫₀¹ sin(20x) dx · ∫₀¹ y dy = (1 - cos 20)/20 · 1/2
    const exact = ((1 - Math.cos(20)) / 20) * 0.5;
    const result = integrateDouble(parse('sin(20*x)*y'), 'x', 0, 1, 'y', 0, 1, {
      tolerance: 1e-9,
    });
    expect(result.converged).toBe(true);
    expect(Math.abs(result.value - exact)).toBeLessThan(1e-8);
  });

  it('disk and sphere iterated integrals match closed forms', () => {
    const disk = integrateOverDisk(parse('x^2 + y^2'), 'x', 'y', 2, { subdivisions: 3 });
    // ∫∫_{r≤2} r² dA = 2π · 2⁴/4 = 8π
    expect(disk.value).toBeCloseTo(8 * Math.PI, 8);
    expect(disk.converged).toBe(true);

    const sphere = integrateOverSphere(parse('x^2 + y^2 + z^2'), 'x', 'y', 'z', 1, {
      tolerance: 1e-8,
    });
    // ∫∫∫_{r≤1} r² dV = 4π/5
    expect(sphere.value).toBeCloseTo((4 * Math.PI) / 5, 6);
    expect(sphere.converged).toBe(true);
  });
});

describe('Monte Carlo integration', () => {
  it('does not repeat its sample sequence (no short-period generator)', () => {
    // A generator with period 233280 repeats every 116640 two-dimensional points, so
    // doubling the sample count would return exactly the same estimate.
    const config = { strategy: 'monte-carlo' as const };
    const a = integrateDouble(parse('x'), 'x', 0, 1, 'y', 0, 1, { ...config, samples: 116640 });
    const b = integrateDouble(parse('x'), 'x', 0, 1, 'y', 0, 1, { ...config, samples: 233280 });
    expect(b.value).not.toBe(a.value);
  });

  it('is reproducible for a seed and varies across seeds', () => {
    const run = (seed: string) =>
      integrateTriple(parse('x*y*z'), 'x', 0, 1, 'y', 0, 1, 'z', 0, 1, {
        strategy: 'monte-carlo',
        samples: 20000,
        seed,
      });
    expect(run('a').value).toBe(run('a').value);
    expect(run('a').value).not.toBe(run('b').value);
  });

  it('estimates fall within five reported standard errors of the exact value', () => {
    for (const seed of ['s1', 's2', 's3', 's4']) {
      const result = integrateDouble(parse('x*y'), 'x', 0, 1, 'y', 0, 1, {
        strategy: 'monte-carlo',
        samples: 50000,
        seed,
      });
      expect(Math.abs(result.value - 0.25)).toBeLessThan(5 * result.error);
    }
  });

  it('sphere Monte Carlo counts every sample it evaluates', () => {
    const result = integrateOverSphere(parse('1'), 'x', 'y', 'z', 1, {
      strategy: 'monte-carlo',
      samples: 20000,
    });
    expect(result.evaluations).toBe(20000);
    expect(result.value).toBeCloseTo((4 * Math.PI) / 3, 10);
  });

  it('sphere Monte Carlo rejects an integrand with no real value on part of the ball', () => {
    // log(x) is not real for x < 0; silently scoring those samples as 0 (or skipping
    // them while dividing by the full count) returns a meaningless number.
    expect(() =>
      integrateOverSphere(parse('log(x)'), 'x', 'y', 'z', 1, {
        strategy: 'monte-carlo',
        samples: 2000,
      }),
    ).toThrow(/real/);
  });
});
