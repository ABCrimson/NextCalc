/**
 * Independent float64 interpreter over ExpressionNode (spec 3.8): real values, forward-mode dual
 * numbers and (Task 6) outward-rounded intervals. Written from the mathematical definitions, not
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
