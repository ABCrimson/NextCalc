/**
 * Worksheet math-cell input → LaTeX for display.
 *
 * The input goes through the engine's parser and `astToLatex`, the same AST
 * the evaluator works on, so the displayed expression always matches what was
 * computed. Named constants and Greek letters render as TeX symbols. Input the
 * parser rejects, and input with a factorial (which `astToLatex` drops), is
 * shown verbatim in `\texttt{}`.
 */

import {
  createSymbolNode,
  type ExpressionNode,
  isSymbolNode,
  parse,
} from '@nextcalc/math-engine/parser';
import { astToLatex } from '@nextcalc/math-engine/symbolic';

/**
 * Split "name = expr" into `{ name, rhs }`, or return null when the input is
 * not an assignment ("==" is a comparison, never an assignment).
 */
export function parseAssignment(input: string): { name: string; rhs: string } | null {
  const match = /^\s*([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(input.trim());
  if (!match) return null;
  if (input.includes('==')) return null;
  return { name: match[1] ?? '', rhs: match[2] ?? '' };
}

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

/** Raw input as monospace text, with TeX specials escaped. */
function rawTexttt(input: string): string {
  return `\\texttt{${input.replace(/[\\{}%$#&_~^]/g, (ch) => TEXTTT_ESCAPES[ch] ?? ch)}}`;
}

/** Symbol names that render as TeX control sequences rather than italic letters. */
const SYMBOL_LATEX: Readonly<Record<string, string>> = {
  pi: '\\pi',
  tau: '\\tau',
  theta: '\\theta',
  alpha: '\\alpha',
  beta: '\\beta',
  gamma: '\\gamma',
  delta: '\\delta',
  lambda: '\\lambda',
  mu: '\\mu',
  sigma: '\\sigma',
  phi: '\\phi',
  omega: '\\omega',
  Infinity: '\\infty',
};

/** Replace mapped symbols with their TeX names, at any depth. */
function texSymbols(node: ExpressionNode): ExpressionNode {
  if (isSymbolNode(node)) {
    const tex = SYMBOL_LATEX[node.name];
    return tex === undefined ? node : createSymbolNode(tex);
  }
  if (node.args === undefined) return node;
  return { ...node, args: node.args.map(texSymbols) };
}

/** True when the tree contains a factorial (postfix `!` or `factorial()`). */
function hasFactorial(node: ExpressionNode): boolean {
  if (node.type === 'UnaryOperatorNode' && 'op' in node && node.op === '!') return true;
  if (node.type === 'FunctionNode' && 'fn' in node && node.fn === 'factorial') return true;
  return node.args?.some(hasFactorial) ?? false;
}

/** Render one expression; null when the parser rejects it or it has a factorial. */
function expressionLatexOrNull(expr: string): string | null {
  try {
    const ast = parse(expr);
    if (hasFactorial(ast)) return null;
    return astToLatex(texSymbols(ast));
  } catch {
    return null;
  }
}

/**
 * LaTeX for a math cell's input. An assignment renders as `name = <rhs>`;
 * anything unparseable falls back to the escaped raw input in `\texttt{}`.
 */
export function expressionToLatex(input: string): string {
  const trimmed = input.trim();
  const assignment = parseAssignment(trimmed);
  if (assignment) {
    const rhs = expressionLatexOrNull(assignment.rhs);
    return rhs === null ? rawTexttt(trimmed) : `${assignment.name} = ${rhs}`;
  }
  return expressionLatexOrNull(trimmed) ?? rawTexttt(trimmed);
}
