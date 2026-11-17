import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GpuDirectionField } from './gpu-direction-field';

function createFakeDevice() {
  const buffer = () => ({ destroy: vi.fn() });
  const pass = () => ({
    setPipeline: vi.fn(),
    setBindGroup: vi.fn(),
    dispatchWorkgroups: vi.fn(),
    draw: vi.fn(),
    end: vi.fn(),
  });
  return {
    destroy: vi.fn(),
    lost: new Promise<never>(() => {}),
    createShaderModule: vi.fn(() => ({})),
    createBindGroupLayout: vi.fn(() => ({})),
    createPipelineLayout: vi.fn(() => ({})),
    createComputePipelineAsync: vi.fn(async () => ({})),
    createRenderPipelineAsync: vi.fn(async () => ({})),
    createBuffer: vi.fn(buffer),
    createBindGroup: vi.fn(() => ({})),
    createCommandEncoder: vi.fn(() => ({
      beginComputePass: vi.fn(pass),
      beginRenderPass: vi.fn(pass),
      finish: vi.fn(() => ({})),
    })),
    queue: { writeBuffer: vi.fn(), submit: vi.fn() },
  };
}

const baseProps = {
  size: 64,
  xMin: -2,
  xMax: 2,
  yMin: -2,
  yMax: 2,
  f: () => 1,
  g: () => 0,
  gridN: 8,
} as const;

describe('GpuDirectionField backend selection', () => {
  let device: ReturnType<typeof createFakeDevice>;
  const contextTypes = new Map<HTMLCanvasElement, string>();

  beforeEach(() => {
    device = createFakeDevice();
    contextTypes.clear();
    vi.stubGlobal('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2, STORAGE: 4, COPY_SRC: 8 });
    vi.stubGlobal('navigator', {
      gpu: {
        requestAdapter: async () => ({ requestDevice: async () => device }),
        getPreferredCanvasFormat: () => 'bgra8unorm',
      },
    });
    // Browser rule: a canvas keeps the first context type it handed out.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
      type: string,
    ) {
      const first = contextTypes.get(this);
      if (first && first !== type) return null;
      contextTypes.set(this, type);
      if (type === 'webgpu')
        return { configure: vi.fn(), getCurrentTexture: () => ({ createView: () => ({}) }) };
      return {
        clearRect: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
      };
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('draws the first GPU frame even though the Canvas 2D layer mounted first', async () => {
    render(<GpuDirectionField {...baseProps} equationType="van-der-pol" />);
    await waitFor(() => expect(device.queue.submit).toHaveBeenCalled());
    const kinds = [...contextTypes.values()].sort();
    expect(kinds).toEqual(['2d', 'webgpu']);
    expect(device.destroy).not.toHaveBeenCalled();
  });

  it('destroys the device when the canvas cannot provide a webgpu context', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => null) as never);
    render(<GpuDirectionField {...baseProps} equationType="van-der-pol" />);
    await waitFor(() => expect(device.destroy).toHaveBeenCalledTimes(1));
    expect(device.queue.submit).not.toHaveBeenCalled();
  });

  it('keeps custom equations on the Canvas 2D path and never requests a device', async () => {
    const requestAdapter = vi.fn(async () => ({ requestDevice: async () => device }));
    vi.stubGlobal('navigator', { gpu: { requestAdapter, getPreferredCanvasFormat: () => 'x' } });
    render(<GpuDirectionField {...baseProps} equationType="custom" />);
    await waitFor(() => expect(contextTypes.size).toBeGreaterThan(0));
    expect(requestAdapter).not.toHaveBeenCalled();
    expect([...contextTypes.values()]).toEqual(['2d']);
  });

  it('destroys the device on unmount', async () => {
    const { unmount } = render(<GpuDirectionField {...baseProps} equationType="van-der-pol" />);
    await waitFor(() => expect(device.queue.submit).toHaveBeenCalled());
    unmount();
    expect(device.destroy).toHaveBeenCalledTimes(1);
  });
});
