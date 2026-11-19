/**
 * AST printers shared by the symbolic modules: `astToLatex` for display,
 * `astToLatexExact` for display beside a verdict (each numeric constant in its
 * own digits) and `astToString` for fully parenthesized infix text.
 *
 * All three printers follow the same sign typography: a product whose constant
 * coefficient is exactly -1 prints as a leading minus (`-x^{3}`), a
 * coefficient of exactly 1 is not printed, a quotient with a negated
 * numerator prints its sign in front of the fraction (`-\frac{x^{3}}{3}`), a
 * negated summand prints as subtraction (`a - x`), and parentheses stay
 * wherever dropping them would change the meaning (`(-x)^{2}`).
 *
 * @module @nextcalc/math-engine/symbolic/print
 */

import type {
  ConstantNode,
  ExpressionNode,
  FunctionNode,
  OperatorNode,
  UnaryOperatorNode,
} from '../parser/ast';
import {
  createConstantNode,
  createOperatorNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isRelationalNode,
  isSymbolNode,
  isUnaryOperatorNode,
  visit,
} from '../parser/ast';
import { formatNumber } from '../verify/format';

// ============================================================================
// SIGNS
// ============================================================================

/** True when `node` is the numeric constant `value` (number or bigint). */
function isConstantEqualTo(node: ExpressionNode, value: number): boolean {
  if (!isConstantNode(node)) return false;
  const v = node.value;
  return typeof v === 'bigint' ? v === BigInt(value) : v === value;
}

/**
 * The magnitude of a node that reads as a negation, or `undefined` when the
 * node does not read as one.
 *
 * A node reads as a negation when it is a unary minus, a negative numeric
 * constant, a product whose left factor reads as a negation, or a quotient
 * whose numerator reads as a negation. The magnitude is the node with that
 * leading sign removed, so `-1 * x` gives `x`, `-3 * x` gives `3 * x` and
 * `(-x^3) / 3` gives `x^3 / 3`; the node equals the negated magnitude.
 *
 * @param node - The node to inspect.
 * @returns The magnitude `m` with `node = -m`, or `undefined`.
 */
export function negatedMagnitude(node: ExpressionNode): ExpressionNode | undefined {
  if (isUnaryOperatorNode(node)) {
    return node.op === '-' ? node.args[0] : undefined;
  }
  if (isConstantNode(node)) {
    const v = node.value;
    if (typeof v === 'number' && v < 0) return createConstantNode(-v);
    if (typeof v === 'bigint' && v < 0n) return createConstantNode(-v);
    return undefined;
  }
  if (isOperatorNode(node) && (node.op === '*' || node.op === '/')) {
    const [left, right] = node.args;
    if (node.op === '*' && isConstantEqualTo(left, 1)) return negatedMagnitude(right);
    const magnitude = negatedMagnitude(left);
    if (node.op === '/') {
      const denominator = negatedMagnitude(right);
      if (denominator !== undefined) {
        // n / (-d) = -(n / d); (-n) / (-d) does not read as a negation.
        if (magnitude !== undefined) return undefined;
        return isConstantEqualTo(denominator, 1)
          ? left
          : createOperatorNode('/', node.fn, [left, denominator]);
      }
    }
    if (magnitude === undefined) return undefined;
    if (node.op === '*' && isConstantEqualTo(magnitude, 1)) return right;
    return createOperatorNode(node.op, node.fn, [magnitude, right]);
  }
  return undefined;
}

/** True when `node` is the constant -1, as a negative constant or as a unary minus of 1. */
function isMinusOne(node: ExpressionNode): boolean {
  const magnitude = negatedMagnitude(node);
  return magnitude !== undefined && isConstantEqualTo(magnitude, 1);
}

/**
 * The quotient of a fraction whose numerator and denominator both read as
 * negations, with both signs removed (`(-x) / (-y)` gives `x / y`), or
 * `undefined` when either side does not read as a negation. A denominator
 * magnitude of 1 leaves the numerator magnitude alone.
 */
function positiveQuotient(node: OperatorNode): ExpressionNode | undefined {
  const [left, right] = node.args;
  const numerator = negatedMagnitude(left);
  const denominator = negatedMagnitude(right);
  if (numerator === undefined || denominator === undefined) return undefined;
  return isConstantEqualTo(denominator, 1)
    ? numerator
    : createOperatorNode('/', node.fn, [numerator, denominator]);
}

// ============================================================================
// LATEX
// ============================================================================

/**
 * Convert an AST expression node to a LaTeX string representation.
 *
 * Handles all node types in the math-engine AST:
 * - Constants: `5` -> `5`, fractions detected automatically
 * - Symbols: `x` -> `x`
 * - Addition: `a + b` -> `a + b`
 * - Subtraction: `a - b` -> `a - b`
 * - Multiplication: `a * b` -> `a \cdot b` (or juxtaposition when appropriate)
 * - Division: `a / b` -> `\frac{a}{b}`
 * - Powers: `a ^ b` -> `a^{b}`
 * - Functions: `sin(x)` -> `\sin\left(x\right)`, `sqrt(x)` -> `\sqrt{x}`
 * - Parenthesization based on operator precedence
 *
 * @param node - The AST node to convert
 * @returns LaTeX string representation
 *
 * @example
 * ```typescript
 * import { parse } from '@nextcalc/math-engine/parser';
 * import { astToLatex } from '@nextcalc/math-engine/symbolic';
 *
 * const expr = parse('sin(x^2) + 1/3');
 * const latex = astToLatex(expr);
 * // latex = '\\sin\\left(x^{2}\\right) + \\frac{1}{3}'
 * ```
 */
export function astToLatex(node: ExpressionNode): string {
  return nodeToLatex(node, 0);
}

/**
 * Convert an AST expression node to LaTeX like {@link astToLatex}, except that
 * every numeric constant prints in its own digits: the shortest decimal that
 * reads back to the same float, never rounded, snapped to an integer or folded
 * to a fraction, with an exponent as a power of ten (`2e-10` prints
 * `2\times 10^{-10}`, `1e21` prints `1\times 10^{21}`). It is the printer for
 * an expression shown beside a verdict, where the shown expression must be the
 * one verified (spec:1170) or the one the parser read (spec:290).
 *
 * @param node - The AST node to convert
 * @returns LaTeX string representation
 *
 * @example
 * ```typescript
 * astToLatexExact(parse('0.0000000001*x^2')); // '1\\times 10^{-10}x^{2}'
 * astToLatex(parse('0.0000000001*x^2')); // '0x^{2}'
 * ```
 */
export function astToLatexExact(node: ExpressionNode): string {
  return nodeToLatex(node, 0, exactConstantLatex);
}

/**
 * A plain decimal as LaTeX: the e-notation of `String(number)` (and of the
 * verifiers' `formatNumber`) becomes `m\times 10^{k}`, and `Infinity` becomes
 * `\infty`; any other text is returned unchanged.
 */
export function decimalLatex(plain: string): string {
  if (plain === 'Infinity' || plain === '-Infinity') return plain.replace('Infinity', '\\infty');
  const m = /^(-?[0-9.]+)e([+-])([0-9]+)$/.exec(plain);
  if (m === null) return plain;
  return `${m[1] ?? ''}\\times 10^{${m[2] === '-' ? '-' : ''}${m[3] ?? ''}}`;
}

/**
 * Operator precedence levels for parenthesization decisions.
 * Higher numbers bind more tightly.
 */
const PRECEDENCE: Record<string, number> = {
  '+': 10,
  '-': 10,
  '*': 20,
  '/': 20,
  '%': 20,
  '^': 30,
};

/**
 * Return the precedence of an OperatorNode's operator symbol.
 */
function operatorPrecedence(op: string): number {
  return PRECEDENCE[op] ?? 0;
}

/**
 * Format a numeric constant as a LaTeX string.
 * - Integers and simple fractions are displayed cleanly.
 * - Floating-point values are rounded to 10 significant digits to
 *   eliminate accumulation noise from floating-point arithmetic.
 */
function formatConstantLatex(value: number | bigint | string): string {
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (typeof value === 'string') {
    return value;
  }

  // Handle special IEEE 754 values
  if (Number.isNaN(value)) {
    return '\\text{NaN}';
  }
  if (!Number.isFinite(value)) {
    return value > 0 ? '\\infty' : '-\\infty';
  }

  // Round to 10 significant figures to eliminate floating-point noise
  const rounded = parseFloat(value.toPrecision(10));

  // Detect integer values (within tolerance)
  if (Math.abs(rounded - Math.round(rounded)) < 1e-9) {
    return Math.round(rounded).toString();
  }

  // Detect simple fractions p/q with q <= 10000 using the continued-fraction
  // convergents of |value|, which are its best rational approximations.
  const sign = rounded < 0 ? -1 : 1;
  const absVal = Math.abs(rounded);
  let [pPrev, p] = [1, Math.floor(absVal)];
  let [qPrev, q] = [0, 1];
  let remainder = absVal - Math.floor(absVal);
  for (let step = 0; step < 40; step++) {
    if (p > 0 && Math.abs(p / q - absVal) < 1e-9) {
      if (q === 1) return (sign * p).toString();
      return `${sign < 0 ? '-' : ''}\\frac{${p}}{${q}}`;
    }
    if (remainder < 1e-12) break;
    const inverse = 1 / remainder;
    const term = Math.floor(inverse);
    const nextQ = term * q + qPrev;
    if (nextQ > 10000) break;
    [pPrev, p] = [p, term * p + pPrev];
    [qPrev, q] = [q, nextQ];
    remainder = inverse - term;
  }

  // Fallback: use toPrecision with up to 6 digits
  return parseFloat(value.toPrecision(6)).toString();
}

/**
 * Format a numeric constant as LaTeX in its own digits, for
 * {@link astToLatexExact}: a bigint or a string prints as
 * {@link formatConstantLatex} prints it, and so do NaN and the infinities;
 * any other number prints as `decimalLatex(formatNumber(value))`, the shortest
 * decimal that reads back to the same float (`-0` as `0`): the text a
 * receipt's claim carries, with its exponent as a power of ten.
 */
function exactConstantLatex(value: number | bigint | string): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return formatConstantLatex(value);
  return decimalLatex(formatNumber(value));
}

/** Formats one numeric constant as LaTeX: {@link formatConstantLatex} or {@link exactConstantLatex}. */
type ConstantLatex = (value: number | bigint | string) => string;

/**
 * Convert a MathFunction name to its LaTeX command.
 */
function functionToLatex(fn: string): string {
  const latexCommands: Record<string, string> = {
    sin: '\\sin',
    cos: '\\cos',
    tan: '\\tan',
    sec: '\\sec',
    csc: '\\csc',
    cot: '\\cot',
    asin: '\\arcsin',
    acos: '\\arccos',
    atan: '\\arctan',
    sinh: '\\sinh',
    cosh: '\\cosh',
    tanh: '\\tanh',
    exp: '\\exp',
    ln: '\\ln',
    log: '\\log',
    log10: '\\log_{10}',
    log2: '\\log_{2}',
    sqrt: '\\sqrt',
    cbrt: '\\sqrt[3]',
    abs: '\\left|', // handled specially below
    ceil: '\\lceil', // handled specially below
    floor: '\\lfloor', // handled specially below
    erf: '\\operatorname{erf}',
    Si: '\\operatorname{Si}',
    Ci: '\\operatorname{Ci}',
    li: '\\operatorname{li}',
  };
  return latexCommands[fn] ?? `\\operatorname{${fn}}`;
}

/**
 * Recursively convert an ExpressionNode to a LaTeX string.
 *
 * @param node - The AST node to serialize.
 * @param parentPrecedence - Precedence of the enclosing operator, used to
 *   decide whether this subexpression needs to be parenthesized.
 * @param constant - The formatter of every numeric constant in the tree;
 *   coefficients are still elided and signed by their exact values.
 */
function nodeToLatex(
  node: ExpressionNode,
  parentPrecedence = 0,
  constant: ConstantLatex = formatConstantLatex,
): string {
  const latex = (child: ExpressionNode, precedence: number): string =>
    nodeToLatex(child, precedence, constant);
  return visit<string>(node, {
    visitConstant(n: ConstantNode): string {
      return constant(n.value);
    },

    visitSymbol(n): string {
      return n.name;
    },

    visitUnaryOperator(n: UnaryOperatorNode): string {
      if (n.op === '-') return negationToLatex(n.args[0], parentPrecedence, constant);
      return latex(n.args[0], 25);
    },

    visitOperator(n: OperatorNode): string {
      const prec = operatorPrecedence(n.op);
      const [left, right] = n.args;

      // Division: render as \frac{numerator}{denominator}, with the sign of a
      // negated numerator in front of the fraction.
      if (n.op === '/') {
        const magnitude = negatedMagnitude(n);
        if (magnitude !== undefined) return negationToLatex(magnitude, parentPrecedence, constant);
        const positive = positiveQuotient(n);
        if (positive !== undefined) return latex(positive, parentPrecedence);
        // \frac{...}{...} never needs outer parentheses because its
        // horizontal bar is an implicit grouping.
        const num = latex(left, 0);
        const den = latex(right, 0);
        const frac = `\\frac{${num}}{${den}}`;
        return parentPrecedence > 20 ? `\\left(${frac}\\right)` : frac;
      }

      // Exponentiation: render as {base}^{exponent}
      if (n.op === '^') {
        // The base must be parenthesized when it is not a single token: a
        // binary operation (including another power), a unary operation, a
        // negative constant (-2^{2} means -(2^{2})), or a constant that prints
        // as anything but an unsigned decimal (\frac{1}{3}, 1.5e-7, 1.5\times 10^{-7}).
        const bareBase = latex(left, 30);
        const baseNeedsParens =
          isOperatorNode(left) ||
          isUnaryOperatorNode(left) ||
          negatedMagnitude(left) !== undefined ||
          (isConstantNode(left) && !/^\d+(?:\.\d+)?$/.test(bareBase));
        const baseStr = baseNeedsParens ? `\\left(${latex(left, 0)}\\right)` : bareBase;
        // The exponent is always braced in LaTeX so no extra parens needed.
        const expStr = latex(right, 0);
        const power = `${baseStr}^{${expStr}}`;
        // Exponentiation right-associative; still parenthesize if embedded
        // as right child of another ^ or as child of * / etc.
        return parentPrecedence > 30 ? `\\left(${power}\\right)` : power;
      }

      if (n.op === '+' || n.op === '-') {
        return additiveToLatex(n.op, left, right, parentPrecedence, constant);
      }

      // Multiplication: a coefficient of 1 is not printed and a coefficient
      // of -1 prints as a leading minus. Otherwise use \cdot between two
      // generic subexpressions, but elide the operator when the left factor
      // is a numeric constant and the right factor is a symbol or a power
      // thereof (e.g. 3x, 3x^2).
      if (n.op === '*') {
        if (isConstantEqualTo(left, 1)) return latex(right, parentPrecedence);
        if (isMinusOne(left)) return negationToLatex(right, parentPrecedence, constant);
        // A leading minus on the left factor negates the whole product, so
        // that factor needs no parentheses; a right factor that prints with
        // a leading minus does.
        const leftStr = latex(left, negatedMagnitude(left) === undefined ? prec : 10);
        const rawRight = latex(right, prec);
        const rightStr = rawRight.startsWith('-') ? `\\left(${rawRight}\\right)` : rawRight;

        const isLeftNumeric = isConstantNode(left);
        const isRightSymbolOrPower =
          isSymbolNode(right) ||
          (isOperatorNode(right) && right.op === '^' && isSymbolNode(right.args[0]));

        const separator = isLeftNumeric && isRightSymbolOrPower ? '' : ' \\cdot ';
        const expr = `${leftStr}${separator}${rightStr}`;
        return parentPrecedence > prec ? `\\left(${expr}\\right)` : expr;
      }

      // Modulo: render with \bmod, because a bare % starts a comment in KaTeX
      if (n.op === '%') {
        const expr = `${latex(left, 21)} \\bmod ${latex(right, 21)}`;
        return parentPrecedence >= 20 ? `\\left(${expr}\\right)` : expr;
      }

      // Fallback for any other operator
      const leftStr = latex(left, prec);
      const rightStr = latex(right, prec);
      return `${leftStr} ${n.op} ${rightStr}`;
    },

    visitFunction(n: FunctionNode): string {
      // Special rendering for functions that use delimiters instead of
      // parentheses: abs, ceil, floor.
      if (n.fn === 'abs') {
        const inner = latex(n.args[0] ?? createConstantNode(0), 0);
        return `\\left|${inner}\\right|`;
      }
      if (n.fn === 'ceil') {
        const inner = latex(n.args[0] ?? createConstantNode(0), 0);
        return `\\left\\lceil ${inner} \\right\\rceil`;
      }
      if (n.fn === 'floor') {
        const inner = latex(n.args[0] ?? createConstantNode(0), 0);
        return `\\left\\lfloor ${inner} \\right\\rfloor`;
      }

      // sqrt and cbrt use \sqrt[n]{...} syntax (no outer parens needed)
      if (n.fn === 'sqrt') {
        const inner = latex(n.args[0] ?? createConstantNode(0), 0);
        return `\\sqrt{${inner}}`;
      }
      if (n.fn === 'cbrt') {
        const inner = latex(n.args[0] ?? createConstantNode(0), 0);
        return `\\sqrt[3]{${inner}}`;
      }

      // Standard function: \fn(arg1, arg2, ...)
      const cmd = functionToLatex(n.fn);
      const args = n.args.map((a) => latex(a, 0)).join(', ');
      return `${cmd}\\left(${args}\\right)`;
    },

    visitRelational(n): string {
      const relationLatex: Record<string, string> = {
        '=': '=',
        '<': '<',
        '<=': '\\le',
        '>': '>',
        '>=': '\\ge',
      };
      const left = latex(n.args[0], 0);
      const right = latex(n.args[1], 0);
      return `${left} ${relationLatex[n.op] ?? n.op} ${right}`;
    },
  });
}

/**
 * LaTeX for `-operand`. The operand is printed at product precedence, so a
 * sum or a modulo is parenthesized while a product, quotient or power is not
 * (`-x^{2}` means `-(x^{2})`); an operand that itself prints with a leading
 * minus is parenthesized. The negation is parenthesized inside anything that
 * binds tighter than addition.
 */
function negationToLatex(
  operand: ExpressionNode,
  parentPrecedence: number,
  constant: ConstantLatex,
): string {
  const inner = nodeToLatex(operand, operatorPrecedence('*'), constant);
  const negation = inner.startsWith('-') ? `-\\left(${inner}\\right)` : `-${inner}`;
  return parentPrecedence > operatorPrecedence('+') ? `\\left(${negation}\\right)` : negation;
}

/**
 * LaTeX for `left + right` or `left - right`. A right operand that reads as a
 * negation flips the operator, so `a + (-x)` prints as `a - x` and
 * `a - (-x)` as `a + x`. The right operand of a subtraction is parenthesized
 * when it is itself a sum or difference.
 */
function additiveToLatex(
  op: '+' | '-',
  left: ExpressionNode,
  right: ExpressionNode,
  parentPrecedence: number,
  constant: ConstantLatex,
): string {
  const magnitude = negatedMagnitude(right);
  if (magnitude !== undefined) {
    return additiveToLatex(op === '+' ? '-' : '+', left, magnitude, parentPrecedence, constant);
  }
  const prec = operatorPrecedence('+');
  const leftStr = nodeToLatex(left, prec, constant);
  const rightIsAdditive = isOperatorNode(right) && (right.op === '+' || right.op === '-');
  const rightStr =
    op === '-' && rightIsAdditive
      ? `\\left(${nodeToLatex(right, 0, constant)}\\right)`
      : nodeToLatex(right, prec, constant);
  const expr = `${leftStr} ${op} ${rightStr}`;
  // Wrap in parens when this additive expression appears inside a
  // higher-precedence context (*, /, ^).
  return parentPrecedence > prec ? `\\left(${expr}\\right)` : expr;
}

// ============================================================================
// INFIX TEXT
// ============================================================================

/**
 * Convert an AST node to fully parenthesized infix text that the package's
 * parser reads back to the same expression. Every binary operation is
 * wrapped in parentheses, a power prints as `(base)^(exponent)`, a negation
 * prints as `(-operand)`, and the sign rules of the module header apply:
 * `-1 * x` prints as `(-x)`, `1 * x` as `x`, `(-x) / 3` as `(-(x / 3))` and
 * `a + (-x)` as `(a - x)`.
 */
export function astToString(node: ExpressionNode): string {
  if (isConstantNode(node)) {
    return String(node.value);
  }

  if (isSymbolNode(node)) {
    return node.name;
  }

  if (isUnaryOperatorNode(node)) {
    if (node.op === '-') return negationToString(node.args[0]);
    return `${node.op}(${astToString(node.args[0])})`;
  }

  if (isOperatorNode(node)) {
    const [left, right] = node.args;

    if (node.op === '*') {
      if (isConstantEqualTo(left, 1)) return astToString(right);
      if (isMinusOne(left)) return negationToString(right);
    }

    if (node.op === '/') {
      const magnitude = negatedMagnitude(node);
      if (magnitude !== undefined) return negationToString(magnitude);
      const positive = positiveQuotient(node);
      if (positive !== undefined) return astToString(positive);
    }

    if (node.op === '+' || node.op === '-') {
      const magnitude = negatedMagnitude(right);
      if (magnitude !== undefined) {
        const flipped = node.op === '+' ? '-' : '+';
        return astToString(
          createOperatorNode(flipped, flipped === '+' ? 'add' : 'subtract', [left, magnitude]),
        );
      }
    }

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

  if (isRelationalNode(node)) {
    return `(${astToString(node.args[0])} ${node.op} ${astToString(node.args[1])})`;
  }

  return String(node);
}

/** `(-operand)`, with the operand in parentheses unless its text is delimited already. */
function negationToString(operand: ExpressionNode): string {
  const text = astToString(operand);
  return isSelfDelimited(operand) ? `(-${text})` : `(-(${text}))`;
}

/**
 * True when the {@link astToString} text of `node` can follow a prefix minus
 * without parentheses: a symbol, a function call, a non-negative constant, a
 * negation, or a binary operation other than a power (those print wrapped).
 */
function isSelfDelimited(node: ExpressionNode): boolean {
  if (isSymbolNode(node) || isFunctionNode(node) || isRelationalNode(node)) return true;
  if (isConstantNode(node)) return negatedMagnitude(node) === undefined;
  if (isUnaryOperatorNode(node)) return node.op === '-';
  if (isOperatorNode(node)) {
    const [left, right] = node.args;
    if (node.op === '^') return false;
    if (node.op === '*' && isConstantEqualTo(left, 1)) return isSelfDelimited(right);
    return true;
  }
  return false;
}
