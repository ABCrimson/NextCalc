import { act, render, screen, waitFor } from '@testing-library/react';
import { Activity, useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  // supportsWebGPU is read once at import time, so navigator.gpu must exist before the import
  // (as ode-gpu.test.ts does in its vi.hoisted block).
  vi.stubGlobal('navigator', { gpu: {} });
});

import { useODEGPU } from './ode-gpu';

function createFakeDevice() {
  return {
    destroy: vi.fn(),
    lost: new Promise<never>(() => {}),
    createShaderModule: vi.fn(() => ({})),
    createBindGroupLayout: vi.fn(() => ({})),
    createPipelineLayout: vi.fn(() => ({})),
    createRenderPipelineAsync: vi.fn(async () => ({})),
    createBuffer: vi.fn(() => ({ destroy: vi.fn(), size: 0 })),
  };
}

/** Calls the hook on its own canvas and shows whether the device is ready. */
function Probe() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const resources = useODEGPU(canvasRef, 64, 64);
  return (
    <>
      <canvas ref={canvasRef} />
      <output>{resources === null ? 'pending' : 'ready'}</output>
    </>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useODEGPU under Activity (E9 A2 row 5)', () => {
  it('releases what it started when hidden under Activity', async () => {
    const device = createFakeDevice();
    vi.stubGlobal('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2, STORAGE: 4 });
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1 });
    vi.stubGlobal('navigator', {
      gpu: {
        requestAdapter: async () => ({ requestDevice: async () => device }),
        getPreferredCanvasFormat: () => 'bgra8unorm',
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((type: string) =>
      type === 'webgpu' ? { configure: vi.fn() } : null) as never);
    const probe = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const { rerender } = render(probe('visible'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('ready'));
    expect(device.destroy).not.toHaveBeenCalled();

    act(() => {
      rerender(probe('hidden'));
    });

    expect(device.destroy).toHaveBeenCalledTimes(1);
  });
});
