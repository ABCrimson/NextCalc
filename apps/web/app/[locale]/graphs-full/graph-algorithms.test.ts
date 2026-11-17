import { describe, expect, it } from 'vitest';
import {
  astar,
  bellmanFord,
  bfs,
  buildAdjacency,
  buildDirectedAdjacency,
  dfs,
  dijkstra,
  edgeWeightIssue,
  floydWarshall,
  type GraphEdge,
  type GraphNode,
  parseEdgeWeight,
  tarjanSCC,
  topologicalSort,
} from './graph-algorithms';
import { PRESETS, type PresetId } from './graph-presets';

const presetIds = Object.keys(PRESETS) as PresetId[];

/** Every ordered (start, end) pair of distinct node ids. */
function pairs(nodes: GraphNode[]): Array<[string, string]> {
  return nodes.flatMap((a) =>
    nodes.filter((b) => b.id !== a.id).map((b): [string, string] => [a.id, b.id]),
  );
}

describe('A* shortest path', () => {
  it.each(presetIds)('equals Dijkstra and Floyd-Warshall for every pair on the %s preset', (id) => {
    const { nodes, edges } = PRESETS[id];
    const adj = buildAdjacency(nodes, edges);
    const ids = nodes.map((n) => n.id);
    const all = floydWarshall(adj, ids);
    for (const [s, t] of pairs(nodes)) {
      const d = dijkstra(adj, s, t);
      const a = astar(adj, nodes, s, t);
      const fw = all[ids.indexOf(s)]?.[ids.indexOf(t)];
      expect(a.distance, `${id} ${s}->${t}`).toBe(d.distance);
      expect(d.distance, `${id} ${s}->${t}`).toBe(fw);
    }
  });

  it('finds the cheap detour when distant nodes are joined by low-weight edges', () => {
    // S-M-G costs 1 + 1 = 2 although M is 600 px away; the direct S-G edge costs 5.
    // A pixel-scaled heuristic overestimates h(M) and returns 5.
    const nodes: GraphNode[] = [
      { id: 'S', x: 0, y: 0 },
      { id: 'G', x: 100, y: 0 },
      { id: 'M', x: 0, y: 600 },
    ];
    const edges: GraphEdge[] = [
      { from: 'S', to: 'M', weight: 1 },
      { from: 'M', to: 'G', weight: 1 },
      { from: 'S', to: 'G', weight: 5 },
    ];
    const r = astar(buildAdjacency(nodes, edges), nodes, 'S', 'G');
    expect(r.distance).toBe(2);
    expect(r.path).toEqual(['S', 'M', 'G']);
  });

  it('stays exact with zero-weight edges (heuristic falls back to 0)', () => {
    const nodes: GraphNode[] = [
      { id: 'A', x: 0, y: 0 },
      { id: 'B', x: 500, y: 0 },
      { id: 'C', x: 250, y: 300 },
    ];
    const edges: GraphEdge[] = [
      { from: 'A', to: 'C', weight: 0 },
      { from: 'C', to: 'B', weight: 0 },
      { from: 'A', to: 'B', weight: 1 },
    ];
    expect(astar(buildAdjacency(nodes, edges), nodes, 'A', 'B').distance).toBe(0);
  });

  it('matches Dijkstra on random planar graphs', () => {
    let seed = 7;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    for (let trial = 0; trial < 40; trial++) {
      const nodes: GraphNode[] = Array.from({ length: 8 }, (_, i) => ({
        id: String.fromCharCode(65 + i),
        x: Math.round(rand() * 540),
        y: Math.round(rand() * 340),
      }));
      const edges: GraphEdge[] = [];
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          if (a && b && rand() < 0.4) {
            edges.push({ from: a.id, to: b.id, weight: Math.round(rand() * 9) + 1 });
          }
        }
      }
      const adj = buildAdjacency(nodes, edges);
      for (const [s, t] of pairs(nodes)) {
        expect(astar(adj, nodes, s, t).distance).toBe(dijkstra(adj, s, t).distance);
      }
    }
  });
});

describe('preset sanity (closed-form values)', () => {
  it('weighted-network S->T costs 10 via S-B-D-E-T', () => {
    // Hand enumeration: S-A-C-E-T 13, S-B-A-C-E-T 12, S-B-D-C-E-T 11, S-B-D-E-T 10.
    const { nodes, edges } = PRESETS['weighted-network'];
    const adj = buildAdjacency(nodes, edges);
    expect(dijkstra(adj, 'S', 'T')).toEqual({ path: ['S', 'B', 'D', 'E', 'T'], distance: 10 });
    expect(astar(adj, nodes, 'S', 'T')).toEqual({ path: ['S', 'B', 'D', 'E', 'T'], distance: 10 });
  });

  it('grid-3x3 corner to corner is the Manhattan distance 4', () => {
    const { nodes, edges } = PRESETS['grid-3x3'];
    expect(astar(buildAdjacency(nodes, edges), nodes, 'A', 'I').distance).toBe(4);
  });

  it('traversals, Bellman-Ford, topological order and SCCs on presets', () => {
    const tree = PRESETS['binary-tree'];
    const treeAdj = buildAdjacency(tree.nodes, tree.edges);
    expect(bfs(treeAdj, 'A')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(dfs(treeAdj, 'A')).toEqual(['A', 'B', 'D', 'E', 'C', 'F', 'G']);

    const path = PRESETS['simple-path'];
    const bf = bellmanFord(
      buildAdjacency(path.nodes, path.edges),
      path.nodes.map((n) => n.id),
      path.edges,
      'A',
      'E',
    );
    expect(bf).toEqual({ path: ['A', 'B', 'C', 'D', 'E'], distance: 10, hasNegativeCycle: false });

    const dag = PRESETS.dag;
    const dagIds = dag.nodes.map((n) => n.id);
    const topo = topologicalSort(buildDirectedAdjacency(dag.nodes, dag.edges), dagIds);
    expect(topo.hasCycle).toBe(false);
    for (const e of dag.edges) {
      expect(topo.order.indexOf(e.from)).toBeLessThan(topo.order.indexOf(e.to));
    }
    const sccs = tarjanSCC(buildDirectedAdjacency(dag.nodes, dag.edges), dagIds);
    expect(sccs).toHaveLength(dagIds.length);
  });
});

describe('parseEdgeWeight', () => {
  it('keeps 0, negatives and decimals instead of coercing them to 1', () => {
    expect(parseEdgeWeight('0')).toBe(0);
    expect(parseEdgeWeight('-3')).toBe(-3);
    expect(parseEdgeWeight('2.5')).toBe(2.5);
  });

  it('returns null for empty, partial or non-finite input', () => {
    expect(parseEdgeWeight('')).toBeNull();
    expect(parseEdgeWeight('  ')).toBeNull();
    expect(parseEdgeWeight('-')).toBeNull();
    expect(parseEdgeWeight('abc')).toBeNull();
    expect(parseEdgeWeight('Infinity')).toBeNull();
  });
});

describe('edgeWeightIssue', () => {
  const neg: GraphEdge[] = [
    { from: 'A', to: 'B', weight: 2 },
    { from: 'B', to: 'C', weight: -1 },
  ];
  const nonNeg: GraphEdge[] = [
    { from: 'A', to: 'B', weight: 0 },
    { from: 'B', to: 'C', weight: 4 },
  ];

  it('rejects negative weights for Dijkstra and A*', () => {
    expect(edgeWeightIssue('dijkstra', neg)).toBe('negative');
    expect(edgeWeightIssue('astar', neg)).toBe('negative');
  });

  it('allows directed negative weights where the algorithm supports them', () => {
    const directedNeg = neg.map((e) => ({ ...e, directed: true }));
    for (const algo of ['bellman-ford', 'floyd', 'kruskal', 'prim', 'bfs'] as const) {
      expect(edgeWeightIssue(algo, directedNeg)).toBeNull();
    }
  });

  it('flags an undirected negative edge for Bellman-Ford and Floyd-Warshall', () => {
    const undirected: GraphEdge[] = [
      { from: 'S', to: 'A', weight: 1 },
      { from: 'A', to: 'B', weight: -1 },
    ];
    expect(edgeWeightIssue('floyd', undirected)).toBe('negative-undirected');
    expect(edgeWeightIssue('bellman-ford', undirected)).toBe('negative-undirected');
  });

  it('allows zero weights everywhere', () => {
    expect(edgeWeightIssue('dijkstra', nonNeg)).toBeNull();
    expect(edgeWeightIssue('astar', nonNeg)).toBeNull();
  });
});

describe('bellmanFord', () => {
  function run(nodes: string[], edges: GraphEdge[], start: string, end: string) {
    const graphNodes = nodes.map((id) => ({ id, x: 0, y: 0 }));
    return bellmanFord(buildAdjacency(graphNodes, edges), nodes, edges, start, end);
  }

  it('respects edge direction on the DAG preset with a negative edge B->E', () => {
    const dag = PRESETS.dag;
    const edges: GraphEdge[] = [...dag.edges, { from: 'B', to: 'E', weight: -1, directed: true }];
    // Paths A->F: A-B-D-F = 6, A-C-E-F = 7, A-B-E-F = 1 - 1 + 4 = 4.
    expect(
      run(
        dag.nodes.map((n) => n.id),
        edges,
        'A',
        'F',
      ),
    ).toEqual({
      path: ['A', 'B', 'E', 'F'],
      distance: 4,
      hasNegativeCycle: false,
    });
  });

  it('reports no negative cycle on a positive-total directed 3-cycle', () => {
    // A->B 5, B->C -3, C->A 1: cycle weight 3 > 0, so A->B is the direct edge, 5.
    const edges: GraphEdge[] = [
      { from: 'A', to: 'B', weight: 5, directed: true },
      { from: 'B', to: 'C', weight: -3, directed: true },
      { from: 'C', to: 'A', weight: 1, directed: true },
    ];
    expect(run(['A', 'B', 'C'], edges, 'A', 'B')).toEqual({
      path: ['A', 'B'],
      distance: 5,
      hasNegativeCycle: false,
    });
  });

  it('terminates on an undirected negative edge, reporting a negative cycle and no path', () => {
    // An undirected edge of weight -1 is a 2-cycle A-B-A of weight -2.
    const edges: GraphEdge[] = [
      { from: 'S', to: 'A', weight: 1 },
      { from: 'A', to: 'B', weight: -1 },
    ];
    const r = run(['S', 'A', 'B'], edges, 'S', 'B');
    expect(r.hasNegativeCycle).toBe(true);
    expect(r.path).toEqual([]);
  });
});
