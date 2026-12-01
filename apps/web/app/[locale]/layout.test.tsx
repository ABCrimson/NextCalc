import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { seen, passThrough } = vi.hoisted(() => ({
  seen: { nonce: undefined as unknown },
  passThrough: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'content-security-policy': "script-src 'self' 'nonce-abc'" }),
}));
vi.mock('next/navigation', () => ({ notFound: vi.fn() }));
vi.mock('next-intl', () => ({ hasLocale: () => true, NextIntlClientProvider: passThrough }));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: vi.fn(),
}));
vi.mock('@/components/layout/navigation', () => ({ Navigation: () => null }));
vi.mock('@/components/providers/apollo-provider', () => ({
  ApolloWrapper: ({ children, nonce }: { children: ReactNode; nonce?: string | undefined }) => {
    seen.nonce = nonce;
    return children;
  },
}));
vi.mock('@/components/providers/motion-provider', () => ({ MotionProvider: passThrough }));
vi.mock('@/components/providers/session-provider', () => ({ AuthSessionProvider: passThrough }));

import LocaleLayout, { generateMetadata } from './layout';

describe('[locale]/layout generateMetadata', () => {
  it('sets og:locale without alternates, which child pages would inherit', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'de' }) });
    expect(meta).not.toHaveProperty('alternates');
    expect(meta.openGraph).toMatchObject({ locale: 'de_DE' });
  });
});

describe('[locale]/layout', () => {
  it("passes the request's CSP nonce to ApolloWrapper", async () => {
    renderToStaticMarkup(
      await LocaleLayout({ children: null, params: Promise.resolve({ locale: 'en' }) }),
    );
    expect(seen.nonce).toBe('abc');
  });
});
