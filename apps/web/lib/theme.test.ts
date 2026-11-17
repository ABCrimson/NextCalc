import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oklchToHex, THEME_BACKGROUND, THEME_COLOR, themeColorSyncScript } from './theme';

const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8');

/** `--color-background` of the first block that follows `anchor`. */
function backgroundAfter(anchor: string): [number, number, number] {
  const from = css.indexOf(anchor);
  const m = /--color-background:\s*oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/.exec(
    css.slice(from),
  );
  if (!m) throw new Error(`no --color-background after ${anchor}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

describe('oklchToHex', () => {
  it('maps the gamut corners and sRGB red to their published values', () => {
    expect(oklchToHex({ l: 1, c: 0, h: 0 })).toBe('#ffffff');
    expect(oklchToHex({ l: 0, c: 0, h: 0 })).toBe('#000000');
    // CSS Color 4 reference: red = oklch(0.627955 0.257683 29.2339)
    expect(oklchToHex({ l: 0.627955, c: 0.257683, h: 29.2339 })).toBe('#ff0000');
  });

  it('clips out-of-gamut colours instead of producing invalid hex', () => {
    expect(oklchToHex({ l: 0.55, c: 0.27, h: 264 })).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('theme-color', () => {
  it('uses the --color-background tokens of globals.css', () => {
    const light = backgroundAfter('@theme {');
    const dark = backgroundAfter("[data-theme='dark'] {");
    expect([THEME_BACKGROUND.light.l, THEME_BACKGROUND.light.c, THEME_BACKGROUND.light.h]).toEqual(
      light,
    );
    expect([THEME_BACKGROUND.dark.l, THEME_BACKGROUND.dark.c, THEME_BACKGROUND.dark.h]).toEqual(
      dark,
    );
  });

  it('derives both hex values from those tokens', () => {
    expect(THEME_COLOR.light).toBe(oklchToHex(THEME_BACKGROUND.light));
    expect(THEME_COLOR.dark).toBe(oklchToHex(THEME_BACKGROUND.dark));
    expect(THEME_COLOR.light).not.toBe(THEME_COLOR.dark);
  });

  it('syncs the meta tags to data-theme at load and on every change', () => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#000" media="(prefers-color-scheme: light)">';
    document.documentElement.setAttribute('data-theme', 'dark');
    new Function(themeColorSyncScript())();
    const meta = document.querySelector('meta[name="theme-color"]');
    expect(meta?.getAttribute('content')).toBe(THEME_COLOR.dark);
    expect(meta?.hasAttribute('media')).toBe(false);

    document.documentElement.setAttribute('data-theme', 'light');
    return new Promise<void>((resolve) =>
      queueMicrotask(() => {
        expect(meta?.getAttribute('content')).toBe(THEME_COLOR.light);
        resolve();
      }),
    );
  });
});
