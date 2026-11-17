/**
 * Graph algorithms behind the interactive graphs-full page, on string node ids
 * and canvas coordinates. MST algorithms (Kruskal, Prim) come from
 * `@nextcalc/math-engine/graph-theory`; the rest live here.
 */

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

/** Unweighted adjacency; an undirected edge appears in both directions. */
export function buildDirectedAdjacency(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const node of nodes) adj.set(node.id, []);
  for (const edge of edges) {
    adj.get(edge.from)?.push(edge.to);
    if (!edge.directed) adj.get(edge.to)?.push(edge.from);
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

export function dijkstra(
  adj: Adjacency,
  start: string,
  end: string,
): { path: string[]; distance: number } {
  const distances = new Map<string, number>();
  const previous = new Map<string, string | null>();
  const unvisited = new Set<string>();

  for (const node of adj.keys()) {
    distances.set(node, node === start ? 0 : Infinity);
    previous.set(node, null);
    unvisited.add(node);
  }

  while (unvisited.size > 0) {
    let current: string | null = null;
    let minDist = Infinity;
    for (const node of unvisited) {
      const dist = distances.get(node) ?? Infinity;
      if (dist < minDist) {
        minDist = dist;
        current = node;
      }
    }

    if (current === null || minDist === Infinity) break;
    unvisited.delete(current);

    const neighbors = adj.get(current) ?? [];
    for (const { node: neighbor, weight } of neighbors) {
      if (!unvisited.has(neighbor)) continue;
      const altDist = (distances.get(current) ?? Infinity) + weight;
      if (altDist < (distances.get(neighbor) ?? Infinity)) {
        distances.set(neighbor, altDist);
        previous.set(neighbor, current);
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
  const fScore = new Map<string, number>();
  const previous = new Map<string, string | null>();
  const openSet = new Set<string>();

  for (const node of adj.keys()) {
    gScore.set(node, node === start ? 0 : Infinity);
    fScore.set(node, node === start ? heuristic(start, end) : Infinity);
    previous.set(node, null);
  }
  openSet.add(start);

  while (openSet.size > 0) {
    let current: string | null = null;
    let minF = Infinity;
    for (const node of openSet) {
      const f = fScore.get(node) ?? Infinity;
      if (f < minF) {
        minF = f;
        current = node;
      }
    }

    if (current === null) break;
    if (current === end) break;

    openSet.delete(current);

    const neighbors = adj.get(current) ?? [];
    for (const { node: neighbor, weight } of neighbors) {
      const tentativeG = (gScore.get(current) ?? Infinity) + weight;
      if (tentativeG < (gScore.get(neighbor) ?? Infinity)) {
        previous.set(neighbor, current);
        gScore.set(neighbor, tentativeG);
        fScore.set(neighbor, tentativeG + heuristic(neighbor, end));
        openSet.add(neighbor);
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

  // Relax every edge V-1 times; an undirected edge relaxes both ways.
  for (let i = 0; i < nodeIds.length - 1; i++) {
    for (const edge of edges) {
      const { from: u, to: v, weight: w } = edge;
      if (improves(u, v, w)) {
        distances.set(v, (distances.get(u) ?? Infinity) + w);
        previous.set(v, u);
      }
      if (!edge.directed && improves(v, u, w)) {
        distances.set(u, (distances.get(v) ?? Infinity) + w);
        previous.set(u, v);
      }
    }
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

export function topologicalSort(
  directedAdj: Map<string, string[]>,
  nodeIds: string[],
): { order: string[]; hasCycle: boolean } {
  const inDegree = new Map<string, number>();
  for (const id of nodeIds) inDegree.set(id, 0);

  for (const [, neighbors] of Array.from(directedAdj)) {
    for (const n of neighbors) {
      inDegree.set(n, (inDegree.get(n) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of Array.from(inDegree)) {
    if (deg === 0) queue.push(id);
  }

  const order: string[] = [];
  while (queue.length > 0) {
    const node = queue.shift()!;
    order.push(node);
    const neighbors = directedAdj.get(node) ?? [];
    for (const n of neighbors) {
      const newDeg = (inDegree.get(n) ?? 0) - 1;
      inDegree.set(n, newDeg);
      if (newDeg === 0) queue.push(n);
    }
  }

  return {
    order,
    hasCycle: order.length !== nodeIds.length,
  };
}

export function tarjanSCC(directedAdj: Map<string, string[]>, nodeIds: string[]): string[][] {
  const index = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Map<string, boolean>();
  const stack: string[] = [];
  const sccs: string[][] = [];
  let counter = 0;

  function strongconnect(v: string): void {
    index.set(v, counter);
    lowlink.set(v, counter);
    counter++;
    stack.push(v);
    onStack.set(v, true);

    const neighbors = directedAdj.get(v) ?? [];
    for (const w of neighbors) {
      if (!index.has(w)) {
        strongconnect(w);
        lowlink.set(v, Math.min(lowlink.get(v) ?? 0, lowlink.get(w) ?? 0));
      } else if (onStack.get(w)) {
        lowlink.set(v, Math.min(lowlink.get(v) ?? 0, index.get(w) ?? 0));
      }
    }

    if (lowlink.get(v) === index.get(v)) {
      const scc: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.set(w, false);
        scc.push(w);
      } while (w !== v);
      sccs.push(scc);
    }
  }

  for (const id of nodeIds) {
    if (!index.has(id)) {
      strongconnect(id);
    }
  }

  return sccs;
}
