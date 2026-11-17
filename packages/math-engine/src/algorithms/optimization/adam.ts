/**
 * Adam Optimizer
 *
 * Adaptive Moment Estimation (Adam) is one of the most popular optimization
 * algorithms in deep learning. It combines the benefits of:
 * - Momentum (exponential moving average of gradients)
 * - RMSProp (exponential moving average of squared gradients)
 *
 * Published by Kingma & Ba in 2014, it's the default optimizer for many
 * deep learning frameworks.
 *
 * Reference: https://arxiv.org/abs/1412.6980
 */

import type { LossFunction } from '../ml/gradient-descent';

export type { LossFunction } from '../ml/gradient-descent';

/**
 * Adam optimizer result
 */
export interface AdamResult {
  /** Final parameters */
  readonly parameters: ReadonlyArray<number>;
  /** Loss at the returned parameters; non-finite when the run diverged */
  readonly loss: number;
  /** Number of iterations */
  readonly iterations: number;
  /** Loss evaluated at every iteration, in order */
  readonly history: ReadonlyArray<number>;
  /** Whether the gradient norm fell below the tolerance */
  readonly converged: boolean;
  /** Whether a non-finite loss or gradient stopped the run or appeared at the returned parameters */
  readonly diverged: boolean;
}

/**
 * Adam optimizer options
 */
export interface AdamOptions {
  /** Learning rate (default: 0.001) */
  readonly learningRate?: number;
  /** Exponential decay rate for first moment (default: 0.9) */
  readonly beta1?: number;
  /** Exponential decay rate for second moment (default: 0.999) */
  readonly beta2?: number;
  /** Small constant for numerical stability (default: 1e-8) */
  readonly epsilon?: number;
  /** Maximum iterations (default: 1000) */
  readonly maxIterations?: number;
  /** Convergence tolerance (default: 1e-6) */
  readonly tolerance?: number;
}

/**
 * Whether a loss evaluation is usable for an update step
 */
function isFiniteStep(loss: number, gradient: ReadonlyArray<number>): boolean {
  return Number.isFinite(loss) && gradient.every(Number.isFinite);
}

/**
 * Adam Optimizer Implementation
 *
 * Algorithm:
 * 1. Initialize first moment m = 0 and second moment v = 0
 * 2. For each iteration t:
 *    - Compute gradient g
 *    - Update biased first moment: m = β₁·m + (1-β₁)·g
 *    - Update biased second moment: v = β₂·v + (1-β₂)·g²
 *    - Compute bias-corrected moments: m̂ = m/(1-β₁ᵗ), v̂ = v/(1-β₂ᵗ)
 *    - Update parameters: θ = θ - α·m̂/(√v̂ + ε)
 *
 * Time Complexity: O(iterations × d) where d is parameter dimension
 * Space Complexity: O(d) for storing moments
 *
 * @param lossFunction - Function that computes loss and gradient
 * @param initialParams - Starting parameters
 * @param options - Optimizer options
 */
export function adam(
  lossFunction: LossFunction,
  initialParams: ReadonlyArray<number>,
  options: AdamOptions = {},
): AdamResult {
  const {
    learningRate = 0.001,
    beta1 = 0.9,
    beta2 = 0.999,
    epsilon = 1e-8,
    maxIterations = 1000,
    tolerance = 1e-6,
  } = options;

  const d = initialParams.length;
  const params = [...initialParams];

  // Initialize first and second moments
  const m = new Array(d).fill(0); // First moment (mean of gradients)
  const v = new Array(d).fill(0); // Second moment (uncentered variance)

  const history: number[] = [];
  let converged = false;
  let diverged = false;

  for (let t = 1; t <= maxIterations; t++) {
    // Compute loss and gradient
    const { loss, gradient } = lossFunction(params);
    history.push(loss);

    if (!isFiniteStep(loss, gradient)) {
      diverged = true;
      break;
    }

    // Check convergence
    const gradientNorm = Math.sqrt(gradient.reduce((sum, g) => sum + g * g, 0));
    if (gradientNorm < tolerance) {
      converged = true;
      break;
    }

    // Update biased first moment estimate
    for (let i = 0; i < d; i++) {
      m[i] = beta1 * m[i]! + (1 - beta1) * gradient[i]!;
    }

    // Update biased second raw moment estimate
    for (let i = 0; i < d; i++) {
      v[i] = beta2 * v[i]! + (1 - beta2) * gradient[i]! * gradient[i]!;
    }

    // Compute bias-corrected moments
    const mHat = m.map((mi) => mi / (1 - beta1 ** t));
    const vHat = v.map((vi) => vi / (1 - beta2 ** t));

    // Update parameters
    for (let i = 0; i < d; i++) {
      const param = params[i];
      const mHatVal = mHat[i];
      const vHatVal = vHat[i];
      if (param !== undefined && mHatVal !== undefined && vHatVal !== undefined) {
        params[i] = param - (learningRate * mHatVal) / (Math.sqrt(vHatVal) + epsilon);
      }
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

/**
 * AdamW Optimizer
 *
 * Adam with decoupled weight decay regularization.
 * Often performs better than standard Adam with L2 regularization.
 *
 * Reference: Loshchilov & Hutter (2017)
 */
export function adamW(
  lossFunction: LossFunction,
  initialParams: ReadonlyArray<number>,
  options: AdamOptions & { weightDecay?: number } = {},
): AdamResult {
  const {
    learningRate = 0.001,
    beta1 = 0.9,
    beta2 = 0.999,
    epsilon = 1e-8,
    maxIterations = 1000,
    tolerance = 1e-6,
    weightDecay = 0.01,
  } = options;

  const d = initialParams.length;
  const params = [...initialParams];

  const m = new Array(d).fill(0);
  const v = new Array(d).fill(0);

  const history: number[] = [];
  let converged = false;
  let diverged = false;

  for (let t = 1; t <= maxIterations; t++) {
    const { loss, gradient } = lossFunction(params);
    history.push(loss);

    if (!isFiniteStep(loss, gradient)) {
      diverged = true;
      break;
    }

    const gradientNorm = Math.sqrt(gradient.reduce((sum, g) => sum + g * g, 0));
    if (gradientNorm < tolerance) {
      converged = true;
      break;
    }

    // Update moments (same as Adam)
    for (let i = 0; i < d; i++) {
      m[i] = beta1 * m[i]! + (1 - beta1) * gradient[i]!;
      v[i] = beta2 * v[i]! + (1 - beta2) * gradient[i]! * gradient[i]!;
    }

    const mHat = m.map((mi) => mi / (1 - beta1 ** t));
    const vHat = v.map((vi) => vi / (1 - beta2 ** t));

    // Update with decoupled weight decay
    for (let i = 0; i < d; i++) {
      params[i] =
        params[i]! * (1 - learningRate * weightDecay) -
        (learningRate * mHat[i]!) / (Math.sqrt(vHat[i]!) + epsilon);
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

/**
 * RAdam Optimizer
 *
 * Rectified Adam - addresses variance warmup issue in early training.
 * Automatically determines when to use adaptive learning rate.
 *
 * Reference: Liu et al. (2019)
 */
export function radam(
  lossFunction: LossFunction,
  initialParams: ReadonlyArray<number>,
  options: AdamOptions = {},
): AdamResult {
  const {
    learningRate = 0.001,
    beta1 = 0.9,
    beta2 = 0.999,
    epsilon = 1e-8,
    maxIterations = 1000,
    tolerance = 1e-6,
  } = options;

  const d = initialParams.length;
  const params = [...initialParams];

  const m = new Array(d).fill(0);
  const v = new Array(d).fill(0);

  const history: number[] = [];
  let converged = false;
  let diverged = false;

  // Maximum length of the approximated SMA
  const rhoInf = 2 / (1 - beta2) - 1;

  for (let t = 1; t <= maxIterations; t++) {
    const { loss, gradient } = lossFunction(params);
    history.push(loss);

    if (!isFiniteStep(loss, gradient)) {
      diverged = true;
      break;
    }

    const gradientNorm = Math.sqrt(gradient.reduce((sum, g) => sum + g * g, 0));
    if (gradientNorm < tolerance) {
      converged = true;
      break;
    }

    // Update moments
    for (let i = 0; i < d; i++) {
      m[i] = beta1 * m[i]! + (1 - beta1) * gradient[i]!;
      v[i] = beta2 * v[i]! + (1 - beta2) * gradient[i]! * gradient[i]!;
    }

    // Bias correction
    const mHat = m.map((mi) => mi / (1 - beta1 ** t));
    const vHat = v.map((vi) => vi / (1 - beta2 ** t));

    // Compute variance rectification term
    const rho = rhoInf - (2 * t * beta2 ** t) / (1 - beta2 ** t);

    // If variance is tractable, use adaptive learning rate
    if (rho > 4) {
      const rectificationTerm = Math.sqrt(
        ((rho - 4) * (rho - 2) * rhoInf) / ((rhoInf - 4) * (rhoInf - 2) * rho),
      );

      for (let i = 0; i < d; i++) {
        const param = params[i];
        const mHatVal = mHat[i];
        const vHatVal = vHat[i];
        if (param !== undefined && mHatVal !== undefined && vHatVal !== undefined) {
          params[i] =
            param - (learningRate * rectificationTerm * mHatVal) / (Math.sqrt(vHatVal) + epsilon);
        }
      }
    } else {
      // Use momentum only
      for (let i = 0; i < d; i++) {
        const param = params[i];
        const mHatVal = mHat[i];
        if (param !== undefined && mHatVal !== undefined) {
          params[i] = param - learningRate * mHatVal;
        }
      }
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
