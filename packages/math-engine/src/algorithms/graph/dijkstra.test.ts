/**
 * Tests for A* reopening and Floyd-Warshall edge handling.
 */

import { describe, expect, it } from 'vitest';
import {
  aStarSearch,
  bellmanFord,
  createGraph,
  floydWarshall,
  reconstructFloydWarshallPath,
} from './dijkstra';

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
