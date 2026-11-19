/**
 * Equation Solving Engine
 *
 * Supports:
 * 1. Polynomial equations of degree ≤ 3 in closed form (linear, quadratic, cubic, complex roots
 *    included), with coefficients read from the structure of the expression
 *    ({@link extractPolynomial}, exact rationals wherever the constants are)
 * 2. Higher-degree polynomial and transcendental equations, numerically: Newton-Raphson
 *    from a grid of starts, returning every distinct real root found near the initial guess
 */

import type { ExpressionNode, RelationalNode } from '../parser/ast';
import { createConstantNode, createOperatorNode, isRelationalNode } from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { isRelationalExpression, parse, parseRelationSystem } from '../parser/parser';
import { differentiate } from '../symbolic/differentiate';
import { formatTraceNumber, type TraceCollector } from '../trace/step-trace';
import {
  addRational,
  divideRational,
  extractPolynomial,
  multiplyRational,
  type Polynomial,
  type Rational,
  rational,
  rationalFromDouble,
  rationalToNumber,
  signOfRational,
  subtractRational,
} from './polynomial';

/**
 * Immutable complex value for complex solutions.
 *
 * Unlike the `complex/` module's `Complex`, the constructor does not validate its parts and the
 * string form is the compact `a+bi` shown to students.
 */
export class Complex {
  readonly real: number;
  readonly imag: number;

  constructor(real: number, imag: number) {
    this.real = real;
    this.imag = imag;
  }

  toString(): string {
    if (this.imag === 0) return this.real.toString();
    if (this.real === 0) return `${this.imag}i`;
    const sign = this.imag > 0 ? '+' : '';
    return `${this.real}${sign}${this.imag}i`;
  }

  equals(other: Complex, tolerance = 1e-10): boolean {
    return (
      Math.abs(this.real - other.real) < tolerance && Math.abs(this.imag - other.imag) < tolerance
    );
  }
}

/**
 * One root of an equation: a real number or a complex value, with its multiplicity when known.
 */
export interface Solution {
  readonly value: number | Complex;
  readonly multiplicity?: number;
}

/**
 * Outcome of {@link solve}, discriminated by `kind`:
 * - `set`: the solutions are exactly `roots` when `complete` is true (closed forms, complex roots
 *   included); when `complete` is false, `roots` holds the roots that were found and verified (by
 *   a numerical search, or by a closed form whose coefficients or root count rounding leaves
 *   uncertain) and others may exist (an empty incomplete set means none was found, not that none
 *   exist);
 * - `allReals`: the equation reduces to 0 = 0, so every value of the variable solves it;
 * - `none`: the equation reduces to 0 = b with b ≠ 0, so no value solves it.
 */
export type SolveResult =
  | { readonly kind: 'set'; readonly roots: readonly Solution[]; readonly complete: boolean }
  | { readonly kind: 'allReals' }
  | { readonly kind: 'none' };

// ============================================================================
// CLOSED FORMS FOR POLYNOMIALS OF DEGREE ≤ 3
// ============================================================================

/**
 * Back-substitution bound: a root r of p(x) = Σ a_i x^i passes when
 * |p(r)| ≤ 16 · ε · Σ |a_i| · |r|^i (ε = Number.EPSILON), a backward error of 16 ε relative to
 * the size of the terms of p at r. With exact coefficients p(r) is evaluated exactly (r as the
 * binary rational it is) and rounded once, so the check measures the root and not its own
 * rounding.
 */
const BACKWARD_ERROR_FACTOR = 16;

/** Newton polish steps applied to a computed root; a step is kept only when |p| decreases. */
const POLISH_STEPS = 3;

/** A complex point as a pair. */
type Point = readonly [re: number, im: number];

function hornerReal(coefficients: readonly number[], x: number): number {
  return coefficients.reduceRight((acc, a) => acc * x + a, 0);
}

function hornerDerivative(coefficients: readonly number[], x: number): number {
  return coefficients.reduceRight((acc, a, i) => (i === 0 ? acc : acc * x + i * a), 0);
}

function hornerComplex(coefficients: readonly number[], [re, im]: Point): Point {
  return coefficients.reduceRight<Point>(
    ([accRe, accIm], a) => [accRe * re - accIm * im + a, accRe * im + accIm * re],
    [0, 0],
  );
}

function hornerComplexDerivative(coefficients: readonly number[], [re, im]: Point): Point {
  return coefficients.reduceRight<Point>(
    ([accRe, accIm], a, i) =>
      i === 0 ? [accRe, accIm] : [accRe * re - accIm * im + i * a, accRe * im + accIm * re],
    [0, 0],
  );
}

/**
 * p(z): exact (rounded once) when `poly.exact` is present, Horner in doubles otherwise; NaN for a
 * non-finite z.
 */
function residualAt(poly: Polynomial, [re, im]: Point): Point {
  if (!Number.isFinite(re) || !Number.isFinite(im)) return [Number.NaN, Number.NaN];
  if (poly.exact === null) {
    return im === 0
      ? [hornerReal(poly.coefficients, re), 0]
      : hornerComplex(poly.coefficients, [re, im]);
  }
  const zRe = rationalFromDouble(re);
  const zIm = rationalFromDouble(im);
  let accRe: Rational = { num: 0n, den: 1n };
  let accIm: Rational = { num: 0n, den: 1n };
  for (let i = poly.exact.length - 1; i >= 0; i--) {
    const a = poly.exact[i] ?? { num: 0n, den: 1n };
    const nextRe = addRational(
      subtractRational(multiplyRational(accRe, zRe), multiplyRational(accIm, zIm)),
      a,
    );
    accIm = addRational(multiplyRational(accRe, zIm), multiplyRational(accIm, zRe));
    accRe = nextRe;
  }
  return [rationalToNumber(accRe), rationalToNumber(accIm)];
}

/** The back-substitution check of {@link BACKWARD_ERROR_FACTOR}. */
function passesBackSubstitution(poly: Polynomial, z: Point): boolean {
  const modulus = Math.hypot(z[0], z[1]);
  const scale = poly.coefficients.reduce((sum, a, i) => sum + Math.abs(a) * modulus ** i, 0);
  const [re, im] = residualAt(poly, z);
  return Math.hypot(re, im) <= BACKWARD_ERROR_FACTOR * Number.EPSILON * scale;
}

/** True when `value` passes the back-substitution check of {@link BACKWARD_ERROR_FACTOR} for `poly`. */
export function isPolynomialRoot(poly: Polynomial, value: number | Complex): boolean {
  return passesBackSubstitution(
    poly,
    typeof value === 'number' ? [value, 0] : [value.real, value.imag],
  );
}

/** |p(value)|, evaluated exactly and rounded once when the coefficients are exact. */
export function polynomialResidual(poly: Polynomial, value: number | Complex): number {
  return Math.hypot(
    ...residualAt(poly, typeof value === 'number' ? [value, 0] : [value.real, value.imag]),
  );
}

/** Newton steps on p from `start`, each kept only when it lowers |p(z)|. */
function polish(poly: Polynomial, start: Point): Point {
  let best = start;
  let bestResidual = Math.hypot(...residualAt(poly, best));
  for (let step = 0; step < POLISH_STEPS && bestResidual > 0; step++) {
    const [pRe, pIm] = residualAt(poly, best);
    const [dRe, dIm] =
      best[1] === 0
        ? [hornerDerivative(poly.coefficients, best[0]), 0]
        : hornerComplexDerivative(poly.coefficients, best);
    const denominator = dRe * dRe + dIm * dIm;
    if (!(denominator > 0) || !Number.isFinite(denominator)) break;
    // z − p/p′ with p/p′ = p·conj(p′)/|p′|²
    const next: Point = [
      best[0] - (pRe * dRe + pIm * dIm) / denominator,
      best[1] - (pIm * dRe - pRe * dIm) / denominator,
    ];
    const nextResidual = Math.hypot(...residualAt(poly, next));
    if (!(nextResidual < bestResidual)) break;
    best = next;
    bestResidual = nextResidual;
  }
  return best;
}

/** Roots of a closed form and whether their count and multiplicities are decided. */
interface ClosedFormRoots {
  readonly roots: readonly Solution[];
  /** False when rounding leaves the number of real roots open. */
  readonly decided: boolean;
}

function realRoot(value: number, multiplicity = 1): Solution {
  return { value, multiplicity };
}

/** The conjugate pair re ± i·im, `re + i·im` first. */
function conjugatePair([re, im]: Point): Solution[] {
  return [
    { value: new Complex(re, im), multiplicity: 1 },
    { value: new Complex(re, -im), multiplicity: 1 },
  ];
}

/** The exact square root of a non-negative rational, or null when it is irrational. */
function rationalSqrt(a: Rational): Rational | null {
  const sqrtBigint = (n: bigint): bigint | null => {
    if (n < 2n) return n;
    // Newton on integers from 2^ceil(bits/2) >= sqrt(n): the iterates decrease monotonically to floor(sqrt(n))
    let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
    for (;;) {
      const next = (x + n / x) >> 1n;
      if (next >= x) break;
      x = next;
    }
    return x * x === n ? x : null;
  };
  const num = sqrtBigint(a.num);
  const den = sqrtBigint(a.den);
  return num === null || den === null ? null : rational(num, den);
}

/**
 * Roots of the quadratic a·x² + b·x + c (a ≠ 0). The discriminant b² − 4ac is exact when the
 * coefficients are, so its sign decides two real roots, a double root −b/(2a) (exact) or a complex
 * pair. Real roots use the sign-stable form q = −(b + sign(b)·√disc)/2, roots q/a and c/q, which
 * never subtracts nearly equal numbers; a rational √disc gives the exact rational roots. Both are
 * polished by Newton on p. √disc is computed as s·√(disc/s²) with s = max(|a|, |b|, |c|), so the
 * discriminant stays in the double range whenever the coefficients do.
 */
function quadraticRoots(poly: Polynomial): ClosedFormRoots {
  const [c = 0, b = 0, a = 1] = poly.coefficients;
  const s = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  let sign: -1 | 0 | 1;
  let scaledDisc: number;
  if (poly.exact !== null) {
    const [C = { num: 0n, den: 1n }, B = { num: 0n, den: 1n }, A = { num: 1n, den: 1n }] =
      poly.exact;
    const exactDisc = subtractRational(
      multiplyRational(B, B),
      multiplyRational({ num: 4n, den: 1n }, multiplyRational(A, C)),
    );
    sign = signOfRational(exactDisc);
    const exactS = rationalFromDouble(s);
    scaledDisc = rationalToNumber(divideRational(exactDisc, multiplyRational(exactS, exactS)));
    const twoA = multiplyRational({ num: 2n, den: 1n }, A);
    const minusB = { num: -B.num, den: B.den };
    if (sign === 0) {
      return {
        roots: [realRoot(rationalToNumber(divideRational(minusB, twoA)), 2)],
        decided: true,
      };
    }
    const root = sign > 0 ? rationalSqrt(exactDisc) : null;
    if (root !== null) {
      const plus = rationalToNumber(divideRational(addRational(minusB, root), twoA));
      const minus = rationalToNumber(divideRational(subtractRational(minusB, root), twoA));
      return { roots: [realRoot(plus), realRoot(minus)], decided: true };
    }
    if (sign < 0) {
      const re = rationalToNumber(divideRational(minusB, twoA));
      const sqrtDisc = s * Math.sqrt(Math.abs(scaledDisc));
      return { roots: conjugatePair([re, sqrtDisc / 2 / a]), decided: true };
    }
  } else {
    const [aS, bS, cS] = [a / s, b / s, c / s];
    scaledDisc = bS * bS - 4 * aS * cS;
    const bound = 4 * Number.EPSILON * (bS * bS + 4 * Math.abs(aS * cS));
    sign = Math.abs(scaledDisc) <= bound ? 0 : scaledDisc > 0 ? 1 : -1;
    if (sign === 0) return { roots: [realRoot(-b / (2 * a), 2)], decided: false };
    if (sign < 0) {
      const sqrtDisc = s * Math.sqrt(Math.abs(scaledDisc));
      return { roots: conjugatePair([-b / (2 * a), sqrtDisc / 2 / a]), decided: false };
    }
  }
  const sqrtDisc = s * Math.sqrt(Math.abs(scaledDisc));
  const q = -(b / 2 + (b < 0 ? -1 : 1) * (sqrtDisc / 2));
  // q/a is the root with the sign of −b; the (−b + √disc)/(2a) root comes first.
  const [plus, minus] = b < 0 ? [q / a, c / q] : [c / q, q / a];
  return {
    roots: [plus, minus].map((r) => realRoot(polish(poly, [r, 0])[0])),
    decided: poly.exact !== null,
  };
}

/**
 * Roots of the cubic a·x³ + b·x² + c·x + d (a ≠ 0).
 *
 * The discriminant Δ = 18abcd − 4b³d + b²c² − 4ac³ − 27a²d² is exact when the coefficients are, so
 * its sign decides the root structure; with x = t − b/(3a) the depressed cubic t³ + p·t + q = 0
 * has p and q computed exactly too, rounded once:
 * - Δ = 0: the repeated roots are rational in the coefficients: a triple root −b/(3a) when
 *   b² = 3ac, otherwise the double root (9ad − bc)/(2(b² − 3ac)) and the simple root
 *   (4abc − 9a²d − b³)/(a(b² − 3ac));
 * - Δ > 0 (three real roots): the trigonometric form t_k = 2√(−p/3)·cos(θ/3 − 2πk/3) with
 *   cos θ = (3q/(2p))·√(−3/p);
 * - Δ < 0 (one real root): the sign-stable single-cube-root form A = −sign(q)·∛(|q|/2 + √(q²/4 +
 *   p³/27)), t = A − p/(3A), which adds numbers of one sign only.
 * The real root of largest magnitude (the only one when Δ < 0) is polished by Newton on p and
 * divided out: from the constant term (γ = −d/x₁, β = (γ − c)/x₁) when x₁ is at least the
 * geometric mean of the other two roots, from the leading term (β = b + a·x₁, γ = c + β·x₁)
 * otherwise, which keeps the deflation forward-stable. The quadratic a·x² + β·x + γ gives the
 * other two by the sign-stable formula, each polished by Newton on the original cubic.
 */
function cubicRoots(poly: Polynomial): ClosedFormRoots | null {
  const [d = 0, c = 0, b = 0, a = 1] = poly.coefficients;
  let delta: -1 | 0 | 1;
  let p: number;
  let q: number;
  let shift: number;
  let reducedDisc: number;
  if (poly.exact !== null) {
    const zero: Rational = { num: 0n, den: 1n };
    const [D = zero, C = zero, B = zero, A = { num: 1n, den: 1n }] = poly.exact;
    const n = (k: bigint): Rational => ({ num: k, den: 1n });
    const mul = (...factors: Rational[]): Rational => factors.reduce(multiplyRational, n(1n));
    const exactDelta = [
      mul(n(18n), A, B, C, D),
      mul(n(-4n), B, B, B, D),
      mul(B, B, C, C),
      mul(n(-4n), A, C, C, C),
      mul(n(-27n), A, A, D, D),
    ].reduce(addRational, zero);
    delta = signOfRational(exactDelta);
    const bb3ac = subtractRational(mul(B, B), mul(n(3n), A, C));
    if (delta === 0) {
      if (bb3ac.num === 0n) {
        const triple = divideRational({ num: -B.num, den: B.den }, mul(n(3n), A));
        return { roots: [realRoot(rationalToNumber(triple), 3)], decided: true };
      }
      const double = divideRational(
        subtractRational(mul(n(9n), A, D), mul(B, C)),
        mul(n(2n), bb3ac),
      );
      const simple = divideRational(
        subtractRational(subtractRational(mul(n(4n), A, B, C), mul(n(9n), A, A, D)), mul(B, B, B)),
        mul(A, bb3ac),
      );
      return {
        roots: [realRoot(rationalToNumber(double), 2), realRoot(rationalToNumber(simple))],
        decided: true,
      };
    }
    const bn = divideRational(B, A);
    const cn = divideRational(C, A);
    const dn = divideRational(D, A);
    const exactP = subtractRational(cn, divideRational(mul(bn, bn), n(3n)));
    const exactQ = addRational(
      subtractRational(
        divideRational(mul(n(2n), bn, bn, bn), n(27n)),
        divideRational(mul(bn, cn), n(3n)),
      ),
      dn,
    );
    p = rationalToNumber(exactP);
    q = rationalToNumber(exactQ);
    shift = rationalToNumber(divideRational(bn, n(3n)));
    reducedDisc = rationalToNumber(
      addRational(
        divideRational(mul(exactQ, exactQ), n(4n)),
        divideRational(mul(exactP, exactP, exactP), n(27n)),
      ),
    );
  } else {
    const terms = [
      18 * a * b * c * d,
      -4 * b ** 3 * d,
      b * b * c * c,
      -4 * a * c ** 3,
      -27 * a * a * d * d,
    ];
    const sum = terms.reduce((s, t) => s + t, 0);
    const bound = 32 * Number.EPSILON * terms.reduce((s, t) => s + Math.abs(t), 0);
    delta = Math.abs(sum) <= bound ? 0 : sum > 0 ? 1 : -1;
    const bn = b / a;
    const cn = c / a;
    p = cn - (bn * bn) / 3;
    q = (2 * bn ** 3) / 27 - (bn * cn) / 3 + d / a;
    shift = bn / 3;
    reducedDisc = (q * q) / 4 + p ** 3 / 27;
  }
  if (![p, q, shift, reducedDisc].every(Number.isFinite)) return null;

  let first: number;
  let trigonometric: number[] = [];
  if (delta > 0 || (delta === 0 && p < 0)) {
    const m = 2 * Math.sqrt(-p / 3);
    const cosTheta = Math.min(1, Math.max(-1, ((3 * q) / (2 * p)) * Math.sqrt(-3 / p)));
    const theta = Math.acos(cosTheta) / 3;
    trigonometric = [0, 1, 2].map((k) => m * Math.cos(theta - (2 * Math.PI * k) / 3) - shift);
    first = trigonometric.reduce((x, y) => (Math.abs(y) > Math.abs(x) ? y : x));
  } else {
    const cubeRoot =
      -(q < 0 ? -1 : 1) * Math.cbrt(Math.abs(q) / 2 + Math.sqrt(Math.max(0, reducedDisc)));
    first = (cubeRoot === 0 ? 0 : cubeRoot - p / (3 * cubeRoot)) - shift;
  }
  const x1 = polish(poly, [first, 0])[0];

  const backward = x1 !== 0 && Math.abs(a) * Math.abs(x1) ** 3 >= Math.abs(d);
  const gamma = backward ? -d / x1 : c + (b + a * x1) * x1;
  const beta = backward ? (gamma - c) / x1 : b + a * x1;
  const deflated = quadraticRoots({ coefficients: [gamma, beta, a], exact: null });
  const others = deflated.roots;
  const realOthers = others.filter((s) => typeof s.value === 'number');

  if (delta > 0 && realOthers.length !== 2) {
    // Rounding turned the deflated pair complex: take the other two trigonometric roots.
    const rest = trigonometric.filter((x) => x !== first).slice(0, 2);
    if (rest.length < 2) return { roots: [realRoot(x1)], decided: false };
    return {
      roots: [realRoot(x1), ...rest.map((x) => realRoot(polish(poly, [x, 0])[0]))],
      decided: poly.exact !== null,
    };
  }
  if (delta < 0 && realOthers.length > 0) {
    // Rounding turned the complex pair real: the pair is not established.
    return { roots: [realRoot(x1)], decided: false };
  }
  const polished = others.map((s): Solution => {
    if (typeof s.value === 'number') return realRoot(polish(poly, [s.value, 0])[0], s.multiplicity);
    const [re, im] = polish(poly, [s.value.real, s.value.imag]);
    return { value: new Complex(re, im), multiplicity: 1 };
  });
  const complexOthers = polished.filter((s) => typeof s.value !== 'number');
  const pair =
    complexOthers[0] !== undefined && typeof complexOthers[0].value !== 'number'
      ? conjugatePair([complexOthers[0].value.real, Math.abs(complexOthers[0].value.imag)])
      : [];
  const reals = polished.filter((s) => typeof s.value === 'number');
  return {
    roots: [realRoot(x1), ...reals, ...pair],
    decided: poly.exact !== null && delta !== 0,
  };
}

/**
 * Solve the polynomial equation `poly = 0` in closed form when its degree is at most 3.
 *
 * Returns null when there is no closed form here (degree above 3, a cubic whose depressed
 * coefficients overflow, or an inexact polynomial that reduces to a non-zero constant). Otherwise:
 * - degree 0 with exact coefficients: `allReals` for the zero polynomial, `none` for a non-zero
 *   constant;
 * - an inexact polynomial that is 0 within rounding (`pi + 10^-15 - pi`): it makes no claim, an
 *   empty incomplete `set`, since float64 cannot tell it from a non-zero constant;
 * - degree 1–3: the roots (complex ones included) from {@link quadraticRoots} and
 *   {@link cubicRoots}, each kept only when it passes the back-substitution check
 *   ({@link BACKWARD_ERROR_FACTOR}). The set is complete only when the coefficients are exact, the
 *   number of real roots is decided by the exact discriminant and every root passes; an inexact
 *   coefficient (a constant such as `pi` folded in floating point) or a failed check leaves an
 *   incomplete set.
 */
export function solvePolynomial(
  poly: Polynomial,
  trace?: TraceCollector,
  expr?: ExpressionNode,
): SolveResult | null {
  const degree = poly.coefficients.length - 1;
  const emit = trace !== undefined && expr !== undefined;
  if (degree <= 0) {
    if (poly.exact === null) return degree < 0 ? { kind: 'set', roots: [], complete: false } : null;
    const constant = poly.coefficients[0] ?? 0;
    if (emit) {
      trace.emit('linear.coefficients', expr, expr, { a: '0', b: formatTraceNumber(constant) });
      if (degree < 0) trace.emit('linear.allReals', expr, expr);
      else trace.emit('linear.noSolution', expr, expr, { b: formatTraceNumber(constant) });
    }
    return degree < 0 ? { kind: 'allReals' } : { kind: 'none' };
  }

  let found: ClosedFormRoots | null;
  const [a0 = 0, a1 = 0, a2 = 0, a3 = 0] = poly.coefficients;
  if (degree === 1) {
    const exactRoot =
      poly.exact?.[0] !== undefined && poly.exact[1] !== undefined
        ? rationalToNumber(
            divideRational({ num: -poly.exact[0].num, den: poly.exact[0].den }, poly.exact[1]),
          )
        : -a0 / a1;
    if (emit) {
      trace.emit('linear.coefficients', expr, expr, {
        a: formatTraceNumber(a1),
        b: formatTraceNumber(a0),
      });
      trace.emit('linear.divide', expr, createConstantNode(exactRoot), {
        a: formatTraceNumber(a1),
        solution: formatTraceNumber(exactRoot),
      });
    }
    found = { roots: [realRoot(exactRoot)], decided: poly.exact !== null };
  } else if (degree === 2) {
    found = quadraticRoots(poly);
    if (emit) emitQuadraticTrace(trace, expr, [a0, a1, a2], found.roots);
  } else if (degree === 3) {
    found = cubicRoots(poly);
    if (found !== null && emit) {
      trace.emit('cubic.coefficients', expr, expr, {
        a: formatTraceNumber(a3),
        b: formatTraceNumber(a2),
        c: formatTraceNumber(a1),
        d: formatTraceNumber(a0),
      });
      trace.emit('cubic.roots', expr, expr, {
        roots: found.roots
          .map((s) => String(typeof s.value === 'number' ? formatTraceNumber(s.value) : s.value))
          .join(', '),
      });
    }
  } else {
    return null;
  }
  if (found === null) return null;

  const roots = found.roots.filter(({ value }) => isPolynomialRoot(poly, value));
  return { kind: 'set', roots, complete: found.decided && roots.length === found.roots.length };
}

function emitQuadraticTrace(
  trace: TraceCollector,
  expr: ExpressionNode,
  [c, b, a]: readonly [number, number, number],
  roots: readonly Solution[],
): void {
  const params = { a: formatTraceNumber(a), b: formatTraceNumber(b), c: formatTraceNumber(c) };
  trace.emit('quadratic.coefficients', expr, expr, params);
  trace.emit('quadratic.formula', expr, expr, {
    ...params,
    discriminant: formatTraceNumber(b * b - 4 * a * c),
  });
  const [first, second] = roots;
  if (first === undefined) return;
  if (typeof first.value !== 'number') {
    trace.emit('quadratic.complexRoots', expr, expr, {
      realPart: formatTraceNumber(first.value.real),
      imagPart: formatTraceNumber(first.value.imag),
      discriminant: formatTraceNumber(b * b - 4 * a * c),
    });
  } else if (second === undefined) {
    trace.emit('quadratic.repeatedRoot', expr, createConstantNode(first.value), {
      r: formatTraceNumber(first.value),
    });
  } else if (typeof second.value === 'number') {
    trace.emit('quadratic.evaluateRoots', expr, createConstantNode(first.value), {
      r1: formatTraceNumber(first.value),
      r2: formatTraceNumber(second.value),
    });
  }
}

/**
 * Evaluate `expr` at `variable = x` as a real number; `NaN` when evaluation fails.
 */
function evaluateAt(expr: ExpressionNode, variable: string, x: number): number {
  try {
    const result = evaluate(expr, { variables: { [variable]: x } });
    return result.success ? Number(result.value) : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

/** Offsets from the initial guess tried when f or f' is undefined at the guess itself. */
const GUESS_NUDGES = [0, 1, -1, 0.5, -0.5, 0.1, -0.1, 2, -2, 5, -5] as const;

/** Half-width and step of the multi-start grid used by the automatic numerical fallback. */
const SCAN_HALF_WIDTH = 10;
const SCAN_STEP = 0.5;

/**
 * |F| at or below this at every defined probe means F vanishes on the whole scan: each start would
 * be its own "root" (Newton stops at once where F is 0).
 */
const VANISHING_RESIDUAL = 1e-12;

/** The starts of the multi-start search: the nudged initial guess, then a grid over ±10 of it. */
function multiStartPoints(initialGuess: number): number[] {
  const starts: number[] = GUESS_NUDGES.map((nudge) => initialGuess + nudge);
  for (let offset = -SCAN_HALF_WIDTH; offset <= SCAN_HALF_WIDTH; offset += SCAN_STEP) {
    starts.push(initialGuess + offset);
  }
  return starts;
}

/**
 * An irrational shift (SCAN_STEP times the golden-ratio conjugate, about 0.309): each start is also
 * probed off the scan's rational grid.
 */
const OFF_GRID_SHIFT = (SCAN_STEP * (Math.sqrt(5) - 1)) / 2;

/**
 * True when F is defined at one off-grid probe or more and within {@link VANISHING_RESIDUAL} of 0
 * at every probe where it is defined; the probes are each start and the start moved by
 * {@link OFF_GRID_SHIFT}, so an F that is 0 only on the rational grid (`sin(10*pi*x)`) keeps its
 * search, and so does an F defined only at grid points that are its roots (`sqrt(-x^2)`). Such an
 * F (`(1/x)^0 - 1`, `x/x - 1`) is 0 wherever it is defined: its solutions are the reals minus its
 * holes, which no list of roots states.
 */
function vanishesOnScan(
  expr: ExpressionNode,
  variable: string,
  starts: readonly number[],
): boolean {
  let definedOffGrid = 0;
  for (const start of starts) {
    for (const x of [start, start + OFF_GRID_SHIFT]) {
      const fx = evaluateAt(expr, variable, x);
      if (!Number.isFinite(fx)) continue;
      if (Math.abs(fx) > VANISHING_RESIDUAL) return false;
      if (x !== start) definedOffGrid += 1;
    }
  }
  return definedOffGrid > 0;
}

/**
 * One Newton-Raphson run from `x0`: x_{n+1} = x_n - f(x_n)/f'(x_n).
 * Returns the root and the iteration count, or `null` when an iterate leaves the domain, the
 * derivative vanishes away from a root, the residual at the limit is not small, or the run
 * does not converge.
 */
function newton(
  expr: ExpressionNode,
  derivative: ExpressionNode,
  variable: string,
  x0: number,
  tolerance: number,
  maxIterations: number,
): { root: number; iterations: number } | null {
  let x = x0;
  for (let i = 0; i < maxIterations; i++) {
    const fx = evaluateAt(expr, variable, x);
    if (!Number.isFinite(fx)) return null;
    if (fx === 0) return { root: x, iterations: i };

    const fpx = evaluateAt(derivative, variable, x);
    if (!Number.isFinite(fpx) || Math.abs(fpx) < 1e-15) return null;

    const xNew = x - fx / fpx;
    if (!Number.isFinite(xNew)) return null;

    if (Math.abs(xNew - x) < tolerance) {
      const residual = evaluateAt(expr, variable, xNew);
      if (!(Math.abs(residual) <= 1e-6 * Math.max(1, Math.abs(fpx)))) return null;
      return { root: xNew, iterations: i + 1 };
    }
    x = xNew;
  }
  return null;
}

/** differentiate() throws for functions without a rule (floor, factorial); Newton cannot run then. */
function derivativeOf(expr: ExpressionNode, variable: string): ExpressionNode | null {
  try {
    return differentiate(expr, variable);
  } catch {
    return null;
  }
}

/**
 * Solve numerically by Newton-Raphson from `initialGuess`. When f or f' is undefined at the
 * guess, or the run from it fails, the guess is nudged (±1, ±0.5, ±0.1, ±2, ±5) and the first
 * converged root is returned; the result is empty when no run converges.
 */
function solveNumerical(
  expr: ExpressionNode,
  variable: string,
  initialGuess = 0,
  trace?: TraceCollector,
  tolerance = 1e-10,
  maxIterations = 100,
): readonly Solution[] {
  trace?.emit('numeric.newton', expr, expr, {
    initialGuess: formatTraceNumber(initialGuess),
  });
  const derivative = derivativeOf(expr, variable);
  if (derivative === null) {
    trace?.emit('numeric.failed', expr, expr);
    return [];
  }

  for (const nudge of GUESS_NUDGES) {
    const run = newton(expr, derivative, variable, initialGuess + nudge, tolerance, maxIterations);
    if (run) {
      trace?.emit('numeric.converged', expr, createConstantNode(run.root), {
        root: formatTraceNumber(run.root),
        iterations: run.iterations,
      });
      return [{ value: run.root, multiplicity: 1 }];
    }
  }

  trace?.emit('numeric.failed', expr, expr);
  return [];
}

/**
 * Automatic numerical fallback: Newton-Raphson from each of `starts` ({@link multiStartPoints}),
 * returning every distinct real root found (roots within a relative 1e-4 are merged), sorted
 * ascending; empty when no start converges.
 */
function solveMultiStart(
  expr: ExpressionNode,
  variable: string,
  initialGuess: number,
  starts: readonly number[],
  trace?: TraceCollector,
  tolerance = 1e-10,
  maxIterations = 100,
): readonly Solution[] {
  trace?.emit('numeric.newton', expr, expr, {
    initialGuess: formatTraceNumber(initialGuess),
  });
  const derivative = derivativeOf(expr, variable);
  if (derivative === null) {
    trace?.emit('numeric.failed', expr, expr);
    return [];
  }

  const roots: number[] = [];
  for (const start of starts) {
    const run = newton(expr, derivative, variable, start, tolerance, maxIterations);
    if (!run) continue;
    // Newton converges slowly to a multiple root and stops at slightly different points from
    // different starts; points within a relative 1e-4 are the same root, and the one with the
    // smaller residual |f| is kept.
    const duplicate = roots.findIndex(
      (r) => Math.abs(r - run.root) <= 1e-4 * Math.max(1, Math.abs(r)),
    );
    if (duplicate !== -1) {
      const kept = roots[duplicate] as number;
      if (
        Math.abs(evaluateAt(expr, variable, run.root)) < Math.abs(evaluateAt(expr, variable, kept))
      ) {
        roots[duplicate] = run.root;
      }
      continue;
    }
    roots.push(run.root);
    trace?.emit('numeric.converged', expr, createConstantNode(run.root), {
      root: formatTraceNumber(run.root),
      iterations: run.iterations,
    });
  }

  if (roots.length === 0) trace?.emit('numeric.failed', expr, expr);
  return roots.sort((a, b) => a - b).map((value) => ({ value, multiplicity: 1 }));
}

/**
 * Find multiple solutions in a range by running Newton-Raphson from evenly spaced initial
 * guesses; starts that do not converge contribute nothing.
 */
export function solveInRange(
  equation: string | ExpressionNode,
  variable: string,
  min: number,
  max: number,
  numGuesses = 10,
): readonly Solution[] {
  const expr = typeof equation === 'string' ? parse(equation) : equation;
  const solutions: Solution[] = [];
  const step = (max - min) / numGuesses;

  for (let i = 0; i <= numGuesses; i++) {
    const guess = min + i * step;
    const sol = solveNumerical(expr, variable, guess);
    const firstSol = sol[0];
    if (!firstSol) continue;
    // Check if this is a new solution
    const isNew = !solutions.some((s) =>
      typeof s.value === 'number' && typeof firstSol.value === 'number'
        ? Math.abs(s.value - firstSol.value) < 1e-6
        : false,
    );
    if (isNew) {
      solutions.push(...sol);
    }
  }

  return solutions.sort((a, b) => {
    const aVal = typeof a.value === 'number' ? a.value : a.value.real;
    const bVal = typeof b.value === 'number' ? b.value : b.value.real;
    return aVal - bVal;
  });
}

/**
 * Reduces an equation to the expression whose zeros are its solutions: `lhs = rhs` becomes
 * `lhs - rhs`, and an expression without a relation is taken as `expr = 0`. Equations go through
 * the shared relation parser, so `=` and `==` are both accepted; inequalities and chained
 * relations (`a = b = c`) are not single equations and throw a `RangeError`.
 */
function toZeroForm(equation: string | ExpressionNode): ExpressionNode {
  if (typeof equation === 'string') {
    if (!isRelationalExpression(equation)) return parse(equation);
    const [relation, ...rest] = parseRelationSystem(equation);
    if (relation === undefined || rest.length > 0) {
      throw new RangeError(`solve() handles a single equation, not a chain: ${equation}`);
    }
    return relationToZeroForm(relation);
  }
  return isRelationalNode(equation) ? relationToZeroForm(equation) : equation;
}

function relationToZeroForm(relation: RelationalNode): ExpressionNode {
  if (relation.op !== '=') {
    throw new RangeError(`solve() handles equations only, not the relation '${relation.op}'`);
  }
  return createOperatorNode('-', 'subtract', [relation.args[0], relation.args[1]]);
}

/**
 * Solve an equation
 * @param equation - Equation string (`"x^2 - 4 = 0"`, `"x^2 == 4"` or just `"x^2 - 4"`) or AST; a
 *   relational node must be an equation. Inequalities and chained relations throw `RangeError`.
 * @param variable - Variable to solve for (default: 'x')
 * @param options - Solver options
 * @returns A {@link SolveResult}. A polynomial with exact coefficients that reduces to 0 = 0 is
 *   `allReals` and one that reduces to 0 = b (b ≠ 0) is `none`. Polynomials of degree 1 to 3 get
 *   every root (complex included) in closed form ({@link solvePolynomial}); that set is complete
 *   when the coefficients are exact and every root passes the back-substitution check. Everything
 *   else is an incomplete `set`: an inexact polynomial that is 0 within rounding (`pi + 10^-15 =
 *   pi`) gets an empty one and no numerical search; so does an F within 1e-12 of 0 at every point
 *   of the search grid, and of the grid moved off its rational points, where it is defined
 *   (`(1/x)^0 = 1`, `x/x = 1`: 0 wherever it is defined, so no list of roots states its
 *   solutions; an F whose size is below 1e-12 on the whole grid is answered the same way); the
 *   automatic numerical fallback holds every distinct real root found within ±10 of the initial
 *   guess, and `method: 'numerical'` the single root Newton-Raphson reaches; the set is empty when
 *   no run converges. An equation with no derivative rule (e.g. `floor`, `!`) is an empty
 *   incomplete set.
 *
 * @example
 * solve("x^2 - 4", "x") // { kind: 'set', roots: [{ value: 2 }, { value: -2 }], complete: true }
 * solve("x^2 + 1", "x") // { kind: 'set', roots: [{ value: Complex(0, 1) }, { value: Complex(0, -1) }], complete: true }
 * solve("0*x = 0", "x") // { kind: 'allReals' }
 */
export function solve(
  equation: string | ExpressionNode,
  variable = 'x',
  options: { method?: 'auto' | 'numerical'; initialGuess?: number; trace?: TraceCollector } = {},
): SolveResult {
  const { method = 'auto', initialGuess = 0, trace } = options;

  const expr = toZeroForm(equation);

  if (method === 'auto') {
    // Closed forms apply to polynomials in the variable of degree ≤ 3, read from the tree.
    const poly = extractPolynomial(expr, variable);
    const closedForm = poly === null ? null : solvePolynomial(poly, trace, expr);
    if (closedForm !== null) return closedForm;

    const starts = multiStartPoints(initialGuess);
    // An F that is 0 at every defined start makes each start a "root"; it gets no claim (S1 register).
    if (vanishesOnScan(expr, variable, starts)) return { kind: 'set', roots: [], complete: false };
    return {
      kind: 'set',
      roots: solveMultiStart(expr, variable, initialGuess, starts, trace),
      complete: false,
    };
  }

  // Force numerical
  return {
    kind: 'set',
    roots: solveNumerical(expr, variable, initialGuess, trace),
    complete: false,
  };
}
