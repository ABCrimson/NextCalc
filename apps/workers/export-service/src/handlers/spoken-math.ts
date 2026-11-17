/**
 * Spoken text for LaTeX math, used as the accessible name of exports:
 * the PDF figure /Alt text and the SVG `<title>`.
 *
 * Raw LaTeX read aloud by a screen reader is "backslash frac open brace one
 * close brace ...", so every export carries a plain-language reading instead,
 * with the LaTeX source kept separately (SVG `<desc>`, PDF metadata).
 *
 * The reading covers the constructs the calculator produces: fractions,
 * roots, scripts, big operators, Greek letters, relations, functions, and
 * `\text`. Unknown commands are read by name. Only English phrasing exists, so
 * {@link spokenMath} returns `undefined` for any other language and the
 * caller falls back to the LaTeX source.
 */

const GREEK: Readonly<Record<string, string>> = {
  alpha: 'alpha',
  beta: 'beta',
  gamma: 'gamma',
  delta: 'delta',
  epsilon: 'epsilon',
  varepsilon: 'epsilon',
  zeta: 'zeta',
  eta: 'eta',
  theta: 'theta',
  vartheta: 'theta',
  iota: 'iota',
  kappa: 'kappa',
  lambda: 'lambda',
  mu: 'mu',
  nu: 'nu',
  xi: 'xi',
  pi: 'pi',
  rho: 'rho',
  sigma: 'sigma',
  tau: 'tau',
  upsilon: 'upsilon',
  phi: 'phi',
  varphi: 'phi',
  chi: 'chi',
  psi: 'psi',
  omega: 'omega',
  Gamma: 'capital gamma',
  Delta: 'capital delta',
  Theta: 'capital theta',
  Lambda: 'capital lambda',
  Xi: 'capital xi',
  Pi: 'capital pi',
  Sigma: 'capital sigma',
  Phi: 'capital phi',
  Psi: 'capital psi',
  Omega: 'capital omega',
};

const SYMBOLS: Readonly<Record<string, string>> = {
  infty: 'infinity',
  partial: 'partial',
  nabla: 'nabla',
  pm: 'plus or minus',
  mp: 'minus or plus',
  times: 'times',
  cdot: 'times',
  div: 'divided by',
  leq: 'is less than or equal to',
  le: 'is less than or equal to',
  geq: 'is greater than or equal to',
  ge: 'is greater than or equal to',
  neq: 'is not equal to',
  ne: 'is not equal to',
  approx: 'is approximately equal to',
  equiv: 'is equivalent to',
  sim: 'is similar to',
  propto: 'is proportional to',
  to: 'goes to',
  rightarrow: 'goes to',
  leftarrow: 'comes from',
  Rightarrow: 'implies',
  Leftrightarrow: 'if and only if',
  in: 'is an element of',
  notin: 'is not an element of',
  subset: 'is a subset of',
  subseteq: 'is a subset of or equal to',
  cup: 'union',
  cap: 'intersection',
  forall: 'for all',
  exists: 'there exists',
  ldots: 'dot dot dot',
  cdots: 'dot dot dot',
  dots: 'dot dot dot',
  RR: 'the real numbers',
  CC: 'the complex numbers',
  ZZ: 'the integers',
  NN: 'the natural numbers',
  QQ: 'the rational numbers',
};

const FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'exp',
  'det',
  'min',
  'max',
  'gcd',
  'lim',
  'sup',
  'inf',
]);

const BIG_OPERATORS: Readonly<Record<string, string>> = {
  sum: 'the sum',
  prod: 'the product',
  int: 'the integral',
  iint: 'the double integral',
  oint: 'the contour integral',
  lim: 'the limit',
};

const OPERATOR_CHARS: Readonly<Record<string, string>> = {
  '+': 'plus',
  '-': 'minus',
  '−': 'minus',
  '=': 'equals',
  '<': 'is less than',
  '>': 'is greater than',
  '/': 'divided by',
  '*': 'times',
  '!': 'factorial',
  '|': 'vertical bar',
  '%': 'percent',
  '±': 'plus or minus',
  '×': 'times',
  '≤': 'is less than or equal to',
  '≥': 'is greater than or equal to',
  '≠': 'is not equal to',
  '∞': 'infinity',
  π: 'pi',
};

/** Commands that only change appearance or spacing and are not read. */
const SILENT = new Set([
  'left',
  'right',
  'big',
  'Big',
  'bigg',
  'Bigg',
  'displaystyle',
  'textstyle',
  'limits',
  'nolimits',
  'quad',
  'qquad',
  'mathbf',
  'mathit',
  'mathcal',
  'mathbb',
  'boldsymbol',
  ',',
  ';',
  ':',
  '!',
  ' ',
]);

const SMALL_POWERS: Readonly<Record<string, string>> = {
  '2': 'squared',
  '3': 'cubed',
};

const ORDINALS: Readonly<Record<string, string>> = {
  '2': 'square',
  '3': 'cube',
};

/** Parser state: a cursor over the source. */
interface Cursor {
  readonly src: string;
  pos: number;
}

function isLetter(ch: string): boolean {
  return /\p{L}/u.test(ch);
}

/** Reads a command name after a backslash (letters, or one non-letter). */
function readCommand(cur: Cursor): string {
  const start = cur.pos;
  if (isLetter(cur.src[cur.pos] ?? '')) {
    while (cur.pos < cur.src.length && isLetter(cur.src[cur.pos] ?? '')) cur.pos += 1;
  } else if (cur.pos < cur.src.length) {
    cur.pos += 1;
  }
  return cur.src.slice(start, cur.pos);
}

/** Reads a `{...}` group (cursor on `{`) as raw text, honouring nesting. */
function readRawGroup(cur: Cursor): string {
  let depth = 0;
  const start = cur.pos + 1;
  while (cur.pos < cur.src.length) {
    const ch = cur.src[cur.pos];
    if (ch === '\\') {
      cur.pos += 2;
      continue;
    }
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        const raw = cur.src.slice(start, cur.pos);
        cur.pos += 1;
        return raw;
      }
    }
    cur.pos += 1;
  }
  return cur.src.slice(start);
}

function skipSpace(cur: Cursor): void {
  while (/\s/.test(cur.src[cur.pos] ?? '')) cur.pos += 1;
}

/** Parses one argument: a braced group or a single token (one digit, as in TeX: `\frac12`, `x^23`). */
function parseArgument(cur: Cursor): string {
  skipSpace(cur);
  if (cur.src[cur.pos] === '{') {
    const inner: Cursor = { src: readRawGroup(cur), pos: 0 };
    return parseSequence(inner);
  }
  return parseAtom(cur, true);
}

/** True when the reading is a single word or number, so it needs no framing. */
function isSimple(spoken: string): boolean {
  return !/\s/.test(spoken);
}

const BIG_SPOKEN: ReadonlySet<string> = new Set(Object.values(BIG_OPERATORS));

/**
 * Reads the limits of a big operator: `\int_0^\infty` is "the integral from
 * 0 to infinity of", `\lim_{x\to 0}` is "the limit as x goes to 0 of".
 */
function applyLimits(base: string, cur: Cursor): string {
  let lower: string | undefined;
  let upper: string | undefined;
  for (;;) {
    skipSpace(cur);
    const modifier = /^\\(?:no)?limits(?!\p{L})/u.exec(cur.src.slice(cur.pos));
    if (modifier !== null) {
      cur.pos += modifier[0].length;
      continue;
    }
    const ch = cur.src[cur.pos];
    if (ch !== '^' && ch !== '_') break;
    cur.pos += 1;
    const arg = parseArgument(cur);
    if (ch === '_') lower = arg;
    else upper = arg;
  }
  let result = base;
  if (lower !== undefined && upper !== undefined) result += ` from ${lower} to ${upper}`;
  else if (lower !== undefined) result += base === 'the limit' ? ` as ${lower}` : ` over ${lower}`;
  else if (upper !== undefined) result += ` to ${upper}`;
  return `${result} of`;
}

function applyScripts(base: string, cur: Cursor): string {
  if (BIG_SPOKEN.has(base)) return applyLimits(base, cur);
  let result = base;
  for (;;) {
    skipSpace(cur);
    const ch = cur.src[cur.pos];
    if (ch !== '^' && ch !== '_') return result;
    cur.pos += 1;
    const arg = parseArgument(cur);
    if (ch === '_') {
      result = `${result} sub ${arg}${isSimple(arg) ? '' : ' end sub'}`;
    } else if (SMALL_POWERS[arg] !== undefined) {
      result = `${result} ${SMALL_POWERS[arg]}`;
    } else if (arg === 'prime' || arg === "'") {
      result = `${result} prime`;
    } else {
      result = `${result} to the power ${arg}${isSimple(arg) ? '' : ' end power'}`;
    }
  }
}

function parseCommand(name: string, cur: Cursor): string {
  switch (name) {
    case 'frac':
    case 'dfrac':
    case 'tfrac': {
      const num = parseArgument(cur);
      const den = parseArgument(cur);
      return `the fraction ${num} over ${den} end fraction`;
    }
    case 'sqrt': {
      skipSpace(cur);
      let index: string | undefined;
      if (cur.src[cur.pos] === '[') {
        const close = cur.src.indexOf(']', cur.pos);
        const end = close === -1 ? cur.src.length : close;
        index = parseSequence({ src: cur.src.slice(cur.pos + 1, end), pos: 0 });
        cur.pos = Math.min(end + 1, cur.src.length);
      }
      const radicand = parseArgument(cur);
      if (index === undefined) return `the square root of ${radicand} end root`;
      const ordinal = ORDINALS[index];
      return ordinal !== undefined
        ? `the ${ordinal} root of ${radicand} end root`
        : `the root with index ${index} of ${radicand} end root`;
    }
    case 'text':
    case 'textbf':
    case 'textit':
    case 'mbox': {
      skipSpace(cur);
      if (cur.src[cur.pos] !== '{') return '';
      return readRawGroup(cur).replace(/\s+/g, ' ').trim();
    }
    case 'operatorname':
    case 'mathrm': {
      skipSpace(cur);
      if (cur.src[cur.pos] === '*') cur.pos += 1;
      skipSpace(cur);
      if (cur.src[cur.pos] !== '{') return '';
      return readRawGroup(cur)
        .replace(/\\\p{L}+|\\./gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    case 'begin':
      return parseEnvironment(cur);
    case 'binom': {
      const n = parseArgument(cur);
      const k = parseArgument(cur);
      return `${n} choose ${k}`;
    }
    case 'overline':
    case 'bar':
      return `${parseArgument(cur)} bar`;
    case 'hat':
      return `${parseArgument(cur)} hat`;
    case 'vec':
      return `vector ${parseArgument(cur)}`;
    case 'dot':
      return `${parseArgument(cur)} dot`;
    case 'abs':
      return `the absolute value of ${parseArgument(cur)}`;
    case 'lvert':
    case 'rvert':
    case 'vert':
      return 'vertical bar';
    case 'lbrace':
    case '{':
      return 'open brace';
    case 'rbrace':
    case '}':
      return 'close brace';
    case 'langle':
      return 'open angle bracket';
    case 'rangle':
      return 'close angle bracket';
    case 'lfloor':
      return 'floor of';
    case 'rfloor':
      return 'end floor';
    case 'lceil':
      return 'ceiling of';
    case 'rceil':
      return 'end ceiling';
    case '\\':
      return 'new line';
    case '%':
      return 'percent';
    case '&':
      return 'and';
    default:
  }
  const greek = GREEK[name];
  if (greek !== undefined) return greek;
  const symbol = SYMBOLS[name];
  if (symbol !== undefined) return symbol;
  const big = BIG_OPERATORS[name];
  if (big !== undefined) return big;
  if (FUNCTIONS.has(name)) return name;
  if (SILENT.has(name)) return '';
  return name;
}

const MATRIX_ENVIRONMENT = /^[pbBvV]?matrix\*?$/;

/** Reads an environment (cursor just after `\begin`) as labelled rows and cells. */
function parseEnvironment(cur: Cursor): string {
  skipSpace(cur);
  if (cur.src[cur.pos] !== '{') return 'begin';
  const name = readRawGroup(cur).trim();
  const closer = `\\end{${name}}`;
  const close = cur.src.indexOf(closer, cur.pos);
  const bodyEnd = close === -1 ? cur.src.length : close;
  if (name === 'array' || name === 'tabular') {
    skipSpace(cur);
    if (cur.src[cur.pos] === '{') readRawGroup(cur);
  }
  const body = cur.src.slice(Math.min(cur.pos, bodyEnd), bodyEnd);
  cur.pos = close === -1 ? cur.src.length : close + closer.length;
  const rows = body
    .split('\\\\')
    .map((row) => row.trim())
    .filter((row) => row !== '')
    .map((row) => row.split('&').map((cell) => parseSequence({ src: cell.trim(), pos: 0 })));
  const labelled = (noun: string, label: string): string => {
    const count = `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`;
    const lines = rows.map((cells, i) => `${label} ${i + 1}: ${cells.join(', ')}.`);
    return `the ${noun} with ${count}. ${lines.join(' ')} end ${noun}`;
  };
  if (MATRIX_ENVIRONMENT.test(name)) return labelled('matrix', 'row');
  if (name === 'cases') return labelled('cases', 'case');
  return rows.map((cells) => cells.join(' ')).join(' new line ');
}

/** Parses one atom (no scripts): a command, a group, or a character. `single` reads one digit, not a number. */
function parseAtom(cur: Cursor, single = false): string {
  skipSpace(cur);
  const ch = cur.src[cur.pos];
  if (ch === undefined) return '';
  if (ch === '{') {
    return parseSequence({ src: readRawGroup(cur), pos: 0 });
  }
  if (ch === '\\') {
    cur.pos += 1;
    return parseCommand(readCommand(cur), cur);
  }
  cur.pos += 1;
  if (/\d/.test(ch)) {
    if (single) return ch;
    let number = ch;
    while (/[\d.]/.test(cur.src[cur.pos] ?? '')) {
      number += cur.src[cur.pos];
      cur.pos += 1;
    }
    return number.replace(/\.$/, '');
  }
  if (ch === ',' || ch === ';' || ch === '(' || ch === ')' || ch === '[' || ch === ']') {
    return ch === '('
      ? 'open paren'
      : ch === ')'
        ? 'close paren'
        : ch === '['
          ? 'open bracket'
          : ch === ']'
            ? 'close bracket'
            : '';
  }
  if (ch === "'") return 'prime';
  return OPERATOR_CHARS[ch] ?? ch;
}

/** Parses atoms (each with its scripts) until the source is exhausted. */
function parseSequence(cur: Cursor): string {
  const parts: string[] = [];
  skipSpace(cur);
  while (cur.pos < cur.src.length) {
    const before = cur.pos;
    const atom = parseAtom(cur);
    const spoken = applyScripts(atom, cur);
    if (spoken !== '') parts.push(spoken);
    skipSpace(cur);
    if (cur.pos === before) cur.pos += 1;
  }
  return parts.join(' ');
}

/** Removes `$`, `$$`, `\[ \]` and `\( \)` wrappers. */
function stripDelimiters(latex: string): string {
  return latex
    .trim()
    .replace(/^\$\$|\$\$$/g, '')
    .replace(/^\$|\$$/g, '')
    .replace(/^\\\[|\\\]$/g, '')
    .replace(/^\\\(|\\\)$/g, '')
    .trim();
}

/** True for English BCP 47 tags (`en`, `en-US`, ...). */
export function isEnglish(lang: string): boolean {
  return /^en(?:-|$)/i.test(lang);
}

/**
 * Plain-language reading of a LaTeX expression, or `undefined` when no
 * reading exists for `lang` (only English phrasing is available) or the
 * expression reads as empty.
 *
 * @param latex - LaTeX source, bare or delimited
 * @param lang  - BCP 47 language tag of the document
 */
export function spokenMath(latex: string, lang = 'en'): string | undefined {
  if (!isEnglish(lang)) return undefined;
  const spoken = parseSequence({ src: stripDelimiters(latex), pos: 0 })
    .replace(/\s+/g, ' ')
    .trim();
  return spoken === '' ? undefined : spoken;
}

/**
 * Accessible name for an export: the spoken reading when one exists, the
 * LaTeX source otherwise.
 */
export function accessibleName(latex: string, lang = 'en'): string {
  return spokenMath(latex, lang) ?? latex;
}
