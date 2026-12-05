import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type CanvasRecorder, recordCanvas, settle } from '../fourier/canvas-test-utils';
import {
  BifurcationDiagramRenderer,
  buildHoverIndex,
  computeBifurcationCPU,
  nearestHoverPoint,
} from './bifurcation-diagram-renderer';
import { bifurcationRValue, computeBifurcationGPU } from './webgpu-bifurcation';

// A spy over the real sweep (happy-dom has no WebGPU, so it resolves null and the renderer
// runs the CPU fallback); one test makes it succeed to count the GPU sweeps.
vi.mock('./webgpu-bifurcation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./webgpu-bifurcation')>();
  return { ...actual, computeBifurcationGPU: vi.fn(actual.computeBifurcationGPU) };
});

let canvas: CanvasRecorder;
beforeEach(() => {
  canvas = recordCanvas();
  // The recorder's context returns a stub for every method; the renderer needs real pixels.
  const getContext = vi.mocked(HTMLCanvasElement.prototype.getContext);
  const recorded = getContext.getMockImplementation() as (kind: string) => object | null;
  getContext.mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    const ctx = recorded.call(this, kind);
    if (kind !== '2d' || !ctx) return ctx;
    return new Proxy(ctx, {
      get: (target, prop) =>
        prop === 'createImageData'
          ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
          : Reflect.get(target, prop),
    });
  } as never);
});

const SEED = [{ r: 3, x: 0.5 }];

async function openControls() {
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'controls.toggleLabel' })),
  );
}

describe('computeBifurcationCPU', () => {
  it('samples the same inclusive r-grid as the GPU kernel', () => {
    const rSteps = 64;
    const pts = computeBifurcationCPU('logistic', 2.5, 4, 0.5, rSteps, 50, 4);
    const rs = new Set<number>();
    for (let i = 0; i < pts.length; i += 2) rs.add(Math.fround(pts[i] as number));
    expect(rs.size).toBe(rSteps);
    for (let i = 0; i < rSteps; i++) {
      expect(rs.has(Math.fround(bifurcationRValue(2.5, 4, rSteps, i)))).toBe(true);
    }
    expect(Math.min(...rs)).toBe(2.5);
    expect(Math.max(...rs)).toBe(4);
  });

  it('keeps circle-map orbits in [0, 1) for negative parameters', () => {
    const pts = computeBifurcationCPU('circle', -2, -1, 0.5, 8, 20, 10);
    for (let i = 1; i < pts.length; i += 2) {
      expect(pts[i]).toBeGreaterThanOrEqual(0);
      expect(pts[i]).toBeLessThan(1);
    }
  });
});

describe('hover index', () => {
  it('returns the nearest point in screen space, as a brute-force scan does', () => {
    const n = 5000;
    const data = new Float32Array(n * 2);
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < n; i++) {
      data[2 * i] = 2.5 + 1.5 * rand();
      data[2 * i + 1] = rand();
    }
    const index = buildHoverIndex(data, 2.5, 1.5);
    const scale = { rPerPx: 1.5 / 600, xPerPx: 1 / 300 };
    for (const cursor of [
      { r: 3.1, x: 0.4 },
      { r: 2.5, x: 0.9 },
      { r: 4, x: 0.1 },
    ]) {
      let best: { r: number; x: number } | null = null;
      let bestDist = 16 * 16;
      for (let i = 0; i < n; i++) {
        const dx = ((data[2 * i] as number) - cursor.r) / scale.rPerPx;
        const dy = ((data[2 * i + 1] as number) - cursor.x) / scale.xPerPx;
        const d = dx * dx + dy * dy;
        if (d <= bestDist) {
          bestDist = d;
          best = { r: data[2 * i] as number, x: data[2 * i + 1] as number };
        }
      }
      expect(nearestHoverPoint(data, index, cursor, scale, 16)).toEqual(best);
    }
  });

  it('returns null when no point is within the radius', () => {
    const data = new Float32Array([3, 0.5]);
    const index = buildHoverIndex(data, 3, 1);
    expect(
      nearestHoverPoint(data, index, { r: 3, x: 0.9 }, { rPerPx: 0.001, xPerPx: 0.001 }, 16),
    ).toBeNull();
  });
});

describe('BifurcationDiagramRenderer', () => {
  it('titles the axes per map', async () => {
    render(<BifurcationDiagramRenderer data={SEED} enableGPU={false} />);
    await waitFor(() => expect(canvas.texts()).toContain('axis.rLogistic'));
    expect(canvas.texts()).toContain('axis.xLogistic');

    await openControls();
    canvas.calls.length = 0;
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'maps.sine' })));
    await waitFor(() => expect(canvas.texts()).toContain('axis.rGeneric'));
    expect(canvas.texts()).toContain('axis.xGeneric');
    expect(canvas.texts()).not.toContain('axis.rLogistic');
  });

  it('applies the x-window of a preset', async () => {
    render(<BifurcationDiagramRenderer data={SEED} enableGPU={false} />);
    await settle();
    canvas.calls.length = 0;
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'presets.selectLabel' })),
    );
    await act(async () =>
      fireEvent.click(screen.getByRole('option', { name: /presets\.names\.cubic/ })),
    );
    // The cubic preset spans x in [-2, 2]; the cubic attractor alone stays well inside it.
    await waitFor(() => expect(canvas.texts()).toContain('-2.00'));
    expect(canvas.texts()).toContain('2.00');
  });

  it('keeps the computed fallback data when the map changes without WebGPU', async () => {
    render(<BifurcationDiagramRenderer data={SEED} />);
    await settle();
    const pointsText = () => screen.getByText(/^info\.points:/).textContent ?? '';
    expect(pointsText()).not.toContain('"points":"1"');
    await openControls();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'maps.tent' })));
    await settle();
    expect(pointsText()).not.toContain('"points":"1"');
    expect(screen.getByText('status.unavailable')).toBeTruthy();
  });

  it('draws `data` that arrives after its own finished sweep', async () => {
    const { rerender } = render(<BifurcationDiagramRenderer data={SEED} />);
    await settle();
    const pointsText = () => screen.getByText(/^info\.points:/).textContent ?? '';
    // The own sweep (the CPU fallback without WebGPU) replaced the one-point seed.
    expect(pointsText()).not.toContain('"points":"1"');

    // A Regenerate on the chaos page passes a new dataset.
    const regenerated = [
      { r: 3.2, x: 0.25 },
      { r: 3.6, x: 0.75 },
    ];
    canvas.calls.length = 0;
    await act(async () => rerender(<BifurcationDiagramRenderer data={regenerated} />));
    await settle();

    expect(pointsText()).toContain('"points":"2"');
    // The draw spans the new dataset's r-range (3.2 to 3.6), not the own sweep's (2.5 to 4).
    await waitFor(() => expect(canvas.texts()).toContain('3.60'));
    expect(canvas.texts()).toContain('3.20');
    expect(canvas.texts()).not.toContain('4.00');
  });

  it('describes the page sweep after a Regenerate over a chosen map, and sweeps that map again', async () => {
    vi.mocked(computeBifurcationGPU).mockResolvedValue({
      points: new Float32Array([0.5, 0.5]),
      gpuMs: 5,
      usedGPU: true,
    });
    const { rerender } = render(<BifurcationDiagramRenderer data={SEED} />);
    await settle();
    await openControls();
    vi.mocked(computeBifurcationGPU).mockClear();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'maps.sine' })));
    await settle();
    expect(computeBifurcationGPU).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'maps.sine' }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    // A Regenerate on the chaos page passes its logistic sweep over r 2.5 to 4.
    const regenerated = [
      { r: 3.2, x: 0.25 },
      { r: 3.6, x: 0.75 },
    ];
    canvas.calls.length = 0;
    await act(async () => rerender(<BifurcationDiagramRenderer data={regenerated} />));
    await settle();

    await waitFor(() => expect(canvas.texts()).toContain('canvas.title:{"map":"maps.logistic"}'));
    expect(canvas.texts()).toContain('axis.rLogistic');
    expect(canvas.texts()).not.toContain('axis.rGeneric');
    expect(screen.getByRole('button', { name: 'maps.logistic' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'maps.sine' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('maps.logistic');
    expect(screen.queryByText(/^status\.done/)).toBeNull();
    // The controls describe the page's sweep: no second sweep runs for it.
    expect(computeBifurcationGPU).toHaveBeenCalledTimes(1);

    // Picking Sine again is a new choice and sweeps it.
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'maps.sine' })));
    await settle();
    expect(computeBifurcationGPU).toHaveBeenCalledTimes(2);
    expect(computeBifurcationGPU).toHaveBeenLastCalledWith(
      expect.objectContaining({ mapType: 'sine' }),
    );
    await waitFor(() => expect(canvas.texts()).toContain('canvas.title:{"map":"maps.sine"}'));
  });

  it('redraws when the container resizes', async () => {
    let notify: (entries: ResizeObserverEntry[]) => void = () => {};
    let observed: Element | null = null;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: (entries: ResizeObserverEntry[]) => void) {
          notify = cb;
        }
        observe(target: Element) {
          observed = target;
        }
        disconnect() {}
        unobserve() {}
      },
    );
    const { container } = render(<BifurcationDiagramRenderer data={SEED} enableGPU={false} />);
    await waitFor(() => expect(canvas.texts()).toContain('axis.rLogistic'));
    const target = observed ?? container;
    // The container shrinks from the measured 800×400 to 640×320 CSS pixels.
    const box = { inlineSize: 640, blockSize: 320 };
    const devicePixels = {
      inlineSize: 640 * window.devicePixelRatio,
      blockSize: 320 * window.devicePixelRatio,
    };
    const entry: ResizeObserverEntry = {
      target,
      contentRect: new DOMRect(0, 0, 640, 320),
      borderBoxSize: [box],
      contentBoxSize: [box],
      devicePixelContentBoxSize: [devicePixels],
    };
    canvas.calls.length = 0;
    await act(async () => notify([entry]));
    await waitFor(() => expect(canvas.texts()).toContain('axis.rLogistic'));
    expect(container.querySelector('canvas')?.width).toBe(devicePixels.inlineSize);
    vi.unstubAllGlobals();
  });

  it('cancels the native pinch gesture so the page does not scroll', async () => {
    render(<BifurcationDiagramRenderer data={SEED} enableGPU={false} />);
    await settle();
    const img = screen.getByRole('img');
    const touches = [
      { clientX: 0, clientY: 0 },
      { clientX: 10, clientY: 0 },
    ];
    fireEvent.touchStart(img, { touches });
    const notCancelled = fireEvent.touchMove(img, {
      touches: [touches[0], { clientX: 40, clientY: 0 }],
    });
    expect(notCancelled).toBe(false);
  });

  it('draws the time without scheduling a React render', async () => {
    render(<BifurcationDiagramRenderer data={SEED} enableGPU={false} />);
    await waitFor(() => expect(canvas.texts()).toContain('axis.rLogistic'));
    expect(screen.getByText(/^info\.draw:/)).toBeTruthy();
  });
});
