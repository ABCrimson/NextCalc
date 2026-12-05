/**
 * WebGPU resources for the ODE solver canvases: device acquisition, teardown and the
 * React hook that owns the device lifetime.
 *
 * @module app/solver/ode/ode-gpu
 */

import type { RefObject } from 'react';
import { useEffect, useState } from 'react';

/**
 * WebGPU availability for device acquisition; false on the server. Rendering reads
 * `useSupportsWebGPU()` instead, so the hydration render matches the server HTML.
 */
export const supportsWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator;

/**
 * DIRECTION FIELD + TRAJECTORY RENDERER
 *
 * Renders trajectory lines as instanced line segments. Each instance
 * represents one trajectory segment packed as (x0,y0,x1,y1,r,g,b,_).
 * A 6-vertex quad is extruded along the segment direction for visible line width.
 */
export const TRAJECTORY_SHADER = /* wgsl */ `
struct Uniforms {
  domainMin : vec2<f32>,   // xMin, yMin
  domainMax : vec2<f32>,   // xMax, yMax
  canvasSize : vec2<f32>,  // width, height in pixels
  lineWidth  : f32,
  _pad       : f32,
}

struct SegmentData {
  x0 : f32,
  y0 : f32,
  x1 : f32,
  y1 : f32,
  r  : f32,
  g  : f32,
  b  : f32,
  _p : f32,
}

@group(0) @binding(0) var<uniform> uni : Uniforms;
@group(0) @binding(1) var<storage, read> segs : array<SegmentData>;

struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) color : vec3<f32>,
  @location(1) uv : f32,  // 0 at one side, 1 at other — for alpha falloff
}

fn domainToNDC(p : vec2<f32>) -> vec2<f32> {
  let t = (p - uni.domainMin) / (uni.domainMax - uni.domainMin);
  return t * 2.0 - vec2<f32>(1.0, 1.0);
}

const QUAD : array<vec2<f32>, 6> = array<vec2<f32>, 6>(
  vec2<f32>(-1.0, -1.0),
  vec2<f32>( 1.0, -1.0),
  vec2<f32>( 1.0,  1.0),
  vec2<f32>(-1.0, -1.0),
  vec2<f32>( 1.0,  1.0),
  vec2<f32>(-1.0,  1.0),
);

@vertex
fn vs_main(
  @builtin(vertex_index)   vi   : u32,
  @builtin(instance_index) inst : u32,
) -> VOut {
  let seg = segs[inst];
  let p0ndc = domainToNDC(vec2<f32>(seg.x0, seg.y0));
  let p1ndc = domainToNDC(vec2<f32>(seg.x1, seg.y1));

  // Direction and perpendicular in NDC space, adjusted for aspect ratio
  let dir = normalize(p1ndc - p0ndc);
  let aspect = uni.canvasSize.x / uni.canvasSize.y;
  let perp = vec2<f32>(-dir.y / aspect, dir.x * aspect);
  let halfW = uni.lineWidth / uni.canvasSize.y;  // lineWidth in NDC units

  let q = QUAD[vi];
  // q.x: -1 = start end, +1 = finish end
  // q.y: -1 = left side, +1 = right side
  let base = mix(p0ndc, p1ndc, (q.x + 1.0) * 0.5);
  let offset = perp * halfW * q.y;
  let finalPos = base + offset;

  var out : VOut;
  out.pos   = vec4<f32>(finalPos.x, finalPos.y, 0.0, 1.0);
  out.color = vec3<f32>(seg.r, seg.g, seg.b);
  out.uv    = (q.y + 1.0) * 0.5;
  return out;
}

@fragment
fn fs_main(in : VOut) -> @location(0) vec4<f32> {
  // Soft edge fade at line borders
  let alpha = 1.0 - smoothstep(0.7, 1.0, abs(in.uv * 2.0 - 1.0));
  return vec4<f32>(in.color * alpha, alpha);
}
`;

export interface ODEGPUResources {
  device: GPUDevice;
  context: GPUCanvasContext;
  pipeline: GPURenderPipeline;
  uniformBuffer: GPUBuffer;
  segmentBuffer: GPUBuffer;
  maxSegments: number;
}

// ============================================================================
// WEBGPU INIT FOR ODE CANVASES
// ============================================================================

export async function initODEGPU(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): Promise<ODEGPUResources | null> {
  if (!supportsWebGPU) return null;

  let device: GPUDevice | null = null;
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return null;

    device = await adapter.requestDevice();
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!context) {
      device.destroy();
      return null;
    }

    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'premultiplied' });

    canvas.width = width;
    canvas.height = height;

    const shaderModule = device.createShaderModule({ code: TRAJECTORY_SHADER });

    const bindGroupLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      ],
    });

    const pipeline = await device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
      vertex: { module: shaderModule, entryPoint: 'vs_main' },
      fragment: {
        module: shaderModule,
        entryPoint: 'fs_main',
        targets: [
          {
            format,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-list' },
    });

    // Uniform buffer: domainMin(vec2), domainMax(vec2), canvasSize(vec2), lineWidth, _pad = 32 bytes
    const uniformBuffer = device.createBuffer({
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    const maxSegments = 8192;
    // Each segment: x0,y0,x1,y1,r,g,b,_p = 8 floats = 32 bytes
    const segmentBuffer = device.createBuffer({
      size: maxSegments * 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });

    return { device, context, pipeline, uniformBuffer, segmentBuffer, maxSegments };
  } catch {
    device?.destroy();
    return null;
  }
}

export function destroyODEGPU(resources: ODEGPUResources): void {
  resources.uniformBuffer.destroy();
  resources.segmentBuffer.destroy();
  resources.device.destroy();
}

/**
 * Acquires the WebGPU resources for a canvas that is dedicated to WebGPU.
 *
 * A canvas keeps the first context type it hands out, so the canvas passed here
 * must never be asked for a '2d' context; every caller renders a separate 2D
 * canvas for the fallback path. Returns null until the device is ready, again
 * after it is lost, and while Activity hides the component: the hide's cleanup
 * destroys the device and the next show acquires a new one, so never keep the
 * returned resources across a null.
 */
export function useODEGPU(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  width: number,
  height: number,
): ODEGPUResources | null {
  const [gpu, setGpu] = useState<ODEGPUResources | null>(null);

  useEffect(() => {
    if (!supportsWebGPU) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let destroyed = false;
    let acquired: ODEGPUResources | null = null;

    void initODEGPU(canvas, width, height).then((resources) => {
      if (!resources) return;
      if (destroyed) {
        destroyODEGPU(resources);
        return;
      }
      acquired = resources;
      setGpu(resources);

      void resources.device.lost.then(() => {
        if (!destroyed) setGpu(null);
      });
    });

    return () => {
      destroyed = true;
      if (acquired) destroyODEGPU(acquired);
      setGpu(null);
    };
  }, [canvasRef, width, height]);

  return gpu;
}
