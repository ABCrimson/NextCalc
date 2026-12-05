import { act, render, screen, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';

const gpu = vi.hoisted(() => {
  const devices: Array<{ destroyed: boolean }> = [];
  // Any GPU object: every property is a callable fake that returns another fake, so the pipeline, buffer,
  // bind-group, encoder and queue calls all succeed; `then` is absent, so an awaited fake resolves to itself.
  // Only devices are recorded: `device.destroy()` is the release the init cleanup names.
  const fake = (device = false): unknown => {
    const record = device ? { destroyed: false } : null;
    if (record !== null) devices.push(record);
    return new Proxy(() => undefined, {
      get(_target, key) {
        if (typeof key === 'symbol' || key === 'then') return undefined;
        if (key === 'toString' || key === 'valueOf') return () => 0;
        if (key === 'destroy') {
          return () => {
            if (record !== null) record.destroyed = true;
          };
        }
        if (key === 'lost') return new Promise<never>(() => {});
        if (key === 'requestDevice') return async () => fake(true);
        if (key === 'mapAsync') return async () => undefined;
        if (key === 'getMappedRange') return () => new ArrayBuffer(1 << 20);
        return fake();
      },
      apply: () => fake(),
    });
  };
  Object.defineProperty(navigator, 'gpu', {
    configurable: true,
    value: { requestAdapter: async () => fake(), getPreferredCanvasFormat: () => 'bgra8unorm' },
  });
  return { devices, fake };
});

vi.mock('./webgl-heatmap', () => ({ WebGLHeatmap: () => <div data-testid="webgl-fallback" /> }));

import { WebGPUHeatmap } from './webgpu-heatmap';

afterEach(() => {
  vi.unstubAllGlobals();
});

const grid = Array.from({ length: 8 }, (_, row) =>
  Array.from({ length: 8 }, (_, col) => row + col),
);

describe('WebGPUHeatmap under Activity (E9 A2 row 29)', () => {
  it('releases what it started when hidden under Activity', async () => {
    const frames = queueFrames();
    const usage = new Proxy({}, { get: () => 1 });
    vi.stubGlobal('GPUBufferUsage', usage);
    vi.stubGlobal('GPUMapMode', usage);
    vi.stubGlobal('GPUTextureUsage', usage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) =>
      kind === 'webgpu' ? gpu.fake() : null) as never);
    const heatmap = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <WebGPUHeatmap data={grid} gpuSolverEnabled equationType="heat" />
      </Activity>
    );
    const { rerender } = render(heatmap('visible'));
    await waitFor(() => expect(frames.queued('tick')).toBe(1));
    expect(gpu.devices).toHaveLength(1);

    act(() => {
      rerender(heatmap('hidden'));
    });

    expect(frames.queued('tick')).toBe(0);
    expect(gpu.devices.filter((device) => !device.destroyed)).toHaveLength(0);
  });

  it('keeps the WebGL fallback across a hide and show instead of probing WebGPU again', async () => {
    const requestAdapter = vi.spyOn(navigator.gpu, 'requestAdapter').mockResolvedValue(null);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const heatmap = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <WebGPUHeatmap data={grid} />
      </Activity>
    );
    const { rerender } = render(heatmap('visible'));
    const fallback = await screen.findByTestId('webgl-fallback');

    act(() => {
      rerender(heatmap('hidden'));
    });
    act(() => {
      rerender(heatmap('visible'));
    });
    await act(async () => {});

    expect(requestAdapter).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('webgl-fallback')).toBe(fallback);
  });
});
