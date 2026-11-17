/**
 * Type-safe Abstract Syntax Tree for mathematical expressions.
 *
 * `ExpressionNode` is a closed discriminated union over `type`: a
 * `switch (node.type)` narrows each case to its node interface, and
 * {@link assertNever} in the default branch turns a missing case into a
 * compile error. Each member declares the fields of the other members as
 * optional `never`, so `node.args`, `node.name` or `node.value` stay readable
 * on the union itself (`undefined` on the members that lack them).
 */

export type ExpressionNode =
  | ConstantNode
  | SymbolNode
  | OperatorNode
  | UnaryOperatorNode
  | FunctionNode
  | RelationalNode;

export const NodeType = {
  // Literals
  ConstantNode: 'ConstantNode',
  SymbolNode: 'SymbolNode',

  // Operations
  OperatorNode: 'OperatorNode',
  UnaryOperatorNode: 'UnaryOperatorNode',
  FunctionNode: 'FunctionNode',
  RelationalNode: 'RelationalNode',
} as const satisfies Record<string, string>;

export type NodeType = (typeof NodeType)[keyof typeof NodeType];

// Type guards for runtime type checking
export function isConstantNode(node: ExpressionNode): node is ConstantNode {
  return node.type === NodeType.ConstantNode;
}

export function isSymbolNode(node: ExpressionNode): node is SymbolNode {
  return node.type === NodeType.SymbolNode;
}

export function isOperatorNode(node: ExpressionNode): node is OperatorNode {
  return node.type === NodeType.OperatorNode;
}

export function isUnaryOperatorNode(node: ExpressionNode): node is UnaryOperatorNode {
  return node.type === NodeType.UnaryOperatorNode;
}

export function isFunctionNode(node: ExpressionNode): node is FunctionNode {
  return node.type === NodeType.FunctionNode;
}

export function isRelationalNode(node: ExpressionNode): node is RelationalNode {
  return node.type === NodeType.RelationalNode;
}

// Union members. The optional `never` fields name what the other members carry.
export interface ConstantNode {
  readonly type: typeof NodeType.ConstantNode;
  readonly value: number | bigint | string;
  readonly name?: never;
  readonly op?: never;
  readonly fn?: never;
  readonly args?: never;
}

export interface SymbolNode {
  readonly type: typeof NodeType.SymbolNode;
  readonly name: string;
  readonly value?: never;
  readonly op?: never;
  readonly fn?: never;
  readonly args?: never;
}

export interface OperatorNode {
  readonly type: typeof NodeType.OperatorNode;
  readonly op: Operator;
  readonly fn: string;
  readonly args: readonly [ExpressionNode, ExpressionNode];
  readonly value?: never;
  readonly name?: never;
}

export interface UnaryOperatorNode {
  readonly type: typeof NodeType.UnaryOperatorNode;
  readonly op: UnaryOperator;
  readonly fn: string;
  readonly args: readonly [ExpressionNode];
  readonly value?: never;
  readonly name?: never;
}

export interface FunctionNode {
  readonly type: typeof NodeType.FunctionNode;
  readonly fn: MathFunction;
  readonly args: readonly ExpressionNode[];
  readonly value?: never;
  readonly name?: never;
  readonly op?: never;
}

/**
 * Relational (comparison) node — a binary relation between two expressions.
 * `=` denotes mathematical equality (an equation, not an assignment).
 */
export interface RelationalNode {
  readonly type: typeof NodeType.RelationalNode;
  readonly op: RelationalOperator;
  readonly args: readonly [ExpressionNode, ExpressionNode];
  readonly value?: never;
  readonly name?: never;
  readonly fn?: never;
}

// Supported binary operators
export type Operator = '+' | '-' | '*' | '/' | '^' | '%';

// Supported relational operators (mathematical `=`, not assignment)
export type RelationalOperator = '=' | '<' | '<=' | '>' | '>=';

// Supported unary operators
export type UnaryOperator = '-' | '+';

// Supported mathematical functions
export type MathFunction =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'sec'
  | 'csc'
  | 'cot'
  | 'asin'
  | 'acos'
  | 'atan'
  | 'asec'
  | 'acsc'
  | 'acot'
  | 'sinh'
  | 'cosh'
  | 'tanh'
  | 'sqrt'
  | 'cbrt'
  | 'exp'
  | 'log'
  | 'ln'
  | 'log10'
  | 'log2'
  | 'abs'
  | 'ceil'
  | 'floor'
  | 'round'
  | 'factorial'
  /** Binomial coefficient: nCr(n, r) = n! / (r! (n − r)!) for integers 0 ≤ r ≤ n, computed exactly in BigInt and rounded to the nearest double */
  | 'nCr'
  /** Permutations: nPr(n, r) = n! / (n − r)! for integers 0 ≤ r ≤ n, computed exactly in BigInt and rounded to the nearest double */
  | 'nPr'
  /** Sine Integral: Si(x) = ∫₀ˣ sin(t)/t dt */
  | 'Si'
  /** Cosine Integral: Ci(x) = −∫ₓ^∞ cos(t)/t dt */
  | 'Ci'
  /** Error Function: erf(x) = (2/√π) ∫₀ˣ exp(−t²) dt */
  | 'erf'
  /** Logarithmic Integral: li(x) = ∫₀ˣ 1/ln(t) dt */
  | 'li';

// AST builder functions (smart constructors)
export function createConstantNode(value: number | bigint | string): ConstantNode {
  return {
    type: NodeType.ConstantNode,
    value,
  };
}

export function createSymbolNode(name: string): SymbolNode {
  return {
    type: NodeType.SymbolNode,
    name,
  };
}

export function createOperatorNode(
  op: Operator,
  fn: string,
  args: readonly [ExpressionNode, ExpressionNode],
): OperatorNode {
  return {
    type: NodeType.OperatorNode,
    op,
    fn,
    args,
  };
}

export function createUnaryOperatorNode(
  op: UnaryOperator,
  fn: string,
  args: readonly [ExpressionNode],
): UnaryOperatorNode {
  return {
    type: NodeType.UnaryOperatorNode,
    op,
    fn,
    args,
  };
}

export function createFunctionNode(
  fn: MathFunction,
  args: readonly ExpressionNode[],
): FunctionNode {
  return {
    type: NodeType.FunctionNode,
    fn,
    args,
  };
}

export function createRelationalNode(
  op: RelationalOperator,
  args: readonly [ExpressionNode, ExpressionNode],
): RelationalNode {
  return {
    type: NodeType.RelationalNode,
    op,
    args,
  };
}

// Visitor pattern for AST traversal
export interface ASTVisitor<T> {
  visitConstant(node: ConstantNode): T;
  visitSymbol(node: SymbolNode): T;
  visitOperator(node: OperatorNode): T;
  visitUnaryOperator(node: UnaryOperatorNode): T;
  visitFunction(node: FunctionNode): T;
  visitRelational(node: RelationalNode): T;
}

export function visit<T>(node: ExpressionNode, visitor: ASTVisitor<T>): T {
  switch (node.type) {
    case NodeType.ConstantNode:
      return visitor.visitConstant(node);
    case NodeType.SymbolNode:
      return visitor.visitSymbol(node);
    case NodeType.OperatorNode:
      return visitor.visitOperator(node);
    case NodeType.UnaryOperatorNode:
      return visitor.visitUnaryOperator(node);
    case NodeType.FunctionNode:
      return visitor.visitFunction(node);
    case NodeType.RelationalNode:
      return visitor.visitRelational(node);
    default:
      return assertNever(node);
  }
}

/**
 * Exhaustiveness check for a `switch` over `ExpressionNode['type']`: the call
 * compiles only when every node kind is handled, so `value` is `never`. At
 * runtime it throws for a value from outside the type system (untyped input
 * whose `type` names no node kind).
 */
export function assertNever(value: never): never {
  const input: unknown = value;
  const kind =
    typeof input === 'object' && input !== null && 'type' in input
      ? String(input.type)
      : String(input);
  throw new Error(`Unknown node type: ${kind}`);
}
