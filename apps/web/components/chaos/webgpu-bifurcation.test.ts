import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bifurcationRValue,
  compactBifurcationPoints,
  packBifurcationPoints,
} from './webgpu-bifurcation';

interface FakeBuffer {
  size: number;
  data: ArrayBuffer;
  destroyed: boolean;
  getMappedRange: () => ArrayBuffer;
  unmap: () => void;
  mapAsync: () => Promise<void>;
  destroy: () => void;
}

function installGPU(options: { failSubmit?: boolean } = {}) {
  const buffers: FakeBuffer[] = [];
  const device = {
    lost: new Promise(() => {}),
    limits: { maxStorageBufferBindingSize: 1 << 30, maxBufferSize: 1 << 30 },
    destroy: vi.fn(),
    createBuffer: ({ size }: { size: number }) => {
      const buffer: FakeBuffer = {
        size,
        data: new ArrayBuffer(size),
        destroyed: false,
        getMappedRange: () => buffer.data,
        unmap: () => {},
        mapAsync: async () => {},
        destroy: () => {
          buffer.destroyed = true;
        },
      };
      buffers.push(buffer);
      return buffer;
    },
    createShaderModule: () => ({}),
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createComputePipelineAsync: async () => {
      if (options.failSubmit) throw new Error('pipeline failed');
      return {};
    },
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({
      beginComputePass: () => ({
        setPipeline() {},
        setBindGroup() {},
        dispatchWorkgroups() {},
        end() {},
      }),
      copyBufferToBuffer: (src: FakeBuffer, _so: number, dst: FakeBuffer) => {
        new Uint8Array(dst.data).set(new Uint8Array(src.data));
      },
      finish: () => ({}),
    }),
    queue: { writeBuffer: () => {}, submit: () => {} },
  };
  const requestDevice = vi.fn(async () => device);
  const requestAdapter = vi.fn(async () => ({ requestDevice }));
  Object.assign(globalThis, {
    GPUBufferUsage: { UNIFORM: 1, STORAGE: 2, COPY_DST: 4, COPY_SRC: 8, MAP_READ: 16 },
    GPUShaderStage: { COMPUTE: 4 },
    GPUMapMode: { READ: 1 },
  });
  Object.defineProperty(globalThis.navigator, 'gpu', {
    configurable: true,
    value: { requestAdapter },
  });
  return { buffers, device, requestAdapter, requestDevice };
}

const PARAMS = { rMin: 0, rMax: 1, rSteps: 4, warmup: 2, plotPoints: 3, mapType: 'sine' } as const;

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  Reflect.deleteProperty(globalThis.navigator, 'gpu');
});

describe('bifurcation r-grid', () => {
  it('includes both ends and is evenly spaced', () => {
    const grid = Array.from({ length: 5 }, (_, i) => bifurcationRValue(2, 4, 5, i));
    expect(grid).toEqual([2, 2.5, 3, 3.5, 4]);
    expect(bifurcationRValue(2, 4, 1, 0)).toBe(2);
  });
});

describe('compactBifurcationPoints', () => {
  it('keeps a genuine (0, 0) point and drops NaN sentinel slots', () => {
    const raw = new Float32Array([
      0,
      0,
      Number.NaN,
      Number.NaN,
      1,
      0.5,
      2,
      Number.POSITIVE_INFINITY,
    ]);
    expect(Array.from(compactBifurcationPoints(raw))).toEqual([0, 0, 1, 0.5]);
  });

  it('packs point objects into interleaved pairs', () => {
    expect(
      Array.from(
        packBifurcationPoints([
          { r: 1, x: 2 },
          { r: 3, x: 4 },
        ]),
      ),
    ).toEqual([1, 2, 3, 4]);
  });
});

describe('computeBifurcationGPU', () => {
  it('returns null without WebGPU', async () => {
    const mod = await import('./webgpu-bifurcation');
    expect(await mod.computeBifurcationGPU(PARAMS)).toBeNull();
  });

  it('initialises the storage buffer with NaN and returns a Float32Array', async () => {
    const gpu = installGPU();
    const mod = await import('./webgpu-bifurcation');
    const result = await mod.computeBifurcationGPU(PARAMS);
    // Nothing runs on the fake device, so every slot is still the NaN sentinel.
    expect(result?.points).toBeInstanceOf(Float32Array);
    expect(result?.points.length).toBe(0);
    const storage = gpu.buffers.find((b) => b.size === 4 * 3 * 8 && b.data.byteLength > 0);
    expect(new Float32Array(storage?.data as ArrayBuffer).every(Number.isNaN)).toBe(true);
  });

  it('shares one adapter and device across calls and never destroys the device', async () => {
    const gpu = installGPU();
    const mod = await import('./webgpu-bifurcation');
    await mod.computeBifurcationGPU(PARAMS);
    await mod.computeBifurcationGPU(PARAMS);
    expect(gpu.requestAdapter).toHaveBeenCalledTimes(1);
    expect(gpu.requestDevice).toHaveBeenCalledTimes(1);
    expect(gpu.device.destroy).not.toHaveBeenCalled();
  });

  it('destroys every per-call buffer when a step throws', async () => {
    const gpu = installGPU({ failSubmit: true });
    const mod = await import('./webgpu-bifurcation');
    await expect(mod.computeBifurcationGPU(PARAMS)).rejects.toThrow('pipeline failed');
    expect(gpu.buffers.length).toBe(3);
    expect(gpu.buffers.every((b) => b.destroyed)).toBe(true);
    expect(gpu.device.destroy).not.toHaveBeenCalled();
  });

  it('falls back (null) when the buffer exceeds device limits', async () => {
    const gpu = installGPU();
    gpu.device.limits.maxStorageBufferBindingSize = 8;
    const mod = await import('./webgpu-bifurcation');
    expect(await mod.computeBifurcationGPU(PARAMS)).toBeNull();
    expect(gpu.buffers.length).toBe(0);
  });
});
