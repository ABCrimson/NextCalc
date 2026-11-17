import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_COLOR } from '@/lib/theme';

const cookieValue = vi.hoisted(() => ({ theme: undefined as string | undefined }));
const cspValue = vi.hoisted(() => ({ csp: "script-src 'self' 'nonce-abc'" }));

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'content-security-policy': cspValue.csp }),
  cookies: async () => ({
    get: (name: string) =>
      name === 'theme' && cookieValue.theme ? { value: cookieValue.theme } : undefined,
  }),
}));
vi.mock('next/font/google', () => ({
  Inter: () => ({ variable: 'inter' }),
  JetBrains_Mono: () => ({ variable: 'mono' }),
}));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'en' }));
vi.mock('@vercel/analytics/next', () => ({ Analytics: () => null }));
vi.mock('@vercel/speed-insights/next', () => ({ SpeedInsights: () => null }));

import RootLayout, { generateViewport } from './layout';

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
