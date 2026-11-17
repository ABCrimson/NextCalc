/**
 * NT-Xent (SimCLR) and knowledge-distillation losses checked against hand-computed values.
 */

import { describe, expect, it } from 'vitest';
import { distillationLoss, ntXentLoss } from './contrastive';

const e1 = [1, 0];
const e2 = [0, 1];

describe('ntXentLoss', () => {
  it('equals the hand value log(1 + 2e⁻²) for two aligned pairs of orthogonal 2-D embeddings', () => {
    // Anchor e1: positive e1 (s = 1), negatives e2, e2 (s = 0); τ = 0.5 →
    // ℓ = -log(e² / (e² + 1 + 1)) = log(1 + 2e⁻²), the same for all four anchors.
    const loss = ntXentLoss([e1, e2], [e1, e2], 0.5);
    expect(loss).toBeCloseTo(Math.log(1 + 2 * Math.exp(-2)), 12);
  });

  it('equals log(2 + e²) when the second views are swapped', () => {
    // Anchor e1: positive e2 (s = 0), negatives e2 (s = 0), e1 (s = 1) → ℓ = log(2 + e²)
    const loss = ntXentLoss([e1, e2], [e2, e1], 0.5);
    expect(loss).toBeCloseTo(Math.log(2 + Math.exp(2)), 12);
  });

  it('is lower for identical pairs than for swapped pairs', () => {
    expect(ntXentLoss([e1, e2], [e1, e2])).toBeLessThan(ntXentLoss([e1, e2], [e2, e1]));
  });

  it('is invariant to the scale of the embeddings (cosine similarity)', () => {
    const a = ntXentLoss(
      [
        [1, 2],
        [3, -1],
      ],
      [
        [2, 1],
        [1, -1],
      ],
      0.2,
    );
    const b = ntXentLoss(
      [
        [10, 20],
        [0.3, -0.1],
      ],
      [
        [4, 2],
        [7, -7],
      ],
      0.2,
    );
    expect(a).toBeCloseTo(b, 12);
  });

  it('stays finite at a tiny temperature (log-sum-exp)', () => {
    const loss = ntXentLoss([e1, e2], [e2, e1], 1e-4);
    // ℓ = log(2 + e^(1/τ)) ≈ 1/τ
    expect(loss).toBeCloseTo(1e4, 6);
  });

  it('treats a zero vector as orthogonal to everything', () => {
    const loss = ntXentLoss([[0, 0]], [[0, 0]], 1);
    // Single pair: the positive is the only other sample, ℓ = -log(e⁰/e⁰) = 0
    expect(loss).toBe(0);
  });

  it('rejects mismatched batches, ragged embeddings and bad temperatures', () => {
    expect(() => ntXentLoss([], [])).toThrow(RangeError);
    expect(() => ntXentLoss([e1], [e1, e2])).toThrow(RangeError);
    expect(() => ntXentLoss([e1], [[1, 0, 0]])).toThrow(RangeError);
    expect(() => ntXentLoss([e1], [e1], 0)).toThrow(RangeError);
    expect(() => ntXentLoss([e1], [e1], Number.NaN)).toThrow(RangeError);
  });
});

describe('distillationLoss', () => {
  it('is 0 when teacher and student logits are equal', () => {
    expect(distillationLoss([1, -2, 3], [1, -2, 3], 2)).toBeCloseTo(0, 14);
  });

  it('is KL(teacher ‖ student), not KL(student ‖ teacher)', () => {
    // teacher p = softmax([0, 0]) = [0.5, 0.5]; student q = softmax([ln 9, 0]) = [0.9, 0.1]
    // KL(p‖q) = 0.5·ln(0.5/0.9) + 0.5·ln(0.5/0.1) = ln(5/3) ≈ 0.5108
    // KL(q‖p) = 0.9·ln 1.8 + 0.1·ln 0.2 ≈ 0.3681
    const loss = distillationLoss([0, 0], [Math.log(9), 0], 1);
    expect(loss).toBeCloseTo(Math.log(5 / 3), 12);
    expect(loss).not.toBeCloseTo(0.9 * Math.log(1.8) + 0.1 * Math.log(0.2), 3);
  });

  it('scales by T² at the same soft distributions', () => {
    // At T = 2 the logits [0, 0] and [2·ln 9, 0] give the same p and q as above
    expect(distillationLoss([0, 0], [2 * Math.log(9), 0], 2)).toBeCloseTo(4 * Math.log(5 / 3), 12);
  });

  it('stays finite for large logits', () => {
    const loss = distillationLoss([1000, 0], [0, 1000], 1);
    // p ≈ [1, e⁻¹⁰⁰⁰], log q ≈ [-1000, 0] → KL ≈ 1000
    expect(loss).toBeCloseTo(1000, 6);
  });

  it('handles a 200 000-class vocabulary without overflowing the stack', () => {
    const z = new Array<number>(200_000).fill(0);
    expect(distillationLoss(z, z, 1)).toBe(0);
  });

  it('rejects empty or mismatched logits and bad temperatures', () => {
    expect(() => distillationLoss([], [])).toThrow(RangeError);
    expect(() => distillationLoss([1], [1, 2])).toThrow(RangeError);
    expect(() => distillationLoss([1], [1], -1)).toThrow(RangeError);
  });
});
