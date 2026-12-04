/**
 * ROOT_LAYOUT names the file that renders <html>. The tests and scripts that
 * read the root layout as text follow the constant, so this file fails the
 * moment the root layout moves and the constant does not.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sourceFiles } from '@/test/design/scan';
import { ROOT_LAYOUT } from './root-layout';

const webRoot = resolve(import.meta.dirname, '..');

describe('ROOT_LAYOUT', () => {
  it('names a file that exists under apps/web', () => {
    expect(existsSync(resolve(webRoot, ROOT_LAYOUT))).toBe(true);
  });

  it('is, with app/global-error.tsx, the only .tsx file under app/ whose text contains <html', () => {
    const htmlFiles = sourceFiles(['app'], ['.tsx'])
      .filter((file) => file.text.includes('<html'))
      .map((file) => file.rel);
    // Compared as sets: sourceFiles orders by path, and the root layout's path decides its place.
    expect(new Set(htmlFiles)).toEqual(new Set([ROOT_LAYOUT, 'app/global-error.tsx']));
  });
});
