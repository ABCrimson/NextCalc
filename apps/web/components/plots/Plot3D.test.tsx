/**
 * Plot3D lifecycle tests: an unmount that lands while the async renderer
 * initialization is still pending must not leave a renderer, controls or an
 * animation loop behind, and an inline `onRendererReady` must not rebuild
 * the renderer on every parent render.
 */

import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Plot3D } from './Plot3D';

const instances: Array<{ dispose: ReturnType<typeof vi.fn>; render: ReturnType<typeof vi.fn> }> =
  [];
let releaseInit: (() => void) | null = null;

vi.mock('@nextcalc/plot-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine')>();
  class FakeRenderer {
    dispose = vi.fn();
    render = vi.fn();
    resize = vi.fn();
    constructor() {
      instances.push(this);
    }
    initialize() {
      return new Promise<void>((resolve) => {
        releaseInit = resolve;
      });
    }
    getCamera() {
      return null;
    }
    getThreeRenderer() {
      return null;
    }
  }
  return {
    ...actual,
    loadWebGL3DRenderer: vi.fn(async () => ({ WebGL3DRenderer: FakeRenderer })),
  };
});

const config = {
  type: '3d-surface',
  fn: () => 0,
  xRange: { min: -1, max: 1 },
  yRange: { min: -1, max: 1 },
  resolution: 4,
} as never;

describe('Plot3D init cancellation', () => {
  it('disposes a renderer that finishes initializing after unmount', async () => {
    const onReady = vi.fn();
    const { unmount } = render(<Plot3D config={config} onRendererReady={onReady} />);
    await waitFor(() => expect(releaseInit).not.toBeNull());

    unmount();
    releaseInit?.();

    await waitFor(() => expect(instances[0]?.dispose).toHaveBeenCalled());
    expect(onReady).not.toHaveBeenCalled();
  });

  it('does not recreate the renderer when onRendererReady changes identity', async () => {
    instances.length = 0;
    releaseInit = null;
    const { rerender } = render(<Plot3D config={config} onRendererReady={() => {}} />);
    await waitFor(() => expect(releaseInit).not.toBeNull());
    rerender(<Plot3D config={config} onRendererReady={() => {}} />);
    rerender(<Plot3D config={config} onRendererReady={() => {}} />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(instances).toHaveLength(1);
  });
});
