import { MathTopic } from '@nextcalc/math-engine/knowledge';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { setRequestLocale } = vi.hoisted(() => ({ setRequestLocale: vi.fn() }));

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale,
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/auth', () => ({ auth: async () => null }));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('./bookmark-explorer-client', () => ({ BookmarkExplorerClient: () => null }));

import TopicPage, { generateMetadata, generateStaticParams } from './page';

beforeEach(() => setRequestLocale.mockReset());

describe('learn/[topic] page', () => {
  it('pre-renders one route per MathTopic', () => {
    const slugs = generateStaticParams().map((p) => p.topic);
    expect(slugs).toHaveLength(Object.values(MathTopic).length);
    expect(slugs).toEqual(expect.arrayContaining(['discrete-math', 'set-theory', 'logic']));
  });

  it('resolves metadata for topics that previously 404ed', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ topic: 'set-theory' }) });
    expect(meta.title).toBe('Set Theory | Learning Hub | NextCalc Pro');
  });

  it('sets the request locale before rendering and renders a formerly missing topic', async () => {
    const ui = await TopicPage({ params: Promise.resolve({ locale: 'de', topic: 'logic' }) });
    expect(setRequestLocale).toHaveBeenCalledWith('de');
    expect(ui).toBeTruthy();
  });

  it('still 404s on an unknown slug', async () => {
    await expect(
      TopicPage({ params: Promise.resolve({ locale: 'en', topic: 'nonsense' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
