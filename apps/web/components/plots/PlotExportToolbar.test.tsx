/**
 * PlotExportToolbar tests: exports follow the live (panned/zoomed) viewport,
 * use the theme's background token as sRGB hex, defer object-URL revocation past the
 * click that starts the download, and cover relation plots.
 */

import type { Plot2DCartesianConfig, Plot2DRelationConfig } from '@nextcalc/plot-engine';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlotExportToolbar } from './PlotExportToolbar';

const { downloadAsSVG, downloadAsPNG } = vi.hoisted(() => ({
  downloadAsSVG: vi.fn(),
  downloadAsPNG: vi.fn(async (..._args: unknown[]) => {}),
}));

vi.mock('@nextcalc/plot-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/plot-engine')>();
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

// globals.css defines the token in oklch(); jsdom has no canvas, so the 2D
// context stub returns the sRGB pixel a browser paints for that colour.
const THEME_TOKEN = 'oklch(0.98 0.005 250)';
const THEME_HEX = '#fafafc';

beforeEach(() => {
  document.documentElement.style.setProperty('--color-background', THEME_TOKEN);
  // getContext is overloaded per context id and the spy types only the last
  // overload, so the 2D stub is cast.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillStyle: '',
    fillRect() {},
    getImageData: () => ({ data: new Uint8ClampedArray([250, 250, 252, 255]) }),
  } as never);
});

afterEach(() => {
  document.documentElement.style.removeProperty('--color-background');
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('PlotExportToolbar', () => {
  it('exports SVG over the live viewport, not the seed viewport', async () => {
    render(<PlotExportToolbar canvas={null} plotConfig={cartesian} viewport={live} />);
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

  it('uses the theme background token for PNG export', async () => {
    const canvas = document.createElement('canvas');
    render(<PlotExportToolbar canvas={canvas} plotConfig={cartesian} viewport={live} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Export plot' }));
    (await screen.findByRole('menuitem', { name: /PNG image/ })).focus();
    await user.keyboard('{ArrowRight}');
    (await screen.findByRole('menuitem', { name: /Standard/ })).focus();
    await user.keyboard('{Enter}');

    expect(downloadAsPNG).toHaveBeenCalledTimes(1);
    const options = downloadAsPNG.mock.calls[0]!.at(2) as { backgroundColor: string };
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

    render(<PlotExportToolbar canvas={null} plotConfig={cartesian} viewport={live} />);
    await chooseExport('CSV');

    expect(created).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokedInClickTask).toBe(0);
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:csv'));
  });

  it('exports relation boundaries as SVG polylines', async () => {
    const circle: Plot2DRelationConfig = {
      type: '2d-relation',
      relations: [{ field: (x: number, y: number) => x * x + y * y - 4, op: '=' }],
      viewport: { xMin: -3, xMax: 3, yMin: -3, yMax: 3 },
    };
    render(<PlotExportToolbar canvas={null} plotConfig={circle} />);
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

  it('exports a relation with a pole as finite SVG points', async () => {
    const hyperbola: Plot2DRelationConfig = {
      type: '2d-relation',
      // y = 1/x: the field is Infinity at x = 0, which lies on a grid column.
      relations: [{ field: (x: number, y: number) => y - 1 / x, op: '=' }],
      viewport: seed,
    };
    render(<PlotExportToolbar canvas={null} plotConfig={hyperbola} />);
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
