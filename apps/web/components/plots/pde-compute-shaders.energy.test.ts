import { describe, expect, it } from 'vitest';
import {
  pdeCurrentBuffer,
  pdeInitialBuffers,
  pdeStepBuffers,
  waveLeapfrogStep,
  waveR2,
} from './pde-compute-shaders';

const W = 40;
const H = 36;

/** (A u)[i] with A = −∇²_h on the interior; the Dirichlet-zero border is not a degree of freedom. */
function applyA(u: Float32Array, i: number): number {
  return 4 * (u[i] ?? 0) - (u[i + 1] ?? 0) - (u[i - 1] ?? 0) - (u[i + W] ?? 0) - (u[i - W] ?? 0);
}

/**
 * Leapfrog's exactly conserved discrete energy for u_{n+1} − 2u_n + u_{n−1} = −r²·A·u_n:
 * E_n = ½·|u_{n+1} − u_n|² + ½·r²·⟨u_n, A·u_{n+1}⟩ (A is symmetric, so the
 * cross terms telescope). Accumulated in float64 over the interior.
 */
function energy(uN: Float32Array, uN1: Float32Array, r2: number): number {
  let kinetic = 0;
  let potential = 0;
  for (let row = 1; row < H - 1; row++) {
    for (let col = 1; col < W - 1; col++) {
      const i = row * W + col;
      const dv = (uN1[i] ?? 0) - (uN[i] ?? 0);
      kinetic += dv * dv;
      potential += (uN[i] ?? 0) * applyA(uN1, i);
    }
  }
  return 0.5 * kinetic + 0.5 * r2 * potential;
}

describe('wave leapfrog energy', () => {
  it('keeps the conserved discrete energy within 1e-4 of its start over 1000 steps', () => {
    const u0 = new Float32Array(W * H);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        u0[j * W + i] = Math.exp(-((i - 14) ** 2 + (j - 20) ** 2) / 10);
      }
    }
    // Pin the border to zero as the solver does, so the field is a Dirichlet state.
    for (let i = 0; i < W; i++) {
      u0[i] = 0;
      u0[(H - 1) * W + i] = 0;
    }
    for (let j = 0; j < H; j++) {
      u0[j * W] = 0;
      u0[j * W + W - 1] = 0;
    }
    const r2 = waveR2(2);
    const bufs = pdeInitialBuffers('wave', u0, W, H, r2);

    let previousField = Float32Array.from(bufs[pdeCurrentBuffer('wave', 0)] ?? []);
    let e0 = Number.NaN;
    let worst = 0;
    const steps = 1000;
    for (let s = 0; s < steps; s++) {
      const { prev, src, dst } = pdeStepBuffers('wave', s);
      const p = bufs[prev ?? -1];
      const c = bufs[src];
      const n = bufs[dst];
      if (!p || !c || !n) throw new Error('schedule references a missing buffer');
      waveLeapfrogStep(p, c, n, W, H, r2);
      const e = energy(c, n, r2);
      if (s === 0) e0 = e;
      worst = Math.max(worst, Math.abs(e - e0) / Math.abs(e0));
      previousField = n;
    }
    expect(e0).toBeGreaterThan(0);
    expect(previousField).toBe(bufs[pdeCurrentBuffer('wave', steps)]);
    expect(worst).toBeLessThan(1e-4);
  });
});
