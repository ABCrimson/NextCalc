/**
 * Symbolic Simplification Engine
 *
 * Provides comprehensive algebraic simplification and manipulation:
 * - expand(): Expand algebraic expressions
 * - factor(): Factor polynomials
 * - simplify(): General simplification with identity rules
 * - substitute(): Variable substitution
 *
 * All transformations are immutable and preserve mathematical equivalence.
 */

import { gcd } from '../number-theory';
import type {
  ExpressionNode,
  FunctionNode,
  Operator,
  OperatorNode,
  UnaryOperatorNode,
} from '../parser/ast';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isRelationalNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import { containsVariable } from './ast-walk';

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Extract numeric value from constant node
 */
function getNumericValue(node: ExpressionNode): number | null {
  if (!isConstantNode(node)) return null;
  const value = node.value;
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  return null;
}

// ============================================================================
// EXACT CONSTANTS: rationals for integer constants and constant fractions
// ============================================================================

/** An exact rational `num/den`, always with `den > 0` and `gcd(|num|, den) = 1`. */
interface Rational {
  readonly num: bigint;
  readonly den: bigint;
}

/**
 * The value of a constant subexpression: an exact Rational when it is built from
 * integer constants, a float as soon as a non-integer float constant takes part.
 */
type Coefficient = Rational | number;

const ZERO: Rational = { num: 0n, den: 1n };
const ONE: Rational = { num: 1n, den: 1n };
const MINUS_ONE: Rational = { num: -1n, den: 1n };
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
/** Largest |exponent| folded exactly; a larger one folds to a float. */
const MAX_EXACT_EXPONENT = 1024n;

function bigintGcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

/** `num/den` in lowest terms with the sign on the numerator; `den` must not be 0. */
function rational(num: bigint, den: bigint): Rational {
  const sign = den < 0n ? -1n : 1n;
  const divisor = bigintGcd(num, den);
  return { num: (sign * num) / divisor, den: (sign * den) / divisor };
}

function isSafe(value: bigint): boolean {
  return value >= -MAX_SAFE && value <= MAX_SAFE;
}

function toFloat(c: Coefficient): number {
  if (typeof c === 'number') return c;
  const num = Number(c.num);
  const den = Number(c.den);
  if (Number.isFinite(num) && Number.isFinite(den)) return num / den;
  // A part beyond the double range: take a 64-bit bigint quotient, then scale by 2^-shift.
  const sign = c.num < 0n ? -1 : 1;
  const magnitude = c.num < 0n ? -c.num : c.num;
  const shift = c.den.toString(2).length - magnitude.toString(2).length + 64;
  const quotient =
    shift >= 0 ? (magnitude << BigInt(shift)) / c.den : magnitude / (c.den << BigInt(-shift));
  const half = Math.trunc(shift / 2);
  return sign * Number(quotient) * 2 ** -half * 2 ** -(shift - half);
}

function isZero(c: Coefficient): boolean {
  return typeof c === 'number' ? c === 0 : c.num === 0n;
}

function isOne(c: Coefficient): boolean {
  return typeof c === 'number' ? c === 1 : c.num === 1n && c.den === 1n;
}

function signOf(c: Coefficient): number {
  if (typeof c === 'number') return Math.sign(c);
  return c.num > 0n ? 1 : c.num < 0n ? -1 : 0;
}

function negate(c: Coefficient): Coefficient {
  return typeof c === 'number' ? -c : { num: -c.num, den: c.den };
}

function addCoefficients(a: Coefficient, b: Coefficient): Coefficient {
  if (typeof a === 'number' || typeof b === 'number') return toFloat(a) + toFloat(b);
  return rational(a.num * b.den + b.num * a.den, a.den * b.den);
}

function multiplyCoefficients(a: Coefficient, b: Coefficient): Coefficient {
  if (typeof a === 'number' || typeof b === 'number') return toFloat(a) * toFloat(b);
  return rational(a.num * b.num, a.den * b.den);
}

/** `a / b`, or null when `b` is zero. */
function divideCoefficients(a: Coefficient, b: Coefficient): Coefficient | null {
  if (isZero(b)) return null;
  if (typeof a === 'number' || typeof b === 'number') return toFloat(a) / toFloat(b);
  return rational(a.num * b.den, a.den * b.num);
}

/** `a % b` with JavaScript's truncating sign rule, or null when `b` is zero. */
function moduloCoefficients(a: Coefficient, b: Coefficient): Coefficient | null {
  if (isZero(b)) return null;
  if (typeof a === 'number' || typeof b === 'number') return toFloat(a) % toFloat(b);
  // Over the common denominator a.den·b.den, a % b = (A % B) / (a.den·b.den).
  return rational((a.num * b.den) % (b.num * a.den), a.den * b.den);
}

/**
 * `base ^ exponent`: exact for a rational base and an integer exponent up to
 * MAX_EXACT_EXPONENT, a float otherwise. `0 ^ negative` is the float Infinity.
 */
function powerCoefficients(base: Coefficient, exponent: Coefficient): Coefficient {
  if (
    typeof base !== 'number' &&
    typeof exponent !== 'number' &&
    exponent.den === 1n &&
    exponent.num <= MAX_EXACT_EXPONENT &&
    exponent.num >= -MAX_EXACT_EXPONENT &&
    !(base.num === 0n && exponent.num < 0n)
  ) {
    const e = exponent.num;
    return e >= 0n
      ? rational(base.num ** e, base.den ** e)
      : rational(base.den ** -e, base.num ** -e);
  }
  return toFloat(base) ** toFloat(exponent);
}

/** Fold `left op right` for two constants; null when the divisor of `/` or `%` is zero. */
function foldConstants(op: Operator, left: Coefficient, right: Coefficient): Coefficient | null {
  switch (op) {
    case '+':
      return addCoefficients(left, right);
    case '-':
      return addCoefficients(left, negate(right));
    case '*':
      return multiplyCoefficients(left, right);
    case '/':
      return divideCoefficients(left, right);
    case '%':
      return moduloCoefficients(left, right);
    case '^':
      return powerCoefficients(left, right);
  }
}

/**
 * The constant a node denotes: a safe-integer or bigint ConstantNode, a constant
 * fraction `p/q` (nested or signed), or a float ConstantNode. Null for anything
 * else, and for a fraction whose divisor is zero.
 */
function coefficientOf(node: ExpressionNode): Coefficient | null {
  if (isConstantNode(node)) {
    const value = node.value;
    if (typeof value === 'bigint') return { num: value, den: 1n };
    if (typeof value !== 'number') return null;
    return Number.isSafeInteger(value) ? { num: BigInt(value), den: 1n } : value;
  }
  if (isUnaryOperatorNode(node) && (node.op === '-' || node.op === '+')) {
    const inner = coefficientOf(node.args[0]);
    if (inner === null) return null;
    return node.op === '-' ? negate(inner) : inner;
  }
  if (isOperatorNode(node) && node.op === '/') {
    const num = coefficientOf(node.args[0]);
    const den = num === null ? null : coefficientOf(node.args[1]);
    return num === null || den === null ? null : divideCoefficients(num, den);
  }
  return null;
}

/**
 * The node for a constant: an integer ConstantNode when the denominator is 1,
 * `p / q` (sign on p) for a proper fraction, and a float ConstantNode for a float
 * or for a fraction whose parts leave the safe-integer range.
 */
function constantNodeOf(c: Coefficient): ExpressionNode {
  if (typeof c === 'number') return createConstantNode(c);
  if (c.den === 1n) return createConstantNode(Number(c.num));
  if (!isSafe(c.num) || !isSafe(c.den)) return createConstantNode(toFloat(c));
  return createOperatorNode('/', 'divide', [
    createConstantNode(Number(c.num)),
    createConstantNode(Number(c.den)),
  ] as const);
}

/**
 * Check if two AST nodes are structurally equal
 */
export function astEquals(a: ExpressionNode, b: ExpressionNode): boolean {
  if (a.type !== b.type) return false;

  if (isConstantNode(a) && isConstantNode(b)) {
    return a.value === b.value;
  }

  if (isSymbolNode(a) && isSymbolNode(b)) {
    return a.name === b.name;
  }

  if (isOperatorNode(a) && isOperatorNode(b)) {
    return a.op === b.op && astEquals(a.args[0], b.args[0]) && astEquals(a.args[1], b.args[1]);
  }

  if (isUnaryOperatorNode(a) && isUnaryOperatorNode(b)) {
    return a.op === b.op && astEquals(a.args[0], b.args[0]);
  }

  if (isFunctionNode(a) && isFunctionNode(b)) {
    if (a.fn !== b.fn || a.args.length !== b.args.length) return false;
    return a.args.every((arg, i) => {
      const bArg = b.args[i];
      return bArg && astEquals(arg, bArg);
    });
  }

  if (isRelationalNode(a) && isRelationalNode(b)) {
    return a.op === b.op && astEquals(a.args[0], b.args[0]) && astEquals(a.args[1], b.args[1]);
  }

  return false;
}

/** An operator node whose operator is known to be `Op`. */
type OperatorWith<Op extends Operator> = OperatorNode & { readonly op: Op };

/**
 * Check if expression is a power operation
 */
function isPower(node: ExpressionNode): node is OperatorWith<'^'> {
  return isOperatorNode(node) && node.op === '^';
}

/**
 * Check if expression is multiplication
 */
function isMultiplication(node: ExpressionNode): node is OperatorWith<'*'> {
  return isOperatorNode(node) && node.op === '*';
}

/**
 * Check if expression is addition
 */
function isAddition(node: ExpressionNode): node is OperatorWith<'+'> {
  return isOperatorNode(node) && node.op === '+';
}

/**
 * Check if expression is subtraction
 */
function isSubtraction(node: ExpressionNode): node is OperatorWith<'-'> {
  return isOperatorNode(node) && node.op === '-';
}

// ============================================================================
// SIMPLIFY: General Simplification
// ============================================================================

/**
 * Simplify an expression using algebraic rules
 *
 * Applies the following simplifications:
 * - Constant folding: 2 + 3 → 5, exact for integer constants and constant
 *   fractions (1/3 + 1/6 → 1/2, printed as the quotient node `1 / 2`); a float
 *   constant makes the fold a float (0.5 + 1/4 → 0.75)
 * - A constant zero divisor leaves the quotient unfolded: x/0 and 5 % 0 stay as
 *   they are (no throw); evaluating them still reports the division by zero
 * - Identity rules: x + 0 → x, x * 1 → x, x * 0 → 0
 * - Power rules: x^0 → 1, x^1 → x
 * - Combine like terms: 2x + 3x → 5x
 * - Trigonometric identities: sin²(x) + cos²(x) → 1
 * - Fraction simplification: x²/x → x
 *
 * @param expr - Expression to simplify
 * @returns Simplified expression
 *
 * @example
 * ```typescript
 * const expr = parse("2 + 3 * 0");
 * const simplified = simplify(expr); // → 2
 * ```
 */
export function simplify(expr: ExpressionNode): ExpressionNode {
  // Apply simplification rules recursively until no changes.
  // simplifyOnce always returns a new object when it makes a change,
  // so we can compare by reference first, then fall back to structural equality.
  let current = expr;
  let previous: ExpressionNode | null = null;
  let iterations = 0;
  const maxIterations = 100; // Prevent infinite loops

  while (!previous || !astEquals(current, previous)) {
    if (iterations++ > maxIterations) {
      throw new Error('Simplification exceeded maximum iterations');
    }
    previous = current;
    current = simplifyOnce(current);
  }

  return current;
}

/**
 * Single pass simplification
 */
function simplifyOnce(expr: ExpressionNode): ExpressionNode {
  // Base cases
  if (isConstantNode(expr) || isSymbolNode(expr)) {
    return expr;
  }

  if (isUnaryOperatorNode(expr)) {
    return simplifyUnaryOperator(expr);
  }

  if (isOperatorNode(expr)) {
    return simplifyOperator(expr);
  }

  if (isFunctionNode(expr)) {
    return simplifyFunction(expr);
  }

  return expr;
}

/**
 * Simplify unary operator nodes
 *
 * Folds unary minus applied directly to a constant into the constant itself
 * (-(3) → -3, -(1/3) → -1/3) so that downstream rules see a plain constant.
 * For non-constant operands the operand is simplified recursively and the unary
 * node is preserved.
 */
function simplifyUnaryOperator(node: UnaryOperatorNode): ExpressionNode {
  const operand = simplifyOnce(node.args[0]);

  if (node.op === '-') {
    // Constant folding: -(3) → -3
    const value = coefficientOf(operand);
    if (value !== null) {
      return constantNodeOf(negate(value));
    }
    // Preserve as unary minus with simplified operand
    return createUnaryOperatorNode('-', node.fn, [operand] as const);
  }

  if (node.op === '+') {
    // Unary plus is a no-op: +(x) → x
    return operand;
  }

  // Unknown unary op — return with simplified operand
  return createUnaryOperatorNode(node.op, node.fn, [operand] as const);
}

/**
 * Simplify operator nodes
 */
function simplifyOperator(node: OperatorNode): ExpressionNode {
  const [left, right] = node.args;
  const leftSimp = simplifyOnce(left);
  const rightSimp = simplifyOnce(right);

  const leftConst = coefficientOf(leftSimp);
  const rightConst = coefficientOf(rightSimp);

  // Constant folding: 2 + 3 → 5, 1/3 + 1/6 → 1/2. A zero divisor keeps the node.
  if (leftConst !== null && rightConst !== null) {
    const folded = foldConstants(node.op, leftConst, rightConst);
    return folded === null
      ? createOperatorNode(node.op, node.fn, [leftSimp, rightSimp] as const)
      : constantNodeOf(folded);
  }

  // At most one side is constant here; the helpers apply identity rules to it.
  const leftVal = leftConst === null ? null : toFloat(leftConst);
  const rightVal = rightConst === null ? null : toFloat(rightConst);

  switch (node.op) {
    case '+':
      return simplifyAddition(leftSimp, rightSimp, leftVal, rightVal);
    case '-':
      return simplifySubtraction(leftSimp, rightSimp, leftVal, rightVal);
    case '*':
      return simplifyMultiplication(leftSimp, rightSimp, leftVal, rightVal);
    case '/':
      return simplifyDivision(leftSimp, rightSimp, leftVal, rightVal);
    case '^':
      return simplifyPower(leftSimp, rightSimp, leftVal, rightVal);
    case '%':
      return simplifyModulo(leftSimp, rightSimp, leftVal, rightVal);
    default:
      return createOperatorNode(node.op, node.fn, [leftSimp, rightSimp] as const);
  }
}

/**
 * Simplify addition
 */
function simplifyAddition(
  left: ExpressionNode,
  right: ExpressionNode,
  leftVal: number | null,
  rightVal: number | null,
): ExpressionNode {
  // Identity: 0 + x = x
  if (leftVal === 0) return right;

  // Identity: x + 0 = x
  if (rightVal === 0) return left;

  // Combine like terms: 2x + 3x = 5x
  const combined = combineLikeTerms(left, right, '+');
  if (combined) return combined;

  const node = createOperatorNode('+', 'add', [left, right] as const);
  return collectSum(node) ?? node;
}

/**
 * Simplify subtraction
 */
function simplifySubtraction(
  left: ExpressionNode,
  right: ExpressionNode,
  leftVal: number | null,
  rightVal: number | null,
): ExpressionNode {
  // Identity: x - 0 = x
  if (rightVal === 0) return left;

  // Identity: 0 - x = -x
  if (leftVal === 0) {
    return createOperatorNode('*', 'multiply', [createConstantNode(-1), right] as const);
  }

  // Self-cancellation: x - x = 0
  if (astEquals(left, right)) {
    return createConstantNode(0);
  }

  const node = createOperatorNode('-', 'subtract', [left, right] as const);
  return collectSum(node) ?? node;
}

/**
 * Simplify multiplication
 */
function simplifyMultiplication(
  left: ExpressionNode,
  right: ExpressionNode,
  leftVal: number | null,
  rightVal: number | null,
): ExpressionNode {
  // Zero property: 0 * x = 0
  if (leftVal === 0 || rightVal === 0) {
    return createConstantNode(0);
  }

  // Identity: 1 * x = x
  if (leftVal === 1) return right;

  // Identity: x * 1 = x
  if (rightVal === 1) return left;

  // Negation: -1 * x = -x (simplified form)
  if (leftVal === -1) {
    return createOperatorNode('*', 'multiply', [createConstantNode(-1), right] as const);
  }

  if (rightVal === -1) {
    return createOperatorNode('*', 'multiply', [createConstantNode(-1), left] as const);
  }

  // Combine powers: x^a * x^b = x^(a+b)
  const powerCombined = combinePowers(left, right);
  if (powerCombined) return powerCombined;

  const node = createOperatorNode('*', 'multiply', [left, right] as const);
  return collectProduct(node) ?? node;
}

/**
 * Simplify division
 */
function simplifyDivision(
  left: ExpressionNode,
  right: ExpressionNode,
  leftVal: number | null,
  rightVal: number | null,
): ExpressionNode {
  // A constant zero divisor: x/0 has no simpler form, so the quotient stays as it is.
  if (rightVal === 0) return createOperatorNode('/', 'divide', [left, right] as const);

  // Identity: 0 / x = 0 (x ≠ 0)
  if (leftVal === 0) return createConstantNode(0);

  // Identity: x / 1 = x
  if (rightVal === 1) return left;

  // Self-cancellation: x / x = 1
  if (astEquals(left, right)) {
    return createConstantNode(1);
  }

  // Cancel common factors: x^a / x^b = x^(a-b)
  const cancelled = cancelDivision(left, right);
  if (cancelled) return cancelled;

  const node = createOperatorNode('/', 'divide', [left, right] as const);
  return collectProduct(node) ?? node;
}

/**
 * Simplify exponentiation
 */
function simplifyPower(
  base: ExpressionNode,
  exponent: ExpressionNode,
  baseVal: number | null,
  expVal: number | null,
): ExpressionNode {
  // Identity: x^0 = 1
  if (expVal === 0) return createConstantNode(1);

  // Identity: x^1 = x
  if (expVal === 1) return base;

  // Identity: 0^x = 0 (x > 0)
  if (baseVal === 0 && expVal !== null && expVal > 0) {
    return createConstantNode(0);
  }

  // Identity: 1^x = 1
  if (baseVal === 1) return createConstantNode(1);

  // Power of power. (x^a)^b = x^(a*b) holds for every real x where the left side
  // is defined when b is an integer or a is not an even integer. For an even
  // integer a and a non-integer b, x^a = |x|^a, so (x^a)^b = |x|^(a*b), which is
  // x^(a*b) again when a*b is an even integer.
  if (isPower(base)) {
    const [innerBase, innerExp] = base.args;
    const innerExpConst = coefficientOf(innerExp);
    const innerExpVal = innerExpConst === null ? null : toFloat(innerExpConst);
    const outerIsInteger = expVal !== null && Number.isInteger(expVal);
    const innerIsEvenInteger =
      innerExpVal !== null && Number.isInteger(innerExpVal) && innerExpVal % 2 === 0;
    const expConst = coefficientOf(exponent);

    if (innerExpConst !== null && expConst !== null) {
      const product = multiplyCoefficients(innerExpConst, expConst);
      const productVal = toFloat(product);
      const productIsEvenInteger = Number.isInteger(productVal) && productVal % 2 === 0;
      const foldedBase =
        outerIsInteger || !innerIsEvenInteger || productIsEvenInteger
          ? innerBase
          : createFunctionNode('abs', [innerBase]);
      if (isOne(product)) return foldedBase;
      return createOperatorNode('^', 'pow', [foldedBase, constantNodeOf(product)] as const);
    }

    if (outerIsInteger || (innerExpVal !== null && !innerIsEvenInteger)) {
      return createOperatorNode('^', 'pow', [
        innerBase,
        createOperatorNode('*', 'multiply', [innerExp, exponent] as const),
      ] as const);
    }
  }

  return createOperatorNode('^', 'pow', [base, exponent] as const);
}

/**
 * Simplify modulo
 */
function simplifyModulo(
  left: ExpressionNode,
  right: ExpressionNode,
  leftVal: number | null,
  rightVal: number | null,
): ExpressionNode {
  // A constant zero divisor: x % 0 has no simpler form, so the remainder stays as it is.
  if (rightVal === 0) return createOperatorNode('%', 'modulo', [left, right] as const);

  // Identity: 0 % x = 0 (x ≠ 0)
  if (leftVal === 0) return createConstantNode(0);

  return createOperatorNode('%', 'modulo', [left, right] as const);
}

/**
 * Simplify function nodes
 */
function simplifyFunction(node: FunctionNode): ExpressionNode {
  // Simplify arguments first
  const simplifiedArgs = node.args.map(simplifyOnce);

  // Trigonometric identities
  if (node.fn === 'sin' || node.fn === 'cos' || node.fn === 'tan') {
    // sin(0) = 0, cos(0) = 1, tan(0) = 0
    const arg = simplifiedArgs[0];
    if (!arg) return createFunctionNode(node.fn, simplifiedArgs);
    const argVal = getNumericValue(arg);

    if (argVal === 0) {
      if (node.fn === 'sin' || node.fn === 'tan') {
        return createConstantNode(0);
      }
      if (node.fn === 'cos') {
        return createConstantNode(1);
      }
    }
  }

  // sqrt(x^2) = |x| (simplified to x for algebraic purposes)
  if (node.fn === 'sqrt') {
    const arg = simplifiedArgs[0];
    if (arg && isPower(arg)) {
      const base = arg.args[0];
      const exp = arg.args[1];
      if (base && exp) {
        const expVal = getNumericValue(exp);
        if (expVal === 2) {
          return createFunctionNode('abs', [base]);
        }
      }
    }
  }

  // abs(c) = |c| for a numeric constant (exact for a fraction); abs(-x) = abs(x)
  if (node.fn === 'abs') {
    const arg = simplifiedArgs[0];
    const argConst = arg ? coefficientOf(arg) : null;
    if (argConst !== null) {
      return constantNodeOf(
        typeof argConst === 'number'
          ? Math.abs(argConst)
          : { num: argConst.num < 0n ? -argConst.num : argConst.num, den: argConst.den },
      );
    }
    if (arg && isMultiplication(arg)) {
      const left = arg.args[0];
      const right = arg.args[1];
      if (left && right) {
        const leftVal = getNumericValue(left);
        if (leftVal === -1) {
          return createFunctionNode('abs', [right]);
        }
      }
    }
  }

  // log(1) = 0, log(e) = 1 (for natural log)
  if (node.fn === 'log') {
    const arg = simplifiedArgs[0];
    if (arg) {
      const argVal = getNumericValue(arg);
      if (argVal === 1) return createConstantNode(0);
    }
  }

  // exp(0) = 1
  if (node.fn === 'exp') {
    const arg = simplifiedArgs[0];
    if (arg) {
      const argVal = getNumericValue(arg);
      if (argVal === 0) return createConstantNode(1);
    }
  }

  return createFunctionNode(node.fn, simplifiedArgs);
}

/**
 * Combine like terms: 2x + 3x = 5x
 */
function combineLikeTerms(
  left: ExpressionNode,
  right: ExpressionNode,
  op: '+' | '-',
): ExpressionNode | null {
  // Extract coefficient and variable part
  const leftTerm = extractTerm(left);
  const rightTerm = extractTerm(right);

  if (!leftTerm || !rightTerm) return null;

  // Check if variable parts match
  if (leftTerm.variable && rightTerm.variable) {
    if (!astEquals(leftTerm.variable, rightTerm.variable)) return null;

    // Combine coefficients
    const newCoeff =
      op === '+'
        ? leftTerm.coefficient + rightTerm.coefficient
        : leftTerm.coefficient - rightTerm.coefficient;

    if (newCoeff === 0) return createConstantNode(0);
    if (newCoeff === 1) return leftTerm.variable;

    return createOperatorNode('*', 'multiply', [
      createConstantNode(newCoeff),
      leftTerm.variable,
    ] as const);
  }

  return null;
}

/**
 * Extract term structure: coefficient * variable
 */
function extractTerm(
  expr: ExpressionNode,
): { coefficient: number; variable: ExpressionNode | null } | null {
  if (isConstantNode(expr)) {
    const val = getNumericValue(expr);
    return val !== null ? { coefficient: val, variable: null } : null;
  }

  if (isMultiplication(expr)) {
    const [left, right] = expr.args;
    const leftVal = getNumericValue(left);

    if (leftVal !== null) {
      return { coefficient: leftVal, variable: right };
    }

    const rightVal = getNumericValue(right);
    if (rightVal !== null) {
      return { coefficient: rightVal, variable: left };
    }
  }

  return { coefficient: 1, variable: expr };
}

/**
 * Combine powers: x^a * x^b = x^(a+b)
 */
function combinePowers(left: ExpressionNode, right: ExpressionNode): ExpressionNode | null {
  // x * x = x^2
  if (astEquals(left, right)) {
    return createOperatorNode('^', 'pow', [left, createConstantNode(2)] as const);
  }

  // x^a * x^b = x^(a+b)
  if (isPower(left) && isPower(right)) {
    const [leftBase, leftExp] = left.args;
    const [rightBase, rightExp] = right.args;

    if (astEquals(leftBase, rightBase)) {
      const newExp = simplifyOnce(createOperatorNode('+', 'add', [leftExp, rightExp] as const));
      return createOperatorNode('^', 'pow', [leftBase, newExp] as const);
    }
  }

  // x^a * x = x^(a+1)
  if (isPower(left)) {
    const [leftBase, leftExp] = left.args;
    if (astEquals(leftBase, right)) {
      const newExp = simplifyOnce(
        createOperatorNode('+', 'add', [leftExp, createConstantNode(1)] as const),
      );
      return createOperatorNode('^', 'pow', [leftBase, newExp] as const);
    }
  }

  // x * x^b = x^(1+b)
  if (isPower(right)) {
    const [rightBase, rightExp] = right.args;
    if (astEquals(left, rightBase)) {
      const newExp = simplifyOnce(
        createOperatorNode('+', 'add', [createConstantNode(1), rightExp] as const),
      );
      return createOperatorNode('^', 'pow', [rightBase, newExp] as const);
    }
  }

  return null;
}

/**
 * Cancel common factors in division: x^a / x^b = x^(a-b)
 */
function cancelDivision(
  numerator: ExpressionNode,
  denominator: ExpressionNode,
): ExpressionNode | null {
  // x / x = 1 (already handled in simplifyDivision)

  // x^a / x = x^(a-1)
  if (isPower(numerator)) {
    const [numBase, numExp] = numerator.args;
    if (astEquals(numBase, denominator)) {
      const newExp = simplifyOnce(
        createOperatorNode('-', 'subtract', [numExp, createConstantNode(1)] as const),
      );
      const expVal = getNumericValue(newExp);
      if (expVal === 0) return createConstantNode(1);
      if (expVal === 1) return numBase;
      return createOperatorNode('^', 'pow', [numBase, newExp] as const);
    }
  }

  // x / x^b = x^(1-b)
  if (isPower(denominator)) {
    const [denBase, denExp] = denominator.args;
    if (astEquals(numerator, denBase)) {
      const newExp = simplifyOnce(
        createOperatorNode('-', 'subtract', [createConstantNode(1), denExp] as const),
      );
      const expVal = getNumericValue(newExp);
      if (expVal === 0) return createConstantNode(1);
      if (expVal === 1) return denBase;
      return createOperatorNode('^', 'pow', [denBase, newExp] as const);
    }
  }

  // x^a / x^b = x^(a-b)
  if (isPower(numerator) && isPower(denominator)) {
    const [numBase, numExp] = numerator.args;
    const [denBase, denExp] = denominator.args;

    if (astEquals(numBase, denBase)) {
      const newExp = simplifyOnce(createOperatorNode('-', 'subtract', [numExp, denExp] as const));
      const expVal = getNumericValue(newExp);
      if (expVal === 0) return createConstantNode(1);
      if (expVal === 1) return numBase;
      return createOperatorNode('^', 'pow', [numBase, newExp] as const);
    }
  }

  return null;
}

// ============================================================================
// N-ARY COLLECTION: like terms in sums, like factors in products
// ============================================================================

/** One signed term of a flattened sum: `coefficient · rest`, or a number when `rest` is null. */
interface SumTerm {
  coefficient: Coefficient;
  rest: ExpressionNode | null;
}

/**
 * Split a term into its constant coefficient and the remaining factor (null for
 * a constant): `3*x → 3·x`, `2*x/3 → 2/3·x`, `-(x/6) → -1/6·x`.
 */
function splitCoefficient(node: ExpressionNode): SumTerm {
  const value = coefficientOf(node);
  if (value !== null) return { coefficient: value, rest: null };

  if (isUnaryOperatorNode(node)) {
    const inner = splitCoefficient(node.args[0]);
    return node.op === '-' ? { coefficient: negate(inner.coefficient), rest: inner.rest } : inner;
  }

  if (isMultiplication(node)) {
    const [left, right] = node.args;
    const leftConst = coefficientOf(left);
    if (leftConst !== null) {
      const inner = splitCoefficient(right);
      return { coefficient: multiplyCoefficients(leftConst, inner.coefficient), rest: inner.rest };
    }
    const rightConst = coefficientOf(right);
    if (rightConst !== null) {
      const inner = splitCoefficient(left);
      return { coefficient: multiplyCoefficients(rightConst, inner.coefficient), rest: inner.rest };
    }
  }

  if (isOperatorNode(node) && node.op === '/') {
    const divisor = coefficientOf(node.args[1]);
    if (divisor !== null) {
      const inner = splitCoefficient(node.args[0]);
      const coefficient = divideCoefficients(inner.coefficient, divisor);
      if (coefficient !== null) return { coefficient, rest: inner.rest };
    }
  }

  return { coefficient: ONE, rest: node };
}

/** Flatten a chain of `+`, `-` and unary minus into signed terms. */
function flattenSum(node: ExpressionNode, negated: boolean, out: SumTerm[]): void {
  if (isAddition(node) || isSubtraction(node)) {
    flattenSum(node.args[0], negated, out);
    flattenSum(node.args[1], isSubtraction(node) ? !negated : negated, out);
    return;
  }
  if (isUnaryOperatorNode(node)) {
    flattenSum(node.args[0], node.op === '-' ? !negated : negated, out);
    return;
  }
  const term = splitCoefficient(node);
  out.push(negated ? { coefficient: negate(term.coefficient), rest: term.rest } : term);
}

/**
 * `c · rest` in the engine's usual shape: a constant, `rest`, `c * rest`, or for
 * an exact fraction p/q the quotient `rest / q` or `(p * rest) / q`.
 */
function scaledTerm(coefficient: Coefficient, rest: ExpressionNode | null): ExpressionNode {
  if (rest === null) return constantNodeOf(coefficient);
  if (isOne(coefficient)) return rest;
  if (
    typeof coefficient !== 'number' &&
    coefficient.den !== 1n &&
    isSafe(coefficient.num) &&
    isSafe(coefficient.den)
  ) {
    const numerator =
      coefficient.num === 1n
        ? rest
        : createOperatorNode('*', 'multiply', [
            createConstantNode(Number(coefficient.num)),
            rest,
          ] as const);
    return createOperatorNode('/', 'divide', [
      numerator,
      createConstantNode(Number(coefficient.den)),
    ] as const);
  }
  return createOperatorNode('*', 'multiply', [constantNodeOf(coefficient), rest] as const);
}

/**
 * Collect like terms across a whole sum: `1 + x - x → 1`, `2x + 3x - x → 4x`,
 * `2 + x + 3 → x + 5`, `x/3 + x/6 → x/2`. Coefficients add exactly while they
 * are rationals. Terms keep the order of their first occurrence and the folded
 * constant goes last. Returns null when nothing combines, so a sum with
 * distinct terms keeps its shape.
 */
function collectSum(node: ExpressionNode): ExpressionNode | null {
  const terms: SumTerm[] = [];
  flattenSum(node, false, terms);

  let constant: Coefficient = ZERO;
  let constantCount = 0;
  const groups: { coefficient: Coefficient; rest: ExpressionNode }[] = [];
  for (const term of terms) {
    const rest = term.rest;
    if (rest === null) {
      constant = addCoefficients(constant, term.coefficient);
      constantCount++;
      continue;
    }
    const group = groups.find((g) => astEquals(g.rest, rest));
    if (group) group.coefficient = addCoefficients(group.coefficient, term.coefficient);
    else groups.push({ coefficient: term.coefficient, rest });
  }

  if (groups.length + Math.min(constantCount, 1) >= terms.length) return null;

  let result: ExpressionNode | null = null;
  for (const group of groups) {
    if (!isZero(group.coefficient)) result = appendTerm(result, group.coefficient, group.rest);
  }
  if (!isZero(constant) || result === null) result = appendTerm(result, constant, null);
  return result;
}

/** `sum ± |c|·rest`, or just `c·rest` when the sum is still empty. */
function appendTerm(
  sum: ExpressionNode | null,
  coefficient: Coefficient,
  rest: ExpressionNode | null,
): ExpressionNode {
  if (sum === null) return scaledTerm(coefficient, rest);
  return signOf(coefficient) < 0
    ? createOperatorNode('-', 'subtract', [sum, scaledTerm(negate(coefficient), rest)] as const)
    : createOperatorNode('+', 'add', [sum, scaledTerm(coefficient, rest)] as const);
}

/** A flattened product: a constant coefficient times `base^exponent` factors. */
interface ProductParts {
  /**
   * Product of the constants in the numerator divided by those in the
   * denominator (with the sign of unary minuses): exact while every constant is
   * an integer or a constant fraction.
   */
  coefficient: Coefficient;
  /** Number of constants folded into `coefficient`. */
  numbers: number;
  factors: { base: ExpressionNode; exponent: Coefficient }[];
}

/**
 * Flatten a chain of `*`, `/` and unary minus. `sign` is 1 in a numerator and -1
 * in a denominator. Returns false when a constant divisor is zero.
 */
function flattenProduct(node: ExpressionNode, sign: 1 | -1, parts: ProductParts): boolean {
  const value = coefficientOf(node);
  if (value !== null) {
    if (sign === 1) {
      parts.coefficient = multiplyCoefficients(parts.coefficient, value);
    } else {
      const quotient = divideCoefficients(parts.coefficient, value);
      if (quotient === null) return false;
      parts.coefficient = quotient;
    }
    parts.numbers++;
    return true;
  }
  if (isMultiplication(node)) {
    return flattenProduct(node.args[0], sign, parts) && flattenProduct(node.args[1], sign, parts);
  }
  if (isOperatorNode(node) && node.op === '/') {
    return (
      flattenProduct(node.args[0], sign, parts) &&
      flattenProduct(node.args[1], sign === 1 ? -1 : 1, parts)
    );
  }
  if (isUnaryOperatorNode(node) && node.op === '-') {
    parts.coefficient = negate(parts.coefficient);
    return flattenProduct(node.args[0], sign, parts);
  }
  if (isPower(node)) {
    const exponent = coefficientOf(node.args[1]);
    if (exponent !== null) {
      parts.factors.push({
        base: node.args[0],
        exponent: sign === 1 ? exponent : negate(exponent),
      });
      return true;
    }
  }
  parts.factors.push({ base: node, exponent: sign === 1 ? ONE : MINUS_ONE });
  return true;
}

/** Product of `nodes` as a left-nested `*` chain; null when empty. */
function productOf(nodes: readonly ExpressionNode[]): ExpressionNode | null {
  let result: ExpressionNode | null = null;
  for (const n of nodes) {
    result = result === null ? n : createOperatorNode('*', 'multiply', [result, n] as const);
  }
  return result;
}

/**
 * Collect like factors across a whole product or quotient: `x*y/x → y`,
 * `2*(1+x)/(1+x)^4 → 2/(1+x)^3`, `2*x*3 → 6*x`, `6*x/4 → 3*x/2`. Exponents of
 * equal bases are added and factors whose exponent reaches zero cancel (as
 * `x/x → 1` does, for a non-zero x). Constants fold into one exact rational
 * coefficient p/q in lowest terms (`x/49*49 → x`, `(1/2)*x → x/2`), printed as
 * `p * … / (q * …)`; once a non-integer float constant takes part the
 * coefficient is one float. Returns null when nothing combines.
 */
function collectProduct(node: ExpressionNode): ExpressionNode | null {
  const parts: ProductParts = { coefficient: ONE, numbers: 0, factors: [] };
  if (!flattenProduct(node, 1, parts)) return null;

  const groups: { base: ExpressionNode; exponent: Coefficient }[] = [];
  for (const factor of parts.factors) {
    const group = groups.find((g) => astEquals(g.base, factor.base));
    if (group) group.exponent = addCoefficients(group.exponent, factor.exponent);
    else groups.push({ ...factor });
  }

  const coefficient = parts.coefficient;
  const isFraction = typeof coefficient !== 'number' && coefficient.den !== 1n;
  if (groups.length >= parts.factors.length && parts.numbers <= 1 && !isFraction) return null;
  if (isZero(coefficient)) return createConstantNode(0);

  // The numerator and denominator constants: p and q of an exact coefficient
  // whose parts are safe integers, otherwise one float with q = 1.
  let num = toFloat(coefficient);
  let den = 1;
  if (typeof coefficient !== 'number' && isSafe(coefficient.num) && isSafe(coefficient.den)) {
    num = Number(coefficient.num);
    den = Number(coefficient.den);
  }

  const power = (base: ExpressionNode, exponent: Coefficient): ExpressionNode =>
    isOne(exponent)
      ? base
      : createOperatorNode('^', 'pow', [base, constantNodeOf(exponent)] as const);
  const numeratorFactors = groups
    .filter((g) => signOf(g.exponent) > 0)
    .map((g) => power(g.base, g.exponent));
  const denominator = productOf([
    ...(den !== 1 ? [createConstantNode(den)] : []),
    ...groups.filter((g) => signOf(g.exponent) < 0).map((g) => power(g.base, negate(g.exponent))),
  ]);

  const product = productOf(numeratorFactors);
  const numerator =
    product === null
      ? createConstantNode(num)
      : num === 1
        ? product
        : createOperatorNode('*', 'multiply', [createConstantNode(num), product] as const);

  const result =
    denominator === null
      ? numerator
      : createOperatorNode('/', 'divide', [numerator, denominator] as const);
  return astEquals(result, node) ? null : result;
}

// ============================================================================
// EXPAND: Algebraic Expansion
// ============================================================================

/**
 * Expand algebraic expressions
 *
 * Applies distributive property to expand products:
 * - (a + b) * c → a*c + b*c
 * - (a + b) * (c + d) → a*c + a*d + b*c + b*d
 * - (a + b)^2 → a^2 + 2*a*b + b^2
 * - (a + b)^n → binomial expansion for small n
 *
 * @param expr - Expression to expand
 * @returns Expanded expression
 *
 * @example
 * ```typescript
 * const expr = parse("(x + 1) * (x - 1)");
 * const expanded = expand(expr); // → x^2 - 1
 * ```
 */
export function expand(expr: ExpressionNode): ExpressionNode {
  // Base cases
  if (isConstantNode(expr) || isSymbolNode(expr)) {
    return expr;
  }

  if (isFunctionNode(expr)) {
    return createFunctionNode(expr.fn, expr.args.map(expand));
  }

  if (isOperatorNode(expr)) {
    const [left, right] = expr.args;
    const leftExp = expand(left);
    const rightExp = expand(right);

    switch (expr.op) {
      case '*':
        return expandMultiplication(leftExp, rightExp);
      case '^':
        return expandPower(leftExp, rightExp);
      default:
        return createOperatorNode(expr.op, expr.fn, [leftExp, rightExp] as const);
    }
  }

  return expr;
}

/**
 * Expand multiplication: (a + b) * (c + d) → a*c + a*d + b*c + b*d
 */
function expandMultiplication(left: ExpressionNode, right: ExpressionNode): ExpressionNode {
  // (a + b) * c → a*c + b*c
  if (isAddition(left)) {
    const a = left.args[0];
    const b = left.args[1];
    if (a && b) {
      const ac = expand(createOperatorNode('*', 'multiply', [a, right] as const));
      const bc = expand(createOperatorNode('*', 'multiply', [b, right] as const));
      return simplify(createOperatorNode('+', 'add', [ac, bc] as const));
    }
  }

  // a * (b + c) → a*b + a*c
  if (isAddition(right)) {
    const b = right.args[0];
    const c = right.args[1];
    if (b && c) {
      const ab = expand(createOperatorNode('*', 'multiply', [left, b] as const));
      const ac = expand(createOperatorNode('*', 'multiply', [left, c] as const));
      return simplify(createOperatorNode('+', 'add', [ab, ac] as const));
    }
  }

  // (a - b) * c → a*c - b*c
  if (isSubtraction(left)) {
    const a = left.args[0];
    const b = left.args[1];
    if (a && b) {
      const ac = expand(createOperatorNode('*', 'multiply', [a, right] as const));
      const bc = expand(createOperatorNode('*', 'multiply', [b, right] as const));
      return simplify(createOperatorNode('-', 'subtract', [ac, bc] as const));
    }
  }

  // a * (b - c) → a*b - a*c
  if (isSubtraction(right)) {
    const b = right.args[0];
    const c = right.args[1];
    if (b && c) {
      const ab = expand(createOperatorNode('*', 'multiply', [left, b] as const));
      const ac = expand(createOperatorNode('*', 'multiply', [left, c] as const));
      return simplify(createOperatorNode('-', 'subtract', [ab, ac] as const));
    }
  }

  return createOperatorNode('*', 'multiply', [left, right] as const);
}

/**
 * Expand power: (a + b)^n → binomial expansion
 */
function expandPower(base: ExpressionNode, exponent: ExpressionNode): ExpressionNode {
  const expVal = getNumericValue(exponent);

  // Only expand for small positive integer exponents
  if (expVal === null || expVal < 0 || expVal > 10 || !Number.isInteger(expVal)) {
    return createOperatorNode('^', 'pow', [base, exponent] as const);
  }

  if (expVal === 0) return createConstantNode(1);
  if (expVal === 1) return base;

  // Expand (a + b)^n or (a - b)^n
  if (isAddition(base) || isSubtraction(base)) {
    const isAdd = isAddition(base);
    const a = base.args[0];
    const b = base.args[1];

    if (!a || !b) {
      return createOperatorNode('^', 'pow', [base, exponent] as const);
    }

    // Binomial expansion: sum of C(n, k) * a^(n-k) * b^k
    let result: ExpressionNode = createConstantNode(0);

    for (let k = 0; k <= expVal; k++) {
      const coeff = binomialCoefficient(expVal, k);
      const aPower = expVal - k;
      const bPower = k;

      let term: ExpressionNode = createConstantNode(coeff);

      // Multiply by a^(n-k)
      if (aPower > 0) {
        const aTerm =
          aPower === 1
            ? a
            : createOperatorNode('^', 'pow', [a, createConstantNode(aPower)] as const);
        term = createOperatorNode('*', 'multiply', [term, aTerm] as const);
      }

      // Multiply by b^k (with sign for subtraction)
      if (bPower > 0) {
        let bTerm =
          bPower === 1
            ? b
            : createOperatorNode('^', 'pow', [b, createConstantNode(bPower)] as const);

        // Alternate sign for (a - b)^n
        if (!isAdd && bPower % 2 === 1) {
          bTerm = createOperatorNode('*', 'multiply', [createConstantNode(-1), bTerm] as const);
        }

        term = createOperatorNode('*', 'multiply', [term, bTerm] as const);
      }

      result = createOperatorNode('+', 'add', [result, term] as const);
    }

    return simplify(result);
  }

  // Expand x^n as x * x * ... * x (for small n)
  if (expVal <= 3) {
    let result = base;
    for (let i = 1; i < expVal; i++) {
      result = expandMultiplication(result, base);
    }
    return simplify(result);
  }

  return createOperatorNode('^', 'pow', [base, exponent] as const);
}

/**
 * Calculate binomial coefficient C(n, k)
 */
function binomialCoefficient(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;

  let result = 1;
  for (let i = 1; i <= k; i++) {
    result = (result * (n - i + 1)) / i;
  }

  return Math.round(result);
}

// ============================================================================
// FACTOR: Polynomial Factorization
// ============================================================================

/**
 * Factor a polynomial expression
 *
 * Attempts to factor expressions into products:
 * - Greatest common factor: 2x + 4 → 2(x + 2)
 * - Difference of squares: x^2 - 4 → (x - 2)(x + 2)
 * - Quadratic: x^2 + 5x + 6 → (x + 2)(x + 3)
 * - Sum/difference of cubes: x^3 - 8 → (x - 2)(x^2 + 2x + 4)
 *
 * @param expr - Expression to factor
 * @param variable - Variable to factor with respect to (default: 'x')
 * @returns Factored expression
 *
 * @example
 * ```typescript
 * const expr = parse("x^2 - 1");
 * const factored = factor(expr, 'x'); // → (x - 1)(x + 1)
 * ```
 */
export function factor(expr: ExpressionNode, variable = 'x'): ExpressionNode {
  // Simplify first
  const simplified = simplify(expr);

  // Try different factoring strategies
  const gcf = factorGCF(simplified, variable);
  if (gcf) return gcf;

  const diffSquares = factorDifferenceOfSquares(simplified, variable);
  if (diffSquares) return diffSquares;

  const quadratic = factorQuadratic(simplified, variable);
  if (quadratic) return quadratic;

  // Cannot factor further
  return simplified;
}

/**
 * Factor out greatest common factor
 * Implements full GCF extraction with polynomial term analysis
 */
function factorGCF(expr: ExpressionNode, variable: string): ExpressionNode | null {
  // Collect all terms in the expression
  const terms = collectTerms(expr, variable);
  if (terms === null || terms.length < 2) return null;

  // Find GCF of all numeric coefficients
  const coefficients = terms.map((t) => Math.abs(t.coefficient)).filter((c) => c !== 0);
  if (coefficients.length === 0) return null;

  const gcfCoeff = coefficients.reduce((a, b) => gcd(a, b));
  if (gcfCoeff <= 1) {
    // No numeric GCF, check for variable factor
    const minPower = findMinVariablePower(terms, variable);
    if (minPower <= 0) return null;

    // Factor out x^minPower
    const factored = terms.map((t) => ({
      ...t,
      variablePower: t.variablePower - minPower,
    }));

    const remainingExpr = termsToExpression(factored, variable);
    const gcfExpr =
      minPower === 1
        ? createSymbolNode(variable)
        : createOperatorNode('^', 'pow', [
            createSymbolNode(variable),
            createConstantNode(minPower),
          ] as const);

    return createOperatorNode('*', 'multiply', [gcfExpr, remainingExpr] as const);
  }

  // Find minimum variable power
  const minPower = findMinVariablePower(terms, variable);

  // Factor out GCF coefficient and variable power
  const factored = terms.map((t) => ({
    coefficient: t.coefficient / gcfCoeff,
    variablePower: t.variablePower - Math.max(0, minPower),
  }));

  const remainingExpr = termsToExpression(factored, variable);

  // Build the GCF expression
  let gcfExpr: ExpressionNode = createConstantNode(gcfCoeff);

  if (minPower > 0) {
    const varPart =
      minPower === 1
        ? createSymbolNode(variable)
        : createOperatorNode('^', 'pow', [
            createSymbolNode(variable),
            createConstantNode(minPower),
          ] as const);
    gcfExpr = createOperatorNode('*', 'multiply', [gcfExpr, varPart] as const);
  }

  return createOperatorNode('*', 'multiply', [gcfExpr, remainingExpr] as const);
}

/**
 * Term representation for polynomial analysis
 */
interface PolynomialTerm {
  coefficient: number;
  variablePower: number;
}

/**
 * Collect the addends of a sum as polynomial terms in `variable`.
 *
 * Returns null when any addend is not of the form c, c*v or c*v^n with v the
 * factoring variable, so callers never rebuild an expression with a term
 * renamed or missing.
 */
function collectTerms(expr: ExpressionNode, variable: string): PolynomialTerm[] | null {
  const terms: PolynomialTerm[] = [];

  function collectAddends(node: ExpressionNode, sign: number): boolean {
    if (isAddition(node)) {
      return collectAddends(node.args[0], sign) && collectAddends(node.args[1], sign);
    }
    if (isSubtraction(node)) {
      return collectAddends(node.args[0], sign) && collectAddends(node.args[1], -sign);
    }
    if (isUnaryOperatorNode(node) && node.op === '-') {
      return collectAddends(node.args[0], -sign);
    }
    const term = parseTerm(node, sign, variable);
    if (term === null) return false;
    terms.push(term);
    return true;
  }

  return collectAddends(expr, 1) ? terms : null;
}

/**
 * Power of the factoring variable in `node` (v → 1, v^n → n for integer n),
 * or null when `node` is not such a power of `variable`.
 */
function variablePowerOf(node: ExpressionNode, variable: string): number | null {
  if (isSymbolNode(node)) {
    return node.name === variable ? 1 : null;
  }
  if (isPower(node)) {
    const [base, exp] = node.args;
    if (!isSymbolNode(base) || base.name !== variable) return null;
    const expVal = getNumericValue(exp);
    return expVal !== null && Number.isInteger(expVal) ? expVal : null;
  }
  return null;
}

/**
 * Parse a single term c, v^n or c * v^n into coefficient and power of `variable`
 */
function parseTerm(node: ExpressionNode, sign: number, variable: string): PolynomialTerm | null {
  // Constant
  if (isConstantNode(node)) {
    const val = getNumericValue(node);
    return val !== null ? { coefficient: sign * val, variablePower: 0 } : null;
  }

  // v or v^n
  const power = variablePowerOf(node, variable);
  if (power !== null) {
    return { coefficient: sign, variablePower: power };
  }

  // c * v^n or c * constant
  if (isMultiplication(node)) {
    const [left, right] = node.args;
    const coeff = getNumericValue(left);
    if (coeff === null) return null;

    const rightPower = variablePowerOf(right, variable);
    if (rightPower !== null) {
      return { coefficient: sign * coeff, variablePower: rightPower };
    }

    const rightVal = getNumericValue(right);
    if (rightVal !== null) {
      return { coefficient: sign * coeff * rightVal, variablePower: 0 };
    }
  }

  return null;
}

/**
 * Find minimum variable power across all terms
 */
function findMinVariablePower(terms: PolynomialTerm[], _variable: string): number {
  let min = Number.POSITIVE_INFINITY;
  for (const term of terms) {
    if (term.variablePower < min) {
      min = term.variablePower;
    }
  }
  return min === Number.POSITIVE_INFINITY ? 0 : min;
}

/**
 * Convert terms back to an expression
 */
function termsToExpression(terms: PolynomialTerm[], variable: string): ExpressionNode {
  if (terms.length === 0) {
    return createConstantNode(0);
  }

  function termToExpr(term: PolynomialTerm): ExpressionNode {
    if (term.variablePower === 0) {
      return createConstantNode(term.coefficient);
    }

    const varExpr =
      term.variablePower === 1
        ? createSymbolNode(variable)
        : createOperatorNode('^', 'pow', [
            createSymbolNode(variable),
            createConstantNode(term.variablePower),
          ] as const);

    if (term.coefficient === 1) {
      return varExpr;
    }

    if (term.coefficient === -1) {
      return createOperatorNode('*', 'multiply', [createConstantNode(-1), varExpr] as const);
    }

    return createOperatorNode('*', 'multiply', [
      createConstantNode(term.coefficient),
      varExpr,
    ] as const);
  }

  let result = termToExpr(terms[0]!);

  for (let i = 1; i < terms.length; i++) {
    const term = terms[i]!;
    const termExpr = termToExpr({ ...term, coefficient: Math.abs(term.coefficient) });

    if (term.coefficient >= 0) {
      result = createOperatorNode('+', 'add', [result, termExpr] as const);
    } else {
      result = createOperatorNode('-', 'subtract', [result, termExpr] as const);
    }
  }

  return result;
}

/**
 * Factor difference of squares: a^2 - b^2 = (a - b)(a + b)
 */
function factorDifferenceOfSquares(expr: ExpressionNode, _variable: string): ExpressionNode | null {
  if (!isSubtraction(expr)) return null;

  const left = expr.args[0];
  const right = expr.args[1];

  if (!left || !right) return null;

  // Check if left is a perfect square
  const leftBase = extractSquareRoot(left);
  const rightBase = extractSquareRoot(right);

  if (!leftBase || !rightBase) return null;

  // a^2 - b^2 = (a - b)(a + b)
  const factor1 = createOperatorNode('-', 'subtract', [leftBase, rightBase] as const);
  const factor2 = createOperatorNode('+', 'add', [leftBase, rightBase] as const);

  return createOperatorNode('*', 'multiply', [factor1, factor2] as const);
}

/**
 * Extract square root if expression is perfect square
 */
function extractSquareRoot(expr: ExpressionNode): ExpressionNode | null {
  if (isPower(expr)) {
    const base = expr.args[0];
    const exp = expr.args[1];
    if (base && exp) {
      const expVal = getNumericValue(exp);
      if (expVal === 2) return base;
    }
  }

  if (isConstantNode(expr)) {
    const val = getNumericValue(expr);
    if (val !== null && val >= 0) {
      const sqrt = Math.sqrt(val);
      if (Number.isInteger(sqrt)) {
        return createConstantNode(sqrt);
      }
    }
  }

  return null;
}

/**
 * Factor quadratic: ax^2 + bx + c
 * Factors over the integers when the discriminant is a perfect square.
 */
function factorQuadratic(expr: ExpressionNode, _variable: string): ExpressionNode | null {
  // Extract coefficients a, b, c from ax^2 + bx + c
  const coeffs = extractQuadraticCoefficients(expr, _variable);
  if (!coeffs) return null;

  const { a, b, c } = coeffs;

  // Use quadratic formula to find roots
  const discriminant = b * b - 4 * a * c;

  if (discriminant < 0) return null; // Complex roots, cannot factor over reals

  const sqrtDisc = Math.sqrt(discriminant);

  // Check if roots are rational
  if (!Number.isInteger(sqrtDisc)) return null;

  const root1 = (-b + sqrtDisc) / (2 * a);
  const root2 = (-b - sqrtDisc) / (2 * a);

  // Check if roots are integers
  if (!Number.isInteger(root1) || !Number.isInteger(root2)) return null;

  // Factor as a(x - root1)(x - root2)
  const factor1 = createOperatorNode('-', 'subtract', [
    createSymbolNode(_variable),
    createConstantNode(root1),
  ] as const);

  const factor2 = createOperatorNode('-', 'subtract', [
    createSymbolNode(_variable),
    createConstantNode(root2),
  ] as const);

  let result: ExpressionNode = createOperatorNode('*', 'multiply', [factor1, factor2] as const);

  if (a !== 1) {
    result = createOperatorNode('*', 'multiply', [createConstantNode(a), result] as const);
  }

  return result;
}

/**
 * Extract coefficients from quadratic expression ax^2 + bx + c
 * Implements complete coefficient extraction with polynomial term analysis
 */
function extractQuadraticCoefficients(
  expr: ExpressionNode,
  variable: string,
): { a: number; b: number; c: number } | null {
  if (!containsVariable(expr, variable)) return null;

  // Collect all terms in the expression
  const terms = collectTerms(expr, variable);
  if (terms === null || terms.length === 0) return null;

  // Initialize coefficients
  let a = 0; // coefficient of x^2
  let b = 0; // coefficient of x^1
  let c = 0; // constant term (x^0)

  // Extract coefficients from terms
  for (const term of terms) {
    switch (term.variablePower) {
      case 2:
        a += term.coefficient;
        break;
      case 1:
        b += term.coefficient;
        break;
      case 0:
        c += term.coefficient;
        break;
      default:
        // Not a quadratic (has terms with power > 2 or < 0)
        if (term.variablePower > 2 || term.variablePower < 0) {
          return null;
        }
    }
  }

  // Must have a non-zero leading coefficient for quadratic
  if (a === 0) return null;

  return { a, b, c };
}

// ============================================================================
// SUBSTITUTE: Variable Substitution
// ============================================================================

/**
 * `substitute(expr, variable, value)` replaces every occurrence of `variable`
 * with `value` (an expression or a number), e.g. `substitute(parse('x^2'), 'x',
 * parse('y + 1'))` gives `(y + 1)^2`. It is defined once in `./ast-walk`.
 */
export { substitute } from './ast-walk';

// ============================================================================
// UTILITY EXPORTS
// ============================================================================

/**
 * Check if expression is in expanded form
 */
export function isExpanded(expr: ExpressionNode): boolean {
  if (isConstantNode(expr) || isSymbolNode(expr)) return true;

  if (isPower(expr)) {
    const [base, exp] = expr.args;
    const expVal = getNumericValue(exp);
    // Not expanded if base is sum/difference with exponent > 1
    if ((isAddition(base) || isSubtraction(base)) && expVal !== null && expVal > 1) {
      return false;
    }
  }

  if (isOperatorNode(expr)) {
    return expr.args.every(isExpanded);
  }

  if (isFunctionNode(expr)) {
    return expr.args.every(isExpanded);
  }

  return true;
}

/**
 * Check if expression is in factored form
 */
export function isFactored(expr: ExpressionNode): boolean {
  // This is a heuristic check
  // An expression is considered factored if it's a product of simpler terms
  if (isMultiplication(expr)) return true;
  if (isConstantNode(expr) || isSymbolNode(expr)) return true;
  return false;
}
