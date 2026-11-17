/**
 * Graph Algorithms: Shortest Paths
 *
 * Implementations of classic shortest path algorithms:
 * - Dijkstra's algorithm (single-source, non-negative weights)
 * - A* search (with heuristic)
 * - Bellman-Ford (handles negative weights)
 * - Floyd-Warshall (all-pairs shortest paths)
 *
 * @module algorithms/graph/dijkstra
 */

/**
 * Graph edge representation
 */
export interface GraphEdge {
  /** Source vertex */
  readonly from: number;
  /** Destination vertex */
  readonly to: number;
  /** Edge weight */
  readonly weight: number;
}

/**
 * Weighted directed graph as an adjacency map: vertex to its outgoing edges
 */
export type WeightedGraph = ReadonlyMap<number, ReadonlyArray<GraphEdge>>;

/**
 * Path result
 */
export interface PathResult {
  /** Distance from source to each vertex */
  readonly distances: ReadonlyMap<number, number>;
  /** Previous vertex in shortest path */
  readonly previous: ReadonlyMap<number, number | null>;
  /** Reconstructed path from source to target (undefined if no target specified or no path found) */
  readonly path?: ReadonlyArray<number>;
  /** Total path distance (undefined if infinite distance or no target) */
  readonly distance: number | undefined;
}

// ============================================================================
// DIJKSTRA'S ALGORITHM
// ============================================================================

/**
 * Dijkstra's algorithm for single-source shortest paths
 *
 * Finds shortest paths from source to all vertices in weighted graph.
 * Works only with non-negative edge weights.
 *
 * Time Complexity: O((V + E) log V) with binary heap
 * Space Complexity: O(V)
 *
 * @param graph - Adjacency list representation
 * @param source - Source vertex
 * @param target - Optional target vertex (if specified, stops when reached)
 * @returns Distance and previous vertex maps
 *
 * @example
 * const graph = new Map([
 *   [0, [{ from: 0, to: 1, weight: 4 }, { from: 0, to: 2, weight: 1 }]],
 *   [1, [{ from: 1, to: 3, weight: 1 }]],
 *   [2, [{ from: 2, to: 1, weight: 2 }, { from: 2, to: 3, weight: 5 }]],
 *   [3, []],
 * ]);
 * const result = dijkstra(graph, 0, 3);
 * console.log(result.distance); // 4 (path: 0 -> 2 -> 1 -> 3)
 */
export function dijkstra(graph: WeightedGraph, source: number, target?: number): PathResult {
  const distances = new Map<number, number>();
  const previous = new Map<number, number | null>();
  const visited = new Set<number>();

  // Initialize distances
  for (const vertex of graph.keys()) {
    distances.set(vertex, Infinity);
    previous.set(vertex, null);
  }
  distances.set(source, 0);

  // Min-heap (priority queue) using array
  const pq = new MinHeap<{ vertex: number; distance: number }>((a, b) => a.distance - b.distance);
  pq.insert({ vertex: source, distance: 0 });

  while (!pq.isEmpty()) {
    const current = pq.extractMin();
    if (!current) break;

    const { vertex, distance: dist } = current;

    // Skip if already visited
    if (visited.has(vertex)) continue;
    visited.add(vertex);

    // Early exit if target reached
    if (target !== undefined && vertex === target) break;

    // Relax edges
    const edges = graph.get(vertex) ?? [];
    for (const edge of edges) {
      if (visited.has(edge.to)) continue;

      const newDist = dist + edge.weight;
      const currentDist = distances.get(edge.to) ?? Infinity;

      if (newDist < currentDist) {
        distances.set(edge.to, newDist);
        previous.set(edge.to, vertex);
        pq.insert({ vertex: edge.to, distance: newDist });
      }
    }
  }

  // Reconstruct path if target specified
  if (target !== undefined) {
    const path = reconstructPath(previous, source, target);
    const targetDistance = distances.get(target);

    return {
      distances,
      previous,
      path,
      distance: targetDistance !== Infinity ? targetDistance : undefined,
    };
  }

  return { distances, previous, distance: undefined };
}

/**
 * A* search algorithm
 *
 * Informed search using heuristic to guide exploration.
 * Guaranteed to find an optimal path if the heuristic is admissible (never
 * overestimates) and edge weights are non-negative. A vertex is re-expanded
 * whenever a cheaper path to it is found, so an admissible but inconsistent
 * heuristic still yields the optimum; with a consistent heuristic every vertex
 * is expanded at most once.
 *
 * Time Complexity: O((V + E) log V) with a consistent heuristic; an
 * inconsistent one can force exponentially many re-expansions in the worst case
 *
 * @param graph - Adjacency list
 * @param source - Start vertex
 * @param target - Goal vertex
 * @param heuristic - Heuristic function h(v) estimating distance to goal
 * @returns Path and distance
 * @throws {RangeError} If an expanded vertex has an edge with negative weight
 *
 * @example
 * // Grid graph with Manhattan distance heuristic
 * const result = aStarSearch(
 *   gridGraph,
 *   start,
 *   goal,
 *   (v) => Math.abs(v.x - goal.x) + Math.abs(v.y - goal.y)
 * );
 */
export function aStarSearch(
  graph: WeightedGraph,
  source: number,
  target: number,
  heuristic: (vertex: number) => number,
): PathResult {
  const distances = new Map<number, number>(); // g(v): actual distance from source
  const fScores = new Map<number, number>(); // f(v) = g(v) + h(v)
  const previous = new Map<number, number | null>();

  // Initialize
  for (const vertex of graph.keys()) {
    distances.set(vertex, Infinity);
    fScores.set(vertex, Infinity);
    previous.set(vertex, null);
  }
  distances.set(source, 0);
  fScores.set(source, heuristic(source));

  const pq = new MinHeap<{ vertex: number; fScore: number }>((a, b) => a.fScore - b.fScore);
  pq.insert({ vertex: source, fScore: fScores.get(source) ?? 0 });

  while (!pq.isEmpty()) {
    const current = pq.extractMin();
    if (!current) break;

    const { vertex, fScore: queuedF } = current;

    // Skip stale queue entries superseded by a cheaper path to the vertex
    if (queuedF > (fScores.get(vertex) ?? Infinity)) continue;

    if (vertex === target) {
      const path = reconstructPath(previous, source, target);
      const targetDistance = distances.get(target);
      return {
        distances,
        previous,
        path,
        distance: targetDistance !== Infinity ? targetDistance : undefined,
      };
    }

    // No closed set: a vertex re-enters the queue (is reopened) whenever its
    // g improves, which keeps the result optimal for inconsistent heuristics.
    const edges = graph.get(vertex) ?? [];
    for (const edge of edges) {
      if (edge.weight < 0)
        throw new RangeError(
          `aStarSearch: negative edge weight ${edge.weight} on ${edge.from} -> ${edge.to}; use bellmanFord`,
        );
      const newDist = (distances.get(vertex) ?? Infinity) + edge.weight;
      const currentDist = distances.get(edge.to) ?? Infinity;

      if (newDist < currentDist) {
        distances.set(edge.to, newDist);
        previous.set(edge.to, vertex);
        const fScore = newDist + heuristic(edge.to);
        fScores.set(edge.to, fScore);
        pq.insert({ vertex: edge.to, fScore });
      }
    }
  }

  // No path found
  return { distances, previous, distance: undefined };
}

// ============================================================================
// BELLMAN-FORD ALGORITHM
// ============================================================================

/**
 * Bellman-Ford algorithm for single-source shortest paths
 *
 * Handles negative edge weights and detects negative cycles.
 * Slower than Dijkstra but more general.
 *
 * Time Complexity: O(VE)
 * Space Complexity: O(V)
 *
 * @param graph - Adjacency list
 * @param source - Source vertex
 * @returns Path result with negative cycle detection
 *
 * @example
 * const result = bellmanFord(graph, 0);
 * if (result.hasNegativeCycle) {
 *   console.log('Graph contains negative cycle');
 * }
 */
export function bellmanFord(
  graph: WeightedGraph,
  source: number,
): PathResult & { readonly hasNegativeCycle: boolean } {
  const vertices = [...graph.keys()];
  const distances = new Map<number, number>();
  const previous = new Map<number, number | null>();

  // Initialize
  for (const vertex of vertices) {
    distances.set(vertex, Infinity);
    previous.set(vertex, null);
  }
  distances.set(source, 0);

  // Relax edges |V| - 1 times
  for (let i = 0; i < vertices.length - 1; i++) {
    for (const vertex of vertices) {
      const edges = graph.get(vertex) ?? [];
      const dist = distances.get(vertex) ?? Infinity;

      for (const edge of edges) {
        const newDist = dist + edge.weight;
        const currentDist = distances.get(edge.to) ?? Infinity;

        if (newDist < currentDist) {
          distances.set(edge.to, newDist);
          previous.set(edge.to, vertex);
        }
      }
    }
  }

  // Check for negative cycles
  let hasNegativeCycle = false;
  for (const vertex of vertices) {
    const edges = graph.get(vertex) ?? [];
    const dist = distances.get(vertex) ?? Infinity;

    for (const edge of edges) {
      const newDist = dist + edge.weight;
      const currentDist = distances.get(edge.to) ?? Infinity;

      if (newDist < currentDist) {
        hasNegativeCycle = true;
        break;
      }
    }
    if (hasNegativeCycle) break;
  }

  return { distances, previous, hasNegativeCycle, distance: undefined };
}

// ============================================================================
// FLOYD-WARSHALL ALGORITHM
// ============================================================================

/**
 * Floyd-Warshall algorithm for all-pairs shortest paths
 *
 * Computes shortest paths between all pairs of vertices. Parallel edges keep
 * the cheapest weight and the diagonal starts at 0 (a non-negative self-loop
 * never shortens a path). Negative weights are allowed; a negative cycle is
 * reported through `hasNegativeCycle` (some `distances[i][i] < 0`), and the
 * distances and paths through such a cycle are then not shortest paths.
 *
 * The O(V³) loop runs on flat typed arrays (Float64Array distances, Int32Array
 * next hops); the result is copied out into the nested arrays below.
 *
 * Time Complexity: O(V³)
 * Space Complexity: O(V²)
 *
 * @param graph - Adjacency list
 * @param numVertices - Number of vertices; vertices are 0..numVertices-1 and
 *   edges with an endpoint outside that range are ignored
 * @returns Distance matrix, next vertex matrix for path reconstruction, and
 *   whether the graph contains a negative cycle
 *
 * @example
 * const result = floydWarshall(graph, 4);
 * console.log(result.distances[0][3]); // Distance from vertex 0 to 3
 * const path = reconstructFloydWarshallPath(result.next, 0, 3);
 */
export function floydWarshall(
  graph: WeightedGraph,
  numVertices: number,
): {
  readonly distances: ReadonlyArray<ReadonlyArray<number>>;
  readonly next: ReadonlyArray<ReadonlyArray<number | null>>;
  readonly hasNegativeCycle: boolean;
} {
  const n = numVertices;
  const inRange = (v: number): boolean => Number.isInteger(v) && v >= 0 && v < n;

  // Row-major V×V matrices: dist[i * n + j]; next holds -1 where there is no path
  const dist = new Float64Array(n * n).fill(Infinity);
  const next = new Int32Array(n * n).fill(-1);
  for (let i = 0; i < n; i++) dist[i * n + i] = 0;

  // Fill in edge weights (edges with an endpoint outside 0..numVertices-1 are ignored)
  for (const [from, edges] of graph) {
    if (!inRange(from)) continue;
    const row = from * n;
    for (const edge of edges) {
      if (inRange(edge.to) && edge.weight < (dist[row + edge.to] ?? Infinity)) {
        dist[row + edge.to] = edge.weight;
        next[row + edge.to] = edge.to;
      }
    }
  }

  // Floyd-Warshall main loop
  for (let k = 0; k < n; k++) {
    const rowK = k * n;
    for (let i = 0; i < n; i++) {
      const rowI = i * n;
      const distIk = dist[rowI + k] ?? Infinity;
      if (distIk === Infinity) continue;
      const nextIk = next[rowI + k] ?? -1;
      for (let j = 0; j < n; j++) {
        const through = distIk + (dist[rowK + j] ?? Infinity);
        if (through < (dist[rowI + j] ?? Infinity)) {
          dist[rowI + j] = through;
          next[rowI + j] = nextIk;
        }
      }
    }
  }

  let hasNegativeCycle = false;
  for (let i = 0; i < n; i++) {
    if ((dist[i * n + i] ?? 0) < 0) {
      hasNegativeCycle = true;
      break;
    }
  }

  const distances = Array.from({ length: n }, (_, i) =>
    Array.from(dist.subarray(i * n, i * n + n)),
  );
  const nextMatrix = Array.from({ length: n }, (_, i) =>
    Array.from(next.subarray(i * n, i * n + n), (v) => (v < 0 ? null : v)),
  );

  return { distances, next: nextMatrix, hasNegativeCycle };
}

/**
 * Reconstructs path from Floyd-Warshall next matrix
 *
 * @param next - Next vertex matrix from Floyd-Warshall
 * @param source - Start vertex
 * @param target - End vertex
 * @returns Path from source to target, or an empty array when there is no
 *   path or the walk does not reach the target within `next.length` steps
 *   (which happens only on a negative cycle)
 */
export function reconstructFloydWarshallPath(
  next: ReadonlyArray<ReadonlyArray<number | null>>,
  source: number,
  target: number,
): ReadonlyArray<number> {
  const nextVal = next[source]?.[target];
  if (nextVal === null || nextVal === undefined) {
    return []; // No path
  }

  const path = [source];
  let current = source;

  while (current !== target) {
    // A simple path has at most next.length vertices; a longer walk is cycling
    if (path.length > next.length) return [];
    const nextVertex = next[current]?.[target];
    if (nextVertex === null || nextVertex === undefined) break;
    path.push(nextVertex);
    current = nextVertex;
  }

  return path;
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Reconstructs path from previous vertex map
 *
 * @param previous - Map of previous vertices
 * @param source - Start vertex
 * @param target - End vertex
 * @returns Path from source to target
 */
function reconstructPath(
  previous: ReadonlyMap<number, number | null>,
  source: number,
  target: number,
): ReadonlyArray<number> {
  const path: number[] = [];
  let current: number | null = target;

  while (current !== null && current !== source) {
    path.unshift(current);
    current = previous.get(current) ?? null;
  }

  if (current === source) {
    path.unshift(source);
    return path;
  }

  return []; // No path found
}

/**
 * Creates graph from edge list
 *
 * @param edges - Array of edges
 * @param directed - Whether graph is directed
 * @returns Graph adjacency list
 */
export function createGraph(edges: ReadonlyArray<GraphEdge>, directed = true): WeightedGraph {
  const graph = new Map<number, GraphEdge[]>();

  for (const edge of edges) {
    if (!graph.has(edge.from)) {
      graph.set(edge.from, []);
    }
    graph.get(edge.from)?.push(edge);

    // Add reverse edge for undirected graph
    if (!directed) {
      if (!graph.has(edge.to)) {
        graph.set(edge.to, []);
      }
      graph.get(edge.to)?.push({ from: edge.to, to: edge.from, weight: edge.weight });
    }
  }

  return graph;
}

// ============================================================================
// MIN-HEAP IMPLEMENTATION
// ============================================================================

/**
 * Binary min-heap for priority queue
 */
class MinHeap<T> {
  private heap: T[] = [];
  private compare: (a: T, b: T) => number;

  constructor(compare: (a: T, b: T) => number) {
    this.compare = compare;
  }

  insert(item: T): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  extractMin(): T | undefined {
    if (this.heap.length === 0) return undefined;
    if (this.heap.length === 1) return this.heap.pop();

    const min = this.heap[0];
    const last = this.heap.pop();
    if (last !== undefined && this.heap.length > 0) {
      this.heap[0] = last;
      this.bubbleDown(0);
    }

    return min;
  }

  isEmpty(): boolean {
    return this.heap.length === 0;
  }

  private bubbleUp(index: number): void {
    while (index > 0) {
      const parentIndex = Math.floor((index - 1) / 2);
      const parent = this.heap[parentIndex];
      const current = this.heap[index];

      if (parent === undefined || current === undefined) break;

      if (this.compare(current, parent) < 0) {
        [this.heap[index], this.heap[parentIndex]] = [parent, current];
        index = parentIndex;
      } else {
        break;
      }
    }
  }

  private bubbleDown(index: number): void {
    while (true) {
      const leftChild = 2 * index + 1;
      const rightChild = 2 * index + 2;
      let smallest = index;

      const current = this.heap[index];
      const left = this.heap[leftChild];
      const right = this.heap[rightChild];

      if (left !== undefined && current !== undefined && this.compare(left, current) < 0) {
        smallest = leftChild;
      }

      const smallestItem = this.heap[smallest];
      if (
        right !== undefined &&
        smallestItem !== undefined &&
        this.compare(right, smallestItem) < 0
      ) {
        smallest = rightChild;
      }

      if (smallest !== index) {
        const temp = this.heap[index];
        const swap = this.heap[smallest];
        if (temp !== undefined && swap !== undefined) {
          [this.heap[index], this.heap[smallest]] = [swap, temp];
        }
        index = smallest;
      } else {
        break;
      }
    }
  }
}
