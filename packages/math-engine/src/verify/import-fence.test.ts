import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const VERIFY_DIR = import.meta.dirname;
const SRC_DIR = resolve(VERIFY_DIR, '..');
const NEWLINE = String.fromCharCode(10);

/**
 * Runtime import targets allowed besides verify/ itself, relative to src/ without extension (P2).
 * Every other target outside verify/ is forbidden: solver/, symbolic/, cas/, equivalence/ first.
 * The parser and the AST are the one shared input. seeded-rng is the one other allowed import
 * (revision ruling 6), used by probe.ts for createSeededRandom. It is allowed because it is a
 * dependency-free leaf (it imports nothing, so it brings in no code from a forbidden source), not
 * because nothing else uses it: symbolic/integrate-multi.ts and equivalence/equivalence.ts import
 * it too.
 */
const ALLOWED = new Set([
  'parser/parser',
  'parser/ast',
  'problems/templates/seeded-rng', // dependency-free leaf: imports nothing
]);

/** Runtime module specifiers of a source text; `import type` and `export type` are skipped. */
export function runtimeSpecifiers(source: string): string[] {
  const noBlockComments = source.replace(/[/][*].*?[*][/]/gs, ' ');
  const noLineComments = noBlockComments
    .split(NEWLINE)
    .map((line) => line.replace(/[/][/].*$/, ''))
    .join(' ');
  const flat = noLineComments.replace(/[^ -~]/g, ' ');
  const found: string[] = [];
  for (const m of flat.matchAll(
    /(import|export)([ ]+type[ {])?[^;'"]*?from[ ]*['"]([^'"]+)['"]/g,
  )) {
    if (m[2] === undefined && m[3] !== undefined) found.push(m[3]);
  }
  for (const m of flat.matchAll(/import[ ]*[(][ ]*['"]([^'"]+)['"]/g)) {
    if (m[1] !== undefined) found.push(m[1]);
  }
  for (const m of flat.matchAll(/import[ ]*['"]([^'"]+)['"]/g)) {
    if (m[1] !== undefined) found.push(m[1]);
  }
  return found;
}

function allowed(fromFile: string, specifier: string): boolean {
  if (!specifier.startsWith('.')) return false;
  const target = relative(SRC_DIR, resolve(dirname(fromFile), specifier))
    .split(sep)
    .join('/')
    .replace(/[.]ts$/, '');
  return target.startsWith('verify/') || ALLOWED.has(target);
}

function verifySources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'corpus') out.push(...verifySources(path));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      out.push(path);
    }
  }
  return out;
}

describe('the scanner', () => {
  it('finds runtime imports and skips type-only ones and comments', () => {
    const src = [
      "import type { Solution } from '../solver/solve';",
      "export type { Receipt } from './types';",
      '// import { solve } from "../solver/solve";',
      '/* import { simplify } from "../symbolic/simplify"; */',
      'import {',
      '  parse,',
      "} from '../parser/parser';",
      "import { type Foo, bar } from '../symbolic/simplify';",
      "export { verifyRoots } from './roots';",
      "const m = await import('../cas/cas');",
    ].join(NEWLINE);
    expect(runtimeSpecifiers(src)).toEqual([
      '../parser/parser',
      '../symbolic/simplify',
      './roots',
      '../cas/cas',
    ]);
  });

  it('applies the allowlist relative to src/', () => {
    const file = join(VERIFY_DIR, 'roots.ts');
    expect(allowed(file, '../parser/parser')).toBe(true);
    expect(allowed(file, '../parser/ast')).toBe(true);
    expect(allowed(file, '../problems/templates/seeded-rng')).toBe(true);
    expect(allowed(file, './poly')).toBe(true);
    expect(allowed(file, '../parser/evaluator')).toBe(false);
    expect(allowed(file, '../solver/solve')).toBe(false);
    expect(allowed(file, 'mathjs')).toBe(false);
    expect(allowed(join(VERIFY_DIR, 'fixtures', 'receipts.ts'), '../../parser/parser')).toBe(true);
    expect(allowed(join(VERIFY_DIR, 'fixtures', 'receipts.ts'), '../roots')).toBe(true);
  });
});

describe('P2: verify/ imports at runtime only the allowlist', () => {
  const files = verifySources(VERIFY_DIR);

  it('scans the verify sources', () => {
    expect(files.map((f) => relative(VERIFY_DIR, f).split(sep).join('/'))).toEqual(
      expect.arrayContaining([
        'types.ts',
        'verdict.ts',
        'roots.ts',
        'interp.ts',
        'poly.ts',
        'fixtures/receipts.ts',
      ]),
    );
  });

  it.each(files.map((f) => [relative(VERIFY_DIR, f).split(sep).join('/'), f]))(
    '%s',
    (_name, file) => {
      const bad = runtimeSpecifiers(readFileSync(file, 'utf8')).filter((s) => !allowed(file, s));
      expect(bad).toEqual([]);
    },
  );
});
