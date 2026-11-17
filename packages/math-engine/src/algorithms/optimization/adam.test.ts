import { describe, expect, expectTypeOf, it } from 'vitest';
import type { LossFunction as GradientDescentLossFunction } from '../ml/gradient-descent';
import { adam, adamW, type LossFunction, radam } from './adam';

// f(p) = (p - 3)^2, minimum at p = 3
const shiftedSquare: LossFunction = (params) => {
  const p = params[0]!;
  return { loss: (p - 3) ** 2, gradient: [2 * (p - 3)] };
};

const nanLoss: LossFunction = () => ({ loss: Number.NaN, gradient: [Number.NaN] });

// Finite loss with an infinite gradient: the update would turn the parameters into NaN.
const infiniteGradient: LossFunction = () => ({ loss: 1, gradient: [Number.POSITIVE_INFINITY] });

describe.each([
  ['adam', adam],
  ['adamW', adamW],
  ['radam', radam],
] as const)('%s', (_name, optimizer) => {
  it('flags a NaN loss as diverged instead of reporting 0', () => {
    const result = optimizer(nanLoss, [1]);

    expect(result.diverged).toBe(true);
    expect(result.converged).toBe(false);
    expect(result.loss).toBeNaN();
    expect(result.iterations).toBe(1);
  });

  it('stops on a non-finite gradient before the parameters become NaN', () => {
    const result = optimizer(infiniteGradient, [1]);

    expect(result.diverged).toBe(true);
    expect(result.iterations).toBe(1);
    expect(result.parameters).toEqual([1]);
  });

  it('reports the loss of the returned parameters when the iteration cap is reached', () => {
    const result = optimizer(shiftedSquare, [0], {
      learningRate: 0.1,
      maxIterations: 5,
      tolerance: 0,
    });

    expect(result.iterations).toBe(5);
    expect(result.converged).toBe(false);
    expect(result.diverged).toBe(false);
    expect(result.loss).toBeCloseTo(shiftedSquare(result.parameters).loss, 12);
  });
});

describe('adam', () => {
  it('converges to the minimum of a convex quadratic', () => {
    const result = adam(shiftedSquare, [0], { learningRate: 0.1, maxIterations: 5000 });

    expect(result.diverged).toBe(false);
    expect(result.parameters[0]).toBeCloseTo(3, 3);
    expect(result.loss).toBeLessThan(1e-6);
  });
});

describe('adam at the iteration cap', () => {
  it('flags a non-finite loss at the returned parameters as diverged', () => {
    // Every in-loop loss is evaluated at p <= 5 and is finite; the sixth step moves p past 5.
    const nanPastFive: LossFunction = (params) => {
      const p = params[0]!;
      return { loss: p > 5 ? Number.NaN : (p - 10) ** 2, gradient: [2 * (p - 10)] };
    };
    const result = adam(nanPastFive, [0], { learningRate: 1, maxIterations: 6, tolerance: 0 });

    expect(result.diverged).toBe(true);
    expect(result.loss).toBeNaN();
  });
});

describe('LossFunction', () => {
  it('is the gradient-descent declaration, re-exported', () => {
    expectTypeOf<LossFunction>().toEqualTypeOf<GradientDescentLossFunction>();
  });
});
