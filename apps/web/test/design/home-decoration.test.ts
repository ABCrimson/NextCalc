/** The home hero without decoration (spec 5.7, 5.8): no mesh, noise, orbs, pills, glow or pulse. */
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

  it('sets the H1 in solid ink in Source Serif 4', () => {
    expect(SOURCE).toMatch(/<h1 className="[^"]*font-serif[^"]*"/);
    expect(SOURCE).toMatch(/<h1 className="[^"]*text-foreground[^"]*"/);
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
  });
});
