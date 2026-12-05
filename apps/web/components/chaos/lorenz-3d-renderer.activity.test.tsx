import { act, fireEvent, render, waitFor } from '@testing-library/react';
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
  // When true, the mocked renderer's init rejects, as a busy or reset GPU does.
  initFails: false,
  // The scene and camera of the latest setup, saved by the `pass` mock.
  scene: null as null | import('three/webgpu').Scene,
  camera: null as null | import('three/webgpu').PerspectiveCamera,
  // The orbit controls of the latest setup, saved by the OrbitControls mock.
  controls: null as null | {
    target: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
    listeners: Map<string, () => void>;
  },
  // The synchronous cube-map painter; its call count is the number of skyboxes painted.
  paintSky: vi.fn(() => ({ dispose() {} })),
}));

vi.mock('@nextcalc/plot-engine', () => ({ createProceduralHDRCubeMap: h.paintSky }));
vi.mock('three/examples/jsm/controls/OrbitControls.js', () => ({
  OrbitControls: class {
    enableDamping = false;
    dampingFactor = 0;
    enablePan = true;
    enableZoom = true;
    zoomSpeed = 1;
    minDistance = 0;
    maxDistance = 0;
    target = {
      x: 0,
      y: 0,
      z: 0,
      set(x: number, y: number, z: number) {
        this.x = x;
        this.y = y;
        this.z = z;
      },
    };
    // One listener per event type is enough here: the component adds one each.
    listeners = new Map<string, () => void>();
    constructor() {
      h.controls = this;
    }
    addEventListener(type: string, listener: () => void) {
      this.listeners.set(type, listener);
    }
    update() {}
    dispose() {}
  },
}));
vi.mock('three/examples/jsm/tsl/display/BloomNode.js', () => ({ bloom: () => ({}) }));
vi.mock('three/tsl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three/tsl')>()),
  pass: (scene: import('three/webgpu').Scene, camera: import('three/webgpu').PerspectiveCamera) => {
    h.scene = scene;
    h.camera = camera;
    return { getTextureNode: () => ({ add: () => ({}) }) };
  },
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
    async init() {
      if (h.initFails) throw new Error('no GPU');
    }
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
  h.paintSky.mockClear();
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

describe('Lorenz3DRenderer across a rebuild', () => {
  const stubResizeObserver = () =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
  const view = (mode: 'visible' | 'hidden', data = DATA) => (
    <Activity mode={mode}>
      <Lorenz3DRenderer data={data} />
    </Activity>
  );
  /** Waits until a renderer other than `previous` has started its animation loop. */
  const waitForNewLoop = (previous: unknown) =>
    waitFor(() => {
      expect(h.renderer).not.toBe(previous);
      expect(h.renderer?.setAnimationLoop).toHaveBeenCalled();
    });

  it('keeps the skybox on the scene a show rebuilds', async () => {
    stubResizeObserver();
    const { getByLabelText, rerender } = render(view('visible'));
    await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());
    fireEvent.click(getByLabelText('spaceShow'));
    const firstScene = h.scene;
    const firstSky = h.scene?.background;
    const first = h.renderer;

    act(() => {
      rerender(view('hidden'));
    });
    act(() => {
      rerender(view('visible'));
    });
    await waitForNewLoop(first);
    expect(h.paintSky).toHaveBeenCalledTimes(1);

    expect(getByLabelText('spaceShow')).toHaveProperty('checked', true);
    // The mocked cube map is an object with dispose; the plain background is a THREE.Color.
    expect(h.scene?.background).toHaveProperty('dispose');
    // The show's skybox effect leaves the discarded scene alone: no stray cube map lands on it.
    expect(firstScene?.background).toBe(firstSky);
  });

  it('keeps the skybox on the scene a new trajectory rebuilds', async () => {
    stubResizeObserver();
    const { getByLabelText, rerender } = render(view('visible'));
    await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());
    fireEvent.click(getByLabelText('spaceShow'));
    const first = h.renderer;
    h.camera?.position.set(10, 20, 30);
    h.controls?.target.set(1, 2, 3);

    act(() => {
      rerender(
        view(
          'visible',
          DATA.map((p) => ({ ...p, x: p.x + 1 })),
        ),
      );
    });
    await waitForNewLoop(first);
    expect(h.paintSky).toHaveBeenCalledTimes(1);

    expect(h.scene?.background).toHaveProperty('dispose');
    // A new trajectory starts from the default view, not the orbit the user left.
    expect(h.camera?.position.toArray()).toEqual([65, 45, 65]);
    expect([h.controls?.target.x, h.controls?.target.y, h.controls?.target.z]).toEqual([0, 0, 0]);
  });

  it('restores the camera view the user left when a show rebuilds the scene', async () => {
    stubResizeObserver();
    const { rerender } = render(view('visible'));
    await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());
    const first = h.camera;
    first?.position.set(10, 20, 30);
    h.controls?.target.set(1, 2, 3);

    act(() => {
      rerender(view('hidden'));
    });
    act(() => {
      rerender(view('visible'));
    });
    await waitFor(() => expect(h.camera).not.toBe(first));

    expect(h.camera?.position.toArray()).toEqual([10, 20, 30]);
    expect([h.controls?.target.x, h.controls?.target.y, h.controls?.target.z]).toEqual([1, 2, 3]);
  });

  it('clears the interacting hint when a hide cuts a drag short', async () => {
    stubResizeObserver();
    const { getByText, queryByText, rerender } = render(view('visible'));
    await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());
    const first = h.renderer;
    // OrbitControls sends 'start' on pointer down; the hide's dispose drops the listener that would send 'end'.
    act(() => {
      h.controls?.listeners.get('start')?.();
    });
    expect(getByText('hintInteracting')).toBeTruthy();

    act(() => {
      rerender(view('hidden'));
    });
    act(() => {
      rerender(view('visible'));
    });
    await waitForNewLoop(first);

    expect(queryByText('hintInteracting')).toBeNull();
    expect(getByText('hintIdle')).toBeTruthy();
  });

  it('clears an init failure when a later show starts the scene', async () => {
    stubResizeObserver();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      h.initFails = true;
      const { findByRole, queryByRole, rerender } = render(view('visible'));
      await findByRole('alert');
      h.initFails = false;

      act(() => {
        rerender(view('hidden'));
      });
      act(() => {
        rerender(view('visible'));
      });
      await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());

      expect(queryByRole('alert')).toBeNull();
    } finally {
      h.initFails = false;
      consoleError.mockRestore();
    }
  });
});
