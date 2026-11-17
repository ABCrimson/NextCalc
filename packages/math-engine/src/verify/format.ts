import { solve } from '../solver/solve';
/**
 * Plain-text formatting for receipts (spec 3.1, P9). Own code: not formatTraceNumber, astToString or
 * astToLatex, which live behind the import fence.
 */
import type { ExpressionNode } from '../parser/ast';
import {
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isRelationalNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import type { Rational } from './rational';

export function formatNumber(x: number): string {
  return Object.is(x, -0) ? '0' : String(x);
}

export function formatRational(r: Rational): string {
  return r.d === 1n ? r.n.toString() : `${r.n.toString()}/${r.d.toString()}`;
}

const BINARY_PRECEDENCE = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 4 } as const;
const UNARY_PRECEDENCE = 3;
const ATOM_PRECEDENCE = 5;

// The parser flattens parentheses (parser.ts), so every node printed here is a real operation and
// the printer decides alone where parentheses go.
function precedence(node: ExpressionNode): number {
  if (isOperatorNode(node)) return BINARY_PRECEDENCE[node.op];
  if (isUnaryOperatorNode(node)) return UNARY_PRECEDENCE;
  if (isRelationalNode(node)) return 0;
  if (isConstantNode(node) && typeof node.value === 'number' && node.value < 0) {
    return UNARY_PRECEDENCE;
  }
  return ATOM_PRECEDENCE;
}

const wrap = (ast: ExpressionNode): string => `(${formatAst(ast)})`;

export function formatAst(node: ExpressionNode): string {
  if (isConstantNode(node)) {
    if (typeof node.value === 'number') return formatNumber(node.value);
    // A mathjs string literal parses back to the same string constant; bare text would not.
    return typeof node.value === 'string' ? JSON.stringify(node.value) : String(node.value);
  }
  if (isSymbolNode(node)) return node.name;
  if (isUnaryOperatorNode(node)) {
    const [arg] = node.args;
    return `${node.op}${precedence(arg) <= UNARY_PRECEDENCE ? wrap(arg) : formatAst(arg)}`;
  }
  if (isOperatorNode(node)) {
    const [left, right] = node.args;
    const p = BINARY_PRECEDENCE[node.op];
    const pl = precedence(left);
    const pr = precedence(right);
    const l = pl < p || (node.op === '^' && pl === p) ? wrap(left) : formatAst(left);
    const r = pr < p || (node.op !== '^' && pr === p) ? wrap(right) : formatAst(right);
    const symbol = node.op === '+' || node.op === '-' || node.op === '%' ? ` ${node.op} ` : node.op;
    return `${l}${symbol}${r}`;
  }
  if (isFunctionNode(node)) return `${node.fn}(${node.args.map(formatAst).join(', ')})`;
  if (isRelationalNode(node)) {
    const [left, right] = node.args;
    const side = (n: ExpressionNode): string => (isRelationalNode(n) ? wrap(n) : formatAst(n));
    return `${side(left)} ${node.op} ${side(right)}`;
  }
  return '';
}
