/**
 * Tests for Matrix class
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { solveLinearSystem } from './linear-system';
import { det, inv, Matrix, matrix, transpose } from './Matrix';

describe('Matrix', () => {
  describe('constructor', () => {
    it('creates matrix from 2D array', () => {
      const m = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      expect(m.rows).toBe(2);
      expect(m.cols).toBe(2);
      expect(m.get(0, 0)).toBe(1);
      expect(m.get(1, 1)).toBe(4);
    });

    it('creates zero matrix from dimensions', () => {
      const m = new Matrix(3, 4);
      expect(m.rows).toBe(3);
      expect(m.cols).toBe(4);
      expect(m.get(0, 0)).toBe(0);
      expect(m.get(2, 3)).toBe(0);
    });

    it('throws on empty matrix', () => {
      expect(() => new Matrix([])).toThrow('Matrix cannot be empty');
    });

    it('throws on ragged array', () => {
      expect(() => new Matrix([[1, 2], [3]])).toThrow('All rows must have the same length');
    });
  });

  describe('get and set', () => {
    it('gets values correctly', () => {
      const m = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      expect(m.get(0, 0)).toBe(1);
      expect(m.get(0, 1)).toBe(2);
      expect(m.get(1, 0)).toBe(3);
      expect(m.get(1, 1)).toBe(4);
    });

    it('sets values immutably', () => {
      const m1 = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const m2 = m1.set(0, 0, 10);

      expect(m1.get(0, 0)).toBe(1); // Original unchanged
      expect(m2.get(0, 0)).toBe(10); // New matrix changed
    });

    it('throws on out of bounds access', () => {
      const m = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      expect(() => m.get(5, 0)).toThrow('Index out of bounds');
      expect(() => m.set(0, 5, 1)).toThrow('Index out of bounds');
    });
  });

  describe('add', () => {
    it('adds matrices of same dimensions', () => {
      const a = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const b = new Matrix([
        [5, 6],
        [7, 8],
      ]);
      const c = a.add(b);

      expect(c.get(0, 0)).toBe(6);
      expect(c.get(0, 1)).toBe(8);
      expect(c.get(1, 0)).toBe(10);
      expect(c.get(1, 1)).toBe(12);
    });

    it('throws on dimension mismatch', () => {
      const a = new Matrix([[1, 2]]);
      const b = new Matrix([[1], [2]]);
      expect(() => a.add(b)).toThrow('Cannot add matrices with different dimensions');
    });
  });

  describe('subtract', () => {
    it('subtracts matrices', () => {
      const a = new Matrix([
        [5, 6],
        [7, 8],
      ]);
      const b = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const c = a.subtract(b);

      expect(c.get(0, 0)).toBe(4);
      expect(c.get(1, 1)).toBe(4);
    });
  });

  describe('scale', () => {
    it('scales matrix by scalar', () => {
      const m = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const scaled = m.scale(2);

      expect(scaled.get(0, 0)).toBe(2);
      expect(scaled.get(1, 1)).toBe(8);
    });
  });

  describe('multiply', () => {
    it('multiplies matrices correctly', () => {
      const a = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const b = new Matrix([
        [5, 6],
        [7, 8],
      ]);
      const c = a.multiply(b);

      // [1 2] [5 6]   [1*5+2*7  1*6+2*8]   [19 22]
      // [3 4] [7 8] = [3*5+4*7  3*6+4*8] = [43 50]
      expect(c.get(0, 0)).toBe(19);
      expect(c.get(0, 1)).toBe(22);
      expect(c.get(1, 0)).toBe(43);
      expect(c.get(1, 1)).toBe(50);
    });

    it('multiplies non-square matrices', () => {
      const a = new Matrix([[1, 2, 3]]); // 1x3
      const b = new Matrix([[4], [5], [6]]); // 3x1
      const c = a.multiply(b); // 1x1

      expect(c.rows).toBe(1);
      expect(c.cols).toBe(1);
      expect(c.get(0, 0)).toBe(32); // 1*4 + 2*5 + 3*6
    });

    it('throws on incompatible dimensions', () => {
      const a = new Matrix([[1, 2]]);
      const b = new Matrix([
        [1, 2],
        [3, 4],
        [5, 6],
      ]);
      expect(() => a.multiply(b)).toThrow('Cannot multiply');
    });
  });

  describe('transpose', () => {
    it('transposes square matrix', () => {
      const m = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const t = m.transpose();

      expect(t.get(0, 0)).toBe(1);
      expect(t.get(0, 1)).toBe(3);
      expect(t.get(1, 0)).toBe(2);
      expect(t.get(1, 1)).toBe(4);
    });

    it('transposes rectangular matrix', () => {
      const m = new Matrix([
        [1, 2, 3],
        [4, 5, 6],
      ]); // 2x3
      const t = m.transpose(); // 3x2

      expect(t.rows).toBe(3);
      expect(t.cols).toBe(2);
      expect(t.get(0, 0)).toBe(1);
      expect(t.get(2, 1)).toBe(6);
    });
  });

  describe('determinant', () => {
    it('calculates determinant of 1x1 matrix', () => {
      const m = new Matrix([[5]]);
      expect(m.determinant()).toBe(5);
    });

    it('calculates determinant of 2x2 matrix', () => {
      const m = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      expect(m.determinant()).toBe(-2); // 1*4 - 2*3
    });

    it('calculates determinant of 3x3 matrix', () => {
      const m = new Matrix([
        [1, 2, 3],
        [4, 5, 6],
        [7, 8, 9],
      ]);
      expect(m.determinant()).toBeCloseTo(0, 5); // Singular matrix
    });

    it('calculates determinant of identity matrix', () => {
      const m = Matrix.identity(4);
      expect(m.determinant()).toBeCloseTo(1, 10);
    });

    it('throws for non-square matrix', () => {
      const m = new Matrix([[1, 2, 3]]);
      expect(() => m.determinant()).toThrow('Determinant only defined for square matrices');
    });
  });

  describe('inverse', () => {
    it('calculates inverse of 2x2 matrix', () => {
      const m = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const mInv = m.inverse();
      const identity = m.multiply(mInv);

      // Should be identity matrix (with rounding)
      expect(identity.get(0, 0)).toBeCloseTo(1, 10);
      expect(identity.get(1, 1)).toBeCloseTo(1, 10);
      expect(identity.get(0, 1)).toBeCloseTo(0, 10);
      expect(identity.get(1, 0)).toBeCloseTo(0, 10);
    });

    it('calculates inverse of 3x3 matrix', () => {
      const m = new Matrix([
        [2, -1, 0],
        [-1, 2, -1],
        [0, -1, 2],
      ]);
      const mInv = m.inverse();
      const identity = m.multiply(mInv);

      expect(identity.get(0, 0)).toBeCloseTo(1, 8);
      expect(identity.get(1, 1)).toBeCloseTo(1, 8);
      expect(identity.get(2, 2)).toBeCloseTo(1, 8);
    });

    it('throws for singular matrix', () => {
      const m = new Matrix([
        [1, 2],
        [2, 4],
      ]); // Determinant = 0
      expect(() => m.inverse()).toThrow('Matrix is singular');
    });

    it('throws for non-square matrix', () => {
      const m = new Matrix([[1, 2, 3]]);
      expect(() => m.inverse()).toThrow('Inverse only defined for square matrices');
    });
  });

  describe('static factory methods', () => {
    it('creates identity matrix', () => {
      const I = Matrix.identity(3);
      expect(I.get(0, 0)).toBe(1);
      expect(I.get(1, 1)).toBe(1);
      expect(I.get(2, 2)).toBe(1);
      expect(I.get(0, 1)).toBe(0);
    });

    it('creates zero matrix', () => {
      const Z = Matrix.zeros(2, 3);
      expect(Z.rows).toBe(2);
      expect(Z.cols).toBe(3);
      expect(Z.get(0, 0)).toBe(0);
      expect(Z.get(1, 2)).toBe(0);
    });

    it('creates ones matrix', () => {
      const O = Matrix.ones(2, 2);
      expect(O.get(0, 0)).toBe(1);
      expect(O.get(1, 1)).toBe(1);
    });

    it('creates random matrix', () => {
      const R = Matrix.random(3, 3, 0, 1);
      expect(R.rows).toBe(3);
      expect(R.cols).toBe(3);

      // Check all values are in range [0, 1]
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          const val = R.get(i, j);
          expect(val).toBeGreaterThanOrEqual(0);
          expect(val).toBeLessThanOrEqual(1);
        }
      }
    });
  });

  describe('convenience functions', () => {
    it('matrix() creates Matrix', () => {
      const m = matrix([
        [1, 2],
        [3, 4],
      ]);
      expect(m).toBeInstanceOf(Matrix);
      expect(m.rows).toBe(2);
    });

    it('det() calculates determinant', () => {
      const m = matrix([
        [1, 2],
        [3, 4],
      ]);
      expect(det(m)).toBe(-2);
    });

    it('inv() calculates inverse', () => {
      const m = matrix([
        [1, 2],
        [3, 4],
      ]);
      const mInv = inv(m);
      expect(mInv).toBeInstanceOf(Matrix);
    });

    it('transpose() transposes matrix', () => {
      const m = matrix([
        [1, 2],
        [3, 4],
      ]);
      const t = transpose(m);
      expect(t.get(0, 1)).toBe(3);
    });
  });

  describe('utility methods', () => {
    it('toArray() returns 2D array', () => {
      const m = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const arr = m.toArray();
      expect(arr).toEqual([
        [1, 2],
        [3, 4],
      ]);
    });

    it('equals() compares matrices', () => {
      const m1 = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const m2 = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const m3 = new Matrix([
        [1, 2],
        [3, 5],
      ]);

      expect(m1.equals(m2)).toBe(true);
      expect(m1.equals(m3)).toBe(false);
    });

    it('toLatex() generates LaTeX string', () => {
      const m = new Matrix([
        [1, 2],
        [3, 4],
      ]);
      const latex = m.toLatex();
      expect(latex).toContain('\\begin{bmatrix}');
      expect(latex).toContain('\\end{bmatrix}');
    });
  });

  describe('performance and large matrices', () => {
    it('computes determinant of a 60x60 matrix well under a second', () => {
      const n = 60;
      const data = Array.from({ length: n }, () =>
        Array.from({ length: n }, () => Math.random() * 20 - 10),
      );
      const m = new Matrix(data);

      const start = performance.now();
      const result = m.determinant();
      const elapsed = performance.now() - start;

      expect(Number.isFinite(result)).toBe(true);
      expect(elapsed).toBeLessThan(1000);
    });

    it('computes inverse of a 60x60 matrix well under a second and round-trips to identity', () => {
      const n = 60;
      // Diagonally dominant so the matrix is guaranteed non-singular
      const data = Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (_, j) => (i === j ? n * 2 : Math.random() * 2 - 1)),
      );
      const m = new Matrix(data);

      const start = performance.now();
      const mInv = m.inverse();
      const elapsed = performance.now() - start;

      const identity = m.multiply(mInv);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          expect(identity.get(i, j)).toBeCloseTo(i === j ? 1 : 0, 5);
        }
      }

      expect(elapsed).toBeLessThan(1000);
    });

    it('computes determinant of a known upper-triangular matrix correctly at scale', () => {
      // Determinant of a triangular matrix is the product of its diagonal
      const n = 20;
      const data = Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (_, j) => {
          if (j < i) return 0;
          return i === j ? 2 : 1;
        }),
      );
      const m = new Matrix(data);

      const expected = 2 ** n;
      const actual = m.determinant();
      expect(Math.abs(actual - expected) / expected).toBeLessThan(1e-6);
    });

    it('computes rank of a large rank-deficient matrix correctly', () => {
      const n = 40;
      // Every row is a scalar multiple of the same base vector => rank 1
      const base = Array.from({ length: n }, (_, j) => j + 1);
      const data = Array.from({ length: n }, (_, i) => base.map((v) => v * (i + 1)));
      const m = new Matrix(data);

      expect(m.rank()).toBe(1);
    });
  });
});

/** Largest absolute entry of A - B; 0 means the two are equal. */
function maxDiff(a: Matrix, b: Matrix): number {
  expect(a.rows).toBe(b.rows);
  expect(a.cols).toBe(b.cols);
  let d = 0;
  for (let i = 0; i < a.rows; i++) {
    for (let j = 0; j < a.cols; j++) {
      d = Math.max(d, Math.abs(a.get(i, j) - b.get(i, j)));
    }
  }
  return d;
}

/** Max |QᵀQ - I|: 0 for an exactly orthonormal set of columns. */
function orthogonalityError(q: Matrix): number {
  return maxDiff(q.transpose().multiply(q), Matrix.identity(q.cols));
}

/** Hilbert matrix H_ij = 1 / (i + j + 1): the textbook ill-conditioned matrix. */
function hilbert(n: number): Matrix {
  return new Matrix(
    Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => 1 / (i + j + 1))),
  );
}

describe('lu (me-numeric-01)', () => {
  function expectValidLu(a: Matrix): ReturnType<Matrix['lu']> {
    const result = a.lu();
    const { L, U, P } = result;
    const n = a.rows;
    for (let i = 0; i < n; i++) {
      expect(L.get(i, i)).toBe(1);
      for (let j = i + 1; j < n; j++) expect(L.get(i, j)).toBe(0);
      for (let j = 0; j < i; j++) expect(U.get(i, j)).toBe(0);
      // P is a permutation matrix: one 1 per row and per column
      let rowSum = 0;
      let colSum = 0;
      for (let j = 0; j < n; j++) {
        rowSum += P.get(i, j);
        colSum += P.get(j, i);
      }
      expect(rowSum).toBe(1);
      expect(colSum).toBe(1);
    }
    expect(maxDiff(P.multiply(a), L.multiply(U))).toBeLessThan(1e-12);
    return result;
  }

  it('records the row swap of [[0,1],[1,0]] in P so that PA = LU', () => {
    const a = new Matrix([
      [0, 1],
      [1, 0],
    ]);
    const { P, determinant } = expectValidLu(a);
    expect(P.toArray()).toEqual([
      [0, 1],
      [1, 0],
    ]);
    expect(determinant).toBe(-1);
  });

  it('stores the elimination multipliers in L for a 3x3 that needs swaps', () => {
    const a = new Matrix([
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 10],
    ]);
    const { L, determinant } = expectValidLu(a);
    // Partial pivoting picks 7 first, so the multipliers are 1/7 and 4/7
    expect(L.equals(Matrix.identity(3))).toBe(false);
    expect([L.get(1, 0), L.get(2, 0)].toSorted((x, y) => x - y)).toEqual([1 / 7, 4 / 7]);
    // Cofactor expansion: 1(50-48) - 2(40-42) + 3(32-35) = -3
    expect(determinant).toBeCloseTo(-3, 12);
  });

  it('keeps PA = LU for a singular matrix and reports determinant 0', () => {
    const a = new Matrix([
      [1, 2, 3],
      [2, 4, 6],
      [1, 1, 1],
    ]);
    const { determinant } = expectValidLu(a);
    expect(determinant).toBe(0);
  });

  it('factors a matrix whose first column is zero', () => {
    const { determinant } = expectValidLu(
      new Matrix([
        [0, 1, 2],
        [0, 3, 4],
        [0, 5, 7],
      ]),
    );
    expect(determinant).toBe(0);
  });

  it('throws for a non-square matrix', () => {
    expect(() => new Matrix([[1, 2, 3]]).lu()).toThrow('LU decomposition only defined');
  });
});

describe('scale-relative singularity tolerance (me-numeric-03)', () => {
  const tiny = (s: number, rows: number[][]) => new Matrix(rows.map((r) => r.map((v) => v * s)));

  it('reports seeded random rank-(n-1) products U·V as singular', () => {
    let seed = 1;
    const next = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    };
    const random = (rows: number, cols: number): Matrix =>
      new Matrix(Array.from({ length: rows }, () => Array.from({ length: cols }, next)));

    for (let t = 0; t < 500; t++) {
      const n = 3 + (t % 5);
      const a = random(n, n - 1).multiply(random(n - 1, n));
      expect(a.rank()).toBe(n - 1);
      expect(() => a.inverse()).toThrow();
      expect(a.determinant()).toBe(0);
      expect(
        solveLinearSystem(
          a.toArray(),
          Array.from({ length: n }, () => 1),
        ),
      ).toBeNull();
    }
  });

  it('inverts diag(1e-11, 1e-11, 1e-11)', () => {
    const a = tiny(1e-11, [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
    expect(maxDiff(a.inverse(), Matrix.identity(3).scale(1e11)) / 1e11).toBeLessThan(1e-14);
  });

  it('returns the pivot product for a scaled 3x3 determinant', () => {
    const a = tiny(1e-11, [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
    expect(a.determinant() / 1e-33).toBeCloseTo(1, 12);
  });

  it('agrees between the 2x2 formula and the LU path for the same scale', () => {
    const a3 = tiny(1e-6, [
      [2, 1, 0],
      [1, 3, 0],
      [0, 0, 1],
    ]);
    // det = (2*3 - 1*1) * 1 * (1e-6)^3 = 5e-18
    expect(a3.determinant() / 5e-18).toBeCloseTo(1, 10);
  });

  it('counts the rank of scaled matrices independent of scale', () => {
    expect(
      tiny(1e-12, [
        [1, 2],
        [3, 4],
      ]).rank(),
    ).toBe(2);
    expect(
      tiny(1e-12, [
        [1, 2],
        [2, 4],
      ]).rank(),
    ).toBe(1);
    expect(
      tiny(1e12, [
        [1, 2, 3],
        [4, 5, 6],
        [7, 8, 9],
      ]).rank(),
    ).toBe(2);
  });

  it('honours an explicit rank tolerance inside the elimination', () => {
    const a = new Matrix([
      [1, 0],
      [0, 1e-6],
    ]);
    expect(a.rank()).toBe(2);
    expect(a.rank(1e-3)).toBe(1);
  });

  it('finds nullspace and column space of a scaled rank-1 matrix', () => {
    const a = tiny(1e-12, [
      [1, 2],
      [2, 4],
    ]);
    const [n0, ...restN] = a.nullspace();
    expect(restN).toHaveLength(0);
    expect(n0?.toArray()).toEqual([[-2], [1]]);
    expect(maxDiff(a.multiply(n0 as Matrix), Matrix.zeros(2, 1))).toBe(0);
    expect(a.columnSpace()).toHaveLength(1);
  });

  it('still rejects an exactly singular matrix', () => {
    expect(() =>
      new Matrix([
        [1, 2],
        [2, 4],
      ]).inverse(),
    ).toThrow('Matrix is singular');
    expect(() => Matrix.zeros(3, 3).inverse()).toThrow('Matrix is singular');
  });
});

describe('conditionNumber is the 2-norm condition number (me-numeric-08)', () => {
  it('is 1 for the identity', () => {
    expect(Matrix.identity(1).conditionNumber()).toBeCloseTo(1, 12);
    expect(Matrix.identity(4).conditionNumber()).toBeCloseTo(1, 12);
  });

  it('is the diagonal ratio for a diagonal matrix', () => {
    expect(
      new Matrix([
        [1, 0, 0],
        [0, -5, 0],
        [0, 0, 1e-3],
      ]).conditionNumber(),
    ).toBeCloseTo(5000, 6);
  });

  it('matches the closed form for [[1,2],[3,4]]', () => {
    // AᵀA = [[10,14],[14,20]] has eigenvalues 15 ± √221, so κ₂ = √((15+√221)/(15-√221))
    const expected = Math.sqrt((15 + Math.sqrt(221)) / (15 - Math.sqrt(221)));
    expect(
      new Matrix([
        [1, 2],
        [3, 4],
      ]).conditionNumber(),
    ).toBeCloseTo(expected, 10);
  });

  it('matches the published κ₂ of the 5x5 Hilbert matrix (≈ 4.766e5)', () => {
    expect(hilbert(5).conditionNumber() / 476607.25).toBeCloseTo(1, 6);
  });

  it('is Infinity for a singular matrix', () => {
    expect(
      new Matrix([
        [1, 2],
        [2, 4],
      ]).conditionNumber(),
    ).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('Householder QR (me-numeric-09)', () => {
  it('returns orthogonal Q and upper-triangular R with A = QR', () => {
    const a = new Matrix([
      [12, -51, 4],
      [6, 167, -68],
      [-4, 24, -41],
    ]);
    const { Q, R } = a.qrDecomposition();
    expect(orthogonalityError(Q)).toBeLessThan(1e-14);
    expect(maxDiff(Q.multiply(R), a)).toBeLessThan(1e-12);
    // Textbook result (non-negative diagonal): R = [[14, 21, -14], [0, 175, -70], [0, 0, 35]]
    expect(
      maxDiff(
        R,
        new Matrix([
          [14, 21, -14],
          [0, 175, -70],
          [0, 0, 35],
        ]),
      ),
    ).toBeLessThan(1e-12);
  });

  it('keeps Q orthogonal for rank-deficient input', () => {
    const a = new Matrix([
      [1, 2],
      [2, 4],
      [3, 6],
    ]);
    const { Q, R } = a.qrDecomposition();
    expect(Q.rows).toBe(3);
    expect(Q.cols).toBe(3);
    expect(R.rows).toBe(3);
    expect(R.cols).toBe(2);
    expect(orthogonalityError(Q)).toBeLessThan(1e-14);
    expect(maxDiff(Q.multiply(R), a)).toBeLessThan(1e-12);
    for (let i = 1; i < 3; i++) for (let j = 0; j < i && j < 2; j++) expect(R.get(i, j)).toBe(0);
  });

  it('keeps Q orthogonal for the ill-conditioned 10x10 Hilbert matrix', () => {
    const { Q, R } = hilbert(10).qrDecomposition();
    expect(orthogonalityError(Q)).toBeLessThan(1e-13);
    expect(maxDiff(Q.multiply(R), hilbert(10))).toBeLessThan(1e-13);
  });

  it('gramSchmidt returns an orthonormal basis of the column space', () => {
    const q = new Matrix([
      [1, 2],
      [2, 4],
      [3, 6],
    ]).gramSchmidt();
    expect(q.cols).toBe(1);
    const s = Math.sqrt(14);
    expect(maxDiff(q, new Matrix([[1 / s], [2 / s], [3 / s]]))).toBeLessThan(1e-14);

    const full = new Matrix([
      [1, 1],
      [0, 1],
      [1, 0],
    ]).gramSchmidt();
    expect(full.cols).toBe(2);
    expect(orthogonalityError(full)).toBeLessThan(1e-14);
  });
});

describe('leastSquares and project via QR (me-numeric-10)', () => {
  it('solves an overdetermined system', () => {
    // Fit y = c0 + c1 t through (0,1), (1,3), (2,4): closed form c1 = 3/2, c0 = 7/6
    const a = new Matrix([
      [1, 0],
      [1, 1],
      [1, 2],
    ]);
    const x = a.leastSquares(new Matrix([[1], [3], [4]]));
    expect(x.get(0, 0)).toBeCloseTo(7 / 6, 12);
    expect(x.get(1, 0)).toBeCloseTo(3 / 2, 12);
  });

  it('recovers the exact solution of an ill-conditioned consistent system', () => {
    // κ₂(A) ≈ 1e7: the normal equations square it to ≈ 1e14 and lose ~7 more digits
    const a = new Matrix(Array.from({ length: 6 }, (_, i) => [1, 1 + i * 1e-7]));
    const b = a.multiply(new Matrix([[1], [1]]));
    const x = a.leastSquares(b);
    expect(Math.abs(x.get(0, 0) - 1)).toBeLessThan(1e-6);
    expect(Math.abs(x.get(1, 0) - 1)).toBeLessThan(1e-6);
  });

  it('throws when A lacks full column rank', () => {
    expect(() =>
      new Matrix([
        [1, 2],
        [2, 4],
        [3, 6],
      ]).leastSquares(new Matrix([[1], [2], [3]])),
    ).toThrow('Least squares solution failed');
  });

  it('projects onto the column space', () => {
    const a = new Matrix([
      [1, 0],
      [0, 1],
      [0, 0],
    ]);
    expect(a.project(new Matrix([[1], [2], [3]])).toArray()).toEqual([[1], [2], [0]]);
  });

  it('projects onto the column space of rank-deficient and ill-conditioned matrices', () => {
    // Columns span the line through (1,2,3): p = (b·u)u with u = (1,2,3)/√14
    const p = new Matrix([
      [1, 2],
      [2, 4],
      [3, 6],
    ]).project(new Matrix([[1], [0], [0]]));
    expect(maxDiff(p, new Matrix([[1 / 14], [2 / 14], [3 / 14]]))).toBeLessThan(1e-15);

    // A vector already in the column space is its own projection
    const a = new Matrix(Array.from({ length: 6 }, (_, i) => [1, 1 + i * 1e-7]));
    const b = a.multiply(new Matrix([[2], [-1]]));
    expect(maxDiff(a.project(b), b)).toBeLessThan(1e-12);
  });
});

describe('multiply and frobeniusNorm (me-numeric-15)', () => {
  it('computes the Frobenius norm without overflow or underflow', () => {
    expect(new Matrix([[3e200, 4e200]]).frobeniusNorm()).toBeCloseTo(5e200, -186);
    expect(new Matrix([[3e200, 4e200]]).frobeniusNorm() / 5e200).toBeCloseTo(1, 14);
    expect(new Matrix([[3e-200], [4e-200]]).frobeniusNorm() / 5e-200).toBeCloseTo(1, 14);
    expect(Matrix.zeros(2, 2).frobeniusNorm()).toBe(0);
  });

  it('has no non-finite entries to norm: construction rejects them (me-numeric-14)', () => {
    expect(() => new Matrix([[Number.NaN, Number.POSITIVE_INFINITY]])).toThrow(
      'Matrix entries must be finite',
    );
    expect(() => new Matrix([[1, Number.NaN]])).toThrow('Matrix entries must be finite');
  });

  it('multiplies a rectangular chain exactly', () => {
    const a = new Matrix([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    const b = new Matrix([
      [7, 8],
      [9, 10],
      [11, 12],
    ]);
    expect(a.multiply(b).toArray()).toEqual([
      [58, 64],
      [139, 154],
    ]);
  });
});

describe('constructor validation (me-numeric-14)', () => {
  it('rejects zero, negative, fractional and non-finite dimensions', () => {
    for (const bad of [0, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => new Matrix(bad)).toThrow('Matrix dimensions must be positive integers');
    }
    expect(() => new Matrix(2, 0)).toThrow('Matrix dimensions must be positive integers');
    expect(() => new Matrix(2, 1.5)).toThrow('Matrix dimensions must be positive integers');
    expect(() => Matrix.zeros(0, 3)).toThrow('Matrix dimensions must be positive integers');
  });

  it('still builds square and rectangular zero matrices', () => {
    expect(new Matrix(2).toArray()).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(new Matrix(1, 3).toArray()).toEqual([[0, 0, 0]]);
  });

  it('rejects NaN and infinite entries, naming the position', () => {
    expect(() => new Matrix([[1, Number.NaN]])).toThrow('Matrix entries must be finite: (0, 1)');
    expect(() => new Matrix([[1], [Number.POSITIVE_INFINITY]])).toThrow(
      'Matrix entries must be finite: (1, 0)',
    );
    expect(() => new Matrix([[1, 2]]).set(0, 0, Number.NEGATIVE_INFINITY)).toThrow(
      'Matrix entries must be finite',
    );
  });
});

describe('solveLinearSystem shape validation (me-numeric-16)', () => {
  it('rejects a non-square coefficient matrix', () => {
    expect(() => solveLinearSystem([[1, 2, 3]], [1])).toThrow('square');
    expect(() =>
      solveLinearSystem(
        [
          [1, 2],
          [3, 4],
          [5, 6],
        ],
        [1, 2, 3],
      ),
    ).toThrow('square');
  });

  it('rejects ragged rows and a right-hand side of the wrong length', () => {
    expect(() => solveLinearSystem([[1, 2], [3]], [1, 2])).toThrow('square');
    expect(() =>
      solveLinearSystem(
        [
          [1, 0],
          [0, 1],
        ],
        [1, 2, 3],
      ),
    ).toThrow('right-hand side');
    expect(() =>
      solveLinearSystem(
        [
          [1, 0],
          [0, 1],
        ],
        [1],
      ),
    ).toThrow('right-hand side');
  });

  it('shares one factorisation: solve, inverse, determinant and lu() agree', () => {
    const a = [
      [0, 2, 1],
      [3, -1, 4],
      [1, 5, -2],
    ];
    const m = new Matrix(a);
    const b = [3, 7, -1];
    const x = solveLinearSystem(a, b)!;
    const viaInverse = m.inverse().multiply(new Matrix(b.map((v) => [v])));
    for (let i = 0; i < 3; i++) expect(x[i]).toBeCloseTo(viaInverse.get(i, 0), 12);
    // det by cofactor expansion along row 0: 0*(2-20) - 2*(-6-4) + 1*(15+1) = 36
    expect(m.determinant()).toBeCloseTo(36, 12);
    const { L, U, P } = m.lu();
    expect(P.multiply(m).equals(L.multiply(U), 1e-12)).toBe(true);
  });
});

describe('Matrix reference properties (me-numeric-76)', () => {
  it('conditionNumber of identity(n) is 1 for n = 1..6', () => {
    for (let n = 1; n <= 6; n++) {
      expect(Matrix.identity(n).conditionNumber()).toBeCloseTo(1, 12);
    }
  });

  it('QR of a random 5x4 matrix gives QᵀQ = I and QR = A to 1e-12', async () => {
    await fc.assert(
      fc.property(
        fc.array(
          fc.array(
            fc.integer({ min: -10000, max: 10000 }).map((v) => v / 1000),
            { minLength: 4, maxLength: 4 },
          ),
          {
            minLength: 5,
            maxLength: 5,
          },
        ),
        (rows) => {
          const a = new Matrix(rows);
          const { Q, R } = a.qrDecomposition();
          expect(orthogonalityError(Q)).toBeLessThan(1e-12);
          expect(maxDiff(Q.multiply(R), a)).toBeLessThan(1e-12);
        },
      ),
      { seed: 20261116, numRuns: 200 },
    );
  });
});

describe('powerIteration is deterministic and reports non-convergence (me-numeric-11)', () => {
  it('returns identical converged results on two runs of [[4,1],[2,3]], eigenvalue 5', () => {
    const m = new Matrix([
      [4, 1],
      [2, 3],
    ]);
    const first = m.powerIteration();
    const second = m.powerIteration();
    expect(first.kind).toBe('converged');
    expect(second.kind).toBe('converged');
    if (first.kind !== 'converged' || second.kind !== 'converged') return;
    // Characteristic polynomial l^2 - 7l + 10 = (l - 5)(l - 2).
    expect(first.eigenvalue).toBeCloseTo(5, 8);
    expect(second.eigenvalue).toBe(first.eigenvalue);
    expect(second.iterations).toBe(first.iterations);
    expect(second.eigenvector.equals(first.eigenvector, 0)).toBe(true);
    // The eigenvector satisfies A v = lambda v.
    const residual = m.multiply(first.eigenvector).subtract(first.eigenvector.scale(5));
    expect(residual.frobeniusNorm()).toBeLessThan(1e-5);
  });

  it('reports notConverged for a dominant pair +-1', () => {
    const result = new Matrix([
      [1, 0],
      [0, -1],
    ]).powerIteration();
    expect(result.kind).toBe('notConverged');
    if (result.kind !== 'notConverged') return;
    expect(result.iterations).toBe(100);
  });

  it('reports notConverged for the complex pair +-i', () => {
    const result = new Matrix([
      [0, -1],
      [1, 0],
    ]).powerIteration();
    expect(result.kind).toBe('notConverged');
  });

  it('converges to 2 with eigenvector +-e1 for diag(2, 1)', () => {
    const result = new Matrix([
      [2, 0],
      [0, 1],
    ]).powerIteration();
    expect(result.kind).toBe('converged');
    if (result.kind !== 'converged') return;
    expect(result.eigenvalue).toBeCloseTo(2, 8);
    expect(Math.abs(result.eigenvector.get(0, 0))).toBeCloseTo(1, 4);
    expect(result.eigenvector.get(1, 0)).toBeCloseTo(0, 4);
  });

  it.each([
    [
      [
        [3, -2],
        [-2, 3],
      ],
      5,
    ],
    [
      [
        [5, -4],
        [-4, 5],
      ],
      9,
    ],
  ])(
    'finds the dominant eigenvalue of [[a, b], [b, a]] with equal row sums: %j -> %d',
    (rows, expected) => {
      // Eigenvalues a + b (vector ones) and a - b; the dominant one is not the ones eigenvalue.
      const result = new Matrix(rows).powerIteration();
      expect(result.kind).toBe('converged');
      if (result.kind !== 'converged') return;
      expect(result.eigenvalue).toBeCloseTo(expected, 8);
    },
  );

  it('converges to 3 on the path Laplacian (eigenvalues 3, 1, 0)', () => {
    const result = new Matrix([
      [1, -1, 0],
      [-1, 2, -1],
      [0, -1, 1],
    ]).powerIteration();
    expect(result.kind).toBe('converged');
    if (result.kind !== 'converged') return;
    expect(result.eigenvalue).toBeCloseTo(3, 8);
  });

  it('restarts from a basis vector when the start vector lies in the null space', () => {
    // Rank-1 matrix [[s2, -s1], [0, 0]] annihilates the start (s1, s2); its eigenvalues are s2 and 0.
    const phi = (Math.sqrt(5) - 1) / 2;
    const s1 = 1 + (phi % 1);
    const s2 = 1 + ((2 * phi) % 1);
    const result = new Matrix([
      [s2, -s1],
      [0, 0],
    ]).powerIteration();
    expect(result.kind).toBe('converged');
    if (result.kind !== 'converged') return;
    expect(result.eigenvalue).toBeCloseTo(s2, 8);
  });

  it('throws for a non-square matrix', () => {
    expect(() => new Matrix([[1, 2, 3]]).powerIteration()).toThrow();
  });
});
