/**
 * Lion Optimizer
 *
 * EvoLved Sign Momentum (Lion) was found by symbolic program search. It keeps a single momentum
 * buffer and moves every parameter by the same magnitude, the sign of an interpolation between
 * the momentum and the current gradient, with decoupled weight decay:
 *
 *   c = β₁·m + (1-β₁)·g
 *   θ = θ - α·(sign(c) + λ·θ)
 *   m = β₂·m + (1-β₂)·g
 *
 * Because the update has unit magnitude per coordinate, Lion typically wants a learning rate
 * 3-10x smaller than AdamW and a weight decay 3-10x larger.
 *
 * Reference: Chen et al., "Symbolic Discovery of Optimization Algorithms" (2023),
 * https://arxiv.org/abs/2302.06675
 */

import type { LossFunction } from '../ml/gradient-descent';

/**
 * Lion optimizer options
 */
export interface LionOptions {
  /** Learning rate α (default: 1e-4) */
  readonly learningRate?: number;
  /** Interpolation factor between momentum and gradient for the update sign (default: 0.9) */
  readonly beta1?: number;
  /** Decay rate of the momentum buffer (default: 0.99) */
  readonly beta2?: number;
  /** Decoupled weight decay λ (default: 0) */
  readonly weightDecay?: number;
  /** Maximum iterations (default: 1000) */
  readonly maxIterations?: number;
  /** Stop once the Euclidean norm of the parameter step falls below this (default: 1e-6) */
  readonly tolerance?: number;
}

/**
 * Lion optimizer result
 */
export interface LionResult {
  /** Final parameters */
  readonly parameters: ReadonlyArray<number>;
  /** Loss at the returned parameters; non-finite when the run diverged */
  readonly loss: number;
  /** Number of iterations (loss evaluations inside the loop) */
  readonly iterations: number;
  /** Loss evaluated at every iteration, in order */
  readonly history: ReadonlyArray<number>;
  /** Whether the parameter step norm fell below the tolerance */
  readonly converged: boolean;
  /** Whether a non-finite loss or gradient stopped the run or appeared at the returned parameters */
  readonly diverged: boolean;
}

/**
 * Lion optimizer
 *
 * Time Complexity: O(iterations × d) where d is the parameter dimension
 * Space Complexity: O(d) for the momentum buffer
 *
 * @param lossFunction - Function that computes loss and gradient
 * @param initialParams - Starting parameters
 * @param options - Optimizer options
 * @throws RangeError if the loss function returns a gradient of a different length than the parameters
 */
export function lion(
  lossFunction: LossFunction,
  initialParams: ReadonlyArray<number>,
  options: LionOptions = {},
): LionResult {
  const {
    learningRate = 1e-4,
    beta1 = 0.9,
    beta2 = 0.99,
    weightDecay = 0,
    maxIterations = 1000,
    tolerance = 1e-6,
  } = options;

  const params = [...initialParams];
  const m = new Float64Array(params.length);
  const step = new Float64Array(params.length);

  const history: number[] = [];
  let converged = false;
  let diverged = false;

  for (let t = 1; t <= maxIterations; t++) {
    const { loss, gradient } = lossFunction(params);
    history.push(loss);

    if (gradient.length !== params.length) {
      throw new RangeError(
        `lion: gradient has ${gradient.length} entries, parameters have ${params.length}`,
      );
    }
    if (!Number.isFinite(loss) || !gradient.every(Number.isFinite)) {
      diverged = true;
      break;
    }

    let stepNormSq = 0;
    for (const [i, theta] of params.entries()) {
      const c = beta1 * (m[i] ?? 0) + (1 - beta1) * (gradient[i] ?? 0);
      const delta = learningRate * (Math.sign(c) + weightDecay * theta);
      step[i] = delta;
      stepNormSq += delta * delta;
    }

    if (Math.sqrt(stepNormSq) < tolerance) {
      converged = true;
      break;
    }

    for (const [i, theta] of params.entries()) {
      params[i] = theta - (step[i] ?? 0);
      m[i] = beta2 * (m[i] ?? 0) + (1 - beta2) * (gradient[i] ?? 0);
    }
  }

  const loss = converged || diverged ? (history.at(-1) ?? Number.NaN) : lossFunction(params).loss;
  diverged ||= !Number.isFinite(loss);

  return {
    parameters: params,
    loss,
    iterations: history.length,
    history,
    converged,
    diverged,
  };
}
