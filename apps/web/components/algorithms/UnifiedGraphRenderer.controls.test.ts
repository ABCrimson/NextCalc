/**
 * The three controls that float over the graph canvas (zoom buttons, zoom
 * level, hovered-node hint) are opaque paper panels with a hairline rule, as
 * the Plot2D annotation toolbar is: their text never sits on graph lines, so
 * its contrast is ink on paper, which must reach 4.5:1 in both schemes.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  paintOver,
  readTokensTheme,
  resolveToken,
  SCHEME_NAME,
  SCHEMES,
  toGamma,
} from '@/test/design/colour-math';
import { baseOf, classTokens, stringLiterals } from '@/test/design/scan';
import { encoded } from '@/test/wcag-contrast';

const SOURCE = readFileSync(path.join(import.meta.dirname, 'UnifiedGraphRenderer.tsx'), 'utf8');

/** Each control's class string, found by its position utilities. */
const CONTROLS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['zoom buttons', ['absolute', 'top-4', 'right-4']],
  ['zoom level', ['absolute', 'bottom-4', 'right-4']],
  ['hovered-node hint', ['absolute', 'bottom-4', 'left-4']],
];

function classesOf(position: readonly string[]): string[] {
  const matches = stringLiterals(SOURCE)
    .map((literal) => classTokens(literal.body))
    .filter((tokens) => position.every((token) => tokens.includes(token)));
  expect(matches, position.join(' ')).toHaveLength(1);
  return matches[0] ?? [];
}

describe('UnifiedGraphRenderer floating controls (ruling 16)', () => {
  for (const [name, position] of CONTROLS) {
    it(`the ${name} panel is opaque paper with a hairline border`, () => {
      const classes = classesOf(position);
      expect(classes).toEqual(expect.arrayContaining(['bg-background', 'border', 'border-border']));
      const bases = classes.map(baseOf);
      expect(
        bases.filter((b) =>
          /^(?:glass|overlay|backdrop-blur|bg-transparent|bg-background[/])/.test(b),
        ),
      ).toEqual([]);
    });
  }

  const theme = readTokensTheme();
  for (const scheme of SCHEMES) {
    it(`ink on the controls' paper reaches 4.5:1 (${SCHEME_NAME[scheme]})`, () => {
      const background = resolveToken('--color-background', scheme, theme);
      expect(background.alpha).toBe(1);
      for (const encode of [toGamma, encoded]) {
        const paper = encode(background.colour);
        const ink = paintOver(resolveToken('--color-foreground', scheme, theme), paper, encode);
        expect(contrastRatio(ink, paper)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
