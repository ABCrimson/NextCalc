import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';

const fakes = vi.hoisted(() => ({
  renderers: [] as Array<{ dispose: ReturnType<typeof vi.fn>; render: ReturnType<typeof vi.fn> }>,
  controls: [] as Array<{ dispose: ReturnType<typeof vi.fn>; target: import('three').Vector3 }>,
}));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeWebGLRenderer {
    domElement = document.createElement('canvas');
    toneMapping = actual.NoToneMapping;
    toneMappingExposure = 1;
    outputColorSpace = actual.SRGBColorSpace;
    dispose = vi.fn();
    setPixelRatio = vi.fn();
    setSize = vi.fn();
    render = vi.fn();
    constructor() {
      fakes.renderers.push(this);
    }
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', async () => {
  const { Vector3 } = await vi.importActual<typeof import('three')>('three');
  return {
    OrbitControls: class {
      target = new Vector3();
      update = vi.fn();
      dispose = vi.fn();
      constructor() {
        fakes.controls.push(this);
      }
    },
  };
});

import { PDE3DRenderer } from './PDE3DRenderer';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PDE3DRenderer under Activity (E9 A2 row 22)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const view = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PDE3DRenderer
          scalarField={new Float32Array(4 * 4 * 4)}
          gridSize={4}
          renderMode="slices"
          isovalue={0.5}
          slicePositions={[0.5, 0.5, 0.5]}
          colormap="viridis"
        />
      </Activity>
    );
    const { rerender } = render(view('visible'));
    expect(frames.queued('animate')).toBe(1);
    expect(fakes.renderers).toHaveLength(1);
    expect(fakes.controls).toHaveLength(1);

    act(() => {
      rerender(view('hidden'));
    });

    expect(frames.queued('animate')).toBe(0);
    expect(fakes.controls[0]?.dispose).toHaveBeenCalledTimes(1);
    expect(fakes.renderers[0]?.dispose).toHaveBeenCalledTimes(1);
  });

  it('restores the orbited camera when Activity shows it again', () => {
    queueFrames();
    const start = fakes.renderers.length;
    const ctrlStart = fakes.controls.length;
    const view = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PDE3DRenderer
          scalarField={new Float32Array(4 * 4 * 4)}
          gridSize={4}
          renderMode="slices"
          isovalue={0.5}
          slicePositions={[0.5, 0.5, 0.5]}
          colormap="viridis"
        />
      </Activity>
    );
    const { rerender } = render(view('visible'));
    // animate() renders once synchronously; its second argument is the scene's camera.
    // The user orbits the camera and pans the controls' target.
    const camera: THREE.PerspectiveCamera = fakes.renderers[start]?.render.mock.calls[0]?.[1];
    camera.position.set(1, 2, 3);
    fakes.controls[ctrlStart]?.target.set(4, 5, 6);

    act(() => {
      rerender(view('hidden'));
    });
    act(() => {
      rerender(view('visible'));
    });

    // The show builds a new renderer, camera and controls; they start where the user left
    // the old ones.
    const shown: THREE.PerspectiveCamera = fakes.renderers[start + 1]?.render.mock.calls[0]?.[1];
    expect(shown).not.toBe(camera);
    expect(shown.position.toArray()).toEqual([1, 2, 3]);
    expect(fakes.controls[ctrlStart + 1]?.target.toArray()).toEqual([4, 5, 6]);
  });
});
