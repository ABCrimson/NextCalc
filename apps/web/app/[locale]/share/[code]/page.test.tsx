import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
);

vi.mock('@/lib/graphql/rsc-client', () => ({ query }));
vi.mock('next/navigation', () => ({ notFound }));
vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ locale, namespace }: { locale: string; namespace: string }) =>
    (key: string, values?: Record<string, string>) =>
      `${locale}:${namespace}.${key}${values ? JSON.stringify(values) : ''}`,
}));
vi.mock('./shared-calculation-view', () => ({ SharedCalculationView: () => null }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  // React's per-request cache() only dedupes inside a server render; emulate it with a map.
  return {
    ...actual,
    cache: <A extends unknown[], R>(fn: (...args: A) => R) => {
      const memo = new Map<string, R>();
      return (...args: A) => {
        const key = JSON.stringify(args);
        if (!memo.has(key)) memo.set(key, fn(...args));
        return memo.get(key) as R;
      };
    },
  };
});

import SharedCalculationPage, { generateMetadata } from './page';

const shared = {
  id: '1',
  shortCode: 'abc',
  latex: 'x',
  expression: '1+1',
  title: null,
  description: null,
  result: '2',
  createdAt: '2026-01-01',
  expiresAt: null,
  user: null,
};

const props = { params: Promise.resolve({ code: 'abc', locale: 'en' }) };

describe('shared calculation page', () => {
  beforeEach(() => {
    query.mockReset();
    notFound.mockClear();
  });

  it('fetches once for metadata and page render', async () => {
    query.mockResolvedValue({ data: { sharedCalculation: shared } });
    await generateMetadata(props);
    await SharedCalculationPage(props);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('returns bare translated titles for the templated <title>', async () => {
    query.mockResolvedValue({ data: { sharedCalculation: { ...shared, title: 'My calc' } } });
    const found = await generateMetadata({
      params: Promise.resolve({ code: 'titled', locale: 'de' }),
    });
    expect(found.title).toBe('My calc');
    expect(found.openGraph?.title).toBe('My calc | NextCalc Pro');

    query.mockResolvedValue({ data: { sharedCalculation: null } });
    const missing = await generateMetadata({
      params: Promise.resolve({ code: 'gone', locale: 'de' }),
    });
    expect(missing.title).toBe('de:share.notFoundTitle');
    expect(missing.description).toBe('de:share.notFoundDescription');
  });

  it('renders not-found only for a missing calculation', async () => {
    query.mockResolvedValue({ data: { sharedCalculation: null } });
    await expect(
      SharedCalculationPage({ params: Promise.resolve({ code: 'gone', locale: 'en' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });

  it('propagates backend failures instead of reporting a 404', async () => {
    query.mockRejectedValue(new Error('upstream down'));
    await expect(
      SharedCalculationPage({ params: Promise.resolve({ code: 'err', locale: 'en' }) }),
    ).rejects.toThrow('upstream down');
    expect(notFound).not.toHaveBeenCalled();
  });
});
