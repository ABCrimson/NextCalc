/**
 * Display formatting for generated problems.
 *
 * Template statements, answers and steps are LaTeX strings a student reads,
 * so integers and rationals print the way a textbook writes them: no `1x`,
 * no `+ -5`, reduced fractions instead of IEEE floats, simplified surds and
 * exact quadratic roots. Every helper takes integers; a non-integer argument
 * is a template bug and throws a `RangeError`.
 */

import { gcd } from '../../number-theory';

function assertInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer, got ${value}`);
  }
}

/** Options for {@link signedTerm}. */
export interface SignedTermOptions {
  /** First term of an expression: no binary `+`, a bare `-` for negatives. */
  readonly leading?: boolean;
}

/**
 * Format `coef·symbol` as one term of a sum.
 *
 * - zero coefficient: `''` (the term is omitted)
 * - coefficient ±1 with a symbol: the symbol alone (`x`, `- x`)
 * - leading: `-5x`, `x`, `7`; non-leading: `+ 5x`, `- 5`
 *
 * `symbol` is any LaTeX atom such as `x`, `x^{2}`, `\pi` or `(2x + 3)`;
 * an empty symbol formats the bare number.
 */
export function signedTerm(coef: number, symbol = '', options: SignedTermOptions = {}): string {
  assertInteger('coef', coef);
  if (coef === 0) return '';
  const magnitude = Math.abs(coef);
  const body = symbol !== '' && magnitude === 1 ? symbol : `${magnitude}${symbol}`;
  if (options.leading) return coef < 0 ? `-${body}` : body;
  return coef < 0 ? `- ${body}` : `+ ${body}`;
}

/**
 * Join `[coef, symbol]` terms into a sum, omitting zero terms; the first
 * printed term is leading. An all-zero sum prints `0`.
 *
 * `polynomial([[1, 'x^{2}'], [-5, 'x'], [0, '']])` → `x^{2} - 5x`.
 */
export function polynomial(terms: ReadonlyArray<readonly [coef: number, symbol: string]>): string {
  const parts: string[] = [];
  for (const [coef, symbol] of terms) {
    const term = signedTerm(coef, symbol, { leading: parts.length === 0 });
    if (term !== '') parts.push(term);
  }
  return parts.length === 0 ? '0' : parts.join(' ');
}

/** `symbol^{n}`, with `^{1}` dropped and `n = 0` printed as the empty string. */
export function power(symbol: string, n: number): string {
  assertInteger('n', n);
  if (n === 0) return '';
  return n === 1 ? symbol : `${symbol}^{${n}}`;
}

/** Wrap a negative integer in parentheses for use as a factor or base: `(-3)`. */
export function paren(n: number): string {
  assertInteger('n', n);
  return n < 0 ? `(${n})` : `${n}`;
}

/** A reduced fraction p/q with a positive denominator. */
export interface ReducedFraction {
  readonly numerator: number;
  readonly denominator: number;
}

/** Reduce p/q to lowest terms with the sign carried by the numerator. */
export function reduceFraction(p: number, q: number): ReducedFraction {
  assertInteger('p', p);
  assertInteger('q', q);
  if (q === 0) throw new RangeError('fraction: denominator is 0');
  const g = gcd(Math.abs(p), Math.abs(q));
  const sign = q < 0 ? -1 : 1;
  return { numerator: (sign * p) / g || 0, denominator: Math.abs(q) / g };
}

/**
 * Format p/q exactly: reduced, sign in front, an integer when the reduced
 * denominator is 1, otherwise `\frac{n}{d}`. `fraction(6, -4)` → `-\frac{3}{2}`.
 */
export function fraction(p: number, q: number): string {
  const { numerator, denominator } = reduceFraction(p, q);
  if (denominator === 1) return `${numerator}`;
  const sign = numerator < 0 ? '-' : '';
  return `${sign}\\frac{${Math.abs(numerator)}}{${denominator}}`;
}

/**
 * Format the term (p/q)·symbol as a leading term: `\frac{3}{2}x^{2}`,
 * `-x`, `4x`. A zero coefficient prints `0`.
 */
export function fractionTerm(p: number, q: number, symbol: string): string {
  const { numerator, denominator } = reduceFraction(p, q);
  if (denominator === 1) return signedTerm(numerator, symbol, { leading: true }) || '0';
  const sign = numerator < 0 ? '-' : '';
  return `${sign}\\frac{${Math.abs(numerator)}}{${denominator}}${symbol}`;
}

/** √n written as coefficient·√radicand with a square-free radicand. */
export interface SimplifiedSurd {
  readonly coefficient: number;
  readonly radicand: number;
}

/** Split √n into k·√m with m square-free (m = 1 when n is a perfect square). */
export function simplifySurd(n: number): SimplifiedSurd {
  assertInteger('n', n);
  if (n < 0) throw new RangeError(`surd: radicand must be non-negative, got ${n}`);
  if (n === 0) return { coefficient: 0, radicand: 1 };
  let coefficient = 1;
  let radicand = n;
  for (let d = 2; d * d <= radicand; d++) {
    while (radicand % (d * d) === 0) {
      radicand /= d * d;
      coefficient *= d;
    }
  }
  return { coefficient, radicand };
}

/** Format √n exactly: `2\sqrt{3}` for 12, `\sqrt{61}` for 61, `5` for 25. */
export function surd(n: number): string {
  const { coefficient, radicand } = simplifySurd(n);
  if (radicand === 1) return `${coefficient}`;
  return coefficient === 1 ? `\\sqrt{${radicand}}` : `${coefficient}\\sqrt{${radicand}}`;
}

/**
 * Exact real roots of ax² + bx + c = 0 as LaTeX strings.
 *
 * - Δ < 0: `[]` (no real roots; the caller words that case)
 * - Δ = 0: the double root once, e.g. `['2']`
 * - Δ a perfect square: the two rational roots, `+√Δ` root first
 * - otherwise: one `\pm` form simplified by the common gcd, e.g.
 *   `['\frac{-5 \pm \sqrt{17}}{4}']` for 2x² + 5x + 1
 */
export function quadraticRoots(a: number, b: number, c: number): string[] {
  assertInteger('a', a);
  assertInteger('b', b);
  assertInteger('c', c);
  if (a === 0) throw new RangeError('quadraticRoots: a must be non-zero');
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return [];
  const { coefficient: k, radicand: m } = simplifySurd(discriminant);
  if (m === 1) {
    const plus = fraction(-b + k, 2 * a);
    const minus = fraction(-b - k, 2 * a);
    return plus === minus ? [plus] : [plus, minus];
  }
  // (-b ± k√m) / 2a, divided through by g = gcd(b, k, 2a), denominator positive
  const sign = a < 0 ? -1 : 1;
  const g = gcd(gcd(Math.abs(b), k), Math.abs(2 * a));
  const rational = (sign * -b) / g || 0;
  const surdCoefficient = k / g;
  const denominator = Math.abs(2 * a) / g;
  const radical = surdCoefficient === 1 ? `\\sqrt{${m}}` : `${surdCoefficient}\\sqrt{${m}}`;
  const numerator = rational === 0 ? `\\pm ${radical}` : `${rational} \\pm ${radical}`;
  return [denominator === 1 ? numerator : `\\frac{${numerator}}{${denominator}}`];
}
