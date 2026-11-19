/**
 * Core type definitions for the NextCalc Pro plot engine
 * @module types
 */

import type { PlotTheme } from '../scene/theme';

/** 2D point in Cartesian coordinates */
export interface Point2D {
  x: number;
  y: number;
}

/** 3D point in Cartesian coordinates */
export interface Point3D {
  x: number;
  y: number;
  z: number;
}

/** 2D point in polar coordinates */
export interface PolarPoint {
  r: number;
  theta: number;
}

/** Parametric curve point with parameter value */
export interface ParametricPoint2D extends Point2D {
  t: number;
}

/** Parametric surface point with parameter values */
export interface ParametricPoint3D extends Point3D {
  u: number;
  v: number;
}

/** Plot types discriminated union */
export type PlotType =
  | '2d-cartesian'
  | '2d-polar'
  | '2d-parametric'
  | '2d-relation'
  | '2d-vector-field'
  | '3d-surface'
  | '3d-parametric'
  | '3d-parametric-curve';

/** Coordinate system types */
export type CoordinateSystem = 'cartesian' | 'polar' | 'parametric';

/** Rendering backend types */
export type RenderBackend = 'webgl2' | 'webgpu' | 'canvas2d';

/** Color representation (RGB or hex) */
export type Color = string | { r: number; g: number; b: number; a?: number };

/** Line style options */
export interface LineStyle {
  /** Line width in canvas (backing-store) pixels, on every 2D backend */
  width: number;
  /** Line colour, drawn exactly as given */
  color: Color;
  opacity?: number;
  /** Dash pattern in CSS pixels, alternating dash and gap; absent or `[]` draws solid (spec 5.6). */
  dash?: readonly number[];
}

/** Plot style configuration */
export interface PlotStyle {
  line: LineStyle;
  fill?: {
    enabled: boolean;
    color: Color;
    opacity: number;
  };
}

/** Viewport bounds */
export interface Viewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  zMin?: number;
  zMax?: number;
}

/** Axis configuration */
export interface AxisConfig {
  label: string;
  min: number;
  max: number;
  /** Axis scale; only linear axes are rendered. */
  scale: 'linear';
  grid: {
    enabled: boolean;
    majorStep: number;
    color: Color;
    opacity: number;
  };
  ticks: {
    enabled: boolean;
    format: (value: number) => string;
  };
}

/** Plot configuration for 2D Cartesian plots */
export interface Plot2DCartesianConfig {
  type: '2d-cartesian';
  functions: Array<{
    fn: (x: number) => number;
    label?: string;
    style?: Partial<PlotStyle>;
  }>;
  viewport: Omit<Viewport, 'zMin' | 'zMax'>;
  xAxis: AxisConfig;
  yAxis: AxisConfig;
  /** Theme the plot is drawn in: `'dark'` (the default), `'light'` or a theme object; see `scene/theme`. */
  theme?: PlotTheme;
  title?: string;
}

/** Plot configuration for 2D polar plots */
export interface Plot2DPolarConfig {
  type: '2d-polar';
  functions: Array<{
    fn: (theta: number) => number;
    label?: string;
    style?: Partial<PlotStyle>;
  }>;
  thetaRange: { min: number; max: number };
  rRange: { min: number; max: number };
  /** Center offset for panning the polar plot (defaults to {x:0, y:0}) */
  center?: { x: number; y: number };
  /** Theme the plot is drawn in: `'dark'` (the default), `'light'` or a theme object; see `scene/theme`. */
  theme?: PlotTheme;
  title?: string;
}

/** Plot configuration for 2D parametric curves */
export interface Plot2DParametricConfig {
  type: '2d-parametric';
  functions: Array<{
    x: (t: number) => number;
    y: (t: number) => number;
    label?: string;
    style?: Partial<PlotStyle>;
  }>;
  tRange: { min: number; max: number };
  viewport: Omit<Viewport, 'zMin' | 'zMax'>;
  /** Theme the plot is drawn in: `'dark'` (the default), `'light'` or a theme object; see `scene/theme`. */
  theme?: PlotTheme;
  title?: string;
}

/** Plot configuration for 3D surface plots */
export interface Plot3DSurfaceConfig {
  type: '3d-surface';
  /** Only `fonts.sans` is read in 3D (the axis labels); the scene keeps its own colours. See `scene/theme`. */
  theme?: PlotTheme;
  fn: (x: number, y: number) => number;
  viewport: Viewport;
  resolution: { x: number; y: number };
  colorMap?:
    | 'viridis'
    | 'plasma'
    | 'turbo'
    | 'rainbow'
    | 'inferno'
    | 'coolwarm'
    | 'cividis'
    | 'magma'
    | 'spectral';
  wireframe?: boolean;
  title?: string;
}

/** Plot configuration for 3D parametric surfaces */
export interface Plot3DParametricSurfaceConfig {
  type: '3d-parametric';
  /** Only `fonts.sans` is read in 3D (the axis labels); the scene keeps its own colours. See `scene/theme`. */
  theme?: PlotTheme;
  functions: {
    x: (u: number, v: number) => number;
    y: (u: number, v: number) => number;
    z: (u: number, v: number) => number;
  };
  uRange: { min: number; max: number };
  vRange: { min: number; max: number };
  resolution: { u: number; v: number };
  colorMap?:
    | 'viridis'
    | 'plasma'
    | 'turbo'
    | 'rainbow'
    | 'inferno'
    | 'coolwarm'
    | 'cividis'
    | 'magma'
    | 'spectral';
  title?: string;
}

/**
 * Relational operator for 2D relation plots.
 * Declared locally — plot-engine deliberately has no dependency on
 * math-engine; callers pass compiled field closures plus this op union.
 */
export type RelationOperator = '=' | '<' | '<=' | '>' | '>=';

/**
 * A single relation to render: a compiled scalar field F(x,y) = lhs − rhs
 * plus the operator that defines its boundary/region semantics.
 *  - `=`  draws only the F = 0 contour
 *  - `<`/`<=` shade F < 0; `>`/`>=` shade F > 0
 *  - strict operators (`<`, `>`) get a dashed boundary
 */
export interface Plot2DRelationEntry {
  /** Compiled scalar field F(x, y) = lhs − rhs (NaN at holes/singularities) */
  field: (x: number, y: number) => number;
  /** Relation operator defining region direction and boundary style */
  op: RelationOperator;
  label?: string;
  /**
   * Entries sharing a group number are always intersected (used for chained
   * comparisons like 1 < x < 2, which decompose into two relations that
   * together describe one band).
   */
  group?: number;
  /** Visual styling for boundary line and region fill */
  style?: {
    line?: LineStyle;
    fill?: { color: Color; opacity: number };
  };
}

/**
 * Plot configuration for 2D relations: implicit curves (equations) and
 * shaded inequality regions, optionally combined as a system (intersection)
 * and mixed with ordinary explicit y = f(x) functions on the same canvas.
 */
export interface Plot2DRelationConfig {
  type: '2d-relation';
  /** Relations to render (equations and inequalities) */
  relations: Plot2DRelationEntry[];
  /** Ordinary y = f(x) functions rendered alongside the relations */
  explicitFunctions?: Plot2DCartesianConfig['functions'];
  /**
   * 'separate' (default): each relation shades its own region.
   * 'intersection': shade only where ALL inequality relations hold.
   * Grouped entries (see {@link Plot2DRelationEntry.group}) are always
   * intersected regardless of this setting.
   */
  combine?: 'separate' | 'intersection';
  viewport: Omit<Viewport, 'zMin' | 'zMax'>;
  /**
   * Scalar-field sampling resolution (default 256×256). The adaptive sampler
   * refines coarse cells (1/48 of the viewport) where F changes sign or comes
   * near zero, but a narrow, deep feature much smaller than a coarse cell can
   * still be missed (see the `utils/implicit-field` module doc).
   */
  resolution?: { x: number; y: number };
  xAxis?: AxisConfig;
  yAxis?: AxisConfig;
  /** Theme the plot is drawn in: `'dark'` (the default), `'light'` or a theme object; see `scene/theme`. */
  theme?: PlotTheme;
  title?: string;
}

/**
 * Plot configuration for 2D vector fields
 * Visualizes vector-valued functions F(x,y) = (P(x,y), Q(x,y))
 * Useful for differential equations, fluid dynamics, gradient fields
 */
export interface Plot2DVectorFieldConfig {
  type: '2d-vector-field';
  /** Vector field components */
  field: {
    /** x-component of vector field: dx/dt or P(x,y) */
    x: (x: number, y: number) => number;
    /** y-component of vector field: dy/dt or Q(x,y) */
    y: (x: number, y: number) => number;
  };
  /** Viewport bounds for the vector field */
  viewport: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  };
  /** Number of sample points in each direction (default: 20x20) */
  resolution?: { x: number; y: number };
  /** Visual styling for arrows */
  style?: {
    arrow?: {
      /** Arrow color */
      color?: string;
      /** Scale factor for arrow length (default: 0.5) */
      scale?: number;
      /** Normalize all arrows to same length (default: false) */
      normalize?: boolean;
      /** Arrow head size relative to shaft (default: 0.2) */
      headSize?: number;
    };
  };
  /** X-axis configuration */
  xAxis?: AxisConfig;
  /** Y-axis configuration */
  yAxis?: AxisConfig;
  /** Theme the plot is drawn in: `'dark'` (the default), `'light'` or a theme object; see `scene/theme`. */
  theme?: PlotTheme;
  title?: string;
}

/**
 * Plot configuration for 3D parametric curves
 * Renders space curves defined by x(t), y(t), z(t)
 * Examples: helices, knots, Lissajous curves
 */
export interface Plot3DParametricCurveConfig {
  type: '3d-parametric-curve';
  /** Only `fonts.sans` is read in 3D (the axis labels); the scene keeps its own colours. See `scene/theme`. */
  theme?: PlotTheme;
  /** Parametric functions defining the curve */
  functions: {
    x: (t: number) => number;
    y: (t: number) => number;
    z: (t: number) => number;
  };
  /** Parameter range */
  tRange: { min: number; max: number };
  /** Number of samples along the curve (default: 1000) */
  samples?: number;
  /** Visual styling */
  style?: {
    line?: {
      /** Line width in CSS pixels (default 2) */
      width?: number;
      /** Line color */
      color?: string;
    };
    /** Tube rendering for better 3D visualization */
    tube?: {
      /** Enable tube geometry instead of line */
      enabled: boolean;
      /** Tube radius (default: 0.05) */
      radius?: number;
      /** Number of radial segments (default: 8) */
      radialSegments?: number;
    };
  };
  title?: string;
}

/** Discriminated union of all plot configurations */
export type PlotConfig =
  | Plot2DCartesianConfig
  | Plot2DPolarConfig
  | Plot2DParametricConfig
  | Plot2DRelationConfig
  | Plot2DVectorFieldConfig
  | Plot3DSurfaceConfig
  | Plot3DParametricSurfaceConfig
  | Plot3DParametricCurveConfig;

/** Adaptive sampling configuration (recursive subdivision) */
export interface SamplingConfig {
  /** Uniform cells sampled before refinement */
  initialSamples: number;
  /** Most subdivision levels per cell */
  maxDepth: number;
  /** Largest turning angle, in radians, accepted without refinement */
  angleTolerance: number;
}

/** Camera configuration for 3D plots */
export interface CameraConfig {
  position: Point3D;
  target: Point3D;
  fov: number;
  near: number;
  far: number;
}

/** Lighting configuration for 3D plots */
export interface LightingConfig {
  ambient: {
    color: Color;
    intensity: number;
  };
  directional: Array<{
    color: Color;
    intensity: number;
    position: Point3D;
  }>;
}

/** Export options for PNG */
export interface ExportPNGOptions {
  width: number;
  height: number;
  scale?: number;
  backgroundColor?: Color;
  transparent?: boolean;
}

/** Export options for SVG */
export interface ExportSVGOptions {
  width: number;
  height: number;
  embedFonts?: boolean;
  backgroundColor?: Color;
}

/** Export options for CSV */
export interface ExportCSVOptions {
  delimiter?: string;
  includeHeader?: boolean;
  precision?: number;
}

/** Performance metrics */
export interface PerformanceMetrics {
  initTime: number;
  renderTime: number;
  frameTime: number;
  fps: number;
  memoryUsage: number;
  pointCount: number;
  drawCalls: number;
}

/** Renderer interface that all renderers must implement */
export interface IRenderer {
  readonly backend: RenderBackend;
  readonly canvas: HTMLCanvasElement;

  initialize(): Promise<void>;
  render(config: PlotConfig): void;
  /**
   * Resizes the drawing surface. Sizes are CSS pixels; the renderer sets its
   * backing store to `Math.max(1, Math.round(css * dpr))` on each axis and
   * never writes `canvas.style` (the host owns the CSS box).
   * @param cssWidth Width of the canvas's CSS box
   * @param cssHeight Height of the canvas's CSS box
   * @param dpr Device pixel ratio to render at
   */
  resize(cssWidth: number, cssHeight: number, dpr: number): void;
  /**
   * Re-renders the config most recently passed to {@link IRenderer.render}
   * and, in the same synchronous task, draws this renderer's canvas into
   * `ctx` with `ctx.drawImage(this.canvas, 0, 0, width, height)`.
   *
   * A WebGPU canvas's drawing buffer is replaced when it is presented, so it
   * is readable only inside the task that rendered it; exports must copy the
   * frame through this method, never from a later task.
   *
   * @throws Error `${backend}: nothing rendered yet` when render() was never called
   */
  drawFrameInto(ctx: CanvasRenderingContext2D, width: number, height: number): void;
  dispose(): void;
  /** TC39 Explicit Resource Management — enables `using renderer = ...` */
  [Symbol.dispose](): void;
  getMetrics(): PerformanceMetrics;
}

/** Control event types */
export interface ControlEvent {
  type: 'zoom' | 'pan' | 'rotate' | 'reset';
  data: unknown;
}

/** Interaction controller interface */
export interface IInteractionController {
  enable(): void;
  disable(): void;
  reset(): void;
  dispose(): void;
  addEventListener(type: string, handler: (event: ControlEvent) => void): void;
  removeEventListener(type: string, handler: (event: ControlEvent) => void): void;
}

/** Type guard for 2D plot configurations */
export function is2DPlot(
  config: PlotConfig,
): config is
  | Plot2DCartesianConfig
  | Plot2DPolarConfig
  | Plot2DParametricConfig
  | Plot2DRelationConfig
  | Plot2DVectorFieldConfig {
  return config.type.startsWith('2d-');
}

/** Type guard for 3D plot configurations */
export function is3DPlot(
  config: PlotConfig,
): config is Plot3DSurfaceConfig | Plot3DParametricSurfaceConfig | Plot3DParametricCurveConfig {
  return config.type.startsWith('3d-');
}

/** Type guard for parametric plots */
export function isParametricPlot(
  config: PlotConfig,
): config is Plot2DParametricConfig | Plot3DParametricSurfaceConfig | Plot3DParametricCurveConfig {
  return config.type.includes('parametric');
}

/** Type guard for surface plots */
export function isSurfacePlot(
  config: PlotConfig,
): config is Plot3DSurfaceConfig | Plot3DParametricSurfaceConfig {
  return config.type === '3d-surface' || config.type === '3d-parametric';
}

/** Type guard for relation plots (implicit curves + inequality regions) */
export function isRelationPlot(config: PlotConfig): config is Plot2DRelationConfig {
  return config.type === '2d-relation';
}

/** Type guard for vector field plots */
export function isVectorFieldPlot(config: PlotConfig): config is Plot2DVectorFieldConfig {
  return config.type === '2d-vector-field';
}
