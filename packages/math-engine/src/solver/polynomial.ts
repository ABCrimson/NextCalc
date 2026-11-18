/**
 * Structural polynomial extraction: the coefficients of an expression in one variable, read from
 * the tree rather than from sampled values.
 *
 * The tree is expanded node by node. A node is accepted when it is the variable, a numeric
 * constant, `+`, `-` (binary or unary), `*`, division by a non-zero variable-free subtree, or a
 * power whose exponent folds to a non-negative integer (at most {@link MAX_POLYNOMIAL_DEGREE});
 * any other node that contains the variable (a function of it, a division by it, a variable or
 * fractional exponent, `%`) makes the expression "not a polynomial". A variable-free subtree that
 * is not built from numeric constants and these operators (`pi`, `sqrt(2)`, `sin(1)`) is folded by
 * the evaluator into an inexact constant.
 *
 * Constants are exact rationals (bigint numerator and denominator): a safe integer is read as
 * the integer, any other number as the decimal its shortest round-trip text spells (`0.1` is
 * 1/10, `1e+32` is 10^32 rather than the double nearest to it). Every coefficient built only from exact constants is exact, and is rounded once, to the
 * nearest double, at the end. When an inexact constant takes part, the coefficient is a double
 * carrying a magnitude bound M (the same arithmetic on absolute values) whose rounding error is at
 * most a small multiple of ε·M; such a coefficient within 64·ε·M of zero counts as zero.
 */

import type { ExpressionNode } from '../parser/ast';
import { isConstantNode, isOperatorNode, isSymbolNode, isUnaryOperatorNode } from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { containsVariable } from '../symbolic/ast-walk';

/** An exact rational `num/den` with `den > 0` and `gcd(|num|, den) = 1`. */
export interface Rational {
  readonly num: bigint;
  readonly den: bigint;
}

/** Highest degree, and highest constant power, expanded exactly. */
export const MAX_POLYNOMIAL_DEGREE = 64;

/** Largest |exponent| of a constant power folded exactly; a larger one folds inexactly. */
const MAX_EXACT_EXPONENT = 1024n;

/**
 * A polynomial in one variable as extracted from an expression.
 * - `coefficients[i]` multiplies `variable^i`, rounded to the nearest double; the last entry is
 *   non-zero, and the zero polynomial has no entries;
 * - `exact` holds the exact rational coefficients (same length) when every constant in the tree is
 *   an exact rational, and is null when an inexact constant took part.
 */
export interface Polynomial {
  readonly coefficients: readonly number[];
  readonly exact: readonly Rational[] | null;
}

/** An inexact coefficient: its double value and the magnitude bound of its rounding error. */
interface Inexact {
  readonly value: number;
  readonly magnitude: number;
}

type Coefficient = Rational | Inexact;

function isRational(c: Coefficient): c is Rational {
  return 'num' in c;
}

function bigintGcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

/** `num/den` in lowest terms with the sign on the numerator; `den` must not be 0. */
export function rational(num: bigint, den: bigint): Rational {
  const sign = den < 0n ? -1n : 1n;
  const divisor = bigintGcd(num, den);
  return { num: (sign * num) / divisor, den: (sign * den) / divisor };
}

const ZERO: Rational = { num: 0n, den: 1n };

export function addRational(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function subtractRational(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function multiplyRational(a: Rational, b: Rational): Rational {
  return rational(a.num * b.num, a.den * b.den);
}

/** `a / b`; `b` must not be zero. */
export function divideRational(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den, a.den * b.num);
}

export function signOfRational(a: Rational): -1 | 0 | 1 {
  return a.num > 0n ? 1 : a.num < 0n ? -1 : 0;
}

/**
 * The double nearest to `a` (one rounding of a 64-bit quotient, so within one ulp), also when its
 * numerator or denominator is beyond the double range; ±Infinity or 0 when the value is.
 */
export function rationalToNumber(a: Rational): number {
  if (a.num === 0n) return 0;
  const sign = a.num < 0n ? -1 : 1;
  const magnitude = a.num < 0n ? -a.num : a.num;
  // Scale so that the integer quotient has at least 64 significant bits.
  const shift = a.den.toString(2).length - magnitude.toString(2).length + 64;
  const quotient =
    shift >= 0 ? (magnitude << BigInt(shift)) / a.den : magnitude / (a.den << BigInt(-shift));
  const half = Math.trunc(shift / 2);
  return sign * Number(quotient) * 2 ** -half * 2 ** -(shift - half);
}

/** The exact binary rational a finite double denotes; RangeError for a non-finite one. */
export function rationalFromDouble(value: number): Rational {
  if (!Number.isFinite(value)) throw new RangeError(`rationalFromDouble: ${value} is not finite`);
  let mantissa = value;
  let exponent = 0n;
  while (!Number.isInteger(mantissa)) {
    mantissa *= 2;
    exponent += 1n;
  }
  return rational(BigInt(mantissa), 1n << exponent);
}

/**
 * The rational a numeric constant stands for: a safe integer exactly, any other number as the
 * decimal of its shortest round-trip text (`0.1` → 1/10, `1.5e-7` → 15/10^8, `1e+32` → 10^32,
 * the value simplify folds `10^32` to). Null for a non-finite value.
 */
function rationalFromLiteral(value: number): Rational | null {
  if (!Number.isFinite(value)) return null;
  if (Number.isSafeInteger(value)) return { num: BigInt(value), den: 1n };
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(value));
  if (match === null) return rationalFromDouble(value);
  const [, sign = '', whole = '0', fraction = '', exponentText = '0'] = match;
  const digits = BigInt(`${sign}${whole}${fraction}`);
  const exponent = Number(exponentText) - fraction.length;
  return exponent >= 0
    ? { num: digits * 10n ** BigInt(exponent), den: 1n }
    : rational(digits, 10n ** BigInt(-exponent));
}

function toInexact(c: Coefficient): Inexact {
  if (!isRational(c)) return c;
  const value = rationalToNumber(c);
  return { value, magnitude: Math.abs(value) };
}

function addCoefficient(a: Coefficient, b: Coefficient): Coefficient {
  if (isRational(a) && isRational(b)) return addRational(a, b);
  const x = toInexact(a);
  const y = toInexact(b);
  return { value: x.value + y.value, magnitude: x.magnitude + y.magnitude };
}

function multiplyCoefficient(a: Coefficient, b: Coefficient): Coefficient {
  if (isRational(a) && isRational(b)) return multiplyRational(a, b);
  const x = toInexact(a);
  const y = toInexact(b);
  return { value: x.value * y.value, magnitude: x.magnitude * y.magnitude };
}

function negateCoefficient(a: Coefficient): Coefficient {
  return isRational(a) ? { num: -a.num, den: a.den } : { value: -a.value, magnitude: a.magnitude };
}

/** True when `a` is zero: exactly, or within the rounding bound 64·ε·M of an inexact value. */
function isZeroCoefficient(a: Coefficient): boolean {
  if (isRational(a)) return a.num === 0n;
  return Math.abs(a.value) <= 64 * Number.EPSILON * a.magnitude;
}

/** Ascending coefficients, possibly with trailing zeros. */
type Expansion = readonly Coefficient[];

function addExpansions(p: Expansion, q: Expansion): Expansion {
  const length = Math.max(p.length, q.length);
  return Array.from({ length }, (_, i) => addCoefficient(p[i] ?? ZERO, q[i] ?? ZERO));
}

function multiplyExpansions(p: Expansion, q: Expansion): Expansion | null {
  if (p.length === 0 || q.length === 0) return [];
  if (p.length + q.length - 2 > MAX_POLYNOMIAL_DEGREE) return null;
  const product: Coefficient[] = Array.from({ length: p.length + q.length - 1 }, () => ZERO);
  p.forEach((a, i) => {
    q.forEach((b, j) => {
      product[i + j] = addCoefficient(product[i + j] ?? ZERO, multiplyCoefficient(a, b));
    });
  });
  return product;
}

function trim(p: Expansion): Expansion {
  let end = p.length;
  while (end > 0 && isZeroCoefficient(p[end - 1] ?? ZERO)) end--;
  return p.slice(0, end);
}

/** The constant a variable-free expansion denotes (0 for the empty expansion). */
function constantOf(p: Expansion): Coefficient | null {
  const trimmed = trim(p);
  if (trimmed.length > 1) return null;
  return trimmed[0] ?? ZERO;
}

/** `base^exponent` for constants: exact for a rational base and an integer exponent in range. */
function powerOfConstant(base: Coefficient, exponent: Coefficient): Coefficient | null {
  if (
    isRational(base) &&
    isRational(exponent) &&
    exponent.den === 1n &&
    exponent.num <= MAX_EXACT_EXPONENT &&
    exponent.num >= -MAX_EXACT_EXPONENT
  ) {
    const e = exponent.num;
    if (e >= 0n) return rational(base.num ** e, base.den ** e);
    if (base.num === 0n) return null;
    return rational(base.den ** -e, base.num ** -e);
  }
  const value = toInexact(base).value ** toInexact(exponent).value;
  return Number.isFinite(value) ? { value, magnitude: Math.abs(value) } : null;
}

/** A variable-free subtree that is not exactly foldable, evaluated as an inexact constant. */
function evaluatedConstant(node: ExpressionNode): Expansion | null {
  try {
    const result = evaluate(node);
    if (!result.success) return null;
    const value = Number(result.value);
    return Number.isFinite(value) ? [{ value, magnitude: Math.abs(value) }] : null;
  } catch {
    return null;
  }
}

function expand(node: ExpressionNode, variable: string): Expansion | null {
  if (isConstantNode(node)) {
    const { value } = node;
    if (typeof value === 'bigint') return [{ num: value, den: 1n }];
    if (typeof value !== 'number') return null;
    const exact = rationalFromLiteral(value);
    return exact === null ? null : [exact];
  }
  if (isSymbolNode(node)) {
    return node.name === variable ? [ZERO, { num: 1n, den: 1n }] : evaluatedConstant(node);
  }
  if (isUnaryOperatorNode(node)) {
    const operand = expand(node.args[0], variable);
    if (operand === null) return null;
    return node.op === '-' ? operand.map(negateCoefficient) : operand;
  }
  if (!isOperatorNode(node)) {
    return containsVariable(node, variable) ? null : evaluatedConstant(node);
  }
  const [leftNode, rightNode] = node.args;
  const left = expand(leftNode, variable);
  const right = expand(rightNode, variable);
  if (left === null || right === null) {
    return containsVariable(node, variable) ? null : evaluatedConstant(node);
  }
  switch (node.op) {
    case '+':
      return addExpansions(left, right);
    case '-':
      return addExpansions(left, right.map(negateCoefficient));
    case '*':
      return multiplyExpansions(left, right);
    case '/': {
      const divisor = constantOf(right);
      if (divisor === null || isZeroCoefficient(divisor)) return null;
      const reciprocal = isRational(divisor)
        ? rational(divisor.den, divisor.num)
        : { value: 1 / divisor.value, magnitude: 1 / Math.abs(divisor.value) };
      return left.map((c) => multiplyCoefficient(c, reciprocal));
    }
    case '^': {
      const exponent = constantOf(right);
      if (exponent === null) return null;
      const base = constantOf(left);
      if (base !== null) {
        const power = powerOfConstant(base, exponent);
        return power === null ? null : [power];
      }
      // A base in the variable takes only an exact non-negative integer exponent.
      if (!isRational(exponent) || exponent.den !== 1n || exponent.num < 0n) return null;
      if (exponent.num * BigInt(trim(left).length - 1) > BigInt(MAX_POLYNOMIAL_DEGREE)) return null;
      let result: Expansion = [{ num: 1n, den: 1n }];
      for (let k = 0n; k < exponent.num; k++) {
        const next = multiplyExpansions(result, trim(left));
        if (next === null) return null;
        result = next;
      }
      return result;
    }
    case '%':
      return containsVariable(node, variable) ? null : evaluatedConstant(node);
  }
}

/**
 * The polynomial `expr` is in `variable`, or null when the tree is not a polynomial in it (see the
 * module comment), its degree exceeds {@link MAX_POLYNOMIAL_DEGREE}, or a coefficient is not a
 * finite double.
 */
export function extractPolynomial(expr: ExpressionNode, variable: string): Polynomial | null {
  const expansion = expand(expr, variable);
  return expansion === null ? null : toPolynomial(expansion);
}

/** The polynomial of an expansion, or null when a coefficient has no double. */
function toPolynomial(expansion: Expansion): Polynomial | null {
  const trimmed = trim(expansion);
  const coefficients = trimmed.map((c) => (isRational(c) ? rationalToNumber(c) : c.value));
  // A coefficient that overflows, or a non-zero leading one that underflows to 0, has no double.
  if (!coefficients.every(Number.isFinite) || coefficients.at(-1) === 0) return null;
  // An inexact coefficient trimmed as zero still took part: the zero it rounds to is not exact.
  const exact = expansion.every(isRational) ? trimmed.filter(isRational) : null;
  return { coefficients, exact };
}

/** A rational function as a quotient of two expansions. */
interface Fraction {
  readonly numerator: Expansion;
  readonly denominator: Expansion;
}

function sameExpansion(p: Expansion, q: Expansion): boolean {
  const a = trim(p);
  const b = trim(q);
  return (
    a.length === b.length &&
    a.every((x, i) => {
      const y = b[i] ?? ZERO;
      return isRational(x) && isRational(y) && x.num === y.num && x.den === y.den;
    })
  );
}

const ONE_EXPANSION: Expansion = [{ num: 1n, den: 1n }];

function expandFraction(node: ExpressionNode, variable: string): Fraction | null {
  if (!containsVariable(node, variable) || (!isOperatorNode(node) && !isUnaryOperatorNode(node))) {
    const polynomial = expand(node, variable);
    return polynomial === null ? null : { numerator: polynomial, denominator: ONE_EXPANSION };
  }
  if (isUnaryOperatorNode(node)) {
    const operand = expandFraction(node.args[0], variable);
    if (operand === null || node.op === '+') return operand;
    return { ...operand, numerator: operand.numerator.map(negateCoefficient) };
  }
  if (!isOperatorNode(node)) return null;
  const [leftNode, rightNode] = node.args;
  const left = expandFraction(leftNode, variable);
  const right = expandFraction(rightNode, variable);
  if (left === null || right === null) return null;
  switch (node.op) {
    case '+':
    case '-': {
      const rightNumerator =
        node.op === '-' ? right.numerator.map(negateCoefficient) : right.numerator;
      if (sameExpansion(left.denominator, right.denominator)) {
        return {
          numerator: addExpansions(left.numerator, rightNumerator),
          denominator: left.denominator,
        };
      }
      const a = multiplyExpansions(left.numerator, right.denominator);
      const b = multiplyExpansions(rightNumerator, left.denominator);
      const denominator = multiplyExpansions(left.denominator, right.denominator);
      if (a === null || b === null || denominator === null) return null;
      return { numerator: addExpansions(a, b), denominator };
    }
    case '*': {
      const numerator = multiplyExpansions(left.numerator, right.numerator);
      const denominator = multiplyExpansions(left.denominator, right.denominator);
      return numerator === null || denominator === null ? null : { numerator, denominator };
    }
    case '/': {
      if (trim(right.numerator).length === 0) return null;
      const numerator = multiplyExpansions(left.numerator, right.denominator);
      const denominator = multiplyExpansions(left.denominator, right.numerator);
      return numerator === null || denominator === null ? null : { numerator, denominator };
    }
    case '^': {
      const exponent = constantOf(right.numerator);
      if (exponent === null || !isRational(exponent) || exponent.den !== 1n) return null;
      if (!sameExpansion(right.denominator, ONE_EXPANSION)) return null;
      const count = exponent.num < 0n ? -exponent.num : exponent.num;
      let numerator: Expansion = ONE_EXPANSION;
      let denominator: Expansion = ONE_EXPANSION;
      for (let k = 0n; k < count; k++) {
        const nextNumerator = multiplyExpansions(numerator, left.numerator);
        const nextDenominator = multiplyExpansions(denominator, left.denominator);
        if (nextNumerator === null || nextDenominator === null) return null;
        numerator = nextNumerator;
        denominator = nextDenominator;
      }
      return exponent.num < 0n
        ? { numerator: denominator, denominator: numerator }
        : { numerator, denominator };
    }
    case '%':
      return null;
  }
}

/**
 * `expr` as a quotient N/D of polynomials in `variable`, combined from the tree: sums over a
 * common denominator (a denominator that is structurally the same on both sides is kept, not
 * squared), products, quotients and integer powers (a negative one inverts). The zeros of `expr`
 * are the zeros of N that are not zeros of D. Null when the tree is not a rational function in
 * the variable, a degree exceeds {@link MAX_POLYNOMIAL_DEGREE} or a coefficient has no double.
 */
export function extractRationalFunction(
  expr: ExpressionNode,
  variable: string,
): { readonly numerator: Polynomial; readonly denominator: Polynomial } | null {
  const fraction = expandFraction(expr, variable);
  if (fraction === null) return null;
  const numerator = toPolynomial(fraction.numerator);
  const denominator = toPolynomial(fraction.denominator);
  if (numerator === null || denominator === null || denominator.coefficients.length === 0) {
    return null;
  }
  return { numerator, denominator };
}
