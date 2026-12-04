import { act, render, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';

const fakes = vi.hoisted(() => ({
  renderers: [] as Array<{ dispose: ReturnType<typeof vi.fn> }>,
  controls: [] as Array<{ dispose: ReturnType<typeof vi.fn> }>,
}));

vi.mock('@nextcalc/plot-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine')>();
  class FakeRenderer {
    dispose = vi.fn();
    render = vi.fn();
    resize = vi.fn();
    constructor() {
      fakes.renderers.push(this);
    }
    async initialize() {}
    getCamera() {
      return {};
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
    constructor() {
      fakes.controls.push(this);
    }
  },
}));

import { Plot3D } from './Plot3D';

afterEach(() => {
  vi.unstubAllGlobals();
});

const config = {
  type: '3d-surface',
  fn: () => 0,
  xRange: { min: -1, max: 1 },
  yRange: { min: -1, max: 1 },
  resolution: 4,
} as never;

describe('Plot3D under Activity (E9 A2 row 24)', () => {
  it('releases what it started when hidden under Activity', async () => {
    const frames = queueFrames();
    const view = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Plot3D config={config} enableControls />
      </Activity>
    );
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
});
