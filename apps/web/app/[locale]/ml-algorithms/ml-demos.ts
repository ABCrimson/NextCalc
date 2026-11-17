import { ALiBiPositionalBias } from '@nextcalc/math-engine/algorithms';

/** Scale a vector to unit L2 norm (the zero vector is returned unchanged). */
export function l2Normalize(vector: ReadonlyArray<number>): number[] {
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  return norm === 0 ? [...vector] : vector.map((v) => v / norm);
}

/**
 * Augmented second view of a batch: each embedding plus Gaussian-like noise of the given
 * scale, re-normalised. Row i of the result is the positive partner of row i of the input.
 */
export function perturbView(
  batch: ReadonlyArray<ReadonlyArray<number>>,
  noise: number,
  random: () => number = Math.random,
): number[][] {
  return batch.map((row) => l2Normalize(row.map((v) => v + noise * (random() + random() - 1))));
}

/** Numerically stable log(sum(exp(xs))). */
export function logSumExp(values: ReadonlyArray<number>): number {
  const max = Math.max(...values);
  if (!Number.isFinite(max)) return max;
  return max + Math.log(values.reduce((sum, v) => sum + Math.exp(v - max), 0));
}

export interface NtXentResult {
  /** Mean NT-Xent loss over the 2N anchors */
  readonly loss: number;
  /** Cross-view cosine similarities (N x N): row i = view 1 anchor i, column j = view 2 item j */
  readonly crossSimilarities: number[][];
}

/**
 * NT-Xent (Chen et al., 2020, SimCLR) over two views of an N-item batch.
 *
 * All 2N embeddings (view 1 then view 2) are L2-normalised; for anchor a the positive is the
 * other view of the same item and the denominator runs over the 2N - 1 other embeddings
 * (self-similarity excluded). Each anchor's loss is `logSumExp(sim/tau over k != a) - sim(a, +)/tau`,
 * averaged over all 2N anchors.
 *
 * @throws RangeError if the views differ in size, are empty, or tau is not positive
 */
export function ntXent(
  view1: ReadonlyArray<ReadonlyArray<number>>,
  view2: ReadonlyArray<ReadonlyArray<number>>,
  tau: number,
): NtXentResult {
  const n = view1.length;
  if (n === 0 || view2.length !== n) {
    throw new RangeError('ntXent: both views must hold the same non-zero number of embeddings');
  }
  if (!(tau > 0)) {
    throw new RangeError(`ntXent: tau must be positive, got ${tau}`);
  }
  const z = [...view1, ...view2].map(l2Normalize);
  const dot = (a: ReadonlyArray<number>, b: ReadonlyArray<number>): number =>
    a.reduce((sum, v, k) => sum + v * (b[k] ?? 0), 0);

  let total = 0;
  for (let a = 0; a < 2 * n; a++) {
    const positive = (a + n) % (2 * n);
    const logits: number[] = [];
    for (let k = 0; k < 2 * n; k++) {
      if (k !== a) logits.push(dot(z[a]!, z[k]!) / tau);
    }
    total += logSumExp(logits) - dot(z[a]!, z[positive]!) / tau;
  }

  const crossSimilarities = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => dot(z[i]!, z[n + j]!)),
  );
  return { loss: total / (2 * n), crossSimilarities };
}

/**
 * Causal attention weights with an ALiBi bias (Press et al., 2022) on the pre-softmax logits:
 * `softmax_j(q_i . k_j / sqrt(d) - slope * (i - j))` for j <= i; future positions get weight 0.
 */
export function alibiCausalWeights(
  queries: ReadonlyArray<ReadonlyArray<number>>,
  keys: ReadonlyArray<ReadonlyArray<number>>,
  headIndex: number,
  numHeads: number,
): number[][] {
  const headDim = queries[0]?.length ?? 1;
  const logits = queries.map((q) =>
    keys.map((k) => q.reduce((sum, v, c) => sum + v * (k[c] ?? 0), 0) / Math.sqrt(headDim)),
  );
  // For j <= i the bias is -slope * (i - j), the causal part of the ALiBi distance penalty.
  const biased = new ALiBiPositionalBias(numHeads).applyBias(logits, headIndex);
  return biased.map((row, i) => {
    const visible = row.slice(0, i + 1);
    const max = Math.max(...visible);
    const exps = visible.map((v) => Math.exp(v - max));
    const sum = exps.reduce((s, v) => s + v, 0);
    return row.map((_, j) => (j <= i ? (exps[j] ?? 0) / sum : 0));
  });
}
