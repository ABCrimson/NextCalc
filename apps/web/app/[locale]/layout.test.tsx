import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ notFound: vi.fn() }));
vi.mock('next-intl', () => ({ hasLocale: vi.fn(), NextIntlClientProvider: () => null }));
vi.mock('next-intl/server', () => ({ getTranslations: vi.fn(), setRequestLocale: vi.fn() }));
vi.mock('@/components/layout/navigation', () => ({ Navigation: () => null }));
vi.mock('@/components/providers/apollo-provider', () => ({ ApolloWrapper: () => null }));
vi.mock('@/components/providers/motion-provider', () => ({ MotionProvider: () => null }));
vi.mock('@/components/providers/session-provider', () => ({ AuthSessionProvider: () => null }));

import { generateMetadata } from './layout';

describe('[locale]/layout generateMetadata', () => {
  it('sets og:locale without alternates, which child pages would inherit', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'de' }) });
    expect(meta).not.toHaveProperty('alternates');
    expect(meta.openGraph).toMatchObject({ locale: 'de_DE' });
  });
});
