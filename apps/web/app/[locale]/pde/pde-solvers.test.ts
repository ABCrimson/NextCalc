import { describe, expect, it } from 'vitest';
import { handlePdeSolveRequest, responseTransferList } from './pde-solver.worker';
import {
  frameToRows,
  frameValue,
  HEAT_FRAME_DT,
  HEAT_STABLE_R,
  type PdeFrames,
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

/** Centre cell of frame `k`. */
function centre({ frames, width }: PdeFrames, k: number): number {
  const frame = frames[k];
  if (!frame) throw new Error(`frame ${k} missing`);
  return frameValue(frame, width, (N - 1) / 2, (N - 1) / 2);
}

describe('heat solver', () => {
  it('matches the closed-form decay exp(-2 alpha pi^2 t / L^2) of the fundamental mode', () => {
    for (const alpha of [0.05, 0.1, 0.3]) {
      const result = solveHeatPDE2D(fundamentalMode(), 1, HEAT_FRAME_DT, alpha, 10);
      const t = 10 * HEAT_FRAME_DT;
      const expected = Math.exp((-2 * alpha * Math.PI ** 2 * t) / L ** 2);
      expect(centre(result, 10)).toBeCloseTo(expected, 2);
    }
  });

  it('diffuses faster for a larger alpha', () => {
    const slow = solveHeatPDE2D(fundamentalMode(), 1, HEAT_FRAME_DT, 0.01, 10);
    const fast = solveHeatPDE2D(fundamentalMode(), 1, HEAT_FRAME_DT, 0.3, 10);
    expect(centre(fast, 10)).toBeLessThan(centre(slow, 10) - 0.03);
  });

  it('honours dx and dt through r = alpha*dt/dx^2 and stays stable', () => {
    const plan = planHeatStep(1, 1, 0.3);
    expect(plan.substeps).toBe(2);
    expect(plan.rPerSubstep).toBeLessThanOrEqual(HEAT_STABLE_R);
    const result = solveHeatPDE2D(fundamentalMode(), 1, 1, 0.3, 50);
    expect(result.frames).toHaveLength(51);
    const last = result.frames[50];
    if (!last) throw new Error('frame 50 missing');
    expect(Math.max(...Array.from(last, Math.abs))).toBeLessThanOrEqual(1);
    // One frame of dt = 2 equals two frames of dt = 1.
    const once = solveHeatPDE2D(fundamentalMode(), 1, 2, 0.1, 1);
    const twice = solveHeatPDE2D(fundamentalMode(), 1, 1, 0.1, 2);
    expect(centre(once, 1)).toBeCloseTo(centre(twice, 2), 4);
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
      const result = solveWavePDE2D(fundamentalMode(), velocity, 1, dt, c, steps);
      const omega = (c * Math.PI * Math.SQRT2) / L;
      expect(centre(result, steps)).toBeCloseTo(Math.cos(omega * dt * steps), 1);
    }
  });

  it('treats a missing initial velocity as rest', () => {
    const dt = waveTimeStep(1, 1);
    const zero = Array.from({ length: N }, () => new Array<number>(N).fill(0));
    const atRest = solveWavePDE2D(fundamentalMode(), undefined, 1, dt, 1, 5);
    const explicit = solveWavePDE2D(fundamentalMode(), zero, 1, dt, 1, 5);
    expect(atRest.frames).toEqual(explicit.frames);
  });
});

describe('typed frame layout', () => {
  it('stores each frame as one row-major Float32Array of width * height values', () => {
    // A non-square grid pins the orientation: cell (i, j) lands at i * width + j.
    const initial = [
      [0, 0, 0, 0],
      [0, 1, 2, 0],
      [0, 0, 0, 0],
    ];
    const result = solveHeatPDE2D(initial, 1, 1, 0.1, 3);
    expect(result.width).toBe(4);
    expect(result.height).toBe(3);
    expect(result.frames).toHaveLength(4);
    for (const frame of result.frames) {
      expect(frame).toBeInstanceOf(Float32Array);
      expect(frame).toHaveLength(12);
    }
    const first = result.frames[0] ?? new Float32Array(0);
    expect(frameValue(first, 4, 1, 2)).toBe(2);
    expect(frameToRows(first, 4, 3)).toEqual(initial);
  });

  it('returns the same frames through the worker message handler as from the solver', () => {
    const dt = waveTimeStep(1, 1.5);
    const cases = [
      {
        request: {
          kind: 'heat' as const,
          params: { initial: fundamentalMode(), dx: 1, dt: 1, alpha: 0.2, numSteps: 8 },
        },
        direct: solveHeatPDE2D(fundamentalMode(), 1, 1, 0.2, 8),
      },
      {
        request: {
          kind: 'wave' as const,
          params: { initial: fundamentalMode(), dx: 1, dt, c: 1.5, numSteps: 8 },
        },
        direct: solveWavePDE2D(fundamentalMode(), undefined, 1, dt, 1.5, 8),
      },
    ];
    for (const { request, direct } of cases) {
      // The worker posts a structured clone; round-trip through one as the browser would.
      const response = structuredClone(handlePdeSolveRequest(request));
      if (!response.ok) throw new Error(response.error);
      expect(response.result.width).toBe(direct.width);
      expect(response.result.height).toBe(direct.height);
      expect(response.result.frames).toHaveLength(direct.frames.length);
      response.result.frames.forEach((frame, k) => {
        expect(frame).toBeInstanceOf(Float32Array);
        expect(frame).toEqual(direct.frames[k]);
      });
    }
  });

  it('lists every frame buffer for transfer', () => {
    const response = handlePdeSolveRequest({
      kind: 'heat',
      params: { initial: fundamentalMode(), dx: 1, dt: 1, alpha: 0.1, numSteps: 3 },
    });
    if (!response.ok) throw new Error(response.error);
    expect(responseTransferList(response)).toEqual(
      response.result.frames.map((frame) => frame.buffer),
    );
    expect(responseTransferList({ ok: false, error: 'x' })).toEqual([]);
  });
});
