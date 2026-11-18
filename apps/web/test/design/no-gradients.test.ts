/**
 * No gradient text, no shadows outside the overlay files, no glow or
 * decorative loops, no glass on content (spec 5.1, 5.8, 5.9 step 1, 6.2).
 * Tasks 8 and 10 append their blocks below.
 */
import { describe, expect, it } from 'vitest';
import { baseOf, classTokens, lineOf, type SourceFile, sourceFiles, stringLiterals } from './scan';

const FILES = sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css']);

function hits(pattern: RegExp, files: readonly SourceFile[] = FILES): string[] {
  return files.flatMap((file) =>
    [...file.text.matchAll(pattern)].map(
      (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
    ),
  );
}

describe('gradient text (spec 5.8, 6.2)', () => {
  it('bg-clip-text appears nowhere in app/ or components/', () => {
    expect(hits(/bg-clip-text/g)).toEqual([]);
  });

  it('the heading-gradient utility stays retired (Task 2)', () => {
    expect(hits(/heading-gradient/g)).toEqual([]);
  });

  it('no inline style clips a background to the text', () => {
    expect(
      hits(
        /backgroundClip|WebkitBackgroundClip|background-clip\s*:\s*text|\[(?:-webkit-)?background-clip:text\]/g,
      ),
    ).toEqual([]);
  });

  it('no class string combines a gradient background with text-transparent', () => {
    const found = FILES.flatMap((file) =>
      stringLiterals(file.text)
        .filter((literal) => {
          const bases = classTokens(literal.body).map(baseOf);
          return (
            bases.includes('text-transparent') &&
            bases.some((b) => b.startsWith('bg-gradient-to-') || b.startsWith('bg-linear-to-'))
          );
        })
        .map((literal) => `${file.rel}:${lineOf(file.text, literal.start)}`),
    );
    expect(found).toEqual([]);
  });
});

const OVERLAY_FILES = new Set([
  'components/ui/dialog.tsx',
  'components/ui/dropdown-menu.tsx',
  'components/ui/select.tsx',
  'components/ui/tooltip.tsx',
  'components/layout/command-palette.tsx',
]);
const OUTSIDE_OVERLAYS = FILES.filter((file) => OVERLAY_FILES.has(file.rel) === false);

describe('shadows only on overlays (spec 5.9 step 1)', () => {
  it('no hover:shadow- outside the five overlay files', () => {
    expect(hits(/hover:shadow-/g, OUTSIDE_OVERLAYS)).toEqual([]);
  });

  // The bare `shadow` utility and shadow-2xs / shadow-xs compile to a box-shadow too (ruling 61).
  it('no sized shadow (shadow, shadow-2xs … shadow-2xl) outside the five overlay files', () => {
    expect(
      hits(
        /(?<![A-Za-z0-9_-])shadow(?:-(?:2xs|xs|sm|md|lg|xl|2xl))?(?![A-Za-z0-9_[-])/g,
        OUTSIDE_OVERLAYS,
      ),
    ).toEqual([]);
  });

  // Ruling 14, acceptance 3: arbitrary glows and elevations (shadow-[0_0_…], any variant).
  it('no arbitrary shadow-[…] outside the five overlay files', () => {
    expect(hits(/(?<![A-Za-z0-9_-])shadow-[[]/g, OUTSIDE_OVERLAYS)).toEqual([]);
  });

  // Ruling 14: inline glow and elevation shadows go too. Canvas shadowBlur and WebGL are
  // not CSS and are out of scope (ruling 14); SVG and CSS filter glows are not (ruling 74).
  // .css is excluded here: globals.css keeps box-shadow in transition-property lists.
  it('no inline boxShadow or box-shadow outside the five overlay files', () => {
    const CODE = OUTSIDE_OVERLAYS.filter((file) => file.rel.endsWith('.css') === false);
    expect(hits(/boxShadow|box-shadow/g, CODE)).toEqual([]);
  });

  // Ruling 74: Tailwind 4 also ships inset-shadow-*, drop-shadow-* and text-shadow-*, and
  // shadow-(--var) reads a shadow from a custom property.
  it('no inset-shadow, drop-shadow or text-shadow utility and no shadow-(…) outside the five overlay files', () => {
    expect(
      hits(
        /(?<![A-Za-z0-9_-])(?:inset-shadow|drop-shadow|text-shadow)(?:-|(?![A-Za-z0-9_]))|(?<![A-Za-z0-9_-])shadow-[(]/g,
        OUTSIDE_OVERLAYS,
      ),
    ).toEqual([]);
  });

  it('no CSS drop-shadow() filter outside .css and the five overlay files', () => {
    const CODE = OUTSIDE_OVERLAYS.filter((file) => file.rel.endsWith('.css') === false);
    expect(hits(/drop-shadow[(]/g, CODE)).toEqual([]);
  });

  // A declaration has a colon; the transition-property lists in globals.css do not.
  it('no box-shadow declaration in a .css file', () => {
    const CSS = OUTSIDE_OVERLAYS.filter((file) => file.rel.endsWith('.css'));
    expect(hits(/box-shadow\s*:/g, CSS)).toEqual([]);
  });

  it('no SVG blur or drop-shadow filter primitive outside .css and the five overlay files', () => {
    const CODE = OUTSIDE_OVERLAYS.filter((file) => file.rel.endsWith('.css') === false);
    expect(hits(/<feDropShadow|<feGaussianBlur/g, CODE)).toEqual([]);
  });
});

// Ruling 20: blur glass only on true overlays. Each entry is a file and the number of
// backdrop-blur tokens it keeps; the same map also counts the inline spelling
// (`backdropFilter`, `WebkitBackdropFilter`, `backdrop-filter` outside .css, ruling 26),
// of which no file keeps any: the overlay primitives, the two AlertDialog scrims
// (fixed inset-0 z-50), the sticky top bars of /plot and /templates, and the floating
// popovers and menus with a bg-popover fill. A new file or a changed count fails.
const BLUR_OVERLAYS: Readonly<Record<string, number>> = {
  'app/[locale]/graphs-full/page.tsx': 1,
  'app/[locale]/plot/page.tsx': 1,
  'app/[locale]/settings/page.tsx': 1,
  'app/[locale]/templates/page.tsx': 1,
  'app/[locale]/worksheets/worksheets-page-client.tsx': 1,
  'components/calculator/export-menu.tsx': 1,
  'components/layout/command-palette.tsx': 1,
  'components/plots/PlotExportToolbar.tsx': 2,
  'components/ui/dialog.tsx': 1,
};

// The class predicates below read one string literal at a time: a class split across
// literals (cn('fixed', 'inset-0')) is not seen.
describe('glow, decorative loops and glass (spec 5.1, 5.8)', () => {
  it('no shadow-glow, animate-gradient, animate-float or animate-mesh', () => {
    expect(hits(/shadow-glow|animate-gradient|animate-float|animate-mesh/g)).toEqual([]);
  });

  it('no inline infinite animation style', () => {
    expect(hits(/animation:[ ]*['"`][^'"`]*infinite/g)).toEqual([]);
  });

  it('no glass utility or glass wording', () => {
    expect(hits(/(?<![A-Za-z0-9_-])glass(?:-light|-heavy)?(?![A-Za-z0-9_-])/gi)).toEqual([]);
  });

  it('no noise utility in a class string', () => {
    const found = FILES.flatMap((file) =>
      stringLiterals(file.text)
        .filter((literal) => {
          const tokens = classTokens(literal.body);
          return tokens.length > 1 && tokens.includes('noise');
        })
        .map((literal) => `${file.rel}:${lineOf(file.text, literal.start)}`),
    );
    expect(found).toEqual([]);
  });

  it('ForumBackground is gone', () => {
    expect(hits(/ForumBackground|forum-background|forum-aurora/g)).toEqual([]);
  });

  // Ruling 15: a fixed full-screen layer is allowed only as a dialog scrim, which
  // stacks above the page (a positive numeric z-index); a fixed layer behind it is decoration.
  it('no fixed decorative backdrop', () => {
    const found = FILES.flatMap((file) =>
      stringLiterals(file.text)
        .filter((literal) => {
          const bases = classTokens(literal.body).map(baseOf);
          return (
            bases.includes('fixed') &&
            bases.includes('inset-0') &&
            bases.some((b) => /^z-(?:[1-9][0-9]*|\[[1-9][0-9]*\])$/.test(b)) === false
          );
        })
        .map((literal) => `${file.rel}:${lineOf(file.text, literal.start)}`),
    );
    expect(found).toEqual([]);
  });

  it('no blurred halo: no filter blur-* utility in a class string that is absolute or fixed', () => {
    const found = FILES.flatMap((file) =>
      stringLiterals(file.text)
        .filter((literal) => {
          const bases = classTokens(literal.body).map(baseOf);
          return (
            (bases.includes('absolute') || bases.includes('fixed')) &&
            bases.some((b) => /^blur(?:-(?:xs|sm|md|lg|xl|2xl|3xl)|-[[]|-[(]|$)/.test(b))
          );
        })
        .map((literal) => `${file.rel}:${lineOf(file.text, literal.start)}`),
    );
    expect(found).toEqual([]);
  });

  // Ruling 73: an absolute layer that only fades in on group hover (a hover wash) or sits
  // in a corner as a quarter circle (a corner orb) is decoration, not a control's fill.
  it('no decorative hover or corner layers', () => {
    const found = FILES.flatMap((file) =>
      stringLiterals(file.text)
        .filter((l) => {
          const t = classTokens(l.body);
          const b = t.map(baseOf);
          return (
            b.includes('absolute') &&
            ((b.includes('inset-0') &&
              t.includes('opacity-0') &&
              t.some((x) => /^group-hover(?:\/[A-Za-z0-9_-]+)?:opacity-(?!0$)/.test(x))) ||
              b.some((x) => /^rounded-(?:tl|tr|bl|br)-full$/.test(x)))
          );
        })
        .map((l) => `${file.rel}:${lineOf(file.text, l.start)}`),
    );
    expect(found).toEqual([]);
  });

  it('blur glass only on the overlay allow-list (ruling 20)', () => {
    const counts: Record<string, number> = {};
    for (const hit of hits(/(?<![A-Za-z0-9_-])backdrop-blur(?![A-Za-z0-9_])/g)) {
      const rel = hit.slice(0, hit.indexOf(':'));
      counts[rel] = (counts[rel] ?? 0) + 1;
    }
    // Ruling 26: the inline spelling is the same glass. .css is excluded because the
    // `overlay` utility in globals.css is where the allowed backdrop-filter lives.
    const CODE = FILES.filter((file) => file.rel.endsWith('.css') === false);
    for (const hit of hits(
      /(?<![A-Za-z0-9_])(?:WebkitBackdropFilter|backdropFilter|backdrop-filter)(?![A-Za-z0-9_])/g,
      CODE,
    )) {
      const rel = hit.slice(0, hit.indexOf(':'));
      counts[rel] = (counts[rel] ?? 0) + 1;
    }
    expect(counts).toEqual(BLUR_OVERLAYS);
  });
});

// Ruling 75: Card is `border-t border-border bg-transparent`, a ruled section. A call
// site that adds a four-sided border, a radius or a shadow, or hides its classes behind
// a constant or an inline style, restores the boxed card spec 5.1 removes.
describe('ruled sections (spec 5.1, 5.9)', () => {
  it('Card call sites stay ruled sections (spec 5.1, 5.9 step 1)', () => {
    const found = FILES.flatMap((file) =>
      [...file.text.matchAll(/<Card(?=[\s>])((?:=>|[^>])*)>/g)]
        .filter((m) => {
          // noUncheckedIndexedAccess types the capture as possibly undefined.
          const tag = m[1] ?? '';
          if (/style=\{/.test(tag) || /className=\{[A-Za-z_]\w*\}/.test(tag)) return true;
          const cls = /className=(?:"([^"]*)"|\{cn\(\s*'([^']*)')/.exec(tag);
          const b = classTokens(cls?.[1] ?? cls?.[2] ?? '').map(baseOf);
          return b.some(
            (x) =>
              x === 'border' ||
              x === 'border-2' ||
              (x.startsWith('rounded-') && x !== 'rounded-none') ||
              /^shadow/.test(x),
          );
        })
        .map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
    );
    expect(found).toEqual([]);
  });
});
