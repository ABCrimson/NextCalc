/**
 * Multi-Head Attention
 *
 * Runs multiple attention mechanisms in parallel and combines their outputs.
 * Allows the model to jointly attend to information from different representation
 * subspaces at different positions.
 *
 * "Attention Is All You Need" - Vaswani et al., 2017
 *
 * Time Complexity: O(h × n² × d_k) where h is number of heads
 * Space Complexity: O(h × n² + n×d)
 */

import {
  type AttentionConfig,
  type AttentionOutput,
  causalAttention,
  type Matrix,
  randomWeights,
  scaledDotProductAttention,
} from './attention';
import { matmul } from './tensor-ops';

/**
 * Multi-head attention configuration
 */
export interface MultiHeadAttentionConfig {
  /** Model dimension (must be divisible by numHeads) */
  readonly modelDim: number;
  /** Number of attention heads */
  readonly numHeads: number;
  /** Dropout probability on each head's attention weights; applies only when `training` is true */
  readonly dropout?: number;
  /** Training mode: enables dropout. Defaults to false (inference, deterministic output) */
  readonly training?: boolean;
}

/**
 * Multi-head attention weights
 */
export interface MultiHeadWeights {
  /** Query projection weights for each head */
  readonly wq: ReadonlyArray<Matrix>;
  /** Key projection weights for each head */
  readonly wk: ReadonlyArray<Matrix>;
  /** Value projection weights for each head */
  readonly wv: ReadonlyArray<Matrix>;
  /** Output projection weights */
  readonly wo: Matrix;
}

/**
 * Multi-head attention output
 */
export interface MultiHeadOutput {
  /** Combined output from all heads */
  readonly output: Matrix;
  /** Attention weights from each head */
  readonly headWeights: ReadonlyArray<Matrix>;
}

/**
 * Multi-Head Attention
 *
 * Algorithm:
 * 1. Project Q, K, V to h different subspaces (heads)
 * 2. Run scaled dot-product attention in parallel for each head
 * 3. Concatenate all head outputs
 * 4. Project concatenated output back to model dimension
 *
 * MultiHead(Q, K, V) = Concat(head₁, ..., headₕ) × Wᵒ
 * where headᵢ = Attention(Q×Wᵢᵠ, K×Wᵢᵏ, V×Wᵢᵛ)
 *
 * @param queries - Query matrix (n × d_model)
 * @param keys - Key matrix (m × d_model)
 * @param values - Value matrix (m × d_model)
 * @param weights - Pre-initialized weight matrices
 * @param config - Multi-head configuration
 * @returns Output and attention weights from all heads
 */
export function multiHeadAttention(
  queries: Matrix,
  keys: Matrix,
  values: Matrix,
  weights: MultiHeadWeights,
  config: MultiHeadAttentionConfig,
): MultiHeadOutput {
  return runHeads(scaledDotProductAttention, queries, keys, values, weights, config);
}

/**
 * Initialize weights for multi-head attention
 *
 * Every entry is drawn uniformly from [−√(2 / modelDim), √(2 / modelDim))
 */
export function initializeMultiHeadWeights(config: MultiHeadAttentionConfig): MultiHeadWeights {
  const { modelDim, numHeads } = config;
  const headDim = modelDim / numHeads;

  const scale = Math.sqrt(2 / modelDim);

  // Initialize projection weights for each head
  const wq: Matrix[] = [];
  const wk: Matrix[] = [];
  const wv: Matrix[] = [];

  for (let h = 0; h < numHeads; h++) {
    wq.push(randomWeights(modelDim, headDim, scale));
    wk.push(randomWeights(modelDim, headDim, scale));
    wv.push(randomWeights(modelDim, headDim, scale));
  }

  // Output projection: concatenated dimension (modelDim) → modelDim
  const wo = randomWeights(modelDim, modelDim, scale);

  return { wq, wk, wv, wo };
}

/**
 * Multi-Head Self-Attention
 *
 * Special case where Q = K = V (same input sequence)
 */
export function multiHeadSelfAttention(
  input: Matrix,
  weights: MultiHeadWeights,
  config: MultiHeadAttentionConfig,
): MultiHeadOutput {
  return multiHeadAttention(input, input, input, weights, config);
}

/**
 * Cross-Attention (Encoder-Decoder Attention)
 *
 * Q comes from decoder, K and V come from encoder output.
 * Used in transformer decoder to attend to encoder representations.
 */
export function multiHeadCrossAttention(
  queries: Matrix, // From decoder
  context: Matrix, // From encoder (used as both K and V)
  weights: MultiHeadWeights,
  config: MultiHeadAttentionConfig,
): MultiHeadOutput {
  return multiHeadAttention(queries, context, context, weights, config);
}

/**
 * Masked Multi-Head Attention
 *
 * Applies causal masking to prevent attending to future positions.
 * Used in decoder self-attention.
 */
export function maskedMultiHeadAttention(
  queries: Matrix,
  keys: Matrix,
  values: Matrix,
  weights: MultiHeadWeights,
  config: MultiHeadAttentionConfig,
): MultiHeadOutput {
  return runHeads(causalAttention, queries, keys, values, weights, config);
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Shared multi-head pipeline: project Q, K, V into each head's subspace, run
 * `attend` per head (it throws if a projection's width is not d_k), concatenate
 * the head outputs and apply the output projection Wᵒ.
 */
function runHeads(
  attend: (q: Matrix, k: Matrix, v: Matrix, config: AttentionConfig) => AttentionOutput,
  queries: Matrix,
  keys: Matrix,
  values: Matrix,
  weights: MultiHeadWeights,
  config: MultiHeadAttentionConfig,
): MultiHeadOutput {
  const { numHeads, dropout = 0, training = false } = config;
  const headDim = headDimension(config);
  const attentionConfig: AttentionConfig = { embedDim: headDim, scaled: true, dropout, training };

  const headOutputs: Matrix[] = [];
  const headWeights: Matrix[] = [];

  for (let h = 0; h < numHeads; h++) {
    const wq = weights.wq[h];
    const wk = weights.wk[h];
    const wv = weights.wv[h];
    if (wq === undefined || wk === undefined || wv === undefined) {
      throw new Error(`Multi-head weights are missing projections for head ${h} of ${numHeads}`);
    }

    const { output, weights: attnWeights } = attend(
      matmul(queries, wq),
      matmul(keys, wk),
      matmul(values, wv),
      attentionConfig,
    );

    headOutputs.push(output);
    headWeights.push(attnWeights);
  }

  const output = matmul(concatenateHeads(headOutputs), weights.wo);

  return { output, headWeights };
}

/**
 * Per-head dimension d_k = modelDim / numHeads; throws unless it divides evenly
 */
function headDimension({ modelDim, numHeads }: MultiHeadAttentionConfig): number {
  if (modelDim % numHeads !== 0) {
    throw new Error(`Model dimension ${modelDim} must be divisible by number of heads ${numHeads}`);
  }
  return modelDim / numHeads;
}

/**
 * Concatenate outputs from all heads
 */
function concatenateHeads(heads: ReadonlyArray<Matrix>): Matrix {
  if (heads.length === 0) return [];

  const seqLen = heads[0]!.length;
  const result: number[][] = [];

  for (let i = 0; i < seqLen; i++) {
    const row: number[] = [];
    for (const head of heads) {
      row.push(...(head[i] || []));
    }
    result[i] = row;
  }

  return result;
}

/**
 * Compute attention statistics for analysis
 */
export function computeAttentionStats(headWeights: ReadonlyArray<Matrix>): {
  avgEntropy: number;
  maxAttention: ReadonlyArray<number>;
  headDiversity: number;
} {
  // Average entropy across all heads (measures attention distribution)
  let totalEntropy = 0;
  let count = 0;

  for (const weights of headWeights) {
    for (const row of weights) {
      const entropy = -row.reduce((sum, p) => {
        if (p > 0) {
          return sum + p * Math.log2(p);
        }
        return sum;
      }, 0);
      totalEntropy += entropy;
      count++;
    }
  }

  const avgEntropy = totalEntropy / count;

  // Maximum attention weight in each head
  const maxAttention = headWeights.map((weights) => Math.max(...weights.flat()));

  // Head diversity (how different are the attention patterns?)
  const headDiversity = computeHeadDiversity(headWeights);

  return {
    avgEntropy,
    maxAttention,
    headDiversity,
  };
}

/**
 * Measure diversity between attention heads
 */
function computeHeadDiversity(headWeights: ReadonlyArray<Matrix>): number {
  if (headWeights.length < 2) return 0;

  let totalDissimilarity = 0;
  let comparisons = 0;

  // Compare each pair of heads
  for (let i = 0; i < headWeights.length; i++) {
    for (let j = i + 1; j < headWeights.length; j++) {
      const head1 = headWeights[i]!;
      const head2 = headWeights[j]!;

      // Compute Jensen-Shannon divergence
      const jsd = jensenShannonDivergence(head1, head2);
      totalDissimilarity += jsd;
      comparisons++;
    }
  }

  return totalDissimilarity / comparisons;
}

/**
 * Jensen-Shannon divergence between two distributions
 */
function jensenShannonDivergence(dist1: Matrix, dist2: Matrix): number {
  let jsd = 0;

  for (let i = 0; i < dist1.length; i++) {
    const row1 = dist1[i]!;
    const row2 = dist2[i]!;

    for (let j = 0; j < row1.length; j++) {
      const p = row1[j]!;
      const q = row2[j]!;
      const m = (p + q) / 2;

      if (p > 0) {
        jsd += p * Math.log2(p / m);
      }
      if (q > 0) {
        jsd += q * Math.log2(q / m);
      }
    }
  }

  return jsd / (2 * dist1.length);
}
