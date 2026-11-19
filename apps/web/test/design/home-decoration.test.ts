/** The home page without decoration (spec 5.7, 5.8): no mesh, noise, orbs, pills, glow or pulse. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WEB_ROOT } from './colour-math';

const SOURCE = readFileSync(path.join(WEB_ROOT, 'app', '[locale]', 'page.tsx'), 'utf8');

describe('home page decoration (spec 5.8)', () => {
  for (const gone of [
    'animate-mesh',
    'animate-pulse',
    'radial-gradient',
    'noise',
    'glass',
    'drop-shadow-[',
    'bg-[length:',
    'glowColor',
    '--_glow',
    'boxShadow',
    'common.live',
    'rounded-full bg-linear',
    'via-primary/40',
  ]) {
    it(`has no ${gone}`, () => {
      expect(SOURCE).not.toContain(gone);
    });
  }

  it('sets the Line caption H1 in solid ink in Source Serif 4 (ruling 91)', () => {
    expect(SOURCE).toMatch(/<h1\s+id="line-caption"\s+className="[^"]*font-serif[^"]*"/);
    expect(SOURCE).toMatch(/<h1\s+id="line-caption"\s+className="[^"]*text-foreground[^"]*"/);
  });

  it('sets the page column with page-gutter (Task 4, design-system-ux-15)', () => {
    expect(SOURCE).toContain('<div className="page-gutter">');
    expect(SOURCE).not.toContain('container mx-auto');
    expect(SOURCE).not.toMatch(/className="min-h-screen[^"]*\bpx-4\b/);
  });

  it('moves the stack versions into the footer', () => {
    const footer = SOURCE.indexOf('<footer');
    expect(footer).toBeGreaterThan(-1);
    for (const key of ['typescript', 'tailwind', 'react', 'next']) {
      expect(SOURCE.indexOf(`STACK_VERSIONS.${key}`, footer), key).toBeGreaterThan(footer);
    }
    expect(SOURCE.indexOf('STACK_VERSIONS.')).toBeGreaterThan(footer);
  });

  it('has no overflow-hidden on the home wrapper (ruling 91, spec 4.5 Focus)', () => {
    expect(SOURCE).not.toContain('overflow-hidden');
  });

  it('puts the Line on graph paper, then the Keypad disclosure, then the footer (ruling 91)', () => {
    expect(SOURCE).toMatch(
      /<section\s+aria-labelledby="line-caption"\s+className="graph-paper[ "]/,
    );
    const line = SOURCE.indexOf('<HomeLine />');
    const keypad = SOURCE.indexOf('<KeypadDisclosure');
    const footer = SOURCE.indexOf('<footer');
    expect(line).toBeGreaterThan(-1);
    expect(keypad).toBeGreaterThan(line);
    expect(footer).toBeGreaterThan(keypad);
  });
});
