import { describe, expect, it } from 'vitest';
import { stepHeat3D } from './heat3d';
import { marchingCubes } from './marching-cubes';
import { stepWave3D, waveSubSteps } from './wave3d';

/** Fundamental Dirichlet mode sin(pi x/L) sin(pi y/L) sin(pi z/L) on an N^3 grid, L = N - 1. */
function fundamentalMode(N: number): Float32Array {
  const grid = new Float32Array(N * N * N);
  const L = N - 1;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      for (let k = 0; k < N; k++) {
        grid[i * N * N + j * N + k] =
          Math.sin((Math.PI * i) / L) * Math.sin((Math.PI * j) / L) * Math.sin((Math.PI * k) / L);
      }
    }
  }
  return grid;
}

function centerValue(grid: Float32Array, N: number): number {
  const c = (N - 1) / 2;
  return grid[c * N * N + c * N + c]!;
}

describe('stepHeat3D', () => {
  const N = 17;

  it('applies the requested diffusion by sub-stepping instead of clamping r', () => {
    // r = alpha*dt/dx^2 = 0.5 is above the FTCS limit; the exact decay of the
    // fundamental mode is exp(-3 pi^2 alpha t / L^2) with L = (N-1) dx.
    const alpha = 1;
    const dt = 0.5;
    const dx = 1;
    const out = stepHeat3D(fundamentalMode(N), N, alpha, dt, dx);
    const ratio = centerValue(out, N) / centerValue(fundamentalMode(N), N);
    const exact = Math.exp((-3 * Math.PI ** 2 * alpha * dt) / ((N - 1) * dx) ** 2);
    expect(ratio).toBeCloseTo(exact, 3);
  });

  it('matches the discrete FTCS eigenvalue for sub-stepped steps', () => {
    const r = 0.5;
    const n = Math.ceil(r / 0.16);
    const s = Math.sin(Math.PI / (2 * (N - 1)));
    const factor = (1 - 12 * (r / n) * s * s) ** n;
    const out = stepHeat3D(fundamentalMode(N), N, 1, r, 1);
    expect(centerValue(out, N) / centerValue(fundamentalMode(N), N)).toBeCloseTo(factor, 5);
  });

  it('writes into the caller-supplied buffer and leaves the input untouched', () => {
    const input = fundamentalMode(N);
    const snapshot = new Float32Array(input);
    const target = new Float32Array(N * N * N).fill(7);
    const out = stepHeat3D(input, N, 1, 0.1, 1, target);
    expect(out).toBe(target);
    expect(input).toEqual(snapshot);
    expect(out[0]).toBe(0);
    expect(out).toEqual(stepHeat3D(snapshot, N, 1, 0.1, 1));
  });
});

describe('stepWave3D', () => {
  const N = 17;

  it('stays stable and keeps the requested wave speed over chained frames above the CFL limit', () => {
    // c = dt = dx = 1 gives r^2 = 1, split into waveSubSteps = 2 leapfrog sweeps per frame.
    const M = 13;
    // Exact discrete frame frequency of the 2-sweep leapfrog: 2 - 2 cos(w h) = (r^2 / n^2) * 12 sin^2(pi / 24), h = 1 / n.
    const h = 1 / waveSubSteps(1, 1, 1);
    const omd = (2 * Math.asin(Math.sqrt(h * h * 12 * Math.sin(Math.PI / 24) ** 2) / 2)) / h;
    expect(waveSubSteps(1, 1, 1)).toBe(2);
    const mode = fundamentalMode(M);
    const run = (frames: number, start: Float32Array, startPrev: Float32Array) => {
      let prev = startPrev;
      let curr = start;
      let maxAbs = 0;
      let centreErr = 0;
      for (let f = 1; f <= frames; f++) {
        const nextPrev = new Float32Array(M * M * M);
        const next = stepWave3D(prev, curr, M, 1, 1, 1, new Float32Array(M * M * M), nextPrev);
        prev = nextPrev;
        curr = next;
        maxAbs = Math.max(maxAbs, ...curr.map(Math.abs));
        centreErr = Math.max(centreErr, Math.abs(centerValue(curr, M) - Math.cos(omd * f)));
      }
      return { maxAbs, centreErr };
    };
    const standing = run(
      200,
      mode,
      mode.map((v) => v * Math.cos(omd * h)),
    );
    expect(standing.centreErr).toBeLessThan(0.02);
    expect(standing.maxAbs).toBeLessThanOrEqual(1.01);

    const checker = new Float32Array(M * M * M);
    for (let i = 1; i < M - 1; i++)
      for (let j = 1; j < M - 1; j++)
        for (let k = 1; k < M - 1; k++) checker[i * M * M + j * M + k] = (i + j + k) % 2 ? 1 : -1;
    // A stable scheme only redistributes the energy of the truncated checkerboard (peak ~12.5
    // over 300 frames); the unstable reconstruction reached 1e11 and NaN.
    const rough = run(300, checker, checker).maxAbs;
    expect(Number.isFinite(rough)).toBe(true);
    expect(rough).toBeLessThan(15);
  });

  it('writes into the caller-supplied buffer and leaves its inputs untouched', () => {
    const mode = fundamentalMode(N);
    const prev = new Float32Array(mode);
    const prevSnapshot = new Float32Array(prev);
    const modeSnapshot = new Float32Array(mode);
    const target = new Float32Array(N * N * N).fill(3);
    const out = stepWave3D(prev, mode, N, 1, 0.3, 1, target);
    expect(out).toBe(target);
    expect(prev).toEqual(prevSnapshot);
    expect(mode).toEqual(modeSnapshot);
    expect(out).toEqual(stepWave3D(prevSnapshot, modeSnapshot, N, 1, 0.3, 1));
  });
});

describe('marchingCubes', () => {
  const N = 24;
  const center = (N - 1) / 2;
  const radius = 6;
  const field = new Float32Array(N * N * N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      for (let k = 0; k < N; k++) {
        field[i * N * N + j * N + k] = Math.hypot(i - center, j - center, k - center);
      }
    }
  }

  it('places every vertex on the sphere and returns exactly-sized typed arrays', () => {
    const mesh = marchingCubes(field, N, radius);
    expect(mesh.vertexCount).toBeGreaterThan(100);
    expect(mesh.vertexCount % 3).toBe(0);
    expect(mesh.positions.length).toBe(mesh.vertexCount * 3);
    expect(mesh.normals.length).toBe(mesh.vertexCount * 3);
    for (let v = 0; v < mesh.vertexCount; v++) {
      const d = Math.hypot(
        mesh.positions[3 * v]! - center,
        mesh.positions[3 * v + 1]! - center,
        mesh.positions[3 * v + 2]! - center,
      );
      expect(Math.abs(d - radius)).toBeLessThan(0.1);
    }
  });

  it('interpolates smooth unit normals that follow the analytic gradient', () => {
    const mesh = marchingCubes(field, N, radius);
    let minDot = 1;
    for (let v = 0; v < mesh.vertexCount; v++) {
      const rx = center - mesh.positions[3 * v]!;
      const ry = center - mesh.positions[3 * v + 1]!;
      const rz = center - mesh.positions[3 * v + 2]!;
      const rl = Math.hypot(rx, ry, rz);
      const nx = mesh.normals[3 * v]!;
      const ny = mesh.normals[3 * v + 1]!;
      const nz = mesh.normals[3 * v + 2]!;
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 4);
      minDot = Math.min(minDot, (nx * rx + ny * ry + nz * rz) / rl);
    }
    expect(minDot).toBeGreaterThan(0.999);
  });

  it('returns an empty mesh when the isovalue is outside the field range', () => {
    const mesh = marchingCubes(field, N, 1000);
    expect(mesh.vertexCount).toBe(0);
    expect(mesh.positions.length).toBe(0);
  });
});
