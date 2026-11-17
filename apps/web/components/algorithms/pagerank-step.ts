/**
 * PageRank power iteration shared by the instant and animated paths of
 * PageRankExplorer, so both show the same ranks after the same number of steps.
 *
 * One step computes, for every node v,
 *
 *   r'(v) = (1 − d) / n + d · ( Σ_{u → v} r(u) · w(u, v) / W(u) + D / n )
 *
 * where W(u) is the total out-weight of u and D is the rank held by dangling
 * nodes (no out-links with positive weight), which is spread uniformly. With
 * that redistribution every step preserves Σ r = 1, so no rank mass leaks.
 */

import type { PageRankGraph, PageRankNodeId } from './types';

/** Adjacency prepared once per graph for repeated steps. */
export interface PageRankModel {
  readonly ids: ReadonlyArray<PageRankNodeId>;
  readonly damping: number;
  /** For each node index: out-links as [target index, normalised weight]. */
  readonly outLinks: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  /** Indices of nodes whose outgoing weights sum to zero. */
  readonly dangling: ReadonlyArray<number>;
}

/** Builds the step model; edges to unknown nodes and non-positive weights are ignored. */
export function buildPageRankModel(graph: PageRankGraph): PageRankModel {
  const ids = graph.nodes.map((node) => node.id);
  const index = new Map(ids.map((id, i) => [id, i]));
  const raw: Array<Array<[number, number]>> = ids.map(() => []);

  for (const edge of graph.edges) {
    const from = index.get(edge.source);
    const to = index.get(edge.target);
    if (from === undefined || to === undefined || !(edge.weight > 0)) continue;
    raw[from]!.push([to, edge.weight]);
  }

  const dangling: number[] = [];
  const outLinks = raw.map((links, i) => {
    const total = links.reduce((sum, [, w]) => sum + w, 0);
    if (total <= 0) {
      dangling.push(i);
      return [];
    }
    return links.map(([to, w]) => [to, w / total] as const);
  });

  return { ids, damping: graph.dampingFactor, outLinks, dangling };
}

/** The uniform starting vector 1/n. */
export function initialRanks(model: PageRankModel): Float64Array {
  const n = model.ids.length;
  return new Float64Array(n).fill(n > 0 ? 1 / n : 0);
}

/** One power-iteration step with dangling-mass redistribution. */
export function pageRankStep(model: PageRankModel, ranks: Float64Array): Float64Array {
  const n = model.ids.length;
  if (n === 0) return new Float64Array(0);
  const d = model.damping;

  let danglingMass = 0;
  for (const i of model.dangling) danglingMass += ranks[i]!;

  const next = new Float64Array(n).fill((1 - d) / n + (d * danglingMass) / n);
  model.outLinks.forEach((links, from) => {
    const share = d * ranks[from]!;
    for (const [to, weight] of links) next[to] = next[to]! + share * weight;
  });
  return next;
}

/** Largest absolute per-node change between two rank vectors. */
export function maxRankChange(previous: Float64Array, next: Float64Array): number {
  let max = 0;
  for (let i = 0; i < next.length; i++) max = Math.max(max, Math.abs(next[i]! - previous[i]!));
  return max;
}

/** Ranks after `iterations` steps from the uniform start. */
export function iteratePageRank(model: PageRankModel, iterations: number): Float64Array {
  let ranks = initialRanks(model);
  for (let i = 0; i < iterations; i++) ranks = pageRankStep(model, ranks);
  return ranks;
}

/** Pairs each node id with its rank, clamped to [0, 1] against rounding. */
export function ranksById(model: PageRankModel, ranks: Float64Array): Map<PageRankNodeId, number> {
  const out = new Map<PageRankNodeId, number>();
  model.ids.forEach((id, i) => {
    const r = ranks[i]!;
    out.set(id, Number.isFinite(r) ? Math.min(1, Math.max(0, r)) : 0);
  });
  return out;
}
