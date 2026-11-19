/**
 * Three.js-based 3D renderer for surface and parametric plots.
 * Uses WebGPURenderer (three/webgpu) which automatically falls back to
 * WebGL 2 when WebGPU is unavailable. Post-processing uses the TSL-native
 * RenderPipeline + node-based bloom, compatible with both backends.
 *
 * MODERNIZATION FEATURES:
 * - WebGPURenderer with automatic WebGL 2 fallback
 * - PBR materials (MeshStandardMaterial/MeshPhysicalMaterial)
 * - Node-based post-processing pipeline with RenderPipeline
 * - TSL bloom via BloomNode for glowing effects
 * - Shadow mapping with PCF filtering
 * - HDR tone mapping
 * - Optimized with instanced rendering where applicable
 * - Sprite-based axis labels (canvas texture, no external font loader)
 * - Wireframe overlay using LineSegments with MeshBasicMaterial (lighting-immune)
 * - Procedural HDR environment cubemap (linear half-float, painted in a
 *   module worker, or in main-thread slices where no worker runs) for IBL
 *   (image-based lighting)
 * - SSAO post-processing via TSL GTAO node pipeline for depth cue on surfaces
 *   (r184 GTAONode writes occlusion to the red channel only — blended via .r)
 *
 * @module renderers/webgl-3d
 */

import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { float, mix, mrt, normalView, output, pass } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { PCFSoftShadowMap, RenderPipeline, WebGPURenderer } from 'three/webgpu';
import { DEFAULT_PLOT_FONTS, resolveTheme } from '../scene/theme';
import type {
  Color,
  IRenderer,
  PerformanceMetrics,
  Plot3DParametricCurveConfig,
  Plot3DParametricSurfaceConfig,
  Plot3DSurfaceConfig,
  PlotConfig,
  Point3D,
  RenderBackend,
} from '../types/index';
import { getColorFromMap, parseColor, type RGBA } from '../utils/color';
import { hashPlot3DConfig, isPlot3DConfig, type Plot3DConfig } from '../utils/config-hash-3d';
import { textureBytes } from '../utils/memory';
import {
  type CubemapResolution,
  type CubemapWorkerRequest,
  type CubemapWorkerResponse,
  createCubePainter,
  type SpaceTheme,
} from './cubemap-painter';
import { sampleCurve3DRuns } from './curve-samples';

/** Curve colour when a style gives none or one that cannot be resolved. */
const DEFAULT_CURVE_COLOR: RGBA = { r: 0x25 / 255, g: 0x63 / 255, b: 0xeb / 255, a: 1 };

/** Default width of a 3D curve drawn as a line, in CSS pixels. */
const CURVE_LINE_WIDTH_PX = 2;

/** Width of the X/Y/Z axes, in CSS pixels. */
const AXIS_LINE_WIDTH_PX = 2;

/**
 * The X (red), Y (green) and Z (blue) axes from the origin, `size` units
 * long, as wide lines with the colours of three's AxesHelper (each axis
 * shades towards its tip). Unlike AxesHelper's LineBasicMaterial, whose
 * `linewidth` WebGPURenderer ignores, Line2NodeMaterial draws them
 * {@link AXIS_LINE_WIDTH_PX} wide.
 */
function makeAxesLines(size: number): LineSegments2 {
  const geometry = new LineSegmentsGeometry()
    .setPositions([0, 0, 0, size, 0, 0, 0, 0, 0, 0, size, 0, 0, 0, 0, 0, 0, size])
    .setColors([1, 0, 0, 1, 0.6, 0, 0, 1, 0, 0.6, 1, 0, 0, 0, 1, 0, 0.6, 1]);
  const material = new THREE.Line2NodeMaterial({
    vertexColors: true,
    linewidth: AXIS_LINE_WIDTH_PX,
    worldUnits: false,
    toneMapped: false,
  });
  return new LineSegments2(geometry, material);
}

/**
 * Resolves a style colour (any syntax {@link parseColor} understands) to a
 * three.js colour. The channels are sRGB; three converts them to its working
 * colour space.
 */
function toThreeColor(color: Color | undefined): THREE.Color {
  const { r, g, b } =
    color === undefined ? DEFAULT_CURVE_COLOR : parseColor(color, DEFAULT_CURVE_COLOR);
  return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
}

// ---------------------------------------------------------------------------
// Grid and curve geometry helpers
// ---------------------------------------------------------------------------

/**
 * Triangle indices for an (rows + 1) x (cols + 1) vertex grid laid out row
 * by row, two triangles per cell, omitting every triangle that has a vertex
 * with `valid[v] === 0`.
 */
function gridTriangleIndices(rows: number, cols: number, valid: Uint8Array): Uint32Array {
  const indices = new Uint32Array(rows * cols * 6);
  let n = 0;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + cols + 1;
      const c = a + 1;
      const d = b + 1;
      if (valid[a] && valid[b] && valid[c]) {
        indices[n++] = a;
        indices[n++] = b;
        indices[n++] = c;
      }
      if (valid[c] && valid[b] && valid[d]) {
        indices[n++] = c;
        indices[n++] = b;
        indices[n++] = d;
      }
    }
  }
  return n === indices.length ? indices : indices.slice(0, n);
}

/**
 * Converts runs of math-space curve points into flat THREE positions (y-up:
 * math z maps to THREE Y) as a line-segment pair list `[ax, ay, az, bx, by,
 * bz, ...]`, so separate runs are never joined by a segment.
 */
function runsToSegmentPairs(runs: Point3D[][]): Float32Array {
  let segments = 0;
  for (const run of runs) segments += Math.max(0, run.length - 1);
  const pairs = new Float32Array(segments * 6);
  let o = 0;
  for (const run of runs) {
    for (let k = 1; k < run.length; k++) {
      const a = run[k - 1]!;
      const b = run[k]!;
      pairs.set([a.x, a.z, a.y, b.x, b.z, b.y], o);
      o += 6;
    }
  }
  return pairs;
}

// ---------------------------------------------------------------------------
// Axis label sprite helpers
// ---------------------------------------------------------------------------

/**
 * Creates a canvas-based text texture for use as a sprite label.
 * The canvas is sized to the text so it looks crisp at any zoom level.
 *
 * If a `cache` map is provided the texture is memoised per text string.
 * When no cache is given the texture is always freshly created. The text
 * is drawn in `bold 48px <family>`.
 */
function makeAxisLabelTexture(
  text: string,
  family: string,
  cache?: Map<string, THREE.CanvasTexture>,
): THREE.CanvasTexture {
  if (cache) {
    const cached = cache.get(text);
    if (cached) return cached;
  }

  if (typeof document === 'undefined') {
    throw new Error('makeAxisLabelTexture requires a browser environment');
  }

  const fontSize = 48;
  const padding = 12;

  const offscreen = document.createElement('canvas');
  // Use a single context: set the font for measurement, then resize the
  // canvas (which resets state) and redraw at full resolution.
  const ctx = offscreen.getContext('2d')!;
  ctx.font = `bold ${fontSize}px ${family}`;
  const textWidth = ctx.measureText(text).width;

  const canvasWidth = Math.ceil(textWidth + padding * 2);
  const canvasHeight = Math.ceil(fontSize + padding * 2);
  offscreen.width = canvasWidth;
  offscreen.height = canvasHeight;

  // After resize the context state is reset — re-apply all settings.
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  // Soft dark pill background for legibility against any surface colour.
  ctx.fillStyle = 'rgba(10, 10, 20, 0.65)';
  ctx.beginPath();
  const r = canvasHeight * 0.35;
  ctx.roundRect(0, 0, canvasWidth, canvasHeight, r);
  ctx.fill();

  // White text
  ctx.font = `bold ${fontSize}px ${family}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, canvasWidth / 2, canvasHeight / 2);

  const texture = new THREE.CanvasTexture(offscreen);
  texture.needsUpdate = true;
  cache?.set(text, texture);
  return texture;
}

/**
 * Creates a billboard sprite positioned at `position`.
 * `scale` controls the world-space size of the label quad.
 */
function makeAxisLabelSprite(
  text: string,
  position: THREE.Vector3,
  scale: number,
  family: string,
  cache?: Map<string, THREE.CanvasTexture>,
): THREE.Sprite {
  const texture = makeAxisLabelTexture(text, family, cache);
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false, // Prevents z-fighting with the surface
    sizeAttenuation: true,
  });
  const sprite = new THREE.Sprite(material);
  sprite.position.copy(position);

  // Preserve the texture's aspect ratio
  const aspect = texture.image.width / texture.image.height;
  sprite.scale.set(scale * aspect, scale, 1);
  return sprite;
}

// ---------------------------------------------------------------------------
// Procedural HDR CubeMap generation — 5 space themes at configurable resolution.
// The painter lives in cubemap-painter.ts so cubemap.worker.ts can run it.
// ---------------------------------------------------------------------------

export type { CubemapResolution, SpaceTheme } from './cubemap-painter';
export { toHalf } from './cubemap-painter';

export const SPACE_THEMES: ReadonlyArray<{ id: SpaceTheme; label: string }> = [
  { id: 'neutron-star-collision', label: 'Neutron Star Collision' },
  { id: 'black-hole-merger', label: 'Black Hole Merger' },
  { id: 'great-attractor', label: 'Great Attractor' },
  { id: 'dipole-repeller', label: 'Dipole Repeller' },
  { id: 'shapley-attractor', label: 'Shapley Attractor' },
];

/** Wraps six painted half-float faces as a linear-light HDR cube texture. */
function faceDataToCubeTexture(faces: Uint16Array[], size: number): THREE.CubeTexture {
  const faceTextures = faces.map((data) => {
    const face = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
    face.colorSpace = THREE.LinearSRGBColorSpace;
    return face;
  });
  const cubeTexture = new THREE.CubeTexture(faceTextures);
  cubeTexture.format = THREE.RGBAFormat;
  cubeTexture.type = THREE.HalfFloatType;
  cubeTexture.colorSpace = THREE.LinearSRGBColorSpace;
  cubeTexture.needsUpdate = true;
  return cubeTexture;
}

/**
 * Generates the procedural HDR environment cubemap synchronously. Cost grows
 * with the square of `resolution` (about a second at 512 and tens of seconds
 * at 4096), so interactive callers should use
 * {@link createProceduralHDRCubeMapAsync}.
 *
 * @param theme      Space theme to render. Default: 'neutron-star-collision'
 * @param resolution Cubemap face resolution in pixels. Default: 512
 */
export function createProceduralHDRCubeMap(
  theme: SpaceTheme = 'neutron-star-collision',
  resolution: CubemapResolution = 512,
): THREE.CubeTexture {
  const paintRows = createCubePainter(theme, resolution);
  const faces = Array.from({ length: 6 }, (_, face) => {
    const data = new Uint16Array(resolution * resolution * 4);
    paintRows(face, data, 0, resolution);
    return data;
  });
  return faceDataToCubeTexture(faces, resolution);
}

/** Options for {@link createProceduralHDRCubeMapAsync}. */
export interface CubeMapAsyncOptions {
  /** Rejects with the signal's reason once aborted; no texture is produced. */
  signal?: AbortSignal;
  /** Milliseconds of painting between yields to the event loop. Default: 8 */
  sliceMs?: number;
}

/** Yields to the event loop so input and rendering can run between painting slices. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Paints the six faces in `cubemap.worker.ts`. Resolves with the faces, or
 * with `null` when the worker cannot be started or reports an `error` or
 * `messageerror` (for example a bundler that did not emit the worker file), so
 * the caller can paint on the main thread instead. Rejects with
 * `signal.reason` once `signal` aborts. The worker is terminated in every case.
 */
function paintFacesInWorker(
  theme: SpaceTheme,
  resolution: number,
  signal: AbortSignal | undefined,
): Promise<Uint16Array[] | null> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      // The package ships source, so the bundler resolves the worker from its .ts file.
      worker = new Worker(new URL('./cubemap.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(null);
      return;
    }

    const faces: Uint16Array[] = [];
    let received = 0;
    const settle = (): void => {
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      settle();
      reject(signal?.reason);
    };
    const fallBack = (): void => {
      settle();
      resolve(null);
    };

    worker.addEventListener('message', (event: MessageEvent<CubemapWorkerResponse>) => {
      const message = event.data;
      if ('done' in message) {
        if (received === 6) {
          settle();
          resolve(faces);
        } else {
          fallBack();
        }
      } else if (faces[message.face] === undefined) {
        faces[message.face] = message.data;
        received++;
      }
    });
    worker.addEventListener('error', fallBack);
    worker.addEventListener('messageerror', fallBack);
    signal?.addEventListener('abort', onAbort, { once: true });

    const request: CubemapWorkerRequest = { theme, resolution };
    worker.postMessage(request);
  });
}

/**
 * Generates the same cubemap as {@link createProceduralHDRCubeMap} without
 * blocking the main thread, and stops when `signal` aborts. Where `Worker`
 * exists, the faces are painted in `cubemap.worker.ts`; without one, or when
 * the worker fails, painting runs on the main thread in slices of `sliceMs`
 * milliseconds with a yield to the event loop between them.
 *
 * At 4096 the six RGBA half-float faces hold about 800 MB of texel data
 * (6 x 4096^2 x 4 channels x 2 bytes) wherever they are painted.
 */
export async function createProceduralHDRCubeMapAsync(
  theme: SpaceTheme = 'neutron-star-collision',
  resolution: CubemapResolution = 512,
  options: CubeMapAsyncOptions = {},
): Promise<THREE.CubeTexture> {
  const { signal, sliceMs = 8 } = options;
  signal?.throwIfAborted();

  if (typeof Worker === 'function') {
    const painted = await paintFacesInWorker(theme, resolution, signal);
    if (painted) return faceDataToCubeTexture(painted, resolution);
  }

  const paintRows = createCubePainter(theme, resolution);
  const faces: Uint16Array[] = [];

  let sliceStart = performance.now();
  for (let face = 0; face < 6; face++) {
    const data = new Uint16Array(resolution * resolution * 4);
    for (let row = 0; row < resolution; row++) {
      signal?.throwIfAborted();
      paintRows(face, data, row, row + 1);
      if (performance.now() - sliceStart >= sliceMs) {
        await yieldToEventLoop();
        sliceStart = performance.now();
      }
    }
    faces.push(data);
  }
  signal?.throwIfAborted();
  return faceDataToCubeTexture(faces, resolution);
}

// ---------------------------------------------------------------------------
// Renderer factory: WebGPURenderer with built-in WebGL 2 fallback
// ---------------------------------------------------------------------------

/**
 * Detects the active backend after renderer.init().
 * WebGPURenderer exposes isWebGPURenderer; its internal backend reports
 * coordinateSystem to distinguish WebGPU from WebGL.
 */
function detectBackend(renderer: WebGPURenderer): RenderBackend {
  // THREE.WebGPUCoordinateSystem = 2001 (Y-up, clip-space 0..1)
  // THREE.WebGLCoordinateSystem = 2000 (Y-up, clip-space -1..1)
  // We use the renderer's reported coordinate system as a reliable signal.
  return renderer.backend.coordinateSystem === THREE.WebGPUCoordinateSystem ? 'webgpu' : 'webgl2';
}

// ---------------------------------------------------------------------------
// SSAO configuration type
// ---------------------------------------------------------------------------

/**
 * Configuration for the SSAO (Screen Space Ambient Occlusion) effect.
 * All fields are optional; reasonable defaults are provided.
 */
export interface SSAOConfig {
  /** Sampling radius in world-space units. Default: 0.5 */
  radius?: number;
  /** Intensity multiplier for the AO contribution. Default: 1.0 */
  intensity?: number;
}

// ---------------------------------------------------------------------------
// HDR environment map configuration type
// ---------------------------------------------------------------------------

/**
 * Configuration for the procedural HDR environment map.
 */
export interface HDREnvConfig {
  /**
   * Intensity for scene.environment (IBL on PBR surfaces). Default: 0.4
   * Lower values keep the math-surface colormaps dominant.
   */
  envIntensity?: number;
  /**
   * Intensity for scene.background (visible sky).
   * Default: 0.08 — barely visible so it adds depth without distraction.
   */
  backgroundIntensity?: number;
  /** Space theme for the procedural cubemap. Default: 'neutron-star-collision' */
  theme?: SpaceTheme;
  /** Cubemap face resolution in pixels. Default: 512 */
  resolution?: CubemapResolution;
}

/**
 * Three.js 3D renderer implementation with modern PBR and node-based
 * post-processing. Targets WebGPU with automatic WebGL 2 fallback.
 */
export class WebGL3DRenderer implements IRenderer {
  readonly canvas: HTMLCanvasElement;

  // Actual backend determined after async init()
  private _backend: RenderBackend = 'webgl2';
  get backend(): RenderBackend {
    return this._backend;
  }

  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private renderer: WebGPURenderer | null = null;
  private currentMesh: THREE.Mesh | null = null;
  private currentWireframe: THREE.LineSegments | null = null;
  private axisLabelGroup: THREE.Group | null = null;

  // Node-based post-processing pipeline (replaces EffectComposer)
  private renderPipeline: RenderPipeline | null = null;

  // Lighting
  private directionalLight: THREE.DirectionalLight | null = null;

  // Instance-level axis label texture cache (disposed with the renderer, and when the label family changes)
  private axisLabelTextureCache = new Map<string, THREE.CanvasTexture>();
  /** Family the axis labels are drawn in; a render whose theme names another redraws them (ruling 24). */
  private labelFamily = DEFAULT_PLOT_FONTS.sans;

  // HDR environment map
  private envMap: THREE.CubeTexture | null = null;
  /** Aborts the environment map generation in flight, if any. */
  private envMapBuild: AbortController | null = null;
  private _envMapEnabled = false;
  private _envIntensity = 0.4;
  private _backgroundIntensity = 0.08;
  private _spaceTheme: SpaceTheme = 'neutron-star-collision';
  private _cubemapResolution: CubemapResolution = 512;

  // SSAO state — when enabled the post-processing pipeline is rebuilt
  private _ssaoEnabled = false;
  private _ssaoRadius = 0.5;
  private _ssaoIntensity = 1.0;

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

  // Geometry caching to avoid regeneration
  private lastConfigHash: string | null = null;
  /** The config most recently passed to render(); drawFrameInto() redraws it. */
  private lastConfig: Plot3DConfig | null = null;

  // Grid resolution cache: when the grid dimensions haven't changed we can
  // reuse the index buffer and just update position/color attribute data
  // instead of recreating the entire BufferGeometry.
  private lastSurfaceGridKey: string | null = null;
  private cachedIndexBuffer: THREE.BufferAttribute | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  /**
   * Initializes the Three.js WebGPURenderer (with automatic WebGL 2 fallback)
   * and the node-based post-processing pipeline.
   *
   * IMPORTANT: WebGPURenderer.init() is async and must complete before the
   * first render() call.
   */
  async initialize(): Promise<void> {
    const startTime = performance.now();

    try {
      // Create scene with modern settings
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0d0d1a); // Dark blue-black background
      this.scene.fog = new THREE.FogExp2(0x0d0d1a, 0.002); // Subtle depth fog

      // CSS box of the canvas; before layout, fall back to its backing size
      const cssWidth = this.canvas.clientWidth || this.canvas.width;
      const cssHeight = this.canvas.clientHeight || this.canvas.height;

      // Create camera (adjusted for 4x larger scene)
      const aspect = cssWidth / cssHeight;
      this.camera = new THREE.PerspectiveCamera(75, aspect, 0.1, 2000);
      this.camera.position.set(20, 20, 20);
      this.camera.lookAt(0, 0, 0);

      // Create WebGPURenderer — passes the existing canvas element.
      // The renderer will attempt WebGPU first; if the browser does not
      // support it, it falls back to WebGL 2 automatically without any
      // additional code path.
      this.renderer = new WebGPURenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });

      // Async initialisation is mandatory for WebGPURenderer.
      // This call requests the GPU adapter/device for the WebGPU path
      // or sets up the WebGL 2 context for the fallback path.
      await this.renderer.init();

      // Record which backend is actually in use
      this._backend = detectBackend(this.renderer);

      // three's setSize takes CSS pixels and multiplies the backing store by
      // the pixel ratio (capped at 2x for fill rate); `false` leaves the
      // host's CSS box alone.
      this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
      this.renderer.setSize(cssWidth, cssHeight, false);

      // Shadow mapping — API is identical to WebGLRenderer
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFSoftShadowMap;

      // HDR tone mapping
      this.renderer.toneMapping = THREE.AgXToneMapping;
      this.renderer.toneMappingExposure = 1.2;

      // Add modern PBR lighting
      this.setupModernLighting();

      // Setup node-based post-processing pipeline
      this.setupPostProcessing();

      // Grid helper (4x larger)
      const gridHelper = new THREE.GridHelper(40, 40, 0x66ccff, 0x334455);
      if (!Array.isArray(gridHelper.material)) {
        gridHelper.material.opacity = 0.3;
        gridHelper.material.transparent = true;
      }
      this.scene.add(gridHelper);

      // Axes (X=red, Y=green, Z=blue) — 20 units long, AXIS_LINE_WIDTH_PX wide
      this.scene.add(makeAxesLines(20));

      // Sprite-based axis labels positioned just beyond each axis tip.
      this.buildAxisLabels();

      this.metrics.initTime = performance.now() - startTime;
    } catch (error) {
      throw new Error(`Three.js 3D renderer initialization failed: ${error}`);
    }
  }

  /**
   * Builds the X, Y and Z label sprites just beyond each axis tip, drawn in
   * `labelFamily`, and adds them to the scene. The THREE.js scene uses y-up,
   * so our mathematical Z maps to THREE Y.
   */
  private buildAxisLabels(): void {
    if (!this.scene) return;
    const labelScale = 3.5;
    const group = new THREE.Group();
    for (const [text, position] of [
      ['X', new THREE.Vector3(22, 0, 0)],
      ['Y', new THREE.Vector3(0, 0, 22)],
      ['Z', new THREE.Vector3(0, 22, 0)],
    ] as const) {
      group.add(
        makeAxisLabelSprite(
          text,
          position,
          labelScale,
          this.labelFamily,
          this.axisLabelTextureCache,
        ),
      );
    }
    this.axisLabelGroup = group;
    this.scene.add(group);
  }

  /**
   * Removes the label sprites from the scene and disposes their materials and
   * every cached label texture (each sprite map is a cached texture, so each
   * texture is disposed once).
   */
  private disposeAxisLabels(): void {
    if (this.axisLabelGroup) {
      this.scene?.remove(this.axisLabelGroup);
      this.axisLabelGroup.traverse((child) => {
        if (child instanceof THREE.Sprite) child.material.dispose();
      });
      this.axisLabelGroup = null;
    }
    for (const texture of this.axisLabelTextureCache.values()) texture.dispose();
    this.axisLabelTextureCache.clear();
  }

  /**
   * Redraws the axis labels when `family` differs from the one they were
   * drawn in. Before initialize() has built them only the family is kept,
   * and the build uses it (ruling 24).
   */
  private applyLabelFont(family: string): void {
    if (family === this.labelFamily) return;
    this.labelFamily = family;
    if (!this.axisLabelGroup) return;
    this.disposeAxisLabels();
    this.buildAxisLabels();
  }

  /**
   * Sets up modern PBR lighting with shadows.
   */
  private setupModernLighting(): void {
    if (!this.scene) return;

    // Ambient light (softer for PBR)
    const ambientLight = new THREE.AmbientLight(0x404060, 0.3);
    this.scene.add(ambientLight);

    // Main directional light with shadows (sun)
    this.directionalLight = new THREE.DirectionalLight(0xfff5e6, 1.2);
    this.directionalLight.position.set(15, 25, 15);
    this.directionalLight.castShadow = true;

    // Configure shadow mapping for high quality
    this.directionalLight.shadow.mapSize.width = 2048;
    this.directionalLight.shadow.mapSize.height = 2048;
    this.directionalLight.shadow.camera.near = 0.5;
    this.directionalLight.shadow.camera.far = 100;
    this.directionalLight.shadow.camera.left = -30;
    this.directionalLight.shadow.camera.right = 30;
    this.directionalLight.shadow.camera.top = 30;
    this.directionalLight.shadow.camera.bottom = -30;
    this.directionalLight.shadow.bias = -0.0001;
    this.directionalLight.shadow.normalBias = 0.02;

    this.scene.add(this.directionalLight);

    // Fill light (softer, from opposite side)
    const fillLight = new THREE.DirectionalLight(0x88aaff, 0.4);
    fillLight.position.set(-10, 10, -10);
    this.scene.add(fillLight);

    // Rim light (back light for edge highlights)
    const rimLight = new THREE.DirectionalLight(0xffffff, 0.5);
    rimLight.position.set(0, 5, -15);
    this.scene.add(rimLight);

    // Hemisphere light for natural ambient (sky and ground)
    const hemiLight = new THREE.HemisphereLight(0x87ceeb, 0x543210, 0.4);
    this.scene.add(hemiLight);
  }

  /**
   * Sets up (or rebuilds) the node-based post-processing pipeline using
   * Three.js's RenderPipeline and TSL bloom node.
   *
   * When SSAO is enabled, a proper GTAO (Ground Truth Ambient Occlusion) pass
   * is used. This requires MRT (Multiple Render Targets) on the scene pass to
   * populate the 'normal' and 'depth' texture slots, which are then fed into
   * the GTAONode to compute per-pixel occlusion.
   *
   * NOTE: The previous implementation used `scenePass.getTextureNode('ao')`
   * which returns a constant 0.0 (black) because the 'ao' texture slot is NOT
   * natively populated by `pass()`. This caused `mix(1.0, 0.0, strength)` to
   * evaluate to ~0.3, darkening the entire scene to 30%.
   *
   * Pipeline composition:
   *   sceneColor  <- base render output (via MRT 'output' slot)
   *   bloomNode   <- additive bloom on bright areas (threshold 0.85)
   *   aoPass      <- GTAONode driven by depth + normal from MRT (SSAO only)
   *   outputNode  <- sceneColor * aoFactor + bloom
   */
  private setupPostProcessing(): void {
    if (!this.scene || !this.camera || !this.renderer) return;

    // Dispose the previous pipeline before rebuilding
    if (this.renderPipeline) {
      this.renderPipeline.dispose();
      this.renderPipeline = null;
    }

    // Scene pass — renders the scene to an internal render target.
    // When SSAO is enabled we configure MRT so the pass populates both the
    // color output and view-space normals into separate texture slots.
    const scenePass = pass(this.scene, this.camera);

    if (this._ssaoEnabled) {
      // MRT: write scene color to 'output' and view-space normals to 'normal'.
      // This is required by GTAONode which reads depth and normals from the
      // scene pass to compute screen-space ambient occlusion.
      scenePass.setMRT(
        mrt({
          output,
          normal: normalView,
        }),
      );
    }

    const sceneColor = scenePass.getTextureNode('output');

    // Bloom node — threshold 0.85, strength 0.6, radius 0.4
    const bloomNode = bloom(sceneColor, 0.6, 0.4, 0.85);

    // The TSL node graph is built through method chaining; the exact return
    // type is an internal ShaderNodeObject<Node> subtype. We use `Node` as
    // the declared type since RenderPipeline accepts THREE.Node.
    let outputNode: THREE.Node;

    if (this._ssaoEnabled) {
      // Use GTAONode for proper screen-space ambient occlusion.
      // GTAONode reads depth and normals from the scene pass MRT and computes
      // per-pixel occlusion using the Activision GTAO algorithm.
      const scenePassDepth = scenePass.getTextureNode('depth');
      const scenePassNormal = scenePass.getTextureNode('normal');

      const aoPass = ao(scenePassDepth, scenePassNormal, this.camera);

      // Configure GTAO parameters from our SSAO settings
      aoPass.radius.value = this._ssaoRadius;
      aoPass.scale.value = this._ssaoIntensity;

      // Blend the AO factor with the scene colour.
      // three r184 changed GTAONode to write the occlusion factor to the RED
      // channel only (its render target now uses RedFormat), so we read `.r`
      // and let the resulting scalar broadcast uniformly across the scene
      // colour's RGB. (Pre-r184 the factor was replicated across channels, so
      // multiplying by the full RGBA node "worked"; in r184 that would zero
      // green/blue and red-tint the occluded regions.)
      // aoFactor is in [0, 1] where 1 = fully lit, 0 = fully occluded.
      // We mix between full brightness and the AO factor based on strength
      // to keep the effect subtle and not overpower the colormap.
      const aoFactor = aoPass.getTextureNode().r;
      const radiusFactor = Math.min(this._ssaoRadius / 0.5, 2.0);
      const strength = Math.min(this._ssaoIntensity * 0.4 * radiusFactor, 0.7);

      // aoMask = lerp(1.0, aoFactor, strength) = (1-strength) + strength * ao,
      // a scalar node applied uniformly to every scene-colour channel.
      const aoMask = mix(float(1.0), aoFactor, float(strength));

      const aoModulated = sceneColor.mul(aoMask);
      outputNode = aoModulated.add(bloomNode);
    } else {
      // Combine scene colour with bloom additive contribution
      outputNode = sceneColor.add(bloomNode);
    }

    // RenderPipeline is the r183 replacement for PostProcessing
    this.renderPipeline = new RenderPipeline(this.renderer, outputNode);
  }

  // ---------------------------------------------------------------------------
  // Public API: HDR Environment Map toggle
  // ---------------------------------------------------------------------------

  /**
   * Enables or disables the procedural HDR environment map.
   *
   * When enabled:
   *   - A gradient cubemap is generated and applied to `scene.environment`
   *     so PBR surfaces receive image-based lighting (IBL).
   *   - The same cubemap is applied to `scene.background` at very low
   *     intensity to add spatial depth.
   *   - All PBR materials in the current mesh automatically receive IBL
   *     through `envMapIntensity` (already set per-material).
   *
   * When disabled:
   *   - `scene.environment` is set to null (pure direct-light mode).
   *   - `scene.background` reverts to the solid dark background colour.
   *   - The cubemap texture is disposed to free GPU memory.
   *
   * @param enabled   Whether to activate the environment map.
   * @param config    Optional intensity overrides.
   */
  setEnvMapEnabled(enabled: boolean, config?: HDREnvConfig): void {
    this._envMapEnabled = enabled;

    if (config?.envIntensity !== undefined) this._envIntensity = config.envIntensity;
    if (config?.backgroundIntensity !== undefined)
      this._backgroundIntensity = config.backgroundIntensity;

    const themeChanged = config?.theme !== undefined && config.theme !== this._spaceTheme;
    const resChanged =
      config?.resolution !== undefined && config.resolution !== this._cubemapResolution;

    if (config?.theme !== undefined) this._spaceTheme = config.theme;
    if (config?.resolution !== undefined) this._cubemapResolution = config.resolution;

    if (!this.scene) return;

    if (enabled) {
      if (themeChanged || resChanged || (!this.envMap && !this.envMapBuild)) {
        // The map is generated in slices off the critical path; the previous
        // map (if any) stays active until the new one replaces it.
        this.startEnvMapBuild();
      }
      if (this.envMap) this.applyEnvMap(this.envMap);
    } else {
      this.envMapBuild?.abort();
      this.envMapBuild = null;
      this.scene.environment = null;
      this.scene.background = new THREE.Color(0x0d0d1a);
      this.scene.backgroundIntensity = 1.0;
      this.scene.fog = new THREE.FogExp2(0x0d0d1a, 0.002);

      if (this.envMap) {
        this.envMap.dispose();
        this.envMap = null;
      }
    }
  }

  /** Applies `map` as the scene's environment and background with the current intensities. */
  private applyEnvMap(map: THREE.CubeTexture): void {
    if (!this.scene) return;
    this.scene.environment = map;
    this.scene.environmentIntensity = this._envIntensity;
    this.scene.background = map;
    this.scene.backgroundIntensity = this._backgroundIntensity;
    this.scene.fog = null;
  }

  /** Generates the environment map for the current theme and resolution, superseding any build in flight. */
  private startEnvMapBuild(): void {
    this.envMapBuild?.abort();
    const build = new AbortController();
    this.envMapBuild = build;

    createProceduralHDRCubeMapAsync(this._spaceTheme, this._cubemapResolution, {
      signal: build.signal,
    })
      .then((texture) => {
        if (build.signal.aborted || !this.scene || !this._envMapEnabled) {
          texture.dispose();
          return;
        }
        this.envMapBuild = null;
        this.envMap?.dispose();
        this.envMap = texture;
        this.applyEnvMap(texture);
      })
      .catch((error: unknown) => {
        if (!build.signal.aborted) console.error('Environment map generation failed:', error);
      });
  }

  /**
   * Returns whether the HDR environment map is currently active.
   */
  get envMapEnabled(): boolean {
    return this._envMapEnabled;
  }

  // ---------------------------------------------------------------------------
  // Public API: SSAO toggle
  // ---------------------------------------------------------------------------

  /**
   * Enables or disables Screen-Space Ambient Occlusion (SSAO).
   *
   * SSAO enhances depth perception on 3D surfaces by darkening valleys and
   * concave regions relative to exposed ridges, giving a subtle but clear
   * sense of surface curvature even in flat-lit areas.
   *
   * The effect is intentionally subtle (intensity ~1.0, radius ~0.5) to
   * avoid overwhelming the colormap-based data representation.
   *
   * Enabling or disabling SSAO rebuilds the RenderPipeline since the
   * composition graph changes.
   *
   * @param enabled   Whether to activate SSAO.
   * @param config    Optional SSAO parameter overrides.
   */
  setSsaoEnabled(enabled: boolean, config?: SSAOConfig): void {
    this._ssaoEnabled = enabled;

    if (config?.radius !== undefined) {
      this._ssaoRadius = config.radius;
    }
    if (config?.intensity !== undefined) {
      this._ssaoIntensity = config.intensity;
    }

    // Rebuild the post-processing pipeline with/without the AO node
    this.setupPostProcessing();
  }

  /**
   * Returns whether SSAO post-processing is currently active.
   */
  get ssaoEnabled(): boolean {
    return this._ssaoEnabled;
  }

  /**
   * Renders a plot configuration.
   * Uses caching to avoid regenerating geometry on every frame.
   */
  render(config: PlotConfig): void {
    // Validate the plot type BEFORE hashing: hashPlot3DConfig only accepts
    // 3D configs (isPlot3DConfig is the single source of truth), and running
    // it on a 2D config would die with an opaque TypeError instead of this
    // descriptive error.
    if (!isPlot3DConfig(config)) {
      throw new Error(`Unsupported plot type for WebGL 3D renderer: ${config.type}`);
    }

    if (!this.scene || !this.camera || !this.renderer) {
      throw new Error('Renderer not initialized');
    }

    // A theme object's sans family redraws the axis labels (ruling 24); the
    // scene keeps its own colours.
    this.applyLabelFont(resolveTheme(config).fonts.sans);

    this.lastConfig = config;
    const startTime = performance.now();

    // Check if config has changed
    const configHash = hashPlot3DConfig(config);
    const configChanged = this.lastConfigHash !== configHash;

    if (configChanged) {
      this.lastConfigHash = configHash;

      // Remove existing mesh
      if (this.currentMesh) {
        this.scene.remove(this.currentMesh);
        this.currentMesh.geometry.dispose();
        if (Array.isArray(this.currentMesh.material)) {
          this.currentMesh.material.forEach((m) => {
            m.dispose();
          });
        } else {
          this.currentMesh.material.dispose();
        }
        this.currentMesh = null;
      }

      // Remove existing wireframe overlay
      if (this.currentWireframe) {
        this.scene.remove(this.currentWireframe);
        this.currentWireframe.geometry.dispose();
        if (Array.isArray(this.currentWireframe.material)) {
          this.currentWireframe.material.forEach((m) => {
            m.dispose();
          });
        } else {
          this.currentWireframe.material.dispose();
        }
        this.currentWireframe = null;
      }

      // Render based on plot type (exhaustive: config is narrowed to
      // Plot3DConfig by the isPlot3DConfig guard at the top of render())
      if (config.type === '3d-surface') {
        this.renderSurface(config);
      } else if (config.type === '3d-parametric') {
        this.renderParametricSurface(config);
      } else {
        this.renderParametricCurve(config);
      }

      this.metrics.renderTime = performance.now() - startTime;
    }

    // Render through the node-based pipeline (or direct if not available)
    if (this.renderPipeline) {
      this.renderPipeline.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.updateFPS();
  }

  /**
   * Renders a 3D surface plot z = f(x, y).
   *
   * Grid vertices where f throws or is non-finite are invalid, and every
   * triangle touching one is omitted, so poles and domain edges leave holes
   * instead of fake flat skirts. When `viewport.zMin` / `viewport.zMax` are
   * given, z is clamped to that range.
   *
   * Wireframe mode uses a two-object approach:
   *   1. The solid surface mesh rendered with reduced opacity so the shape
   *      remains visible.
   *   2. A separate LineSegments overlay built from WireframeGeometry, using
   *      MeshBasicMaterial (unlit, immune to bloom darkening) so the
   *      wireframe edges are always the intended bright colour.
   */
  private renderSurface(config: Plot3DSurfaceConfig): void {
    if (!this.scene) return;

    const { fn, viewport, resolution, colorMap, wireframe } = config;

    const xRes = resolution.x;
    const yRes = resolution.y;
    const vertexCount = (xRes + 1) * (yRes + 1);

    const positions = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);

    const xMin = viewport.xMin;
    const xMax = viewport.xMax;
    const yMin = viewport.yMin;
    const yMax = viewport.yMax;
    const dx = (xMax - xMin) / xRes;
    const dy = (yMax - yMin) / yRes;

    // z is clamped to the viewport's z range when one is given
    const zLo = viewport.zMin ?? -Infinity;
    const zHi = viewport.zMax ?? Infinity;

    let zMin = Infinity;
    let zMax = -Infinity;

    // First pass: compute positions, mark the vertices where z is defined
    // (no throw, finite), and find the z range of those vertices
    const valid = new Uint8Array(vertexCount);
    let idx = 0;
    for (let i = 0; i <= xRes; i++) {
      for (let j = 0; j <= yRes; j++) {
        const x = xMin + i * dx;
        const y = yMin + j * dy;

        let z = Number.NaN;
        try {
          z = fn(x, y);
        } catch {
          // undefined here: the vertex stays invalid
        }
        if (Number.isFinite(z)) {
          z = Math.min(Math.max(z, zLo), zHi);
          valid[idx] = 1;
          zMin = Math.min(zMin, z);
          zMax = Math.max(zMax, z);
        }

        // Store position (THREE.js uses y-up; our math Z maps to THREE Y)
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = z;
        positions[idx * 3 + 2] = y;
        idx++;
      }
    }

    // Invalid vertices are never indexed; park them inside the valid z range
    // so they do not stretch the bounding volume
    const parkedZ = Number.isFinite(zMin) ? (zMin + zMax) / 2 : 0;
    let allValid = true;
    for (let v = 0; v < vertexCount; v++) {
      if (valid[v] === 0) {
        positions[v * 3 + 1] = parkedZ;
        allValid = false;
      }
    }

    // Second pass: assign colors based on z range
    if (colorMap) {
      const zRange = zMax - zMin;
      for (let i = 0; i < vertexCount; i++) {
        const z = positions[i * 3 + 1] ?? 0;
        const t = zRange > 0 ? (z - zMin) / zRange : 0.5;
        const color = getColorFromMap(colorMap, t);
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
      }
    } else {
      for (let i = 0; i < vertexCount; i++) {
        colors[i * 3] = 0.4;
        colors[i * 3 + 1] = 0.6;
        colors[i * 3 + 2] = 0.9;
      }
    }

    // A fully valid grid's topology depends only on xRes/yRes, so its index
    // buffer is cached; a grid with holes gets its own index buffer.
    const gridKey = `${xRes}x${yRes}`;
    let indexAttr: THREE.BufferAttribute;
    if (!allValid) {
      indexAttr = new THREE.BufferAttribute(gridTriangleIndices(xRes, yRes, valid), 1);
    } else if (this.lastSurfaceGridKey === gridKey && this.cachedIndexBuffer) {
      indexAttr = this.cachedIndexBuffer;
    } else {
      indexAttr = new THREE.BufferAttribute(gridTriangleIndices(xRes, yRes, valid), 1);
      this.cachedIndexBuffer = indexAttr;
      this.lastSurfaceGridKey = gridKey;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(indexAttr);
    geometry.computeVertexNormals();

    if (wireframe) {
      // --- Wireframe mode ---
      // Keep a ghost surface (very low opacity) so the form reads spatially,
      // then overlay per-vertex-colored LineSegments driven by the same
      // colormap as the solid surface.
      const surfaceMaterial = new THREE.MeshStandardMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        flatShading: false,
        metalness: 0.1,
        roughness: 0.8,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0.0,
      });

      this.currentMesh = new THREE.Mesh(geometry, surfaceMaterial);
      this.currentMesh.castShadow = false;
      this.currentMesh.receiveShadow = false;
      this.scene.add(this.currentMesh);

      // Build the wireframe geometry from the surface geometry.
      // WireframeGeometry reindexes vertices so we must re-map colors onto
      // those new positions by looking up each position's z-value (stored in
      // the y-component of THREE.js's y-up coordinate system).
      const wireGeometry = new THREE.WireframeGeometry(geometry);

      // WireframeGeometry.attributes.position mirrors the source geometry's
      // layout — we can derive z (=THREE Y) per vertex and re-color.
      const wirePosAttr = wireGeometry.attributes['position'] as THREE.BufferAttribute;
      const wireVertexCount = wirePosAttr.count;
      const wireColors = new Float32Array(wireVertexCount * 3);

      if (colorMap) {
        const zRange = zMax - zMin;
        for (let i = 0; i < wireVertexCount; i++) {
          // In our scene y-up layout, the math z maps to THREE Y
          const zVal = wirePosAttr.getY(i);
          const t = zRange > 0 ? (zVal - zMin) / zRange : 0.5;
          const c = getColorFromMap(colorMap, Math.max(0, Math.min(1, t)));
          wireColors[i * 3] = c.r;
          wireColors[i * 3 + 1] = c.g;
          wireColors[i * 3 + 2] = c.b;
        }
      } else {
        // No colormap: use a soft cyan so the wireframe is still attractive
        for (let i = 0; i < wireVertexCount; i++) {
          wireColors[i * 3] = 0.53;
          wireColors[i * 3 + 1] = 0.93;
          wireColors[i * 3 + 2] = 1.0;
        }
      }

      wireGeometry.setAttribute('color', new THREE.BufferAttribute(wireColors, 3));

      const wireMaterial = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
      });

      const wireLines = new THREE.LineSegments(wireGeometry, wireMaterial);
      this.currentWireframe = wireLines;
      this.scene.add(wireLines);
    } else {
      // --- Solid surface mode ---
      if (this.currentWireframe) {
        this.scene.remove(this.currentWireframe);
        this.currentWireframe.geometry.dispose();
        if (Array.isArray(this.currentWireframe.material)) {
          this.currentWireframe.material.forEach((m) => {
            m.dispose();
          });
        } else {
          this.currentWireframe.material.dispose();
        }
        this.currentWireframe = null;
      }

      const material = new THREE.MeshStandardMaterial({
        vertexColors: !!colorMap,
        side: THREE.DoubleSide,
        flatShading: false,
        metalness: 0.2,
        roughness: 0.6,
        envMapIntensity: 1.0,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0.0,
      });

      this.currentMesh = new THREE.Mesh(geometry, material);
      this.currentMesh.castShadow = true;
      this.currentMesh.receiveShadow = true;
      this.scene.add(this.currentMesh);
    }

    this.metrics.pointCount = vertexCount;
  }

  /**
   * Renders a parametric surface. Triangles with a vertex where any
   * coordinate throws or is non-finite are omitted, leaving a hole.
   */
  private renderParametricSurface(config: Plot3DParametricSurfaceConfig): void {
    if (!this.scene) return;

    const { functions, uRange, vRange, resolution, colorMap } = config;

    const uRes = resolution.u;
    const vRes = resolution.v;
    const vertexCount = (uRes + 1) * (vRes + 1);

    const positions = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);
    const valid = new Uint8Array(vertexCount);
    let firstValid = -1;

    const du = (uRange.max - uRange.min) / uRes;
    const dv = (vRange.max - vRange.min) / vRes;

    let vIdx = 0;
    for (let i = 0; i <= uRes; i++) {
      for (let j = 0; j <= vRes; j++) {
        const u = uRange.min + i * du;
        const v = vRange.min + j * dv;

        let x = Number.NaN;
        let y = Number.NaN;
        let z = Number.NaN;
        try {
          x = functions.x(u, v);
          y = functions.y(u, v);
          z = functions.z(u, v);
        } catch {
          // undefined here: the vertex stays invalid
        }

        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          valid[vIdx] = 1;
          if (firstValid < 0) firstValid = vIdx;
          positions[vIdx * 3] = x;
          positions[vIdx * 3 + 1] = z; // THREE.js y-up
          positions[vIdx * 3 + 2] = y;

          if (colorMap) {
            const t = (u - uRange.min) / (uRange.max - uRange.min);
            const color = getColorFromMap(colorMap, t);
            colors[vIdx * 3] = color.r;
            colors[vIdx * 3 + 1] = color.g;
            colors[vIdx * 3 + 2] = color.b;
          } else {
            colors[vIdx * 3] = 0.4;
            colors[vIdx * 3 + 1] = 0.6;
            colors[vIdx * 3 + 2] = 0.9;
          }
        }
        vIdx++;
      }
    }

    // Invalid vertices are never indexed; park them on a valid vertex so they
    // do not stretch the bounding volume
    if (firstValid >= 0) {
      for (let k = 0; k < vertexCount; k++) {
        if (valid[k] === 0) {
          positions[k * 3] = positions[firstValid * 3]!;
          positions[k * 3 + 1] = positions[firstValid * 3 + 1]!;
          positions[k * 3 + 2] = positions[firstValid * 3 + 2]!;
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(gridTriangleIndices(uRes, vRes, valid), 1));
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: !!colorMap,
      side: THREE.DoubleSide,
      flatShading: false,
      metalness: 0.3,
      roughness: 0.5,
      envMapIntensity: 1.2,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0.0,
    });

    this.currentMesh = new THREE.Mesh(geometry, material);
    this.currentMesh.castShadow = true;
    this.currentMesh.receiveShadow = true;
    this.scene.add(this.currentMesh);

    this.metrics.pointCount = vertexCount;
  }

  /**
   * Renders a 3D parametric curve with optional tube geometry. A sample where
   * a coordinate throws or is non-finite splits the curve, and the separate
   * runs are never joined.
   */
  private renderParametricCurve(config: Plot3DParametricCurveConfig): void {
    if (!this.scene) return;

    const { functions, tRange, samples = 1000, style } = config;

    const runs = sampleCurve3DRuns(
      functions.x,
      functions.y,
      functions.z,
      tRange.min,
      tRange.max,
      samples,
    );
    if (runs.length === 0) return;

    this.metrics.pointCount = runs.reduce((sum, run) => sum + run.length, 0);

    if (style?.tube?.enabled) {
      const tubeRadius = style.tube.radius ?? 0.05;
      const radialSegments = style.tube.radialSegments ?? 8;

      // One tube per run (tubular segments in proportion to its samples), merged into one mesh
      const tubes = runs.map((run) => {
        const curve = new THREE.CatmullRomCurve3(run.map((p) => new THREE.Vector3(p.x, p.z, p.y)));
        return new THREE.TubeGeometry(curve, run.length - 1, tubeRadius, radialSegments, false);
      });
      const geometry = tubes.length === 1 ? tubes[0]! : mergeGeometries(tubes);
      if (tubes.length > 1) {
        for (const tube of tubes) tube.dispose();
      }

      const material = new THREE.MeshStandardMaterial({
        color: toThreeColor(style.line?.color),
        metalness: 0.1,
        roughness: 0.6,
      });

      const tube = new THREE.Mesh(geometry, material);
      this.scene.add(tube);

      this.currentMesh = tube;
    } else {
      // One wide-line segment list holds every run without joining them;
      // Line2NodeMaterial draws each segment as a screen-space quad, so the
      // width (CSS pixels) holds on every WebGPURenderer backend.
      const geometry = new LineSegmentsGeometry().setPositions(runsToSegmentPairs(runs));

      const material = new THREE.Line2NodeMaterial({
        color: toThreeColor(style?.line?.color),
        linewidth: style?.line?.width ?? CURVE_LINE_WIDTH_PX,
        worldUnits: false,
      });

      const line = new LineSegments2(geometry, material);
      this.scene.add(line);

      this.currentMesh = line;
    }
  }

  /**
   * Updates the FPS counter.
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
   * Resizes the drawing surface to a `cssWidth` x `cssHeight` CSS box at
   * `dpr`, which is capped at 2 for fill rate. three's setSize takes CSS
   * pixels and sizes the backing store itself (CSS size x pixel ratio), so
   * this method never assigns `canvas.width` / `canvas.height`, and passes
   * `updateStyle = false` so the host keeps its CSS box. RenderPipeline has
   * no setSize of its own; it reads the renderer's drawing buffer size.
   */
  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    if (this.renderer) {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.renderer.setSize(cssWidth, cssHeight, false);
    }

    if (this.camera) {
      this.camera.aspect = cssWidth / cssHeight;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Re-renders the config last passed to {@link render} and, in the same
   * task, copies the frame into `ctx` (a WebGPU canvas is readable only in
   * the task that rendered it). The unchanged config hash skips the geometry
   * rebuild, so this only draws.
   *
   * @throws Error `${backend}: nothing rendered yet` before the first render()
   */
  drawFrameInto(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (!this.lastConfig) {
      throw new Error(`${this.backend}: nothing rendered yet`);
    }
    this.render(this.lastConfig);
    ctx.drawImage(this.canvas, 0, 0, width, height);
  }

  /**
   * Disposes the renderer and frees resources.
   */
  dispose(): void {
    if (this.currentMesh) {
      this.scene?.remove(this.currentMesh);
      this.currentMesh.geometry.dispose();
      const mat = this.currentMesh.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          m.dispose();
        });
      } else {
        mat.dispose();
      }
      this.currentMesh = null;
    }

    if (this.currentWireframe) {
      this.scene?.remove(this.currentWireframe);
      this.currentWireframe.geometry.dispose();
      if (Array.isArray(this.currentWireframe.material)) {
        this.currentWireframe.material.forEach((m) => {
          m.dispose();
        });
      } else {
        this.currentWireframe.material.dispose();
      }
      this.currentWireframe = null;
    }

    // Dispose axis label sprites (canvas textures need explicit disposal)
    this.disposeAxisLabels();

    // Traverse the entire scene and dispose all remaining geometries,
    // materials, and textures (lights, grid helper, axes helper, etc.)
    if (this.scene) {
      this.scene.traverse((child) => {
        if (
          child instanceof THREE.Mesh ||
          child instanceof THREE.Line ||
          child instanceof THREE.LineSegments
        ) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => {
              m.map?.dispose();
              m.dispose();
            });
          } else {
            child.material.map?.dispose();
            child.material.dispose();
          }
        } else if (child instanceof THREE.Sprite) {
          child.material.map?.dispose();
          child.material.dispose();
        }
      });

      // Remove all children from the scene
      while (this.scene.children.length > 0) {
        this.scene.remove(this.scene.children[0]!);
      }
    }

    // Dispose procedural environment cubemap
    this.envMapBuild?.abort();
    this.envMapBuild = null;
    if (this.envMap) {
      this.envMap.dispose();
      this.envMap = null;
    }

    // Dispose node-based post-processing pipeline
    if (this.renderPipeline) {
      this.renderPipeline.dispose();
      this.renderPipeline = null;
    }

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
    this.directionalLight = null;
    this.cachedIndexBuffer = null;
    this.lastSurfaceGridKey = null;
    this.lastConfigHash = null;
    this.lastConfig = null;
  }

  [Symbol.dispose](): void {
    this.dispose();
  }

  /**
   * Bytes of vertex, index and environment-map data the scene holds. Material
   * textures and render targets are not counted. Each array counts once: the
   * start and end attributes of a wide line are two views of one interleaved
   * instance buffer.
   */
  private gpuBytes(): number {
    const arrays = new Set<{ readonly byteLength: number }>();
    this.scene?.traverse((child) => {
      if (
        child instanceof THREE.Mesh ||
        child instanceof THREE.Line ||
        child instanceof THREE.Points
      ) {
        const geometry = child.geometry;
        const index = geometry.getIndex();
        if (index) arrays.add(index.array);
        for (const name of Object.keys(geometry.attributes)) {
          arrays.add(geometry.getAttribute(name).array);
        }
      }
    });
    let bytes = this.envMap ? textureBytes(this.envMap) : 0;
    for (const array of arrays) bytes += array.byteLength;
    return bytes;
  }

  /**
   * Gets performance metrics.
   */
  getMetrics(): PerformanceMetrics {
    if (this.renderer) {
      // info.render.calls is the same API on both WebGLRenderer and
      // WebGPURenderer (inherited from the common Renderer base class)
      this.metrics.drawCalls = this.renderer.info.render.calls;
    }

    this.metrics.memoryUsage = this.gpuBytes();

    return { ...this.metrics };
  }

  /**
   * Gets the camera for external control (e.g., OrbitControls).
   */
  getCamera(): THREE.Camera | null {
    return this.camera;
  }

  /**
   * Gets the scene for adding custom objects.
   */
  getScene(): THREE.Scene | null {
    return this.scene;
  }

  /**
   * Gets the Three.js renderer instance.
   * Returns WebGPURenderer which covers both GPU and WebGL fallback paths.
   */
  getThreeRenderer(): WebGPURenderer | null {
    return this.renderer;
  }
}
