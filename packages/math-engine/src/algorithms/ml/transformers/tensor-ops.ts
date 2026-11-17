/**
 * Tensor Operations
 *
 * The dense matrix kernels shared by the attention, multi-head attention and
 * transformer block modules: matrix product, transpose, row-wise softmax,
 * inverted dropout and the causal mask.
 *
 * The public API speaks `Matrix` (nested arrays). `matmul` converts its operands
 * once to row-major `Float64Array` buffers and runs its inner loops on those, so
 * the hot loop does no bounds-checked nested lookups. Inside the kernels every
 * typed-array index is below `rows × cols` by construction, which is why reads
 * carry a non-null assertion.
 */

import type { Matrix, Vector } from './attention';

/**
 * Row-major dense matrix: element (i, j) is `data[i * cols + j]`
 */
interface DenseMatrix {
  readonly rows: number;
  readonly cols: number;
  readonly data: Float64Array;
}

/**
 * Copy a nested-array matrix into a row-major buffer.
 *
 * @throws RangeError if the rows do not all have the width of the first row
 */
function toDense(matrix: Matrix, name: string): DenseMatrix {
  const rows = matrix.length;
  const cols = matrix[0]?.length ?? 0;
  const data = new Float64Array(rows * cols);
  for (const [i, row] of matrix.entries()) {
    if (row.length !== cols) {
      throw new RangeError(
        `Matrix dimension mismatch: ${name} row ${i} has width ${row.length}, expected ${cols}`,
      );
    }
    data.set(row, i * cols);
  }
  return { rows, cols, data };
}

/**
 * Copy a row-major buffer back into nested arrays
 */
function fromDense({ rows, cols, data }: DenseMatrix): number[][] {
  return Array.from({ length: rows }, (_, i) =>
    Array.from(data.subarray(i * cols, (i + 1) * cols)),
  );
}

/**
 * Matrix product A × B, optionally plus a bias row broadcast over every output
 * row: result[i][j] = bias[j] + Σₖ A[i][k] × B[k][j].
 *
 * Each entry accumulates its terms in ascending k, starting from the bias (or 0).
 *
 * @param a - Left operand (m × p); an empty matrix yields an empty result
 * @param b - Right operand (p × n)
 * @param bias - Optional bias of length n
 * @throws Error if the inner dimensions differ, RangeError on ragged rows or a bias of the wrong length
 */
export function matmul(a: Matrix, b: Matrix, bias?: Vector): number[][] {
  const left = toDense(a, 'left operand');
  const right = toDense(b, 'right operand');
  const m = left.rows;
  const p = left.cols;
  const n = right.cols;

  if (m > 0 && p !== right.rows) {
    throw new Error(`Matrix dimension mismatch: ${p} !== ${right.rows}`);
  }
  if (bias !== undefined && bias.length !== n) {
    throw new RangeError(`Matrix dimension mismatch: bias length ${bias.length} !== ${n}`);
  }

  const out = new Float64Array(m * n);
  const lhs = left.data;
  const rhs = right.data;

  for (let i = 0; i < m; i++) {
    const outRow = i * n;
    if (bias !== undefined) out.set(bias, outRow);
    const leftRow = i * p;
    for (let k = 0; k < p; k++) {
      const aik = lhs[leftRow + k]!;
      const rightRow = k * n;
      for (let j = 0; j < n; j++) {
        out[outRow + j] = out[outRow + j]! + aik * rhs[rightRow + j]!;
      }
    }
  }

  return fromDense({ rows: m, cols: n, data: out });
}

/**
 * Transpose: result[j][i] = matrix[i][j]
 *
 * @throws RangeError on ragged rows
 */
export function transpose(matrix: Matrix): number[][] {
  const { rows, cols, data } = toDense(matrix, 'transpose operand');
  return Array.from({ length: cols }, (_, j) =>
    Array.from({ length: rows }, (_, i) => data[i * cols + j]!),
  );
}

/**
 * Row-wise softmax. Each row's maximum is subtracted before exponentiating, so
 * large logits (1e4 and beyond) stay finite. A score of −∞ gets weight exactly 0.
 */
export function softmax2D(matrix: Matrix): number[][] {
  return matrix.map((row) => {
    let max = Number.NEGATIVE_INFINITY;
    for (const x of row) {
      if (x > max) max = x;
    }
    const exps = row.map((x) => Math.exp(x - max));
    let sum = 0;
    for (const e of exps) sum += e;
    return exps.map((e) => e / sum);
  });
}

/**
 * Inverted dropout: zero each element with the given probability and scale the
 * survivors by 1 / (1 − p), so the expected value of every element is unchanged.
 * Callers apply it only in training mode.
 *
 * `rng` draws once per element in row-major order and must return values in
 * [0, 1); it defaults to `Math.random`. With p = 0 the input is returned as is.
 *
 * @throws RangeError if probability is not in [0, 1]
 */
export function applyDropout(
  matrix: Matrix,
  probability: number,
  rng: () => number = Math.random,
): Matrix {
  if (!(probability >= 0 && probability <= 1)) {
    throw new RangeError(`Dropout probability must be in [0, 1], got ${probability}`);
  }
  if (probability === 0) return matrix;

  const scale = 1 / (1 - probability);
  return matrix.map((row) => row.map((val) => (rng() < probability ? 0 : val * scale)));
}

/**
 * Causal mask: every score at a future position (column j > row i) becomes −∞,
 * so `softmax2D` gives it weight exactly 0.
 */
export function applyCausalMask(scores: Matrix): number[][] {
  return scores.map((row, i) => row.map((score, j) => (j > i ? Number.NEGATIVE_INFINITY : score)));
}
