/**
 * AST evaluator for mathematical expressions
 * Supports both exact (symbolic) and approximate (numeric) evaluation
 */

import { simplify as symbolicSimplify } from '../symbolic/simplify';
import type {
  ASTVisitor,
  ConstantNode,
  ExpressionNode,
  FunctionNode,
  OperatorNode,
  RelationalNode,
  SymbolNode,
  UnaryOperatorNode,
} from './ast';
import { visit } from './ast';
import { BUILTIN_CONSTANTS, parse } from './parser';

/**
 * Module-level LRU cache for parsed expression strings.
 * Capped at 256 entries; a hit moves the entry to the newest position and the
 * least recently used entry is evicted when the limit is reached.
 * Keyed by the raw expression string, valued by the parsed AST.
 */
const PARSE_CACHE_MAX = 256;
const parseCache = new Map<string, ExpressionNode>();

function cachedParse(expression: string): ExpressionNode {
  const cached = parseCache.get(expression);
  if (cached !== undefined) {
    // Re-insert so the Map's insertion order is the recency order.
    parseCache.delete(expression);
    parseCache.set(expression, cached);
    return cached;
  }
  const ast = parse(expression);
  // Evict the least recently used entry at capacity (first in insertion order)
  if (parseCache.size >= PARSE_CACHE_MAX) {
    const oldestKey = parseCache.keys().next().value;
    if (oldestKey !== undefined) {
      parseCache.delete(oldestKey);
    }
  }
  parseCache.set(expression, ast);
  return ast;
}

/**
 * Evaluation context with variable bindings
 */
export interface EvaluationContext {
  readonly variables?: Record<string, number | bigint>;
  readonly precision?: number; // Decimal places for rounding (default: Infinity for exact)
  readonly mode?: 'exact' | 'approximate'; // Evaluation mode
  /**
   * Unit of trigonometric angles (default `'rad'`). In `'deg'` the arguments of
   * sin, cos, tan, sec, csc and cot are read as degrees, and asin, acos, atan,
   * asec, acsc and acot return degrees. Hyperbolic functions are unaffected.
   */
  readonly angleMode?: 'deg' | 'rad';
}

/**
 * Evaluation result
 */
export type EvaluationResult =
  | { success: true; value: number | bigint | string }
  | { success: false; error: EvaluationError };

/**
 * Evaluate an AST or expression string
 * @param expression - AST node or expression string
 * @param context - Evaluation context with variable bindings
 * @returns Evaluation result
 */
export function evaluate(
  expression: ExpressionNode | string,
  context: EvaluationContext = {},
): EvaluationResult {
  try {
    // Parse string expressions to AST first (with LRU cache), then evaluate using our
    // custom evaluator. This ensures all our custom functions (like ln) are supported.
    const ast = typeof expression === 'string' ? cachedParse(expression) : expression;
    const value = evaluateAST(ast, context);

    return { success: true, value };
  } catch (error) {
    return {
      success: false,
      error: new EvaluationError('Evaluation failed', error),
    };
  }
}

/**
 * Evaluate an AST node using visitor pattern
 */
function evaluateAST(node: ExpressionNode, context: EvaluationContext): number | bigint | string {
  const evaluator = new ASTEvaluator(context);
  return visit(node, evaluator);
}

/**
 * AST evaluator visitor implementation
 */
class ASTEvaluator implements ASTVisitor<number | bigint | string> {
  private readonly context: EvaluationContext;

  constructor(context: EvaluationContext) {
    this.context = context;
  }

  visitConstant(node: ConstantNode): number | bigint | string {
    return node.value;
  }

  visitSymbol(node: SymbolNode): number | bigint | string {
    const name = node.name;

    // Variable bindings first (own properties only, so `toString` or
    // `constructor` never resolves to an Object.prototype member), then the
    // built-in constants shared with the parser.
    const variables = this.context.variables;
    if (variables !== undefined && Object.hasOwn(variables, name)) {
      const bound = variables[name];
      if (bound !== undefined) return bound;
    }

    const constant = BUILTIN_CONSTANTS.get(name);
    if (constant !== undefined) return constant;

    throw new EvaluationError(`Undefined symbol: ${name}`);
  }

  visitOperator(node: OperatorNode): number | bigint | string {
    const [left, right] = node.args;
    const leftValue = visit(left, this);
    const rightValue = visit(right, this);

    // Convert to numbers for arithmetic
    const l = Number(leftValue);
    const r = Number(rightValue);

    switch (node.op) {
      case '+':
        return l + r;
      case '-':
        return l - r;
      case '*':
        return l * r;
      case '/':
        if (r === 0) {
          throw new EvaluationError('Division by zero');
        }
        return l / r;
      case '^':
        return l ** r;
      case '%': {
        // Floored modulo (sign follows the divisor), as mathjs defines % and mod.
        if (r === 0) {
          throw new EvaluationError('Division by zero');
        }
        const m = l % r;
        return m !== 0 && m < 0 !== r < 0 ? m + r : m + 0;
      }
      default:
        throw new EvaluationError(`Unknown operator: ${node.op}`);
    }
  }

  visitUnaryOperator(node: UnaryOperatorNode): number | bigint | string {
    const [arg] = node.args;
    const argValue = visit(arg, this);

    // Convert to number for arithmetic
    const val = Number(argValue);

    switch (node.op) {
      case '-':
        return -val;
      case '+':
        return val;
      default:
        throw new EvaluationError(`Unknown unary operator: ${node.op}`);
    }
  }

  visitRelational(node: RelationalNode): number | bigint | string {
    const [left, right] = node.args;
    const l = Number(visit(left, this));
    const r = Number(visit(right, this));

    switch (node.op) {
      case '=': {
        // Relative tolerance — floating-point fields rarely hit 0 exactly
        const tolerance = 1e-12 * Math.max(1, Math.abs(l), Math.abs(r));
        return Math.abs(l - r) <= tolerance ? 1 : 0;
      }
      case '<':
        return l < r ? 1 : 0;
      case '<=':
        return l <= r ? 1 : 0;
      case '>':
        return l > r ? 1 : 0;
      case '>=':
        return l >= r ? 1 : 0;
      default:
        throw new EvaluationError(`Unknown relational operator: ${(node as RelationalNode).op}`);
    }
  }

  visitFunction(node: FunctionNode): number | bigint | string {
    const args = node.args.map((arg: ExpressionNode) => Number(visit(arg, this)));
    const [a] = args;
    // The parser enforces each function's arity; a hand-built AST may not.
    if (a === undefined) {
      throw new EvaluationError(`Function ${node.fn} requires an argument`);
    }
    const degrees = this.context.angleMode === 'deg';
    // Inverse trig: radians out → the context's unit.
    const fromRad = (x: number) => (degrees ? (x * 180) / Math.PI : x);

    switch (node.fn) {
      // Trigonometric
      case 'sin':
        return degrees ? sinDeg(a) : Math.sin(a);
      case 'cos':
        return degrees ? cosDeg(a) : Math.cos(a);
      case 'tan':
        return degrees ? sinDeg(a) / cosDeg(a) : Math.tan(a);
      case 'sec':
        return degrees ? 1 / cosDeg(a) : 1 / Math.cos(a);
      case 'csc':
        return degrees ? 1 / sinDeg(a) : 1 / Math.sin(a);
      case 'cot':
        return degrees ? cosDeg(a) / sinDeg(a) : 1 / Math.tan(a);
      case 'asin':
        return fromRad(Math.asin(a));
      case 'acos':
        return fromRad(Math.acos(a));
      case 'atan':
        return fromRad(Math.atan(a));
      case 'asec':
        return fromRad(Math.acos(1 / a));
      case 'acsc':
        return fromRad(Math.asin(1 / a));
      case 'acot':
        return fromRad(Math.PI / 2 - Math.atan(a));

      // Hyperbolic
      case 'sinh':
        return Math.sinh(a);
      case 'cosh':
        return Math.cosh(a);
      case 'tanh':
        return Math.tanh(a);

      // Exponential and logarithmic
      case 'sqrt':
        return Math.sqrt(a);
      case 'cbrt':
        return Math.cbrt(a);
      case 'exp':
        return Math.exp(a);
      case 'log': {
        // log(x) is the natural logarithm; log(x, b) is the base-b logarithm
        const base = args[1];
        return base === undefined ? Math.log(a) : Math.log(a) / Math.log(base);
      }
      case 'ln':
        return Math.log(a);
      case 'log10':
        return Math.log10(a);
      case 'log2':
        return Math.log2(a);

      // Rounding and utility
      case 'abs':
        return Math.abs(a);
      case 'ceil':
        return Math.ceil(a);
      case 'floor':
        return Math.floor(a);
      case 'round':
        return Math.round(a);

      // Factorial
      case 'factorial':
        return factorial(a);

      // Combinatorics (exact in BigInt, then correctly rounded)
      case 'nCr':
      case 'nPr':
        return combinatoric(node.fn, a, args[1]);

      // Error function (Abramowitz & Stegun approximation, max error 1.5e-7)
      case 'erf': {
        const t = 1 / (1 + 0.3275911 * Math.abs(a));
        const poly =
          t *
          (0.254829592 +
            t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
        const result = 1 - poly * Math.exp(-(a * a));
        return a >= 0 ? result : -result;
      }

      // Special functions — not yet implemented
      case 'Si':
        throw new EvaluationError('Function Si (sine integral) is not yet implemented');
      case 'Ci':
        throw new EvaluationError('Function Ci (cosine integral) is not yet implemented');
      case 'li':
        throw new EvaluationError('Function li (logarithmic integral) is not yet implemented');

      default:
        throw new EvaluationError(`Unknown function: ${node.fn}`);
    }
  }
}

/** sin and cos at 0, 90, 180 and 270 degrees, indexed by quadrant. */
const QUADRANT_SIN = [0, 1, 0, -1] as const;
const QUADRANT_COS = [1, 0, -1, 0] as const;

/**
 * Reduces an angle in degrees to `[quadrant, d]` with x = 360n + 90q + d, quadrant = q mod 4 and
 * |d| <= 45, without rounding: `x % 360` is exact on doubles (sign of x), q is the nearest
 * integer to m / 90, and `m - 90 * q` is exact (d = m when q is 0, Sterbenz's lemma otherwise).
 * No constant is added before the reduction: adding 360 or 90 to a small angle, or to one
 * beside a multiple of 90, rounds its low bits away. q is rounded half away from zero, so -x
 * reduces to -q and -d and the sine stays odd and the cosine even bit for bit. A non-finite x
 * gives a NaN d.
 */
function reduceDegrees(x: number): readonly [quadrant: number, d: number] {
  const m = x % 360;
  const q = m < 0 ? -Math.round(-m / 90) : Math.round(m / 90);
  return [((q % 4) + 4) % 4, m - 90 * q];
}

/**
 * Sine of an angle in degrees: sin(d) of the leftover angle d of `reduceDegrees`, or ±cos(d),
 * by quadrant, with one radian conversion of d. A multiple of 90 (d = 0) returns the exact
 * 0, 1 or -1 (the zero is +0 for either sign of x), so sin(180) is 0 rather than the
 * radian-conversion residue 1.22e-16. NaN for a non-finite x.
 */
function sinDeg(x: number): number {
  const [quadrant, d] = reduceDegrees(x);
  if (d === 0) return QUADRANT_SIN[quadrant] ?? Number.NaN;
  const t = (d * Math.PI) / 180;
  switch (quadrant) {
    case 0:
      return Math.sin(t);
    case 1:
      return Math.cos(t);
    case 2:
      return -Math.sin(t);
    default:
      return -Math.cos(t);
  }
}

/**
 * Cosine of an angle in degrees from the same reduction as `sinDeg` (cos(d), -sin(d), -cos(d)
 * or sin(d) by quadrant); a multiple of 90 returns the exact 1, 0 or -1 (the zero is +0).
 * NaN for a non-finite x.
 */
function cosDeg(x: number): number {
  const [quadrant, d] = reduceDegrees(x);
  if (d === 0) return QUADRANT_COS[quadrant] ?? Number.NaN;
  const t = (d * Math.PI) / 180;
  switch (quadrant) {
    case 0:
      return Math.cos(t);
    case 1:
      return -Math.sin(t);
    case 2:
      return -Math.cos(t);
    default:
      return Math.sin(t);
  }
}

/**
 * Factorial implementation
 */
const FACT_TABLE: number[] = [1, 1];

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) {
    throw new EvaluationError('Factorial requires non-negative integer');
  }

  if (n > 170) {
    throw new EvaluationError('Factorial overflow: n must be \u2264 170 for number type');
  }

  while (FACT_TABLE.length <= n) {
    FACT_TABLE.push(FACT_TABLE[FACT_TABLE.length - 1]! * FACT_TABLE.length);
  }

  return FACT_TABLE[n]!;
}

/**
 * 2^1024: every BigInt at or above it converts to Infinity, so a growing
 * product can stop there. (Values from 2^1024 − 2^970 up also round to
 * Infinity; the final `Number.isFinite` check catches those.)
 */
const DOUBLE_OVERFLOW = 2n ** 1024n;

/**
 * Exact `nCr(n, r) = n! / (r! (n - r)!)` or `nPr(n, r) = n! / (n - r)!` for
 * integers `0 <= r <= n`, computed in BigInt and returned as `Number(exact)`,
 * which rounds the exact integer to the nearest double.
 *
 * nCr uses the multiplicative formula over `k = min(r, n - r)` terms:
 * `C_i = C_(i-1) * (n - k + i) / i`, where every intermediate `C_i` is the
 * binomial `C(n - k + i, i)`, so each division is exact. nPr multiplies the `r`
 * factors `n, n - 1, ..., n - r + 1`. Both products grow monotonically, so the
 * loop stops with an overflow error as soon as the value passes the largest
 * double, which bounds the work to about a thousand steps for any input.
 */
function combinatoric(fn: 'nCr' | 'nPr', n: number, r: number | undefined): number {
  if (r === undefined || !Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) {
    throw new EvaluationError(`${fn} requires integers with 0 ≤ r ≤ n`);
  }

  const bigN = BigInt(n);
  let result = 1n;
  if (fn === 'nCr') {
    const k = BigInt(Math.min(r, n - r));
    const base = bigN - k;
    for (let i = 1n; i <= k; i++) {
      result = (result * (base + i)) / i;
      if (result >= DOUBLE_OVERFLOW) break;
    }
  } else {
    const stop = bigN - BigInt(r);
    for (let factor = bigN; factor > stop; factor--) {
      result *= factor;
      if (result >= DOUBLE_OVERFLOW) break;
    }
  }

  const value = Number(result);
  if (!Number.isFinite(value)) {
    throw new EvaluationError(`${fn} overflow: the result exceeds the largest finite number`);
  }
  return value;
}

/**
 * Custom error class for evaluation errors
 */
export class EvaluationError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'EvaluationError';
  }
}

/**
 * Simplify an expression (basic algebraic simplification)
 * Uses the full symbolic simplification engine
 */
export function simplify(expression: ExpressionNode | string): ExpressionNode {
  // Parse string expressions first (with LRU cache)
  const ast = typeof expression === 'string' ? cachedParse(expression) : expression;

  // Apply symbolic simplification
  return symbolicSimplify(ast);
}
