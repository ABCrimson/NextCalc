/**
 * The single mathjs instance of the CAS service, hardened for untrusted input.
 *
 * Every handler parses user text with `parseUntrusted`, which accepts only
 * numeric constants, the request variable, a few named constants, arithmetic
 * operators and an allow-list of elementary functions. The instance itself is
 * locked down as the mathjs security guidance recommends: `parse`,
 * `derivative` and `simplify` are captured first, then `import` replaces the
 * functions that mutate the instance, evaluate nested text or allocate large
 * structures with stubs that throw, so even a compiled expression cannot call
 * them. Constants such as `pi` stay read-only: an expression can only write
 * to the per-call scope object it is evaluated with.
 */

import type { MathNode } from 'mathjs';
import { all, create } from 'mathjs';

// `all!`: mathjs 15.2.0's types destructure `all` from a `Record<string,
// FactoryFunctionMap>`, so under this project's `noUncheckedIndexedAccess`
// the binding types as `FactoryFunctionMap | undefined` although the runtime
// export is always defined; `create()` does not accept `undefined`.
const math = create(all!);

/** Parses expression text (unrestricted: only for text the service builds itself). */
export const parse = math.parse;
/** Symbolic derivative of a node. */
export const derivative = math.derivative;
/** Symbolic simplification of a node. */
export const simplify = math.simplify;
export const {
  fraction,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isParenthesisNode,
  isSymbolNode,
} = math;

/** Functions an expression must never reach. */
const DISABLED_FUNCTIONS = [
  'import',
  'createUnit',
  'evaluate',
  'parse',
  'simplify',
  'derivative',
  'resolve',
  'reviver',
  'compile',
  'range',
  'ones',
  'zeros',
  'matrix',
  'sparse',
  'identity',
  'diag',
  'random',
  'randomInt',
  'pickRandom',
] as const;

math.import(
  Object.fromEntries(
    DISABLED_FUNCTIONS.map((name) => [
      name,
      () => {
        throw new Error(`Function ${name} is disabled`);
      },
    ]),
  ),
  { override: true },
);

/** True when `name` is defined on the instance (a function or a constant). */
export function isMathName(name: string): boolean {
  return name in math;
}

/** Elementary functions an untrusted expression may call. */
const ALLOWED_FUNCTIONS: ReadonlySet<string> = new Set([
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'asin',
  'acos',
  'atan',
  'atan2',
  'asec',
  'acsc',
  'acot',
  'sinh',
  'cosh',
  'tanh',
  'sech',
  'csch',
  'coth',
  'asinh',
  'acosh',
  'atanh',
  'asech',
  'acsch',
  'acoth',
  'exp',
  'expm1',
  'log',
  'log10',
  'log2',
  'log1p',
  'sqrt',
  'cbrt',
  'nthRoot',
  'abs',
  'sign',
  'pow',
]);

/** Named constants an untrusted expression may use. */
const ALLOWED_CONSTANTS: ReadonlySet<string> = new Set(['pi', 'PI', 'e', 'E', 'i', 'Infinity']);

/** Operators (by mathjs function name) an untrusted expression may use. */
const ALLOWED_OPERATORS: ReadonlySet<string> = new Set([
  'add',
  'subtract',
  'multiply',
  'divide',
  'pow',
  'mod',
  'unaryMinus',
  'unaryPlus',
  'factorial',
  'dotMultiply',
  'dotDivide',
  'dotPow',
]);

/** Largest expression tree accepted, in nodes. */
export const MAX_NODES = 500;

/** Message of every rejection by the allow-list; it names no internals. */
export const UNSUPPORTED_EXPRESSION_MESSAGE =
  'The expression uses syntax, functions or symbols that are not supported';

export type ParseOutcome = { ok: true; node: MathNode } | { ok: false; message: string };

/** True when one node is acceptable on its own (its children are checked separately). */
function isAllowedNode(node: MathNode, path: string, parent: MathNode | null, variable: string) {
  if (isConstantNode(node)) return typeof node.value === 'number';
  if (isParenthesisNode(node)) return true;
  if (isOperatorNode(node)) return ALLOWED_OPERATORS.has(node.fn);
  if (isFunctionNode(node)) return isSymbolNode(node.fn) && ALLOWED_FUNCTIONS.has(node.fn.name);
  if (isSymbolNode(node)) {
    // The name of a called function is checked with its FunctionNode.
    if (path === 'fn' && parent !== null && isFunctionNode(parent)) return true;
    return node.name === variable || ALLOWED_CONSTANTS.has(node.name);
  }
  return false;
}

/**
 * Parses user text and accepts the tree only if every node is allowed and it
 * has at most `MAX_NODES` nodes. A syntax error reports the parser's message
 * (it describes the user's own text); an allow-list rejection reports
 * `UNSUPPORTED_EXPRESSION_MESSAGE`.
 */
export function parseUntrusted(expression: string, variable: string): ParseOutcome {
  let node: MathNode;
  try {
    node = parse(expression);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Parse error';
    return { ok: false, message: `Failed to parse expression: ${reason}` };
  }

  let count = 0;
  let allowed = true;
  node.traverse((child, path, parent) => {
    count++;
    if (allowed && !isAllowedNode(child, path, parent ?? null, variable)) allowed = false;
  });
  if (!allowed || count > MAX_NODES) {
    return { ok: false, message: UNSUPPORTED_EXPRESSION_MESSAGE };
  }
  return { ok: true, node };
}
