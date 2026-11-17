import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { type CanvasRecorder, recordCanvas, settle } from '../fourier/canvas-test-utils';

vi.unmock('next-intl');

// A WebGPU-capable browser: the renderer must still draw a fully labelled chart.
await vi.hoisted(async () => {
  const { installFakeWebGPU } = await import('../fourier/canvas-test-utils');
  installFakeWebGPU();
});

import { LogisticMapRenderer } from './logistic-map-renderer';

// The renderer's strings, as requested for messages/en.json under chaos.logisticRenderer.
const messages = {
  ...en,
  chaos: {
    ...en.chaos,
    logisticRenderer: {
      title: 'Logistic Map — Time Series',
      axisIteration: 'Iteration (n)',
      zoomBadge: '{zoom}x zoom',
      ariaLabel:
        'Logistic map time series with {count, plural, one {# data point} other {# data points}}',
      zoomControls: 'Zoom controls',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      zoomLevel: 'Zoom {zoom}x',
      zoomShort: '{zoom}x',
      tooltipIndex: 'n = {index}',
      tooltipValue: 'x = {value}',
      reset: 'Reset',
      resetLabel: 'Reset view',
      points: '<num>{count}</num> pts',
      zoomHint: 'scroll/pinch to zoom',
      panHint: 'drag to pan',
      rendering: 'Rendering…',
    },
  },
};

const render = (ui: Parameters<typeof renderWithIntl>[0]) => renderWithIntl(ui, { messages });

let canvas: CanvasRecorder;
beforeEach(() => {
  canvas = recordCanvas();
});

describe('LogisticMapRenderer', () => {
  it('draws axes, title and data on a 2D canvas even when WebGPU is available', async () => {
    const { rerender } = render(<LogisticMapRenderer data={[0.2, 0.64, 0.92, 0.29, 0.82]} />);
    await settle();
    canvas.calls.length = 0;
    rerender(<LogisticMapRenderer data={[0.3, 0.84, 0.54, 0.99, 0.04]} />);
    await waitFor(() => expect(canvas.texts()).toContain('Iteration (n)'));
    expect(canvas.texts()).toContain('Logistic Map — Time Series');
    expect(canvas.texts()).toContain('x(n)');
    expect(canvas.requestedKinds).not.toContain('webgpu');
  });

  it('draws every point of a series that grows after mount', async () => {
    const { rerender } = render(<LogisticMapRenderer data={[0.1, 0.2, 0.3]} />);
    await settle();
    const grown = Array.from({ length: 400 }, (_, i) => (i % 10) / 10);
    canvas.calls.length = 0;
    rerender(<LogisticMapRenderer data={grown} />);
    await waitFor(() => expect(canvas.texts()).toContain('399'));
    const segments = canvas.calls.filter(
      (c) => c.method === 'lineTo' || c.method === 'bezierCurveTo',
    ).length;
    expect(segments).toBeGreaterThanOrEqual(grown.length - 1);
  });

  it('reports the point under the cursor when zoomed in', async () => {
    const data = Array.from({ length: 100 }, (_, i) => i / 100);
    render(<LogisticMapRenderer data={data} />);
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
    for (let i = 0; i < 4; i++) {
      await act(async () => fireEvent.click(zoomIn));
    }
    // zoom = 1.3^4: the visible window is [32, 68]; a quarter of the plot in is index 41.
    const canvas = screen.getByRole('img');
    const plotLeft = 64;
    const plotWidth = 800 - 64 - 36;
    fireEvent.mouseMove(canvas, { clientX: plotLeft + plotWidth / 4, clientY: 200 });
    expect(await screen.findByText('n = 41')).toBeInTheDocument();
  });

  it('resizes the backing store and redraws when the container resizes', async () => {
    let notify: (entries: ResizeObserverEntry[]) => void = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: (entries: ResizeObserverEntry[]) => void) {
          notify = cb;
        }
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    render(<LogisticMapRenderer data={[0.2, 0.64, 0.92, 0.29, 0.82]} />);
    await waitFor(() => expect(canvas.texts()).toContain('Iteration (n)'));
    const element = screen.getByRole<HTMLCanvasElement>('img');
    expect(element.width).toBe(800);
    canvas.calls.length = 0;

    // The window moves to a 2x screen and grows to 1000x500 CSS pixels.
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
    const css = [{ inlineSize: 1000, blockSize: 500 }];
    const device = [{ inlineSize: 2000, blockSize: 1000 }];
    await act(async () =>
      notify([
        {
          target: element,
          contentRect: DOMRectReadOnly.fromRect({ width: 1000, height: 500 }),
          contentBoxSize: css,
          borderBoxSize: css,
          devicePixelContentBoxSize: device,
        },
      ]),
    );

    expect(element.width).toBe(2000);
    expect(element.height).toBe(1000);
    // The redraw spans the new CSS width: the title is centred on the wider plot.
    await waitFor(() => expect(canvas.texts()).toContain('Logistic Map — Time Series'));
    const title = canvas.calls.find(
      (c) => c.method === 'fillText' && c.args[0] === 'Logistic Map — Time Series',
    );
    expect(title?.args[1]).toBe(64 + (1000 - 64 - 36) / 2);
    expect(canvas.calls).toContainEqual({ method: 'setTransform', args: [2, 0, 0, 2, 0, 0] });
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 });
    vi.unstubAllGlobals();
  });
});
