import { describe, expect, it } from 'vitest';
import {
  characteristicPolyLatex,
  characteristicPolynomial,
  computeEigen,
  type Eigenvalue,
  formatEigenvalue,
} from './eigen-math';

/** Evaluate a real-coefficient polynomial (highest degree first) at a complex point. */
function evalPoly(coeffs: number[], z: Eigenvalue): { re: number; im: number } {
  let re = 0;
  let im = 0;
  for (const c of coeffs) {
    const nr = re * z.re - im * z.im + c;
    im = re * z.im + im * z.re;
    re = nr;
  }
  return { re, im };
}

function sorted(values: Eigenvalue[]): Eigenvalue[] {
  return [...values].sort((a, b) => a.re - b.re || a.im - b.im);
}

function expectEigenvalues(actual: Eigenvalue[], expected: Eigenvalue[]) {
  const a = sorted(actual);
  const e = sorted(expected);
  expect(a).toHaveLength(e.length);
  a.forEach((v, i) => {
    expect(v.re).toBeCloseTo(e[i]!.re, 7);
    expect(v.im).toBeCloseTo(e[i]!.im, 7);
  });
}

function det(A: number[][]): number {
  const n = A.length;
  if (n === 1) return A[0]![0]!;
  return A[0]!.reduce(
    (s, a0j, j) =>
      s +
      (j % 2 === 0 ? 1 : -1) * a0j * det(A.slice(1).map((row) => row.filter((_, c) => c !== j))),
    0,
  );
}

/** Deterministic pseudo-random integer matrices in [-5, 5] (LCG). */
function* integerMatrices(n: number, count: number) {
  let state = 12345 + n;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return (state % 11) - 5;
  };
  for (let k = 0; k < count; k++) {
    yield Array.from({ length: n }, () => Array.from({ length: n }, next));
  }
}

describe('computeEigen', () => {
  it('returns ±i for the 90° rotation (closed form)', () => {
    const r = computeEigen([
      [0, -1],
      [1, 0],
    ]);
    expectEigenvalues(r.eigenvalues, [
      { re: 0, im: 1 },
      { re: 0, im: -1 },
    ]);
    expect(r.hasComplex).toBe(true);
    expect(r.eigenvectors).toEqual([null, null]);
    expect(r.isDiagonalisable).toBe(false);
  });

  it('returns ±i and 2 for a 3×3 rotation-scaling block matrix', () => {
    const r = computeEigen([
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 2],
    ]);
    expectEigenvalues(r.eigenvalues, [
      { re: 0, im: 1 },
      { re: 0, im: -1 },
      { re: 2, im: 0 },
    ]);
    const realIdx = r.eigenvalues.findIndex((e) => e.im === 0);
    expect(r.eigenvectors[realIdx]).toEqual([0, 0, 1]);
  });

  it('returns ±i, ±2i for the companion matrix of (λ² + 1)(λ² + 4) = λ⁴ + 5λ² + 4', () => {
    const r = computeEigen([
      [0, 0, 0, -4],
      [1, 0, 0, 0],
      [0, 1, 0, -5],
      [0, 0, 1, 0],
    ]);
    expectEigenvalues(r.eigenvalues, [
      { re: 0, im: 1 },
      { re: 0, im: -1 },
      { re: 0, im: 2 },
      { re: 0, im: -2 },
    ]);
  });

  it('keeps real distinct eigenvalues and verifies A = P D P⁻¹ for [[4,1],[2,3]]', () => {
    const r = computeEigen([
      [4, 1],
      [2, 3],
    ]);
    expect(r.eigenvalues).toEqual([
      { re: 5, im: 0 },
      { re: 2, im: 0 },
    ]);
    expect(r.hasComplex).toBe(false);
    expect(r.isDiagonalisable).toBe(true);
  });

  it('handles the identity (repeated eigenvalue, diagonalisable)', () => {
    const r = computeEigen([
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
    expect(r.eigenvalues.map((e) => e.re)).toEqual([1, 1, 1]);
    expect(r.isDiagonalisable).toBe(true);
  });

  it('flags a defective matrix as not diagonalisable', () => {
    const r = computeEigen([
      [1, 1],
      [0, 1],
    ]);
    expect(r.eigenvalues).toEqual([
      { re: 1, im: 0 },
      { re: 1, im: 0 },
    ]);
    expect(r.isDiagonalisable).toBe(false);
  });

  it('returns ±i and 1 for the y-axis rotation [[0,0,-1],[0,1,0],[1,0,0]]', () => {
    const r = computeEigen([
      [0, 0, -1],
      [0, 1, 0],
      [1, 0, 0],
    ]);
    expectEigenvalues(r.eigenvalues, [
      { re: 0, im: 1 },
      { re: 0, im: -1 },
      { re: 1, im: 0 },
    ]);
    expect(r.hasComplex).toBe(true);
  });

  it('returns three zeros for the nilpotent [[0,0,0],[0,0,0],[-3,0,0]] without throwing', () => {
    const r = computeEigen([
      [0, 0, 0],
      [0, 0, 0],
      [-3, 0, 0],
    ]);
    expect(r.eigenvalues).toEqual([
      { re: 0, im: 0 },
      { re: 0, im: 0 },
      { re: 0, im: 0 },
    ]);
  });

  it('reports the 4×4 shift matrix as real (no spurious ±1e-8i)', () => {
    const r = computeEigen([
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
      [0, 0, 0, 0],
    ]);
    expect(r.hasComplex).toBe(false);
    expect(r.eigenvalues.map((e) => e.re)).toEqual([0, 0, 0, 0]);
  });

  it('solves every 4×4 signed permutation matrix without throwing', () => {
    const perms: number[][] = [];
    const permute = (rest: number[], acc: number[]) => {
      if (rest.length === 0) perms.push(acc);
      rest.forEach((v, i) => {
        permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, v]);
      });
    };
    permute([0, 1, 2, 3], []);
    let count = 0;
    for (const p of perms) {
      for (let signs = 0; signs < 16; signs++) {
        const A = Array.from({ length: 4 }, (_, i) =>
          Array.from({ length: 4 }, (_, j) => (j === p[i] ? ((signs >> i) & 1 ? -1 : 1) : 0)),
        );
        const r = computeEigen(A);
        // Every eigenvalue of an orthogonal matrix lies on the unit circle.
        for (const e of r.eigenvalues) expect(Math.hypot(e.re, e.im)).toBeCloseTo(1, 6);
        count += 1;
      }
    }
    expect(count).toBe(384);
  });

  it.each([2, 3, 4])(
    'satisfies trace, determinant and p(λ) = 0 on random %i×%i integer matrices',
    (n) => {
      for (const A of integerMatrices(n, 40)) {
        const r = computeEigen(A);
        const coeffs = characteristicPolynomial(A);
        const scale = Math.max(1, ...coeffs.map(Math.abs));

        const trace = A.reduce((s, row, i) => s + row[i]!, 0);
        const sumRe = r.eigenvalues.reduce((s, e) => s + e.re, 0);
        const sumIm = r.eigenvalues.reduce((s, e) => s + e.im, 0);
        expect(sumRe).toBeCloseTo(trace, 5);
        expect(sumIm).toBeCloseTo(0, 5);

        let prodRe = 1;
        let prodIm = 0;
        for (const e of r.eigenvalues) {
          [prodRe, prodIm] = [prodRe * e.re - prodIm * e.im, prodRe * e.im + prodIm * e.re];
        }
        expect(prodRe).toBeCloseTo(det(A), 3);
        expect(prodIm).toBeCloseTo(0, 3);

        for (const e of r.eigenvalues) {
          const p = evalPoly(coeffs, e);
          expect(Math.hypot(p.re, p.im) / scale).toBeLessThan(1e-4);
        }

        r.eigenvalues.forEach((e, k) => {
          const v = r.eigenvectors[k];
          if (e.im !== 0) {
            expect(v).toBeNull();
            return;
          }
          expect(v).not.toBeNull();
        });
      }
    },
  );
});

describe('characteristicPolynomial', () => {
  it('matches det(λI − A) for known matrices', () => {
    const rotation = characteristicPolynomial([
      [0, -1],
      [1, 0],
    ]);
    [1, 0, 1].forEach((v, i) => {
      expect(rotation[i]).toBeCloseTo(v, 12);
    });
    expect(
      characteristicPolynomial([
        [4, 1],
        [2, 3],
      ]),
    ).toEqual([1, -7, 10]);
    // (λ − 2)(λ² + 1) = λ³ − 2λ² + λ − 2
    const c = characteristicPolynomial([
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 2],
    ]);
    [1, -2, 1, -2].forEach((v, i) => {
      expect(c[i]).toBeCloseTo(v, 12);
    });
  });

  it('renders expanded LaTeX computed from the matrix', () => {
    expect(
      characteristicPolyLatex([
        [0, -1],
        [1, 0],
      ]),
    ).toBe('p(\\lambda) = \\lambda^{2} + 1');
    expect(
      characteristicPolyLatex([
        [4, 1],
        [2, 3],
      ]),
    ).toBe('p(\\lambda) = \\lambda^{2} - 7\\lambda + 10');
    expect(characteristicPolyLatex([[3]])).toBe('p(\\lambda) = \\lambda - 3');
    expect(
      characteristicPolyLatex([
        [0, 0],
        [0, 0],
      ]),
    ).toBe('p(\\lambda) = \\lambda^{2}');
  });
});

describe('formatEigenvalue', () => {
  it('formats real and complex eigenvalues', () => {
    expect(formatEigenvalue({ re: 5, im: 0 })).toBe('5');
    expect(formatEigenvalue({ re: 0.5, im: 1.25 })).toBe('0.5 + 1.25i');
    expect(formatEigenvalue({ re: -1, im: -2 })).toBe('-1 - 2i');
  });
});
