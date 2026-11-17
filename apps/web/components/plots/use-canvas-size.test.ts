import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCanvasSize } from './use-canvas-size';

type Callback = (entries: ResizeObserverEntry[]) => void;

let notify: Callback = () => {};
let observedBox: string | undefined;

function box(inlineSize: number, blockSize: number): ResizeObserverSize[] {
  return [{ inlineSize, blockSize }];
}

function entry(css: [number, number], device?: [number, number]): ResizeObserverEntry {
  return {
    target: document.createElement('div'),
    contentRect: DOMRectReadOnly.fromRect({ width: css[0], height: css[1] }),
    contentBoxSize: box(...css),
    borderBoxSize: box(...css),
    // Some browsers (Safari) do not report the device-pixel box at all.
    devicePixelContentBoxSize: device ? box(...device) : (undefined as never),
  };
}

function setDpr(value: number) {
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value });
}

function renderSize() {
  const container = document.createElement('div');
  vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ width: 200, height: 100 }),
  );
  const ref = { current: container };
  let renders = 0;
  const hook = renderHook(() => {
    renders++;
    return useCanvasSize(ref);
  });
  return { hook, renders: () => renders };
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: Callback) {
        notify = cb;
      }
      observe(_target: Element, options?: ResizeObserverOptions) {
        observedBox = options?.box;
      }
      disconnect() {}
      unobserve() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  setDpr(1);
});

describe('useCanvasSize', () => {
  it('measures the container before paint and observes its device-pixel box', () => {
    setDpr(3);
    const { hook } = renderSize();
    expect(hook.result.current).toEqual({
      cssWidth: 200,
      cssHeight: 100,
      pixelWidth: 600,
      pixelHeight: 300,
      dpr: 3,
    });
    expect(observedBox).toBe('device-pixel-content-box');
  });

  it('takes the device-pixel size from devicePixelContentBoxSize, with an uncapped ratio', () => {
    setDpr(3);
    const { hook } = renderSize();
    act(() => notify([entry([300, 200], [900, 600])]));
    expect(hook.result.current).toEqual({
      cssWidth: 300,
      cssHeight: 200,
      pixelWidth: 900,
      pixelHeight: 600,
      dpr: 3,
    });
  });

  it('falls back to the content box times devicePixelRatio, rounded', () => {
    setDpr(1.5);
    const { hook } = renderSize();
    act(() => notify([entry([301, 201])]));
    expect(hook.result.current).toMatchObject({ pixelWidth: 452, pixelHeight: 302 });
  });

  it('does not re-render for an observation that changes nothing', () => {
    setDpr(3);
    const { hook, renders } = renderSize();
    act(() => notify([entry([300, 200], [900, 600])]));
    const settled = renders();
    const before = hook.result.current;
    act(() => notify([entry([300, 200], [900, 600])]));
    expect(renders()).toBe(settled);
    expect(hook.result.current).toBe(before);
  });

  it('disconnects the observer on unmount', () => {
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect = disconnect;
        unobserve() {}
      },
    );
    const { hook } = renderSize();
    hook.unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
