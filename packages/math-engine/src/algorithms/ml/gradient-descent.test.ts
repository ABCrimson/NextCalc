import { describe, expect, it } from 'vitest';
import {
  batchGradientDescent,
  type LossFunction,
  nesterovAcceleratedGradient,
  stochasticGradientDescent,
} from './gradient-descent';

// f(p) = (p - 3)^2, minimum at p = 3
const shiftedSquare: LossFunction = (params) => {
  const p = params[0]!;
  return { loss: (p - 3) ** 2, gradient: [2 * (p - 3)] };
};

const nanLoss: LossFunction = () => ({ loss: Number.NaN, gradient: [Number.NaN] });

describe('batchGradientDescent', () => {
  it('reports the loss of the returned parameters when the iteration cap is reached', () => {
    // p_{k+1} = p_k - 0.1 * 2 (p_k - 3) gives p_k = 3 - 3 * 0.8^k from p_0 = 0,
    // so after 5 updates the loss is (3 * 0.8^5)^2 in closed form.
    const result = batchGradientDescent(shiftedSquare, [0], {
      learningRate: 0.1,
      maxIterations: 5,
      tolerance: 0,
    });

    expect(result.iterations).toBe(5);
    expect(result.converged).toBe(false);
    expect(result.diverged).toBe(false);
    expect(result.parameters[0]).toBeCloseTo(3 - 3 * 0.8 ** 5, 12);
    expect(result.loss).toBeCloseTo((3 * 0.8 ** 5) ** 2, 12);
  });

  it('flags a NaN loss as diverged instead of reporting 0', () => {
    const result = batchGradientDescent(nanLoss, [1]);

    expect(result.diverged).toBe(true);
    expect(result.converged).toBe(false);
    expect(result.loss).toBeNaN();
    expect(result.iterations).toBe(1);
  });

  it('stops when a too-large learning rate makes the loss overflow', () => {
    // p_{k+1} = p_k - 1.5 * 2 p_k = -2 p_k doubles |p| each step until p^2 overflows.
    const square: LossFunction = (params) => ({
      loss: params[0]! ** 2,
      gradient: [2 * params[0]!],
    });
    const result = batchGradientDescent(square, [1], { learningRate: 1.5, maxIterations: 5000 });

    expect(result.diverged).toBe(true);
    expect(Number.isFinite(result.loss)).toBe(false);
    expect(result.iterations).toBeLessThan(5000);
  });

  it('flags a non-finite loss at the returned parameters when the iteration cap is reached', () => {
    // p_{k+1} = p_k - 1.5 * 2 p_k = -2 p_k, so p_512 = 2^512 and p_512^2 = 2^1024 overflows to
    // Infinity, while every in-loop loss up to p_511^2 = 2^1022 stays finite.
    const square: LossFunction = (params) => ({
      loss: params[0]! ** 2,
      gradient: [2 * params[0]!],
    });
    const result = batchGradientDescent(square, [1], {
      learningRate: 1.5,
      maxIterations: 512,
      tolerance: 0,
    });

    expect(result.diverged).toBe(true);
    expect(result.loss).toBe(Number.POSITIVE_INFINITY);
    expect(result.iterations).toBe(512);
  });

  it('reports the loss at the initial parameters when no iteration runs', () => {
    const result = batchGradientDescent(shiftedSquare, [0], { maxIterations: 0 });

    expect(result.iterations).toBe(0);
    expect(result.history).toEqual([]);
    expect(result.loss).toBeCloseTo(9, 12);
  });
});

describe('nesterovAcceleratedGradient', () => {
  it('flags a NaN loss as diverged', () => {
    const result = nesterovAcceleratedGradient(nanLoss, [1]);

    expect(result.diverged).toBe(true);
    expect(result.loss).toBeNaN();
  });

  it('reports the loss at the returned parameters, not at the look-ahead point', () => {
    const result = nesterovAcceleratedGradient(shiftedSquare, [0], {
      learningRate: 0.05,
      maxIterations: 7,
      tolerance: 0,
    });

    expect(result.diverged).toBe(false);
    expect(result.loss).toBeCloseTo(shiftedSquare(result.parameters).loss, 12);
  });
});

describe('stochasticGradientDescent', () => {
  // Constant gradient 1, loss = p: never converges, p_k = -0.01 k with learning rate 0.01.
  const linear = (params: ReadonlyArray<number>) => ({ loss: params[0]!, gradient: [1] });

  it('counts every iteration and records every loss', () => {
    const result = stochasticGradientDescent(linear, [0], 4, {
      learningRate: 0.01,
      maxIterations: 50,
    });

    expect(result.iterations).toBe(50);
    expect(result.history).toHaveLength(50);
    expect(result.converged).toBe(false);
    // The last evaluated sample loss is p_49 = -0.49, not the stale sample at iteration 40.
    expect(result.loss).toBeCloseTo(-0.49, 12);
  });

  it('flags a NaN loss as diverged', () => {
    const result = stochasticGradientDescent(() => ({ loss: Number.NaN, gradient: [0] }), [0], 4);

    expect(result.diverged).toBe(true);
    expect(result.loss).toBeNaN();
    expect(result.iterations).toBe(1);
  });
});
