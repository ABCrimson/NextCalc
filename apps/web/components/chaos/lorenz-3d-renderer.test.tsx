import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  renderer: null as null | {
    setSize: ReturnType<typeof vi.fn>;
    setAnimationLoop: ReturnType<typeof vi.fn>;
    compute: ReturnType<typeof vi.fn>;
    computeAsync: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  },
  render: vi.fn(),
  webgpu: false,
  initFails: false,
}));

vi.mock('@nextcalc/plot-engine', () => ({ createProceduralHDRCubeMap: () => ({ dispose() {} }) }));
vi.mock('three/examples/jsm/controls/OrbitControls.js', () => ({
  OrbitControls: class {
    enableDamping = false;
    dampingFactor = 0;
    enablePan = true;
    enableZoom = true;
    zoomSpeed = 1;
    minDistance = 0;
    maxDistance = 0;
    target = { set() {}, x: 0, y: 0, z: 0 };
    addEventListener() {}
    update() {}
    dispose() {}
  },
}));
vi.mock('three/examples/jsm/tsl/display/BloomNode.js', () => ({ bloom: () => ({}) }));
vi.mock('three/tsl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three/tsl')>()),
  pass: () => ({ getTextureNode: () => ({ add: () => ({}) }) }),
}));
vi.mock('three/webgpu', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three/webgpu')>();
  class WebGPURenderer {
    domElement = document.createElement('canvas');
    backend: object = h.webgpu ? Object.create(actual.WebGPUBackend.prototype) : {};
    setSize = vi.fn();
    setPixelRatio = vi.fn();
    toneMapping = 0;
    toneMappingExposure = 1;
    setAnimationLoop = vi.fn(async () => {});
    compute = vi.fn();
    computeAsync = vi.fn(async () => {});
    dispose = vi.fn();
    constructor() {
      h.renderer = this;
    }
    async init() {
      if (h.initFails) throw new Error('no gpu');
    }
  }
  class RenderPipeline {
    render = h.render;
    dispose() {}
  }
  return { ...actual, WebGPURenderer, RenderPipeline };
});

import { fract, hash01, Lorenz3DRenderer, trajectoryBounds } from './lorenz-3d-renderer';

const DATA = Array.from({ length: 40 }, (_, i) => ({ x: i - 20, y: 2 * i, z: 30 - i }));

let resizeCallbacks: Array<() => void> = [];
beforeEach(() => {
  h.renderer = null;
  h.render.mockClear();
  resizeCallbacks = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resizeCallbacks.push(cb);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('trajectoryBounds', () => {
  it('handles trajectories far beyond the spread-argument limit', () => {
    const big = Array.from({ length: 500_000 }, (_, i) => ({ x: i, y: 10 - i, z: i % 7 }));
    expect(trajectoryBounds(big)).toEqual({
      minX: 0,
      maxX: 499_999,
      minY: 10 - 499_999,
      maxY: 10,
      minZ: 0,
      maxZ: 6,
    });
    // The spread form the renderer used before overflows the call stack at this size.
    expect(() => Math.min(...big.map((p) => p.x))).toThrow(RangeError);
  });
});

describe('seed hashing', () => {
  it('fract is non-negative for negative arguments', () => {
    expect(fract(-0.25)).toBeCloseTo(0.75, 12);
    expect(fract(-3)).toBe(0);
    expect(fract(2.5)).toBe(0.5);
  });

  it('hash01 stays in [0, 1) for seeds that give a negative sine', () => {
    for (let i = 0; i < 5000; i++) {
      const v = hash01(i * 12.9898);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('Lorenz3DRenderer', () => {
  it('drives rendering through setAnimationLoop without a frame cap', async () => {
    const raf = vi.spyOn(globalThis, 'requestAnimationFrame');
    render(<Lorenz3DRenderer data={DATA} />);
    await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());
    const loop = h.renderer?.setAnimationLoop.mock.calls[0]?.[0] as () => void;
    expect(typeof loop).toBe('function');
    // Frames arriving a millisecond apart (a 1 kHz clock) must all render.
    for (let i = 0; i < 5; i++) loop();
    expect(h.render).toHaveBeenCalledTimes(5);
    expect(raf).not.toHaveBeenCalled();
    raf.mockRestore();
  });

  it('resizes with its container', async () => {
    const { container } = render(<Lorenz3DRenderer data={DATA} />);
    await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());
    const box = container.firstElementChild?.firstElementChild as HTMLElement;
    Object.defineProperty(box, 'clientWidth', { configurable: true, value: 640 });
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 360 });
    h.renderer?.setSize.mockClear();
    act(() => {
      for (const cb of resizeCallbacks) cb();
    });
    expect(h.renderer?.setSize).toHaveBeenCalledWith(640, 360);
  });

  it('stops the animation loop on unmount', async () => {
    const { unmount } = render(<Lorenz3DRenderer data={DATA} />);
    await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());
    unmount();
    expect(h.renderer?.setAnimationLoop).toHaveBeenLastCalledWith(null);
    expect(h.renderer?.dispose).toHaveBeenCalled();
  });
});

describe('Lorenz3DRenderer strings', () => {
  it('labels the canvas container with a message key', () => {
    const { getByRole } = render(<Lorenz3DRenderer data={DATA} />);
    expect(getByRole('img').getAttribute('aria-label')).toBe('canvasLabel:{"count":40}');
  });

  it('renders every control label and the hint through message keys', () => {
    const { getByLabelText, getByText } = render(<Lorenz3DRenderer data={DATA} />);
    for (const key of ['zoomControls', 'zoomIn', 'zoomOut', 'cageShow', 'spaceShow']) {
      expect(getByLabelText(key)).toBeTruthy();
    }
    expect(getByText('cage')).toBeTruthy();
    expect(getByText('space')).toBeTruthy();
    expect(getByText('hintIdle')).toBeTruthy();
    expect(getByText('stats:{"count":40}')).toBeTruthy();
    expect(getByText('pipeline')).toBeTruthy();
  });

  it('shows the unavailable fallback as a message key when renderer init fails', async () => {
    h.initFails = true;
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { findByRole } = render(<Lorenz3DRenderer data={DATA} />);
      const alert = await findByRole('alert');
      expect(alert.textContent).toBe('initFailed');
    } finally {
      h.initFails = false;
      error.mockRestore();
    }
  });
});

describe('Lorenz3DRenderer GPU particles', () => {
  it('dispatches the particle kernel with renderer.compute, never computeAsync', async () => {
    h.webgpu = true;
    try {
      const { findByLabelText } = render(<Lorenz3DRenderer data={DATA} />);
      await waitFor(() => expect(h.renderer?.setAnimationLoop).toHaveBeenCalled());
      const toggle = await findByLabelText('particlesShow');
      await act(async () => toggle.click());
      const loop = h.renderer?.setAnimationLoop.mock.calls[0]?.[0] as () => void;
      loop();
      expect(h.renderer?.compute).toHaveBeenCalledTimes(1);
      expect(h.renderer?.computeAsync).not.toHaveBeenCalled();
    } finally {
      h.webgpu = false;
    }
  });
});
