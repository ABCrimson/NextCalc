/**
 * PDE3DRenderer tests.
 *
 * Slice planes: every texel must be drawn at the world position of the grid
 * node whose value colours it, under the same index → world mapping the
 * isosurface and point cloud use (world = (i, j, k)). The check walks texel
 * centres through the texture's uv transform and the plane's world matrix.
 *
 * Colour: colormap triples are sRGB, so slice textures are tagged sRGB, vertex
 * and material colours are decoded from sRGB, and no tone mapping shifts them
 * away from the legend. Unmount disposes every geometry, material and texture.
 */

import { render } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getColor } from '@/lib/solvers/colormaps';
import { buildPointCloud, createSliceMesh, gridToWorld, PDE3DRenderer } from './PDE3DRenderer';

const fakeRenderers: Array<{ toneMapping: THREE.ToneMapping; dispose: ReturnType<typeof vi.fn> }> =
  [];

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeWebGLRenderer {
    domElement = document.createElement('canvas');
    toneMapping: THREE.ToneMapping = actual.NoToneMapping;
    toneMappingExposure = 1;
    outputColorSpace = actual.SRGBColorSpace;
    dispose = vi.fn();
    setPixelRatio = vi.fn();
    setSize = vi.fn();
    render = vi.fn();
    constructor() {
      fakeRenderers.push(this);
    }
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', () => ({
  OrbitControls: class {
    target = { set: vi.fn() };
    update = vi.fn();
    dispose = vi.fn();
  },
}));

/** A field whose value encodes its own (i, j, k), so any mix-up shows. */
function codedField(N: number): Float32Array {
  const field = new Float32Array(N * N * N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      for (let k = 0; k < N; k++) {
        field[i * N * N + j * N + k] = i * 100 + j * 10 + k;
      }
    }
  }
  return field;
}

function rgbaAt(texture: THREE.DataTexture, a: number, b: number): number[] {
  const { data, width } = texture.image as { data: Uint8Array; width: number };
  const p = (b * width + a) * 4;
  return [data[p]!, data[p + 1]!, data[p + 2]!];
}

describe('PDE3DRenderer slice planes', () => {
  const N = 5;
  const field = codedField(N);
  const range = { min: 0, max: 444 };

  it.each(['xy', 'xz', 'yz'] as const)('%s slice texels sit on their grid nodes', (plane) => {
    const group = new THREE.Group();
    createSliceMesh(group, field, N, range, 'viridis', plane, 2);
    const mesh = group.children[0] as THREE.Mesh<
      THREE.PlaneGeometry,
      THREE.MeshBasicMaterial & { map: THREE.DataTexture }
    >;
    mesh.updateMatrixWorld(true);
    const texture = mesh.material.map;
    texture.updateMatrix();
    const uvToTexture = texture.matrix;
    const textureToUv = uvToTexture.clone().invert();
    const { width: planeW, height: planeH } = mesh.geometry.parameters;

    for (let a = 0; a < N; a++) {
      for (let b = 0; b < N; b++) {
        // Texel centre in texture space → mesh uv → local plane point → world.
        const uv = new THREE.Vector2((a + 0.5) / N, (b + 0.5) / N).applyMatrix3(textureToUv);
        const local = new THREE.Vector3((uv.x - 0.5) * planeW, (uv.y - 0.5) * planeH, 0);
        const world = local.applyMatrix4(mesh.matrixWorld);

        const [i, j, k] = [world.x, world.y, world.z].map((c) => Math.round(c)) as [
          number,
          number,
          number,
        ];
        // Exactly on a node, not half a cell off.
        expect(world.distanceTo(new THREE.Vector3(...gridToWorld(i, j, k)))).toBeLessThan(1e-9);

        const value = field[i * N * N + j * N + k]!;
        const [r, g, bl] = getColor((value - range.min) / (range.max - range.min), 'viridis');
        expect(rgbaAt(texture, a, b)).toEqual([
          Math.round(r * 255),
          Math.round(g * 255),
          Math.round(bl * 255),
        ]);
      }
    }
  });

  it('tags slice textures as sRGB', () => {
    const group = new THREE.Group();
    createSliceMesh(group, field, N, range, 'viridis', 'xy', 0);
    const mesh = group.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    expect(mesh.material.map?.colorSpace).toBe(THREE.SRGBColorSpace);
  });

  it('decodes point-cloud colours from sRGB into the linear working space', () => {
    const group = new THREE.Group();
    buildPointCloud(group, field, N, range, 'viridis');
    const points = group.children[0] as THREE.Points;
    const position = points.geometry.getAttribute('position');
    const color = points.geometry.getAttribute('color');
    const [i, j, k] = [position.getX(0), position.getY(0), position.getZ(0)];
    const value = field[i * N * N + j * N + k]!;
    const [r, g, b] = getColor((value - range.min) / (range.max - range.min), 'viridis');
    const expected = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
    expect(color.getX(0)).toBeCloseTo(expected.r, 6);
    expect(color.getY(0)).toBeCloseTo(expected.g, 6);
    expect(color.getZ(0)).toBeCloseTo(expected.b, 6);
  });
});

describe('PDE3DRenderer lifecycle', () => {
  beforeEach(() => {
    fakeRenderers.length = 0;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders data colours without tone mapping', () => {
    render(
      <PDE3DRenderer
        scalarField={codedField(4)}
        gridSize={4}
        renderMode="slices"
        isovalue={0.5}
        slicePositions={[0.5, 0.5, 0.5]}
        colormap="viridis"
      />,
    );
    expect(fakeRenderers[0]?.toneMapping).toBe(THREE.NoToneMapping);
  });

  it('disposes slice geometries, materials and textures on unmount', () => {
    const geometryDispose = vi.spyOn(THREE.PlaneGeometry.prototype, 'dispose');
    const materialDispose = vi.spyOn(THREE.MeshBasicMaterial.prototype, 'dispose');
    const textureDispose = vi.spyOn(THREE.DataTexture.prototype, 'dispose');

    const { unmount } = render(
      <PDE3DRenderer
        scalarField={codedField(4)}
        gridSize={4}
        renderMode="slices"
        isovalue={0.5}
        slicePositions={[0.5, 0.5, 0.5]}
        colormap="viridis"
      />,
    );
    expect(geometryDispose).not.toHaveBeenCalled();

    unmount();

    expect(geometryDispose).toHaveBeenCalledTimes(3);
    expect(materialDispose).toHaveBeenCalledTimes(3);
    expect(textureDispose).toHaveBeenCalledTimes(3);
    expect(fakeRenderers[0]?.dispose).toHaveBeenCalled();
  });
});
