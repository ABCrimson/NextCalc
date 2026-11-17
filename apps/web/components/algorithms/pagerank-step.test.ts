/**
 * PageRank step: mass conservation, agreement with an independent dense
 * Google-matrix computation, and identical animated vs instant results.
 */

import { describe, expect, it } from 'vitest';
import { buildPageRankModel, initialRanks, iteratePageRank, pageRankStep } from './pagerank-step';
import { createEdgeId, createNodeId, createPageRankScore, type PageRankGraph } from './types';

function graphOf(
  labels: string[],
  edges: Array<[number, number, number]>,
  damping = 0.85,
): PageRankGraph {
  const nodes = labels.map((label, i) => ({
    id: createNodeId(`node-${i}`),
    label,
    rank: createPageRankScore(1 / labels.length),
    position: { x: 0, y: 0 },
  }));
  return {
    nodes,
    edges: edges.map(([s, t, w], i) => ({
      id: createEdgeId(`edge-${i}`),
      source: nodes[s]!.id,
      target: nodes[t]!.id,
      weight: w,
    })),
    dampingFactor: damping,
  };
}

/** The explorer's presets (the large random ones excepted) plus a dangling-heavy graph. */
const GRAPHS: Record<string, PageRankGraph> = {
  linear: graphOf(
    ['A', 'B', 'C', 'D'],
    [
      [0, 1, 1],
      [1, 2, 1],
      [2, 3, 1],
    ],
  ),
  star: graphOf(
    ['Hub', 'A', 'B', 'C', 'D'],
    [
      [0, 1, 1],
      [0, 2, 1],
      [0, 3, 1],
      [0, 4, 1],
      [1, 0, 1],
      [2, 0, 1],
      [3, 0, 1],
      [4, 0, 1],
    ],
  ),
  cycle: graphOf(
    ['A', 'B', 'C', 'D', 'E'],
    [
      [0, 1, 1],
      [1, 2, 1],
      [2, 3, 1],
      [3, 4, 1],
      [4, 0, 1],
    ],
  ),
  web: graphOf(
    ['Home', 'About', 'Blog', 'Contact', 'Products'],
    [
      [0, 1, 1],
      [0, 2, 1],
      [0, 3, 1],
      [0, 4, 1],
      [1, 0, 1],
      [2, 0, 1],
      [2, 4, 1],
      [3, 0, 1],
      [4, 2, 1],
    ],
  ),
  weightedWithIsolated: graphOf(
    ['A', 'B', 'C', 'D', 'E'],
    [
      [0, 1, 3],
      [0, 2, 1],
      [1, 2, 2],
      [2, 0, 1],
    ],
  ),
};

/**
 * Independent reference: the dense Google matrix G = d·S + (1 − d)/n · 11ᵀ,
 * with S column-stochastic and dangling columns set to 1/n, applied to the
 * uniform start by plain matrix–vector products.
 */
function denseReference(graph: PageRankGraph, iterations: number): number[] {
  const n = graph.nodes.length;
  const d = graph.dampingFactor;
  const index = new Map(graph.nodes.map((node, i) => [node.id, i]));
  const S = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const outWeight = new Array<number>(n).fill(0);
  for (const e of graph.edges) outWeight[index.get(e.source)!]! += e.weight;
  for (const e of graph.edges) {
    const u = index.get(e.source)!;
    const v = index.get(e.target)!;
    S[v]![u]! += e.weight / outWeight[u]!;
  }
  for (let u = 0; u < n; u++) {
    if (outWeight[u] === 0) for (let v = 0; v < n; v++) S[v]![u] = 1 / n;
  }
  let r = new Array<number>(n).fill(1 / n);
  for (let k = 0; k < iterations; k++) {
    r = S.map((row) => d * row.reduce((sum, s, u) => sum + s * r[u]!, 0) + (1 - d) / n);
  }
  return r;
}

function expectClose(actual: ArrayLike<number>, expected: ArrayLike<number>, tolerance: number) {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < actual.length; i++) {
    expect(Math.abs(actual[i]! - expected[i]!)).toBeLessThan(tolerance);
  }
}

describe('pageRankStep', () => {
  for (const [name, graph] of Object.entries(GRAPHS)) {
    it(`${name}: every step keeps total rank at 1`, () => {
      const model = buildPageRankModel(graph);
      let ranks = initialRanks(model);
      for (let i = 0; i < 30; i++) {
        ranks = pageRankStep(model, ranks);
        expect(ranks.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      }
    });

    it(`${name}: matches the dense Google-matrix reference`, () => {
      const model = buildPageRankModel(graph);
      for (const k of [1, 5, 20, 100]) {
        const ours = Array.from(iteratePageRank(model, k));
        const ref = denseReference(graph, k);
        expectClose(ours, ref, 1e-12);
      }
    });

    it(`${name}: stepping one iteration at a time (animated) equals the instant result`, () => {
      const model = buildPageRankModel(graph);
      let animated = initialRanks(model);
      for (let i = 0; i < 20; i++) animated = pageRankStep(model, animated);
      const instant = iteratePageRank(model, 20);
      expectClose(animated, instant, 1e-9);
    });
  }

  it('linear chain: converges to the closed-form stationary vector', () => {
    // A→B→C→D with D dangling. At the fixed point every node receives the same
    // base x = (1 − d)/4 + d·r_D/4, so r_A = x, r_B = x(1 + d), r_C = x(1 + d + d²),
    // r_D = x(1 + d + d² + d³), and Σ r = 1 gives x = 1 / (4 + 3d + 2d² + d³).
    const d = 0.85;
    const x = 1 / (4 + 3 * d + 2 * d ** 2 + d ** 3);
    const expected = [x, x * (1 + d), x * (1 + d + d ** 2), x * (1 + d + d ** 2 + d ** 3)];
    const ranks = Array.from(iteratePageRank(buildPageRankModel(GRAPHS['linear']!), 200));
    expectClose(ranks, expected, 1e-12);
  });

  it('empty graph yields no ranks', () => {
    const model = buildPageRankModel({ nodes: [], edges: [], dampingFactor: 0.85 });
    expect(iteratePageRank(model, 5)).toHaveLength(0);
  });
});
