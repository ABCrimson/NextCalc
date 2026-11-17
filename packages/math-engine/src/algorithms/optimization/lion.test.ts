/**
 * Lion optimizer: update rule (Chen et al. 2023), decoupled weight decay, stopping rules.
 */

import { describe, expect, it } from 'vitest';
import type { LossFunction } from '../ml/gradient-descent';
import { lion } from './lion';

/** f(θ) = Σ θᵢ², ∇f = 2θ */
const quadratic: LossFunction = (p) => ({
  loss: p.reduce((s, x) => s + x * x, 0),
  gradient: p.map((x) => 2 * x),
});

describe('lion', () => {
  it('matches the update formula on a quadratic for three steps', () => {
    // θ₀ = [1, -0.5], α = 0.1, λ = 0.1, β₁ = 0.9, β₂ = 0.99, m₀ = 0. Worked by hand:
    // t=1: g = [2, -1],         c = [0.2, -0.1],     θ = [0.89, -0.395],      m = [0.02, -0.01]
    // t=2: g = [1.78, -0.79],   c = [0.196, -0.088], θ = [0.7811, -0.29105],  m = [0.0376, -0.0178]
    // t=3: g = [1.5622, -0.5821], sign(c) = [1, -1], θ = [0.673289, -0.1881395]
    const result = lion(quadratic, [1, -0.5], {
      learningRate: 0.1,
      weightDecay: 0.1,
      maxIterations: 3,
    });
    expect(result.iterations).toBe(3);
    expect(result.parameters[0]).toBeCloseTo(0.673289, 12);
    expect(result.parameters[1]).toBeCloseTo(-0.1881395, 12);
    expect(result.history[0]).toBeCloseTo(1.25, 12);
    expect(result.history[1]).toBeCloseTo(0.89 ** 2 + 0.395 ** 2, 12);
    expect(result.history[2]).toBeCloseTo(0.7811 ** 2 + 0.29105 ** 2, 12);
    expect(result.loss).toBeCloseTo(0.673289 ** 2 + 0.1881395 ** 2, 12);
    expect(result.converged).toBe(false);
    expect(result.diverged).toBe(false);
  });

  it('takes the sign from the momentum interpolation before updating the momentum', () => {
    // θ₀ = 0.05, α = 0.1, β₁ = 0.99, β₂ = 0.5, λ = 0.
    // t=1: g = 0.1,  c = 0.001 > 0             → θ = -0.05; m = 0.05
    // t=2: g = -0.1, c = 0.0495 - 0.001 > 0    → θ = -0.15 (momentum overrides the gradient)
    //      (updating m first would give c = -0.02575 < 0 and θ = +0.05)
    //      m = 0.025 - 0.05 = -0.025
    // t=3: g = -0.3, c = -0.02475 - 0.003 < 0  → θ = -0.05
    const opts = { learningRate: 0.1, beta1: 0.99, beta2: 0.5 } as const;
    expect(lion(quadratic, [0.05], { ...opts, maxIterations: 2 }).parameters[0]).toBeCloseTo(
      -0.15,
      12,
    );
    expect(lion(quadratic, [0.05], { ...opts, maxIterations: 3 }).parameters[0]).toBeCloseTo(
      -0.05,
      12,
    );
  });

  it('applies decoupled weight decay even when the gradient is zero', () => {
    const flat: LossFunction = (p) => ({ loss: 0, gradient: p.map(() => 0) });
    // sign(c) = 0, so θ ← θ - α·λ·θ = θ·(1 - 0.05) each step
    const result = lion(flat, [2, -4], { learningRate: 0.1, weightDecay: 0.5, maxIterations: 3 });
    expect(result.parameters[0]).toBeCloseTo(2 * 0.95 ** 3, 12);
    expect(result.parameters[1]).toBeCloseTo(-4 * 0.95 ** 3, 12);
    expect(result.converged).toBe(false);
  });

  it('converges when the step vanishes (zero gradient, no decay)', () => {
    const flat: LossFunction = (p) => ({ loss: 1, gradient: p.map(() => 0) });
    const result = lion(flat, [3], { maxIterations: 50 });
    expect(result.converged).toBe(true);
    expect(result.iterations).toBe(1);
    expect(result.parameters).toEqual([3]);
    expect(result.loss).toBe(1);
  });

  it('defaults to β₁ = 0.9, β₂ = 0.99, α = 1e-4, λ = 0', () => {
    const explicit = lion(quadratic, [1, -2], {
      learningRate: 1e-4,
      beta1: 0.9,
      beta2: 0.99,
      weightDecay: 0,
      maxIterations: 20,
    });
    const defaults = lion(quadratic, [1, -2], { maxIterations: 20 });
    expect(defaults.parameters).toEqual(explicit.parameters);
  });

  it('stops and flags divergence on a non-finite loss', () => {
    const bad: LossFunction = (p) => ({ loss: Number.NaN, gradient: p.map(() => 1) });
    const result = lion(bad, [1], { maxIterations: 10 });
    expect(result.diverged).toBe(true);
    expect(result.iterations).toBe(1);
    expect(result.parameters).toEqual([1]);
  });

  it('rejects a gradient whose length differs from the parameters', () => {
    const short: LossFunction = () => ({ loss: 0, gradient: [1] });
    expect(() => lion(short, [1, 2])).toThrow(RangeError);
  });
});
