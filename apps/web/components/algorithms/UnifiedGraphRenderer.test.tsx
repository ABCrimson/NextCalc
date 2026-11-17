/**
 * UnifiedGraphRenderer: rendering backend and frame scheduling.
 *
 * - The renderer draws through Canvas 2D only and never asks for a `webgpu`
 *   context (a canvas that already holds a 2D context cannot provide one).
 * - Frames are drawn on demand: an idle graph stops requesting animation
 *   frames, reduced motion stops edge animation, and a hidden page draws nothing.
 */

import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GraphEdge, GraphNode } from './UnifiedGraphRenderer';

const reducedMotion = { value: false };

vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>();
  return { ...actual, useReducedMotion: () => reducedMotion.value };
});

// A WebGPU-capable browser: the renderer must still draw through Canvas 2D.
Object.defineProperty(navigator, 'gpu', {
  configurable: true,
  value: {
    requestAdapter: async () => ({
      requestDevice: async () => ({ destroy: () => undefined, lost: new Promise(() => undefined) }),
    }),
    getPreferredCanvasFormat: () => 'bgra8unorm',
  },
});

const { UnifiedGraphRenderer } = await import('./UnifiedGraphRenderer');

const NODES: GraphNode[] = [
  { id: 'A', label: 'A', x: 100, y: 100 },
  { id: 'B', label: 'B', x: 300, y: 100 },
];

const IDLE_EDGES: GraphEdge[] = [{ id: 'A-B', source: 'A', target: 'B', weight: 1 }];
const ACTIVE_EDGES: GraphEdge[] = [
  { id: 'A-B', source: 'A', target: 'B', weight: 1, state: 'current' },
];

/** A 2D context stub that accepts every drawing call. */
function makeContextStub(): CanvasRenderingContext2D {
  return new Proxy({} as CanvasRenderingContext2D, {
    get(target, prop) {
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop in target) return target[prop as keyof CanvasRenderingContext2D];
      return () => undefined;
    },
    set(target, prop, value) {
      (target as unknown as Record<PropertyKey, unknown>)[prop] = value;
      return true;
    },
  });
}

let frameQueue: Array<FrameRequestCallback>;
let now: number;
let getContextSpy: ReturnType<typeof vi.fn>;

/** Run queued animation frames until the queue is empty or `limit` frames ran. */
function flushFrames(limit = 50): number {
  let ran = 0;
  while (frameQueue.length > 0 && ran < limit) {
    const batch = frameQueue;
    frameQueue = [];
    for (const cb of batch) {
      now += 16;
      cb(now);
      ran++;
    }
  }
  return ran;
}

beforeEach(() => {
  reducedMotion.value = false;
  frameQueue = [];
  now = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frameQueue.push(cb);
    return frameQueue.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  getContextSpy = vi.fn((kind: string) => (kind === '2d' ? makeContextStub() : null));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    getContextSpy as unknown as HTMLCanvasElement['getContext'],
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});

describe('UnifiedGraphRenderer backend', () => {
  it('draws with Canvas 2D and never requests a webgpu context', async () => {
    render(
      <UnifiedGraphRenderer
        nodes={NODES}
        edges={IDLE_EDGES}
        config={{ enablePhysics: false }}
        showParticles={false}
      />,
    );
    await act(async () => {
      flushFrames(5);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const kinds = getContextSpy.mock.calls.map((call) => call[0]);
    expect(kinds).toContain('2d');
    expect(kinds).not.toContain('webgpu');
  });
});

describe('UnifiedGraphRenderer frame scheduling', () => {
  it('stops requesting frames once an idle graph is drawn', () => {
    render(
      <UnifiedGraphRenderer nodes={NODES} edges={IDLE_EDGES} config={{ enablePhysics: false }} />,
    );
    act(() => {
      flushFrames(50);
    });
    expect(frameQueue).toHaveLength(0);
  });

  it('redraws once when props change and then stops again', () => {
    const { rerender } = render(
      <UnifiedGraphRenderer nodes={NODES} edges={IDLE_EDGES} config={{ enablePhysics: false }} />,
    );
    act(() => {
      flushFrames(50);
    });
    expect(frameQueue).toHaveLength(0);

    rerender(
      <UnifiedGraphRenderer
        nodes={NODES.map((n) => ({ ...n, state: 'visited' as const }))}
        edges={IDLE_EDGES}
        config={{ enablePhysics: false }}
        showParticles={false}
      />,
    );
    expect(frameQueue.length).toBeGreaterThan(0);
    act(() => {
      flushFrames(50);
    });
    expect(frameQueue).toHaveLength(0);
  });

  it('keeps animating active edges, but not under reduced motion', () => {
    const first = render(
      <UnifiedGraphRenderer nodes={NODES} edges={ACTIVE_EDGES} config={{ enablePhysics: false }} />,
    );
    act(() => {
      flushFrames(20);
    });
    expect(frameQueue.length).toBeGreaterThan(0);
    first.unmount();

    reducedMotion.value = true;
    frameQueue = [];
    render(
      <UnifiedGraphRenderer nodes={NODES} edges={ACTIVE_EDGES} config={{ enablePhysics: false }} />,
    );
    act(() => {
      flushFrames(50);
    });
    expect(frameQueue).toHaveLength(0);
  });

  it('draws nothing while the page is hidden', () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    render(
      <UnifiedGraphRenderer nodes={NODES} edges={ACTIVE_EDGES} config={{ enablePhysics: false }} />,
    );
    expect(frameQueue).toHaveLength(0);
  });
});

describe('UnifiedGraphRenderer interaction and accessibility', () => {
  it('registers a non-passive native wheel listener so zooming can cancel page scroll', () => {
    const addSpy = vi.spyOn(HTMLCanvasElement.prototype, 'addEventListener');
    const { container } = render(
      <UnifiedGraphRenderer nodes={NODES} edges={IDLE_EDGES} config={{ enablePhysics: false }} />,
    );
    const wheelCall = addSpy.mock.calls.find(([type]) => type === 'wheel');
    expect(wheelCall?.[2]).toMatchObject({ passive: false });

    const canvas = container.querySelector('canvas');
    const wheel = new WheelEvent('wheel', { deltaY: 100, cancelable: true, bubbles: true });
    act(() => {
      canvas?.dispatchEvent(wheel);
    });
    expect(wheel.defaultPrevented).toBe(true);
  });

  it('draws the badge on its own line below the node, never as a newline in the label', () => {
    const fillText = vi.fn();
    const ctx = makeContextStub();
    Object.defineProperty(ctx, 'fillText', { value: fillText });
    getContextSpy.mockImplementation((kind: string) => (kind === '2d' ? ctx : null));
    render(
      <UnifiedGraphRenderer
        nodes={[{ id: 'A', label: 'A', x: 100, y: 100, badge: '(3)' }]}
        edges={[]}
        config={{ enablePhysics: false, nodeRadius: 24 }}
        showParticles={false}
      />,
    );
    act(() => {
      flushFrames(5);
    });
    const labelCall = fillText.mock.calls.find(([text]) => text === 'A');
    const badgeCall = fillText.mock.calls.find(([text]) => text === '(3)');
    expect(labelCall).toBeDefined();
    expect(badgeCall).toBeDefined();
    expect(badgeCall?.[2]).toBeGreaterThan((labelCall?.[2] as number) + 24);
    expect(fillText.mock.calls.every(([text]) => !String(text).includes('\n'))).toBe(true);
  });

  it('exposes every node as a keyboard-reachable button and forwards aria props', () => {
    const onNodeClick = vi.fn();
    const { container, getAllByRole } = render(
      <UnifiedGraphRenderer
        nodes={NODES}
        edges={IDLE_EDGES}
        config={{ enablePhysics: false }}
        onNodeClick={onNodeClick}
        ariaLabel="Dijkstra step 2"
        ariaDescribedBy="step-summary"
      />,
    );
    const canvas = container.querySelector('canvas');
    expect(canvas?.getAttribute('aria-label')).toBe('Dijkstra step 2');
    expect(canvas?.getAttribute('aria-describedby')).toBe('step-summary');
    const buttons = getAllByRole('button').filter((b) => b.closest('ul'));
    expect(buttons).toHaveLength(NODES.length);
    buttons[1]?.click();
    expect(onNodeClick).toHaveBeenCalledWith('B');
  });

  function renderWithPointerStubs(onNodeClick: (nodeId: string) => void) {
    const { container } = render(
      <UnifiedGraphRenderer
        nodes={NODES}
        edges={IDLE_EDGES}
        config={{ enablePhysics: false }}
        onNodeClick={onNodeClick}
      />,
    );
    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    const capture = vi.fn();
    canvas.setPointerCapture = capture;
    canvas.hasPointerCapture = () => true;
    canvas.releasePointerCapture = () => undefined;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0 }) as DOMRect;
    return { canvas, capture };
  }

  it('captures the pointer on press and selects a node on a pointer tap', () => {
    const onNodeClick = vi.fn();
    const { canvas, capture } = renderWithPointerStubs(onNodeClick);
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, pointerId: 1 });
    expect(capture).toHaveBeenCalledWith(1);
    fireEvent.pointerUp(canvas, { clientX: 100, clientY: 100, pointerId: 1 });
    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick).toHaveBeenCalledWith('A');
  });

  it('does not select a node after a drag or a cancelled press', () => {
    const onNodeClick = vi.fn();
    const { canvas } = renderWithPointerStubs(onNodeClick);
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 160, clientY: 160, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 160, clientY: 160, pointerId: 1 });
    expect(onNodeClick).not.toHaveBeenCalled();
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerCancel(canvas, { clientX: 100, clientY: 100, pointerId: 1 });
    expect(onNodeClick).not.toHaveBeenCalled();
  });
});
