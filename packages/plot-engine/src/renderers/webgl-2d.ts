/**
 * Modern WebGL 2.0 Renderer for 2D Mathematical Plots
 *
 * Performance Optimizations:
 * - Every line (curves, grid, axes, arrows) drawn as instanced, anti-aliased
 *   screen-space quads, so `LineStyle.width` holds on every platform
 * - Reusable vertex buffers with smart pooling
 * - WebGL context loss recovery
 * - Adaptive sampling (curvature-aware subdivision) for Cartesian functions,
 *   refined in screen pixels and cached per function identity + view, and for
 *   parametric curves, refined in screen pixels
 * - Vertices uploaded relative to the viewport centre (f64 subtraction on the
 *   CPU), so curves and grid stay steady at deep zoom
 * - Sub-1ms frame times for 60fps rendering
 *
 * Bundle size: <20KB (gzipped)
 * Initialization: <50ms (includes shader compilation)
 * Render time: <0.5ms for typical plots (1000 points)
 * Memory: <10MB for standard usage
 *
 * @module renderers/webgl-2d
 */

import {
  adaptiveSampleParametric2D,
  defaultSamplingConfig,
  splitSampleSegments,
} from '../sampling/adaptive';
import {
  LINE_FEATHER_PX,
  LINE_WIDTHS,
  type PlotTheme,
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
  PlotStyle,
  Point2D,
  RenderBackend,
  Viewport,
} from '../types/index';
import { BufferPool } from '../utils/buffer-pool';
import { parseColor, type RGBA } from '../utils/color';
import { buttCapDashes, dashPattern, dashPolyline, dashScaleFor } from '../utils/dash';
import { gridLines } from '../utils/grid-lines';
import {
  combineIntersectionGrids,
  DEFAULT_FIELD_RESOLUTION,
  ScalarFieldCache,
} from '../utils/implicit-field';
import { marchingSquares, marchingSquaresFilledTriangles } from '../utils/marching-squares';
import { multiply, ortho, scaling } from '../utils/matrix';
import { CartesianSampleCache } from '../utils/sample-cache';
import { ShaderCache } from '../utils/shader-cache';
import { pushArrowSegments } from './arrows';
import { polarSample } from './curve-samples';
import { POLAR_GRID } from './polar-grid';
import { polarViewport } from './polar-viewport';
import { fillShader, lineShader } from './shaders';

/** Dash/gap length for strict-inequality boundaries, in CSS pixels. */
const STRICT_DASH_PX = 10;
const STRICT_GAP_PX = 6;

/** Uniform θ samples of a polar curve. */
const POLAR_SAMPLES = 1000;

/** Uniform t cells of a parametric curve before adaptive refinement. */
const PARAMETRIC_INITIAL_SAMPLES = 1000;

/**
 * Most lines per axis of the grid drawn behind parametric and axis-less
 * relation plots, which have no axis config: about ten, as a nice 1/2/5 step allows.
 */
const SIMPLE_GRID_LINES = 10;

/** Bytes of one packed point (two f32). */
const POINT_BYTES = 8;

/** Instance stride of a strip: consecutive segments share a point. */
const STRIP_STRIDE = POINT_BYTES;

/** Instance stride of a line list: each segment has its own two points. */
const LIST_STRIDE = 2 * POINT_BYTES;

/**
 * Pushes one line segment per grid position: vertical lines at `xs` spanning
 * the viewport's y-range, horizontal lines at `ys` spanning its x-range.
 */
function pushGridSegments(
  lines: Point2D[],
  viewport: Omit<Viewport, 'zMin' | 'zMax'>,
  xs: number[],
  ys: number[],
): void {
  for (const x of xs) lines.push({ x, y: viewport.yMin }, { x, y: viewport.yMax });
  for (const y of ys) lines.push({ x: viewport.xMin, y }, { x: viewport.xMax, y });
}

/**
 * Packs polyline segments back-to-back into one `[x, y, ...]` vertex array
 * and records the `[first, count)` draw range of each segment, so each one
 * is stroked as its own instanced strip from a shared buffer. `origin` is
 * subtracted from every point in f64 before it narrows to f32.
 */
function packSegments(
  segments: Point2D[][],
  origin: Point2D = { x: 0, y: 0 },
): {
  vertices: Float32Array;
  ranges: { first: number; count: number }[];
  vertexCount: number;
} {
  let vertexCount = 0;
  for (const segment of segments) vertexCount += segment.length;
  const vertices = new Float32Array(vertexCount * 2);
  const ranges: { first: number; count: number }[] = [];
  let offset = 0;
  for (const segment of segments) {
    ranges.push({ first: offset, count: segment.length });
    for (const point of segment) {
      vertices[offset * 2] = point.x - origin.x;
      vertices[offset * 2 + 1] = point.y - origin.y;
      offset++;
    }
  }
  return { vertices, ranges, vertexCount };
}

/**
 * Modern WebGL 2.0 renderer implementation with advanced features
 */
export class WebGL2DRenderer implements IRenderer {
  readonly backend: RenderBackend = 'webgl2';
  readonly canvas: HTMLCanvasElement;

  private gl: WebGL2RenderingContext | null = null;
  private bufferPool: BufferPool | null = null;
  private shaderCache: ShaderCache | null = null;

  /** Byte size of the last upload into each live vertex buffer (`memoryUsage`). */
  private bufferBytes = new Map<WebGLBuffer, number>();

  // One VAO per program. The attribute pointers are re-set on every draw,
  // because the pool may hand back a different buffer each time.
  private lineVao: WebGLVertexArrayObject | null = null;
  private fillVao: WebGLVertexArrayObject | null = null;

  /** Theme of the frame being drawn, resolved once per render(). */
  private theme: ResolvedPlotTheme = resolveTheme({});
  /** Math-space rectangle of the frame being drawn (set by updateViewMatrix); series dashes are measured against it. */
  private frameViewport: Viewport = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };

  // Adaptive-sample cache for Cartesian y = f(x) functions, keyed by
  // function identity, x-domain, y-span and CSS pixel size (see utils/sample-cache.ts)
  private sampleCache: CartesianSampleCache = new CartesianSampleCache();

  // Scalar-field cache for relation plots, keyed by field-closure
  // identity + viewport + resolution (see utils/implicit-field.ts)
  private fieldCache: ScalarFieldCache = new ScalarFieldCache();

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

  private lastFrameTime = 0;
  private frameCount = 0;
  private fpsUpdateTime = 0;

  // Viewport transformation. Every vertex is uploaded relative to `viewCenter`
  // (subtracted in f64 on the CPU) and drawn with the scale-only
  // `relativeViewMatrix`, which keeps full precision at deep zoom.
  private relativeViewMatrix: Float32Array | null = null;
  private viewCenter: Point2D = { x: 0, y: 0 };
  private projectionMatrix: Float32Array | null = null;

  // Config most recently passed to render(), re-rendered by drawFrameInto()
  private lastConfig: PlotConfig | null = null;

  // Context loss recovery
  private contextLostHandler: ((e: Event) => void) | null = null;
  private contextRestoredHandler: (() => void) | null = null;
  private contextLost = false;

  // Set once the canvas has handed out its `webgl2` context
  private canvasContextTaken = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  /**
   * Initializes the WebGL 2 renderer with advanced features
   */
  async initialize(): Promise<void> {
    const startTime = performance.now();

    try {
      // Get WebGL 2 context with optimal settings
      this.gl = this.canvas.getContext('webgl2', {
        alpha: true,
        antialias: true, // Hardware MSAA when available
        depth: false, // 2D rendering doesn't need depth buffer
        stencil: false,
        // No preserveDrawingBuffer: drawFrameInto() copies a frame in the task
        // that rendered it, before the drawing buffer is presented and cleared.
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false,
      });

      if (!this.gl) {
        throw new Error('WebGL 2 not supported. Please use a modern browser.');
      }
      this.canvasContextTaken = true;

      // Set up context loss handlers
      this.setupContextLossRecovery();

      // Initialize buffer pool and shader cache
      this.bufferPool = new BufferPool(this.gl, 32, 30000);
      this.shaderCache = new ShaderCache(this.gl);

      // Compile all shaders at initialization
      await this.compileShaders();

      // Configure WebGL state
      this.setupGLState();

      // Initialize projection matrix
      this.updateProjectionMatrix();

      this.metrics.initTime = performance.now() - startTime;

      console.debug(`WebGL 2D Renderer initialized in ${this.metrics.initTime.toFixed(2)}ms`);
    } catch (error) {
      throw new Error(`WebGL 2D renderer initialization failed: ${error}`);
    }
  }

  /**
   * Whether this renderer has taken the canvas's `webgl2` context. Once it
   * has, no other backend can render into the same canvas.
   */
  get hasCanvasContext(): boolean {
    return this.canvasContextTaken;
  }

  /**
   * Sets up WebGL context loss recovery
   */
  private setupContextLossRecovery(): void {
    if (!this.gl) return;

    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      console.warn('WebGL context lost. Attempting recovery...');
    };

    this.contextRestoredHandler = async () => {
      this.contextLost = false;
      console.debug('WebGL context restored. Re-initializing...');

      try {
        // Re-initialize resources
        this.bufferPool = new BufferPool(this.gl!, 32, 30000);
        this.shaderCache = new ShaderCache(this.gl!);
        this.lineVao = null;
        this.fillVao = null;

        await this.compileShaders();
        this.setupGLState();
        this.updateProjectionMatrix();

        console.debug('WebGL context successfully recovered');
      } catch (error) {
        console.error('Failed to recover WebGL context:', error);
      }
    };

    this.canvas.addEventListener('webglcontextlost', this.contextLostHandler, false);
    this.canvas.addEventListener('webglcontextrestored', this.contextRestoredHandler, false);
  }

  /**
   * Compiles all required shaders
   */
  private async compileShaders(): Promise<void> {
    if (!this.shaderCache) return;

    // Only compile shaders that are actually used by a draw call below.
    const shadersToCompile = [
      { name: 'line', source: lineShader },
      { name: 'fill', source: fillShader },
    ];

    for (const { name, source } of shadersToCompile) {
      try {
        this.shaderCache.compile(name, source);
      } catch (error) {
        console.error(`Failed to compile shader '${name}':`, error);
        throw error;
      }
    }
  }

  /**
   * Configures initial WebGL state with enhanced visual quality
   */
  private setupGLState(): void {
    if (!this.gl) return;

    // Enable blending for transparency with improved quality
    this.gl.enable(this.gl.BLEND);
    this.gl.blendFuncSeparate(
      this.gl.SRC_ALPHA,
      this.gl.ONE_MINUS_SRC_ALPHA,
      this.gl.ONE,
      this.gl.ONE_MINUS_SRC_ALPHA,
    );
    this.gl.blendEquation(this.gl.FUNC_ADD);

    // Disable depth and stencil testing (2D only)
    this.gl.disable(this.gl.DEPTH_TEST);
    this.gl.disable(this.gl.STENCIL_TEST);

    // Enable scissor test for clipping (useful for zoomed plots)
    this.gl.disable(this.gl.SCISSOR_TEST);

    // WebGL 2 handles MSAA via the canvas `antialias` context attribute.
    // No runtime extension needed.
  }

  /** Binds `buffer`, uploads `vertices` and records the bytes the buffer now holds. */
  private uploadVertices(buffer: WebGLBuffer, vertices: Float32Array, usage: number): void {
    if (!this.gl) return;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, usage);
    this.bufferBytes.set(buffer, vertices.byteLength);
  }

  /**
   * Renders a plot configuration
   */
  render(config: PlotConfig): void {
    if (!this.gl || !this.shaderCache || !this.bufferPool) {
      throw new Error('Renderer not initialized');
    }

    this.lastConfig = config;

    if (this.contextLost) {
      console.warn('Cannot render: WebGL context is lost');
      return;
    }

    const startTime = performance.now();
    this.metrics.drawCalls = 0;
    this.metrics.pointCount = 0;

    // Render based on plot type; each branch resolves the theme and clears
    try {
      switch (config.type) {
        case '2d-cartesian':
          this.renderCartesian(config);
          break;
        case '2d-polar':
          this.renderPolar(config);
          break;
        case '2d-parametric':
          this.renderParametric(config);
          break;
        case '2d-relation':
          this.renderRelation(config);
          break;
        case '2d-vector-field':
          this.renderVectorField(config);
          break;
        default:
          throw new Error(
            `Unsupported plot type for WebGL 2D renderer: ${(config as PlotConfig).type}`,
          );
      }
    } catch (error) {
      console.error('Render error:', error);
      throw error;
    }

    this.metrics.renderTime = performance.now() - startTime;
    this.updateFPS();

    // Cleanup old buffers periodically (every 60 frames)
    if (this.frameCount % 60 === 0) {
      this.bufferPool.cleanup();
    }
  }

  /** Resolves the frame's theme from `config` and clears the canvas to its background. */
  private beginFrame(config: { readonly theme?: PlotTheme }): void {
    if (!this.gl) return;
    this.theme = resolveTheme(config);
    const { r, g, b, a } = this.theme.background;
    this.gl.clearColor(r, g, b, a);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  /**
   * Renders a 2D Cartesian plot with grid and axes
   */
  private renderCartesian(config: Plot2DCartesianConfig): void {
    if (!this.gl || !this.shaderCache || !this.bufferPool) return;

    this.beginFrame(config);

    // Update view matrix for viewport
    this.updateViewMatrix(config.viewport);

    // Render grid
    this.renderGrid(config);

    // Render axes
    this.renderAxes(config.viewport);

    // Render each function
    config.functions.forEach((func, i) => {
      this.renderFunction2D(func.fn, config.viewport, func.style, i);
    });
  }

  /**
   * Renders a 2D polar plot
   */
  private renderPolar(config: Plot2DPolarConfig): void {
    if (!this.gl || !this.shaderCache || !this.bufferPool) return;

    this.beginFrame(config);

    // Calculate viewport from polar ranges with optional center offset for panning
    // (widened along the longer canvas side so circles stay round)
    const viewport = polarViewport(
      config.center?.x ?? 0,
      config.center?.y ?? 0,
      config.rRange.max,
      this.canvas.width,
      this.canvas.height,
    );

    this.updateViewMatrix(viewport);

    // Render polar grid
    this.renderPolarGrid(config);

    // Render each polar function
    config.functions.forEach((func, i) => {
      this.renderPolarFunction(func.fn, config.thetaRange, func.style, i);
    });
  }

  /**
   * Renders a 2D parametric plot
   */
  private renderParametric(config: Plot2DParametricConfig): void {
    if (!this.gl || !this.shaderCache || !this.bufferPool) return;

    this.beginFrame(config);

    this.updateViewMatrix(config.viewport);

    // Render simple grid and the axes
    this.renderGridSimple(config.viewport);
    this.renderAxes(config.viewport);

    // Render each parametric curve
    config.functions.forEach((func, i) => {
      this.renderParametricCurve(func.x, func.y, config.tRange, config.viewport, func.style, i);
    });
  }

  /**
   * Renders a mathematical function y = f(x).
   * Uses curvature-aware adaptive sampling refined in CSS pixels (see
   * utils/sample-cache.ts), cached per function identity, x-domain, y-span and
   * canvas size so an unchanged function and view skip resampling on re-render.
   */
  private renderFunction2D(
    fn: (x: number) => number,
    viewport: Viewport,
    style?: Partial<PlotStyle>,
    functionIndex = 0,
  ): void {
    const points = this.sampleCache.get(fn, viewport.xMin, viewport.xMax, {
      yMin: viewport.yMin,
      yMax: viewport.yMax,
      width: this.canvas.clientWidth || this.canvas.width || 1,
      height: this.canvas.clientHeight || this.canvas.height || 1,
    });

    // The sampler emits NaN-y break markers at poles/domain gaps
    this.strokeSeries(splitSampleSegments(points), style, functionIndex);
  }

  /**
   * Renders a polar function r = f(theta). Samples are converted to Cartesian
   * points in f64 on the CPU, so they are uploaded relative to the viewport
   * centre like every other curve; each run of defined samples is its own strip
   * (a dashed series goes through strokeSeries' line list).
   */
  private renderPolarFunction(
    fn: (theta: number) => number,
    thetaRange: { min: number; max: number },
    style?: Partial<PlotStyle>,
    functionIndex = 0,
  ): void {
    const dTheta = (thetaRange.max - thetaRange.min) / POLAR_SAMPLES;
    const points: Point2D[] = [];
    // Undefined r is a break marker
    for (let i = 0; i <= POLAR_SAMPLES; i++) {
      points.push(polarSample(fn, thetaRange.min + i * dTheta));
    }

    this.strokeSeries(splitSampleSegments(points), style, functionIndex);
  }

  /**
   * Renders a parametric curve x = f(t), y = g(t), sampled adaptively with
   * the turning angle measured in CSS pixels of `viewport`; each run of
   * defined samples is its own strip (a dashed series goes through
   * strokeSeries' line list).
   */
  private renderParametricCurve(
    xFn: (t: number) => number,
    yFn: (t: number) => number,
    tRange: { min: number; max: number },
    viewport: Omit<Viewport, 'zMin' | 'zMax'>,
    style?: Partial<PlotStyle>,
    functionIndex = 0,
  ): void {
    const { points } = adaptiveSampleParametric2D(
      xFn,
      yFn,
      tRange.min,
      tRange.max,
      { ...defaultSamplingConfig, initialSamples: PARAMETRIC_INITIAL_SAMPLES },
      {
        ...viewport,
        width: this.canvas.clientWidth || this.canvas.width,
        height: this.canvas.clientHeight || this.canvas.height,
      },
    );

    this.strokeSeries(splitSampleSegments(points), style, functionIndex);
  }

  /**
   * Strokes one series: its runs as strips, or, when `style.line.dash` is not
   * empty, as dashes measured in CSS pixels along the arc of each run
   * (dashPattern over the frame's viewport) and shortened to butt-cap extents
   * (buttCapDashes), drawn as one line list (ruling 98).
   */
  private strokeSeries(
    segments: Point2D[][],
    style: Partial<PlotStyle> | undefined,
    functionIndex: number,
  ): void {
    const color = seriesColor(this.theme, style?.line?.color, functionIndex);
    const width = style?.line?.width ?? LINE_WIDTHS.curve;
    const dash = style?.line?.dash;
    if (dash === undefined || dash.length === 0) {
      this.strokeSegments(segments, color, width);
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
    this.strokeLineList(dashes, color, width);
  }

  /**
   * Strokes polylines. The segments are packed back-to-back into one vertex
   * buffer, relative to the viewport centre, and each one is drawn as its own
   * instanced range (one instance per consecutive point pair), so a
   * discontinuity is never bridged.
   */
  private strokeSegments(segments: Point2D[][], color: RGBA, width: number): void {
    if (segments.length === 0) return;

    const { vertices, ranges, vertexCount } = packSegments(segments, this.viewCenter);
    this.metrics.pointCount += vertexCount;

    this.drawLines(
      vertices,
      STRIP_STRIDE,
      ranges
        .filter((range) => range.count >= 2)
        .map((range) => ({ first: range.first, instances: range.count - 1 })),
      color,
      width,
    );
  }

  /**
   * Strokes independent line segments: each consecutive point pair of
   * `points` is one segment (grids, axes, arrows, dashed boundaries and series).
   */
  private strokeLineList(points: Point2D[], color: RGBA, width: number): void {
    if (points.length < 2) return;
    this.drawLines(
      this.packPoints(points),
      LIST_STRIDE,
      [{ first: 0, instances: Math.floor(points.length / 2) }],
      color,
      width,
    );
  }

  /**
   * Uploads `vertices` and draws thick lines through the instanced line
   * program: each instance reads its segment p0 → p1 from the buffer, starting
   * at vertex `first` of each run and stepping `stride` bytes per instance.
   * The strip stride (one point) makes consecutive instances share a point;
   * the list stride (two points) makes them independent.
   */
  private drawLines(
    vertices: Float32Array,
    stride: typeof STRIP_STRIDE | typeof LIST_STRIDE,
    runs: { first: number; instances: number }[],
    color: RGBA,
    width: number,
  ): void {
    const gl = this.gl;
    if (!gl || !this.shaderCache || !this.bufferPool) return;
    if (runs.length === 0) return;

    const shader = this.shaderCache.compile('line', lineShader);
    const p0 = shader.attributes.get('a_p0');
    const p1 = shader.attributes.get('a_p1');
    if (p0 === undefined || p1 === undefined) return;

    this.lineVao ??= gl.createVertexArray();
    if (!this.lineVao) return;

    const buffer = this.bufferPool.acquire(vertices.byteLength);
    // Binds ARRAY_BUFFER, which the vertexAttribPointer calls below capture.
    this.uploadVertices(buffer.buffer, vertices, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(this.lineVao);
    gl.useProgram(shader.program);
    this.setMatrixUniform(shader.uniforms.get('u_matrix'));

    const resolutionLoc = shader.uniforms.get('u_resolution');
    if (resolutionLoc) gl.uniform2f(resolutionLoc, this.canvas.width, this.canvas.height);
    const widthLoc = shader.uniforms.get('u_lineWidth');
    if (widthLoc) gl.uniform1f(widthLoc, width);
    const featherLoc = shader.uniforms.get('u_feather');
    if (featherLoc) gl.uniform1f(featherLoc, LINE_FEATHER_PX);
    const colorLoc = shader.uniforms.get('u_color');
    if (colorLoc) gl.uniform4f(colorLoc, color.r, color.g, color.b, color.a);

    gl.enableVertexAttribArray(p0);
    gl.enableVertexAttribArray(p1);
    gl.vertexAttribDivisor(p0, 1);
    gl.vertexAttribDivisor(p1, 1);

    for (const run of runs) {
      const offset = run.first * POINT_BYTES;
      gl.vertexAttribPointer(p0, 2, gl.FLOAT, false, stride, offset);
      gl.vertexAttribPointer(p1, 2, gl.FLOAT, false, stride, offset + POINT_BYTES);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, run.instances);
      this.metrics.drawCalls++;
    }

    gl.bindVertexArray(null);
    this.bufferPool.release(buffer);
  }

  /** Sets a `u_matrix` uniform to the projection times the scale-only view matrix. */
  private setMatrixUniform(location: WebGLUniformLocation | undefined): void {
    if (!this.gl || !location || !this.relativeViewMatrix || !this.projectionMatrix) return;
    this.gl.uniformMatrix4fv(
      location,
      false,
      multiply(this.projectionMatrix, this.relativeViewMatrix),
    );
  }

  /**
   * Renders a 2D relation plot: shaded inequality regions (marching-squares
   * filled triangles), implicit boundary contours (dashed for strict
   * operators), and any explicit y = f(x) functions.
   */
  private renderRelation(config: Plot2DRelationConfig): void {
    if (!this.gl || !this.shaderCache || !this.bufferPool) return;

    this.beginFrame(config);

    const { viewport, resolution = DEFAULT_FIELD_RESOLUTION } = config;
    this.updateViewMatrix(viewport);

    // Grid and axes when the config has axes, else the simple grid and axes
    if (config.xAxis && config.yAxis) {
      this.renderAxisGrid(viewport, config.xAxis, config.yAxis);
    } else {
      this.renderGridSimple(viewport);
    }
    this.renderAxes(viewport);

    // Explicit y = f(x) functions rendered alongside the relations
    const explicit = config.explicitFunctions ?? [];
    explicit.forEach((func, i) => {
      this.renderFunction2D(func.fn, viewport, func.style, i);
    });

    // Sample every relation's field once (cached per fn identity + viewport)
    const fields = config.relations.map((rel) =>
      this.fieldCache.get(rel.field, viewport, resolution),
    );

    const lineColorOf = (index: number): RGBA =>
      seriesColor(this.theme, config.relations[index]?.style?.line?.color, index);

    // --- Region fills -----------------------------------------------------
    // Resolve entries into layer sets; each set's grids are combined into a
    // single direction-normalized intersection mask on the CPU.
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
      const layers = indices.map((index) => {
        const op = config.relations[index]!.op;
        return {
          field: fields[index]!,
          dir: (op === '<' || op === '<=' ? -1 : 1) as 1 | -1,
        };
      });
      const combined = combineIntersectionGrids(layers);
      const first = fields[indices[0]!]!;
      const triangles = marchingSquaresFilledTriangles(
        combined,
        0,
        first.dx,
        first.dy,
        viewport,
        this.viewCenter,
      );
      if (triangles.length === 0) continue;

      const fill = config.relations[indices[0]!]!.style?.fill;
      const fillColor = fill ? parseColor(fill.color) : lineColorOf(indices[0]!);
      this.renderTriangles(triangles, { ...fillColor, a: fillColor.a * (fill?.opacity ?? 0.25) });
    }

    // --- Boundary contours -------------------------------------------------
    // Dash lengths are in CSS pixels; x and y scale separately on a non-square viewport.
    const cssWidth = this.canvas.clientWidth || this.canvas.width || 1;
    const cssHeight = this.canvas.clientHeight || this.canvas.height || 1;
    const dashScale = dashScaleFor(cssWidth, cssHeight, viewport);

    config.relations.forEach((rel, i) => {
      const field = fields[i]!;
      const contours = marchingSquares(field, 0, field.dx, field.dy, viewport);
      const strict = rel.op === '<' || rel.op === '>';
      const width = rel.style?.line?.width ?? LINE_WIDTHS.curve;
      const color = lineColorOf(i);

      const solid: Point2D[][] = [];
      let totalPoints = 0;
      for (const contour of contours) {
        if (contour.points.length < 2) continue;
        totalPoints += contour.points.length;
        if (strict) {
          const dashes = dashPolyline(contour.points, STRICT_DASH_PX, STRICT_GAP_PX, dashScale);
          if (dashes.length >= 2) this.strokeLineList(dashes, color, width);
        } else {
          solid.push(contour.points);
        }
      }
      if (solid.length > 0) {
        // strokeSegments counts its own points
        this.strokeSegments(solid, color, width);
      } else {
        this.metrics.pointCount += totalPoints;
      }
    });
  }

  /**
   * Renders a 2D vector field with arrows
   */
  private renderVectorField(config: Plot2DVectorFieldConfig): void {
    if (!this.gl || !this.shaderCache || !this.bufferPool) return;

    this.beginFrame(config);

    const { field, viewport, resolution = { x: 20, y: 20 }, style } = config;

    this.updateViewMatrix(viewport);

    // Render grid and axes if provided
    if (config.xAxis && config.yAxis) {
      this.renderAxisGrid(viewport, config.xAxis, config.yAxis);
      this.renderAxes(viewport);
    }

    const dx = (viewport.xMax - viewport.xMin) / resolution.x;
    const dy = (viewport.yMax - viewport.yMin) / resolution.y;
    const scale = style?.arrow?.scale ?? 0.5;
    const normalize = style?.arrow?.normalize ?? false;
    const headSize = style?.arrow?.headSize ?? 0.2;
    const color = parseColor(style?.arrow?.color ?? this.theme.arrow);

    // Every arrow (shaft + two barbs) goes into ONE instanced line-list draw.
    const segments: Point2D[] = [];
    let totalArrows = 0;

    // Collect arrows at grid points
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

        // Calculate arrow scale
        let arrowScale = scale;
        if (normalize) {
          const mag = Math.sqrt(vx * vx + vy * vy);
          if (mag > 0) {
            arrowScale = (scale * Math.min(dx, dy)) / mag;
          }
        } else {
          arrowScale = scale * Math.min(dx, dy);
        }

        // Draw arrow from (x, y) to (x + vx*scale, y + vy*scale)
        const endX = x + vx * arrowScale;
        const endY = y + vy * arrowScale;

        pushArrowSegments(segments, x, y, endX, endY, headSize);
        totalArrows++;
      }
    }

    this.strokeLineList(segments, color, LINE_WIDTHS.arrow);
    this.metrics.pointCount += totalArrows;
  }

  /**
   * Renders a filled triangle list (relation region fills). Vertices are a
   * flat [x, y, ...] math-space array (marchingSquaresFilledTriangles
   * output); blending is enabled at init so the colour's alpha yields translucency.
   */
  private renderTriangles(vertices: Float32Array, color: RGBA): void {
    const gl = this.gl;
    if (!gl || !this.shaderCache || !this.bufferPool) return;
    if (vertices.length < 6) return;

    const shader = this.shaderCache.compile('fill', fillShader);
    const position = shader.attributes.get('a_position');
    if (position === undefined) return;

    this.fillVao ??= gl.createVertexArray();
    if (!this.fillVao) return;

    const buffer = this.bufferPool.acquire(vertices.byteLength);
    this.uploadVertices(buffer.buffer, vertices, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(this.fillVao);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(shader.program);
    this.setMatrixUniform(shader.uniforms.get('u_matrix'));
    const colorLoc = shader.uniforms.get('u_color');
    if (colorLoc) gl.uniform4f(colorLoc, color.r, color.g, color.b, color.a);

    gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 2);
    this.metrics.drawCalls++;

    gl.bindVertexArray(null);
    this.bufferPool.release(buffer);
  }

  /**
   * Renders the grid of a Cartesian plot: vertical lines at the x axis's step,
   * horizontal ones at the y axis's, in the axis config's grid colour.
   */
  private renderGrid(config: Plot2DCartesianConfig): void {
    this.renderAxisGrid(config.viewport, config.xAxis, config.yAxis);
  }

  /**
   * Renders the grid of an axis config in its own colour, verbatim, at its
   * opacity; nothing when the x axis's grid is disabled. gridLines substitutes
   * a nice step for an invalid or too-dense one.
   */
  private renderAxisGrid(
    viewport: Omit<Viewport, 'zMin' | 'zMax'>,
    xAxis: AxisConfig,
    yAxis: AxisConfig,
  ): void {
    if (!xAxis.grid.enabled) return;

    const lines: Point2D[] = [];
    pushGridSegments(
      lines,
      viewport,
      gridLines(viewport.xMin, viewport.xMax, xAxis.grid.majorStep),
      gridLines(viewport.yMin, viewport.yMax, yAxis.grid.majorStep),
    );

    const color = parseColor(xAxis.grid.color);
    this.strokeLineList(lines, { ...color, a: color.a * xAxis.grid.opacity }, LINE_WIDTHS.grid);
  }

  /**
   * Renders polar grid (concentric circles and radial lines)
   */
  private renderPolarGrid(config: Plot2DPolarConfig): void {
    const rMax = config.rRange.max;
    const { circles: numCircles, rays: numRadialLines } = POLAR_GRID;
    const lines: Point2D[] = [];

    // Render concentric circles
    const circleSteps = 64;
    for (let i = 1; i <= numCircles; i++) {
      const r = (rMax * i) / numCircles;
      for (let j = 0; j < circleSteps; j++) {
        const theta1 = (2 * Math.PI * j) / circleSteps;
        const theta2 = (2 * Math.PI * (j + 1)) / circleSteps;
        lines.push(
          { x: r * Math.cos(theta1), y: r * Math.sin(theta1) },
          { x: r * Math.cos(theta2), y: r * Math.sin(theta2) },
        );
      }
    }

    // Render radial lines
    for (let i = 0; i < numRadialLines; i++) {
      const theta = (2 * Math.PI * i) / numRadialLines;
      lines.push({ x: 0, y: 0 }, { x: rMax * Math.cos(theta), y: rMax * Math.sin(theta) });
    }

    this.strokeLineList(lines, this.theme.grid, LINE_WIDTHS.grid);
  }

  /**
   * Renders the theme-coloured grid of a plot without an axis config
   * (parametric and axis-less relation plots)
   */
  private renderGridSimple(viewport: Omit<Viewport, 'zMin' | 'zMax'>): void {
    const lines: Point2D[] = [];

    // A NaN step asks gridLines for a nice step per axis
    pushGridSegments(
      lines,
      viewport,
      gridLines(viewport.xMin, viewport.xMax, Number.NaN, SIMPLE_GRID_LINES),
      gridLines(viewport.yMin, viewport.yMax, Number.NaN, SIMPLE_GRID_LINES),
    );

    this.strokeLineList(lines, this.theme.grid, LINE_WIDTHS.grid);
  }

  /**
   * Renders the x = 0 and y = 0 axes in the theme's axis colour
   */
  private renderAxes(viewport: Omit<Viewport, 'zMin' | 'zMax'>): void {
    const lines: Point2D[] = [];

    // X-axis
    if (viewport.yMin <= 0 && viewport.yMax >= 0) {
      lines.push({ x: viewport.xMin, y: 0 }, { x: viewport.xMax, y: 0 });
    }

    // Y-axis
    if (viewport.xMin <= 0 && viewport.xMax >= 0) {
      lines.push({ x: 0, y: viewport.yMin }, { x: 0, y: viewport.yMax });
    }

    this.strokeLineList(lines, this.theme.axis, LINE_WIDTHS.axis);
  }

  /**
   * Packs points into an interleaved vertex array relative to the viewport
   * centre; the subtraction runs in f64 before the f32 narrowing.
   */
  private packPoints(points: Point2D[]): Float32Array {
    const { x: cx, y: cy } = this.viewCenter;
    const vertices = new Float32Array(points.length * 2);
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      if (point) {
        vertices[i * 2] = point.x - cx;
        vertices[i * 2 + 1] = point.y - cy;
      }
    }
    return vertices;
  }

  /**
   * Updates the view matrices and centre for the given viewport
   */
  private updateViewMatrix(viewport: Viewport): void {
    this.frameViewport = viewport;
    const scaleX = 2 / (viewport.xMax - viewport.xMin);
    const scaleY = 2 / (viewport.yMax - viewport.yMin);

    this.relativeViewMatrix = scaling(scaleX, scaleY, 1);
    this.viewCenter = {
      x: (viewport.xMax + viewport.xMin) / 2,
      y: (viewport.yMax + viewport.yMin) / 2,
    };
  }

  /**
   * Updates the projection matrix
   */
  private updateProjectionMatrix(): void {
    if (!this.gl) return;
    this.projectionMatrix = ortho(-1, 1, -1, 1, -1, 1);
  }

  /**
   * Updates FPS counter
   */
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

  /**
   * Sizes the backing store to the CSS box times `dpr` (at least 1 pixel per
   * axis) and the GL viewport to match. Never writes `canvas.style`: the host
   * owns the CSS box.
   */
  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.canvas.width = Math.max(1, Math.round(cssWidth * dpr));
    this.canvas.height = Math.max(1, Math.round(cssHeight * dpr));

    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.updateProjectionMatrix();
    }
  }

  /**
   * Re-renders the config most recently passed to {@link render} and copies
   * the frame into `ctx` in the same synchronous task. The context has no
   * `preserveDrawingBuffer`, so the drawing buffer is readable only until the
   * task ends and the frame is composited.
   *
   * @throws Error `webgl2: nothing rendered yet` when render() was never called
   */
  drawFrameInto(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (!this.lastConfig) throw new Error(`${this.backend}: nothing rendered yet`);
    this.render(this.lastConfig);
    ctx.drawImage(this.canvas, 0, 0, width, height);
  }

  /**
   * Disposes the renderer and frees all resources
   */
  dispose(): void {
    // Remove context loss handlers
    if (this.contextLostHandler) {
      this.canvas.removeEventListener('webglcontextlost', this.contextLostHandler);
    }
    if (this.contextRestoredHandler) {
      this.canvas.removeEventListener('webglcontextrestored', this.contextRestoredHandler);
    }

    // Dispose VAOs
    if (this.gl) {
      if (this.lineVao) this.gl.deleteVertexArray(this.lineVao);
      if (this.fillVao) this.gl.deleteVertexArray(this.fillVao);
    }
    this.lineVao = null;
    this.fillVao = null;
    this.sampleCache.clear();
    this.fieldCache.clear();
    this.bufferBytes.clear();

    // Dispose buffer pool and shader cache
    if (this.bufferPool) {
      this.bufferPool.dispose();
      this.bufferPool = null;
    }

    if (this.shaderCache) {
      this.shaderCache.dispose();
      this.shaderCache = null;
    }

    // A canvas still in the document may be reused by another renderer
    // (getContext returns the same context, e.g. React Strict Mode remounts),
    // so only a detached canvas's context is released. The handlers above are
    // already removed, so the resulting contextlost event is not intercepted.
    if (!this.canvas.isConnected) this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
  }

  [Symbol.dispose](): void {
    this.dispose();
  }

  /**
   * Gets performance metrics
   */
  getMetrics(): PerformanceMetrics {
    if (this.gl) {
      let bytes = 0;
      for (const [buffer, size] of this.bufferBytes) {
        // The pool deleted this buffer: it no longer holds memory.
        if (this.gl.isBuffer(buffer)) bytes += size;
        else this.bufferBytes.delete(buffer);
      }
      this.metrics.memoryUsage = bytes;
    }

    return { ...this.metrics };
  }
}
