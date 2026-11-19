/**
 * WebGPU 2D Renderer for Mathematical Plots
 *
 * Implements the same IRenderer interface as WebGL2DRenderer using the
 * WebGPU API.  Pipeline architecture:
 *
 *   - One GPUDevice per renderer instance
 *   - GPUCanvasContext with preferred format (bgra8unorm or rgba8unorm)
 *   - Per-shader-type GPURenderPipeline objects, created once at init time
 *   - Every line (curves, grid, axes, arrows) drawn as instanced, anti-aliased
 *     screen-space quads (triangle-list, six vertices per segment instance),
 *     so `LineStyle.width` holds; colours come from the shared theme step
 *     (scene/theme) and a user's colour is drawn verbatim
 *   - Two-tier bind group system:
 *       Group 0 – SceneUniforms (mvpMatrix[64] + resolution[8] + time[4] + pad[4])
 *                 Created ONCE per frame, cached until view/resize changes
 *       Group 1 – DrawUniforms: ONE bind group over a per-frame ring buffer;
 *                 each draw writes its own 256-byte slot and binds it via a
 *                 dynamic offset (per-draw uniforms without per-draw groups)
 *                 (relation region fills use their own group 1: RegionUniforms
 *                 + r32float field texture array)
 *   - Dynamic vertex data uploaded via writeBuffer every frame
 *   - Context loss recovery via device.lost promise chain
 *   - Render pass uses loadOp:'clear' + storeOp:'store'
 *
 * Supported 2D plot types: Cartesian, Polar, Parametric, Relation
 * (implicit curves + shaded inequality regions), VectorField.
 * 3D types are rejected with a helpful error (handled by WebGL3DRenderer).
 *
 * @module renderers/webgpu-2d
 */

import {
  adaptiveSampleParametric2D,
  defaultSamplingConfig,
  splitSampleSegments,
} from '../sampling/adaptive';
import {
  LINE_FEATHER_PX,
  LINE_WIDTHS,
  type ResolvedPlotTheme,
  resolveTheme,
  seriesColor,
} from '../scene/theme';
import type {
  AxisConfig,
  IRenderer,
  PerformanceMetrics,
  Plot2DCartesianConfig,
  Plot2DParametricConfig,
  Plot2DPolarConfig,
  Plot2DRelationConfig,
  Plot2DVectorFieldConfig,
  PlotConfig,
  Point2D,
  RenderBackend,
  Viewport,
} from '../types/index';
import { parseColor, type RGBA } from '../utils/color';
import { buttCapDashes, dashPattern, dashPolyline, dashScaleFor } from '../utils/dash';
import { gridLines } from '../utils/grid-lines';
import type { ScalarField, ScalarGrid } from '../utils/implicit-field';
import {
  combineIntersectionGrids,
  DEFAULT_FIELD_RESOLUTION,
  ScalarFieldCache,
} from '../utils/implicit-field';
import { marchingSquares } from '../utils/marching-squares';
import { multiply, ortho, scaling } from '../utils/matrix';
import { CartesianSampleCache } from '../utils/sample-cache';
import { pushArrowSegments } from './arrows';
import { polarSample } from './curve-samples';
import { POLAR_GRID } from './polar-grid';
import { polarViewport } from './polar-viewport';
import type { WGSLShaderSource } from './wgsl-shaders';
import { lineShaderWGSL, regionFillShaderWGSL } from './wgsl-shaders';

/**
 * Most lines per axis of the grid drawn behind parametric and axis-less
 * relation plots, which have no axis config: about ten, as a nice 1/2/5 step allows.
 */
const SIMPLE_GRID_LINES = 10;

// ---------------------------------------------------------------------------
// Uniform buffer layout constants (must match WGSL struct definitions)
// ---------------------------------------------------------------------------

/**
 * SceneUniforms buffer layout (bytes):
 *   mvpMatrix  : mat4x4<f32> = 64 bytes
 *   resolution : vec2<f32>   =  8 bytes
 *   time       : f32         =  4 bytes
 *   _pad0      : f32         =  4 bytes
 * Total: 80 bytes
 */
const SCENE_UNIFORM_BYTES = 80;

/**
 * DrawUniforms buffer layout (bytes), matching the WGSL struct:
 *   color     : vec4<f32> = 16 bytes (offset  0)
 *   lineWidth : f32       =  4 bytes (offset 16) canvas pixels
 *   feather   : f32       =  4 bytes (offset 20) canvas pixels
 *   _pad      : vec2<f32> =  8 bytes (offset 24)
 * Total: 32 bytes
 */
const DRAW_UNIFORM_BYTES = 32;

/** Bytes of one packed point (two f32). */
const POINT_BYTES = 8;

/**
 * Names of the line pipelines. All draw {@link lineShaderWGSL}; the strip
 * pipeline reads p0/p1 from two instance-stepped views of one point buffer
 * (offset by one point), the list pipelines read both from one point pair per
 * instance. The list pipelines differ only in label, which names grid, axis
 * and curve draws apart in GPU captures.
 */
const LINE_STRIP_PIPELINE = 'cartesian-line';
type LineListPipeline = 'cartesian-line-list' | 'grid-list' | 'axis-list';
const LINE_LIST_PIPELINES: readonly LineListPipeline[] = [
  'cartesian-line-list',
  'grid-list',
  'axis-list',
];

/**
 * Dynamic-offset stride of one draw-uniform slot in the per-frame ring
 * buffer. Dynamic uniform offsets must be multiples of
 * minUniformBufferOffsetAlignment, which the WebGPU spec guarantees to be at
 * most 256 bytes on every adapter.
 */
const DRAW_UNIFORM_SLOT_BYTES = 256;

/** Initial number of draw-uniform ring slots (grows when a frame needs more). */
const DRAW_UNIFORM_INITIAL_SLOTS = 64;

/**
 * RegionUniforms buffer layout (bytes) — matches regionFillShaderWGSL:
 *   fillColor    : vec4<f32>          = 16 bytes (offset  0)
 *   viewportMin  : vec2<f32>          =  8 bytes (offset 16)
 *   viewportSize : vec2<f32>          =  8 bytes (offset 24)
 *   gridSize     : vec2<f32>          =  8 bytes (offset 32)
 *   layerCount   : u32                =  4 bytes (offset 40)
 *   _pad         : u32                =  4 bytes (offset 44)
 *   dirs         : array<vec4<f32>,2> = 32 bytes (offset 48)
 * Total: 80 bytes
 */
const REGION_UNIFORM_BYTES = 80;

/**
 * Max relations in one region draw (dirs array holds 2 × vec4 = 8 slots). A
 * larger intersection is combined on the CPU into a single layer.
 */
const REGION_MAX_LAYERS = 8;

/** Max region field textures kept alive across frames (least recently used are destroyed). */
const REGION_CACHE_MAX_ENTRIES = 16;

/** Dash/gap length for strict-inequality boundaries, in CSS pixels. */
const STRICT_DASH_PX = 10;
const STRICT_GAP_PX = 6;

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

/**
 * A compiled WebGPU pipeline ready to use in a render pass.
 */
interface CompiledPipeline {
  pipeline: GPURenderPipeline;
  bindGroupLayout: GPUBindGroupLayout;
}

/**
 * GPU state of one region layer set that persists across frames: the field
 * texture array plus its uniform buffer and bind group. Keyed by the
 * identity of the sampled `ScalarField` objects, which ScalarFieldCache
 * returns unchanged while the viewport and function stay the same.
 */
interface RegionCacheEntry {
  /** The fields of the set, in layer order. */
  fields: ScalarField[];
  /** Non-empty when the single layer is the CPU intersection: the directions it was built with. */
  combinedDirs: string;
  texture: GPUTexture;
  uniformBuffer: GPUBuffer;
  bindGroup: GPUBindGroup;
  /** GPU bytes held by `texture` and `uniformBuffer`. */
  gpuBytes: number;
  /** Uniform bytes last written to `uniformBuffer`. */
  uniformBytes: Uint8Array;
  /** Frame in which the entry was last bound; one entry is bound once per frame. */
  frame: number;
}

/**
 * Vertex buffer with associated byte length for this frame.
 */
interface FrameBuffer {
  gpuBuffer: GPUBuffer;
  capacity: number; // current allocated capacity in bytes
}

/** Whether two byte arrays of equal length hold the same bytes. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// WebGPU 2D Renderer
// ---------------------------------------------------------------------------

/**
 * WebGPU-backed 2D mathematical plot renderer.
 * Implements IRenderer with progressive enhancement — call initialize() first,
 * then render() for each frame.
 */
export class WebGPU2DRenderer implements IRenderer {
  readonly backend: RenderBackend = 'webgpu';
  readonly canvas: HTMLCanvasElement;

  // Core WebGPU objects
  private device: GPUDevice | null = null;
  private context: GPUCanvasContext | null = null;
  private canvasContextTaken = false;
  private preferredFormat: GPUTextureFormat = 'bgra8unorm';

  // Pipeline cache: one pipeline per shader type
  private pipelines: Map<string, CompiledPipeline> = new Map();

  // Shared bind group layouts (2-tier: scene per-frame, draw per-call)
  private sceneBindGroupLayout: GPUBindGroupLayout | null = null;
  private drawBindGroupLayout: GPUBindGroupLayout | null = null;
  private regionBindGroupLayout: GPUBindGroupLayout | null = null;
  private frameSceneBindGroup: GPUBindGroup | null = null;
  private sceneUniformsDirty = true;

  // Persistent scene uniform buffer (re-written when the view changes)
  private sceneUniformBuffer: GPUBuffer | null = null;

  // Per-frame draw-uniform ring buffer (dynamic-offset slots). Every draw
  // writes its uniforms into its own 256-byte slot and binds the ONE shared
  // bind group with a dynamic offset — queue.writeBuffer executes before
  // submit, so a single shared buffer would be last-write-wins across the
  // whole frame (every draw would read the final color).
  private drawUniformBuffer: GPUBuffer | null = null;
  private drawUniformCapacity = DRAW_UNIFORM_INITIAL_SLOTS;
  private drawSlotIndex = 0;
  private drawBindGroup: GPUBindGroup | null = null;

  // Region field textures, uniforms and bind groups kept across frames.
  // `regionEntries` is insertion-ordered (first = least recently used) and
  // bounds the cache; `regionIndex` finds an entry from its first field.
  private regionEntries = new Set<RegionCacheEntry>();
  private regionIndex = new WeakMap<ScalarField, RegionCacheEntry[]>();
  private frameId = 0;

  // GPU resources created during a frame (colliding region uniforms,
  // retired ring buffers) — destroyed right after queue.submit.
  private frameTransientResources: Array<GPUBuffer | GPUTexture> = [];

  // Re-usable vertex staging buffer pool
  private vertexBuffers: FrameBuffer[] = [];
  private frameBufferIndex = 0;

  // Adaptive-sample cache for Cartesian y = f(x) functions, keyed by
  // function identity, x-domain, y-span and CSS pixel size (see utils/sample-cache.ts)
  private sampleCache: CartesianSampleCache = new CartesianSampleCache();

  // Scalar-field cache for relation plots, keyed by field-closure
  // identity + viewport + resolution (see utils/implicit-field.ts)
  private fieldCache: ScalarFieldCache = new ScalarFieldCache();

  // Transformation matrices
  /** Scale-only: vertices arrive relative to {@link viewCenter}. */
  private viewMatrix: Float32Array | null = null;
  private viewMatrixViewport: Viewport | null = null;
  /** Viewport centre in math space, subtracted in f64 from every vertex before the f32 upload. */
  private viewCenter: Point2D = { x: 0, y: 0 };
  private projectionMatrix: Float32Array | null = null;

  // Performance tracking
  private metrics: PerformanceMetrics = {
    initTime: 0,
    renderTime: 0,
    frameTime: 0,
    fps: 0,
    memoryUsage: 0,
    pointCount: 0,
    drawCalls: 0,
  };

  private frameCount = 0;
  private fpsUpdateTime = 0;
  private lastFrameTime = 0;

  // Context loss recovery
  private isLost = false;
  /** Set by dispose(); an initialize() still in flight then releases what it created and rejects. */
  private disposed = false;
  /** The last config handed to render(); recovery redraws it. */
  private lastConfig: PlotConfig | null = null;
  private deviceLostCallback: (() => void) | null = null;

  /** Theme of the frame being drawn, resolved once per render(). */
  private theme: ResolvedPlotTheme = resolveTheme({});
  /** Math-space rectangle of the frame being drawn; series dashes are measured against it. */
  private frameViewport: Viewport = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  // ---------------------------------------------------------------------------
  // IRenderer.initialize
  // ---------------------------------------------------------------------------

  /**
   * Initialises the WebGPU device, uniform buffers, pipelines and canvas context.
   * Must be awaited before calling render().
   *
   * All device work runs inside a `validation` error scope and builds its
   * pipelines with `createRenderPipelineAsync`, so a failure rejects here
   * instead of surfacing later as an uncaptured error. The canvas context is
   * acquired last: a canvas that has handed out a `webgpu` context can never
   * give out a `webgl2` or `2d` one, so every failure before that point leaves
   * the canvas usable by a fallback renderer.
   */
  async initialize(): Promise<void> {
    const startTime = performance.now();

    if (!('gpu' in navigator)) {
      throw new Error('WebGPU is not supported in this browser.');
    }

    // Request adapter (prefer high-performance GPU)
    const adapter = await navigator.gpu.requestAdapter({
      powerPreference: 'high-performance',
    });
    this.throwIfDisposed();

    if (!adapter) {
      throw new Error(
        'No WebGPU adapter found. Ensure you are using a supported browser/OS/GPU combination.',
      );
    }

    // The renderer stays within the default limits, so it requests none.
    const device = await adapter.requestDevice({ label: 'NextCalc-WebGPU-2D' });
    if (this.disposed) {
      // dispose() ran while the device was being created, so nothing owns it.
      device.destroy();
      this.throwIfDisposed();
    }
    this.device = device;

    // Set up context loss recovery and report errors outside any error scope
    this.watchDeviceLost(device);
    device.addEventListener('uncapturederror', (event) => {
      console.error(`WebGPU uncaptured error: ${event.error.message}`);
    });

    this.preferredFormat = navigator.gpu.getPreferredCanvasFormat();

    // The scope is always popped; a rejected pipeline wins over the scope's error.
    device.pushErrorScope('validation');
    let resourceError: unknown = null;
    try {
      await this.createDeviceResources();
    } catch (error) {
      resourceError = error;
    }
    const scopeError = await device.popErrorScope();
    // dispose() already destroyed `device`; the context was never taken.
    this.throwIfDisposed();
    if (resourceError) throw resourceError;
    if (scopeError) {
      throw new Error(`WebGPU initialisation failed validation: ${scopeError.message}`);
    }

    // Configure canvas context last (see the method comment)
    this.context = this.canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!this.context) {
      throw new Error('Could not get WebGPU canvas context.');
    }
    this.canvasContextTaken = true;
    this.context.configure({
      device: this.device,
      format: this.preferredFormat,
      alphaMode: 'premultiplied',
    });

    // Initialise projection matrix
    this.updateProjectionMatrix();

    this.metrics.initTime = performance.now() - startTime;
    console.debug(`WebGPU 2D Renderer initialised in ${this.metrics.initTime.toFixed(2)} ms`);
  }

  /** Rejects an in-flight initialize() once dispose() has run. */
  private throwIfDisposed(): void {
    if (this.disposed) {
      throw new Error('WebGPU2DRenderer: disposed during initialisation.');
    }
  }

  /**
   * Whether this renderer has taken the canvas's `webgpu` context. Once it
   * has, no other backend can render into the same canvas.
   */
  get hasCanvasContext(): boolean {
    return this.canvasContextTaken;
  }

  /** Creates the uniform buffers, bind group layouts and pipelines on the device. */
  private async createDeviceResources(): Promise<void> {
    if (!this.device) return;

    // Allocate persistent uniform buffers
    this.sceneUniformBuffer = this.device.createBuffer({
      label: 'SceneUniforms',
      size: SCENE_UNIFORM_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    this.drawUniformCapacity = DRAW_UNIFORM_INITIAL_SLOTS;
    this.drawUniformBuffer = this.device.createBuffer({
      label: 'DrawUniforms-ring',
      size: this.drawUniformCapacity * DRAW_UNIFORM_SLOT_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Create shared bind group layouts for 2-tier system
    this.sceneBindGroupLayout = this.device.createBindGroupLayout({
      label: 'scene-bgl',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: { type: 'uniform' },
        },
      ],
    });

    this.drawBindGroupLayout = this.device.createBindGroupLayout({
      label: 'draw-bgl',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: {
            type: 'uniform',
            hasDynamicOffset: true,
            minBindingSize: DRAW_UNIFORM_BYTES,
          },
        },
      ],
    });

    // ONE reusable draw bind group — draws select their slot via dynamic
    // offset in setBindGroup instead of creating a bind group per draw.
    this.drawBindGroup = this.device.createBindGroup({
      label: 'draw-bind-group',
      layout: this.drawBindGroupLayout,
      entries: [
        {
          binding: 0,
          resource: { buffer: this.drawUniformBuffer, offset: 0, size: DRAW_UNIFORM_BYTES },
        },
      ],
    });

    // Region-fill resources: uniforms + unfilterable r32float field array
    // (r32float is not filterable without the optional 'float32-filterable'
    // feature; the shader does manual bilinear via textureLoad)
    this.regionBindGroupLayout = this.device.createBindGroupLayout({
      label: 'region-bgl',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.FRAGMENT,
          buffer: { type: 'uniform' },
        },
        {
          binding: 1,
          visibility: GPUShaderStage.FRAGMENT,
          texture: { sampleType: 'unfilterable-float', viewDimension: '2d-array' },
        },
      ],
    });

    // Compile all pipelines eagerly
    await this.compilePipelines();
  }

  // ---------------------------------------------------------------------------
  // Device loss recovery
  // ---------------------------------------------------------------------------

  /**
   * Releases GPU resources (buffers, pipelines, bind groups) without
   * destroying the device itself. Called before re-initialisation on
   * device recovery to avoid leaking the old resources.
   */
  private releaseGPUResources(): void {
    for (const fb of this.vertexBuffers) {
      fb.gpuBuffer.destroy();
    }
    this.vertexBuffers = [];

    for (const resource of this.frameTransientResources) {
      resource.destroy();
    }
    this.frameTransientResources = [];
    this.destroyRegionCache();

    if (this.sceneUniformBuffer) {
      this.sceneUniformBuffer.destroy();
      this.sceneUniformBuffer = null;
    }
    if (this.drawUniformBuffer) {
      this.drawUniformBuffer.destroy();
      this.drawUniformBuffer = null;
    }
    this.drawBindGroup = null;
    this.drawSlotIndex = 0;

    this.pipelines.clear();
    this.sceneBindGroupLayout = null;
    this.drawBindGroupLayout = null;
    this.regionBindGroupLayout = null;
    this.frameSceneBindGroup = null;
    this.sceneUniformsDirty = true;

    if (this.context) {
      this.context.unconfigure();
      this.context = null;
    }
  }

  /** Destroys every cached region texture and uniform buffer. */
  private destroyRegionCache(): void {
    for (const entry of this.regionEntries) {
      entry.texture.destroy();
      entry.uniformBuffer.destroy();
    }
    this.regionEntries.clear();
    this.regionIndex = new WeakMap();
  }

  private watchDeviceLost(device: GPUDevice): void {
    device.lost
      .then((info) => {
        if (this.disposed || this.device !== device) return;
        this.isLost = true;
        console.warn(`WebGPU device lost (reason: ${info.reason}): ${info.message}`);

        if (info.reason !== 'destroyed') {
          console.debug('Attempting WebGPU device recovery…');
          this.releaseGPUResources();
          this.initialize()
            .then(() => {
              this.isLost = false;
              console.debug('WebGPU device recovered.');
              this.redrawAfterRecovery();
              this.deviceLostCallback?.();
            })
            .catch((err) => {
              // A dispose() during recovery is not a failure.
              if (!this.disposed) console.error('WebGPU device recovery failed:', err);
            });
        }
      })
      .catch(() => {
        // Promise rejection from device.lost is expected on device destruction
      });
  }

  /** Redraws the last rendered config on the recovered device so the canvas is not left blank. */
  private redrawAfterRecovery(): void {
    if (!this.lastConfig) return;
    try {
      this.render(this.lastConfig);
    } catch (err) {
      console.error('WebGPU redraw after device recovery failed:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // Pipeline compilation
  // ---------------------------------------------------------------------------

  /**
   * Builds every pipeline the renderer draws with: the instanced line-strip
   * pipeline, the instanced line-list pipelines for grids, axes, arrows,
   * dashed boundaries and dashed series, and the region-fill pipeline. All are built in
   * parallel with `createRenderPipelineAsync`, which rejects on failure.
   */
  private async compilePipelines(): Promise<void> {
    if (!this.device) return;

    const jobs: Array<[string, Promise<CompiledPipeline>]> = [
      [LINE_STRIP_PIPELINE, this.createLinePipeline(LINE_STRIP_PIPELINE, 'strip')],
      ...LINE_LIST_PIPELINES.map((name): [string, Promise<CompiledPipeline>] => [
        name,
        this.createLinePipeline(name, 'list'),
      ]),
      [regionFillShaderWGSL.name, this.createRegionPipeline(regionFillShaderWGSL)],
    ];

    const built = await Promise.all(jobs.map(([, job]) => job));
    jobs.forEach(([name], k) => {
      this.pipelines.set(name, built[k]!);
    });
  }

  /**
   * Creates the triangle-list pipeline for relation region fills.
   * Uses the region bind group layout (uniforms + field texture array) at
   * group 1 instead of the shared draw-uniform layout.
   */
  private async createRegionPipeline(shader: WGSLShaderSource): Promise<CompiledPipeline> {
    const device = this.device!;

    const pipelineLayout = device.createPipelineLayout({
      label: `${shader.name}-layout`,
      bindGroupLayouts: [this.sceneBindGroupLayout!, this.regionBindGroupLayout!],
    });

    const vertModule = device.createShaderModule({
      label: `${shader.name}-vert`,
      code: shader.vertex,
    });

    const fragModule = device.createShaderModule({
      label: `${shader.name}-frag`,
      code: shader.fragment,
    });

    const pipeline = await device.createRenderPipelineAsync({
      label: shader.name,
      layout: pipelineLayout,
      vertex: {
        module: vertModule,
        entryPoint: 'vsMain',
        buffers: [
          {
            arrayStride: 8,
            stepMode: 'vertex',
            attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }],
          },
        ],
      },
      fragment: {
        module: fragModule,
        entryPoint: 'fsMain',
        targets: [
          {
            format: this.preferredFormat,
            blend: {
              color: {
                srcFactor: 'src-alpha',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
              alpha: {
                srcFactor: 'one',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
            },
          },
        ],
      },
      primitive: {
        topology: 'triangle-list',
      },
    });

    return { pipeline, bindGroupLayout: this.regionBindGroupLayout! };
  }

  /**
   * Creates an instanced thick-line pipeline over {@link lineShaderWGSL}
   * (triangle-list, six vertices per segment instance).
   *
   * - `strip`: slot 0 and slot 1 are the same point buffer bound one point
   *   apart, both stepped per instance, so instance i is the segment from
   *   point i to point i + 1.
   * - `list`: one slot stepped per instance over point pairs, so instance i is
   *   the segment from point 2i to point 2i + 1.
   */
  private async createLinePipeline(
    label: string,
    layout: 'strip' | 'list',
  ): Promise<CompiledPipeline> {
    const device = this.device!;

    const pipelineLayout = device.createPipelineLayout({
      label: `${label}-layout`,
      bindGroupLayouts: [this.sceneBindGroupLayout!, this.drawBindGroupLayout!],
    });

    const vertModule = device.createShaderModule({
      label: `${label}-vert`,
      code: lineShaderWGSL.vertex,
    });

    const fragModule = device.createShaderModule({
      label: `${label}-frag`,
      code: lineShaderWGSL.fragment,
    });

    const buffers: GPUVertexBufferLayout[] =
      layout === 'strip'
        ? [
            {
              arrayStride: POINT_BYTES,
              stepMode: 'instance',
              attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }],
            },
            {
              arrayStride: POINT_BYTES,
              stepMode: 'instance',
              attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x2' }],
            },
          ]
        : [
            {
              arrayStride: 2 * POINT_BYTES,
              stepMode: 'instance',
              attributes: [
                { shaderLocation: 0, offset: 0, format: 'float32x2' },
                { shaderLocation: 1, offset: POINT_BYTES, format: 'float32x2' },
              ],
            },
          ];

    const pipeline = await device.createRenderPipelineAsync({
      label,
      layout: pipelineLayout,
      vertex: {
        module: vertModule,
        entryPoint: 'vsMain',
        buffers,
      },
      fragment: {
        module: fragModule,
        entryPoint: 'fsMain',
        targets: [
          {
            format: this.preferredFormat,
            blend: {
              color: {
                srcFactor: 'src-alpha',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
              alpha: {
                srcFactor: 'one',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
            },
          },
        ],
      },
      primitive: {
        topology: 'triangle-list',
      },
    });

    return { pipeline, bindGroupLayout: this.drawBindGroupLayout! };
  }

  // ---------------------------------------------------------------------------
  // IRenderer.render
  // ---------------------------------------------------------------------------

  render(config: PlotConfig): void {
    // While the device is lost, the newest config is remembered so recovery
    // redraws it; recovery releases the context, so this check comes first.
    if (this.isLost && !this.disposed) {
      this.lastConfig = config;
      console.warn('WebGPU2DRenderer: device lost, skipping frame.');
      return;
    }

    if (!this.device || !this.context) {
      throw new Error('WebGPU2DRenderer: not initialized. Call initialize() first.');
    }

    this.lastConfig = config;
    this.frameId++;

    // The scene uniforms (MVP) must describe THIS call's viewport before any
    // draw is encoded, and the clear needs the theme, so resolve both up front.
    const frame = this.frameSetup(config);
    this.theme = frame.theme;
    this.frameViewport = frame.viewport;
    this.updateViewMatrix(frame.viewport);

    const startTime = performance.now();
    this.metrics.drawCalls = 0;
    this.metrics.pointCount = 0;
    this.frameBufferIndex = 0;
    this.drawSlotIndex = 0;

    // Acquire swap-chain texture
    let currentTexture: GPUTexture;
    try {
      currentTexture = this.context.getCurrentTexture();
    } catch {
      console.warn('WebGPU2DRenderer: failed to acquire swap-chain texture.');
      return;
    }

    const view = currentTexture.createView();

    // Build a command encoder for this frame
    const encoder = this.device.createCommandEncoder({ label: 'frame-encoder' });

    // Begin render pass with clear
    const renderPass = encoder.beginRenderPass({
      label: 'main-pass',
      colorAttachments: [
        {
          view,
          clearValue: this.theme.background,
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });

    // Write the scene uniforms for this frame's viewport (cached until the
    // viewport or canvas size changes)
    this.ensureFrameSceneBindGroup();

    try {
      switch (config.type) {
        case '2d-cartesian':
          this.renderCartesian(renderPass, config);
          break;
        case '2d-polar':
          this.renderPolar(renderPass, config);
          break;
        case '2d-parametric':
          this.renderParametric(renderPass, config);
          break;
        case '2d-relation':
          this.renderRelation(renderPass, config);
          break;
        case '2d-vector-field':
          this.renderVectorField(renderPass, config);
          break;
        default: {
          throw new Error(
            `WebGPU2DRenderer: unsupported plot type "${(config as PlotConfig).type}". ` +
              '3D plots must use WebGL3DRenderer.',
          );
        }
      }
    } finally {
      renderPass.end();
    }

    // Submit commands
    this.device.queue.submit([encoder.finish()]);

    // Release per-frame GPU resources (colliding region uniforms and any
    // ring buffer retired by a mid-frame grow) now that the commands
    // referencing them have been submitted.
    for (const resource of this.frameTransientResources) {
      resource.destroy();
    }
    this.frameTransientResources = [];

    this.metrics.renderTime = performance.now() - startTime;
    this.updateFPS();
  }

  // ---------------------------------------------------------------------------
  // Plot type renderers
  // ---------------------------------------------------------------------------

  private renderCartesian(pass: GPURenderPassEncoder, config: Plot2DCartesianConfig): void {
    this.drawGrid(pass, config.viewport, config.xAxis, config.yAxis);
    this.drawAxes(pass, config.viewport);

    config.functions.forEach((func, i) => {
      this.drawFunction2D(
        pass,
        func.fn,
        config.viewport,
        seriesColor(this.theme, func.style?.line?.color, i),
        func.style?.line?.width ?? LINE_WIDTHS.curve,
        func.style?.line?.dash,
      );
    });
  }

  private renderPolar(pass: GPURenderPassEncoder, config: Plot2DPolarConfig): void {
    this.drawPolarGrid(pass, config.rRange.max);

    config.functions.forEach((func, i) => {
      this.drawPolarFunction(
        pass,
        func.fn,
        config.thetaRange,
        seriesColor(this.theme, func.style?.line?.color, i),
        func.style?.line?.width ?? LINE_WIDTHS.curve,
        func.style?.line?.dash,
      );
    });
  }

  private renderParametric(pass: GPURenderPassEncoder, config: Plot2DParametricConfig): void {
    this.drawSimpleGrid(pass, config.viewport);
    this.drawAxes(pass, config.viewport);

    config.functions.forEach((func, i) => {
      this.drawParametricCurve(
        pass,
        func.x,
        func.y,
        config.tRange,
        config.viewport,
        seriesColor(this.theme, func.style?.line?.color, i),
        func.style?.line?.width ?? LINE_WIDTHS.curve,
        func.style?.line?.dash,
      );
    });
  }

  /**
   * Renders a 2D relation plot: shaded inequality regions (per-pixel sign(F)
   * shading over r32float field textures), implicit boundary contours
   * (dashed for strict operators), and any explicit y = f(x) functions.
   */
  private renderRelation(pass: GPURenderPassEncoder, config: Plot2DRelationConfig): void {
    const { viewport, resolution = DEFAULT_FIELD_RESOLUTION } = config;

    // Grid and axes when the config has axes, else the simple grid and axes
    if (config.xAxis && config.yAxis) {
      this.drawGrid(pass, viewport, config.xAxis, config.yAxis);
    } else {
      this.drawSimpleGrid(pass, viewport);
    }
    this.drawAxes(pass, viewport);

    // Explicit y = f(x) functions rendered alongside the relations
    const explicit = config.explicitFunctions ?? [];
    explicit.forEach((func, i) => {
      this.drawFunction2D(
        pass,
        func.fn,
        viewport,
        seriesColor(this.theme, func.style?.line?.color, i),
        func.style?.line?.width ?? LINE_WIDTHS.curve,
        func.style?.line?.dash,
      );
    });

    // Sample every relation's field once (cached per fn identity + viewport)
    const fields = config.relations.map((rel) =>
      this.fieldCache.get(rel.field, viewport, resolution),
    );

    // --- Region fills -----------------------------------------------------
    // Resolve entries into layer sets: each set is drawn as ONE region pass
    // whose in-shader mask multiplication intersects its layers.
    const fillable = config.relations
      .map((rel, index) => ({ rel, index }))
      .filter(({ rel }) => rel.op !== '=');

    const layerSets: number[][] = [];
    if (config.combine === 'intersection') {
      if (fillable.length > 0) layerSets.push(fillable.map((entry) => entry.index));
    } else {
      const grouped = new Map<number, number[]>();
      for (const { rel, index } of fillable) {
        if (rel.group !== undefined) {
          const set = grouped.get(rel.group);
          if (set) {
            set.push(index);
          } else {
            grouped.set(rel.group, [index]);
          }
        } else {
          layerSets.push([index]);
        }
      }
      layerSets.push(...grouped.values());
    }

    for (const indices of layerSets) {
      this.drawRegionFill(pass, config, fields, indices);
    }

    // --- Boundary contours -------------------------------------------------
    // Dash lengths are in CSS pixels; x and y scale separately on a non-square viewport.
    const cssWidth = this.canvas.clientWidth || this.canvas.width || 1;
    const cssHeight = this.canvas.clientHeight || this.canvas.height || 1;
    const dashScale = dashScaleFor(cssWidth, cssHeight, viewport);

    for (let i = 0; i < config.relations.length; i++) {
      const rel = config.relations[i]!;
      const field = fields[i]!;
      const contours = marchingSquares(field, 0, field.dx, field.dy, viewport);

      const color = seriesColor(this.theme, rel.style?.line?.color, i);
      const width = rel.style?.line?.width ?? LINE_WIDTHS.curve;
      const strict = rel.op === '<' || rel.op === '>';

      for (const contour of contours) {
        if (contour.points.length < 2) continue;
        this.metrics.pointCount += contour.points.length;
        if (strict) {
          const dashes = dashPolyline(contour.points, STRICT_DASH_PX, STRICT_GAP_PX, dashScale);
          if (dashes.length < 2) continue;
          this.drawLineList(pass, dashes, 'cartesian-line-list', color, width);
        } else {
          this.drawLineStrip(pass, contour.points, color, width);
        }
      }
    }
  }

  /**
   * Records a single full-viewport region draw whose fragment stage shades
   * pixels where every layer's dir·F is positive. The layers live in one
   * r32float texture_2d_array that is uploaded once per field set and reused
   * until the fields change; an intersection of more than
   * {@link REGION_MAX_LAYERS} relations is combined on the CPU into one layer.
   */
  private drawRegionFill(
    pass: GPURenderPassEncoder,
    config: Plot2DRelationConfig,
    fields: ScalarField[],
    indices: number[],
  ): void {
    const device = this.device;
    if (!device || indices.length === 0 || !this.regionBindGroupLayout) return;

    const compiled = this.pipelines.get('region-fill');
    if (!compiled) return;

    const first = fields[indices[0]!];
    if (!first) return;

    const { cols, rows } = first;
    const { viewport } = config;

    // Per-layer sign: the shader shades where dir·F > 0.
    const dirOf = (index: number): 1 | -1 => {
      const op = config.relations[index]!.op;
      return op === '<' || op === '<=' ? -1 : 1;
    };
    const setFields = indices.map((index) => fields[index]!);
    const combine = indices.length > REGION_MAX_LAYERS;
    // The combined layer already carries every direction.
    const dirs: Array<1 | -1> = combine ? [1] : indices.map(dirOf);
    const combinedDirs = combine ? indices.map(dirOf).join() : '';

    // Region uniforms — fill style comes from the set's first entry; without
    // a fill colour the region takes the entry's boundary colour
    const firstRel = config.relations[indices[0]!]!;
    const fill = firstRel.style?.fill;
    const fillColor = fill
      ? parseColor(fill.color)
      : seriesColor(this.theme, firstRel.style?.line?.color, indices[0]!);
    const fillOpacity = fill?.opacity ?? 0.25;

    const uniformData = new ArrayBuffer(REGION_UNIFORM_BYTES);
    const f32 = new Float32Array(uniformData);
    const u32 = new Uint32Array(uniformData);
    f32[0] = fillColor.r;
    f32[1] = fillColor.g;
    f32[2] = fillColor.b;
    f32[3] = fillColor.a * fillOpacity;
    // Relative to the viewport centre, like every vertex: the quad below and
    // the shader's mathPos share this frame.
    const halfWidth = (viewport.xMax - viewport.xMin) / 2;
    const halfHeight = (viewport.yMax - viewport.yMin) / 2;
    f32[4] = -halfWidth;
    f32[5] = -halfHeight;
    f32[6] = viewport.xMax - viewport.xMin;
    f32[7] = viewport.yMax - viewport.yMin;
    f32[8] = cols;
    f32[9] = rows;
    u32[10] = dirs.length;
    for (let l = 0; l < dirs.length; l++) {
      f32[12 + l] = dirs[l]!;
    }
    const uniformBytes = new Uint8Array(uniformData);

    let entry = this.findRegionEntry(setFields, combinedDirs);
    let bindGroup: GPUBindGroup;
    if (!entry) {
      entry = this.createRegionEntry(
        setFields,
        combinedDirs,
        uniformBytes,
        cols,
        rows,
        config,
        indices,
      );
      bindGroup = entry.bindGroup;
    } else if (entry.frame === this.frameId) {
      // Already bound this frame (two sets over the same fields): a shared
      // uniform buffer would be last-write-wins, so this draw gets its own.
      const uniformBuffer = device.createBuffer({
        label: 'region-uniforms',
        size: REGION_UNIFORM_BYTES,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(uniformBuffer, 0, uniformData);
      this.frameTransientResources.push(uniformBuffer);
      bindGroup = device.createBindGroup({
        label: 'region-bind-group',
        layout: this.regionBindGroupLayout,
        entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
          { binding: 1, resource: entry.texture.createView({ dimension: '2d-array' }) },
        ],
      });
    } else {
      bindGroup = entry.bindGroup;
      if (!sameBytes(entry.uniformBytes, uniformBytes)) {
        device.queue.writeBuffer(entry.uniformBuffer, 0, uniformData);
        entry.uniformBytes = uniformBytes;
      }
    }
    entry.frame = this.frameId;

    // Full-viewport quad relative to the viewport centre (two triangles)
    const quad = new Float32Array([
      -halfWidth,
      -halfHeight,
      halfWidth,
      -halfHeight,
      halfWidth,
      halfHeight,
      -halfWidth,
      -halfHeight,
      halfWidth,
      halfHeight,
      -halfWidth,
      halfHeight,
    ]);
    const vertexBuffer = this.acquireVertexBuffer(quad.byteLength);
    device.queue.writeBuffer(vertexBuffer, 0, quad);

    pass.setPipeline(compiled.pipeline);
    pass.setBindGroup(0, this.frameSceneBindGroup!);
    pass.setBindGroup(1, bindGroup);
    pass.setVertexBuffer(0, vertexBuffer);
    pass.draw(6);
    this.metrics.drawCalls++;
  }

  /** Finds the cached region entry for exactly these fields (and CPU-combine directions) and marks it most recently used. */
  private findRegionEntry(
    fields: ScalarField[],
    combinedDirs: string,
  ): RegionCacheEntry | undefined {
    const candidates = this.regionIndex.get(fields[0]!);
    const entry = candidates?.find(
      (e) =>
        e.combinedDirs === combinedDirs &&
        e.fields.length === fields.length &&
        e.fields.every((f, i) => f === fields[i]),
    );
    if (entry) {
      this.regionEntries.delete(entry);
      this.regionEntries.add(entry);
    }
    return entry;
  }

  /**
   * Uploads a field set into a new r32float texture array (one layer per
   * relation, or a single CPU-combined layer) and caches it with its uniform
   * buffer and bind group, evicting the least recently used entries.
   */
  private createRegionEntry(
    fields: ScalarField[],
    combinedDirs: string,
    uniformBytes: Uint8Array,
    cols: number,
    rows: number,
    config: Plot2DRelationConfig,
    indices: number[],
  ): RegionCacheEntry {
    const device = this.device!;

    const grids: ScalarGrid[] =
      combinedDirs === ''
        ? fields
        : [
            combineIntersectionGrids(
              fields.map((f, i) => {
                const op = config.relations[indices[i]!]!.op;
                const dir: 1 | -1 = op === '<' || op === '<=' ? -1 : 1;
                return { field: f, dir };
              }),
            ),
          ];

    const texture = device.createTexture({
      label: 'relation-fields',
      format: 'r32float',
      size: { width: cols, height: rows, depthOrArrayLayers: grids.length },
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });

    // bytesPerRow must be 256-byte aligned (cols*4 generally is not — e.g.
    // 257*4 = 1028), so rows are padded into a staging array. writeTexture
    // copies the data at call time, so the staging array is safely reused
    // across layers.
    const bytesPerRow = Math.ceil((cols * 4) / 256) * 256;
    const floatsPerRow = bytesPerRow / 4;
    const staging = new Float32Array(floatsPerRow * rows);
    for (let l = 0; l < grids.length; l++) {
      const { values } = grids[l]!;
      for (let i = 0; i < rows; i++) {
        const base = i * floatsPerRow;
        // Float64 -> Float32 narrowing happens in the typed-array copy
        staging.set(values.subarray(i * cols, (i + 1) * cols), base);
      }
      device.queue.writeTexture(
        { texture, origin: { x: 0, y: 0, z: l } },
        staging,
        { bytesPerRow, rowsPerImage: rows },
        { width: cols, height: rows, depthOrArrayLayers: 1 },
      );
    }

    const uniformBuffer = device.createBuffer({
      label: 'region-uniforms',
      size: REGION_UNIFORM_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(uniformBuffer, 0, uniformBytes.buffer as ArrayBuffer);

    const bindGroup = device.createBindGroup({
      label: 'region-bind-group',
      layout: this.regionBindGroupLayout!,
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: texture.createView({ dimension: '2d-array' }) },
      ],
    });

    const entry: RegionCacheEntry = {
      fields,
      combinedDirs,
      texture,
      uniformBuffer,
      bindGroup,
      gpuBytes: cols * rows * grids.length * 4 + REGION_UNIFORM_BYTES,
      uniformBytes,
      frame: -1,
    };

    const key = fields[0]!;
    const candidates = this.regionIndex.get(key);
    if (candidates) candidates.push(entry);
    else this.regionIndex.set(key, [entry]);
    this.regionEntries.add(entry);

    while (this.regionEntries.size > REGION_CACHE_MAX_ENTRIES) {
      const oldest = this.regionEntries.values().next().value;
      if (!oldest) break;
      this.regionEntries.delete(oldest);
      if (oldest.frame === this.frameId) {
        // Already bound in this frame's pass: destroy only after the submit.
        this.frameTransientResources.push(oldest.texture, oldest.uniformBuffer);
      } else {
        oldest.texture.destroy();
        oldest.uniformBuffer.destroy();
      }
      const siblings = this.regionIndex.get(oldest.fields[0]!);
      const at = siblings?.indexOf(oldest) ?? -1;
      if (siblings && at >= 0) siblings.splice(at, 1);
    }

    return entry;
  }

  private renderVectorField(pass: GPURenderPassEncoder, config: Plot2DVectorFieldConfig): void {
    const { field, viewport, resolution = { x: 20, y: 20 }, style } = config;

    if (config.xAxis && config.yAxis) {
      this.drawGrid(pass, viewport, config.xAxis, config.yAxis);
      this.drawAxes(pass, viewport);
    }

    const dx = (viewport.xMax - viewport.xMin) / resolution.x;
    const dy = (viewport.yMax - viewport.yMin) / resolution.y;
    const scale = style?.arrow?.scale ?? 0.5;
    const normalize = style?.arrow?.normalize ?? false;
    const headSize = style?.arrow?.headSize ?? 0.2;
    const color = parseColor(style?.arrow?.color ?? this.theme.arrow);

    // Every arrow (shaft + two barbs) goes into ONE instanced line-list draw.
    const segments: Point2D[] = [];
    let arrowCount = 0;

    for (let i = 0; i <= resolution.y; i++) {
      for (let j = 0; j <= resolution.x; j++) {
        const x = viewport.xMin + j * dx;
        const y = viewport.yMin + i * dy;

        let vx: number;
        let vy: number;
        try {
          vx = field.x(x, y);
          vy = field.y(x, y);
        } catch {
          continue;
        }

        if (!Number.isFinite(vx) || !Number.isFinite(vy)) continue;

        let arrowScale: number;
        if (normalize) {
          const mag = Math.sqrt(vx * vx + vy * vy);
          arrowScale = mag > 0 ? (scale * Math.min(dx, dy)) / mag : scale * Math.min(dx, dy);
        } else {
          arrowScale = scale * Math.min(dx, dy);
        }

        const endX = x + vx * arrowScale;
        const endY = y + vy * arrowScale;

        pushArrowSegments(segments, x, y, endX, endY, headSize);
        arrowCount++;
      }
    }

    this.drawLineList(pass, segments, 'cartesian-line-list', color, LINE_WIDTHS.arrow);
    this.metrics.pointCount += arrowCount;
  }

  // ---------------------------------------------------------------------------
  // Primitive drawing helpers
  // ---------------------------------------------------------------------------

  /**
   * Draws one series: its runs as instanced strips, or, when `dash` is not
   * empty, as dashes measured in CSS pixels along the arc of each run
   * (dashPattern over the frame's viewport) and shortened to butt-cap extents
   * (buttCapDashes), drawn as one line list (ruling 98).
   */
  private drawSeries(
    pass: GPURenderPassEncoder,
    segments: Point2D[][],
    color: RGBA,
    width: number,
    dash: readonly number[] | undefined,
  ): void {
    if (dash === undefined || dash.length === 0) {
      for (const segment of segments) {
        this.metrics.pointCount += segment.length;
        this.drawLineStrip(pass, segment, color, width);
      }
      return;
    }
    const cssWidth = this.canvas.clientWidth || this.canvas.width || 1;
    const cssHeight = this.canvas.clientHeight || this.canvas.height || 1;
    const scale = dashScaleFor(cssWidth, cssHeight, this.frameViewport);
    // Half the line width in CSS pixels (the width is in canvas pixels)
    const cap = (0.5 * width * cssWidth) / (this.canvas.width || cssWidth);
    // Dash only the frame plus two cap radii: a sampled curve can run 1e11 px off screen
    const v = this.frameViewport;
    const clip = {
      xMin: v.xMin - (2 * cap) / scale.x,
      xMax: v.xMax + (2 * cap) / scale.x,
      yMin: v.yMin - (2 * cap) / scale.y,
      yMax: v.yMax + (2 * cap) / scale.y,
    };
    const dashes: Point2D[] = [];
    for (const segment of segments) {
      this.metrics.pointCount += segment.length;
      for (const point of buttCapDashes(dashPattern(segment, dash, scale, clip), cap, scale)) {
        dashes.push(point);
      }
    }
    this.drawLineList(pass, dashes, 'cartesian-line-list', color, width);
  }

  /**
   * Evaluates fn(x) over the viewport x range, then draws the resulting
   * polyline as instanced strips. The sampler emits NaN-y break markers at
   * poles/domain gaps — each contiguous segment is drawn as its own strip so
   * discontinuities are never bridged (a dashed series goes through
   * drawSeries' line list).
   */
  private drawFunction2D(
    pass: GPURenderPassEncoder,
    fn: (x: number) => number,
    viewport: Viewport,
    color: RGBA,
    width: number,
    dash: readonly number[] | undefined,
  ): void {
    const points = this.sampleCache.get(fn, viewport.xMin, viewport.xMax, {
      yMin: viewport.yMin,
      yMax: viewport.yMax,
      width: this.canvas.clientWidth || this.canvas.width || 1,
      height: this.canvas.clientHeight || this.canvas.height || 1,
    });
    this.drawSeries(pass, splitSampleSegments(points), color, width, dash);
  }

  /**
   * Evaluates polar function r = fn(theta), then draws it as instanced strips. The (r, theta) -> (x, y) conversion runs on the
   * CPU in f64, so it stays exact once the vertices are made relative to the
   * viewport centre.
   * Angles where r throws or is non-finite become break markers, and each
   * contiguous run is drawn as its own strip so gaps are never bridged (a
   * dashed series goes through drawSeries' line list).
   */
  private drawPolarFunction(
    pass: GPURenderPassEncoder,
    fn: (theta: number) => number,
    thetaRange: { min: number; max: number },
    color: RGBA,
    width: number,
    dash: readonly number[] | undefined,
  ): void {
    const samples = 1000;
    const dTheta = (thetaRange.max - thetaRange.min) / samples;
    const points: Point2D[] = [];

    for (let i = 0; i <= samples; i++) {
      const theta = thetaRange.min + i * dTheta;
      points.push(polarSample(fn, theta));
    }

    this.drawSeries(pass, splitSampleSegments(points), color, width, dash);
  }

  /**
   * Samples x(t), y(t) over tRange adaptively (1000 initial cells, refined
   * where the curve turns on screen) and draws the parametric curve. Samples
   * where either coordinate throws or is non-finite become break markers, and
   * each contiguous run is drawn as its own strip so gaps are never bridged
   * (a dashed series goes through drawSeries' line list).
   * The vertices are made relative to the viewport centre in f64 when they
   * are packed (see pointsToFloat32).
   */
  private drawParametricCurve(
    pass: GPURenderPassEncoder,
    xFn: (t: number) => number,
    yFn: (t: number) => number,
    tRange: { min: number; max: number },
    viewport: Viewport,
    color: RGBA,
    width: number,
    dash: readonly number[] | undefined,
  ): void {
    const { points } = adaptiveSampleParametric2D(
      xFn,
      yFn,
      tRange.min,
      tRange.max,
      { ...defaultSamplingConfig, initialSamples: 1000 },
      {
        ...viewport,
        width: this.canvas.clientWidth || this.canvas.width,
        height: this.canvas.clientHeight || this.canvas.height,
      },
    );

    this.drawSeries(pass, splitSampleSegments(points), color, width, dash);
  }

  /**
   * Vertex pairs of the vertical lines at {@link gridLines}(xMin, xMax, xStep)
   * followed by the horizontal lines at gridLines(yMin, yMax, yStep). A step
   * that is not finite, not positive or too fine for the viewport is replaced
   * by a nice step, so the line count stays bounded by `maxLines` per axis;
   * an undefined `maxLines` falls back to the gridLines default of 200.
   */
  private gridVertices(
    viewport: Viewport,
    xStep: number,
    yStep: number,
    maxLines?: number,
  ): Point2D[] {
    const lines: Point2D[] = [];
    for (const x of gridLines(viewport.xMin, viewport.xMax, xStep, maxLines)) {
      lines.push({ x, y: viewport.yMin }, { x, y: viewport.yMax });
    }
    for (const y of gridLines(viewport.yMin, viewport.yMax, yStep, maxLines)) {
      lines.push({ x: viewport.xMin, y }, { x: viewport.xMax, y });
    }
    return lines;
  }

  /**
   * Draws the grid of an axis config: vertical lines every x step and
   * horizontal lines every y step (see {@link gridVertices}), in the config's
   * grid colour, verbatim, at its opacity; nothing when the x axis's grid is
   * disabled.
   */
  private drawGrid(
    pass: GPURenderPassEncoder,
    viewport: Viewport,
    xAxis: AxisConfig,
    yAxis: AxisConfig,
  ): void {
    if (!xAxis.grid.enabled) return;
    const lines = this.gridVertices(viewport, xAxis.grid.majorStep, yAxis.grid.majorStep);
    const color = parseColor(xAxis.grid.color);
    this.drawLineList(
      pass,
      lines,
      'grid-list',
      { ...color, a: color.a * xAxis.grid.opacity },
      LINE_WIDTHS.grid,
    );
  }

  /**
   * Draws the theme-coloured grid of a plot without an axis config
   * (parametric and axis-less relation plots). The steps are left to
   * {@link gridLines}, which picks a nice step with at most
   * {@link SIMPLE_GRID_LINES} lines per axis.
   */
  private drawSimpleGrid(pass: GPURenderPassEncoder, viewport: Viewport): void {
    const lines = this.gridVertices(viewport, Number.NaN, Number.NaN, SIMPLE_GRID_LINES);
    this.drawLineList(pass, lines, 'grid-list', this.theme.grid, LINE_WIDTHS.grid);
  }

  /**
   * Draws polar grid: concentric circles + radial lines.
   */
  private drawPolarGrid(pass: GPURenderPassEncoder, rMax: number): void {
    const lines: Point2D[] = [];
    const { circles: numCircles, rays: numRadialLines } = POLAR_GRID;
    const circleSteps = 64;

    for (let i = 1; i <= numCircles; i++) {
      const r = (rMax * i) / numCircles;
      for (let j = 0; j < circleSteps; j++) {
        const t1 = (2 * Math.PI * j) / circleSteps;
        const t2 = (2 * Math.PI * (j + 1)) / circleSteps;
        lines.push(
          { x: r * Math.cos(t1), y: r * Math.sin(t1) },
          { x: r * Math.cos(t2), y: r * Math.sin(t2) },
        );
      }
    }

    for (let i = 0; i < numRadialLines; i++) {
      const theta = (2 * Math.PI * i) / numRadialLines;
      lines.push({ x: 0, y: 0 }, { x: rMax * Math.cos(theta), y: rMax * Math.sin(theta) });
    }

    this.drawLineList(pass, lines, 'grid-list', this.theme.grid, LINE_WIDTHS.grid);
  }

  /**
   * Draws the x = 0 and y = 0 axes in the theme's axis colour.
   */
  private drawAxes(pass: GPURenderPassEncoder, viewport: Viewport): void {
    const lines: Point2D[] = [];

    if (viewport.yMin <= 0 && viewport.yMax >= 0) {
      lines.push({ x: viewport.xMin, y: 0 }, { x: viewport.xMax, y: 0 });
    }
    if (viewport.xMin <= 0 && viewport.xMax >= 0) {
      lines.push({ x: 0, y: viewport.yMin }, { x: 0, y: viewport.yMax });
    }

    this.drawLineList(pass, lines, 'axis-list', this.theme.axis, LINE_WIDTHS.axis);
  }

  // ---------------------------------------------------------------------------
  // Low-level GPU draw calls
  // ---------------------------------------------------------------------------

  /**
   * Uploads a polyline and records one instanced draw of its segments: the
   * point buffer is bound to slot 0 and, one point later, to slot 1, so
   * instance i strokes point i to point i + 1.
   */
  private drawLineStrip(
    pass: GPURenderPassEncoder,
    points: Point2D[],
    color: RGBA,
    width: number,
  ): void {
    if (!this.device || points.length < 2) return;

    const compiled = this.pipelines.get(LINE_STRIP_PIPELINE);
    if (!compiled) return;

    const vertexData = this.pointsToFloat32(points);
    const vertexBuffer = this.acquireVertexBuffer(vertexData.byteLength);
    this.device.queue.writeBuffer(vertexBuffer, 0, vertexData);

    // Write this draw's uniforms into its own ring slot and bind the shared
    // draw bind group at that slot's dynamic offset.
    const slotOffset = this.writeDrawUniforms(color, width);

    pass.setPipeline(compiled.pipeline);
    pass.setBindGroup(0, this.frameSceneBindGroup!);
    pass.setBindGroup(1, this.drawBindGroup!, [slotOffset]);
    pass.setVertexBuffer(0, vertexBuffer, 0, vertexData.byteLength - POINT_BYTES);
    pass.setVertexBuffer(1, vertexBuffer, POINT_BYTES, vertexData.byteLength - POINT_BYTES);
    pass.draw(6, points.length - 1);

    this.metrics.drawCalls++;
  }

  /**
   * Uploads line-list vertex pairs and records one instanced draw: each
   * consecutive pair of points is an independent segment.
   */
  private drawLineList(
    pass: GPURenderPassEncoder,
    points: Point2D[],
    pipelineName: LineListPipeline,
    color: RGBA,
    width: number,
  ): void {
    if (!this.device || points.length < 2) return;

    // Line-list pipelines are built by compilePipelines() at initialisation
    const compiled = this.pipelines.get(pipelineName);
    if (!compiled) return;

    const vertexData = this.pointsToFloat32(points);
    const vertexBuffer = this.acquireVertexBuffer(vertexData.byteLength);
    this.device.queue.writeBuffer(vertexBuffer, 0, vertexData);

    // Write this draw's uniforms into its own ring slot and bind the shared
    // draw bind group at that slot's dynamic offset.
    const slotOffset = this.writeDrawUniforms(color, width);

    pass.setPipeline(compiled.pipeline);
    pass.setBindGroup(0, this.frameSceneBindGroup!);
    pass.setBindGroup(1, this.drawBindGroup!, [slotOffset]);
    pass.setVertexBuffer(0, vertexBuffer, 0, vertexData.byteLength);
    pass.draw(6, Math.floor(points.length / 2));

    this.metrics.drawCalls++;
  }

  // ---------------------------------------------------------------------------
  // Uniform buffer writes
  // ---------------------------------------------------------------------------

  /**
   * Writes the current MVP matrix and resolution to the scene uniform buffer.
   * Must be called after updateViewMatrix().
   */
  private writeSceneUniforms(): void {
    if (!this.device || !this.sceneUniformBuffer) return;

    const data = new Float32Array(SCENE_UNIFORM_BYTES / 4);

    // mvpMatrix (16 floats = 64 bytes)
    if (this.viewMatrix && this.projectionMatrix) {
      const mvp = multiply(this.projectionMatrix, this.viewMatrix);
      data.set(mvp, 0);
    }

    // resolution (2 floats at offset 16)
    data[16] = this.canvas.width;
    data[17] = this.canvas.height;

    // time (1 float at offset 18)
    data[18] = performance.now() / 1000;

    // _pad0 at offset 19 stays zero

    this.device.queue.writeBuffer(this.sceneUniformBuffer, 0, data);
  }

  /**
   * Writes a draw's colour and line width (with the shared feather) into the
   * next free 256-byte slot of the per-frame ring buffer and returns that
   * slot's byte offset for use as a dynamic bind-group offset. The ring grows
   * (doubling) when a frame records more draws than the current capacity.
   */
  private writeDrawUniforms(color: RGBA, lineWidth: number): number {
    if (!this.device || !this.drawUniformBuffer) return 0;

    if (this.drawSlotIndex >= this.drawUniformCapacity) {
      this.growDrawUniformRing();
    }
    const slotOffset = this.drawSlotIndex * DRAW_UNIFORM_SLOT_BYTES;
    this.drawSlotIndex++;

    const data = new Float32Array(DRAW_UNIFORM_BYTES / 4);

    // color (vec4) at offset 0, lineWidth at 16, feather at 20; _pad stays zero
    data[0] = color.r;
    data[1] = color.g;
    data[2] = color.b;
    data[3] = color.a;
    data[4] = lineWidth;
    data[5] = LINE_FEATHER_PX;

    this.device.queue.writeBuffer(this.drawUniformBuffer, slotOffset, data);
    return slotOffset;
  }

  /**
   * Doubles the draw-uniform ring capacity mid-frame. Draws already encoded
   * keep referencing the old buffer through the previously bound bind group,
   * so the old buffer is retired (destroyed after submit) rather than
   * destroyed immediately; subsequent draws bind the new group.
   */
  private growDrawUniformRing(): void {
    const device = this.device;
    if (!device || !this.drawBindGroupLayout) return;

    if (this.drawUniformBuffer) {
      this.frameTransientResources.push(this.drawUniformBuffer);
    }

    this.drawUniformCapacity *= 2;
    this.drawUniformBuffer = device.createBuffer({
      label: 'DrawUniforms-ring',
      size: this.drawUniformCapacity * DRAW_UNIFORM_SLOT_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.drawBindGroup = device.createBindGroup({
      label: 'draw-bind-group',
      layout: this.drawBindGroupLayout,
      entries: [
        {
          binding: 0,
          resource: { buffer: this.drawUniformBuffer, offset: 0, size: DRAW_UNIFORM_BYTES },
        },
      ],
    });
    this.drawSlotIndex = 0;
  }

  // ---------------------------------------------------------------------------
  // Per-frame scene bind group (cached until view changes)
  // ---------------------------------------------------------------------------

  /**
   * Creates or reuses the per-frame scene bind group.
   * Only re-creates the bind group and re-writes the scene uniform buffer
   * when the scene uniforms have been marked dirty (e.g. view/resize change).
   */
  private ensureFrameSceneBindGroup(): void {
    if (!this.device || !this.sceneBindGroupLayout || !this.sceneUniformBuffer) return;
    if (!this.sceneUniformsDirty && this.frameSceneBindGroup) return;

    this.writeSceneUniforms();
    this.frameSceneBindGroup = this.device.createBindGroup({
      layout: this.sceneBindGroupLayout,
      entries: [{ binding: 0, resource: { buffer: this.sceneUniformBuffer } }],
    });
    this.sceneUniformsDirty = false;
  }

  // ---------------------------------------------------------------------------
  // Matrix helpers
  // ---------------------------------------------------------------------------

  /**
   * The theme of a frame and the math-space rectangle it shows: the config's
   * viewport, or for polar plots the square of half-width `rRange.max` around
   * `center`, widened along the longer canvas side so circles stay round.
   */
  private frameSetup(config: PlotConfig): { viewport: Viewport; theme: ResolvedPlotTheme } {
    switch (config.type) {
      case '2d-polar':
        return {
          viewport: polarViewport(
            config.center?.x ?? 0,
            config.center?.y ?? 0,
            config.rRange.max,
            this.canvas.width,
            this.canvas.height,
          ),
          theme: resolveTheme(config),
        };
      case '2d-cartesian':
      case '2d-parametric':
      case '2d-relation':
      case '2d-vector-field':
        return { viewport: config.viewport, theme: resolveTheme(config) };
      default:
        throw new Error(
          `WebGPU2DRenderer: unsupported plot type "${(config as PlotConfig).type}". ` +
            '3D plots must use WebGL3DRenderer.',
        );
    }
  }

  /** Sets the view matrix for `viewport`; the scene uniforms are rewritten only when it changes. */
  private updateViewMatrix(viewport: Viewport): void {
    const last = this.viewMatrixViewport;
    if (
      last &&
      this.viewMatrix &&
      last.xMin === viewport.xMin &&
      last.xMax === viewport.xMax &&
      last.yMin === viewport.yMin &&
      last.yMax === viewport.yMax
    ) {
      return;
    }
    this.viewMatrixViewport = { ...viewport };

    // Vertices are uploaded relative to the viewport centre (see pointsToFloat32),
    // so the matrix only scales. Subtracting in f64 keeps full precision at deep
    // zoom, where an absolute f32 coordinate has a spacing above the pixel size.
    this.viewCenter = {
      x: (viewport.xMax + viewport.xMin) / 2,
      y: (viewport.yMax + viewport.yMin) / 2,
    };
    this.viewMatrix = scaling(
      2 / (viewport.xMax - viewport.xMin),
      2 / (viewport.yMax - viewport.yMin),
      1,
    );
    this.sceneUniformsDirty = true;
  }

  private updateProjectionMatrix(): void {
    this.projectionMatrix = ortho(-1, 1, -1, 1, -1, 1);
  }

  // ---------------------------------------------------------------------------
  // Vertex buffer pool
  // ---------------------------------------------------------------------------

  /**
   * Returns a GPUBuffer large enough to hold `byteLength` bytes.
   * Grows the buffer if needed; reuses existing buffer otherwise.
   */
  private acquireVertexBuffer(byteLength: number): GPUBuffer {
    if (!this.device) throw new Error('Device not initialised');

    // Search from current frame index to avoid reusing buffers within a frame
    for (let i = this.frameBufferIndex; i < this.vertexBuffers.length; i++) {
      if (this.vertexBuffers[i]!.capacity >= byteLength) {
        this.frameBufferIndex = i + 1;
        return this.vertexBuffers[i]!.gpuBuffer;
      }
    }

    // Allocate new buffer (round up to next 64-byte boundary for alignment)
    const alignedSize = Math.ceil(byteLength / 64) * 64;
    const gpuBuffer = this.device.createBuffer({
      label: `vertex-pool-${this.vertexBuffers.length}`,
      size: alignedSize,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });

    const entry: FrameBuffer = { gpuBuffer, capacity: alignedSize };
    this.vertexBuffers.push(entry);
    this.frameBufferIndex = this.vertexBuffers.length;
    return gpuBuffer;
  }

  // ---------------------------------------------------------------------------
  // IRenderer.resize
  // ---------------------------------------------------------------------------

  /**
   * Sets the backing store to `Math.max(1, Math.round(css * dpr))` device
   * pixels per axis. `canvas.style` is never written: the host owns the CSS box.
   */
  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.canvas.width = Math.max(1, Math.round(cssWidth * dpr));
    this.canvas.height = Math.max(1, Math.round(cssHeight * dpr));

    // Re-configure the canvas context for the new size
    if (this.device && this.context) {
      this.context.configure({
        device: this.device,
        format: this.preferredFormat,
        alphaMode: 'premultiplied',
      });
    }

    this.updateProjectionMatrix();
    this.sceneUniformsDirty = true;
  }

  // ---------------------------------------------------------------------------
  // IRenderer.drawFrameInto
  // ---------------------------------------------------------------------------

  /**
   * Re-renders the last config and copies the canvas into `ctx` in the same
   * synchronous task. The canvas's current texture is presented (and its
   * drawing buffer replaced) only after the task ends, so `drawImage` here
   * reads the frame just rendered; from a later task it would read a blank one.
   *
   * @throws Error when the device is lost or disposed, or before the first render()
   */
  drawFrameInto(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (this.isLost) {
      throw new Error(`${this.backend}: device lost, cannot capture a frame`);
    }
    if (!this.lastConfig) {
      throw new Error(`${this.backend}: nothing rendered yet`);
    }
    this.render(this.lastConfig);
    ctx.drawImage(this.canvas, 0, 0, width, height);
  }

  // ---------------------------------------------------------------------------
  // IRenderer.dispose
  // ---------------------------------------------------------------------------

  dispose(): void {
    this.sampleCache.clear();
    this.fieldCache.clear();

    // Destroy vertex buffers
    for (const fb of this.vertexBuffers) {
      fb.gpuBuffer.destroy();
    }
    this.vertexBuffers = [];

    // Destroy any per-frame transient resources not yet released
    for (const resource of this.frameTransientResources) {
      resource.destroy();
    }
    this.frameTransientResources = [];
    this.destroyRegionCache();

    // Destroy uniform buffers
    if (this.sceneUniformBuffer) {
      this.sceneUniformBuffer.destroy();
      this.sceneUniformBuffer = null;
    }
    if (this.drawUniformBuffer) {
      this.drawUniformBuffer.destroy();
      this.drawUniformBuffer = null;
    }
    this.drawBindGroup = null;
    this.drawSlotIndex = 0;

    // Pipelines and shared layouts hold no GPU memory themselves, just clear
    this.pipelines.clear();
    this.sceneBindGroupLayout = null;
    this.drawBindGroupLayout = null;
    this.regionBindGroupLayout = null;
    this.frameSceneBindGroup = null;
    this.sceneUniformsDirty = true;

    // Unconfigure canvas context before destroying device
    if (this.context) {
      this.context.unconfigure();
      this.context = null;
    }

    // Mark as lost and disposed so in-flight recovery stops and device.lost
    // handlers don't re-init
    this.isLost = true;
    this.disposed = true;
    this.lastConfig = null;

    if (this.device) {
      this.device.destroy();
      this.device = null;
    }
  }

  [Symbol.dispose](): void {
    this.dispose();
  }

  // ---------------------------------------------------------------------------
  // IRenderer.getMetrics
  // ---------------------------------------------------------------------------

  /**
   * Bytes of GPU memory the renderer holds: the vertex pool, both uniform
   * buffers and the cached region textures. Per-frame transient resources are
   * released at the end of the frame and are not counted.
   */
  private gpuBytes(): number {
    let bytes = 0;
    for (const fb of this.vertexBuffers) bytes += fb.capacity;
    if (this.sceneUniformBuffer) bytes += SCENE_UNIFORM_BYTES;
    if (this.drawUniformBuffer) bytes += this.drawUniformCapacity * DRAW_UNIFORM_SLOT_BYTES;
    for (const entry of this.regionEntries) bytes += entry.gpuBytes;
    return bytes;
  }

  getMetrics(): PerformanceMetrics {
    this.metrics.memoryUsage = this.gpuBytes();
    return { ...this.metrics };
  }

  // ---------------------------------------------------------------------------
  // FPS tracking
  // ---------------------------------------------------------------------------

  private updateFPS(): void {
    this.frameCount++;
    const now = performance.now();

    if (now - this.fpsUpdateTime >= 1000) {
      this.metrics.fps = this.frameCount;
      this.frameCount = 0;
      this.fpsUpdateTime = now;
    }

    if (this.lastFrameTime > 0) {
      this.metrics.frameTime = now - this.lastFrameTime;
    }
    this.lastFrameTime = now;
  }

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------

  /**
   * Converts an array of Point2D to an interleaved Float32Array suitable for
   * uploading as a vertex buffer. Each point is made relative to the viewport
   * centre in f64 before it narrows to f32.
   */
  private pointsToFloat32(points: Point2D[]): Float32Array {
    const { x: cx, y: cy } = this.viewCenter;
    const data = new Float32Array(points.length * 2);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p) {
        data[i * 2] = p.x - cx;
        data[i * 2 + 1] = p.y - cy;
      }
    }
    return data;
  }

  /**
   * Optional callback invoked when the device is recovered after a loss event.
   */
  onDeviceRecovered(callback: () => void): void {
    this.deviceLostCallback = callback;
  }
}
