import { act, render, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  renderer: null as null | {
    setSize: ReturnType<typeof vi.fn>;
    setAnimationLoop: ReturnType<typeof vi.fn>;
    compute: ReturnType<typeof vi.fn>;
    computeAsync: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  },
  render: vi.fn(),
}));

vi.mock('@nextcalc/plot-engine', () => ({ createProceduralHDRCubeMap: () => ({ dispose() {} }) }));
vi.mock('three/examples/jsm/controls/OrbitControls.js', () => ({
  OrbitControls: class {
    enableDamping = false;
    dampingFactor = 0;
    enablePan = true;
    enableZoom = true;
    zoomSpeed = 1;
    minDistance = 0;
    maxDistance = 0;
    target = { set() {}, x: 0, y: 0, z: 0 };
    addEventListener() {}
    update() {}
    dispose() {}
  },
}));
vi.mock('three/examples/jsm/tsl/display/BloomNode.js', () => ({ bloom: () => ({}) }));
vi.mock('three/tsl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three/tsl')>()),
  pass: () => ({ getTextureNode: () => ({ add: () => ({}) }) }),
}));
vi.mock('three/webgpu', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three/webgpu')>();
  class WebGPURenderer {
    domElement = document.createElement('canvas');
    backend: object = {};
    setSize = vi.fn();
    setPixelRatio = vi.fn();
    toneMapping = 0;
    toneMappingExposure = 1;
    setAnimationLoop = vi.fn(async () => {});
    compute = vi.fn();
    computeAsync = vi.fn(async () => {});
    dispose = vi.fn();
    constructor() {
      h.renderer = this;
    }
    async init() {}
  }
  class RenderPipeline {
    render = h.render;
    dispose() {}
  }
  return { ...actual, WebGPURenderer, RenderPipeline };
});

import { Lorenz3DRenderer } from './lorenz-3d-renderer';

const DATA = Array.from({ length: 40 }, (_, i) => ({ x: i - 20, y: 2 * i, z: 30 - i }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Lorenz3DRenderer under Activity (E9 A2 row 19)', () => {
  it('releases what it started when hidden under Activity', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    const controlsDispose = vi.spyOn(OrbitControls.prototype, 'dispose');
    const view = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Lorenz3DRenderer data={DATA} />
      </Activity>
    );
    const { rerender } = render(view('visible'));
    await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());
    expect(h.renderer?.dispose).not.toHaveBeenCalled();
    expect(controlsDispose).not.toHaveBeenCalled();

    act(() => {
      rerender(view('hidden'));
    });

    expect(h.renderer?.setAnimationLoop).toHaveBeenLastCalledWith(null);
    expect(controlsDispose).toHaveBeenCalledTimes(1);
    expect(h.renderer?.dispose).toHaveBeenCalledTimes(1);
  });
});
