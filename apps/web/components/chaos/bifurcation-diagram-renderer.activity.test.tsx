import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames, trackListeners } from '@/test/activity-kit';
import { BifurcationDiagramRenderer } from './bifurcation-diagram-renderer';
import { computeBifurcationGPU } from './webgpu-bifurcation';

vi.mock('./webgpu-bifurcation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./webgpu-bifurcation')>()),
  computeBifurcationGPU: vi.fn(async () => ({
    points: new Float32Array([3, 0.5]),
    gpuMs: 5,
    usedGPU: true,
  })),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(computeBifurcationGPU).mockClear();
});

const SEED = [{ r: 3, x: 0.5 }];
const CANVAS_EVENTS = ['wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;

describe('BifurcationDiagramRenderer under Activity (E9 A2 row 17)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const listeners = trackListeners(HTMLCanvasElement.prototype);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const diagram = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <BifurcationDiagramRenderer data={SEED} enableGPU={false} />
      </Activity>
    );
    const { rerender } = render(diagram('visible'));
    expect(CANVAS_EVENTS.map((type) => listeners.count(type))).toEqual([1, 1, 1, 1, 1]);
    expect(frames.queued()).toBe(1);

    act(() => {
      rerender(diagram('hidden'));
    });

    expect(CANVAS_EVENTS.map((type) => listeners.count(type))).toEqual([0, 0, 0, 0, 0]);
    expect(frames.queued()).toBe(0);
  });

  it('keeps the finished sweep on show instead of running it again', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const diagram = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <BifurcationDiagramRenderer data={SEED} />
      </Activity>
    );
    const { rerender } = render(diagram('visible'));
    await waitFor(() => expect(computeBifurcationGPU).toHaveBeenCalledTimes(1));
    await act(async () => {});

    await act(async () => {
      rerender(diagram('hidden'));
    });
    await act(async () => {
      rerender(diagram('visible'));
    });
    await act(async () => {});

    expect(computeBifurcationGPU).toHaveBeenCalledTimes(1);
  });

  it('draws newer `data` across a show without sweeping again', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const regenerated = [
      { r: 3.2, x: 0.25 },
      { r: 3.6, x: 0.75 },
    ];
    const diagram = (mode: 'visible' | 'hidden', data = SEED) => (
      <Activity mode={mode}>
        <BifurcationDiagramRenderer data={data} />
      </Activity>
    );
    const { rerender } = render(diagram('visible'));
    await waitFor(() => expect(computeBifurcationGPU).toHaveBeenCalledTimes(1));
    await act(async () => {});

    await act(async () => {
      rerender(diagram('visible', regenerated));
    });
    await act(async () => {
      rerender(diagram('hidden', regenerated));
    });
    await act(async () => {
      rerender(diagram('visible', regenerated));
    });
    await act(async () => {});

    expect(screen.getByText(/^info\.points:/).textContent).toContain('"points":"2"');
    expect(computeBifurcationGPU).toHaveBeenCalledTimes(1);
  });

  it('adopts `data` that arrived while hidden over a chosen map, without a sweep on show', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const regenerated = [
      { r: 3.2, x: 0.25 },
      { r: 3.6, x: 0.75 },
    ];
    const diagram = (mode: 'visible' | 'hidden', data = SEED) => (
      <Activity mode={mode}>
        <BifurcationDiagramRenderer data={data} />
      </Activity>
    );
    const { rerender } = render(diagram('visible'));
    await waitFor(() => expect(computeBifurcationGPU).toHaveBeenCalledTimes(1));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'controls.toggleLabel' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'maps.sine' }));
    });
    await waitFor(() => expect(computeBifurcationGPU).toHaveBeenCalledTimes(2));
    await act(async () => {});

    await act(async () => {
      rerender(diagram('hidden'));
    });
    await act(async () => {
      rerender(diagram('hidden', regenerated));
    });
    await act(async () => {
      rerender(diagram('visible', regenerated));
    });
    await act(async () => {});

    expect(computeBifurcationGPU).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'maps.logistic' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByText(/^info\.points:/).textContent).toContain('"points":"2"');
  });

  it('closes the preset list when hidden under Activity', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const diagram = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <BifurcationDiagramRenderer data={SEED} enableGPU={false} />
      </Activity>
    );
    const { rerender } = render(diagram('visible'));
    const presets = screen.getByRole('button', { name: 'presets.selectLabel' });
    act(() => {
      fireEvent.click(presets);
    });
    expect(presets.getAttribute('aria-expanded')).toBe('true');

    act(() => {
      rerender(diagram('hidden'));
    });
    act(() => {
      rerender(diagram('visible'));
    });

    expect(presets.getAttribute('aria-expanded')).toBe('false');
  });
});
