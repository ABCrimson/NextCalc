/**
 * Intent classification for the Line (spec 3.9.2). The procedure's steps are numbered as in the spec;
 * the classification table (spec 3.9.2) is `classify.test.ts`, verbatim in its intent columns.
 */
import type { ExpressionNode, RelationalNode } from '../parser/ast';
import { isConstantNode, isSymbolNode } from '../parser/ast';
import {
  extractVariables,
  isRelationalExpression,
  parse,
  parseRelationSystem,
} from '../parser/parser';
import { isExplicitYRelation } from '../parser/relation';
import { astToLatexExact } from '../symbolic/print';
import {
  KNOWN_FUNCTIONS,
  type NormalizedLine,
  normalizeLineInputMapped,
  type Rewrite,
} from './normalize';

export const LINE_ERROR_CODES = [
  'unexpected-end',
  'unexpected-token',
  'unbalanced-parens',
  'unknown-function',
  'decimal-comma',
  'generic',
] as const;
export type LineErrorCode = (typeof LINE_ERROR_CODES)[number];

export const UNSUPPORTED_REASONS = [
  'multiline',
  'too-long',
  'units',
  'matrix',
  'complex',
  'parameters',
] as const;
export type UnsupportedReason = (typeof UNSUPPORTED_REASONS)[number];

/** Plain strings only, so an Intent crosses the worker boundary by structured clone. */
export type Intent =
  | { readonly kind: 'empty' }
  | { readonly kind: 'number'; readonly text: string }
  | {
      readonly kind: 'function';
      readonly text: string;
      readonly variable: string;
      readonly params: readonly string[];
    }
  | {
      readonly kind: 'equation';
      readonly text: string;
      readonly lhs: string;
      readonly rhs: string;
      readonly variable: string;
      readonly params: readonly string[];
    }
  | { readonly kind: 'relation'; readonly text: string; readonly variables: readonly string[] }
  | {
      readonly kind: 'check';
      readonly left: string;
      readonly right: string;
      readonly variables: readonly string[];
    }
  | {
      readonly kind: 'error';
      readonly code: LineErrorCode;
      readonly at: number | null;
      readonly hint?: string;
    }
  | { readonly kind: 'unsupported'; readonly reason: UnsupportedReason };

export interface Classification {
  readonly intent: Intent;
  readonly rewrites: readonly Rewrite[];
  readonly readAs: string; // astToLatexExact of the parsed input (constants as the parser read them), or '' for empty, error and unsupported
}

/** Step 1: longer raw input is unsupported `too-long`. */
export const MAX_LINE_LENGTH = 500;

/**
 * Step 1, units: a number followed by one of these words (`3 km`, `20 min`), or a `to`/`in` conversion word
 * between two operands (`in m/s`). Single letters (`m`, `s`, `g`) are left out on purpose: `2 m` is far more
 * often a product with a variable; `sec` and `deg` are left out because `sec` is a function and `deg` an angle.
 */
const UNIT_WORDS = [
  'km',
  'cm',
  'mm',
  'nm',
  'µm',
  'mi',
  'ft',
  'yd',
  'inch',
  'inches',
  'kg',
  'mg',
  'lb',
  'lbs',
  'oz',
  'min',
  'mins',
  'hr',
  'hrs',
  'hour',
  'hours',
  'ms',
  'ns',
  'µs',
  'mph',
  'kph',
  'kmh',
  'ml',
  'mL',
  'gal',
  'qt',
  'Hz',
  'kHz',
  'MHz',
  'GHz',
  'kW',
  'MW',
  'kWh',
  'kJ',
  'cal',
  'kcal',
  'eV',
  'Pa',
  'kPa',
  'MPa',
  'atm',
  'psi',
  'mol',
  'degC',
  'degF',
  '°C',
  '°F',
] as const;
const NUMBER_THEN_UNIT = new RegExp(
  `(?<![\\p{L}\\p{N}_.])(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:[eE][+-]?\\d+)? ?(?:${[...UNIT_WORDS].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}_(])`,
  'u',
);
const CONVERSION_WORD = /[\p{L}\p{N}_)]\s+(?:to|in)\s+[\p{L}\p{N}_(]/u;

/** Step 7: the variable a function or equation is read in; the rest are its params (alphabetical). */
const PREFERRED_VARIABLES = ['x', 't', 'theta', 'θ', 'n'] as const;

/** Parenthesis depth before each index of `text` (`(` and `[` open, `)` and `]` close). */
function depthsOf(text: string): number[] {
  const depths: number[] = [];
  let depth = 0;
  for (const ch of text.split('')) {
    depths.push(depth);
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && depth > 0) depth--;
  }
  return depths;
}

/** Index of the first match of `pattern` (global) whose `offset`-th unit is at depth 0, or -1. */
function topLevelIndex(text: string, pattern: RegExp, offset = 0): number {
  const depths = depthsOf(text);
  for (const match of text.matchAll(pattern)) {
    if (depths[match.index + offset] === 0) return match.index + offset;
  }
  return -1;
}

/** Step 1, in order: too-long, multiline, matrix, units. */
function unsupportedReason(raw: string): UnsupportedReason | null {
  if (raw.length > MAX_LINE_LENGTH) return 'too-long';
  if (/[\r\n]/.test(raw)) return 'multiline';
  if (topLevelIndex(raw, /\[/g) >= 0) return 'matrix';
  if (NUMBER_THEN_UNIT.test(raw) || CONVERSION_WORD.test(raw)) return 'units';
  return null;
}

/** Step 7: x, else t, else theta or θ, else n, else the alphabetically first; then the others alphabetically. */
function orderVariables(names: Iterable<string>): string[] {
  const sorted = [...new Set(names)].sort();
  const first = PREFERRED_VARIABLES.find((name) => sorted.includes(name)) ?? sorted[0];
  return first === undefined ? [] : [first, ...sorted.filter((name) => name !== first)];
}

/** Step 8, the mathjs message to a code, in the spec's order. */
function codeOf(message: string): LineErrorCode {
  if (message.includes('Unexpected end of expression')) return 'unexpected-end';
  if (message.includes('Parenthesis')) return 'unbalanced-parens';
  if (message.includes('Unexpected')) return 'unexpected-token';
  if (message.startsWith('Unknown function')) return 'unknown-function';
  return 'generic';
}

/**
 * Ruling 108 f: an error position is never missing. A code other than `generic` is returned only with a raw
 * index; without one the error is `generic` at `null`.
 */
function errorAt(code: LineErrorCode, at: number | undefined): Intent {
  return at === undefined
    ? { kind: 'error', code: 'generic', at: null }
    : { kind: 'error', code, at };
}

/**
 * Ruling 108 f: the normalized-text index of the first call of `name` (the whole name, not the end of a
 * longer identifier, followed by `(`), or -1.
 */
function callIndex(text: string, name: string): number {
  for (let i = text.indexOf(`${name}(`); i >= 0; i = text.indexOf(`${name}(`, i + 1)) {
    // Not the end of a longer identifier (`a2foo(`); a number before the name (`2foo(`) is a product.
    if (!/[\p{L}_][\p{L}\p{N}_]*$/u.test(text.slice(0, i))) return i;
  }
  return -1;
}

/**
 * Step 8. A top-level `\d,\d` in the raw text is a decimal comma (hint: that comma as a point); otherwise the
 * engine error's `cause` (or the error itself, for parseRelationSystem's own conversion errors) gives the code
 * and `char` (1-based in the string mathjs read): `toText` maps `char - 1` to a normalized-text index, and the
 * source map of normalize.ts maps that to the raw input. The engine's converter errors carry no `char`: an
 * unknown function (`Unknown function: foo`, parser.ts) is located by its name in the normalized text, and
 * anything else without a position is `generic` at `null` (ruling 108 f).
 */
function errorIntent(
  raw: string,
  line: NormalizedLine,
  error: unknown,
  toText: (i: number) => number,
): Intent {
  const comma = topLevelIndex(raw, /\d,\d/g, 1);
  if (comma >= 0) {
    return {
      kind: 'error',
      code: 'decimal-comma',
      at: comma,
      hint: `${raw.slice(0, comma)}.${raw.slice(comma + 1)}`,
    };
  }
  const source: unknown = error instanceof Error && error.cause !== undefined ? error.cause : error;
  // Cast: the spec's own reading of a thrown value (spec 3.9.2 step 8); both fields are re-checked by typeof below.
  const detail = (typeof source === 'object' && source !== null ? source : {}) as {
    readonly char?: unknown;
    readonly message?: unknown;
  };
  const message = typeof detail.message === 'string' ? detail.message : '';
  const code = codeOf(message);
  if (typeof detail.char === 'number') {
    const textIndex = Math.min(Math.max(toText(detail.char - 1), 0), line.text.length);
    return errorAt(code, line.rawIndex[textIndex]);
  }
  const name =
    code === 'unknown-function' ? /^Unknown function: (.+)$/.exec(message)?.[1] : undefined;
  const call = name === undefined ? -1 : callIndex(line.text, name);
  return errorAt(code, call < 0 ? undefined : line.rawIndex[call]);
}

/**
 * Step 6 and two guards of the same kind: a symbol `i` is unsupported `complex` (extractVariables would read it
 * as a variable); a known function name used as a symbol (`sin` in `2 sin`) is an `unexpected-token` at that
 * name, and a string constant (`"a"`, `true`) a `generic` error, since neither is a variable or a number.
 */
function nodeProblem(
  roots: readonly ExpressionNode[],
  text: string,
  line: NormalizedLine,
): Intent | null {
  let fnSymbol: string | null = null;
  let stringConstant = false;
  let complex = false;
  const walk = (node: ExpressionNode): void => {
    if (isSymbolNode(node)) {
      if (node.name === 'i') complex = true;
      else if (KNOWN_FUNCTIONS.has(node.name)) fnSymbol ??= node.name;
    } else if (isConstantNode(node)) {
      if (typeof node.value === 'string') stringConstant = true;
    } else {
      for (const arg of node.args) walk(arg);
    }
  };
  for (const root of roots) walk(root);
  if (complex) return { kind: 'unsupported', reason: 'complex' };
  if (fnSymbol !== null) {
    // The bare name: not inside a longer identifier (`asin`, `x2sin`; `2sin` is a product) and not a call
    // (`sin(` and `sin (` are calls, never this symbol).
    const index = text.search(
      new RegExp(`(?<![\\p{L}_][\\p{L}\\p{N}_]*)${fnSymbol}(?![\\p{L}\\p{N}_]|\\s*\\()`, 'u'),
    );
    return errorAt('unexpected-token', index < 0 ? undefined : line.rawIndex[index]);
  }
  if (stringConstant) return { kind: 'error', code: 'generic', at: null };
  return null;
}

/** `text.slice(start, end)` trimmed, with the text index of its first unit. */
function sideOf(
  text: string,
  start: number,
  end: number,
): { readonly text: string; readonly start: number } {
  const slice = text.slice(start, end);
  const lead = slice.length - slice.trimStart().length;
  return { text: slice.trim(), start: start + lead };
}

/** For each index of normalizeRelationSyntax(text) (`≤`, `≥`, a lone `=` each become two units), its text index. */
function relationSourceMap(text: string): number[] {
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const lone = ch === '=' && !/[<>=!]/.test(text[i - 1] ?? '') && text[i + 1] !== '=';
    map.push(i);
    if (ch === '≤' || ch === '≥' || lone) map.push(i);
  }
  map.push(text.length);
  return map;
}

const RELATION_LATEX: Readonly<Record<RelationalNode['op'], string>> = {
  '=': '=',
  '<': '<',
  '<=': '\\le',
  '>': '>',
  '>=': '\\ge',
};

/** One relation through astToLatexExact; a chain `1 < x < 2` as one line, each shared middle printed once. */
function relationsLatex(relations: readonly RelationalNode[]): string {
  const [first, ...rest] = relations;
  if (first === undefined) return '';
  return [
    astToLatexExact(first),
    ...rest.map((r) => `${RELATION_LATEX[r.op]} ${astToLatexExact(r.args[1])}`),
  ].join(' ');
}

function classifyNormalized(
  raw: string,
  line: NormalizedLine,
): Intent | { readonly intent: Intent; readonly readAs: string } {
  const { text } = line;
  const fail = (error: unknown, toText: (i: number) => number): Intent =>
    errorIntent(raw, line, error, toText);

  // Step 3: a top-level `?=` splits into a check.
  const split = topLevelIndex(text, /\?=/g);
  if (split >= 0) {
    const left = sideOf(text, 0, split);
    const right = sideOf(text, split + 2, text.length);
    if (left.text === '') return errorAt('unexpected-token', line.rawIndex[split]);
    if (right.text === '') return errorAt('unexpected-end', line.rawIndex[text.length]);
    const asts: ExpressionNode[] = [];
    for (const side of [left, right]) {
      try {
        asts.push(parse(side.text));
      } catch (error) {
        return fail(error, (i) => side.start + i);
      }
    }
    // Cast: the loop above pushed exactly two ASTs (left, right) or returned.
    const [l, r] = asts as [ExpressionNode, ExpressionNode];
    const problem = nodeProblem(asts, text, line);
    if (problem !== null) return problem;
    const variables = orderVariables([...extractVariables(l), ...extractVariables(r)]);
    return {
      intent: { kind: 'check', left: left.text, right: right.text, variables },
      readAs: `${astToLatexExact(l)} \\overset{?}{=} ${astToLatexExact(r)}`,
    };
  }

  // Step 4: relations (split before this test: isRelationalExpression is a bare character scan).
  if (isRelationalExpression(text)) {
    let relations: RelationalNode[];
    try {
      relations = parseRelationSystem(text);
    } catch (error) {
      const map = relationSourceMap(text);
      return fail(error, (i) => map[Math.min(Math.max(i, 0), map.length - 1)] ?? text.length);
    }
    const problem = nodeProblem(relations, text, line);
    if (problem !== null) return problem;
    const readAs = relationsLatex(relations);
    const variables = orderVariables(relations.flatMap((rel) => [...extractVariables(rel)]));
    const [only] = relations;
    if (relations.length !== 1 || only === undefined || only.op !== '=') {
      return { intent: { kind: 'relation', text, variables }, readAs };
    }
    // Equation rules (spec 3.9.2): the sides are the text around the `=` (or `==`).
    const equals = /(?<![<>=!])==?(?!=)/.exec(text);
    const at = equals?.index ?? 0;
    const lhs = text.slice(0, at).trim();
    const rhs = text.slice(at + (equals?.[0].length ?? 1)).trim();
    const [variable, ...params] = variables;
    if (variable === undefined) {
      return { intent: { kind: 'check', left: lhs, right: rhs, variables: [] }, readAs };
    }
    if (variables.length === 2) {
      if (isExplicitYRelation(only)) {
        const side = isSymbolNode(only.args[0]) && only.args[0].name === 'y' ? rhs : lhs;
        const other = variables.find((name) => name !== 'y') ?? variable;
        return { intent: { kind: 'function', text: side, variable: other, params: [] }, readAs };
      }
      return { intent: { kind: 'relation', text, variables }, readAs };
    }
    return { intent: { kind: 'equation', text, lhs, rhs, variable, params }, readAs };
  }

  // Step 5: an expression.
  let ast: ExpressionNode;
  try {
    ast = parse(text);
  } catch (error) {
    return fail(error, (i) => i);
  }
  const problem = nodeProblem([ast], text, line);
  if (problem !== null) return problem;
  const [variable, ...params] = orderVariables(extractVariables(ast));
  const intent: Intent =
    variable === undefined
      ? { kind: 'number', text }
      : { kind: 'function', text, variable, params };
  return { intent, readAs: astToLatexExact(ast) };
}

export function classifyInput(raw: string): Classification {
  // Step 1.
  const reason = unsupportedReason(raw);
  if (reason !== null) return { intent: { kind: 'unsupported', reason }, rewrites: [], readAs: '' };
  // Step 2.
  const line = normalizeLineInputMapped(raw);
  if (line.text === '') return { intent: { kind: 'empty' }, rewrites: line.rewrites, readAs: '' };
  try {
    const result = classifyNormalized(raw, line);
    if ('kind' in result) {
      return { intent: result, rewrites: line.rewrites, readAs: '' };
    }
    return { intent: result.intent, rewrites: line.rewrites, readAs: result.readAs };
  } catch {
    // Pa: no input throws. An engine error outside the parse calls above has no position.
    return {
      intent: { kind: 'error', code: 'generic', at: null },
      rewrites: line.rewrites,
      readAs: '',
    };
  }
}
