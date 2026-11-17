/**
 * Graph Theory Algorithms Module
 *
 * Comprehensive collection of fundamental graph algorithms including:
 * - Minimum Spanning Tree (Kruskal, Prim)
 * - Topological Sort
 * - Graph Coloring
 * - Strongly Connected Components (Tarjan)
 * - Maximum Flow (Ford-Fulkerson with Edmonds-Karp)
 * - Traveling Salesman Problem (heuristics)
 * - Cycle Detection
 * - Bipartite Matching
 *
 * All algorithms are implemented with optimal complexity and proper edge case handling.
 *
 * @module graph-theory/algorithms
 */

/**
 * Graph representation using edge list
 */
export interface Graph {
  /** Number of vertices (labeled 0 to vertices-1) */
  readonly vertices: number;
  /** Edge list: [from, to, weight] */
  readonly edges: ReadonlyArray<readonly [number, number, number]>;
  /** Whether graph is directed (default: false) */
  readonly directed?: boolean;
}

/**
 * Adjacency list representation
 */
export type AdjacencyList = ReadonlyMap<number, ReadonlyArray<{ to: number; weight: number }>>;

/**
 * Minimum Spanning Tree result
 */
export interface MST {
  /** Edges included in MST: [from, to, weight] */
  readonly edges: ReadonlyArray<readonly [number, number, number]>;
  /** Total weight of MST */
  readonly totalWeight: number;
  /** Whether MST connects all vertices */
  readonly isConnected: boolean;
}

/**
 * Strongly Connected Components result
 */
export interface SCCResult {
  /** Array of components (each component is array of vertex IDs) */
  readonly components: ReadonlyArray<ReadonlyArray<number>>;
  /** Number of components */
  readonly count: number;
  /** Map from vertex to component ID */
  readonly componentMap: ReadonlyMap<number, number>;
}

/**
 * Maximum Flow result
 */
export interface MaxFlowResult {
  /** Maximum flow value from source to sink */
  readonly maxFlow: number;
  /** Residual graph showing remaining capacity per ordered vertex pair */
  readonly residualGraph: ReadonlyMap<number, ReadonlyMap<number, number>>;
  /** Flow per `${from}-${to}` key, summed over parallel edges (always >= 0) */
  readonly edgeFlows: ReadonlyMap<string, number>;
  /** Net flow from `edges[i][0]` to `edges[i][1]` per input edge index (negative when an undirected edge carries flow backwards) */
  readonly flows: ReadonlyArray<number>;
  /** Edges in minimum cut, oriented from the source side */
  readonly minCut: ReadonlyArray<readonly [number, number]>;
}

/**
 * TSP result
 */
export interface TSPResult {
  /**
   * Closed tour (ends at its start) when `complete` is true; the partial path built
   * so far otherwise. Empty for a graph with no vertices.
   */
  readonly path: ReadonlyArray<number>;
  /** Total distance of the tour; `Infinity` when `complete` is false */
  readonly distance: number;
  /** Heuristic used */
  readonly heuristic: string;
  /** Whether the heuristic built a closed tour through every vertex. False can occur even when such a tour exists, because neither heuristic searches exhaustively. */
  readonly complete: boolean;
}

/**
 * Thrown when a graph or an argument violates an algorithm's input contract:
 * an edge endpoint or a flow source/sink outside the vertex range, non-finite weight, directed graph where an
 * undirected one is required.
 */
export class GraphValidationError extends RangeError {
  override readonly name = 'GraphValidationError';
}

/**
 * Validate the structure of a graph: a non-negative integer vertex count,
 * integer endpoints in `[0, vertices)` and finite weights.
 *
 * @param graph - Graph to validate
 * @param options.nonNegativeWeights - Also require weights >= 0 (flow capacities)
 * @throws GraphValidationError on the first violation
 */
function validateGraph(graph: Graph, options: { nonNegativeWeights?: boolean } = {}): void {
  const { vertices, edges } = graph;

  if (!Number.isInteger(vertices) || vertices < 0) {
    throw new GraphValidationError(
      `Graph vertex count must be a non-negative integer, received ${vertices}`,
    );
  }

  edges.forEach(([from, to, weight], index) => {
    for (const endpoint of [from, to]) {
      if (!Number.isInteger(endpoint) || endpoint < 0 || endpoint >= vertices) {
        throw new GraphValidationError(
          `Edge ${index} has endpoint ${endpoint} outside the vertex range [0, ${vertices})`,
        );
      }
    }
    if (!Number.isFinite(weight)) {
      throw new GraphValidationError(`Edge ${index} has a non-finite weight ${weight}`);
    }
    if (options.nonNegativeWeights && weight < 0) {
      throw new GraphValidationError(`Edge ${index} has a negative capacity ${weight}`);
    }
  });
}

/**
 * Reject directed graphs for algorithms defined only on undirected graphs.
 */
function requireUndirected(graph: Graph, name: string): void {
  if (graph.directed) {
    throw new GraphValidationError(`${name} requires an undirected graph`);
  }
}

// ============================================================================
// MINIMUM SPANNING TREE
// ============================================================================

/**
 * Kruskal's Algorithm for Minimum Spanning Tree
 *
 * Greedy algorithm that builds MST by adding edges in order of increasing weight,
 * avoiding cycles using Union-Find data structure.
 *
 * Time Complexity: O(E log E) due to edge sorting
 * Space Complexity: O(V)
 *
 * Algorithm:
 * 1. Sort all edges by weight
 * 2. For each edge in sorted order:
 *    - If endpoints are in different components, add edge to MST
 *    - Unite the components
 *
 * @param graph - Undirected weighted graph
 * @returns Minimum spanning tree
 *
 * @example
 * const graph = {
 *   vertices: 4,
 *   edges: [[0, 1, 10], [0, 2, 6], [0, 3, 5], [1, 3, 15], [2, 3, 4]],
 * };
 * const mst = kruskal(graph);
 * console.log(`MST weight: ${mst.totalWeight}`); // 19
 */
export function kruskal(graph: Graph): MST {
  validateGraph(graph);
  const { vertices, edges } = graph;

  if (vertices <= 0) {
    return { edges: [], totalWeight: 0, isConnected: false };
  }

  // Sort edges by weight (ascending)
  const sortedEdges = [...edges].sort((a, b) => a[2] - b[2]);

  // Initialize Union-Find
  const uf = new UnionFind(vertices);

  const mstEdges: Array<readonly [number, number, number]> = [];
  let totalWeight = 0;

  // Process edges in order of increasing weight
  for (const edge of sortedEdges) {
    const [u, v, weight] = edge;

    // Check if adding edge would create cycle
    if (!uf.connected(u, v)) {
      // Add edge to MST
      mstEdges.push(edge);
      totalWeight += weight;
      uf.union(u, v);

      // Early exit if MST is complete
      if (mstEdges.length === vertices - 1) {
        break;
      }
    }
  }

  // Check if graph is connected
  const isConnected = mstEdges.length === vertices - 1;

  return { edges: mstEdges, totalWeight, isConnected };
}

/**
 * Prim's Algorithm for Minimum Spanning Tree
 *
 * Greedy algorithm that grows MST from a starting vertex by repeatedly
 * adding the minimum weight edge connecting the tree to a new vertex.
 *
 * Time Complexity: O(E log V) with binary heap
 * Space Complexity: O(V + E)
 *
 * @param graph - Undirected weighted graph
 * @param start - Starting vertex (default: 0)
 * @returns Minimum spanning tree
 * @throws GraphValidationError if the graph is directed or malformed
 *
 * @example
 * const mst = prim(graph, 0);
 */
export function prim(graph: Graph, start = 0): MST {
  validateGraph(graph);
  requireUndirected(graph, 'Prim');
  const { vertices } = graph;

  if (vertices <= 0 || start < 0 || start >= vertices) {
    return { edges: [], totalWeight: 0, isConnected: false };
  }

  // Build adjacency list
  const adj = buildAdjacencyList(graph);

  const visited = new Set<number>();
  const mstEdges: Array<readonly [number, number, number]> = [];
  let totalWeight = 0;

  // Priority queue: [weight, from, to]
  const pq = new MinHeap<readonly [number, number, number]>((a, b) => a[0] - b[0]);

  // Start from initial vertex
  visited.add(start);
  const startEdges = adj.get(start) ?? [];
  for (const edge of startEdges) {
    pq.insert([edge.weight, start, edge.to]);
  }

  while (!pq.isEmpty() && visited.size < vertices) {
    const edge = pq.extractMin();
    if (!edge) break;

    const [weight, from, to] = edge;

    // Skip if vertex already in MST
    if (visited.has(to)) continue;

    // Add edge to MST
    mstEdges.push([from, to, weight]);
    totalWeight += weight;
    visited.add(to);

    // Add edges from newly added vertex
    const newEdges = adj.get(to) ?? [];
    for (const newEdge of newEdges) {
      if (!visited.has(newEdge.to)) {
        pq.insert([newEdge.weight, to, newEdge.to]);
      }
    }
  }

  const isConnected = visited.size === vertices;

  return { edges: mstEdges, totalWeight, isConnected };
}

// ============================================================================
// TOPOLOGICAL SORT
// ============================================================================

/**
 * Topological Sort using DFS
 *
 * Orders vertices in directed acyclic graph (DAG) such that for every
 * directed edge u→v, u comes before v in the ordering.
 *
 * Time Complexity: O(V + E)
 * Space Complexity: O(V)
 *
 * @param graph - Directed acyclic graph
 * @returns Topologically sorted vertex order
 * @throws Error if graph contains cycle
 *
 * @example
 * const graph = {
 *   vertices: 6,
 *   edges: [[5, 2, 1], [5, 0, 1], [4, 0, 1], [4, 1, 1], [2, 3, 1], [3, 1, 1]],
 *   directed: true,
 * };
 * const order = topologicalSort(graph);
 * // Possible output: [5, 4, 2, 3, 1, 0]
 */
export function topologicalSort(graph: Graph): ReadonlyArray<number> {
  validateGraph(graph);
  const { vertices } = graph;

  if (!graph.directed) {
    throw new Error('Topological sort requires directed graph');
  }

  const adj = buildAdjacencyList(graph);
  const visited = new Set<number>();
  const onStack = new Set<number>();
  const result: number[] = [];

  // Iterative DFS to avoid stack overflow on large graphs.
  // Each stack frame stores the vertex and the index into its neighbor list.
  for (let startV = 0; startV < vertices; startV++) {
    if (visited.has(startV)) continue;

    const stack: Array<{ v: number; idx: number }> = [{ v: startV, idx: 0 }];
    visited.add(startV);
    onStack.add(startV);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const neighbors = adj.get(frame.v) ?? [];

      if (frame.idx < neighbors.length) {
        const next = neighbors[frame.idx]!.to;
        frame.idx++;

        if (onStack.has(next)) {
          throw new Error('Graph contains cycle - topological sort not possible');
        }

        if (!visited.has(next)) {
          visited.add(next);
          onStack.add(next);
          stack.push({ v: next, idx: 0 });
        }
      } else {
        // All neighbors processed — postorder
        onStack.delete(frame.v);
        result.push(frame.v);
        stack.pop();
      }
    }
  }

  // result is in postorder; reverse for topological order
  result.reverse();
  return result;
}

/**
 * Kahn's Algorithm for Topological Sort
 *
 * Alternative BFS-based approach using in-degree tracking.
 *
 * @param graph - Directed acyclic graph
 * @returns Topologically sorted vertex order
 */
export function topologicalSortKahn(graph: Graph): ReadonlyArray<number> {
  validateGraph(graph);
  const { vertices } = graph;

  if (!graph.directed) {
    throw new Error('Topological sort requires directed graph');
  }

  const adj = buildAdjacencyList(graph);
  const inDegree = new Map<number, number>();

  // Initialize in-degrees
  for (let v = 0; v < vertices; v++) {
    inDegree.set(v, 0);
  }

  // Compute in-degrees
  for (const [_, neighbors] of adj) {
    for (const neighbor of neighbors) {
      inDegree.set(neighbor.to, (inDegree.get(neighbor.to) ?? 0) + 1);
    }
  }

  // Queue of vertices with in-degree 0
  const queue: number[] = [];
  for (let v = 0; v < vertices; v++) {
    if (inDegree.get(v) === 0) {
      queue.push(v);
    }
  }

  const result: number[] = [];
  let head = 0;

  while (head < queue.length) {
    const v = queue[head++]!;
    result.push(v);

    const neighbors = adj.get(v) ?? [];
    for (const neighbor of neighbors) {
      const newInDegree = (inDegree.get(neighbor.to) ?? 0) - 1;
      inDegree.set(neighbor.to, newInDegree);

      if (newInDegree === 0) {
        queue.push(neighbor.to);
      }
    }
  }

  // Check for cycle
  if (result.length !== vertices) {
    throw new Error('Graph contains cycle - topological sort not possible');
  }

  return result;
}

// ============================================================================
// STRONGLY CONNECTED COMPONENTS
// ============================================================================

/**
 * Tarjan's Algorithm for Strongly Connected Components
 *
 * Finds all strongly connected components (maximal sets of vertices where
 * every vertex is reachable from every other vertex) using single DFS pass.
 *
 * Time Complexity: O(V + E)
 * Space Complexity: O(V)
 *
 * Algorithm:
 * 1. Perform DFS maintaining discovery time and low-link values
 * 2. Use stack to track vertices in current SCC
 * 3. When low-link[v] = disc[v], found SCC root - pop stack to get component
 *
 * @param graph - Directed graph
 * @returns Strongly connected components
 *
 * @example
 * const result = tarjanSCC(graph);
 * console.log(`Found ${result.count} components`);
 */
export function tarjanSCC(graph: Graph): SCCResult {
  validateGraph(graph);
  const { vertices } = graph;
  const adj = buildAdjacencyList(graph);

  const disc = new Map<number, number>(); // Discovery time
  const low = new Map<number, number>(); // Low-link value
  const onStack = new Set<number>();
  const stack: number[] = [];
  const components: number[][] = [];

  let time = 0;

  // Iterative Tarjan's DFS to avoid stack overflow on large graphs
  function dfsIterative(start: number): void {
    // Each frame: [vertex, neighborIndex]
    const callStack: Array<{
      v: number;
      ni: number;
      neighbors: ReadonlyArray<{ to: number; weight: number }>;
    }> = [];
    disc.set(start, time);
    low.set(start, time);
    time++;
    stack.push(start);
    onStack.add(start);
    callStack.push({ v: start, ni: 0, neighbors: adj.get(start) ?? [] });

    while (callStack.length > 0) {
      const frame = callStack[callStack.length - 1]!;
      const { v, neighbors } = frame;

      if (frame.ni < neighbors.length) {
        const w = neighbors[frame.ni]!.to;
        frame.ni++;

        if (!disc.has(w)) {
          // Tree edge — "recurse"
          disc.set(w, time);
          low.set(w, time);
          time++;
          stack.push(w);
          onStack.add(w);
          callStack.push({ v: w, ni: 0, neighbors: adj.get(w) ?? [] });
        } else if (onStack.has(w)) {
          // Back edge
          low.set(v, Math.min(low.get(v) ?? Infinity, disc.get(w) ?? Infinity));
        }
      } else {
        // All neighbors visited — "return" from this frame
        callStack.pop();

        // Update parent's low-link
        if (callStack.length > 0) {
          const parent = callStack[callStack.length - 1]!;
          low.set(parent.v, Math.min(low.get(parent.v) ?? Infinity, low.get(v) ?? Infinity));
        }

        // If v is root of SCC, pop the Tarjan stack
        if (low.get(v) === disc.get(v)) {
          const component: number[] = [];
          let w: number;
          do {
            w = stack.pop()!;
            onStack.delete(w);
            component.push(w);
          } while (w !== v);
          components.push(component);
        }
      }
    }
  }

  // Run DFS from all unvisited vertices
  for (let v = 0; v < vertices; v++) {
    if (!disc.has(v)) {
      dfsIterative(v);
    }
  }

  // Create component map
  const componentMap = new Map<number, number>();
  components.forEach((component, idx) => {
    component.forEach((v) => {
      componentMap.set(v, idx);
    });
  });

  return {
    components,
    count: components.length,
    componentMap,
  };
}

/**
 * Kosaraju's Algorithm for Strongly Connected Components
 *
 * Alternative two-pass algorithm using DFS on graph and its transpose.
 *
 * @param graph - Directed graph
 * @returns Strongly connected components
 */
export function kosarajuSCC(graph: Graph): SCCResult {
  validateGraph(graph);
  const { vertices } = graph;
  const adj = buildAdjacencyList(graph);

  // First DFS (iterative) to compute finish times
  const visited = new Set<number>();
  const finishOrder: number[] = [];

  for (let v = 0; v < vertices; v++) {
    if (visited.has(v)) continue;
    const stack: Array<{ node: number; idx: number }> = [{ node: v, idx: 0 }];
    visited.add(v);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const neighbors = adj.get(frame.node) ?? [];
      if (frame.idx < neighbors.length) {
        const w = neighbors[frame.idx]!.to;
        frame.idx++;
        if (!visited.has(w)) {
          visited.add(w);
          stack.push({ node: w, idx: 0 });
        }
      } else {
        finishOrder.push(frame.node);
        stack.pop();
      }
    }
  }

  // Build transpose graph
  const transpose = transposeGraph(graph);
  const transposeAdj = buildAdjacencyList(transpose);

  // Second DFS (iterative) on transpose in reverse finish order
  visited.clear();
  const components: number[][] = [];

  for (let i = finishOrder.length - 1; i >= 0; i--) {
    const v = finishOrder[i]!;
    if (visited.has(v)) continue;
    const component: number[] = [];
    const stack = [v];
    visited.add(v);

    while (stack.length > 0) {
      const u = stack.pop()!;
      component.push(u);
      const neighbors = transposeAdj.get(u) ?? [];
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor.to)) {
          visited.add(neighbor.to);
          stack.push(neighbor.to);
        }
      }
    }
    components.push(component);
  }

  // Create component map
  const componentMap = new Map<number, number>();
  components.forEach((component, idx) => {
    component.forEach((v) => {
      componentMap.set(v, idx);
    });
  });

  return {
    components,
    count: components.length,
    componentMap,
  };
}

// ============================================================================
// GRAPH COLORING
// ============================================================================

/**
 * Graph Coloring using Greedy Algorithm
 *
 * Assigns colors to vertices such that no two adjacent vertices share the same color.
 * Uses Welsh-Powell algorithm (largest degree first heuristic).
 *
 * Time Complexity: O(V² + E)
 *
 * Note: This is a heuristic and may not find the chromatic number (minimum colors).
 *
 * @param graph - Undirected graph
 * @returns Map from vertex to color (0-indexed)
 * @throws GraphValidationError if the graph is directed or malformed
 *
 * @example
 * const coloring = graphColoring(graph);
 * console.log(`Used ${Math.max(...coloring.values()) + 1} colors`);
 */
export function graphColoring(graph: Graph): ReadonlyMap<number, number> {
  validateGraph(graph);
  requireUndirected(graph, 'Graph coloring');
  const { vertices } = graph;
  const adj = buildAdjacencyList(graph);

  // Compute degrees
  const degrees = new Map<number, number>();
  for (let v = 0; v < vertices; v++) {
    degrees.set(v, (adj.get(v) ?? []).length);
  }

  // Sort vertices by degree (descending)
  const vertexOrder = Array.from({ length: vertices }, (_, i) => i);
  vertexOrder.sort((a, b) => (degrees.get(b) ?? 0) - (degrees.get(a) ?? 0));

  const coloring = new Map<number, number>();

  for (const v of vertexOrder) {
    // Find colors used by neighbors
    const usedColors = new Set<number>();
    const neighbors = adj.get(v) ?? [];

    for (const neighbor of neighbors) {
      const color = coloring.get(neighbor.to);
      if (color !== undefined) {
        usedColors.add(color);
      }
    }

    // Find smallest available color
    let color = 0;
    while (usedColors.has(color)) {
      color++;
    }

    coloring.set(v, color);
  }

  return coloring;
}

/**
 * Check if graph is bipartite using 2-coloring
 *
 * @param graph - Undirected graph
 * @returns True if graph is bipartite, false otherwise
 * @throws GraphValidationError if the graph is directed or malformed
 */
export function isBipartite(graph: Graph): boolean {
  validateGraph(graph);
  requireUndirected(graph, 'Bipartite detection');
  const { vertices } = graph;
  const adj = buildAdjacencyList(graph);
  const color = new Map<number, number>();

  function bfs(start: number): boolean {
    const queue = [start];
    let head = 0;
    color.set(start, 0);

    while (head < queue.length) {
      const v = queue[head++]!;
      const currentColor = color.get(v)!;

      const neighbors = adj.get(v) ?? [];
      for (const neighbor of neighbors) {
        const w = neighbor.to;

        if (!color.has(w)) {
          color.set(w, 1 - currentColor);
          queue.push(w);
        } else if (color.get(w) === currentColor) {
          return false; // Odd cycle found
        }
      }
    }

    return true;
  }

  // Check all components
  for (let v = 0; v < vertices; v++) {
    if (!color.has(v)) {
      if (!bfs(v)) {
        return false;
      }
    }
  }

  return true;
}

// ============================================================================
// MAXIMUM FLOW
// ============================================================================

/**
 * Ford-Fulkerson Algorithm with Edmonds-Karp Implementation
 *
 * Computes maximum flow from source to sink using BFS to find augmenting paths.
 * Every input edge owns its own residual arc pair, so parallel and antiparallel
 * edges keep separate flows. For an undirected graph each edge carries capacity
 * in both directions.
 *
 * Time Complexity: O(VE²)
 * Space Complexity: O(V + E)
 *
 * @param graph - Graph with non-negative capacities as weights
 * @param source - Source vertex
 * @param sink - Sink vertex
 * @returns Maximum flow value and flow on each edge
 * @throws GraphValidationError if the graph is malformed or a capacity is negative
 *
 * @example
 * const result = maxFlow(graph, 0, 5);
 * console.log(`Max flow: ${result.maxFlow}`);
 */
export function maxFlow(graph: Graph, source: number, sink: number): MaxFlowResult {
  validateGraph(graph, { nonNegativeWeights: true });
  const { vertices } = graph;

  if (
    !Number.isInteger(source) ||
    !Number.isInteger(sink) ||
    source < 0 ||
    source >= vertices ||
    sink < 0 ||
    sink >= vertices
  ) {
    throw new GraphValidationError(
      `Invalid source or sink vertex: source ${source}, sink ${sink}, vertex range [0, ${vertices})`,
    );
  }

  if (source === sink) {
    throw new Error('Source and sink must be different');
  }

  // Arc 2i is edge i forward (u -> v), arc 2i + 1 its reverse (v -> u); arc ^ 1 is the twin.
  const edges = graph.edges;
  const arcTo = new Int32Array(edges.length * 2);
  const arcResidual = new Float64Array(edges.length * 2);
  const outArcs: number[][] = Array.from({ length: vertices }, () => []);

  edges.forEach(([u, v, capacity], i) => {
    arcTo[2 * i] = v;
    arcTo[2 * i + 1] = u;
    arcResidual[2 * i] = capacity;
    arcResidual[2 * i + 1] = graph.directed ? 0 : capacity;
    outArcs[u]!.push(2 * i);
    outArcs[v]!.push(2 * i + 1);
  });

  // BFS to find an augmenting path as a list of arcs (source -> sink)
  function augmentingPath(): number[] | null {
    const parentArc = new Int32Array(vertices).fill(-1);
    const visited = new Uint8Array(vertices);
    visited[source] = 1;
    const queue = [source];
    let head = 0;

    while (head < queue.length) {
      const u = queue[head++]!;

      if (u === sink) {
        const path: number[] = [];
        let current = sink;
        while (current !== source) {
          const arc = parentArc[current]!;
          path.push(arc);
          current = arcTo[arc ^ 1]!;
        }
        return path.reverse();
      }

      for (const arc of outArcs[u]!) {
        const w = arcTo[arc]!;
        if (visited[w] === 0 && arcResidual[arc]! > 0) {
          visited[w] = 1;
          parentArc[w] = arc;
          queue.push(w);
        }
      }
    }

    return null; // No augmenting path
  }

  let totalFlow = 0;

  // Find augmenting paths and update flow
  while (true) {
    const path = augmentingPath();
    if (!path) break;

    let bottleneck = Infinity;
    for (const arc of path) {
      bottleneck = Math.min(bottleneck, arcResidual[arc]!);
    }

    for (const arc of path) {
      arcResidual[arc] = arcResidual[arc]! - bottleneck;
      arcResidual[arc ^ 1] = arcResidual[arc ^ 1]! + bottleneck;
    }

    totalFlow += bottleneck;
  }

  // Aggregate residual capacity per ordered vertex pair
  const residual = new Map<number, Map<number, number>>();
  for (let v = 0; v < vertices; v++) {
    residual.set(v, new Map());
  }
  for (let arc = 0; arc < arcTo.length; arc++) {
    const from = arcTo[arc ^ 1]!;
    const to = arcTo[arc]!;
    const row = residual.get(from)!;
    row.set(to, (row.get(to) ?? 0) + arcResidual[arc]!);
  }

  // Flow per input edge id: net flow u -> v, which is negative when an undirected
  // edge carries flow v -> u. Reported per `${u}-${v}` key, summed over parallel edges.
  const flows: number[] = [];
  const edgeFlows = new Map<string, number>();

  edges.forEach(([u, v, capacity], i) => {
    const net = capacity - arcResidual[2 * i]!;
    flows.push(net);
    const forwardKey = `${u}-${v}`;
    if (!edgeFlows.has(forwardKey)) edgeFlows.set(forwardKey, 0);
    const key = net >= 0 ? forwardKey : `${v}-${u}`;
    edgeFlows.set(key, (edgeFlows.get(key) ?? 0) + Math.abs(net));
  });

  // Find minimum cut (vertices reachable from source in residual graph)
  const reachable = new Set<number>([source]);
  const queue = [source];
  let head = 0;

  while (head < queue.length) {
    const u = queue[head++]!;

    for (const arc of outArcs[u]!) {
      const w = arcTo[arc]!;
      if (!reachable.has(w) && arcResidual[arc]! > 0) {
        reachable.add(w);
        queue.push(w);
      }
    }
  }

  // Edges crossing the cut, oriented from the source side
  const minCut: Array<readonly [number, number]> = [];
  for (const [u, v] of edges) {
    if (reachable.has(u) && !reachable.has(v)) {
      minCut.push([u, v]);
    } else if (!graph.directed && reachable.has(v) && !reachable.has(u)) {
      minCut.push([v, u]);
    }
  }

  return {
    maxFlow: totalFlow,
    residualGraph: residual as ReadonlyMap<number, ReadonlyMap<number, number>>,
    edgeFlows,
    flows,
    minCut,
  };
}

// ============================================================================
// TRAVELING SALESMAN PROBLEM
// ============================================================================

/**
 * Traveling Salesman Problem heuristics
 *
 * `'nearest'` constructs the tour by repeatedly visiting the nearest unvisited
 * city; `'greedy'` adds the shortest edges that keep every vertex at degree <= 2
 * without closing a cycle early, then closes the tour. Neither has an optimality
 * guarantee. Parallel edges use their minimum weight. When the edges admit no
 * closed tour through every vertex the result has `complete: false` and
 * `distance: Infinity`. The greedy heuristic treats edges as undirected.
 *
 * Time Complexity: O(V²) for `'nearest'`, O(E log E) for `'greedy'`
 *
 * @param graph - Weighted graph (distances between cities)
 * @param heuristic - Algorithm variant to use
 * @returns Approximate TSP tour
 * @throws GraphValidationError if the graph is malformed
 *
 * @example
 * const tour = tsp(graph, 'nearest');
 * console.log(`Tour distance: ${tour.distance}`);
 */
export function tsp(graph: Graph, heuristic: 'greedy' | 'nearest' = 'nearest'): TSPResult {
  validateGraph(graph);
  const { vertices } = graph;

  if (vertices === 0) {
    return { path: [], distance: 0, heuristic, complete: true };
  }

  if (vertices === 1) {
    return { path: [0], distance: 0, heuristic, complete: true };
  }

  if (heuristic === 'nearest') {
    return nearestNeighborTSP(graph);
  } else {
    return greedyTSP(graph);
  }
}

/**
 * Nearest Neighbor TSP Heuristic
 */
function nearestNeighborTSP(graph: Graph): TSPResult {
  const { vertices } = graph;

  // Build distance matrix
  const dist = buildDistanceMatrix(graph);

  const visited = new Set<number>();
  const path: number[] = [];
  let totalDistance = 0;

  // Start from vertex 0
  let current = 0;
  path.push(current);
  visited.add(current);

  // Visit nearest unvisited vertex
  while (visited.size < vertices) {
    let nearest = -1;
    let minDist = Infinity;

    for (let v = 0; v < vertices; v++) {
      if (!visited.has(v)) {
        const d = dist[current]?.[v] ?? Infinity;
        if (d < minDist) {
          minDist = d;
          nearest = v;
        }
      }
    }

    // No edge leads to an unvisited vertex: no tour can continue
    if (nearest === -1) {
      return { path, distance: Infinity, heuristic: 'nearest', complete: false };
    }

    path.push(nearest);
    totalDistance += minDist;
    visited.add(nearest);
    current = nearest;
  }

  // Return to start
  const returnDist = dist[current]?.[0] ?? Infinity;
  if (!Number.isFinite(returnDist)) {
    return { path, distance: Infinity, heuristic: 'nearest', complete: false };
  }

  totalDistance += returnDist;
  path.push(0);

  return { path, distance: totalDistance, heuristic: 'nearest', complete: true };
}

/**
 * Greedy TSP Heuristic (shortest edge first)
 */
function greedyTSP(graph: Graph): TSPResult {
  const { vertices, edges } = graph;

  // Sort edges by weight
  const sortedEdges = [...edges].sort((a, b) => a[2] - b[2]);

  // Build a Hamiltonian path from the shortest edges: every vertex keeps degree <= 2
  // and a union-find rejects any edge that would close a cycle early.
  const degree = new Array<number>(vertices).fill(0);
  const adj: number[][] = Array.from({ length: vertices }, () => []);
  const components = new UnionFind(vertices);

  let pathEdgeCount = 0;
  let totalDistance = 0;

  for (const [u, v, weight] of sortedEdges) {
    if (degree[u]! >= 2 || degree[v]! >= 2) continue;
    if (components.connected(u, v)) continue;

    components.union(u, v);
    totalDistance += weight;
    degree[u]!++;
    degree[v]!++;
    adj[u]!.push(v);
    adj[v]!.push(u);
    pathEdgeCount++;

    if (pathEdgeCount === vertices - 1) break;
  }

  const path = reconstructHamiltonianPath(adj, vertices);

  if (pathEdgeCount < vertices - 1) {
    return { path, distance: Infinity, heuristic: 'greedy', complete: false };
  }

  // The path is Hamiltonian; close it with the shortest edge between its two ends.
  const first = path[0]!;
  const last = path[path.length - 1]!;
  let closing = Infinity;
  for (const [u, v, weight] of edges) {
    if ((u === first && v === last) || (u === last && v === first)) {
      closing = Math.min(closing, weight);
    }
  }

  if (!Number.isFinite(closing)) {
    return { path, distance: Infinity, heuristic: 'greedy', complete: false };
  }

  return {
    path: [...path, first],
    distance: totalDistance + closing,
    heuristic: 'greedy',
    complete: true,
  };
}

// ============================================================================
// CYCLE DETECTION
// ============================================================================

/**
 * Detect cycle in directed graph using DFS
 *
 * @param graph - Directed graph
 * @returns True if cycle exists
 */
export function hasCycleDirected(graph: Graph): boolean {
  validateGraph(graph);
  const { vertices } = graph;
  const adj = buildAdjacencyList(graph);
  // Iterative DFS with 3-colour marking (consistent with the rest of this file):
  // 0 = white (unvisited), 1 = grey (on the current DFS path), 2 = black (finished).
  // A back edge to a grey vertex closes a cycle.
  const color = new Int8Array(vertices);

  for (let start = 0; start < vertices; start++) {
    if (color[start] !== 0) continue;

    const stack: Array<{ v: number; i: number }> = [{ v: start, i: 0 }];
    color[start] = 1;

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const neighbors = adj.get(frame.v) ?? [];

      if (frame.i < neighbors.length) {
        const w = neighbors[frame.i]!.to;
        frame.i++;
        if (color[w] === 1) return true; // back edge to a grey vertex
        if (color[w] === 0) {
          color[w] = 1;
          stack.push({ v: w, i: 0 });
        }
      } else {
        color[frame.v] = 2; // finished
        stack.pop();
      }
    }
  }

  return false;
}

/**
 * Detect cycle in undirected graph using DFS
 *
 * @param graph - Undirected graph
 * @returns True if cycle exists
 */
export function hasCycleUndirected(graph: Graph): boolean {
  validateGraph(graph);
  const { vertices } = graph;
  const adj = buildAdjacencyList(graph);
  // Iterative DFS tracking each frame's parent; a visited non-parent neighbour is a
  // back edge (an undirected DFS has no cross edges), i.e. it closes a cycle.
  const visited = new Set<number>();

  for (let start = 0; start < vertices; start++) {
    if (visited.has(start)) continue;

    const stack: Array<{ v: number; parent: number; i: number }> = [{ v: start, parent: -1, i: 0 }];
    visited.add(start);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const neighbors = adj.get(frame.v) ?? [];

      if (frame.i < neighbors.length) {
        const w = neighbors[frame.i]!.to;
        frame.i++;
        if (!visited.has(w)) {
          visited.add(w);
          stack.push({ v: w, parent: frame.v, i: 0 });
        } else if (w !== frame.parent) {
          return true; // back edge to a non-parent vertex
        }
      } else {
        stack.pop();
      }
    }
  }

  return false;
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Build adjacency list from edge list
 */
function buildAdjacencyList(graph: Graph): AdjacencyList {
  const adj = new Map<number, Array<{ to: number; weight: number }>>();

  // Initialize all vertices
  for (let v = 0; v < graph.vertices; v++) {
    adj.set(v, []);
  }

  // Add edges
  for (const [from, to, weight] of graph.edges) {
    adj.get(from)!.push({ to, weight });

    // Add reverse edge for undirected graphs
    if (!graph.directed) {
      adj.get(to)!.push({ to: from, weight });
    }
  }

  return adj;
}

/**
 * Build distance matrix from graph
 */
function buildDistanceMatrix(graph: Graph): number[][] {
  const { vertices } = graph;
  const dist: number[][] = Array.from({ length: vertices }, () => Array(vertices).fill(Infinity));

  // Distance to self is 0
  for (let i = 0; i < vertices; i++) {
    dist[i]![i] = 0;
  }

  // Fill in edge weights; parallel edges keep the minimum
  for (const [u, v, weight] of graph.edges) {
    if (u === v) continue;
    dist[u]![v] = Math.min(dist[u]![v]!, weight);
    if (!graph.directed) {
      dist[v]![u] = Math.min(dist[v]![u]!, weight);
    }
  }

  return dist;
}

/**
 * Transpose graph (reverse all edges)
 */
function transposeGraph(graph: Graph): Graph {
  const transposedEdges = graph.edges.map(
    ([u, v, w]) => [v, u, w] as readonly [number, number, number],
  );

  return {
    vertices: graph.vertices,
    edges: transposedEdges,
    directed: graph.directed ?? false,
  };
}

/**
 * Walk the path that starts at the first degree-1 vertex (vertex 0 when none exists)
 */
function reconstructHamiltonianPath(
  adj: ReadonlyArray<ReadonlyArray<number>>,
  vertices: number,
): number[] {
  let start = 0;
  for (let v = 0; v < vertices; v++) {
    const deg = adj[v]?.length ?? 0;
    if (deg === 1) {
      start = v;
      break;
    }
  }

  const path: number[] = [start];
  const visited = new Set<number>([start]);
  let current = start;

  while (path.length < vertices) {
    const neighbors = adj[current] ?? [];
    let next = -1;

    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        next = neighbor;
        break;
      }
    }

    if (next === -1) break;

    path.push(next);
    visited.add(next);
    current = next;
  }

  return path;
}

// ============================================================================
// UNION-FIND DATA STRUCTURE
// ============================================================================

/**
 * Union-Find (Disjoint Set Union) with path compression and union by rank
 */
class UnionFind {
  private parent: number[];
  private rank: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
    this.rank = Array(size).fill(0);
  }

  /**
   * Find root with path compression
   */
  find(x: number): number {
    const parentX = this.parent[x];
    if (parentX !== undefined && parentX !== x) {
      this.parent[x] = this.find(parentX); // Path compression
    }
    return this.parent[x] ?? x;
  }

  /**
   * Union by rank
   */
  union(x: number, y: number): void {
    const rootX = this.find(x);
    const rootY = this.find(y);

    if (rootX === rootY) return;

    const rankX = this.rank[rootX] ?? 0;
    const rankY = this.rank[rootY] ?? 0;

    if (rankX < rankY) {
      this.parent[rootX] = rootY;
    } else if (rankX > rankY) {
      this.parent[rootY] = rootX;
    } else {
      this.parent[rootY] = rootX;
      if (this.rank[rootX] !== undefined) {
        this.rank[rootX]++;
      }
    }
  }

  /**
   * Check if two elements are in same set
   */
  connected(x: number, y: number): boolean {
    return this.find(x) === this.find(y);
  }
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
    this.heap[0] = this.heap.pop()!;
    this.bubbleDown(0);

    return min;
  }

  isEmpty(): boolean {
    return this.heap.length === 0;
  }

  private bubbleUp(index: number): void {
    while (index > 0) {
      const parentIndex = Math.floor((index - 1) / 2);
      if (this.compare(this.heap[index]!, this.heap[parentIndex]!) < 0) {
        [this.heap[index], this.heap[parentIndex]] = [this.heap[parentIndex]!, this.heap[index]!];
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

      if (
        leftChild < this.heap.length &&
        this.compare(this.heap[leftChild]!, this.heap[smallest]!) < 0
      ) {
        smallest = leftChild;
      }

      if (
        rightChild < this.heap.length &&
        this.compare(this.heap[rightChild]!, this.heap[smallest]!) < 0
      ) {
        smallest = rightChild;
      }

      if (smallest !== index) {
        [this.heap[index], this.heap[smallest]] = [this.heap[smallest]!, this.heap[index]!];
        index = smallest;
      } else {
        break;
      }
    }
  }
}
