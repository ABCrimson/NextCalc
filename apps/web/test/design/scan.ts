/**
 * Source scanning for the design grep tests: a file walker over apps/web,
 * string-literal extraction (the class strings live in literals) and Tailwind
 * class-token helpers. No backslash escapes: whitespace is built from char codes.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { WEB_ROOT } from './colour-math';

export const NL = String.fromCharCode(10);
const WHITESPACE = new Set([' ', String.fromCharCode(9), NL, String.fromCharCode(13)]);
const SKIP_DIRS = new Set(['node_modules', '.next', 'playwright-report', 'test-results']);

export interface SourceFile {
  readonly rel: string;
  readonly text: string;
}

export function sourceFiles(
  dirs: readonly string[],
  extensions: readonly string[],
  options: { readonly includeTests?: boolean } = {},
): SourceFile[] {
  const out: SourceFile[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (extensions.some((ext) => entry.name.endsWith(ext)) === false) continue;
      if (options.includeTests !== true && entry.name.includes('.test.')) continue;
      out.push({
        rel: path.relative(WEB_ROOT, full).split(path.sep).join('/'),
        text: readFileSync(full, 'utf8'),
      });
    }
  };
  for (const dir of dirs) walk(path.join(WEB_ROOT, dir));
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

export interface Literal {
  readonly start: number;
  readonly end: number;
  readonly body: string;
}

/** Quoted and template literals. A quote with no partner on its line (an apostrophe in prose) is skipped. */
export function stringLiterals(text: string): Literal[] {
  const out: Literal[] = [];
  let i = 0;
  while (i < text.length) {
    const quote = text[i];
    if (quote === "'" || quote === '"' || quote === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== quote && (quote === '`' || text[j] !== NL)) j++;
      if (j < text.length && text[j] === quote) {
        out.push({ start: i, end: j + 1, body: text.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
    }
    i++;
  }
  return out;
}

export function classTokens(body: string): string[] {
  const tokens: string[] = [];
  let current = '';
  for (const ch of body) {
    if (WHITESPACE.has(ch)) {
      if (current !== '') tokens.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current !== '') tokens.push(current);
  return tokens;
}

export function baseOf(token: string): string {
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

export function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === NL) line++;
  return line;
}
