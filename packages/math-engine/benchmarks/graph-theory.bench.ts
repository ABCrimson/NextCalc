/**
 * Graph theory algorithm benchmarks.
 *
 * Run with: `pnpm bench` from the repo root (the root `bench` script runs `vitest bench`; Vitest names this benchmark
 * project `@nextcalc/math-engine (bench)`, which is what `--project` takes)
 *
 * Every graph is generated from a fixed seed (`createSeededRandom`), so each
 * run measures the same inputs. Vitest's benchmark runner warms each function
 * up and samples it repeatedly, so the figures exclude JIT warm-up.
 */

import { describe, test } from 'vitest';
import {
  type Graph,
  graphColoring,
  kruskal,
  maxFlow,
  prim,
  tarjanSCC,
  topologicalSort,
} from '../src/graph-theory/algorithms';
import { createSeededRandom } from '../src/problems/templates/seeded-rng';

type Edge = readonly [number, number, number];

/**
 * Seeded random graph with exactly `edges` distinct edges and no self-loops.
 * Directed edges are unique on `u-v`; undirected edges are unique on the
 * unordered pair (`min-max`), so `u-v` and `v-u` never both appear.
 */
function generateRandomGraph(
  seed: string,
  vertices: number,
  edges: number,
  directed = false,
  weight: (random: () => number) => number = (random) => random(),
): Graph {
  const random = createSeededRandom(seed);
  const edgeList: Edge[] = [];
  const seen = new Set<string>();

  while (edgeList.length < edges) {
    const u = Math.floor(random() * vertices);
    const v = Math.floor(random() * vertices);
    if (u === v) continue;

    const key = directed || u < v ? `${u}-${v}` : `${v}-${u}`;
    if (seen.has(key)) continue;

    seen.add(key);
    edgeList.push([u, v, weight(random)]);
  }

  return { vertices, edges: edgeList, directed };
}

/** Seeded DAG: every edge points from a lower to a higher vertex index. */
function generateRandomDag(seed: string, vertices: number, edges: number): Graph {
  const random = createSeededRandom(seed);
  const edgeList: Edge[] = [];
  const seen = new Set<string>();

  while (edgeList.length < edges) {
    const u = Math.floor(random() * (vertices - 1));
    const v = u + 1 + Math.floor(random() * (vertices - u - 1));
    const key = `${u}-${v}`;
    if (seen.has(key)) continue;

    seen.add(key);
    edgeList.push([u, v, 1]);
  }

  return { vertices, edges: edgeList, directed: true };
}

/** Integer capacities in 1..100 for max-flow. */
const capacity = (random: () => number): number => Math.floor(random() * 100) + 1;

describe('graph theory benchmarks', () => {
  for (const { v, e } of [
    { v: 100, e: 300 },
    { v: 500, e: 1500 },
    { v: 1000, e: 3000 },
    { v: 5000, e: 15000 },
  ]) {
    test(`minimum spanning tree, ${v} vertices / ${e} edges`, async ({ bench }) => {
      const graph = generateRandomGraph(`mst-${v}-${e}`, v, e);
      await bench.compare(
        bench('kruskal', () => {
          kruskal(graph);
        }),
        bench('prim', () => {
          prim(graph);
        }),
      );
    });
  }

  for (const { v, e } of [
    { v: 1000, e: 2000 },
    { v: 5000, e: 10000 },
    { v: 10000, e: 20000 },
    { v: 50000, e: 100000 },
  ]) {
    test(`topological sort (DAG), ${v} vertices / ${e} edges`, async ({ bench }) => {
      const graph = generateRandomDag(`topo-${v}-${e}`, v, e);
      await bench('topologicalSort', () => {
        topologicalSort(graph);
      }).run();
    });
  }

  for (const { v, e } of [
    { v: 500, e: 1500 },
    { v: 1000, e: 3000 },
    { v: 5000, e: 15000 },
    { v: 10000, e: 30000 },
  ]) {
    test(`strongly connected components (Tarjan), ${v} vertices / ${e} edges`, async ({
      bench,
    }) => {
      const graph = generateRandomGraph(`scc-${v}-${e}`, v, e, true);
      await bench('tarjanSCC', () => {
        tarjanSCC(graph);
      }).run();
    });
  }

  for (const { v, e } of [
    { v: 100, e: 300 },
    { v: 500, e: 1500 },
    { v: 1000, e: 3000 },
    { v: 5000, e: 15000 },
  ]) {
    test(`graph coloring, ${v} vertices / ${e} edges`, async ({ bench }) => {
      const graph = generateRandomGraph(`color-${v}-${e}`, v, e);
      await bench('graphColoring', () => {
        graphColoring(graph);
      }).run();
    });
  }

  for (const { v, e } of [
    { v: 20, e: 50 },
    { v: 50, e: 150 },
    { v: 100, e: 300 },
    { v: 200, e: 600 },
  ]) {
    test(`maximum flow (Edmonds-Karp), ${v} vertices / ${e} edges`, async ({ bench }) => {
      const graph = generateRandomGraph(`flow-${v}-${e}`, v, e, true, capacity);
      await bench('maxFlow', () => {
        maxFlow(graph, 0, v - 1);
      }).run();
    });
  }

  // Doubling the vertex count (3n edges) should roughly double the time of the
  // O(E log E) Kruskal and O(V + E) Tarjan runs; compare the reported means.
  for (const n of [100, 200, 400, 800]) {
    test(`scalability, ${n} vertices / ${3 * n} edges`, async ({ bench }) => {
      const undirected = generateRandomGraph(`scale-u-${n}`, n, 3 * n);
      const directed = generateRandomGraph(`scale-d-${n}`, n, 3 * n, true);
      await bench.compare(
        bench('kruskal', () => {
          kruskal(undirected);
        }),
        bench('tarjanSCC', () => {
          tarjanSCC(directed);
        }),
      );
    });
  }
});
