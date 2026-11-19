import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { type PlotThemeSpec, resolveTheme } from '../scene/theme';
import type {
  AxisConfig,
  Plot2DCartesianConfig,
  Plot2DParametricConfig,
  Plot2DPolarConfig,
  Plot2DRelationConfig,
  Plot2DVectorFieldConfig,
} from '../types/index';
import { createAndInitBest2DRenderer } from './index';
import { WebGL2DRenderer } from './webgl-2d';
import { WebGPU2DRenderer } from './webgpu-2d';

/**
 * A recording stand-in for the WebGPU API: enough of GPUDevice, GPUQueue,
 * GPUCommandEncoder, GPURenderPassEncoder and GPUCanvasContext for
 * WebGPU2DRenderer to initialise and encode frames, with every buffer write
 * and draw call captured for assertions. A draw records the points uploaded
 * to the vertex buffer in slot 0 (`vertices`, `pointCount`) and its instance
 * count: a line draw is six vertices per segment instance.
 */
interface MockBuffer {
  label: string;
  size: number;
  destroy: () => void;
}

interface DrawRecord {
  pipeline: string;
  vertexCount: number;
  instanceCount: number;
  /** The points written to the slot-0 vertex buffer, `[x, y, ...]`. */
  vertices: Float32Array;
  pointCount: number;
  clearValue: GPUColorDict | undefined;
}

/** The descriptor fields the fake device's `create*` mocks and the tests read. */
interface LabelledDescriptor {
  label?: string;
}

interface BindGroupLayoutDescriptor extends LabelledDescriptor {
  entries: { buffer?: { minBindingSize?: number; hasDynamicOffset?: boolean } }[];
}

interface TextureDescriptor extends LabelledDescriptor {
  size: { depthOrArrayLayers: number };
}

interface PipelineDescriptor {
  label: string;
  primitive: { topology: string };
}

interface DeviceRequest {
  requiredLimits?: unknown;
}

/** Returns the arguments of the n-th call of a mock; fails with a clear error when it never happened. */
function callArgs<Args extends unknown[]>(mock: { mock: { calls: Args[] } }, n = 0): Args {
  const args = mock.mock.calls.at(n);
  if (args === undefined) {
    throw new Error(`expected mock call #${n} to exist, found ${mock.mock.calls.length} calls`);
  }
  return args;
}

interface GpuHarness {
  device: ReturnType<typeof makeDevice>;
  adapter: {
    requestDevice: Mock<(descriptor?: DeviceRequest) => Promise<ReturnType<typeof makeDevice>>>;
  };
  requestAdapter: ReturnType<typeof vi.fn>;
  context: { configure: ReturnType<typeof vi.fn>; unconfigure: ReturnType<typeof vi.fn> };
  canvas: HTMLCanvasElement;
  getContext: ReturnType<typeof vi.fn>;
  calls: string[];
  sceneWrites: Float32Array[];
  draws: DrawRecord[];
}

interface DeviceOptions {
  lost?: Promise<GPUDeviceLostInfo>;
  pipelineAsyncError?: Error;
  scopeError?: { message: string } | null;
  calls: string[];
  sceneWrites: Float32Array[];
  draws: DrawRecord[];
}

function makeDevice(opts: DeviceOptions) {
  const vertexData = new Map<MockBuffer, Float32Array>();
  const buffer = (desc: { label?: string; size: number }): MockBuffer => ({
    label: desc.label ?? '',
    size: desc.size,
    destroy: vi.fn(),
  });
  const passthrough = <T>(desc: T): T => desc;

  return {
    lost: opts.lost ?? new Promise<GPUDeviceLostInfo>(() => {}),
    destroy: vi.fn(),
    addEventListener: vi.fn((type: string) => opts.calls.push(`addEventListener:${type}`)),
    pushErrorScope: vi.fn((filter: string) => opts.calls.push(`pushErrorScope:${filter}`)),
    popErrorScope: vi.fn(async () => {
      opts.calls.push('popErrorScope');
      return opts.scopeError ?? null;
    }),
    createBuffer: vi.fn(buffer),
    createBindGroupLayout: vi.fn((desc: BindGroupLayoutDescriptor) => desc),
    createBindGroup: vi.fn((desc: LabelledDescriptor) => desc),
    createPipelineLayout: vi.fn(passthrough),
    createShaderModule: vi.fn(passthrough),
    createTexture: vi.fn((_desc: TextureDescriptor) => ({
      createView: () => ({}),
      destroy: vi.fn(),
    })),
    createRenderPipeline: vi.fn((desc: { label: string }) => {
      opts.calls.push(`createRenderPipeline:${desc.label}`);
      return { label: desc.label };
    }),
    createRenderPipelineAsync: vi.fn(async (desc: PipelineDescriptor) => {
      opts.calls.push(`createRenderPipelineAsync:${desc.label}`);
      if (opts.pipelineAsyncError) throw opts.pipelineAsyncError;
      return { label: desc.label };
    }),
    queue: {
      writeBuffer: vi.fn(
        (target: MockBuffer, _offset: number, data: ArrayBuffer | ArrayBufferView) => {
          const bytes = ArrayBuffer.isView(data)
            ? (data.buffer as ArrayBuffer).slice(data.byteOffset, data.byteOffset + data.byteLength)
            : data.slice(0);
          const copy = new Float32Array(bytes);
          if (target.label === 'SceneUniforms') opts.sceneWrites.push(copy);
          else vertexData.set(target, copy);
        },
      ),
      writeTexture: vi.fn(),
      submit: vi.fn(),
    },
    createCommandEncoder: vi.fn(() => {
      let pipeline = '';
      let vertexBuffer: MockBuffer | undefined;
      return {
        beginRenderPass: vi.fn((desc: { colorAttachments: { clearValue?: GPUColorDict }[] }) => ({
          setPipeline: (p: { label: string }) => {
            pipeline = p.label;
          },
          setBindGroup: vi.fn(),
          setVertexBuffer: (slot: number, b: MockBuffer) => {
            if (slot === 0) vertexBuffer = b;
          },
          draw: (vertexCount: number, instanceCount = 1) => {
            const data = (vertexBuffer && vertexData.get(vertexBuffer)) ?? new Float32Array(0);
            opts.draws.push({
              pipeline,
              vertexCount,
              instanceCount,
              vertices: data.slice(),
              pointCount: data.length / 2,
              clearValue: desc.colorAttachments[0]?.clearValue,
            });
          },
          end: vi.fn(),
        })),
        finish: vi.fn(() => ({})),
      };
    }),
  };
}

function installGpu(
  overrides: Partial<Pick<DeviceOptions, 'lost' | 'pipelineAsyncError' | 'scopeError'>> & {
    configureThrows?: boolean;
  } = {},
): GpuHarness {
  const calls: string[] = [];
  const sceneWrites: Float32Array[] = [];
  const draws: DrawRecord[] = [];
  const device = makeDevice({ ...overrides, calls, sceneWrites, draws });

  const context = {
    configure: vi.fn(() => {
      calls.push('configure');
      if (overrides.configureThrows) throw new Error('configure failed');
    }),
    unconfigure: vi.fn(),
    getCurrentTexture: vi.fn(() => ({ createView: () => ({}) })),
  };

  const getContext = vi.fn((kind: string) => {
    calls.push(`getContext:${kind}`);
    return kind === 'webgpu' ? context : null;
  });
  const canvas = { width: 800, height: 600, getContext } as unknown as HTMLCanvasElement;

  const adapter = { requestDevice: vi.fn(async (_descriptor?: DeviceRequest) => device) };
  const requestAdapter = vi.fn(async () => adapter);
  Object.defineProperty(navigator, 'gpu', {
    configurable: true,
    value: {
      requestAdapter,
      getPreferredCanvasFormat: () => 'bgra8unorm',
    },
  });
  vi.stubGlobal('GPUBufferUsage', {
    MAP_READ: 1,
    MAP_WRITE: 2,
    COPY_SRC: 4,
    COPY_DST: 8,
    INDEX: 16,
    VERTEX: 32,
    UNIFORM: 64,
    STORAGE: 128,
  });
  vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
  vi.stubGlobal('GPUTextureUsage', {
    COPY_SRC: 1,
    COPY_DST: 2,
    TEXTURE_BINDING: 4,
    STORAGE_BINDING: 8,
    RENDER_ATTACHMENT: 16,
  });

  return {
    device,
    adapter,
    requestAdapter,
    context,
    canvas,
    getContext,
    calls,
    sceneWrites,
    draws,
  };
}

const axis: AxisConfig = {
  label: '',
  min: -10,
  max: 10,
  scale: 'linear',
  grid: { enabled: true, majorStep: 1, color: '#334155', opacity: 0.3 },
  ticks: { enabled: false, format: String },
};

function cartesian(viewport: Plot2DCartesianConfig['viewport']): Plot2DCartesianConfig {
  return {
    type: '2d-cartesian',
    functions: [{ fn: (x: number) => x }],
    viewport,
    xAxis: axis,
    yAxis: axis,
  } as unknown as Plot2DCartesianConfig;
}

beforeEach(() => {
  vi.spyOn(console, 'debug').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'gpu');
});

describe('WebGPU2DRenderer scene uniforms (plot-engine-01)', () => {
  it('writes the MVP of the current call before the first frame is encoded', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render(cartesian({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 }));

    expect(gpu.sceneWrites).toHaveLength(1);
    const mvp = gpu.sceneWrites[0]!;
    // Viewport [-10, 10] x [-5, 5] maps to clip space with scale 2/20 and 2/10.
    expect(mvp[0]).toBeCloseTo(0.1, 6);
    expect(mvp[5]).toBeCloseTo(0.2, 6);
    expect(mvp[12]).toBeCloseTo(0, 6);
    expect(mvp[13]).toBeCloseTo(0, 6);
  });

  it('uses the viewport of each render call, not the previous one', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render(cartesian({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 }));
    renderer.render(cartesian({ xMin: 0, xMax: 4, yMin: 0, yMax: 2 }));

    const mvp = gpu.sceneWrites[gpu.sceneWrites.length - 1]!;
    // x in [0, 4] -> scale 0.5, y in [0, 2] -> scale 1. Vertices are uploaded
    // relative to the viewport centre, so the matrix carries no offset (plot-engine-31).
    expect(mvp[0]).toBeCloseTo(0.5, 6);
    expect(mvp[5]).toBeCloseTo(1, 6);
    expect(mvp[12]).toBeCloseTo(0, 6);
    expect(mvp[13]).toBeCloseTo(0, 6);
  });

  it('derives the polar frame from rRange and center', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-polar',
      functions: [{ fn: () => 1 }],
      thetaRange: { min: 0, max: 2 * Math.PI },
      rRange: { min: 0, max: 4 },
      center: { x: 1, y: 0 },
    } as unknown as Plot2DPolarConfig);

    const mvp = gpu.sceneWrites[gpu.sceneWrites.length - 1]!;
    // The 800x600 canvas is 4:3, so the x half-width grows to 4 * 4/3 around
    // the center: x in [1 - 16/3, 1 + 16/3] -> scale 3/16; y in [-4, 4] ->
    // scale 0.25 (plot-engine-17). The offset lives in the vertices, not the
    // matrix (plot-engine-31).
    expect(mvp[0]).toBeCloseTo(3 / 16, 6);
    expect(mvp[5]).toBeCloseTo(0.25, 6);
    expect(mvp[12]).toBeCloseTo(0, 6);
    expect(mvp[13]).toBeCloseTo(0, 6);
  });
});

describe('WebGPU2DRenderer initialisation order (plot-engine-04)', () => {
  it('builds every pipeline asynchronously inside a validation scope before taking the canvas context', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    expect(gpu.device.createRenderPipeline).not.toHaveBeenCalled();
    const firstPipeline = gpu.calls.findIndex((c) => c.startsWith('createRenderPipelineAsync'));
    const push = gpu.calls.indexOf('pushErrorScope:validation');
    const pop = gpu.calls.indexOf('popErrorScope');
    const ctx = gpu.calls.indexOf('getContext:webgpu');
    expect(push).toBeGreaterThanOrEqual(0);
    expect(push).toBeLessThan(firstPipeline);
    expect(firstPipeline).toBeLessThan(pop);
    expect(pop).toBeLessThan(ctx);
    expect(gpu.calls).toContain('addEventListener:uncapturederror');
  });

  it('rejects without touching the canvas when a pipeline fails to build', async () => {
    const gpu = installGpu({ pipelineAsyncError: new Error('bad WGSL') });
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await expect(renderer.initialize()).rejects.toThrow('bad WGSL');
    expect(gpu.getContext).not.toHaveBeenCalled();
  });

  it('rejects without touching the canvas when the validation scope reports an error', async () => {
    const gpu = installGpu({ scopeError: { message: 'invalid bind group layout' } });
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await expect(renderer.initialize()).rejects.toThrow('invalid bind group layout');
    expect(gpu.getContext).not.toHaveBeenCalled();
  });

  it('draws grid lines with pipelines built at initialisation, not mid-frame', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    const builtAtInit = gpu.device.createRenderPipelineAsync.mock.calls.length;

    renderer.render(cartesian({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 }));

    expect(gpu.device.createRenderPipelineAsync).toHaveBeenCalledTimes(builtAtInit);
    expect(gpu.device.createRenderPipeline).not.toHaveBeenCalled();
    expect(gpu.draws.some((d) => d.pipeline === 'grid-list')).toBe(true);
  });
});

describe('createAndInitBest2DRenderer fallback canvas (plot-engine-04)', () => {
  it('leaves the canvas free for the next backend when WebGPU fails before taking a context', async () => {
    const gpu = installGpu({ pipelineAsyncError: new Error('bad WGSL') });
    const ctx2d = {} as CanvasRenderingContext2D;
    gpu.getContext.mockImplementation((kind: string) => {
      gpu.calls.push(`getContext:${kind}`);
      return kind === '2d' ? ctx2d : null;
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const renderer = await createAndInitBest2DRenderer(gpu.canvas);

    expect(renderer.backend).toBe('canvas2d');
    expect(gpu.calls).not.toContain('getContext:webgpu');
    expect(gpu.calls).toContain('getContext:webgl2');
  });

  it('moves to a fresh canvas when a backend failed after taking the context', async () => {
    const gpu = installGpu({ configureThrows: true });
    const fresh = {
      width: 800,
      height: 600,
      getContext: vi.fn((kind: string) =>
        kind === '2d' ? ({} as CanvasRenderingContext2D) : null,
      ),
    } as unknown as HTMLCanvasElement;
    const createFallbackCanvas = vi.fn(() => fresh);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const renderer = await createAndInitBest2DRenderer(gpu.canvas, { createFallbackCanvas });

    expect(gpu.calls).toContain('getContext:webgpu');
    expect(createFallbackCanvas).toHaveBeenCalledTimes(1);
    expect(createFallbackCanvas).toHaveBeenCalledWith(gpu.canvas);
    expect(renderer.canvas).toBe(fresh);
    expect(renderer.backend).toBe('canvas2d');
    // The tainted canvas is never handed to another backend.
    expect(gpu.calls.filter((c) => c.startsWith('getContext:'))).toEqual(['getContext:webgpu']);
  });

  describe('when WebGL2 fails after taking the webgl2 context', () => {
    function spentWebGLCanvas() {
      // No-op WebGL2 context: every property is a function returning undefined.
      const gl: object = new Proxy(
        {},
        { get: (_target, prop) => (prop === 'then' ? undefined : () => undefined) },
      );
      const getContext = vi.fn((kind: string) => (kind === 'webgl2' ? gl : null));
      const canvas = { width: 800, height: 600, getContext } as unknown as HTMLCanvasElement;
      // compileShaders is private; Vitest's spyOn accepts private method keys, and no public API reaches the step this test fails.
      vi.spyOn(WebGL2DRenderer.prototype, 'compileShaders').mockRejectedValue(new Error('link'));
      vi.spyOn(console, 'error').mockImplementation(() => {});
      return { canvas, getContext };
    }

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('hands the next backend a fresh canvas from createFallbackCanvas', async () => {
      const { canvas } = spentWebGLCanvas();
      const fresh = {
        width: 800,
        height: 600,
        getContext: vi.fn((kind: string) =>
          kind === '2d' ? ({} as CanvasRenderingContext2D) : null,
        ),
      } as unknown as HTMLCanvasElement;
      const createFallbackCanvas = vi.fn(() => fresh);

      const renderer = await createAndInitBest2DRenderer(canvas, { createFallbackCanvas });

      expect(createFallbackCanvas).toHaveBeenCalledTimes(1);
      expect(createFallbackCanvas).toHaveBeenCalledWith(canvas);
      expect(renderer.backend).toBe('canvas2d');
      expect(renderer.canvas).toBe(fresh);
    });

    it('rejects without asking the spent canvas for a 2d context when no callback is given', async () => {
      const { canvas, getContext } = spentWebGLCanvas();

      await expect(createAndInitBest2DRenderer(canvas)).rejects.toThrow('no createFallbackCanvas');
      expect(getContext).toHaveBeenCalledWith('webgl2', expect.anything());
      expect(getContext).not.toHaveBeenCalledWith('2d');
      expect(getContext).not.toHaveBeenCalledWith('2d', expect.anything());
    });
  });
});

describe('WebGPU2DRenderer curve gaps (plot-engine-09)', () => {
  const curveDraws = (draws: DrawRecord[]) => draws.filter((d) => d.pipeline === 'cartesian-line');

  it('draws each finite run of a polar curve as its own strip', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-polar',
      // r is undefined on (1, 2): the curve has two separate arcs.
      functions: [{ fn: (t: number) => (t < 1 || t > 2 ? 1 : Number.NaN) }],
      thetaRange: { min: 0, max: 3 },
      rRange: { min: 0, max: 2 },
    } as unknown as Plot2DPolarConfig);

    const strips = curveDraws(gpu.draws);
    expect(strips).toHaveLength(2);
    // No strip spans the gap: every vertex of the first arc has theta < 1.
    const first = strips[0]!.vertices;
    for (let k = 0; k < first.length; k += 2) {
      expect(Math.atan2(first[k + 1]!, first[k]!)).toBeLessThan(1 + 1e-6);
    }
  });

  it('draws each finite run of a parametric curve as its own strip', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-parametric',
      functions: [
        {
          x: (t: number) => t,
          // y is undefined for |t| < 0.5, and the function throws at t > 1.9.
          y: (t: number) => {
            if (t > 1.9) throw new Error('domain');
            return Math.log(Math.abs(t) - 0.5);
          },
        },
      ],
      tRange: { min: -2, max: 2 },
      viewport: { xMin: -2, xMax: 2, yMin: -3, yMax: 3 },
    } as unknown as Plot2DParametricConfig);

    const strips = curveDraws(gpu.draws);
    expect(strips).toHaveLength(2);
    for (const strip of strips) {
      const xs = Array.from(strip.vertices.filter((_, k) => k % 2 === 0));
      // Each strip stays on one side of the gap.
      expect(new Set(xs.map((x) => Math.sign(x))).size).toBe(1);
    }
  });
});

describe('WebGPU2DRenderer device-loss recovery (plot-engine-13)', () => {
  const lostInfo = (reason: GPUDeviceLostReason): GPUDeviceLostInfo =>
    ({ reason, message: 'simulated' }) as GPUDeviceLostInfo;

  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  const frame = cartesian({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 });

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('destroys the replacement device when dispose() lands while recovery awaits it', async () => {
    const lost = deferred<GPUDeviceLostInfo>();
    const gpu = installGpu({ lost: lost.promise });
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    expect(gpu.context.configure).toHaveBeenCalledTimes(1);

    // Recovery stalls on requestDevice; dispose() runs meanwhile.
    const deviceGate = deferred<ReturnType<typeof makeDevice>>();
    gpu.adapter.requestDevice.mockImplementationOnce(() => deviceGate.promise);
    const replacement = makeDevice({
      calls: gpu.calls,
      sceneWrites: gpu.sceneWrites,
      draws: gpu.draws,
    });

    lost.resolve(lostInfo('unknown'));
    await vi.waitFor(() => expect(gpu.adapter.requestDevice).toHaveBeenCalledTimes(2));
    renderer.dispose();
    deviceGate.resolve(replacement);

    await vi.waitFor(() => expect(replacement.destroy).toHaveBeenCalledTimes(1));
    // The disposed renderer never re-armed itself: no second configure, no render.
    expect(gpu.context.configure).toHaveBeenCalledTimes(1);
    expect(replacement.addEventListener).not.toHaveBeenCalled();
    expect(() => renderer.render(frame)).toThrow('not initialized');
  });

  it('redraws the last config itself once the device is recovered', async () => {
    const lost = deferred<GPUDeviceLostInfo>();
    const gpu = installGpu({ lost: lost.promise });
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    renderer.render(frame);
    const drawsBefore = gpu.draws.length;
    expect(drawsBefore).toBeGreaterThan(0);

    // The recovered device draws into the shared recording harness.
    const replacement = makeDevice({
      calls: gpu.calls,
      sceneWrites: gpu.sceneWrites,
      draws: gpu.draws,
    });
    gpu.adapter.requestDevice.mockResolvedValueOnce(replacement);
    lost.resolve(lostInfo('unknown'));

    await vi.waitFor(() => expect(gpu.draws.length).toBeGreaterThan(drawsBefore));
    expect(replacement.queue.submit).toHaveBeenCalled();
  });
});

describe('WebGPU2DRenderer frames requested while the device is lost (plot-engine-13)', () => {
  it('redraws the newest config, not the one rendered before the loss', async () => {
    let resolveLost!: (info: GPUDeviceLostInfo) => void;
    const lost = new Promise<GPUDeviceLostInfo>((r) => {
      resolveLost = r;
    });
    const gpu = installGpu({ lost });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render(cartesian({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 }));
    expect(gpu.sceneWrites[gpu.sceneWrites.length - 1]![0]).toBeCloseTo(0.1, 6);

    let resolveDevice!: (device: ReturnType<typeof makeDevice>) => void;
    gpu.adapter.requestDevice.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolveDevice = r;
        }),
    );
    resolveLost({ reason: 'unknown', message: 'simulated' } as GPUDeviceLostInfo);
    await vi.waitFor(() => expect(gpu.adapter.requestDevice).toHaveBeenCalledTimes(2));

    // Recovery is in flight and the context is released: the frame is parked.
    expect(() =>
      renderer.render(cartesian({ xMin: -2, xMax: 2, yMin: -5, yMax: 5 })),
    ).not.toThrow();

    const writesBefore = gpu.sceneWrites.length;
    resolveDevice(makeDevice({ calls: gpu.calls, sceneWrites: gpu.sceneWrites, draws: gpu.draws }));
    await vi.waitFor(() => expect(gpu.sceneWrites.length).toBeGreaterThan(writesBefore));
    expect(gpu.sceneWrites[gpu.sceneWrites.length - 1]![0]).toBeCloseTo(0.5, 6);
  });
});

describe('WebGPU2DRenderer vector field batching (plot-engine-14)', () => {
  it('strokes every arrow in one line-list draw', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-vector-field',
      field: { x: () => 1, y: () => 0 },
      viewport: { xMin: 0, xMax: 4, yMin: 0, yMax: 4 },
      resolution: { x: 4, y: 4 },
    } as unknown as Plot2DVectorFieldConfig);

    const arrows = gpu.draws.filter((d) => d.pipeline === 'cartesian-line-list');
    expect(arrows).toHaveLength(1);
    // (4 + 1)^2 arrows, six line-list points (three segment instances) each.
    expect(arrows[0]!.pointCount).toBe(25 * 6);
    expect(arrows[0]!.instanceCount).toBe(25 * 3);
    // The first arrow's shaft starts at the first grid point (0, 0), which is
    // (-2, -2) relative to the viewport centre (plot-engine-31).
    expect(Array.from(arrows[0]!.vertices.slice(0, 2))).toEqual([-2, -2]);
    expect(renderer.getMetrics().drawCalls).toBe(1);
  });
});

describe('WebGPU2DRenderer region field textures (plot-engine-15, plot-engine-16)', () => {
  const resolution = { x: 4, y: 4 };
  const viewport = { xMin: 0, xMax: 4, yMin: 0, yMax: 20 };

  const regionConfig = (
    relations: Plot2DRelationConfig['relations'],
    combine?: 'intersection',
  ): Plot2DRelationConfig => ({
    type: '2d-relation',
    relations,
    ...(combine ? { combine } : {}),
    viewport,
    resolution,
  });

  const regionBindGroups = (gpu: GpuHarness) =>
    gpu.device.createBindGroup.mock.calls.filter(([desc]) => desc.label === 'region-bind-group');
  const fieldTextures = (gpu: GpuHarness) =>
    gpu.device.createTexture.mock.calls.filter(([desc]) => desc.label === 'relation-fields');

  it('uploads each field set once and reuses its texture and bind group across frames', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    const config = regionConfig([{ field: (_x, y) => y - 3, op: '>' }]);

    renderer.render(config);
    renderer.render(config);
    renderer.render(config);

    expect(fieldTextures(gpu)).toHaveLength(1);
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    expect(regionBindGroups(gpu)).toHaveLength(1);
    expect(gpu.draws.filter((d) => d.pipeline === 'region-fill')).toHaveLength(3);
    // The cached texture outlives the frame.
    const texture = gpu.device.createTexture.mock.results[0]!.value as { destroy: () => void };
    expect(texture.destroy).not.toHaveBeenCalled();
  });

  it('rewrites the region uniforms when only the style changes', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    const field = (_x: number, y: number) => y - 3;

    renderer.render(
      regionConfig([{ field, op: '>', style: { fill: { color: '#ff0000', opacity: 0.2 } } }]),
    );
    renderer.render(
      regionConfig([{ field, op: '>', style: { fill: { color: '#ff0000', opacity: 0.6 } } }]),
    );

    expect(fieldTextures(gpu)).toHaveLength(1);
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    const uniformWrites = gpu.device.queue.writeBuffer.mock.calls.filter(
      ([target]) => target.label === 'region-uniforms',
    );
    const alphaOf = (call: unknown[]) => new Float32Array(call[2] as ArrayBuffer)[3]!;
    expect(alphaOf(uniformWrites[uniformWrites.length - 1]!)).toBeCloseTo(0.6, 6);
    expect(alphaOf(uniformWrites[0]!)).toBeCloseTo(0.2, 6);
  });

  it('destroys cached field textures on dispose', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    renderer.render(regionConfig([{ field: (_x, y) => y - 3, op: '>' }]));
    const texture = gpu.device.createTexture.mock.results[0]!.value as { destroy: () => void };

    renderer.dispose();

    expect(texture.destroy).toHaveBeenCalledTimes(1);
  });

  it('intersects more than 8 relations on the CPU instead of dropping the extras', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    // y > i for i = 0..8 (nine relations) and x < 100 - 98 = x < 2 via -x.
    const relations: Plot2DRelationConfig['relations'] = [];
    for (let i = 0; i <= 8; i++) relations.push({ field: (_x, y) => y - i, op: '>' });
    relations.push({ field: (x) => x, op: '<' });

    renderer.render(regionConfig(relations, 'intersection'));

    const textures = fieldTextures(gpu);
    expect(textures).toHaveLength(1);
    expect(textures[0]![0].size.depthOrArrayLayers).toBe(1);
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);

    // One combined layer holds min over (y - i) and (-x) — here at x = 2, y = 10.
    const staging = gpu.device.queue.writeTexture.mock.calls[0]![1] as Float32Array;
    const floatsPerRow = 64; // 5 columns * 4 bytes padded to 256 bytes
    const expected = Math.min(...Array.from({ length: 9 }, (_, i) => 10 - i), -2);
    expect(staging[2 * floatsPerRow + 2]).toBeCloseTo(expected, 6);
    expect(expected).toBe(-2);

    const uniforms = gpu.device.queue.writeBuffer.mock.calls.find(
      ([target]) => target.label === 'region-uniforms',
    );
    if (uniforms === undefined) {
      throw new Error('expected a region-uniforms buffer write');
    }
    const u32 = new Uint32Array(uniforms[2] as ArrayBuffer);
    const f32 = new Float32Array(uniforms[2] as ArrayBuffer);
    expect(u32[10]).toBe(1); // one layer
    expect(f32[12]).toBe(1); // dir already applied to the combined grid
  });

  it('defers destroying an evicted entry that this frame already bound', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    // 17 ungrouped relations make 17 layer sets in one frame, past the 16-entry cache.
    const relations: Plot2DRelationConfig['relations'] = [];
    for (let i = 0; i < 17; i++) relations.push({ field: (_x, y) => y - i, op: '>' });

    type Destroyable = { destroy: ReturnType<typeof vi.fn> };
    const labelled = (
      factory: { mock: { calls: unknown[][]; results: { value: unknown }[] } },
      label: string,
    ) =>
      factory.mock.calls
        .map((c, k) => ({
          label: (c[0] as { label?: string }).label,
          res: factory.mock.results[k]!.value as Destroyable,
        }))
        .filter((x) => x.label === label)
        .map((x) => x.res);

    let destroyedAtSubmit = -1;
    gpu.device.queue.submit.mockImplementation(() => {
      const all = [
        ...labelled(gpu.device.createTexture, 'relation-fields'),
        ...labelled(gpu.device.createBuffer, 'region-uniforms'),
      ];
      destroyedAtSubmit = all.filter((r) => r.destroy.mock.calls.length > 0).length;
    });

    renderer.render(regionConfig(relations));

    expect(fieldTextures(gpu)).toHaveLength(17);
    expect(destroyedAtSubmit).toBe(0);
    const destroyed = labelled(gpu.device.createTexture, 'relation-fields').filter(
      (r) => r.destroy.mock.calls.length > 0,
    );
    expect(destroyed).toHaveLength(1);
  });

  it('keeps up to 8 relations as separate GPU layers', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    const relations: Plot2DRelationConfig['relations'] = [];
    for (let i = 0; i < 8; i++) relations.push({ field: (_x, y) => y - i, op: '>' });

    renderer.render(regionConfig(relations, 'intersection'));

    expect(fieldTextures(gpu)[0]![0].size.depthOrArrayLayers).toBe(8);
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(8);
  });
});

describe('WebGPU2DRenderer relative-to-centre vertices (plot-engine-31)', () => {
  it('keeps deep-zoom curves distinct instead of collapsing onto f32 steps', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    // x ~ 1000 over a width of 1e-4: the f32 spacing there (6.1e-5) is larger
    // than a sample step (1e-7), so absolute f32 vertices would collapse onto
    // two or three values.
    renderer.render({
      type: '2d-parametric',
      functions: [{ x: (t: number) => 1000 + t, y: (t: number) => t }],
      tRange: { min: -5e-5, max: 5e-5 },
      viewport: { xMin: 1000 - 5e-5, xMax: 1000 + 5e-5, yMin: -5e-5, yMax: 5e-5 },
    } as unknown as Plot2DParametricConfig);

    const strip = gpu.draws.find((d) => d.pipeline === 'cartesian-line');
    expect(strip).toBeDefined();
    const xs = Array.from(strip!.vertices.filter((_, k) => k % 2 === 0));
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(5e-5 * (1 + 1e-6));
    expect(new Set(xs).size).toBeGreaterThan(500);
    // Relative x tracks the f64 offset within f32 precision of the offset itself.
    expect(xs[0]).toBeCloseTo(-5e-5, 9);
    expect(xs[xs.length - 1]).toBeCloseTo(5e-5, 9);
  });

  it('draws the region-fill quad relative to the viewport centre', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-relation',
      relations: [{ field: (_x: number, y: number) => y - 1e6, op: '>' }],
      viewport: { xMin: 1000, xMax: 1004, yMin: 1e6 - 1, yMax: 1e6 + 3 },
      resolution: { x: 4, y: 4 },
    } as Plot2DRelationConfig);

    const quad = gpu.draws.find((d) => d.pipeline === 'region-fill');
    expect(quad).toBeDefined();
    expect(Array.from(quad!.vertices.slice(0, 4))).toEqual([-2, -2, 2, -2]);
    // The shader's viewportMin uniform is relative to the same centre.
    const uniforms = gpu.device.queue.writeBuffer.mock.calls
      .filter(([target]) => target.label === 'region-uniforms')
      .map((call: unknown[]) => new Float32Array(call[2] as ArrayBuffer));
    expect(Array.from(uniforms[0]!.slice(4, 8))).toEqual([-2, -2, 4, 4]);
  });
});

describe('WebGPU2DRenderer pipelines and draw uniforms (plot-engine-27)', () => {
  it('builds no polar-line pipeline: polar curves are converted on the CPU', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    expect(gpu.calls.filter((c) => c.includes('polar-line'))).toEqual([]);
  });

  it('binds a draw uniform block of colour, line width and feather', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    const layouts = gpu.device.createBindGroupLayout.mock.calls.map(
      ([desc]) => desc.entries[0]?.buffer,
    );
    const draw = layouts.find(
      (b: { hasDynamicOffset?: boolean } | undefined) => b?.hasDynamicOffset,
    );
    expect(draw?.minBindingSize).toBe(32);
  });
});

describe('WebGPU2DRenderer grid lines (plot-engine-10)', () => {
  /** gridLines returns at most maxLines + 1 = 201 positions per axis, two vertices each. */
  const GRID_VERTEX_BOUND = 2 * (200 + 1) * 2;

  const gridDraws = (draws: DrawRecord[]) => draws.filter((d) => d.pipeline === 'grid-list');
  const gridVertexCount = (draws: DrawRecord[]) =>
    gridDraws(draws).reduce((sum, d) => sum + d.pointCount, 0);

  function withSteps(
    viewport: Plot2DCartesianConfig['viewport'],
    xStep: number,
    yStep: number,
  ): Plot2DCartesianConfig {
    return {
      type: '2d-cartesian',
      functions: [],
      viewport,
      xAxis: { ...axis, grid: { ...axis.grid, majorStep: xStep } },
      yAxis: { ...axis, grid: { ...axis.grid, majorStep: yStep } },
    };
  }

  it.each([0, -1, Number.NaN])(
    'draws a bounded grid with a nice step for majorStep %s',
    async (step) => {
      const gpu = installGpu();
      const renderer = new WebGPU2DRenderer(gpu.canvas);
      await renderer.initialize();

      renderer.render(withSteps({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 }, step, step));

      const count = gridVertexCount(gpu.draws);
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(GRID_VERTEX_BOUND);
    },
  );

  it('caps the grid of a [-1e5, 1e5] viewport with majorStep 1', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render(withSteps({ xMin: -1e5, xMax: 1e5, yMin: -1e5, yMax: 1e5 }, 1, 1));

    const count = gridVertexCount(gpu.draws);
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(GRID_VERTEX_BOUND);
  });

  it('spaces vertical lines by the x step and horizontal lines by the y step', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    // x in [-10, 10] at step 5: -10, -5, 0, 5, 10. y in [-5, 5] at step 1: 11 lines.
    renderer.render(withSteps({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 }, 5, 1));

    const [grid] = gridDraws(gpu.draws);
    expect(grid).toBeDefined();
    const v = grid!.vertices;
    let vertical = 0;
    let horizontal = 0;
    for (let k = 0; k < grid!.pointCount; k += 2) {
      const [x0, y0, x1, y1] = [v[k * 2], v[k * 2 + 1], v[k * 2 + 2], v[k * 2 + 3]];
      if (x0 === x1) vertical++;
      else if (y0 === y1) horizontal++;
    }
    expect(vertical).toBe(5);
    expect(horizontal).toBe(11);
  });

  it('draws about ten parametric grid lines per axis, as WebGL2 does', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-parametric',
      functions: [{ x: (t: number) => t, y: (t: number) => t }],
      tRange: { min: -1, max: 1 },
      viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    });

    const [grid] = gridDraws(gpu.draws);
    expect(grid).toBeDefined();
    const v = grid!.vertices;
    let vertical = 0;
    let horizontal = 0;
    for (let k = 0; k < grid!.pointCount; k += 2) {
      const [x0, y0, x1, y1] = [v[k * 2], v[k * 2 + 1], v[k * 2 + 2], v[k * 2 + 3]];
      if (x0 === x1) vertical++;
      else if (y0 === y1) horizontal++;
    }
    // gridLines(-10, 10, NaN, SIMPLE_GRID_LINES = 10) picks step 5: -10, -5, 0, 5, 10;
    // the axes are their own draw.
    expect(vertical).toBe(5);
    expect(horizontal).toBe(5);
    const axes = gpu.draws.filter((d) => d.pipeline === 'axis-list');
    expect(axes).toHaveLength(1);
    expect(axes[0]!.pointCount).toBe(4);
  });

  it('bounds the parametric grid of a [-1e5, 1e5] viewport', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-parametric',
      functions: [{ x: (t: number) => t, y: (t: number) => t }],
      tRange: { min: -1, max: 1 },
      viewport: { xMin: -1e5, xMax: 1e5, yMin: -1e5, yMax: 1e5 },
    });

    const count = gridVertexCount(gpu.draws);
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(GRID_VERTEX_BOUND);
  });
});

describe('WebGPU2DRenderer adaptive parametric sampling (plot-engine-20)', () => {
  const curveDraws = (draws: DrawRecord[]) => draws.filter((d) => d.pipeline === 'cartesian-line');

  it('draws x = t, y = 1/t over [-1, 1] as two strips, never bridging the pole', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-parametric',
      functions: [{ x: (t: number) => t, y: (t: number) => 1 / t }],
      tRange: { min: -1, max: 1 },
      viewport: { xMin: -1, xMax: 1, yMin: -10, yMax: 10 },
    });

    const strips = curveDraws(gpu.draws);
    expect(strips).toHaveLength(2);
    for (const strip of strips) {
      const xs = Array.from(strip.vertices.filter((_, k) => k % 2 === 0));
      expect(new Set(xs.map((x) => Math.sign(x))).size).toBe(1);
    }
  });

  it('refines between the 1000 initial samples where the curve turns on screen', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    // Period 2*pi/2000 ~ 0.0031 against a t step of 0.002: a uniform 1000-step
    // walk undersamples every oscillation, so the turning angle forces refinement.
    renderer.render({
      type: '2d-parametric',
      functions: [{ x: (t: number) => t, y: (t: number) => 0.5 * Math.sin(2000 * t) }],
      tRange: { min: -1, max: 1 },
      viewport: { xMin: -1, xMax: 1, yMin: -1, yMax: 1 },
    });

    const strips = curveDraws(gpu.draws);
    expect(strips).toHaveLength(1);
    expect(strips[0]!.pointCount).toBeGreaterThan(1001);
    // Refinement inserts points in increasing t, so x = t stays sorted.
    const xs = Array.from(strips[0]!.vertices.filter((_, k) => k % 2 === 0));
    for (let k = 1; k < xs.length; k++) expect(xs[k]!).toBeGreaterThanOrEqual(xs[k - 1]!);
  });
});

describe('WebGPU2DRenderer resize (plot-engine-25)', () => {
  it('sizes the backing store in device pixels and leaves canvas.style alone', async () => {
    const gpu = installGpu();
    const style = { width: '', height: '' };
    Object.assign(gpu.canvas, { style });
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.resize(400, 300, 2);

    expect(gpu.canvas.width).toBe(800);
    expect(gpu.canvas.height).toBe(600);
    expect(style.width).toBe('');
    expect(style.height).toBe('');
    expect(gpu.context.configure).toHaveBeenCalledTimes(2);
  });

  it('rounds fractional sizes and never sets a zero-sized backing store', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.resize(100.4, 0, 1.5);

    expect(gpu.canvas.width).toBe(151);
    expect(gpu.canvas.height).toBe(1);
  });
});

describe('WebGPU2DRenderer drawFrameInto (plot-engine-05)', () => {
  function recordingContext(log: string[]) {
    const drawImage = vi.fn((..._args: unknown[]) => {
      log.push('drawImage');
    });
    return { drawImage, ctx: { drawImage } as unknown as CanvasRenderingContext2D };
  }

  it('renders the last config and copies it in the same task', async () => {
    const gpu = installGpu();
    const log: string[] = [];
    gpu.device.queue.submit.mockImplementation(() => {
      log.push('submit');
    });
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    renderer.render(cartesian({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 }));
    log.length = 0;
    const { drawImage, ctx } = recordingContext(log);

    const result: unknown = renderer.drawFrameInto(ctx, 320, 240);

    // Checked before any await: the copy happened synchronously after the render.
    expect(result).toBeUndefined();
    expect(log).toEqual(['submit', 'drawImage']);
    expect(drawImage).toHaveBeenCalledWith(gpu.canvas, 0, 0, 320, 240);
  });

  it('throws before anything was rendered', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    const { drawImage, ctx } = recordingContext([]);

    expect(() => renderer.drawFrameInto(ctx, 10, 10)).toThrow('webgpu: nothing rendered yet');
    expect(drawImage).not.toHaveBeenCalled();
    expect(gpu.device.queue.submit).not.toHaveBeenCalled();
  });

  it('throws while the device is lost instead of copying a blank canvas', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    renderer.render(cartesian({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 }));
    renderer.dispose();
    const { drawImage, ctx } = recordingContext([]);

    expect(() => renderer.drawFrameInto(ctx, 10, 10)).toThrow(
      'webgpu: device lost, cannot capture a frame',
    );
    expect(drawImage).not.toHaveBeenCalled();
  });
});

describe('WebGPU2DRenderer device request and memory (plot-engine-42, plot-engine-44)', () => {
  it('requests the device without required limits', async () => {
    const gpu = installGpu();
    await new WebGPU2DRenderer(gpu.canvas).initialize();

    const [request] = callArgs(gpu.adapter.requestDevice);
    if (request === undefined) {
      throw new Error('expected requestDevice to receive a descriptor');
    }
    expect(request.requiredLimits).toBeUndefined();
  });

  it('reports the bytes of the GPU buffers it holds, not the JS heap', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    const initial = renderer.getMetrics().memoryUsage;
    // Scene uniforms (80 B) plus the draw-uniform ring (slots x 256 B).
    expect(initial).toBeGreaterThanOrEqual(80 + 256);

    renderer.render(cartesian({ xMin: -2, xMax: 2, yMin: -5, yMax: 5 }));

    const created = gpu.device.createBuffer.mock.results.map((r) => (r.value as MockBuffer).size);
    const total = created.reduce((a, b) => a + b, 0);
    expect(created.length).toBeGreaterThan(2);
    expect(renderer.getMetrics().memoryUsage).toBe(total);

    renderer.dispose();
    expect(renderer.getMetrics().memoryUsage).toBe(0);
  });
});

describe('WebGPU2DRenderer theme and line widths (plot-engine-18, plot-engine-29)', () => {
  const viewport = { xMin: -10, xMax: 10, yMin: -5, yMax: 5 };

  /** The draw-uniform slots written this test, eight floats each. */
  function drawUniformWrites(gpu: GpuHarness): Float32Array[] {
    return gpu.device.queue.writeBuffer.mock.calls
      .filter(([target]) => target.label === 'DrawUniforms-ring')
      .map((call: unknown[]) => new Float32Array(call[2] as Float32Array));
  }

  function styled(color: string, width: number): Plot2DCartesianConfig {
    return {
      ...cartesian(viewport),
      functions: [{ fn: (x: number) => x, style: { line: { color, width } } }],
    };
  }

  it('builds every line pipeline with triangle-list topology', async () => {
    const gpu = installGpu();
    await new WebGPU2DRenderer(gpu.canvas).initialize();
    const topologies = new Map(
      gpu.device.createRenderPipelineAsync.mock.calls.map(([desc]) => [
        desc.label,
        desc.primitive.topology,
      ]),
    );
    for (const name of ['cartesian-line', 'cartesian-line-list', 'grid-list', 'axis-list']) {
      expect(topologies.get(name)).toBe('triangle-list');
    }
    expect([...topologies.values()]).not.toContain('line-strip');
    expect([...topologies.values()]).not.toContain('line-list');
  });

  it('writes the style line width into the draw uniforms and draws six vertices per segment', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render(styled('#ffffff', 4));

    const curve = drawUniformWrites(gpu).at(-1)!;
    expect(curve).toHaveLength(8);
    expect(curve[4]).toBe(4);
    expect(curve[5]).toBeGreaterThan(0);
    const strip = gpu.draws.find((d) => d.pipeline === 'cartesian-line')!;
    expect(strip.vertexCount).toBe(6);
    expect(strip.instanceCount).toBe(strip.pointCount - 1);
  });

  it('draws a user colour verbatim, not brightened', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render(styled('#808080', 2));

    const curve = drawUniformWrites(gpu).at(-1)!;
    expect(Array.from(curve.slice(0, 4))).toEqual(
      Array.from(new Float32Array([128 / 255, 128 / 255, 128 / 255, 1])),
    );
  });

  it.each(['dark', 'light'] as const)('clears to the %s theme background', async (theme) => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({ ...cartesian(viewport), theme });

    expect(gpu.draws[0]!.clearValue).toEqual(resolveTheme({ theme }).background);
  });
  const SPEC: PlotThemeSpec = {
    scheme: 'dark',
    paper: 'rgb(250, 128, 0)',
    grid: 'rgb(1, 1, 1)',
    gridMajor: 'rgb(2, 2, 2)',
    axisInk: 'rgb(3, 3, 3)',
    labelInk: 'rgb(4, 4, 4)',
    series: ['rgb(0, 0, 255)'],
    fonts: { sans: 'serif', mono: 'monospace' },
  };

  it('clears to the paper of a theme object and draws series 1 in its colour (ruling 98)', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({ ...cartesian(viewport), theme: SPEC });

    expect(gpu.draws[0]!.clearValue).toEqual(resolveTheme({ theme: SPEC }).background);
    expect(resolveTheme({ theme: SPEC }).background).toEqual({
      r: 250 / 255,
      g: 128 / 255,
      b: 0,
      a: 1,
    });
    const curve = drawUniformWrites(gpu).at(-1)!;
    expect(Array.from(curve.slice(0, 4))).toEqual(Array.from(new Float32Array([0, 0, 1, 1])));
  });

  it('draws a dashed series through the line-list pipeline as butt-cap dashes and a solid one as a strip (ruling 98)', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();

    renderer.render({
      ...cartesian(viewport),
      functions: [
        { fn: (x: number) => x, style: { line: { color: '#ffffff', width: 2, dash: [2, 3] } } },
        { fn: (x: number) => -x },
      ],
    });

    const pipelines = gpu.draws.map((draw) => draw.pipeline);
    expect(pipelines.filter((name) => name === 'cartesian-line-list')).toHaveLength(1);
    expect(pipelines.filter((name) => name === 'cartesian-line')).toHaveLength(1);
    expect(pipelines.indexOf('cartesian-line-list')).toBeLessThan(
      pipelines.indexOf('cartesian-line'),
    );

    // Each dash is shortened by the 1 px cap radius at both ends (ruling 108 c): a flat
    // series over 800 CSS px (40 px per unit across [-10, 10]) has 89 dashes of 6 px every
    // 9 px, so 4 px of segment per dash.
    renderer.render({
      ...cartesian(viewport),
      functions: [{ fn: () => 0, style: { line: { color: '#ffffff', width: 2, dash: [6, 3] } } }],
    });
    const curve = gpu.device.queue.writeBuffer.mock.calls
      .filter(([target]) => String(target.label).startsWith('vertex-pool-'))
      .map((call: unknown[]) => call[2] as Float32Array)
      .at(-1)!;
    let drawn = 0;
    for (let i = 0; i + 3 < curve.length; i += 4) {
      drawn += Math.hypot((curve[i + 2]! - curve[i]!) * 40, (curve[i + 3]! - curve[i + 1]!) * 60);
    }
    expect(drawn).toBeCloseTo(89 * 4, 1);
  });

  it('dashes only the visible part of a dashed series that leaves the frame (1e12 x^2)', async () => {
    const gpu = installGpu();
    const renderer = new WebGPU2DRenderer(gpu.canvas);
    await renderer.initialize();
    const t0 = performance.now();
    renderer.render({
      ...cartesian(viewport),
      functions: [
        {
          fn: (x: number) => 1e12 * x ** 2,
          style: { line: { color: '#ffffff', width: 2, dash: [2, 3] } },
        },
      ],
    });
    expect(performance.now() - t0).toBeLessThan(1000);
    const curve = gpu.device.queue.writeBuffer.mock.calls
      .filter(([target]) => String(target.label).startsWith('vertex-pool-'))
      .map((call: unknown[]) => call[2] as Float32Array)
      .at(-1)!;
    expect(curve.length).toBeGreaterThan(0);
    for (let i = 1; i < curve.length; i += 2) expect(Math.abs(curve[i]!)).toBeLessThanOrEqual(10.1);
  });
});
