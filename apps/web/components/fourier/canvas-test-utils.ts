import { act } from '@testing-library/react';
import { vi } from 'vitest';

/**
 * Test doubles for the canvas renderers: a WebGPU-capable navigator and a
 * recording 2D context, so a test can assert what a renderer actually drew.
 */

/** Makes `navigator.gpu` report a working adapter and device. Call before importing a renderer. */
export function installFakeWebGPU(): void {
  const device = {
    lost: new Promise(() => {}),
    destroy: () => {},
    createShaderModule: () => ({}),
    createRenderPipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    createComputePipelineAsync: async () => ({}),
    createBuffer: ({ size }: { size: number }) => ({ size, destroy: () => {} }),
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({
      beginRenderPass: () => ({ setPipeline() {}, setBindGroup() {}, draw() {}, end() {} }),
      finish: () => ({}),
    }),
    queue: { writeBuffer: () => {}, submit: () => {} },
  };
  Object.assign(globalThis, { GPUBufferUsage: { UNIFORM: 0x40, STORAGE: 0x80, COPY_DST: 0x08 } });
  Object.defineProperty(globalThis.navigator, 'gpu', {
    configurable: true,
    value: {
      requestAdapter: async () => ({ requestDevice: async () => device }),
      getPreferredCanvasFormat: () => 'bgra8unorm',
    },
  });
}

export interface CanvasRecorder {
  /** Every method call made on the 2D context, in order. */
  calls: { method: string; args: unknown[] }[];
  /** Context kinds requested through `getContext`, in order. */
  requestedKinds: string[];
  /** Strings drawn with `fillText`. */
  texts: () => string[];
}

/**
 * Stubs `getContext` (a recording 2D context, a dummy WebGPU context) and gives
 * every element an 800×400 layout box. Call in `beforeEach`.
 */
export function recordCanvas(): CanvasRecorder {
  const calls: CanvasRecorder['calls'] = [];
  const requestedKinds: string[] = [];
  const store: Record<string | symbol, unknown> = {};
  const ctx2d = new Proxy(store, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return (...args: unknown[]) => {
        calls.push({ method: String(prop), args });
        return { addColorStop: () => {} };
      };
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => {
    requestedKinds.push(kind);
    if (kind === '2d') return ctx2d;
    if (kind === 'webgpu') {
      return { configure() {}, getCurrentTexture: () => ({ createView: () => ({}) }) };
    }
    return null;
  }) as never);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 800,
    bottom: 400,
    width: 800,
    height: 400,
    toJSON: () => ({}),
  });

  return {
    calls,
    requestedKinds,
    texts: () => calls.filter((c) => c.method === 'fillText').map((c) => String(c.args[0])),
  };
}

/** Lets asynchronous renderer set-up (adapter and device requests) finish. */
export const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
