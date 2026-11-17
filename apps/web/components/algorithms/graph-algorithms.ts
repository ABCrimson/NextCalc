/**
 * Pure step generators and preset graphs behind the four graph visualizers
 * (A*, Dijkstra, BFS/DFS traversal, Kruskal MST).
 *
 * Every `run*` function returns the full list of states a visualizer steps
 * through; the last state has `finished: true`. Preset names and descriptions
 * are not stored here: each preset carries a `key` the visualizer resolves in
 * the `algorithms` message namespace.
 */

import type { Messages } from 'next-intl';
import type { EdgeId, GraphEdge, GraphNode, NodeId } from './UnifiedGraphRenderer';

/** Preset keys of each visualizer, taken from the English catalogue. */
type AlgorithmMessages = Messages['algorithms'];
export type AStarPresetKey = keyof AlgorithmMessages['astar']['viz']['presets'];
export type DijkstraPresetKey = keyof AlgorithmMessages['dijkstra']['viz']['presets'];
export type TraversalPresetKey = keyof AlgorithmMessages['graphTraversal']['viz']['presets'];
export type MSTPresetKey = keyof AlgorithmMessages['mst']['viz']['presets'];

// ============================================================================
// Shared helpers
// ============================================================================

interface WeightedNeighbor {
  target: NodeId;
  weight: number;
}

/** Adjacency list; an undirected edge is listed from both ends. */
function buildWeightedAdjacency(edges: GraphEdge[]): Map<NodeId, WeightedNeighbor[]> {
  const adjacency = new Map<NodeId, WeightedNeighbor[]>();
  const neighborsOf = (id: NodeId): WeightedNeighbor[] => {
    let list = adjacency.get(id);
    if (!list) {
      list = [];
      adjacency.set(id, list);
    }
    return list;
  };
  for (const edge of edges) {
    const weight = edge.weight ?? 1;
    neighborsOf(edge.source).push({ target: edge.target, weight });
    const reverse = neighborsOf(edge.target);
    if (!edge.directed) reverse.push({ target: edge.source, weight });
  }
  return adjacency;
}

/** Walks `previous` back from `endId`; the result starts at the search start. */
function reconstructPath(previous: Map<NodeId, NodeId>, endId: NodeId): NodeId[] {
  const path: NodeId[] = [endId];
  let node = previous.get(endId);
  while (node !== undefined) {
    path.unshift(node);
    node = previous.get(node);
  }
  return path;
}

// ============================================================================
// A* on a 4-connected grid
// ============================================================================

export type HeuristicType = 'manhattan' | 'euclidean' | 'chebyshev';

export const HEURISTIC_TYPES: readonly HeuristicType[] = ['manhattan', 'euclidean', 'chebyshev'];

export interface AStarState {
  openSet: Set<NodeId>;
  closedSet: Set<NodeId>;
  gScore: Map<NodeId, number>;
  fScore: Map<NodeId, number>;
  cameFrom: Map<NodeId, NodeId>;
  current: NodeId | null;
  path: NodeId[];
  finished: boolean;
}

export interface GridScenario {
  /** Message key segment: `astar.viz.presets.<key>`. */
  key: AStarPresetKey;
  rows: number;
  cols: number;
  /** Start cell as `"row,col"`. */
  start: NodeId;
  /** Goal cell as `"row,col"`. */
  end: NodeId;
  obstacles: ReadonlySet<string>;
}

export const ASTAR_SCENARIOS: readonly [GridScenario, ...GridScenario[]] = [
  {
    key: 'simpleMaze',
    rows: 8,
    cols: 12,
    start: '1,1',
    end: '6,10',
    obstacles: new Set(['2,3', '2,4', '2,5', '3,5', '4,5', '5,5', '5,4', '5,3']),
  },
  {
    key: 'complexMaze',
    rows: 10,
    cols: 12,
    start: '1,1',
    end: '8,10',
    obstacles: new Set([
      '2,2',
      '2,3',
      '2,4',
      '2,5',
      '2,6',
      '4,2',
      '4,3',
      '4,4',
      '4,5',
      '4,6',
      '6,2',
      '6,3',
      '6,4',
      '6,5',
      '6,6',
      '3,8',
      '4,8',
      '5,8',
      '6,8',
      '7,8',
    ]),
  },
  {
    key: 'openField',
    rows: 8,
    cols: 12,
    start: '1,1',
    end: '6,10',
    obstacles: new Set(['3,5', '4,5', '4,6']),
  },
];

/** Grid of unit-weight undirected edges between 4-neighbours; obstacle cells are omitted. */
export function generateGridGraph(
  rows: number,
  cols: number,
  obstacles: ReadonlySet<string> = new Set(),
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  const cellSize = 60;
  const offset = 50;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = `${r},${c}`;
      if (obstacles.has(id)) continue;
      nodes.push({ id, label: '', x: offset + c * cellSize, y: offset + r * cellSize });
    }
  }

  // Each undirected edge once: to the right and downward neighbour.
  const directions: [number, number][] = [
    [0, 1],
    [1, 0],
  ];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = `${r},${c}`;
      if (obstacles.has(id)) continue;
      for (const [dr, dc] of directions) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= rows || nc >= cols) continue;
        const neighborId = `${nr},${nc}`;
        if (obstacles.has(neighborId)) continue;
        edges.push({
          id: `${id}-${neighborId}`,
          source: id,
          target: neighborId,
          weight: 1,
          directed: false,
        });
      }
    }
  }

  return { nodes, edges };
}

function parseCell(id: NodeId): { row: number; col: number } {
  const [row = Number.NaN, col = Number.NaN] = id.split(',').map(Number);
  return { row, col };
}

/** Grid-distance heuristic between two `"row,col"` cells. */
export function heuristicDistance(type: HeuristicType, a: NodeId, b: NodeId): number {
  const p = parseCell(a);
  const q = parseCell(b);
  const dr = Math.abs(p.row - q.row);
  const dc = Math.abs(p.col - q.col);
  switch (type) {
    case 'manhattan':
      return dr + dc;
    case 'euclidean':
      return Math.hypot(dr, dc);
    case 'chebyshev':
      return Math.max(dr, dc);
  }
}

function* aStarGenerator(
  nodes: GraphNode[],
  edges: GraphEdge[],
  startId: NodeId,
  endId: NodeId,
  heuristicType: HeuristicType,
): Generator<AStarState> {
  const h = (id: NodeId) => heuristicDistance(heuristicType, id, endId);
  const openSet = new Set<NodeId>([startId]);
  const closedSet = new Set<NodeId>();
  const cameFrom = new Map<NodeId, NodeId>();
  const gScore = new Map<NodeId, number>();
  const fScore = new Map<NodeId, number>();
  const adjacency = buildWeightedAdjacency(edges);

  for (const node of nodes) {
    gScore.set(node.id, node.id === startId ? 0 : Infinity);
    fScore.set(node.id, node.id === startId ? h(startId) : Infinity);
  }

  const snapshot = (current: NodeId | null, path: NodeId[], finished: boolean): AStarState => ({
    openSet: new Set(openSet),
    closedSet: new Set(closedSet),
    gScore: new Map(gScore),
    fScore: new Map(fScore),
    cameFrom: new Map(cameFrom),
    current,
    path,
    finished,
  });

  while (openSet.size > 0) {
    // The open node with the lowest f-score.
    let current: NodeId | null = null;
    let lowestF = Infinity;
    for (const nodeId of openSet) {
      const f = fScore.get(nodeId) ?? Infinity;
      if (f < lowestF) {
        lowestF = f;
        current = nodeId;
      }
    }
    if (current === null) break;

    yield snapshot(current, [], false);

    if (current === endId) {
      yield snapshot(null, reconstructPath(cameFrom, endId), true);
      return;
    }

    openSet.delete(current);
    closedSet.add(current);

    for (const { target, weight } of adjacency.get(current) ?? []) {
      if (closedSet.has(target)) continue;
      const tentativeG = (gScore.get(current) ?? Infinity) + weight;
      if (!openSet.has(target)) {
        openSet.add(target);
      } else if (tentativeG >= (gScore.get(target) ?? Infinity)) {
        continue;
      }
      cameFrom.set(target, current);
      gScore.set(target, tentativeG);
      fScore.set(target, tentativeG + h(target));
      yield snapshot(current, [], false);
    }
  }

  // The open set ran dry: no path.
  yield snapshot(null, [], true);
}

/** Every state of an A* run from `startId` to `endId`; the last one is finished. */
export function runAStar(
  nodes: GraphNode[],
  edges: GraphEdge[],
  startId: NodeId,
  endId: NodeId,
  heuristicType: HeuristicType,
): AStarState[] {
  return [...aStarGenerator(nodes, edges, startId, endId, heuristicType)];
}

// ============================================================================
// Dijkstra
// ============================================================================

export interface DijkstraState {
  visited: Set<NodeId>;
  distances: Map<NodeId, number>;
  previous: Map<NodeId, NodeId | null>;
  current: NodeId | null;
  queue: Array<{ nodeId: NodeId; distance: number }>;
  path: NodeId[];
  finished: boolean;
}

export interface PresetGraph<Key extends string> {
  /** Message key segment: `<algorithm>.viz.presets.<key>`. */
  key: Key;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface RootedPresetGraph<Key extends string> extends PresetGraph<Key> {
  /** Node the search starts from when the preset is selected. */
  start: NodeId;
}

export interface RoutedPresetGraph<Key extends string> extends RootedPresetGraph<Key> {
  /** Node the search looks for. */
  end: NodeId;
}

export const DIJKSTRA_PRESETS: readonly [
  RoutedPresetGraph<DijkstraPresetKey>,
  ...RoutedPresetGraph<DijkstraPresetKey>[],
] = [
  {
    key: 'simplePath',
    start: 'A',
    end: 'E',
    nodes: [
      { id: 'A', label: 'A', x: 200, y: 300 },
      { id: 'B', label: 'B', x: 350, y: 200 },
      { id: 'C', label: 'C', x: 350, y: 400 },
      { id: 'D', label: 'D', x: 500, y: 300 },
      { id: 'E', label: 'E', x: 650, y: 300 },
    ],
    edges: [
      { id: 'A-B', source: 'A', target: 'B', weight: 4, directed: false },
      { id: 'A-C', source: 'A', target: 'C', weight: 2, directed: false },
      { id: 'B-D', source: 'B', target: 'D', weight: 3, directed: false },
      { id: 'C-D', source: 'C', target: 'D', weight: 1, directed: false },
      { id: 'D-E', source: 'D', target: 'E', weight: 2, directed: false },
    ],
  },
  {
    key: 'cityNetwork',
    start: 'NYC',
    end: 'LA',
    nodes: [
      { id: 'NYC', label: 'NYC', x: 150, y: 200 },
      { id: 'BOS', label: 'BOS', x: 250, y: 100 },
      { id: 'PHI', label: 'PHI', x: 100, y: 350 },
      { id: 'DC', label: 'DC', x: 300, y: 400 },
      { id: 'ATL', label: 'ATL', x: 450, y: 500 },
      { id: 'CHI', label: 'CHI', x: 400, y: 200 },
      { id: 'DEN', label: 'DEN', x: 600, y: 300 },
      { id: 'LA', label: 'LA', x: 750, y: 350 },
    ],
    edges: [
      { id: 'NYC-BOS', source: 'NYC', target: 'BOS', weight: 3, directed: false },
      { id: 'NYC-PHI', source: 'NYC', target: 'PHI', weight: 2, directed: false },
      { id: 'NYC-CHI', source: 'NYC', target: 'CHI', weight: 12, directed: false },
      { id: 'PHI-DC', source: 'PHI', target: 'DC', weight: 2, directed: false },
      { id: 'DC-ATL', source: 'DC', target: 'ATL', weight: 8, directed: false },
      { id: 'BOS-CHI', source: 'BOS', target: 'CHI', weight: 14, directed: false },
      { id: 'CHI-DEN', source: 'CHI', target: 'DEN', weight: 10, directed: false },
      { id: 'DEN-LA', source: 'DEN', target: 'LA', weight: 15, directed: false },
      { id: 'ATL-LA', source: 'ATL', target: 'LA', weight: 18, directed: false },
    ],
  },
  {
    key: 'complexNetwork',
    start: '0',
    end: '9',
    nodes: [
      { id: '0', label: '0', x: 100, y: 300 },
      { id: '1', label: '1', x: 200, y: 150 },
      { id: '2', label: '2', x: 200, y: 450 },
      { id: '3', label: '3', x: 350, y: 100 },
      { id: '4', label: '4', x: 350, y: 300 },
      { id: '5', label: '5', x: 350, y: 500 },
      { id: '6', label: '6', x: 500, y: 200 },
      { id: '7', label: '7', x: 500, y: 400 },
      { id: '8', label: '8', x: 650, y: 250 },
      { id: '9', label: '9', x: 750, y: 300 },
    ],
    edges: [
      { id: '0-1', source: '0', target: '1', weight: 4, directed: false },
      { id: '0-2', source: '0', target: '2', weight: 1, directed: false },
      { id: '1-3', source: '1', target: '3', weight: 3, directed: false },
      { id: '1-4', source: '1', target: '4', weight: 2, directed: false },
      { id: '2-4', source: '2', target: '4', weight: 5, directed: false },
      { id: '2-5', source: '2', target: '5', weight: 2, directed: false },
      { id: '3-6', source: '3', target: '6', weight: 2, directed: false },
      { id: '4-6', source: '4', target: '6', weight: 3, directed: false },
      { id: '4-7', source: '4', target: '7', weight: 1, directed: false },
      { id: '5-7', source: '5', target: '7', weight: 4, directed: false },
      { id: '6-8', source: '6', target: '8', weight: 5, directed: false },
      { id: '7-8', source: '7', target: '8', weight: 2, directed: false },
      { id: '8-9', source: '8', target: '9', weight: 3, directed: false },
    ],
  },
];

function* dijkstraGenerator(
  nodes: GraphNode[],
  edges: GraphEdge[],
  startId: NodeId,
  endId: NodeId,
): Generator<DijkstraState> {
  const visited = new Set<NodeId>();
  const distances = new Map<NodeId, number>();
  const previous = new Map<NodeId, NodeId | null>();
  // Sorted on every pop; the presets are small enough that a heap buys nothing visible.
  const queue: Array<{ nodeId: NodeId; distance: number }> = [];
  const adjacency = buildWeightedAdjacency(edges);

  for (const node of nodes) {
    distances.set(node.id, node.id === startId ? 0 : Infinity);
    previous.set(node.id, null);
  }
  queue.push({ nodeId: startId, distance: 0 });

  const snapshot = (current: NodeId | null, path: NodeId[], finished: boolean): DijkstraState => ({
    visited: new Set(visited),
    distances: new Map(distances),
    previous: new Map(previous),
    current,
    queue: finished ? [] : [...queue],
    path,
    finished,
  });

  while (queue.length > 0) {
    queue.sort((a, b) => a.distance - b.distance);
    const next = queue.shift();
    if (!next) break;
    const { nodeId: currentId, distance: currentDistance } = next;
    if (visited.has(currentId)) continue;

    visited.add(currentId);
    yield snapshot(currentId, [], false);

    if (currentId === endId) {
      const settled = new Map<NodeId, NodeId>();
      for (const [id, prev] of previous) if (prev !== null) settled.set(id, prev);
      yield snapshot(null, reconstructPath(settled, endId), true);
      return;
    }

    for (const { target, weight } of adjacency.get(currentId) ?? []) {
      if (visited.has(target)) continue;
      const newDistance = currentDistance + weight;
      if (newDistance < (distances.get(target) ?? Infinity)) {
        distances.set(target, newDistance);
        previous.set(target, currentId);
        queue.push({ nodeId: target, distance: newDistance });
        yield snapshot(currentId, [], false);
      }
    }
  }

  // The queue ran dry: no path.
  yield snapshot(null, [], true);
}

/** Every state of a Dijkstra run from `startId` to `endId`; the last one is finished. */
export function runDijkstra(
  nodes: GraphNode[],
  edges: GraphEdge[],
  startId: NodeId,
  endId: NodeId,
): DijkstraState[] {
  return [...dijkstraGenerator(nodes, edges, startId, endId)];
}

// ============================================================================
// BFS / DFS traversal
// ============================================================================

export type TraversalType = 'bfs' | 'dfs';

export interface TraversalState {
  visited: Set<NodeId>;
  /** The BFS queue or the DFS stack (top last). */
  queue: NodeId[];
  current: NodeId | null;
  order: NodeId[];
  finished: boolean;
  /** BFS depth of `current`. */
  level?: number;
}

export const TRAVERSAL_PRESETS: readonly [
  RootedPresetGraph<TraversalPresetKey>,
  ...RootedPresetGraph<TraversalPresetKey>[],
] = [
  {
    key: 'binaryTree',
    start: '1',
    nodes: [
      { id: '1', label: '1', x: 400, y: 100 },
      { id: '2', label: '2', x: 250, y: 220 },
      { id: '3', label: '3', x: 550, y: 220 },
      { id: '4', label: '4', x: 150, y: 340 },
      { id: '5', label: '5', x: 350, y: 340 },
      { id: '6', label: '6', x: 450, y: 340 },
      { id: '7', label: '7', x: 650, y: 340 },
    ],
    edges: [
      { id: '1-2', source: '1', target: '2', directed: true },
      { id: '1-3', source: '1', target: '3', directed: true },
      { id: '2-4', source: '2', target: '4', directed: true },
      { id: '2-5', source: '2', target: '5', directed: true },
      { id: '3-6', source: '3', target: '6', directed: true },
      { id: '3-7', source: '3', target: '7', directed: true },
    ],
  },
  {
    key: 'cyclicGraph',
    start: 'A',
    nodes: [
      { id: 'A', label: 'A', x: 200, y: 250 },
      { id: 'B', label: 'B', x: 350, y: 150 },
      { id: 'C', label: 'C', x: 500, y: 250 },
      { id: 'D', label: 'D', x: 350, y: 400 },
      { id: 'E', label: 'E', x: 600, y: 350 },
    ],
    edges: [
      { id: 'A-B', source: 'A', target: 'B', directed: true },
      { id: 'B-C', source: 'B', target: 'C', directed: true },
      { id: 'C-D', source: 'C', target: 'D', directed: true },
      { id: 'D-A', source: 'D', target: 'A', directed: true },
      { id: 'C-E', source: 'C', target: 'E', directed: true },
      { id: 'E-D', source: 'E', target: 'D', directed: true },
    ],
  },
  {
    key: 'complexNetwork',
    start: '0',
    nodes: [
      { id: '0', label: '0', x: 400, y: 100 },
      { id: '1', label: '1', x: 250, y: 200 },
      { id: '2', label: '2', x: 550, y: 200 },
      { id: '3', label: '3', x: 150, y: 300 },
      { id: '4', label: '4', x: 350, y: 300 },
      { id: '5', label: '5', x: 450, y: 300 },
      { id: '6', label: '6', x: 650, y: 300 },
      { id: '7', label: '7', x: 200, y: 400 },
      { id: '8', label: '8', x: 600, y: 400 },
    ],
    edges: [
      { id: '0-1', source: '0', target: '1', directed: true },
      { id: '0-2', source: '0', target: '2', directed: true },
      { id: '1-3', source: '1', target: '3', directed: true },
      { id: '1-4', source: '1', target: '4', directed: true },
      { id: '2-5', source: '2', target: '5', directed: true },
      { id: '2-6', source: '2', target: '6', directed: true },
      { id: '3-7', source: '3', target: '7', directed: true },
      { id: '4-7', source: '4', target: '7', directed: true },
      { id: '5-8', source: '5', target: '8', directed: true },
      { id: '6-8', source: '6', target: '8', directed: true },
    ],
  },
];

/** Successor lists in edge order; traversal follows edge direction. */
function buildSuccessors(edges: GraphEdge[]): Map<NodeId, NodeId[]> {
  const successors = new Map<NodeId, NodeId[]>();
  for (const edge of edges) {
    const list = successors.get(edge.source);
    if (list) list.push(edge.target);
    else successors.set(edge.source, [edge.target]);
  }
  return successors;
}

function* bfsGenerator(edges: GraphEdge[], startId: NodeId): Generator<TraversalState> {
  const visited = new Set<NodeId>();
  const queue: NodeId[] = [startId];
  const order: NodeId[] = [];
  const levels = new Map<NodeId, number>([[startId, 0]]);
  const successors = buildSuccessors(edges);

  for (let current = queue.shift(); current !== undefined; current = queue.shift()) {
    if (visited.has(current)) continue;
    visited.add(current);
    order.push(current);

    const level = levels.get(current) ?? 0;
    yield {
      visited: new Set(visited),
      queue: [...queue],
      current,
      order: [...order],
      finished: false,
      level,
    };

    for (const neighbor of successors.get(current) ?? []) {
      if (!visited.has(neighbor) && !queue.includes(neighbor)) {
        queue.push(neighbor);
        if (!levels.has(neighbor)) levels.set(neighbor, level + 1);
      }
    }
  }

  yield { visited: new Set(visited), queue: [], current: null, order: [...order], finished: true };
}

function* dfsGenerator(edges: GraphEdge[], startId: NodeId): Generator<TraversalState> {
  const visited = new Set<NodeId>();
  const stack: NodeId[] = [startId];
  const order: NodeId[] = [];
  const successors = buildSuccessors(edges);

  for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
    if (visited.has(current)) continue;
    visited.add(current);
    order.push(current);

    yield {
      visited: new Set(visited),
      queue: [...stack],
      current,
      order: [...order],
      finished: false,
    };

    // Pushed in reverse so the first successor is popped, and so explored, first.
    for (const neighbor of (successors.get(current) ?? []).toReversed()) {
      if (!visited.has(neighbor)) stack.push(neighbor);
    }
  }

  yield { visited: new Set(visited), queue: [], current: null, order: [...order], finished: true };
}

/** Every state of a BFS or DFS from `startId` along edge direction; the last one is finished. */
export function runTraversal(
  type: TraversalType,
  edges: GraphEdge[],
  startId: NodeId,
): TraversalState[] {
  return [...(type === 'bfs' ? bfsGenerator(edges, startId) : dfsGenerator(edges, startId))];
}

// ============================================================================
// Kruskal minimum spanning tree
// ============================================================================

export interface MSTState {
  sortedEdges: GraphEdge[];
  mstEdges: Set<EdgeId>;
  currentEdge: EdgeId | null;
  rejectedEdges: Set<EdgeId>;
  parent: Map<NodeId, NodeId>;
  rank: Map<NodeId, number>;
  totalWeight: number;
  finished: boolean;
}

export const MST_PRESETS: readonly [PresetGraph<MSTPresetKey>, ...PresetGraph<MSTPresetKey>[]] = [
  {
    key: 'simpleNetwork',
    nodes: [
      { id: 'A', label: 'A', x: 200, y: 250 },
      { id: 'B', label: 'B', x: 350, y: 150 },
      { id: 'C', label: 'C', x: 500, y: 250 },
      { id: 'D', label: 'D', x: 200, y: 400 },
      { id: 'E', label: 'E', x: 350, y: 500 },
      { id: 'F', label: 'F', x: 500, y: 400 },
    ],
    edges: [
      { id: 'A-B', source: 'A', target: 'B', weight: 4, directed: false },
      { id: 'A-D', source: 'A', target: 'D', weight: 2, directed: false },
      { id: 'B-C', source: 'B', target: 'C', weight: 3, directed: false },
      { id: 'B-D', source: 'B', target: 'D', weight: 5, directed: false },
      { id: 'C-F', source: 'C', target: 'F', weight: 6, directed: false },
      { id: 'D-E', source: 'D', target: 'E', weight: 1, directed: false },
      { id: 'E-F', source: 'E', target: 'F', weight: 7, directed: false },
      { id: 'B-E', source: 'B', target: 'E', weight: 8, directed: false },
    ],
  },
  {
    key: 'complexNetwork',
    nodes: [
      { id: '0', label: '0', x: 150, y: 200 },
      { id: '1', label: '1', x: 300, y: 150 },
      { id: '2', label: '2', x: 450, y: 200 },
      { id: '3', label: '3', x: 600, y: 150 },
      { id: '4', label: '4', x: 150, y: 400 },
      { id: '5', label: '5', x: 300, y: 450 },
      { id: '6', label: '6', x: 450, y: 400 },
      { id: '7', label: '7', x: 600, y: 450 },
    ],
    edges: [
      { id: '0-1', source: '0', target: '1', weight: 10, directed: false },
      { id: '0-4', source: '0', target: '4', weight: 3, directed: false },
      { id: '1-2', source: '1', target: '2', weight: 5, directed: false },
      { id: '1-5', source: '1', target: '5', weight: 8, directed: false },
      { id: '2-3', source: '2', target: '3', weight: 12, directed: false },
      { id: '2-6', source: '2', target: '6', weight: 7, directed: false },
      { id: '3-7', source: '3', target: '7', weight: 4, directed: false },
      { id: '4-5', source: '4', target: '5', weight: 6, directed: false },
      { id: '5-6', source: '5', target: '6', weight: 2, directed: false },
      { id: '6-7', source: '6', target: '7', weight: 9, directed: false },
      { id: '1-4', source: '1', target: '4', weight: 15, directed: false },
      { id: '2-5', source: '2', target: '5', weight: 11, directed: false },
    ],
  },
  {
    key: 'denseGraph',
    nodes: [
      { id: 'A', label: 'A', x: 400, y: 100 },
      { id: 'B', label: 'B', x: 250, y: 250 },
      { id: 'C', label: 'C', x: 550, y: 250 },
      { id: 'D', label: 'D', x: 150, y: 450 },
      { id: 'E', label: 'E', x: 400, y: 500 },
      { id: 'F', label: 'F', x: 650, y: 450 },
      { id: 'G', label: 'G', x: 400, y: 300 },
    ],
    edges: [
      { id: 'A-B', source: 'A', target: 'B', weight: 7, directed: false },
      { id: 'A-C', source: 'A', target: 'C', weight: 5, directed: false },
      { id: 'A-G', source: 'A', target: 'G', weight: 2, directed: false },
      { id: 'B-D', source: 'B', target: 'D', weight: 9, directed: false },
      { id: 'B-G', source: 'B', target: 'G', weight: 4, directed: false },
      { id: 'C-F', source: 'C', target: 'F', weight: 6, directed: false },
      { id: 'C-G', source: 'C', target: 'G', weight: 3, directed: false },
      { id: 'D-E', source: 'D', target: 'E', weight: 1, directed: false },
      { id: 'D-G', source: 'D', target: 'G', weight: 10, directed: false },
      { id: 'E-F', source: 'E', target: 'F', weight: 8, directed: false },
      { id: 'E-G', source: 'E', target: 'G', weight: 5, directed: false },
      { id: 'F-G', source: 'F', target: 'G', weight: 2, directed: false },
    ],
  },
];

/** Disjoint-set forest with path compression and union by rank. */
class UnionFind {
  readonly parent = new Map<NodeId, NodeId>();
  readonly rank = new Map<NodeId, number>();

  constructor(nodes: GraphNode[]) {
    for (const node of nodes) {
      this.parent.set(node.id, node.id);
      this.rank.set(node.id, 0);
    }
  }

  find(x: NodeId): NodeId {
    const p = this.parent.get(x) ?? x;
    if (p === x) return x;
    const root = this.find(p);
    this.parent.set(x, root);
    return root;
  }

  /** Joins the sets of `x` and `y`; false when they already share one (the edge would close a cycle). */
  union(x: NodeId, y: NodeId): boolean {
    const rootX = this.find(x);
    const rootY = this.find(y);
    if (rootX === rootY) return false;

    const rankX = this.rank.get(rootX) ?? 0;
    const rankY = this.rank.get(rootY) ?? 0;
    if (rankX < rankY) {
      this.parent.set(rootX, rootY);
    } else {
      this.parent.set(rootY, rootX);
      if (rankX === rankY) this.rank.set(rootX, rankX + 1);
    }
    return true;
  }
}

function* kruskalGenerator(nodes: GraphNode[], edges: GraphEdge[]): Generator<MSTState> {
  const uf = new UnionFind(nodes);
  const mstEdges = new Set<EdgeId>();
  const rejectedEdges = new Set<EdgeId>();
  let totalWeight = 0;
  const sortedEdges = edges.toSorted((a, b) => (a.weight ?? 0) - (b.weight ?? 0));

  const snapshot = (currentEdge: EdgeId | null, finished: boolean): MSTState => ({
    sortedEdges,
    mstEdges: new Set(mstEdges),
    currentEdge,
    rejectedEdges: new Set(rejectedEdges),
    parent: new Map(uf.parent),
    rank: new Map(uf.rank),
    totalWeight,
    finished,
  });

  for (const edge of sortedEdges) {
    // Before the decision, then after it.
    yield snapshot(edge.id, false);
    if (uf.union(edge.source, edge.target)) {
      mstEdges.add(edge.id);
      totalWeight += edge.weight ?? 0;
    } else {
      rejectedEdges.add(edge.id);
    }
    yield snapshot(edge.id, false);

    // A spanning tree of V nodes has V - 1 edges.
    if (mstEdges.size === nodes.length - 1) break;
  }

  yield snapshot(null, true);
}

/** Every state of Kruskal's algorithm over the graph; the last one is finished. */
export function runKruskal(nodes: GraphNode[], edges: GraphEdge[]): MSTState[] {
  return [...kruskalGenerator(nodes, edges)];
}
