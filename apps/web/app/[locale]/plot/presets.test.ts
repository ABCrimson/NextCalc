/**
 * /plot presets carry series indices, never colours (spec 6.3 acceptance 9, ruling 98, design-system-ux-28).
 * The presets live in the page file, which may export only page fields, so the test reads its source.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WEB_ROOT } from '@/test/design/colour-math';
import { HEX, PALETTE } from '@/test/design/raw-colour';

const SOURCE = readFileSync(path.join(WEB_ROOT, 'app', '[locale]', 'plot', 'page.tsx'), 'utf8');

/** The preset block: from the cartesian presets to the relation presets (relations carry expressions only). */
function presetBlock(): string {
  const start = SOURCE.indexOf('const CARTESIAN_PRESETS');
  const end = SOURCE.indexOf('const RELATION_PRESETS');
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return SOURCE.slice(start, end);
}

describe('/plot presets (acceptance 9)', () => {
  it('holds no hex colour literal anywhere in the page', () => {
    expect([...SOURCE.matchAll(HEX)].map((m) => m[0])).toEqual([]);
  });

  it('gives every preset function a series index from 1 to 8 and no colour', () => {
    const block = presetBlock();
    const ids = [...block.matchAll(/\bid: '/g)].length;
    const series = [...block.matchAll(/\bseries: (\d+)/g)].map((m) => Number(m[1]));
    expect(ids).toBe(40); // 10 cartesian + 10 polar + 10 parametric x 2
    expect(series).toHaveLength(ids);
    for (const n of series) {
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(8);
    }
    expect(block).not.toMatch(/\bcolor:/);
  });

  it('draws each function from its series and shows the legend on the cartesian and polar plots', () => {
    expect(SOURCE.match(/functionLineStyle\(/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(SOURCE.match(/<PlotLegend\b/g)).toHaveLength(2);
    expect(SOURCE).toContain('usePlotTheme()');
  });
});

describe('/plot page column and ruled sections (rulings 77, 89)', () => {
  it('sets the page in page-gutter with ruled sections and no raw colour', () => {
    expect(SOURCE).toContain('className="page-gutter"');
    expect(SOURCE).not.toContain('container mx-auto');
    // The nine boxed side panels (`relative p-5 rounded-xl border border-border bg-card`) are gone;
    // the tab strip keeps its own box (S2; foundation.spec.ts, the forced-colours selected-tab case).
    expect(SOURCE).not.toMatch(/p-5 rounded-xl border/);
    expect(SOURCE).not.toMatch(/bg-linear-to-/);
    expect([...SOURCE.matchAll(PALETTE)].map((m) => m[0])).toEqual([]);
  });
});
