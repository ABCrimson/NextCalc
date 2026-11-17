import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cpuBatchVerify,
  emulateWgslBatchVerify,
  emulateWgslModPow,
  emulateWgslMulMod,
  referenceBatchVerify,
  type SchnorrRound,
} from './webgpu-zkp';

const P = 32_452_843;
const G = 5;

/** Reference modpow in BigInt — exact, independent of any u32 behaviour. */
function bigModPow(base: number, exp: number, mod: number): number {
  let result = 1n;
  let b = BigInt(base) % BigInt(mod);
  let e = BigInt(exp);
  const m = BigInt(mod);
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    e >>= 1n;
    b = (b * b) % m;
  }
  return Number(result);
}

/** Deterministic xorshift32 so failures are reproducible. */
function rng(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x;
  };
}

describe('WGSL modpow (u32 wrap-around emulation)', () => {
  it('mulmod matches BigInt for residues near the modulus, where a*b exceeds 2^32', () => {
    const next = rng(7);
    for (let i = 0; i < 500; i++) {
      const a = next() % P;
      const b = next() % P;
      expect(emulateWgslMulMod(a, b, P)).toBe(Number((BigInt(a) * BigInt(b)) % BigInt(P)));
    }
    // Largest modulus the kernel supports (m < 2^31): r + a stays below 2^32.
    const m = 2 ** 31 - 1;
    expect(emulateWgslMulMod(m - 1, m - 1, m)).toBe(1);
  });

  it('matches BigInt modpow for 5^e mod p over 200 random exponents', () => {
    const next = rng(0x9e3779b9);
    let matched = 0;
    for (let i = 0; i < 200; i++) {
      const e = (next() % 1_000_000) + 1;
      if (emulateWgslModPow(G, e, P) === bigModPow(G, e, P)) matched++;
    }
    expect(matched).toBe(200);
  });

  it('matches BigInt modpow at the operand extremes (base p-1, exp 2^32-1)', () => {
    expect(emulateWgslModPow(P - 1, 0xffff_ffff, P)).toBe(bigModPow(P - 1, 0xffff_ffff, P));
    expect(emulateWgslModPow(P - 2, P - 2, P)).toBe(bigModPow(P - 2, P - 2, P));
    // Fermat: a^(p-1) ≡ 1 (mod p) for prime p and a not divisible by p.
    expect(emulateWgslModPow(G, P - 1, P)).toBe(1);
    expect(emulateWgslModPow(123_456, 0, P)).toBe(1);
    expect(emulateWgslModPow(7, 3, 1)).toBe(0);
  });

  it('accepts every valid Schnorr transcript and agrees with cpuBatchVerify', () => {
    const next = rng(42);
    const rounds: SchnorrRound[] = [];
    for (let i = 0; i < 64; i++) {
      const x = (next() % 1_000_000) + 1;
      const r = (next() % 1_000_000) + 1;
      const c = (next() % 1_000_000) + 1;
      const s = Number((BigInt(r) + BigInt(c) * BigInt(x)) % BigInt(P - 1));
      const corrupt = i % 7 === 0;
      rounds.push({
        t: bigModPow(G, r, P),
        c,
        s: corrupt ? (s + 1) % P : s,
        y: bigModPow(G, x, P),
        g: G,
        p: P,
      });
    }
    const emulated = emulateWgslBatchVerify(rounds);
    expect(emulated).toEqual(referenceBatchVerify(rounds));
    expect(cpuBatchVerify(rounds).verified).toEqual(referenceBatchVerify(rounds));
    expect(emulated.filter((ok, i) => ok !== (i % 7 !== 0))).toHaveLength(0);
  });
});

function sampleRounds(count: number): SchnorrRound[] {
  const next = rng(99);
  return Array.from({ length: count }, (_, i) => {
    const x = (next() % 1_000_000) + 1;
    const r = (next() % 1_000_000) + 1;
    const c = (next() % 1_000_000) + 1;
    const s = Number((BigInt(r) + BigInt(c) * BigInt(x)) % BigInt(P - 1));
    return {
      t: bigModPow(G, r, P),
      c,
      s: i % 5 === 0 ? (s + 1) % P : s,
      y: bigModPow(G, x, P),
      g: G,
      p: P,
    };
  });
}

describe('cpuBatchVerify', () => {
  it('reports elapsedMs and agrees with the BigInt reference', () => {
    const rounds = sampleRounds(40);
    const res = cpuBatchVerify(rounds);
    expect(res.usedGPU).toBe(false);
    expect(res.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(res).not.toHaveProperty('gpuMs');
    expect(res.verified).toEqual(referenceBatchVerify(rounds));
    expect(res.verified.filter(Boolean)).toHaveLength(32);
  });
});

/** A fake navigator.gpu that counts acquisitions and answers every round with 1. */
function installFakeGpu(features: string[]) {
  const counts = { adapter: 0, device: 0, pipeline: 0, destroyedDevice: 0, submits: 0 };
  const requestedFeatures: string[][] = [];
  const buffer = (size: number) => {
    const data = new ArrayBuffer(size);
    new Uint32Array(data).fill(1);
    return {
      destroy: vi.fn(),
      mapAsync: vi.fn(async () => undefined),
      getMappedRange: () => data,
      unmap: vi.fn(),
    };
  };
  const device = {
    features: new Set(features),
    lost: new Promise(() => undefined),
    queue: { writeBuffer: vi.fn(), submit: vi.fn(() => void counts.submits++) },
    createBuffer: ({ size }: { size: number }) => buffer(size),
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createShaderModule: () => ({}),
    createComputePipelineAsync: async () => {
      counts.pipeline++;
      return {};
    },
    createBindGroup: () => ({}),
    createQuerySet: () => ({ destroy: vi.fn() }),
    createCommandEncoder: () => ({
      beginComputePass: () => ({
        setPipeline: vi.fn(),
        setBindGroup: vi.fn(),
        dispatchWorkgroups: vi.fn(),
        end: vi.fn(),
      }),
      copyBufferToBuffer: vi.fn(),
      resolveQuerySet: vi.fn(),
      finish: () => ({}),
    }),
    destroy: vi.fn(() => void counts.destroyedDevice++),
  };
  const gpu = {
    requestAdapter: async () => {
      counts.adapter++;
      return {
        features: new Set(features),
        requestDevice: async (d: { requiredFeatures?: string[] }) => {
          counts.device++;
          requestedFeatures.push(d.requiredFeatures ?? []);
          return device;
        },
      };
    },
  };
  vi.stubGlobal('navigator', { gpu });
  vi.stubGlobal('GPUBufferUsage', {
    STORAGE: 1,
    COPY_DST: 2,
    COPY_SRC: 4,
    MAP_READ: 8,
    QUERY_RESOLVE: 16,
  });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
  vi.stubGlobal('GPUShaderStage', { COMPUTE: 4 });
  return { counts, requestedFeatures };
}

describe('GPU acquisition', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('creates one adapter, device and pipeline for repeated calls and never destroys the device', async () => {
    vi.resetModules();
    const { counts } = installFakeGpu([]);
    const mod = await import('./webgpu-zkp');
    const first = await mod.gpuBatchVerify(sampleRounds(8));
    const second = await mod.gpuBatchVerify(sampleRounds(8));
    expect(await mod.isWebGPUAvailable()).toBe(true);
    expect(counts).toMatchObject({
      adapter: 1,
      device: 1,
      pipeline: 1,
      destroyedDevice: 0,
      submits: 2,
    });
    expect(first?.usedGPU).toBe(true);
    expect(first?.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(first?.kernelMs).toBeUndefined();
    expect(second?.verified).toHaveLength(8);
  });

  it('requests timestamp-query only when the adapter has it and reports kernelMs', async () => {
    vi.resetModules();
    const { requestedFeatures } = installFakeGpu(['timestamp-query']);
    const mod = await import('./webgpu-zkp');
    const res = await mod.gpuBatchVerify(sampleRounds(4));
    expect(requestedFeatures).toEqual([['timestamp-query']]);
    expect(res?.kernelMs).toBeGreaterThanOrEqual(0);
  });

  it('reports no GPU when navigator.gpu is absent', async () => {
    vi.resetModules();
    vi.stubGlobal('navigator', {});
    const mod = await import('./webgpu-zkp');
    expect(await mod.isWebGPUAvailable()).toBe(false);
    expect(await mod.gpuBatchVerify(sampleRounds(2))).toBeNull();
  });

  it('no longer exports gpuModExp', async () => {
    const mod = await import('./webgpu-zkp');
    expect(mod).not.toHaveProperty('gpuModExp');
  });
});
