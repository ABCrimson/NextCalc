/**
 * Ordinary Differential Equation (ODE) Solvers
 *
 * Numerical methods for solving ODEs:
 * - Euler's Method (1st order)
 * - Improved Euler (Heun's Method, 2nd order)
 * - Runge-Kutta 4th Order (RK4, industry standard)
 * - Adaptive Step Size Methods
 *
 * For initial value problems: dy/dt = f(t, y), y(t₀) = y₀
 */

/**
 * ODE function type: dy/dt = f(t, y)
 */
export type ODEFunction = (
  t: number,
  y: number | ReadonlyArray<number>,
) => number | ReadonlyArray<number>;

/**
 * Solution point
 */
export interface SolutionPoint {
  readonly t: number;
  readonly y: number | ReadonlyArray<number>;
}

/**
 * ODE Solution
 */
export interface ODESolution {
  /** Array of solution points */
  readonly points: ReadonlyArray<SolutionPoint>;
  /** Method used */
  readonly method: string;
  /** Step size used; for an adaptive solver, the initial step guess */
  readonly stepSize: number;
  /** Number of steps */
  readonly steps: number;
  /** Length of each accepted step, in order (adaptive solvers only) */
  readonly stepSizes?: ReadonlyArray<number>;
}

// ============================================================================
// FIXED-STEP TIME GRID
// ============================================================================

/** Upper bound on fixed steps; a finer grid would exhaust memory before finishing. */
const MAX_FIXED_STEPS = 10_000_000;

/**
 * Time grid shared by the fixed-step solvers. Integration runs from t0 toward
 * tEnd in either direction; node i sits at t0 + i*h (h signed), so rounding does
 * not accumulate, and the last node is exactly tEnd, the final step shortened
 * when |tEnd - t0| is not a multiple of stepSize.
 *
 * @throws {RangeError} when stepSize is not a finite positive number, t0 or
 *   tEnd is not finite, or the grid would exceed {@link MAX_FIXED_STEPS} steps
 */
function fixedStepGrid(
  t0: number,
  tEnd: number,
  stepSize: number,
): { readonly steps: number; readonly timeAt: (i: number) => number } {
  if (!(Number.isFinite(stepSize) && stepSize > 0)) {
    throw new RangeError(`stepSize must be a finite positive number, got ${stepSize}`);
  }
  if (!(Number.isFinite(t0) && Number.isFinite(tEnd))) {
    throw new RangeError(`t0 and tEnd must be finite, got ${t0} and ${tEnd}`);
  }
  const ratio = Math.abs(tEnd - t0) / stepSize;
  // A ratio within rounding of an integer n is n steps, not n + 1 with a sliver.
  const steps = ratio === 0 ? 0 : Math.max(1, Math.ceil(ratio - 1e-9 * Math.max(1, ratio)));
  if (steps > MAX_FIXED_STEPS) {
    throw new RangeError(
      `${steps} steps exceed the limit of ${MAX_FIXED_STEPS}; use a larger stepSize`,
    );
  }
  const h = Math.sign(tEnd - t0) * stepSize;
  return { steps, timeAt: (i) => (i >= steps ? tEnd : t0 + i * h) };
}

// ============================================================================
// EULER'S METHOD
// ============================================================================

/**
 * Euler's Method - Forward Euler
 *
 * The simplest method for solving ODEs. Uses tangent line approximation.
 *
 * Formula: yₙ₊₁ = yₙ + h·f(tₙ, yₙ)
 *
 * Time Complexity: O(n) where n is number of steps
 * Accuracy: O(h) - First order method
 *
 * Pros: Simple, easy to understand
 * Cons: Large error, unstable for stiff equations
 *
 * @param f - ODE function dy/dt = f(t, y)
 * @param t0 - Initial time
 * @param y0 - Initial value
 * @param tEnd - End time (before t0 integrates backward)
 * @param stepSize - Step length, finite and positive; the last step is shortened to land on tEnd
 * @throws {RangeError} for an invalid stepSize or time bound (see fixedStepGrid)
 */
export function eulerMethod(
  f: ODEFunction,
  t0: number,
  y0: number,
  tEnd: number,
  stepSize: number,
): ODESolution {
  const { steps, timeAt } = fixedStepGrid(t0, tEnd, stepSize);
  const points: SolutionPoint[] = [{ t: t0, y: y0 }];
  let y = y0;

  for (let i = 0; i < steps; i++) {
    const t = timeAt(i);
    const tNext = timeAt(i + 1);
    // Euler step: y_{n+1} = y_n + h * f(t_n, y_n)
    y = y + (tNext - t) * (f(t, y) as number);
    points.push({ t: tNext, y });
  }

  return {
    points,
    method: 'Euler',
    stepSize,
    steps,
  };
}

// ============================================================================
// IMPROVED EULER (HEUN'S METHOD)
// ============================================================================

/**
 * Improved Euler Method (Heun's Method)
 *
 * Predictor-corrector method that averages slopes at start and end of interval.
 *
 * Formula:
 * - k₁ = f(tₙ, yₙ)
 * - k₂ = f(tₙ + h, yₙ + h·k₁)
 * - yₙ₊₁ = yₙ + h·(k₁ + k₂)/2
 *
 * Accuracy: O(h²) - Second order method
 *
 * Better accuracy than Euler with modest computational cost increase.
 *
 * Arguments, time grid and errors as for {@link eulerMethod}.
 */
export function improvedEuler(
  f: ODEFunction,
  t0: number,
  y0: number,
  tEnd: number,
  stepSize: number,
): ODESolution {
  const { steps, timeAt } = fixedStepGrid(t0, tEnd, stepSize);
  const points: SolutionPoint[] = [{ t: t0, y: y0 }];
  let y = y0;

  for (let i = 0; i < steps; i++) {
    const t = timeAt(i);
    const tNext = timeAt(i + 1);
    const h = tNext - t;

    // Predictor step
    const k1 = f(t, y) as number;
    const yPredict = y + h * k1;

    // Corrector step
    const k2 = f(tNext, yPredict) as number;

    // Average the slopes
    y = y + (h * (k1 + k2)) / 2;
    points.push({ t: tNext, y });
  }

  return {
    points,
    method: 'Improved Euler (Heun)',
    stepSize,
    steps,
  };
}

// ============================================================================
// RUNGE-KUTTA 4TH ORDER (RK4)
// ============================================================================

/**
 * Runge-Kutta 4th Order Method (RK4)
 *
 * The most widely used method for non-stiff ODEs.
 * Balances accuracy and computational efficiency.
 *
 * Formula:
 * - k₁ = f(tₙ, yₙ)
 * - k₂ = f(tₙ + h/2, yₙ + h·k₁/2)
 * - k₃ = f(tₙ + h/2, yₙ + h·k₂/2)
 * - k₄ = f(tₙ + h, yₙ + h·k₃)
 * - yₙ₊₁ = yₙ + h·(k₁ + 2k₂ + 2k₃ + k₄)/6
 *
 * Accuracy: O(h⁴) - Fourth order method
 *
 * This is the "gold standard" for general purpose ODE solving.
 *
 * @param f - ODE function dy/dt = f(t, y)
 * @param t0 - Initial time
 * @param y0 - Initial value (scalar or vector)
 * @param tEnd - End time (before t0 integrates backward)
 * @param stepSize - Step length, finite and positive; the last step is shortened to land on tEnd
 * @throws {RangeError} for an invalid stepSize or time bound (see fixedStepGrid)
 */
export function rungeKutta4(
  f: ODEFunction,
  t0: number,
  y0: number | ReadonlyArray<number>,
  tEnd: number,
  stepSize: number,
): ODESolution {
  const { steps, timeAt } = fixedStepGrid(t0, tEnd, stepSize);
  const points: SolutionPoint[] = [{ t: t0, y: y0 }];
  let y = y0;

  // Determine if we're working with scalar or vector
  const isVector = Array.isArray(y0);

  for (let i = 0; i < steps; i++) {
    const t = timeAt(i);
    const tNext = timeAt(i + 1);
    const h = tNext - t;
    if (isVector) {
      // Vector case
      const yVec = y as ReadonlyArray<number>;

      // k1 = f(t, y)
      const k1 = f(t, yVec) as ReadonlyArray<number>;

      // k2 = f(t + h/2, y + h*k1/2)
      const y2 = yVec.map((yi, idx) => yi + (h * k1[idx]!) / 2);
      const k2 = f(t + h / 2, y2) as ReadonlyArray<number>;

      // k3 = f(t + h/2, y + h*k2/2)
      const y3 = yVec.map((yi, idx) => yi + (h * k2[idx]!) / 2);
      const k3 = f(t + h / 2, y3) as ReadonlyArray<number>;

      // k4 = f(t + h, y + h*k3)
      const y4 = yVec.map((yi, idx) => yi + h * k3[idx]!);
      const k4 = f(tNext, y4) as ReadonlyArray<number>;

      // Weighted average
      y = yVec.map((yi, idx) => yi + (h * (k1[idx]! + 2 * k2[idx]! + 2 * k3[idx]! + k4[idx]!)) / 6);
    } else {
      // Scalar case
      const yScalar = y as number;

      const k1 = f(t, yScalar) as number;
      const k2 = f(t + h / 2, yScalar + (h * k1) / 2) as number;
      const k3 = f(t + h / 2, yScalar + (h * k2) / 2) as number;
      const k4 = f(tNext, yScalar + h * k3) as number;

      y = yScalar + (h * (k1 + 2 * k2 + 2 * k3 + k4)) / 6;
    }

    points.push({ t: tNext, y });
  }

  return {
    points,
    method: 'Runge-Kutta 4',
    stepSize,
    steps,
  };
}

// ============================================================================
// ADAPTIVE STEP SIZE RUNGE-KUTTA
// ============================================================================

/**
 * Adaptive step size RK4 by step doubling with Richardson extrapolation
 *
 * Each step is taken once with length h (y1) and as two half steps (yHalf).
 * For a fourth-order method the error of yHalf is about (yHalf - y1)/15; that
 * estimate is held to a mixed absolute/relative bound
 * tolerance * (1 + max(|y|, |yHalf|)), and the accepted value is the
 * extrapolated yHalf + (yHalf - y1)/15, which is fifth order. The step length
 * then scales by 0.9 * (bound/error)^(1/5), clamped to [0.5, 2] (or by 0.25
 * after a non-finite evaluation).
 *
 * Costs 12 evaluations of f per attempt (the full step and the first half step each evaluate f(t, y)); an embedded pair such as
 * Dormand-Prince 5(4) needs fewer.
 *
 * @param f - ODE function
 * @param t0 - Initial time
 * @param y0 - Initial value
 * @param tEnd - End time (before t0 integrates backward); the last step lands on it exactly
 * @param tolerance - Error tolerance per step, finite and positive
 * @param initialStepSize - Initial step length guess, finite and positive
 * @param maxSteps - Most step attempts (accepted plus rejected), a positive integer
 * @throws {RangeError} for an invalid tolerance, initialStepSize, maxSteps or time bound
 * @throws {Error} when f yields a non-finite value or the error stays above the
 *   tolerance until the step length falls below the minimum, or when maxSteps
 *   attempts do not reach tEnd
 */
export function adaptiveRK4(
  f: ODEFunction,
  t0: number,
  y0: number,
  tEnd: number,
  tolerance = 1e-6,
  initialStepSize = 0.1,
  maxSteps = 100_000,
): ODESolution {
  if (!(Number.isFinite(tolerance) && tolerance > 0)) {
    throw new RangeError(`tolerance must be a finite positive number, got ${tolerance}`);
  }
  if (!(Number.isFinite(initialStepSize) && initialStepSize > 0)) {
    throw new RangeError(
      `initialStepSize must be a finite positive number, got ${initialStepSize}`,
    );
  }
  if (!(Number.isInteger(maxSteps) && maxSteps >= 1)) {
    throw new RangeError(`maxSteps must be a positive integer, got ${maxSteps}`);
  }
  if (!(Number.isFinite(t0) && Number.isFinite(tEnd))) {
    throw new RangeError(`t0 and tEnd must be finite, got ${t0} and ${tEnd}`);
  }

  const rk4Step = (t: number, y: number, h: number): number => {
    const k1 = f(t, y) as number;
    const k2 = f(t + h / 2, y + (h * k1) / 2) as number;
    const k3 = f(t + h / 2, y + (h * k2) / 2) as number;
    const k4 = f(t + h, y + h * k3) as number;
    return y + (h * (k1 + 2 * k2 + 2 * k3 + k4)) / 6;
  };

  const points: SolutionPoint[] = [];
  const stepSizes: number[] = [];
  const direction = Math.sign(tEnd - t0);
  // Below this length a step no longer advances t meaningfully.
  const minStep = 1e-12 * Math.max(1, Math.abs(tEnd - t0));
  let t = t0;
  let y = y0;
  let h = direction * initialStepSize;

  points.push({ t, y });

  let attempts = 0;

  while (direction * (tEnd - t) > 0) {
    if (attempts >= maxSteps) {
      throw new Error(
        `adaptiveRK4: maxSteps (${maxSteps}) attempts reached at t = ${t} before tEnd = ${tEnd}`,
      );
    }
    attempts++;

    // Ensure we don't overshoot: the step that reaches tEnd lands on it exactly
    const lastStep = direction * (t + h - tEnd) >= 0;
    if (lastStep) {
      h = tEnd - t;
    }

    const y1 = rk4Step(t, y, h);
    const yMid = rk4Step(t, y, h / 2);
    const yHalf = rk4Step(t + h / 2, yMid, h / 2);

    const error = Math.abs(yHalf - y1) / 15;
    const bound = tolerance * (1 + Math.max(Math.abs(y), Math.abs(yHalf)));

    if (!Number.isFinite(error)) {
      // A domain error or overflow in f: retry with a much shorter step.
      if (Math.abs(h) <= minStep) {
        throw new Error(`adaptiveRK4: f returned a non-finite value near t = ${t}`);
      }
      h = direction * Math.max(minStep, Math.abs(h) * 0.25);
      continue;
    }

    if (error <= bound) {
      y = yHalf + (yHalf - y1) / 15;
      stepSizes.push(lastStep ? tEnd - t : h);
      t = lastStep ? tEnd : t + h;
      points.push({ t, y });
    } else if (Math.abs(h) <= minStep) {
      throw new Error(
        `adaptiveRK4: step length fell below ${minStep} at t = ${t} without meeting the tolerance`,
      );
    }

    const factor = error === 0 ? 2 : 0.9 * (bound / error) ** 0.2;
    h = direction * Math.max(minStep, Math.abs(h) * Math.min(2, Math.max(0.5, factor)));
  }

  return {
    points,
    method: 'Adaptive RK4',
    stepSize: initialStepSize,
    steps: stepSizes.length,
    stepSizes,
  };
}

// ============================================================================
// EXAMPLE PROBLEMS
// ============================================================================

/**
 * Solve exponential growth: dy/dt = k*y, y(0) = y0
 * Exact solution: y(t) = y0 * e^(kt)
 */
export function solveExponentialGrowth(
  k: number,
  y0: number,
  tEnd: number,
  method: 'euler' | 'heun' | 'rk4' = 'rk4',
  stepSize = 0.1,
): ODESolution {
  const f: ODEFunction = (_t: number, y: number | ReadonlyArray<number>) => k * (y as number);

  switch (method) {
    case 'euler':
      return eulerMethod(f, 0, y0, tEnd, stepSize);
    case 'heun':
      return improvedEuler(f, 0, y0, tEnd, stepSize);
    case 'rk4':
      return rungeKutta4(f, 0, y0, tEnd, stepSize);
  }
}

/**
 * Solve harmonic oscillator: d²y/dt² + ω²y = 0
 * Convert to system: dy1/dt = y2, dy2/dt = -ω²y1
 */
export function solveHarmonicOscillator(
  omega: number,
  y0: number,
  v0: number,
  tEnd: number,
  stepSize = 0.01,
): ODESolution {
  const f: ODEFunction = (_t: number, y: number | ReadonlyArray<number>) => {
    const yArr = y as ReadonlyArray<number>;
    const y1 = yArr[0];
    const y2 = yArr[1];
    if (y1 === undefined || y2 === undefined) {
      throw new Error('Invalid state vector');
    }
    return [y2, -omega * omega * y1];
  };

  return rungeKutta4(f, 0, [y0, v0], tEnd, stepSize);
}

/**
 * Solve logistic growth: dy/dt = r*y*(1 - y/K)
 */
export function solveLogisticGrowth(
  r: number,
  K: number,
  y0: number,
  tEnd: number,
  stepSize = 0.1,
): ODESolution {
  const f: ODEFunction = (_t: number, y: number | ReadonlyArray<number>) => {
    const yScalar = y as number;
    return r * yScalar * (1 - yScalar / K);
  };

  return rungeKutta4(f, 0, y0, tEnd, stepSize);
}

/**
 * Solve predator-prey (Lotka-Volterra) equations
 * dx/dt = αx - βxy (prey)
 * dy/dt = δxy - γy (predator)
 */
export function solvePredatorPrey(
  alpha: number,
  beta: number,
  gamma: number,
  delta: number,
  x0: number,
  y0: number,
  tEnd: number,
  stepSize = 0.01,
): ODESolution {
  const f: ODEFunction = (_t: number, state: number | ReadonlyArray<number>) => {
    const stateArr = state as ReadonlyArray<number>;
    const x = stateArr[0];
    const y = stateArr[1];
    if (x === undefined || y === undefined) {
      throw new Error('Invalid state vector');
    }
    return [alpha * x - beta * x * y, delta * x * y - gamma * y];
  };

  return rungeKutta4(f, 0, [x0, y0], tEnd, stepSize);
}
