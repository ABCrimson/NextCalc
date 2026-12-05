import type { Plot2DCartesianConfig } from '@nextcalc/plot-engine';
import { createAndInitBest2DRenderer } from '@nextcalc/plot-engine/renderers';
import type { IRenderer } from '@nextcalc/plot-engine/types';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { Activity, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames, trackListeners } from '@/test/activity-kit';
import { Plot2D } from './Plot2D';

function fakeRenderer(canvas: HTMLCanvasElement): IRenderer {
  return {
    backend: 'canvas2d',
    canvas,
    initialize: vi.fn(async () => {}),
    render: vi.fn(),
    resize: vi.fn(),
    drawFrameInto: vi.fn(),
    dispose: vi.fn(),
    getMetrics: vi.fn(() => ({
      initTime: 0,
      renderTime: 0,
      frameTime: 0,
      fps: 60,
      memoryUsage: 0,
      pointCount: 0,
      drawCalls: 0,
    })),
    [Symbol.dispose]: vi.fn(),
  };
}

// As Plot2D.viewport.test.tsx does: the best 2D renderer resolves to a fake that draws nothing.
vi.mock('@nextcalc/plot-engine/renderers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine/renderers')>();
  return {
    ...actual,
    createAndInitBest2DRenderer: vi.fn(async (canvas: HTMLCanvasElement) => fakeRenderer(canvas)),
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The renderer the `n`th (0-based) call of the mocked createAndInitBest2DRenderer resolved to. */
async function builtRenderer(n: number): Promise<IRenderer> {
  const result = vi.mocked(createAndInitBest2DRenderer).mock.results[n];
  if (result?.type !== 'return')
    throw new Error(`createAndInitBest2DRenderer call ${n} did not return`);
  return result.value;
}

const axis = {
  label: 'x',
  min: -10,
  max: 10,
  scale: 'linear' as const,
  grid: { enabled: true, majorStep: 2, color: '#000', opacity: 0.5 },
  ticks: { enabled: true, format: (v: number) => String(v) },
};
const config: Plot2DCartesianConfig = {
  type: '2d-cartesian',
  functions: [{ fn: (x: number) => x }],
  viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
  xAxis: axis,
  yAxis: axis,
};

/**
 * The MediaQueryList objects Plot2D asked for to follow the device pixel ratio
 * (Plot2D.tsx, the effect with the `(resolution:` matchMedia listener).
 */
function resolutionQueries(): MediaQueryList[] {
  const media = vi.mocked(window.matchMedia).mock;
  return media.calls.flatMap(([query], i) =>
    query.startsWith('(resolution:') && media.results[i]?.type === 'return'
      ? [media.results[i].value]
      : [],
  );
}

describe('Plot2D under Activity (E9 A2 row 23)', () => {
  it('releases what it started when hidden under Activity', async () => {
    const windowListeners = trackListeners(window);
    const canvasListeners = trackListeners(HTMLCanvasElement.prototype);
    const plot = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Plot2D config={config} width={800} height={600} enableAnnotations />
      </Activity>
    );
    const { rerender } = render(plot('visible'));
    // The annotation click listener exists only once the renderer is ready (Plot2D.tsx, the effect that adds handleCanvasAnnotationClick).
    await waitFor(() => expect(canvasListeners.count('click')).toBe(1));
    expect(windowListeners.count('keydown')).toBe(1);
    expect(resolutionQueries().length).toBeGreaterThan(0);

    act(() => {
      rerender(plot('hidden'));
    });

    expect(canvasListeners.count('click')).toBe(0);
    expect(windowListeners.count('keydown')).toBe(0);
    expect(resolutionQueries().at(-1)?.removeEventListener).toHaveBeenCalledWith(
      'change',
      expect.any(Function),
    );
  });

  it('sizes and draws the renderer it builds on a return, without the Initializing overlay', async () => {
    const frames = queueFrames();
    const create = vi.mocked(createAndInitBest2DRenderer);
    const plot = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Plot2D config={config} width={800} height={600} />
      </Activity>
    );
    const { rerender, queryByText } = render(plot('visible'));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const first = await builtRenderer(0);
    await waitFor(() => expect(first.resize).toHaveBeenCalledWith(800, 600, expect.any(Number)));
    act(() => frames.step());
    expect(first.render).toHaveBeenCalled();

    // The renderer built on show initializes over more than one frame, as WebGPU does.
    let resolveInit = () => {};
    const initialized = new Promise<void>((resolve) => {
      resolveInit = resolve;
    });
    create.mockImplementationOnce(async (canvas) => {
      await initialized;
      return fakeRenderer(canvas);
    });

    // The overlay's text is the key, as test/setup.ts's next-intl mock echoes it.
    const initializing = () => queryByText('plot2d.initializing');
    act(() => {
      rerender(plot('hidden'));
    });
    expect(first.dispose).toHaveBeenCalled();
    expect(initializing()).toBeNull();
    act(() => {
      rerender(plot('visible'));
    });
    expect(create).toHaveBeenCalledTimes(2);
    expect(initializing()).toBeNull();
    act(() => frames.step());
    expect(initializing()).toBeNull();
    await act(async () => {
      resolveInit();
    });
    expect(initializing()).toBeNull();
    act(() => frames.step());

    const second = await builtRenderer(1);
    expect(second.resize).toHaveBeenCalledWith(800, 600, expect.any(Number));
    expect(second.render).toHaveBeenCalled();
    expect(initializing()).toBeNull();
  });

  it('tells the parent the renderer is gone on a hide, then hands it the one built on show', async () => {
    const create = vi.mocked(createAndInitBest2DRenderer);
    const onRendererReady = vi.fn<(renderer: IRenderer | null) => void>();
    const plot = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Plot2D config={config} width={800} height={600} onRendererReady={onRendererReady} />
      </Activity>
    );
    const { rerender } = render(plot('visible'));
    await waitFor(() => expect(onRendererReady).toHaveBeenCalledTimes(1));
    const first = await builtRenderer(0);
    expect(onRendererReady).toHaveBeenLastCalledWith(first);

    // The renderer built on show initializes over more than one frame, as WebGPU does.
    let resolveInit = () => {};
    const initialized = new Promise<void>((resolve) => {
      resolveInit = resolve;
    });
    create.mockImplementationOnce(async (canvas) => {
      await initialized;
      return fakeRenderer(canvas);
    });

    act(() => {
      rerender(plot('hidden'));
    });
    expect(first.dispose).toHaveBeenCalled();
    // The export controls see no renderer while the disposed one is gone.
    expect(onRendererReady).toHaveBeenLastCalledWith(null);
    act(() => {
      rerender(plot('visible'));
    });
    expect(onRendererReady).toHaveBeenLastCalledWith(null);
    await act(async () => {
      resolveInit();
    });

    const second = await builtRenderer(1);
    expect(second).not.toBe(first);
    expect(onRendererReady).toHaveBeenLastCalledWith(second);
  });

  it('binds the annotation click to the fallback canvas a renderer built on show draws into', async () => {
    const create = vi.mocked(createAndInitBest2DRenderer);
    const canvasListeners = trackListeners(HTMLCanvasElement.prototype);
    const plot = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Plot2D config={config} width={800} height={600} enableAnnotations />
      </Activity>
    );
    const { rerender, container } = render(plot('visible'));
    await waitFor(() => expect(canvasListeners.count('click')).toBe(1));

    // On show a backend spends the element, and the renderer draws into the fallback clone Plot2D inserts.
    create.mockImplementationOnce(async (canvas, options) => {
      const createFallbackCanvas = options?.createFallbackCanvas;
      if (createFallbackCanvas === undefined)
        throw new Error('Plot2D passed no createFallbackCanvas');
      return fakeRenderer(createFallbackCanvas(canvas));
    });
    act(() => {
      rerender(plot('hidden'));
    });
    act(() => {
      rerender(plot('visible'));
    });
    await act(async () => {});

    const element = container.querySelector('canvas');
    expect(element).not.toBeNull();
    expect(container.querySelectorAll('canvas')).toHaveLength(2);
    expect(canvasListeners.count('click', (target) => target !== element)).toBe(1);
    expect(canvasListeners.count('click', (target) => target === element)).toBe(0);
  });

  it('keeps the panned view on a return, and R still resets to the config viewport', async () => {
    const onViewportChange = vi.fn<(viewport: Plot2DCartesianConfig['viewport']) => void>();
    const plot = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Plot2D config={config} width={800} height={600} onViewportChange={onViewportChange} />
      </Activity>
    );
    const { rerender, getByRole } = render(plot('visible'));
    const canvas = getByRole('img', { name: 'plot2d.canvasLabel' });
    // The controller makes the canvas focusable once the renderer is ready (interactions.ts enable()).
    await waitFor(() => expect(canvas.getAttribute('tabindex')).toBe('0'));

    // Each ArrowDown pans 10% of the 20-unit height.
    fireEvent.keyDown(canvas, { key: 'ArrowDown' });
    expect(onViewportChange).toHaveBeenLastCalledWith({ xMin: -10, xMax: 10, yMin: -12, yMax: 8 });

    act(() => {
      rerender(plot('hidden'));
    });
    act(() => {
      rerender(plot('visible'));
    });
    await act(async () => {});
    await waitFor(() => expect(canvas.getAttribute('tabindex')).toBe('0'));

    // The controller built on show starts from the kept pan.
    fireEvent.keyDown(canvas, { key: 'ArrowDown' });
    expect(onViewportChange).toHaveBeenLastCalledWith({ xMin: -10, xMax: 10, yMin: -14, yMax: 6 });

    fireEvent.keyDown(canvas, { key: 'r' });
    expect(onViewportChange).toHaveBeenLastCalledWith(config.viewport);
  });

  it('resets on R to the view it opened with when the parent feeds each pan back into config.viewport', async () => {
    const onViewportChange = vi.fn<(viewport: Plot2DCartesianConfig['viewport']) => void>();
    // As the Data & Regression tab and a worksheet plot cell do: the parent keeps the viewport in
    // its own state, writes it from onViewportChange and passes it back in config.viewport.
    function Parent() {
      const [viewport, setViewport] = useState(config.viewport);
      return (
        <Plot2D
          config={{ ...config, viewport }}
          width={800}
          height={600}
          onViewportChange={(next) => {
            onViewportChange(next);
            setViewport(next);
          }}
        />
      );
    }
    const plot = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Parent />
      </Activity>
    );
    const { rerender, getByRole } = render(plot('visible'));
    const canvas = getByRole('img', { name: 'plot2d.canvasLabel' });
    await waitFor(() => expect(canvas.getAttribute('tabindex')).toBe('0'));

    fireEvent.keyDown(canvas, { key: 'ArrowDown' });
    expect(onViewportChange).toHaveBeenLastCalledWith({ xMin: -10, xMax: 10, yMin: -12, yMax: 8 });

    act(() => {
      rerender(plot('hidden'));
    });
    act(() => {
      rerender(plot('visible'));
    });
    await act(async () => {});
    await waitFor(() => expect(canvas.getAttribute('tabindex')).toBe('0'));

    fireEvent.keyDown(canvas, { key: 'r' });
    expect(onViewportChange).toHaveBeenLastCalledWith(config.viewport);
  });

  it('sizes the renderer built on a return at the device pixel ratio the page has now', async () => {
    queueFrames();
    const create = vi.mocked(createAndInitBest2DRenderer);
    const plot = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Plot2D config={config} width={800} height={600} />
      </Activity>
    );
    const callsBefore = create.mock.calls.length;
    const { rerender } = render(plot('visible'));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(callsBefore + 1));
    const first = await builtRenderer(callsBefore);
    await waitFor(() => expect(first.resize).toHaveBeenCalledWith(800, 600, 1));

    act(() => {
      rerender(plot('hidden'));
    });
    // Browser zoom or another monitor changes the ratio while no listener is armed.
    vi.stubGlobal('devicePixelRatio', 2);
    act(() => {
      rerender(plot('visible'));
    });
    await waitFor(() => expect(create).toHaveBeenCalledTimes(callsBefore + 2));
    const second = await builtRenderer(callsBefore + 1);
    await waitFor(() => expect(second.resize).toHaveBeenLastCalledWith(800, 600, 2));
  });
});
