import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames, trackListeners } from '@/test/activity-kit';
import { PageRankGraphRenderer } from './PageRankGraphRenderer';
import { createEdgeId, createNodeId, createPageRankScore, type PageRankNodeId } from './types';

// As the module's own test file does: the renderer uses m.g and m.circle from the real library.
vi.mock('motion/react', async (importOriginal) => importOriginal());

afterEach(() => {
  vi.unstubAllGlobals();
});

const nodes = ['A', 'B', 'C'].map((label, i) => ({
  id: createNodeId(`node-${i}`),
  label,
  rank: createPageRankScore(1 / 3),
  position: { x: 300 + 80 * i, y: 300 + 40 * (i % 2) },
}));
const edges = [0, 1, 2].map((i) => ({
  id: createEdgeId(`edge-${i}`),
  source: nodes[i]!.id,
  target: nodes[(i + 1) % 3]!.id,
  weight: 1,
}));
const ranks = new Map<PageRankNodeId, ReturnType<typeof createPageRankScore>>(
  nodes.map((n) => [n.id, n.rank]),
);

describe('PageRankGraphRenderer under Activity (E9 A2 row 11)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const listeners = trackListeners(SVGSVGElement.prototype);
    const graph = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PageRankGraphRenderer
          nodes={nodes}
          edges={edges}
          ranks={ranks}
          config={{ width: 800, height: 600, enablePhysics: true }}
        />
      </Activity>
    );
    const { rerender } = render(graph('visible'));
    expect(frames.queued('tick')).toBe(1);
    expect(listeners.count('wheel')).toBe(1);

    act(() => {
      rerender(graph('hidden'));
    });

    expect(frames.queued('tick')).toBe(0);
    expect(listeners.count('wheel')).toBe(0);
  });
});
