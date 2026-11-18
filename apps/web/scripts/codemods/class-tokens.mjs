// Shared helpers for the run-once S2 codemods (spec 6.2). Deleted with them in
// Task 17 of the S2 plan. No backslash escapes: whitespace comes from char codes.
import { readdirSync } from 'node:fs';
import path from 'node:path';

const NL = String.fromCharCode(10);
const BACKSLASH = String.fromCharCode(92);
const WHITESPACE = new Set([' ', String.fromCharCode(9), NL, String.fromCharCode(13)]);

export const WEB_ROOT = path.resolve(import.meta.dirname, '..', '..');

/** `--dry-run` on the command line: report what would change, write nothing. */
export const DRY_RUN = process.argv.includes('--dry-run');

/** .ts and .tsx files (tests excluded) under apps/web-relative dirs, as POSIX paths relative to apps/web. */
export function codeFiles(dirs, skip = new Set()) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.next') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const isCode = entry.name.endsWith('.ts') || entry.name.endsWith('.tsx');
      if (isCode === false || entry.name.includes('.test.')) continue;
      const rel = path.relative(WEB_ROOT, full).split(path.sep).join('/');
      if (skip.has(rel) === false) out.push(rel);
    }
  };
  for (const dir of dirs) walk(path.join(WEB_ROOT, dir));
  return out.sort();
}

/** The utility after the last variant colon outside brackets. */
export function baseOf(token) {
  let depth = 0;
  let cut = -1;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === '[') depth++;
    else if (ch === ']') depth--;
    else if (ch === ':' && depth === 0) cut = i;
  }
  return token.slice(cut + 1);
}

function rewriteBody(body, edit) {
  const runs = [];
  for (const ch of body) {
    const ws = WHITESPACE.has(ch);
    const tail = runs.at(-1);
    if (tail !== undefined && tail.ws === ws) tail.text += ch;
    else runs.push({ ws, text: ch });
  }
  const tokens = runs.filter((run) => run.ws === false).map((run) => run.text);
  const result = edit(tokens);
  if (result === null) return body;
  let out = '';
  let separator = '';
  let index = 0;
  let wrote = false;
  runs.forEach((run, position) => {
    if (run.ws) {
      if (position === 0) out += run.text;
      else separator = run.text;
      return;
    }
    if (result.drop.has(index) === false) {
      out += (wrote ? separator : '') + run.text;
      wrote = true;
    }
    index++;
  });
  for (const token of result.add) {
    out += (wrote ? ' ' : '') + token;
    wrote = true;
  }
  const last = runs.at(-1);
  if (last?.ws && runs.length > 1) out += last.text;
  return out;
}

/**
 * Applies `edit` to the class tokens of every string literal and of every
 * static chunk of a template literal (the text between the backticks and the
 * `${…}` holes; the holes are scanned as code, so nested strings and
 * templates are visited too). Comments are skipped. A double-quoted JSX
 * attribute value (`="…"`) may span lines; any other quoted string ends at
 * its line. `edit(tokens, { source, start })` returns null to leave the
 * literal alone, or `{ drop: Set<index>, add: string[] }`. Returns the new
 * source, or null when nothing changed. Kept tokens keep their spacing.
 */
export function rewriteLiterals(source, edit) {
  const changes = [];
  // A slash after one of these (or after `return`) opens a regular expression literal,
  // whose quotes and backticks are not strings. A slash after `<` closes a JSX tag.
  const regexCanStart = (i) => {
    let k = i - 1;
    while (k >= 0 && WHITESPACE.has(source[k])) k--;
    return k < 0 || '(,=:[!&|?{};'.includes(source[k]) || source.slice(k - 5, k + 1) === 'return';
  };
  // Returns the index after a regex literal's closing slash, or after the opening slash if none.
  const regexEnd = (i) => {
    let inClass = false;
    for (let j = i + 1; j < source.length && source[j] !== NL; j++) {
      if (source[j] === BACKSLASH) j++;
      else if (source[j] === '[') inClass = true;
      else if (source[j] === ']') inClass = false;
      else if (source[j] === '/' && inClass === false) return j + 1;
    }
    return i + 1;
  };
  const visit = (from, to) => {
    const body = source.slice(from, to);
    const next = rewriteBody(body, (tokens) => edit(tokens, { source, start: from - 1 }));
    if (next !== body) changes.push({ from, to, next });
  };
  // Scans code from `i`; inside a template hole (`hole`) stops after the closing brace.
  const code = (i, hole) => {
    let depth = 0;
    while (i < source.length) {
      const ch = source[i];
      const after = source[i + 1];
      if (ch === '/' && after === '/') {
        const end = source.indexOf(NL, i);
        i = end === -1 ? source.length : end;
      } else if (ch === '/' && after === '*') {
        const end = source.indexOf('*/', i + 2);
        i = end === -1 ? source.length : end + 2;
      } else if (ch === '/' && regexCanStart(i)) {
        i = regexEnd(i);
      } else if (ch === "'" || ch === '"') {
        const multiline = ch === '"' && source[i - 1] === '=';
        let j = i + 1;
        while (j < source.length && source[j] !== ch && (multiline || source[j] !== NL)) {
          j += source[j] === BACKSLASH ? 2 : 1;
        }
        if (source[j] === ch) visit(i + 1, j);
        i = j + 1;
      } else if (ch === '`') {
        i = template(i + 1);
      } else if (hole && ch === '{') {
        depth++;
        i++;
      } else if (hole && ch === '}') {
        if (depth === 0) return i + 1;
        depth--;
        i++;
      } else {
        i++;
      }
    }
    return i;
  };
  // Scans a template literal whose body starts at `i`; returns the index after its closing backtick.
  const template = (i) => {
    let chunk = i;
    while (i < source.length) {
      if (source[i] === BACKSLASH) {
        i += 2;
      } else if (source[i] === '`') {
        visit(chunk, i);
        return i + 1;
      } else if (source[i] === '$' && source[i + 1] === '{') {
        visit(chunk, i);
        i = code(i + 2, true);
        chunk = i;
      } else {
        i++;
      }
    }
    return i;
  };
  code(0, false);
  if (changes.length === 0) return null;
  let out = '';
  let last = 0;
  for (const change of changes) {
    out += source.slice(last, change.from) + change.next;
    last = change.to;
  }
  return out + source.slice(last);
}
