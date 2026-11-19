/**
 * Plot2D regression tests: tick formatters reach the axis labels, every
 * keyboard pan moves the tick labels, the live
 * (panned) viewport survives config rebuilds, config bursts coalesce into one
 * render per frame, the polar hint matches the supported gestures,
 * `fillParent` drops the minimum-size clamps, resizes pass CSS pixels plus the
 * device pixel ratio, a spent canvas falls back to a sibling canvas, and polar
 * annotations use the aspect-corrected polar frame.
 */

import type { Plot2DCartesianConfig, Plot2DPolarConfig } from '@nextcalc/plot-engine';
import { createAndInitBest2DRenderer } from '@nextcalc/plot-engine/renderers';
import type { IRenderer } from '@nextcalc/plot-engine/types';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnnotationsProps } from './Annotations';
import { Plot2D } from './Plot2D';

const renderMock = vi.fn();
const resizeMock = vi.fn();
const annotationViewports: AnnotationsProps['viewport'][] = [];

function fakeRenderer(canvas: HTMLCanvasElement): IRenderer {
  return {
    backend: 'canvas2d',
    canvas,
    initialize: vi.fn(async () => {}),
    render: renderMock,
    resize: resizeMock,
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

vi.mock('@nextcalc/plot-engine/renderers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine/renderers')>();
  return {
    ...actual,
    createAndInitBest2DRenderer: vi.fn(async (canvas: HTMLCanvasElement) => fakeRenderer(canvas)),
  };
});

// Records the viewport the annotation overlay is drawn in.
vi.mock('./Annotations', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./Annotations')>();
  return {
    ...actual,
    Annotations: (props: AnnotationsProps) => {
      annotationViewports.push(props.viewport);
      return actual.Annotations(props);
    },
  };
});

const axis = (format: (v: number) => string) => ({
  label: 'x',
  min: -10,
  max: 10,
  scale: 'linear' as const,
  grid: { enabled: true, majorStep: 2, color: '#000', opacity: 0.5 },
  ticks: { enabled: true, format },
});

function makeConfig(
  format: (v: number) => string = (v) => String(v),
  fn: (x: number) => number = (x) => x,
): Plot2DCartesianConfig {
  return {
    type: '2d-cartesian',
    functions: [{ fn }],
    viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    xAxis: axis(format),
    yAxis: axis(format),
  };
}

describe('Plot2D viewport and render scheduling', () => {
  beforeEach(() => {
    renderMock.mockClear();
    resizeMock.mockClear();
    annotationViewports.length = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('applies ticks.format from the axis config to the tick labels', async () => {
    render(<Plot2D config={makeConfig(() => 'pi')} width={800} height={600} />);
    await waitFor(() => expect(renderMock).toHaveBeenCalled());

    const tickTexts = (axis: string) =>
      Array.from(document.querySelectorAll(`[data-tick-axis="${axis}"]`)).map(
        (el) => el.textContent,
      );
    expect(tickTexts('x').length).toBeGreaterThan(0);
    expect(tickTexts('x').every((t) => t === 'pi')).toBe(true);
    expect(tickTexts('y').length).toBeGreaterThan(0);
    expect(tickTexts('y').every((t) => t === 'pi')).toBe(true);
  });

  it('keeps the panned viewport when the config is rebuilt with the same seed', async () => {
    const { rerender } = render(<Plot2D config={makeConfig()} width={800} height={600} />);
    await waitFor(() => expect(renderMock).toHaveBeenCalled());

    const canvas = screen.getByRole('img', { name: 'plot2d.canvasLabel' });
    fireEvent.pointerDown(canvas, { pointerId: 1, button: 0, clientX: 400, clientY: 300 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 350, clientY: 300 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    await waitFor(() => {
      const last = renderMock.mock.calls.at(-1)?.[0] as Plot2DCartesianConfig;
      expect(last.viewport).not.toEqual({ xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
    });
    const pannedConfig = renderMock.mock.calls.at(-1)?.[0] as Plot2DCartesianConfig;
    const panned = pannedConfig.viewport;

    renderMock.mockClear();
    // New config identity and new functions (a slider moved), identical seed.
    rerender(<Plot2D config={makeConfig(undefined, (x) => 2 * x)} width={800} height={600} />);
    await waitFor(() => expect(renderMock).toHaveBeenCalled());

    const last = renderMock.mock.calls.at(-1)?.[0] as Plot2DCartesianConfig;
    expect(last.viewport).toEqual(panned);
  });

  it('moves the tick labels on every keyboard pan, not only the first', async () => {
    render(<Plot2D config={makeConfig()} width={800} height={600} />);
    await waitFor(() => expect(renderMock).toHaveBeenCalled());

    const canvas = screen.getByRole('img', { name: 'plot2d.canvasLabel' });
    const yTicks = () =>
      Array.from(document.querySelectorAll('[data-tick-axis="y"]')).map((el) => el.textContent);
    const seen = [yTicks()];
    for (let press = 1; press <= 2; press++) {
      fireEvent.keyDown(canvas, { key: 'ArrowDown' });
      await waitFor(() => expect(yTicks()).not.toEqual(seen.at(-1)));
      seen.push(yTicks());
    }

    // Each press pans 10% of the 20-unit height: y runs -12..8, then -14..6.
    expect(seen[1]).toContain('-12');
    expect(seen[2]).toContain('-14');
    expect(seen[2]).not.toContain('8');
  });

  it('adopts a changed seed viewport', async () => {
    const { rerender } = render(<Plot2D config={makeConfig()} width={800} height={600} />);
    await waitFor(() => expect(renderMock).toHaveBeenCalled());
    renderMock.mockClear();

    const next = makeConfig();
    next.viewport = { xMin: -2, xMax: 2, yMin: -2, yMax: 2 };
    rerender(<Plot2D config={next} width={800} height={600} />);

    await waitFor(() => expect(renderMock).toHaveBeenCalled());
    const last = renderMock.mock.calls.at(-1)?.[0] as Plot2DCartesianConfig;
    expect(last.viewport).toEqual({ xMin: -2, xMax: 2, yMin: -2, yMax: 2 });
  });

  it('coalesces a burst of config changes into a single render per frame', async () => {
    const { rerender } = render(<Plot2D config={makeConfig()} width={800} height={600} />);
    await waitFor(() => expect(renderMock).toHaveBeenCalled());
    // Let any pending frame from mount drain.
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });
    renderMock.mockClear();

    for (let i = 1; i <= 5; i++) {
      rerender(<Plot2D config={makeConfig(undefined, (x) => i * x)} width={800} height={600} />);
    }
    expect(renderMock).not.toHaveBeenCalled();

    // Renders arrive within a frame, not after a 300 ms debounce.
    await waitFor(() => expect(renderMock).toHaveBeenCalledTimes(1), { timeout: 200 });
    const last = renderMock.mock.calls.at(-1)?.[0] as Plot2DCartesianConfig;
    expect(last.functions[0]?.fn(1)).toBe(5);
  });

  it('shows a scroll-only hint for polar plots', async () => {
    const polar: Plot2DPolarConfig = {
      type: '2d-polar',
      functions: [{ fn: () => 1 }],
      thetaRange: { min: 0, max: 2 * Math.PI },
      rRange: { min: 0, max: 5 },
    };
    render(<Plot2D config={polar} width={800} height={600} />);
    await waitFor(() => expect(renderMock).toHaveBeenCalled());

    expect(screen.getByText('canvasHint.polar')).toBeInTheDocument();
    expect(screen.queryByText('canvasHint.cartesian')).not.toBeInTheDocument();
  });

  it('drops the minimum-height clamp with fillParent', async () => {
    const { container, rerender } = render(
      <Plot2D config={makeConfig()} width={800} height={600} />,
    );
    expect(container.firstElementChild?.className).toContain('min-h-[400px]');
    rerender(<Plot2D config={makeConfig()} width={800} height={600} fillParent />);
    expect(container.firstElementChild?.className).not.toContain('min-h-[400px]');
  });

  it('passes CSS size and dpr to renderer.resize and leaves the backing store to it', async () => {
    vi.stubGlobal('devicePixelRatio', 2);
    render(<Plot2D config={makeConfig()} width={800} height={600} />);
    await waitFor(() => expect(resizeMock).toHaveBeenCalled());

    expect(resizeMock).toHaveBeenCalledTimes(1);
    expect(resizeMock).toHaveBeenCalledWith(800, 600, 2);
    const canvas = screen.getByRole('img', { name: 'plot2d.canvasLabel' });
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('not a canvas');
    // The HTML default backing store: the fake renderer never sets it.
    expect({ width: canvas.width, height: canvas.height }).toEqual({ width: 300, height: 150 });
    expect(canvas.style.width).toBe('800px');
    expect(canvas.style.height).toBe('600px');
  });

  it('hands the renderer a new device pixel ratio with an unchanged CSS box, one live listener', async () => {
    const listeners = new Map<string, Set<() => void>>();
    // Only the resolution queries: the theme hook listens on its own queries.
    const live = () =>
      [...listeners].reduce(
        (sum, [query, set]) => sum + (query.startsWith('(resolution:') ? set.size : 0),
        0,
      );
    vi.stubGlobal('devicePixelRatio', 1);
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: (_type: string, listener: () => void) => {
        listeners.set(query, (listeners.get(query) ?? new Set()).add(listener));
      },
      removeEventListener: (_type: string, listener: () => void) => {
        listeners.get(query)?.delete(listener);
      },
    }));
    const { unmount } = render(<Plot2D config={makeConfig()} width={800} height={600} />);
    await waitFor(() => expect(resizeMock).toHaveBeenLastCalledWith(800, 600, 1));
    expect(listeners.get('(resolution: 1dppx)')?.size).toBe(1);

    let armed = 1;
    for (const ratio of [2, 1.5, 3]) {
      vi.stubGlobal('devicePixelRatio', ratio);
      act(() => {
        for (const listener of [...(listeners.get(`(resolution: ${armed}dppx)`) ?? [])]) listener();
      });
      armed = ratio;
      await waitFor(() => expect(resizeMock).toHaveBeenLastCalledWith(800, 600, ratio));
      expect(live()).toBe(1);
      expect(listeners.get(`(resolution: ${ratio}dppx)`)?.size).toBe(1);
    }

    unmount();
    expect(live()).toBe(0);
  });

  it('draws into a sibling canvas when a backend spends the element and removes it on unmount', async () => {
    let fresh: HTMLCanvasElement | null = null;
    vi.mocked(createAndInitBest2DRenderer).mockImplementationOnce(async (canvas, options) => {
      const create = options?.createFallbackCanvas;
      if (!create) throw new Error('createFallbackCanvas was not passed');
      const next = create(canvas);
      fresh = next;
      return fakeRenderer(next);
    });
    const onRendererReady = vi.fn();
    const { container, unmount } = render(
      <Plot2D config={makeConfig()} width={800} height={600} onRendererReady={onRendererReady} />,
    );
    await waitFor(() => expect(renderMock).toHaveBeenCalled());

    const canvases = container.querySelectorAll('canvas');
    expect(canvases).toHaveLength(2);
    const [original, sibling] = canvases;
    expect(fresh).not.toBeNull();
    expect(sibling).toBe(fresh);
    expect(original?.nextElementSibling).toBe(fresh);
    expect(original?.hidden).toBe(true);
    expect(sibling?.hidden).toBe(false);
    // Sizing follows the live canvas.
    expect(sibling?.style.width).toBe('800px');
    expect(onRendererReady).toHaveBeenCalledTimes(1);
    expect(onRendererReady.mock.calls[0]?.[0].canvas).toBe(fresh);

    expect(() => unmount()).not.toThrow();
    expect(sibling?.isConnected).toBe(false);
    expect(container.querySelectorAll('canvas')).toHaveLength(0);
  });

  it('frames polar annotations like the renderers: a 2:1 canvas gives a 2:1 viewport', async () => {
    const polar: Plot2DPolarConfig = {
      type: '2d-polar',
      functions: [{ fn: () => 1 }],
      thetaRange: { min: 0, max: 2 * Math.PI },
      rRange: { min: 0, max: 5 },
    };
    render(<Plot2D config={polar} width={800} height={400} enableAnnotations />);
    await waitFor(() => expect(renderMock).toHaveBeenCalled());

    const canvas = screen.getByRole('img', { name: 'plot2d.canvasLabel' });
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 400));
    fireEvent.click(screen.getByRole('button', { name: 'addLabel' }));
    // A quarter of the way across and down the 2:1 frame [-10, 10] x [-5, 5].
    fireEvent.click(canvas, { button: 0, clientX: 200, clientY: 100 });

    await waitFor(() => expect(annotationViewports.length).toBeGreaterThan(0));
    const vp = annotationViewports.at(-1);
    if (!vp) throw new Error('no annotation viewport');
    expect(vp).toEqual({ xMin: -10, xMax: 10, yMin: -5, yMax: 5 });
    expect(vp.xMax - vp.xMin).toBe(2 * (vp.yMax - vp.yMin));
    expect(screen.getByText('(-5.00, 2.50)')).toBeInTheDocument();
  });
});
