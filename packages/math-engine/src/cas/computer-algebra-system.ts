/**
 * Comprehensive Computer Algebra System (CAS)
 *
 * Advanced symbolic mathematics engine featuring:
 * - Pattern matching and rewrite rules
 * - Advanced simplification (algebraic, trigonometric, exponential, logarithmic)
 * - Symbolic operations (expand, factor, partial fractions, polynomial division)
 * - Step-by-step solution tracking with explanations
 * - Expression comparison and equality checking
 *
 * @module computer-algebra-system
 * @version 1.0.0
 *
 * @example
 * ```typescript
 * const cas = new ComputerAlgebraSystem();
 *
 * // Pattern matching
 * const pattern = cas.createPattern('a*x + b*x');
 * const matched = cas.match(pattern, parse('2*y + 3*y'));
 * // matched = { a: 2, b: 3, x: 'y' }
 *
 * // Advanced simplification
 * const result = cas.simplify('sin(x)^2 + cos(x)^2');
 * // result = 1
 *
 * // Polynomial operations
 * const expanded = cas.expand('(x + 1)^3');
 * // expanded = x^3 + 3*x^2 + 3*x + 1
 *
 * const factored = cas.factor('x^2 - 5*x + 6');
 * // factored = (x - 2)*(x - 3)
 * ```
 */

import type { ExpressionNode } from '../parser/ast';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createRelationalNode,
  createSymbolNode,
  createUnaryOperatorNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isRelationalNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import { parse } from '../parser/parser';

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

/**
 * Pattern for matching expressions
 */
export interface Pattern {
  /** Pattern expression */
  readonly expr: ExpressionNode;
  /** Variable names that can match any expression */
  readonly wildcards: ReadonlySet<string>;
  /** Pattern metadata */
  readonly metadata?: Record<string, unknown>;
}

/**
 * Pattern matching result
 */
export interface PatternMatch {
  /** Whether the pattern matched */
  readonly matched: boolean;
  /** Bindings for wildcards */
  readonly bindings: ReadonlyMap<string, ExpressionNode>;
  /** Confidence score (0-1) */
  readonly confidence: number;
}

/**
 * Rewrite rule for expression transformation
 */
export interface RewriteRule {
  /** Rule name */
  readonly name: string;
  /** Rule description */
  readonly description: string;
  /** Pattern to match */
  readonly pattern: Pattern;
  /** Replacement expression (may use bindings from pattern) */
  readonly replacement: (bindings: ReadonlyMap<string, ExpressionNode>) => ExpressionNode;
  /** Rule category */
  readonly category: RuleCategory;
  /** Priority (higher = applied first) */
  readonly priority: number;
  /** Preconditions that must be satisfied */
  readonly preconditions?: Array<(bindings: ReadonlyMap<string, ExpressionNode>) => boolean>;
}

/**
 * Rule categories for organization
 */
export const RuleCategory = {
  Algebraic: 'algebraic',
  Trigonometric: 'trigonometric',
  Exponential: 'exponential',
  Logarithmic: 'logarithmic',
  Complex: 'complex',
  Rational: 'rational',
  Polynomial: 'polynomial',
} as const;
export type RuleCategory = (typeof RuleCategory)[keyof typeof RuleCategory];

/**
 * Simplification result with metadata
 */
export interface SimplificationResult {
  /** Simplified expression */
  readonly expression: ExpressionNode;
  /** Number of rules applied */
  readonly rulesApplied: number;
  /** Complexity reduction */
  readonly complexityReduction: number;
  /** Time taken in milliseconds */
  readonly timeMs: number;
}

/**
 * Polynomial in standard form
 */
export interface Polynomial {
  /** Coefficients (index = power) */
  readonly coefficients: ReadonlyArray<number>;
  /** Variable name */
  readonly variable: string;
  /** Degree */
  readonly degree: number;
}

/**
 * Rational function (p/q where p, q are polynomials)
 */
export interface RationalFunction {
  /** Numerator polynomial */
  readonly numerator: Polynomial;
  /** Denominator polynomial */
  readonly denominator: Polynomial;
}

/**
 * Partial fraction decomposition result
 */
export interface PartialFractions {
  /** List of partial fractions */
  readonly fractions: ReadonlyArray<{
    readonly numerator: Polynomial;
    readonly denominator: Polynomial;
  }>;
  /** Polynomial part (if degree(num) >= degree(den)) */
  readonly polynomialPart?: Polynomial;
}

// ============================================================================
// INTERNAL TYPES FOR PARTIAL FRACTION DECOMPOSITION
// ============================================================================

/**
 * Describes a single irreducible factor of the denominator together with its
 * multiplicity.  Used internally by `partialFractions`.
 */
type PartialFractionFactor =
  | {
      /** Linear factor (x - root)^multiplicity */
      readonly type: 'linear';
      readonly root: number;
      readonly multiplicity: number;
      readonly variable: string;
    }
  | {
      /** Irreducible quadratic factor (x^2 + b*x + c)^multiplicity */
      readonly type: 'quadratic';
      readonly b: number;
      readonly c: number;
      readonly multiplicity: number;
      readonly variable: string;
    };

// ============================================================================
// MAIN CAS CLASS
// ============================================================================

/**
 * Comprehensive Computer Algebra System
 */
export class ComputerAlgebraSystem {
  private readonly rules: ReadonlyArray<RewriteRule>;

  constructor(customRules: ReadonlyArray<RewriteRule> = []) {
    this.rules = [...getStandardRules(), ...customRules].sort((a, b) => b.priority - a.priority);
  }

  // ========================================================================
  // PATTERN MATCHING
  // ========================================================================

  /**
   * Create a pattern from an expression string
   *
   * Wildcards are denoted by capital letters (A, B, C, etc.)
   */
  createPattern(expr: string, wildcards?: ReadonlyArray<string>): Pattern {
    const node = parse(expr);
    const detectedWildcards = new Set(wildcards || this.detectWildcards(node));

    return {
      expr: node,
      wildcards: detectedWildcards,
    };
  }

  /**
   * Detect wildcard variables (capital letters)
   */
  private detectWildcards(node: ExpressionNode): Array<string> {
    const wildcards = new Set<string>();

    const traverse = (n: ExpressionNode): void => {
      // Capital letters are wildcards
      if (isSymbolNode(n) && n.name.length === 1 && n.name >= 'A' && n.name <= 'Z') {
        wildcards.add(n.name);
      }
      childNodes(n).forEach(traverse);
    };

    traverse(node);
    return Array.from(wildcards);
  }

  /**
   * Match a pattern against an expression.
   *
   * Supports:
   *   - Wildcard matching: pattern variables bind to arbitrary sub-expressions.
   *   - Commutative matching: for '+' and '*' the operands may be swapped
   *     (e.g. pattern  A + B  matches  y + x  with A=y, B=x).
   *   - Associative matching: flat lists of operands under '+' and '*' are
   *     tried in all partitions so that  A + B  can match  (x + y) + z  with
   *     A = x+y, B = z  **or**  A = x, B = y+z, etc.
   */
  match(pattern: Pattern, expr: ExpressionNode): PatternMatch {
    const bindings = new Map<string, ExpressionNode>();

    /**
     * Snapshot current bindings state for backtracking.
     */
    const snapshot = (): Map<string, ExpressionNode> => new Map(bindings);

    /**
     * Restore bindings from a snapshot.
     */
    const restore = (snap: Map<string, ExpressionNode>): void => {
      bindings.clear();
      for (const [k, v] of snap) bindings.set(k, v);
    };

    /**
     * Try matching pattern node p against expression node e.
     * Mutates `bindings`; caller must snapshot/restore on failure.
     */
    const matchNode = (p: ExpressionNode, e: ExpressionNode): boolean => {
      // Wildcard matches anything
      if (isSymbolNode(p) && pattern.wildcards.has(p.name)) {
        const existing = bindings.get(p.name);
        if (existing) {
          return this.expressionEquals(existing, e);
        }
        bindings.set(p.name, e);
        return true;
      }

      // Constants must match exactly
      if (isConstantNode(p) && isConstantNode(e)) {
        return p.value === e.value;
      }

      // Symbols must match exactly (unless wildcard)
      if (isSymbolNode(p) && isSymbolNode(e)) {
        return p.name === e.name;
      }

      // Operators must match structure
      if (isOperatorNode(p) && isOperatorNode(e)) {
        if (p.op !== e.op) return false;

        // 1. Direct structural match (original behavior)
        const s1 = snapshot();
        if (matchNode(p.args[0], e.args[0]) && matchNode(p.args[1], e.args[1])) {
          return true;
        }
        restore(s1);

        // 2. Commutative match: try swapped operands for + and *
        if (isCommutativeOp(p.op)) {
          const s2 = snapshot();
          if (matchNode(p.args[0], e.args[1]) && matchNode(p.args[1], e.args[0])) {
            return true;
          }
          restore(s2);

          // 3. Associative match: flatten the expression operands and try
          //    splitting them into two groups that match the two pattern operands.
          //    Only used when the expression has more operands than the pattern.
          const eFlat = flattenAssoc(e, e.op);
          if (eFlat.length > 2) {
            for (let k = 1; k < eFlat.length; k++) {
              const leftExpr = rebuildTree(eFlat.slice(0, k), e.op);
              const rightExpr = rebuildTree(eFlat.slice(k), e.op);

              const sA = snapshot();
              if (matchNode(p.args[0], leftExpr) && matchNode(p.args[1], rightExpr)) {
                return true;
              }
              restore(sA);

              const sB = snapshot();
              if (matchNode(p.args[0], rightExpr) && matchNode(p.args[1], leftExpr)) {
                return true;
              }
              restore(sB);
            }
          }
        }

        return false;
      }

      // Unary operators and relations match operator and operands in order
      if (
        (isUnaryOperatorNode(p) && isUnaryOperatorNode(e)) ||
        (isRelationalNode(p) && isRelationalNode(e))
      ) {
        return p.op === e.op && p.args.every((arg, i) => matchNode(arg, e.args[i]!));
      }

      // Functions must match
      if (isFunctionNode(p) && isFunctionNode(e)) {
        if (p.fn !== e.fn || p.args.length !== e.args.length) return false;
        return p.args.every((arg, i) => {
          const eArg = e.args[i];
          return eArg !== undefined && matchNode(arg, eArg);
        });
      }

      return false;
    };

    const matched = matchNode(pattern.expr, expr);

    return {
      matched,
      bindings,
      confidence: matched ? 1.0 : 0.0,
    };
  }

  // ========================================================================
  // EXPRESSION COMPARISON
  // ========================================================================

  /**
   * Check if two expressions are structurally equal
   */
  expressionEquals(a: ExpressionNode, b: ExpressionNode): boolean {
    if (a.type !== b.type) return false;

    if (isConstantNode(a) && isConstantNode(b)) {
      return a.value === b.value;
    }

    if (isSymbolNode(a) && isSymbolNode(b)) {
      return a.name === b.name;
    }

    if (
      (isOperatorNode(a) && isOperatorNode(b)) ||
      (isUnaryOperatorNode(a) && isUnaryOperatorNode(b)) ||
      (isRelationalNode(a) && isRelationalNode(b))
    ) {
      return (
        a.op === b.op &&
        a.args.length === b.args.length &&
        a.args.every((arg, i) => this.expressionEquals(arg, b.args[i]!))
      );
    }

    if (isFunctionNode(a) && isFunctionNode(b)) {
      if (a.fn !== b.fn || a.args.length !== b.args.length) return false;
      return a.args.every((arg, i) => {
        const bArg = b.args[i];
        return bArg !== undefined && this.expressionEquals(arg, bArg);
      });
    }

    return false;
  }

  /**
   * Check if two expressions are mathematically equivalent (may differ in form)
   */
  isEquivalent(a: ExpressionNode, b: ExpressionNode): boolean {
    const simplifiedA = this.simplifyExpression(a);
    const simplifiedB = this.simplifyExpression(b);
    return this.expressionEquals(simplifiedA, simplifiedB);
  }

  // ========================================================================
  // ADVANCED SIMPLIFICATION
  // ========================================================================

  /**
   * Simplify expression using all available rules
   */
  simplify(expr: string | ExpressionNode): SimplificationResult {
    const startTime = performance.now();
    const node = typeof expr === 'string' ? parse(expr) : expr;
    const originalComplexity = this.getComplexity(node);

    let current = node;
    let rulesApplied = 0;
    let iterations = 0;
    const maxIterations = 100;

    while (iterations < maxIterations) {
      let changed = false;
      iterations++;

      // Try matching rules at the top level
      for (const rule of this.rules) {
        const matchResult = this.match(rule.pattern, current);

        if (matchResult.matched) {
          // Check preconditions
          if (rule.preconditions) {
            const satisfied = rule.preconditions.every((cond) => cond(matchResult.bindings));
            if (!satisfied) continue;
          }

          const transformed = rule.replacement(matchResult.bindings);

          if (!this.expressionEquals(current, transformed)) {
            current = transformed;
            rulesApplied++;
            changed = true;
            break; // Apply one rule per iteration
          }
        }
      }

      if (!changed) {
        // No top-level rule matched — try simplifying children one level deep
        const childSimplified = this._simplifyChildren(current);
        if (!this.expressionEquals(childSimplified, current)) {
          current = childSimplified;
          rulesApplied++;
          continue;
        }
        break;
      }
    }

    const finalComplexity = this.getComplexity(current);
    const endTime = performance.now();

    return {
      expression: current,
      rulesApplied,
      complexityReduction: originalComplexity - finalComplexity,
      timeMs: endTime - startTime,
    };
  }

  /**
   * Internal simplification (returns expression directly)
   */
  private simplifyExpression(expr: ExpressionNode): ExpressionNode {
    return this.simplify(expr).expression;
  }

  /**
   * Try to simplify immediate children of an expression one level deep.
   * This enables the main simplify loop to reduce sub-expressions when
   * no top-level rule matches.
   */
  private _simplifyChildren(node: ExpressionNode): ExpressionNode {
    const args = childNodes(node);
    const simplified = args.map((arg) => this.applyOneRule(arg));
    return simplified.every((arg, i) => this.expressionEquals(arg, args[i]!))
      ? node
      : withChildNodes(node, simplified);
  }

  /**
   * Try to apply one rewrite rule to the given expression.
   * Returns the transformed expression or the original if no rule applied.
   */
  private applyOneRule(expr: ExpressionNode): ExpressionNode {
    for (const rule of this.rules) {
      const matchResult = this.match(rule.pattern, expr);
      if (matchResult.matched) {
        if (rule.preconditions) {
          const satisfied = rule.preconditions.every((cond) => cond(matchResult.bindings));
          if (!satisfied) continue;
        }
        const transformed = rule.replacement(matchResult.bindings);
        if (!this.expressionEquals(expr, transformed)) {
          return transformed;
        }
      }
    }
    return expr;
  }

  // ========================================================================
  // POLYNOMIAL OPERATIONS
  // ========================================================================

  /**
   * Expand polynomial expression
   */
  expand(expr: string | ExpressionNode): ExpressionNode {
    const node = typeof expr === 'string' ? parse(expr) : expr;
    return this.expandNode(node);
  }

  private expandNode(node: ExpressionNode): ExpressionNode {
    if (isConstantNode(node) || isSymbolNode(node)) {
      return node;
    }

    if (isOperatorNode(node)) {
      const left = this.expandNode(node.args[0]);
      const right = this.expandNode(node.args[1]);

      // ---------------------------------------------------------------
      // Distribute multiplication over addition and subtraction.
      //
      // Subtraction a*(b-c) is treated as a*b - a*c directly, preserving
      // the subtraction node so downstream constant-folding can simplify.
      //
      // Nested multiplication is handled automatically because both
      // operands are already recursively expanded before we reach this
      // point.  If the right child was  b*(c+d),  it will have been
      // expanded to  b*c + b*d  during the recursive call above, so the
      // outer  a * (b*c + b*d)  is then caught by one of the cases below.
      // ---------------------------------------------------------------
      if (node.op === '*') {
        // (a + b) * right  →  a*right + b*right
        if (isOperatorNode(left) && left.op === '+') {
          const a = left.args[0];
          const b = left.args[1];
          return this.expandNode(
            createOperatorNode('+', 'add', [
              createOperatorNode('*', 'multiply', [a, right] as const),
              createOperatorNode('*', 'multiply', [b, right] as const),
            ] as const),
          );
        }

        // (a - b) * right  →  a*right - b*right
        if (isOperatorNode(left) && left.op === '-') {
          const a = left.args[0];
          const b = left.args[1];
          return this.expandNode(
            createOperatorNode('-', 'subtract', [
              createOperatorNode('*', 'multiply', [a, right] as const),
              createOperatorNode('*', 'multiply', [b, right] as const),
            ] as const),
          );
        }

        // left * (a + b)  →  left*a + left*b
        if (isOperatorNode(right) && right.op === '+') {
          const a = right.args[0];
          const b = right.args[1];
          return this.expandNode(
            createOperatorNode('+', 'add', [
              createOperatorNode('*', 'multiply', [left, a] as const),
              createOperatorNode('*', 'multiply', [left, b] as const),
            ] as const),
          );
        }

        // left * (a - b)  →  left*a - left*b
        if (isOperatorNode(right) && right.op === '-') {
          const a = right.args[0];
          const b = right.args[1];
          return this.expandNode(
            createOperatorNode('-', 'subtract', [
              createOperatorNode('*', 'multiply', [left, a] as const),
              createOperatorNode('*', 'multiply', [left, b] as const),
            ] as const),
          );
        }
      }

      // ---------------------------------------------------------------
      // Expand powers of sums/differences: (expr)^n for small n ≥ 0.
      //
      // For subtraction bases (a - b)^n the base is rewritten as
      // (a + (-1)*b) so the existing binomial expansion in expandPower
      // handles both uniformly via the (a+b)^n path.
      // ---------------------------------------------------------------
      if (node.op === '^' && isConstantNode(right)) {
        const exp = Number(right.value);
        if (Number.isInteger(exp) && exp >= 0 && exp <= 10) {
          // Rewrite (a - b)^n → (a + (-1)*b)^n for binomial expansion
          if (isOperatorNode(left) && left.op === '-') {
            const a = left.args[0];
            const b = left.args[1];
            const negB = createOperatorNode('*', 'multiply', [createConstantNode(-1), b] as const);
            const plusForm = createOperatorNode('+', 'add', [a, negB] as const);
            return this.expandPower(plusForm, exp);
          }
          return this.expandPower(left, exp);
        }
      }

      return createOperatorNode(node.op, node.fn, [left, right] as const);
    }

    if (isFunctionNode(node)) {
      const args = node.args.map((arg) => this.expandNode(arg));
      return createFunctionNode(node.fn, args);
    }

    return node;
  }

  /**
   * Expand (expr)^n using binomial theorem
   */
  private expandPower(expr: ExpressionNode, n: number): ExpressionNode {
    if (n === 0) return createConstantNode(1);
    if (n === 1) return expr;

    // For (a + b)^n, use binomial expansion
    if (isOperatorNode(expr) && expr.op === '+') {
      const a = expr.args[0];
      const b = expr.args[1];
      let result: ExpressionNode = createConstantNode(0);

      for (let k = 0; k <= n; k++) {
        const coeff = this.binomial(n, k);
        const aPower =
          k === 0
            ? createConstantNode(1)
            : createOperatorNode('^', 'pow', [a, createConstantNode(k)] as const);
        const bPower =
          n - k === 0
            ? createConstantNode(1)
            : createOperatorNode('^', 'pow', [b, createConstantNode(n - k)] as const);

        let term: ExpressionNode = createConstantNode(coeff);
        if (k > 0) term = createOperatorNode('*', 'multiply', [term, aPower] as const);
        if (n - k > 0) term = createOperatorNode('*', 'multiply', [term, bPower] as const);

        result = createOperatorNode('+', 'add', [result, term] as const);
      }

      return this.expandNode(result);
    }

    // Simple case: expr^n
    return createOperatorNode('^', 'pow', [expr, createConstantNode(n)] as const);
  }

  /**
   * Calculate binomial coefficient C(n, k)
   */
  private binomial(n: number, k: number): number {
    if (k > n) return 0;
    if (k === 0 || k === n) return 1;

    let result = 1;
    for (let i = 1; i <= k; i++) {
      result *= (n - k + i) / i;
    }
    return Math.round(result);
  }

  /**
   * Factor a polynomial with integer coefficients over the rationals' linear factors.
   *
   * The result is `c * x^k * (q1*x - p1)^m1 * … * R(x)`, where `c` is the signed content
   * (omitted when 1), `x^k` collects the zero roots, each `(q*x - p)` is a rational root `p/q`
   * in lowest terms with its multiplicity, and `R` is the remaining cofactor with no rational
   * roots (kept unfactored). The product always equals the input polynomial. Expressions that
   * are not polynomials in `variable`, have non-integer coefficients, or have no factor to pull
   * out are returned unchanged.
   */
  factor(expr: string | ExpressionNode, variable = 'x'): ExpressionNode {
    const node = typeof expr === 'string' ? parse(expr) : expr;
    const poly = this.expressionToPolynomial(node, variable);
    if (!poly || poly.degree < 1) return node;

    const coefficients = poly.coefficients.map((c) => Math.round(c));
    if (
      !coefficients.every(
        (c, i) => Number.isSafeInteger(c) && Math.abs(c - (poly.coefficients[i] ?? 0)) < 1e-9,
      )
    ) {
      return node;
    }
    this.trimTrailingZeros(coefficients);

    // Signed content: gcd of the coefficients, carrying the sign of the leading coefficient.
    const leading = coefficients[coefficients.length - 1] ?? 1;
    const content = Math.sign(leading) * coefficients.reduce((g, c) => this.gcdInt(g, c), 0);
    let remaining = coefficients.map((c) => c / content);

    // Zero roots: x^k for the k vanishing low-order coefficients.
    let zeroMultiplicity = 0;
    while (remaining.length > 1 && remaining[0] === 0) {
      remaining = remaining.slice(1);
      zeroMultiplicity++;
    }

    // Rational roots p/q (lowest terms, q > 0), each divided out as often as it divides.
    const linearFactors: Array<{ p: number; q: number; multiplicity: number }> = [];
    for (const { p, q } of this.rationalRootCandidates(remaining)) {
      let multiplicity = 0;
      while (remaining.length > 1) {
        const quotient = this.divideByLinear(remaining, p, q);
        if (!quotient) break;
        remaining = quotient;
        multiplicity++;
      }
      if (multiplicity > 0) linearFactors.push({ p, q, multiplicity });
    }

    if (content === 1 && zeroMultiplicity === 0 && linearFactors.length === 0) return node;

    const x = createSymbolNode(variable);
    const factors: ExpressionNode[] = [];
    if (zeroMultiplicity > 0) factors.push(this.power(x, zeroMultiplicity));
    for (const { p, q, multiplicity } of linearFactors.sort((a, b) => a.p / a.q - b.p / b.q)) {
      const term = q === 1 ? x : createOperatorNode('*', 'multiply', [createConstantNode(q), x]);
      const linear =
        p >= 0
          ? createOperatorNode('-', 'subtract', [term, createConstantNode(p)])
          : createOperatorNode('+', 'add', [term, createConstantNode(-p)]);
      factors.push(this.power(linear, multiplicity));
    }
    if (remaining.length > 1) factors.push(this.integerPolynomialToNode(remaining, variable));
    // A constant cofactor other than 1 cannot remain: the content was divided out first.

    let result: ExpressionNode | null = content === 1 ? null : createConstantNode(content);
    for (const factor of factors) {
      result = result ? createOperatorNode('*', 'multiply', [result, factor]) : factor;
    }
    return result ?? createConstantNode(content);
  }

  /** `base^n`, or `base` itself when n is 1. */
  private power(base: ExpressionNode, n: number): ExpressionNode {
    return n === 1 ? base : createOperatorNode('^', 'pow', [base, createConstantNode(n)]);
  }

  /** Greatest common divisor of two integers (non-negative result). */
  private gcdInt(a: number, b: number): number {
    let x = Math.abs(a);
    let y = Math.abs(b);
    while (y !== 0) [x, y] = [y, x % y];
    return x;
  }

  /**
   * Rational root theorem candidates p/q for an integer polynomial with a non-zero constant
   * term (ascending coefficients): p divides the constant term, q divides the leading
   * coefficient, gcd(p, q) = 1, q > 0. Each value appears once.
   */
  private rationalRootCandidates(
    coefficients: ReadonlyArray<number>,
  ): Array<{ p: number; q: number }> {
    const constant = coefficients[0] ?? 0;
    const leading = coefficients[coefficients.length - 1] ?? 0;
    if (coefficients.length < 2 || constant === 0 || leading === 0) return [];

    const candidates: Array<{ p: number; q: number }> = [];
    for (const p of this.getFactors(Math.abs(constant))) {
      for (const q of this.getFactors(Math.abs(leading))) {
        if (this.gcdInt(p, q) !== 1) continue;
        candidates.push({ p, q }, { p: -p, q });
      }
    }
    return candidates;
  }

  /**
   * Exact division of an integer polynomial (ascending coefficients) by `q*x - p`.
   * Returns the integer quotient, or `null` when `q*x - p` is not a factor.
   */
  private divideByLinear(
    coefficients: ReadonlyArray<number>,
    p: number,
    q: number,
  ): Array<number> | null {
    // Synthetic division from the top: a_n x^n + … = (q x - p)(b_{n-1} x^{n-1} + …).
    const n = coefficients.length - 1;
    const quotient = new Array<number>(n).fill(0);
    let carry = 0; // the x^i coefficient still to be matched
    for (let i = n; i >= 1; i--) {
      const target = (coefficients[i] ?? 0) + carry;
      if (target % q !== 0) return null;
      const b = target / q;
      quotient[i - 1] = b;
      carry = p * b;
    }
    return (coefficients[0] ?? 0) + carry === 0 ? quotient : null;
  }

  /** Expression for an integer polynomial (ascending coefficients), highest power first. */
  private integerPolynomialToNode(
    coefficients: ReadonlyArray<number>,
    variable: string,
  ): ExpressionNode {
    let result: ExpressionNode | null = null;
    for (let i = coefficients.length - 1; i >= 0; i--) {
      const c = coefficients[i] ?? 0;
      if (c === 0) continue;
      const magnitude = Math.abs(c);
      const monomial = i === 0 ? null : this.power(createSymbolNode(variable), i);
      let term: ExpressionNode;
      if (!monomial) term = createConstantNode(magnitude);
      else if (magnitude === 1) term = monomial;
      else term = createOperatorNode('*', 'multiply', [createConstantNode(magnitude), monomial]);

      if (!result) {
        result = c < 0 ? createOperatorNode('*', 'multiply', [createConstantNode(-1), term]) : term;
      } else {
        result = createOperatorNode(c < 0 ? '-' : '+', c < 0 ? 'subtract' : 'add', [result, term]);
      }
    }
    return result ?? createConstantNode(0);
  }

  /**
   * Convert an expression AST to a polynomial representation.
   *
   * Recursively traverses the expression tree and builds a Polynomial whose
   * coefficients array is indexed by power (coefficients[i] is the coefficient
   * of variable^i).
   *
   * Handles:
   *   - Constants (numeric literals)
   *   - The target variable (degree-1 polynomial [0, 1])
   *   - Addition (+), subtraction (-), multiplication (*)
   *   - Non-negative integer exponents: variable^n, polynomial^n
   *   - Division by a constant: polynomial / constant
   *   - Unary negation: -polynomial
   *
   * Returns null if the expression cannot be represented as a polynomial in
   * the given variable (e.g. contains transcendental functions, non-integer
   * exponents, division by the variable, or symbols other than the target).
   */
  private expressionToPolynomial(expr: ExpressionNode, variable: string): Polynomial | null {
    // --- Constant node ---
    if (isConstantNode(expr)) {
      return {
        coefficients: [Number(expr.value)],
        variable,
        degree: 0,
      };
    }

    // --- Symbol node ---
    if (isSymbolNode(expr)) {
      if (expr.name === variable) {
        // x  →  [0, 1]
        return { coefficients: [0, 1], variable, degree: 1 };
      }
      // Other symbols (like constants a, b, ...) cannot be represented as
      // numeric polynomial coefficients.
      return null;
    }

    // --- Unary negation ---
    if (isUnaryOperatorNode(expr) && expr.op === '-') {
      const inner = this.expressionToPolynomial(expr.args[0], variable);
      if (!inner) return null;
      return {
        coefficients: inner.coefficients.map((c) => -c),
        variable,
        degree: inner.degree,
      };
    }

    // --- Binary operators ---
    if (isOperatorNode(expr)) {
      const left = this.expressionToPolynomial(expr.args[0], variable);
      const right = this.expressionToPolynomial(expr.args[1], variable);

      switch (expr.op) {
        case '+': {
          if (!left || !right) return null;
          return this.addPolynomials(left, right);
        }

        case '-': {
          if (!left || !right) return null;
          const negRight: Polynomial = {
            coefficients: right.coefficients.map((c) => -c),
            variable,
            degree: right.degree,
          };
          return this.addPolynomials(left, negRight);
        }

        case '*': {
          if (!left || !right) return null;
          return this.multiplyPolynomials(left, right);
        }

        case '/': {
          // Only division by a non-zero constant is allowed.
          if (!left || !right) return null;
          if (right.degree !== 0) return null;
          const divisor = right.coefficients[0] ?? 0;
          if (divisor === 0) return null;
          return {
            coefficients: left.coefficients.map((c) => c / divisor),
            variable,
            degree: left.degree,
          };
        }

        case '^': {
          // Exponent must be a non-negative integer constant.
          if (!right) return null;
          if (right.degree !== 0) return null;
          const exp = right.coefficients[0] ?? 0;
          if (!Number.isInteger(exp) || exp < 0 || exp > 20) return null;

          if (exp === 0) {
            return { coefficients: [1], variable, degree: 0 };
          }

          // Compute base^exp by repeated multiplication.
          if (!left) return null;
          let result = left;
          for (let i = 1; i < exp; i++) {
            result = this.multiplyPolynomials(result, left);
          }
          return result;
        }

        default:
          return null;
      }
    }

    // Expression types not representable as a polynomial (functions, etc.).
    return null;
  }

  /**
   * Add two polynomials coefficient-wise.
   */
  private addPolynomials(a: Polynomial, b: Polynomial): Polynomial {
    const maxDeg = Math.max(a.degree, b.degree);
    const coefficients: Array<number> = [];
    for (let i = 0; i <= maxDeg; i++) {
      coefficients.push((a.coefficients[i] ?? 0) + (b.coefficients[i] ?? 0));
    }
    // Trim trailing zeros to compute actual degree.
    let degree = coefficients.length - 1;
    while (degree > 0 && Math.abs(coefficients[degree] ?? 0) < 1e-15) {
      degree--;
    }
    return { coefficients: coefficients.slice(0, degree + 1), variable: a.variable, degree };
  }

  /**
   * Multiply two polynomials via coefficient convolution.
   */
  private multiplyPolynomials(a: Polynomial, b: Polynomial): Polynomial {
    const degree = a.degree + b.degree;
    const coefficients: Array<number> = new Array<number>(degree + 1).fill(0);
    for (let i = 0; i <= a.degree; i++) {
      for (let j = 0; j <= b.degree; j++) {
        const idx = i + j;
        coefficients[idx] =
          (coefficients[idx] ?? 0) + (a.coefficients[i] ?? 0) * (b.coefficients[j] ?? 0);
      }
    }
    return { coefficients, variable: a.variable, degree };
  }

  /**
   * Get all positive integer factors of n
   */
  private getFactors(n: number): Array<number> {
    const factors: Array<number> = [];
    const limit = Math.sqrt(n);

    for (let i = 1; i <= limit; i++) {
      if (n % i === 0) {
        factors.push(i);
        if (i !== n / i) {
          factors.push(n / i);
        }
      }
    }

    return factors.sort((a, b) => a - b);
  }

  /**
   * Strip trailing (highest-degree) zero coefficients in place.
   */
  private trimTrailingZeros(coefficients: Array<number>): void {
    while (coefficients.length > 0 && coefficients[coefficients.length - 1] === 0) {
      coefficients.pop();
    }
  }

  /**
   * Canonical Polynomial from ascending coefficients. The zero polynomial is
   * always represented as { coefficients: [0], degree: 0 } so callers can
   * rely on degree/length invariants (an empty array would yield degree -1
   * and break division/GCD termination).
   */
  private toPolynomial(coefficients: Array<number>, variable: string): Polynomial {
    const coeffs = coefficients.length > 0 ? coefficients : [0];
    return { coefficients: coeffs, variable, degree: coeffs.length - 1 };
  }

  /**
   * True for the zero polynomial in any representation ([], [0], [0, 0], …).
   */
  private isZeroPolynomial(poly: Polynomial): boolean {
    return poly.coefficients.every((c) => c === 0);
  }

  /**
   * Polynomial division (returns quotient and remainder)
   *
   * Coefficients are ascending: coefficients[i] is the x^i term. Both results
   * are returned in canonical form (trailing zeros stripped, zero polynomial
   * as [0] with degree 0).
   *
   * @throws {Error} when dividing by the zero polynomial
   */
  dividePolynomials(
    dividend: Polynomial,
    divisor: Polynomial,
  ): { quotient: Polynomial; remainder: Polynomial } {
    const divisorCoeffs = [...divisor.coefficients];
    this.trimTrailingZeros(divisorCoeffs);
    const divisorLeading = divisorCoeffs[divisorCoeffs.length - 1];
    if (divisorLeading === undefined) {
      throw new Error('Polynomial division by the zero polynomial');
    }
    const divisorDegree = divisorCoeffs.length - 1;

    const remainder = [...dividend.coefficients];
    this.trimTrailingZeros(remainder);
    const quotientCoeffs: Array<number> = new Array(
      Math.max(0, remainder.length - divisorDegree),
    ).fill(0);

    while (remainder.length - 1 >= divisorDegree) {
      const remainderDegree = remainder.length - 1;
      const remainderLeading = remainder[remainderDegree] ?? 0;
      const coeff = remainderLeading / divisorLeading;

      // Index by degree: a step can drop the remainder by several degrees,
      // and the skipped quotient terms stay 0.
      quotientCoeffs[remainderDegree - divisorDegree] = coeff;

      // Subtract divisor * coeff from remainder
      for (let i = 0; i <= divisorDegree; i++) {
        const idx = remainderDegree - divisorDegree + i;
        const divisorCoeff = divisorCoeffs[i] ?? 0;
        remainder[idx] = (remainder[idx] ?? 0) - coeff * divisorCoeff;
      }

      // The leading term cancels exactly by construction; further trailing
      // zeros (multi-term cancellation) must also be stripped or the loop
      // re-divides positions that are already zero.
      remainder.pop();
      this.trimTrailingZeros(remainder);
    }

    return {
      quotient: this.toPolynomial(quotientCoeffs, dividend.variable),
      remainder: this.toPolynomial(remainder, dividend.variable),
    };
  }

  /**
   * Monic GCD of two polynomials by the iterative Euclidean algorithm.
   *
   * Remainders are compared to zero with a tolerance relative to the divisor's
   * largest coefficient (see approximateGcd), so float coefficients keep their
   * common factor, and the monic normalization makes the result independent of
   * the argument order and of the scale of either input. gcd(a, 0) = monic(a);
   * gcd(0, 0) = 0.
   */
  gcdPolynomials(a: Polynomial, b: Polynomial): Polynomial {
    const normalize = (p: Polynomial) =>
      this.monicPolynomial(this.cleanPolynomial(p, this.maxAbsCoefficient(p)));
    return this.approximateGcd(normalize(a), normalize(b));
  }

  /**
   * LCM of two polynomials
   */
  lcmPolynomials(a: Polynomial, b: Polynomial): Polynomial {
    const gcd = this.gcdPolynomials(a, b);
    const { quotient } = this.dividePolynomials(a, gcd);

    // Multiply quotient by b
    const resultCoeffs: Array<number> = new Array(quotient.degree + b.degree + 1).fill(0);

    for (let i = 0; i <= quotient.degree; i++) {
      for (let j = 0; j <= b.degree; j++) {
        const qCoeff = quotient.coefficients[i] || 0;
        const bCoeff = b.coefficients[j] || 0;
        resultCoeffs[i + j] = (resultCoeffs[i + j] || 0) + qCoeff * bCoeff;
      }
    }

    return {
      coefficients: resultCoeffs,
      variable: a.variable,
      degree: resultCoeffs.length - 1,
    };
  }

  /**
   * Partial fraction decomposition
   *
   * Decomposes a rational function P(x)/Q(x) into a sum of simpler fractions.
   *
   * Algorithm:
   *   1. If deg(P) >= deg(Q), perform polynomial long division first.
   *   2. Split Q into square-free parts Q = c * prod s_k^k (Yun's algorithm),
   *      so every s_k has only simple roots, and find the roots of each s_k
   *      numerically (Durand-Kerner iteration with Newton polish).
   *   3. Cluster roots: real roots become linear factors (x - r)^k,
   *      complex-conjugate pairs become irreducible quadratic factors
   *      (x^2 + bx + c)^k, with k carried from the square-free part.
   *   4. For each factor of multiplicity k, introduce k unknown coefficients.
   *   5. Multiply through by Q(x) and evaluate at distinct test points to
   *      assemble a linear system A·v = b.
   *   6. Solve the system via Gaussian elimination with partial pivoting.
   *   7. Check the sum against P/Q at extra probes; on failure re-solve with
   *      factors clustered from the roots of Q itself, then fall back to P/Q
   *      as a single fraction.
   *   8. Assemble and return the PartialFractions result.
   */
  partialFractions(rational: RationalFunction): PartialFractions {
    const { numerator, denominator } = rational;

    // ---- Step 1: polynomial long division for improper fractions ----
    let workingNumerator = numerator;
    let polynomialPart: Polynomial | undefined;

    if (numerator.degree >= denominator.degree) {
      const { quotient, remainder } = this.dividePolynomials(numerator, denominator);
      polynomialPart = quotient;
      workingNumerator = remainder;
    }

    // ---- Edge case: constant denominator → no partial fractions ----
    const denLeading = denominator.coefficients[denominator.degree] ?? 1;
    if (denominator.degree === 0) {
      // P(x) / c  →  polynomial part already handles this via division
      const scaledCoeffs = workingNumerator.coefficients.map((c) => c / denLeading);
      return {
        fractions: [],
        polynomialPart: polynomialPart ?? {
          coefficients: scaledCoeffs,
          variable: numerator.variable,
          degree: workingNumerator.degree,
        },
      };
    }

    // ---- Steps 2-3: square-free parts, their (simple) roots, then factors ----
    const factors = this.squareFreeDecomposition(denominator).flatMap(({ factor, multiplicity }) =>
      this.clusterRootsToFactors(this.findPolynomialRoots(factor), denominator.variable).map(
        (f) => ({ ...f, multiplicity: f.multiplicity * multiplicity }),
      ),
    );

    // ---- Steps 4-6: build and solve the linear system ----
    // The tolerant GCD can merge distinct roots that lie close together into a
    // false repeated root, so every solution is checked against P/Q at probes
    // the system did not use. On failure the factors come from the roots of Q
    // directly; if those fail too, P/Q is returned as a single fraction.
    let fractions = this.solvePartialFractionSystem(workingNumerator, denominator, factors);
    if (!this.recombines(fractions, workingNumerator, denominator, factors)) {
      const rootFactors = this.clusterRootsToFactors(
        this.findPolynomialRoots(denominator),
        denominator.variable,
      );
      fractions = this.solvePartialFractionSystem(workingNumerator, denominator, rootFactors);
      if (!this.recombines(fractions, workingNumerator, denominator, rootFactors)) {
        fractions = [{ numerator: workingNumerator, denominator }];
      }
    }

    return polynomialPart !== undefined ? { fractions, polynomialPart } : { fractions };
  }

  // =========================================================================
  // PRIVATE HELPERS FOR PARTIAL FRACTION DECOMPOSITION
  // =========================================================================

  /**
   * Square-free decomposition by Yun's algorithm: returns the parts s_k with
   * Q = c * prod s_k^k, each s_k monic with only simple roots. Root finders
   * converge to a root of multiplicity m only to about eps^(1/m), so the
   * multiplicities come from this exact-in-structure split instead.
   * GCDs run in floating point with a relative tolerance (see approximateGcd).
   */
  private squareFreeDecomposition(
    poly: Polynomial,
  ): Array<{ factor: Polynomial; multiplicity: number }> {
    const parts: Array<{ factor: Polynomial; multiplicity: number }> = [];
    const derivative = this.polynomialDerivative(poly);
    const a0 = this.approximateGcd(poly, derivative);
    let b = this.dividePolynomials(poly, a0).quotient;
    let d = this.subtractPolynomials(
      this.dividePolynomials(derivative, a0).quotient,
      this.polynomialDerivative(b),
    );

    for (let k = 1; b.degree > 0 && k <= poly.degree; k++) {
      const a = this.approximateGcd(b, d);
      if (a.degree > 0) parts.push({ factor: a, multiplicity: k });
      const c = this.dividePolynomials(d, a).quotient;
      b = this.dividePolynomials(b, a).quotient;
      d = this.subtractPolynomials(c, this.polynomialDerivative(b));
    }
    return parts;
  }

  /**
   * Monic GCD by the Euclidean algorithm in floating point. Each remainder's
   * coefficients below 1e-9 times the divisor's largest coefficient are
   * rounding residue and are dropped, so a remainder that is zero in exact
   * arithmetic ends the loop. gcd(a, 0) = monic(a).
   */
  private approximateGcd(a: Polynomial, b: Polynomial): Polynomial {
    let p = this.monicPolynomial(this.cleanPolynomial(a, this.maxAbsCoefficient(a)));
    let q = this.cleanPolynomial(b, this.maxAbsCoefficient(a));
    while (!this.isZeroPolynomial(q)) {
      const divisor = this.monicPolynomial(q);
      const { remainder } = this.dividePolynomials(p, divisor);
      p = divisor;
      q = this.cleanPolynomial(remainder, this.maxAbsCoefficient(p));
    }
    return p;
  }

  private maxAbsCoefficient(poly: Polynomial): number {
    return poly.coefficients.reduce((m, c) => Math.max(m, Math.abs(c)), 0);
  }

  /** Zeroes coefficients below 1e-9 * scale and returns the canonical form. */
  private cleanPolynomial(poly: Polynomial, scale: number): Polynomial {
    const tol = 1e-9 * Math.max(scale, Number.MIN_VALUE);
    const coefficients = poly.coefficients.map((c) => (Math.abs(c) < tol ? 0 : c));
    this.trimTrailingZeros(coefficients);
    return this.toPolynomial(coefficients, poly.variable);
  }

  private monicPolynomial(poly: Polynomial): Polynomial {
    const coefficients = [...poly.coefficients];
    this.trimTrailingZeros(coefficients);
    const lead = coefficients[coefficients.length - 1];
    if (lead === undefined) return this.toPolynomial([0], poly.variable);
    return this.toPolynomial(
      coefficients.map((c) => c / lead),
      poly.variable,
    );
  }

  private polynomialDerivative(poly: Polynomial): Polynomial {
    const coefficients = poly.coefficients.slice(1).map((c, i) => c * (i + 1));
    this.trimTrailingZeros(coefficients);
    return this.toPolynomial(coefficients, poly.variable);
  }

  private subtractPolynomials(a: Polynomial, b: Polynomial): Polynomial {
    const length = Math.max(a.coefficients.length, b.coefficients.length);
    const coefficients = Array.from(
      { length },
      (_, i) => (a.coefficients[i] ?? 0) - (b.coefficients[i] ?? 0),
    );
    this.trimTrailingZeros(coefficients);
    return this.toPolynomial(coefficients, a.variable);
  }

  /**
   * Find all (complex) roots of a polynomial using the Durand-Kerner method.
   *
   * Returns an array of { re, im } objects.  Roots with |im| < EPS are treated
   * as real.  The length of the array equals deg(poly).
   */
  private findPolynomialRoots(poly: Polynomial): Array<{ re: number; im: number }> {
    const n = poly.degree;
    if (n === 0) return [];

    // Normalise so leading coefficient is 1.
    const lead = poly.coefficients[n] ?? 1;
    const coeffs: Array<number> = [];
    for (let i = 0; i <= n; i++) {
      coeffs.push((poly.coefficients[i] ?? 0) / lead);
    }

    // Evaluate the (monic) polynomial at a complex point.
    const evalComplex = (re: number, im: number): { re: number; im: number } => {
      // Horner's method for complex numbers, coefficients ascending by degree.
      let rr = 0;
      let ri = 0;
      for (let i = n; i >= 0; i--) {
        // (rr + i*ri) * (re + i*im) + coeffs[i]
        const newRe = rr * re - ri * im + (coeffs[i] ?? 0);
        const newIm = rr * im + ri * re;
        rr = newRe;
        ri = newIm;
      }
      return { re: rr, im: ri };
    };

    // Initial guesses: spread on a circle of radius 1 + max|coeff|^(1/n).
    const maxCoeff = coeffs.slice(0, n).reduce((m, c) => Math.max(m, Math.abs(c)), 1);
    const radius = 1 + maxCoeff ** (1 / n);
    const roots: Array<{ re: number; im: number }> = [];
    for (let k = 0; k < n; k++) {
      const angle = (2 * Math.PI * k) / n + 0.1; // offset avoids symmetry stalling
      roots.push({ re: radius * Math.cos(angle), im: radius * Math.sin(angle) });
    }

    const MAX_ITER = 500;
    const TOL = 1e-12;

    for (let iter = 0; iter < MAX_ITER; iter++) {
      let maxMove = 0;

      for (let i = 0; i < n; i++) {
        // Compute product (z_i - z_j) for j ≠ i
        let prodRe = 1;
        let prodIm = 0;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const dRe = (roots[i]?.re ?? 0) - (roots[j]?.re ?? 0);
          const dIm = (roots[i]?.im ?? 0) - (roots[j]?.im ?? 0);
          const newProdRe = prodRe * dRe - prodIm * dIm;
          const newProdIm = prodRe * dIm + prodIm * dRe;
          prodRe = newProdRe;
          prodIm = newProdIm;
        }

        const fVal = evalComplex(roots[i]?.re ?? 0, roots[i]?.im ?? 0);

        // delta = f(z_i) / product
        const denom2 = prodRe * prodRe + prodIm * prodIm;
        if (denom2 < 1e-300) continue; // avoid division by zero

        const deltaRe = (fVal.re * prodRe + fVal.im * prodIm) / denom2;
        const deltaIm = (fVal.im * prodRe - fVal.re * prodIm) / denom2;

        const ri = roots[i];
        if (ri) {
          ri.re -= deltaRe;
          ri.im -= deltaIm;
          maxMove = Math.max(maxMove, Math.sqrt(deltaRe * deltaRe + deltaIm * deltaIm));
        }
      }

      if (maxMove < TOL) break;
    }

    // Polish each root with Newton iterations.
    for (let i = 0; i < n; i++) {
      for (let iter = 0; iter < 20; iter++) {
        const ri = roots[i];
        if (!ri) break;
        const fVal = evalComplex(ri.re, ri.im);

        // Compute derivative at ri: use Horner again.
        let dr = 0;
        let di = 0;
        for (let k = n; k >= 1; k--) {
          const newDr = dr * ri.re - di * ri.im + k * (coeffs[k] ?? 0);
          const newDi = dr * ri.im + di * ri.re;
          dr = newDr;
          di = newDi;
        }
        const dd2 = dr * dr + di * di;
        if (dd2 < 1e-300) break;
        const stepRe = (fVal.re * dr + fVal.im * di) / dd2;
        const stepIm = (fVal.im * dr - fVal.re * di) / dd2;
        ri.re -= stepRe;
        ri.im -= stepIm;
        if (Math.sqrt(stepRe * stepRe + stepIm * stepIm) < 1e-14) break;
      }
    }

    // Snap nearly-real roots to the real line for cleanliness.
    const EPS_IM = 1e-8;
    for (const r of roots) {
      if (Math.abs(r.im) < EPS_IM) r.im = 0;
    }

    return roots;
  }

  /**
   * Cluster roots into canonical factors.
   *
   * - Real roots (im == 0) → linear factor descriptor.
   * - Complex-conjugate pairs (im ≠ 0) → irreducible quadratic descriptor.
   *
   * Repeated roots (within tolerance) are grouped into a single factor
   * with multiplicity > 1.
   */
  private clusterRootsToFactors(
    roots: Array<{ re: number; im: number }>,
    variable: string,
  ): Array<PartialFractionFactor> {
    const EPS_ROOT = 1e-6;
    const used = new Array<boolean>(roots.length).fill(false);
    const factors: Array<PartialFractionFactor> = [];

    for (let i = 0; i < roots.length; i++) {
      if (used[i]) continue;
      const ri = roots[i];
      if (!ri) continue;

      if (ri.im === 0) {
        // Real root: collect multiplicity.
        let multiplicity = 1;
        used[i] = true;
        for (let j = i + 1; j < roots.length; j++) {
          if (used[j]) continue;
          const rj = roots[j];
          if (!rj) continue;
          if (rj.im === 0 && Math.abs(rj.re - ri.re) < EPS_ROOT) {
            multiplicity++;
            used[j] = true;
          }
        }
        factors.push({
          type: 'linear',
          root: ri.re,
          multiplicity,
          variable,
        });
      } else if (ri.im > 0) {
        // Complex root with positive imaginary part: look for conjugate.
        used[i] = true;
        let multiplicity = 1;
        for (let j = i + 1; j < roots.length; j++) {
          if (used[j]) continue;
          const rj = roots[j];
          if (!rj) continue;
          if (Math.abs(rj.re - ri.re) < EPS_ROOT && Math.abs(rj.im + ri.im) < EPS_ROOT) {
            used[j] = true;
            break;
          }
        }
        // Build irreducible quadratic x^2 + bx + c from the conjugate pair.
        // (x - (a+bi))(x - (a-bi)) = x^2 - 2a*x + (a^2 + b^2)
        const b = -2 * ri.re;
        const c = ri.re * ri.re + ri.im * ri.im;

        // Count further repeated copies of this quadratic.
        for (let j = i + 1; j < roots.length; j++) {
          if (used[j]) continue;
          const rj = roots[j];
          if (!rj || rj.im <= 0) continue;
          if (
            Math.abs(rj.re - ri.re) < EPS_ROOT &&
            Math.abs(Math.abs(rj.im) - Math.abs(ri.im)) < EPS_ROOT
          ) {
            multiplicity++;
            used[j] = true;
            // Mark its conjugate too.
            for (let k = j + 1; k < roots.length; k++) {
              if (used[k]) continue;
              const rk = roots[k];
              if (!rk) continue;
              if (Math.abs(rk.re - rj.re) < EPS_ROOT && Math.abs(rk.im + rj.im) < EPS_ROOT) {
                used[k] = true;
                break;
              }
            }
          }
        }

        factors.push({
          type: 'quadratic',
          b,
          c,
          multiplicity,
          variable,
        });
      }
      // Roots with im < 0 that weren't already consumed as conjugates
      // (shouldn't happen for real-coefficient polynomials, but skip if so).
    }

    return factors;
  }

  /**
   * Set up and solve the partial fraction linear system, returning an array
   * of { numerator, denominator } fraction pairs.
   *
   * For a proper fraction P(x)/Q(x) with Q factored as a product of
   * (x - r_i)^{k_i} and (x^2 + b_j*x + c_j)^{m_j}, the decomposition is:
   *
   *   P(x)/Q(x) = sum_i sum_p A_{i,p}/(x-r_i)^p
   *             + sum_j sum_q (B_{j,q}*x + C_{j,q})/(x^2+b_j*x+c_j)^q
   *
   * Multiplying both sides by Q(x) and evaluating at N distinct test points
   * gives a linear system.
   */
  private solvePartialFractionSystem(
    numerator: Polynomial,
    denominator: Polynomial,
    factors: Array<PartialFractionFactor>,
  ): ReadonlyArray<{ numerator: Polynomial; denominator: Polynomial }> {
    const variable = denominator.variable;

    // Count total unknowns.
    let totalUnknowns = 0;
    for (const f of factors) {
      if (f.type === 'linear') {
        totalUnknowns += f.multiplicity;
      } else {
        totalUnknowns += 2 * f.multiplicity; // B and C for each power
      }
    }

    if (totalUnknowns === 0) {
      // Denominator is constant (shouldn't reach here, but be safe).
      return [{ numerator, denominator }];
    }

    // Build the matrix A and right-hand-side b for the linear system.
    // We evaluate at totalUnknowns distinct real test points.
    const testPoints = this.buildTestPoints(totalUnknowns, factors);

    const matA: Array<Array<number>> = [];
    const vecB: Array<number> = [];

    for (const x of testPoints) {
      const row: Array<number> = [];
      const denVal = this.evaluatePolynomialAt(denominator, x);
      const numVal = this.evaluatePolynomialAt(numerator, x);

      // For each factor, for each power p = 1..multiplicity:
      //   coefficient of A_{i,p} in row is Q(x) / (x - r_i)^p
      for (const f of factors) {
        if (f.type === 'linear') {
          for (let p = 1; p <= f.multiplicity; p++) {
            // Q(x) / (x - r)^p
            const denom = (x - f.root) ** p;
            row.push(Math.abs(denom) < 1e-15 ? 0 : denVal / denom);
          }
        } else {
          // Quadratic factor (x^2 + b*x + c)
          for (let q = 1; q <= f.multiplicity; q++) {
            const quadVal = (x * x + f.b * x + f.c) ** q;
            const colBase = Math.abs(quadVal) < 1e-15 ? 0 : denVal / quadVal;
            // B coefficient (multiplied by x)
            row.push(colBase * x);
            // C coefficient (multiplied by 1)
            row.push(colBase);
          }
        }
      }

      matA.push(row);
      vecB.push(numVal);
    }

    // Solve via Gaussian elimination with partial pivoting.
    const solution = this.gaussianElimination(matA, vecB);

    if (solution === null) {
      // System is degenerate - fall back to single fraction.
      return [{ numerator, denominator }];
    }

    // Assemble the partial fraction terms.
    const fractions: Array<{ numerator: Polynomial; denominator: Polynomial }> = [];
    let idx = 0;

    for (const f of factors) {
      if (f.type === 'linear') {
        for (let p = 1; p <= f.multiplicity; p++) {
          const A = this.roundSmall(solution[idx++] ?? 0);
          // numerator: constant A; denominator: (x - r)^p
          const numPoly: Polynomial = {
            coefficients: [A],
            variable,
            degree: 0,
          };
          const denPoly = this.buildLinearPower(f.root, p, variable);
          fractions.push({ numerator: numPoly, denominator: denPoly });
        }
      } else {
        for (let q = 1; q <= f.multiplicity; q++) {
          const B = this.roundSmall(solution[idx++] ?? 0);
          const C = this.roundSmall(solution[idx++] ?? 0);
          // numerator: B*x + C; denominator: (x^2 + b*x + c)^q
          const numPoly: Polynomial = {
            coefficients: [C, B],
            variable,
            degree: B === 0 ? 0 : 1,
          };
          const denPoly = this.buildQuadraticPower(f.b, f.c, q, variable);
          fractions.push({ numerator: numPoly, denominator: denPoly });
        }
      }
    }

    return fractions;
  }

  /**
   * True iff the fractions sum to P(x)/Q(x) within a relative 1e-6 at three
   * probes past the n test points the linear system used (n = unknown count).
   */
  private recombines(
    fractions: ReadonlyArray<{ numerator: Polynomial; denominator: Polynomial }>,
    numerator: Polynomial,
    denominator: Polynomial,
    factors: Array<PartialFractionFactor>,
  ): boolean {
    const n = factors.reduce(
      (acc, f) => acc + (f.type === 'linear' ? f.multiplicity : 2 * f.multiplicity),
      0,
    );
    const probes = this.buildTestPoints(n + 3, factors).slice(n);
    return probes.every((x) => {
      const exact =
        this.evaluatePolynomialAt(numerator, x) / this.evaluatePolynomialAt(denominator, x);
      const sum = fractions.reduce(
        (acc, f) =>
          acc +
          this.evaluatePolynomialAt(f.numerator, x) / this.evaluatePolynomialAt(f.denominator, x),
        0,
      );
      return Math.abs(sum - exact) <= 1e-6 * Math.max(1, Math.abs(exact));
    });
  }

  /**
   * Choose `count` distinct test points that avoid the poles of the partial
   * fractions. Candidates run 0, 1, -1, 2, -2, 3, -3, ... and a candidate is
   * skipped when it lies within 1e-6 of a real root or where a quadratic
   * factor (nearly) vanishes.
   */
  private buildTestPoints(count: number, factors: Array<PartialFractionFactor>): Array<number> {
    const isPole = (x: number): boolean =>
      factors.some((f) =>
        f.type === 'linear' ? Math.abs(x - f.root) < 1e-6 : Math.abs(x * x + f.b * x + f.c) < 1e-6,
      );

    const points: Array<number> = [];
    for (let i = 0; points.length < count; i++) {
      const candidate = i === 0 ? 0 : (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2);
      if (!isPole(candidate)) points.push(candidate);
    }
    return points;
  }

  /**
   * Evaluate a polynomial at a real point x using Horner's method.
   */
  private evaluatePolynomialAt(poly: Polynomial, x: number): number {
    let result = 0;
    for (let i = poly.degree; i >= 0; i--) {
      result = result * x + (poly.coefficients[i] ?? 0);
    }
    return result;
  }

  /**
   * Gaussian elimination with partial pivoting.
   * Solves A·x = b, returns x or null if singular.
   */
  private gaussianElimination(A: Array<Array<number>>, b: Array<number>): Array<number> | null {
    const n = b.length;
    // Augmented matrix [A | b]
    const M: Array<Array<number>> = A.map((row, i) => [...row, b[i] ?? 0]);

    for (let col = 0; col < n; col++) {
      // Partial pivot: find row with max absolute value in this column.
      let maxVal = Math.abs(M[col]?.[col] ?? 0);
      let maxRow = col;
      for (let row = col + 1; row < n; row++) {
        const val = Math.abs(M[row]?.[col] ?? 0);
        if (val > maxVal) {
          maxVal = val;
          maxRow = row;
        }
      }

      if (maxVal < 1e-12) return null; // Singular or near-singular

      // Swap rows.
      if (maxRow !== col) {
        [M[col], M[maxRow]] = [M[maxRow] as Array<number>, M[col] as Array<number>];
      }

      // Eliminate column below pivot.
      const pivot = M[col]?.[col] ?? 1;
      for (let row = col + 1; row < n; row++) {
        const factor = (M[row]?.[col] ?? 0) / pivot;
        if (factor === 0) continue;
        for (let k = col; k <= n; k++) {
          const mRow = M[row];
          const mCol = M[col];
          if (mRow && mCol) {
            mRow[k] = (mRow[k] ?? 0) - factor * (mCol[k] ?? 0);
          }
        }
      }
    }

    // Back-substitution.
    const x: Array<number> = new Array<number>(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = M[i]?.[n] ?? 0;
      for (let j = i + 1; j < n; j++) {
        sum -= (M[i]?.[j] ?? 0) * (x[j] ?? 0);
      }
      const diag = M[i]?.[i] ?? 1;
      x[i] = Math.abs(diag) < 1e-15 ? 0 : sum / diag;
    }

    return x;
  }

  /**
   * Build the polynomial representing (x - root)^power.
   * Coefficients are computed by repeated convolution.
   */
  private buildLinearPower(root: number, power: number, variable: string): Polynomial {
    // Start with [1] and convolve with [-root, 1] `power` times.
    let coeffs: Array<number> = [1];
    const factor = [-root, 1];

    for (let p = 0; p < power; p++) {
      const next: Array<number> = new Array<number>(coeffs.length + 1).fill(0);
      for (let i = 0; i < coeffs.length; i++) {
        next[i] = (next[i] ?? 0) + (coeffs[i] ?? 0) * (factor[0] ?? 0);
        next[i + 1] = (next[i + 1] ?? 0) + (coeffs[i] ?? 0) * (factor[1] ?? 0);
      }
      coeffs = next;
    }

    return {
      coefficients: coeffs,
      variable,
      degree: power,
    };
  }

  /**
   * Build the polynomial representing (x^2 + b*x + c)^power.
   * Coefficients are computed by repeated convolution.
   */
  private buildQuadraticPower(b: number, c: number, power: number, variable: string): Polynomial {
    // quadratic factor as coefficient array: [c, b, 1]
    let coeffs: Array<number> = [1];
    const factor = [c, b, 1];

    for (let p = 0; p < power; p++) {
      const next: Array<number> = new Array<number>(coeffs.length + 2).fill(0);
      for (let i = 0; i < coeffs.length; i++) {
        next[i] = (next[i] ?? 0) + (coeffs[i] ?? 0) * (factor[0] ?? 0);
        next[i + 1] = (next[i + 1] ?? 0) + (coeffs[i] ?? 0) * (factor[1] ?? 0);
        next[i + 2] = (next[i + 2] ?? 0) + (coeffs[i] ?? 0) * (factor[2] ?? 0);
      }
      coeffs = next;
    }

    return {
      coefficients: coeffs,
      variable,
      degree: 2 * power,
    };
  }

  /**
   * Round a number to zero if its absolute value is below a threshold.
   * This cleans up floating-point noise in the solved coefficients.
   */
  private roundSmall(x: number, eps = 1e-9): number {
    return Math.abs(x) < eps ? 0 : x;
  }

  // ========================================================================
  // UTILITY METHODS
  // ========================================================================

  /**
   * Get complexity score of an expression (lower is simpler)
   */
  private getComplexity(node: ExpressionNode): number {
    let count = 0;

    const traverse = (n: ExpressionNode): void => {
      count++;
      childNodes(n).forEach(traverse);
    };

    traverse(node);
    return count;
  }

  /**
   * Substitute variable with expression
   */
  substitute(expr: ExpressionNode, variable: string, value: ExpressionNode): ExpressionNode {
    if (isSymbolNode(expr)) {
      return expr.name === variable ? value : expr;
    }
    const args = childNodes(expr);
    return args.length === 0
      ? expr
      : withChildNodes(
          expr,
          args.map((arg) => this.substitute(arg, variable, value)),
        );
  }
}

// ============================================================================
// GENERIC AST WALKING
// ============================================================================

/**
 * Operand list of any node with children (binary, unary, function and
 * relational nodes); empty for leaves.
 */
function childNodes(node: ExpressionNode): ReadonlyArray<ExpressionNode> {
  if (
    isOperatorNode(node) ||
    isUnaryOperatorNode(node) ||
    isFunctionNode(node) ||
    isRelationalNode(node)
  ) {
    return node.args;
  }
  return [];
}

/**
 * Rebuilds `node` with new children of the same arity, keeping its operator
 * or function. Leaves are returned unchanged.
 */
function withChildNodes(node: ExpressionNode, args: ReadonlyArray<ExpressionNode>): ExpressionNode {
  if (isOperatorNode(node)) return createOperatorNode(node.op, node.fn, [args[0]!, args[1]!]);
  if (isUnaryOperatorNode(node)) return createUnaryOperatorNode(node.op, node.fn, [args[0]!]);
  if (isFunctionNode(node)) return createFunctionNode(node.fn, args);
  if (isRelationalNode(node)) return createRelationalNode(node.op, [args[0]!, args[1]!]);
  return node;
}

// ============================================================================
// PATTERN MATCHING HELPER FUNCTIONS
// ============================================================================

/**
 * Check whether an operator is commutative (operands may be swapped).
 */
function isCommutativeOp(op: string): boolean {
  return op === '+' || op === '*';
}

/**
 * Get the function name for an operator.
 */
function fnForOp(op: string): string {
  switch (op) {
    case '+':
      return 'add';
    case '-':
      return 'subtract';
    case '*':
      return 'multiply';
    case '/':
      return 'divide';
    case '^':
      return 'pow';
    case '%':
      return 'mod';
    default:
      return op;
  }
}

/**
 * Flatten a binary expression tree into a list of leaf operands under a given
 * associative operator.
 *
 * Example: flattenAssoc((a + b) + c, '+') => [a, b, c]
 *
 * Only the expression side is flattened (not the pattern), so the result
 * always has >= 2 elements for a non-trivial tree.
 */
function flattenAssoc(node: ExpressionNode, op: string): ExpressionNode[] {
  if (isOperatorNode(node) && node.op === op) {
    return [...flattenAssoc(node.args[0], op), ...flattenAssoc(node.args[1], op)];
  }
  return [node];
}

/**
 * Rebuild a left-associative binary tree from a flat list of operands.
 */
function rebuildTree(operands: ExpressionNode[], op: string): ExpressionNode {
  if (operands.length === 1) {
    return operands[0]!;
  }

  let result = operands[0]!;
  for (let i = 1; i < operands.length; i++) {
    result = createOperatorNode(op as '+' | '-' | '*' | '/' | '^' | '%', fnForOp(op), [
      result,
      operands[i]!,
    ] as const);
  }
  return result;
}

// ============================================================================
// STANDARD REWRITE RULES
// ============================================================================

/**
 * True when `node` is positive for every real value of its symbols: positive
 * constants, pi and e, exp(...), and sums, products, quotients and powers of
 * positive terms. Conservative: false means "not proven", not "negative".
 */
function isProvablyPositive(node: ExpressionNode): boolean {
  if (isConstantNode(node)) {
    const value = Number(node.value);
    return Number.isFinite(value) && value > 0;
  }
  if (isSymbolNode(node)) return node.name === 'pi' || node.name === 'e';
  if (isFunctionNode(node)) return node.fn === 'exp';
  if (isOperatorNode(node)) {
    if (node.op === '^') return isProvablyPositive(node.args[0]);
    if (node.op === '+' || node.op === '*' || node.op === '/') {
      return isProvablyPositive(node.args[0]) && isProvablyPositive(node.args[1]);
    }
  }
  return false;
}

/**
 * Rule precondition: every named binding is provably positive. The log
 * product, quotient and power identities hold only for positive arguments
 * (log(x^2) is defined for x < 0, 2*log(x) is not).
 */
function bindingsArePositive(
  ...names: ReadonlyArray<string>
): (bindings: ReadonlyMap<string, ExpressionNode>) => boolean {
  return (bindings) =>
    names.every((name) => {
      const bound = bindings.get(name);
      return bound !== undefined && isProvablyPositive(bound);
    });
}

/**
 * Get standard simplification rules
 */
function getStandardRules(): ReadonlyArray<RewriteRule> {
  return [
    // Algebraic rules
    {
      name: 'add_zero',
      description: 'x + 0 = x',
      category: RuleCategory.Algebraic,
      priority: 100,
      pattern: {
        expr: parse('A + 0'),
        wildcards: new Set(['A']),
      },
      replacement: (bindings) => bindings.get('A')!,
    },
    {
      name: 'multiply_zero',
      description: 'x * 0 = 0',
      category: RuleCategory.Algebraic,
      priority: 100,
      pattern: {
        expr: parse('A * 0'),
        wildcards: new Set(['A']),
      },
      replacement: () => createConstantNode(0),
    },
    {
      name: 'multiply_one',
      description: 'x * 1 = x',
      category: RuleCategory.Algebraic,
      priority: 100,
      pattern: {
        expr: parse('A * 1'),
        wildcards: new Set(['A']),
      },
      replacement: (bindings) => bindings.get('A')!,
    },
    {
      name: 'power_zero',
      description: 'x^0 = 1',
      category: RuleCategory.Algebraic,
      priority: 100,
      pattern: {
        expr: parse('A ^ 0'),
        wildcards: new Set(['A']),
      },
      replacement: () => createConstantNode(1),
    },
    {
      name: 'power_one',
      description: 'x^1 = x',
      category: RuleCategory.Algebraic,
      priority: 100,
      pattern: {
        expr: parse('A ^ 1'),
        wildcards: new Set(['A']),
      },
      replacement: (bindings) => bindings.get('A')!,
    },

    // Trigonometric identities
    {
      name: 'pythagorean_identity',
      description: 'sin(x)^2 + cos(x)^2 = 1',
      category: RuleCategory.Trigonometric,
      priority: 80,
      pattern: {
        expr: parse('sin(A)^2 + cos(A)^2'),
        wildcards: new Set(['A']),
      },
      replacement: () => createConstantNode(1),
    },
    {
      name: 'sin_double_angle',
      description: 'sin(2*x) = 2*sin(x)*cos(x)',
      category: RuleCategory.Trigonometric,
      priority: 70,
      pattern: {
        expr: parse('sin(2 * A)'),
        wildcards: new Set(['A']),
      },
      replacement: (bindings) => {
        const a = bindings.get('A')!;
        return createOperatorNode('*', 'multiply', [
          createConstantNode(2),
          createOperatorNode('*', 'multiply', [
            createFunctionNode('sin', [a]),
            createFunctionNode('cos', [a]),
          ] as const),
        ] as const);
      },
    },

    // Exponential rules
    {
      name: 'exp_product',
      description: 'e^a * e^b = e^(a+b)',
      category: RuleCategory.Exponential,
      priority: 75,
      pattern: {
        expr: parse('exp(A) * exp(B)'),
        wildcards: new Set(['A', 'B']),
      },
      replacement: (bindings) => {
        const a = bindings.get('A')!;
        const b = bindings.get('B')!;
        return createFunctionNode('exp', [createOperatorNode('+', 'add', [a, b] as const)]);
      },
    },
    {
      name: 'exp_power',
      description: '(e^a)^b = e^(a*b)',
      category: RuleCategory.Exponential,
      priority: 75,
      pattern: {
        expr: parse('exp(A) ^ B'),
        wildcards: new Set(['A', 'B']),
      },
      replacement: (bindings) => {
        const a = bindings.get('A')!;
        const b = bindings.get('B')!;
        return createFunctionNode('exp', [createOperatorNode('*', 'multiply', [a, b] as const)]);
      },
    },

    // Logarithmic rules
    {
      name: 'log_product',
      description: 'log(a*b) = log(a) + log(b), for a, b > 0',
      category: RuleCategory.Logarithmic,
      priority: 75,
      pattern: {
        expr: parse('log(A * B)'),
        wildcards: new Set(['A', 'B']),
      },
      preconditions: [bindingsArePositive('A', 'B')],
      replacement: (bindings) => {
        const a = bindings.get('A')!;
        const b = bindings.get('B')!;
        return createOperatorNode('+', 'add', [
          createFunctionNode('log', [a]),
          createFunctionNode('log', [b]),
        ] as const);
      },
    },
    {
      name: 'log_quotient',
      description: 'log(a/b) = log(a) - log(b), for a, b > 0',
      category: RuleCategory.Logarithmic,
      priority: 75,
      pattern: {
        expr: parse('log(A / B)'),
        wildcards: new Set(['A', 'B']),
      },
      preconditions: [bindingsArePositive('A', 'B')],
      replacement: (bindings) => {
        const a = bindings.get('A')!;
        const b = bindings.get('B')!;
        return createOperatorNode('-', 'subtract', [
          createFunctionNode('log', [a]),
          createFunctionNode('log', [b]),
        ] as const);
      },
    },
    {
      name: 'log_power',
      description: 'log(a^b) = b*log(a), for a > 0',
      category: RuleCategory.Logarithmic,
      priority: 75,
      pattern: {
        expr: parse('log(A ^ B)'),
        wildcards: new Set(['A', 'B']),
      },
      preconditions: [bindingsArePositive('A')],
      replacement: (bindings) => {
        const a = bindings.get('A')!;
        const b = bindings.get('B')!;
        return createOperatorNode('*', 'multiply', [b, createFunctionNode('log', [a])] as const);
      },
    },
  ];
}

/**
 * Create a rule-based ComputerAlgebraSystem, optionally with extra rewrite rules.
 * (The createCAS of the symbolic module builds the CAS facade instead.)
 */
export function createComputerAlgebraSystem(
  customRules?: ReadonlyArray<RewriteRule>,
): ComputerAlgebraSystem {
  return new ComputerAlgebraSystem(customRules);
}
