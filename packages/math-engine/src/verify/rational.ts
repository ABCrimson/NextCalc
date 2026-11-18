/**
 * Exact BigInt rationals (spec 3.8). Written from the definitions; no producer code.
 */
import type { ExpressionNode } from '../parser/ast';
import { isConstantNode, isOperatorNode, isSymbolNode, isUnaryOperatorNode } from '../parser/ast';

export interface Rational {
  readonly n: bigint;
  readonly d: bigint;
}

function absBig(a: bigint): bigint {
  return a < 0n ? -a : a;
}

/** Non-negative gcd; gcdBig(0, 0) is 0. */
export function gcdBig(a: bigint, b: bigint): bigint {
  let x = absBig(a);
  let y = absBig(b);
  while (y !== 0n) {
    const r = x % y;
    x = y;
    y = r;
  }
  return x;
}

/** Bits of abs(x); 0 for 0. */
export function bitLength(x: bigint): number {
  const v = absBig(x);
  return v === 0n ? 0 : v.toString(2).length;
}

export function rat(n: bigint, d = 1n): Rational {
  if (d === 0n) throw new RangeError('rat: zero denominator');
  const sign = d < 0n ? -1n : 1n;
  const g = gcdBig(n, d);
  return { n: (sign * n) / g, d: (sign * d) / g };
}

export function add(a: Rational, b: Rational): Rational {
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function sub(a: Rational, b: Rational): Rational {
  return rat(a.n * b.d - b.n * a.d, a.d * b.d);
}

export function mul(a: Rational, b: Rational): Rational {
  return rat(a.n * b.n, a.d * b.d);
}

export function div(a: Rational, b: Rational): Rational | null {
  if (b.n === 0n) return null;
  return rat(a.n * b.d, a.d * b.n);
}

export function powInt(a: Rational, e: number): Rational | null {
  if (!Number.isInteger(e) || Math.abs(e) > 64) return null;
  if (e < 0) {
    if (a.n === 0n) return null;
    const k = BigInt(-e);
    return rat(a.d ** k, a.n ** k);
  }
  const k = BigInt(e);
  return rat(a.n ** k, a.d ** k);
}

export function cmp(a: Rational, b: Rational): -1 | 0 | 1 {
  const s = a.n * b.d - b.n * a.d;
  return s < 0n ? -1 : s > 0n ? 1 : 0;
}

/** Multiply by 2^k without overflowing the intermediate power. */
function scalePow2(x: number, k: number): number {
  let v = x;
  let e = k;
  while (e > 1000) {
    v *= 2 ** 1000;
    e -= 1000;
  }
  while (e < -1000) {
    v *= 2 ** -1000;
    e += 1000;
  }
  return v * 2 ** e;
}

/** Within 1 ulp: the integer quotient carries at least 66 bits and is rounded to a float once (twice when the result is subnormal). */
export function toNumber(a: Rational): number {
  if (a.n === 0n) return 0;
  const num = absBig(a.n);
  const shift = 66 - (bitLength(num) - bitLength(a.d));
  const q = shift >= 0 ? (num << BigInt(shift)) / a.d : num / (a.d << BigInt(-shift));
  const value = scalePow2(Number(q), -shift);
  return a.n < 0n ? -value : value;
}

const DECIMAL = /^(-?)([0-9]+)(?:[.]([0-9]+))?(?:e([-+]?[0-9]+))?$/;

/** The exact value of x's shortest round-trip decimal (String(x)): 0.1 is 1/10. null if not finite. */
export function rationalFromNumber(x: number): Rational | null {
  if (!Number.isFinite(x)) return null;
  const m = DECIMAL.exec(String(x));
  if (m === null) return null;
  const sign = m[1] === '-' ? -1n : 1n;
  const intPart = m[2] ?? '0';
  const fracPart = m[3] ?? '';
  const exponent = Number(m[4] ?? '0');
  const digits = sign * BigInt(intPart + fracPart);
  const scale = fracPart.length - exponent;
  return scale >= 0 ? rat(digits, 10n ** BigInt(scale)) : rat(digits * 10n ** BigInt(-scale));
}

/** The exact binary value of the float x. null if not finite. */
export function exactRational(x: number): Rational | null {
  if (!Number.isFinite(x)) return null;
  if (x === 0) return rat(0n);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const sign = bits >> 63n === 1n ? -1n : 1n;
  const biased = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & 0xfffffffffffffn;
  const mantissa = biased === 0 ? fraction : fraction | 0x10000000000000n;
  const e = (biased === 0 ? 1 : biased) - 1075; // x = mantissa * 2^e
  return e >= 0 ? rat(sign * (mantissa << BigInt(e))) : rat(sign * mantissa, 1n << BigInt(-e));
}

function ownRational(vars: Readonly<Record<string, Rational>>, name: string): Rational | null {
  return Object.hasOwn(vars, name) ? (vars[name] ?? null) : null;
}

/** Largest numerator or denominator evalRational builds, in bits; beyond it the fold is null.
 *  Euclid's gcd is quadratic: 16k-bit products cost about 17 ms on V8. */
const EVAL_MAX_BITS = 8192;
const tooBig = (r: Rational): boolean =>
  bitLength(r.n) > EVAL_MAX_BITS || bitLength(r.d) > EVAL_MAX_BITS;

/**
 * Rational arithmetic only: numbers, + - * /, unary minus and plus, integer powers with abs(e) <= 64,
 * and results built by an operator of at most 8192 bits (a larger numerator or denominator gives
 * null; a variable's value is returned as given).
 */
export function evalRational(
  ast: ExpressionNode,
  vars: Readonly<Record<string, Rational>>,
): Rational | null {
  // The parser flattens parentheses, so there is no parenthesis node to unwrap.
  if (isConstantNode(ast)) {
    const v = ast.value;
    if (typeof v === 'bigint') return rat(v);
    if (typeof v === 'number') return rationalFromNumber(v);
    return v.trim() === '' ? null : rationalFromNumber(Number(v));
  }
  if (isSymbolNode(ast)) return ownRational(vars, ast.name);
  if (isUnaryOperatorNode(ast)) {
    const inner = evalRational(ast.args[0], vars);
    if (inner === null) return null;
    return ast.op === '-' ? rat(-inner.n, inner.d) : inner;
  }
  if (isOperatorNode(ast)) {
    const left = evalRational(ast.args[0], vars);
    if (left === null) return null;
    const right = evalRational(ast.args[1], vars);
    if (right === null) return null;
    let result: Rational | null = null;
    switch (ast.op) {
      case '+':
        result = add(left, right);
        break;
      case '-':
        result = sub(left, right);
        break;
      case '*':
        result = mul(left, right);
        break;
      case '/':
        result = div(left, right);
        break;
      case '^': {
        if (right.d !== 1n || absBig(right.n) > 64n) return null;
        const e = Number(right.n);
        // x < 2^b implies x^e < 2^(e*b): the size is decided before any power is built.
        if (Math.abs(e) * Math.max(bitLength(left.n), bitLength(left.d)) > EVAL_MAX_BITS)
          return null;
        result = powInt(left, e);
        break;
      }
      case '%':
        return null;
    }
    return result !== null && tooBig(result) ? null : result;
  }
  return null;
}
