/**
 * Independent float64 interpreter over ExpressionNode (spec 3.8): real values, forward-mode dual
 * numbers, outward-rounded intervals and the non-finite cause of a point value. Written from the mathematical definitions, not
 * ported from parser/evaluator.ts, symbolic/* or cas/* (import fence, P2).
 */
import type { ExpressionNode } from '../parser/ast';
import {
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import { cmp, exactRational, mul as mulRat, type Rational, rat } from './rational';
import type { AngleUnit } from './types';

export interface Interval {
  readonly lo: number;
  readonly hi: number;
}

export interface InterpContext {
  /**
   * A number is a point. An Interval is read only by evalInterval; evalReal and evalDual give NaN for it.
   * Looked up by own property only. evalReal and evalDual never turn a non-finite intermediate into
   * a finite result.
   */
  readonly vars: Readonly<Record<string, number | Interval>>;
  readonly angleUnit: AngleUnit;
}

export interface Dual {
  readonly v: number;
  readonly d: number;
}

/** `log(x)` means ln, mirroring the engine today. */
export const LOG_SEMANTICS = 'natural' as const;

const PHI = (1 + Math.sqrt(5)) / 2;

export const INTERP_CONSTANTS: ReadonlyMap<string, number> = new Map([
  ['pi', Math.PI],
  ['π', Math.PI],
  ['e', Math.E],
  ['tau', 2 * Math.PI],
  ['τ', 2 * Math.PI],
  ['phi', PHI],
  ['φ', PHI],
]);

const ANGLE_IN: ReadonlySet<string> = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot']);
const ANGLE_OUT: ReadonlySet<string> = new Set(['asin', 'acos', 'atan', 'asec', 'acsc', 'acot']);

function lookup(ctx: InterpContext, name: string): number | Interval | undefined {
  return Object.hasOwn(ctx.vars, name) ? ctx.vars[name] : undefined;
}

/** True when the AST calls any function in `names`. */
export function containsFunction(ast: ExpressionNode, names: ReadonlySet<string>): boolean {
  if (isFunctionNode(ast) && names.has(ast.fn)) return true;
  return (ast.args ?? []).some((child) => containsFunction(child, names));
}

/** Floored modulo: the sign follows the divisor. NaN for a zero divisor. */
function flooredMod(a: number, b: number): number {
  if (b === 0) return Number.NaN;
  const r = a % b;
  return r !== 0 && r < 0 !== b < 0 ? r + b : r;
}

/** 2^1024: `Number()` of any bigint at or above it is Infinity. */
const BEYOND_DOUBLE = 2n ** 1024n;

/**
 * n! for integers 0..170, from the exact BigInt product; `Number()` of a bigint rounds to nearest,
 * so the result is within half an ulp of the true value (Task 6 widens it by two ulp).
 */
function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) return Number.NaN;
  let p = 1n;
  for (let k = 2n; k <= BigInt(n); k++) p *= k;
  return Number(p);
}

/**
 * nPr = n!/(n−r)! and nCr = n!/(r!(n−r)!) for integers 0 ≤ r ≤ n (the domain the engine accepts),
 * from exact BigInt products rounded once; Infinity when the value is past the double range.
 * After j factors, num/den is P(n, j) or C(n, j), both non-decreasing in j up to the k used here,
 * so the first value past the double range proves the final one is too.
 */
function choose(fn: 'nCr' | 'nPr', n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || r > n) return Number.NaN;
  const k = fn === 'nCr' ? Math.min(r, n - r) : r;
  const bigN = BigInt(n);
  let num = 1n;
  let den = 1n;
  for (let j = 0n; j < BigInt(k); j++) {
    num *= bigN - j;
    if (fn === 'nCr') den *= j + 1n;
    if (num / den >= BEYOND_DOUBLE) return Number.POSITIVE_INFINITY;
  }
  return Number(num / den);
}

/**
 * erf by the everywhere-convergent series of Abramowitz and Stegun 7.1.6:
 * erf(x) = (2/sqrt(pi)) * exp(-x^2) * sum over n >= 0 of 2^n x^(2n+1) / (1*3*...*(2n+1)).
 * All terms are positive, so there is no cancellation; erf(x) rounds to +-1 for abs(x) >= 6.
 */
function erf(x: number): number {
  if (Number.isNaN(x)) return Number.NaN;
  const ax = Math.abs(x);
  if (ax >= 6) return Math.sign(x);
  const twoX2 = 2 * ax * ax;
  let term = ax;
  let sum = ax;
  for (let n = 1; n < 400; n++) {
    term *= twoX2 / (2 * n + 1);
    sum += term;
    if (term <= sum * 1e-17) break;
  }
  // The rounding of the sum can carry the value a few ulp past 1 (up to 1 + 1e-15 near abs(x) = 6);
  // erf(x) < 1 for every finite x, so clamp.
  const value = Math.min(1, (2 / Math.sqrt(Math.PI)) * Math.exp(-ax * ax) * sum);
  return x < 0 ? -value : value;
}

function constantValue(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') return value.trim() === '' ? Number.NaN : Number(value);
  return Number.NaN;
}

const QUAD_SIN = [0, 1, 0, -1] as const;
const QUAD_COS = [1, 0, -1, 0] as const;

/**
 * sin and cos of an angle in degrees, reduced by quadrant. `a % 360` is exact on doubles, `q` is
 * the nearest multiple of 90, and the leftover angle `e = r - 90q` (|e| <= 45) is exact (e = r
 * when q is 0, Sterbenz's lemma otherwise), so nothing is rounded before the one radian
 * conversion of `e`; a tiny angle of either sign keeps its relative precision, and a pole such
 * as tan(90) is a true zero cosine. Non-finite angles give NaN.
 */
function degSinCos(a: number): { readonly s: number; readonly c: number } {
  const r = a % 360;
  const q = Math.round(r / 90);
  const e = r - 90 * q;
  const quadrant = ((q % 4) + 4) % 4;
  if (e === 0) {
    return { s: QUAD_SIN[quadrant] ?? Number.NaN, c: QUAD_COS[quadrant] ?? Number.NaN };
  }
  const t = (e * Math.PI) / 180;
  const se = Math.sin(t);
  const ce = Math.cos(t);
  switch (quadrant) {
    case 0:
      return { s: se, c: ce };
    case 1:
      return { s: ce, c: -se };
    case 2:
      return { s: -se, c: -ce };
    case 3:
      return { s: -ce, c: se };
    default:
      return { s: Number.NaN, c: Number.NaN };
  }
}

/** The six angle-input functions from sin and cos of the reduced angle; NaN at a pole. */
function trigFromSinCos(fn: string, s: number, c: number): number {
  switch (fn) {
    case 'sin':
      return s;
    case 'cos':
      return c;
    case 'tan':
      return c === 0 ? Number.NaN : s / c;
    case 'sec':
      return c === 0 ? Number.NaN : 1 / c;
    case 'csc':
      return s === 0 ? Number.NaN : 1 / s;
    case 'cot':
      return s === 0 ? Number.NaN : c / s;
    default:
      return Number.NaN;
  }
}

function applyReal(fn: string, args: readonly number[], unit: AngleUnit): number {
  const a = args[0];
  if (a === undefined) return Number.NaN;
  if (unit === 'deg' && ANGLE_IN.has(fn)) {
    const { s, c } = degSinCos(a);
    return trigFromSinCos(fn, s, c);
  }
  const out = unit === 'deg' && ANGLE_OUT.has(fn) ? 180 / Math.PI : 1;
  const t = a;
  switch (fn) {
    case 'sin':
      return Math.sin(t);
    case 'cos':
      return Math.cos(t);
    case 'tan':
      return Math.tan(t);
    case 'sec':
      return 1 / Math.cos(t);
    case 'csc':
      return 1 / Math.sin(t);
    case 'cot':
      return 1 / Math.tan(t);
    case 'asin':
      return Math.asin(a) * out;
    case 'acos':
      return Math.acos(a) * out;
    case 'atan':
      return Math.atan(a) * out;
    case 'asec':
      return Math.acos(1 / a) * out;
    case 'acsc':
      return Math.asin(1 / a) * out;
    case 'acot':
      return (Math.PI / 2 - Math.atan(a)) * out;
    case 'sinh':
      return Math.sinh(a);
    case 'cosh':
      return Math.cosh(a);
    case 'tanh':
      return Math.tanh(a);
    case 'sqrt':
      return Math.sqrt(a);
    case 'cbrt':
      return Math.cbrt(a);
    case 'exp':
      return Math.exp(a);
    case 'log': {
      const base = args[1];
      return base === undefined ? Math.log(a) : Math.log(a) / Math.log(base);
    }
    case 'ln':
      return Math.log(a);
    case 'log10':
      return Math.log10(a);
    case 'log2':
      return Math.log2(a);
    case 'abs':
      return Math.abs(a);
    case 'ceil':
      return Math.ceil(a);
    case 'floor':
      return Math.floor(a);
    case 'round':
      return Math.round(a);
    case 'factorial':
      return factorial(a);
    case 'nCr':
    case 'nPr': {
      const r = args[1];
      return r === undefined ? Number.NaN : choose(fn, a, r);
    }
    case 'erf':
      return erf(a);
    default:
      return Number.NaN; // Si, Ci, li and unknown names
  }
}

function binaryReal(op: string, a: number, b: number): number {
  switch (op) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return a / b;
    case '^':
      return a ** b;
    case '%':
      return flooredMod(a, b);
    default:
      return Number.NaN;
  }
}

/**
 * NaN on any domain error, unknown symbol or unknown function; never throws. A non-finite operand
 * or argument never yields a finite result (1/(1+1/x) at 0 is NaN, not 0, because the pole at 1/x
 * must not be absorbed by the outer operation); a non-finite result (NaN or +-Infinity) propagates.
 */
export function evalReal(ast: ExpressionNode, ctx: InterpContext): number {
  const node = ast;
  if (isConstantNode(node)) return constantValue(node.value);
  if (isSymbolNode(node)) {
    const bound = lookup(ctx, node.name);
    if (typeof bound === 'number') return bound;
    if (bound !== undefined) return Number.NaN;
    return INTERP_CONSTANTS.get(node.name) ?? Number.NaN;
  }
  if (isUnaryOperatorNode(node)) {
    const v = evalReal(node.args[0], ctx);
    return node.op === '-' ? -v : v;
  }
  if (isOperatorNode(node)) {
    const a = evalReal(node.args[0], ctx);
    const b = evalReal(node.args[1], ctx);
    const value = binaryReal(node.op, a, b);
    return Number.isFinite(value) && !(Number.isFinite(a) && Number.isFinite(b))
      ? Number.NaN
      : value;
  }
  if (isFunctionNode(node)) {
    const args = node.args.map((arg) => evalReal(arg, ctx));
    const value = applyReal(node.fn, args, ctx.angleUnit);
    return Number.isFinite(value) && !args.every((v) => Number.isFinite(v)) ? Number.NaN : value;
  }
  return Number.NaN;
}

function powDual(u: Dual, w: Dual): Dual {
  const v = u.v ** w.v;
  if (w.d === 0) {
    if (Number.isInteger(w.v)) return { v, d: w.v === 0 ? 0 : w.v * u.v ** (w.v - 1) * u.d };
    return { v, d: u.v > 0 ? w.v * u.v ** (w.v - 1) * u.d : Number.NaN };
  }
  return { v, d: u.v > 0 ? v * (w.d * Math.log(u.v) + (w.v * u.d) / u.v) : Number.NaN };
}

const NAN_DUAL: Dual = { v: Number.NaN, d: Number.NaN };

/** An angle-input function in degrees: exact reduction, NaN value and derivative at a pole. */
function degTrigDual(fn: string, a: Dual): Dual {
  const { s, c } = degSinCos(a.v);
  const v = trigFromSinCos(fn, s, c);
  if (Number.isNaN(v)) return NAN_DUAL;
  // Radian derivative at the reduced angle, then the chain factor pi/180 of the degree conversion.
  let factor: number;
  switch (fn) {
    case 'sin':
      factor = c;
      break;
    case 'cos':
      factor = -s;
      break;
    case 'tan':
      factor = 1 / (c * c);
      break;
    case 'sec':
      factor = s / (c * c);
      break;
    case 'csc':
      factor = -c / (s * s);
      break;
    case 'cot':
      factor = -1 / (s * s);
      break;
    default:
      return NAN_DUAL;
  }
  return { v, d: factor * ((a.d * Math.PI) / 180) };
}

function applyDual(fn: string, args: readonly Dual[], unit: AngleUnit): Dual {
  const a = args[0];
  if (a === undefined) return NAN_DUAL;
  if (unit === 'deg' && ANGLE_IN.has(fn)) return degTrigDual(fn, a);
  const out = unit === 'deg' && ANGLE_OUT.has(fn) ? 180 / Math.PI : 1;
  const t = a.v;
  switch (fn) {
    case 'sin':
      return { v: Math.sin(t), d: Math.cos(t) * a.d };
    case 'cos':
      return { v: Math.cos(t), d: -Math.sin(t) * a.d };
    case 'tan': {
      const v = Math.tan(t);
      return { v, d: (1 + v * v) * a.d };
    }
    case 'sec': {
      const c = Math.cos(t);
      return { v: 1 / c, d: (Math.sin(t) / (c * c)) * a.d };
    }
    case 'csc': {
      const s = Math.sin(t);
      return { v: 1 / s, d: (-Math.cos(t) / (s * s)) * a.d };
    }
    case 'cot': {
      const s = Math.sin(t);
      return { v: 1 / Math.tan(t), d: (-1 / (s * s)) * a.d };
    }
    case 'asin':
      return { v: Math.asin(a.v) * out, d: (out * a.d) / Math.sqrt(1 - a.v * a.v) };
    case 'acos':
      return { v: Math.acos(a.v) * out, d: (-out * a.d) / Math.sqrt(1 - a.v * a.v) };
    case 'atan':
      return { v: Math.atan(a.v) * out, d: (out * a.d) / (1 + a.v * a.v) };
    case 'asec':
      return {
        v: Math.acos(1 / a.v) * out,
        d: (out * a.d) / (Math.abs(a.v) * Math.sqrt(a.v * a.v - 1)),
      };
    case 'acsc':
      return {
        v: Math.asin(1 / a.v) * out,
        d: (-out * a.d) / (Math.abs(a.v) * Math.sqrt(a.v * a.v - 1)),
      };
    case 'acot':
      return { v: (Math.PI / 2 - Math.atan(a.v)) * out, d: (-out * a.d) / (1 + a.v * a.v) };
    case 'sinh':
      return { v: Math.sinh(a.v), d: Math.cosh(a.v) * a.d };
    case 'cosh':
      return { v: Math.cosh(a.v), d: Math.sinh(a.v) * a.d };
    case 'tanh': {
      const v = Math.tanh(a.v);
      return { v, d: (1 - v * v) * a.d };
    }
    case 'sqrt': {
      const v = Math.sqrt(a.v);
      return { v, d: a.d / (2 * v) };
    }
    case 'cbrt': {
      const v = Math.cbrt(a.v);
      return { v, d: a.d / (3 * v * v) };
    }
    case 'exp': {
      const v = Math.exp(a.v);
      return { v, d: v * a.d };
    }
    case 'log':
    case 'ln': {
      const lnA: Dual = { v: Math.log(a.v), d: a.d / a.v };
      const base = fn === 'log' ? args[1] : undefined;
      if (base === undefined) return lnA;
      const lnB: Dual = { v: Math.log(base.v), d: base.d / base.v };
      return { v: lnA.v / lnB.v, d: (lnA.d * lnB.v - lnA.v * lnB.d) / (lnB.v * lnB.v) };
    }
    case 'log10':
      return { v: Math.log10(a.v), d: a.d / (a.v * Math.LN10) };
    case 'log2':
      return { v: Math.log2(a.v), d: a.d / (a.v * Math.LN2) };
    case 'abs':
      // abs has a corner at 0: no derivative there (ruling 13).
      return { v: Math.abs(a.v), d: a.v === 0 ? Number.NaN : Math.sign(a.v) * a.d };
    case 'ceil':
      // Piecewise constant: a jump at every integer, so no derivative there (ruling 13).
      return { v: Math.ceil(a.v), d: Number.isInteger(a.v) ? Number.NaN : 0 };
    case 'floor':
      return { v: Math.floor(a.v), d: Number.isInteger(a.v) ? Number.NaN : 0 };
    case 'round':
      // Math.round jumps at every k + 0.5.
      return { v: Math.round(a.v), d: Math.abs(a.v % 1) === 0.5 ? Number.NaN : 0 };
    case 'factorial':
      return { v: factorial(a.v), d: a.d === 0 ? 0 : Number.NaN };
    case 'nCr':
    case 'nPr': {
      const r = args[1];
      if (r === undefined) return NAN_DUAL;
      // Defined only at integers: constant in x when both arguments are, otherwise no derivative.
      return { v: choose(fn, a.v, r.v), d: a.d === 0 && r.d === 0 ? 0 : Number.NaN };
    }
    case 'erf':
      return { v: erf(a.v), d: (2 / Math.sqrt(Math.PI)) * Math.exp(-a.v * a.v) * a.d };
    default:
      return NAN_DUAL;
  }
}

/** Forward-mode automatic differentiation with respect to `wrt`. */
export function evalDual(ast: ExpressionNode, ctx: InterpContext, wrt: string): Dual {
  const node = ast;
  if (isConstantNode(node)) return { v: constantValue(node.value), d: 0 };
  if (isSymbolNode(node)) {
    const bound = lookup(ctx, node.name);
    if (typeof bound === 'number') return { v: bound, d: node.name === wrt ? 1 : 0 };
    if (bound !== undefined) return NAN_DUAL;
    const c = INTERP_CONSTANTS.get(node.name);
    return c === undefined ? NAN_DUAL : { v: c, d: 0 };
  }
  if (isUnaryOperatorNode(node)) {
    const a = evalDual(node.args[0], ctx, wrt);
    return node.op === '-' ? { v: -a.v, d: -a.d } : a;
  }
  if (isOperatorNode(node)) {
    const a = evalDual(node.args[0], ctx, wrt);
    const b = evalDual(node.args[1], ctx, wrt);
    return finiteFromFinite(binaryDual(node.op, a, b), [a, b]);
  }
  if (isFunctionNode(node)) {
    const args = node.args.map((arg) => evalDual(arg, ctx, wrt));
    return finiteFromFinite(applyDual(node.fn, args, ctx.angleUnit), args);
  }
  return NAN_DUAL;
}

function binaryDual(op: string, a: Dual, b: Dual): Dual {
  switch (op) {
    case '+':
      return { v: a.v + b.v, d: a.d + b.d };
    case '-':
      return { v: a.v - b.v, d: a.d - b.d };
    case '*':
      return { v: a.v * b.v, d: a.d * b.v + a.v * b.d };
    case '/':
      return { v: a.v / b.v, d: (a.d * b.v - a.v * b.d) / (b.v * b.v) };
    case '^':
      return powDual(a, b);
    case '%':
      return { v: flooredMod(a.v, b.v), d: a.d - Math.floor(a.v / b.v) * b.d };
    default:
      return NAN_DUAL;
  }
}

/** The evalReal rule on the value part: a finite value from a non-finite operand is NaN. */
function finiteFromFinite(result: Dual, operands: readonly Dual[]): Dual {
  return Number.isFinite(result.v) && !operands.every((o) => Number.isFinite(o.v))
    ? NAN_DUAL
    : result;
}

/** Compile once, evaluate many times (scans of 2001 to 4001 points). */
export function compileReal(
  ast: ExpressionNode,
  variable: string,
  ctx: Omit<InterpContext, 'vars'>,
  extra: Readonly<Record<string, number>> = {},
): (x: number) => number {
  const vars: Record<string, number> = { ...extra };
  const context: InterpContext = { vars, angleUnit: ctx.angleUnit };
  return (x: number) => {
    vars[variable] = x;
    return evalReal(ast, context);
  };
}

const BITS = new DataView(new ArrayBuffer(8));

export function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Number.POSITIVE_INFINITY) return x;
  if (x === 0) return Number.MIN_VALUE;
  BITS.setFloat64(0, x);
  const bits = BITS.getBigUint64(0);
  BITS.setBigUint64(0, x > 0 ? bits + 1n : bits - 1n);
  return BITS.getFloat64(0);
}

export function nextDown(x: number): number {
  return -nextUp(-x);
}

const down2 = (x: number): number => nextDown(nextDown(x));
const up2 = (x: number): number => nextUp(nextUp(x));
const EMPTY: Interval = { lo: Number.NaN, hi: Number.NaN };
const WHOLE: Interval = { lo: Number.NEGATIVE_INFINITY, hi: Number.POSITIVE_INFINITY };
const isEmpty = (i: Interval): boolean => Number.isNaN(i.lo) || Number.isNaN(i.hi);
const point = (x: number): Interval => (Number.isNaN(x) ? EMPTY : { lo: x, hi: x });

export function excludesZero(i: Interval): boolean {
  return i.lo > 0 || i.hi < 0;
}

/** 0 * (+-Infinity) is 0 in interval products. */
const times = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : a * b);

function addI(a: Interval, b: Interval): Interval {
  if (isEmpty(a) || isEmpty(b)) return EMPTY;
  const lo = a.lo + b.lo;
  const hi = a.hi + b.hi;
  return {
    lo: Number.isNaN(lo) ? Number.NEGATIVE_INFINITY : nextDown(lo),
    hi: Number.isNaN(hi) ? Number.POSITIVE_INFINITY : nextUp(hi),
  };
}

function negI(a: Interval): Interval {
  return { lo: -a.hi, hi: -a.lo };
}

function mulI(a: Interval, b: Interval): Interval {
  if (isEmpty(a) || isEmpty(b)) return EMPTY;
  const p = [times(a.lo, b.lo), times(a.lo, b.hi), times(a.hi, b.lo), times(a.hi, b.hi)];
  return { lo: nextDown(Math.min(...p)), hi: nextUp(Math.max(...p)) };
}

function recipI(b: Interval): Interval {
  if (isEmpty(b)) return EMPTY;
  if (b.lo > 0 || b.hi < 0) return { lo: nextDown(1 / b.hi), hi: nextUp(1 / b.lo) };
  if (b.lo === 0 && b.hi === 0) return WHOLE;
  if (b.lo === 0) return { lo: nextDown(1 / b.hi), hi: Number.POSITIVE_INFINITY };
  if (b.hi === 0) return { lo: Number.NEGATIVE_INFINITY, hi: nextUp(1 / b.lo) };
  return WHOLE;
}

function divI(a: Interval, b: Interval): Interval {
  if (isEmpty(a) || isEmpty(b)) return EMPTY;
  if (b.lo <= 0 && b.hi >= 0 && !(b.lo === 0 || b.hi === 0)) return WHOLE;
  if (b.lo === 0 && b.hi === 0) return WHOLE;
  return mulI(a, recipI(b));
}

/** Integers k with (k + offset)*pi possibly in [lo, hi]; exact, from Math.PI < pi < nextUp(Math.PI). */
export function piMultiplesIn(
  lo: number,
  hi: number,
  offset: 0 | 0.5,
): { readonly ks: readonly number[]; readonly unbounded: boolean } {
  // Past 2^50, lo / Math.PI is no longer within a fraction of 1 of lo/pi, and k++ stops counting
  // past 2^53; a width of 8 or more holds multiples of both parities for either offset, so the scan
  // would decide nothing: report such enclosures as unbounded (sin, cos give [-1, 1]; tan, sec,
  // csc, cot give [-inf, inf]).
  if (
    !Number.isFinite(lo) ||
    !Number.isFinite(hi) ||
    Math.abs(lo) > 2 ** 50 ||
    Math.abs(hi) > 2 ** 50 ||
    hi - lo >= 8
  ) {
    return { ks: [], unbounded: true };
  }
  const loR = exactRational(lo);
  const hiR = exactRational(hi);
  const p0 = exactRational(Math.PI);
  const p1 = exactRational(nextUp(Math.PI));
  if (loR === null || hiR === null || p0 === null || p1 === null)
    return { ks: [], unbounded: true };
  const ks: number[] = [];
  const first = Math.floor(lo / Math.PI - offset) - 1;
  const last = Math.ceil(hi / Math.PI - offset) + 1;
  for (let k = first; k <= last; k++) {
    const m: Rational = rat(BigInt(2 * k + 2 * offset), 2n);
    if (m.n === 0n) {
      if (lo <= 0 && 0 <= hi) ks.push(k);
      continue;
    }
    const x0 = mulRat(m, p0);
    const x1 = mulRat(m, p1);
    const a = cmp(x0, x1) < 0 ? x0 : x1;
    const b = cmp(x0, x1) < 0 ? x1 : x0;
    if (cmp(b, loR) <= 0 || cmp(a, hiR) >= 0) continue;
    ks.push(k);
  }
  return { ks, unbounded: false };
}

const ONE: Interval = { lo: 1, hi: 1 };
const UNIT: Interval = { lo: -1, hi: 1 };
const PI_I: Interval = { lo: Math.PI, hi: nextUp(Math.PI) };
const TAU_I: Interval = { lo: 2 * Math.PI, hi: nextUp(2 * Math.PI) };
const PHI_I: Interval = { lo: nextDown(PHI), hi: nextUp(PHI) };
/** Math.PI / 2 is exact (a halving) and lies below pi/2. */
const HALF_PI_I: Interval = { lo: Math.PI / 2, hi: nextUp(Math.PI / 2) };
const DEG_IN: Interval = { lo: down2(Math.PI / 180), hi: up2(Math.PI / 180) };
const DEG_OUT: Interval = { lo: down2(180 / Math.PI), hi: up2(180 / Math.PI) };

/** Enclosures of the named constants (rule 2); the names are those of INTERP_CONSTANTS. */
const CONSTANT_ENCLOSURES: ReadonlyMap<string, Interval> = new Map([
  ['pi', PI_I],
  ['π', PI_I],
  ['e', { lo: Math.E, hi: nextUp(Math.E) }],
  ['tau', TAU_I],
  ['τ', TAU_I],
  ['phi', PHI_I],
  ['φ', PHI_I],
]);

const containsZero = (i: Interval): boolean => i.lo <= 0 && 0 <= i.hi;
const isPoint = (i: Interval): boolean => i.lo === i.hi;

function subI(a: Interval, b: Interval): Interval {
  return addI(a, negI(b));
}

/** a^n for an integer n >= 1 (rule 4). */
function intPowI(a: Interval, n: number): Interval {
  const lo = a.lo ** n;
  const hi = a.hi ** n;
  if (n % 2 === 1) return { lo: down2(lo), hi: up2(hi) };
  if (a.lo >= 0) return { lo: Math.max(0, down2(lo)), hi: up2(hi) };
  if (a.hi <= 0) return { lo: Math.max(0, down2(hi)), hi: up2(lo) };
  return { lo: 0, hi: up2(Math.max(lo, hi)) };
}

/** Rule 4. */
function powI(a: Interval, e: Interval): Interval {
  if (isEmpty(a) || isEmpty(e)) return EMPTY;
  if (isPoint(e) && Number.isInteger(e.lo)) {
    const n = e.lo;
    if (n === 0) return ONE;
    return n > 0 ? intPowI(a, n) : divI(ONE, intPowI(a, -n));
  }
  if (a.hi < 0) return Math.ceil(e.lo) > e.hi ? EMPTY : WHOLE;
  if (a.lo < 0) return WHOLE;
  const corners = [a.lo ** e.lo, a.lo ** e.hi, a.hi ** e.lo, a.hi ** e.hi];
  // 1 ** Infinity is NaN in JavaScript: no information, never empty.
  if (corners.some(Number.isNaN)) return WHOLE;
  return { lo: Math.max(0, down2(Math.min(...corners))), hi: up2(Math.max(...corners)) };
}

/** Rule 7. */
function modI(a: Interval, b: Interval): Interval {
  if (isEmpty(a) || isEmpty(b)) return EMPTY;
  if (containsZero(b)) return WHOLE;
  if (isPoint(a) && isPoint(b)) {
    const r = flooredMod(a.lo, b.lo);
    return Number.isNaN(r) ? EMPTY : { lo: down2(r), hi: up2(r) };
  }
  return b.lo > 0 ? { lo: 0, hi: b.hi } : { lo: b.lo, hi: 0 };
}

/** Map an increasing (or decreasing) function over the endpoints, two ulp outward. */
function monotoneI(a: Interval, f: (x: number) => number, increasing: boolean): Interval {
  const fl = f(a.lo);
  const fh = f(a.hi);
  return increasing ? { lo: down2(fl), hi: up2(fh) } : { lo: down2(fh), hi: up2(fl) };
}

/** True when the argument enclosure may hold a multiple (k + offset)*pi, or is too wide to tell. */
function meetsPiMultiple(a: Interval, offset: 0 | 0.5): boolean {
  const { ks, unbounded } = piMultiplesIn(a.lo, a.hi, offset);
  return unbounded || ks.length > 0;
}

/** sin (offset 0.5) and cos (offset 0): extrema at (k + offset)*pi, a maximum for even k. */
function sinCosI(a: Interval, offset: 0 | 0.5, f: (x: number) => number): Interval {
  if (a.hi - a.lo >= 7) return UNIT;
  const { ks, unbounded } = piMultiplesIn(a.lo, a.hi, offset);
  if (unbounded) return UNIT;
  const fl = f(a.lo);
  const fh = f(a.hi);
  return {
    lo: ks.some((k) => k % 2 !== 0) ? -1 : Math.max(-1, down2(Math.min(fl, fh))),
    hi: ks.some((k) => k % 2 === 0) ? 1 : Math.min(1, up2(Math.max(fl, fh))),
  };
}

function asinAcosI(a: Interval, increasing: boolean, f: (x: number) => number): Interval {
  if (a.hi < -1 || a.lo > 1) return EMPTY;
  if (a.lo < -1 || a.hi > 1) return WHOLE;
  return monotoneI(a, f, increasing);
}

/** ln, log10, log2 and one-argument log. */
function logI(a: Interval, f: (x: number) => number): Interval {
  if (a.hi < 0) return EMPTY;
  if (a.lo < 0 || a.hi === 0) return WHOLE;
  if (a.lo === 0) return { lo: Number.NEGATIVE_INFINITY, hi: up2(f(a.hi)) };
  return monotoneI(a, f, true);
}

function applyInterval(fn: string, args: readonly Interval[], unit: AngleUnit): Interval {
  const raw = args[0];
  if (raw === undefined) return EMPTY;
  const a = unit === 'deg' && ANGLE_IN.has(fn) ? mulI(raw, DEG_IN) : raw;
  const inner = applyIntervalRad(fn, a, args[1]);
  return unit === 'deg' && ANGLE_OUT.has(fn) ? mulI(inner, DEG_OUT) : inner;
}

function applyIntervalRad(fn: string, a: Interval, b: Interval | undefined): Interval {
  switch (fn) {
    case 'sin':
      return sinCosI(a, 0.5, Math.sin);
    case 'cos':
      return sinCosI(a, 0, Math.cos);
    case 'tan':
      return meetsPiMultiple(a, 0.5) ? WHOLE : monotoneI(a, Math.tan, true);
    case 'sec':
      return meetsPiMultiple(a, 0.5) ? WHOLE : divI(ONE, sinCosI(a, 0, Math.cos));
    case 'csc':
      return meetsPiMultiple(a, 0) ? WHOLE : divI(ONE, sinCosI(a, 0.5, Math.sin));
    case 'cot':
      return meetsPiMultiple(a, 0) ? WHOLE : monotoneI(a, (x) => 1 / Math.tan(x), false);
    case 'asin':
      return asinAcosI(a, true, Math.asin);
    case 'acos':
      return asinAcosI(a, false, Math.acos);
    case 'asec':
      return asinAcosI(divI(ONE, a), false, Math.acos);
    case 'acsc':
      return asinAcosI(divI(ONE, a), true, Math.asin);
    case 'atan':
      return monotoneI(a, Math.atan, true);
    case 'acot':
      // pi/2 - atan(a) by interval subtraction: near 0 the float subtraction cancels, so two ulp of
      // the result would not cover the error of Math.PI / 2.
      return subI(HALF_PI_I, monotoneI(a, Math.atan, true));
    case 'sinh':
      return monotoneI(a, Math.sinh, true);
    case 'tanh':
      return monotoneI(a, Math.tanh, true);
    case 'cbrt':
      return monotoneI(a, Math.cbrt, true);
    case 'exp': {
      const r = monotoneI(a, Math.exp, true);
      return { lo: Math.max(0, r.lo), hi: r.hi };
    }
    case 'cosh': {
      if (containsZero(a)) return { lo: 1, hi: up2(Math.max(Math.cosh(a.lo), Math.cosh(a.hi))) };
      const m = Math.min(Math.abs(a.lo), Math.abs(a.hi));
      const M = Math.max(Math.abs(a.lo), Math.abs(a.hi));
      return { lo: Math.max(1, down2(Math.cosh(m))), hi: up2(Math.cosh(M)) };
    }
    case 'sqrt':
      if (a.hi < 0) return EMPTY;
      if (a.lo < 0) return WHOLE;
      return { lo: Math.max(0, down2(Math.sqrt(a.lo))), hi: up2(Math.sqrt(a.hi)) };
    case 'log':
      return b === undefined ? logI(a, Math.log) : divI(logI(a, Math.log), logI(b, Math.log));
    case 'ln':
      return logI(a, Math.log);
    case 'log10':
      return logI(a, Math.log10);
    case 'log2':
      return logI(a, Math.log2);
    case 'abs':
      if (a.lo >= 0) return a;
      if (a.hi <= 0) return negI(a);
      return { lo: 0, hi: Math.max(-a.lo, a.hi) };
    case 'ceil':
      return { lo: Math.ceil(a.lo), hi: Math.ceil(a.hi) };
    case 'floor':
      return { lo: Math.floor(a.lo), hi: Math.floor(a.hi) };
    case 'round':
      return { lo: Math.round(a.lo), hi: Math.round(a.hi) };
    case 'factorial': {
      if (a.hi < 0) return EMPTY;
      if (!isPoint(a)) return WHOLE;
      const v = factorial(a.lo);
      return Number.isNaN(v) ? EMPTY : { lo: down2(v), hi: up2(v) };
    }
    case 'nCr':
    case 'nPr': {
      if (b === undefined) return EMPTY;
      if (!isPoint(a) || !isPoint(b)) return WHOLE;
      const v = choose(fn, a.lo, b.lo);
      return Number.isNaN(v) ? EMPTY : { lo: down2(v), hi: up2(v) };
    }
    case 'erf': {
      const lo = erf(a.lo);
      const hi = erf(a.hi);
      return {
        lo: Math.max(-1, down2(lo - 1e-14 * Math.abs(lo))),
        hi: Math.min(1, up2(hi + 1e-14 * Math.abs(hi))),
      };
    }
    default:
      return WHOLE; // Si, Ci, li and unknown names: no information
  }
}

/** Outward-rounded interval arithmetic (spec 3.8). */
export function evalInterval(ast: ExpressionNode, ctx: InterpContext): Interval {
  if (isConstantNode(ast)) {
    const v = constantValue(ast.value);
    if (Number.isNaN(v)) return EMPTY;
    return Number.isInteger(v) && Math.abs(v) <= 2 ** 53
      ? point(v)
      : { lo: nextDown(v), hi: nextUp(v) };
  }
  if (isSymbolNode(ast)) {
    const bound = lookup(ctx, ast.name);
    if (typeof bound === 'number') return point(bound);
    if (bound !== undefined) return bound;
    return CONSTANT_ENCLOSURES.get(ast.name) ?? WHOLE;
  }
  if (isUnaryOperatorNode(ast)) {
    const a = evalInterval(ast.args[0], ctx);
    return ast.op === '-' ? negI(a) : a;
  }
  if (isOperatorNode(ast)) {
    const a = evalInterval(ast.args[0], ctx);
    const b = evalInterval(ast.args[1], ctx);
    switch (ast.op) {
      case '+':
        return addI(a, b);
      case '-':
        return subI(a, b);
      case '*':
        return mulI(a, b);
      case '/':
        return divI(a, b);
      case '^':
        return powI(a, b);
      case '%':
        return modI(a, b);
    }
  }
  if (isFunctionNode(ast)) {
    const args = ast.args.map((arg) => evalInterval(arg, ctx));
    if (args.some(isEmpty)) return EMPTY;
    return applyInterval(ast.fn, args, ctx.angleUnit);
  }
  return WHOLE; // a RelationalNode has no value: no information
}

type Structural = 'domain' | 'pole';

/** The smallest normal float; below it a float may be a non-zero value rounded toward 0. */
const MIN_NORMAL = 2 ** -1022;
/**
 * Functions whose value is below MIN_NORMAL only when their argument is (f(t) is 0 at 0 and tiny
 * near it: c*t for most, t^(1/2) and t^(1/3) for sqrt and cbrt).
 */
const TINY_AT_TINY: ReadonlySet<string> = new Set([
  'sqrt',
  'cbrt',
  'abs',
  'sin',
  'tan',
  'asin',
  'atan',
  'sinh',
  'tanh',
]);

/**
 * True when evalReal(node) is below MIN_NORMAL only because a non-zero value underflowed: exp of a
 * finite argument; a product, quotient or power of finite operands that are non-zero or themselves
 * underflowed; a sum or difference of finite operands that are each 0 or underflowed, at least one
 * underflowed; a floored modulo of an underflowed operand by a finite non-zero divisor. Such a node
 * is not known to be a zero of the true expression, so it is no pole of the node above it (3.7:
 * overflow never counts, and neither does underflow).
 */
function underflowed(node: ExpressionNode, ctx: InterpContext): boolean {
  if (!(Math.abs(evalReal(node, ctx)) < MIN_NORMAL)) return false;
  const nonZero = (child: ExpressionNode): boolean => {
    const v = evalReal(child, ctx);
    return Number.isFinite(v) && (v !== 0 || underflowed(child, ctx));
  };
  if (isUnaryOperatorNode(node)) return underflowed(node.args[0], ctx);
  if (isOperatorNode(node)) {
    const [left, right] = node.args;
    if (node.op === '*') return nonZero(left) && nonZero(right);
    if (node.op === '+' || node.op === '-') {
      // One underflow test per operand: testing twice doubles the work at every term of a chain.
      const flags = [left, right].map((c) => {
        const v = evalReal(c, ctx);
        return { ok: Number.isFinite(v), zero: v === 0, under: underflowed(c, ctx) };
      });
      return flags.every((f) => f.ok && (f.zero || f.under)) && flags.some((f) => f.under);
    }
    const r = evalReal(right, ctx);
    if (node.op === '%') return underflowed(left, ctx) && Number.isFinite(r) && r !== 0;
    if (node.op !== '/' && node.op !== '^') return false;
    return nonZero(left) && Number.isFinite(r) && r !== 0;
  }
  if (!isFunctionNode(node)) return false;
  const arg = node.args[0];
  if (arg === undefined) return false;
  if (node.fn === 'exp') return Number.isFinite(evalReal(arg, ctx));
  return TINY_AT_TINY.has(node.fn) && underflowed(arg, ctx);
}

/**
 * The structural cause a node itself adds, read from the enclosures of its arguments. A pole needs
 * a finite, non-underflowed operand under the pole test, and for `/` and `%` a float divisor of
 * exactly 0 (ruling 14): an overflowed operand (1/Inf is 0) or a divisor whose enclosure merely
 * touches 0 is not a proven pole, so the cause falls through to overflow.
 */
function ownCause(ast: ExpressionNode, ctx: InterpContext): Structural | null {
  const finite = (node: ExpressionNode): boolean => Number.isFinite(evalReal(node, ctx));
  if (isOperatorNode(ast)) {
    const [left, right] = ast.args;
    const a = evalInterval(left, ctx);
    const b = evalInterval(right, ctx);
    if (ast.op === '/' || ast.op === '%') {
      return containsZero(b) &&
        finite(right) &&
        evalReal(right, ctx) === 0 &&
        !underflowed(right, ctx)
        ? 'pole'
        : null;
    }
    if (ast.op !== '^') return null;
    if (isPoint(b) && Number.isInteger(b.lo)) {
      return b.lo < 0 && containsZero(a) && finite(left) && !underflowed(left, ctx) ? 'pole' : null;
    }
    if (a.hi < 0) return Math.ceil(b.lo) > b.hi ? 'domain' : null;
    return containsZero(a) && b.hi < 0 && finite(left) && !underflowed(left, ctx) ? 'pole' : null;
  }
  if (!isFunctionNode(ast)) return null;
  const raw = ast.args[0];
  if (raw === undefined) return null;
  const scaled = evalInterval(raw, ctx);
  const a = ctx.angleUnit === 'deg' && ANGLE_IN.has(ast.fn) ? mulI(scaled, DEG_IN) : scaled;
  const second = ast.args[1];
  switch (ast.fn) {
    case 'sqrt':
      return a.hi < 0 ? 'domain' : null;
    case 'log':
    case 'ln':
    case 'log10':
    case 'log2': {
      if (a.hi < 0) return 'domain';
      if (containsZero(a)) return finite(raw) && !underflowed(raw, ctx) ? 'pole' : null;
      if (second === undefined) return null;
      const base = evalInterval(second, ctx);
      if (base.hi < 0) return 'domain';
      return containsZero(logI(base, Math.log)) && finite(second) ? 'pole' : null;
    }
    case 'asin':
    case 'acos':
      return a.hi < -1 || a.lo > 1 ? 'domain' : null;
    case 'asec':
    case 'acsc':
      return a.lo > -1 && a.hi < 1 ? 'domain' : null;
    case 'tan':
    case 'sec':
      return finite(raw) && piMultiplesIn(a.lo, a.hi, 0.5).ks.length > 0 ? 'pole' : null;
    case 'csc':
    case 'cot':
      return finite(raw) && piMultiplesIn(a.lo, a.hi, 0).ks.length > 0 && !underflowed(raw, ctx)
        ? 'pole'
        : null;
    case 'factorial':
      return isPoint(a) && Number.isNaN(factorial(a.lo)) ? 'domain' : null;
    case 'nCr':
    case 'nPr': {
      if (second === undefined) return null;
      const r = evalInterval(second, ctx);
      return isPoint(a) && isPoint(r) && Number.isNaN(choose(ast.fn, a.lo, r.lo)) ? 'domain' : null;
    }
    default:
      return null;
  }
}

/** null when evalReal(node) is finite; else the first structural cause found below, else the node's own. */
function structuralCause(ast: ExpressionNode, ctx: InterpContext): Structural | null {
  if (Number.isFinite(evalReal(ast, ctx))) return null;
  for (const child of ast.args ?? []) {
    const c = structuralCause(child, ctx);
    if (c !== null) return c;
  }
  return ownCause(ast, ctx);
}

/** Why evalReal is not finite at a point: 'domain', 'pole', else 'overflow'; null when finite. */
export function nonFiniteCause(
  ast: ExpressionNode,
  ctx: InterpContext,
): 'domain' | 'pole' | 'overflow' | null {
  if (Number.isFinite(evalReal(ast, ctx))) return null;
  return structuralCause(ast, ctx) ?? 'overflow';
}
