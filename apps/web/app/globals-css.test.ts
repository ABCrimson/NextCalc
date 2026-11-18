/**
 * globals.css after the S2 delete list (spec 5.8) and the motion rules of 5.5:
 * no decorative utility, keyframes or animated property survives; `pop`,
 * `overlay`, `shadow-overlay`, `page-gutter` and the density rows exist.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildGlobalsCss } from '@/test/design/tailwind-build';

const SOURCE = readFileSync(resolve(import.meta.dirname, 'globals.css'), 'utf8');
const DELETED_CANDIDATES = [
  'glass',
  'glass-light',
  'glass-heavy',
  'noise',
  'border-gradient',
  'shadow-glow-sm',
  'shadow-glow-md',
  'shadow-glow-lg',
  'animate-gradient',
  'animate-shimmer',
  'animate-pulse-glow',
  'animate-float',
  'animate-mesh',
  'animate-spin-slow',
];
const GONE = [
  '.glass',
  '.noise',
  '.border-gradient',
  '.shadow-glow',
  '.animate-gradient',
  '.animate-shimmer',
  '.animate-pulse-glow',
  '.animate-float',
  '.animate-mesh',
  '.animate-spin-slow',
  'forum-aurora',
  'aurora-drift',
  '--aurora-',
  '--gradient-angle',
  '--glow-opacity',
  'shine-sweep',
  'mesh-shift',
  '--color-glow',
];

describe('globals.css delete list (spec 5.8)', () => {
  it('emits none of the deleted utilities, keyframes or properties, even when asked for', async () => {
    const css = await buildGlobalsCss(DELETED_CANDIDATES);
    for (const gone of GONE) expect(css, gone).not.toContain(gone);
  });

  it('declares no infinite animation (P13)', () => {
    expect(SOURCE).not.toContain('infinite');
  });
});

describe('motion and surface utilities (spec 5.5, 5.8)', () => {
  // A delay would hold a backwards-filled entrance at its first keyframe (opacity 0).
  it('the reduced-motion rule zeroes animation and transition delay (ruling 80)', async () => {
    const css = await buildGlobalsCss([]);
    const at = css.indexOf('animation-iteration-count: 1 !important');
    expect(at).toBeGreaterThanOrEqual(0);
    const rule = css.slice(css.lastIndexOf('{', at), css.indexOf('}', at));
    expect(rule).toContain('animation-delay: 0s !important');
    expect(rule).toContain('transition-delay: 0s !important');
  });

  it('pop enters through @starting-style and exits through finite keyframes, on --dur-pop', async () => {
    const css = await buildGlobalsCss(['pop']);
    expect(css).toContain('.pop');
    // @starting-style may also appear elsewhere, so count, not presence.
    const count = (text: string): number => text.split('@starting-style').length - 1;
    const without = await buildGlobalsCss([]);
    expect(count(css)).toBeGreaterThan(count(without));
    expect(css).toContain('allow-discrete');
    expect(css).toContain('var(--dur-pop)');
    expect(css).toContain('var(--ease-out)');
    expect(css).toContain('@keyframes pop-out');
    expect(css).toMatch(/data-state=["']closed["']/);
  });

  it('overlay is the translucent paper-raised surface', async () => {
    const css = await buildGlobalsCss(['overlay']);
    expect(css).toContain('.overlay');
    expect(css).toContain('var(--color-paper-raised)');
    expect(css).toContain('backdrop-filter');
  });

  it('shadow-overlay comes from the --shadow-overlay token', async () => {
    const css = await buildGlobalsCss(['shadow-overlay']);
    expect(css).toContain('.shadow-overlay');
    expect(css).toContain('box-shadow');
  });

  it('page-gutter centres the page column with a fluid inline gutter', async () => {
    const css = await buildGlobalsCss(['page-gutter']);
    expect(css).toContain('.page-gutter');
    expect(css).toContain('--container-7xl: 80rem');
    expect(css).toContain('max-width: var(--container-7xl)');
    expect(css).toContain('margin-inline: auto');
    expect(css).toContain('padding-inline: clamp(1rem, 3vw, 2rem)');
  });
});

describe('density rows (spec 5.4)', () => {
  it('are 36 px, and 28 px under a compact style query or a compact ancestor', async () => {
    const css = await buildGlobalsCss([]);
    expect(css).toContain('.density-row');
    expect(css).toContain('36px');
    expect(css).toContain('28px');
    expect(css).toMatch(/@container style[(]--density: ?compact[)]/);
    const fallback = [
      "[data-density='compact'] .density-row",
      '[data-density="compact"] .density-row',
    ];
    expect(fallback.some((selector) => css.includes(selector))).toBe(true);
  });
});
