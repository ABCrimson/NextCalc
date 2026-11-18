import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const VERIFY_DIR = import.meta.dirname;
const SRC_DIR = resolve(VERIFY_DIR, '..');

/**
 * Runtime import targets allowed besides verify/ itself, as spec 3.2 states them: specifiers
 * relative to a file directly in verify/ (P2). Every other target outside verify/ is forbidden:
 * solver/, symbolic/, cas/, equivalence/ first. The parser and the AST are the one shared input.
 * seeded-rng is the one other allowed import (revision ruling 6), used by probe.ts for
 * createSeededRandom. It is allowed because it is a dependency-free leaf (it imports nothing, so it
 * brings in no code from a forbidden source), not because nothing else uses it:
 * symbolic/integrate-multi.ts and equivalence/equivalence.ts import it too.
 */
export const VERIFY_RUNTIME_IMPORT_ALLOWLIST = [
  '../parser/parser',
  '../parser/ast',
  '../problems/templates/seeded-rng', // dependency-free leaf: imports nothing
] as const;

/** The allowlist as src-relative targets without extension, the form allowed() compares. */
const ALLOWED = new Set<string>(VERIFY_RUNTIME_IMPORT_ALLOWLIST.map((s) => s.slice('../'.length)));

/** The specifier reported for `import(` with an argument that is not a plain quoted string. */
const NON_LITERAL_IMPORT = '<non-literal import()>';

/**
 * Comments become a space in one left-to-right pass that keeps every string literal whole, so a
 * comment opener inside a string (`'/*'`, `"http://x"`) never hides the code after it. A quote cannot
 * span a line, except in a template literal.
 */
const STRINGS_AND_COMMENTS =
  /('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

/**
 * Runtime module specifiers of a source text; `import type` and `export type` are skipped. A
 * default import named `type` is a runtime import. A dynamic import or a `require(` whose argument
 * is not a plain quoted string is reported as NON_LITERAL_IMPORT, which allowed() rejects.
 */
function runtimeSpecifiers(source: string): string[] {
  const noComments = source.replace(
    STRINGS_AND_COMMENTS,
    (_m, str: string | undefined) => str ?? ' ',
  );
  return scanSpecifiers(noComments);
}

/**
 * The same scan on the source as written, comments included: a regex literal such as `/'/` can
 * make the string-aware comment pass above read code as a string, and a specifier it hid still
 * shows here. It also reports an import named in a comment, so the file check fails on the union
 * and a comment that spells out an import must not do so.
 */
function rawSpecifiers(source: string): string[] {
  return scanSpecifiers(source);
}

function scanSpecifiers(text: string): string[] {
  const flat = text.replace(/\s/g, ' ').replace(/[^ -~]/g, ' ');
  const found: string[] = [];
  for (const m of flat.matchAll(
    /(import|export)([ ]+type(?![ ]+from[ ]*['"])[ {*])?[^;'"]*?from[ ]*['"]([^'"]+)['"]/g,
  )) {
    if (m[2] === undefined && m[3] !== undefined) found.push(m[3]);
  }
  for (const m of flat.matchAll(/import[ ]*[(][ ]*['"]([^'"]+)['"]/g)) {
    if (m[1] !== undefined) found.push(m[1]);
  }
  for (const m of flat.matchAll(/import[ ]*['"]([^'"]+)['"]/g)) {
    if (m[1] !== undefined) found.push(m[1]);
  }
  for (const _m of flat.matchAll(/import[ ]*[(][ ]*(?!['"])/g)) found.push(NON_LITERAL_IMPORT);
  // `require` is a global under @types/node and the web bundler resolves it in an ES module.
  for (const m of flat.matchAll(/(?<![.\w$])require[ ]*[(][ ]*['"]([^'"]+)['"]/g)) {
    if (m[1] !== undefined) found.push(m[1]);
  }
  for (const _m of flat.matchAll(/(?<![.\w$])require[ ]*[(][ ]*(?!['"])/g)) {
    found.push(NON_LITERAL_IMPORT);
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

/** The sources under `dir`; `root` is the verify directory, whose direct child corpus/ is exempt. */
function verifySources(dir: string, root: string = dir): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      // corpus/ is exempt (spec 3.1, P2): it calls the producers to build its cases. Only the
      // directory directly in verify/ is, never a nested one of the same name.
      if (!(dir === root && entry.name === 'corpus')) out.push(...verifySources(path, root));
    } else if (
      /[.](ts|mts|cts|tsx)$/.test(entry.name) &&
      !/[.]test[.](ts|mts|cts|tsx)$/.test(entry.name)
    ) {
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
    ].join('\n');
    expect(runtimeSpecifiers(src)).toEqual([
      '../parser/parser',
      '../symbolic/simplify',
      './roots',
      '../cas/cas',
    ]);
  });

  it('reports a dynamic import whose argument is not a plain string literal', () => {
    // allowed() rejects the marker because it does not start with a dot.
    expect(runtimeSpecifiers('const n = import(`../cas/cas`);')).toEqual([
      '<non-literal import()>',
    ]);
    expect(runtimeSpecifiers('const n = import(path);')).toEqual(['<non-literal import()>']);
    expect(allowed(join(VERIFY_DIR, 'roots.ts'), '<non-literal import()>')).toBe(false);
  });

  it('does not take a comment opener inside a string literal for a comment', () => {
    const src = `const g = '/*'; import { solve } from '../solver/solve'; const h = '*/';`;
    expect(runtimeSpecifiers(src)).toEqual(['../solver/solve']);
    const line = `const u = "http://x"; import { solve } from '../solver/solve';`;
    expect(runtimeSpecifiers(line)).toEqual(['../solver/solve']);
  });

  it('reports require() calls, and a require whose argument is not a plain string', () => {
    expect(runtimeSpecifiers("const s = require('../solver/solve');")).toEqual(['../solver/solve']);
    expect(runtimeSpecifiers('const s = require(path);')).toEqual(['<non-literal import()>']);
    expect(runtimeSpecifiers('const s = a.require(path); const t = myrequire("x");')).toEqual([]);
  });

  it('the raw scan still sees an import a regex literal hid from the comment pass', () => {
    // The `/*` inside the regex literal opens a comment for the comment pass, which then swallows
    // the import up to the closing `*/` of the later comment.
    const src = "const re = /[/*]/; import { solve } from '../solver/solve'; /* end */";
    expect(runtimeSpecifiers(src)).toEqual([]);
    expect(rawSpecifiers(src)).toEqual(['../solver/solve']);
  });

  it('treats a default import named type as a runtime import', () => {
    expect(runtimeSpecifiers("import type from '../solver/solve';")).toEqual(['../solver/solve']);
    expect(runtimeSpecifiers("import type, { a } from '../solver/solve';")).toEqual([
      '../solver/solve',
    ]);
    expect(runtimeSpecifiers("import type * as S from '../solver/solve';")).toEqual([]);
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
      const source = readFileSync(file, 'utf8');
      const specifiers = [...runtimeSpecifiers(source), ...rawSpecifiers(source)];
      expect(specifiers.filter((s) => !allowed(file, s))).toEqual([]);
    },
  );

  it('exempts only the corpus/ directly in verify/ (spec 3.1)', () => {
    const root = mkdtempSync(join(tmpdir(), 'verify-fence-'));
    try {
      for (const dir of ['corpus', join('fixtures', 'corpus')]) {
        mkdirSync(join(root, dir), { recursive: true });
        writeFileSync(join(root, dir, 'cases.ts'), 'export const cases = [];\n');
      }
      writeFileSync(join(root, 'roots.ts'), 'export const roots = 1;\n');
      const found = verifySources(root).map((f) => relative(root, f).split(sep).join('/'));
      expect(found.sort()).toEqual(['fixtures/corpus/cases.ts', 'roots.ts']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
