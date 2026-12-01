/**
 * Tests for A* reopening, Floyd-Warshall edge handling, and the seeded
 * agreement properties: dijkstra and bellmanFord give the same distances on
 * non-negative graphs, and floydWarshall's row s equals bellmanFord from s.
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  aStarSearch,
  bellmanFord,
  createGraph,
  dijkstra,
  floydWarshall,
  type GraphEdge,
  reconstructFloydWarshallPath,
  type WeightedGraph,
} from './dijkstra';

/** Random directed graph on vertices 0..V-1 (V in 1..12) with non-negative integer weights */
const nonNegativeGraph = fc.integer({ min: 1, max: 12 }).chain((numVertices) =>
  fc.record({
    numVertices: fc.constant(numVertices),
    edges: fc.array(
      fc.record({
        from: fc.integer({ min: 0, max: numVertices - 1 }),
        to: fc.integer({ min: 0, max: numVertices - 1 }),
        weight: fc.integer({ min: 0, max: 50 }),
      }),
      { maxLength: numVertices * numVertices },
    ),
  }),
);

/** Adjacency list in which every vertex is a key, so Bellman-Ford sees isolated vertices too */
function buildGraph(numVertices: number, edges: ReadonlyArray<GraphEdge>): WeightedGraph {
  const graph = new Map<number, GraphEdge[]>();
  for (let v = 0; v < numVertices; v++) graph.set(v, []);
  for (const edge of edges) graph.get(edge.from)?.push(edge);
  return graph;
}

describe('shortest paths agree on non-negative graphs', () => {
  it('dijkstra and bellmanFord give the same distances from every source', async () => {
    await fc.assert(
      fc.property(nonNegativeGraph, ({ numVertices, edges }) => {
        const graph = buildGraph(numVertices, edges);
        for (let s = 0; s < numVertices; s++) {
          const d = dijkstra(graph, s).distances;
          const bf = bellmanFord(graph, s);
          expect(bf.hasNegativeCycle).toBe(false);
          for (let v = 0; v < numVertices; v++) {
            expect(d.get(v) ?? Infinity).toBe(bf.distances.get(v) ?? Infinity);
          }
        }
      }),
      { seed: 20261116, numRuns: 200 },
    );
  });

  it("floydWarshall's row s equals bellmanFord from s", async () => {
    await fc.assert(
      fc.property(nonNegativeGraph, ({ numVertices, edges }) => {
        const graph = buildGraph(numVertices, edges);
        const fw = floydWarshall(graph, numVertices);
        expect(fw.hasNegativeCycle).toBe(false);
        for (let s = 0; s < numVertices; s++) {
          const bf = bellmanFord(graph, s);
          const row = fw.distances[s];
          expect(row).toHaveLength(numVertices);
          for (let v = 0; v < numVertices; v++) {
            const expected = bf.distances.get(v) ?? Infinity;
            expect(row?.[v]).toBe(expected);
            // A finite distance reconstructs into a path whose edge weights sum to it
            const path = reconstructFloydWarshallPath(fw.next, s, v);
            if (s !== v && Number.isFinite(expected)) {
              expect(path[0]).toBe(s);
              expect(path.at(-1)).toBe(v);
              let length = 0;
              for (let i = 1; i < path.length; i++) {
                const from = path[i - 1];
                const to = path[i];
                const cheapest = Math.min(
                  ...edges.filter((e) => e.from === from && e.to === to).map((e) => e.weight),
                );
                length += cheapest;
              }
              expect(length).toBe(expected);
            } else if (s !== v) {
              expect(path).toEqual([]);
            }
          }
        }
      }),
      { seed: 20261116, numRuns: 200 },
    );
  });
});

describe('aStarSearch', () => {
  it('finds the optimum with an admissible but inconsistent heuristic', () => {
    // Optimum 0-1-2-3 costs 1 + 1 + 5 = 7; 0-2-3 costs 4 + 5 = 9.
    // h(1) = 6 equals the true distance 1 -> 3, so h is admissible, but
    // h(1) > w(1,2) + h(2) = 1 makes it inconsistent: node 2 is closed with
    // g = 4 before the cheaper g = 2 via node 1 is found.
    const graph = createGraph([
      { from: 0, to: 1, weight: 1 },
      { from: 0, to: 2, weight: 4 },
      { from: 1, to: 2, weight: 1 },
      { from: 2, to: 3, weight: 5 },
    ]);
    const h: Record<number, number> = { 0: 0, 1: 6, 2: 0, 3: 0 };
    const result = aStarSearch(graph, 0, 3, (v) => h[v] ?? 0);
    expect(result.distance).toBe(7);
    expect(result.path).toEqual([0, 1, 2, 3]);
  });

  it('agrees with the zero heuristic (Dijkstra) on a small graph', () => {
    const graph = createGraph([
      { from: 0, to: 1, weight: 4 },
      { from: 0, to: 2, weight: 1 },
      { from: 2, to: 1, weight: 2 },
      { from: 1, to: 3, weight: 1 },
      { from: 2, to: 3, weight: 5 },
    ]);
    const result = aStarSearch(graph, 0, 3, () => 0);
    expect(result.distance).toBe(4);
    expect(result.path).toEqual([0, 2, 1, 3]);
  });

  it('throws RangeError on a negative edge instead of looping on a negative cycle', () => {
    // 1 -> 2 -> 1 is a cycle of weight -2 reachable from 0; without the guard
    // the relax loop reopens 1 and 2 forever.
    const graph = createGraph([
      { from: 0, to: 1, weight: 1 },
      { from: 1, to: 2, weight: -3 },
      { from: 2, to: 1, weight: 1 },
      { from: 0, to: 3, weight: 100 },
    ]);
    expect(() => aStarSearch(graph, 0, 3, () => 0)).toThrow(RangeError);
  });
});

describe('floydWarshall', () => {
  it('keeps the cheapest of parallel edges', () => {
    const graph = createGraph([
      { from: 0, to: 1, weight: 1 },
      { from: 0, to: 1, weight: 5 },
    ]);
    const result = floydWarshall(graph, 2);
    expect(result.distances[0]?.[1]).toBe(1);
    expect(result.hasNegativeCycle).toBe(false);
  });

  it('keeps the diagonal at 0 under a positive self-loop', () => {
    const graph = createGraph([
      { from: 0, to: 0, weight: 3 },
      { from: 0, to: 1, weight: 2 },
    ]);
    const result = floydWarshall(graph, 2);
    expect(result.distances[0]?.[0]).toBe(0);
    expect(result.distances[0]?.[1]).toBe(2);
    expect(reconstructFloydWarshallPath(result.next, 0, 1)).toEqual([0, 1]);
  });

  it('ignores edges with an endpoint outside 0..numVertices-1', () => {
    // In a flat 3x3 matrix, 0 -> 3 would land on row 1, column 0
    const graph = createGraph([
      { from: 0, to: 3, weight: 1 },
      { from: 5, to: 0, weight: 1 },
      { from: 0, to: 1, weight: 2 },
    ]);
    const result = floydWarshall(graph, 3);
    expect(result.distances).toEqual([
      [0, 2, Infinity],
      [Infinity, 0, Infinity],
      [Infinity, Infinity, 0],
    ]);
    expect(result.next).toEqual([
      [null, 1, null],
      [null, null, null],
      [null, null, null],
    ]);
  });

  it('reports a negative cycle and agrees with Bellman-Ford', () => {
    const graph = createGraph([
      { from: 0, to: 1, weight: 1 },
      { from: 1, to: 2, weight: -3 },
      { from: 2, to: 1, weight: 1 },
      { from: 2, to: 3, weight: 1 },
      { from: 3, to: 3, weight: 0 },
    ]);
    const result = floydWarshall(graph, 4);
    expect(result.hasNegativeCycle).toBe(true);
    expect(bellmanFord(graph, 0).hasNegativeCycle).toBe(true);
  });

  it('flags a negative self-loop as a negative cycle', () => {
    const graph = createGraph([{ from: 0, to: 0, weight: -1 }]);
    const result = floydWarshall(graph, 1);
    expect(result.hasNegativeCycle).toBe(true);
  });

  it('terminates path reconstruction on a cyclic next matrix', () => {
    // A next matrix whose walk from 0 towards 2 cycles 0 -> 1 -> 0 forever.
    const next = [
      [null, 1, 1],
      [0, null, 0],
      [null, null, null],
    ];
    expect(reconstructFloydWarshallPath(next, 0, 2)).toEqual([]);
  });

  it('reconstructs shortest paths on a graph without negative cycles', () => {
    const graph = createGraph([
      { from: 0, to: 1, weight: 4 },
      { from: 0, to: 2, weight: 1 },
      { from: 2, to: 1, weight: 2 },
      { from: 1, to: 3, weight: 1 },
      { from: 2, to: 3, weight: 5 },
    ]);
    const result = floydWarshall(graph, 4);
    expect(result.distances[0]?.[3]).toBe(4);
    expect(reconstructFloydWarshallPath(result.next, 0, 3)).toEqual([0, 2, 1, 3]);
    expect(result.hasNegativeCycle).toBe(false);
  });
});
