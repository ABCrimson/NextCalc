import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const gpu = vi.hoisted(() => {
  const devices: Array<{ destroyed: boolean }> = [];
  // Any GPU object: every property is a callable fake that returns another fake, so the page's pipeline,
  // buffer, bind-group, encoder and queue calls all succeed; `then` is absent, so an awaited fake resolves to
  // itself. Only devices are recorded: `device.destroy()` is the release each cleanup names.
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
  // supportsWebGPU is read once at import time (page.tsx:38), so navigator.gpu must exist before the import.
  Object.defineProperty(navigator, 'gpu', {
    configurable: true,
    value: { requestAdapter: async () => fake(), getPreferredCanvasFormat: () => 'bgra8unorm' },
  });
  return { devices, fake };
});

import NumberTheoryPage from './page';

afterEach(() => {
  vi.unstubAllGlobals();
});

const TABS_WITH_GPU = [
  { label: 'Sieve', compute: false, devices: 2 },
  { label: 'Fibonacci', compute: true, devices: 1 },
  { label: 'Collatz', compute: true, devices: 1 },
] as const;

describe('number-theory page under Activity (E9 A2 row 4)', () => {
  it('releases what it started when hidden under Activity', async () => {
    const usage = new Proxy({}, { get: () => 1 });
    vi.stubGlobal('GPUBufferUsage', usage);
    vi.stubGlobal('GPUMapMode', usage);
    vi.stubGlobal('GPUTextureUsage', usage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) =>
      kind === 'webgpu' ? gpu.fake() : null) as never);
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <NumberTheoryPage />
      </Activity>
    );

    for (const tab of TABS_WITH_GPU) {
      const from = gpu.devices.length;
      const { rerender, unmount } = render(page('visible'));
      fireEvent.click(screen.getByRole('button', { name: `Open ${tab.label} tool` }));
      if (tab.compute) fireEvent.click(screen.getByRole('button', { name: 'Compute' }));
      await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(tab.devices));

      act(() => {
        rerender(page('hidden'));
      });

      expect(gpu.devices.slice(from).filter((device) => !device.destroyed)).toHaveLength(0);
      unmount();
    }
  });
});
