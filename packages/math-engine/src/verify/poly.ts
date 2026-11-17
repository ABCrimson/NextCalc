/**
 * Sparse multivariate polynomials with exact rational coefficients (spec 3.8). Written from the
 * definitions; never from symbolic/* or cas/* (P2).
 */
import type { ExpressionNode } from '../parser/ast';
import { isOperatorNode, isSymbolNode, isUnaryOperatorNode } from '../parser/ast';
import { INTERP_CONSTANTS } from './interp';
import {
  add,
  bitLength,
  cmp,
  div,
  evalRational,
  mul,
  type Rational,
  rat,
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
 * stack (spec 3.7: every check is bounded).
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

export function polyFromAst(ast: ExpressionNode): Poly | null {
  if (nodeCountExceeds(ast, POLY_MAX_NODES)) return null;
  return fromAst(ast, { pairs: 0 });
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

function fromAst(ast: ExpressionNode, budget: Budget): Poly | null {
  if (!hasVariable(ast)) {
    const c = evalRational(ast, {});
    return c === null || tooBig(c) ? null : polyConst(c);
  }
  if (isSymbolNode(ast)) return polyVar(ast.name);
  if (isUnaryOperatorNode(ast)) {
    const inner = fromAst(ast.args[0], budget);
    if (inner === null) return null;
    return ast.op === '-' ? polySub(polyConst(ZERO), inner) : inner;
  }
  if (!isOperatorNode(ast)) return null;
  const [leftAst, rightAst] = ast.args;
  switch (ast.op) {
    case '+':
    case '-': {
      const l = fromAst(leftAst, budget);
      const r = fromAst(rightAst, budget);
      if (l === null || r === null) return null;
      return buildChecked([
        ...l.terms,
        ...[...r.terms].map(([k, c]): [string, Rational] => [
          k,
          ast.op === '-' ? rat(-c.n, c.d) : c,
        ]),
      ]);
    }
    case '*': {
      const l = fromAst(leftAst, budget);
      const r = fromAst(rightAst, budget);
      return l === null || r === null ? null : mulChecked(l, r, budget);
    }
    case '/': {
      if (hasVariable(rightAst)) return null;
      const l = fromAst(leftAst, budget);
      const c = evalRational(rightAst, {});
      const inv = c === null ? null : div(ONE, c);
      if (l === null || inv === null || tooBig(inv)) return null;
      return mulChecked(l, polyConst(inv), budget);
    }
    case '^': {
      if (hasVariable(rightAst)) return null;
      const e = evalRational(rightAst, {});
      if (e === null || e.d !== 1n || e.n < 0n || e.n > 64n) return null;
      const base = fromAst(leftAst, budget);
      if (base === null) return null;
      if (totalDegree(base) * Number(e.n) > POLY_MAX_DEGREE) return null;
      let result: Poly | null = polyConst(ONE);
      for (let i = 0n; i < e.n && result !== null; i++) result = mulChecked(result, base, budget);
      return result;
    }
    case '%':
      return null;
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
