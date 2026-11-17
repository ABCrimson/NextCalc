/**
 * Vector calculus accuracy tests: scaled finite-difference steps, robust
 * conservativeness checks, second-order line integrals and custom variable names.
 */

import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser';
import {
  curl,
  divergence,
  gradient,
  isConservativeField,
  laplacian,
  lineIntegral,
} from './vector-calculus';

describe('finite-difference step and conservativeness (me-core-27)', () => {
  it('gradient of x^3 at x = 1e6 is 3e12 to 8 significant digits', () => {
    const grad = gradient(parse('x^3'), { x: 1e6, y: 0, z: 0 });
    expect(Math.abs(grad.x - 3e12) / 3e12).toBeLessThan(1e-8);
  });

  it('gradient of exp(x) at x = 1 matches e to 1e-9 relative', () => {
    const grad = gradient(parse('exp(x)'), { x: 1, y: 0, z: 0 });
    expect(Math.abs(grad.x - Math.E) / Math.E).toBeLessThan(1e-9);
  });

  it('a large-magnitude gradient field is reported conservative', () => {
    // F = grad(1000 x y z) has zero curl; |F| reaches 4000 on the default grid.
    const field = [parse('1000*y*z'), parse('1000*x*z'), parse('1000*x*y')] as const;
    expect(isConservativeField(field)).toBe(true);
  });

  it('a large-magnitude rotation field is still reported non-conservative', () => {
    const field = [parse('-1000*y'), parse('1000*x'), parse('0')] as const;
    expect(isConservativeField(field)).toBe(false);
  });

  it('a large constant offset neither hides curl nor fakes it', () => {
    // (1e7, x, 0) has curl (0, 0, 1) everywhere.
    expect(isConservativeField([parse('10000000'), parse('x'), parse('0')])).toBe(false);
    // (1e12 + y, x, 0) = grad(1e12 x + x y) is curl-free.
    expect(isConservativeField([parse('1e12 + y'), parse('x'), parse('0')])).toBe(true);
  });

  it('skips grid points where the field cannot be evaluated instead of throwing', () => {
    // The vortex field is singular on the z-axis, which the default grid samples.
    const vortex = [parse('-y/(x^2+y^2)'), parse('x/(x^2+y^2)'), parse('0')] as const;
    expect(() => isConservativeField(vortex)).not.toThrow();
    // Curl-free away from the axis (the domain is not simply connected, see the doc).
    expect(isConservativeField(vortex)).toBe(true);
    // A rotation field with the same singular points is still caught.
    const singularRotation = [parse('-y + 0/(x^2+y^2)'), parse('x'), parse('0')] as const;
    expect(isConservativeField(singularRotation)).toBe(false);
  });

  it('throws when no test point can be evaluated', () => {
    const field = [parse('1/(x-x)'), parse('0'), parse('0')] as const;
    expect(() => isConservativeField(field)).toThrow(/no test point/);
  });
});

describe('lineIntegral order of accuracy (me-core-28)', () => {
  it('integrates F = (x, 0, 0) along x = t over [0, 1] to 1/2 exactly', () => {
    // A left-endpoint rule gives (N - 1) / (2N) = 0.4995 with N = 1000.
    const result = lineIntegral(
      [parse('x'), parse('0'), parse('0')],
      [parse('t'), parse('0'), parse('0')],
      {
        tRange: [0, 1],
      },
    );
    expect(Math.abs(result - 0.5)).toBeLessThan(1e-12);
  });

  it('is second order: F = (x^2, 0, 0) along x = t is within 1e-6 of 1/3 at N = 1000', () => {
    const result = lineIntegral(
      [parse('x^2'), parse('0'), parse('0')],
      [parse('t'), parse('0'), parse('0')],
      { tRange: [0, 1] },
    );
    expect(Math.abs(result - 1 / 3)).toBeLessThan(1e-6);
  });

  it('work of F = (y, -x, 0) around the unit circle is -2 pi', () => {
    const result = lineIntegral(
      [parse('y'), parse('-x'), parse('0')],
      [parse('cos(t)'), parse('sin(t)'), parse('0')],
      { tRange: [0, 2 * Math.PI] },
    );
    // Midpoint-chord rule: -2N sin(pi/N), within (2 pi) (pi/N)^2 / 6 ≈ 1.03e-5 of -2 pi.
    expect(Math.abs(result + 2 * Math.PI)).toBeLessThan(1.1e-5);
  });
});

describe('custom variable names and validation (me-core-29)', () => {
  const variables = ['u', 'v', 'w'] as const;
  const point = { x: 1, y: 2, z: 3 };

  it('gradient binds point.x/y/z to the configured variable names', () => {
    const grad = gradient(parse('u^2 + v*w'), point, { variables });
    expect(grad.x).toBeCloseTo(2, 6);
    expect(grad.y).toBeCloseTo(3, 6);
    expect(grad.z).toBeCloseTo(2, 6);
  });

  it('laplacian honours config.variables', () => {
    expect(laplacian(parse('u^2 + v^2 + w^2'), point, { variables })).toBeCloseTo(6, 4);
  });

  it('divergence and curl honour config.variables', () => {
    const field = [parse('u'), parse('2*v'), parse('-v')] as const;
    expect(divergence(field, point, { variables })).toBeCloseTo(3, 6);
    const c = curl(field, point, { variables });
    // curl = (dR/dv - dQ/dw, dP/dw - dR/du, dQ/du - dP/dv) = (-1, 0, 0)
    expect(c.x).toBeCloseTo(-1, 6);
    expect(c.y).toBeCloseTo(0, 6);
    expect(c.z).toBeCloseTo(0, 6);
  });

  it('divergence, curl and laplacian reject a variable list that is not length 3', () => {
    const field = [parse('x'), parse('y'), parse('z')] as const;
    const two = { variables: ['x', 'y'] };
    expect(() => divergence(field, point, two)).toThrow(/exactly 3 variables/);
    expect(() => curl(field, point, two)).toThrow(/exactly 3 variables/);
    expect(() => laplacian(parse('x'), point, two)).toThrow(/exactly 3 variables/);
  });
});
