import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

/** Files rendered under MotionProvider's `domAnimation` feature set, which has no layout feature. */
const PAGES = ['app/[locale]/formulas/page.tsx', 'app/[locale]/game-theory/page.tsx'];

describe('motion feature set', () => {
  it('provides domAnimation, which does not include layout animations', () => {
    expect(read('components/providers/motion-provider.tsx')).toMatch(/features=\{domAnimation\}/);
  });

  it.each(PAGES)('%s uses no inert layout props', (page) => {
    expect(read(page)).not.toMatch(/^\s*layout\s*$|<m\.\w+ layout\b/m);
  });
});
