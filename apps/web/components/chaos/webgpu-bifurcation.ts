/**
 * WebGPU Compute Shader Accelerator for Bifurcation Diagram Generation.
 *
 * Architecture:
 * - A single compute pass runs one invocation per r-value; invocations are grouped 256 to a
 *   workgroup, so `ceil(rSteps / 256)` workgroups are dispatched.
 * - Each invocation runs warmup + plot iterations of the selected map for its own r.
 * - Output lives in a GPU storage buffer (vec2f per attractor point). The buffer starts
 *   filled with NaN, so a slot that no invocation wrote (a diverged orbit) is NaN and a
 *   genuine point at (r = 0, x = 0) is never mistaken for an unused slot.
 * - A readback returns the finite points as an interleaved Float32Array `[r0, x0, r1, x1, …]`.
 * - One adapter and device are created lazily and shared by every call; they are re-created
 *   after a device loss. Per-call buffers are destroyed in a `finally` block.
 * - Returns null if WebGPU is unavailable — the caller uses the CPU path, which samples the
 *   same r-grid (`bifurcationRValue`).
 *
 * WebGPU types come from @webgpu/types (referenced in types/webgpu.d.ts).
 */

/**
 * Supported bifurcation maps.
 * - logistic: x_{n+1} = r * x * (1 - x)           — classic logistic map, r ∈ [2.5, 4]
 * - sine:     x_{n+1} = r * sin(π * x)             — sine map, r ∈ [0, 1]
 * - tent:     x_{n+1} = r * min(x, 1-x)            — tent map, r ∈ [0, 2]
 * - cubic:    x_{n+1} = r * x - x³                  — cubic map, r ∈ [0, 3]
 * - gauss:    x_{n+1} = exp(-6.2 * x²) + r          — Gauss iterated map, r ∈ [-1, 1]
 * - circle:   x_{n+1} = fract(x + r - sin(2πx)/2π)  — circle map, r ∈ [0, 3]
 */
export type BifurcationMapType = 'logistic' | 'sine' | 'tent' | 'cubic' | 'gauss' | 'circle';

export interface BifurcationGPUParams {
  rMin: number;
  rMax: number;
  rSteps: number;
  warmup: number;
  plotPoints: number;
  /** Initial condition x₀ ∈ (0, 1). Defaults to 0.5. */
  x0?: number;
  /** Which iterated map to use. Defaults to 'logistic'. */
  mapType?: BifurcationMapType;
}

export interface BifurcationPoint {
  r: number;
  x: number;
}

/** Default sampling shared by the GPU kernel and the CPU path. */
export const BIFURCATION_DEFAULTS = {
  rSteps: 512,
  warmup: 500,
  plotPoints: 200,
} as const;

/**
 * The r-value of grid index `i` in `[0, rSteps)`. The grid includes both ends: index 0 is
 * `rMin` and index `rSteps - 1` is `rMax`. The GPU kernel and the CPU path sample this grid.
 */
export function bifurcationRValue(rMin: number, rMax: number, rSteps: number, i: number): number {
  return rSteps > 1 ? rMin + (i / (rSteps - 1)) * (rMax - rMin) : rMin;
}

/** Packs points into the interleaved `[r0, x0, r1, x1, …]` layout used for rendering. */
export function packBifurcationPoints(points: readonly BifurcationPoint[]): Float32Array {
  const packed = new Float32Array(points.length * 2);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p) continue;
    packed[2 * i] = p.r;
    packed[2 * i + 1] = p.x;
  }
  return packed;
}

/**
 * Compacts a raw `vec2f` readback into interleaved `[r, x, …]` pairs, dropping the slots the
 * kernel left at the NaN sentinel and any other non-finite value.
 */
export function compactBifurcationPoints(raw: Float32Array): Float32Array {
  const out = new Float32Array(raw.length);
  let n = 0;
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const r = raw[i] as number;
    const x = raw[i + 1] as number;
    if (Number.isFinite(r) && Number.isFinite(x)) {
      out[n++] = r;
      out[n++] = x;
    }
  }
  return out.slice(0, n);
}

export interface WebGPUBifurcationResult {
  /** Interleaved `[r0, x0, r1, x1, …]` attractor points. */
  points: Float32Array;
  /** Wall-clock milliseconds for the GPU compute + readback. */
  gpuMs: number;
  /** True when WebGPU was used; false means the caller should use CPU fallback. */
  usedGPU: boolean;
}

// ─── WGSL Compute Shader ────────────────────────────────────────────────────

/**
 * Params uniform layout (explicit WGSL struct offsets, 4-byte aligned):
 *   offset  0 : f32 r_min
 *   offset  4 : f32 r_max
 *   offset  8 : u32 r_steps
 *   offset 12 : u32 warmup
 *   offset 16 : u32 plot_points
 *   offset 20 : f32 x0         (initial condition)
 *   offset 24 : u32 map_type   (0=logistic, 1=sine, 2=tent, 3=cubic, 4=gauss, 5=circle)
 *   offset 28 : u32 _pad
 */
const BIFURCATION_WGSL = /* wgsl */ `
struct Params {
  r_min      : f32,
  r_max      : f32,
  r_steps    : u32,
  warmup     : u32,
  plot_points: u32,
  x0         : f32,
  map_type   : u32,
  _pad       : u32,
}

@group(0) @binding(0) var<uniform>            params : Params;
@group(0) @binding(1) var<storage, read_write> points : array<vec2f>;

fn iterate(map_type: u32, r: f32, x: f32) -> f32 {
  switch map_type {
    case 0u: {
      // Logistic map: x_{n+1} = r * x * (1 - x)
      return r * x * (1.0 - x);
    }
    case 1u: {
      // Sine map: x_{n+1} = r * sin(pi * x)
      return r * sin(3.14159265358979 * x);
    }
    case 2u: {
      // Tent map: x_{n+1} = r * min(x, 1 - x)
      return r * min(x, 1.0 - x);
    }
    case 3u: {
      // Cubic map: x_{n+1} = r * x - x^3
      return r * x - x * x * x;
    }
    case 4u: {
      // Gauss map: x_{n+1} = exp(-alpha * x^2) + beta, alpha=6.2, beta=r
      return exp(-6.2 * x * x) + r;
    }
    case 5u: {
      // Circle map: x_{n+1} = fract(x + r - (0.5 / pi) * sin(2*pi*x))
      return fract(x + r - (0.5 / 3.14159265) * sin(6.28318530 * x));
    }
    default: {
      return r * x * (1.0 - x);
    }
  }
}

@compute @workgroup_size(256)
fn bifurcation(@builtin(global_invocation_id) id: vec3u) {
  let r_idx = id.x;
  if (r_idx >= params.r_steps) { return; }

  // Map r_idx → r on the inclusive grid [r_min, r_max] (the CPU path samples the same grid)
  var t: f32 = 0.0;
  if (params.r_steps > 1u) {
    t = f32(r_idx) / f32(params.r_steps - 1u);
  }
  let r = params.r_min + t * (params.r_max - params.r_min);

  // Warm-up: iterate without recording to reach the attractor
  var x: f32 = params.x0;
  for (var i: u32 = 0u; i < params.warmup; i = i + 1u) {
    x = iterate(params.map_type, r, x);
    // NaN check (x != x) + overflow guard
    if (x != x || abs(x) > 1e6) { break; }
  }

  // Record attractor points; slots of a diverged orbit keep the NaN sentinel
  let base = r_idx * params.plot_points;
  for (var i: u32 = 0u; i < params.plot_points; i = i + 1u) {
    x = iterate(params.map_type, r, x);
    // NaN check (x != x) + overflow guard
    if (x != x || abs(x) > 1e6) { break; }
    points[base + i] = vec2f(r, x);
  }
}
`;

// ─── Navigator GPU shim (minimal — only what the feature check needs) ────────

interface NavigatorWithGPU extends Navigator {
  readonly gpu: GPU;
}

function navigatorHasGPU(nav: Navigator): nav is NavigatorWithGPU {
  return 'gpu' in nav;
}

// ─── Shared device ───────────────────────────────────────────────────────────

let devicePromise: Promise<GPUDevice | null> | null = null;

/** One adapter and device per page; the cache is cleared on failure and on device loss. */
function getSharedDevice(): Promise<GPUDevice | null> {
  if (devicePromise) return devicePromise;
  if (typeof navigator === 'undefined' || !navigatorHasGPU(navigator)) {
    return Promise.resolve(null);
  }
  const gpu = navigator.gpu;
  const pending: Promise<GPUDevice | null> = (async () => {
    const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return null;
    const device = await adapter.requestDevice({ label: 'NextCalc bifurcation device' });
    void device.lost.then(() => {
      if (devicePromise === pending) devicePromise = null;
    });
    return device;
  })();
  devicePromise = pending;
  pending.catch(() => {
    if (devicePromise === pending) devicePromise = null;
  });
  return pending;
}

/** Map type enum (must match the WGSL switch cases). */
const GPU_MAP_INDEX: Readonly<Record<BifurcationMapType, number>> = {
  logistic: 0,
  sine: 1,
  tent: 2,
  cubic: 3,
  gauss: 4,
  circle: 5,
};

const POINT_BYTES = 8;

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Run the bifurcation diagram computation on the GPU via WebGPU compute.
 *
 * Returns `null` when WebGPU is unavailable (caller must use CPU path).
 */
export async function computeBifurcationGPU(
  params: BifurcationGPUParams,
): Promise<WebGPUBifurcationResult | null> {
  const { rMin, rMax, rSteps, warmup, plotPoints, x0 = 0.5, mapType = 'logistic' } = params;
  const mapTypeIdx = GPU_MAP_INDEX[mapType] as number | undefined;
  if (mapTypeIdx === undefined) return null;

  const device = await getSharedDevice();
  if (!device) return null;

  const totalPoints = rSteps * plotPoints;
  const storageBytes = totalPoints * POINT_BYTES;
  if (
    totalPoints <= 0 ||
    storageBytes > device.limits.maxStorageBufferBindingSize ||
    storageBytes > device.limits.maxBufferSize
  ) {
    return null;
  }

  const t0 = performance.now();
  const buffers: GPUBuffer[] = [];
  try {
    // ── Uniform buffer: Params (8 × 4 bytes = 32 bytes) ───────────────────
    const UNIFORM_SIZE = 32;
    const uniformData = new ArrayBuffer(UNIFORM_SIZE);
    const uniformF32 = new Float32Array(uniformData);
    const uniformU32 = new Uint32Array(uniformData);
    uniformF32[0] = rMin;
    uniformF32[1] = rMax;
    uniformU32[2] = rSteps;
    uniformU32[3] = warmup;
    uniformU32[4] = plotPoints;
    uniformF32[5] = x0;
    uniformU32[6] = mapTypeIdx;
    uniformU32[7] = 0; // padding

    const uniformBuffer = device.createBuffer({
      label: 'bifurcation params uniform',
      size: UNIFORM_SIZE,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    buffers.push(uniformBuffer);
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);

    // ── Storage buffer: output points (vec2f), pre-filled with the NaN sentinel
    const storageBuffer = device.createBuffer({
      label: 'bifurcation points storage',
      size: storageBytes,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
      mappedAtCreation: true,
    });
    buffers.push(storageBuffer);
    new Float32Array(storageBuffer.getMappedRange()).fill(Number.NaN);
    storageBuffer.unmap();

    // Staging buffer for CPU readback
    const readBuffer = device.createBuffer({
      label: 'bifurcation readback',
      size: storageBytes,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    buffers.push(readBuffer);

    // ── Pipeline ──────────────────────────────────────────────────────────
    const shaderModule = device.createShaderModule({
      label: 'bifurcation compute shader',
      code: BIFURCATION_WGSL,
    });

    const bindGroupLayout = device.createBindGroupLayout({
      label: 'bifurcation bgl',
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });

    const pipeline = await device.createComputePipelineAsync({
      label: 'bifurcation pipeline',
      layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
      compute: { module: shaderModule, entryPoint: 'bifurcation' },
    });

    const bindGroup = device.createBindGroup({
      label: 'bifurcation bind group',
      layout: bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: storageBuffer } },
      ],
    });

    // ── Encode and submit ─────────────────────────────────────────────────
    const encoder = device.createCommandEncoder({ label: 'bifurcation encoder' });
    const pass = encoder.beginComputePass({ label: 'bifurcation compute pass' });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(rSteps / 256)); // workgroup_size = 256
    pass.end();
    encoder.copyBufferToBuffer(storageBuffer, 0, readBuffer, 0, storageBytes);
    device.queue.submit([encoder.finish()]);

    // ── Readback ──────────────────────────────────────────────────────────
    await readBuffer.mapAsync(GPUMapMode.READ);
    const raw = new Float32Array(readBuffer.getMappedRange().slice(0));
    readBuffer.unmap();

    const points = compactBifurcationPoints(raw);
    return { points, gpuMs: performance.now() - t0, usedGPU: true };
  } finally {
    for (const buffer of buffers) buffer.destroy();
  }
}
