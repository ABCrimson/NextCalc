/**
 * Input validation, parallel-edge handling, TSP completeness and max-flow edge
 * attribution for the graph-theory algorithms.
 */

import { describe, expect, it } from 'vitest';
import {
  type Graph,
  GraphValidationError,
  graphColoring,
  hasCycleDirected,
  hasCycleUndirected,
  isBipartite,
  kosarajuSCC,
  kruskal,
  maxFlow,
  prim,
  tarjanSCC,
  topologicalSort,
  topologicalSortKahn,
  tsp,
} from './algorithms';

describe('graph validation', () => {
  const outOfRange: Graph = {
    vertices: 4,
    edges: [
      [0, 1, 1],
      [0, 7, 1],
    ],
  };
  const outOfRangeDirected: Graph = { ...outOfRange, directed: true };

  it.each([
    ['kruskal', () => kruskal(outOfRange)],
    ['prim', () => prim(outOfRange)],
    ['topologicalSort', () => topologicalSort(outOfRangeDirected)],
    ['topologicalSortKahn', () => topologicalSortKahn(outOfRangeDirected)],
    ['tarjanSCC', () => tarjanSCC(outOfRangeDirected)],
    ['kosarajuSCC', () => kosarajuSCC(outOfRangeDirected)],
    ['graphColoring', () => graphColoring(outOfRange)],
    ['isBipartite', () => isBipartite(outOfRange)],
    ['maxFlow', () => maxFlow(outOfRangeDirected, 0, 1)],
    ['tsp nearest', () => tsp(outOfRange, 'nearest')],
    ['tsp greedy', () => tsp(outOfRange, 'greedy')],
    ['hasCycleDirected', () => hasCycleDirected(outOfRangeDirected)],
    ['hasCycleUndirected', () => hasCycleUndirected(outOfRange)],
  ])('%s throws a named RangeError for an out-of-range vertex', (_name, call) => {
    expect(call).toThrow(GraphValidationError);
    expect(call).toThrow(RangeError);
    expect(call).toThrow(/endpoint 7 outside the vertex range \[0, 4\)/);
  });

  it('names the error class', () => {
    try {
      kruskal(outOfRange);
      expect.unreachable('kruskal must throw');
    } catch (error) {
      expect(error).toBeInstanceOf(RangeError);
      expect((error as Error).name).toBe('GraphValidationError');
    }
  });

  it('rejects a negative or fractional endpoint and a non-integer vertex count', () => {
    expect(() => kruskal({ vertices: 3, edges: [[-1, 1, 1]] })).toThrow(GraphValidationError);
    expect(() => kruskal({ vertices: 3, edges: [[0.5, 1, 1]] })).toThrow(GraphValidationError);
    expect(() => kruskal({ vertices: 2.5, edges: [] })).toThrow(GraphValidationError);
    expect(() => kruskal({ vertices: -1, edges: [] })).toThrow(GraphValidationError);
  });

  it('rejects non-finite weights', () => {
    expect(() => kruskal({ vertices: 2, edges: [[0, 1, Number.NaN]] })).toThrow(/non-finite/);
    expect(() => tsp({ vertices: 2, edges: [[0, 1, Infinity]] })).toThrow(/non-finite/);
  });

  it('rejects negative capacities in maxFlow only', () => {
    const graph: Graph = { vertices: 2, edges: [[0, 1, -3]], directed: true };
    expect(() => maxFlow(graph, 0, 1)).toThrow(/negative capacity/);
    expect(kruskal({ vertices: 2, edges: [[0, 1, -3]] }).totalWeight).toBe(-3);
  });

  it('accepts an empty graph', () => {
    expect(kruskal({ vertices: 0, edges: [] }).edges).toEqual([]);
    expect(tarjanSCC({ vertices: 0, edges: [], directed: true }).count).toBe(0);
  });
});

describe('undirected-only algorithms', () => {
  const directed: Graph = {
    vertices: 3,
    edges: [
      [0, 1, 1],
      [1, 2, 1],
    ],
    directed: true,
  };

  it('graphColoring, isBipartite and prim reject directed graphs', () => {
    expect(() => graphColoring(directed)).toThrow(GraphValidationError);
    expect(() => isBipartite(directed)).toThrow(/undirected/);
    expect(() => prim(directed)).toThrow(/undirected/);
  });
});

describe('tsp', () => {
  it('returns an empty path for a graph with no vertices', () => {
    for (const heuristic of ['nearest', 'greedy'] as const) {
      const tour = tsp({ vertices: 0, edges: [] }, heuristic);
      expect(tour.path).toEqual([]);
      expect(tour.distance).toBe(0);
      expect(tour.complete).toBe(true);
    }
  });

  it('uses the minimum weight among parallel edges', () => {
    const graph: Graph = {
      vertices: 3,
      edges: [
        [0, 1, 2],
        [0, 1, 10], // the longer duplicate comes last
        [1, 2, 1],
        [0, 2, 5],
      ],
    };

    const tour = tsp(graph, 'nearest');
    expect(tour.path).toEqual([0, 1, 2, 0]);
    expect(tour.distance).toBe(2 + 1 + 5);
    expect(tour.complete).toBe(true);
  });

  it('reports an incomplete nearest-neighbour tour on a path graph', () => {
    const graph: Graph = {
      vertices: 3,
      edges: [
        [0, 1, 1],
        [1, 2, 1],
      ],
    };

    const tour = tsp(graph, 'nearest');
    expect(tour.complete).toBe(false);
    expect(tour.distance).toBe(Infinity);
  });

  it('reports an incomplete nearest-neighbour tour on a disconnected graph', () => {
    const graph: Graph = {
      vertices: 4,
      edges: [
        [0, 1, 1],
        [2, 3, 1],
      ],
    };

    const tour = tsp(graph, 'nearest');
    expect(tour.complete).toBe(false);
    expect(tour.distance).toBe(Infinity);
    expect(tour.path).toEqual([0, 1]);
  });

  it('greedy returns a closed tour through every vertex', () => {
    const graph: Graph = {
      vertices: 4,
      edges: [
        [0, 1, 10],
        [0, 2, 15],
        [0, 3, 20],
        [1, 2, 35],
        [1, 3, 25],
        [2, 3, 30],
      ],
    };

    const tour = tsp(graph, 'greedy');
    expect(tour.complete).toBe(true);
    expect(tour.path).toHaveLength(5);
    expect(tour.path[0]).toBe(tour.path[4]);
    expect(new Set(tour.path.slice(0, -1)).size).toBe(4);
    // 2-0-1-3-2: 15 + 10 + 25 + 30, the optimum of this classic instance.
    expect(tour.distance).toBe(80);

    let walked = 0;
    for (let i = 0; i < tour.path.length - 1; i++) {
      const a = tour.path[i]!;
      const b = tour.path[i + 1]!;
      const edge = graph.edges.find(([u, v]) => (u === a && v === b) || (u === b && v === a))!;
      walked += edge[2];
    }
    expect(walked).toBe(tour.distance);
  });

  it('greedy closes a two-vertex tour over its single edge', () => {
    const tour = tsp({ vertices: 2, edges: [[0, 1, 10]] }, 'greedy');
    expect(tour.path).toEqual([0, 1, 0]);
    expect(tour.distance).toBe(20);
    expect(tour.complete).toBe(true);
  });

  it('greedy reports an incomplete tour when no Hamiltonian cycle exists', () => {
    const star: Graph = {
      vertices: 4,
      edges: [
        [0, 1, 1],
        [0, 2, 1],
        [0, 3, 1],
      ],
    };

    const tour = tsp(star, 'greedy');
    expect(tour.complete).toBe(false);
    expect(tour.distance).toBe(Infinity);
  });

  it('greedy reports an incomplete tour when the closing edge is missing', () => {
    const path: Graph = {
      vertices: 3,
      edges: [
        [0, 1, 1],
        [1, 2, 1],
      ],
    };

    expect(tsp(path, 'greedy').complete).toBe(false);
  });

  it('greedy handles a large ring without recursion', () => {
    const n = 30_000;
    const edges: Array<readonly [number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      edges.push([i, (i + 1) % n, 1]);
    }

    const tour = tsp({ vertices: n, edges }, 'greedy');
    expect(tour.complete).toBe(true);
    expect(tour.path).toHaveLength(n + 1);
    expect(tour.distance).toBe(n);
  });
});

describe('maxFlow edge attribution', () => {
  it('uses both directions of an undirected edge', () => {
    const graph: Graph = { vertices: 2, edges: [[1, 0, 5]] };

    const result = maxFlow(graph, 0, 1);
    expect(result.maxFlow).toBe(5);
    expect(result.flows).toEqual([-5]);
    expect(result.edgeFlows.get('0-1')).toBe(5);
  });

  it('orients the undirected minimum cut from the source side', () => {
    const graph: Graph = {
      vertices: 3,
      edges: [
        [0, 1, 3],
        [1, 2, 2],
      ],
    };

    const result = maxFlow(graph, 2, 0);
    expect(result.maxFlow).toBe(2);
    expect(result.minCut).toEqual([[2, 1]]);
  });

  it('keeps parallel edges separate and sums them per vertex pair', () => {
    const graph: Graph = {
      vertices: 3,
      edges: [
        [0, 1, 3],
        [0, 1, 4],
        [1, 2, 10],
      ],
      directed: true,
    };

    const result = maxFlow(graph, 0, 2);
    expect(result.maxFlow).toBe(7);
    expect(result.flows).toEqual([3, 4, 7]);
    expect(result.edgeFlows.get('0-1')).toBe(7);
    expect(result.edgeFlows.get('1-2')).toBe(7);
  });

  it('does not let an antiparallel edge absorb flow', () => {
    const graph: Graph = {
      vertices: 3,
      edges: [
        [0, 1, 5],
        [1, 0, 2],
        [1, 2, 5],
      ],
      directed: true,
    };

    const result = maxFlow(graph, 0, 2);
    expect(result.maxFlow).toBe(5);
    expect(result.flows).toEqual([5, 0, 5]);
  });

  it('per-edge flows obey capacity bounds and conservation on a known network', () => {
    const graph: Graph = {
      vertices: 6,
      edges: [
        [0, 1, 16],
        [0, 2, 13],
        [1, 2, 10],
        [1, 3, 12],
        [2, 1, 4],
        [2, 4, 14],
        [3, 2, 9],
        [3, 5, 20],
        [4, 3, 7],
        [4, 5, 4],
      ],
      directed: true,
    };

    const result = maxFlow(graph, 0, 5);
    expect(result.maxFlow).toBe(23);

    const net = new Array<number>(6).fill(0);
    graph.edges.forEach(([u, v, capacity], i) => {
      const flow = result.flows[i]!;
      expect(flow).toBeGreaterThanOrEqual(0);
      expect(flow).toBeLessThanOrEqual(capacity);
      net[u]! -= flow;
      net[v]! += flow;
    });
    expect(net[0]).toBe(-23);
    expect(net[5]).toBe(23);
    for (const v of [1, 2, 3, 4]) {
      expect(net[v]).toBe(0);
    }
  });
});

describe('maxFlow source and sink range', () => {
  it('throws GraphValidationError for an out-of-range source or sink', () => {
    const g: Graph = { vertices: 3, edges: [[0, 1, 1]] };
    expect(() => maxFlow(g, 0, 5)).toThrow(GraphValidationError);
    expect(() => maxFlow(g, -1, 2)).toThrow(GraphValidationError);
  });
});

describe('tsp complete flag', () => {
  it('complete:false does not prove that no tour exists', () => {
    const g: Graph = {
      vertices: 4,
      edges: [
        [0, 1, 5],
        [1, 2, 5],
        [2, 3, 5],
        [3, 0, 5],
        [0, 2, 1],
      ],
    };
    expect(tsp(g, 'nearest')).toMatchObject({
      complete: false,
      distance: Infinity,
      path: [0, 2, 1],
    });
    expect(tsp(g, 'greedy').complete).toBe(false);
  });
});
