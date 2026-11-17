/**
 * Grover's Algorithm Simulation
 *
 * Grover's algorithm is a quantum algorithm for unstructured search that finds
 * with high probability the unique input to a black box function that produces
 * a particular output value.
 *
 * Classical search requires O(N) queries, but Grover's algorithm requires only
 * O(√N) queries - a quadratic speedup.
 *
 * This is a classical simulation of quantum gates and operations.
 *
 * Published by Lov Grover in 1996.
 * Reference: https://arxiv.org/abs/quant-ph/9605043
 */

/**
 * Complex number for quantum amplitudes
 */
export class Complex {
  readonly real: number;
  readonly imag: number;

  constructor(real: number, imag: number) {
    this.real = real;
    this.imag = imag;
  }

  /** Add complex numbers */
  add(other: Complex): Complex {
    return new Complex(this.real + other.real, this.imag + other.imag);
  }

  /** Multiply complex numbers */
  multiply(other: Complex): Complex {
    return new Complex(
      this.real * other.real - this.imag * other.imag,
      this.real * other.imag + this.imag * other.real,
    );
  }

  /** Multiply by scalar */
  scale(scalar: number): Complex {
    return new Complex(this.real * scalar, this.imag * scalar);
  }

  /** Magnitude squared */
  magnitudeSquared(): number {
    return this.real * this.real + this.imag * this.imag;
  }

  /** Magnitude */
  magnitude(): number {
    return Math.sqrt(this.magnitudeSquared());
  }

  toString(): string {
    if (this.imag >= 0) {
      return `${this.real.toFixed(4)} + ${this.imag.toFixed(4)}i`;
    }
    return `${this.real.toFixed(4)} - ${Math.abs(this.imag).toFixed(4)}i`;
  }
}

/**
 * Quantum state vector
 * Represents superposition of basis states.
 *
 * The amplitudes live in one interleaved Float64Array of length 2N
 * (re₀, im₀, re₁, im₁, …), and every gate updates it in place; Complex objects
 * are created only by the accessor getAmplitude.
 */
export class QuantumState {
  /** Interleaved amplitudes: real part at 2i, imaginary part at 2i + 1 */
  private readonly amplitudes: Float64Array;

  /** Number of qubits */
  public readonly numQubits: number;

  /** Number of basis states (2^numQubits) */
  public readonly numStates: number;

  constructor(numQubits: number) {
    this.numQubits = numQubits;
    this.numStates = 2 ** numQubits;
    this.amplitudes = new Float64Array(2 * this.numStates);
  }

  /** Throws RangeError unless state is an integer basis-state index */
  private checkState(state: number): void {
    if (!Number.isInteger(state) || state < 0 || state >= this.numStates) {
      throw new RangeError(`Basis state ${state} out of range [0, ${this.numStates - 1}]`);
    }
  }

  /** Get amplitude for basis state */
  getAmplitude(state: number): Complex {
    this.checkState(state);
    return new Complex(this.amplitudes[2 * state] ?? 0, this.amplitudes[2 * state + 1] ?? 0);
  }

  /** Set amplitude for basis state */
  setAmplitude(state: number, amplitude: Complex): void {
    this.checkState(state);
    this.amplitudes[2 * state] = amplitude.real;
    this.amplitudes[2 * state + 1] = amplitude.imag;
  }

  /** Initialize to uniform superposition (Hadamard on all qubits) */
  uniformSuperposition(): void {
    const amplitude = 1 / Math.sqrt(this.numStates);
    const amps = this.amplitudes;
    for (let i = 0; i < amps.length; i += 2) {
      amps[i] = amplitude;
      amps[i + 1] = 0;
    }
  }

  /** Get probability of measuring each state */
  getProbabilities(): ReadonlyArray<number> {
    const amps = this.amplitudes;
    return Array.from({ length: this.numStates }, (_, i) => {
      const re = amps[2 * i] ?? 0;
      const im = amps[2 * i + 1] ?? 0;
      return re * re + im * im;
    });
  }

  /** Measure state (samples a basis state with probability |amplitude|²; the vector is unchanged) */
  measure(): number {
    const amps = this.amplitudes;
    const random = Math.random();

    let cumulative = 0;
    for (let i = 0; i < this.numStates; i++) {
      const re = amps[2 * i] ?? 0;
      const im = amps[2 * i + 1] ?? 0;
      cumulative += re * re + im * im;
      if (random < cumulative) {
        return i;
      }
    }

    return this.numStates - 1;
  }

  /** Apply oracle (flip phase of target state) */
  applyOracle(targetState: number): void {
    this.checkState(targetState);
    const amps = this.amplitudes;
    amps[2 * targetState] = -(amps[2 * targetState] ?? 0);
    amps[2 * targetState + 1] = -(amps[2 * targetState + 1] ?? 0);
  }

  /** Apply diffusion operator (inversion about average) */
  applyDiffusion(): void {
    const amps = this.amplitudes;
    let sumReal = 0;
    let sumImag = 0;
    for (let i = 0; i < amps.length; i += 2) {
      sumReal += amps[i] ?? 0;
      sumImag += amps[i + 1] ?? 0;
    }

    // Inversion about average: amplitude_new = 2×average − amplitude_old
    const twoAvgReal = (2 * sumReal) / this.numStates;
    const twoAvgImag = (2 * sumImag) / this.numStates;
    for (let i = 0; i < amps.length; i += 2) {
      amps[i] = twoAvgReal - (amps[i] ?? 0);
      amps[i + 1] = twoAvgImag - (amps[i + 1] ?? 0);
    }
  }

  /** Display state */
  toString(): string {
    let result = 'Quantum State:\n';
    for (let i = 0; i < this.numStates; i++) {
      const amp = this.getAmplitude(i);
      const prob = amp.magnitudeSquared();
      if (prob > 0.001) {
        result += `|${i.toString(2).padStart(this.numQubits, '0')}⟩: ${amp.toString()} (prob: ${prob.toFixed(4)})\n`;
      }
    }
    return result;
  }
}

/**
 * Grover's Algorithm Result
 */
export interface GroverResult {
  /** Target state found */
  readonly foundState: number;
  /** Number of iterations performed */
  readonly iterations: number;
  /** Probability of success */
  readonly successProbability: number;
  /** All measured probabilities */
  readonly finalProbabilities: ReadonlyArray<number>;
  /** Whether the correct state was found */
  readonly success: boolean;
  /** Human-readable narration of the run, one line per entry */
  readonly steps: ReadonlyArray<string>;
}

/**
 * Optimal number of Grover iterations for M marked states among N.
 *
 * After k iterations the success probability is sin²((2k + 1)θ) with sin θ = √(M/N),
 * which peaks at (2k + 1)θ = π/2, so k is the integer nearest to π/(4θ) − 1/2.
 */
export function groverIterations(numSolutions: number, numStates: number): number {
  const theta = Math.asin(Math.sqrt(numSolutions / numStates));
  return Math.max(0, Math.round(Math.PI / (4 * theta) - 0.5));
}

/** Format a basis state as a ket, e.g. |0101⟩ */
function ket(state: number, numQubits: number): string {
  return `|${state.toString(2).padStart(numQubits, '0')}⟩`;
}

/**
 * Grover's Algorithm Implementation
 *
 * Algorithm:
 * 1. Initialize qubits to uniform superposition (Hadamard on all)
 * 2. Repeat round(π/(4θ) − 1/2) ≈ π/4 × √N times, sin θ = 1/√N (see groverIterations):
 *    a. Apply oracle (marks target state)
 *    b. Apply diffusion operator (amplifies marked amplitude)
 * 3. Measure state
 *
 * Time Complexity: O(√N) queries to oracle
 * Space Complexity: O(log N) qubits for N items
 *
 * @param numQubits - Number of qubits (searches space of size 2^numQubits)
 * @param targetState - State to find (0 to 2^numQubits - 1)
 * @returns Result including found state, probabilities and a narration in `steps`
 */
export function groverSearch(numQubits: number, targetState: number): GroverResult {
  const numStates = 2 ** numQubits;

  // Validate target
  if (targetState < 0 || targetState >= numStates) {
    throw new Error(`Target state ${targetState} out of range [0, ${numStates - 1}]`);
  }

  // Initialize state
  const state = new QuantumState(numQubits);
  state.uniformSuperposition();

  const optimalIterations = groverIterations(1, numStates);

  const steps: string[] = [
    `Searching space of size: ${numStates}`,
    `Target state: ${ket(targetState, numQubits)} (${targetState})`,
    `Optimal iterations: ${optimalIterations}`,
    `Classical queries needed: ${numStates / 2} (average)`,
    `Quantum queries needed: ${optimalIterations}`,
  ];
  if (optimalIterations > 0) {
    steps.push(`Speedup: ${(numStates / 2 / optimalIterations).toFixed(2)}x`);
  }

  // Grover iterations
  for (let iter = 0; iter < optimalIterations; iter++) {
    // Step 1: Apply oracle (mark target state)
    state.applyOracle(targetState);

    // Step 2: Apply diffusion operator (amplify marked state)
    state.applyDiffusion();
  }

  // Measure final state
  const finalProbabilities = state.getProbabilities();
  const measuredState = state.measure();

  const successProbability = finalProbabilities[targetState]!;
  const success = measuredState === targetState;

  steps.push('Final probabilities (top 5):');
  const sortedIndices = [...Array(numStates).keys()]
    .sort((a, b) => finalProbabilities[b]! - finalProbabilities[a]!)
    .slice(0, 5);

  for (const idx of sortedIndices) {
    const prob = finalProbabilities[idx]!;
    const marker = idx === targetState ? ' ← TARGET' : '';
    steps.push(`  ${ket(idx, numQubits)}: ${prob.toFixed(4)}${marker}`);
  }

  steps.push(`Measured state: ${ket(measuredState, numQubits)} (${measuredState})`);
  steps.push(`Success: ${success ? 'yes' : 'no'}`);

  return {
    foundState: measuredState,
    iterations: optimalIterations,
    successProbability,
    finalProbabilities,
    success,
    steps,
  };
}

/**
 * Run Grover's algorithm multiple times to estimate success rate
 */
export function groverExperiment(
  numQubits: number,
  targetState: number,
  trials: number,
): {
  successRate: number;
  averageIterations: number;
  results: ReadonlyArray<GroverResult>;
} {
  const results: GroverResult[] = [];
  let successCount = 0;
  let totalIterations = 0;

  for (let i = 0; i < trials; i++) {
    const result = groverSearch(numQubits, targetState);
    results.push(result);

    if (result.success) {
      successCount++;
    }
    totalIterations += result.iterations;
  }

  return {
    successRate: successCount / trials,
    averageIterations: totalIterations / trials,
    results,
  };
}

/**
 * Oracle function type
 * Returns true if state is the target
 */
export type OracleFunction = (state: number) => boolean;

/**
 * General Grover search with custom oracle
 * Can search for states satisfying arbitrary conditions.
 *
 * The simulation evaluates the oracle classically on all 2^numQubits basis states to find
 * the marked states, which set the iteration count (groverIterations) and the phase flips.
 * A real quantum computer would not learn the solution count this way.
 *
 * @throws Error when the oracle marks no state
 */
export function groverSearchCustom(numQubits: number, oracle: OracleFunction): GroverResult {
  const numStates = 2 ** numQubits;
  const state = new QuantumState(numQubits);
  state.uniformSuperposition();

  // Find how many solutions exist (for optimal iterations)
  let numSolutions = 0;
  const solutions: number[] = [];
  for (let i = 0; i < numStates; i++) {
    if (oracle(i)) {
      numSolutions++;
      solutions.push(i);
    }
  }

  if (numSolutions === 0) {
    throw new Error('No solutions found');
  }

  const optimalIterations = groverIterations(numSolutions, numStates);

  const steps: string[] = [
    `Found ${numSolutions} solution(s) among ${numStates} states`,
    `Optimal iterations: ${optimalIterations}`,
  ];

  // Grover iterations with custom oracle
  for (let iter = 0; iter < optimalIterations; iter++) {
    // Apply oracle to all solution states
    for (const sol of solutions) {
      state.applyOracle(sol);
    }

    state.applyDiffusion();
  }

  const finalProbabilities = state.getProbabilities();
  const measuredState = state.measure();
  const success = oracle(measuredState);
  const successProbability = solutions.reduce((sum, s) => sum + finalProbabilities[s]!, 0);

  steps.push(`Measured state: ${ket(measuredState, numQubits)} (${measuredState})`);
  steps.push(`Success: ${success ? 'yes' : 'no'}`);

  return {
    foundState: measuredState,
    iterations: optimalIterations,
    successProbability,
    finalProbabilities,
    success,
    steps,
  };
}
