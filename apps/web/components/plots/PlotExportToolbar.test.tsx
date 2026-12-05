/**
 * PlotExportToolbar tests: PNG export hands the renderer to the engine, exports
 * follow the live (panned/zoomed) viewport,
 * use the theme's background token as sRGB hex, defer object-URL revocation past the
 * click that starts the download, and cover relation plots; under Activity a hide closes
 * the menu and drops a failed export's message. The toolbar
 * imports plot-engine only through its subpaths, so the 2D plot route never
 * pulls the root's three.js modules: the root is mocked to throw. Labels come
 * from the real next-intl provider with the test's own `plots.exportMenu`
 * messages.
 */

import type {
  IRenderer,
  Plot2DCartesianConfig,
  Plot2DRelationConfig,
} from '@nextcalc/plot-engine/types';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { PlotExportToolbar } from './PlotExportToolbar';

vi.unmock('next-intl');

const messages = {
  plots: {
    exportMenu: {
      label: 'Export plot',
      trigger: 'Export',
      heading: 'Export as',
      png: 'PNG image',
      pngLoading: '(loading)',
      resolution: 'Resolution',
      standard: 'Standard',
      retina: 'Retina',
      highRes: 'High-res print',
      svg: 'SVG vector',
      csv: 'CSV data points',
      errorPng: 'PNG export failed',
      errorSvg: 'SVG export failed',
      errorCsv: 'CSV export failed',
      errorNoData: 'No data points to export',
    },
  },
};

function render(ui: React.ReactElement) {
  return renderWithIntl(ui, { messages });
}

const { downloadAsSVG, downloadAsPNG } = vi.hoisted(() => ({
  downloadAsSVG: vi.fn(),
  downloadAsPNG: vi.fn(async (..._args: unknown[]) => {}),
}));

vi.mock('@nextcalc/plot-engine', () => {
  throw new Error('root import');
});

vi.mock('@nextcalc/plot-engine/export', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine/export')>();
  return { ...actual, downloadAsSVG, downloadAsPNG };
});

const seed = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
const live = { xMin: 2, xMax: 4, yMin: -1, yMax: 1 };

// Axis styling is irrelevant to export, so the config omits it.
const cartesian = {
  type: '2d-cartesian',
  functions: [{ fn: (x: number) => x }],
  viewport: seed,
} as Plot2DCartesianConfig;

async function chooseExport(item: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Export plot' }));
  await user.click(await screen.findByRole('menuitem', { name: new RegExp(item) }));
}

// In the browser the body background computes to an oklch() colour (light-dark()
// resolved from --color-paper). happy-dom 21 drops oklch() from inline styles, so the
// test sets the rgb() a browser paints for it; happy-dom has no 2D canvas, so the
// context stub returns that pixel.
const BODY_BACKGROUND = 'rgb(250, 250, 252)';
const THEME_HEX = '#fafafc';

beforeEach(() => {
  document.body.style.backgroundColor = BODY_BACKGROUND;
  // getContext is overloaded per context id and the spy types only the last
  // overload, so the 2D stub is cast.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillStyle: '',
    fillRect() {},
    getImageData: () => ({ data: new Uint8ClampedArray([250, 250, 252, 255]) }),
  } as never);
});

afterEach(() => {
  document.body.style.removeProperty('background-color');
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('PlotExportToolbar', () => {
  it('renders without importing the plot-engine root (no three.js in the 2D route)', () => {
    render(<PlotExportToolbar renderer={null} plotConfig={cartesian} viewport={live} />);
    expect(screen.getByRole('button', { name: 'Export plot' })).toBeTruthy();
  });

  it('exports SVG over the live viewport, not the seed viewport', async () => {
    render(<PlotExportToolbar renderer={null} plotConfig={cartesian} viewport={live} />);
    await chooseExport('SVG');

    expect(downloadAsSVG).toHaveBeenCalledTimes(1);
    const [series, viewport, , options] = downloadAsSVG.mock.calls[0]!;
    expect(viewport).toEqual(live);
    const xs = (series as Array<Array<{ x: number }>>)[0]!.map((p) => p.x);
    expect(Math.min(...xs)).toBe(live.xMin);
    expect(Math.max(...xs)).toBe(live.xMax);
    expect(options.backgroundColor).toBe(THEME_HEX);
    expect(options.backgroundColor).not.toContain('oklch');
  });

  it('exports PNG through the renderer with the theme page background', async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const renderer: IRenderer = {
      backend: 'canvas2d',
      canvas,
      initialize: vi.fn(async () => {}),
      render: vi.fn(),
      resize: vi.fn(),
      drawFrameInto: vi.fn(),
      dispose: vi.fn(),
      [Symbol.dispose]: vi.fn(),
      getMetrics: vi.fn(() => ({
        initTime: 0,
        renderTime: 0,
        frameTime: 0,
        fps: 60,
        memoryUsage: 0,
        pointCount: 0,
        drawCalls: 0,
      })),
    };
    render(<PlotExportToolbar renderer={renderer} plotConfig={cartesian} viewport={live} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Export plot' }));
    (await screen.findByRole('menuitem', { name: /PNG image/ })).focus();
    await user.keyboard('{ArrowRight}');
    (await screen.findByRole('menuitem', { name: /Standard/ })).focus();
    await user.keyboard('{Enter}');

    expect(downloadAsPNG).toHaveBeenCalledTimes(1);
    // The renderer, not its canvas: it copies the frame in the task that renders it.
    expect(downloadAsPNG.mock.calls[0]!.at(0)).toBe(renderer);
    const options = downloadAsPNG.mock.calls[0]!.at(2) as {
      backgroundColor: string;
      width: number;
      height: number;
      scale: number;
    };
    expect(options).toMatchObject({ width: 640, height: 480, scale: 1 });
    expect(options.backgroundColor).toBe(THEME_HEX);
    expect(options.backgroundColor).not.toContain('oklch');
  });

  it('revokes the CSV object URL only after the click has started the download', async () => {
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    // Revocations seen once the click's synchronous task (the export handler)
    // has finished; a deferred revoke runs only in a later task.
    let revokedInClickTask = -1;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      queueMicrotask(() => {
        revokedInClickTask = revoke.mock.calls.length;
      });
    });

    render(<PlotExportToolbar renderer={null} plotConfig={cartesian} viewport={live} />);
    await chooseExport('CSV');

    expect(created).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokedInClickTask).toBe(0);
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:csv'));
  });

  it('writes multi-series CSV like single-series CSV: CRLF records, 8 significant digits', async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      if (blob instanceof Blob) blobs.push(blob);
      return 'blob:csv';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const twoSeries = {
      ...cartesian,
      functions: [{ fn: (x: number) => x / 3 }, { fn: (x: number) => 1000 * x }],
    } as const satisfies Plot2DCartesianConfig;

    render(<PlotExportToolbar renderer={null} plotConfig={twoSeries} viewport={live} />);
    await chooseExport('CSV');

    const text = await blobs[0]?.text();
    expect(text).toBeDefined();
    const records = (text ?? '').split('\r\n');
    expect(records[0]).toBe('x0,y0,x1,y1');
    expect(records.at(-1)).toBe('');
    expect(text).not.toMatch(/[^\r]\n/);
    // x = 2 is the first sample of the live viewport [2, 4]
    expect(records[1]).toBe(
      [2, Number((2 / 3).toPrecision(8)), 2, Number((2000).toPrecision(8))].join(','),
    );
  });

  it('exports relation boundaries as SVG polylines', async () => {
    const circle: Plot2DRelationConfig = {
      type: '2d-relation',
      relations: [{ field: (x: number, y: number) => x * x + y * y - 4, op: '=' }],
      viewport: { xMin: -3, xMax: 3, yMin: -3, yMax: 3 },
    };
    render(<PlotExportToolbar renderer={null} plotConfig={circle} />);
    await chooseExport('SVG');

    const [series, viewport] = downloadAsSVG.mock.calls[0]!;
    expect(viewport).toEqual(circle.viewport);
    const points = (series as Array<Array<{ x: number; y: number }>>).flat();
    expect(points.length).toBeGreaterThan(50);
    // Every boundary point lies on the circle of radius 2.
    for (const p of points) {
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(2, 1);
    }
  });

  it('drops a failed export message when hidden under Activity', async () => {
    // No functions, so the CSV export fails with errorNoData.
    const empty: Plot2DCartesianConfig = { ...cartesian, functions: [] };
    const toolbar = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PlotExportToolbar renderer={null} plotConfig={empty} viewport={live} />
      </Activity>
    );
    const { rerender } = render(toolbar('visible'));
    await chooseExport('CSV');
    expect(screen.getByRole('alert')).toHaveTextContent('No data points to export');

    act(() => {
      rerender(toolbar('hidden'));
    });
    act(() => {
      rerender(toolbar('visible'));
    });

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('closes an open export menu when hidden under Activity', async () => {
    const toolbar = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PlotExportToolbar renderer={null} plotConfig={cartesian} viewport={live} />
      </Activity>
    );
    const user = userEvent.setup();
    const { rerender } = render(toolbar('visible'));
    await user.click(screen.getByRole('button', { name: 'Export plot' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    act(() => {
      rerender(toolbar('hidden'));
    });
    act(() => {
      rerender(toolbar('visible'));
    });

    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('exports a relation with a pole as finite SVG points', async () => {
    const hyperbola: Plot2DRelationConfig = {
      type: '2d-relation',
      // y = 1/x: the field is Infinity at x = 0, which lies on a grid column.
      relations: [{ field: (x: number, y: number) => y - 1 / x, op: '=' }],
      viewport: seed,
    };
    render(<PlotExportToolbar renderer={null} plotConfig={hyperbola} />);
    await chooseExport('SVG');

    const [series] = downloadAsSVG.mock.calls[0]!;
    const points = (series as Array<Array<{ x: number; y: number }>>).flat();
    expect(points.length).toBeGreaterThan(50);
    for (const p of points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });
});
