import { globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const localeDir = dirname(fileURLToPath(import.meta.url));

/** Source with block and line comments removed, so prose that names `<main>` is not counted. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Every .tsx under app/[locale] that renders a <main> element, as a path below app/[locale]. */
function filesRenderingMain(): string[] {
  return globSync('**/*.tsx', { cwd: localeDir })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !/\.test\.tsx$/.test(file))
    .filter((file) =>
      /<main[\s>]/.test(withoutComments(readFileSync(join(localeDir, file), 'utf8'))),
    )
    .sort();
}

describe('[locale] main landmark', () => {
  // Wave B moves every page-level <main> to a <div>/<section>; this goes green once all of
  // those items have landed, and keeps a nested main landmark from coming back.
  it('only [locale]/layout.tsx renders <main> (green once every Wave-B landmark fix lands)', () => {
    expect(filesRenderingMain()).toEqual(['layout.tsx']);
  });
});
