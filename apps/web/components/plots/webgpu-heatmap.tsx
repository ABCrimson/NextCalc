'use client';

/**
 * WebGPU-Accelerated Heatmap Renderer for PDE Visualizations
 *
 * Rendering:
 * - Native WebGPU render pipeline with WGSL shaders
 * - Fullscreen triangle (3 vertices, no vertex buffer)
 * - The fragment shader reads the scalar field straight from a read-only
 *   storage buffer (row-major f32, row 0 at the top) and interpolates it
 *   bilinearly when smoothing is on, so values stay full f32 precision and
 *   no buffer-to-texture copy is needed
 * - Perceptually uniform colormaps matching the WebGL implementation
 * - Paints on demand: a static grid repaints only when its data, value
 *   range, colormap, smoothing or size changes
 * - Device-loss recovery: a lost device is re-created up to
 *   MAX_DEVICE_RECOVERIES times, then the component falls back to WebGL
 * - Automatic fallback to WebGLHeatmap when WebGPU is unavailable
 *
 * GPU Compute (when gpuSolverEnabled=true):
 * - Heat / Laplace: two storage buffers alternate as source and destination
 * - Wave: three storage buffers rotate through prev / curr / next (leapfrog)
 * - One requestAnimationFrame loop steps the solver, paints the current
 *   buffer and reports FPS; hovering reads the live cell value back from
 *   the GPU through a single-float staging buffer
 *
 * @module components/plots/webgpu-heatmap
 */

import { Info } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type MouseEvent, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  PDE_UNIFORM_SIZE,
  type PdeKind,
  pdeBufferCount,
  pdeCurrentBuffer,
  pdeInitialBuffers,
  pdeStepBuffers,
  WAVE_DT,
  WGSL_HEAT_COMPUTE,
  WGSL_LAPLACE_COMPUTE,
  WGSL_WAVE_COMPUTE,
  waveR2,
} from './pde-compute-shaders';
import { WebGLHeatmap } from './webgl-heatmap';

// ---------------------------------------------------------------------------
// GPUShaderStage numeric constants (SSR-safe, no browser globals at module level)
// ---------------------------------------------------------------------------
const SHADER_STAGE_FRAGMENT = 0x2; // GPUShaderStage.FRAGMENT

/** Device losses the component recovers from before falling back to WebGL. */
const MAX_DEVICE_RECOVERIES = 3;

/** Size of the render uniform block in bytes (see WGSL_FRAGMENT `Uniforms`). */
const RENDER_UNIFORM_SIZE = 32;

// ---------------------------------------------------------------------------
// Public props
// ---------------------------------------------------------------------------

export type PdeEquationType = PdeKind;

export interface WebGPUHeatmapProps {
  /** 2D array of values (row-major, row 0 drawn at the top). Shown as-is in CPU mode; the initial state in GPU mode. */
  data: number[][];
  /** Minimum value for color mapping */
  minValue?: number;
  /** Maximum value for color mapping */
  maxValue?: number;
  /** Color mode: 'heat' or 'wave' (laplace uses heat colormap) */
  colorMode?: 'heat' | 'wave';
  /** Canvas width in logical pixels */
  width?: number;
  /** Canvas height in logical pixels */
  height?: number;
  /** Enable smooth bilinear filtering */
  smoothing?: boolean;
  /** Callback invoked once the renderer is fully initialized */
  onReady?: () => void;
  // ---- GPU compute props ----
  /** When true the GPU compute solver runs in real-time */
  gpuSolverEnabled?: boolean;
  /** Which PDE to solve on the GPU */
  equationType?: PdeEquationType;
  /** Diffusivity α (heat) or wave speed c (wave) */
  solverAlpha?: number;
  /** Callback fired once per second with the current FPS (GPU solver mode) */
  onFps?: (fps: number) => void;
}

// ---------------------------------------------------------------------------
// WGSL render shaders
// ---------------------------------------------------------------------------

const WGSL_VERTEX = /* wgsl */ `
struct VertOut {
  @builtin(position) pos : vec4<f32>,
  @location(0)       uv  : vec2<f32>,
}

// uv = (0, 0) at the top-left corner of the canvas, (1, 1) at the bottom-right
@vertex
fn vs_main(@builtin(vertex_index) vertIdx: u32) -> VertOut {
  var pos = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 3.0, -1.0),
    vec2<f32>(-1.0,  3.0),
  );
  var uv = array<vec2<f32>, 3>(
    vec2<f32>(0.0, 1.0),
    vec2<f32>(2.0, 1.0),
    vec2<f32>(0.0, -1.0),
  );
  var out : VertOut;
  out.pos = vec4<f32>(pos[vertIdx], 0.0, 1.0);
  out.uv  = uv[vertIdx];
  return out;
}
`;

const WGSL_FRAGMENT = /* wgsl */ `
struct Uniforms {
  minValue  : f32,
  maxValue  : f32,
  colorMode : u32,
  smoothing : u32,
  cols      : u32,
  rows      : u32,
  _pad0     : u32,
  _pad1     : u32,
}
@group(0) @binding(0) var<uniform>       u     : Uniforms;
// Row-major field, cell (col, row) at row * cols + col, row 0 at the top
@group(0) @binding(1) var<storage, read> field : array<f32>;

fn cell(col: i32, row: i32) -> f32 {
  let c = u32(clamp(col, 0, i32(u.cols) - 1));
  let r = u32(clamp(row, 0, i32(u.rows) - 1));
  return field[r * u.cols + c];
}

fn sampleField(uv: vec2<f32>) -> f32 {
  let size = vec2<f32>(f32(u.cols), f32(u.rows));
  if u.smoothing == 0u {
    let p = vec2<i32>(floor(uv * size));
    return cell(p.x, p.y);
  }
  // Bilinear between cell centres
  let p  = uv * size - 0.5;
  let p0 = floor(p);
  let t  = p - p0;
  let c0 = i32(p0.x);
  let r0 = i32(p0.y);
  let top    = mix(cell(c0, r0),      cell(c0 + 1, r0),      t.x);
  let bottom = mix(cell(c0, r0 + 1),  cell(c0 + 1, r0 + 1),  t.x);
  return mix(top, bottom, t.y);
}

fn heatColor(t_in: f32) -> vec3<f32> {
  let t = clamp(t_in, 0.0, 1.0);
  if t < 0.2 {
    let s = t * 5.0;
    return mix(vec3<f32>(0.001, 0.000, 0.014), vec3<f32>(0.258, 0.010, 0.306), s);
  } else if t < 0.4 {
    let s = (t - 0.2) * 5.0;
    return mix(vec3<f32>(0.258, 0.010, 0.306), vec3<f32>(0.576, 0.050, 0.490), s);
  } else if t < 0.6 {
    let s = (t - 0.4) * 5.0;
    return mix(vec3<f32>(0.576, 0.050, 0.490), vec3<f32>(0.902, 0.341, 0.051), s);
  } else if t < 0.8 {
    let s = (t - 0.6) * 5.0;
    return mix(vec3<f32>(0.902, 0.341, 0.051), vec3<f32>(0.980, 0.647, 0.000), s);
  } else {
    let s = (t - 0.8) * 5.0;
    return mix(vec3<f32>(0.980, 0.647, 0.000), vec3<f32>(0.988, 0.998, 0.645), s);
  }
}

fn waveColor(t_in: f32) -> vec3<f32> {
  let t = clamp(t_in, 0.0, 1.0);
  let v = t * 2.0 - 1.0;
  if v < -0.6 {
    let s = (v + 1.0) / 0.4;
    return mix(vec3<f32>(0.016, 0.055, 0.180), vec3<f32>(0.082, 0.267, 0.800), s);
  } else if v < -0.15 {
    let s = (v + 0.6) / 0.45;
    return mix(vec3<f32>(0.082, 0.267, 0.800), vec3<f32>(0.150, 0.420, 0.650), s);
  } else if v < 0.0 {
    let s = (v + 0.15) / 0.15;
    return mix(vec3<f32>(0.150, 0.420, 0.650), vec3<f32>(0.040, 0.060, 0.080), s);
  } else if v < 0.15 {
    let s = v / 0.15;
    return mix(vec3<f32>(0.040, 0.060, 0.080), vec3<f32>(0.650, 0.120, 0.060), s);
  } else if v < 0.6 {
    let s = (v - 0.15) / 0.45;
    return mix(vec3<f32>(0.650, 0.120, 0.060), vec3<f32>(0.900, 0.200, 0.040), s);
  } else {
    let s = (v - 0.6) / 0.4;
    return mix(vec3<f32>(0.900, 0.200, 0.040), vec3<f32>(0.600, 0.020, 0.020), s);
  }
}

struct FragIn {
  @builtin(position) fragCoord : vec4<f32>,
  @location(0)       uv        : vec2<f32>,
}

@fragment
fn fs_main(in: FragIn) -> @location(0) vec4<f32> {
  let value = sampleField(clamp(in.uv, vec2<f32>(0.0), vec2<f32>(1.0)));
  let norm  = (value - u.minValue) / max(u.maxValue - u.minValue, 0.001);

  var color: vec3<f32>;
  if u.colorMode == 0u {
    color = heatColor(norm);
  } else {
    color = waveColor(norm);
  }
  return vec4<f32>(color, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface RenderResources {
  device: GPUDevice;
  context: GPUCanvasContext;
  pipeline: GPURenderPipeline;
  bindGroupLayout: GPUBindGroupLayout;
  uniformBuffer: GPUBuffer;
  /** Reused CPU copy of the render uniforms (no per-frame allocation). */
  uniformData: ArrayBuffer;
  /** Field buffer shown in CPU mode (null until the first upload). */
  displayBuf: GPUBuffer | null;
  displayBindGroup: GPUBindGroup | null;
  displayCells: number;
}

/** GPU buffers and pipelines used by the compute solver */
interface ComputeResources {
  kind: PdeKind;
  /** Field buffers: 2 for heat / Laplace, 3 for the wave equation */
  fieldBufs: GPUBuffer[];
  /** One PDE bind group per schedule phase (step % fieldBufs.length) */
  stepBindGroups: GPUBindGroup[];
  /** One render bind group per field buffer */
  renderBindGroups: GPUBindGroup[];
  pdeUniformBuf: GPUBuffer;
  /** Laplace: boundary mask buffer */
  maskBuf: GPUBuffer | null;
  pdePipeline: GPUComputePipeline;
  /** 4-byte staging buffer for the hovered cell's live value */
  readBuf: GPUBuffer;
  stepsDone: number;
  gridW: number;
  gridH: number;
}

interface HoveredCell {
  x: number;
  y: number;
  /** Cell value, or null while the live GPU value is being read back */
  value: number | null;
}

// ---------------------------------------------------------------------------
// WebGPU feature detection (SSR-safe)
// ---------------------------------------------------------------------------

function isWebGPUAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' && typeof (navigator as { gpu?: unknown }).gpu !== 'undefined'
  );
}

// ---------------------------------------------------------------------------
// Grid helpers (one orientation everywhere: row 0 of `data` is the top row)
// ---------------------------------------------------------------------------

/** Flattens a 2D grid into a row-major Float32Array; cell (x, y) lands at y * cols + x. */
export function flattenGrid(data: number[][]): Float32Array {
  const rows = data.length;
  const cols = data[0]?.length ?? 0;
  const flat = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const row = data[r];
    if (row) {
      for (let c = 0; c < cols; c++) {
        flat[r * cols + c] = row[c] ?? 0;
      }
    }
  }
  return flat;
}

/**
 * Grid cell under a pointer at fractional canvas position (fracX, fracY),
 * both measured from the top-left corner; null outside the grid. `index`
 * addresses the same cell in `flattenGrid` output and in the GPU field buffers.
 */
export function cellAt(
  fracX: number,
  fracY: number,
  cols: number,
  rows: number,
): { x: number; y: number; index: number } | null {
  const x = Math.floor(fracX * cols);
  const y = Math.floor(fracY * rows);
  if (x < 0 || x >= cols || y < 0 || y >= rows) return null;
  return { x, y, index: y * cols + x };
}

// ---------------------------------------------------------------------------
// GPU helpers
// ---------------------------------------------------------------------------

function writePdeUniforms(
  buf: GPUBuffer,
  device: GPUDevice,
  gridW: number,
  gridH: number,
  dt: number,
  dx: number,
  alphaOrC2: number,
): void {
  const arr = new ArrayBuffer(PDE_UNIFORM_SIZE);
  const view = new DataView(arr);
  view.setUint32(0, gridW, true);
  view.setUint32(4, gridH, true);
  view.setFloat32(8, dt, true);
  view.setFloat32(12, dx, true);
  view.setFloat32(16, alphaOrC2, true);
  device.queue.writeBuffer(buf, 0, arr);
}

function createRenderBindGroup(r: RenderResources, field: GPUBuffer): GPUBindGroup {
  return r.device.createBindGroup({
    layout: r.bindGroupLayout,
    entries: [
      { binding: 0, resource: { buffer: r.uniformBuffer } },
      { binding: 1, resource: { buffer: field } },
    ],
  });
}

function buildComputeResources(
  r: RenderResources,
  kind: PdeKind,
  initialFlat: Float32Array,
  gridW: number,
  gridH: number,
  solverAlpha: number,
): ComputeResources {
  const { device } = r;
  const cellCount = gridW * gridH;

  // Wave: c² and the clamped r² use the same dt the shader sees (dx = 1)
  const dt = kind === 'wave' ? WAVE_DT : 0.01;
  const alphaOrC2 = kind === 'wave' ? solverAlpha * solverAlpha : solverAlpha;
  const initial = pdeInitialBuffers(kind, initialFlat, gridW, gridH, waveR2(solverAlpha, dt));

  const fieldBufs = initial.map((contents) => {
    const buf = device.createBuffer({
      size: cellCount * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(buf, 0, contents);
    return buf;
  });

  const pdeUniformBuf = device.createBuffer({
    size: PDE_UNIFORM_SIZE,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  writePdeUniforms(pdeUniformBuf, device, gridW, gridH, dt, 1.0, alphaOrC2);

  // Laplace: the border cells keep their initial values
  let maskBuf: GPUBuffer | null = null;
  if (kind === 'laplace') {
    const mask = new Uint32Array(cellCount);
    for (let row = 0; row < gridH; row++) {
      for (let col = 0; col < gridW; col++) {
        if (row === 0 || row === gridH - 1 || col === 0 || col === gridW - 1) {
          mask[row * gridW + col] = 1;
        }
      }
    }
    maskBuf = device.createBuffer({
      size: cellCount * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(maskBuf, 0, mask);
  }

  const code =
    kind === 'heat'
      ? WGSL_HEAT_COMPUTE
      : kind === 'wave'
        ? WGSL_WAVE_COMPUTE
        : WGSL_LAPLACE_COMPUTE;
  const entryPoint = kind === 'heat' ? 'cs_heat' : kind === 'wave' ? 'cs_wave' : 'cs_laplace';
  const pdePipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code }), entryPoint },
  });
  const layout = pdePipeline.getBindGroupLayout(0);

  const stepBindGroups = Array.from({ length: pdeBufferCount(kind) }, (_, phase) => {
    const { prev, src, dst } = pdeStepBuffers(kind, phase);
    const field = (i: number): GPUBuffer => {
      const buf = fieldBufs[i];
      if (!buf) throw new Error(`PDE schedule references missing buffer ${i}`);
      return buf;
    };
    const entries: GPUBindGroupEntry[] = [{ binding: 0, resource: { buffer: pdeUniformBuf } }];
    if (prev !== null) {
      entries.push(
        { binding: 1, resource: { buffer: field(prev) } },
        { binding: 2, resource: { buffer: field(src) } },
        { binding: 3, resource: { buffer: field(dst) } },
      );
    } else {
      entries.push(
        { binding: 1, resource: { buffer: field(src) } },
        { binding: 2, resource: { buffer: field(dst) } },
      );
      if (maskBuf) entries.push({ binding: 3, resource: { buffer: maskBuf } });
    }
    return device.createBindGroup({ layout, entries });
  });

  return {
    kind,
    fieldBufs,
    stepBindGroups,
    renderBindGroups: fieldBufs.map((buf) => createRenderBindGroup(r, buf)),
    pdeUniformBuf,
    maskBuf,
    pdePipeline,
    readBuf: device.createBuffer({
      size: 4,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    }),
    stepsDone: 0,
    gridW,
    gridH,
  };
}

function destroyComputeResources(c: ComputeResources): void {
  for (const buf of c.fieldBufs) buf.destroy();
  c.pdeUniformBuf.destroy();
  c.maskBuf?.destroy();
  c.readBuf.destroy();
}

function destroyRenderResources(r: RenderResources): void {
  r.displayBuf?.destroy();
  r.uniformBuffer.destroy();
  r.device.destroy();
}

/** Writes the render uniforms and encodes one fullscreen draw of `bindGroup`. */
function encodePaint(
  r: RenderResources,
  encoder: GPUCommandEncoder,
  bindGroup: GPUBindGroup,
  cols: number,
  rows: number,
  minValue: number,
  maxValue: number,
  colorMode: 'heat' | 'wave',
  smoothing: boolean,
): void {
  const view = new DataView(r.uniformData);
  view.setFloat32(0, minValue, true);
  view.setFloat32(4, maxValue, true);
  view.setUint32(8, colorMode === 'heat' ? 0 : 1, true);
  view.setUint32(12, smoothing ? 1 : 0, true);
  view.setUint32(16, cols, true);
  view.setUint32(20, rows, true);
  r.device.queue.writeBuffer(r.uniformBuffer, 0, r.uniformData);

  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: r.context.getCurrentTexture().createView(),
        clearValue: { r: 0.05, g: 0.05, b: 0.1, a: 1.0 },
        loadOp: 'clear',
        storeOp: 'store',
      },
    ],
  });
  pass.setPipeline(r.pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(3);
  pass.end();
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function WebGPUHeatmap({
  data,
  minValue = 0,
  maxValue = 100,
  colorMode = 'heat',
  width = 512,
  height = 512,
  smoothing = true,
  onReady,
  gpuSolverEnabled = false,
  equationType = 'heat',
  solverAlpha = 0.1,
  onFps,
}: WebGPUHeatmapProps) {
  const t = useTranslations('plots.heatmap');
  const format = useFormatter();
  const [gpuAvailable, setGpuAvailable] = useState(false);
  /** Bumped after a lost device is to be re-created; re-runs initialization. */
  const [deviceEpoch, setDeviceEpoch] = useState(0);
  /** Bumped when a renderer is ready; effects that need the device re-run on it. */
  const [rendererGeneration, setRendererGeneration] = useState(0);
  const [fps, setFps] = useState(0);
  const [hovered, setHovered] = useState<HoveredCell | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderRef = useRef<RenderResources | null>(null);
  const computeRef = useRef<ComputeResources | null>(null);
  const recoveriesRef = useRef(0);
  const paintRequestRef = useRef(0);
  /** Cell under the pointer while the solver runs (its value comes from the GPU). */
  const hoveredCellRef = useRef<{ x: number; y: number; index: number } | null>(null);
  /** True once WebGPU support was probed; Activity re-runs effects on show (preserving-ui-state.md:601). */
  const probedRef = useRef(false);

  useEffect(() => {
    // Probe once per instance: a re-probe on show would undo a WebGL fallback chosen after a failed start or an exhausted recovery.
    if (probedRef.current) return;
    probedRef.current = true;
    setGpuAvailable(isWebGPUAvailable());
  }, []);

  const notifyReady = useEffectEvent(() => onReady?.());
  const notifyFps = useEffectEvent((value: number) => onFps?.(value));

  // -------------------------------------------------------------------------
  // WebGPU initialization. On mount gpuAvailable is false (SSR-safe); the
  // detection effect flips it once per instance, and a recovered device loss bumps deviceEpoch.
  // -------------------------------------------------------------------------
  // biome-ignore lint/correctness/useExhaustiveDependencies: a bumped deviceEpoch re-creates a lost device
  useEffect(() => {
    if (!gpuAvailable) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let destroyed = false;

    const init = async () => {
      try {
        const gpu = (navigator as { gpu: GPU }).gpu;
        const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (!adapter) throw new Error('No suitable WebGPU adapter found.');
        if (destroyed) return;

        const device = await adapter.requestDevice();
        if (destroyed) {
          device.destroy();
          return;
        }

        void device.lost.then((info) => {
          if (destroyed || info.reason === 'destroyed') return;
          console.warn(`WebGPU device lost (reason: ${info.reason}): ${info.message}`);
          if (recoveriesRef.current < MAX_DEVICE_RECOVERIES) {
            recoveriesRef.current++;
            setDeviceEpoch((e) => e + 1);
          } else {
            setGpuAvailable(false);
          }
        });

        const context = canvas.getContext('webgpu');
        if (!context) throw new Error('Failed to obtain WebGPU canvas context.');
        const presentationFormat = gpu.getPreferredCanvasFormat();
        context.configure({ device, format: presentationFormat, alphaMode: 'opaque' });

        const uniformBuffer = device.createBuffer({
          size: RENDER_UNIFORM_SIZE,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });

        const bindGroupLayout = device.createBindGroupLayout({
          entries: [
            { binding: 0, visibility: SHADER_STAGE_FRAGMENT, buffer: { type: 'uniform' } },
            {
              binding: 1,
              visibility: SHADER_STAGE_FRAGMENT,
              buffer: { type: 'read-only-storage' },
            },
          ],
        });

        const pipeline = device.createRenderPipeline({
          layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
          vertex: {
            module: device.createShaderModule({ code: WGSL_VERTEX }),
            entryPoint: 'vs_main',
          },
          fragment: {
            module: device.createShaderModule({ code: WGSL_FRAGMENT }),
            entryPoint: 'fs_main',
            targets: [{ format: presentationFormat }],
          },
          primitive: { topology: 'triangle-list' },
        });

        renderRef.current = {
          device,
          context,
          pipeline,
          bindGroupLayout,
          uniformBuffer,
          uniformData: new ArrayBuffer(RENDER_UNIFORM_SIZE),
          displayBuf: null,
          displayBindGroup: null,
          displayCells: 0,
        };

        setRendererGeneration((g) => g + 1);
        notifyReady();
      } catch (err) {
        console.error('WebGPU initialization failed, falling back to WebGL:', err);
        if (!destroyed) setGpuAvailable(false);
      }
    };

    void init();

    return () => {
      destroyed = true;
      cancelAnimationFrame(paintRequestRef.current);
      paintRequestRef.current = 0;
      const r = renderRef.current;
      renderRef.current = null;
      if (r) destroyRenderResources(r);
    };
  }, [gpuAvailable, deviceEpoch]);

  // -------------------------------------------------------------------------
  // Static paint (CPU mode): one frame per change, none while the solver runs
  // -------------------------------------------------------------------------
  const paintStatic = useEffectEvent(() => {
    paintRequestRef.current = 0;
    const r = renderRef.current;
    if (!r || computeRef.current || !r.displayBindGroup) return;
    const rows = data.length;
    const cols = data[0]?.length ?? 0;
    if (rows * cols !== r.displayCells) return;
    const encoder = r.device.createCommandEncoder();
    encodePaint(
      r,
      encoder,
      r.displayBindGroup,
      cols,
      rows,
      minValue,
      maxValue,
      colorMode,
      smoothing,
    );
    r.device.queue.submit([encoder.finish()]);
  });

  const requestStaticPaint = useEffectEvent(() => {
    if (paintRequestRef.current !== 0) return;
    paintRequestRef.current = requestAnimationFrame(paintStatic);
  });

  // Upload the CPU grid whenever it changes (and after a renderer is ready)
  useEffect(() => {
    if (gpuSolverEnabled || rendererGeneration === 0) return;
    const r = renderRef.current;
    if (!r) return;
    const rows = data.length;
    const cols = data[0]?.length ?? 0;
    const cells = rows * cols;
    if (cells === 0) return;

    if (!r.displayBuf || r.displayCells !== cells) {
      r.displayBuf?.destroy();
      r.displayBuf = r.device.createBuffer({
        size: cells * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      r.displayBindGroup = createRenderBindGroup(r, r.displayBuf);
      r.displayCells = cells;
    }
    r.device.queue.writeBuffer(r.displayBuf, 0, flattenGrid(data));
    requestStaticPaint();
  }, [data, gpuSolverEnabled, rendererGeneration]);

  // Repaint when the appearance changes (the canvas attributes resize first)
  // biome-ignore lint/correctness/useExhaustiveDependencies: each listed prop changes the painted frame
  useEffect(() => {
    requestStaticPaint();
  }, [minValue, maxValue, colorMode, smoothing, width, height]);

  // -------------------------------------------------------------------------
  // GPU solver: step, paint the current buffer, read back the hovered cell
  // -------------------------------------------------------------------------
  const solverFrame = useEffectEvent((c: ComputeResources, r: RenderResources) => {
    const { device } = r;
    const encoder = device.createCommandEncoder();
    const stepsPerFrame = c.kind === 'laplace' ? 8 : 1;
    const phases = c.stepBindGroups.length;

    for (let step = 0; step < stepsPerFrame; step++) {
      const bindGroup = c.stepBindGroups[c.stepsDone % phases];
      if (!bindGroup) break;
      const pass = encoder.beginComputePass();
      pass.setPipeline(c.pdePipeline);
      pass.setBindGroup(0, bindGroup);
      pass.dispatchWorkgroups(Math.ceil(c.gridW / 16), Math.ceil(c.gridH / 16));
      pass.end();
      c.stepsDone++;
    }

    const current = pdeCurrentBuffer(c.kind, c.stepsDone);
    const renderBindGroup = c.renderBindGroups[current];
    const currentBuf = c.fieldBufs[current];
    if (!renderBindGroup || !currentBuf) return;
    encodePaint(
      r,
      encoder,
      renderBindGroup,
      c.gridW,
      c.gridH,
      minValue,
      maxValue,
      colorMode,
      smoothing,
    );

    // Live hover value: one in-flight readback at a time
    const cell = c.readBuf.mapState === 'unmapped' ? hoveredCellRef.current : null;
    if (cell) encoder.copyBufferToBuffer(currentBuf, cell.index * 4, c.readBuf, 0, 4);

    device.queue.submit([encoder.finish()]);

    if (cell) {
      c.readBuf
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const value = new Float32Array(c.readBuf.getMappedRange())[0] ?? 0;
          c.readBuf.unmap();
          if (hoveredCellRef.current === cell) setHovered({ x: cell.x, y: cell.y, value });
        })
        .catch(() => {
          // The buffer was destroyed (solver stopped or device lost) before the map resolved
        });
    }
  });

  useEffect(() => {
    if (!gpuSolverEnabled || rendererGeneration === 0) return;
    const r = renderRef.current;
    if (!r) return;
    const rows = data.length;
    const cols = data[0]?.length ?? 0;
    if (rows * cols === 0) return;

    const c = buildComputeResources(r, equationType, flattenGrid(data), cols, rows, solverAlpha);
    computeRef.current = c;

    let raf = 0;
    let frames = 0;
    let epoch = performance.now();
    const tick = (now: number) => {
      solverFrame(c, r);
      frames++;
      if (now - epoch >= 1000) {
        setFps(frames);
        notifyFps(frames);
        frames = 0;
        epoch = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      computeRef.current = null;
      destroyComputeResources(c);
      hoveredCellRef.current = null;
      setHovered(null);
      setFps(0);
    };
  }, [gpuSolverEnabled, rendererGeneration, equationType, data, solverAlpha]);

  // -------------------------------------------------------------------------
  // Mouse interaction
  // -------------------------------------------------------------------------
  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const cell = cellAt(
      (e.clientX - rect.left) / rect.width,
      (e.clientY - rect.top) / rect.height,
      data[0]?.length ?? 0,
      data.length,
    );
    if (!cell) return;
    if (computeRef.current) {
      // The solver frame reads this cell back from the GPU
      const prev = hoveredCellRef.current;
      if (prev?.index === cell.index) return;
      hoveredCellRef.current = cell;
      setHovered({ x: cell.x, y: cell.y, value: null });
    } else {
      hoveredCellRef.current = null;
      setHovered({ x: cell.x, y: cell.y, value: data[cell.y]?.[cell.x] ?? 0 });
    }
  };

  const handleMouseLeave = () => {
    hoveredCellRef.current = null;
    setHovered(null);
  };

  // -------------------------------------------------------------------------
  // Fallback to WebGL
  // -------------------------------------------------------------------------
  if (!gpuAvailable) {
    return (
      <WebGLHeatmap
        data={data}
        minValue={minValue}
        maxValue={maxValue}
        colorMode={colorMode}
        width={width}
        height={height}
        smoothing={smoothing}
        {...(onReady !== undefined ? { onReady } : {})}
      />
    );
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <div className="relative w-full group flex items-center justify-center">
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className="block rounded-lg max-w-full"
        style={{
          imageRendering: smoothing ? 'auto' : 'pixelated',
          aspectRatio: '1 / 1',
          width: '100%',
          maxWidth: `${width}px`,
          height: 'auto',
        }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        aria-label={t('ariaLabel')}
        role="img"
      />

      {/* FPS overlay (solver mode only: a static grid paints once per change) */}
      {gpuSolverEnabled && (
        <div
          className="absolute top-2 right-2 px-3 py-1.5 rounded-lg border text-xs font-mono opacity-0 group-hover:opacity-100 transition-opacity duration-200 text-muted-foreground bg-popover border-border"
          aria-live="polite"
          aria-atomic="true"
          suppressHydrationWarning
        >
          <span suppressHydrationWarning>{t('fpsCompute', { fps: format.number(fps) })}</span>
        </div>
      )}

      {/* Value inspector */}
      {hovered !== null && (
        <div
          className="absolute top-2 left-2 px-3 py-2 rounded-lg bg-popover border border-border text-xs font-mono text-foreground"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-1 mb-1">
            <Info className="size-3 text-muted-foreground" />
            <span className="text-muted-foreground">{t('gridPosition')}</span>
          </div>
          <div className="space-y-0.5">
            <div>
              <span className="text-muted-foreground">X:</span> {format.number(hovered.x)}
            </div>
            <div>
              <span className="text-muted-foreground">Y:</span> {format.number(hovered.y)}
            </div>
            <div>
              <span className="text-muted-foreground">{t('value')}</span>{' '}
              <span className="text-muted-foreground">
                {hovered.value === null
                  ? '…'
                  : format.number(hovered.value, {
                      minimumFractionDigits: 4,
                      maximumFractionDigits: 4,
                    })}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Low-FPS warning */}
      {gpuSolverEnabled && fps > 0 && fps < 30 && (
        <div className="absolute bottom-2 left-2 px-3 py-1.5 rounded-lg bg-popover border border-border text-xs text-foreground">
          {t('lowFps')}
        </div>
      )}
    </div>
  );
}
