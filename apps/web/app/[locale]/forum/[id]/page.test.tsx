import { notFound } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));

vi.mock('@nextcalc/database', () => ({ prisma: { forumPost: { findUnique } } }));
// React's request-scoped cache() only memoizes inside a server render; model it
// with a per-id memo so the test can assert that both callers share one read.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <A extends string, R>(fn: (a: A) => R) => {
    const memo = new Map<A, R>();
    return (a: A) => {
      if (!memo.has(a)) memo.set(a, fn(a));
      return memo.get(a) as R;
    };
  },
}));
vi.mock('./post-detail-client', () => ({ PostDetailClient: () => null }));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));

import PostDetailPage, { generateMetadata } from './page';

const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.mocked(notFound).mockClear();
  findUnique.mockReset();
});

describe('forum post page', () => {
  it('calls notFound() when the post does not exist', async () => {
    findUnique.mockResolvedValue(null);
    await PostDetailPage(params('missing'));
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('calls notFound() when the post is soft-deleted', async () => {
    findUnique.mockResolvedValue({ title: 't', content: 'c', deletedAt: new Date() });
    await PostDetailPage(params('gone'));
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('renders a live post without notFound()', async () => {
    findUnique.mockResolvedValue({ title: 't', content: 'c', deletedAt: null });
    await PostDetailPage(params('ok'));
    expect(notFound).not.toHaveBeenCalled();
  });

  it('shares one database read between metadata and page for the same request', async () => {
    findUnique.mockResolvedValue({ title: 'Hello', content: 'World', deletedAt: null });
    const meta = await generateMetadata(params('shared'));
    expect(meta.title).toBe('Hello');
    await PostDetailPage(params('shared'));
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it('degrades metadata when the database read fails', async () => {
    findUnique.mockRejectedValue(new Error('db down'));
    const meta = await generateMetadata(params('x'));
    expect(meta.title).toBe('postTitle');
  });
});
