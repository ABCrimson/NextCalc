import { act, render, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GpuDirectionField under Activity (E9 A2 row 26)', () => {
  it('releases what it started when hidden under Activity', async () => {
    const device = createFakeDevice();
    const contextTypes = new Map<HTMLCanvasElement, string>();
    vi.stubGlobal('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2, STORAGE: 4, COPY_SRC: 8 });
    vi.stubGlobal('navigator', {
      gpu: {
        requestAdapter: async () => ({ requestDevice: async () => device }),
        getPreferredCanvasFormat: () => 'bgra8unorm',
      },
    });
    // Browser rule, as the module's own test file models it: a canvas keeps its first context type.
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
    const field = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <GpuDirectionField {...baseProps} equationType="van-der-pol" />
      </Activity>
    );
    const { rerender } = render(field('visible'));
    await waitFor(() => expect(device.queue.submit).toHaveBeenCalled());
    expect(device.destroy).not.toHaveBeenCalled();

    act(() => {
      rerender(field('hidden'));
    });

    expect(device.destroy).toHaveBeenCalledTimes(1);
  });
});
