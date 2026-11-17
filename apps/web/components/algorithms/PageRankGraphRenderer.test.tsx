/**
 * PageRankGraphRenderer: the physics loop stops once the layout settles, and the
 * background grid is one pattern fill rather than a thousand circles.
 */

import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageRankGraphRenderer } from './PageRankGraphRenderer';
import { createEdgeId, createNodeId, createPageRankScore, type PageRankNodeId } from './types';

// The global setup mocks motion without SVG elements; this renderer uses m.g and m.circle.
vi.mock('motion/react', async (importOriginal) => importOriginal());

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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('PageRankGraphRenderer', () => {
  it('stops scheduling frames once the force layout has settled', () => {
    render(
      <PageRankGraphRenderer
        nodes={nodes}
        edges={edges}
        ranks={ranks}
        config={{ width: 800, height: 600, enablePhysics: true }}
      />,
    );
    expect(vi.getTimerCount()).toBe(1);

    // Ten simulated minutes at 60 fps is far beyond the settling time.
    act(() => {
      for (let i = 0; i < 36_000 && vi.getTimerCount() > 0; i++) vi.advanceTimersToNextFrame();
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('schedules no frames when physics is disabled', () => {
    render(
      <PageRankGraphRenderer
        nodes={nodes}
        edges={edges}
        ranks={ranks}
        config={{ width: 800, height: 600, enablePhysics: false }}
      />,
    );
    expect(vi.getTimerCount()).toBe(0);
  });

  it('draws the dot grid as a single pattern fill', () => {
    const { container } = render(
      <PageRankGraphRenderer
        nodes={nodes}
        edges={edges}
        ranks={ranks}
        config={{ width: 800, height: 600, enablePhysics: false }}
      />,
    );
    const pattern = container.querySelector('pattern');
    expect(pattern).not.toBeNull();
    // SVG clips pattern content to the tile, so the whole dot must lie inside it.
    const dot = pattern?.querySelector('circle');
    expect(dot).not.toBeNull();
    const width = Number(pattern?.getAttribute('width'));
    const height = Number(pattern?.getAttribute('height'));
    const cx = Number(dot?.getAttribute('cx'));
    const cy = Number(dot?.getAttribute('cy'));
    const r = Number(dot?.getAttribute('r'));
    expect(cx - r).toBeGreaterThanOrEqual(0);
    expect(cx + r).toBeLessThanOrEqual(width);
    expect(cy - r).toBeGreaterThanOrEqual(0);
    expect(cy + r).toBeLessThanOrEqual(height);
    // Three nodes draw two circles each (halo and body); the grid adds one inside the pattern.
    expect(container.querySelectorAll('circle').length).toBeLessThanOrEqual(nodes.length * 2 + 1);
  });
});

describe('PageRankGraphRenderer interaction', () => {
  it('registers a non-passive native wheel listener on the svg', () => {
    const addSpy = vi.spyOn(SVGSVGElement.prototype, 'addEventListener');
    const { container } = render(
      <PageRankGraphRenderer
        nodes={nodes}
        edges={edges}
        ranks={ranks}
        config={{ width: 800, height: 600, enablePhysics: false }}
      />,
    );
    expect(addSpy.mock.calls.find(([type]) => type === 'wheel')?.[2]).toMatchObject({
      passive: false,
    });
    const wheel = new WheelEvent('wheel', { deltaY: 100, cancelable: true, bubbles: true });
    act(() => {
      container.querySelector('svg')?.dispatchEvent(wheel);
    });
    expect(wheel.defaultPrevented).toBe(true);
    addSpy.mockRestore();
  });

  it('reports a dragged position once, on release, not on every pointer move', () => {
    const onNodePositionUpdate = vi.fn();
    const { container } = render(
      <PageRankGraphRenderer
        nodes={nodes}
        edges={edges}
        ranks={ranks}
        config={{ width: 800, height: 600, enablePhysics: false }}
        onNodePositionUpdate={onNodePositionUpdate}
      />,
    );
    const svg = container.querySelector('svg') as SVGSVGElement;
    svg.setPointerCapture = () => undefined;
    svg.releasePointerCapture = () => undefined;
    // The test DOM has no SVG screen matrix: client coordinates are SVG coordinates.
    svg.createSVGPoint = () =>
      ({
        x: 0,
        y: 0,
        matrixTransform(this: { x: number; y: number }) {
          return { x: this.x, y: this.y };
        },
      }) as unknown as SVGPoint;
    svg.getScreenCTM = () => ({ inverse: () => ({}) }) as unknown as DOMMatrix;
    const target = container.querySelector('[data-node-id]') as SVGElement;

    fireEvent.pointerDown(target, { clientX: 300, clientY: 300, pointerId: 1 });
    for (const x of [310, 320, 330]) {
      fireEvent.pointerMove(svg, { clientX: x, clientY: 305, pointerId: 1 });
    }
    expect(onNodePositionUpdate).not.toHaveBeenCalled();
    fireEvent.pointerUp(svg, { pointerId: 1 });
    expect(onNodePositionUpdate).toHaveBeenCalledTimes(1);
    expect(onNodePositionUpdate).toHaveBeenCalledWith(nodes[0]!.id, { x: 330, y: 305 });
  });

  it('makes each node a keyboard-selectable button', () => {
    const onInteraction = vi.fn();
    const { container } = render(
      <PageRankGraphRenderer
        nodes={nodes}
        edges={edges}
        ranks={ranks}
        config={{ width: 800, height: 600, enablePhysics: false }}
        onInteraction={onInteraction}
      />,
    );
    const buttons = container.querySelectorAll('g[role="button"]');
    expect(buttons).toHaveLength(nodes.length);
    expect(buttons[1]?.getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(buttons[1] as Element, { key: 'Enter' });
    expect(onInteraction).toHaveBeenCalledWith({ type: 'click', nodeId: nodes[1]!.id });
  });

  it('places a node at its new model position when the model position changes', () => {
    const id = createNodeId('node-0');
    const at = (x: number, y: number) => [
      { id, label: 'A', rank: createPageRankScore(1), position: { x, y } },
    ];
    const config = { width: 800, height: 600, enablePhysics: false };
    const ranksOne = new Map([[id, createPageRankScore(1)]]);
    const { container, rerender } = render(
      <PageRankGraphRenderer nodes={at(100, 100)} edges={[]} ranks={ranksOne} config={config} />,
    );
    expect(container.querySelector('circle[cx="100"][cy="100"]')).not.toBeNull();
    rerender(
      <PageRankGraphRenderer nodes={at(400, 300)} edges={[]} ranks={ranksOne} config={config} />,
    );
    expect(container.querySelector('circle[cx="400"][cy="300"]')).not.toBeNull();
    expect(container.querySelector('circle[cx="100"][cy="100"]')).toBeNull();
  });

  it('keeps the simulated position while the model position is unchanged', () => {
    const pair = ['a', 'b'].map((key, i) => ({
      id: createNodeId(`pair-${key}`),
      label: key,
      rank: createPageRankScore(0.5),
      position: { x: 400 + 10 * i, y: 300 },
    }));
    const pairRanks = new Map(pair.map((n) => [n.id, n.rank]));
    const config = { width: 800, height: 600, enablePhysics: true };
    const { container, rerender } = render(
      <PageRankGraphRenderer nodes={pair} edges={[]} ranks={pairRanks} config={config} />,
    );
    act(() => {
      vi.advanceTimersByTime(16 * 8);
    });
    const firstX = (): string | null =>
      container.querySelector(`[data-node-id="${pair[0]!.id}"] circle`)?.getAttribute('cx') ?? null;
    const simulatedX = firstX();
    expect(simulatedX).not.toBeNull();
    expect(simulatedX).not.toBe('400');
    rerender(
      <PageRankGraphRenderer
        nodes={pair.map((n) => ({ ...n }))}
        edges={[]}
        ranks={pairRanks}
        config={config}
      />,
    );
    expect(firstX()).toBe(simulatedX);
  });
});

describe('PageRankGraphRenderer ids', () => {
  const config = { width: 800, height: 600, enablePhysics: false };

  it('gives two renderers disjoint defs ids and resolves every url(#id) inside its own svg', () => {
    const { container } = render(
      <>
        <PageRankGraphRenderer nodes={nodes} edges={edges} ranks={ranks} config={config} />
        <PageRankGraphRenderer nodes={nodes} edges={edges} ranks={ranks} config={config} />
      </>,
    );
    const ids = Array.from(container.querySelectorAll('[id]')).map((el) => el.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    for (const svg of Array.from(container.querySelectorAll('svg'))) {
      const own = new Set(Array.from(svg.querySelectorAll('[id]')).map((el) => el.id));
      const refs = Array.from(svg.querySelectorAll('*')).flatMap((el) =>
        ['fill', 'filter', 'marker-end']
          .map((a) => el.getAttribute(a)?.match(/^url\(#(.+)\)$/)?.[1])
          .filter((r): r is string => r !== undefined),
      );
      expect(refs.length).toBeGreaterThan(0);
      for (const ref of refs) expect(own.has(ref)).toBe(true);
    }
  });

  it('keeps markers distinct for edges whose source-target keys would collide', () => {
    const a = createNodeId('node-1');
    const b = createNodeId('2');
    const c = createNodeId('node');
    const d = createNodeId('1-2');
    const ambiguous = [
      { id: createEdgeId('e1'), source: a, target: b, weight: 1 },
      { id: createEdgeId('e2'), source: c, target: d, weight: 1 },
    ];
    const four = [a, b, c, d].map((id, i) => ({
      id,
      label: String(i),
      rank: createPageRankScore(0.25),
      position: { x: 100 * i, y: 100 },
    }));
    const { container } = render(
      <PageRankGraphRenderer
        nodes={four}
        edges={ambiguous}
        ranks={new Map(four.map((n) => [n.id, n.rank]))}
        config={config}
      />,
    );
    expect(container.querySelectorAll('marker')).toHaveLength(2);
    const markerIds = Array.from(container.querySelectorAll('marker')).map((el) => el.id);
    expect(new Set(markerIds).size).toBe(2);
  });
});

describe('PageRankGraphRenderer pinned node', () => {
  it('keeps repelling the other nodes while a node is held by the pointer', () => {
    const pair = ['a', 'b'].map((key, i) => ({
      id: createNodeId(`pin-${key}`),
      label: key,
      rank: createPageRankScore(0.5),
      position: { x: 400 + 10 * i, y: 300 },
    }));
    const pairRanks = new Map(pair.map((n) => [n.id, n.rank]));
    const { container } = render(
      <PageRankGraphRenderer
        nodes={pair}
        edges={[]}
        ranks={pairRanks}
        config={{ width: 800, height: 600, enablePhysics: true }}
      />,
    );
    const svg = container.querySelector('svg') as SVGSVGElement;
    svg.setPointerCapture = () => undefined;
    svg.releasePointerCapture = () => undefined;
    const cx = (key: string): number =>
      Number(container.querySelector(`[data-node-id="pin-${key}"] circle`)?.getAttribute('cx'));

    // Pin the first node (the lower index of the pair) before the layout moves at all.
    fireEvent.pointerDown(container.querySelector('[data-node-id="pin-a"]') as SVGElement, {
      clientX: 400,
      clientY: 300,
      pointerId: 1,
    });
    act(() => {
      vi.advanceTimersByTime(16 * 12);
    });
    expect(cx('a')).toBe(400);
    // The grab cursor is a CSS rule, so it follows the press without a re-render.
    expect(svg.getAttribute('class')).toContain('active:cursor-grabbing');
    expect(svg.style.cursor).toBe('');
    // The free node is pushed away from the pinned one, not pulled towards the centre.
    expect(cx('b')).toBeGreaterThan(410);
  });
});
