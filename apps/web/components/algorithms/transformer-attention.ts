/**
 * Pure scaled dot-product attention for the TransformerVisualizer.
 *
 * Every head owns deterministic, untrained projection matrices W_Q, W_K, W_V
 * (seeded PRNG, Glorot-uniform scale). Tokens become embeddings (a seeded
 * vector per token string plus sinusoidal positions), so the attention matrix
 * `softmax(Q·Kᵀ/√d_k + mask)` depends on the user's tokens. `[PAD]` keys are
 * masked out.
 */

import { type AttentionHead, type AttentionScore, createAttentionScore } from './types';

/** The padding token; keys at these positions receive zero attention. */
export const PAD_TOKEN = '[PAD]';

/** Seed shared by every projection so SSR and client agree. */
const SEED_BASE = 42;

type Matrix = ReadonlyArray<ReadonlyArray<number>>;

/** Linear congruential generator (Numerical Recipes parameters). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** FNV-1a 32-bit hash of a string. */
export function hashToken(token: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Deterministic Glorot-uniform matrix of shape rows × cols. */
export function generateWeights(rows: number, cols: number, seed: number): Matrix {
  const random = seededRandom(seed);
  const limit = Math.sqrt(6 / (rows + cols));
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => (random() * 2 - 1) * limit),
  );
}

/**
 * Embedding matrix X (tokens.length × dModel): a seeded per-token vector in
 * [-1, 1] plus the sinusoidal positional encoding of Vaswani et al. (2017).
 */
export function embedTokens(tokens: ReadonlyArray<string>, dModel: number): Matrix {
  return tokens.map((token, pos) => {
    const random = seededRandom(hashToken(token));
    return Array.from({ length: dModel }, (_, d) => {
      const base = random() * 2 - 1;
      const angle = pos / 10000 ** ((2 * Math.floor(d / 2)) / dModel);
      return base + (d % 2 === 0 ? Math.sin(angle) : Math.cos(angle));
    });
  });
}

/** Matrix product A (n × k) · B (k × m). */
export function matmul(a: Matrix, b: Matrix): number[][] {
  const inner = b.length;
  const cols = b[0]?.length ?? 0;
  return a.map((row) =>
    Array.from({ length: cols }, (_, c) => {
      let sum = 0;
      for (let k = 0; k < inner; k++) sum += (row[k] ?? 0) * (b[k]?.[c] ?? 0);
      return sum;
    }),
  );
}

/**
 * softmax(Q·Kᵀ / √d_k) with masked keys excluded. A row with no visible key
 * (every token is padding) falls back to attending over all keys.
 */
export function computeAttentionScores(
  queries: Matrix,
  keys: Matrix,
  dK: number,
  keyMask: ReadonlyArray<boolean>,
): ReadonlyArray<ReadonlyArray<AttentionScore>> {
  const seqLen = queries.length;
  const anyVisible = keyMask.some(Boolean);
  const visible = (j: number) => (anyVisible ? keyMask[j] === true : true);

  return queries.map((q) => {
    const logits = Array.from({ length: seqLen }, (_, j) => {
      if (!visible(j)) return Number.NEGATIVE_INFINITY;
      let dot = 0;
      for (let k = 0; k < dK; k++) dot += (q[k] ?? 0) * (keys[j]?.[k] ?? 0);
      return dot / Math.sqrt(dK);
    });
    const max = Math.max(...logits);
    const exps = logits.map((s) => (s === Number.NEGATIVE_INFINITY ? 0 : Math.exp(s - max)));
    const sum = exps.reduce((a, b) => a + b, 0);
    return exps.map((e) => createAttentionScore(e / sum));
  });
}

/** Fit a token list to exactly `length` entries, padding with `[PAD]`. */
export function fitTokens(tokens: ReadonlyArray<string>, length: number): string[] {
  return Array.from({ length }, (_, i) => tokens[i] ?? PAD_TOKEN);
}

/**
 * Build every head: Q = X·W_Q, K = X·W_K, V = X·W_V with per-head seeds, then
 * the masked attention matrix. `queryWeights`/`keyWeights`/`valueWeights`
 * hold the projected Q, K and V (sequenceLength × d_k).
 */
export function computeAttentionHeads(config: {
  readonly numHeads: number;
  readonly dModel: number;
  readonly sequenceLength: number;
  readonly tokens: ReadonlyArray<string>;
}): ReadonlyArray<AttentionHead> {
  const dK = Math.max(1, Math.floor(config.dModel / config.numHeads));
  const tokens = fitTokens(config.tokens, config.sequenceLength);
  const x = embedTokens(tokens, config.dModel);
  const keyMask = tokens.map((t) => t !== PAD_TOKEN);

  return Array.from({ length: config.numHeads }, (_, headId) => {
    const seed = SEED_BASE + headId * 3;
    const queryWeights = matmul(x, generateWeights(config.dModel, dK, seed));
    const keyWeights = matmul(x, generateWeights(config.dModel, dK, seed + 1));
    const valueWeights = matmul(x, generateWeights(config.dModel, dK, seed + 2));
    return {
      headId,
      scores: computeAttentionScores(queryWeights, keyWeights, dK, keyMask),
      queryWeights,
      keyWeights,
      valueWeights,
    };
  });
}
