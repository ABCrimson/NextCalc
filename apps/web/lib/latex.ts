/**
 * Calculator expression → LaTeX for display and export.
 *
 * The input goes through the math-engine parser and `astToLatex`, the same
 * AST the evaluator works on, so nested calls, identifiers, fractions and
 * constants render correctly. Numeric constants keep their typed spelling.
 * Input the parser rejects (for example a half-typed expression) is shown
 * verbatim in `\texttt{}`.
 */

import {
  createConstantNode,
  type ExpressionNode,
  isConstantNode,
  parse,
} from '@nextcalc/math-engine/parser';
import { astToLatex } from '@nextcalc/math-engine/symbolic';

const TEXTTT_ESCAPES: Readonly<Record<string, string>> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  '%': '\\%',
  $: '\\$',
  '#': '\\#',
  '&': '\\&',
  _: '\\_',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
};

/** The engine emits symbol names verbatim; a whole-word `pi` is the constant. */
const PI_SYMBOL = /(?<![A-Za-z_\\])pi(?![A-Za-z0-9_])/g;

/** Numeric literals in source order, with their typed spelling. */
const NUMBER_LITERAL = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;

/** Typed spelling to LaTeX: `1e-12` becomes `1\times 10^{-12}`. */
function literalToLatex(spelling: string): string {
  const match = /^(.*?)[eE]([+-]?\d+)$/.exec(spelling);
  if (!match) return spelling;
  return `${match[1]}\\times 10^{${Number.parseInt(match[2] ?? '0', 10)}}`;
}

function childrenOf(node: ExpressionNode): readonly ExpressionNode[] | undefined {
  const args = (node as { args?: readonly ExpressionNode[] }).args;
  return Array.isArray(args) ? args : undefined;
}

function countConstants(node: ExpressionNode): number {
  if (isConstantNode(node)) return 1;
  return (childrenOf(node) ?? []).reduce((n, arg) => n + countConstants(arg), 0);
}

/**
 * Replace each constant, in args order, with a string constant holding the
 * typed spelling so `astToLatex` echoes the digits instead of rounding them.
 */
function withSourceSpellings(node: ExpressionNode, spellings: string[]): ExpressionNode {
  if (isConstantNode(node)) {
    const spelling = spellings.shift();
    return spelling === undefined ? node : createConstantNode(literalToLatex(spelling));
  }
  const args = childrenOf(node);
  if (!args) return node;
  return {
    ...node,
    args: args.map((arg) => withSourceSpellings(arg, spellings)),
  } as ExpressionNode;
}

/** Convert a plain math expression string to LaTeX notation. */
export function convertToLatex(expr: string): string {
  const trimmed = expr.trim();
  if (trimmed === '') return '';
  try {
    const ast = parse(trimmed);
    const spellings = trimmed.match(NUMBER_LITERAL) ?? [];
    const source =
      countConstants(ast) === spellings.length ? withSourceSpellings(ast, [...spellings]) : ast;
    return astToLatex(source).replace(/ % /g, ' \\bmod ').replace(PI_SYMBOL, '\\pi');
  } catch {
    return `\\texttt{${trimmed.replace(/[\\{}%$#&_~^]/g, (ch) => TEXTTT_ESCAPES[ch] ?? ch)}}`;
  }
}
