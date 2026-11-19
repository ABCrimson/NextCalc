/**
 * Tests for WebGL3DRenderer: render() plot-type validation and the surface
 * and curve geometry builders.
 *
 * Regression coverage: render() used to hash the config (hashPlot3DConfig)
 * BEFORE checking the plot type, so passing a 2D config died inside the hash
 * with an opaque `TypeError: Invalid value used as weak map key` (from
 * `getFunctionId(undefined)`) instead of the renderer's descriptive
 * "Unsupported plot type" error. The type guard now runs first.
 *
 * @module renderers/webgl-3d.test
 */

import * as THREE from 'three/webgpu';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { PlotThemeSpec } from '../scene/theme';
import type {
  Plot2DCartesianConfig,
  Plot3DParametricCurveConfig,
  Plot3DParametricSurfaceConfig,
  Plot3DSurfaceConfig,
} from '../types/index';
import * as painter from './cubemap-painter';
import {
  type CubemapResolution,
  createProceduralHDRCubeMap,
  createProceduralHDRCubeMapAsync,
  toHalf,
  WebGL3DRenderer,
} from './webgl-3d';

// createCubePainter is wrapped in a spy so tests can tell whether the cubemap
// was painted on the main thread (webgl-3d.ts calls it) or in the fake worker
// (which runs the unwrapped module from vi.importActual).
vi.mock('./cubemap-painter', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./cubemap-painter')>();
  return { ...actual, createCubePainter: vi.fn(actual.createCubePainter) };
});

function make2DConfig(): Plot2DCartesianConfig {
  const axis = {
    label: '',
    min: -5,
    max: 5,
    scale: 'linear',
    grid: { enabled: true, majorStep: 1, color: '#334155', opacity: 0.3 },
    ticks: { enabled: true, format: (v: number) => String(v) },
  } as const;

  return {
    type: '2d-cartesian',
    functions: [{ fn: (x: number) => x * x }],
    viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
    xAxis: axis,
    yAxis: axis,
  };
}

describe('WebGL3DRenderer.render', () => {
  it('rejects a 2D config with a descriptive error instead of an opaque TypeError', () => {
    const canvas = document.createElement('canvas');
    const renderer = new WebGL3DRenderer(canvas);

    expect(() => renderer.render(make2DConfig())).toThrow(
      /Unsupported plot type for WebGL 3D renderer: 2d-cartesian/,
    );
  });
});

// ---------------------------------------------------------------------------
// Geometry builders (plot-engine-06, plot-engine-09). The builders only need
// a scene, so the tests give the renderer a bare THREE.Scene instead of
// initialising a GPU device, then read the geometry the builder produced.
// ---------------------------------------------------------------------------

interface GeometryHarness {
  renderSurface(config: Plot3DSurfaceConfig): void;
  renderParametricSurface(config: Plot3DParametricSurfaceConfig): void;
  renderParametricCurve(config: Plot3DParametricCurveConfig): void;
  scene: THREE.Scene | null;
  currentMesh: THREE.Mesh | null;
}

function geometryHarness(): GeometryHarness {
  const renderer = new WebGL3DRenderer(document.createElement('canvas'));
  const harness = renderer as unknown as GeometryHarness;
  harness.scene = new THREE.Scene();
  return harness;
}

/** Indices of the triangles in an indexed geometry, three per triangle. */
function triangleIndices(mesh: THREE.Mesh | null): number[] {
  const index = mesh?.geometry.getIndex();
  return index ? Array.from(index.array as ArrayLike<number>) : [];
}

describe('WebGL3DRenderer surface geometry (plot-engine-06)', () => {
  it('omits every triangle touching a vertex where z is non-finite', () => {
    const h = geometryHarness();
    // 4 x 4 cells on [-1, 1]^2: the centre vertex (0, 0) is a pole of 1/(x^2 + y^2).
    h.renderSurface({
      type: '3d-surface',
      fn: (x, y) => 1 / (x * x + y * y),
      viewport: { xMin: -1, xMax: 1, yMin: -1, yMax: 1 },
      resolution: { x: 4, y: 4 },
    });

    const centre = 2 * 5 + 2; // vertex (i = 2, j = 2) in the (yRes + 1)-wide layout
    const indices = triangleIndices(h.currentMesh);
    expect(indices).not.toContain(centre);
    // 32 triangles in the grid. Each cell splits along its b-c diagonal, so
    // the centre vertex lies on 6 of the 8 triangles of its 4 cells.
    expect(indices.length / 3).toBe(26);
  });

  it('omits triangles outside the domain instead of drawing a skirt at z = 0', () => {
    const h = geometryHarness();
    h.renderSurface({
      type: '3d-surface',
      fn: (x, y) => Math.sqrt(1 - x * x - y * y),
      viewport: { xMin: -1, xMax: 1, yMin: -1, yMax: 1 },
      resolution: { x: 4, y: 4 },
    });

    const positions = h.currentMesh!.geometry.getAttribute('position');
    for (const v of triangleIndices(h.currentMesh)) {
      const x = positions.getX(v);
      const y = positions.getZ(v); // math y is THREE z
      expect(x * x + y * y).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('clamps z to viewport.zMin / zMax when they are given', () => {
    const h = geometryHarness();
    h.renderSurface({
      type: '3d-surface',
      fn: (x, y) => 1 / (x * x + y * y + 0.01),
      viewport: { xMin: -1, xMax: 1, yMin: -1, yMax: 1, zMin: 0, zMax: 5 },
      resolution: { x: 4, y: 4 },
    });

    const positions = h.currentMesh!.geometry.getAttribute('position');
    let maxZ = -Infinity;
    for (let v = 0; v < positions.count; v++) maxZ = Math.max(maxZ, positions.getY(v));
    expect(maxZ).toBe(5);
  });

  it('omits parametric-surface triangles with an undefined or throwing vertex', () => {
    const h = geometryHarness();
    // u in [-1, 1] at 2 cells: the u = -1 column is undefined, so its cells are dropped.
    h.renderParametricSurface({
      type: '3d-parametric',
      functions: {
        x: (u) => u,
        y: (_u, v) => v,
        z: (u) => {
          if (u < -0.5) throw new Error('domain');
          return u;
        },
      },
      uRange: { min: -1, max: 1 },
      vRange: { min: -1, max: 1 },
      resolution: { u: 2, v: 2 },
    });

    const indices = triangleIndices(h.currentMesh);
    // Vertices 0..2 are the u = -1 column.
    expect(indices.some((v) => v <= 2)).toBe(false);
    expect(indices.length / 3).toBe(4);
  });
});

describe('WebGL3DRenderer curve gaps (plot-engine-09)', () => {
  /** Largest distance between the two ends of any drawn wide-line segment. */
  function longestPiece(line: THREE.Mesh): number {
    const start = line.geometry.getAttribute('instanceStart');
    const end = line.geometry.getAttribute('instanceEnd');
    let longest = 0;
    for (let k = 0; k < start.count; k++) {
      longest = Math.max(
        longest,
        Math.hypot(
          end.getX(k) - start.getX(k),
          end.getY(k) - start.getY(k),
          end.getZ(k) - start.getZ(k),
        ),
      );
    }
    return longest;
  }

  const gapFunctions = {
    x: (t: number) => t,
    y: () => 0,
    // Undefined on (-0.5, 0.5): the curve has two separate pieces.
    z: (t: number) => (Math.abs(t) < 0.5 ? Number.NaN : t),
  };

  it('does not bridge the gap of a tube 3d-parametric-curve', () => {
    const h = geometryHarness();
    h.renderParametricCurve({
      type: '3d-parametric-curve',
      functions: gapFunctions,
      tRange: { min: -1, max: 1 },
      style: { tube: { enabled: true, radius: 0.05 } },
    });
    // Every tube vertex lies within the radius of a defined sample (|x| >= 0.5);
    // a tube bridging the gap would put vertices near x = 0.
    const pos = h.currentMesh!.geometry.getAttribute('position');
    let innermost = Infinity;
    for (let v = 0; v < pos.count; v++) innermost = Math.min(innermost, Math.abs(pos.getX(v)));
    expect(innermost).toBeGreaterThan(0.4);
  });

  it('does not bridge the gap of a 3d-parametric-curve', () => {
    const h = geometryHarness();
    h.renderParametricCurve({
      type: '3d-parametric-curve',
      functions: gapFunctions,
      tRange: { min: -1, max: 1 },
    });
    expect(longestPiece(h.currentMesh!)).toBeLessThan(0.01);
  });
});

describe('WebGL3DRenderer curve width (plot-engine-18)', () => {
  const functions = { x: (t: number) => t, y: () => 0, z: (t: number) => t };
  const tRange = { min: -1, max: 1 };

  it('draws a line curve with Line2NodeMaterial at the style width in pixels', () => {
    const h = geometryHarness();
    h.renderParametricCurve({
      type: '3d-parametric-curve',
      functions,
      tRange,
      style: { line: { width: 5, color: '#ff0000' } },
    });
    const material = h.currentMesh!.material;
    expect(material).toBeInstanceOf(THREE.Line2NodeMaterial);
    const line = material as THREE.Line2NodeMaterial;
    expect(line.linewidth).toBe(5);
    expect(line.worldUnits).toBe(false);
  });

  it('counts the wide-line instance buffer once in the memory metric', () => {
    const renderer = new WebGL3DRenderer(document.createElement('canvas'));
    const h = renderer as unknown as GeometryHarness;
    h.scene = new THREE.Scene();
    h.renderParametricCurve({ type: '3d-parametric-curve', functions, tRange });
    const geometry = h.currentMesh!.geometry;
    // instanceStart and instanceEnd are two views of one interleaved buffer
    // of six floats (start and end xyz) per segment.
    const segments = geometry.getAttribute('instanceStart').count;
    const template =
      geometry.getIndex()!.array.byteLength +
      geometry.getAttribute('position').array.byteLength +
      geometry.getAttribute('uv').array.byteLength;
    expect(segments).toBeGreaterThan(0);
    expect(renderer.getMetrics().memoryUsage).toBe(template + segments * 6 * 4);
  });

  it('defaults the line width to 2 pixels', () => {
    const h = geometryHarness();
    h.renderParametricCurve({ type: '3d-parametric-curve', functions, tRange });
    expect((h.currentMesh!.material as THREE.Line2NodeMaterial).linewidth).toBe(2);
  });
});

describe('WebGL3DRenderer curve colours (plot-engine-26)', () => {
  const functions = { x: (t: number) => t, y: () => 0, z: (t: number) => t };
  const tRange = { min: -1, max: 1 };

  function lineColour(mesh: THREE.Mesh | null): THREE.Color {
    if (!mesh) throw new Error('no mesh was built');
    return (mesh.material as THREE.Line2NodeMaterial | THREE.MeshStandardMaterial).color;
  }

  it.each([
    ['#f00', [1, 0, 0]],
    ['#ff0000', [1, 0, 0]],
    ['#ff000080', [1, 0, 0]],
    ['rgb(255, 0, 0)', [1, 0, 0]],
    ['red', [1, 0, 0]],
  ])('line curve resolves %s through the shared colour parser', (css, rgb) => {
    const h = geometryHarness();
    h.renderParametricCurve({
      type: '3d-parametric-curve',
      functions,
      tRange,
      style: { line: { color: css } },
    });
    const c = lineColour(h.currentMesh).getRGB(new THREE.Color(), THREE.SRGBColorSpace);
    expect([c.r, c.g, c.b].map((v) => Math.round(v))).toEqual(rgb);
  });

  it('tube curve resolves a short hex colour', () => {
    const h = geometryHarness();
    h.renderParametricCurve({
      type: '3d-parametric-curve',
      functions,
      tRange,
      style: { line: { color: '#0f0' }, tube: { enabled: true } },
    });
    const c = lineColour(h.currentMesh).getRGB(new THREE.Color(), THREE.SRGBColorSpace);
    expect([c.r, c.g, c.b].map((v) => Math.round(v))).toEqual([0, 1, 0]);
  });

  it('line curve honours a short hex style.line.color', () => {
    const h = geometryHarness();
    h.renderParametricCurve({
      type: '3d-parametric-curve',
      functions,
      tRange,
      style: { line: { color: '#00f' } },
    });
    const c = lineColour(h.currentMesh).getRGB(new THREE.Color(), THREE.SRGBColorSpace);
    expect([c.r, c.g, c.b].map((v) => Math.round(v))).toEqual([0, 0, 1]);
  });

  it('falls back to the default blue without a colour', () => {
    const h = geometryHarness();
    h.renderParametricCurve({ type: '3d-parametric-curve', functions, tRange });
    expect(lineColour(h.currentMesh).getHex(THREE.SRGBColorSpace)).toBe(0x2563eb);
  });
});

// ---------------------------------------------------------------------------
// Procedural environment cubemap (plot-engine-24). A 4096 face is 100M texels,
// so the tests use tiny faces; the generators only need the face size.
// ---------------------------------------------------------------------------

describe('procedural HDR environment cubemap (plot-engine-24)', () => {
  const tiny = 32 as unknown as CubemapResolution;

  function faceData(texture: THREE.CubeTexture, face: number): Uint16Array {
    const image = (texture.images as THREE.DataTexture[])[face]!;
    return image.image.data as Uint16Array;
  }

  it('stores linear half-float radiance, not 8-bit display colour', () => {
    const texture = createProceduralHDRCubeMap('neutron-star-collision', tiny);

    expect(texture.type).toBe(THREE.HalfFloatType);
    expect(texture.colorSpace).toBe(THREE.LinearSRGBColorSpace);
    expect(texture.images).toHaveLength(6);
    let maxValue = 0;
    for (let face = 0; face < 6; face++) {
      const data = faceData(texture, face);
      expect(data).toBeInstanceOf(Uint16Array);
      expect(data.length).toBe(32 * 32 * 4);
      for (let i = 0; i < data.length; i += 4) {
        maxValue = Math.max(maxValue, THREE.DataUtils.fromHalfFloat(data[i]!));
        // Alpha is exactly 1.
        expect(THREE.DataUtils.fromHalfFloat(data[i + 3]!)).toBe(1);
      }
    }
    // The merger flash is brighter than 1.0: the old 8-bit store clamped it away.
    expect(maxValue).toBeGreaterThan(1);
  });

  it('decodes sRGB painter values to linear radiance and keeps HDR above 1', () => {
    for (const v of [0.01, 0.04, 0.2, 0.5, 0.9, 1]) {
      const old = new THREE.Color().setRGB(v, v, v, THREE.SRGBColorSpace).r;
      expect(Math.abs(THREE.DataUtils.fromHalfFloat(toHalf(v)) - old)).toBeLessThan(1 / 255);
    }
    // 0.2 decodes to about 0.033, not 0.2.
    expect(THREE.DataUtils.fromHalfFloat(toHalf(0.2))).toBeCloseTo(0.0331, 3);
    expect(THREE.DataUtils.fromHalfFloat(toHalf(4))).toBeGreaterThan(1);
    expect(THREE.DataUtils.fromHalfFloat(toHalf(-1))).toBe(0);
  });

  it('async generation matches the synchronous result texel for texel', async () => {
    const sync = createProceduralHDRCubeMap('great-attractor', tiny);
    const async = await createProceduralHDRCubeMapAsync('great-attractor', tiny);

    for (let face = 0; face < 6; face++) {
      expect(Array.from(faceData(async, face))).toEqual(Array.from(faceData(sync, face)));
    }
  });

  it('yields to the event loop while generating', async () => {
    const order: string[] = [];
    setTimeout(() => order.push('timer'), 0);

    // A 2-texel face: with sliceMs 0 the generator hops once per row of each of the six
    // faces (12 timer hops), so the ordering assertion does not wait on 192 hops of the
    // platform's timer granularity. The cast is the same one `tiny` uses: the type admits
    // only the production face sizes.
    const twoTexels = 2 as unknown as CubemapResolution;
    await createProceduralHDRCubeMapAsync('black-hole-merger', twoTexels, { sliceMs: 0 });
    order.push('done');

    expect(order).toEqual(['timer', 'done']);
  });

  it('stops painting once the signal aborts', async () => {
    const controller = new AbortController();
    const build = createProceduralHDRCubeMapAsync('dipole-repeller', tiny, {
      signal: controller.signal,
      sliceMs: 0,
    });
    controller.abort(new Error('superseded'));

    await expect(build).rejects.toThrow('superseded');
  });
});

describe('WebGL3DRenderer.setEnvMapEnabled (plot-engine-24)', () => {
  const tiny = 32 as unknown as CubemapResolution;

  function envHarness() {
    const renderer = new WebGL3DRenderer(document.createElement('canvas'));
    const harness = renderer as unknown as { scene: THREE.Scene | null };
    harness.scene = new THREE.Scene();
    return { renderer, scene: harness.scene };
  }

  it('returns before the map exists and installs it once generated', async () => {
    const { renderer, scene } = envHarness();

    renderer.setEnvMapEnabled(true, { theme: 'shapley-attractor', resolution: tiny });
    expect(scene.environment).toBeNull();

    await vi.waitFor(() => expect(scene.environment).not.toBeNull());
    expect(scene.background).toBe(scene.environment);
    expect(scene.fog).toBeNull();
  });

  it('discards a map that finishes after the toggle was switched off', async () => {
    const { renderer, scene } = envHarness();

    renderer.setEnvMapEnabled(true, { resolution: tiny });
    renderer.setEnvMapEnabled(false);
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(scene.environment).toBeNull();
    expect(scene.background).toBeInstanceOf(THREE.Color);
  });

  it('keeps only the latest request when theme changes mid-build', async () => {
    const { renderer, scene } = envHarness();

    renderer.setEnvMapEnabled(true, { theme: 'dipole-repeller', resolution: tiny });
    renderer.setEnvMapEnabled(true, { theme: 'great-attractor' });

    await vi.waitFor(() => expect(scene.environment).not.toBeNull());
    const expected = createProceduralHDRCubeMap('great-attractor', tiny);
    const installed = scene.environment as THREE.CubeTexture;
    const first = (installed.images as THREE.DataTexture[])[0]!.image.data as Uint16Array;
    const want = (expected.images as THREE.DataTexture[])[0]!.image.data as Uint16Array;
    expect(Array.from(first)).toEqual(Array.from(want));
  });
});

describe('WebGL3DRenderer memory metric (plot-engine-44)', () => {
  it('sums scene geometry and the environment map bytes', async () => {
    const renderer = new WebGL3DRenderer(document.createElement('canvas'));
    const harness = renderer as unknown as GeometryHarness;
    harness.scene = new THREE.Scene();
    expect(renderer.getMetrics().memoryUsage).toBe(0);

    harness.renderSurface({
      type: '3d-surface',
      fn: (x: number, y: number) => x + y,
      viewport: { xMin: -1, xMax: 1, yMin: -1, yMax: 1 },
      resolution: { x: 4, y: 4 },
    } as unknown as Plot3DSurfaceConfig);
    const geometry = harness.currentMesh!.geometry;
    let expected = 0;
    for (const name of Object.keys(geometry.attributes)) {
      expected += geometry.getAttribute(name).array.byteLength;
    }
    expected += geometry.getIndex()!.array.byteLength;
    expect(expected).toBeGreaterThan(0);
    expect(renderer.getMetrics().memoryUsage).toBe(expected);

    renderer.setEnvMapEnabled(true, { resolution: 32 as unknown as CubemapResolution });
    await vi.waitFor(() => expect(harness.scene!.environment).not.toBeNull());
    // Six RGBA half-float faces of 32 x 32 texels.
    expect(renderer.getMetrics().memoryUsage).toBe(expected + 6 * 32 * 32 * 4 * 2);
  });
});

// ---------------------------------------------------------------------------
// Cubemap generation in a module worker (plot-engine-24). happy-dom has no
// Worker, so FakeWorker stands in: it speaks the real protocol, painting with
// the unwrapped cubemap-painter module and delivering one message per task.
// ---------------------------------------------------------------------------

class FakeWorker extends EventTarget {
  /** 'paint' answers like cubemap.worker.ts; 'error' fails as an unbuildable worker does. */
  static mode: 'paint' | 'error' = 'paint';
  static instances: FakeWorker[] = [];
  /** Pauses delivery after this many messages, so a test can act mid-build however loaded the machine is. */
  static holdAfter: number | undefined = undefined;

  readonly url: URL | string;
  readonly options: WorkerOptions | undefined;
  delivered = 0;
  terminated = false;
  readonly terminate = vi.fn(() => {
    this.terminated = true;
  });

  constructor(url: URL | string, options?: WorkerOptions) {
    super();
    this.url = url;
    this.options = options;
    FakeWorker.instances.push(this);
  }

  postMessage(request: painter.CubemapWorkerRequest): void {
    void this.answer(request);
  }

  private async answer(request: painter.CubemapWorkerRequest): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (this.terminated) return;
    if (FakeWorker.mode === 'error') {
      this.dispatchEvent(new Event('error'));
      return;
    }
    const actual = await vi.importActual<typeof painter>('./cubemap-painter');
    const messages: painter.CubemapWorkerResponse[] = [];
    actual.paintCubemapFaces(request, (message) => messages.push(message));
    for (const data of messages) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      while (
        FakeWorker.holdAfter !== undefined &&
        this.delivered >= FakeWorker.holdAfter &&
        !this.terminated
      ) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      if (this.terminated) return;
      this.delivered++;
      this.dispatchEvent(new MessageEvent('message', { data }));
    }
  }
}

describe('createProceduralHDRCubeMapAsync in a worker (plot-engine-24)', () => {
  const tiny = 32 as unknown as CubemapResolution;
  const mainThreadPainter = vi.mocked(painter.createCubePainter);

  function faceData(texture: THREE.CubeTexture, face: number): number[] {
    const image = (texture.images as THREE.DataTexture[])[face]!;
    return Array.from(image.image.data as Uint16Array);
  }

  beforeEach(() => {
    FakeWorker.mode = 'paint';
    FakeWorker.instances = [];
    FakeWorker.holdAfter = undefined;
    vi.stubGlobal('Worker', FakeWorker);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('paints in the module worker and matches the synchronous result texel for texel', async () => {
    const sync = createProceduralHDRCubeMap('great-attractor', tiny);
    mainThreadPainter.mockClear();

    const async = await createProceduralHDRCubeMapAsync('great-attractor', tiny);

    expect(mainThreadPainter).not.toHaveBeenCalled();
    expect(FakeWorker.instances).toHaveLength(1);
    const worker = FakeWorker.instances[0]!;
    // Vite's worker transform rewrites the emitted .js specifier to the .ts source.
    expect(String(worker.url)).toMatch(/\/cubemap\.worker\.(js|ts)(\?|$)/);
    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.terminate).toHaveBeenCalled();
    for (let face = 0; face < 6; face++) {
      expect(faceData(async, face)).toEqual(faceData(sync, face));
    }
  });

  it('terminates the worker and rejects with the reason when aborted mid-build', async () => {
    const controller = new AbortController();
    FakeWorker.holdAfter = 1;
    const build = createProceduralHDRCubeMapAsync('dipole-repeller', tiny, {
      signal: controller.signal,
    });
    const settled = build.catch((error: unknown) => error);

    await vi.waitFor(() => expect(FakeWorker.instances[0]?.delivered).toBeGreaterThan(0));
    const reason = new Error('superseded');
    controller.abort(reason);

    expect(await settled).toBe(reason);
    expect(FakeWorker.instances[0]!.terminate).toHaveBeenCalled();
  });

  it('falls back to the main-thread loop with identical data when the worker errors', async () => {
    FakeWorker.mode = 'error';
    const sync = createProceduralHDRCubeMap('shapley-attractor', tiny);
    mainThreadPainter.mockClear();

    const async = await createProceduralHDRCubeMapAsync('shapley-attractor', tiny);

    expect(FakeWorker.instances[0]!.terminate).toHaveBeenCalled();
    expect(mainThreadPainter).toHaveBeenCalledTimes(1);
    for (let face = 0; face < 6; face++) {
      expect(faceData(async, face)).toEqual(faceData(sync, face));
    }
  });
});

// ---------------------------------------------------------------------------
// resize() and drawFrameInto() (plot-engine-25, plot-engine-05). A stub stands
// in for the WebGPURenderer, which needs a GPU device.
// ---------------------------------------------------------------------------

interface FrameHarness {
  renderer: { setPixelRatio: Mock; setSize: Mock; render: Mock } | null;
  scene: THREE.Scene | null;
  camera: THREE.PerspectiveCamera | null;
  currentMesh: THREE.Mesh | null;
}

function frameHarness(canvas = document.createElement('canvas')) {
  const renderer = new WebGL3DRenderer(canvas);
  const harness = renderer as unknown as FrameHarness;
  const three = { setPixelRatio: vi.fn(), setSize: vi.fn(), render: vi.fn() };
  harness.renderer = three;
  harness.scene = new THREE.Scene();
  harness.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 2000);
  return { renderer, harness, three, canvas };
}

describe('WebGL3DRenderer.resize (plot-engine-25)', () => {
  it('sets the pixel ratio, then sizes in CSS pixels without touching the canvas', () => {
    const { renderer, harness, three, canvas } = frameHarness();
    canvas.width = 123;
    canvas.height = 45;

    renderer.resize(400, 300, 2);

    expect(three.setPixelRatio).toHaveBeenCalledWith(2);
    expect(three.setSize).toHaveBeenCalledWith(400, 300, false);
    expect(three.setPixelRatio.mock.invocationCallOrder[0]!).toBeLessThan(
      three.setSize.mock.invocationCallOrder[0]!,
    );
    expect(canvas.width).toBe(123);
    expect(canvas.height).toBe(45);
    expect(harness.camera!.aspect).toBeCloseTo(400 / 300, 12);
  });

  it('caps the pixel ratio at 2', () => {
    const { renderer, three } = frameHarness();
    renderer.resize(400, 300, 3);
    expect(three.setPixelRatio).toHaveBeenCalledWith(2);
  });
});

describe('WebGL3DRenderer.drawFrameInto (plot-engine-05)', () => {
  const config: Plot3DSurfaceConfig = {
    type: '3d-surface',
    fn: (x, y) => x * y,
    viewport: { xMin: -1, xMax: 1, yMin: -1, yMax: 1 },
    resolution: { x: 4, y: 4 },
  };

  /** A 2D context double; drawFrameInto only calls drawImage on it. */
  function contextDouble() {
    const drawImage = vi.fn();
    return { ctx: { drawImage } as unknown as CanvasRenderingContext2D, drawImage };
  }

  it('throws before any render and draws nothing', () => {
    const { renderer } = frameHarness();
    const { ctx, drawImage } = contextDouble();

    expect(() => renderer.drawFrameInto(ctx, 800, 600)).toThrow('webgl2: nothing rendered yet');
    expect(drawImage).not.toHaveBeenCalled();
  });

  it('redraws the last config without rebuilding it, then copies the canvas', () => {
    const { renderer, harness, three, canvas } = frameHarness();
    const { ctx, drawImage } = contextDouble();
    renderer.render(config);
    const mesh = harness.currentMesh;
    expect(three.render).toHaveBeenCalledTimes(1);

    renderer.drawFrameInto(ctx, 800, 600);

    expect(three.render).toHaveBeenCalledTimes(2);
    expect(harness.currentMesh).toBe(mesh);
    expect(drawImage).toHaveBeenCalledWith(canvas, 0, 0, 800, 600);
    expect(three.render.mock.invocationCallOrder[1]!).toBeLessThan(
      drawImage.mock.invocationCallOrder[0]!,
    );
  });
});

// ---------------------------------------------------------------------------
// Axis label font (ruling 24). initialize() needs a GPU device, so the tests
// give the renderer a bare scene, camera and a stub three renderer, build the
// labels as initialize() does, and record the font of every 2D context.
// ---------------------------------------------------------------------------

describe('WebGL3DRenderer axis label font (ruling 24)', () => {
  interface LabelHarness {
    scene: THREE.Scene | null;
    camera: THREE.PerspectiveCamera | null;
    renderer: { render: (scene: THREE.Scene, camera: THREE.Camera) => void } | null;
    axisLabelGroup: THREE.Group | null;
    buildAxisLabels(): void;
  }

  const functions = { x: (t: number) => t, y: () => 0, z: (t: number) => t };
  const tRange = { min: -1, max: 1 };
  const PLEX: PlotThemeSpec = {
    scheme: 'dark',
    paper: 'rgb(0, 0, 0)',
    grid: 'rgb(0, 0, 0)',
    gridMajor: 'rgb(0, 0, 0)',
    axisInk: 'rgb(0, 0, 0)',
    labelInk: 'rgb(0, 0, 0)',
    series: [],
    fonts: { sans: '"IBM Plex Sans", sans-serif', mono: '"IBM Plex Mono", monospace' },
  };

  /** Stubs every 2D context and returns the fonts they are given, in order. */
  function recordFonts(): string[] {
    const fonts: string[] = [];
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (_target, key) => (key === 'measureText' ? () => ({ width: 40 }) : () => undefined),
      set: (_target, key, value) => {
        if (key === 'font') fonts.push(value as string);
        return true;
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      (() => ctx) as unknown as HTMLCanvasElement['getContext'],
    );
    return fonts;
  }

  function labelHarness(): { renderer: WebGL3DRenderer; h: LabelHarness } {
    const renderer = new WebGL3DRenderer(document.createElement('canvas'));
    const h = renderer as unknown as LabelHarness;
    h.scene = new THREE.Scene();
    h.camera = new THREE.PerspectiveCamera();
    h.renderer = { render: vi.fn() };
    h.buildAxisLabels();
    return { renderer, h };
  }

  function labelTextures(h: LabelHarness): THREE.Texture[] {
    return (h.axisLabelGroup?.children ?? []).flatMap((child) =>
      child instanceof THREE.Sprite && child.material.map ? [child.material.map] : [],
    );
  }

  function labelGroups(h: LabelHarness): THREE.Object3D[] {
    return (h.scene?.children ?? []).filter(
      (child) =>
        child instanceof THREE.Group && child.children.some((s) => s instanceof THREE.Sprite),
    );
  }

  it('draws the labels in bold 48px sans-serif without a theme', () => {
    const fonts = recordFonts();
    const { h } = labelHarness();
    expect(labelTextures(h)).toHaveLength(3);
    expect(new Set(fonts)).toEqual(new Set(['bold 48px sans-serif']));
  });

  it('redraws the labels in the sans family of a theme object and disposes the old ones', () => {
    const fonts = recordFonts();
    const { renderer, h } = labelHarness();
    const old = labelTextures(h);
    const disposed = old.map((texture) => vi.spyOn(texture, 'dispose'));
    fonts.length = 0;

    renderer.render({ type: '3d-parametric-curve', functions, tRange, theme: PLEX });

    for (const spy of disposed) expect(spy).toHaveBeenCalledOnce();
    const fresh = labelTextures(h);
    expect(fresh).toHaveLength(3);
    expect(fresh.some((texture) => old.includes(texture))).toBe(false);
    expect(new Set(fonts)).toEqual(new Set(['bold 48px "IBM Plex Sans", sans-serif']));
    expect(labelGroups(h)).toHaveLength(1);
  });

  it('keeps the labels while the family is unchanged', () => {
    const fonts = recordFonts();
    const { renderer, h } = labelHarness();
    const before = labelTextures(h);
    fonts.length = 0;

    renderer.render({ type: '3d-parametric-curve', functions, tRange });
    renderer.render({ type: '3d-parametric-curve', functions, tRange, theme: 'light' });

    expect(labelTextures(h)).toEqual(before);
    expect(fonts).toEqual([]);
  });
});
