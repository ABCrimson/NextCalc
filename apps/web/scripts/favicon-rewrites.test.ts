import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rewriteLayoutIcoSizes, rewriteManifestIcoSizes } from './favicon-rewrites';
import { ROOT_LAYOUT } from './root-layout';

const read = (...parts: string[]) =>
  readFileSync(join(import.meta.dirname, '..', ...parts), 'utf8');

describe('rewriteManifestIcoSizes', () => {
  it('rewrites the favicon.ico sizes of app/manifest.ts', () => {
    const source = read('app', 'manifest.ts');
    expect(source).toContain("sizes: '16x16 32x32'");
    const out = rewriteManifestIcoSizes(source, '16x16 32x32 48x48');
    expect(out).toContain("{ src: '/favicon.ico', sizes: '16x16 32x32 48x48'");
    expect(out).not.toContain("sizes: '16x16 32x32'");
  });

  it('throws when the favicon.ico entry is missing', () => {
    expect(() => rewriteManifestIcoSizes('export default {}', '16x16')).toThrow(/favicon\.ico/);
  });
});

describe('rewriteLayoutIcoSizes', () => {
  it(`rewrites the favicon.ico sizes of ${ROOT_LAYOUT}`, () => {
    const out = rewriteLayoutIcoSizes(read(ROOT_LAYOUT), '16x16 32x32 48x48');
    expect(out).toContain("{ url: '/favicon.ico', sizes: '16x16 32x32 48x48'");
  });

  it('throws when the favicon.ico entry is missing', () => {
    expect(() => rewriteLayoutIcoSizes('export {}', '16x16')).toThrow(/favicon\.ico/);
  });
});
