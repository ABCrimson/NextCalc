import { describe, expect, it } from 'vitest';
import { alibiCausalWeights, logSumExp, ntXent, perturbView } from './ml-demos';

describe('ntXent', () => {
  it('matches a hand-computed value for N=1 (denominator has 1 term, loss = 0)', () => {
    const { loss } = ntXent([[1, 0]], [[0, 1]], 0.5);
    expect(loss).toBeCloseTo(0, 12);
  });

  it('matches the closed form for N=2 orthogonal basis views', () => {
    // z = e1, e2 (view 1) and e1, e2 (view 2): each anchor has positive sim 1, two negatives sim 0.
    const tau = 0.5;
    const views = [
      [1, 0],
      [0, 1],
    ];
    const { loss } = ntXent(views, views, tau);
    // denominator over 3 others: positive exp(1/tau), two negatives exp(0)=1
    const expected = Math.log(Math.exp(1 / tau) + 2) - 1 / tau;
    expect(loss).toBeCloseTo(expected, 10);
  });

  it('stays finite at very small tau (log-sum-exp)', () => {
    const view1 = [
      [1, 0.2, 0],
      [0, 1, 0.3],
      [0.5, 0.5, 1],
    ];
    const { loss } = ntXent(view1, perturbView(view1, 0.05), 0.001);
    expect(Number.isFinite(loss)).toBe(true);
  });

  it('gives a lower loss for aligned views than for unrelated views', () => {
    const base = [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ];
    const shifted = [base[1]!, base[2]!, base[3]!, base[0]!];
    expect(ntXent(base, base, 0.5).loss).toBeLessThan(ntXent(base, shifted, 0.5).loss);
  });

  it('rejects invalid input', () => {
    expect(() => ntXent([[1]], [[1]], 0)).toThrow(RangeError);
    expect(() => ntXent([[1]], [], 1)).toThrow(RangeError);
  });
});

describe('logSumExp', () => {
  it('does not overflow', () => {
    expect(logSumExp([1000, 1000])).toBeCloseTo(1000 + Math.log(2), 10);
  });
});

describe('alibiCausalWeights', () => {
  const q = [
    [0.1, 0.2],
    [0.3, -0.1],
    [0.2, 0.4],
    [-0.2, 0.1],
  ];

  it('rows sum to 1, are causal, and zero out future positions', () => {
    const w = alibiCausalWeights(q, q, 0, 4);
    w.forEach((row, i) => {
      expect(row.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12);
      row.forEach((v, j) => {
        if (j > i) expect(v).toBe(0);
      });
    });
  });

  it('with identical logits, weights follow softmax(-slope * distance)', () => {
    const zero = [
      [0, 0],
      [0, 0],
      [0, 0],
    ];
    const w = alibiCausalWeights(zero, zero, 0, 4);
    const slope = 2 ** (-8 / 4);
    const e = [Math.exp(-2 * slope), Math.exp(-slope), 1];
    const sum = e.reduce((s, v) => s + v, 0);
    e.forEach((v, j) => {
      expect(w[2]![j]).toBeCloseTo(v / sum, 12);
    });
  });
});
