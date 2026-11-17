/**
 * Expression parser using Math.js with type-safe AST conversion
 */

import { type MathNode, parse as mathJSParse } from 'mathjs';
import type {
  ConstantNode,
  ExpressionNode,
  FunctionNode,
  MathFunction,
  Operator,
  OperatorNode,
  RelationalNode,
  RelationalOperator,
  SymbolNode,
  UnaryOperator,
  UnaryOperatorNode,
} from './ast';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createRelationalNode,
  createSymbolNode,
  createUnaryOperatorNode,
  isRelationalNode,
  NodeType,
} from './ast';

/**
 * Structural interfaces that match the shapes Math.js nodes expose at runtime.
 * Using `interface extends MathNode` lets TypeScript verify the intersection without
 * a double-cast (no `as unknown as`).
 */
interface MathJSConstantNode extends MathNode {
  value: unknown;
}

interface MathJSSymbolNode extends MathNode {
  name: string;
}

interface MathJSOperatorNode extends MathNode {
  op: string;
  fn?: string;
  args?: MathNode[];
}

interface MathJSFunctionNode extends MathNode {
  fn?: { name: string };
  name?: string;
  args: MathNode[];
}

interface MathJSParenthesisNode extends MathNode {
  content: MathNode;
}

/**
 * Math.js chained-comparison node (`1 < x < 2`).
 * Shape verified against the installed mathjs 15.2: `conditionals` holds the
 * function names ('smaller', 'larger', ...) and `params` the n+1 operands.
 */
interface MathJSRelationalNode extends MathNode {
  conditionals: string[];
  params: MathNode[];
}

/**
 * Parse a mathematical expression string into a type-safe AST
 * @param expression - Mathematical expression as string (e.g., "2 + 3 * sin(x)")
 * @returns Type-safe ExpressionNode AST
 * @throws ParseError if expression is invalid
 */
export function parse(expression: string): ExpressionNode {
  try {
    const mathJSNode = mathJSParse(expression);
    return convertMathJSNode(mathJSNode);
  } catch (error) {
    throw new ParseError(`Failed to parse expression: ${expression}`, error);
  }
}

/**
 * Convert Math.js node to our type-safe AST
 */
function convertMathJSNode(node: MathNode): ExpressionNode {
  switch (node.type) {
    case 'ConstantNode':
      return convertConstantNode(node);
    case 'SymbolNode':
      return convertSymbolNode(node);
    case 'OperatorNode':
      return convertOperatorNode(node);
    case 'FunctionNode':
      return convertFunctionNode(node);
    case 'ParenthesisNode':
      // Flatten parentheses - just return the inner content
      return convertMathJSNode((node as MathJSParenthesisNode).content);
    default:
      throw new ParseError(`Unsupported node type: ${node.type}`);
  }
}

function convertConstantNode(node: MathNode): ConstantNode {
  const value = (node as MathJSConstantNode).value;

  // Handle different value types
  if (typeof value === 'number' || typeof value === 'bigint') {
    return createConstantNode(value);
  }

  // Handle special constants (pi, e, etc.)
  if (typeof value === 'string') {
    return createConstantNode(value);
  }

  // Handle complex numbers, fractions, etc.
  if (value && typeof value === 'object') {
    // For now, convert to string representation
    return createConstantNode(String(value));
  }

  return createConstantNode(String(value));
}

function convertSymbolNode(node: MathNode): SymbolNode {
  return createSymbolNode((node as MathJSSymbolNode).name);
}

/**
 * Maps Math.js relational operator spellings to our RelationalOperator union.
 * mathjs parses `==` (fn `equal`); a lone `=` is normalized to `==` upstream
 * by {@link normalizeRelationSyntax} before it ever reaches Math.js.
 */
const MATHJS_RELATIONAL_OPS: Readonly<Record<string, RelationalOperator>> = {
  '==': '=',
  '<': '<',
  '<=': '<=',
  '>': '>',
  '>=': '>=',
};

function convertOperatorNode(
  node: MathNode,
): OperatorNode | UnaryOperatorNode | RelationalNode | FunctionNode {
  const mathJSNode = node as MathJSOperatorNode;

  // Relational operators become first-class RelationalNodes
  const relationalOp = MATHJS_RELATIONAL_OPS[mathJSNode.op];
  if (relationalOp !== undefined) {
    const relArgs = mathJSNode.args;
    if (relArgs?.length !== 2) {
      throw new ParseError(`Relational operator ${mathJSNode.op} must have exactly 2 arguments`);
    }
    return createRelationalNode(relationalOp, [
      convertMathJSNode(relArgs[0]!),
      convertMathJSNode(relArgs[1]!),
    ]);
  }
  if (mathJSNode.op === '!=') {
    throw new ParseError('The != operator is not supported in relations');
  }

  const args = mathJSNode.args;
  if (!args || args.length === 0) {
    throw new ParseError(`Operator ${mathJSNode.op} must have at least 1 argument`);
  }

  // Postfix factorial (`5!`) is a function call in our AST
  if (mathJSNode.op === '!' && args.length === 1) {
    return createFunctionNode('factorial', [convertMathJSNode(args[0]!)]);
  }

  // Unary operators (-x, +x)
  if (args.length === 1) {
    const unaryOp = MATHJS_UNARY_OPS[mathJSNode.op];
    if (unaryOp === undefined) {
      throw new ParseError(`Unsupported operator: ${mathJSNode.op}`);
    }
    const convertedArgs = [convertMathJSNode(args[0]!)] as const;
    return createUnaryOperatorNode(unaryOp, UNARY_OPERATOR_FUNCTIONS[unaryOp], convertedArgs);
  }

  // Binary operators (x + y, x mod y, x .* y)
  if (args.length === 2) {
    const op = MATHJS_BINARY_OPS[mathJSNode.op];
    if (op === undefined) {
      throw new ParseError(`Unsupported operator: ${mathJSNode.op}`);
    }
    const convertedArgs = [convertMathJSNode(args[0]!), convertMathJSNode(args[1]!)] as const;
    return createOperatorNode(op, OPERATOR_FUNCTIONS[op], convertedArgs);
  }

  throw new ParseError(`Operator ${mathJSNode.op} has ${args.length} arguments, expected 1 or 2`);
}

/**
 * Math.js binary operator spellings the evaluator supports, mapped to our
 * {@link Operator} union. `mod` is the word form of `%`; the element-wise
 * `.*`, `./` and `.^` reduce to their scalar forms because every operand
 * here is a scalar. Any other spelling (`and`, `or`, `xor`, `&`, `|`,
 * `<<`, `>>`, `>>>`, `to`, `in`, ...) is a ParseError.
 */
const MATHJS_BINARY_OPS: Readonly<Record<string, Operator>> = {
  '+': '+',
  '-': '-',
  '*': '*',
  '/': '/',
  '^': '^',
  '%': '%',
  mod: '%',
  '.*': '*',
  './': '/',
  '.^': '^',
};

/**
 * Math.js unary operator spellings the evaluator supports. `not`, `~` and
 * the transpose `'` are ParseErrors; postfix `!` is handled separately.
 */
const MATHJS_UNARY_OPS: Readonly<Record<string, UnaryOperator>> = {
  '-': '-',
  '+': '+',
};

/** Function name recorded on each binary {@link OperatorNode}. */
const OPERATOR_FUNCTIONS: Readonly<Record<Operator, string>> = {
  '+': 'add',
  '-': 'subtract',
  '*': 'multiply',
  '/': 'divide',
  '^': 'pow',
  '%': 'mod',
};

/** Function name recorded on each {@link UnaryOperatorNode}. */
const UNARY_OPERATOR_FUNCTIONS: Readonly<Record<UnaryOperator, string>> = {
  '-': 'unaryMinus',
  '+': 'unaryPlus',
};

function convertFunctionNode(node: MathNode): ExpressionNode {
  const mathJSNode = node as MathJSFunctionNode;
  const fn = mathJSNode.fn?.name || mathJSNode.name;

  if (fn !== undefined && Object.hasOwn(COMBINATORIC_FUNCTIONS, fn)) {
    return convertCombinatoricNode(fn as keyof typeof COMBINATORIC_FUNCTIONS, mathJSNode.args);
  }

  if (!fn || !isMathFunction(fn)) {
    throw new ParseError(`Unknown function: ${fn}`);
  }

  const [min, max] = FUNCTION_ARITY[fn];
  const count = mathJSNode.args.length;
  if (count < min || count > max) {
    const expected = min === max ? `${min}` : `${min} to ${max}`;
    throw new ParseError(`Function ${fn} takes ${expected} argument(s), got ${count}`);
  }

  const args = mathJSNode.args.map((arg: MathNode) => convertMathJSNode(arg));
  if (fn === 'log' && args.length === 2) {
    return createOperatorNode('/', 'divide', [
      createFunctionNode('ln', [args[0]!]),
      createFunctionNode('ln', [args[1]!]),
    ]);
  }

  return createFunctionNode(fn, args);
}

/**
 * Accepted argument counts per function as `[min, max]`. `log(x)` is the
 * natural logarithm and `log(x, b)` the base-b logarithm, which the parser
 * rewrites to `ln x / ln b`, so no AST consumer sees a two-argument `log`;
 * every other function takes exactly one argument.
 */
const FUNCTION_ARITY: Readonly<Record<MathFunction, readonly [min: number, max: number]>> = {
  sin: [1, 1],
  cos: [1, 1],
  tan: [1, 1],
  sec: [1, 1],
  csc: [1, 1],
  cot: [1, 1],
  asin: [1, 1],
  acos: [1, 1],
  atan: [1, 1],
  asec: [1, 1],
  acsc: [1, 1],
  acot: [1, 1],
  sinh: [1, 1],
  cosh: [1, 1],
  tanh: [1, 1],
  sqrt: [1, 1],
  cbrt: [1, 1],
  exp: [1, 1],
  log: [1, 2],
  ln: [1, 1],
  log10: [1, 1],
  log2: [1, 1],
  abs: [1, 1],
  ceil: [1, 1],
  floor: [1, 1],
  round: [1, 1],
  factorial: [1, 1],
  Si: [1, 1],
  Ci: [1, 1],
  erf: [1, 1],
  li: [1, 1],
};

/**
 * Two-argument combinatoric functions, rewritten into factorial ratios:
 * `nCr(n, r) = round(n! / (r! (n - r)!))` and `nPr(n, r) = round(n! / (n - r)!)`.
 * The `round` removes the floating-point residue of the division, so the
 * result is exact for every result below 10^15 (checked against BigInt for
 * n <= 170); larger results may be off by one. The factorials reject
 * non-integers, negative `n - r` and `n > 170`.
 */
const COMBINATORIC_FUNCTIONS = { nCr: true, nPr: true } as const;

function convertCombinatoricNode(
  fn: keyof typeof COMBINATORIC_FUNCTIONS,
  rawArgs: readonly MathNode[],
): ExpressionNode {
  if (rawArgs.length !== 2) {
    throw new ParseError(`Function ${fn} takes 2 argument(s), got ${rawArgs.length}`);
  }
  const n = convertMathJSNode(rawArgs[0]!);
  const r = convertMathJSNode(rawArgs[1]!);
  const fact = (arg: ExpressionNode) => createFunctionNode('factorial', [arg]);
  const nMinusR = fact(createOperatorNode('-', 'subtract', [n, r]));
  const denominator =
    fn === 'nCr' ? createOperatorNode('*', 'multiply', [fact(r), nMinusR]) : nMinusR;
  return createFunctionNode('round', [createOperatorNode('/', 'divide', [fact(n), denominator])]);
}

/**
 * Valid math function names as a module-level Set for O(1) lookup
 * without allocating a new array on every call.
 */
const VALID_MATH_FUNCTIONS: ReadonlySet<string> = new Set<MathFunction>([
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'asin',
  'acos',
  'atan',
  'asec',
  'acsc',
  'acot',
  'sinh',
  'cosh',
  'tanh',
  'sqrt',
  'cbrt',
  'exp',
  'log',
  'ln',
  'log10',
  'log2',
  'abs',
  'ceil',
  'floor',
  'round',
  'factorial',
  'Si',
  'Ci',
  'erf',
  'li',
]);

/**
 * Type guard for math functions
 */
function isMathFunction(name: string): name is MathFunction {
  return VALID_MATH_FUNCTIONS.has(name);
}

/**
 * Custom error class for parsing errors
 */
export class ParseError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'ParseError';
  }
}

/**
 * Utility function to validate expression syntax without full parsing
 * @param expression - Expression string to validate
 * @returns true if valid, false otherwise
 */
export function isValidExpression(expression: string): boolean {
  try {
    parse(expression);
    return true;
  } catch {
    return false;
  }
}

/**
 * Matches a lone `=` that is not part of `==`, `<=`, `>=`, or `!=`.
 * Lookbehind excludes a preceding comparison char; lookahead excludes `==`.
 */
const LONE_EQUALS = /(?<![<>=!])=(?!=)/g;

/**
 * Normalizes user-facing relation syntax into what Math.js can parse:
 *  - Unicode `≤` / `≥` become `<=` / `>=`
 *  - A lone `=` (mathematical equality) becomes `==` — Math.js would
 *    otherwise parse `y = x^2` as an AssignmentNode and reject `x^2 = y`.
 */
export function normalizeRelationSyntax(expression: string): string {
  return expression.replaceAll('≤', '<=').replaceAll('≥', '>=').replace(LONE_EQUALS, '==');
}

/**
 * Quick check whether an expression contains relational syntax
 * (`=`, `==`, `<`, `<=`, `>`, `>=`, `≤`, `≥`) and should be routed through
 * {@link parseRelationSystem} instead of {@link parse}.
 * Comparison characters have no other meaning in math expressions, so a
 * simple character-class scan is sufficient.
 */
export function isRelationalExpression(expression: string): boolean {
  return /[<>=≤≥]/.test(expression);
}

/**
 * Parses an expression containing relational operators into one or more
 * {@link RelationalNode}s.
 *
 *  - A binary relation (`x^2+y^2=25`, `y<2*x+1`) yields a single node.
 *  - A chained comparison (`1<x<2`) decomposes into consecutive-pair
 *    relations (`[1<x, x<2]`).
 *  - Anything without a top-level relation throws {@link ParseError}.
 */
export function parseRelationSystem(expression: string): RelationalNode[] {
  const normalized = normalizeRelationSyntax(expression);

  let mathJSNode: MathNode;
  try {
    mathJSNode = mathJSParse(normalized);
  } catch (error) {
    throw new ParseError(`Failed to parse relation: ${expression}`, error);
  }

  // Chained comparison — mathjs's own RelationalNode ({conditionals, params})
  if (mathJSNode.type === 'RelationalNode') {
    const chained = mathJSNode as MathJSRelationalNode;
    const relations: RelationalNode[] = [];
    for (let i = 0; i < chained.conditionals.length; i++) {
      const op = CHAINED_CONDITIONAL_OPS[chained.conditionals[i]!];
      if (op === undefined) {
        throw new ParseError(`Unsupported chained comparison operator: ${chained.conditionals[i]}`);
      }
      relations.push(
        createRelationalNode(op, [
          convertMathJSNode(chained.params[i]!),
          convertMathJSNode(chained.params[i + 1]!),
        ]),
      );
    }
    return relations;
  }

  const converted = (() => {
    try {
      return convertMathJSNode(mathJSNode);
    } catch (error) {
      if (error instanceof ParseError) throw error;
      throw new ParseError(`Failed to parse relation: ${expression}`, error);
    }
  })();

  if (!isRelationalNode(converted)) {
    throw new ParseError(`Expression is not a relation: ${expression}`);
  }
  return [converted];
}

/**
 * Math.js chained-comparison conditional names → our RelationalOperator.
 */
const CHAINED_CONDITIONAL_OPS: Readonly<Record<string, RelationalOperator>> = {
  equal: '=',
  smaller: '<',
  smallerEq: '<=',
  larger: '>',
  largerEq: '>=',
};

/**
 * Built-in mathematical constants and their values. The evaluator resolves a
 * symbol through this map after the caller's variable bindings, and
 * {@link extractVariables} leaves these names out, so the two always agree.
 * `i` is not here: the real-valued evaluator has no complex numbers, so `i`
 * is an ordinary variable.
 */
export const BUILTIN_CONSTANTS: ReadonlyMap<string, number> = new Map([
  ['pi', Math.PI],
  ['π', Math.PI],
  ['e', Math.E],
  ['tau', 2 * Math.PI],
  ['τ', 2 * Math.PI],
  ['phi', (1 + Math.sqrt(5)) / 2],
  ['φ', (1 + Math.sqrt(5)) / 2],
]);

/**
 * Extract all variable names from an expression
 * @param expression - Expression string or parsed AST
 * @returns Set of variable names (excludes the {@link BUILTIN_CONSTANTS}: pi, e, tau, phi)
 */
export function extractVariables(expression: string | ExpressionNode): Set<string> {
  const variables = new Set<string>();

  function traverse(node: ExpressionNode): void {
    if (node.type === NodeType.SymbolNode && node.name && !BUILTIN_CONSTANTS.has(node.name)) {
      variables.add(node.name);
    } else if (node.args) {
      node.args.forEach(traverse);
    }
  }

  // Relational strings ('x^2+y^2<25', '1<x<2') decompose into RelationalNodes,
  // whose `args` make the same traversal work unchanged.
  const roots: readonly ExpressionNode[] =
    typeof expression === 'string'
      ? isRelationalExpression(expression)
        ? parseRelationSystem(expression)
        : [parse(expression)]
      : [expression];

  for (const root of roots) {
    traverse(root);
  }
  return variables;
}
