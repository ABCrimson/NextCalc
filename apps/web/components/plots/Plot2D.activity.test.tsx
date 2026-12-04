import type { Plot2DCartesianConfig } from '@nextcalc/plot-engine';
import type { IRenderer } from '@nextcalc/plot-engine/types';
import { act, render, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackListeners } from '@/test/activity-kit';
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

/** The MediaQueryList objects Plot2D asked for to follow the device pixel ratio (Plot2D.tsx:592-606). */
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
    // The annotation click listener exists only once the renderer is ready (Plot2D.tsx:478-487).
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
});
