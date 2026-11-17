/**
 * AnnotationToolbar text and colour: every visible string and accessible name
 * is a message key (the global next-intl mock echoes keys), the count uses an
 * ICU plural message instead of string concatenation, each button's
 * accessible name is its visible label (WCAG 2.5.3 Label in Name) with the
 * longer title as its description, and the button and hint colours meet
 * WCAG 2.2 AA in both themes.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { chipContrast, type Oklch } from '@/test/wcag-contrast';
import { AnnotationToolbar } from './AnnotationToolbar';

describe('AnnotationToolbar localized text', () => {
  it('names its buttons and toolbar through message keys', () => {
    render(
      <AnnotationToolbar
        mode="placing-arrow-tail"
        onModeChange={vi.fn()}
        onClearAll={vi.fn()}
        annotationCount={2}
      />,
    );
    expect(screen.getByRole('toolbar', { name: 'toolbarLabel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'addLabel' })).toHaveAccessibleDescription(
      'addLabelTitle',
    );
    const arrow = screen.getByRole('button', { name: 'setStart' });
    expect(arrow).toHaveTextContent('setStart');
    expect(arrow).toHaveAccessibleDescription('addArrowTitle');
    const clear = screen.getByRole('button', { name: 'clearAll' });
    expect(clear).toBeEnabled();
    expect(clear).toHaveAccessibleDescription('clearAllTitle');
    expect(screen.getByText('hintArrowTail')).toBeInTheDocument();
    expect(screen.getByText('count:{"count":2}')).toBeInTheDocument();
    expect(screen.queryByText(/annotations?$/)).toBeNull();
  });

  it('names each button by the text it shows', () => {
    render(
      <AnnotationToolbar
        mode="idle"
        onModeChange={vi.fn()}
        onClearAll={vi.fn()}
        annotationCount={0}
      />,
    );
    for (const name of ['addLabel', 'addArrow', 'clearAll']) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveTextContent(name);
      expect(button).not.toHaveAttribute('aria-label');
    }
  });
});

// ---------------------------------------------------------------------------
// Colour contrast against the theme tokens in app/globals.css
// ---------------------------------------------------------------------------

const css = readFileSync(resolve(import.meta.dirname, '../../app/globals.css'), 'utf8');

/** `--color-*: oklch(L C H)` tokens of the first block after `opener`. */
function tokens(opener: string): Map<string, Oklch> {
  const start = css.indexOf(opener);
  const body = css.slice(start, css.indexOf('\n}', start));
  const out = new Map<string, Oklch>();
  const re = /--color-([\w-]+):\s*oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)\s*;/g;
  for (const m of body.matchAll(re)) {
    out.set(m[1] ?? '', [Number(m[2]), Number(m[3]), Number(m[4])]);
  }
  return out;
}

const light = tokens('@theme {');
const dark = new Map([...light, ...tokens("[data-theme='dark'] {")]);

function token(theme: Map<string, Oklch>, name: string): Oklch {
  const value = theme.get(name);
  if (!value) throw new Error(`missing --color-${name}`);
  return value;
}

const source = readFileSync(resolve(import.meta.dirname, 'AnnotationToolbar.tsx'), 'utf8');

describe('AnnotationToolbar colours meet WCAG 2.2 AA in both themes', () => {
  // [text token, fill token, fill alpha, minimum ratio]. The toolbar sits on the
  // page background or a card; text needs 4.5:1, the icon and border 3:1.
  const pairs: Array<[string, string, number, number]> = [
    // Clear All: foreground label, destructive icon on destructive/10 (hover /20)
    ['foreground', 'destructive', 0.1, 4.5],
    ['foreground', 'destructive', 0.2, 4.5],
    ['destructive', 'destructive', 0.1, 3],
    ['destructive', 'destructive', 0.2, 3],
    // Active tool button and placement hint pill: accent-plot-fg on accent-plot/10
    ['accent-plot-fg', 'accent-plot', 0.1, 4.5],
    // "Esc to cancel" inside the hint pill
    ['muted-foreground', 'accent-plot', 0.1, 4.5],
  ];
  for (const [name, theme] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    for (const surface of ['background', 'card']) {
      it.each(pairs)(`${name}: %s on %s/%d over ${surface} ≥ %d:1`, (text, fill, alpha, min) => {
        expect(
          chipContrast(token(theme, text), token(theme, fill), alpha, token(theme, surface)),
        ).toBeGreaterThanOrEqual(min);
      });
    }
  }

  it('uses the theme tokens, not dark-only palette colours', () => {
    expect(source).toContain('text-foreground border-destructive/60 bg-destructive/10');
    expect(source).toContain('text-accent-plot-fg border-accent-plot/70 bg-accent-plot/10');
    expect(source).not.toMatch(/\b(text|bg|border)-(red|cyan)-\d{3}/);
  });

  it('sits on an opaque background over the always-dark plot canvas', () => {
    const plot = readFileSync(resolve(import.meta.dirname, 'Plot2D.tsx'), 'utf8');
    expect(plot).toMatch(/rounded-xl\s+bg-background\s+border border-border/);
    expect(plot).not.toContain('bg-background/80 backdrop-blur-md');
  });
});
