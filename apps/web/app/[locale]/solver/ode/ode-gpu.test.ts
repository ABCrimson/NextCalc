import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  // supportsWebGPU is read once at import time, so navigator.gpu must exist before the import.
  vi.stubGlobal('navigator', { gpu: {} });
});

import { initODEGPU, useODEGPU } from './ode-gpu';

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

describe('ode-gpu device lifetime', () => {
  let device: ReturnType<typeof createFakeDevice>;
  let webgpuContext: unknown;

  beforeEach(() => {
    device = createFakeDevice();
    webgpuContext = { configure: vi.fn() };
    vi.stubGlobal('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2, STORAGE: 4 });
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1 });
    vi.stubGlobal('navigator', {
      gpu: {
        requestAdapter: async () => ({ requestDevice: async () => device }),
        getPreferredCanvasFormat: () => 'bgra8unorm',
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((type: string) =>
      type === 'webgpu' ? webgpuContext : null) as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('destroys the device when the canvas has no webgpu context', async () => {
    webgpuContext = null;
    const result = await initODEGPU(document.createElement('canvas'), 64, 64);
    expect(result).toBeNull();
    expect(device.destroy).toHaveBeenCalledTimes(1);
  });

  it('destroys the device when pipeline creation rejects', async () => {
    device.createRenderPipelineAsync.mockRejectedValueOnce(new Error('pipeline failed'));
    const result = await initODEGPU(document.createElement('canvas'), 64, 64);
    expect(result).toBeNull();
    expect(device.destroy).toHaveBeenCalledTimes(1);
  });

  it('useODEGPU destroys the device on unmount', async () => {
    const canvas = document.createElement('canvas');
    const ref = { current: canvas };
    const { result, unmount } = renderHook(() => useODEGPU(ref, 64, 64));
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(device.destroy).not.toHaveBeenCalled();
    unmount();
    expect(device.destroy).toHaveBeenCalledTimes(1);
  });
});
