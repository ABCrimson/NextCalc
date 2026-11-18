import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(import.meta.dirname, 'globals.css'), 'utf8');

/** The body of the first `{ … }` block that follows `opener` in `source`, with nested braces balanced. */
function block(source: string, opener: string): string {
  const start = source.indexOf(opener);
  if (start < 0) throw new Error(`no ${opener}`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error(`unbalanced block after ${opener}`);
}

describe('destructive alert panels meet WCAG 2.2 AA', () => {
  // Forum and form error panels put their message in text-foreground and keep text-destructive off a destructive/10 panel; contrast.test.ts measures the tokens.
  it.each([
    '[locale]/forum/page.tsx',
    '[locale]/forum/user/[id]/user-profile-client.tsx',
    '[locale]/forum/[id]/post-detail-client.tsx',
    '[locale]/templates/page.tsx',
  ])('%s sets no destructive-coloured message text on a destructive/10 panel', (file) => {
    const source = readFileSync(resolve(import.meta.dirname, file), 'utf8');
    const panels = source.split('bg-destructive/10').slice(1);
    expect(panels.length).toBeGreaterThan(0);
    for (const panel of panels) {
      const message = /<p className="([^"]*)"/.exec(panel)?.[1] ?? '';
      expect(message.split(' ')).toContain('text-foreground');
      expect(message.split(' ')).not.toContain('text-destructive');
    }
  });

  it.each([
    '[locale]/auth/signin/page.tsx',
    '[locale]/graphs-full/page.tsx',
    '[locale]/problems/[id]/problem-solver-client.tsx',
    '[locale]/worksheet/client-wrapper.tsx',
  ])('%s keeps text-destructive off every destructive/10 panel', (file) => {
    const src = readFileSync(resolve(import.meta.dirname, file), 'utf8');
    const panels = [...src.matchAll(/className="([^"]*)"/g)]
      .map((m) => (m[1] ?? '').split(/\s+/))
      .filter((c) => c.includes('bg-destructive/10'));
    expect(panels.length).toBeGreaterThan(0);
    for (const c of panels) expect(c).not.toContain('text-destructive');
  });
});

describe('color-scheme follows the in-app theme', () => {
  const base = block(
    readFileSync(resolve(import.meta.dirname, '../styles/tokens.css'), 'utf8'),
    '@layer base {',
  );

  it('declares a light scheme on :root and a dark scheme on [data-theme=dark]', () => {
    expect(base).toMatch(/:root\s*\{[^}]*color-scheme:\s*light\s*;/);
    expect(base).toMatch(/\[data-theme='dark'\]\s*\{[^}]*color-scheme:\s*dark\s*;/);
  });
});

describe('prefers-reduced-motion', () => {
  it('collapses every CSS animation and transition to a single instant frame', () => {
    const base = block(css, '@layer base {');
    const media = base.slice(base.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(media).toMatch(
      /^@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*,\s*::before,\s*::after\s*\{/,
    );
    for (const decl of [
      /animation-duration:\s*0\.01ms\s*!important/,
      /animation-iteration-count:\s*1\s*!important/,
      /transition-duration:\s*0\.01ms\s*!important/,
      /scroll-behavior:\s*auto\s*!important/,
    ]) {
      expect(media).toMatch(decl);
    }
  });
});

describe('custom utilities are Tailwind v4 @utility rules', () => {
  /** Compile globals.css with the installed Tailwind and build the given class candidates. */
  async function build(candidates: string[]): Promise<string> {
    const compiler = await compile(css, {
      base: import.meta.dirname,
      loadStylesheet: async (id, base) => {
        if (id === 'tailwindcss') {
          const path = resolve(import.meta.dirname, '../node_modules/tailwindcss/index.css');
          return { path, base, content: readFileSync(path, 'utf8') };
        }
        // Every other stylesheet (KaTeX, styles/tokens.css) loads empty: these cases read selectors and the transition-smooth rule, not theme tokens.
        return { path: id, base, content: '' };
      },
    });
    return compiler.build(candidates);
  }

  it('takes responsive and state variants', async () => {
    const esc = String.fromCharCode(92);
    const out = await build(['md:overlay', 'hover:overlay', 'dark:overlay', 'md:scrollbar-none']);
    const md = out.slice(out.indexOf('@media (width >= 48rem)'));
    expect(md).toContain(`.md${esc}:overlay {`);
    expect(md).toContain('.md\\:scrollbar-none::-webkit-scrollbar {');
    expect(out).toContain(`.hover${esc}:overlay:hover {`);
    expect(out).toContain(`.dark${esc}:overlay:where([data-theme=dark], [data-theme=dark] *) {`);
  });

  it('transition-smooth names its properties and uses motion tokens, never `all`', async () => {
    const out = await build(['transition-smooth']);
    const rule = out.slice(out.indexOf('.transition-smooth'));
    expect(rule).toMatch(/transition-property:[^;]*background-color/);
    expect(rule).not.toMatch(/transition(-property)?:\s*all\b/);
    expect(rule).toMatch(/transition-timing-function:\s*var\(--ease-in-out\)/);
    expect(rule).toMatch(/transition-duration:\s*var\(--duration-smooth\)/);
    expect(out).toMatch(/--duration-smooth:\s*300ms/);
    expect(out).toMatch(/--ease-in-out:\s*cubic-bezier\(0\.4, 0, 0\.2, 1\)/);
  });
});
