import { act, render, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';

type Vec3 = { x: number; y: number; z: number; set: (x: number, y: number, z: number) => Vec3 };

const fakes = vi.hoisted(() => {
  // A three.js Vector3 stand-in: OrbitControls and the camera hold these, and Plot3D reads and sets them.
  const vec3 = (x = 0, y = 0, z = 0): Vec3 => {
    const v: Vec3 = {
      x,
      y,
      z,
      set(nx, ny, nz) {
        v.x = nx;
        v.y = ny;
        v.z = nz;
        return v;
      },
    };
    return v;
  };
  return {
    vec3,
    renderers: [] as Array<{ dispose: ReturnType<typeof vi.fn>; resize: ReturnType<typeof vi.fn> }>,
    // When set, initialize() waits on it: a renderer built on show is still starting.
    hold: null as Promise<void> | null,
    controls: [] as Array<{
      dispose: ReturnType<typeof vi.fn>;
      object: { position: Vec3 };
      target: Vec3;
    }>,
  };
});

vi.mock('@nextcalc/plot-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine')>();
  class FakeRenderer {
    dispose = vi.fn();
    render = vi.fn();
    resize = vi.fn();
    // WebGL3DRenderer.initialize() places a new camera at (20, 20, 20).
    camera = { position: fakes.vec3(20, 20, 20) };
    constructor() {
      fakes.renderers.push(this);
    }
    initialize() {
      return fakes.hold ?? Promise.resolve();
    }
    getCamera() {
      return this.camera;
    }
    getThreeRenderer() {
      return { domElement: document.createElement('canvas') };
    }
  }
  return {
    ...actual,
    loadWebGL3DRenderer: vi.fn(async () => ({ WebGL3DRenderer: FakeRenderer })),
  };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', () => ({
  OrbitControls: class {
    update = vi.fn();
    dispose = vi.fn();
    object: { position: Vec3 };
    target = fakes.vec3();
    constructor(camera: { position: Vec3 }) {
      this.object = camera;
      fakes.controls.push(this);
    }
  },
}));

import { Plot3D } from './Plot3D';

afterEach(() => {
  vi.unstubAllGlobals();
  fakes.renderers.length = 0;
  fakes.controls.length = 0;
  fakes.hold = null;
});

/** Stubs ResizeObserver and returns a function that delivers a container size to the last one observing. */
function stubResizeObserver(): (width: number, height: number) => void {
  let deliver: ResizeObserverCallback | null = null;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        deliver = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  return (width, height) => {
    // Plot3D reads only contentRect from each entry.
    deliver?.([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver);
  };
}

const config = {
  type: '3d-surface',
  fn: () => 0,
  xRange: { min: -1, max: 1 },
  yRange: { min: -1, max: 1 },
  resolution: 4,
} as never;

const view = (
  mode: 'visible' | 'hidden',
  onRendererReady: (renderer: unknown) => void = () => {},
) => (
  <Activity mode={mode}>
    <Plot3D config={config} enableControls onRendererReady={onRendererReady} />
  </Activity>
);

describe('Plot3D under Activity (E9 A2 row 24)', () => {
  it('releases what it started when hidden under Activity', async () => {
    const frames = queueFrames();
    const { rerender } = render(view('visible'));
    await waitFor(() => expect(frames.queued('animate')).toBe(1));
    expect(fakes.controls).toHaveLength(1);

    act(() => {
      rerender(view('hidden'));
    });

    expect(frames.queued('animate')).toBe(0);
    expect(fakes.controls[0]?.dispose).toHaveBeenCalledTimes(1);
    expect(fakes.renderers[0]?.dispose).toHaveBeenCalledTimes(1);
  });

  it('restores the orbited camera pose on the renderer it builds on show', async () => {
    queueFrames();
    const { rerender } = render(view('visible'));
    await waitFor(() => expect(fakes.controls).toHaveLength(1));
    fakes.controls[0]?.object.position.set(3, 4, 5);
    fakes.controls[0]?.target.set(1, 0, 0);

    act(() => {
      rerender(view('hidden'));
    });
    act(() => {
      rerender(view('visible'));
    });
    await waitFor(() => expect(fakes.controls).toHaveLength(2));

    expect(fakes.controls[1]?.object.position).toMatchObject({ x: 3, y: 4, z: 5 });
    expect(fakes.controls[1]?.target).toMatchObject({ x: 1, y: 0, z: 0 });
  });

  it('sizes the renderer it builds on show to the container size reported while it was starting', async () => {
    queueFrames();
    const fireRO = stubResizeObserver();
    const { rerender } = render(view('visible'));
    await waitFor(() => expect(fakes.controls).toHaveLength(1));
    act(() => {
      fireRO(800, 600);
    });

    act(() => {
      rerender(view('hidden'));
    });
    let resolve = () => {};
    fakes.hold = new Promise<void>((done) => {
      resolve = done;
    });
    act(() => {
      rerender(view('visible'));
    });
    // The window was resized while the page was hidden: the observer reports the new size
    // on show, before the new renderer has finished starting.
    act(() => {
      fireRO(1024, 768);
    });
    await act(async () => {
      resolve();
    });
    await waitFor(() => expect(fakes.controls).toHaveLength(2));

    expect(fakes.renderers[1]?.resize).toHaveBeenCalledWith(1024, 768, expect.any(Number));
  });

  it('hands its parent null when a hide disposes the renderer, then the renderer built on show', async () => {
    queueFrames();
    const onRendererReady = vi.fn();
    const { rerender } = render(view('visible', onRendererReady));
    await waitFor(() => expect(onRendererReady).toHaveBeenCalledWith(fakes.renderers[0]));

    act(() => {
      rerender(view('hidden', onRendererReady));
    });
    expect(onRendererReady).toHaveBeenLastCalledWith(null);

    act(() => {
      rerender(view('visible', onRendererReady));
    });
    await waitFor(() => expect(onRendererReady).toHaveBeenLastCalledWith(fakes.renderers[1]));
  });
});
