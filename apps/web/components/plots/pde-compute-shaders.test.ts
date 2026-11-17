import { describe, expect, it } from 'vitest';
import {
  pdeBufferCount,
  pdeCurrentBuffer,
  pdeInitialBuffers,
  pdeStepBuffers,
  WAVE_DT,
  WAVE_MAX_R2,
  waveLeapfrogStep,
  waveR2,
} from './pde-compute-shaders';

/** Runs `steps` wave steps through the host's buffer schedule on the CPU. */
function runWave(u0: Float32Array, w: number, h: number, r2: number, steps: number) {
  const bufs = pdeInitialBuffers('wave', u0, w, h, r2);
  let maxAbs = 0;
  for (let s = 0; s < steps; s++) {
    const { prev, src, dst } = pdeStepBuffers('wave', s);
    const p = bufs[prev ?? -1];
    const c = bufs[src];
    const n = bufs[dst];
    if (!p || !c || !n) throw new Error('schedule references a missing buffer');
    waveLeapfrogStep(p, c, n, w, h, r2);
    for (const v of n) maxAbs = Math.max(maxAbs, Math.abs(v));
  }
  const cur = bufs[pdeCurrentBuffer('wave', steps)];
  if (!cur) throw new Error('no current buffer');
  return { field: cur, maxAbs };
}

/** Lowest Dirichlet eigenmode sin(πi/(W−1))·sin(πj/(H−1)) of the 5-point Laplacian. */
function mode(w: number, h: number): { u0: Float32Array; lambda: number } {
  const u0 = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      u0[j * w + i] = Math.sin((Math.PI * i) / (w - 1)) * Math.sin((Math.PI * j) / (h - 1));
    }
  }
  // −∇²_h of the mode = λ·mode, λ = 4sin²(kx/2) + 4sin²(ky/2) with dx = 1
  const lambda =
    4 * Math.sin(Math.PI / (2 * (w - 1))) ** 2 + 4 * Math.sin(Math.PI / (2 * (h - 1))) ** 2;
  return { u0, lambda };
}

describe('wave leapfrog buffer schedule', () => {
  it('rotates three distinct buffers through prev/curr/next', () => {
    expect(pdeBufferCount('wave')).toBe(3);
    for (let s = 0; s < 6; s++) {
      const { prev, src, dst } = pdeStepBuffers('wave', s);
      expect(new Set([prev, src, dst]).size).toBe(3);
      // the next step reads as prev what this step read as curr, and as curr what it wrote
      const after = pdeStepBuffers('wave', s + 1);
      expect(after.prev).toBe(src);
      expect(after.src).toBe(dst);
      expect(pdeCurrentBuffer('wave', s + 1)).toBe(dst);
    }
  });

  it('matches the discrete closed form u_n = cos(nθ)·u0 for an eigenmode released from rest', () => {
    const w = 24;
    const h = 20;
    const { u0, lambda } = mode(w, h);
    const r2 = waveR2(1);
    // leapfrog on an eigenmode: cos θ = 1 − r²λ/2; the seeded prev makes u_n = cos(nθ)·u0 exact
    const theta = Math.acos(1 - (r2 * lambda) / 2);
    const steps = 1000;
    const { field } = runWave(u0, w, h, r2, steps);
    const expected = Math.cos(steps * theta);
    const centre = (h >> 1) * w + (w >> 1);
    expect(field[centre]! / u0[centre]!).toBeCloseTo(expected, 3);
  });

  it('keeps the field bounded over 1000 steps at the largest allowed wave speed', () => {
    const w = 48;
    const h = 48;
    const u0 = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        u0[j * w + i] = Math.exp(-((i - 24) ** 2 + (j - 20) ** 2) / 8);
      }
    }
    const { maxAbs } = runWave(u0, w, h, waveR2(2), 1000);
    // the discrete energy is conserved, so |u| stays of the order of the initial amplitude
    expect(Number.isFinite(maxAbs)).toBe(true);
    expect(maxAbs).toBeLessThan(2);
  });
});

describe('wave time step', () => {
  it('stays inside the 2D CFL limit c·dt ≤ 1/√2 for every worksheet wave speed (c ≤ 2)', () => {
    expect(2 * WAVE_DT).toBeLessThanOrEqual(Math.SQRT1_2);
    expect(waveR2(2)).toBeLessThanOrEqual(0.5);
    expect(WAVE_MAX_R2).toBeLessThan(0.5);
    // a caller-supplied speed beyond the range is clamped, not unstable
    expect(waveR2(100)).toBe(WAVE_MAX_R2);
  });
});
