/**
 * graph-algorithms: every preset of the four graph visualizers reaches its
 * goal, checked against independent reference algorithms.
 */

import { describe, expect, it } from 'vitest';
import {
  ASTAR_SCENARIOS,
  DIJKSTRA_PRESETS,
  generateGridGraph,
  HEURISTIC_TYPES,
  MST_PRESETS,
  runAStar,
  runDijkstra,
  runKruskal,
  runTraversal,
  TRAVERSAL_PRESETS,
} from './graph-algorithms';
import type { GraphEdge, GraphNode } from './UnifiedGraphRenderer';

/** Reference single-source shortest distances by Bellman-Ford relaxation. */
function bellmanFord(nodes: GraphNode[], edges: GraphEdge[], start: string): Map<string, number> {
  const dist = new Map(nodes.map((n) => [n.id, n.id === start ? 0 : Infinity]));
  for (let i = 0; i < nodes.length - 1; i++) {
    for (const e of edges) {
      const w = e.weight ?? 1;
      const ds = dist.get(e.source)!;
      const dt = dist.get(e.target)!;
      if (ds + w < dt) dist.set(e.target, ds + w);
      if (!e.directed && dt + w < ds) dist.set(e.source, dt + w);
    }
  }
  return dist;
}

/** Sum of edge weights along `path`; fails if two consecutive nodes share no edge. */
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

/** Nodes reachable from `start` along edge direction (fixed-point closure). */
function reachable(edges: GraphEdge[], start: string): Set<string> {
  const seen = new Set([start]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of edges) {
      if (seen.has(e.source) && !seen.has(e.target)) {
        seen.add(e.target);
        grew = true;
      }
    }
  }
  return seen;
}

/** Brute-force minimum spanning tree weight over every (n - 1)-edge subset. */
function bruteForceMstWeight(nodes: GraphNode[], edges: GraphEdge[]): number {
  const k = nodes.length - 1;
  let best = Infinity;
  const choose = (from: number, picked: GraphEdge[]) => {
    if (picked.length === k) {
      const root = new Map(nodes.map((n) => [n.id, n.id]));
      const find = (x: string): string => {
        const p = root.get(x)!;
        return p === x ? x : find(p);
      };
      for (const e of picked) {
        const a = find(e.source);
        const b = find(e.target);
        if (a === b) return; // cycle: not a tree
        root.set(a, b);
      }
      best = Math.min(
        best,
        picked.reduce((s, e) => s + (e.weight ?? 0), 0),
      );
      return;
    }
    for (let i = from; i <= edges.length - (k - picked.length); i++) {
      choose(i + 1, [...picked, edges[i]!]);
    }
  };
  choose(0, []);
  return best;
}

describe('A* scenarios', () => {
  for (const scenario of ASTAR_SCENARIOS) {
    for (const heuristic of HEURISTIC_TYPES) {
      it(`${scenario.key} with ${heuristic} ends on a shortest path from start to goal`, () => {
        const { nodes, edges } = generateGridGraph(
          scenario.rows,
          scenario.cols,
          scenario.obstacles,
        );
        const final = runAStar(nodes, edges, scenario.start, scenario.end, heuristic).at(-1)!;

        expect(final.finished).toBe(true);
        expect(final.path[0]).toBe(scenario.start);
        expect(final.path.at(-1)).toBe(scenario.end);
        // Every heuristic is admissible on a unit 4-connected grid, so the path is optimal.
        const optimum = bellmanFord(nodes, edges, scenario.start).get(scenario.end);
        expect(pathCost(final.path, edges)).toBe(optimum);
        expect(final.gScore.get(scenario.end)).toBe(optimum);
      });
    }
  }

  it('emits each undirected grid edge once', () => {
    // 2×3 grid: 2 rows × 2 horizontal + 3 vertical = 7 edges.
    const { nodes, edges } = generateGridGraph(2, 3);
    expect(nodes).toHaveLength(6);
    expect(edges).toHaveLength(7);
  });
});

describe('Dijkstra presets', () => {
  for (const preset of DIJKSTRA_PRESETS) {
    it(`${preset.key} ends with a shortest path and Bellman-Ford distances`, () => {
      const final = runDijkstra(preset.nodes, preset.edges, preset.start, preset.end).at(-1)!;
      const reference = bellmanFord(preset.nodes, preset.edges, preset.start);

      expect(final.finished).toBe(true);
      expect(final.path[0]).toBe(preset.start);
      expect(final.path.at(-1)).toBe(preset.end);
      expect(pathCost(final.path, preset.edges)).toBe(reference.get(preset.end));
      // Dijkstra stops at the goal; every node it settled holds its final distance.
      expect(final.visited.size).toBeGreaterThan(0);
      for (const id of final.visited) {
        expect(final.distances.get(id), id).toBe(reference.get(id));
      }
    });
  }
});

describe('traversal presets', () => {
  for (const preset of TRAVERSAL_PRESETS) {
    for (const type of ['bfs', 'dfs'] as const) {
      it(`${type} on ${preset.key} visits every reachable node exactly once`, () => {
        const steps = runTraversal(type, preset.edges, preset.start);
        const final = steps.at(-1)!;
        const expected = reachable(preset.edges, preset.start);

        expect(final.finished).toBe(true);
        expect(final.order[0]).toBe(preset.start);
        expect(new Set(final.order).size).toBe(final.order.length);
        expect(new Set(final.order)).toEqual(expected);
        // One state per visit plus the final one.
        expect(steps).toHaveLength(expected.size + 1);
      });
    }

    it(`bfs on ${preset.key} visits nodes in nondecreasing level order`, () => {
      const levels = runTraversal('bfs', preset.edges, preset.start)
        .filter((s) => !s.finished)
        .map((s) => s.level ?? -1);
      expect(levels[0]).toBe(0);
      expect(levels).toEqual(levels.toSorted((a, b) => a - b));
    });
  }
});

describe('MST presets', () => {
  for (const preset of MST_PRESETS) {
    it(`${preset.key} ends with n - 1 edges of minimum total weight`, () => {
      const final = runKruskal(preset.nodes, preset.edges).at(-1)!;
      const chosen = preset.edges.filter((e) => final.mstEdges.has(e.id));

      expect(final.finished).toBe(true);
      expect(final.mstEdges.size).toBe(preset.nodes.length - 1);
      expect(final.totalWeight).toBe(chosen.reduce((s, e) => s + (e.weight ?? 0), 0));
      expect(final.totalWeight).toBe(bruteForceMstWeight(preset.nodes, preset.edges));
    });
  }
});
