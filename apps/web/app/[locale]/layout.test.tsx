/**
 * The root layout (app/[locale]/layout.tsx; spec 6.4 merged app/layout.test.ts into this file): the viewport,
 * the nonce'd <head> scripts, the theme and font classes on <html>, the site metadata merged with the locale's
 * openGraph, and the 404 for an unknown locale.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { routing } from '@/i18n/routing';
import { THEME_COLOR } from '@/lib/theme-constants';
import { APP_URL, OG_LOCALES, TITLE_TEMPLATE } from './seo';

const cookieValue = vi.hoisted(() => ({ theme: undefined as string | undefined }));
const cspValue = vi.hoisted(() => ({ csp: "script-src 'self' 'nonce-abc'" }));
// The nonce prop the ApolloWrapper mock last rendered with.
const seen = vi.hoisted(() => ({ nonce: undefined as unknown }));

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'content-security-policy': cspValue.csp }),
  cookies: async () => ({
    get: (name: string) =>
      name === 'theme' && cookieValue.theme ? { value: cookieValue.theme } : undefined,
  }),
}));
vi.mock('@vercel/analytics/next', () => ({ Analytics: () => null }));
vi.mock('@vercel/speed-insights/next', () => ({ SpeedInsights: () => null }));
vi.mock('next/navigation', () => ({ notFound: vi.fn() }));
// A real membership check and a provider that renders its children, so a rendering case
// tells a known locale (the whole document) from an unknown one (notFound()).
vi.mock('next-intl', () => ({
  hasLocale: (locales: readonly string[], value: unknown) =>
    typeof value === 'string' && locales.includes(value),
  NextIntlClientProvider: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('@/components/layout/navigation', () => ({ Navigation: () => null }));
// MotionProvider renders its children, so the ApolloWrapper mock inside it renders and records its nonce.
vi.mock('@/components/providers/apollo-provider', () => ({
  ApolloWrapper: ({ children, nonce }: { children: ReactNode; nonce?: string | undefined }) => {
    seen.nonce = nonce;
    return children;
  },
}));
vi.mock('@/components/providers/motion-provider', () => ({
  MotionProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/components/providers/session-provider', () => ({ AuthSessionProvider: () => null }));

import { fontVariableClasses } from '@/styles/fonts';
import RootLayout, { generateMetadata, generateViewport } from './layout';

const localeValue = { locale: 'en' };

/** The root layout for `localeValue.locale`, rendered to static markup. */
async function renderRootLayout(): Promise<string> {
  return renderToStaticMarkup(
    await RootLayout({ children: null, params: Promise.resolve({ locale: localeValue.locale }) }),
  );
}

describe('[locale]/layout generateMetadata', () => {
  it('sets og:locale without alternates, which child pages would inherit', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'de' }) });
    expect(meta).not.toHaveProperty('alternates');
    expect(meta.openGraph).toMatchObject({ locale: 'de_DE' });
  });

  it('returns the site metadata with the locale openGraph whole', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'fr' }) });
    expect(meta.title).toEqual({
      template: TITLE_TEMPLATE,
      default: 'NextCalc Pro - Modern Scientific Calculator',
    });
    expect(new URL(String(meta.metadataBase)).origin).toBe(new URL(APP_URL).origin);
    // Segment metadata merges shallowly, so the locale's openGraph is the one served.
    expect(meta.openGraph).toEqual({
      locale: OG_LOCALES.fr,
      alternateLocale: routing.locales.filter((l) => l !== 'fr').map((l) => OG_LOCALES[l]),
      siteName: 'NextCalc Pro',
      url: `${APP_URL}/fr`,
    });
  });
});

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
  beforeEach(() => {
    cookieValue.theme = undefined;
    localeValue.locale = 'en';
  });

  it('stamps the CSP nonce on both inline scripts', async () => {
    const html = await renderRootLayout();
    expect(html.match(/<script nonce="abc"/g)).toHaveLength(2);
  });
});

describe('root layout theme', () => {
  beforeEach(() => {
    cookieValue.theme = undefined;
    localeValue.locale = 'en';
  });

  it.each(['light', 'dark'] as const)(
    'paints the %s cookie on <html> with its color-scheme',
    async (t) => {
      cookieValue.theme = t;
      const html = await renderRootLayout();
      expect(html).toMatch(new RegExp(`<html[^>]*data-theme="${t}"`));
      expect(html).toMatch(new RegExp(`<html[^>]*style="color-scheme:${t}"`));
    },
  );

  it('leaves a system preference to the inline script', async () => {
    cookieValue.theme = 'system';
    const html = await renderRootLayout();
    expect(html).not.toMatch(/<html[^>]*data-theme=/);
    // The init script reads the cookie and nothing else; localStorage is not a theme source.
    expect(html).not.toContain('localStorage');
  });
});

describe('root layout metadata', () => {
  it('takes metadataBase from the single APP_URL', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(meta.metadataBase).toBeInstanceOf(URL);
    expect(new URL(String(meta.metadataBase)).origin).toBe(new URL(APP_URL).origin);
  });

  it('leaves the manifest link to app/manifest.ts', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(meta.manifest).toBeUndefined();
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
      const html = await renderRootLayout();
      expect(html).toMatch(new RegExp(`<html[^>]*class="${fontVariableClasses(locale)}"`));
      expect(html).toContain('<body class="antialiased">');
    },
  );
});

describe('root layout locale', () => {
  beforeEach(() => {
    cookieValue.theme = undefined;
  });

  it('rejects an unknown locale with notFound() and renders a known one', async () => {
    vi.mocked(notFound).mockImplementationOnce(() => {
      throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
    });
    await expect(
      RootLayout({ children: null, params: Promise.resolve({ locale: 'xx' }) }),
    ).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    const html = renderToStaticMarkup(
      await RootLayout({ children: null, params: Promise.resolve({ locale: 'de' }) }),
    );
    expect(html).toMatch(/<html[^>]*lang="de"/);
  });
});

describe('root layout ApolloWrapper', () => {
  beforeEach(() => {
    cookieValue.theme = undefined;
    localeValue.locale = 'en';
    seen.nonce = undefined;
  });

  it("passes the request's CSP nonce to ApolloWrapper", async () => {
    await renderRootLayout();
    expect(seen.nonce).toBe('abc');
  });
});
