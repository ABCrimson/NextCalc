/**
 * Shared AST walkers for the symbolic modules.
 *
 * Every walker is built on `mapChildren`, which knows the child layout of each
 * node kind (operator, unary operator, function, relation), so no walker can
 * forget a node kind.
 *
 * @module @nextcalc/math-engine/symbolic/ast-walk
 */

import type { ExpressionNode } from '../parser/ast';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createRelationalNode,
  createUnaryOperatorNode,
  isFunctionNode,
  isOperatorNode,
  isRelationalNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';

/**
 * Rebuild `node` with `f` applied to each direct child. Leaves (constants and
 * symbols) are returned as they are, and so is any node whose children all map
 * to themselves, so `mapChildren(node, (c) => c) === node`.
 */
export function mapChildren(
  node: ExpressionNode,
  f: (child: ExpressionNode) => ExpressionNode,
): ExpressionNode {
  if (isOperatorNode(node)) {
    const left = f(node.args[0]);
    const right = f(node.args[1]);
    if (left === node.args[0] && right === node.args[1]) return node;
    return createOperatorNode(node.op, node.fn, [left, right] as const);
  }
  if (isUnaryOperatorNode(node)) {
    const operand = f(node.args[0]);
    if (operand === node.args[0]) return node;
    return createUnaryOperatorNode(node.op, node.fn, [operand] as const);
  }
  if (isFunctionNode(node)) {
    const args = node.args.map(f);
    if (args.every((arg, i) => arg === node.args[i])) return node;
    return createFunctionNode(node.fn, args);
  }
  if (isRelationalNode(node)) {
    const left = f(node.args[0]);
    const right = f(node.args[1]);
    if (left === node.args[0] && right === node.args[1]) return node;
    return createRelationalNode(node.op, [left, right] as const);
  }
  return node;
}

/** True when `pred` holds for `node` or any of its descendants. */
export function someNode(node: ExpressionNode, pred: (n: ExpressionNode) => boolean): boolean {
  if (pred(node)) return true;
  return node.args?.some((child) => someNode(child, pred)) ?? false;
}

/** True when the symbol `variable` occurs anywhere in `node`, unary operands included. */
export function containsVariable(node: ExpressionNode, variable: string): boolean {
  return someNode(node, (n) => isSymbolNode(n) && n.name === variable);
}

/**
 * Replace every occurrence of the symbol `variable` in `node` by `replacement`
 * (a number becomes a constant node). Unchanged subtrees are shared, not copied.
 */
export function substitute(
  node: ExpressionNode,
  variable: string,
  replacement: ExpressionNode | number,
): ExpressionNode {
  const value = typeof replacement === 'number' ? createConstantNode(replacement) : replacement;
  const walk = (n: ExpressionNode): ExpressionNode =>
    isSymbolNode(n) ? (n.name === variable ? value : n) : mapChildren(n, walk);
  return walk(node);
}
