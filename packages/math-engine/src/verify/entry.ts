/**
 * The entry rules every verifier applies before it evaluates anything (ruling 95): the variable
 * gate, the tolerance and window gates, the default tolerance and its P5 param, and the budget
 * clock of 3.7. Moved out of verifyRoots with no behaviour change. Then the literal rule (rulings
 * 110 a, 111 to 113 and 115): `literalsAreExact` and `inexactLiteralsReceipt`, the one receipt of an
 * input with a literal the float cannot hold.
 */
import { isSymbolNode } from '../parser/ast';
import { parse } from '../parser/parser';
import type { TraceParams } from '../trace/step-trace'; // type-only, allowed by the import fence (P2)
import { formatNumber } from './format';
import { type CheckSpec, skipped } from './outcome';
import { type BudgetClock, startBudget } from './probe';
import { DEFAULT_BUDGET_MS, type ObligationId, type Receipt, type VerifyOptions } from './types';
import { combineVerdict } from './verdict';

/** The variable reads back as itself: parse(variable) is a symbol of exactly that name (ruling 37). */
export function isPlainVariable(variable: string): boolean {
  try {
    const node = parse(variable);
    return isSymbolNode(node) && node.name === variable;
  } catch {
    return false; // a ParseError: not a variable name
  }
}

/** The largest accepted options.tolerance (controller ruling 37): a looser pass is no evidence. */
export const MAX_TOLERANCE = 1e-6;

export const isValidTolerance = (t: number): boolean =>
  Number.isFinite(t) && t > 0 && t <= MAX_TOLERANCE;

/** A probe window: finite ends, lo < hi and a finite width (controller ruling 37). */
export const isValidWindow = ([lo, hi]: readonly [number, number]): boolean =>
  Number.isFinite(lo) && Number.isFinite(hi) && lo < hi && Number.isFinite(hi - lo);

/** The relative tolerance a check uses when options.tolerance is absent. */
export const DEFAULT_TOLERANCE = 1e-9;

export const toleranceOf = (options: VerifyOptions): number =>
  options.tolerance ?? DEFAULT_TOLERANCE;

/** A given options.tolerance is shown on the checks it governs (controller ruling 37, P5). */
export const toleranceParam = (options: VerifyOptions): TraceParams =>
  options.tolerance === undefined ? {} : { tolerance: formatNumber(options.tolerance) };

/**
 * The budget clock of 3.7 for one verifier call. A NaN budgetMs would never be reached (every
 * comparison with NaN is false): it reads as DEFAULT_BUDGET_MS. The clock is options.now, else
 * performance.now (the WebWorker lib).
 */
export function startVerifierBudget(options: VerifyOptions): BudgetClock {
  const { budgetMs = DEFAULT_BUDGET_MS } = options;
  return startBudget(
    Number.isNaN(budgetMs) ? DEFAULT_BUDGET_MS : budgetMs,
    options.now ?? (() => performance.now()),
  );
}

/**
 * One token as the installed mathjs tokenizer cuts it (parse.js `getToken`): a name, skipped whole
 * (a letter, `_`, `$`, a Latin, Greek or letter-like character or a mathematical alphanumeric
 * surrogate pair, then those and digits: `isAlpha` of parse.js), or a plain decimal literal (group 1:
 * digits, an optional fraction, an optional exponent). A name is skipped, so its digits are never read
 * as a literal and never take the next literal as their exponent (`x0e+10000000000000001` is the name
 * `x0e`, `+` and a literal the float cannot hold).
 */
const NAME_OR_LITERAL =
  /(?:[A-Za-z_$\u00C0-\u02AF\u0370-\u03FF\u2100-\u214F]|\uD835[\uDC00-\uDFFF])(?:[\w$\u00C0-\u02AF\u0370-\u03FF\u2100-\u214F]|\uD835[\uDC00-\uDFFF])*|((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/g;

/** The prefix of a radix literal (`0b`, `0o`, `0x`, either case) at the start of a word. */
const RADIX_PREFIX = /\b0[bBoOxX]/;

/** A string delimiter: the kernels read a string constant with `Number`, escapes decoded (parse.js). */
const STRING_QUOTE = /["']/;

/**
 * The canonical form of a decimal: its significant digits without leading or trailing zeros, then
 * `e` and the power of ten of the last digit kept; `0` for zero. Two decimals spell the same number
 * exactly when their canonical forms are equal.
 */
function canonicalDecimal(decimal: string): string {
  const [mantissa = '', power = '0'] = decimal.split(/[eE]/);
  const [whole = '', fraction = ''] = mantissa.split('.');
  const digits = `${whole}${fraction}`.replace(/^0+/, '');
  const significant = digits.replace(/0+$/, '');
  if (significant === '') return '0';
  const exponent = Number(power) - fraction.length + digits.length - significant.length;
  return `${significant}e${exponent}`;
}

/**
 * Rulings 110 a and 111 to 113: true when every numeric literal of `text` is a plain decimal that
 * spells the shortest round-trip decimal of its float (`String(Number(literal))`), so the float the
 * parser stores is the number typed. `10000000000000001` is stored as 10^16 and `1e999` as Infinity
 * (false), while `3.141592653589793` and `0.9000000000000001` are the floats they spell (true). A
 * radix literal (`0x20000000000001`, stored as 2^53) is never exact, nor is a text with a string
 * (`"9007199254740993"` with its digits escaped reaches the kernels as 2^53). Names are skipped.
 */
export function literalsAreExact(text: string): boolean {
  if (RADIX_PREFIX.test(text) || STRING_QUOTE.test(text)) return false;
  for (const [, literal] of text.matchAll(NAME_OR_LITERAL)) {
    if (literal === undefined) continue;
    const value = Number(literal);
    if (!Number.isFinite(value)) return false;
    if (canonicalDecimal(literal) !== canonicalDecimal(String(value))) return false;
  }
  return true;
}

/**
 * Ruling 111: the one receipt of an input with a literal the float cannot hold, which each verifier
 * returns before any check runs. A sampled or enclosure check would compare two readings of the
 * same wrong number, so nothing runs: every check of `specs` is skipped `unsupported` (the verdict is
 * unverified), `readAs` is the raw text and the one assumption is domain.real, as for an input that
 * does not parse.
 */
export function inexactLiteralsReceipt(
  envelope: Pick<Receipt, 'v' | 'operation' | 'input' | 'claim'>,
  readAs: string,
  specs: readonly CheckSpec[],
  obligations: readonly ObligationId[],
  seed: string,
  elapsedMs: number,
): Receipt {
  const combined = combineVerdict(
    specs.map((spec) => skipped(spec, {}, 'unsupported')),
    obligations,
  );
  return {
    ...envelope,
    readAs,
    verdict: combined.verdict,
    obligations: combined.obligations,
    checks: combined.checks,
    assumptions: [{ id: 'domain.real', params: {} }],
    seed,
    elapsedMs,
  };
}
