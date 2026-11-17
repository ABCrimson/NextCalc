/**
 * Immutable Matrix class with type safety
 * Follows numpy-style API for familiarity
 *
 * @example
 * const m = new Matrix([[1, 2], [3, 4]]);
 * const inv = m.inverse();
 * const det = m.determinant();
 */

import { type LuFactorization, luFactorize, luSolve, pivotTolerance } from './linear-system';

/** Determinant from a factorisation: 0 when singular, else sign · ∏ U_ii. */
function luDeterminant(f: LuFactorization): number {
  if (f.singular) return 0;
  let det: number = f.sign;
  for (let i = 0; i < f.lu.length; i++) det *= f.lu[i]![i]!;
  return det;
}

/** Outcome of `Matrix.powerIteration`: a converged real dominant pair, or the last estimate. */
export type PowerIterationResult =
  | {
      readonly kind: 'converged';
      readonly eigenvalue: number;
      readonly eigenvector: Matrix;
      readonly iterations: number;
    }
  | { readonly kind: 'notConverged'; readonly estimate: number; readonly iterations: number };

/**
 * Matrix class with immutable operations
 */
export class Matrix {
  private readonly data: number[][];
  readonly rows: number;
  readonly cols: number;

  constructor(data: number[][] | number, cols?: number) {
    if (typeof data === 'number') {
      // Create zero matrix: new Matrix(3, 4) → 3x4 zero matrix
      const nCols = cols ?? data;
      if (!Number.isInteger(data) || !Number.isInteger(nCols) || data < 1 || nCols < 1) {
        throw new Error(`Matrix dimensions must be positive integers: ${data}x${nCols}`);
      }
      this.rows = data;
      this.cols = nCols;
      this.data = Array(this.rows)
        .fill(0)
        .map(() => Array(this.cols).fill(0));
    } else {
      this.data = data.map((row) => [...row]); // Deep copy
      this.rows = data.length;
      this.cols = data[0]?.length ?? 0;
      this.validate();
    }
  }

  private validate(): void {
    if (this.rows === 0 || this.cols === 0) {
      throw new Error('Matrix cannot be empty');
    }
    // Check all rows have same length
    if (!this.data.every((row) => row.length === this.cols)) {
      throw new Error('All rows must have the same length');
    }
    for (let i = 0; i < this.rows; i++) {
      const row = this.data[i]!;
      for (let j = 0; j < this.cols; j++) {
        if (!Number.isFinite(row[j])) {
          throw new Error(`Matrix entries must be finite: (${i}, ${j})`);
        }
      }
    }
  }

  // Accessors
  get(row: number, col: number): number {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      throw new Error(`Index out of bounds: (${row}, ${col})`);
    }
    const rowData = this.data[row];
    if (!rowData) {
      throw new Error(`Row ${row} is undefined`);
    }
    const value = rowData[col];
    if (value === undefined) {
      throw new Error(`Column ${col} is undefined in row ${row}`);
    }
    return value;
  }

  set(row: number, col: number, value: number): Matrix {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      throw new Error(`Index out of bounds: (${row}, ${col})`);
    }
    const newData = this.data.map((r) => [...r]);
    const targetRow = newData[row];
    if (!targetRow) {
      throw new Error(`Row ${row} is undefined`);
    }
    targetRow[col] = value;
    return new Matrix(newData);
  }

  // Matrix Operations
  add(other: Matrix): Matrix {
    if (this.rows !== other.rows || this.cols !== other.cols) {
      throw new Error(
        `Cannot add matrices with different dimensions: ${this.rows}x${this.cols} and ${other.rows}x${other.cols}`,
      );
    }

    const result = this.data.map((row, i) => row.map((val, j) => val + other.get(i, j)));

    return new Matrix(result);
  }

  subtract(other: Matrix): Matrix {
    return this.add(other.scale(-1));
  }

  scale(scalar: number): Matrix {
    const result = this.data.map((row) => row.map((val) => val * scalar));
    return new Matrix(result);
  }

  multiply(other: Matrix): Matrix {
    if (this.cols !== other.rows) {
      throw new Error(
        `Cannot multiply ${this.rows}x${this.cols} matrix by ${other.rows}x${other.cols} matrix`,
      );
    }

    // i-k-j order over the raw rows: no bounds-checked get() in the O(n³) loop,
    // and each result entry still sums its products in ascending k.
    const b = other.data;
    const result = this.data.map((aRow) => {
      const row = new Array<number>(other.cols).fill(0);
      for (let k = 0; k < this.cols; k++) {
        const aik = aRow[k]!;
        const bRow = b[k]!;
        for (let j = 0; j < other.cols; j++) {
          row[j]! += aik * bRow[j]!;
        }
      }
      return row;
    });

    return new Matrix(result);
  }

  transpose(): Matrix {
    const result: number[][] = Array(this.cols)
      .fill(0)
      .map(() => Array(this.rows).fill(0));

    for (let i = 0; i < this.rows; i++) {
      for (let j = 0; j < this.cols; j++) {
        const row = result[j];
        if (row) {
          row[i] = this.get(i, j);
        }
      }
    }

    return new Matrix(result);
  }

  determinant(): number {
    if (this.rows !== this.cols) {
      throw new Error('Determinant only defined for square matrices');
    }

    if (this.rows === 1) {
      return this.get(0, 0);
    }

    if (this.rows === 2) {
      return this.get(0, 0) * this.get(1, 1) - this.get(0, 1) * this.get(1, 0);
    }

    // LU with partial pivoting for larger matrices
    return luDeterminant(luFactorize(this.data));
  }

  inverse(): Matrix {
    if (this.rows !== this.cols) {
      throw new Error('Inverse only defined for square matrices');
    }

    // The factorisation detects singularity itself (a pivot at or below the
    // scale-relative tolerance), so no separate determinant pass runs first.
    const n = this.rows;
    const f = luFactorize(this.data);
    if (f.singular) {
      throw new Error('Matrix is singular (determinant ≈ 0)');
    }

    // Column j of the inverse solves A·x = e_j.
    const columns = Array.from({ length: n }, (_, j) => {
      const e = new Array<number>(n).fill(0);
      e[j] = 1;
      return luSolve(f, e);
    });
    return new Matrix(Array.from({ length: n }, (_, i) => columns.map((col) => col[i]!)));
  }

  /**
   * LU factorisation with partial pivoting: PA = LU, L unit lower triangular,
   * U upper triangular, P a permutation matrix. A column whose largest
   * remaining entry is at or below the pivot tolerance is numerically zero:
   * its sub-diagonal entries are set to 0, its multipliers stay 0, the
   * determinant is 0, and elimination continues with the next column.
   */
  private luDecomposition(): { L: Matrix; U: Matrix; P: Matrix; determinant: number } {
    const n = this.rows;
    const f = luFactorize(this.data);

    const l = f.lu.map((row, i) => row.map((v, j) => (j < i ? v : i === j ? 1 : 0)));
    const u = f.lu.map((row, i) => row.map((v, j) => (j >= i ? v : 0)));
    const p = f.perm.map((src) => Array.from({ length: n }, (_, j) => (j === src ? 1 : 0)));

    return {
      L: new Matrix(l),
      U: new Matrix(u),
      P: new Matrix(p),
      determinant: luDeterminant(f),
    };
  }

  // Static factory methods
  static identity(n: number): Matrix {
    const data = Array(n)
      .fill(0)
      .map((_, i) =>
        Array(n)
          .fill(0)
          .map((_, j) => (i === j ? 1 : 0)),
      );
    return new Matrix(data);
  }

  static zeros(rows: number, cols: number): Matrix {
    return new Matrix(rows, cols);
  }

  static ones(rows: number, cols: number): Matrix {
    const data = Array(rows)
      .fill(0)
      .map(() => Array(cols).fill(1));
    return new Matrix(data);
  }

  static random(rows: number, cols: number, min = 0, max = 1): Matrix {
    const data = Array(rows)
      .fill(0)
      .map(() =>
        Array(cols)
          .fill(0)
          .map(() => min + Math.random() * (max - min)),
      );
    return new Matrix(data);
  }

  // Utility methods
  toString(): string {
    return this.data.map((row) => row.map((v) => v.toFixed(4)).join('\t')).join('\n');
  }

  toLatex(): string {
    const rows = this.data.map((row) => row.join(' & ')).join(' \\\\ ');
    return `\\begin{bmatrix} ${rows} \\end{bmatrix}`;
  }

  toArray(): number[][] {
    return this.data.map((row) => [...row]);
  }

  equals(other: Matrix, tolerance = 1e-10): boolean {
    if (this.rows !== other.rows || this.cols !== other.cols) {
      return false;
    }

    for (let i = 0; i < this.rows; i++) {
      for (let j = 0; j < this.cols; j++) {
        if (Math.abs(this.get(i, j) - other.get(i, j)) > tolerance) {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Trace - Sum of diagonal elements
   * Only defined for square matrices
   */
  trace(): number {
    if (this.rows !== this.cols) {
      throw new Error('Trace only defined for square matrices');
    }

    let sum = 0;
    for (let i = 0; i < this.rows; i++) {
      sum += this.get(i, i);
    }
    return sum;
  }

  /**
   * Rank - number of linearly independent rows/columns, counted as the pivots
   * of a partially pivoted row reduction.
   *
   * @param tolerance - Pivot threshold in the matrix's own scale; a pivot at or
   *   below it counts as zero. Defaults to the scale-relative pivot tolerance
   *   `4096 · max(rows, cols) · ε · max|a_ij|`.
   */
  rank(tolerance?: number): number {
    return this.rowEchelon(tolerance ?? pivotTolerance(this.data)).pivotCols.length;
  }

  /**
   * Row echelon form by Gaussian elimination with partial pivoting. Each pivot
   * row is scaled to a leading 1; a column whose largest remaining entry is at
   * or below `tolerance` has no pivot and its remaining entries are set to 0.
   */
  private rowEchelon(tolerance: number): { m: number[][]; pivotCols: number[] } {
    // Local plain array: Matrix.set() deep-copies, which is O(n²) per write.
    const m: number[][] = this.data.map((row) => [...row]);
    const pivotCols: number[] = [];
    let r = 0;

    for (let lead = 0; lead < this.cols && r < this.rows; lead++) {
      let maxRow = r;
      let maxVal = Math.abs(m[r]![lead]!);
      for (let i = r + 1; i < this.rows; i++) {
        const val = Math.abs(m[i]![lead]!);
        if (val > maxVal) {
          maxVal = val;
          maxRow = i;
        }
      }

      if (maxVal <= tolerance) {
        for (let i = r; i < this.rows; i++) m[i]![lead] = 0;
        continue;
      }

      [m[r], m[maxRow]] = [m[maxRow]!, m[r]!];
      const pivotRow = m[r]!;
      const pivot = pivotRow[lead]!;
      for (let j = lead; j < this.cols; j++) pivotRow[j] = pivotRow[j]! / pivot;
      pivotRow[lead] = 1;

      for (let i = r + 1; i < this.rows; i++) {
        const row = m[i]!;
        const factor = row[lead]!;
        for (let j = lead; j < this.cols; j++) row[j] = row[j]! - factor * pivotRow[j]!;
        row[lead] = 0;
      }

      pivotCols.push(lead);
      r++;
    }

    return { m, pivotCols };
  }

  /**
   * Frobenius norm (square root of the sum of squares of all entries), scaled
   * by the largest |entry| so it neither overflows nor underflows. Entries are
   * finite by construction.
   */
  frobeniusNorm(): number {
    let scale = 0;
    for (const row of this.data) {
      for (const v of row) {
        const abs = Math.abs(v);
        if (abs > scale) scale = abs;
      }
    }
    if (scale === 0) return 0;

    let sum = 0;
    for (const row of this.data) {
      for (const v of row) {
        const x = v / scale;
        sum += x * x;
      }
    }
    return scale * Math.sqrt(sum);
  }

  /**
   * Singular values in descending order, by one-sided Jacobi (Hestenes)
   * rotations that orthogonalise the columns of the taller orientation.
   */
  singularValues(): number[] {
    const tall = this.rows >= this.cols;
    const m = tall ? this.rows : this.cols;
    const n = tall ? this.cols : this.rows;
    const a: number[][] = Array.from({ length: n }, (_, j) =>
      Array.from({ length: m }, (_, i) => (tall ? this.data[i]![j]! : this.data[j]![i]!)),
    );

    const dot = (x: number[], y: number[]): number => {
      let sum = 0;
      for (let i = 0; i < m; i++) sum += x[i]! * y[i]!;
      return sum;
    };

    for (let sweep = 0; sweep < 64; sweep++) {
      let rotated = false;
      for (let p = 0; p < n - 1; p++) {
        for (let q = p + 1; q < n; q++) {
          const ap = a[p]!;
          const aq = a[q]!;
          const alpha = dot(ap, ap);
          const beta = dot(aq, aq);
          const gamma = dot(ap, aq);
          if (gamma === 0 || Math.abs(gamma) <= Number.EPSILON * Math.sqrt(alpha * beta)) {
            continue;
          }
          rotated = true;
          const zeta = (beta - alpha) / (2 * gamma);
          const t = (zeta >= 0 ? 1 : -1) / (Math.abs(zeta) + Math.hypot(1, zeta));
          const c = 1 / Math.hypot(1, t);
          const s = c * t;
          for (let i = 0; i < m; i++) {
            const xp = ap[i]!;
            const xq = aq[i]!;
            ap[i] = c * xp - s * xq;
            aq[i] = s * xp + c * xq;
          }
        }
      }
      if (!rotated) break;
    }

    return a.map((col) => Math.hypot(...col)).sort((x, y) => y - x);
  }

  /**
   * Condition number in the 2-norm: κ₂ = σ_max / σ_min, the ratio of the
   * largest to the smallest singular value. Infinity when σ_min is at or below
   * max(rows, cols) · ε · σ_max (singular to working precision).
   */
  conditionNumber(): number {
    if (this.rows !== this.cols) {
      throw new Error('Condition number only defined for square matrices');
    }

    const sigma = this.singularValues();
    const sigmaMax = sigma[0]!;
    const sigmaMin = sigma[sigma.length - 1]!;
    if (sigmaMin <= Math.max(this.rows, this.cols) * Number.EPSILON * sigmaMax) {
      return Number.POSITIVE_INFINITY;
    }
    return sigmaMax / sigmaMin;
  }

  /**
   * Householder QR. Returns q (m×m, orthogonal) and r (m×n, upper triangular
   * with a non-negative diagonal) with q·r = A·Π. Π is the identity unless
   * `pivot` is set; then each step moves the remaining column of largest norm
   * forward and `perm[k]` is the original index of column k.
   */
  private householderQr(pivot: boolean): { q: number[][]; r: number[][]; perm: number[] } {
    const m = this.rows;
    const n = this.cols;
    const r: number[][] = this.data.map((row) => [...row]);
    const q: number[][] = Array.from({ length: m }, (_, i) =>
      Array.from({ length: m }, (_, j) => (i === j ? 1 : 0)),
    );
    const perm = Array.from({ length: n }, (_, j) => j);
    const steps = Math.min(m, n);

    for (let k = 0; k < steps; k++) {
      if (pivot) {
        let best = k;
        let bestNorm = -1;
        for (let j = k; j < n; j++) {
          let sum = 0;
          for (let i = k; i < m; i++) sum += r[i]![j]! ** 2;
          if (sum > bestNorm) {
            bestNorm = sum;
            best = j;
          }
        }
        if (best !== k) {
          for (const row of r) [row[k], row[best]] = [row[best]!, row[k]!];
          [perm[k], perm[best]] = [perm[best]!, perm[k]!];
        }
      }

      // Reflector H = I - v·vᵀ/beta maps x = r[k..m-1][k] onto -sign(x0)·‖x‖·e1.
      const v: number[] = [];
      for (let i = k; i < m; i++) v.push(r[i]![k]!);
      const alpha = Math.hypot(...v);
      if (alpha === 0) continue;
      const x0 = v[0]!;
      const sign = x0 >= 0 ? 1 : -1;
      v[0] = x0 + sign * alpha;
      const beta = alpha * (alpha + Math.abs(x0));

      for (let j = k; j < n; j++) {
        let s = 0;
        for (let i = k; i < m; i++) s += v[i - k]! * r[i]![j]!;
        s /= beta;
        for (let i = k; i < m; i++) r[i]![j] = r[i]![j]! - s * v[i - k]!;
      }
      for (const row of q) {
        let s = 0;
        for (let i = k; i < m; i++) s += row[i]! * v[i - k]!;
        s /= beta;
        for (let i = k; i < m; i++) row[i] = row[i]! - s * v[i - k]!;
      }
      r[k]![k] = -sign * alpha;
      for (let i = k + 1; i < m; i++) r[i]![k] = 0;
    }

    // Normalise to a non-negative diagonal: negate row k of r and column k of q.
    for (let k = 0; k < steps; k++) {
      const rk = r[k]!;
      if (rk[k]! < 0) {
        for (let j = 0; j < n; j++) rk[j] = -rk[j]!;
        for (const row of q) row[k] = -row[k]!;
      }
    }

    return { q, r, perm };
  }

  /**
   * Orthonormal basis of the column space from column-pivoted Householder QR:
   * the first `rank` columns of Q, where `rank` counts the diagonal entries of
   * R above the scale-relative pivot tolerance. Each basis vector is one entry
   * of the returned array.
   */
  private columnSpaceBasis(): number[][] {
    const { q, r } = this.householderQr(true);
    const tol = pivotTolerance(this.data);
    const basis: number[][] = [];
    for (let k = 0; k < Math.min(this.rows, this.cols) && Math.abs(r[k]![k]!) > tol; k++) {
      basis.push(q.map((row) => row[k]!));
    }
    return basis;
  }

  /**
   * QR decomposition by Householder reflections.
   * Returns Q (m×m, orthogonal) and R (m×n, upper triangular with a
   * non-negative diagonal) where A = QR, including for rank-deficient A.
   */
  qrDecomposition(): { Q: Matrix; R: Matrix } {
    const { q, r } = this.householderQr(false);
    return { Q: new Matrix(q), R: new Matrix(r) };
  }

  /**
   * Power iteration for the dominant eigenpair of a square matrix.
   *
   * The method finds a real dominant eigenvalue only, with a real eigenvector. It is
   * deterministic: it starts from v_i = 1 + frac((i + 1) * phi), phi = (sqrt(5) - 1) / 2,
   * normalised, a vector chosen so that eigenvectors with constant entries or with sign or
   * mirror symmetry are not the start (an all-ones start would return a non-dominant
   * eigenvalue for matrices whose rows share one sum). When A * v has norm below `tolerance`
   * at the first step, it restarts once from the basis vector e_k with k the index of the
   * column of largest norm.
   *
   * The iteration is `converged` when the Rayleigh quotient settles
   * (|lambda_k - lambda_{k-1}| <= tolerance * max(1, |lambda_k|)) and the residual
   * ||A v - lambda v|| is at most sqrt(tolerance) * max(1, |lambda|). A dominant pair
   * +-lambda, a dominant complex pair, or too slow a ratio between the two largest
   * moduli never satisfies both within `maxIterations`; the result is then
   * `notConverged` with the last Rayleigh quotient as `estimate`.
   *
   * @throws if the matrix is not square
   */
  powerIteration(maxIterations = 100, tolerance = 1e-10): PowerIterationResult {
    if (this.rows !== this.cols) {
      throw new Error('Eigenvalues only defined for square matrices');
    }

    const n = this.rows;
    const phi = (Math.sqrt(5) - 1) / 2;
    const start = new Matrix(Array.from({ length: n }, (_, i) => [1 + (((i + 1) * phi) % 1)]));
    let v = start.scale(1 / start.frobeniusNorm());
    let restarted = false;
    let eigenvalue = 0;
    let prevEigenvalue = Number.NaN;

    for (let iter = 1; iter <= maxIterations; iter++) {
      const w = this.multiply(v);
      const norm = w.frobeniusNorm();

      if (norm < tolerance) {
        if (iter === 1 && !restarted) {
          // The start vector is annihilated: restart once from e_k, k = argmax column norm.
          restarted = true;
          v = Matrix.zeros(n, 1).set(this.dominantColumnIndex(), 0, 1);
          iter = 0;
          continue;
        }
        // v is (numerically) in the null space: eigenvalue 0 with eigenvector v.
        return { kind: 'converged', eigenvalue: 0, eigenvector: v, iterations: iter };
      }

      // Rayleigh quotient of the unit vector v.
      eigenvalue = w.transpose().multiply(v).get(0, 0);
      const scale = Math.max(1, Math.abs(eigenvalue));
      const residual = w.subtract(v.scale(eigenvalue)).frobeniusNorm();
      if (
        Math.abs(eigenvalue - prevEigenvalue) <= tolerance * scale &&
        residual <= Math.sqrt(tolerance) * scale
      ) {
        return { kind: 'converged', eigenvalue, eigenvector: v, iterations: iter };
      }

      prevEigenvalue = eigenvalue;
      v = w.scale(1 / norm);
    }

    return { kind: 'notConverged', estimate: eigenvalue, iterations: maxIterations };
  }

  /** Index of the column with the largest Euclidean norm (first on ties). */
  private dominantColumnIndex(): number {
    let best = 0;
    let bestNorm = -1;
    for (let j = 0; j < this.cols; j++) {
      let sum = 0;
      for (let i = 0; i < this.rows; i++) sum += this.data[i]![j]! ** 2;
      if (sum > bestNorm) {
        bestNorm = sum;
        best = j;
      }
    }
    return best;
  }

  /**
   * LU decomposition with partial pivoting.
   * Returns L (unit lower triangular), U (upper triangular) and P (permutation)
   * with PA = LU, plus the determinant of A.
   */
  lu(): { L: Matrix; U: Matrix; P: Matrix; determinant: number } {
    if (this.rows !== this.cols) {
      throw new Error('LU decomposition only defined for square matrices');
    }
    return this.luDecomposition();
  }

  /**
   * Nullspace (kernel) of the matrix
   * Returns basis vectors that span the nullspace, one per free column of the
   * reduced row echelon form.
   *
   * @param tolerance - Pivot threshold (see {@link Matrix.rank})
   */
  nullspace(tolerance?: number): Matrix[] {
    const { m, pivotCols } = this.reducedRowEchelon(tolerance ?? pivotTolerance(this.data));
    const pivotSet = new Set(pivotCols);

    const basis: Matrix[] = [];
    for (let free = 0; free < this.cols; free++) {
      if (pivotSet.has(free)) continue;
      const vec = new Array<number>(this.cols).fill(0);
      vec[free] = 1;
      pivotCols.forEach((pivotCol, row) => {
        vec[pivotCol] = -m[row]![free]!;
      });
      basis.push(new Matrix(vec.map((v) => [v])));
    }

    return basis;
  }

  /**
   * Column space (range) of the matrix
   * Returns the original columns at the pivot positions of the row echelon form.
   *
   * @param tolerance - Pivot threshold (see {@link Matrix.rank})
   */
  columnSpace(tolerance?: number): Matrix[] {
    const { pivotCols } = this.rowEchelon(tolerance ?? pivotTolerance(this.data));
    return pivotCols.map((col) => new Matrix(this.data.map((row) => [row[col]!])));
  }

  /**
   * Reduced Row Echelon Form (RREF): the row echelon form with every pivot
   * column cleared above its pivot.
   */
  private reducedRowEchelon(tolerance: number): { m: number[][]; pivotCols: number[] } {
    const { m, pivotCols } = this.rowEchelon(tolerance);

    pivotCols.forEach((leadCol, i) => {
      const row = m[i]!;
      for (let k = 0; k < i; k++) {
        const kRow = m[k]!;
        const factor = kRow[leadCol]!;
        if (factor === 0) continue;
        for (let j = leadCol; j < this.cols; j++) kRow[j] = kRow[j]! - factor * row[j]!;
        kRow[leadCol] = 0;
      }
    });

    return { m, pivotCols };
  }

  /**
   * Least squares solution to Ax = b
   * Returns x that minimizes ||Ax - b||² by solving R₁y = Q₁ᵀb from a
   * column-pivoted Householder QR, so the conditioning of A is not squared as
   * in the normal equations. A must have full column rank.
   */
  leastSquares(b: Matrix): Matrix {
    if (this.rows !== b.rows || b.cols !== 1) {
      throw new Error(
        `Incompatible dimensions for least squares: A is ${this.rows}×${this.cols}, b is ${b.rows}×${b.cols}`,
      );
    }

    const n = this.cols;
    if (this.rows < n) {
      throw new Error('Least squares solution failed: A does not have full column rank');
    }
    const { q, r, perm } = this.householderQr(true);
    // Pivoting makes |R_kk| non-increasing, so the last one decides the rank.
    if (Math.abs(r[n - 1]![n - 1]!) <= pivotTolerance(this.data)) {
      throw new Error('Least squares solution failed: A does not have full column rank');
    }

    // c = Q₁ᵀb, back-substitute R₁y = c, then undo the column permutation.
    const c = Array.from({ length: n }, (_, k) => {
      let sum = 0;
      for (let i = 0; i < this.rows; i++) sum += q[i]![k]! * b.data[i]![0]!;
      return sum;
    });
    const y = new Array<number>(n).fill(0);
    for (let k = n - 1; k >= 0; k--) {
      let sum = c[k]!;
      for (let j = k + 1; j < n; j++) sum -= r[k]![j]! * y[j]!;
      y[k] = sum / r[k]![k]!;
    }
    const x = new Array<number>(n).fill(0);
    perm.forEach((col, k) => {
      x[col] = y[k]!;
    });

    return new Matrix(x.map((v) => [v]));
  }

  /**
   * Orthonormal basis of the space spanned by the columns, as the columns of
   * an m×rank matrix (Householder QR with column pivoting, so dependent
   * columns are dropped rather than returned as zero vectors).
   */
  gramSchmidt(): Matrix {
    const basis = this.columnSpaceBasis();
    if (basis.length === 0) {
      throw new Error('Column space is trivial: every column is zero');
    }
    return new Matrix(this.data.map((_, i) => basis.map((u) => u[i]!)));
  }

  /**
   * Project vector b onto the column space of this matrix: Q₁(Q₁ᵀb), with Q₁
   * an orthonormal basis of the column space. Dependent columns are allowed.
   */
  project(b: Matrix): Matrix {
    if (this.rows !== b.rows || b.cols !== 1) {
      throw new Error(`Incompatible dimensions for projection`);
    }

    const bv = b.data.map((row) => row[0]!);
    const p = new Array<number>(this.rows).fill(0);
    for (const u of this.columnSpaceBasis()) {
      let coeff = 0;
      for (let i = 0; i < this.rows; i++) coeff += u[i]! * bv[i]!;
      for (let i = 0; i < this.rows; i++) p[i] = p[i]! + coeff * u[i]!;
    }
    return new Matrix(p.map((v) => [v]));
  }
}

// Export convenience functions
export function matrix(data: number[][]): Matrix {
  return new Matrix(data);
}

export function det(m: Matrix): number {
  return m.determinant();
}

export function inv(m: Matrix): Matrix {
  return m.inverse();
}

export function transpose(m: Matrix): Matrix {
  return m.transpose();
}
