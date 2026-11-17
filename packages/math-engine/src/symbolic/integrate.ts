/**
 * Symbolic Integration Engine
 *
 * Implements pattern-matching integration for common forms:
 * 1. Power rule: ∫x^n dx = x^(n+1)/(n+1) + C
 * 2. Exponential: ∫e^x dx = e^x + C
 * 3. Logarithmic: ∫1/x dx = ln|x| + C
 * 4. Trigonometric: ∫sin(x) dx = -cos(x) + C, etc.
 * 5. Linearity: ∫(f + g) dx = ∫f dx + ∫g dx, ∫c·f dx = c·∫f dx, ∫k dx = k·x
 * 6. Affine arguments: ∫g(kx+c) dx = G(kx+c)/k, ∫(kx+c)^n dx = (kx+c)^(n+1)/((n+1)k)
 * 7. Integration by parts (IBP): ∫u dv = u·v − ∫v du (LIATE heuristic)
 * 8. Special functions: Si, Ci, li and erf for the matching non-elementary forms
 *
 * `integrate` throws when no rule matches; `integrateDefinite` evaluates by
 * adaptive quadrature when there is no antiderivative.
 */

import type { ExpressionNode, MathFunction } from '../parser/ast';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { differentiate } from './differentiate';
import { integrateAuto } from './integrate-improper';
import type { IntegrationResult } from './integrate-numerical';

/**
 * Check if an expression tree contains a given variable
 */
function containsVariable(expr: ExpressionNode, variable: string): boolean {
  if (isConstantNode(expr)) return false;
  if (isSymbolNode(expr)) return expr.name === variable;
  return expr.args?.some((a) => containsVariable(a, variable)) ?? false;
}

/**
 * Numeric value of a variable-free expression (built-in constants such as pi and e
 * included), or null when it has free symbols or is not a finite number.
 */
function numericValue(expr: ExpressionNode): number | null {
  const result = evaluate(expr);
  return result.success && typeof result.value === 'number' && Number.isFinite(result.value)
    ? result.value
    : null;
}

/**
 * Slope k when expr is affine in the variable, k·x + c, with a numeric k (c may hold
 * other symbols); 0 for a variable-free expr; null when expr is not affine or k is
 * not numeric.
 */
function linearSlope(expr: ExpressionNode, variable: string): number | null {
  if (!containsVariable(expr, variable)) return 0;
  if (isSymbolNode(expr)) return 1;
  if (isUnaryOperatorNode(expr)) {
    const inner = linearSlope(expr.args[0], variable);
    if (inner === null) return null;
    return expr.op === '-' ? -inner : inner;
  }
  if (!isOperatorNode(expr)) return null;
  const [left, right] = expr.args;
  switch (expr.op) {
    case '+':
    case '-': {
      const l = linearSlope(left, variable);
      const r = linearSlope(right, variable);
      if (l === null || r === null) return null;
      return expr.op === '+' ? l + r : l - r;
    }
    case '*': {
      if (!containsVariable(left, variable)) {
        const c = numericValue(left);
        const r = linearSlope(right, variable);
        return c === null || r === null ? null : c * r;
      }
      if (!containsVariable(right, variable)) {
        const c = numericValue(right);
        const l = linearSlope(left, variable);
        return c === null || l === null ? null : c * l;
      }
      return null;
    }
    case '/': {
      if (containsVariable(right, variable)) return null;
      const d = numericValue(right);
      const l = linearSlope(left, variable);
      return d === null || d === 0 || l === null ? null : l / d;
    }
    default:
      return null;
  }
}

/** Replace every occurrence of the variable in expr by replacement. */
function substituteVariable(
  expr: ExpressionNode,
  variable: string,
  replacement: ExpressionNode,
): ExpressionNode {
  if (isSymbolNode(expr)) return expr.name === variable ? replacement : expr;
  if (isUnaryOperatorNode(expr)) {
    return createUnaryOperatorNode(expr.op, expr.fn, [
      substituteVariable(expr.args[0], variable, replacement),
    ]);
  }
  if (isOperatorNode(expr)) {
    return createOperatorNode(expr.op, expr.fn, [
      substituteVariable(expr.args[0], variable, replacement),
      substituteVariable(expr.args[1], variable, replacement),
    ] as const);
  }
  if (isFunctionNode(expr)) {
    return createFunctionNode(
      expr.fn,
      expr.args.map((a) => substituteVariable(a, variable, replacement)),
    );
  }
  return expr;
}

/**
 * Rewrite the top node of an integrand into the shapes the rules match:
 *   +f → f, −f → −1·f, e^f → exp(f),
 *   f/d → (1/d)·f for a variable-free d,
 *   c/L → c·L^(−1) and c/L^n → c·L^(−n) for a variable-free c and an affine L
 *   (just L^(−1) or L^(−n) when c is 1).
 * Subexpressions are normalised when the sum, difference and constant-multiple
 * rules integrate them in turn.
 */
function normalizeIntegrand(expr: ExpressionNode, variable: string): ExpressionNode {
  if (isUnaryOperatorNode(expr)) {
    const operand = expr.args[0];
    return expr.op === '-'
      ? createOperatorNode('*', 'multiply', [createConstantNode(-1), operand] as const)
      : normalizeIntegrand(operand, variable);
  }
  if (!isOperatorNode(expr)) return expr;
  const [left, right] = expr.args;

  if (expr.op === '^' && isSymbolNode(left) && left.name === 'e' && variable !== 'e') {
    return createFunctionNode('exp', [right]);
  }

  if (expr.op === '/') {
    if (!containsVariable(right, variable)) {
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [createConstantNode(1), right] as const),
        left,
      ] as const);
    }
    if (!containsVariable(left, variable)) {
      const reciprocal = reciprocalOfAffinePower(right, variable);
      if (reciprocal !== null) {
        return numericValue(left) === 1
          ? reciprocal
          : createOperatorNode('*', 'multiply', [left, reciprocal] as const);
      }
    }
  }
  return expr;
}

/** L^(−1) for an affine L, L^(−n) for L^n with a numeric n; null otherwise. */
function reciprocalOfAffinePower(expr: ExpressionNode, variable: string): ExpressionNode | null {
  const isAffine = (node: ExpressionNode) => {
    const k = linearSlope(node, variable);
    return k !== null && k !== 0;
  };
  if (isAffine(expr)) {
    return createOperatorNode('^', 'pow', [expr, createConstantNode(-1)] as const);
  }
  if (isOperatorNode(expr) && expr.op === '^' && isAffine(expr.args[0])) {
    const n = containsVariable(expr.args[1], variable) ? null : numericValue(expr.args[1]);
    if (n !== null) {
      return createOperatorNode('^', 'pow', [expr.args[0], createConstantNode(-n)] as const);
    }
  }
  return null;
}

/** Functions whose integral over a bare variable has a rule, so g(kx + c) integrates too. */
const LINEAR_ARGUMENT_FUNCTIONS: ReadonlySet<MathFunction> = new Set<MathFunction>([
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'sinh',
  'cosh',
  'tanh',
  'asin',
  'acos',
  'atan',
  'asec',
  'acsc',
  'acot',
  'exp',
  'log',
  'ln',
  'log10',
  'log2',
]);

/**
 * Result of flattening a multiply tree into its constituent parts.
 * The constant accumulates all numeric scalar factors (unary signs included);
 * factors holds every other factor, whether or not it depends on the variable.
 */
interface FlattenedMultiply {
  constant: number;
  factors: ExpressionNode[];
}

/**
 * Recursively flatten a chain of multiplications into:
 *   - a single accumulated numeric constant
 *   - an array of non-constant factor nodes
 *
 * Example:
 *   flattenMultiply((-1 * cos(x)) * (2 * x))
 *   → { constant: -2, factors: [cos(x), x] }
 *
 * This is the key helper that enables the constant-multiple rule to work
 * even when constants are buried inside nested multiply trees produced
 * by integration-by-parts recursion.
 */
function flattenMultiply(expr: ExpressionNode): FlattenedMultiply {
  if (isConstantNode(expr)) {
    return { constant: Number(expr.value), factors: [] };
  }

  if (isUnaryOperatorNode(expr)) {
    const inner = flattenMultiply(expr.args[0]);
    return expr.op === '-' ? { constant: -inner.constant, factors: inner.factors } : inner;
  }

  if (isOperatorNode(expr) && expr.op === '*') {
    const leftFlat = flattenMultiply(expr.args[0]);
    const rightFlat = flattenMultiply(expr.args[1]);
    return {
      constant: leftFlat.constant * rightFlat.constant,
      factors: [...leftFlat.factors, ...rightFlat.factors],
    };
  }

  // Division by a constant: extract 1/c as the constant factor.
  // e.g. x^2/2 → { constant: 0.5, factors: [x^2] }
  if (isOperatorNode(expr) && expr.op === '/') {
    const numerator = expr.args[0];
    const denominator = expr.args[1];
    if (isConstantNode(denominator)) {
      const numFlat = flattenMultiply(numerator);
      return {
        constant: numFlat.constant / Number(denominator.value),
        factors: numFlat.factors,
      };
    }
  }

  // Anything that is not a constant, a signed term or a product is a factor
  return { constant: 1, factors: [expr] };
}

/**
 * Rebuild a product expression from a constant and a list of factors.
 * Returns a single ExpressionNode representing constant * f0 * f1 * ...
 *
 * Edge cases handled:
 *  - No factors and constant === 1  → ConstantNode(1)
 *  - Single factor, constant === 1  → the factor itself
 *  - Multiple factors               → left-associative multiply tree
 *  - constant !== 1                 → prepend the constant to the tree
 */
function buildProduct(constant: number, factors: ExpressionNode[]): ExpressionNode {
  if (factors.length === 0) {
    return createConstantNode(constant);
  }

  // Build left-associative product of all factors
  let product: ExpressionNode = factors[0]!;
  for (let i = 1; i < factors.length; i++) {
    product = createOperatorNode('*', 'multiply', [product, factors[i]!] as const);
  }

  if (constant === 1) return product;
  return createOperatorNode('*', 'multiply', [createConstantNode(constant), product] as const);
}

/**
 * Extract the power of a variable from an expression, if it is a simple power form.
 * Returns the exponent if the expression is of the form:
 *   x      → 1
 *   x^n    → n  (where n is a constant)
 *   1/x    → -1
 *   1/x^n  → -n
 *   c/x    → -1 (c is constant, extracted separately)
 *   c/x^n  → -n
 * Returns null if the expression is not a simple power of the variable.
 */
function extractVariablePower(
  expr: ExpressionNode,
  variable: string,
): { power: number; coefficient: number } | null {
  // x → power 1
  if (isSymbolNode(expr) && expr.name === variable) {
    return { power: 1, coefficient: 1 };
  }

  // x^n → power n
  if (
    isOperatorNode(expr) &&
    expr.op === '^' &&
    isSymbolNode(expr.args[0]) &&
    expr.args[0].name === variable &&
    isConstantNode(expr.args[1])
  ) {
    return { power: Number(expr.args[1].value), coefficient: 1 };
  }

  // c/x^n or c/x patterns
  if (isOperatorNode(expr) && expr.op === '/') {
    const numerator = expr.args[0];
    const denominator = expr.args[1];

    // 1/x → power -1
    if (isConstantNode(numerator) && isSymbolNode(denominator) && denominator.name === variable) {
      return { power: -1, coefficient: Number(numerator.value) };
    }

    // 1/x^n → power -n
    if (
      isConstantNode(numerator) &&
      isOperatorNode(denominator) &&
      denominator.op === '^' &&
      isSymbolNode(denominator.args[0]) &&
      denominator.args[0].name === variable &&
      isConstantNode(denominator.args[1])
    ) {
      return { power: -Number(denominator.args[1].value), coefficient: Number(numerator.value) };
    }
  }

  return null;
}

/**
 * Simplify a list of factors by combining powers of the integration variable.
 *
 * Example:
 *   [x^2, 1/x] → { constant: 1, simplified: x }
 *   (because x^2 * x^-1 = x^1)
 *
 * Factors that are not simple powers of the variable are left unchanged.
 * Returns a new constant multiplier and simplified factor list.
 */
function simplifyFactors(
  constant: number,
  factors: ExpressionNode[],
  variable: string,
): { constant: number; factors: ExpressionNode[] } {
  let combinedPower = 0;
  let combinedCoeff = 1;
  let hasPowerFactors = false;
  const nonPowerFactors: ExpressionNode[] = [];

  for (const factor of factors) {
    const powerInfo = extractVariablePower(factor, variable);
    if (powerInfo !== null) {
      combinedPower += powerInfo.power;
      combinedCoeff *= powerInfo.coefficient;
      hasPowerFactors = true;
    } else {
      nonPowerFactors.push(factor);
    }
  }

  if (!hasPowerFactors) {
    return { constant, factors };
  }

  const newConstant = constant * combinedCoeff;
  const newFactors = [...nonPowerFactors];

  // Rebuild the combined power as a single expression
  if (combinedPower === 0) {
    // x^0 = 1 — no variable factor needed
  } else if (combinedPower === 1) {
    newFactors.push(createSymbolNode(variable));
  } else {
    newFactors.push(
      createOperatorNode('^', 'pow', [
        createSymbolNode(variable),
        createConstantNode(combinedPower),
      ] as const),
    );
  }

  return { constant: newConstant, factors: newFactors };
}

/**
 * LIATE ranking for integration by parts heuristic.
 * Lower rank = better choice for u (differentiate it away).
 *
 * Ranks:
 *   0 – Logarithmic
 *   1 – Inverse trigonometric
 *   2 – Algebraic (polynomials, constants)
 *   3 – Trigonometric
 *   4 – Exponential / hyperbolic
 *
 * FIX: For multiply/divide nodes the old code used Math.min which caused
 * a product like (-1 * cos(x)) to rank as 2 (algebraic) instead of 3
 * (trig).  The correct behaviour is:
 *   • Ignore pure-constant factors (rank 2 from a numeric constant has no
 *     meaningful category — it is just a scalar).
 *   • Return the rank of the dominant non-constant sub-expression.
 *   • Fall back to 2 if all factors are constants.
 */
function liateRank(expr: ExpressionNode, variable: string): number {
  if (isFunctionNode(expr)) {
    const fn = expr.fn;
    if (fn === 'log' || fn === 'ln' || fn === 'log10' || fn === 'log2') return 0;
    if (
      fn === 'asin' ||
      fn === 'acos' ||
      fn === 'atan' ||
      fn === 'asec' ||
      fn === 'acsc' ||
      fn === 'acot'
    )
      return 1;
    if (
      fn === 'sin' ||
      fn === 'cos' ||
      fn === 'tan' ||
      fn === 'sec' ||
      fn === 'csc' ||
      fn === 'cot'
    )
      return 3;
    if (fn === 'exp' || fn === 'sinh' || fn === 'cosh' || fn === 'tanh') return 4;
  }

  if (isConstantNode(expr)) return 2; // treat constant as algebraic
  if (isSymbolNode(expr)) return 2; // variable = algebraic

  if (isOperatorNode(expr)) {
    // x^n where n is a constant → algebraic / polynomial
    if (expr.op === '^' && isSymbolNode(expr.args[0]) && isConstantNode(expr.args[1])) {
      return 2;
    }

    if (expr.op === '*') {
      // FIX: Flatten the entire multiply subtree and rank its non-constant
      // factors.  A product that contains only constants still ranks as
      // algebraic (2).
      const { factors } = flattenMultiply(expr);
      if (factors.length === 0) return 2;

      // Return the minimum rank among the non-constant factors.
      // "Minimum" because the factor with the lowest LIATE number is the one
      // that defines what category the whole product belongs to for the
      // purpose of choosing u.
      return Math.min(...factors.map((f) => liateRank(f, variable)));
    }

    if (expr.op === '/') {
      // For division nodes, rank based on the numerator and denominator
      // directly to avoid infinite recursion (flattenMultiply only handles
      // division by constants, so non-constant denominators would loop).
      const numRank = liateRank(expr.args[0], variable);
      const denRank = liateRank(expr.args[1], variable);
      return Math.min(numRank, denRank);
    }
  }

  return 2; // default: treat as algebraic
}

/**
 * Integration rule interface
 */
interface IntegrationRule {
  name: string;
  pattern: (expr: ExpressionNode, variable: string) => boolean;
  apply: (expr: ExpressionNode, variable: string) => ExpressionNode;
  priority: number;
}

/**
 * Integration engine with pattern matching
 */
class IntegrationEngine {
  private rules: IntegrationRule[] = [];

  constructor() {
    this.registerBuiltInRules();
  }

  private registerBuiltInRules() {
    // Constant rule: ∫k dx = kx + C for any variable-free k (numbers and other symbols)
    this.addRule({
      name: 'constant-rule',
      priority: 5,
      pattern: (expr, variable) => !containsVariable(expr, variable),
      apply: (_expr, variable) => {
        return createOperatorNode('*', 'multiply', [_expr, createSymbolNode(variable)] as const);
      },
    });

    // Variable rule: ∫x dx = x²/2 + C
    this.addRule({
      name: 'variable-rule',
      priority: 10,
      pattern: (expr, _variable) => {
        return isSymbolNode(expr) && expr.name === _variable;
      },
      apply: (_expr, variable) => {
        return createOperatorNode('/', 'divide', [
          createOperatorNode('^', 'pow', [
            createSymbolNode(variable),
            createConstantNode(2),
          ] as const),
          createConstantNode(2),
        ] as const);
      },
    });

    // Power rule: ∫x^n dx = x^(n+1)/(n+1) + C
    this.addRule({
      name: 'power-rule',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isOperatorNode(expr)) return false;
        if (expr.op !== '^') return false;

        const base = expr.args[0];
        const exponent = expr.args[1];
        if (!base || !exponent) return false;
        return isSymbolNode(base) && base.name === variable && isConstantNode(exponent);
      },
      apply: (expr, variable) => {
        const exponent = isOperatorNode(expr) ? expr.args[1] : undefined;
        if (!exponent || !isConstantNode(exponent)) {
          throw new Error('Power rule requires a constant exponent');
        }
        const n = Number(exponent.value);

        if (n === -1) {
          // Special case: ∫x^(-1) dx = ln|x| + C
          return createFunctionNode('log', [
            createFunctionNode('abs', [createSymbolNode(variable)]),
          ]);
        }

        // ∫x^n dx = x^(n+1)/(n+1)
        return createOperatorNode('/', 'divide', [
          createOperatorNode('^', 'pow', [
            createSymbolNode(variable),
            createConstantNode(n + 1),
          ] as const),
          createConstantNode(n + 1),
        ] as const);
      },
    });

    // Exponential rule: ∫e^x dx = e^x + C
    this.addRule({
      name: 'exponential-e',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'exp') return false;

        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (expr, _variable) => expr, // e^x integrates to itself
    });

    // Logarithm rule: ∫ln(x) dx = x*ln(x) - x + C
    this.addRule({
      name: 'logarithm',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        // Support both 'log' and 'ln' function names
        if (expr.fn !== 'log' && expr.fn !== 'ln') return false;

        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (expr, variable) => {
        // ∫ln(x) dx = x*ln(x) - x
        const x = createSymbolNode(variable);
        const lnX = expr; // Keep original log/ln function

        return createOperatorNode('-', 'subtract', [
          createOperatorNode('*', 'multiply', [x, lnX] as const),
          x,
        ] as const);
      },
    });

    // Logarithm with base 10: ∫log10(x) dx = x*log10(x) - x/ln(10)
    this.addRule({
      name: 'logarithm-base10',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'log10') return false;

        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (expr, variable) => {
        const x = createSymbolNode(variable);

        return createOperatorNode('-', 'subtract', [
          createOperatorNode('*', 'multiply', [x, expr] as const),
          createOperatorNode('/', 'divide', [
            x,
            createFunctionNode('log', [createConstantNode(10)]),
          ] as const),
        ] as const);
      },
    });

    // Logarithm with base 2: ∫log2(x) dx = x*log2(x) - x/ln(2)
    this.addRule({
      name: 'logarithm-base2',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'log2') return false;

        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (expr, variable) => {
        const x = createSymbolNode(variable);

        return createOperatorNode('-', 'subtract', [
          createOperatorNode('*', 'multiply', [x, expr] as const),
          createOperatorNode('/', 'divide', [
            x,
            createFunctionNode('log', [createConstantNode(2)]),
          ] as const),
        ] as const);
      },
    });

    // Exponential with constant base: ∫a^(kx+c) dx = a^(kx+c)/(k·ln(a)) + C
    this.addRule({
      name: 'exponential-constant-base',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isOperatorNode(expr) || expr.op !== '^') return false;
        const [base, exponent] = expr.args;
        if (containsVariable(base, variable)) return false;
        const a = numericValue(base);
        const k = linearSlope(exponent, variable);
        return a !== null && a > 0 && a !== 1 && k !== null && k !== 0;
      },
      apply: (expr, variable) => {
        if (!isOperatorNode(expr)) throw new Error('Exponential rule requires a power');
        const [base, exponent] = expr.args;
        const k = linearSlope(exponent, variable)!;
        const lnBase = createFunctionNode('log', [base]);
        return createOperatorNode('/', 'divide', [
          expr,
          k === 1
            ? lnBase
            : createOperatorNode('*', 'multiply', [createConstantNode(k), lnBase] as const),
        ] as const);
      },
    });

    // Power of an affine argument: ∫(kx+c)^n dx = (kx+c)^(n+1)/((n+1)k), or ln|kx+c|/k for n = −1
    this.addRule({
      name: 'affine-power-rule',
      priority: 9,
      pattern: (expr, variable) => {
        if (!isOperatorNode(expr) || expr.op !== '^') return false;
        const [base, exponent] = expr.args;
        if (containsVariable(exponent, variable)) return false;
        const k = linearSlope(base, variable);
        return k !== null && k !== 0 && numericValue(exponent) !== null;
      },
      apply: (expr, variable) => {
        if (!isOperatorNode(expr)) throw new Error('Affine-power rule requires a power');
        const [base, exponent] = expr.args;
        const k = linearSlope(base, variable)!;
        const n = numericValue(exponent)!;
        if (n === -1) {
          const lnAbs = createFunctionNode('log', [createFunctionNode('abs', [base])]);
          return k === 1
            ? lnAbs
            : createOperatorNode('/', 'divide', [lnAbs, createConstantNode(k)] as const);
        }
        return createOperatorNode('/', 'divide', [
          createOperatorNode('^', 'pow', [base, createConstantNode(n + 1)] as const),
          createConstantNode((n + 1) * k),
        ] as const);
      },
    });

    // Affine argument: ∫g(kx+c) dx = G(kx+c)/k, where G is the antiderivative of g
    this.addRule({
      name: 'affine-argument-rule',
      priority: 9,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr) || expr.args.length !== 1) return false;
        if (!LINEAR_ARGUMENT_FUNCTIONS.has(expr.fn)) return false;
        const arg = expr.args[0]!;
        if (isSymbolNode(arg)) return false;
        const k = linearSlope(arg, variable);
        return k !== null && k !== 0;
      },
      apply: (expr, variable) => {
        if (!isFunctionNode(expr)) throw new Error('Affine-argument rule requires a function');
        const arg = expr.args[0]!;
        const k = linearSlope(arg, variable)!;
        const outer = this.integrate(
          createFunctionNode(expr.fn, [createSymbolNode(variable)]),
          variable,
        );
        const composed = substituteVariable(outer, variable, arg);
        return k === 1
          ? composed
          : createOperatorNode('/', 'divide', [composed, createConstantNode(k)] as const);
      },
    });

    // Trigonometric rules
    this.addTrigRules();

    // Integration by parts for product forms: ∫u·dv = u·v − ∫v·du
    this.addIntegrationByParts();

    // Sum/Difference rule: ∫(f + g) dx = ∫f dx + ∫g dx
    // Constant multiple rule: ∫(c * f) dx = c * ∫f dx
    this.addLinearityRules();
  }

  private addTrigRules() {
    const trigRules: Array<{
      from: string;
      to: string | ((variable: string) => ExpressionNode);
      sign?: -1 | 1;
    }> = [
      { from: 'sin', to: 'cos', sign: -1 },
      { from: 'cos', to: 'sin', sign: 1 },
      {
        from: 'tan',
        to: (v) =>
          createFunctionNode('log', [
            createFunctionNode('abs', [createFunctionNode('sec', [createSymbolNode(v)])]),
          ]),
        sign: 1,
      },
      {
        from: 'sec',
        to: (v) =>
          createFunctionNode('log', [
            createFunctionNode('abs', [
              createOperatorNode('+', 'add', [
                createFunctionNode('sec', [createSymbolNode(v)]),
                createFunctionNode('tan', [createSymbolNode(v)]),
              ] as const),
            ]),
          ]),
        sign: 1,
      },
      {
        from: 'csc',
        to: (v) =>
          createFunctionNode('log', [
            createFunctionNode('abs', [
              createOperatorNode('+', 'add', [
                createFunctionNode('csc', [createSymbolNode(v)]),
                createFunctionNode('cot', [createSymbolNode(v)]),
              ] as const),
            ]),
          ]),
        sign: -1,
      },
      {
        from: 'cot',
        to: (v) =>
          createFunctionNode('log', [
            createFunctionNode('abs', [createFunctionNode('sin', [createSymbolNode(v)])]),
          ]),
        sign: 1,
      },
    ];

    for (const rule of trigRules) {
      this.addRule({
        name: `trig-${rule.from}`,
        priority: 10,
        pattern: (expr, variable) => {
          if (!isFunctionNode(expr)) return false;
          if (expr.fn !== rule.from) return false;

          const arg = expr.args[0];
          if (!arg) return false;
          return isSymbolNode(arg) && arg.name === variable;
        },
        apply: (_expr, variable) => {
          const resultFn =
            typeof rule.to === 'string'
              ? createFunctionNode(rule.to as MathFunction, [createSymbolNode(variable)])
              : rule.to(variable);

          return rule.sign === -1
            ? createOperatorNode('*', 'multiply', [createConstantNode(-1), resultFn] as const)
            : resultFn;
        },
      });
    }

    // Add hyperbolic function rules
    this.addRule({
      name: 'sinh-integral',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'sinh') return false;
        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (_expr, variable) => createFunctionNode('cosh', [createSymbolNode(variable)]),
    });

    this.addRule({
      name: 'cosh-integral',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'cosh') return false;
        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (_expr, variable) => createFunctionNode('sinh', [createSymbolNode(variable)]),
    });

    this.addRule({
      name: 'tanh-integral',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'tanh') return false;
        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (_expr, variable) =>
        createFunctionNode('log', [createFunctionNode('cosh', [createSymbolNode(variable)])]),
    });

    // Inverse trigonometric function rules
    this.addRule({
      name: 'asin-integral',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'asin') return false;
        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (_expr, variable) => {
        const x = createSymbolNode(variable);
        // ∫asin(x)dx = x*asin(x) + sqrt(1-x²)
        return createOperatorNode('+', 'add', [
          createOperatorNode('*', 'multiply', [x, _expr] as const),
          createFunctionNode('sqrt', [
            createOperatorNode('-', 'subtract', [
              createConstantNode(1),
              createOperatorNode('^', 'pow', [x, createConstantNode(2)] as const),
            ] as const),
          ]),
        ] as const);
      },
    });

    this.addRule({
      name: 'acos-integral',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'acos') return false;
        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (_expr, variable) => {
        const x = createSymbolNode(variable);
        // ∫acos(x)dx = x*acos(x) - sqrt(1-x²)
        return createOperatorNode('-', 'subtract', [
          createOperatorNode('*', 'multiply', [x, _expr] as const),
          createFunctionNode('sqrt', [
            createOperatorNode('-', 'subtract', [
              createConstantNode(1),
              createOperatorNode('^', 'pow', [x, createConstantNode(2)] as const),
            ] as const),
          ]),
        ] as const);
      },
    });

    this.addRule({
      name: 'atan-integral',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'atan') return false;
        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (_expr, variable) => {
        const x = createSymbolNode(variable);
        // ∫atan(x)dx = x*atan(x) - ln(1+x²)/2
        return createOperatorNode('-', 'subtract', [
          createOperatorNode('*', 'multiply', [x, _expr] as const),
          createOperatorNode('/', 'divide', [
            createFunctionNode('log', [
              createOperatorNode('+', 'add', [
                createConstantNode(1),
                createOperatorNode('^', 'pow', [x, createConstantNode(2)] as const),
              ] as const),
            ]),
            createConstantNode(2),
          ] as const),
        ] as const);
      },
    });

    this.addRule({
      name: 'asec-integral',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'asec') return false;
        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (_expr, variable) => {
        const x = createSymbolNode(variable);
        // ∫asec(x)dx = x*asec(x) - ln(x + sqrt(x²-1))
        return createOperatorNode('-', 'subtract', [
          createOperatorNode('*', 'multiply', [x, _expr] as const),
          createFunctionNode('log', [
            createOperatorNode('+', 'add', [
              x,
              createFunctionNode('sqrt', [
                createOperatorNode('-', 'subtract', [
                  createOperatorNode('^', 'pow', [x, createConstantNode(2)] as const),
                  createConstantNode(1),
                ] as const),
              ]),
            ] as const),
          ]),
        ] as const);
      },
    });

    this.addRule({
      name: 'acsc-integral',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'acsc') return false;
        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (_expr, variable) => {
        const x = createSymbolNode(variable);
        // ∫acsc(x)dx = x*acsc(x) + ln(x + sqrt(x²-1))
        return createOperatorNode('+', 'add', [
          createOperatorNode('*', 'multiply', [x, _expr] as const),
          createFunctionNode('log', [
            createOperatorNode('+', 'add', [
              x,
              createFunctionNode('sqrt', [
                createOperatorNode('-', 'subtract', [
                  createOperatorNode('^', 'pow', [x, createConstantNode(2)] as const),
                  createConstantNode(1),
                ] as const),
              ]),
            ] as const),
          ]),
        ] as const);
      },
    });

    this.addRule({
      name: 'acot-integral',
      priority: 10,
      pattern: (expr, variable) => {
        if (!isFunctionNode(expr)) return false;
        if (expr.fn !== 'acot') return false;
        const arg = expr.args[0];
        if (!arg) return false;
        return isSymbolNode(arg) && arg.name === variable;
      },
      apply: (_expr, variable) => {
        const x = createSymbolNode(variable);
        // ∫acot(x)dx = x*acot(x) + ln(1+x²)/2
        return createOperatorNode('+', 'add', [
          createOperatorNode('*', 'multiply', [x, _expr] as const),
          createOperatorNode('/', 'divide', [
            createFunctionNode('log', [
              createOperatorNode('+', 'add', [
                createConstantNode(1),
                createOperatorNode('^', 'pow', [x, createConstantNode(2)] as const),
              ] as const),
            ]),
            createConstantNode(2),
          ] as const),
        ] as const);
      },
    });
  }

  /**
   * Integration by parts: ∫u·dv = u·v − ∫v·du
   * Uses LIATE heuristic to choose u:
   *   L(og) > I(nverse trig) > A(lgebraic) > T(rig) > E(xponential)
   * The earlier category becomes u, the later becomes dv.
   *
   * FIX: The old pattern only matched when one rank ≤ 2 AND the other ≥ 3.
   * That fails for compound multiply nodes like (-1*cos(x))*(2*x) because
   * the ranks are 3 and 2 — condition satisfied — but rank comparison on
   * the raw node returned 2 for both.  We now use the fixed liateRank which
   * correctly ignores scalar constants when ranking a product.
   *
   * Additionally the pattern is relaxed: IBP is attempted whenever the two
   * factors have strictly DIFFERENT ranks (not just one ≤ 2 and other ≥ 3).
   * This covers L*T, L*E, I*T, I*E, A*T, A*E cases.
   */
  private addIntegrationByParts() {
    this.addRule({
      name: 'integration-by-parts',
      // Lower priority than basic rules so they are tried first
      priority: 3,
      pattern: (expr, variable) => {
        if (!isOperatorNode(expr) || expr.op !== '*') return false;

        // Flatten the multiply tree to extract the real factors. By parts runs on exactly two
        // factors, both variable-dependent: variable-free factors are pulled out first by the
        // constant-multiple rule, and three or more variable factors are declined because
        // u·dv with a single u and dv cannot represent them.
        const { factors } = flattenMultiply(expr);
        if (factors.length !== 2) return false;
        const varFactors = factors.filter((f) => containsVariable(f, variable));
        if (varFactors.length !== 2) return false;

        // Pair up: try the first two variable factors
        const leftRank = liateRank(varFactors[0]!, variable);
        const rightRank = liateRank(varFactors[1]!, variable);

        // IBP is useful when the two primary factors have different LIATE ranks
        // (i.e. one can be differentiated away while the other can be integrated)
        return leftRank !== rightRank;
      },
      apply: (expr, variable) => {
        const { constant, factors } = flattenMultiply(expr);
        const varFactors = factors.filter((f) => containsVariable(f, variable));

        // Choose u (lower rank) and dv (higher rank) from the first two variable factors
        const leftRank = liateRank(varFactors[0]!, variable);
        const rightRank = liateRank(varFactors[1]!, variable);
        const [u, dv] =
          leftRank <= rightRank
            ? [varFactors[0]!, varFactors[1]!]
            : [varFactors[1]!, varFactors[0]!];

        const ibpResult = this.applyIBP(u, dv, variable, 0);

        // Re-apply the overall constant factor (scalar extracted from the tree)
        if (constant === 1) return ibpResult;
        return createOperatorNode('*', 'multiply', [
          createConstantNode(constant),
          ibpResult,
        ] as const);
      },
    });
  }

  /**
   * Recursively apply integration by parts: ∫u·dv = u·v − ∫v·du
   * @param depth - current recursion depth; prevents infinite loops
   */
  private applyIBP(
    u: ExpressionNode,
    dv: ExpressionNode,
    variable: string,
    depth: number,
  ): ExpressionNode {
    if (depth > 4) {
      throw new Error('Integration by parts exceeded maximum depth');
    }

    // v = ∫dv
    const v = this.integrate(dv, variable);
    // du = d(u)/dx
    const du = differentiate(u, variable);

    // u·v
    const uv = createOperatorNode('*', 'multiply', [u, v] as const);

    // Early exit: if du = 0 then ∫u dv = u*v (u was a constant, shouldn't happen
    // but guard against it).
    if (isConstantNode(du) && Number(du.value) === 0) {
      return uv;
    }

    // Build v·du and try to integrate it.
    // Key insight: before recursing, flatten the product v*du and extract any
    // scalar constants.  This ensures that a product like (-cos(x)) * (2*x)
    // — which arises after the first IBP step for x^2*sin(x) — gets handled
    // by the constant-multiple rule before IBP is attempted again.
    const vduRaw = flattenMultiply(createOperatorNode('*', 'multiply', [v, du] as const));

    // Simplify by combining powers of the variable.
    // e.g. x^2 * (1/x) → x (from IBP of x*ln(x): v=x²/2, du=1/x)
    const vduFlat = simplifyFactors(vduRaw.constant, vduRaw.factors, variable);

    let integralVdu: ExpressionNode;

    try {
      if (vduFlat.constant === 0) {
        // v*du is identically zero
        return uv;
      }

      if (vduFlat.factors.length === 0) {
        // v*du reduces to a plain constant → ∫c dx = c*x
        integralVdu = createOperatorNode('*', 'multiply', [
          createConstantNode(vduFlat.constant),
          createSymbolNode(variable),
        ] as const);
      } else {
        // Rebuild the product with the extracted constant and try integration.
        // The constant-multiple rule (priority 2) or IBP rule (priority 3) will
        // handle the result.  Pass depth+1 into IBP via the patched apply closure.
        const vduExpr = buildProduct(vduFlat.constant, vduFlat.factors);

        const ibpRule = this.rules.find((r) => r.name === 'integration-by-parts');
        if (ibpRule) {
          const origApply = ibpRule.apply;
          ibpRule.apply = (e, v2) => {
            const { constant: c2, factors: fs2 } = flattenMultiply(e);
            const varFs = fs2.filter((f) => containsVariable(f, v2));
            const lR = liateRank(varFs[0]!, v2);
            const rR = liateRank(varFs[1]!, v2);
            const [u2, dv2] = lR <= rR ? [varFs[0]!, varFs[1]!] : [varFs[1]!, varFs[0]!];
            const ibpRes = this.applyIBP(u2, dv2, v2, depth + 1);
            if (c2 === 1) return ibpRes;
            return createOperatorNode('*', 'multiply', [createConstantNode(c2), ibpRes] as const);
          };
          try {
            integralVdu = this.integrate(vduExpr, variable);
          } finally {
            ibpRule.apply = origApply;
          }
        } else {
          integralVdu = this.integrate(
            createOperatorNode('*', 'multiply', [v, du] as const),
            variable,
          );
        }
      }
    } catch (error) {
      throw new Error(
        'Cannot integrate expression (integration by parts failed). Try numerical integration instead.',
        { cause: error },
      );
    }

    // u·v − ∫v·du
    return createOperatorNode('-', 'subtract', [uv, integralVdu] as const);
  }

  private addLinearityRules() {
    // Sum rule: ∫(f + g) dx = ∫f dx + ∫g dx
    this.addRule({
      name: 'sum-rule',
      priority: 1,
      pattern: (expr, _variable) => isOperatorNode(expr) && expr.op === '+',
      apply: (expr, variable) => {
        if (!isOperatorNode(expr)) throw new Error('Sum rule requires an operator node');
        const [left, right] = expr.args;

        return createOperatorNode('+', 'add', [
          this.integrate(left, variable),
          this.integrate(right, variable),
        ] as const);
      },
    });

    // Difference rule: ∫(f - g) dx = ∫f dx - ∫g dx
    this.addRule({
      name: 'difference-rule',
      priority: 1,
      pattern: (expr, _variable) => isOperatorNode(expr) && expr.op === '-',
      apply: (expr, variable) => {
        if (!isOperatorNode(expr)) throw new Error('Difference rule requires an operator node');
        const [left, right] = expr.args;

        return createOperatorNode('-', 'subtract', [
          this.integrate(left, variable),
          this.integrate(right, variable),
        ] as const);
      },
    });

    /**
     * Constant multiple rule: ∫(c * f) dx = c * ∫f dx
     *
     * FIX: The old rule only matched when the direct left or right child was a
     * ConstantNode.  That missed cases produced by IBP such as:
     *   (-1 * cos(x)) * (2 * x)
     * where neither direct child is a ConstantNode.
     *
     * The rule uses flattenMultiply to pull every variable-free factor (numeric
     * scalars at any depth, signs, and other symbols or expressions without the
     * variable) out of the multiply tree, integrates the product of the
     * variable-dependent factors, and multiplies the result back by all of them.
     */
    this.addRule({
      name: 'constant-multiple-rule',
      priority: 2,
      pattern: (expr, variable) => {
        if (!isOperatorNode(expr)) return false;
        if (expr.op !== '*') return false;

        const { constant, factors } = flattenMultiply(expr);

        // Rule applies when something variable-free can be pulled out AND at least one
        // variable-dependent factor remains.
        const varCount = factors.filter((f) => containsVariable(f, variable)).length;
        if (varCount === 0) return false;
        return constant !== 1 || varCount < factors.length;
      },
      apply: (expr, variable) => {
        const { constant, factors } = flattenMultiply(expr);
        const varFactors = factors.filter((f) => containsVariable(f, variable));
        const freeFactors = factors.filter((f) => !containsVariable(f, variable));

        return createOperatorNode('*', 'multiply', [
          buildProduct(constant, freeFactors),
          this.integrate(buildProduct(1, varFactors), variable),
        ] as const);
      },
    });
  }

  addRule(rule: IntegrationRule) {
    this.rules.push(rule);
  }

  integrate(integrand: ExpressionNode, variable: string): ExpressionNode {
    const expr = normalizeIntegrand(integrand, variable);

    // Check for special (non-elementary) functions that have symbolic representations.
    // Returns a result node when the integral resolves to a named special function,
    // or throws when no representation exists at all.
    const specialResult = this.handleSpecialFunctions(expr, variable);
    if (specialResult !== null) {
      return specialResult;
    }

    // Try each rule in priority order (highest priority first)
    const sortedRules = [...this.rules].sort((a, b) => b.priority - a.priority);

    for (const rule of sortedRules) {
      if (rule.pattern(expr, variable)) {
        return rule.apply(expr, variable);
      }
    }

    // No rule matched
    throw new Error(
      `Cannot integrate expression (no matching rule). Try numerical integration instead.`,
    );
  }

  /**
   * Handle expressions whose integrals are named special functions.
   *
   * Returns an ExpressionNode representing the special-function result when
   * the integrand is a recognised non-elementary form.
   *
   * Returns null when the expression is not a known special-function form
   * (letting normal rule matching proceed).
   *
   * Throws when a non-elementary form is detected but has no implemented
   * special-function representation.
   *
   * Recognised forms:
   *   ∫ sin(x)/x dx  = Si(x)   — Sine Integral
   *   ∫ cos(x)/x dx  = Ci(x)   — Cosine Integral
   *   ∫ 1/ln(x) dx  = li(x)   — Logarithmic Integral (a principal value across x = 1)
   *   ∫ exp(−a·x²) dx = √π/(2√a)·erf(√a·x), a > 0  — Error Function
   *   ∫ exp(a·x²) dx, a > 0, is (√π/(2√a))·erfi(√a·x); erfi is not a supported
   *   function, so this form throws
   */
  private handleSpecialFunctions(expr: ExpressionNode, variable: string): ExpressionNode | null {
    // Gaussian integrands exp(c·x²): erf for c < 0, erfi (unsupported) for c > 0
    if (isFunctionNode(expr) && expr.fn === 'exp' && expr.args.length === 1) {
      const { constant: c, factors } = flattenMultiply(expr.args[0]!);
      const square = factors.length === 1 ? factors[0]! : null;
      if (
        square !== null &&
        isOperatorNode(square) &&
        square.op === '^' &&
        isSymbolNode(square.args[0]) &&
        square.args[0].name === variable &&
        isConstantNode(square.args[1]) &&
        square.args[1].value === 2 &&
        Number.isFinite(c) &&
        c !== 0
      ) {
        if (c > 0) {
          throw new Error(
            `∫exp(${c === 1 ? '' : `${c}·`}${variable}²) needs the imaginary error function erfi, ` +
              `which is not expressible in elementary functions and not supported. ` +
              `Use numerical integration instead.`,
          );
        }
        const a = -c;
        const x = createSymbolNode(variable);
        const sqrtPi = createFunctionNode('sqrt', [createSymbolNode('pi')]);
        const coefficient = createOperatorNode('/', 'divide', [
          sqrtPi,
          createConstantNode(a === 1 ? 2 : 2 * Math.sqrt(a)),
        ] as const);
        const erfArg =
          a === 1
            ? x
            : createOperatorNode('*', 'multiply', [createConstantNode(Math.sqrt(a)), x] as const);
        return createOperatorNode('*', 'multiply', [
          coefficient,
          createFunctionNode('erf', [erfArg]),
        ] as const);
      }
    }

    // Division-based special functions
    if (isOperatorNode(expr) && expr.op === '/') {
      const numerator = expr.args[0];
      const denominator = expr.args[1];
      if (!numerator || !denominator) return null;

      // ∫ sin(x)/x dx = Si(x)  — Sine Integral
      if (
        isFunctionNode(numerator) &&
        numerator.fn === 'sin' &&
        isSymbolNode(denominator) &&
        denominator.name === variable
      ) {
        const sinArg = numerator.args[0];
        if (sinArg && isSymbolNode(sinArg) && sinArg.name === variable) {
          return createFunctionNode('Si', [createSymbolNode(variable)]);
        }
      }

      // ∫ cos(x)/x dx = Ci(x)  — Cosine Integral
      if (
        isFunctionNode(numerator) &&
        numerator.fn === 'cos' &&
        isSymbolNode(denominator) &&
        denominator.name === variable
      ) {
        const cosArg = numerator.args[0];
        if (cosArg && isSymbolNode(cosArg) && cosArg.name === variable) {
          return createFunctionNode('Ci', [createSymbolNode(variable)]);
        }
      }

      // ∫ 1/ln(x) dx = li(x)  — Logarithmic Integral
      if (
        isConstantNode(numerator) &&
        numerator.value === 1 &&
        isFunctionNode(denominator) &&
        (denominator.fn === 'log' || denominator.fn === 'ln')
      ) {
        const logArg = denominator.args[0];
        if (logArg && isSymbolNode(logArg) && logArg.name === variable) {
          return createFunctionNode('li', [createSymbolNode(variable)]);
        }
      }
    }

    return null;
  }
}

// Global integration engine instance
const engine = new IntegrationEngine();

/**
 * Integrate an expression symbolically.
 * @param expression - Expression string or AST to integrate
 * @param variable   - Variable to integrate with respect to (default: 'x')
 * @returns Integrated expression as AST
 * @throws Error when no elementary anti-derivative exists
 */
export function integrate(expression: string | ExpressionNode, variable = 'x'): ExpressionNode {
  const expr = typeof expression === 'string' ? parse(expression) : expression;

  try {
    return engine.integrate(expr, variable);
  } catch (error) {
    throw new Error(
      `Cannot integrate expression: ${Error.isError(error) ? error.message : 'Unknown error'}`,
      { cause: error },
    );
  }
}

/**
 * Definite integral — symbolic first, cross-checked against adaptive quadrature.
 *
 * In `'symbolic'` mode, F(b) − F(a) from the antiderivative is valid only when F is continuous
 * on [a, b]. The integrand is therefore also integrated by `integrateAuto`, which splits the
 * interval at interior singularities (poles, points where the integrand is undefined). The exact
 * symbolic value is returned when both agree; otherwise the quadrature value is returned.
 *
 * `integrateAuto` reports `converged: false` whenever it reaches its depth cap, which also
 * happens on smooth integrands (√(1−x²) on [−1, 1], sin(50x) on [0, 100]), so non-convergence
 * alone is not divergence. The integral throws as divergent when the quadrature value is not
 * finite or a quadrature warning says the integral diverges (an interior pole); it throws as
 * not evaluable when quadrature did not converge and its error estimate exceeds
 * 1e-6 · max(1, |value|).
 *
 * @param expression  - Expression to integrate
 * @param variable    - Variable to integrate with respect to
 * @param lowerBound  - Lower bound of integration
 * @param upperBound  - Upper bound of integration
 * @param method      - 'symbolic' tries symbolic first; 'numerical' forces composite Simpson
 * @returns Numerical value of the definite integral
 * @throws Error whose message says the integral diverges when it diverges on [a, b], or that
 *   it could not be evaluated to tolerance when quadrature fails to settle
 */
export function integrateDefinite(
  expression: string | ExpressionNode,
  variable: string,
  lowerBound: number,
  upperBound: number,
  method: 'symbolic' | 'numerical' = 'symbolic',
): number {
  if (method === 'numerical') {
    return numericalIntegrate(expression, variable, lowerBound, upperBound);
  }

  const expr = typeof expression === 'string' ? parse(expression) : expression;
  const symbolic = symbolicDefinite(expr, variable, lowerBound, upperBound);

  let quadrature: IntegrationResult;
  try {
    quadrature = integrateAuto(expr, variable, lowerBound, upperBound);
  } catch (error) {
    throw new Error(
      `The integral diverges or cannot be evaluated on [${lowerBound}, ${upperBound}]: ${
        Error.isError(error) ? error.message : 'unknown error'
      }`,
      { cause: error },
    );
  }

  const { value, converged, warnings } = quadrature;
  if (!Number.isFinite(value)) {
    throw new Error(`The integral diverges on [${lowerBound}, ${upperBound}]`);
  }
  // An interior pole can leave F(b) − F(a) finite (ln|x| on [−1, 1] gives 0), so the
  // divergence verdict comes before the symbolic value is trusted.
  if (!converged && warnings.some((w) => /diverge/i.test(w))) {
    throw new Error(
      `The integral diverges on [${lowerBound}, ${upperBound}] (${warnings.join('; ')})`,
    );
  }
  const tolerance = 1e-6 * Math.max(1, Math.abs(value));
  if (symbolic !== null && Math.abs(symbolic - value) <= tolerance) {
    return symbolic;
  }
  if (!converged) {
    if (!(quadrature.error <= 1e-6 * Math.max(1, Math.abs(value)))) {
      throw new Error(
        `The integral could not be evaluated to tolerance on [${lowerBound}, ${upperBound}] (${warnings.join('; ')})`,
      );
    }
  }
  return value;
}

/** True when expr calls fn anywhere. */
function containsFunction(expr: ExpressionNode, fn: MathFunction): boolean {
  if (isConstantNode(expr) || isSymbolNode(expr)) return false;
  if (isFunctionNode(expr) && expr.fn === fn) return true;
  return expr.args?.some((a) => containsFunction(a, fn)) ?? false;
}

/**
 * F(b) − F(a) from the symbolic antiderivative, or `null` when there is none, it calls erf,
 * or either value is not finite.
 */
function symbolicDefinite(
  expr: ExpressionNode,
  variable: string,
  lowerBound: number,
  upperBound: number,
): number | null {
  let antiderivative: ExpressionNode;
  try {
    antiderivative = engine.integrate(expr, variable);
  } catch {
    return null;
  }
  // The evaluator's erf is the A&S 7.1.26 approximation (|error| <= 1.5e-7); quadrature is more accurate.
  if (containsFunction(antiderivative, 'erf')) return null;
  const at = (x: number): number => {
    const result = evaluate(antiderivative, { variables: { [variable]: x } });
    return result.success ? Number(result.value) : Number.NaN;
  };
  const difference = at(upperBound) - at(lowerBound);
  return Number.isFinite(difference) ? difference : null;
}

/**
 * Numerical integration using Simpson's Rule (composite).
 * @param expression - Expression to integrate
 * @param variable   - Variable to integrate with respect to
 * @param a          - Lower bound
 * @param b          - Upper bound
 * @param n          - Number of intervals (must be even, default: 1000)
 * @returns Numerical approximation of the integral
 */
function numericalIntegrate(
  expression: string | ExpressionNode,
  variable: string,
  a: number,
  b: number,
  n = 1000,
): number {
  // Ensure n is even
  if (n % 2 !== 0) n++;

  const h = (b - a) / n;
  let sum = 0;

  const expr = typeof expression === 'string' ? parse(expression) : expression;

  for (let i = 0; i <= n; i++) {
    const x = a + i * h;
    const result = evaluate(expr, { variables: { [variable]: x } });

    if (!result.success) {
      throw new Error(`Failed to evaluate at ${variable} = ${x}`);
    }

    const fx = Number(result.value);

    if (i === 0 || i === n) {
      sum += fx;
    } else if (i % 2 === 1) {
      sum += 4 * fx;
    } else {
      sum += 2 * fx;
    }
  }

  return (h / 3) * sum;
}

/**
 * Convert an AST node to a human-readable infix string.
 * Useful for debugging and for displaying results to the user.
 */
export function astToString(node: ExpressionNode): string {
  if (isConstantNode(node)) {
    return String(node.value);
  }

  if (isSymbolNode(node)) {
    return node.name;
  }

  if (isUnaryOperatorNode(node)) {
    const operandStr = astToString(node.args[0]);
    return `${node.op}(${operandStr})`;
  }

  if (isOperatorNode(node)) {
    const left = node.args[0];
    const right = node.args[1];
    if (!left || !right) return String(node);
    const leftStr = astToString(left);
    const rightStr = astToString(right);

    if (node.op === '^') {
      return `(${leftStr})^(${rightStr})`;
    }

    return `(${leftStr} ${node.op} ${rightStr})`;
  }

  if (isFunctionNode(node)) {
    return `${node.fn}(${node.args.map(astToString).join(', ')})`;
  }

  return String(node);
}
