/**
 * Plot2D regression tests: tick formatters reach the axis labels, the live
 * (panned) viewport survives config rebuilds, config bursts coalesce into one
 * render per frame, the polar hint matches the supported gestures, and
 * `fillParent` drops the minimum-size clamps.
 */

import type { Plot2DCartesianConfig, Plot2DPolarConfig } from '@nextcalc/plot-engine';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Plot2D } from './Plot2D';

const renderMock = vi.fn();
const resizeMock = vi.fn();

vi.mock('@nextcalc/plot-engine/renderers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine/renderers')>();
  return {
    ...actual,
    createAndInitBest2DRenderer: vi.fn(async (canvas: HTMLCanvasElement) => ({
      backend: 'canvas2d' as const,
      canvas,
      initialize: vi.fn(async () => {}),
      render: renderMock,
      resize: resizeMock,
      dispose: vi.fn(),
      getMetrics: vi.fn(() => ({ fps: 60, memoryUsage: 0, pointCount: 0, drawCalls: 0 })),
      [Symbol.dispose]: vi.fn(),
    })),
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

    const canvas = screen.getByRole('img', { name: '2D mathematical plot' });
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
});
