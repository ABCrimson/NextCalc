/**
 * Tests for the shared tensor kernels: matmul against a naive triple loop,
 * softmax normalisation and overflow safety, inverted dropout statistics,
 * and the causal mask.
 */

import { describe, expect, it } from 'vitest';
import { causalAttention } from '../attention';
import { applyCausalMask, applyDropout, matmul, softmax2D, transpose } from '../tensor-ops';

/** Mulberry32: a small seeded PRNG returning values in [0, 1) */
function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomMatrix(rows: number, cols: number, rng: () => number): number[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => rng() * 2 - 1));
}

/** Reference product: result[i][j] = Σₖ a[i][k] × b[k][j], summed in ascending k */
function naiveMatmul(a: number[][], b: number[][]): number[][] {
  const p = b.length;
  const n = b[0]?.length ?? 0;
  return a.map((row) =>
    Array.from({ length: n }, (_, j) => {
      let sum = 0;
      for (let k = 0; k < p; k++) sum += (row[k] ?? Number.NaN) * (b[k]?.[j] ?? Number.NaN);
      return sum;
    }),
  );
}

describe('matmul', () => {
  it('equals a naive triple loop on random shapes', () => {
    const rng = seededRng(7);
    for (let trial = 0; trial < 25; trial++) {
      const m = 1 + Math.floor(rng() * 9);
      const p = 1 + Math.floor(rng() * 9);
      const n = 1 + Math.floor(rng() * 9);
      const a = randomMatrix(m, p, rng);
      const b = randomMatrix(p, n, rng);
      // Same summation order as the reference, so the results agree exactly
      expect(matmul(a, b)).toEqual(naiveMatmul(a, b));
    }
  });

  it('adds the bias row to every output row', () => {
    const rng = seededRng(11);
    const a = randomMatrix(4, 3, rng);
    const b = randomMatrix(3, 5, rng);
    const bias = [0.5, -1, 2, 0, 3];
    const product = naiveMatmul(a, b);
    const withBias = matmul(a, b, bias);
    for (const [i, row] of withBias.entries()) {
      for (const [j, value] of row.entries()) {
        expect(value).toBeCloseTo((product[i]?.[j] ?? Number.NaN) + (bias[j] ?? Number.NaN), 12);
      }
    }
  });

  it('computes a known 2 × 2 product', () => {
    expect(
      matmul(
        [
          [1, 2],
          [3, 4],
        ],
        [
          [5, 6],
          [7, 8],
        ],
      ),
    ).toEqual([
      [19, 22],
      [43, 50],
    ]);
  });

  it('rejects mismatched inner dimensions, ragged rows and a bias of the wrong length', () => {
    expect(() => matmul([[1, 2]], [[1, 2]])).toThrow(/dimension mismatch/);
    expect(() => matmul([[1, 2], [3]], [[1], [2]])).toThrow(RangeError);
    expect(() => matmul([[1, 2]], [[1], [2]], [1, 2])).toThrow(RangeError);
  });

  it('returns an empty result for an empty left operand', () => {
    expect(matmul([], [[1, 2]])).toEqual([]);
  });
});

describe('transpose', () => {
  it('swaps rows and columns', () => {
    expect(
      transpose([
        [1, 2, 3],
        [4, 5, 6],
      ]),
    ).toEqual([
      [1, 4],
      [2, 5],
      [3, 6],
    ]);
  });
});

describe('softmax2D', () => {
  it('normalises every row to sum 1', () => {
    const rng = seededRng(3);
    for (const row of softmax2D(randomMatrix(6, 9, rng))) {
      expect(row.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 12);
    }
  });

  it('stays finite for logits of 1e4 and matches the closed form', () => {
    // softmax(c, c + ln 3) = (1/4, 3/4) for any c, including c = 1e4 where exp(c) overflows
    const [row] = softmax2D([[1e4, 1e4 + Math.log(3)]]);
    expect(row?.every(Number.isFinite)).toBe(true);
    expect(row?.[0]).toBeCloseTo(0.25, 12);
    expect(row?.[1]).toBeCloseTo(0.75, 12);

    const [wide] = softmax2D([[1e4, -1e4, 0, 1e4]]);
    expect(wide?.every(Number.isFinite)).toBe(true);
    expect(wide).toEqual([0.5, 0, 0, 0.5]);
  });
});

describe('applyDropout', () => {
  it('is the identity with p = 0', () => {
    const matrix = [
      [1, 2],
      [3, 4],
    ];
    expect(applyDropout(matrix, 0, seededRng(1))).toBe(matrix);
  });

  it('preserves the mean within 5% with p = 0.5 and a seeded rng', () => {
    const rng = seededRng(2026);
    const matrix = Array.from({ length: 100 }, () => new Array<number>(100).fill(1));
    const dropped = applyDropout(matrix, 0.5, rng);
    const values = dropped.flat();
    const mean = values.reduce((s, x) => s + x, 0) / values.length;
    expect(Math.abs(mean - 1)).toBeLessThan(0.05);
    // Inverted dropout: every survivor is scaled by 1 / (1 − p) = 2
    expect(values.every((x) => x === 0 || x === 2)).toBe(true);
  });

  it('drops everything with p = 1 and rejects probabilities outside [0, 1]', () => {
    expect(applyDropout([[1, 2, 3]], 1, seededRng(5))).toEqual([[0, 0, 0]]);
    expect(() => applyDropout([[1]], -0.1)).toThrow(RangeError);
    expect(() => applyDropout([[1]], 1.5)).toThrow(RangeError);
    expect(() => applyDropout([[1]], Number.NaN)).toThrow(RangeError);
  });
});

describe('causal mask', () => {
  it('masks every j > i to −∞ and keeps the rest', () => {
    expect(
      applyCausalMask([
        [1, 2, 3],
        [4, 5, 6],
      ]),
    ).toEqual([
      [1, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
      [4, 5, Number.NEGATIVE_INFINITY],
    ]);
  });

  it('gives future positions exactly zero attention weight', () => {
    const rng = seededRng(9);
    const x = randomMatrix(5, 4, rng);
    const masked = softmax2D(applyCausalMask(randomMatrix(5, 5, rng)));
    const { weights } = causalAttention(x, x, x, { embedDim: 4 });
    for (const w of [masked, weights]) {
      for (const [i, row] of w.entries()) {
        for (const [j, value] of row.entries()) {
          if (j > i) expect(value).toBe(0);
        }
        expect(row.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12);
      }
    }
  });
});
