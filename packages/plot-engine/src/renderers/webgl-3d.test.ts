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
import { describe, expect, it, vi } from 'vitest';
import type {
  Plot2DCartesianConfig,
  Plot3DCurveConfig,
  Plot3DParametricCurveConfig,
  Plot3DParametricSurfaceConfig,
  Plot3DSurfaceConfig,
} from '../types/index';
import {
  type CubemapResolution,
  createProceduralHDRCubeMap,
  createProceduralHDRCubeMapAsync,
  toHalf,
  WebGL3DRenderer,
} from './webgl-3d';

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
  renderCurve(config: Plot3DCurveConfig): void;
  renderParametricCurve(config: Plot3DParametricCurveConfig): void;
  scene: THREE.Scene | null;
  currentMesh: THREE.Mesh | THREE.Line | null;
}

function geometryHarness(): GeometryHarness {
  const renderer = new WebGL3DRenderer(document.createElement('canvas'));
  const harness = renderer as unknown as GeometryHarness;
  harness.scene = new THREE.Scene();
  return harness;
}

/** Indices of the triangles in an indexed geometry, three per triangle. */
function triangleIndices(mesh: THREE.Mesh | THREE.Line | null): number[] {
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
  /** Largest distance between the two ends of any drawn line piece. */
  function longestPiece(line: THREE.Line): number {
    const pos = line.geometry.getAttribute('position');
    const step = line instanceof THREE.LineSegments ? 2 : 1;
    let longest = 0;
    for (let k = 0; k + 1 < pos.count; k += step) {
      longest = Math.max(
        longest,
        Math.hypot(
          pos.getX(k + 1) - pos.getX(k),
          pos.getY(k + 1) - pos.getY(k),
          pos.getZ(k + 1) - pos.getZ(k),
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

  it('does not bridge the gap of a 3d-curve', () => {
    const h = geometryHarness();
    h.renderCurve({ type: '3d-curve', functions: gapFunctions, tRange: { min: -1, max: 1 } });
    // Sample spacing is 0.002 in x and z; a bridge would be about 1.4 long.
    expect(longestPiece(h.currentMesh as THREE.Line)).toBeLessThan(0.01);
  });

  it('does not bridge the gap of a 3d-parametric-curve', () => {
    const h = geometryHarness();
    h.renderParametricCurve({
      type: '3d-parametric-curve',
      functions: gapFunctions,
      tRange: { min: -1, max: 1 },
    });
    expect(longestPiece(h.currentMesh as THREE.Line)).toBeLessThan(0.01);
  });
});

describe('WebGL3DRenderer curve colours (plot-engine-26)', () => {
  const functions = { x: (t: number) => t, y: () => 0, z: (t: number) => t };
  const tRange = { min: -1, max: 1 };

  function lineColour(mesh: THREE.Mesh | THREE.Line | null): THREE.Color {
    if (!mesh) throw new Error('no mesh was built');
    return (mesh.material as THREE.LineBasicMaterial | THREE.MeshStandardMaterial).color;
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

  it('3d-curve honours style.line.color', () => {
    const h = geometryHarness();
    h.renderCurve({ type: '3d-curve', functions, tRange, style: { line: { color: '#00f' } } });
    const c = lineColour(h.currentMesh).getRGB(new THREE.Color(), THREE.SRGBColorSpace);
    expect([c.r, c.g, c.b].map((v) => Math.round(v))).toEqual([0, 0, 1]);
  });

  it('falls back to the default blue without a colour', () => {
    const h = geometryHarness();
    h.renderCurve({ type: '3d-curve', functions, tRange });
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

    await createProceduralHDRCubeMapAsync('black-hole-merger', tiny, { sliceMs: 0 });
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
