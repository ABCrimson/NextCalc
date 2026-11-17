/**
 * DijkstraVisualizer: every preset runs from its own start node to its own end
 * node and finds the shortest path, and switching presets moves both markers.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GraphEdge, GraphNode } from './UnifiedGraphRenderer';

/** Props of the most recent renderer render. */
const rendererProps: {
  current: {
    nodes: GraphNode[];
    edges: GraphEdge[];
    ariaLabel?: string;
    ariaDescribedBy?: string;
  } | null;
} = {
  current: null,
};

vi.mock('./UnifiedGraphRenderer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./UnifiedGraphRenderer')>()),
  UnifiedGraphRenderer: (props: {
    nodes: GraphNode[];
    edges: GraphEdge[];
    ariaLabel?: string;
    ariaDescribedBy?: string;
  }) => {
    rendererProps.current = props;
    return null;
  },
}));

const { DijkstraVisualizer } = await import('./DijkstraVisualizer');
const { DIJKSTRA_PRESETS, runDijkstra } = await import('./graph-algorithms');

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
    DIJKSTRA_PRESETS.forEach((preset, i) => {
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

    fireEvent.click(screen.getByRole('radio', { name: 'dijkstra.viz.presets.cityNetwork.name' }));

    const nodes = rendererProps.current!.nodes;
    expect(nodes.find((n) => n.id === 'NYC')?.state).toBe('start');
    expect(nodes.find((n) => n.id === 'LA')?.state).toBe('end');

    const stepForward = screen.getByRole('button', { name: 'controls.stepForward' });
    for (let i = 0; i < 100; i++) fireEvent.click(stepForward);

    expect(screen.getByRole('status').textContent).toBe('dijkstra.viz.pathFound:{"distance":30}');
    expect(screen.getAllByText('dijkstra.viz.pathFound:{"distance":30}')).toHaveLength(2);
  });

  it('paints a discovered but unsettled node as frontier', () => {
    render(<DijkstraVisualizer />);
    fireEvent.click(screen.getByRole('button', { name: 'controls.stepForward' }));

    const preset = DIJKSTRA_PRESETS[0];
    const step = runDijkstra(preset.nodes, preset.edges, preset.start, preset.end)[1]!;
    const expected = preset.nodes
      .filter(
        (n) =>
          n.id !== preset.start &&
          n.id !== preset.end &&
          n.id !== step.current &&
          !step.visited.has(n.id) &&
          Number.isFinite(step.distances.get(n.id)),
      )
      .map((n) => n.id);
    expect(expected.length).toBeGreaterThan(0);
    const states = new Map(rendererProps.current?.nodes.map((n) => [n.id, n.state]));
    for (const id of expected) expect(states.get(id)).toBe('frontier');
    expect(screen.getByRole('list', { name: 'legend.label' })).toBeTruthy();
  });

  it('names its sliders and every preset radio', () => {
    render(<DijkstraVisualizer />);

    expect(screen.getByRole('slider', { name: 'player.stepDelay' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'player.progress' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'player.graphPreset' })).toBeTruthy();
    for (const radio of screen.getAllByRole('radio')) {
      // A preset picker controls no panel: no aria-controls pointing at an unmounted id
      expect(radio).not.toHaveAttribute('aria-controls');
      expect(radio.getAttribute('aria-label')).toMatch(/^dijkstra\.viz\.presets\.\w+\.name$/);
    }
  });

  it('announces the step in a polite status region after Step forward', () => {
    render(<DijkstraVisualizer />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    const before = status.textContent;

    fireEvent.click(screen.getByRole('button', { name: 'controls.stepForward' }));

    expect(status.textContent).not.toBe(before);
    expect(rendererProps.current?.ariaLabel).toBe('dijkstra.viz.canvasLabel');
    expect(document.getElementById(rendererProps.current?.ariaDescribedBy ?? '')?.textContent).toBe(
      'dijkstra.viz.instructions',
    );
  });
});
