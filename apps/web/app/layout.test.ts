import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_COLOR } from '@/lib/theme-constants';
import { APP_URL } from './[locale]/seo';

const cookieValue = vi.hoisted(() => ({ theme: undefined as string | undefined }));
const cspValue = vi.hoisted(() => ({ csp: "script-src 'self' 'nonce-abc'" }));
const localeValue = vi.hoisted(() => ({ locale: 'en' }));

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'content-security-policy': cspValue.csp }),
  cookies: async () => ({
    get: (name: string) =>
      name === 'theme' && cookieValue.theme ? { value: cookieValue.theme } : undefined,
  }),
}));
vi.mock('next-intl/server', () => ({ getLocale: async () => localeValue.locale }));
vi.mock('@vercel/analytics/next', () => ({ Analytics: () => null }));
vi.mock('@vercel/speed-insights/next', () => ({ SpeedInsights: () => null }));

import { fontVariableClasses } from '@/styles/fonts';
import RootLayout, { generateViewport, metadata } from './layout';

describe('generateViewport', () => {
  beforeEach(() => {
    cookieValue.theme = undefined;
  });

  it.each(['light', 'dark'] as const)(
    'uses the %s theme colour from the theme cookie',
    async (t) => {
      cookieValue.theme = t;
      expect((await generateViewport()).themeColor).toBe(THEME_COLOR[t]);
    },
  );

  it('falls back to the OS-scheme pair without a valid cookie', async () => {
    cookieValue.theme = 'sepia';
    expect((await generateViewport()).themeColor).toEqual([
      { media: '(prefers-color-scheme: light)', color: THEME_COLOR.light },
      { media: '(prefers-color-scheme: dark)', color: THEME_COLOR.dark },
    ]);
  });
});

describe('root layout head', () => {
  const source = readFileSync(join(__dirname, 'layout.tsx'), 'utf8');

  it('leaves apple-touch-icon and apple web app tags to the metadata API', () => {
    expect(source).not.toMatch(/<link rel="apple-touch-icon"/);
    expect(source).not.toMatch(/<meta name="(apple-)?mobile-web-app/);
    expect(source).not.toMatch(/<meta name="apple-mobile-web-app/);
    expect(source).toMatch(/appleWebApp:\s*\{/);
  });
});

describe('root layout inline scripts', () => {
  it('stamps the CSP nonce on both inline scripts', async () => {
    const html = renderToStaticMarkup(await RootLayout({ children: null }));
    expect(html.match(/<script nonce="abc"/g)).toHaveLength(2);
  });
});

describe('root layout theme', () => {
  beforeEach(() => {
    cookieValue.theme = undefined;
  });

  it.each(['light', 'dark'] as const)(
    'paints the %s cookie on <html> with its color-scheme',
    async (t) => {
      cookieValue.theme = t;
      const html = renderToStaticMarkup(await RootLayout({ children: null }));
      expect(html).toMatch(new RegExp(`<html[^>]*data-theme="${t}"`));
      expect(html).toMatch(new RegExp(`<html[^>]*style="color-scheme:${t}"`));
    },
  );

  it('leaves a system preference to the inline script', async () => {
    cookieValue.theme = 'system';
    const html = renderToStaticMarkup(await RootLayout({ children: null }));
    expect(html).not.toMatch(/<html[^>]*data-theme=/);
    // The init script reads the cookie and nothing else; localStorage is not a theme source.
    expect(html).not.toContain('localStorage');
  });
});

describe('root layout metadata', () => {
  it('takes metadataBase from the single APP_URL', () => {
    expect(metadata.metadataBase).toBeInstanceOf(URL);
    expect(new URL(String(metadata.metadataBase)).origin).toBe(new URL(APP_URL).origin);
  });

  it('leaves the manifest link to app/manifest.ts', () => {
    expect(metadata.manifest).toBeUndefined();
    expect(readFileSync(join(__dirname, 'layout.tsx'), 'utf8')).not.toContain('/manifest.json');
  });
});

describe('root layout fonts (spec 5.3)', () => {
  beforeEach(() => {
    cookieValue.theme = undefined;
    localeValue.locale = 'en';
  });

  it.each(['en', 'ja', 'zh', 'de'])(
    'puts every next/font variable class on <html> and none on <body> (%s)',
    async (locale) => {
      localeValue.locale = locale;
      const html = renderToStaticMarkup(await RootLayout({ children: null }));
      expect(html).toMatch(new RegExp(`<html[^>]*class="${fontVariableClasses(locale)}"`));
      expect(html).toContain('<body class="antialiased">');
    },
  );
});
