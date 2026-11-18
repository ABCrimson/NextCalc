/**
 * WL-7 (S1 final review, ruling 47): axe failed colour contrast on every solved /solver state because
 * of the step-category badges and the operation line. Each badge's fill and text, read from
 * CATEGORY_STYLES and DEFAULT_CATEGORY_STYLE in solver-panel.tsx, must be token utilities (P11: no
 * category hue) and reach 4.5:1 in both schemes on every surface a step header paints: paper
 * (bg-card), the final step's bg-primary/5, and bg-muted/40 (expanded) or bg-muted/20 (hover) over
 * either. The operation line sits on the card.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  type Paint,
  paintOver,
  type Rgb,
  readTokensTheme,
  resolveToken,
  SCHEME_NAME,
  SCHEMES,
  type Scheme,
  toGamma,
} from '@/test/design/colour-math';

const source = readFileSync(resolve(import.meta.dirname, 'solver-panel.tsx'), 'utf8');
const theme = readTokensTheme();

/** Every `bg`/`text` pair of CATEGORY_STYLES and DEFAULT_CATEGORY_STYLE. */
const BADGES = [...source.matchAll(/bg: '([^']+)',[^']*text: '([^']+)',/g)].map(
  ([, bg, text]) => [bg ?? '', text ?? ''] as const,
);

/** The text class of the expanded step's "Operation:" line. */
const OPERATION =
  (/className="([^"]*)">[^<]*Operation:/.exec(source)?.[1] ?? '')
    .split(' ')
    .find((cls) => cls.startsWith('text-') && cls !== 'text-xs') ?? '';

/** A token utility `<prefix>-<token>[/<alpha>]` as paint; null for anything else (a palette class). */
function paint(cls: string, prefix: 'bg' | 'text', scheme: Scheme): Paint | null {
  const m = new RegExp(`^${prefix}-([a-z]+(?:-[a-z]+)*)(?:/([0-9]+))?$`).exec(cls);
  const token = m?.[1];
  const percent = m?.[2];
  if (token === undefined || theme.has(`--color-${token}`) === false) return null;
  const p = resolveToken(`--color-${token}`, scheme, theme);
  return { colour: p.colour, alpha: p.alpha * (percent === undefined ? 1 : Number(percent) / 100) };
}

function over(cls: string, under: Rgb, scheme: Scheme): Rgb {
  const p = paint(cls, 'bg', scheme);
  if (p === null) throw new Error(`not a token fill: ${cls}`);
  return paintOver(p, under);
}

function cards(scheme: Scheme): Rgb[] {
  const paper = toGamma(resolveToken('--color-paper', scheme, theme).colour);
  return [paper, over('bg-primary/5', paper, scheme)];
}

function headers(scheme: Scheme): Rgb[] {
  return cards(scheme).flatMap((card) => [
    card,
    over('bg-muted/40', card, scheme),
    over('bg-muted/20', card, scheme),
  ]);
}

describe('solver step badges and operation line on ink tokens (WL-7, P11)', () => {
  it('reads every category style and the operation line from the source', () => {
    expect(BADGES.length).toBe(15);
    expect(OPERATION).not.toBe('');
  });

  for (const scheme of SCHEMES) {
    it(`every badge and the operation line reach 4.5:1 (${SCHEME_NAME[scheme]})`, () => {
      const low: string[] = [];
      for (const [bg, text] of BADGES) {
        const fill = paint(bg, 'bg', scheme);
        const ink = paint(text, 'text', scheme);
        if (fill === null || ink === null) {
          low.push(`${text} on ${bg}: not a token utility`);
          continue;
        }
        for (const surface of headers(scheme)) {
          const under = paintOver(fill, surface);
          const ratio = contrastRatio(paintOver(ink, under), under);
          if (ratio < 4.5) low.push(`${text} on ${bg}: ${ratio.toFixed(2)}`);
        }
      }
      const op = paint(OPERATION, 'text', scheme);
      for (const surface of cards(scheme)) {
        const ratio = op === null ? 0 : contrastRatio(paintOver(op, surface), surface);
        if (ratio < 4.5) low.push(`operation ${OPERATION}: ${ratio.toFixed(2)}`);
      }
      expect([...new Set(low)]).toEqual([]);
    });
  }
});
