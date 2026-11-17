/**
 * Symbolic differentiation engine
 * Implements automatic differentiation using AST transformation
 */

import type {
  ConstantNode,
  ExpressionNode,
  FunctionNode,
  OperatorNode,
  SymbolNode,
} from '../parser/ast';
import {
  assertNever,
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  NodeType,
} from '../parser/ast';

/**
 * Differentiate an expression with respect to a variable
 * @param expr - Expression AST to differentiate
 * @param variable - Variable to differentiate with respect to (default: 'x')
 * @returns Derivative as AST
 */
export function differentiate(expr: ExpressionNode, variable = 'x'): ExpressionNode {
  // assertNever makes a node kind added to ExpressionNode fail to compile here until handled.
  switch (expr.type) {
    case NodeType.ConstantNode:
      return differentiateConstant();
    case NodeType.SymbolNode:
      return differentiateSymbol(expr, variable);
    case NodeType.OperatorNode:
      return differentiateOperator(expr, variable);
    case NodeType.FunctionNode:
      return differentiateFunction(expr, variable);
    case NodeType.UnaryOperatorNode: {
      const argPrime = differentiate(expr.args[0], variable);
      if (expr.op === '-') {
        // d/dx(-f) = -1 * f'
        return createOperatorNode('*', 'multiply', [createConstantNode(-1), argPrime]);
      }
      // d/dx(+f) = f'
      return argPrime;
    }
    case NodeType.RelationalNode:
      throw new Error(`Cannot differentiate node type: ${expr.type}`);
    default:
      return assertNever(expr);
  }
}

/**
 * d/dx(c) = 0
 */
function differentiateConstant(): ConstantNode {
  return createConstantNode(0);
}

/**
 * d/dx(x) = 1, d/dx(y) = 0
 */
function differentiateSymbol(node: SymbolNode, variable: string): ConstantNode {
  return createConstantNode(node.name === variable ? 1 : 0);
}

/**
 * Differentiate operator nodes using standard rules
 */
function differentiateOperator(node: OperatorNode, variable: string): ExpressionNode {
  const [left, right] = node.args;
  const leftPrime = differentiate(left, variable);
  const rightPrime = differentiate(right, variable);

  switch (node.op) {
    case '+':
    case '-':
      // (f ± g)' = f' ± g'
      return createOperatorNode(node.op, node.fn, [leftPrime, rightPrime]);

    case '*':
      // Product rule: (f * g)' = f' * g + f * g'
      return createOperatorNode('+', 'add', [
        createOperatorNode('*', 'multiply', [leftPrime, right]),
        createOperatorNode('*', 'multiply', [left, rightPrime]),
      ]);

    case '/':
      // Quotient rule: (f / g)' = (f' * g - f * g') / g²
      return createOperatorNode('/', 'divide', [
        createOperatorNode('-', 'subtract', [
          createOperatorNode('*', 'multiply', [leftPrime, right]),
          createOperatorNode('*', 'multiply', [left, rightPrime]),
        ]),
        createOperatorNode('^', 'pow', [right, createConstantNode(2)]),
      ]);

    case '^':
      // Power rule: (f ^ g)' has multiple cases

      // Special case 1: f^n where n is constant
      if (isConstantNode(right)) {
        const n = right.value;
        if (typeof n === 'number') {
          // (f^n)' = n * f^(n-1) * f'
          return createOperatorNode('*', 'multiply', [
            createOperatorNode('*', 'multiply', [
              createConstantNode(n),
              createOperatorNode('^', 'pow', [left, createConstantNode(n - 1)]),
            ]),
            leftPrime,
          ]);
        }
      }

      // Special case 2: a^f where a is constant (exponential with constant base)
      if (isConstantNode(left)) {
        const a = left.value;
        if (typeof a === 'number' && a > 0) {
          // (a^f)' = a^f * ln(a) * f'
          return createOperatorNode('*', 'multiply', [
            createOperatorNode('*', 'multiply', [
              node, // a^f
              createFunctionNode('log', [createConstantNode(a)]), // ln(a)
            ]),
            rightPrime, // f'
          ]);
        }
      }

      // General case: (f^g)' = f^g * (g' * ln(f) + g * f'/f)
      // Derived via logarithmic differentiation: let y = f^g, then
      // ln(y) = g*ln(f), differentiate both sides, multiply through by y.
      return createOperatorNode('*', 'multiply', [
        node, // f^g
        createOperatorNode('+', 'add', [
          // g' * ln(f)
          createOperatorNode('*', 'multiply', [rightPrime, createFunctionNode('log', [left])]),
          // g * f'/f
          createOperatorNode('*', 'multiply', [
            right,
            createOperatorNode('/', 'divide', [leftPrime, left]),
          ]),
        ]),
      ]);

    default:
      throw new Error(`Unknown operator: ${node.op}`);
  }
}

/**
 * Differentiate function nodes using chain rule
 */
function differentiateFunction(node: FunctionNode, variable: string): ExpressionNode {
  const arg = node.args[0];
  if (!arg) {
    throw new Error('Function must have at least one argument');
  }

  // log(u, b) is log base b: differentiate ln(u)/ln(b), which covers a variable base too
  const base = node.args[1];
  if (node.fn === 'log' && base !== undefined) {
    return differentiate(
      createOperatorNode('/', 'divide', [
        createFunctionNode('log', [arg]),
        createFunctionNode('log', [base]),
      ]),
      variable,
    );
  }

  // nCr and nPr are defined on integers only: constant in the variable they
  // contribute 0, otherwise there is no derivative to give.
  if (node.fn === 'nCr' || node.fn === 'nPr') {
    if (node.args.some((a) => dependsOn(a, variable))) {
      throw new Error(
        `Function ${node.fn} is not differentiable: its arguments are integers, not a continuous ${variable}`,
      );
    }
    return createConstantNode(0);
  }

  const argPrime = differentiate(arg, variable);

  switch (node.fn) {
    case 'sin':
      // sin'(f) = cos(f) * f'
      return createOperatorNode('*', 'multiply', [createFunctionNode('cos', [arg]), argPrime]);

    case 'cos':
      // cos'(f) = -sin(f) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('*', 'multiply', [
          createConstantNode(-1),
          createFunctionNode('sin', [arg]),
        ]),
        argPrime,
      ]);

    case 'tan':
      // tan'(f) = sec²(f) * f' = 1/cos²(f) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createOperatorNode('^', 'pow', [createFunctionNode('cos', [arg]), createConstantNode(2)]),
        ]),
        argPrime,
      ]);

    case 'exp':
      // exp'(f) = exp(f) * f'
      return createOperatorNode('*', 'multiply', [createFunctionNode('exp', [arg]), argPrime]);

    case 'log':
    case 'ln':
      // log'(f) = ln'(f) = (1/f) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [createConstantNode(1), arg]),
        argPrime,
      ]);

    case 'log10':
      // log10'(f) = 1/(f*ln(10)) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createOperatorNode('*', 'multiply', [
            arg,
            createFunctionNode('log', [createConstantNode(10)]),
          ]),
        ]),
        argPrime,
      ]);

    case 'log2':
      // log2'(f) = 1/(f*ln(2)) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createOperatorNode('*', 'multiply', [
            arg,
            createFunctionNode('log', [createConstantNode(2)]),
          ]),
        ]),
        argPrime,
      ]);

    case 'sqrt':
      // sqrt'(f) = 1/(2*sqrt(f)) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createOperatorNode('*', 'multiply', [
            createConstantNode(2),
            createFunctionNode('sqrt', [arg]),
          ]),
        ]),
        argPrime,
      ]);

    case 'abs':
      // abs'(f) = f/abs(f) * f' = sign(f) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [arg, createFunctionNode('abs', [arg])]),
        argPrime,
      ]);

    // Additional trigonometric functions
    case 'sec':
      // sec'(f) = sec(f)*tan(f) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('*', 'multiply', [
          createFunctionNode('sec', [arg]),
          createFunctionNode('tan', [arg]),
        ]),
        argPrime,
      ]);

    case 'csc':
      // csc'(f) = -csc(f)*cot(f) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('*', 'multiply', [
          createConstantNode(-1),
          createOperatorNode('*', 'multiply', [
            createFunctionNode('csc', [arg]),
            createFunctionNode('cot', [arg]),
          ]),
        ]),
        argPrime,
      ]);

    case 'cot':
      // cot'(f) = -csc²(f) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('*', 'multiply', [
          createConstantNode(-1),
          createOperatorNode('^', 'pow', [createFunctionNode('csc', [arg]), createConstantNode(2)]),
        ]),
        argPrime,
      ]);

    // Inverse trigonometric functions
    case 'asin':
      // asin'(f) = 1/sqrt(1-f²) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createFunctionNode('sqrt', [
            createOperatorNode('-', 'subtract', [
              createConstantNode(1),
              createOperatorNode('^', 'pow', [arg, createConstantNode(2)]),
            ]),
          ]),
        ]),
        argPrime,
      ]);

    case 'acos':
      // acos'(f) = -1/sqrt(1-f²) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('*', 'multiply', [
          createConstantNode(-1),
          createOperatorNode('/', 'divide', [
            createConstantNode(1),
            createFunctionNode('sqrt', [
              createOperatorNode('-', 'subtract', [
                createConstantNode(1),
                createOperatorNode('^', 'pow', [arg, createConstantNode(2)]),
              ]),
            ]),
          ]),
        ]),
        argPrime,
      ]);

    case 'atan':
      // atan'(f) = 1/(1+f²) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createOperatorNode('+', 'add', [
            createConstantNode(1),
            createOperatorNode('^', 'pow', [arg, createConstantNode(2)]),
          ]),
        ]),
        argPrime,
      ]);

    case 'asec':
      // asec'(f) = 1/(|f|*sqrt(f²-1)) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createOperatorNode('*', 'multiply', [
            createFunctionNode('abs', [arg]),
            createFunctionNode('sqrt', [
              createOperatorNode('-', 'subtract', [
                createOperatorNode('^', 'pow', [arg, createConstantNode(2)]),
                createConstantNode(1),
              ]),
            ]),
          ]),
        ]),
        argPrime,
      ]);

    case 'acsc':
      // acsc'(f) = -1/(|f|*sqrt(f²-1)) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('*', 'multiply', [
          createConstantNode(-1),
          createOperatorNode('/', 'divide', [
            createConstantNode(1),
            createOperatorNode('*', 'multiply', [
              createFunctionNode('abs', [arg]),
              createFunctionNode('sqrt', [
                createOperatorNode('-', 'subtract', [
                  createOperatorNode('^', 'pow', [arg, createConstantNode(2)]),
                  createConstantNode(1),
                ]),
              ]),
            ]),
          ]),
        ]),
        argPrime,
      ]);

    case 'acot':
      // acot'(f) = -1/(1+f²) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('*', 'multiply', [
          createConstantNode(-1),
          createOperatorNode('/', 'divide', [
            createConstantNode(1),
            createOperatorNode('+', 'add', [
              createConstantNode(1),
              createOperatorNode('^', 'pow', [arg, createConstantNode(2)]),
            ]),
          ]),
        ]),
        argPrime,
      ]);

    // Hyperbolic functions
    case 'sinh':
      // sinh'(f) = cosh(f) * f'
      return createOperatorNode('*', 'multiply', [createFunctionNode('cosh', [arg]), argPrime]);

    case 'cosh':
      // cosh'(f) = sinh(f) * f'
      return createOperatorNode('*', 'multiply', [createFunctionNode('sinh', [arg]), argPrime]);

    case 'tanh':
      // tanh'(f) = sech²(f) * f' = 1/cosh²(f) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createOperatorNode('^', 'pow', [
            createFunctionNode('cosh', [arg]),
            createConstantNode(2),
          ]),
        ]),
        argPrime,
      ]);

    case 'cbrt':
      // cbrt'(f) = 1/(3*cbrt(f)²) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createOperatorNode('*', 'multiply', [
            createConstantNode(3),
            createOperatorNode('^', 'pow', [
              createFunctionNode('cbrt', [arg]),
              createConstantNode(2),
            ]),
          ]),
        ]),
        argPrime,
      ]);

    // Special functions
    case 'erf':
      // erf'(f) = 2/sqrt(pi) * exp(-f²) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('*', 'multiply', [
          createOperatorNode('/', 'divide', [
            createConstantNode(2),
            createFunctionNode('sqrt', [createSymbolNode('pi')]),
          ]),
          createFunctionNode('exp', [
            createUnaryOperatorNode('-', 'unaryMinus', [
              createOperatorNode('^', 'pow', [arg, createConstantNode(2)]),
            ]),
          ]),
        ]),
        argPrime,
      ]);

    case 'Si':
      // Si'(f) = sin(f)/f * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [createFunctionNode('sin', [arg]), arg]),
        argPrime,
      ]);

    case 'Ci':
      // Ci'(f) = cos(f)/f * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [createFunctionNode('cos', [arg]), arg]),
        argPrime,
      ]);

    case 'li':
      // li'(f) = 1/ln(f) * f'
      return createOperatorNode('*', 'multiply', [
        createOperatorNode('/', 'divide', [
          createConstantNode(1),
          createFunctionNode('log', [arg]),
        ]),
        argPrime,
      ]);

    default:
      throw new Error(`Differentiation of function ${node.fn} not implemented`);
  }
}

/** Whether `node` contains the symbol `variable` anywhere in its subtree. */
function dependsOn(node: ExpressionNode, variable: string): boolean {
  if (node.type === NodeType.SymbolNode) return node.name === variable;
  return node.args?.some((a) => dependsOn(a, variable)) ?? false;
}

/**
 * Simplify a derivative expression (basic algebraic simplification)
 */
export function simplifyDerivative(expr: ExpressionNode): ExpressionNode {
  if (isOperatorNode(expr)) {
    const [left, right] = expr.args;
    const leftSimp = simplifyDerivative(left);
    const rightSimp = simplifyDerivative(right);
    const isConstant = (node: ExpressionNode, value: number): boolean =>
      isConstantNode(node) && node.value === value;

    // 0 + x = x
    if (expr.op === '+' && isConstant(leftSimp, 0)) return rightSimp;
    // x + 0 = x
    if (expr.op === '+' && isConstant(rightSimp, 0)) return leftSimp;
    // 0 * x = 0 and x * 0 = 0
    if (expr.op === '*' && (isConstant(leftSimp, 0) || isConstant(rightSimp, 0))) {
      return createConstantNode(0);
    }
    // 1 * x = x
    if (expr.op === '*' && isConstant(leftSimp, 1)) return rightSimp;
    // x * 1 = x
    if (expr.op === '*' && isConstant(rightSimp, 1)) return leftSimp;

    return createOperatorNode(expr.op, expr.fn, [leftSimp, rightSimp]);
  }

  if (isFunctionNode(expr)) {
    return createFunctionNode(expr.fn, expr.args.map(simplifyDerivative));
  }

  // Constants, symbols and the remaining kinds are already in simplest form.
  return expr;
}
