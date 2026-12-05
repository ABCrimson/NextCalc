import { MathTopic } from '@nextcalc/math-engine/knowledge';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getTranslations, auth, io, cacheLife, order } = vi.hoisted(() => {
  const order: string[] = [];
  return {
    getTranslations: vi.fn(async () => (key: string) => key),
    auth: vi.fn(async () => {
      order.push('auth');
      return null;
    }),
    io: vi.fn(async () => {
      order.push(await Promise.resolve('io')); // one microtask late: a dropped await shows
    }),
    cacheLife: vi.fn(),
    order,
  };
});

vi.mock('next-intl/server', () => ({ getTranslations }));
// cacheLife throws outside a 'use cache' scope of a Next render, so the test records the call (ruling 177).
vi.mock('next/cache', () => ({ io, cacheLife }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/auth', () => ({ auth }));
vi.mock('@nextcalc/database', () => ({ prisma: {} }));
vi.mock('./bookmark-explorer-client', () => ({ BookmarkExplorerClient: () => null }));
// Records the read inside the page's 'use cache' call, so the order case can place io() below it.
vi.mock('@nextcalc/math-engine/knowledge', async (importOriginal) => {
  const real = await importOriginal<typeof import('@nextcalc/math-engine/knowledge')>();
  return {
    ...real,
    getDefinitionsByTopic: (...args: Parameters<typeof real.getDefinitionsByTopic>) => {
      order.push('content');
      return real.getDefinitionsByTopic(...args);
    },
  };
});

import TopicPage, { generateMetadata, generateStaticParams } from './page';

beforeEach(() => {
  order.length = 0;
});

describe('learn/[topic] page', () => {
  it('lists one topic param per MathTopic', () => {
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

  it('renders a formerly missing topic', async () => {
    const ui = await TopicPage({ params: Promise.resolve({ locale: 'de', topic: 'logic' }) });
    expect(ui).toBeTruthy();
  });

  it('still 404s on an unknown slug', async () => {
    await expect(
      TopicPage({ params: Promise.resolve({ locale: 'en', topic: 'nonsense' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('404s an unknown locale segment', async () => {
    await expect(
      TopicPage({ params: Promise.resolve({ locale: 'xx', topic: 'logic' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('awaits io() below the cached content and before the session read', async () => {
    await TopicPage({ params: Promise.resolve({ locale: 'de', topic: 'logic' }) });
    expect(order.slice(0, 3)).toEqual(['content', 'io', 'auth']);
  });

  it('gives the topic scope the longest lifetime', async () => {
    await TopicPage({ params: Promise.resolve({ locale: 'en', topic: 'logic' }) });
    expect(cacheLife).toHaveBeenCalledWith('max');
  });
});
