/**
 * Shared type definitions for algorithm visualization components
 * @module components/algorithms/types
 */

// Branded types for type safety
declare const __brand: unique symbol;
type Brand<T, TBrand extends string> = T & { [__brand]: TBrand };

/**
 * Branded type for attention scores (0-1 range)
 */
export type AttentionScore = Brand<number, 'AttentionScore'>;

/**
 * Branded type for quantum state amplitudes (complex numbers)
 */
export type Amplitude = Brand<{ real: number; imag: number }, 'Amplitude'>;

/**
 * Branded type for PageRank scores (0-1 range)
 */
export type PageRankScore = Brand<number, 'PageRankScore'>;

/**
 * Branded type for PageRank node IDs
 */
export type PageRankNodeId = Brand<string, 'NodeId'>;

/**
 * Branded type for PageRank edge IDs
 */
export type PageRankEdgeId = Brand<string, 'EdgeId'>;

/**
 * Animation speed presets
 */
export type AnimationSpeed = 'slow' | 'normal' | 'fast' | 'instant';

/**
 * One attention head: its softmax attention matrix and the projected Q, K and V
 * matrices (sequenceLength × d_k, X·W_Q, X·W_K, X·W_V), not the weight matrices.
 */
export interface AttentionHead {
  readonly headId: number;
  readonly scores: ReadonlyArray<ReadonlyArray<AttentionScore>>;
  readonly queries: ReadonlyArray<ReadonlyArray<number>>;
  readonly keys: ReadonlyArray<ReadonlyArray<number>>;
  readonly values: ReadonlyArray<ReadonlyArray<number>>;
}

/**
 * Transformer configuration parameters
 */
export interface TransformerConfig {
  readonly numHeads: number;
  readonly dModel: number;
  readonly sequenceLength: number;
  readonly tokens: ReadonlyArray<string>;
}

/**
 * Quantum gates the simulator applies: exactly the gates its circuit builder offers.
 */
export type QuantumGate =
  | { type: 'H'; qubit: number } // Hadamard
  | { type: 'X'; qubit: number } // Pauli-X (NOT)
  | { type: 'CNOT'; control: number; target: number }; // Controlled-NOT

/**
 * Quantum state representation
 */
export interface QuantumState {
  readonly numQubits: number;
  readonly amplitudes: ReadonlyArray<Amplitude>;
  readonly basis: ReadonlyArray<string>;
}

/**
 * Quantum circuit definition
 */
export interface QuantumCircuit {
  readonly numQubits: number;
  readonly gates: ReadonlyArray<QuantumGate>;
  readonly name: string;
  readonly description: string;
}

/**
 * Graph node for PageRank
 */
export interface PageRankNode {
  readonly id: PageRankNodeId;
  readonly label: string;
  readonly rank: PageRankScore;
  readonly position: { x: number; y: number };
}

/**
 * Graph edge for PageRank
 */
export interface PageRankEdge {
  readonly id: PageRankEdgeId;
  readonly source: PageRankNodeId;
  readonly target: PageRankNodeId;
  readonly weight: number;
}

/**
 * Complete PageRank graph structure
 */
export interface PageRankGraph {
  readonly nodes: ReadonlyArray<PageRankNode>;
  readonly edges: ReadonlyArray<PageRankEdge>;
  readonly dampingFactor: number;
}

/**
 * MAML task definition
 */
export interface MAMLTask {
  readonly taskId: string;
  readonly name: string;
  readonly data: ReadonlyArray<{ x: number; y: number }>;
  readonly type: 'regression' | 'classification';
}

/**
 * MAML training state
 */
export interface MAMLState {
  readonly metaParameters: ReadonlyArray<number>;
  readonly tasks: ReadonlyArray<MAMLTask>;
  readonly innerSteps: number;
  readonly outerSteps: number;
  readonly innerLearningRate: number;
  readonly outerLearningRate: number;
  readonly currentTask?: MAMLTask;
  readonly adaptedParameters?: ReadonlyArray<number>;
}

/**
 * Helper to create branded AttentionScore
 */
export function createAttentionScore(value: number): AttentionScore {
  if (value < 0 || value > 1) {
    throw new Error(`Attention score must be in range [0, 1], got ${value}`);
  }
  return value as AttentionScore;
}

/**
 * Helper to create branded Amplitude
 */
export function createAmplitude(real: number, imag: number): Amplitude {
  return { real, imag } as Amplitude;
}

/**
 * Helper to create branded PageRankScore
 */
export function createPageRankScore(value: number): PageRankScore {
  if (value < 0 || value > 1) {
    throw new Error(`PageRank score must be in range [0, 1], got ${value}`);
  }
  return value as PageRankScore;
}

/**
 * Helper to create branded PageRankNodeId
 */
export function createNodeId(id: string): PageRankNodeId {
  return id as PageRankNodeId;
}

/**
 * Helper to create branded PageRankEdgeId
 */
export function createEdgeId(id: string): PageRankEdgeId {
  return id as PageRankEdgeId;
}

/**
 * Animation duration in milliseconds based on speed preset
 */
export const ANIMATION_DURATIONS: Record<AnimationSpeed, number> = {
  slow: 1000,
  normal: 500,
  fast: 250,
  instant: 0,
} as const;
