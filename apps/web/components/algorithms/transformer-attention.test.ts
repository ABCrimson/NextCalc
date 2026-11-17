import { describe, expect, it } from 'vitest';
import {
  computeAttentionHeads,
  computeAttentionScores,
  embedTokens,
  fitTokens,
  generateWeights,
  matmul,
  PAD_TOKEN,
} from './transformer-attention';

const base = { numHeads: 4, dModel: 64, sequenceLength: 6 };
const scoresOf = (tokens: string[], head = 0) =>
  computeAttentionHeads({ ...base, tokens })[head]?.scores.map((r) => r.map(Number)) ?? [];

describe('computeAttentionHeads', () => {
  it('depends on the tokens, not only on the shape', () => {
    const a = scoresOf(['The', 'cat', 'sat', 'on', 'the', 'mat']);
    const b = scoresOf(['A', 'dog', 'ran', 'to', 'a', 'park']);
    expect(a).not.toEqual(b);
  });

  it('is deterministic for the same tokens', () => {
    const t = ['The', 'cat', 'sat', 'on', 'the', 'mat'];
    expect(scoresOf(t)).toEqual(scoresOf(t));
  });

  it('every row is a probability distribution', () => {
    for (const row of scoresOf(['x', 'y', 'z', PAD_TOKEN, 'w', PAD_TOKEN], 2)) {
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      for (const p of row) expect(p).toBeGreaterThanOrEqual(0);
    }
  });

  it('gives [PAD] keys exactly zero attention', () => {
    const tokens = ['The', 'cat', PAD_TOKEN, 'sat', PAD_TOKEN, PAD_TOKEN];
    for (let h = 0; h < base.numHeads; h++) {
      for (const row of scoresOf(tokens, h)) {
        expect(row[2]).toBe(0);
        expect(row[4]).toBe(0);
        expect(row[5]).toBe(0);
      }
    }
  });

  it('attends uniformly-valid (no NaN) when every token is padding', () => {
    const rows = scoresOf(Array(6).fill(PAD_TOKEN));
    for (const row of rows) {
      expect(row.every(Number.isFinite)).toBe(true);
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    }
  });

  it('exposes Q, K, V of shape sequenceLength x d_k', () => {
    const [head] = computeAttentionHeads({ ...base, tokens: ['a', 'b'] });
    expect(head?.queryWeights).toHaveLength(6);
    expect(head?.keyWeights[0]).toHaveLength(16);
    expect(head?.valueWeights[0]).toHaveLength(16);
  });
});

describe('computeAttentionScores against an independent reference', () => {
  it('matches the closed-form softmax(QK^T/sqrt(d))', () => {
    const q = [
      [1, 0],
      [0, 1],
    ];
    const k = [
      [2, 0],
      [0, 2],
    ];
    const s = computeAttentionScores(q, k, 2, [true, true]).map((r) => r.map(Number));
    const e = Math.exp(2 / Math.SQRT2);
    expect(s[0]?.[0]).toBeCloseTo(e / (e + 1), 12);
    expect(s[0]?.[1]).toBeCloseTo(1 / (e + 1), 12);
    expect(s[1]?.[1]).toBeCloseTo(e / (e + 1), 12);
  });

  it('embeds equal tokens identically up to the position term', () => {
    const x = embedTokens(['a', 'a'], 8);
    const y = embedTokens(['a', 'b'], 8);
    expect(x[0]).toEqual(y[0]);
    expect(x[1]).not.toEqual(y[1]);
  });

  it('matmul and generateWeights have the right shape', () => {
    const w = generateWeights(4, 3, 1);
    expect(matmul([[1, 2, 3, 4]], w)[0]).toHaveLength(3);
    expect(fitTokens(['a'], 3)).toEqual(['a', PAD_TOKEN, PAD_TOKEN]);
  });
});
