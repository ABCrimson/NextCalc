import { describe, expect, it, vi } from 'vitest';
import { groverExperiment, groverSearch, groverSearchCustom } from './grover';

/** Closed-form success probability after k Grover iterations: sin²((2k + 1)θ), sin θ = √(M/N) */
const closedFormProbability = (numSolutions: number, numStates: number, k: number): number => {
  const theta = Math.asin(Math.sqrt(numSolutions / numStates));
  return Math.sin((2 * k + 1) * theta) ** 2;
};

/** Best achievable success probability over every iteration count up to the given bound */
const bestProbability = (numSolutions: number, numStates: number, maxK: number): number =>
  Math.max(
    ...Array.from({ length: maxK + 1 }, (_, k) =>
      closedFormProbability(numSolutions, numStates, k),
    ),
  );

describe('groverSearch', () => {
  it('writes nothing to the console and returns its narration as steps', () => {
    const log = vi.spyOn(console, 'log');

    const result = groverSearch(3, 5);

    expect(log).not.toHaveBeenCalled();
    expect(result.steps.length).toBeGreaterThan(0);
    expect(result.steps.join('\n')).toContain('|101⟩');
  });

  it('stays silent across a whole experiment', () => {
    const log = vi.spyOn(console, 'log');

    const experiment = groverExperiment(3, 2, 4);

    expect(log).not.toHaveBeenCalled();
    expect(experiment.results).toHaveLength(4);
  });

  it('reaches the closed-form success probability for N = 8', () => {
    const result = groverSearch(3, 6);

    expect(result.iterations).toBe(2);
    expect(result.successProbability).toBeCloseTo(closedFormProbability(1, 8, 2), 12);
  });
});

describe('groverSearchCustom', () => {
  it('writes nothing to the console', () => {
    const log = vi.spyOn(console, 'log');

    const result = groverSearchCustom(3, (s) => s === 1);

    expect(log).not.toHaveBeenCalled();
    expect(result.steps.join('\n')).toContain('1 solution');
  });

  it('uses the same iteration count as groverSearch for a single solution (N = 8)', () => {
    const custom = groverSearchCustom(3, (s) => s === 6);
    const single = groverSearch(3, 6);

    expect(custom.iterations).toBe(single.iterations);
    expect(custom.iterations).toBe(2);
    expect(custom.successProbability).toBeCloseTo(0.9453125, 12);
  });

  it('picks the iteration count that maximises sin²((2k + 1)θ) for N = 64, M = 2', () => {
    const result = groverSearchCustom(6, (s) => s === 9 || s === 40);

    // floor(π/(4θ) − 1/2) gives k = 3 (p ≈ 0.90); the nearest integer k = 4 gives p ≈ 0.999.
    expect(result.iterations).toBe(4);
    expect(result.successProbability).toBeCloseTo(closedFormProbability(2, 64, 4), 12);
    expect(result.successProbability).toBeCloseTo(bestProbability(2, 64, 20), 12);
  });

  it('runs no iteration when every state is a solution', () => {
    const result = groverSearchCustom(2, () => true);

    expect(result.iterations).toBe(0);
    expect(result.successProbability).toBeCloseTo(1, 12);
  });
});
