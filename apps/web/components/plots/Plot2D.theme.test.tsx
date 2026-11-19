/** Plot2D draws from the token theme, re-renders on a scheme flip, dashes each series. */
import type { Plot2DCartesianConfig } from '@nextcalc/plot-engine';
import { seriesDash } from '@nextcalc/plot-engine';
import { createAndInitBest2DRenderer } from '@nextcalc/plot-engine/renderers';
import type { IRenderer, PlotConfig } from '@nextcalc/plot-engine/types';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLOT_TOKENS } from '@/lib/plot/plot-theme';
import { Plot2D } from './Plot2D';

const renderMock = vi.fn<(config: PlotConfig) => void>();

function fakeRenderer(canvas: HTMLCanvasElement): IRenderer {
  return {
    backend: 'canvas2d',
    canvas,
    initialize: vi.fn(async () => {}),
    render: renderMock,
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

vi.mock('@nextcalc/plot-engine/renderers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine/renderers')>();
  return {
    ...actual,
    createAndInitBest2DRenderer: vi.fn(async (canvas: HTMLCanvasElement) => fakeRenderer(canvas)),
  };
});

const PAPER = { light: 'rgb(250, 250, 248)', dark: 'rgb(20, 22, 30)' } as const;
const seriesColour = (n: number, scheme: string) =>
  scheme === 'dark' ? `rgb(0, ${n}0, 0)` : `rgb(${n}0, 0, 0)`;

const axis = {
  label: 'x',
  min: -10,
  max: 10,
  scale: 'linear' as const,
  grid: { enabled: true, majorStep: 2, color: 'currentColor', opacity: 0.5 },
  ticks: { enabled: true, format: (v: number) => String(v) },
};

function config(over: Partial<Plot2DCartesianConfig> = {}): Plot2DCartesianConfig {
  return {
    type: '2d-cartesian',
    functions: [{ fn: (x) => x }, { fn: (x) => x * x }],
    viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    xAxis: axis,
    yAxis: axis,
    ...over,
  };
}

/** The config of the latest render call; throws (so a waitFor retries) until a Cartesian one exists. */
function lastConfig(): Plot2DCartesianConfig {
  const cfg = renderMock.mock.calls.at(-1)?.[0];
  if (cfg?.type !== '2d-cartesian') throw new Error('no 2d-cartesian render yet');
  return cfg;
}

beforeEach(() => {
  renderMock.mockClear();
  document.documentElement.setAttribute('data-theme', 'light');
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
    if (!(element instanceof HTMLElement)) throw new Error('readPlotTheme probes an HTMLElement');
    const token = /var\((--[a-z0-9-]+)\)/.exec(element.style.color)?.[1] ?? '';
    const scheme =
      document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const n = token.startsWith('--color-series-') ? Number(token.slice(-1)) : 0;
    const colour =
      token === PLOT_TOKENS.paper
        ? PAPER[scheme]
        : n > 0
          ? seriesColour(n, scheme)
          : 'rgb(0, 0, 0)';
    return { color: colour } as CSSStyleDeclaration;
  });
});
afterEach(() => {
  document.documentElement.setAttribute('data-theme', 'light');
  Reflect.deleteProperty(document, 'fonts');
});

describe('Plot2D with the token theme (ruling 98, acceptance 9)', () => {
  it('passes the theme object and gives each series its colour and dash', async () => {
    render(
      <Plot2D
        config={config({
          functions: [
            { fn: (x) => x },
            { fn: (x) => x * x },
            { fn: (x) => -x, style: { line: { width: 3, color: 'currentColor' } } },
          ],
        })}
      />,
    );
    await waitFor(() => expect(renderMock).toHaveBeenCalled());
    const cfg = lastConfig();
    expect(cfg.theme).toMatchObject({ scheme: 'light', paper: PAPER.light });
    expect(cfg.functions[0]?.style?.line).toEqual({
      width: 2,
      color: seriesColour(1, 'light'),
      dash: seriesDash(0),
    });
    expect(cfg.functions[1]?.style?.line).toEqual({
      width: 2,
      color: seriesColour(2, 'light'),
      dash: seriesDash(1),
    });
    // A caller's own line keeps its width and colour and gains the dash of its index.
    expect(cfg.functions[2]?.style?.line).toEqual({
      width: 3,
      color: 'currentColor',
      dash: seriesDash(2),
    });
  });

  it('re-renders in the new scheme when the <html> attribute flips', async () => {
    render(<Plot2D config={config()} />);
    await waitFor(() => expect(lastConfig()?.theme).toMatchObject({ paper: PAPER.light }));
    act(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await waitFor(() =>
      expect(lastConfig().theme).toMatchObject({ scheme: 'dark', paper: PAPER.dark }),
    );
    expect(lastConfig().functions[1]?.style?.line?.color).toBe(seriesColour(2, 'dark'));
  });

  it('shows the initializing text as a static box, with no looping spinner (spec 5.5 rule 1)', () => {
    vi.mocked(createAndInitBest2DRenderer).mockImplementationOnce(() => new Promise(() => {}));
    const { container } = render(<Plot2D config={config()} />);
    expect(screen.getByText(/initializ/i)).toBeTruthy();
    expect(container.querySelector('.animate-spin')).toBeNull();
  });

  it('keeps an explicit config theme and an explicit dash', async () => {
    render(
      <Plot2D
        config={config({
          theme: 'dark',
          functions: [
            { fn: (x) => x, style: { line: { width: 2, color: 'currentColor', dash: [2, 3] } } },
          ],
        })}
      />,
    );
    await waitFor(() => expect(renderMock).toHaveBeenCalled());
    expect(lastConfig().theme).toBe('dark');
    expect(lastConfig().functions[0]?.style?.line?.dash).toEqual([2, 3]);
  });

  it('redraws the canvas once the web fonts settle, with unchanged colours (carry A4)', async () => {
    let settle: () => void = () => {};
    const ready = new Promise<void>((resolve) => {
      settle = resolve;
    });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready, status: 'loading' },
    });
    render(<Plot2D config={config()} />);
    await waitFor(() => expect(lastConfig()?.theme).toMatchObject({ paper: PAPER.light }));
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    });
    renderMock.mockClear();
    await act(async () => {
      settle();
      await ready;
    });
    await waitFor(() => expect(renderMock).toHaveBeenCalled());
    expect(lastConfig().theme).toMatchObject({ paper: PAPER.light });
  });
});
