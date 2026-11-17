/**
 * PageRank Algorithm
 *
 * Ranks web pages (or nodes in a graph) based on their link structure.
 * Core algorithm behind Google's original search engine.
 *
 * Algorithm by Larry Page and Sergey Brin, 1996
 *
 * Time Complexity: O(iterations × edges)
 * Space Complexity: O(nodes)
 */

/**
 * Graph represented as adjacency list
 */
export type Graph = ReadonlyArray<ReadonlyArray<number>>;

/**
 * Options shared by every PageRank variant
 */
export interface PageRankOptions {
  /** Probability of following a link rather than teleporting, in [0, 1] (default: 0.85) */
  readonly dampingFactor?: number;
  /** Maximum number of power iterations (default: 100) */
  readonly maxIterations?: number;
  /** Convergence threshold on the L1 change between iterations (default: 1e-6) */
  readonly tolerance?: number;
}

/**
 * PageRank result
 */
export interface PageRankResult {
  /** PageRank score for each node */
  readonly ranks: ReadonlyArray<number>;
  /** Number of iterations performed */
  readonly iterations: number;
  /** Whether algorithm converged */
  readonly converged: boolean;
}

/**
 * Validates the adjacency list and options; throws RangeError on bad input.
 */
function validate(graph: Graph, options: PageRankOptions): Required<PageRankOptions> {
  const { dampingFactor = 0.85, maxIterations = 100, tolerance = 1e-6 } = options;
  const n = graph.length;
  for (const [node, neighbors] of graph.entries()) {
    for (const target of neighbors) {
      if (!Number.isInteger(target) || target < 0 || target >= n) {
        throw new RangeError(
          `PageRank: node ${node} links to ${target}, which is not a node index in [0, ${n})`,
        );
      }
    }
  }
  if (!(dampingFactor >= 0 && dampingFactor <= 1)) {
    throw new RangeError(`PageRank: dampingFactor must be in [0, 1], got ${dampingFactor}`);
  }
  if (!Number.isInteger(maxIterations) || maxIterations < 0) {
    throw new RangeError(
      `PageRank: maxIterations must be a non-negative integer, got ${maxIterations}`,
    );
  }
  if (!(tolerance >= 0)) {
    throw new RangeError(`PageRank: tolerance must be non-negative, got ${tolerance}`);
  }
  return { dampingFactor, maxIterations, tolerance };
}

/**
 * Power iteration for r = (1 - d)·v + d·(Mᵀr + (dangling mass)·v), where v is the teleport
 * distribution (sums to 1) and dangling nodes (no out-links) redistribute their rank along v.
 */
function powerIteration(
  graph: Graph,
  teleport: Float64Array,
  { dampingFactor, maxIterations, tolerance }: Required<PageRankOptions>,
): PageRankResult {
  const n = graph.length;
  if (n === 0) {
    return { ranks: [], iterations: 0, converged: true };
  }

  let ranks = new Float64Array(teleport);
  let newRanks = new Float64Array(n);

  const outdegrees = graph.map((neighbors) => neighbors.length);

  // Reverse adjacency: inLinks[i] = list of nodes that link to i
  const inLinks: number[][] = Array.from({ length: n }, () => []);
  for (const [source, neighbors] of graph.entries()) {
    for (const target of neighbors) {
      inLinks[target]!.push(source);
    }
  }

  let converged = false;
  let iterations = 0;

  while (iterations < maxIterations) {
    // Rank held by dangling nodes (no out-links)
    let danglingSum = 0;
    for (let j = 0; j < n; j++) {
      if (outdegrees[j] === 0) {
        danglingSum += ranks[j]!;
      }
    }

    let diff = 0;
    for (let i = 0; i < n; i++) {
      let linkSum = 0;
      for (const j of inLinks[i]!) {
        linkSum += ranks[j]! / outdegrees[j]!;
      }
      const v = teleport[i]!;
      newRanks[i] = (1 - dampingFactor) * v + dampingFactor * (linkSum + danglingSum * v);
      diff += Math.abs(newRanks[i]! - ranks[i]!);
    }

    [ranks, newRanks] = [newRanks, ranks];
    iterations++;

    if (diff < tolerance) {
      converged = true;
      break;
    }
  }

  return { ranks: Array.from(ranks), iterations, converged };
}

/**
 * PageRank Algorithm
 *
 * PR(u) = (1-d)/N + d × Σ(PR(v) / outdegree(v))
 *
 * Where:
 * - PR(u) = PageRank of page u
 * - d = damping factor (typically 0.85)
 * - N = total number of pages
 * - Sum is over all pages v that link to u
 *
 * Dangling pages (no out-links) spread their rank uniformly.
 *
 * @param graph - Adjacency list (graph[i] = list of nodes that i links to)
 * @param options - Damping factor, iteration cap and tolerance
 * @returns PageRank scores
 * @throws RangeError if a neighbor is not a node index or an option is out of range
 */
export function pageRank(graph: Graph, options: PageRankOptions = {}): PageRankResult {
  const resolved = validate(graph, options);
  const n = graph.length;
  return powerIteration(graph, new Float64Array(n).fill(1 / n), resolved);
}

/**
 * Personalized PageRank
 *
 * Biased random walk that restarts at specific nodes: teleports and dangling pages follow the
 * normalized personal vector instead of the uniform distribution.
 * Used for recommendation systems.
 *
 * @param graph - Adjacency list
 * @param personalVector - Non-negative restart weight per node (normalized internally); one
 *   entry per node, with a positive sum
 * @param options - Damping factor, iteration cap and tolerance
 * @returns Personalized PageRank scores
 * @throws RangeError on a bad graph, option or personal vector
 */
export function personalizedPageRank(
  graph: Graph,
  personalVector: ReadonlyArray<number>,
  options: PageRankOptions = {},
): PageRankResult {
  const resolved = validate(graph, options);
  const n = graph.length;

  if (personalVector.length !== n) {
    throw new RangeError(
      `personalizedPageRank: personal vector has ${personalVector.length} entries for ${n} nodes`,
    );
  }
  let sum = 0;
  for (const weight of personalVector) {
    if (!Number.isFinite(weight) || weight < 0) {
      throw new RangeError(
        `personalizedPageRank: personal weights must be finite and non-negative, got ${weight}`,
      );
    }
    sum += weight;
  }
  if (n > 0 && sum <= 0) {
    throw new RangeError('personalizedPageRank: personal vector must have a positive sum');
  }

  const teleport = Float64Array.from(personalVector, (weight) => weight / sum);
  return powerIteration(graph, teleport, resolved);
}

/**
 * Topic-Sensitive PageRank
 *
 * Compute one personalized PageRank result per topic vector.
 */
export function topicSensitivePageRank(
  graph: Graph,
  topics: ReadonlyArray<ReadonlyArray<number>>,
  options: PageRankOptions = {},
): ReadonlyArray<PageRankResult> {
  return topics.map((topic) => personalizedPageRank(graph, topic, options));
}

/**
 * Find top-k pages by PageRank
 */
export function topKPages(
  ranks: ReadonlyArray<number>,
  k: number,
): ReadonlyArray<{
  node: number;
  rank: number;
}> {
  const indexed = ranks.map((rank, node) => ({ node, rank }));
  indexed.sort((a, b) => b.rank - a.rank);
  return indexed.slice(0, k);
}

/**
 * Demonstrate PageRank on a simple web graph
 */
export function demonstratePageRank(): void {
  console.log('=== PageRank Demo ===\n');

  // Simple web graph:
  // A -> B, C
  // B -> C
  // C -> A
  // D -> C
  const graph: Graph = [
    [1, 2], // A links to B, C
    [2], // B links to C
    [0], // C links to A
    [2], // D links to C
  ];

  const nodes = ['A', 'B', 'C', 'D'];

  console.log('Graph structure:');
  for (let i = 0; i < graph.length; i++) {
    const links = graph[i]!.map((j) => nodes[j]).join(', ');
    console.log(`  ${nodes[i]} -> ${links || '(none)'}`);
  }

  const result = pageRank(graph);

  console.log(`\nPageRank scores (after ${result.iterations} iterations):`);
  const ranked = topKPages(result.ranks, 4);

  for (const { node, rank } of ranked) {
    console.log(`  ${nodes[node]}: ${rank.toFixed(4)}`);
  }

  console.log(`\nConverged: ${result.converged ? 'Yes' : 'No'}`);
  console.log('\nNote: C has highest rank because it receives links from A, B, and D');
}
