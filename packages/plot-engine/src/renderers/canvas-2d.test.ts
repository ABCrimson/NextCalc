import { describe, expect, it, vi } from 'vitest';
import type { AxisConfig, Plot2DCartesianConfig, Plot2DPolarConfig } from '../types/index';
import { CartesianSampleCache } from '../utils/sample-cache';
import { Canvas2DRenderer } from './canvas-2d';

/** A 2D context stand-in that records the path points of every polar stroke. */
function recordingContext() {
  const points: Array<[number, number]> = [];
  const ctx = new Proxy(
    {
      moveTo: (x: number, y: number) => points.push([x, y]),
      lineTo: (x: number, y: number) => points.push([x, y]),
      measureText: () => ({ width: 0 }),
    } as Record<string | symbol, unknown>,
    {
      get: (target, key) => (key in target ? target[key] : () => undefined),
      set: () => true,
    },
  );
  return { ctx: ctx as unknown as CanvasRenderingContext2D, points };
}

describe('Canvas2DRenderer polar aspect (plot-engine-17)', () => {
  it('draws the unit circle round on a 4:3 canvas', async () => {
    const { ctx, points } = recordingContext();
    const canvas = {
      width: 800,
      height: 600,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    const renderer = new Canvas2DRenderer(canvas);
    await renderer.initialize();

    renderer.render({
      type: '2d-polar',
      functions: [{ fn: () => 1 }],
      thetaRange: { min: 0, max: 2 * Math.PI },
      rRange: { min: 0, max: 2 },
    } as unknown as Plot2DPolarConfig);

    // Both axes show 4 math units across their shorter side: 150 px per unit.
    // The curve is the last 721 path points (after the axes).
    const curve = points.slice(-721);
    const east = curve[0]!;
    const north = curve[180]!;
    expect(east[0]).toBeCloseTo(400 + 150, 6);
    expect(east[1]).toBeCloseTo(300, 6);
    expect(north[0]).toBeCloseTo(400, 6);
    expect(north[1]).toBeCloseTo(300 - 150, 6);
  });
});

describe('Canvas2DRenderer cartesian sampling view (plot-engine-19)', () => {
  it('samples y = f(x) against the visible y-range and the canvas size', async () => {
    const { ctx } = recordingContext();
    const canvas = {
      width: 800,
      height: 600,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    const renderer = new Canvas2DRenderer(canvas);
    await renderer.initialize();
    const get = vi.spyOn(CartesianSampleCache.prototype, 'get');

    const axis: AxisConfig = {
      label: '',
      min: -5,
      max: 5,
      scale: 'linear',
      grid: { enabled: false, majorStep: 1, color: '#ffffff', opacity: 0.1 },
      ticks: { enabled: false, format: String },
    };
    const fn = (x: number) => x * x;
    const config: Plot2DCartesianConfig = {
      type: '2d-cartesian',
      functions: [{ fn }],
      viewport: { xMin: -5, xMax: 5, yMin: -2, yMax: 30 },
      xAxis: axis,
      yAxis: axis,
    };
    renderer.render(config);

    // No CSS layout in the stand-in canvas, so the backing size is the pixel size.
    expect(get).toHaveBeenCalledWith(fn, -5, 5, { yMin: -2, yMax: 30, width: 800, height: 600 });
  });
});
