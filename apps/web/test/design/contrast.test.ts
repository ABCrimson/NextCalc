/**
 * Token contrast (spec 5.2, 4.5): every row of the measured-contrast table in
 * both schemes against its floor, the primary button's exact ratio, the CVD
 * pass over plot series that share a dash pattern, and token coverage (a token
 * without a row fails). Task 2 appends the built-CSS pass.
 */
import { describe, expect, it } from 'vitest';
import { encoded } from '../wcag-contrast';
import {
  clippedLinear,
  contrastRatio,
  deltaEOk,
  linearToOklab,
  MACHADO,
  type Oklch,
  paintOver,
  type Rgb,
  readTokensTheme,
  resolveToken,
  SCHEME_NAME,
  SCHEMES,
  type Scheme,
  simulate,
  toGamma,
} from './colour-math';
import { buildGlobalsCss, declarationsOutsideLayer } from './tailwind-build';

const theme = readTokensTheme();
const token = (name: string): string => `--color-${name}`;

interface Bg {
  readonly token: string;
  /** Extra alpha when the surface is itself laid over paper (the "muted/30" row). */
  readonly alpha?: number;
}
interface Row {
  readonly name: string;
  readonly fg: string;
  /** The ratio is the minimum over these surfaces. */
  readonly bgs: readonly Bg[];
  /** null: measured and printed, never asserted (decorative, or "never a state indicator on its own"). */
  readonly floor: number | null;
}

const SERIES_ROWS: readonly Row[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
  name: `series ${n} on paper`,
  fg: `series-${n}`,
  bgs: [{ token: 'paper' }],
  floor: 3,
}));

/** Spec 5.2 "Measured contrast", row for row, plus the two plan-added hover rows at the end. */
const ROWS: readonly Row[] = [
  { name: 'ink on paper', fg: 'ink', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'ink on paper-raised', fg: 'ink', bgs: [{ token: 'paper-raised' }], floor: 4.5 },
  { name: 'ink-muted on paper', fg: 'ink-muted', bgs: [{ token: 'paper' }], floor: 4.5 },
  {
    name: 'ink-muted on muted surface (ink 6 %)',
    fg: 'ink-muted',
    bgs: [{ token: 'muted' }],
    floor: 4.5,
  },
  { name: 'proved on paper', fg: 'proved', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'checked on paper', fg: 'checked', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'unverified on paper', fg: 'unverified', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'refuted on paper', fg: 'refuted', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'refuted on refuted-wash', fg: 'refuted', bgs: [{ token: 'refuted-wash' }], floor: 4.5 },
  { name: 'proved on proved-wash', fg: 'proved', bgs: [{ token: 'proved-wash' }], floor: 4.5 },
  {
    name: 'paper on ink (primary button)',
    fg: 'primary-foreground',
    bgs: [{ token: 'primary' }],
    floor: 4.5,
  },
  { name: 'field boundary on paper', fg: 'field', bgs: [{ token: 'paper' }], floor: 3 },
  {
    name: 'field boundary on muted/30 surface',
    fg: 'field',
    bgs: [{ token: 'muted', alpha: 0.3 }],
    floor: 3,
  },
  {
    name: 'state indicator (ink outline or underline) on paper or paper-raised',
    fg: 'ring',
    bgs: [{ token: 'paper' }, { token: 'paper-raised' }],
    floor: 3,
  },
  {
    name: 'accent fill (ink 8 %) against paper-raised',
    fg: 'accent',
    bgs: [{ token: 'paper-raised' }],
    floor: null,
  },
  { name: 'muted surface against paper', fg: 'muted', bgs: [{ token: 'paper' }], floor: null },
  ...SERIES_ROWS,
  {
    name: 'grid minor line (ink 7 %) on paper',
    fg: 'grid',
    bgs: [{ token: 'paper' }],
    floor: null,
  },
  {
    name: 'grid major line (ink 12 %) on paper',
    fg: 'grid-major',
    bgs: [{ token: 'paper' }],
    floor: null,
  },
  { name: 'rule on paper', fg: 'rule', bgs: [{ token: 'paper' }], floor: null },
  // Plan-added: spec 5.2 says "A new token without a row fails the test", and these two hover tokens have no row.
  {
    name: 'paper on calculator operator hover (ink 88 %)',
    fg: 'paper',
    bgs: [{ token: 'calculator-operator-hover' }],
    floor: 4.5,
  },
  {
    name: 'paper on calculator equals hover (ink 88 %)',
    fg: 'paper',
    bgs: [{ token: 'calculator-equals-hover' }],
    floor: 4.5,
  },
];

/** Tokens no row names and that are not a pure alias, each with the reason it needs no row. */
const NO_ROW: ReadonlyMap<string, string> = new Map([
  [token('secondary'), 'the same ink 6 % mix over paper as --color-muted, whose rows cover it'],
]);

/** Spec 5.2 arithmetic by default; `encoded` (test/wcag-contrast.ts) gives the browser-faithful cross-check. */
function measure(row: Row, scheme: Scheme, encode: (colour: Oklch) => Rgb = toGamma): number {
  const paper = encode(resolveToken(token('paper'), scheme, theme).colour);
  const ratios = row.bgs.map((bg) => {
    const paint = resolveToken(token(bg.token), scheme, theme);
    const surface = paintOver(
      { colour: paint.colour, alpha: paint.alpha * (bg.alpha ?? 1) },
      paper,
      encode,
    );
    const ink = paintOver(resolveToken(token(row.fg), scheme, theme), surface, encode);
    return contrastRatio(ink, surface);
  });
  return Math.min(...ratios);
}

describe('token contrast (spec 5.2)', () => {
  it('prints the measured table', () => {
    for (const row of ROWS) {
      const [light, dark] = SCHEMES.map((scheme) => measure(row, scheme).toFixed(2));
      console.log(`${row.name}: light ${light}, dark ${dark}, floor ${row.floor ?? 'none'}`);
    }
    expect(ROWS.length).toBeGreaterThan(0);
  });

  for (const row of ROWS.filter((r) => r.floor !== null)) {
    for (const scheme of SCHEMES) {
      it(`${row.name} (${SCHEME_NAME[scheme]}) meets ${row.floor}:1`, () => {
        expect(measure(row, scheme)).toBeGreaterThanOrEqual(row.floor ?? 0);
      });
      it(`${row.name} (${SCHEME_NAME[scheme]}) meets ${row.floor}:1 as the browser paints it (test/wcag-contrast.ts)`, () => {
        expect(measure(row, scheme, encoded)).toBeGreaterThanOrEqual(row.floor ?? 0);
      });
    }
  }

  it('the primary button measures 16.59:1 light and 15.57:1 dark (acceptance 2)', () => {
    const primary = ROWS.find((r) => r.name === 'paper on ink (primary button)');
    expect(primary).toBeDefined();
    if (primary === undefined) return;
    expect(measure(primary, 0)).toBeCloseTo(16.59, 2);
    expect(measure(primary, 1)).toBeCloseTo(15.57, 2);
  });

  it('series 1-8 reach the measured minima 3.12 light and 6.75 dark (acceptance 16)', () => {
    const min = (scheme: Scheme): number =>
      Math.min(...SERIES_ROWS.map((row) => measure(row, scheme)));
    expect(Number(min(0).toFixed(2))).toBeGreaterThanOrEqual(3.12);
    expect(Number(min(1).toFixed(2))).toBeGreaterThanOrEqual(6.75);
  });

  it('every --color-* token has a row, aliases a covered token, or is listed with a reason', () => {
    const covered = new Set<string>();
    for (const row of ROWS) {
      covered.add(token(row.fg));
      for (const bg of row.bgs) covered.add(token(bg.token));
    }
    let grew = true;
    while (grew) {
      grew = false;
      for (const [name, value] of theme) {
        const alias = /^var[(](--color-[a-z0-9-]+)[)]$/.exec(value.trim());
        if (alias?.[1] && covered.has(alias[1]) && covered.has(name) === false) {
          covered.add(name);
          grew = true;
        }
      }
    }
    const missing = [...theme.keys()].filter(
      (name) =>
        name.startsWith('--color-') && covered.has(name) === false && NO_ROW.has(name) === false,
    );
    expect(missing).toEqual([]);
  });
});

describe('plot series under colour-vision deficiency (spec 5.2, 5.6)', () => {
  const PAIRS = [
    [1, 8],
    [2, 7],
    [3, 6],
    [4, 5],
  ] as const;
  const MODES = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'] as const;

  function view(n: number, scheme: Scheme, mode: (typeof MODES)[number]): Rgb {
    const linear = clippedLinear(resolveToken(token(`series-${n}`), scheme, theme).colour);
    return linearToOklab(mode === 'normal' ? linear : simulate(MACHADO[mode], linear));
  }

  for (const scheme of SCHEMES) {
    it(`series sharing a dash pattern keep ΔE_OK × 100 ≥ 10 (${SCHEME_NAME[scheme]})`, () => {
      let smallest = Number.POSITIVE_INFINITY;
      for (const [a, b] of PAIRS) {
        for (const mode of MODES) {
          const d = deltaEOk(view(a, scheme, mode), view(b, scheme, mode)) * 100;
          smallest = Math.min(smallest, d);
          expect(d, `series ${a}/${b} under ${mode}`).toBeGreaterThanOrEqual(10);
        }
      }
      console.log(`smallest ΔE_OK × 100 (${SCHEME_NAME[scheme]}): ${smallest.toFixed(2)}`);
    });
  }
});

describe('built CSS (spec 5.2 second pass; spec 6.2 probes)', () => {
  const colourProperties = new Set([...theme.keys()].filter((name) => name.startsWith('--color-')));

  it('probe (a): @theme in the imported tokens.css emits utilities (bg-paper)', async () => {
    const css = await buildGlobalsCss(['bg-paper']);
    expect(css).toContain('.bg-paper');
    expect(css).toContain('var(--color-paper)');
  });

  it('probe (b): light-dark() reaches the built theme intact', async () => {
    const css = await buildGlobalsCss(['bg-paper']);
    expect(css).toMatch(
      /--color-paper:[ ]*light-dark[(]oklch[(]0[.]985 0[.]004 95[)], *oklch[(]0[.]17 0[.]012 260[)][)]/,
    );
  });

  it('probe (c): an opacity modifier on a light-dark() token mixes over the variable (bg-ink/50)', async () => {
    const css = await buildGlobalsCss(['bg-ink/50', 'bg-primary/90', 'border-border/50']);
    expect(css).toContain('color-mix(');
    expect(css).toContain('var(--color-ink)');
    expect(css).toContain('var(--color-primary)');
    expect(css).toContain('var(--color-border)');
  });

  it('no colour property that tokens.css defines is declared outside @layer theme (acceptance 10)', async () => {
    const css = await buildGlobalsCss([]);
    expect(declarationsOutsideLayer(css, 'theme', colourProperties)).toEqual([]);
  });
});
