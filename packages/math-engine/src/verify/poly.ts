/**
 * Sparse multivariate polynomials with exact rational coefficients (spec 3.8). Written from the
 * definitions; never from symbolic/* or cas/* (P2).
 */
import type { ExpressionNode } from '../parser/ast';
import { isOperatorNode, isSymbolNode, isUnaryOperatorNode } from '../parser/ast';
import { INTERP_CONSTANTS, type Interval, nextDown, nextUp } from './interp';
import {
  add,
  bitLength,
  cmp,
  div,
  evalRational,
  exactRational,
  gcdBig,
  mul,
  type Rational,
  rat,
  sub,
  toNumber,
} from './rational';

export interface Poly {
  readonly terms: ReadonlyMap<string, Rational>;
}

const ZERO = rat(0n);
const ONE = rat(1n);
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function parseKey(key: string): Map<string, number> {
  const m = new Map<string, number>();
  if (key === '') return m;
  for (const part of key.split('*')) {
    const [name = '', exp] = part.split('^');
    m.set(name, exp === undefined ? 1 : Number(exp));
  }
  return m;
}

function keyOf(m: ReadonlyMap<string, number>): string {
  return [...m.entries()]
    .filter(([, e]) => e > 0)
    .sort(([a], [b]) => byCodePoint(a, b))
    .map(([v, e]) => (e === 1 ? v : `${v}^${e}`))
    .join('*');
}

function build(entries: Iterable<readonly [string, Rational]>): Poly {
  const terms = new Map<string, Rational>();
  for (const [k, c] of entries) {
    const prev = terms.get(k);
    const sum = prev === undefined ? c : add(prev, c);
    if (sum.n === 0n) terms.delete(k);
    else terms.set(k, sum);
  }
  return { terms };
}

const polyConst = (c: Rational): Poly => build([['', c]]);
const polyVar = (name: string): Poly => build([[name, ONE]]);

export function polyAdd(a: Poly, b: Poly): Poly {
  return build([...a.terms, ...b.terms]);
}

export function polySub(a: Poly, b: Poly): Poly {
  return build([
    ...a.terms,
    ...[...b.terms].map(([k, c]): [string, Rational] => [k, rat(-c.n, c.d)]),
  ]);
}

export function polyMul(a: Poly, b: Poly): Poly {
  const out: Array<[string, Rational]> = [];
  for (const [ka, ca] of a.terms) {
    const ma = parseKey(ka);
    for (const [kb, cb] of b.terms) {
      const m = new Map(ma);
      for (const [v, e] of parseKey(kb)) m.set(v, (m.get(v) ?? 0) + e);
      out.push([keyOf(m), mul(ca, cb)]);
    }
  }
  return build(out);
}

export function polyDerivative(p: Poly, variable: string): Poly {
  const out: Array<[string, Rational]> = [];
  for (const [k, c] of p.terms) {
    const m = parseKey(k);
    const e = m.get(variable) ?? 0;
    if (e === 0) continue;
    m.set(variable, e - 1);
    out.push([keyOf(m), mul(c, rat(BigInt(e)))]);
  }
  return build(out);
}

export function polyIsZero(p: Poly): boolean {
  return p.terms.size === 0;
}

export function polyEquals(a: Poly, b: Poly): boolean {
  return polyIsZero(polySub(a, b));
}

export function polyVariables(p: Poly): readonly string[] {
  const vars = new Set<string>();
  for (const k of p.terms.keys()) for (const v of parseKey(k).keys()) vars.add(v);
  return [...vars].sort(byCodePoint);
}

export function polyEval(p: Poly, at: Readonly<Record<string, Rational>>): Rational {
  let sum = ZERO;
  for (const [k, c] of p.terms) {
    let term = c;
    for (const [v, e] of parseKey(k)) {
      const value = Object.hasOwn(at, v) ? at[v] : undefined;
      if (value === undefined) throw new RangeError(`polyEval: no value for ${v}`);
      // The exponent comes from the polynomial's own keys (a non-negative integer), so the power is
      // exact by construction; there is deliberately no fallback (powInt returns null above 64, and any fallback would be a wrong value).
      term = mul(term, rat(value.n ** BigInt(e), value.d ** BigInt(e)));
    }
    sum = add(sum, term);
  }
  return sum;
}

export function univariate(p: Poly, variable: string): readonly Rational[] | null {
  let degree = 0;
  for (const k of p.terms.keys()) {
    const m = parseKey(k);
    for (const v of m.keys()) if (v !== variable) return null;
    degree = Math.max(degree, m.get(variable) ?? 0);
  }
  const dense: Rational[] = Array.from({ length: degree + 1 }, () => ZERO);
  for (const [k, c] of p.terms) dense[parseKey(k).get(variable) ?? 0] = c;
  return dense;
}

export function polyNearlyEqual(a: Poly, b: Poly): boolean {
  const keys = new Set([...a.terms.keys(), ...b.terms.keys()]);
  for (const k of keys) {
    const ca = a.terms.get(k) ?? ZERO;
    const cb = b.terms.get(k) ?? ZERO;
    if (cmp(ca, cb) === 0) continue;
    const x = toNumber(ca);
    const y = toNumber(cb);
    if (!(Math.abs(x - y) <= 8 * Number.EPSILON * Math.max(Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/**
 * polyFromAst limits (spec 3.7: every check is bounded); above any of them polyFromAst returns null.
 * Degree: the total degree of every intermediate (deg(l)+deg(r) before '*', deg(base)*e before '^').
 * Pairs: the term pairs |l|*|r| summed over every product of one polyFromAst call (a per-call budget,
 * checked before each product is built). Bits: a folded constant's or running coefficient's
 * numerator has at most POLY_MAX_BITS bits and its denominator at most POLY_MAX_DEN_BITS bits
 * (72 admits 10^-21, so 10^-20 is a legal constant). Nodes: the AST has at most POLY_MAX_NODES nodes,
 * counted iteratively before any recursion, so a deep sum returns null instead of overflowing the
 * stack.
 */
const POLY_MAX_DEGREE = 64;
const POLY_MAX_PAIRS = 8192;
const POLY_MAX_BITS = 4096;
const POLY_MAX_DEN_BITS = 72;
const POLY_MAX_NODES = 1024;

const tooBig = (c: Rational): boolean =>
  bitLength(c.n) > POLY_MAX_BITS || bitLength(c.d) > POLY_MAX_DEN_BITS;

/** The pair budget of one polyFromAst call. */
interface Budget {
  pairs: number;
}

/** Like build, but null as soon as a running coefficient exceeds POLY_MAX_BITS. */
function buildChecked(entries: Iterable<readonly [string, Rational]>): Poly | null {
  const terms = new Map<string, Rational>();
  for (const [k, c] of entries) {
    const prev = terms.get(k);
    const sum = prev === undefined ? c : add(prev, c);
    if (tooBig(sum)) return null;
    if (sum.n === 0n) terms.delete(k);
    else terms.set(k, sum);
  }
  return { terms };
}

function totalDegree(p: Poly): number {
  let d = 0;
  for (const k of p.terms.keys()) {
    let sum = 0;
    for (const e of parseKey(k).values()) sum += e;
    d = Math.max(d, sum);
  }
  return d;
}

function mulChecked(a: Poly, b: Poly, budget: Budget): Poly | null {
  if (totalDegree(a) + totalDegree(b) > POLY_MAX_DEGREE) return null;
  const pairs = a.terms.size * b.terms.size;
  if (budget.pairs + pairs > POLY_MAX_PAIRS) return null;
  budget.pairs += pairs;
  const out: Array<[string, Rational]> = [];
  for (const [ka, ca] of a.terms) {
    const ma = parseKey(ka);
    for (const [kb, cb] of b.terms) {
      const m = new Map(ma);
      for (const [v, e] of parseKey(kb)) m.set(v, (m.get(v) ?? 0) + e);
      out.push([keyOf(m), mul(ca, cb)]);
    }
  }
  return buildChecked(out);
}

const CONSTANT_NAMES: ReadonlySet<string> = new Set(INTERP_CONSTANTS.keys());

/** The parser flattens parentheses (parser.ts convertMathJSNode), so no parenthesis node wraps another. */
function hasVariable(ast: ExpressionNode): boolean {
  if (isSymbolNode(ast)) return !CONSTANT_NAMES.has(ast.name);
  return (ast.args ?? []).some(hasVariable);
}

/** A built polynomial, or why there is none (ruling 32: a size cap is never "not a polynomial"). */
type Built = { readonly poly: Poly } | { readonly reason: 'not-polynomial' | 'too-large' };

const TOO_LARGE = { reason: 'too-large' } as const;
const NOT_POLYNOMIAL = { reason: 'not-polynomial' } as const;
const sized = (p: Poly | null): Built => (p === null ? TOO_LARGE : { poly: p });

/** The first failed part, 'not-polynomial' ahead of 'too-large'; null when every part was built. */
function failure(...parts: readonly Built[]): Built | null {
  let found: Built | null = null;
  for (const part of parts) {
    if ('poly' in part) continue;
    if (part.reason === 'not-polynomial') return part;
    found = part;
  }
  return found;
}

/**
 * Why evalRational gives null for a variable-free subtree: 'too-large' when it refused a size (an
 * integer exponent of absolute value above 64, or a numerator or denominator over 8192 bits), else
 * 'not-polynomial' (a function, a constant name such as pi, `%`, a division by zero, a non-integer
 * exponent). It descends into the first operand that does not fold, so it classifies the node whose
 * operands fold.
 */
function foldReason(ast: ExpressionNode): 'not-polynomial' | 'too-large' {
  if (isUnaryOperatorNode(ast)) return foldReason(ast.args[0]);
  if (!isOperatorNode(ast) || ast.op === '%') return 'not-polynomial';
  const [leftAst, rightAst] = ast.args;
  const left = evalRational(leftAst, {});
  if (left === null) return foldReason(leftAst);
  const right = evalRational(rightAst, {});
  if (right === null) return foldReason(rightAst);
  if (ast.op === '/') return right.n === 0n ? 'not-polynomial' : 'too-large';
  if (ast.op === '^' && (right.d !== 1n || (right.n < 0n && left.n === 0n))) {
    return 'not-polynomial';
  }
  return 'too-large';
}

/**
 * polyFromAst with the reason for a null (ruling 32, controller ruling 24): 'too-large' exactly when
 * one of the five caps above fires (degree 64, the 8192-pair budget, 4096 numerator bits, 72
 * denominator bits, 1024 nodes; an integer exponent above 64 on a base with a variable is the
 * degree cap) or evalRational
 * refuses a constant fold for size; 'not-polynomial' otherwise. A part that is not a polynomial
 * outranks a part that is too large.
 */
export function polyFromAstChecked(
  ast: ExpressionNode,
): { readonly poly: Poly } | { readonly reason: 'not-polynomial' | 'too-large' } {
  if (nodeCountExceeds(ast, POLY_MAX_NODES)) return TOO_LARGE;
  return fromAst(ast, { pairs: 0 });
}

export function polyFromAst(ast: ExpressionNode): Poly | null {
  const built = polyFromAstChecked(ast);
  return 'poly' in built ? built.poly : null;
}

/** True when the AST has more than limit nodes. Explicit stack, no recursion; stops past the limit. */
function nodeCountExceeds(ast: ExpressionNode, limit: number): boolean {
  const stack: ExpressionNode[] = [ast];
  let count = 0;
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (++count > limit) return true;
    for (const child of node.args ?? []) stack.push(child);
  }
  return false;
}

function fromAst(ast: ExpressionNode, budget: Budget): Built {
  if (!hasVariable(ast)) {
    const c = evalRational(ast, {});
    if (c === null) return { reason: foldReason(ast) };
    return tooBig(c) ? TOO_LARGE : { poly: polyConst(c) };
  }
  if (isSymbolNode(ast)) return { poly: polyVar(ast.name) };
  if (isUnaryOperatorNode(ast)) {
    const inner = fromAst(ast.args[0], budget);
    if (!('poly' in inner)) return inner;
    return { poly: ast.op === '-' ? polySub(polyConst(ZERO), inner.poly) : inner.poly };
  }
  if (!isOperatorNode(ast)) return NOT_POLYNOMIAL;
  const [leftAst, rightAst] = ast.args;
  switch (ast.op) {
    case '+':
    case '-': {
      const l = fromAst(leftAst, budget);
      const r = fromAst(rightAst, budget);
      if (!('poly' in l) || !('poly' in r)) return failure(l, r) ?? TOO_LARGE;
      return sized(
        buildChecked([
          ...l.poly.terms,
          ...[...r.poly.terms].map(([k, c]): [string, Rational] => [
            k,
            ast.op === '-' ? rat(-c.n, c.d) : c,
          ]),
        ]),
      );
    }
    case '*': {
      const l = fromAst(leftAst, budget);
      const r = fromAst(rightAst, budget);
      if (!('poly' in l) || !('poly' in r)) return failure(l, r) ?? TOO_LARGE;
      return sized(mulChecked(l.poly, r.poly, budget));
    }
    case '/': {
      if (hasVariable(rightAst)) return NOT_POLYNOMIAL;
      const l = fromAst(leftAst, budget);
      const c = evalRational(rightAst, {});
      const inv = c === null ? null : div(ONE, c);
      const divisor: Built =
        c === null
          ? { reason: foldReason(rightAst) }
          : inv === null
            ? NOT_POLYNOMIAL
            : tooBig(inv)
              ? TOO_LARGE
              : { poly: polyConst(inv) };
      if (!('poly' in l) || !('poly' in divisor)) return failure(l, divisor) ?? TOO_LARGE;
      return sized(mulChecked(l.poly, divisor.poly, budget));
    }
    case '^': {
      if (hasVariable(rightAst)) return NOT_POLYNOMIAL;
      const e = evalRational(rightAst, {});
      const exponent: Built =
        e === null
          ? { reason: foldReason(rightAst) }
          : e.d !== 1n || e.n < 0n
            ? NOT_POLYNOMIAL
            : e.n > 64n
              ? TOO_LARGE
              : { poly: polyConst(e) };
      const base = fromAst(leftAst, budget);
      if (e === null || !('poly' in exponent) || !('poly' in base)) {
        return failure(exponent, base) ?? TOO_LARGE;
      }
      if (totalDegree(base.poly) * Number(e.n) > POLY_MAX_DEGREE) return TOO_LARGE;
      let result: Poly | null = polyConst(ONE);
      for (let i = 0n; i < e.n && result !== null; i++) {
        result = mulChecked(result, base.poly, budget);
      }
      return sized(result);
    }
    case '%':
      return NOT_POLYNOMIAL;
  }
}

/** All integer tuples in [-m, m]^n in lexicographic ascending order. */
function* box(n: number, m: number): Generator<number[]> {
  if (n === 0) {
    yield [];
    return;
  }
  for (let first = -m; first <= m; first++) {
    for (const rest of box(n - 1, m)) yield [first, ...rest];
  }
}

export function findWitnessPoint(
  variables: readonly string[],
  differs: (at: Readonly<Record<string, Rational>>) => boolean,
): Readonly<Record<string, number>> | null {
  const vars = [...variables].sort(byCodePoint);
  if (vars.length > 3) return null;
  const asRational = (coords: readonly number[]) =>
    Object.fromEntries(vars.map((v, i) => [v, rat(BigInt(coords[i] ?? 0))]));
  const asNumber = (coords: readonly number[]) =>
    Object.fromEntries(vars.map((v, i) => [v, coords[i] ?? 0]));
  if (vars.length <= 1) {
    for (let m = 0; m <= 1_000_000; m++) {
      for (const k of m === 0 ? [0] : [m, -m]) {
        const coords = vars.length === 0 ? [] : [k];
        if (differs(asRational(coords))) return asNumber(coords);
        if (vars.length === 0) return null;
      }
    }
    return null;
  }
  for (let m = 0; m <= 8; m++) {
    for (const coords of box(vars.length, m)) {
      if (Math.max(...coords.map(Math.abs)) !== m) continue;
      if (differs(asRational(coords))) return asNumber(coords);
    }
  }
  return null;
}

/** Dense coefficients a0..an; [] or [0] is the zero polynomial. */
export type Dense = readonly Rational[];

/** The degree above which the exact Sturm kernels do not run (spec 3.6.1 step 5). */
export const STURM_MAX_DEGREE = 24;
/** The bit size above which an intermediate coefficient stops the Sturm and gcd work (spec 3.6.1 step 5). */
export const STURM_MAX_BITS = 4096;

const signOf = (r: Rational): -1 | 0 | 1 => (r.n > 0n ? 1 : r.n < 0n ? -1 : 0);

/** The coefficients with trailing zeros removed; [] for the zero polynomial. */
export function denseTrim(p: Dense): readonly Rational[] {
  let n = p.length;
  while (n > 0 && (p[n - 1]?.n ?? 0n) === 0n) n--;
  return p.slice(0, n);
}

/** The degree; -1 for the zero polynomial. */
export function denseDegree(p: Dense): number {
  return denseTrim(p).length - 1;
}

/** p(x) by exact Horner. */
export function denseEval(p: Dense, x: Rational): Rational {
  let acc = ZERO;
  for (let i = p.length - 1; i >= 0; i--) acc = add(mul(acc, x), p[i] ?? ZERO);
  return acc;
}

/** The derivative, trimmed. */
export function denseDerivative(p: Dense): readonly Rational[] {
  return denseTrim(p.slice(1).map((c, i) => mul(c, rat(BigInt(i + 1)))));
}

/** True when a numerator or a denominator of c has more than maxBits bits. */
const over = (c: Rational, maxBits: number): boolean =>
  bitLength(c.n) > maxBits || bitLength(c.d) > maxBits;

/** True when no coefficient of p is over maxBits. */
const fits = (p: Dense, maxBits: number): boolean => !p.some((c) => over(c, maxBits));

/**
 * Long division with a bit cap: null as soon as a produced quotient coefficient or running remainder
 * coefficient is over maxBits, so one division cannot run away (spec 3.7: every check is bounded).
 * Throws RangeError when b is the zero polynomial.
 */
function divideBounded(
  a: Dense,
  b: Dense,
  maxBits: number,
): { readonly q: readonly Rational[]; readonly r: readonly Rational[] } | null {
  const divisor = denseTrim(b);
  const lead = divisor.at(-1);
  if (lead === undefined) throw new RangeError('denseDivide: division by the zero polynomial');
  const db = divisor.length - 1;
  const r = [...denseTrim(a)];
  const q: Rational[] = Array.from({ length: Math.max(0, r.length - db) }, () => ZERO);
  while (r.length > db) {
    const shift = r.length - 1 - db;
    const c = div(r[r.length - 1] ?? ZERO, lead) ?? ZERO;
    if (over(c, maxBits)) return null;
    q[shift] = c;
    for (let i = 0; i <= db; i++) {
      const v = sub(r[shift + i] ?? ZERO, mul(c, divisor[i] ?? ZERO));
      if (over(v, maxBits)) return null;
      r[shift + i] = v;
    }
    r.pop();
    while (r.length > 0 && (r[r.length - 1]?.n ?? 0n) === 0n) r.pop();
  }
  return { q: denseTrim(q), r };
}

/** Exact polynomial division a = q·b + r with deg r < deg b; throws RangeError when b is zero. */
export function denseDivide(
  a: Dense,
  b: Dense,
): { readonly q: readonly Rational[]; readonly r: readonly Rational[] } {
  const out = divideBounded(a, b, Number.POSITIVE_INFINITY);
  // With an infinite cap `over` is never true, so null cannot occur; a throw states the invariant.
  if (out === null) throw new RangeError('denseDivide: unreachable, the cap is infinite');
  return out;
}

/**
 * Clear denominators, then divide by the gcd of the numerators: positive scaling only. Null when a
 * result coefficient is over maxBits.
 */
function primitive(p: Dense, maxBits: number): readonly Rational[] | null {
  const t = denseTrim(p);
  if (t.length === 0) return [];
  let l = 1n;
  for (const c of t) l = (l / gcdBig(l, c.d)) * c.d;
  const ints = t.map((c) => (c.n * l) / c.d);
  let g = 0n;
  for (const v of ints) g = gcdBig(g, v);
  const out = ints.map((v) => rat(v / g));
  return fits(out, maxBits) ? out : null;
}

/**
 * Monic gcd of two univariate polynomials (dense coefficients); [0] when both are zero. Null as soon
 * as an intermediate coefficient is over maxBits (spec 3.6.1 step 5, 3.7); with the default, infinite
 * cap it never returns null.
 */
export function polyGcd(a: Dense, b: Dense, maxBits = Number.POSITIVE_INFINITY): Dense | null {
  let x = denseTrim(a);
  let y = denseTrim(b);
  if (!fits(x, maxBits) || !fits(y, maxBits)) return null;
  while (y.length > 0) {
    const division = divideBounded(x, y, maxBits);
    if (division === null) return null;
    const next = primitive(division.r, maxBits);
    if (next === null) return null;
    x = y;
    y = next;
  }
  const lead = x.at(-1);
  if (lead === undefined) return [ZERO];
  const monic = x.map((c) => div(c, lead) ?? ZERO);
  return fits(monic, maxBits) ? monic : null;
}

/**
 * The Sturm sequence of the square-free part of coeffs, each entry primitive. Precondition: coeffs is
 * not the zero polynomial (it has every real as a root, and the sequence [[0]] counts none); the
 * caller handles F = 0 before. Null as soon as any coefficient built along the way (the square-free
 * gcd, its quotient, every remainder, every entry) is over maxBits (spec 3.6.1 step 5, 3.7); with the
 * default, infinite cap it never returns null.
 */
export function sturmSequence(
  coeffs: Dense,
  maxBits = Number.POSITIVE_INFINITY,
): readonly Dense[] | null {
  const p = denseTrim(coeffs);
  if (!fits(p, maxBits)) return null;
  if (p.length <= 1) {
    const only = p.length === 0 ? [ZERO] : primitive(p, maxBits);
    return only === null ? null : [only];
  }
  const g = polyGcd(p, denseDerivative(p), maxBits);
  if (g === null) return null;
  const squareFreeDivision = divideBounded(p, g, maxBits);
  if (squareFreeDivision === null) return null;
  const squareFree = squareFreeDivision.q;
  const head = primitive(squareFree, maxBits);
  const slope = primitive(denseDerivative(squareFree), maxBits);
  if (head === null || slope === null) return null;
  const seq: Dense[] = [head, slope];
  for (;;) {
    const prev = seq[seq.length - 2] ?? [];
    const last = seq[seq.length - 1] ?? [];
    if (denseDegree(last) <= 0) break;
    const division = divideBounded(prev, last, maxBits);
    if (division === null) return null;
    if (division.r.length === 0) break;
    const next = primitive(
      division.r.map((c) => rat(-c.n, c.d)),
      maxBits,
    );
    if (next === null) return null;
    seq.push(next);
  }
  return seq;
}

function signAt(p: Dense, at: Rational | '-inf' | '+inf'): -1 | 0 | 1 {
  const t = denseTrim(p);
  const lead = t.at(-1);
  if (lead === undefined) return 0;
  if (at === '+inf') return signOf(lead);
  if (at === '-inf') return signOf((t.length - 1) % 2 === 0 ? lead : rat(-lead.n, lead.d));
  return signOf(denseEval(t, at));
}

function variations(seq: readonly Dense[], at: Rational | '-inf' | '+inf'): number {
  let count = 0;
  let previous: -1 | 0 | 1 = 0;
  for (const p of seq) {
    const s = signAt(p, at);
    if (s === 0) continue;
    if (previous !== 0 && s !== previous) count++;
    previous = s;
  }
  return count;
}

/** Distinct real roots in (lo, hi]; a null bound means infinity on that side. */
export function countRealRoots(
  seq: readonly Dense[],
  lo: Rational | null,
  hi: Rational | null,
): number {
  if (lo !== null && hi !== null && cmp(lo, hi) >= 0) return 0;
  return variations(seq, lo ?? '-inf') - variations(seq, hi ?? '+inf');
}

/** The largest bit length over the numerators and denominators of a sequence. */
export function maxCoefficientBits(seq: readonly Dense[]): number {
  let bits = 0;
  for (const p of seq) for (const c of p) bits = Math.max(bits, bitLength(c.n), bitLength(c.d));
  return bits;
}

/**
 * Float Horner evaluation of the polynomial at z. NaN components when the float evaluation is not
 * finite (a coefficient, or any intermediate real or imaginary part, is not a finite double; ruling
 * 32). It only refuses: step 4's pre-filter leaves a non-real claim undecided, without its exact disk,
 * when this residual is not finite or exceeds 1e-6 of the term sum (controller ruling 83); a member
 * needs its exact root disk (revision ruling 38, `diskWithin`), so a float residual grants nothing.
 */
export function complexHorner(
  coeffs: Dense,
  z: { readonly re: number; readonly im: number },
): { readonly re: number; readonly im: number } {
  let re = 0;
  let im = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) {
    const c = toNumber(coeffs[i] ?? ZERO);
    const nextRe = re * z.re - im * z.im + c;
    const nextIm = re * z.im + im * z.re;
    if (!Number.isFinite(c) || !Number.isFinite(nextRe) || !Number.isFinite(nextIm)) {
      return { re: Number.NaN, im: Number.NaN };
    }
    re = nextRe;
    im = nextIm;
  }
  return { re, im };
}

/** An exact Gaussian rational re + im·i. */
export interface Gaussian {
  readonly re: Rational;
  readonly im: Rational;
}

/**
 * p(z) at a Gaussian rational z by exact Horner on (re, im) pairs (revision ruling 33). Null as soon
 * as a produced real or imaginary part has a numerator or denominator over maxBits bits, so the work
 * stays bounded (spec 3.7).
 */
export function gaussianEval(p: Dense, z: Gaussian, maxBits: number): Gaussian | null {
  let re = ZERO;
  let im = ZERO;
  for (let i = p.length - 1; i >= 0; i--) {
    const nextRe = add(sub(mul(re, z.re), mul(im, z.im)), p[i] ?? ZERO);
    const nextIm = add(mul(re, z.im), mul(im, z.re));
    if (over(nextRe, maxBits) || over(nextIm, maxBits)) return null;
    re = nextRe;
    im = nextIm;
  }
  return { re, im };
}

/** abs(z)^2 = re^2 + im^2, exact; null when it has a numerator or denominator over maxBits bits. */
function absSquared(z: Gaussian, maxBits: number): Rational | null {
  const s = add(mul(z.re, z.re), mul(z.im, z.im));
  return over(s, maxBits) ? null : s;
}

/**
 * The squared radius of a root disk as the fraction r^2 = top / bottom, never divided out (revision
 * ruling 38, ledger minor M5): a single comparison (diskWithin, diskOffAxis) then multiplies one part
 * by the other side instead of building the reduced quotient. disksDisjoint still multiplies both
 * bottoms, as many bits as the quotients took, so M5 stays open for it. bottom > 0.
 */
export interface DiskRadius {
  readonly top: Rational;
  readonly bottom: Rational;
}

/** A root disk about a point (revision ruling 33): its squared radius, or why there is none. */
export type RootDisk =
  | ({ readonly kind: 'radius' } & DiskRadius)
  | { readonly kind: 'zero-derivative' }
  | { readonly kind: 'too-large' };

/** a·b, or null when the product has a numerator or denominator over maxBits bits. */
function capped(a: Rational, b: Rational, maxBits: number): Rational | null {
  const p = mul(a, b);
  return over(p, maxBits) ? null : p;
}

/**
 * A closed disk about z that holds at least one root of G, n = deg G (revision ruling 33), with
 * r^2 = top / bottom, top = n^2·abs(G(z))^2 and bottom = abs(G'(z))^2 (revision ruling 38: the
 * comparisons cross-multiply, so the quotient is never built). The bound: G'/G = Σ 1/(z − ζ) over the
 * n roots ζ of G with multiplicity, so abs(G'(z)/G(z)) <= n / min abs(z − ζ), that is
 * min abs(z − ζ) <= n·abs(G(z)) / abs(G'(z)). Exact rational arithmetic on squared magnitudes only (no
 * square root, no float). top = 0 and bottom = 1 (r = 0) when G(z) = 0 (z is a root);
 * `zero-derivative` when G(z) ≠ 0 and G'(z) = 0 (no bound); `too-large` as soon as a built numerator
 * or denominator is over maxBits bits.
 */
export function rootDisk(g: Dense, z: Gaussian, maxBits: number): RootDisk {
  const value = gaussianEval(g, z, maxBits);
  if (value === null) return { kind: 'too-large' };
  if (value.re.n === 0n && value.im.n === 0n) return { kind: 'radius', top: ZERO, bottom: ONE };
  const slope = gaussianEval(denseDerivative(g), z, maxBits);
  if (slope === null) return { kind: 'too-large' };
  const n = BigInt(Math.max(0, denseDegree(g)));
  const value2 = absSquared(value, maxBits);
  const bottom = absSquared(slope, maxBits);
  if (value2 === null || bottom === null) return { kind: 'too-large' };
  if (bottom.n === 0n) return { kind: 'zero-derivative' };
  const top = capped(rat(n * n), value2, maxBits);
  return top === null ? { kind: 'too-large' } : { kind: 'radius', top, bottom };
}

/**
 * True when the disk's radius is within the relative bound sqrt(scale2)·max(1, abs(z)): r^2 <=
 * scale2·max(1, abs(z)^2), compared as top <= scale2·max(1, abs(z)^2)·bottom (revision ruling 38; no
 * quotient, no square root). Step 4 reads scale2 = tol^2 (membership), step 6 reads 1e-8 (the step-5
 * ladder's top relative width, controller ruling 62). Null when a built numerator or denominator is
 * over maxBits bits.
 */
export function diskWithin(
  z: Gaussian,
  disk: DiskRadius,
  scale2: Rational,
  maxBits: number,
): boolean | null {
  const abs2 = absSquared(z, maxBits);
  if (abs2 === null) return null;
  const bound = capped(scale2, cmp(abs2, ONE) > 0 ? abs2 : ONE, maxBits);
  const reach = bound === null ? null : capped(bound, disk.bottom, maxBits);
  return reach === null ? null : cmp(disk.top, reach) <= 0;
}

/**
 * True when the closed disk about z misses the real axis: Im(z)^2 > r^2, strictly, compared as
 * Im(z)^2·bottom > top (revision ruling 33, cross-multiplied by revision ruling 38; a disk that touches
 * the axis certifies nothing). Null when a built numerator or denominator is over maxBits bits.
 */
export function diskOffAxis(z: Gaussian, disk: DiskRadius, maxBits: number): boolean | null {
  const im2 = capped(z.im, z.im, maxBits);
  const height = im2 === null ? null : capped(im2, disk.bottom, maxBits);
  return height === null ? null : cmp(height, disk.top) > 0;
}

/**
 * True when the closed disks about a and b are certified disjoint: abs(a − b)^2 > 2·(ra^2 + rb^2),
 * strictly (revision ruling 33), compared cross-multiplied by revision ruling 38 as
 * abs(a − b)^2·bottom_a·bottom_b > 2·(top_a·bottom_b + top_b·bottom_a). Sufficient, as
 * (ra + rb)^2 <= 2·(ra^2 + rb^2) gives abs(a − b) > ra + rb. Null when a built numerator or
 * denominator is over maxBits bits.
 */
export function disksDisjoint(
  a: Gaussian,
  da: DiskRadius,
  b: Gaussian,
  db: DiskRadius,
  maxBits: number,
): boolean | null {
  const d = { re: sub(a.re, b.re), im: sub(a.im, b.im) };
  if (over(d.re, maxBits) || over(d.im, maxBits)) return null;
  const gap = absSquared(d, maxBits);
  const bottoms = capped(da.bottom, db.bottom, maxBits);
  const left = gap === null || bottoms === null ? null : capped(gap, bottoms, maxBits);
  const ta = capped(da.top, db.bottom, maxBits);
  const tb = capped(db.top, da.bottom, maxBits);
  if (left === null || ta === null || tb === null) return null;
  const sum = add(ta, tb);
  const reach = over(sum, maxBits) ? null : capped(rat(2n), sum, maxBits);
  return reach === null ? null : cmp(left, reach) > 0;
}

const WHOLE_LINE: Interval = { lo: Number.NEGATIVE_INFINITY, hi: Number.POSITIVE_INFINITY };

/**
 * The tightest float interval [lo, hi] with lo <= c <= hi exactly (each end checked by exactRational,
 * the core's single reading of a float, ledger Ruling 28). toNumber is within 1 ulp, so each end moves
 * at most a step or two; the whole line when c is outside the finite floats.
 */
function rationalEnclosure(c: Rational): Interval {
  const t = toNumber(c);
  if (!Number.isFinite(t)) return WHOLE_LINE;
  let lo = t;
  let hi = t;
  for (let below = exactRational(lo); below === null || cmp(below, c) > 0; ) {
    lo = nextDown(lo);
    if (!Number.isFinite(lo)) return WHOLE_LINE;
    below = exactRational(lo);
  }
  for (let above = exactRational(hi); above === null || cmp(above, c) < 0; ) {
    hi = nextUp(hi);
    if (!Number.isFinite(hi)) return WHOLE_LINE;
    above = exactRational(hi);
  }
  return { lo, hi };
}

/** The coefficient enclosures of p, a0 first: the input of hornerEnclosure (controller ruling 59). */
export function denseEnclosure(p: Dense): readonly Interval[] {
  return p.map(rationalEnclosure);
}

/** 0 times an infinite end is 0: the ends bound a set of reals, and 0 times any real is 0. */
const timesEnd = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : a * b);

/**
 * An outward-rounded enclosure of the polynomial with coefficient enclosures `coeffs` over x (step 7's
 * cell certificate, controller ruling 59): interval Horner, every product and sum rounded outward by
 * one float step (interp's nextDown and nextUp), so it holds p(t) for every real t in x. A product
 * by an accumulator or an x that is exactly [0, 0], and the sum with an exactly zero coefficient, are
 * exact and not widened. The whole line when an end would be NaN.
 */
export function hornerEnclosure(coeffs: readonly Interval[], x: Interval): Interval {
  const xZero = x.lo === 0 && x.hi === 0;
  let lo = 0;
  let hi = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) {
    const c = coeffs[i] ?? WHOLE_LINE;
    if (xZero || (lo === 0 && hi === 0)) {
      lo = c.lo; // acc·x is exactly 0
      hi = c.hi;
      continue;
    }
    const a = timesEnd(lo, x.lo);
    const b = timesEnd(lo, x.hi);
    const d = timesEnd(hi, x.lo);
    const e = timesEnd(hi, x.hi);
    const pLo = nextDown(Math.min(a, b, d, e));
    const pHi = nextUp(Math.max(a, b, d, e));
    const zero = c.lo === 0 && c.hi === 0;
    lo = zero ? pLo : nextDown(pLo + c.lo);
    hi = zero ? pHi : nextUp(pHi + c.hi);
    if (Number.isNaN(lo) || Number.isNaN(hi)) return WHOLE_LINE;
  }
  return { lo, hi };
}

export type ExactLimit =
  | { readonly kind: 'value'; readonly value: Rational }
  | { readonly kind: '+inf' }
  | { readonly kind: '-inf' }
  | { readonly kind: 'dne' };

const infinity = (sign: number): ExactLimit => (sign > 0 ? { kind: '+inf' } : { kind: '-inf' });

/** Divide out (x - c) while p(c) = 0; returns the quotient and how many factors were removed. */
function deflate(
  p: Dense,
  c: Rational,
): { readonly rest: readonly Rational[]; readonly order: number } {
  let rest = denseTrim(p);
  let order = 0;
  const linear: Dense = [rat(-c.n, c.d), ONE];
  while (rest.length > 1 && denseEval(rest, c).n === 0n) {
    rest = denseDivide(rest, linear).q;
    order++;
  }
  return { rest, order };
}

/**
 * The exact limit of num/den (dense coefficients) at a rational point or +-infinity (3.6.3
 * `limit.rational`): divides out (x - c)^m, then reads the remaining zero order of den per side, or
 * compares degrees and leading coefficients at +-infinity.
 */
export function rationalFunctionLimit(
  num: Dense,
  den: Dense,
  point: Rational | '+inf' | '-inf',
  direction: 'both' | 'left' | 'right',
): ExactLimit {
  const n = denseTrim(num);
  const d = denseTrim(den);
  const leadD = d.at(-1);
  if (leadD === undefined) return { kind: 'dne' };
  const leadN = n.at(-1);
  if (leadN === undefined) return { kind: 'value', value: ZERO };
  if (point === '+inf' || point === '-inf') {
    const gap = n.length - 1 - (d.length - 1);
    if (gap < 0) return { kind: 'value', value: ZERO };
    const ratio = div(leadN, leadD) ?? ZERO;
    if (gap === 0) return { kind: 'value', value: ratio };
    const flip = point === '-inf' && gap % 2 === 1 ? -1 : 1;
    return infinity(signOf(ratio) * flip);
  }
  const top = deflate(n, point);
  const bottom = deflate(d, point);
  const common = Math.min(top.order, bottom.order);
  const excess = bottom.order - common;
  const nAt = denseEval(top.rest, point);
  const dAt = denseEval(bottom.rest, point);
  if (excess === 0 || top.order > bottom.order) {
    if (top.order > bottom.order) return { kind: 'value', value: ZERO };
    return { kind: 'value', value: div(nAt, dAt) ?? ZERO };
  }
  const right = signOf(nAt) * signOf(dAt);
  const left = excess % 2 === 0 ? right : -right;
  if (direction === 'right') return infinity(right);
  if (direction === 'left') return infinity(left);
  return right === left ? infinity(right) : { kind: 'dne' };
}
