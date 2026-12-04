import { describe, expect, it } from 'vitest';
import { type SourceFile, sourceFiles } from '../design/scan';

/**
 * Spec 6.6 A3 as ruling 184 amends it. With Cache Components a client navigation keeps the previous
 * route mounted under <Activity mode="hidden">, so the literal ids of up to three routes share one
 * document. An id value inside route content therefore occurs in one route module only: a
 * route-prefixed literal (`matrix-examples-heading`). `useId` is no substitute in a Server Component,
 * whose ids restart at 1 for each request. The collector reads the census's pattern over the text, so an
 * id named in a comment counts as well.
 */

/** The trees whose modules render route content (web-root-relative, as scan.ts walks them). */
const SCAN_DIRS = ['app/[locale]', 'components'] as const;

/** A literal id: `id="` after a non-word character, then a value without a quote or a brace (an expression id is not a literal). */
const LITERAL_ID = /(?:^|[^A-Za-z0-9_])id="([^"{]+)"/g;

/** A literal id value that may occur in more than one file: the exact files, and why. */
interface SharedId {
  readonly value: string;
  /** Web-root-relative POSIX paths, exactly as SourceFile.rel prints them. */
  readonly files: readonly string[];
  readonly reason: string;
}

const ALLOW: readonly SharedId[] = [
  {
    value: 'main-content',
    files: [
      'app/[locale]/algorithms/layout.tsx',
      'app/[locale]/game-theory/layout.tsx',
      'app/[locale]/layout.tsx',
    ],
    reason:
      'The frame owns the one <main> landmark, rendered once by the locale layout outside the Activity boundary (R57); the other two layouts only name it in a doc comment.',
  },
];

/** Every literal id value, with the files that carry it. */
function literalIds(files: readonly SourceFile[]): Map<string, Set<string>> {
  const byValue = new Map<string, Set<string>>();
  for (const file of files) {
    for (const match of file.text.matchAll(LITERAL_ID)) {
      const value = match[1];
      if (value === undefined) continue;
      const carriers = byValue.get(value) ?? new Set<string>();
      carriers.add(file.rel);
      byValue.set(value, carriers);
    }
  }
  return byValue;
}

/**
 * The values carried by more than one file, each with its sorted files. An allowlisted value is left out
 * only while its files are exactly the entry's, so the entry stays true to the tree.
 */
function sharedIds(
  files: readonly SourceFile[],
  allow: readonly SharedId[],
): Array<[string, string[]]> {
  const shared: Array<[string, string[]]> = [];
  for (const [value, carriers] of literalIds(files)) {
    if (carriers.size < 2) continue;
    const found = [...carriers].sort();
    const entry = allow.find((candidate) => candidate.value === value);
    if (entry !== undefined && [...entry.files].sort().join(' ') === found.join(' ')) continue;
    shared.push([value, found]);
  }
  return shared.sort((a, b) => a[0].localeCompare(b[0]));
}

describe('route ids (spec 6.6 A3, ruling 184)', () => {
  it('reports a literal id value in two files and nothing else', () => {
    const fixtures: SourceFile[] = [
      {
        rel: 'app/[locale]/a/page.tsx',
        text: '<h2 id="shared-heading">A</h2><main id="frame-main" />',
      },
      {
        rel: 'components/b.tsx',
        text: '<h2 id="shared-heading">B</h2><p id={generatedId} /><p id="only-here" /><p id="only-here" />',
      },
      { rel: 'app/[locale]/layout.tsx', text: '<main id="frame-main">{children}</main>' },
    ];
    const allow: SharedId[] = [
      {
        value: 'frame-main',
        files: ['app/[locale]/a/page.tsx', 'app/[locale]/layout.tsx'],
        reason: 'fixture',
      },
    ];
    expect(sharedIds(fixtures, allow)).toEqual([
      ['shared-heading', ['app/[locale]/a/page.tsx', 'components/b.tsx']],
    ]);
    expect(literalIds(fixtures).has('generatedId')).toBe(false);
    expect([...literalIds(fixtures).keys()].some((value) => value.includes('{'))).toBe(false);
    // An entry whose files no longer match the tree reports the value again.
    const stale: SharedId[] = [
      { value: 'frame-main', files: ['app/[locale]/layout.tsx'], reason: 'fixture' },
    ];
    expect(sharedIds(fixtures, stale).map(([value]) => value)).toEqual([
      'frame-main',
      'shared-heading',
    ]);
  });

  it('no literal id value occurs in more than one file under app/[locale] and components', () => {
    const files = sourceFiles(SCAN_DIRS, ['.tsx']);
    expect(files.length).toBeGreaterThan(0);
    expect(sharedIds(files, ALLOW), 'literal id values in more than one file').toEqual([]);
  });
});
