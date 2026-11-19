/**
 * Canvas 2D Renderer — minimal fallback for browsers without WebGL2/WebGPU.
 *
 * Supports 2D Cartesian, polar, parametric, and relation plots
 * (shaded inequality regions via batched Path2D fills) using the Canvas 2D
 * API. No shader compilation required — works on every browser, including
 * legacy mobile devices and environments where GPU acceleration is disabled.
 *
 * Limitations vs GPU renderers:
 * - No instanced grid rendering (drawn line-by-line instead)
 * - No vector-field support (throws descriptive error)
 * - Polar plots get the x = 0 and y = 0 axes, not the GPU renderers' polar grid
 * - Strict-inequality dash lengths are canvas pixels (CSS pixels on the GPUs);
 *   series dash patterns (`LineStyle.dash`) are CSS pixels on every backend
 * - Lower throughput for high-density plots (>10k points)
 *
 * @module renderers/canvas-2d
 */

import {
  adaptiveSampleParametric2D,
  defaultSamplingConfig,
  splitSampleSegments,
} from '../sampling/adaptive';
import {
  LINE_WIDTHS,
  type PlotTheme,
  type ResolvedPlotTheme,
  resolveTheme,
  seriesColor,
} from '../scene/theme';
import type {
  AxisConfig,
  Color,
  IRenderer,
  PerformanceMetrics,
  Plot2DCartesianConfig,
  Plot2DParametricConfig,
  Plot2DPolarConfig,
  Plot2DRelationConfig,
  PlotConfig,
  RenderBackend,
  Viewport,
} from '../types/index';
import { parseColor, type RGBA, rgbaToString } from '../utils/color';
import { gridLines } from '../utils/grid-lines';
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

/** Most lines per axis of the grid behind parametric and axis-less relation plots, as in webgl-2d: about ten, as a nice 1/2/5 step allows. */
const SIMPLE_GRID_LINES = 10;

/** Tick-label font size in canvas pixels (the `ctx.font` line of drawTickLabels reads it). */
const TICK_FONT_PX = 10;
/** Least gap, in canvas pixels, between a tick label and the canvas edge (ruling 77). */
const TICK_EDGE_PAD_PX = 2;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(Math.max(value, lo), hi);
}

/** `color` with its alpha scaled by `opacity`. */
function withOpacity(color: RGBA, opacity: number): RGBA {
  return { ...color, a: color.a * opacity };
}

/** CSS colour of series `index`: the user's colour verbatim, else the theme palette's. */
function seriesCSS(theme: ResolvedPlotTheme, explicit: Color | undefined, index: number): string {
  return rgbaToString(seriesColor(theme, explicit, index));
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
  private lastConfig: PlotConfig | null = null;
  /** Theme of the frame being drawn, resolved once per render(). */
  private theme: ResolvedPlotTheme = resolveTheme({});
  /** Device pixel ratio of the last resize(): a CSS-pixel dash is this many canvas pixels long. */
  private dpr = 1;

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
    this.lastConfig = config;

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
      default:
        throw new Error(
          `Canvas2DRenderer: plot type "${config.type}" is not supported in fallback mode (2D Cartesian, polar, parametric, and relation plots are). Use a WebGL-capable browser for full functionality.`,
        );
    }

    this.lastRenderTime = performance.now() - start;
    this.lastFrameTime = this.lastRenderTime;
  }

  drawFrameInto(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (!this.lastConfig) throw new Error(`${this.backend}: nothing rendered yet`);
    this.render(this.lastConfig);
    ctx.drawImage(this.canvas, 0, 0, width, height);
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.canvas.width = Math.max(1, Math.round(cssWidth * dpr));
    this.canvas.height = Math.max(1, Math.round(cssHeight * dpr));
    this.dpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  }

  dispose(): void {
    this.sampleCache.clear();
    this.fieldCache.clear();
    this.lastConfig = null;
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

  /** Resolves the frame's theme from `config` and clears the canvas to its background. */
  private beginFrame(config: { readonly theme?: PlotTheme }): void {
    this.theme = resolveTheme(config);
    const ctx = this.ctx!;
    ctx.fillStyle = rgbaToString(this.theme.background);
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawCalls++;
  }

  /** Draw grid lines in `color` (alpha included) */
  private drawGrid(
    vp: Omit<Viewport, 'zMin' | 'zMax'>,
    color: RGBA,
    majorStepX: number,
    majorStepY: number,
    maxLines?: number,
  ): void {
    const ctx = this.ctx!;
    ctx.strokeStyle = rgbaToString(color);
    ctx.lineWidth = LINE_WIDTHS.grid;

    // Vertical grid lines — batched into a single path for one stroke call
    ctx.beginPath();
    for (const x of gridLines(vp.xMin, vp.xMax, majorStepX, maxLines)) {
      const cx = this.worldToCanvasX(x, vp);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, this.canvas.height);
    }
    ctx.stroke();
    this.drawCalls++;

    // Horizontal grid lines — batched into a single path for one stroke call
    ctx.beginPath();
    for (const y of gridLines(vp.yMin, vp.yMax, majorStepY, maxLines)) {
      const cy = this.worldToCanvasY(y, vp);
      ctx.moveTo(0, cy);
      ctx.lineTo(this.canvas.width, cy);
    }
    ctx.stroke();
    this.drawCalls++;
  }

  /**
   * Draws the grid of an axis config in its own colour, verbatim, at its
   * opacity; nothing when the x axis's grid is disabled.
   */
  private drawAxisGrid(
    vp: Omit<Viewport, 'zMin' | 'zMax'>,
    xAxis: AxisConfig,
    yAxis: AxisConfig,
  ): void {
    if (!xAxis.grid.enabled) return;
    this.drawGrid(
      vp,
      withOpacity(parseColor(xAxis.grid.color), xAxis.grid.opacity),
      xAxis.grid.majorStep,
      yAxis.grid.majorStep,
    );
  }

  /** Draw the x = 0 and y = 0 axes in the theme's axis colour */
  private drawAxes(vp: Omit<Viewport, 'zMin' | 'zMax'>): void {
    const ctx = this.ctx!;
    ctx.strokeStyle = rgbaToString(this.theme.axis);
    ctx.lineWidth = LINE_WIDTHS.axis;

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

  /**
   * Strokes the current path: solid when `dash` is absent or empty, else
   * dashed at `dash` CSS pixels times the device pixel ratio with butt caps,
   * restoring a solid dash after the stroke (spec 5.6, ruling 98).
   */
  private strokeWithDash(dash: readonly number[] | undefined): void {
    const ctx = this.ctx!;
    if (dash === undefined || dash.length === 0) {
      ctx.stroke();
      return;
    }
    ctx.setLineDash(dash.map((length) => length * this.dpr));
    ctx.lineCap = 'butt';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---------------------------------------------------------------------------
  // Cartesian
  // ---------------------------------------------------------------------------

  private renderCartesian(config: Plot2DCartesianConfig): void {
    const ctx = this.ctx!;
    const vp = config.viewport;

    this.beginFrame(config);

    // Grid
    this.drawAxisGrid(vp, config.xAxis, config.yAxis);

    // Axes
    this.drawAxes(vp);

    // Functions
    for (const [i, fn] of config.functions.entries()) {
      ctx.strokeStyle = seriesCSS(this.theme, fn.style?.line?.color, i);
      ctx.lineWidth = fn.style?.line?.width ?? LINE_WIDTHS.curve;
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

      this.strokeWithDash(fn.style?.line?.dash);
      this.drawCalls++;
    }

    // Tick labels
    this.drawTickLabels(vp, config.xAxis, config.yAxis);
  }

  /**
   * Draw tick labels for axes. Every label lies inside the canvas (ruling 77): an x label is
   * centred on its tick unless that would cross an edge, then it is shifted inward; a y label
   * sits left of the axis, or right of it when the axis is too close to the left edge for the
   * label's width; a y label's centre keeps half the font size from the top and bottom edges.
   */
  private drawTickLabels(
    vp: Omit<Viewport, 'zMin' | 'zMax'>,
    xAxis: Plot2DCartesianConfig['xAxis'],
    yAxis: Plot2DCartesianConfig['yAxis'],
  ): void {
    const ctx = this.ctx!;
    const { width, height } = this.canvas;
    ctx.fillStyle = rgbaToString(this.theme.label);
    ctx.font = `${TICK_FONT_PX}px ${this.theme.fonts.mono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    // X tick labels
    if (xAxis.ticks.enabled) {
      const y0 = Math.min(Math.max(this.worldToCanvasY(0, vp), 0), height - 15);
      for (const x of gridLines(vp.xMin, vp.xMax, xAxis.grid.majorStep)) {
        if (Math.abs(x) < 1e-10) continue;
        const text = xAxis.ticks.format(x);
        const half = ctx.measureText(text).width / 2;
        const lo = half + TICK_EDGE_PAD_PX;
        const hi = width - half - TICK_EDGE_PAD_PX;
        const cx = lo > hi ? width / 2 : clamp(this.worldToCanvasX(x, vp), lo, hi);
        ctx.fillText(text, cx, y0 + 4);
      }
    }

    // Y tick labels
    if (yAxis.ticks.enabled) {
      ctx.textBaseline = 'middle';
      const x0 = Math.min(Math.max(this.worldToCanvasX(0, vp), 15), width - 15);
      const halfHeight = TICK_FONT_PX / 2 + TICK_EDGE_PAD_PX;
      for (const y of gridLines(vp.yMin, vp.yMax, yAxis.grid.majorStep)) {
        if (Math.abs(y) < 1e-10) continue;
        const text = yAxis.ticks.format(y);
        const w = ctx.measureText(text).width;
        const cy = clamp(this.worldToCanvasY(y, vp), halfHeight, height - halfHeight);
        if (x0 - 4 - w >= TICK_EDGE_PAD_PX) {
          ctx.textAlign = 'right';
          ctx.fillText(text, x0 - 4, cy);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(text, Math.min(x0 + 4, width - w - TICK_EDGE_PAD_PX), cy);
        }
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

    this.beginFrame(config);
    this.drawAxes(vp);

    for (const [index, fn] of config.functions.entries()) {
      ctx.strokeStyle = seriesCSS(this.theme, fn.style?.line?.color, index);
      ctx.lineWidth = fn.style?.line?.width ?? LINE_WIDTHS.curve;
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

      this.strokeWithDash(fn.style?.line?.dash);
      this.drawCalls++;
    }
  }

  // ---------------------------------------------------------------------------
  // Parametric
  // ---------------------------------------------------------------------------

  private renderParametric(config: Plot2DParametricConfig): void {
    const ctx = this.ctx!;
    const vp = config.viewport;

    this.beginFrame(config);
    this.drawGrid(vp, this.theme.grid, Number.NaN, Number.NaN, SIMPLE_GRID_LINES);
    this.drawAxes(vp);

    for (const [index, fn] of config.functions.entries()) {
      ctx.strokeStyle = seriesCSS(this.theme, fn.style?.line?.color, index);
      ctx.lineWidth = fn.style?.line?.width ?? LINE_WIDTHS.curve;
      ctx.beginPath();

      // Adaptive sampling refined in CSS pixels; break markers split the
      // curve into runs, each stroked as its own subpath.
      const { points } = adaptiveSampleParametric2D(
        fn.x,
        fn.y,
        config.tRange.min,
        config.tRange.max,
        { ...defaultSamplingConfig, initialSamples: 1000 },
        {
          ...vp,
          width: this.canvas.clientWidth || this.canvas.width || 1,
          height: this.canvas.clientHeight || this.canvas.height || 1,
        },
      );
      this.pointCount += points.length;

      for (const run of splitSampleSegments(points)) {
        run.forEach((point, i) => {
          const px = this.worldToCanvasX(point.x, vp);
          const py = this.worldToCanvasY(point.y, vp);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
      }

      this.strokeWithDash(fn.style?.line?.dash);
      this.drawCalls++;
    }
  }

  // ---------------------------------------------------------------------------
  // Relation (implicit curves + shaded inequality regions)
  // ---------------------------------------------------------------------------

  private renderRelation(config: Plot2DRelationConfig): void {
    const ctx = this.ctx!;
    const { viewport, resolution = DEFAULT_FIELD_RESOLUTION } = config;

    this.beginFrame(config);

    if (config.xAxis && config.yAxis) {
      this.drawAxisGrid(viewport, config.xAxis, config.yAxis);
    } else {
      this.drawGrid(viewport, this.theme.grid, Number.NaN, Number.NaN, SIMPLE_GRID_LINES);
    }
    this.drawAxes(viewport);

    // Explicit y = f(x) functions rendered alongside the relations
    const explicit = config.explicitFunctions ?? [];
    for (const [index, fn] of explicit.entries()) {
      ctx.strokeStyle = seriesCSS(this.theme, fn.style?.line?.color, index);
      ctx.lineWidth = fn.style?.line?.width ?? LINE_WIDTHS.curve;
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

      this.strokeWithDash(fn.style?.line?.dash);
      this.drawCalls++;
    }

    // Sample every relation's field once (cached per fn identity + viewport)
    const fields = config.relations.map((rel) =>
      this.fieldCache.get(rel.field, viewport, resolution),
    );

    const lineColorOf = (index: number): RGBA =>
      seriesColor(this.theme, config.relations[index]?.style?.line?.color, index);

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

      const fill = config.relations[indices[0]!]!.style?.fill;
      ctx.fillStyle = rgbaToString(
        withOpacity(
          fill ? parseColor(fill.color) : lineColorOf(indices[0]!),
          fill?.opacity ?? 0.25,
        ),
      );
      ctx.fill(path);
      this.drawCalls++;
    }

    // --- Boundary contours -------------------------------------------------
    config.relations.forEach((rel, i) => {
      const field = fields[i]!;
      const contours = marchingSquares(field, 0, field.dx, field.dy, viewport);
      const strict = rel.op === '<' || rel.op === '>';
      this.strokeContours(
        contours,
        viewport,
        rgbaToString(lineColorOf(i)),
        rel.style?.line?.width ?? LINE_WIDTHS.curve,
        strict,
      );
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
