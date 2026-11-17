/**
 * Canvas 2D Renderer — minimal fallback for browsers without WebGL2/WebGPU.
 *
 * Supports 2D Cartesian, polar, parametric, implicit, and relation plots
 * (shaded inequality regions via batched Path2D fills) using the Canvas 2D
 * API. No shader compilation required — works on every browser, including
 * legacy mobile devices and environments where GPU acceleration is disabled.
 *
 * Limitations vs GPU renderers:
 * - No instanced grid rendering (drawn line-by-line instead)
 * - No vector-field support (throws descriptive error)
 * - Lower throughput for high-density plots (>10k points)
 *
 * @module renderers/canvas-2d
 */

import type {
  Color,
  IRenderer,
  PerformanceMetrics,
  Plot2DCartesianConfig,
  Plot2DImplicitConfig,
  Plot2DParametricConfig,
  Plot2DPolarConfig,
  Plot2DRelationConfig,
  PlotConfig,
  RenderBackend,
  Viewport,
} from '../types/index';
import {
  combineIntersectionGrids,
  DEFAULT_FIELD_RESOLUTION,
  ScalarFieldCache,
} from '../utils/implicit-field';
import { marchingSquares, marchingSquaresFilledTriangles } from '../utils/marching-squares';
import { CartesianSampleCache } from '../utils/sample-cache';
import { polarViewport } from './polar-viewport';

/** Dash/gap length for strict-inequality boundaries, in canvas pixels. */
const STRICT_DASH_PX = 10;
const STRICT_GAP_PX = 6;

/** Resolve a Color union to a CSS string */
function colorToCSS(c: Color | undefined, fallback: string): string {
  if (!c) return fallback;
  if (typeof c === 'string') return c;
  const a = c.a ?? 1;
  return `rgba(${c.r},${c.g},${c.b},${a})`;
}

export class Canvas2DRenderer implements IRenderer {
  readonly backend: RenderBackend = 'canvas2d';
  readonly canvas: HTMLCanvasElement;

  private ctx: CanvasRenderingContext2D | null = null;
  private initTime = 0;
  private lastRenderTime = 0;
  private lastFrameTime = 0;
  private pointCount = 0;
  private drawCalls = 0;

  // Adaptive-sample cache for Cartesian y = f(x) functions, keyed by
  // function identity, x-domain, y-span and CSS pixel size (see utils/sample-cache.ts)
  private sampleCache: CartesianSampleCache = new CartesianSampleCache();

  // Scalar-field cache for implicit/relation plots, keyed by field-closure
  // identity + viewport + resolution (see utils/implicit-field.ts)
  private fieldCache: ScalarFieldCache = new ScalarFieldCache();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  async initialize(): Promise<void> {
    const start = performance.now();
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error(
        'Canvas 2D context unavailable — rendering is not possible in this environment.',
      );
    }
    this.ctx = ctx;
    this.initTime = performance.now() - start;
  }

  render(config: PlotConfig): void {
    if (!this.ctx) throw new Error('Canvas2DRenderer not initialized');
    const start = performance.now();
    this.pointCount = 0;
    this.drawCalls = 0;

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
      case '2d-implicit':
        this.renderImplicit(config);
        break;
      case '2d-relation':
        this.renderRelation(config);
        break;
      default:
        throw new Error(
          `Canvas2DRenderer: plot type "${config.type}" is not supported in fallback mode (2D Cartesian, polar, parametric, implicit, and relation plots are). Use a WebGL-capable browser for full functionality.`,
        );
    }

    this.lastRenderTime = performance.now() - start;
    this.lastFrameTime = this.lastRenderTime;
  }

  resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  dispose(): void {
    this.sampleCache.clear();
    this.fieldCache.clear();
    this.ctx = null;
  }

  [Symbol.dispose](): void {
    this.dispose();
  }

  getMetrics(): PerformanceMetrics {
    return {
      initTime: this.initTime,
      renderTime: this.lastRenderTime,
      frameTime: this.lastFrameTime,
      fps: this.lastFrameTime > 0 ? 1000 / this.lastFrameTime : 0,
      memoryUsage: 0,
      pointCount: this.pointCount,
      drawCalls: this.drawCalls,
    };
  }

  // ---------------------------------------------------------------------------
  // Shared helpers
  // ---------------------------------------------------------------------------

  /** Map a world X coordinate to canvas pixel X */
  private worldToCanvasX(x: number, vp: Omit<Viewport, 'zMin' | 'zMax'>): number {
    return ((x - vp.xMin) / (vp.xMax - vp.xMin)) * this.canvas.width;
  }

  /** Map a world Y coordinate to canvas pixel Y (Y-axis inverted for canvas) */
  private worldToCanvasY(y: number, vp: Omit<Viewport, 'zMin' | 'zMax'>): number {
    return this.canvas.height - ((y - vp.yMin) / (vp.yMax - vp.yMin)) * this.canvas.height;
  }

  /** Clear canvas with background color */
  private clear(bgColor?: string): void {
    const ctx = this.ctx!;
    ctx.fillStyle = bgColor ?? '#0a0a0a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawCalls++;
  }

  /** Draw grid lines */
  private drawGrid(
    vp: Omit<Viewport, 'zMin' | 'zMax'>,
    gridColor: string,
    gridOpacity: number,
    majorStepX: number,
    majorStepY: number,
  ): void {
    const ctx = this.ctx!;
    ctx.strokeStyle = gridColor;
    ctx.globalAlpha = gridOpacity;
    ctx.lineWidth = 0.5;

    // Vertical grid lines — batched into a single path for one stroke call
    ctx.beginPath();
    const startX = Math.ceil(vp.xMin / majorStepX) * majorStepX;
    for (let x = startX; x <= vp.xMax; x += majorStepX) {
      const cx = this.worldToCanvasX(x, vp);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, this.canvas.height);
    }
    ctx.stroke();
    this.drawCalls++;

    // Horizontal grid lines — batched into a single path for one stroke call
    ctx.beginPath();
    const startY = Math.ceil(vp.yMin / majorStepY) * majorStepY;
    for (let y = startY; y <= vp.yMax; y += majorStepY) {
      const cy = this.worldToCanvasY(y, vp);
      ctx.moveTo(0, cy);
      ctx.lineTo(this.canvas.width, cy);
    }
    ctx.stroke();
    this.drawCalls++;

    ctx.globalAlpha = 1;
  }

  /** Draw axes */
  private drawAxes(vp: Omit<Viewport, 'zMin' | 'zMax'>, color: string): void {
    const ctx = this.ctx!;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;

    // X axis (if in viewport)
    if (vp.yMin <= 0 && vp.yMax >= 0) {
      const y0 = this.worldToCanvasY(0, vp);
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.lineTo(this.canvas.width, y0);
      ctx.stroke();
      this.drawCalls++;
    }

    // Y axis (if in viewport)
    if (vp.xMin <= 0 && vp.xMax >= 0) {
      const x0 = this.worldToCanvasX(0, vp);
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0, this.canvas.height);
      ctx.stroke();
      this.drawCalls++;
    }
  }

  // ---------------------------------------------------------------------------
  // Cartesian
  // ---------------------------------------------------------------------------

  private renderCartesian(config: Plot2DCartesianConfig): void {
    const ctx = this.ctx!;
    const vp = config.viewport;

    this.clear();

    // Grid
    if (config.xAxis.grid.enabled) {
      this.drawGrid(
        vp,
        colorToCSS(config.xAxis.grid.color, 'rgba(255,255,255,0.1)'),
        config.xAxis.grid.opacity,
        config.xAxis.grid.majorStep,
        config.yAxis.grid.majorStep,
      );
    }

    // Axes
    this.drawAxes(vp, 'rgba(255,255,255,0.6)');

    // Functions
    const defaultColors = [
      '#38bdf8',
      '#f472b6',
      '#a78bfa',
      '#34d399',
      '#fb923c',
      '#f87171',
    ] as const;
    let colorIdx = 0;
    for (const fn of config.functions) {
      const lineColor = colorToCSS(
        fn.style?.line?.color,
        defaultColors[colorIdx % defaultColors.length] ?? '#38bdf8',
      );
      colorIdx++;
      const lineWidth = fn.style?.line?.width ?? 2;

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.beginPath();

      // Curvature-aware adaptive sampling refined in CSS pixels, cached per
      // function identity and view (see utils/sample-cache.ts). The sampler emits
      // explicit break markers (NaN y) at poles and domain gaps — reset the
      // subpath there so asymptotes are never bridged by a chord.
      const points = this.sampleCache.get(fn.fn, vp.xMin, vp.xMax, {
        yMin: vp.yMin,
        yMax: vp.yMax,
        width: this.canvas.clientWidth || this.canvas.width || 1,
        height: this.canvas.clientHeight || this.canvas.height || 1,
      });
      this.pointCount += points.length;

      let started = false;
      for (const point of points) {
        if (!Number.isFinite(point.y)) {
          // Discontinuity marker — break the current subpath.
          started = false;
          continue;
        }

        const cx = this.worldToCanvasX(point.x, vp);
        const cy = this.worldToCanvasY(point.y, vp);

        if (!started) {
          ctx.moveTo(cx, cy);
          started = true;
        } else {
          ctx.lineTo(cx, cy);
        }
      }

      ctx.stroke();
      this.drawCalls++;
    }

    // Tick labels
    this.drawTickLabels(vp, config.xAxis, config.yAxis);
  }

  /** Draw tick labels for axes */
  private drawTickLabels(
    vp: Omit<Viewport, 'zMin' | 'zMax'>,
    xAxis: Plot2DCartesianConfig['xAxis'],
    yAxis: Plot2DCartesianConfig['yAxis'],
  ): void {
    const ctx = this.ctx!;
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    // X tick labels
    if (xAxis.ticks.enabled) {
      const y0 = Math.min(Math.max(this.worldToCanvasY(0, vp), 0), this.canvas.height - 15);
      const startX = Math.ceil(vp.xMin / xAxis.grid.majorStep) * xAxis.grid.majorStep;
      for (let x = startX; x <= vp.xMax; x += xAxis.grid.majorStep) {
        if (Math.abs(x) < 1e-10) continue;
        const cx = this.worldToCanvasX(x, vp);
        ctx.fillText(xAxis.ticks.format(x), cx, y0 + 4);
      }
    }

    // Y tick labels
    if (yAxis.ticks.enabled) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const x0 = Math.min(Math.max(this.worldToCanvasX(0, vp), 15), this.canvas.width - 15);
      const startY = Math.ceil(vp.yMin / yAxis.grid.majorStep) * yAxis.grid.majorStep;
      for (let y = startY; y <= vp.yMax; y += yAxis.grid.majorStep) {
        if (Math.abs(y) < 1e-10) continue;
        const cy = this.worldToCanvasY(y, vp);
        ctx.fillText(yAxis.ticks.format(y), x0 - 4, cy);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Polar
  // ---------------------------------------------------------------------------

  private renderPolar(config: Plot2DPolarConfig): void {
    const ctx = this.ctx!;
    const rMax = config.rRange.max;
    const cx = config.center?.x ?? 0;
    const cy = config.center?.y ?? 0;
    // Widened along the longer canvas side so circles stay round.
    const vp = polarViewport(cx, cy, rMax, this.canvas.width, this.canvas.height);

    this.clear();
    this.drawAxes(vp, 'rgba(255,255,255,0.3)');

    const defaultPolarColors = ['#38bdf8', '#f472b6', '#a78bfa', '#34d399'] as const;
    let pColorIdx = 0;
    for (const fn of config.functions) {
      ctx.strokeStyle = colorToCSS(
        fn.style?.line?.color,
        defaultPolarColors[pColorIdx % defaultPolarColors.length] ?? '#38bdf8',
      );
      pColorIdx++;
      ctx.lineWidth = fn.style?.line?.width ?? 2;
      ctx.beginPath();

      const steps = 720;
      let started = false;

      for (let i = 0; i <= steps; i++) {
        const theta =
          config.thetaRange.min + (i / steps) * (config.thetaRange.max - config.thetaRange.min);
        this.pointCount++;

        let r: number;
        try {
          r = fn.fn(theta);
        } catch {
          // Domain error / discontinuity — break the current subpath.
          started = false;
          continue;
        }

        if (!Number.isFinite(r)) {
          started = false;
          continue;
        }

        const wx = cx + r * Math.cos(theta);
        const wy = cy + r * Math.sin(theta);
        const px = this.worldToCanvasX(wx, vp);
        const py = this.worldToCanvasY(wy, vp);

        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }

      ctx.stroke();
      this.drawCalls++;
    }
  }

  // ---------------------------------------------------------------------------
  // Parametric
  // ---------------------------------------------------------------------------

  private renderParametric(config: Plot2DParametricConfig): void {
    const ctx = this.ctx!;
    const vp = config.viewport;

    this.clear();
    this.drawGrid(vp, 'rgba(255,255,255,0.1)', 0.3, 1, 1);
    this.drawAxes(vp, 'rgba(255,255,255,0.6)');

    const defaultParamColors = ['#38bdf8', '#f472b6', '#a78bfa', '#34d399'] as const;
    let paramColorIdx = 0;
    for (const fn of config.functions) {
      ctx.strokeStyle = colorToCSS(
        fn.style?.line?.color,
        defaultParamColors[paramColorIdx % defaultParamColors.length] ?? '#38bdf8',
      );
      paramColorIdx++;
      ctx.lineWidth = fn.style?.line?.width ?? 2;
      ctx.beginPath();

      const steps = 1000;
      let started = false;

      for (let i = 0; i <= steps; i++) {
        const t = config.tRange.min + (i / steps) * (config.tRange.max - config.tRange.min);
        this.pointCount++;

        let x: number;
        let y: number;
        try {
          x = fn.x(t);
          y = fn.y(t);
        } catch {
          // Domain error / discontinuity — break the current subpath.
          started = false;
          continue;
        }

        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          started = false;
          continue;
        }

        const px = this.worldToCanvasX(x, vp);
        const py = this.worldToCanvasY(y, vp);

        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }

      ctx.stroke();
      this.drawCalls++;
    }
  }

  // ---------------------------------------------------------------------------
  // Implicit
  // ---------------------------------------------------------------------------

  private renderImplicit(config: Plot2DImplicitConfig): void {
    const { fn, viewport, resolution = { x: 200, y: 200 }, style } = config;

    this.clear();

    if (config.xAxis?.grid.enabled && config.yAxis) {
      this.drawGrid(
        viewport,
        colorToCSS(config.xAxis.grid.color, 'rgba(255,255,255,0.1)'),
        config.xAxis.grid.opacity,
        config.xAxis.grid.majorStep,
        config.yAxis.grid.majorStep,
      );
    }
    this.drawAxes(viewport, 'rgba(255,255,255,0.6)');

    const field = this.fieldCache.get(fn, viewport, resolution);
    const contours = marchingSquares(field, 0, field.dx, field.dy, viewport);

    const color =
      style?.line?.color && typeof style.line.color === 'string' ? style.line.color : '#f59e0b';
    this.strokeContours(contours, viewport, color, style?.line?.width ?? 2, false);
  }

  // ---------------------------------------------------------------------------
  // Relation (implicit curves + shaded inequality regions)
  // ---------------------------------------------------------------------------

  private renderRelation(config: Plot2DRelationConfig): void {
    const ctx = this.ctx!;
    const { viewport, resolution = DEFAULT_FIELD_RESOLUTION } = config;

    this.clear();

    if (config.xAxis && config.yAxis) {
      if (config.xAxis.grid.enabled) {
        this.drawGrid(
          viewport,
          colorToCSS(config.xAxis.grid.color, 'rgba(255,255,255,0.1)'),
          config.xAxis.grid.opacity,
          config.xAxis.grid.majorStep,
          config.yAxis.grid.majorStep,
        );
      }
    } else {
      this.drawGrid(viewport, 'rgba(255,255,255,0.1)', 0.3, 1, 1);
    }
    this.drawAxes(viewport, 'rgba(255,255,255,0.6)');

    // Explicit y = f(x) functions rendered alongside the relations
    const defaultColors = ['#38bdf8', '#f472b6', '#a78bfa', '#34d399'] as const;
    const explicit = config.explicitFunctions ?? [];
    let colorIdx = 0;
    for (const fn of explicit) {
      const lineColor = colorToCSS(
        fn.style?.line?.color,
        defaultColors[colorIdx % defaultColors.length] ?? '#38bdf8',
      );
      colorIdx++;

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = fn.style?.line?.width ?? 2;
      ctx.lineJoin = 'round';
      ctx.setLineDash([]);
      ctx.beginPath();

      const points = this.sampleCache.get(fn.fn, viewport.xMin, viewport.xMax, {
        yMin: viewport.yMin,
        yMax: viewport.yMax,
        width: this.canvas.clientWidth || this.canvas.width || 1,
        height: this.canvas.clientHeight || this.canvas.height || 1,
      });
      this.pointCount += points.length;

      let started = false;
      for (const point of points) {
        if (!Number.isFinite(point.y)) {
          started = false;
          continue;
        }
        const cx = this.worldToCanvasX(point.x, viewport);
        const cy = this.worldToCanvasY(point.y, viewport);
        if (!started) {
          ctx.moveTo(cx, cy);
          started = true;
        } else {
          ctx.lineTo(cx, cy);
        }
      }

      ctx.stroke();
      this.drawCalls++;
    }

    // Sample every relation's field once (cached per fn identity + viewport)
    const fields = config.relations.map((rel) =>
      this.fieldCache.get(rel.field, viewport, resolution),
    );

    const relationColors = ['#06b6d4', '#a855f7', '#10b981', '#f59e0b', '#ef4444'];
    const lineColorOf = (index: number): string => {
      const rel = config.relations[index]!;
      return rel.style?.line?.color && typeof rel.style.line.color === 'string'
        ? rel.style.line.color
        : (relationColors[index % relationColors.length] ?? '#06b6d4');
    };

    // --- Region fills (batched Path2D per layer set) ----------------------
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
      const triangles = marchingSquaresFilledTriangles(combined, 0, first.dx, first.dy, viewport);
      if (triangles.length === 0) continue;

      const path = new Path2D();
      for (let t = 0; t + 5 < triangles.length; t += 6) {
        path.moveTo(
          this.worldToCanvasX(triangles[t]!, viewport),
          this.worldToCanvasY(triangles[t + 1]!, viewport),
        );
        path.lineTo(
          this.worldToCanvasX(triangles[t + 2]!, viewport),
          this.worldToCanvasY(triangles[t + 3]!, viewport),
        );
        path.lineTo(
          this.worldToCanvasX(triangles[t + 4]!, viewport),
          this.worldToCanvasY(triangles[t + 5]!, viewport),
        );
        path.closePath();
      }

      const rel = config.relations[indices[0]!]!;
      const fill = rel.style?.fill;
      ctx.globalAlpha = fill?.opacity ?? 0.25;
      ctx.fillStyle = fill
        ? colorToCSS(fill.color, lineColorOf(indices[0]!))
        : lineColorOf(indices[0]!);
      ctx.fill(path);
      ctx.globalAlpha = 1;
      this.drawCalls++;
    }

    // --- Boundary contours -------------------------------------------------
    config.relations.forEach((rel, i) => {
      const field = fields[i]!;
      const contours = marchingSquares(field, 0, field.dx, field.dy, viewport);
      const strict = rel.op === '<' || rel.op === '>';
      this.strokeContours(contours, viewport, lineColorOf(i), rel.style?.line?.width ?? 2, strict);
    });
  }

  /** Strokes marching-squares contours, dashed when `strict` is true. */
  private strokeContours(
    contours: Array<{ points: Array<{ x: number; y: number }> }>,
    vp: Omit<Viewport, 'zMin' | 'zMax'>,
    color: string,
    width: number,
    strict: boolean,
  ): void {
    const ctx = this.ctx!;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.setLineDash(strict ? [STRICT_DASH_PX, STRICT_GAP_PX] : []);

    ctx.beginPath();
    for (const contour of contours) {
      if (contour.points.length < 2) continue;
      this.pointCount += contour.points.length;
      let started = false;
      for (const point of contour.points) {
        const cx = this.worldToCanvasX(point.x, vp);
        const cy = this.worldToCanvasY(point.y, vp);
        if (!started) {
          ctx.moveTo(cx, cy);
          started = true;
        } else {
          ctx.lineTo(cx, cy);
        }
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    this.drawCalls++;
  }
}
