/**
 * Linear System Solver
 *
 * One LU factorisation with partial pivoting, shared by every direct solve in
 * the matrix module: {@link solveLinearSystem}, `Matrix.inverse`,
 * `Matrix.determinant` and `Matrix.lu`. It operates on plain
 * `number[][]`/`number[]` (no Matrix allocation overhead), so callers such as
 * the Levenberg-Marquardt damped normal equations in stats/fit.ts use it directly.
 *
 * @module matrix/linear-system
 */

/**
 * Scale-relative pivot tolerance shared by every elimination in this module
 * and in {@link Matrix}: `4096 · max(rows, cols) · ε · max|a_ij|`. A pivot at or
 * below it is numerically zero, so the singularity verdict does not change when
 * the whole matrix is scaled. The factor 4096 sits above Gaussian-elimination
 * round-off: the residue left by eliminating a rank-deficient matrix measures up
 * to about `500 · max(rows, cols) · ε · max|a_ij|`, while Hilbert(9) stays
 * invertible. An all-zero matrix has tolerance 0.
 *
 * @param a - Matrix rows (not modified)
 * @returns The pivot tolerance for `a`
 */
export function pivotTolerance(a: readonly (readonly number[])[]): number {
  let maxAbs = 0;
  let cols = 0;
  for (const row of a) {
    cols = Math.max(cols, row.length);
    for (const v of row) {
      const abs = Math.abs(v);
      if (abs > maxAbs) maxAbs = abs;
    }
  }
  return 4096 * Math.max(a.length, cols) * Number.EPSILON * maxAbs;
}

/**
 * Packed LU factorisation with partial pivoting: `P·A = L·U`.
 *
 * `lu` holds U on and above the diagonal and the multipliers of the unit lower
 * triangular L below it. `perm[k]` is the original row now at position k, so
 * `P[k][perm[k]] = 1`. `sign` is the permutation parity (±1).
 */
export interface LuFactorization {
  readonly lu: number[][];
  readonly perm: number[];
  readonly sign: 1 | -1;
  /** True when some column had no pivot above the tolerance (singular to working precision). */
  readonly singular: boolean;
}

/**
 * Factorises a square matrix by Gaussian elimination with partial pivoting.
 *
 * A column whose largest remaining entry is at or below the pivot tolerance is
 * numerically zero: its sub-diagonal entries and multipliers are set to 0, the
 * factorisation is flagged `singular`, and elimination continues with the next
 * column so that L and U stay defined for rank-deficient input.
 *
 * @param a - Square matrix rows (not modified)
 * @param tol - Pivot tolerance; defaults to {@link pivotTolerance} of `a`
 * @throws Error when `a` is not square
 */
export function luFactorize(
  a: readonly (readonly number[])[],
  tol: number = pivotTolerance(a),
): LuFactorization {
  const n = a.length;
  if (!a.every((row) => row.length === n)) {
    throw new Error('luFactorize: coefficient matrix must be square');
  }

  const lu = a.map((row) => [...row]);
  const perm = Array.from({ length: n }, (_, i) => i);
  let sign: 1 | -1 = 1;
  let singular = false;

  for (let k = 0; k < n; k++) {
    let maxRow = k;
    let maxVal = Math.abs(lu[k]![k]!);
    for (let i = k + 1; i < n; i++) {
      const val = Math.abs(lu[i]![k]!);
      if (val > maxVal) {
        maxVal = val;
        maxRow = i;
      }
    }

    if (maxVal <= tol) {
      singular = true;
      for (let i = k + 1; i < n; i++) lu[i]![k] = 0;
      continue;
    }

    if (maxRow !== k) {
      sign = -sign as 1 | -1;
      // Columns < k hold multipliers, so swapping whole rows keeps L consistent.
      [lu[k], lu[maxRow]] = [lu[maxRow]!, lu[k]!];
      [perm[k], perm[maxRow]] = [perm[maxRow]!, perm[k]!];
    }

    const uk = lu[k]!;
    const pivot = uk[k]!;
    for (let i = k + 1; i < n; i++) {
      const row = lu[i]!;
      const factor = row[k]! / pivot;
      row[k] = factor;
      for (let j = k + 1; j < n; j++) {
        row[j] = row[j]! - factor * uk[j]!;
      }
    }
  }

  return { lu, perm, sign, singular };
}

/**
 * Solves `A·x = b` from a non-singular {@link LuFactorization} by forward and
 * back substitution.
 *
 * @param f - Factorisation of A; must not be `singular`
 * @param b - Right-hand side, one entry per row of A
 */
export function luSolve(f: LuFactorization, b: readonly number[]): number[] {
  const { lu, perm } = f;
  const n = lu.length;
  const x: number[] = new Array(n);

  // L·y = P·b (unit diagonal)
  for (let i = 0; i < n; i++) {
    const row = lu[i]!;
    let sum = b[perm[i]!]!;
    for (let j = 0; j < i; j++) sum -= row[j]! * x[j]!;
    x[i] = sum;
  }
  // U·x = y
  for (let i = n - 1; i >= 0; i--) {
    const row = lu[i]!;
    let sum = x[i]!;
    for (let j = i + 1; j < n; j++) sum -= row[j]! * x[j]!;
    x[i] = sum / row[i]!;
  }
  return x;
}

/**
 * Solves a linear system Ax = b using LU factorisation with partial pivoting.
 *
 * @param a - Square coefficient matrix (not modified)
 * @param b - Right-hand side vector with one entry per row of `a` (not modified)
 * @returns Solution vector x, or null when a pivot is at or below {@link pivotTolerance}
 *   (the system is singular to working precision)
 * @throws Error when `a` is not square or `b.length` differs from `a.length`
 *
 * @example
 * solveLinearSystem([[2, 1], [1, 3]], [3, 5]); // [0.8, 1.4]
 * solveLinearSystem([[1, 1], [1, 1]], [1, 2]); // null (singular)
 */
export function solveLinearSystem(a: number[][], b: number[]): number[] | null {
  if (!a.every((row) => row.length === a.length)) {
    throw new Error('solveLinearSystem: coefficient matrix must be square');
  }
  if (b.length !== a.length) {
    throw new Error(
      `solveLinearSystem: right-hand side has ${b.length} entries for a ${a.length}x${a.length} system`,
    );
  }
  const f = luFactorize(a);
  return f.singular ? null : luSolve(f, b);
}
