/**
 * Plot3D lifecycle tests: an unmount that lands while the async renderer
 * initialization is still pending must not leave a renderer, controls or an
 * animation loop behind, and an inline `onRendererReady` must not rebuild
 * the renderer on every parent render. Resizes hand the renderer CSS pixels
 * plus the device pixel ratio and leave the backing store to it.
 */

import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Plot3D } from './Plot3D';

const instances: Array<{
  dispose: ReturnType<typeof vi.fn>;
  render: ReturnType<typeof vi.fn>;
  resize: ReturnType<typeof vi.fn>;
}> = [];
let releaseInit: (() => void) | null = null;

// A function call, unlike an inline `releaseInit = null`, does not narrow
// `releaseInit` to null for the rest of the test body.
function resetFakeRenderers() {
  instances.length = 0;
  releaseInit = null;
}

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

describe('Plot3D resize', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passes CSS size and dpr to renderer.resize and never writes the backing store', async () => {
    resetFakeRenderers();
    vi.stubGlobal('devicePixelRatio', 2);
    const { container } = render(<Plot3D config={config} width={400} height={300} />);
    await waitFor(() => expect(releaseInit).not.toBeNull());
    const canvas = container.querySelector('canvas');
    if (!canvas) throw new Error('canvas not rendered');
    // The default backing store; three sets it, the component must not.
    const backing = { width: canvas.width, height: canvas.height };
    releaseInit?.();

    await waitFor(() => expect(instances[0]?.resize).toHaveBeenCalled());
    expect(instances[0]?.resize).toHaveBeenCalledTimes(1);
    expect(instances[0]?.resize).toHaveBeenCalledWith(400, 300, 2);
    expect({ width: canvas.width, height: canvas.height }).toEqual(backing);
    expect(canvas.style.width).toBe('400px');
    expect(canvas.style.height).toBe('300px');
  });
});

describe('Plot3D localized text', () => {
  it('names the canvas and the loading state through message keys', async () => {
    resetFakeRenderers();
    render(<Plot3D config={config} />);
    await waitFor(() => expect(releaseInit).not.toBeNull());
    expect(screen.getByRole('img', { name: 'ariaLabel' })).toBeInTheDocument();
    expect(screen.getByText('loading')).toBeInTheDocument();
    expect(screen.queryByText('Loading 3D renderer...')).toBeNull();
  });
});
