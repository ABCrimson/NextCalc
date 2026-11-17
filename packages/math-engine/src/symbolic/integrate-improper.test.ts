/**
 * Improper integrals: reference values are closed forms, so every assertion checks the
 * integrator against an independent result rather than against its own earlier output.
 */

import { describe, expect, it } from 'vitest';
import { integrateAuto, integrateImproper } from './integrate-improper';

/** erf(1) to double precision (Abramowitz & Stegun table 7.1). */
const ERF_1 = 0.8427007929497149;
/** Si(1), the sine integral at 1 (Abramowitz & Stegun table 5.1). */
const SI_1 = 0.946083070367183;

describe('integrateImproper: infinite upper bound (me-symbolic-08)', () => {
  it('integrates exp(-x^2) from a negative lower bound to infinity', () => {
    // ∫_{-1}^{∞} e^{-x²} dx = (√π/2)(1 + erf 1)
    const result = integrateImproper('exp(-x^2)', 'x', -1, Infinity);
    expect(result.value).toBeCloseTo((Math.sqrt(Math.PI) / 2) * (1 + ERF_1), 7);
    expect(result.converged).toBe(true);
  });

  it('integrates 1/(1+x^2) from -2 to infinity', () => {
    // ∫_{-2}^{∞} dx/(1+x²) = π/2 + arctan 2
    const result = integrateImproper('1/(1+x^2)', 'x', -2, Infinity);
    expect(result.value).toBeCloseTo(Math.PI / 2 + Math.atan(2), 7);
  });

  it('integrates from a lower bound in (0, 1) and from 0', () => {
    expect(integrateImproper('1/x^2', 'x', 0.5, Infinity).value).toBeCloseTo(2, 7);
    // ∫_0^∞ e^{-x} dx = 1
    expect(integrateImproper('exp(-x)', 'x', 0, Infinity).value).toBeCloseTo(1, 7);
  });

  it('agrees between the substitution and truncation strategies', () => {
    const sub = integrateImproper('exp(-x^2)', 'x', -1, Infinity, {
      infiniteStrategy: 'substitution',
    });
    const trunc = integrateImproper('exp(-x^2)', 'x', -1, Infinity, {
      infiniteStrategy: 'truncation',
    });
    expect(trunc.value).toBeCloseTo(sub.value, 6);
  });
});

describe('integrateImproper: divergence and sampling (me-symbolic-22)', () => {
  it('flags a divergent infinite integral instead of returning a finite value', () => {
    for (const infiniteStrategy of ['substitution', 'truncation'] as const) {
      const result = integrateImproper('1/x', 'x', 1, Infinity, { infiniteStrategy });
      expect(result.value).toBe(Infinity);
      expect(result.converged).toBe(false);
      expect(result.warnings.join(' ')).toMatch(/diverges/);
    }
  });

  it('reports an oscillating divergent integral as unsettled, not as a value', () => {
    for (const infiniteStrategy of ['substitution', 'truncation'] as const) {
      const result = integrateImproper('sin(x)', 'x', 0, Infinity, { infiniteStrategy });
      expect(result.value).toBeNaN();
      expect(result.converged).toBe(false);
      expect(result.warnings.join(' ')).toMatch(/does not settle/);
    }
  });

  it('samples the negative side for a -infinity bound', () => {
    // ∫_{-∞}^0 e^{x/10} dx = 10; f grows on the positive side, decays on the negative one
    const result = integrateImproper('exp(x/10)', 'x', -Infinity, 0, {
      infiniteStrategy: 'truncation',
    });
    expect(result.value).toBeCloseTo(10, 6);
    expect(result.converged).toBe(true);

    // ∫_{-∞}^0 e^{-x} dx diverges, although e^{-x} decays for positive x
    const divergent = integrateImproper('exp(-x)', 'x', -Infinity, 0, {
      infiniteStrategy: 'truncation',
    });
    expect(divergent.value).toBe(Infinity);
    expect(divergent.converged).toBe(false);
  });

  it('integrates to -infinity with the substitution strategy', () => {
    // ∫_{-∞}^{-1} dx/x² = 1 and ∫_{-∞}^{1} e^x dx = e
    expect(integrateImproper('1/x^2', 'x', -Infinity, -1).value).toBeCloseTo(1, 7);
    expect(integrateImproper('exp(x)', 'x', -Infinity, 1).value).toBeCloseTo(Math.E, 7);
    const divergent = integrateImproper('1/x', 'x', -Infinity, -1);
    expect(divergent.value).toBe(-Infinity);
    expect(divergent.converged).toBe(false);
  });

  it('flags non-integrable endpoint singularities', () => {
    for (const expr of ['1/x', '1/x^2']) {
      const result = integrateAuto(expr, 'x', 0, 1);
      expect(result.value).toBe(Infinity);
      expect(result.converged).toBe(false);
      expect(result.warnings.join(' ')).toMatch(/diverges/);
    }
  });

  it('integrates integrable endpoint singularities accurately', () => {
    expect(integrateAuto('1/sqrt(x)', 'x', 0, 1).value).toBeCloseTo(2, 6);
    expect(integrateAuto('log(x)', 'x', 0, 1).value).toBeCloseTo(-1, 6);
    // ∫_0^1 x^{-0.9} dx = 10: a slowly converging tail that needs extrapolation
    const slow = integrateAuto('x^(-0.9)', 'x', 0, 1);
    expect(slow.value).toBeCloseTo(10, 2);
    expect(slow.converged).toBe(true);
  });

  it('accepts a geometric tail whose ratio lies between 0.9 and 0.99', () => {
    // ∫_0^1 x^{-0.98} dx = 1/0.02 = 50; strip ratio 100^{-0.02} ≈ 0.912
    const endpoint = integrateAuto('x^(-0.98)', 'x', 0, 1);
    expect(endpoint.value).toBeCloseTo(50, 6);
    expect(endpoint.converged).toBe(true);

    // ∫_1^∞ x^{-1.02} dx = 1/0.02 = 50
    for (const infiniteStrategy of ['substitution', 'truncation'] as const) {
      const result = integrateImproper('1/x^1.02', 'x', 1, Infinity, { infiniteStrategy });
      expect(result.value).toBeCloseTo(50, 6);
      expect(result.converged).toBe(true);
    }
  });

  it('does not call a logarithmically slow tail convergent', () => {
    // ∫_2^∞ dx/(x ln x) diverges; ∫_2^∞ dx/(x ln² x) = 1/ln 2 converges too slowly to settle
    for (const expr of ['1/(x*log(x))', '1/(x*log(x)^2)']) {
      for (const infiniteStrategy of ['substitution', 'truncation'] as const) {
        const result = integrateImproper(expr, 'x', 2, Infinity, { infiniteStrategy });
        expect(result.converged).toBe(false);
        expect(Number.isFinite(result.value)).toBe(false);
      }
    }
  });

  it('integrates a removable endpoint singularity', () => {
    // ∫_0^1 sin(x)/x dx = Si(1)
    expect(integrateAuto('sin(x)/x', 'x', 0, 1).value).toBeCloseTo(SI_1, 8);
  });

  it('finds an interior singularity that is not on a fixed sample point', () => {
    // ∫_0^1 |x - 0.3|^{-1/2} dx = 2(√0.3 + √0.7)
    const result = integrateAuto('1/sqrt(abs(x - 0.3))', 'x', 0, 1);
    expect(result.value).toBeCloseTo(2 * (Math.sqrt(0.3) + Math.sqrt(0.7)), 5);
    expect(result.converged).toBe(true);
  });

  it('labels a principal value explicitly instead of returning it silently', () => {
    // ∫_{-1}^{2} dx/x diverges; its Cauchy principal value is ln 2
    const result = integrateAuto('1/x', 'x', -1, 2);
    expect(result.converged).toBe(false);
    expect(result.warnings.join(' ')).toMatch(/principal value/);
    expect(result.value).toBeCloseTo(Math.LN2, 6);
  });

  it('flags an interior singularity that has no principal value', () => {
    const result = integrateAuto('1/x^2', 'x', -1, 1);
    expect(result.value).toBe(Infinity);
    expect(result.converged).toBe(false);
  });

  it('handles integrable singularities at both endpoints', () => {
    // ∫_0^1 dx/√(x(1-x)) = π
    const result = integrateAuto('1/sqrt(x*(1-x))', 'x', 0, 1);
    expect(result.value).toBeCloseTo(Math.PI, 5);
    expect(result.converged).toBe(true);
  });
});
