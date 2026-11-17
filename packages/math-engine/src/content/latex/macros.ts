/**
 * LaTeX Macros - Custom Commands and Shortcuts
 *
 * Provides common LaTeX macros for mathematical notation. Each table maps a
 * control word (`\name`) to its body, with `#1`..`#9` standing for arguments:
 * the shape KaTeX's `macros` render option accepts, so a renderer can hand a
 * table to KaTeX directly. `expandMacros` performs the same expansion on a
 * string for consumers that do not render through KaTeX.
 *
 * KaTeX's own `\implies` and `\iff` (spaced long arrows) are deliberately not
 * redefined here.
 */

/**
 * Standard mathematical macros
 */
export const standardMacros: Record<string, string> = {
  // Sets
  '\\R': '\\mathbb{R}',
  '\\N': '\\mathbb{N}',
  '\\Z': '\\mathbb{Z}',
  '\\Q': '\\mathbb{Q}',
  '\\C': '\\mathbb{C}',

  // Calculus
  '\\diff': '\\mathrm{d}',
  '\\derivative': '\\frac{\\mathrm{d}#1}{\\mathrm{d}#2}',
  '\\pderivative': '\\frac{\\partial #1}{\\partial #2}',

  // Linear algebra
  '\\norm': '\\left\\lVert #1 \\right\\rVert',
  '\\abs': '\\left| #1 \\right|',
  '\\inner': '\\left\\langle #1, #2 \\right\\rangle',

  // Probability
  '\\Prob': '\\mathbb{P}',
  '\\Expect': '\\mathbb{E}',
  '\\Var': '\\mathrm{Var}',

  // Common functions
  '\\floor': '\\left\\lfloor #1 \\right\\rfloor',
  '\\ceil': '\\left\\lceil #1 \\right\\rceil',
};

/**
 * NextCalc-specific macros
 */
export const nextcalcMacros: Record<string, string> = {
  '\\answer': '\\boxed{#1}',
  '\\hint': '\\textit{Hint: #1}',
  '\\solution': '\\textbf{Solution:}',
  '\\step': '\\textrm{Step #1:}',
};

/**
 * All macros combined
 */
export const allMacros: Record<string, string> = {
  ...standardMacros,
  ...nextcalcMacros,
};

/** Nesting depth beyond which expansion is treated as runaway self-reference. */
const MAX_EXPANSION_DEPTH = 64;

/** A control sequence: a backslash and a letter run (control word) or one other character (control symbol). */
const CONTROL_SEQUENCE = /\\(?:[A-Za-z]+|.)/sy;

/** Argument placeholders `#1`..`#9` in a macro body. */
const PARAMETER = /#([1-9])/g;

/** Number of arguments a macro body takes: its highest `#n`. */
function parameterCount(body: string): number {
  let count = 0;
  for (const [, digit] of body.matchAll(PARAMETER)) {
    count = Math.max(count, Number(digit));
  }
  return count;
}

/** Read the control sequence starting at `start` (which holds a backslash). */
function readControlSequence(source: string, start: number): string {
  CONTROL_SEQUENCE.lastIndex = start;
  return CONTROL_SEQUENCE.exec(source)?.[0] ?? '\\';
}

/**
 * Read one undelimited macro argument at `start`, as TeX does: spaces are
 * skipped, then the argument is either a balanced `{...}` group (outer braces
 * removed) or a single token. Returns `null` when no argument is present or
 * the group is unbalanced.
 */
function readArgument(source: string, start: number): { value: string; end: number } | null {
  let i = start;
  while (i < source.length && /\s/.test(source.charAt(i))) {
    i++;
  }
  if (i >= source.length) {
    return null;
  }

  const first = source.charAt(i);
  if (first === '}') {
    return null;
  }
  if (first === '\\') {
    const token = readControlSequence(source, i);
    return { value: token, end: i + token.length };
  }
  if (first !== '{') {
    return { value: first, end: i + 1 };
  }

  let depth = 0;
  for (let j = i; j < source.length; j++) {
    const ch = source.charAt(j);
    if (ch === '\\') {
      // An escaped character (`\{`, `\}`, `\\`) never opens or closes a group.
      j++;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return { value: source.slice(i + 1, j), end: j + 1 };
      }
    }
  }
  return null;
}

function expandAt(source: string, macros: Readonly<Record<string, string>>, depth: number): string {
  if (depth > MAX_EXPANSION_DEPTH) {
    throw new RangeError(
      `LaTeX macro expansion exceeded depth ${MAX_EXPANSION_DEPTH}; a macro likely refers to itself`,
    );
  }

  let output = '';
  let i = 0;
  while (i < source.length) {
    const backslash = source.indexOf('\\', i);
    if (backslash === -1) {
      output += source.slice(i);
      break;
    }
    output += source.slice(i, backslash);

    const token = readControlSequence(source, backslash);
    const afterToken = backslash + token.length;
    const body = Object.hasOwn(macros, token) ? macros[token] : undefined;
    if (body === undefined) {
      output += token;
      i = afterToken;
      continue;
    }

    const args: string[] = [];
    let end = afterToken;
    for (let k = parameterCount(body); k > 0; k--) {
      const arg = readArgument(source, end);
      if (arg === null) {
        break;
      }
      args.push(arg.value);
      end = arg.end;
    }
    if (args.length < parameterCount(body)) {
      // Missing argument: leave the control word for the renderer to report.
      output += token;
      i = afterToken;
      continue;
    }

    // A replacer function inserts arguments literally (no `$&`-style patterns).
    const substituted = body.replace(
      PARAMETER,
      (_, digit: string) => args[Number(digit) - 1] ?? '',
    );
    output += expandAt(substituted, macros, depth + 1);
    i = end;
  }
  return output;
}

/**
 * Expand macros in a LaTeX string.
 *
 * Matches whole control words only (`\R` never matches inside `\Rightarrow`),
 * reads arguments as balanced brace groups or single tokens, and expands
 * macros that appear in a body or argument. Control words not in `macros`
 * and macros missing an argument are left as written.
 *
 * @throws RangeError when expansion nests deeper than 64 levels (a macro
 *         that refers to itself)
 */
export function expandMacros(
  latex: string,
  macros: Readonly<Record<string, string>> = allMacros,
): string {
  return expandAt(latex, macros, 0);
}
