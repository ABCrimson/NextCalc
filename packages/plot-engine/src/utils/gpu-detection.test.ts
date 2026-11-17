import { afterEach, describe, expect, it, vi } from 'vitest';
import { isWebGL2Available, probeGPUCapabilities } from './gpu-detection';

interface FakeContext {
  loseContext: ReturnType<typeof vi.fn>;
  getExtension: (name: string) => { loseContext: () => void } | null;
}

function fakeContext(): FakeContext {
  const loseContext = vi.fn();
  return {
    loseContext,
    getExtension: (name) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
  };
}

/** Installs a document whose canvases hand out the given contexts per type, one canvas per call. */
function stubCanvases(contexts: Record<string, FakeContext | null>) {
  const requested: string[][] = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const asked: string[] = [];
      requested.push(asked);
      return {
        getContext: (type: string) => {
          asked.push(type);
          // A canvas keeps the first context type it was asked for.
          return asked[0] === type ? (contexts[type] ?? null) : null;
        },
      };
    },
  });
  return requested;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('probeGPUCapabilities', () => {
  it('reads adapter.info synchronously and reports the adapter', async () => {
    const info = { vendor: 'nvidia', architecture: 'blackwell', device: 'rtx', description: '' };
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ info }) } });
    stubCanvases({});

    const report = await probeGPUCapabilities();

    expect(report.hasWebGPUAdapter).toBe(true);
    expect(report.adapterInfo).toBe(info);
    expect(report.description).toContain('WebGPU adapter: nvidia / rtx');
    expect(report.description).not.toContain('no adapter obtained');
  });

  it('does not claim "no adapter" when an adapter without info was obtained', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({}) } });
    stubCanvases({});

    const report = await probeGPUCapabilities();

    expect(report.backend).toBe('webgpu');
    expect(report.description).not.toContain('no adapter obtained');
  });

  it('reports the missing adapter when requestAdapter resolves null', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => null } });
    stubCanvases({});

    const report = await probeGPUCapabilities();

    expect(report.hasWebGPU).toBe(true);
    expect(report.description).toContain('WebGPU API present but no adapter obtained');
  });

  it('probes WebGL 1 on its own canvas and releases both contexts', async () => {
    vi.stubGlobal('navigator', {});
    const gl2 = fakeContext();
    const gl1 = fakeContext();
    const requested = stubCanvases({ webgl2: gl2, webgl: gl1 });

    const report = await probeGPUCapabilities();

    expect(report.hasWebGL2).toBe(true);
    expect(report.hasWebGL1).toBe(true);
    expect(report.backend).toBe('webgl2');
    expect(requested).toEqual([['webgl2'], ['webgl']]);
    expect(gl2.loseContext).toHaveBeenCalledTimes(1);
    expect(gl1.loseContext).toHaveBeenCalledTimes(1);
  });
});

describe('isWebGL2Available', () => {
  it('releases the probe context', () => {
    const gl2 = fakeContext();
    stubCanvases({ webgl2: gl2 });

    expect(isWebGL2Available()).toBe(true);
    expect(gl2.loseContext).toHaveBeenCalledTimes(1);
  });

  it('is false without a WebGL 2 context', () => {
    stubCanvases({ webgl2: null });
    expect(isWebGL2Available()).toBe(false);
  });
});
