/**
 * Self-Attention Mechanism
 *
 * Core building block of transformer architectures.
 * Allows the model to weigh the importance of different parts of the input
 * when processing each element.
 *
 * "Attention Is All You Need" - Vaswani et al., 2017
 * Reference: https://arxiv.org/abs/1706.03762
 *
 * Time Complexity: O(n² × d) where n is sequence length, d is embedding dimension
 * Space Complexity: O(n² + n×d)
 */

import { applyCausalMask, applyDropout, matmul, softmax2D, transpose } from './tensor-ops';

/**
 * Matrix type (2D array)
 */
export type Matrix = ReadonlyArray<ReadonlyArray<number>>;

/**
 * Vector type
 */
export type Vector = ReadonlyArray<number>;

/**
 * Attention configuration
 */
export interface AttentionConfig {
  /** Key/query dimension d_k; must equal the width of every query and key row */
  readonly embedDim: number;
  /** Whether to use scaled dot-product attention */
  readonly scaled?: boolean;
  /** Dropout probability (0-1) on the attention weights; applies only when `training` is true */
  readonly dropout?: number;
  /** Training mode: enables dropout. Defaults to false (inference, deterministic output) */
  readonly training?: boolean;
}

/**
 * Attention output
 */
export interface AttentionOutput {
  /** Output values after applying attention */
  readonly output: Matrix;
  /** Attention weights (for visualization) */
  readonly weights: Matrix;
}

/**
 * Scaled Dot-Product Attention
 *
 * Attention(Q, K, V) = softmax(Q×Kᵀ / √d_k) × V
 *
 * Where:
 * - Q: Query matrix (n × d_k)
 * - K: Key matrix (m × d_k)
 * - V: Value matrix (m × d_v)
 * - n: target sequence length
 * - m: source sequence length
 * - d_k: key/query dimension
 * - d_v: value dimension
 *
 * @param queries - Query vectors
 * @param keys - Key vectors
 * @param values - Value vectors
 * @param config - Attention configuration
 * @returns Attention output with weights
 */
export function scaledDotProductAttention(
  queries: Matrix,
  keys: Matrix,
  values: Matrix,
  config: AttentionConfig,
): AttentionOutput {
  const { scaled = true, dropout = 0, training = false } = config;

  // Validate dimensions
  if (keys.length !== values.length) {
    throw new Error('Keys and values must have same sequence length');
  }
  const dK = keyDimension(queries, keys, config.embedDim);

  // Step 1: Compute attention scores (Q × Kᵀ), scaled by √d_k to prevent softmax saturation
  const scores = attentionScores(queries, keys, dK, scaled);

  // Step 2: Apply softmax to get attention weights
  const weights = softmax2D(scores);

  // Step 3: Apply dropout (training mode only)
  const droppedWeights = training ? applyDropout(weights, dropout) : weights;

  // Step 4: Compute weighted sum of values
  return { output: weightedSum(droppedWeights, values), weights };
}

/**
 * Self-Attention
 *
 * Special case where Q, K, V come from the same sequence.
 * Used in encoder layers.
 *
 * @param input - Input sequence
 * @param wq - Query weight matrix
 * @param wk - Key weight matrix
 * @param wv - Value weight matrix
 * @param config - Attention configuration
 */
export function selfAttention(
  input: Matrix,
  wq: Matrix,
  wk: Matrix,
  wv: Matrix,
  config: AttentionConfig,
): AttentionOutput {
  // Project input to Q, K, V
  const queries = matmul(input, wq);
  const keys = matmul(input, wk);
  const values = matmul(input, wv);

  return scaledDotProductAttention(queries, keys, values, config);
}

/**
 * Additive Attention (Bahdanau Attention)
 *
 * An alternative to dot-product attention.
 * score(q, k) = v^T × tanh(W₁×q + W₂×k)
 *
 * @param queries - Query vectors
 * @param keys - Key vectors
 * @param values - Value vectors
 * @param w1 - Query projection weights
 * @param w2 - Key projection weights
 * @param v - Combination weights
 */
export function additiveAttention(
  queries: Matrix,
  keys: Matrix,
  values: Matrix,
  w1: Matrix,
  w2: Matrix,
  v: Vector,
): AttentionOutput {
  if (keys.length !== values.length) {
    throw new Error('Keys and values must have same sequence length');
  }
  if (w2.length !== w1.length || v.length !== w1.length) {
    throw new Error(
      `Attention dimension mismatch: W₁ (${w1.length} rows), W₂ (${w2.length} rows) and v (${v.length}) must agree`,
    );
  }

  // Project every query and key once: row i holds W₁×qᵢ, row j holds W₂×kⱼ
  const projectedQueries = matmul(queries, transpose(w1));
  const projectedKeys = matmul(keys, transpose(w2));

  // score(i, j) = vᵀ × tanh(W₁×qᵢ + W₂×kⱼ); both projections have width v.length
  const scores = projectedQueries.map((pq) =>
    projectedKeys.map((pk) => {
      let score = 0;
      for (const [d, vd] of v.entries()) {
        score += vd * Math.tanh(pq[d]! + pk[d]!);
      }
      return score;
    }),
  );

  const weights = softmax2D(scores);

  return { output: weightedSum(weights, values), weights };
}

/**
 * Causal (Masked) Attention
 *
 * Prevents positions from attending to subsequent positions.
 * Used in decoder layers for autoregressive generation.
 *
 * @param queries - Query vectors
 * @param keys - Key vectors
 * @param values - Value vectors
 * @param config - Attention configuration
 */
export function causalAttention(
  queries: Matrix,
  keys: Matrix,
  values: Matrix,
  config: AttentionConfig,
): AttentionOutput {
  const { scaled = true, dropout = 0, training = false } = config;

  if (keys.length !== values.length) {
    throw new Error('Keys and values must have same sequence length');
  }
  const dK = keyDimension(queries, keys, config.embedDim);

  // Scores with every future position (j > i) masked to −∞
  const scores = applyCausalMask(attentionScores(queries, keys, dK, scaled));

  // Apply softmax (masked positions get weight exactly 0)
  const weights = softmax2D(scores);

  // Apply dropout (training mode only)
  const droppedWeights = training ? applyDropout(weights, dropout) : weights;

  return { output: weightedSum(droppedWeights, values), weights };
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Key/query dimension d_k, read from the data. Every query and key row must have
 * this width and it must equal the configured `embedDim`; a mismatch throws
 * instead of truncating or zero-padding the dot products.
 */
function keyDimension(queries: Matrix, keys: Matrix, embedDim: number): number {
  const dK = queries[0]?.length ?? keys[0]?.length ?? embedDim;
  if (dK !== embedDim) {
    throw new Error(`Attention dimension mismatch: embedDim ${embedDim} !== row width ${dK}`);
  }
  for (const row of queries) {
    if (row.length !== dK) {
      throw new Error(`Attention dimension mismatch: query row width ${row.length} !== ${dK}`);
    }
  }
  for (const row of keys) {
    if (row.length !== dK) {
      throw new Error(`Attention dimension mismatch: key row width ${row.length} !== ${dK}`);
    }
  }
  return dK;
}

/**
 * Attention scores Q × Kᵀ, divided by √d_k when `scaled` is set. The caller has
 * checked that every query and key row has width d_k.
 */
function attentionScores(queries: Matrix, keys: Matrix, dK: number, scaled: boolean): number[][] {
  // With no keys every query gets an empty score row
  if (keys.length === 0) return queries.map(() => []);

  const scores = matmul(queries, transpose(keys));
  if (!scaled) return scores;

  const scale = Math.sqrt(dK);
  return scores.map((row) => row.map((score) => score / scale));
}

/**
 * Weighted sum of value rows: output[i] = Σⱼ weights[i][j] × values[j].
 * Every value row must have the width of the first.
 */
function weightedSum(weights: Matrix, values: Matrix): number[][] {
  const valueDim = values[0]?.length ?? 0;
  for (const row of values) {
    if (row.length !== valueDim) {
      throw new Error(
        `Attention dimension mismatch: value row width ${row.length} !== ${valueDim}`,
      );
    }
  }

  return matmul(weights, values);
}

/**
 * Visualize attention weights
 *
 * Useful for debugging and interpretation
 */
export function visualizeAttention(weights: Matrix): string {
  let output = 'Attention Weights:\n';
  output += '  ';

  // Column headers
  for (let j = 0; j < weights[0]!.length; j++) {
    output += ` ${j.toString().padStart(4)}`;
  }
  output += '\n';

  // Rows
  for (let i = 0; i < weights.length; i++) {
    output += `${i.toString().padStart(2)}: `;
    for (let j = 0; j < weights[i]!.length; j++) {
      const val = weights[i]![j]!;
      const str = val.toFixed(2);
      output += ` ${str.padStart(4)}`;
    }
    output += '\n';
  }

  return output;
}

/**
 * Random weight matrix with entries drawn uniformly from [−scale, scale)
 */
export function randomWeights(rows: number, cols: number, scale = 0.1): Matrix {
  const weights: number[][] = [];
  for (let i = 0; i < rows; i++) {
    weights[i] = [];
    for (let j = 0; j < cols; j++) {
      weights[i]![j] = (Math.random() * 2 - 1) * scale;
    }
  }
  return weights;
}
