import { describe, expect, it } from 'vitest';
import {
  HEAT_FRAME_DT,
  HEAT_STABLE_R,
  planHeatStep,
  solveHeatPDE2D,
  solveWavePDE2D,
  waveCfl,
  waveTimeStep,
} from './pde-solvers';

const N = 41;
const L = N - 1;

/** Fundamental Dirichlet mode sin(pi x / L) sin(pi y / L). */
function fundamentalMode(): number[][] {
  return Array.from({ length: N }, (_, i) =>
    Array.from({ length: N }, (_, j) => Math.sin((Math.PI * i) / L) * Math.sin((Math.PI * j) / L)),
  );
}

const centre = (frame: number[][]) => frame[(N - 1) / 2]![(N - 1) / 2]!;

describe('heat solver', () => {
  it('matches the closed-form decay exp(-2 alpha pi^2 t / L^2) of the fundamental mode', () => {
    for (const alpha of [0.05, 0.1, 0.3]) {
      const frames = solveHeatPDE2D(fundamentalMode(), 1, HEAT_FRAME_DT, alpha, 10);
      const t = 10 * HEAT_FRAME_DT;
      const expected = Math.exp((-2 * alpha * Math.PI ** 2 * t) / L ** 2);
      expect(centre(frames[10]!)).toBeCloseTo(expected, 2);
    }
  });

  it('diffuses faster for a larger alpha', () => {
    const slow = solveHeatPDE2D(fundamentalMode(), 1, HEAT_FRAME_DT, 0.01, 10);
    const fast = solveHeatPDE2D(fundamentalMode(), 1, HEAT_FRAME_DT, 0.3, 10);
    expect(centre(fast[10]!)).toBeLessThan(centre(slow[10]!) - 0.03);
  });

  it('honours dx and dt through r = alpha*dt/dx^2 and stays stable', () => {
    const plan = planHeatStep(1, 1, 0.3);
    expect(plan.substeps).toBe(2);
    expect(plan.rPerSubstep).toBeLessThanOrEqual(HEAT_STABLE_R);
    const frames = solveHeatPDE2D(fundamentalMode(), 1, 1, 0.3, 50);
    expect(Math.max(...frames[50]!.flat().map(Math.abs))).toBeLessThanOrEqual(1);
    // One frame of dt = 2 equals two frames of dt = 1.
    const once = solveHeatPDE2D(fundamentalMode(), 1, 2, 0.1, 1)[1]!;
    const twice = solveHeatPDE2D(fundamentalMode(), 1, 1, 0.1, 2)[2]!;
    expect(centre(once)).toBeCloseTo(centre(twice), 4);
  });
});

describe('wave solver', () => {
  it('uses a CFL-limited time step', () => {
    for (const c of [0.5, 1, 2]) {
      expect(waveCfl(1, waveTimeStep(1, c), c)).toBeLessThanOrEqual(1 / Math.SQRT2);
    }
  });

  it('matches the closed-form standing wave cos(omega t), omega = c pi sqrt(2) / L', () => {
    for (const c of [0.5, 1, 2]) {
      const dt = waveTimeStep(1, c);
      const steps = 30;
      const velocity = Array.from({ length: N }, () => new Array<number>(N).fill(0));
      const frames = solveWavePDE2D(fundamentalMode(), velocity, 1, dt, c, steps);
      const omega = (c * Math.PI * Math.SQRT2) / L;
      expect(centre(frames[steps]!)).toBeCloseTo(Math.cos(omega * dt * steps), 1);
    }
  });
});
