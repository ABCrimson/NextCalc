/**
 * The Line's text rewrites (spec 3.9.1): rules N1-N5, applied in order, each rewrite reported so the
 * Read-as line can show it. N1 (trim, collapse whitespace) is not a rewrite: it changes no reading.
 * `?=` (the check operator, split by classify.ts before any parse) is never touched by a rule.
 */
import type { MathFunction } from '../parser/ast';

export const REWRITE_REASONS = [
  'glyph',
  'function-space',
  'implicit-multiply',
  'definition',
] as const;
export type RewriteReason = (typeof REWRITE_REASONS)[number];
export interface Rewrite {
  readonly from: string;
  readonly to: string;
  readonly at: number; // index in the raw input
  readonly reason: RewriteReason;
}

/** One key per member of `MathFunction` (parser/ast.ts): a new union member fails to compile until listed. */
const FUNCTION_NAMES = {
  sin: true,
  cos: true,
  tan: true,
  sec: true,
  csc: true,
  cot: true,
  asin: true,
  acos: true,
  atan: true,
  asec: true,
  acsc: true,
  acot: true,
  sinh: true,
  cosh: true,
  tanh: true,
  sqrt: true,
  cbrt: true,
  exp: true,
  log: true,
  ln: true,
  log10: true,
  log2: true,
  abs: true,
  ceil: true,
  floor: true,
  round: true,
  factorial: true,
  nCr: true,
  nPr: true,
  Si: true,
  Ci: true,
  erf: true,
  li: true,
} as const satisfies Record<MathFunction, true>;

/** Every name in the MathFunction union of parser/ast.ts, as a runtime set
 *  (typed as Record<MathFunction, true> keys so a new union member fails to compile until listed). */
export const KNOWN_FUNCTIONS: ReadonlySet<string> = new Set(Object.keys(FUNCTION_NAMES));

/** The normalized text, its rewrites, and for each text index (and one past the end) its raw index. */
export interface NormalizedLine {
  readonly text: string;
  readonly rewrites: readonly Rewrite[];
  readonly rawIndex: readonly number[];
}

/** One UTF-16 unit of the working text and the raw index it came from. */
interface Mark {
  readonly ch: string;
  readonly at: number;
}

const WORD = /[\p{L}\p{N}_]/u;
const LETTER = /[\p{L}_]/u;
/** A number or an identifier; decimal digits only, so `²` and `³` (Unicode No) end the atom. */
const ATOM = /^(?:\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+|[\p{L}_][\p{L}\p{Nd}_]*)/u;
/** Longest names first, so `log10` wins over `log`. */
const FUNCTION_ALTERNATION = [...KNOWN_FUNCTIONS].sort((a, b) => b.length - a.length).join('|');
const FUNCTION_SPACE = new RegExp(
  `(?<![\\p{L}\\p{N}_])(${FUNCTION_ALTERNATION}) (?=[\\p{L}\\p{N}_.])`,
  'gu',
);
/** A letter that ends no longer identifier (`2x(` counts, `a1b(` and `sin(` do not). */
const IMPLICIT_CALL = /(?<!(?:[\p{L}_][\p{L}\p{N}_]*|\.))(\p{L})\(/gu;
const DEFINITION = /^(\p{L})\((\p{L})\) ?=(?!=) ?/u;
const SIMPLE_GLYPHS: Readonly<Record<string, string>> = {
  '×': '*',
  '÷': '/',
  '−': '-',
  '·': '*',
  '²': '^2',
  '³': '^3',
};

const textOf = (marks: readonly Mark[]): string => marks.map((m) => m.ch).join('');

/** Replaces marks[start, end) by `insert`, every inserted unit carrying `at`. */
function splice(
  marks: readonly Mark[],
  start: number,
  end: number,
  insert: string,
  at: number,
): Mark[] {
  return [
    ...marks.slice(0, start),
    ...insert.split('').map((ch) => ({ ch, at })),
    ...marks.slice(end),
  ];
}

/**
 * Replaces marks[start, atomStart) by `head` + '(' (carrying `at`) and closes the parenthesis after the
 * `length` units of the atom, which keep their raw indices; the ')' carries the atom's last raw index.
 */
function wrapAtom(
  marks: readonly Mark[],
  start: number,
  atomStart: number,
  length: number,
  head: string,
  at: number,
): Mark[] {
  const atom = marks.slice(atomStart, atomStart + length);
  const close = { ch: ')', at: atom.at(-1)?.at ?? at };
  return [
    ...marks.slice(0, start),
    ...`${head}(`.split('').map((ch) => ({ ch, at })),
    ...atom,
    close,
    ...marks.slice(atomStart + length),
  ];
}

/** Index one past the `)` matching the `(` at `open`, or text.length when it is unbalanced. */
function closeOf(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i + 1;
  }
  return text.length;
}

/** N1: trim, collapse each whitespace run to one space (kept at the run's first raw index). */
function collapse(raw: string): Mark[] {
  const marks: Mark[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i] ?? '';
    if (/\s/.test(ch)) {
      if (marks.length > 0 && marks.at(-1)?.ch !== ' ') marks.push({ ch: ' ', at: i });
    } else {
      marks.push({ ch, at: i });
    }
  }
  if (marks.at(-1)?.ch === ' ') marks.pop();
  return marks;
}

/** N2: one glyph at a time, left to right, against the current text. */
function glyphs(input: Mark[], rewrites: Rewrite[]): Mark[] {
  let marks = input;
  for (;;) {
    const text = textOf(marks);
    const i = text.search(/[×÷−·²³π√]/u);
    if (i < 0) return marks;
    const glyph = text[i] ?? '';
    const at = marks[i]?.at ?? 0;
    const before = text.slice(0, i).match(/.$/u)?.[0] ?? ''; // the whole code point: `𝑥π` is `𝑥 pi`
    const lead = LETTER.test(before) ? ' ' : '';
    const simple = SIMPLE_GLYPHS[glyph];
    if (simple !== undefined) {
      marks = splice(marks, i, i + 1, simple, at);
      rewrites.push({ from: glyph, to: simple, at, reason: 'glyph' });
    } else if (glyph === 'π') {
      // `π(x+1)` is a product, as N5 reads a one-letter symbol before `(` (`pi(` would be a call).
      const next = text.slice(i + 1).match(/^./u)?.[0] ?? ''; // the whole code point: `π𝑥` is `pi 𝑥`
      const trail = WORD.test(next) ? ' ' : next === '(' ? '*' : '';
      marks = splice(marks, i, i + 1, `${lead}pi${trail}`, at);
      rewrites.push({ from: 'π', to: 'pi', at, reason: 'glyph' });
    } else {
      // √: `√(…)` -> `sqrt(…)`; `√2`, `√x` -> `sqrt(2)`, `sqrt(x)` (the atom is wrapped: `sqrt2` would be a symbol);
      // a known function's call is wrapped whole: `√sin(x)` -> `sqrt(sin(x))`; so is a known function with
      // N4's space and atom: `√sin 30` -> `sqrt(sin 30)`, which N4 then reads as `sqrt(sin(30))`.
      const name = ATOM.exec(text.slice(i + 1))?.[0] ?? '';
      const after = i + 1 + name.length;
      const isCall = KNOWN_FUNCTIONS.has(name) && text[after] === '(';
      // `√sin 30`: a known function and its N4 atom are wrapped together; N4 then reads `sin(30)` inside.
      const spaced =
        KNOWN_FUNCTIONS.has(name) && text[after] === ' '
          ? (ATOM.exec(text.slice(after + 1))?.[0] ?? '')
          : '';
      const atom = isCall
        ? text.slice(i + 1, closeOf(text, after))
        : spaced !== '' && !KNOWN_FUNCTIONS.has(spaced)
          ? text.slice(i + 1, after + 1 + spaced.length)
          : name;
      const to = atom === '' ? 'sqrt' : `sqrt(${atom})`;
      marks =
        atom === ''
          ? splice(marks, i, i + 1, `${lead}sqrt`, at)
          : wrapAtom(marks, i, i + 1, atom.length, `${lead}sqrt`, at);
      rewrites.push({ from: `√${atom}`, to, at, reason: 'glyph' });
    }
  }
}

/** N3: a leading `f(x) =` (single letters, f not a known function) is removed when an expression follows. */
function definition(marks: Mark[], rewrites: Rewrite[]): Mark[] {
  const text = textOf(marks);
  const match = DEFINITION.exec(text);
  if (match === null) return marks;
  const [head = '', name = ''] = match;
  const rest = text.slice(head.length);
  if (KNOWN_FUNCTIONS.has(name) || rest.trim() === '' || /[=<>≤≥]/u.test(rest)) return marks;
  rewrites.push({
    from: text.slice(0, text.indexOf(')') + 1),
    to: rest,
    at: marks[0]?.at ?? 0,
    reason: 'definition',
  });
  return marks.slice(head.length);
}

/** N4: `sin 30` -> `sin(30)`, `sqrt x` -> `sqrt(x)`: the atom after a function and one space is wrapped. */
function functionSpace(input: Mark[], rewrites: Rewrite[]): Mark[] {
  let marks = input;
  let from = 0;
  for (;;) {
    const text = textOf(marks);
    FUNCTION_SPACE.lastIndex = from;
    const match = FUNCTION_SPACE.exec(text);
    if (match === null) return marks;
    const name = match[1] ?? '';
    const space = match.index + name.length;
    const atom = ATOM.exec(text.slice(space + 1))?.[0] ?? '';
    if (atom === '' || KNOWN_FUNCTIONS.has(atom)) {
      from = space + 1;
      continue;
    }
    const at = marks[space]?.at ?? 0;
    marks = wrapAtom(marks, space, space + 1, atom.length, '', at);
    rewrites.push({
      from: `${name} ${atom}`,
      to: `${name}(${atom})`,
      at,
      reason: 'function-space',
    });
    from = space + atom.length + 2;
  }
}

/** N5: a single-letter symbol immediately followed by `(` is a product: `x(x-1)` -> `x*(x-1)`. */
function implicitMultiply(input: Mark[], rewrites: Rewrite[]): Mark[] {
  let marks = input;
  let from = 0;
  for (;;) {
    const text = textOf(marks);
    IMPLICIT_CALL.lastIndex = from;
    const match = IMPLICIT_CALL.exec(text);
    if (match === null) return marks;
    const letter = match[1] ?? '';
    const open = match.index + letter.length; // a letter outside the BMP (`𝑥`) is two units
    const at = marks[open]?.at ?? 0;
    const call = text.slice(match.index, closeOf(text, open));
    marks = splice(marks, open, open, '*', at);
    rewrites.push({
      from: call,
      to: `${letter}*${call.slice(letter.length)}`,
      at,
      reason: 'implicit-multiply',
    });
    from = open + 1;
  }
}

/**
 * normalizeLineInput plus the source map classify.ts uses to report a parse error's position in the raw
 * input (spec 3.9.2 step 8: "mapped back through the rewrites"). `rawIndex[i]` is the raw index of text
 * index i; an inserted unit maps to its rewrite's `at`, except the `)` that N4 or `√` closes after an
 * atom, which maps to the atom's last raw index; `rawIndex[text.length]` is one past the last non-space
 * raw character.
 */
export function normalizeLineInputMapped(raw: string): NormalizedLine {
  const rewrites: Rewrite[] = [];
  let marks = collapse(raw);
  marks = glyphs(marks, rewrites);
  marks = definition(marks, rewrites);
  marks = functionSpace(marks, rewrites);
  marks = implicitMultiply(marks, rewrites);
  const end = raw.trimEnd().length;
  return { text: textOf(marks), rewrites, rawIndex: [...marks.map((m) => m.at), end] };
}

export function normalizeLineInput(raw: string): {
  readonly text: string;
  readonly rewrites: readonly Rewrite[];
} {
  const { text, rewrites } = normalizeLineInputMapped(raw);
  return { text, rewrites };
}
