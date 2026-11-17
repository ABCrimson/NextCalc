/**
 * Dense eigendecomposition for the small real matrices of the EigenPanel (n ≤ 4 in
 * the panel; the property tests cover n ≤ 5).
 *
 * - Eigenvalues come from a Householder reduction to upper Hessenberg form, then
 *   QR iteration with explicit Francis double shifts on the active window, deflating 1×1 blocks and isolated 2×2 blocks. A 2×2 block's
 *   eigenvalues are solved in closed form, so complex-conjugate pairs a ± bi are
 *   reported exactly instead of being read off an unconverged diagonal.
 * - Real eigenvalues get eigenvectors by inverse iteration on the input matrix;
 *   complex eigenvalues have no real eigenvector and are reported with `null`.
 * - The characteristic polynomial det(λI − A) is computed from the matrix itself
 *   (Faddeev–LeVerrier), never from the computed roots.
 *
 * @module eigen-math
 */

/** A real or complex eigenvalue re + im·i. */
export type Eigenvalue = { readonly re: number; readonly im: number };

export type EigenResult = {
  eigenvalues: Eigenvalue[];
  /** Eigenvector for each eigenvalue (same index); `null` when the eigenvalue is not real. */
  eigenvectors: (number[] | null)[];
  /** True when at least one eigenvalue has a non-zero imaginary part. */
  hasComplex: boolean;
  /** True when A ≈ P D P⁻¹ over the reals was verified. */
  isDiagonalisable: boolean;
  /** P, D, P⁻¹ rounded to 6 decimals for display when isDiagonalisable; eigenvalues and eigenvectors stay at full precision. */
  P: number[][] | null;
  D: number[][] | null;
  Pinv: number[][] | null;
};

/** Round to a fixed number of decimal places, stripping float noise. */
export function round(x: number, places = 10): number {
  const factor = 10 ** places;
  const r = Math.round(x * factor) / factor;
  return Object.is(r, -0) ? 0 : r;
}

function vecNorm(v: number[]): number {
  return Math.sqrt(v.reduce((s, x) => s + x * x, 0));
}

function vecNormalise(v: number[]): number[] {
  const n = vecNorm(v);
  return n < 1e-14 ? v.map(() => 0) : v.map((x) => x / n);
}

function matvec(A: number[][], v: number[]): number[] {
  return A.map((row) => row.reduce((s, aij, j) => s + aij * v[j]!, 0));
}

function matmul(A: number[][], B: number[][]): number[][] {
  const n = B[0]!.length;
  const p = B.length;
  return A.map((row) =>
    Array.from({ length: n }, (_, j) => {
      let s = 0;
      for (let k = 0; k < p; k++) s += row[k]! * B[k]![j]!;
      return s;
    }),
  );
}

function transpose(A: number[][]): number[][] {
  return A[0]!.map((_, j) => A.map((row) => row[j]!));
}

function eye(n: number): number[][] {
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  );
}

/** Inverse of an n×n matrix via Gauss-Jordan with partial pivoting; throws if singular. */
function matinv(A: number[][]): number[][] {
  const n = A.length;
  const aug: number[][] = A.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r]![col]!) > Math.abs(aug[maxRow]![col]!)) maxRow = r;
    }
    [aug[col], aug[maxRow]] = [aug[maxRow]!, aug[col]!];

    const pivot = aug[col]![col]!;
    if (Math.abs(pivot) < 1e-12) throw new Error('Matrix is singular — cannot diagonalise');

    for (let j = 0; j < 2 * n; j++) aug[col]![j]! /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r]![col]!;
      for (let j = 0; j < 2 * n; j++) aug[r]![j]! -= factor * aug[col]![j]!;
    }
  }

  return aug.map((row) => row.slice(n));
}

/** Orthogonal factor Q of a Householder QR decomposition M = QR. */
function householderQ(M: number[][]): number[][] {
  const n = M.length;
  const R = M.map((r) => [...r]);
  const Q = eye(n);

  for (let k = 0; k < n - 1; k++) {
    const x: number[] = Array.from({ length: n - k }, (_, i) => R[i + k]![k]!);
    const norm = vecNorm(x);
    if (norm < 1e-300) continue;

    const sign = x[0]! >= 0 ? 1 : -1;
    x[0] = x[0]! + sign * norm;
    const xn = vecNorm(x);
    const u = x.map((v) => v / xn);

    for (let j = 0; j < n; j++) {
      let dot = 0;
      for (let i = k; i < n; i++) dot += u[i - k]! * R[i]![j]!;
      for (let i = k; i < n; i++) R[i]![j]! -= 2 * u[i - k]! * dot;
    }
    for (let i = 0; i < n; i++) {
      let dot = 0;
      for (let j = k; j < n; j++) dot += Q[i]![j]! * u[j - k]!;
      for (let j = k; j < n; j++) Q[i]![j]! -= 2 * dot * u[j - k]!;
    }
  }

  return Q;
}

/**
 * Eigenvalues of the 2×2 block [[a, b], [c, d]] in closed form. The discriminant
 * (a − d)² + 4bc avoids the cancellation of tr² − 4·det. A pair whose imaginary
 * part is below rounding noise is reported as a real double root.
 */
function block2x2Eigenvalues(a: number, b: number, c: number, d: number): [Eigenvalue, Eigenvalue] {
  const half = (a + d) / 2;
  const disc = (a - d) * (a - d) + 4 * b * c;
  const scale = Math.max(1, Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d));
  if (disc >= 0) {
    const s = Math.sqrt(disc) / 2;
    return [
      { re: half + s, im: 0 },
      { re: half - s, im: 0 },
    ];
  }
  const im = Math.sqrt(-disc) / 2;
  if (im <= 1e-9 * scale) {
    return [
      { re: half, im: 0 },
      { re: half, im: 0 },
    ];
  }
  return [
    { re: half, im },
    { re: half, im: -im },
  ];
}

/** Characteristic polynomial det(λI − A) coefficients, highest degree first ([1, c_{n−1}, …, c_0]). */
export function characteristicPolynomial(A: number[][]): number[] {
  const n = A.length;
  // Faddeev–LeVerrier: M_k = A·M_{k−1} + c_{n−k+1}·I, c_{n−k} = −tr(A·M_k) / k.
  const coeffs = [1];
  let M = Array.from({ length: n }, () => Array.from({ length: n }, () => 0));
  for (let k = 1; k <= n; k++) {
    const prev = coeffs[k - 1]!;
    M = matmul(A, M).map((row, i) => row.map((v, j) => v + (i === j ? prev : 0)));
    const AM = matmul(A, M);
    let trace = 0;
    for (let i = 0; i < n; i++) trace += AM[i]![i]!;
    coeffs.push(-trace / k);
  }
  return coeffs;
}

/** LaTeX `p(\lambda) = …` for det(λI − A), expanded and computed from the matrix. */
export function characteristicPolyLatex(A: number[][]): string {
  const coeffs = characteristicPolynomial(A);
  const n = coeffs.length - 1;
  const terms: string[] = [];
  coeffs.forEach((raw, idx) => {
    const power = n - idx;
    const c = round(raw, 6);
    if (c === 0) return;
    const mag = Math.abs(c);
    const lambda = power === 0 ? '' : power === 1 ? '\\lambda' : `\\lambda^{${power}}`;
    const body = power > 0 && mag === 1 ? lambda : `${formatNum(mag)}${lambda}`;
    if (terms.length === 0) terms.push(c < 0 ? `-${body}` : body);
    else terms.push(`${c < 0 ? '-' : '+'} ${body}`);
  });
  return `p(\\lambda) = ${terms.length > 0 ? terms.join(' ') : '0'}`;
}

/** Format a number for display: integers without decimals, otherwise up to 6 decimals. */
export function formatNum(x: number): string {
  if (Math.abs(x) < 1e-9) return '0';
  const fixed = Number.parseFloat(x.toFixed(6));
  if (Math.abs(fixed - Math.round(fixed)) < 1e-9) return String(Math.round(fixed));
  return String(fixed);
}

/** Format an eigenvalue as `a`, or `a + bi` / `a - bi` when it is complex. */
export function formatEigenvalue(lam: Eigenvalue): string {
  const re = formatNum(round(lam.re, 6));
  if (lam.im === 0) return re;
  return `${re} ${lam.im > 0 ? '+' : '-'} ${formatNum(round(Math.abs(lam.im), 6))}i`;
}

function computeEigenvalues(input: number[][]): { eigenvalues: Eigenvalue[]; V: number[][] } {
  const n = input.length;
  const H = input.map((r) => [...r]);
  // V accumulates the similarity transforms; its columns seed inverse iteration.
  let V = eye(n);
  const eigenvalues: Eigenvalue[] = Array.from({ length: n }, () => ({ re: 0, im: 0 }));
  const norm = Math.max(1e-300, ...input.flat().map(Math.abs));

  // Householder reduction to upper Hessenberg form: H ← PHP, V ← VP for each
  // reflector P that zeroes column k below the subdiagonal.
  for (let k = 0; k < n - 2; k++) {
    const x: number[] = Array.from({ length: n - k - 1 }, (_, i) => H[k + 1 + i]![k]!);
    const xNorm = vecNorm(x);
    if (xNorm < 1e-300) continue;
    x[0] = x[0]! + (x[0]! >= 0 ? 1 : -1) * xNorm;
    const u = vecNormalise(x);
    const P = eye(n);
    for (let i = 0; i < u.length; i++)
      for (let j = 0; j < u.length; j++) P[k + 1 + i]![k + 1 + j]! -= 2 * u[i]! * u[j]!;
    const next = matmul(matmul(P, H), P);
    // Columns 0..k are now reduced: clear their rounding residue below the subdiagonal.
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) H[i]![j] = j <= k && i > j + 1 ? 0 : next[i]![j]!;
    V = matmul(V, P);
  }

  const tol = 1e-13 * norm;

  // The Francis steps keep H upper Hessenberg up to rounding; a split at row i
  // still requires the whole strip H[r][c], r ≥ i, c < i, to be negligible, so
  // any rounding fill-in below the subdiagonal blocks a false deflation.
  const splits = (i: number) => {
    for (let r = i; r < n; r++)
      for (let c = 0; c < i; c++) if (Math.abs(H[r]![c]!) > tol) return false;
    return true;
  };
  const zeroStrip = (i: number) => {
    for (let r = i; r < n; r++) for (let c = 0; c < i; c++) H[r]![c] = 0;
  };

  let hi = n - 1;
  let iterSinceDeflation = 0;
  const maxIter = 200 * n;

  for (let iter = 0; hi >= 0; iter++) {
    if (hi === 0 || splits(hi)) {
      if (hi > 0) zeroStrip(hi);
      eigenvalues[hi] = { re: H[hi]![hi]!, im: 0 };
      hi -= 1;
      iterSinceDeflation = 0;
      continue;
    }
    if (hi === 1 || splits(hi - 1)) {
      if (hi > 1) zeroStrip(hi - 1);
      const [e1, e2] = block2x2Eigenvalues(
        H[hi - 1]![hi - 1]!,
        H[hi - 1]![hi]!,
        H[hi]![hi - 1]!,
        H[hi]![hi]!,
      );
      eigenvalues[hi - 1] = e1;
      eigenvalues[hi] = e2;
      hi -= 2;
      iterSinceDeflation = 0;
      continue;
    }
    if (iter >= maxIter) {
      throw new Error('Eigenvalue iteration did not converge');
    }

    // Active window [lo, hi] (at least 3×3): no split inside it.
    let lo = hi - 1;
    while (lo > 0 && !splits(lo)) lo -= 1;
    if (lo > 0) zeroStrip(lo);
    const m = hi - lo + 1;

    // Double shift from the trailing 2×2 block: s = trace, t = determinant.
    // Every tenth step without deflation uses an exceptional shift to break cycles.
    let s: number;
    let t: number;
    iterSinceDeflation += 1;
    if (iterSinceDeflation % 10 === 0) {
      const x = Math.abs(H[hi]![hi - 1]!) + Math.abs(H[hi - 1]![hi - 2]!);
      s = 1.5 * x;
      t = x * x;
    } else {
      const a = H[hi - 1]![hi - 1]!;
      const b = H[hi - 1]![hi]!;
      const c = H[hi]![hi - 1]!;
      const d = H[hi]![hi]!;
      s = a + d;
      t = a * d - b * c;
    }

    // Explicit Francis step on the window: Q from QR of W² − sW + tI, then W ← QᵀWQ.
    const W = Array.from({ length: m }, (_, i) =>
      Array.from({ length: m }, (_, j) => H[lo + i]![lo + j]!),
    );
    const W2 = matmul(W, W);
    const Mshift = W2.map((row, i) => row.map((v, j) => v - s * W[i]![j]! + (i === j ? t : 0)));
    const Q = householderQ(Mshift);

    // Embed Q into the full n×n similarity G = diag(I, Q, I) and apply it.
    const G = eye(n);
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) G[lo + i]![lo + j] = Q[i]![j]!;
    const next = matmul(matmul(transpose(G), H), G);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i]![j] = next[i]![j]!;
    V = matmul(V, G);
  }

  // Values are returned at full precision (display rounds them); only an
  // imaginary part below 5e-7 is rounding noise from a real double root and is cleared.
  return {
    eigenvalues: eigenvalues.map((e) => ({ re: e.re, im: round(e.im, 6) === 0 ? 0 : e.im })),
    V,
  };
}

/** Full eigendecomposition of a small real square matrix, at full floating-point precision. */
export function computeEigen(input: number[][]): EigenResult {
  const n = input.length;
  const { eigenvalues, V } = computeEigenvalues(input);
  const hasComplex = eigenvalues.some((e) => e.im !== 0);

  // ---- Eigenvectors of real eigenvalues via inverse iteration --------------
  const eigenvectors: (number[] | null)[] = eigenvalues.map((lam, k) => {
    if (lam.im !== 0) return null;
    let v = vecNormalise(Array.from({ length: n }, (_, i) => V[i]![k]!));
    // Tiny perturbation keeps A − λI invertible at an exact eigenvalue.
    const perturbation = 1e-7;
    const Ashift = input.map((row, i) =>
      row.map((val, j) => val - (i === j ? lam.re - perturbation : 0)),
    );
    for (let iter = 0; iter < 5; iter++) {
      try {
        v = vecNormalise(matvec(matinv(Ashift), v));
      } catch {
        break;
      }
    }
    // Sign convention: first non-zero component is positive.
    const firstNonzero = v.find((x) => Math.abs(x) > 1e-10);
    if (firstNonzero !== undefined && firstNonzero < 0) v = v.map((x) => -x);
    return v;
  });

  // ---- Real diagonalisation A = P D P⁻¹ (only when every eigenvalue is real) ----
  let P: number[][] | null = null;
  let D: number[][] | null = null;
  let Pinv: number[][] | null = null;
  let isDiagonalisable = false;

  if (!hasComplex) {
    try {
      const Pcols = transpose(eigenvectors as number[][]);
      const inv = matinv(Pcols);
      const Dmat = Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (_, j) => (i === j ? eigenvalues[i]!.re : 0)),
      );
      const reconstructed = matmul(matmul(Pcols, Dmat), inv);
      let maxErr = 0;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++)
          maxErr = Math.max(maxErr, Math.abs(reconstructed[i]![j]! - input[i]![j]!));

      if (maxErr < 1e-4) {
        isDiagonalisable = true;
        P = Pcols.map((row) => row.map((x) => round(x, 6)));
        D = Dmat.map((row) => row.map((x) => round(x, 6)));
        Pinv = inv.map((row) => row.map((x) => round(x, 6)));
      }
    } catch {
      // P is singular: A is not diagonalisable.
    }
  }

  return { eigenvalues, eigenvectors, hasComplex, isDiagonalisable, P, D, Pinv };
}
