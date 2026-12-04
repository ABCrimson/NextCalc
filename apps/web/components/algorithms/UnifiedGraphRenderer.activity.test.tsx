import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames, trackListeners } from '@/test/activity-kit';
import type { GraphEdge, GraphNode } from './UnifiedGraphRenderer';

vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>();
  return { ...actual, useReducedMotion: () => false };
});

// A WebGPU-capable browser, as the module's own test file sets up: the renderer still draws through Canvas 2D.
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

afterEach(() => {
  vi.unstubAllGlobals();
});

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

const NODES: GraphNode[] = [
  { id: 'A', label: 'A', x: 100, y: 100 },
  { id: 'B', label: 'B', x: 300, y: 100 },
];
const ACTIVE_EDGES: GraphEdge[] = [
  { id: 'A-B', source: 'A', target: 'B', weight: 1, state: 'current' },
];

describe('UnifiedGraphRenderer under Activity (E9 A2 row 13)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const documentListeners = trackListeners(document);
    const canvasListeners = trackListeners(HTMLCanvasElement.prototype);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) =>
      kind === '2d' ? makeContextStub() : null) as never);
    const graph = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <UnifiedGraphRenderer nodes={NODES} edges={ACTIVE_EDGES} />
      </Activity>
    );
    const { rerender } = render(graph('visible'));
    expect(documentListeners.count('visibilitychange')).toBe(1);
    expect(canvasListeners.count('wheel')).toBe(1);
    expect(frames.queued()).toBeGreaterThan(0);

    act(() => {
      rerender(graph('hidden'));
    });

    expect(documentListeners.count('visibilitychange')).toBe(0);
    expect(canvasListeners.count('wheel')).toBe(0);
    expect(frames.queued()).toBe(0);
  });
});
