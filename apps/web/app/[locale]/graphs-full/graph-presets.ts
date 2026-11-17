import type { GraphEdge, GraphNode } from './graph-algorithms';

export type PresetId =
  | 'simple-path'
  | 'complete-k5'
  | 'binary-tree'
  | 'grid-3x3'
  | 'petersen'
  | 'random-sparse'
  | 'dag'
  | 'bipartite-k33'
  | 'weighted-network'
  | 'disconnected';

export interface PresetDef {
  label: string;
  description: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export const PRESETS: Record<PresetId, PresetDef> = {
  'simple-path': {
    label: 'Simple Path',
    description: '5 nodes in a linear chain',
    nodes: [
      { id: 'A', x: 80, y: 170 },
      { id: 'B', x: 180, y: 100 },
      { id: 'C', x: 280, y: 170 },
      { id: 'D', x: 380, y: 100 },
      { id: 'E', x: 460, y: 170 },
    ],
    edges: [
      { from: 'A', to: 'B', weight: 2 },
      { from: 'B', to: 'C', weight: 3 },
      { from: 'C', to: 'D', weight: 1 },
      { from: 'D', to: 'E', weight: 4 },
    ],
  },
  'complete-k5': {
    label: 'Complete Graph K5',
    description: 'Every node connected to every other',
    nodes: [
      { id: 'A', x: 270, y: 60 },
      { id: 'B', x: 440, y: 170 },
      { id: 'C', x: 380, y: 290 },
      { id: 'D', x: 160, y: 290 },
      { id: 'E', x: 100, y: 170 },
    ],
    edges: [
      { from: 'A', to: 'B', weight: 3 },
      { from: 'A', to: 'C', weight: 5 },
      { from: 'A', to: 'D', weight: 4 },
      { from: 'A', to: 'E', weight: 2 },
      { from: 'B', to: 'C', weight: 2 },
      { from: 'B', to: 'D', weight: 6 },
      { from: 'B', to: 'E', weight: 5 },
      { from: 'C', to: 'D', weight: 1 },
      { from: 'C', to: 'E', weight: 7 },
      { from: 'D', to: 'E', weight: 3 },
    ],
  },
  'binary-tree': {
    label: 'Binary Tree',
    description: 'Complete binary tree with 7 nodes',
    nodes: [
      { id: 'A', x: 270, y: 60 },
      { id: 'B', x: 160, y: 150 },
      { id: 'C', x: 380, y: 150 },
      { id: 'D', x: 100, y: 250 },
      { id: 'E', x: 220, y: 250 },
      { id: 'F', x: 320, y: 250 },
      { id: 'G', x: 440, y: 250 },
    ],
    edges: [
      { from: 'A', to: 'B', weight: 1 },
      { from: 'A', to: 'C', weight: 1 },
      { from: 'B', to: 'D', weight: 2 },
      { from: 'B', to: 'E', weight: 3 },
      { from: 'C', to: 'F', weight: 2 },
      { from: 'C', to: 'G', weight: 4 },
    ],
  },
  'grid-3x3': {
    label: 'Grid Graph 3×3',
    description: '9 nodes in a 3×3 grid',
    nodes: [
      { id: 'A', x: 140, y: 100 },
      { id: 'B', x: 270, y: 100 },
      { id: 'C', x: 400, y: 100 },
      { id: 'D', x: 140, y: 190 },
      { id: 'E', x: 270, y: 190 },
      { id: 'F', x: 400, y: 190 },
      { id: 'G', x: 140, y: 280 },
      { id: 'H', x: 270, y: 280 },
      { id: 'I', x: 400, y: 280 },
    ],
    edges: [
      { from: 'A', to: 'B', weight: 1 },
      { from: 'B', to: 'C', weight: 1 },
      { from: 'D', to: 'E', weight: 1 },
      { from: 'E', to: 'F', weight: 1 },
      { from: 'G', to: 'H', weight: 1 },
      { from: 'H', to: 'I', weight: 1 },
      { from: 'A', to: 'D', weight: 1 },
      { from: 'B', to: 'E', weight: 1 },
      { from: 'C', to: 'F', weight: 1 },
      { from: 'D', to: 'G', weight: 1 },
      { from: 'E', to: 'H', weight: 1 },
      { from: 'F', to: 'I', weight: 1 },
    ],
  },
  petersen: {
    label: 'Petersen Graph',
    description: 'Classic 3-regular graph on 10 vertices',
    nodes: [
      { id: 'A', x: 270, y: 50 },
      { id: 'B', x: 440, y: 175 },
      { id: 'C', x: 375, y: 300 },
      { id: 'D', x: 165, y: 300 },
      { id: 'E', x: 100, y: 175 },
      { id: 'F', x: 270, y: 130 },
      { id: 'G', x: 360, y: 195 },
      { id: 'H', x: 325, y: 250 },
      { id: 'I', x: 215, y: 250 },
      { id: 'J', x: 180, y: 195 },
    ],
    edges: [
      // Outer pentagon
      { from: 'A', to: 'B', weight: 2 },
      { from: 'B', to: 'C', weight: 2 },
      { from: 'C', to: 'D', weight: 2 },
      { from: 'D', to: 'E', weight: 2 },
      { from: 'E', to: 'A', weight: 2 },
      // Inner pentagram spokes
      { from: 'A', to: 'F', weight: 1 },
      { from: 'B', to: 'G', weight: 1 },
      { from: 'C', to: 'H', weight: 1 },
      { from: 'D', to: 'I', weight: 1 },
      { from: 'E', to: 'J', weight: 1 },
      // Inner pentagram edges
      { from: 'F', to: 'H', weight: 3 },
      { from: 'H', to: 'J', weight: 3 },
      { from: 'J', to: 'G', weight: 3 },
      { from: 'G', to: 'I', weight: 3 },
      { from: 'I', to: 'F', weight: 3 },
    ],
  },
  'random-sparse': {
    label: 'Random Sparse',
    description: '8 nodes with sparse random connections',
    nodes: [
      { id: 'A', x: 120, y: 100 },
      { id: 'B', x: 300, y: 80 },
      { id: 'C', x: 460, y: 130 },
      { id: 'D', x: 200, y: 220 },
      { id: 'E', x: 380, y: 250 },
      { id: 'F', x: 100, y: 280 },
      { id: 'G', x: 480, y: 290 },
      { id: 'H', x: 280, y: 300 },
    ],
    edges: [
      { from: 'A', to: 'B', weight: 4 },
      { from: 'A', to: 'D', weight: 7 },
      { from: 'B', to: 'C', weight: 2 },
      { from: 'B', to: 'E', weight: 5 },
      { from: 'C', to: 'G', weight: 3 },
      { from: 'D', to: 'F', weight: 1 },
      { from: 'D', to: 'H', weight: 6 },
      { from: 'E', to: 'G', weight: 2 },
      { from: 'F', to: 'H', weight: 3 },
      { from: 'H', to: 'E', weight: 4 },
    ],
  },
  dag: {
    label: 'DAG',
    description: 'Directed acyclic graph for topological sort',
    nodes: [
      { id: 'A', x: 100, y: 170 },
      { id: 'B', x: 230, y: 100 },
      { id: 'C', x: 230, y: 240 },
      { id: 'D', x: 360, y: 100 },
      { id: 'E', x: 360, y: 240 },
      { id: 'F', x: 460, y: 170 },
    ],
    edges: [
      { from: 'A', to: 'B', weight: 1, directed: true },
      { from: 'A', to: 'C', weight: 2, directed: true },
      { from: 'B', to: 'D', weight: 3, directed: true },
      { from: 'C', to: 'E', weight: 1, directed: true },
      { from: 'D', to: 'F', weight: 2, directed: true },
      { from: 'E', to: 'F', weight: 4, directed: true },
      { from: 'B', to: 'E', weight: 2, directed: true },
    ],
  },
  'bipartite-k33': {
    label: 'Bipartite K₃,₃',
    description: 'Complete bipartite graph with 3+3 nodes',
    nodes: [
      { id: 'L1', x: 120, y: 80 },
      { id: 'L2', x: 120, y: 170 },
      { id: 'L3', x: 120, y: 260 },
      { id: 'R1', x: 420, y: 80 },
      { id: 'R2', x: 420, y: 170 },
      { id: 'R3', x: 420, y: 260 },
    ],
    edges: [
      { from: 'L1', to: 'R1', weight: 2 },
      { from: 'L1', to: 'R2', weight: 5 },
      { from: 'L1', to: 'R3', weight: 3 },
      { from: 'L2', to: 'R1', weight: 4 },
      { from: 'L2', to: 'R2', weight: 1 },
      { from: 'L2', to: 'R3', weight: 6 },
      { from: 'L3', to: 'R1', weight: 7 },
      { from: 'L3', to: 'R2', weight: 3 },
      { from: 'L3', to: 'R3', weight: 2 },
    ],
  },
  'weighted-network': {
    label: 'Weighted Network',
    description: '7 nodes with varied edge weights for shortest path',
    nodes: [
      { id: 'S', x: 80, y: 170 },
      { id: 'A', x: 200, y: 80 },
      { id: 'B', x: 200, y: 260 },
      { id: 'C', x: 320, y: 130 },
      { id: 'D', x: 320, y: 220 },
      { id: 'E', x: 430, y: 170 },
      { id: 'T', x: 520, y: 170 },
    ],
    edges: [
      { from: 'S', to: 'A', weight: 4 },
      { from: 'S', to: 'B', weight: 2 },
      { from: 'A', to: 'C', weight: 5 },
      { from: 'A', to: 'D', weight: 10 },
      { from: 'B', to: 'D', weight: 3 },
      { from: 'B', to: 'A', weight: 1 },
      { from: 'C', to: 'E', weight: 3 },
      { from: 'D', to: 'E', weight: 4 },
      { from: 'D', to: 'C', weight: 2 },
      { from: 'E', to: 'T', weight: 1 },
    ],
  },
  disconnected: {
    label: 'Disconnected Components',
    description: '2 separate components: triangle + square',
    nodes: [
      { id: 'A', x: 100, y: 100 },
      { id: 'B', x: 220, y: 80 },
      { id: 'C', x: 160, y: 220 },
      { id: 'P', x: 340, y: 90 },
      { id: 'Q', x: 460, y: 90 },
      { id: 'R', x: 460, y: 230 },
      { id: 'S', x: 340, y: 230 },
    ],
    edges: [
      { from: 'A', to: 'B', weight: 3 },
      { from: 'B', to: 'C', weight: 4 },
      { from: 'C', to: 'A', weight: 2 },
      { from: 'P', to: 'Q', weight: 5 },
      { from: 'Q', to: 'R', weight: 1 },
      { from: 'R', to: 'S', weight: 6 },
      { from: 'S', to: 'P', weight: 3 },
    ],
  },
};
