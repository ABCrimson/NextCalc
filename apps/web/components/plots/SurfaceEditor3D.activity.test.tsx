/**
 * SurfaceEditor3D under Activity: the real Plot3D disposes its renderer on hide and builds a new one on show, and
 * the editor re-applies the HDR environment and SSAO toggles its buttons still show as On. A menu left open when the
 * page is hidden is closed on show (the shared DropdownMenu wrapper's reset).
 */

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';

type Vec3 = { x: number; y: number; z: number; set: (x: number, y: number, z: number) => Vec3 };

const fakes = vi.hoisted(() => {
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
    renderers: [] as Array<{
      setEnvMapEnabled: ReturnType<typeof vi.fn>;
      setSsaoEnabled: ReturnType<typeof vi.fn>;
    }>,
  };
});

vi.mock('@nextcalc/plot-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine')>();
  class FakeRenderer {
    dispose = vi.fn();
    render = vi.fn();
    resize = vi.fn();
    setEnvMapEnabled = vi.fn();
    setSsaoEnabled = vi.fn();
    camera = { position: fakes.vec3(20, 20, 20) };
    constructor() {
      fakes.renderers.push(this);
    }
    async initialize() {}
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
    }
  },
}));

import { SurfaceEditor3D } from './SurfaceEditor3D';

afterEach(() => {
  vi.unstubAllGlobals();
  fakes.renderers.length = 0;
});

const editor = (mode: 'visible' | 'hidden') => (
  <Activity mode={mode}>
    <SurfaceEditor3D />
  </Activity>
);

describe('SurfaceEditor3D under Activity', () => {
  it('re-applies the HDR environment and SSAO to the renderer Plot3D builds on show', async () => {
    queueFrames();
    const user = userEvent.setup();
    const { container, rerender } = render(editor('visible'));
    await waitFor(() => expect(fakes.renderers).toHaveLength(1));

    const hdr = container.querySelector<HTMLButtonElement>('#hdr-env');
    const ssao = container.querySelector<HTMLButtonElement>('#ssao');
    if (!hdr || !ssao) throw new Error('the HDR and SSAO toggles are not rendered');
    await user.click(hdr);
    await user.click(ssao);
    expect(hdr).toHaveAttribute('aria-pressed', 'true');
    expect(ssao).toHaveAttribute('aria-pressed', 'true');

    act(() => {
      rerender(editor('hidden'));
    });
    act(() => {
      rerender(editor('visible'));
    });
    await waitFor(() => expect(fakes.renderers).toHaveLength(2));

    // The new renderer is announced after its async initialize(), so the calls are awaited.
    await waitFor(() => {
      expect(fakes.renderers[1]?.setEnvMapEnabled).toHaveBeenCalledWith(true, {
        theme: 'neutron-star-collision',
        resolution: 512,
      });
      expect(fakes.renderers[1]?.setSsaoEnabled).toHaveBeenCalledWith(true);
    });
  });

  it('closes an open Preset Shapes menu on hide', async () => {
    queueFrames();
    const user = userEvent.setup();
    const { rerender } = render(editor('visible'));
    await waitFor(() => expect(fakes.renderers).toHaveLength(1));

    await user.click(screen.getByRole('button', { name: /surfaceEditor\.presets\.sinc\.name/ }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    act(() => {
      rerender(editor('hidden'));
    });
    act(() => {
      rerender(editor('visible'));
    });

    expect(screen.queryByRole('menu')).toBeNull();
  });
});
