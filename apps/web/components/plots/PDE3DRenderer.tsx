'use client';

/**
 * PDE3DRenderer
 *
 * Three.js-based 3D renderer for PDE scalar fields. Supports three
 * render modes:
 *
 * 1. Isosurface  - Marching Cubes mesh with MeshPhysicalMaterial
 * 2. Slice Planes - Three orthogonal planes with DataTexture colormaps
 * 3. Point Cloud  - Per-point colored points with size attenuation
 *
 * All three modes share one index → world mapping (`gridToWorld`), so the field
 * occupies [0, N-1]^3 and the modes line up through the same data. Colormap
 * triples are sRGB and are tagged or decoded as such; tone mapping is off so
 * rendered colours match the legend.
 *
 * Uses standard WebGLRenderer for maximum browser compatibility.
 *
 * @module components/plots/PDE3DRenderer
 */

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { type ColormapName, getColor } from '@/lib/solvers/colormaps';
import { marchingCubes } from '@/lib/solvers/marching-cubes';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RenderMode = 'isosurface' | 'slices' | 'pointcloud';

export interface PDE3DRendererProps {
  /** Flat scalar field of size gridSize^3 */
  scalarField: Float32Array;
  /** Number of grid points per dimension */
  gridSize: number;
  /** Visualization mode */
  renderMode: RenderMode;
  /** Isovalue for Marching Cubes (used only in isosurface mode) */
  isovalue: number;
  /** Slice positions [x, y, z] normalized to [0, 1] (used only in slices mode) */
  slicePositions: [number, number, number];
  /** Colormap name */
  colormap: ColormapName;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Compute the min and max values in the scalar field */
function fieldRange(field: Float32Array): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < field.length; i++) {
    const v = field[i]!;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === max) {
    min -= 0.5;
    max += 0.5;
  }
  return { min, max };
}

/** Flat index into NxNxN grid */
function idx(i: number, j: number, k: number, N: number): number {
  return i * N * N + j * N + k;
}

/**
 * World position of grid node (i, j, k). Marching Cubes emits vertices in grid
 * index units, so the isosurface, the point cloud and the slice planes all
 * place node (i, j, k) at world (i, j, k).
 */
export function gridToWorld(i: number, j: number, k: number): [number, number, number] {
  return [i, j, k];
}

/** sRGB colormap triple → THREE.Color in the linear working colour space. */
function colormapColor(t: number, colormap: ColormapName): THREE.Color {
  const [r, g, b] = getColor(t, colormap);
  return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
}

/** Disposes every geometry, material and material texture at or below `root`. */
function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (
      !(
        object instanceof THREE.Mesh ||
        object instanceof THREE.Points ||
        object instanceof THREE.LineSegments
      )
    ) {
      return;
    }
    object.geometry.dispose();
    const materials: THREE.Material[] = Array.isArray(object.material)
      ? object.material
      : [object.material];
    for (const material of materials) {
      if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
      material.dispose();
    }
  });
}

/** Removes and disposes every child of `group`. */
function clearGroup(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    disposeObject3D(child);
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PDE3DRenderer({
  scalarField,
  gridSize,
  renderMode,
  isovalue,
  slicePositions,
  colormap,
}: PDE3DRendererProps) {
  const t = useTranslations('plots.pde');
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const animFrameRef = useRef<number>(0);
  const meshGroupRef = useRef<THREE.Group | null>(null);
  // Kept across an Activity hide (refs survive), so a show restores the user's orbit.
  const poseRef = useRef<{
    gridSize: number;
    position: THREE.Vector3;
    target: [number, number, number];
  } | null>(null);

  // -------------------------------------------------------------------
  // Scene initialization (runs on mount, on every Activity show and when gridSize changes)
  // -------------------------------------------------------------------
  const initScene = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    // Data colours must match the legend, so no tone mapping.
    renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0f);
    sceneRef.current = scene;

    // Camera — the field spans [0, N-1] on each axis
    const center = (gridSize - 1) / 2;
    const aspect = container.clientWidth / container.clientHeight;
    const camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 1000);
    camera.position.set(gridSize * 1.2, gridSize * 1.0, gridSize * 1.2);
    camera.lookAt(center, center, center);
    cameraRef.current = camera;

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(center, center, center);
    controls.minDistance = gridSize * 0.3;
    controls.maxDistance = gridSize * 4;
    // A show after a hide rebuilds the scene: restore the orbit the hide cleanup saved (same grid only).
    const pose = poseRef.current;
    if (pose && pose.gridSize === gridSize) {
      camera.position.copy(pose.position);
      controls.target.set(...pose.target);
    }
    controls.update();
    controlsRef.current = controls;

    // Lights
    const ambient = new THREE.AmbientLight(0x404060, 0.6);
    scene.add(ambient);

    const warmLight = new THREE.DirectionalLight(0xffe0c0, 1.0);
    warmLight.position.set(gridSize * 2, gridSize * 3, gridSize * 2);
    scene.add(warmLight);

    const coolLight = new THREE.DirectionalLight(0xc0e0ff, 0.6);
    coolLight.position.set(-gridSize, gridSize * 2, -gridSize);
    scene.add(coolLight);

    // Grid + axes helpers
    const gridHelper = new THREE.GridHelper(gridSize - 1, 8, 0x333355, 0x222244);
    gridHelper.position.set(center, 0, center);
    scene.add(gridHelper);

    const axesHelper = new THREE.AxesHelper(gridSize * 0.4);
    scene.add(axesHelper);

    // Mesh group (will be rebuilt on data changes)
    const group = new THREE.Group();
    scene.add(group);
    meshGroupRef.current = group;

    // Render loop
    const animate = () => {
      animFrameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // Resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          renderer.setSize(width, height);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        }
      }
    });
    resizeObserver.observe(container);

    // Cleanup reference for later
    return () => {
      poseRef.current = {
        gridSize,
        position: camera.position.clone(),
        target: [controls.target.x, controls.target.y, controls.target.z],
      };
      resizeObserver.disconnect();
      cancelAnimationFrame(animFrameRef.current);
      controls.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [gridSize]);

  // -------------------------------------------------------------------
  // Initialize the scene on mount and on every Activity show; cleanup runs on hide, on unmount and before a gridSize rebuild
  // -------------------------------------------------------------------
  useEffect(() => {
    const cleanup = initScene();
    return () => {
      cleanup?.();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      meshGroupRef.current = null;
    };
  }, [initScene]);

  // -------------------------------------------------------------------
  // Rebuild mesh when data / mode / parameters change
  // -------------------------------------------------------------------
  useEffect(() => {
    const group = meshGroupRef.current;
    if (!group) return;

    clearGroup(group);

    if (scalarField.length === 0) return;

    const N = gridSize;
    const range = fieldRange(scalarField);

    if (renderMode === 'isosurface') {
      buildIsosurface(group, scalarField, N, isovalue, range, colormap);
    } else if (renderMode === 'slices') {
      buildSlicePlanes(group, scalarField, N, slicePositions, range, colormap);
    } else {
      buildPointCloud(group, scalarField, N, range, colormap);
    }
  }, [scalarField, gridSize, renderMode, isovalue, slicePositions, colormap]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={t('scene3dAriaLabel')}
      className="size-full min-h-[400px] rounded-lg overflow-hidden"
      style={{ touchAction: 'none' }}
    />
  );
}

// ---------------------------------------------------------------------------
// Isosurface builder
// ---------------------------------------------------------------------------

function buildIsosurface(
  group: THREE.Group,
  field: Float32Array,
  N: number,
  isovalue: number,
  range: { min: number; max: number },
  colormap: ColormapName,
): void {
  // Map the user's 0-1 isovalue to the actual field range
  const mappedIso = range.min + isovalue * (range.max - range.min);
  const result = marchingCubes(field, N, mappedIso);

  if (result.vertexCount === 0) return;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(result.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(result.normals, 3));

  // Tint the surface with the colormap sample at the normalized isovalue so
  // the material tracks both the isovalue and the selected colormap.
  const material = new THREE.MeshPhysicalMaterial({
    color: colormapColor(isovalue, colormap),
    transmission: 0.3,
    ior: 1.5,
    iridescence: 0.3,
    iridescenceIOR: 1.3,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    metalness: 0.1,
    roughness: 0.15,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });

  const mesh = new THREE.Mesh(geometry, material);
  group.add(mesh);
}

// ---------------------------------------------------------------------------
// Slice planes builder
// ---------------------------------------------------------------------------

function buildSlicePlanes(
  group: THREE.Group,
  field: Float32Array,
  N: number,
  positions: [number, number, number],
  range: { min: number; max: number },
  colormap: ColormapName,
): void {
  const [sx, sy, sz] = positions;

  // XY slice (constant Z)
  const kSlice = Math.max(0, Math.min(N - 1, Math.round(sz * (N - 1))));
  createSliceMesh(group, field, N, range, colormap, 'xy', kSlice);

  // XZ slice (constant Y)
  const jSlice = Math.max(0, Math.min(N - 1, Math.round(sy * (N - 1))));
  createSliceMesh(group, field, N, range, colormap, 'xz', jSlice);

  // YZ slice (constant X)
  const iSlice = Math.max(0, Math.min(N - 1, Math.round(sx * (N - 1))));
  createSliceMesh(group, field, N, range, colormap, 'yz', iSlice);
}

/**
 * Builds one slice plane. Texel (a, b) of the N×N texture has its centre at uv
 * ((a + 0.5) / N, (b + 0.5) / N); the texture's offset/repeat map the plane's
 * [0, 1] uv span onto texel centres 0 … N-1, and the plane is N-1 wide, so each
 * texel centre lands exactly on its grid node. The plane's local +x/+y axes
 * (texture u/v) are rotated onto these world axes:
 *  - xy: u → x, v → y
 *  - xz: u → x, v → z (rotation.x = +π/2)
 *  - yz: u → z, v → y (rotation.y = −π/2)
 */
export function createSliceMesh(
  group: THREE.Group,
  field: Float32Array,
  N: number,
  range: { min: number; max: number },
  colormap: ColormapName,
  plane: 'xy' | 'xz' | 'yz',
  sliceIdx: number,
): void {
  // Grid node (i, j, k) shown by texel (a, b) — the axis table above.
  const node = (a: number, b: number): [number, number, number] =>
    plane === 'xy' ? [a, b, sliceIdx] : plane === 'xz' ? [a, sliceIdx, b] : [sliceIdx, b, a];

  const data = new Uint8Array(N * N * 4);
  for (let a = 0; a < N; a++) {
    for (let b = 0; b < N; b++) {
      const value = field[idx(...node(a, b), N)]!;
      const t = range.max !== range.min ? (value - range.min) / (range.max - range.min) : 0.5;
      const [r, g, bl] = getColor(t, colormap);
      const pixelIdx = (b * N + a) * 4;
      data[pixelIdx] = Math.round(r * 255);
      data[pixelIdx + 1] = Math.round(g * 255);
      data[pixelIdx + 2] = Math.round(bl * 255);
      data[pixelIdx + 3] = 200; // Slightly transparent
    }
  }

  const texture = new THREE.DataTexture(data, N, N);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.repeat.set((N - 1) / N, (N - 1) / N);
  texture.offset.set(0.5 / N, 0.5 / N);
  texture.needsUpdate = true;

  const extent = N - 1;
  const geometry = new THREE.PlaneGeometry(extent, extent);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...gridToWorld(...node(extent / 2, extent / 2)));
  if (plane === 'xz') {
    mesh.rotation.x = Math.PI / 2;
  } else if (plane === 'yz') {
    mesh.rotation.y = -Math.PI / 2;
  }

  group.add(mesh);
}

// ---------------------------------------------------------------------------
// Point cloud builder
// ---------------------------------------------------------------------------

export function buildPointCloud(
  group: THREE.Group,
  field: Float32Array,
  N: number,
  range: { min: number; max: number },
  colormap: ColormapName,
): void {
  // For performance, subsample large grids
  const step = N > 64 ? 2 : 1;
  const positions: number[] = [];
  const colors: number[] = [];

  for (let i = 0; i < N; i += step) {
    for (let j = 0; j < N; j += step) {
      for (let k = 0; k < N; k += step) {
        const value = field[idx(i, j, k, N)]!;
        const t = range.max !== range.min ? (value - range.min) / (range.max - range.min) : 0.5;

        // Skip very low values for visual clarity
        if (t < 0.05) continue;

        positions.push(...gridToWorld(i, j, k));
        const { r, g, b } = colormapColor(t, colormap);
        colors.push(r, g, b);
      }
    }
  }

  if (positions.length === 0) return;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: step > 1 ? 1.5 : 0.8,
    vertexColors: true,
    transparent: true,
    opacity: 0.7,
    sizeAttenuation: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  group.add(points);
}
