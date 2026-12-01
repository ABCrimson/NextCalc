/**
 * Graph algorithms behind the interactive graphs-full page, on string node ids
 * and canvas coordinates. Topological sort and Tarjan's SCC wrap
 * `@nextcalc/math-engine/graph-theory` (the page calls its Kruskal and Prim
 * directly); traversals and shortest paths live here.
 */

import {
  tarjanSCC as engineTarjanSCC,
  type Graph,
  topologicalSortKahn,
} from '@nextcalc/math-engine/graph-theory';

export interface GraphNode {
  id: string;
  x: number;
  y: number;
}

export interface GraphEdge {
  from: string;
  to: string;
  weight: number;
  directed?: boolean;
}

export type AlgorithmId =
  | 'bfs'
  | 'dfs'
  | 'dijkstra'
  | 'astar'
  | 'bellman-ford'
  | 'floyd'
  | 'kruskal'
  | 'prim'
  | 'topo-sort'
  | 'tarjan-scc';

/** Weighted adjacency list: node id → outgoing neighbours with edge weights. */
export type Adjacency = Map<string, Array<{ node: string; weight: number }>>;

/** Weighted adjacency; an undirected edge appears in both directions. */
export function buildAdjacency(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): Adjacency {
  const adj: Adjacency = new Map();
  for (const node of nodes) adj.set(node.id, []);
  for (const edge of edges) {
    adj.get(edge.from)?.push({ node: edge.to, weight: edge.weight });
    if (!edge.directed) adj.get(edge.to)?.push({ node: edge.from, weight: edge.weight });
  }
  return adj;
}

/**
 * Parses an edge-weight field. Returns the finite number typed, including 0
 * and negatives, or `null` while the field is empty or not a finite number.
 */
export function parseEdgeWeight(raw: string): number | null {
  if (raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** Algorithms whose correctness requires every edge weight to be non-negative. */
const NON_NEGATIVE_ONLY: ReadonlySet<AlgorithmId> = new Set(['dijkstra', 'astar']);

/**
 * Algorithms that accept negative directed edges but not negative undirected
 * ones: an undirected edge of weight w < 0 is a 2-cycle of weight 2w, so
 * shortest paths through it are undefined.
 */
const NO_NEGATIVE_UNDIRECTED: ReadonlySet<AlgorithmId> = new Set(['bellman-ford', 'floyd']);

export type EdgeWeightIssue = 'negative' | 'negative-undirected';

/**
 * Returns `'negative'` when `algorithm` needs non-negative weights and some
 * edge is negative, `'negative-undirected'` when `algorithm` is Bellman-Ford
 * or Floyd-Warshall and some undirected edge is negative, otherwise `null`.
 */
export function edgeWeightIssue(
  algorithm: AlgorithmId,
  edges: readonly GraphEdge[],
): EdgeWeightIssue | null {
  if (NON_NEGATIVE_ONLY.has(algorithm) && edges.some((e) => e.weight < 0)) return 'negative';
  if (NO_NEGATIVE_UNDIRECTED.has(algorithm) && edges.some((e) => !e.directed && e.weight < 0)) {
    return 'negative-undirected';
  }
  return null;
}

export function bfs(adj: Adjacency, start: string): string[] {
  const visited = new Set<string>();
  const order: string[] = [];
  const queue: string[] = [start];
  visited.add(start);

  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);
    const neighbors = adj.get(current) ?? [];
    for (const { node: neighbor } of neighbors) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
  }
  return order;
}

export function dfs(adj: Adjacency, start: string): string[] {
  const visited = new Set<string>();
  const order: string[] = [];

  function dfsVisit(nodeId: string): void {
    visited.add(nodeId);
    order.push(nodeId);
    const neighbors = adj.get(nodeId) ?? [];
    for (const { node: neighbor } of neighbors) {
      if (!visited.has(neighbor)) {
        dfsVisit(neighbor);
      }
    }
  }

  dfsVisit(start);
  return order;
}

/** Binary min-heap entry: a priority (the tentative distance; f = g + h in astar) and the node's index in `adj`. */
interface HeapEntry {
  distance: number;
  order: number;
  node: string;
}

/** Orders by distance, then by the node's position in `adj` (the order nodes were added). */
function heapLess(a: HeapEntry, b: HeapEntry): boolean {
  return a.distance < b.distance || (a.distance === b.distance && a.order < b.order);
}

function heapPush(heap: HeapEntry[], entry: HeapEntry): void {
  heap.push(entry);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    const p = heap[parent];
    if (p === undefined || !heapLess(entry, p)) break;
    heap[i] = p;
    i = parent;
  }
  heap[i] = entry;
}

function heapPop(heap: HeapEntry[]): HeapEntry | undefined {
  const top = heap[0];
  const last = heap.pop();
  if (top === undefined || last === undefined || heap.length === 0) return top;
  let i = 0;
  for (;;) {
    const left = 2 * i + 1;
    if (left >= heap.length) break;
    let child = left;
    let c = heap[left];
    const r = heap[left + 1];
    if (c === undefined) break;
    if (r !== undefined && heapLess(r, c)) {
      child = left + 1;
      c = r;
    }
    if (!heapLess(c, last)) break;
    heap[i] = c;
    i = child;
  }
  heap[i] = last;
  return top;
}

/**
 * Dijkstra's single-source shortest path with a binary min-heap and lazy
 * deletion: O((V + E) log V). Ties between equal distances settle the node
 * added to `adj` first. Returns the path from `start` to `end` (empty when
 * `end` is unreachable or equals `start`) and its distance (`Infinity` when
 * unreachable). Requires non-negative weights (see `edgeWeightIssue`).
 */
export function dijkstra(
  adj: Adjacency,
  start: string,
  end: string,
): { path: string[]; distance: number } {
  const distances = new Map<string, number>();
  const previous = new Map<string, string | null>();
  const order = new Map<string, number>();
  const settled = new Set<string>();

  for (const node of adj.keys()) {
    distances.set(node, node === start ? 0 : Infinity);
    previous.set(node, null);
    order.set(node, order.size);
  }

  const heap: HeapEntry[] = [];
  const startOrder = order.get(start);
  if (startOrder !== undefined) heapPush(heap, { distance: 0, order: startOrder, node: start });

  for (let entry = heapPop(heap); entry !== undefined; entry = heapPop(heap)) {
    const current = entry.node;
    // Lazy deletion: skip entries superseded by a shorter distance.
    if (settled.has(current) || entry.distance !== distances.get(current)) continue;
    settled.add(current);

    for (const { node: neighbor, weight } of adj.get(current) ?? []) {
      const neighborOrder = order.get(neighbor);
      if (neighborOrder === undefined || settled.has(neighbor)) continue;
      const altDist = entry.distance + weight;
      if (altDist < (distances.get(neighbor) ?? Infinity)) {
        distances.set(neighbor, altDist);
        previous.set(neighbor, current);
        heapPush(heap, { distance: altDist, order: neighborOrder, node: neighbor });
      }
    }
  }

  const path: string[] = [];
  let curr: string | null = end;
  while (curr !== null) {
    path.unshift(curr);
    if (curr === start) break;
    curr = previous.get(curr) ?? null;
  }

  return {
    path: path.length > 1 && path[0] === start ? path : [],
    distance: distances.get(end) ?? Infinity,
  };
}

export function astar(
  adj: Adjacency,
  nodes: GraphNode[],
  start: string,
  end: string,
): { path: string[]; distance: number } {
  const nodeMap = new Map<string, GraphNode>(nodes.map((n) => [n.id, n]));

  function euclidean(a: string, b: string): number {
    const na = nodeMap.get(a);
    const nb = nodeMap.get(b);
    if (!na || !nb) return 0;
    return Math.hypot(na.x - nb.x, na.y - nb.y);
  }

  // h(n) = k · |n − goal| with k = min over edges of weight / length. Every
  // edge then costs at least k times its length, so by the triangle inequality
  // any path costs at least k times the straight-line distance: h never
  // overestimates (admissible) and h(u) ≤ w(u, v) + h(v) (consistent).
  // Zero-length edges carry no constraint; k ≤ 0 (a zero or negative weight)
  // or no measurable edge leaves h = 0, which reduces A* to Dijkstra.
  let k = Infinity;
  for (const [from, neighbors] of adj) {
    for (const { node: to, weight } of neighbors) {
      const length = euclidean(from, to);
      if (length > 0) k = Math.min(k, weight / length);
    }
  }
  const scale = Number.isFinite(k) && k > 0 ? k : 0;

  function heuristic(a: string, b: string): number {
    return scale * euclidean(a, b);
  }

  const gScore = new Map<string, number>();
  const previous = new Map<string, string | null>();
  const order = new Map<string, number>();
  const closed = new Set<string>();

  for (const node of adj.keys()) {
    gScore.set(node, node === start ? 0 : Infinity);
    previous.set(node, null);
    order.set(node, order.size);
  }

  // Open set: a binary min-heap on f = g + h with lazy deletion, as in
  // dijkstra, so A* runs in O((V + E) log V). The heuristic is consistent, so
  // a node's g is final once it leaves the heap.
  const open: HeapEntry[] = [];
  const startOrder = order.get(start);
  if (startOrder !== undefined) {
    heapPush(open, { distance: heuristic(start, end), order: startOrder, node: start });
  }

  for (let entry = heapPop(open); entry !== undefined; entry = heapPop(open)) {
    const current = entry.node;
    const currentG = gScore.get(current) ?? Infinity;
    // Lazy deletion: skip entries superseded by a shorter path.
    if (closed.has(current) || entry.distance !== currentG + heuristic(current, end)) continue;
    if (current === end) break;
    closed.add(current);

    for (const { node: neighbor, weight } of adj.get(current) ?? []) {
      const neighborOrder = order.get(neighbor);
      if (neighborOrder === undefined || closed.has(neighbor)) continue;
      const tentativeG = currentG + weight;
      if (tentativeG < (gScore.get(neighbor) ?? Infinity)) {
        previous.set(neighbor, current);
        gScore.set(neighbor, tentativeG);
        heapPush(open, {
          distance: tentativeG + heuristic(neighbor, end),
          order: neighborOrder,
          node: neighbor,
        });
      }
    }
  }

  const path: string[] = [];
  let curr: string | null = end;
  while (curr !== null) {
    path.unshift(curr);
    if (curr === start) break;
    curr = previous.get(curr) ?? null;
  }

  return {
    path: path.length > 1 && path[0] === start ? path : [],
    distance: gScore.get(end) ?? Infinity,
  };
}

export function bellmanFord(
  _adj: Adjacency,
  nodeIds: string[],
  edges: GraphEdge[],
  start: string,
  end: string,
): { path: string[]; distance: number; hasNegativeCycle: boolean } {
  const distances = new Map<string, number>();
  const previous = new Map<string, string | null>();

  for (const id of nodeIds) {
    distances.set(id, id === start ? 0 : Infinity);
    previous.set(id, null);
  }

  /** True when relaxing `from → to` would shorten the distance to `to`. */
  const improves = (from: string, to: string, w: number): boolean => {
    const df = distances.get(from) ?? Infinity;
    return df !== Infinity && df + w < (distances.get(to) ?? Infinity);
  };

  // Relax every edge up to V-1 times; an undirected edge relaxes both ways. A
  // pass that improves nothing leaves every distance final, so the loop ends early.
  for (let i = 0; i < nodeIds.length - 1; i++) {
    let changed = false;
    for (const edge of edges) {
      const { from: u, to: v, weight: w } = edge;
      if (improves(u, v, w)) {
        distances.set(v, (distances.get(u) ?? Infinity) + w);
        previous.set(v, u);
        changed = true;
      }
      if (!edge.directed && improves(v, u, w)) {
        distances.set(u, (distances.get(v) ?? Infinity) + w);
        previous.set(u, v);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // A further improvement in either relaxed direction means a negative cycle.
  const hasNegativeCycle = edges.some(
    (edge) =>
      improves(edge.from, edge.to, edge.weight) ||
      (!edge.directed && improves(edge.to, edge.from, edge.weight)),
  );

  // With a negative cycle, shortest paths are undefined and `previous` may loop.
  const path: string[] = [];
  if (!hasNegativeCycle) {
    const seen = new Set<string>();
    let curr: string | null = end;
    while (curr !== null) {
      if (seen.has(curr)) {
        path.length = 0;
        break;
      }
      seen.add(curr);
      path.unshift(curr);
      if (curr === start) break;
      curr = previous.get(curr) ?? null;
    }
  }

  return {
    path: path.length > 1 && path[0] === start ? path : [],
    distance: distances.get(end) ?? Infinity,
    hasNegativeCycle,
  };
}

export function floydWarshall(adj: Adjacency, nodeIds: string[]): number[][] {
  const n = nodeIds.length;
  const dist: number[][] = Array.from({ length: n }, () => Array(n).fill(Infinity));

  for (let i = 0; i < n; i++) {
    const row = dist[i];
    if (row) row[i] = 0;
  }

  for (let i = 0; i < n; i++) {
    const node = nodeIds[i];
    if (!node) continue;
    const neighbors = adj.get(node) ?? [];
    for (const { node: neighbor, weight } of neighbors) {
      const j = nodeIds.indexOf(neighbor);
      const row = dist[i];
      if (j !== -1 && row) row[j] = weight;
    }
  }

  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const dik = dist[i]?.[k];
        const dkj = dist[k]?.[j];
        const dij = dist[i]?.[j];
        if (dik !== undefined && dkj !== undefined && dij !== undefined) {
          const row = dist[i];
          if (dik + dkj < dij && row) row[j] = dik + dkj;
        }
      }
    }
  }

  return dist;
}

/**
 * The numeric math-engine `Graph` for `nodes` and `edges`: node `i` becomes
 * vertex `i`, a directed edge one arc and an undirected edge an arc each way.
 * Edges with an endpoint missing from `nodes` are dropped.
 */
function toDirectedGraph(nodes: readonly GraphNode[], edges: readonly GraphEdge[]): Graph {
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const arcs: Array<readonly [number, number, number]> = [];
  for (const edge of edges) {
    const from = index.get(edge.from);
    const to = index.get(edge.to);
    if (from === undefined || to === undefined) continue;
    arcs.push([from, to, edge.weight]);
    if (!edge.directed) arcs.push([to, from, edge.weight]);
  }
  return { vertices: nodes.length, edges: arcs, directed: true };
}

/** Maps vertex indices back to node ids. */
function toIds(nodes: readonly GraphNode[], vertices: readonly number[]): string[] {
  return vertices.flatMap((v) => {
    const node = nodes[v];
    return node ? [node.id] : [];
  });
}

/**
 * Strongly connected components through math-engine's Tarjan, in the order
 * Tarjan completes them. An undirected edge joins its endpoints both ways.
 */
export function tarjanSCC(nodes: readonly GraphNode[], edges: readonly GraphEdge[]): string[][] {
  return engineTarjanSCC(toDirectedGraph(nodes, edges)).components.map((c) => toIds(nodes, c));
}

/**
 * Kahn's topological order through math-engine. An undirected edge counts as
 * arcs both ways, so it forms a cycle. A graph has a cycle exactly when some
 * strongly connected component has more than one node or a node has an arc to
 * itself; then `order` is empty and `hasCycle` is true.
 */
export function topologicalSort(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): { order: string[]; hasCycle: boolean } {
  const graph = toDirectedGraph(nodes, edges);
  const hasCycle =
    graph.edges.some(([from, to]) => from === to) ||
    engineTarjanSCC(graph).components.some((c) => c.length > 1);
  if (hasCycle) return { order: [], hasCycle };
  return { order: toIds(nodes, topologicalSortKahn(graph)), hasCycle };
}
