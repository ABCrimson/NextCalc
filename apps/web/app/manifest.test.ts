import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEME_COLOR } from '@/lib/theme-constants';
import manifest, { BRAND_SURFACE } from './manifest';

const publicDir = resolve(__dirname, '..', 'public');
const onDisk = (src: string) => existsSync(resolve(publicDir, `.${src}`));

describe('web app manifest', () => {
  const m = manifest();

  it('does not lock the installed app to one orientation', () => {
    expect(m.orientation).toBe('any');
  });

  it('declares no screenshots, since no screenshot assets ship', () => {
    expect(m.screenshots).toBeUndefined();
  });

  it('references only icons that exist in public/', () => {
    const srcs = [...(m.icons ?? []), ...(m.shortcuts ?? []).flatMap((s) => s.icons ?? [])].map(
      (i) => i.src,
    );
    expect(srcs.length).toBeGreaterThan(0);
    for (const src of srcs) expect(onDisk(src), src).toBe(true);
  });

  it('uses one brand surface for theme and splash colours', () => {
    expect(m.theme_color).toBe(THEME_COLOR.dark);
    expect(BRAND_SURFACE).toBe(THEME_COLOR.dark);
    expect(m.background_color).toBe(m.theme_color);
  });

  it('has a stable id, a launch handler and a display fallback chain', () => {
    expect(m.id).toBe('/');
    expect(m.display_override).toEqual(['standalone', 'minimal-ui']);
    expect(m.launch_handler?.client_mode).toBe('navigate-existing');
  });

  it('declares the five shortcuts in order', () => {
    expect(m.shortcuts).toHaveLength(5);
    expect((m.shortcuts ?? []).map((s) => s.url)).toEqual([
      '/',
      '/plot',
      '/matrix',
      '/solver',
      '/units',
    ]);
  });

  it('keeps shortcut urls rooted inside the scope', () => {
    for (const s of m.shortcuts ?? []) expect(s.url.startsWith(m.scope ?? '/')).toBe(true);
  });
});
