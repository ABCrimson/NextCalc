import { MathTopic } from '@nextcalc/math-engine/knowledge';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { setRequestLocale, getTranslations } = vi.hoisted(() => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock('next-intl/server', () => ({ getTranslations, setRequestLocale }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/auth', () => ({ auth: async () => null }));
vi.mock('@nextcalc/database', () => ({ prisma: {} }));
vi.mock('./bookmark-explorer-client', () => ({ BookmarkExplorerClient: () => null }));

import TopicPage, { generateMetadata, generateStaticParams } from './page';

beforeEach(() => setRequestLocale.mockReset());

describe('learn/[topic] page', () => {
  it('pre-renders one route per MathTopic', () => {
    const slugs = generateStaticParams().map((p) => p.topic);
    expect(slugs).toHaveLength(Object.values(MathTopic).length);
    expect(slugs).toEqual(expect.arrayContaining(['discrete-math', 'set-theory', 'logic']));
  });

  it('resolves metadata for topics that previously 404ed, with a bare translated title', async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ locale: 'de', topic: 'set-theory' }),
    });
    // The root layout's '%s | NextCalc Pro' template adds the brand; the page must not.
    expect(meta.title).toBe('Set Theory · title');
    expect(String(meta.title)).not.toContain('NextCalc Pro');
    expect(getTranslations).toHaveBeenCalledWith({ locale: 'de', namespace: 'learn' });
  });

  it('uses a bare translated title for an unknown topic', async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ locale: 'en', topic: 'nonsense' }),
    });
    expect(meta.title).toBe('topicNotFound');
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
