/**
 * DijkstraVisualizer: every preset runs from its own start node to its own end
 * node and finds the shortest path, and switching presets moves both markers.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GraphEdge, GraphNode } from './UnifiedGraphRenderer';

/** Props of the most recent renderer render. */
const rendererProps: { current: { nodes: GraphNode[]; edges: GraphEdge[] } | null } = {
  current: null,
};

vi.mock('./UnifiedGraphRenderer', () => ({
  UnifiedGraphRenderer: (props: { nodes: GraphNode[]; edges: GraphEdge[] }) => {
    rendererProps.current = props;
    return null;
  },
}));

const { DijkstraVisualizer, PRESET_GRAPHS, runDijkstra } = await import('./DijkstraVisualizer');

/** Independent reference: Bellman-Ford shortest distance on an undirected graph. */
function bellmanFord(nodes: GraphNode[], edges: GraphEdge[], start: string, end: string): number {
  const dist = new Map(nodes.map((n) => [n.id, n.id === start ? 0 : Infinity]));
  for (let i = 0; i < nodes.length - 1; i++) {
    for (const e of edges) {
      const w = e.weight ?? 1;
      const ds = dist.get(e.source)!;
      const dt = dist.get(e.target)!;
      if (ds + w < dt) dist.set(e.target, ds + w);
      if (dt + w < ds) dist.set(e.source, dt + w);
    }
  }
  return dist.get(end)!;
}

function pathCost(path: string[], edges: GraphEdge[]): number {
  let cost = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const edge = edges.find(
      (e) => (e.source === a && e.target === b) || (e.source === b && e.target === a),
    );
    expect(edge, `edge ${a}-${b}`).toBeDefined();
    cost += edge?.weight ?? 1;
  }
  return cost;
}

describe('Dijkstra presets', () => {
  it('finds the shortest path from each preset start to its end', () => {
    // Hand-checked optima: A-C-D-E = 5, NYC-PHI-DC-ATL-LA = 30, 0..9 = 12.
    const expected = [5, 30, 12];
    PRESET_GRAPHS.forEach((preset, i) => {
      const steps = runDijkstra(preset.nodes, preset.edges, preset.start, preset.end);
      const final = steps.at(-1)!;
      expect(final.finished).toBe(true);
      expect(final.path[0]).toBe(preset.start);
      expect(final.path.at(-1)).toBe(preset.end);
      const reference = bellmanFord(preset.nodes, preset.edges, preset.start, preset.end);
      expect(reference).toBe(expected[i]);
      expect(final.distances.get(preset.end)).toBe(reference);
      expect(pathCost(final.path, preset.edges)).toBe(reference);
    });
  });
});

describe('DijkstraVisualizer', () => {
  it('runs the City Network preset from NYC to LA', () => {
    render(<DijkstraVisualizer />);

    fireEvent.mouseDown(screen.getByRole('tab', { name: '2' }), { button: 0 });

    const nodes = rendererProps.current!.nodes;
    expect(nodes.find((n) => n.id === 'NYC')?.state).toBe('start');
    expect(nodes.find((n) => n.id === 'LA')?.state).toBe('end');

    const stepForward = screen.getByRole('button', { name: 'controls.stepForward' });
    for (let i = 0; i < 100; i++) fireEvent.click(stepForward);

    expect(screen.getByText('Shortest path found! Distance: 30.0')).toBeTruthy();
  });
});
