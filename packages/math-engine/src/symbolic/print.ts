/**
 * AST printers shared by the symbolic modules: `astToLatex` for display and
 * `astToString` for fully parenthesized infix text.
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
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isRelationalNode,
  isSymbolNode,
  isUnaryOperatorNode,
  visit,
} from '../parser/ast';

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
      const num = sign * p;
      if (q === 1) return num.toString();
      return `\\frac{${num}}{${q}}`;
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
 */
function nodeToLatex(node: ExpressionNode, parentPrecedence = 0): string {
  return visit<string>(node, {
    visitConstant(n: ConstantNode): string {
      return formatConstantLatex(n.value);
    },

    visitSymbol(n): string {
      return n.name;
    },

    visitUnaryOperator(n: UnaryOperatorNode): string {
      const operand = nodeToLatex(n.args[0], 25);
      if (n.op === '-') {
        // Wrap in parens when nested inside something that binds tighter
        // than addition/subtraction to avoid ambiguity.
        const result = `-${operand}`;
        return parentPrecedence > 10 ? `\\left(${result}\\right)` : result;
      }
      return operand;
    },

    visitOperator(n: OperatorNode): string {
      const prec = operatorPrecedence(n.op);
      const [left, right] = n.args;

      // Division: render as \frac{numerator}{denominator}
      if (n.op === '/') {
        // \frac{...}{...} never needs outer parentheses because its
        // horizontal bar is an implicit grouping.
        const num = nodeToLatex(left, 0);
        const den = nodeToLatex(right, 0);
        const frac = `\\frac{${num}}{${den}}`;
        return parentPrecedence > 20 ? `\\left(${frac}\\right)` : frac;
      }

      // Exponentiation: render as {base}^{exponent}
      if (n.op === '^') {
        // The base must be parenthesized when it is itself a binary
        // operation (including another power) or a unary minus.
        const baseNeedsParens = isOperatorNode(left) || isUnaryOperatorNode(left);
        const baseStr = baseNeedsParens
          ? `\\left(${nodeToLatex(left, 0)}\\right)`
          : nodeToLatex(left, 30);
        // The exponent is always braced in LaTeX so no extra parens needed.
        const expStr = nodeToLatex(right, 0);
        const power = `${baseStr}^{${expStr}}`;
        // Exponentiation right-associative; still parenthesize if embedded
        // as right child of another ^ or as child of * / etc.
        return parentPrecedence > 30 ? `\\left(${power}\\right)` : power;
      }

      // Addition and subtraction
      if (n.op === '+' || n.op === '-') {
        const leftStr = nodeToLatex(left, prec);
        // The right operand of '-' only needs parens if it itself is an
        // additive expression (otherwise '-' already groups it correctly).
        let rightStr: string;
        if (n.op === '-') {
          const needsParens = isOperatorNode(right) && (right.op === '+' || right.op === '-');
          rightStr = needsParens
            ? `\\left(${nodeToLatex(right, 0)}\\right)`
            : nodeToLatex(right, prec);
        } else {
          rightStr = nodeToLatex(right, prec);
        }

        const expr = `${leftStr} ${n.op} ${rightStr}`;
        // Wrap in parens when this additive expression appears inside a
        // higher-precedence context (*, /, ^).
        return parentPrecedence > prec ? `\\left(${expr}\\right)` : expr;
      }

      // Multiplication: use \cdot between two generic subexpressions,
      // but elide the operator when the left factor is a numeric constant
      // and the right factor is a symbol or a power thereof (e.g. 3x, 3x^2).
      if (n.op === '*') {
        const leftStr = nodeToLatex(left, prec);
        const rightStr = nodeToLatex(right, prec);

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
        const expr = `${nodeToLatex(left, 21)} \\bmod ${nodeToLatex(right, 21)}`;
        return parentPrecedence >= 20 ? `\\left(${expr}\\right)` : expr;
      }

      // Fallback for any other operator
      const leftStr = nodeToLatex(left, prec);
      const rightStr = nodeToLatex(right, prec);
      return `${leftStr} ${n.op} ${rightStr}`;
    },

    visitFunction(n: FunctionNode): string {
      // Special rendering for functions that use delimiters instead of
      // parentheses: abs, ceil, floor.
      if (n.fn === 'abs') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\left|${inner}\\right|`;
      }
      if (n.fn === 'ceil') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\left\\lceil ${inner} \\right\\rceil`;
      }
      if (n.fn === 'floor') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\left\\lfloor ${inner} \\right\\rfloor`;
      }

      // sqrt and cbrt use \sqrt[n]{...} syntax (no outer parens needed)
      if (n.fn === 'sqrt') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\sqrt{${inner}}`;
      }
      if (n.fn === 'cbrt') {
        const inner = nodeToLatex(n.args[0] ?? createConstantNode(0), 0);
        return `\\sqrt[3]{${inner}}`;
      }

      // Standard function: \fn(arg1, arg2, ...)
      const cmd = functionToLatex(n.fn);
      const args = n.args.map((a) => nodeToLatex(a, 0)).join(', ');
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
      const left = nodeToLatex(n.args[0], 0);
      const right = nodeToLatex(n.args[1], 0);
      return `${left} ${relationLatex[n.op] ?? n.op} ${right}`;
    },
  });
}

// ============================================================================
// INFIX TEXT
// ============================================================================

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
    const leftStr = astToString(node.args[0]);
    const rightStr = astToString(node.args[1]);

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
