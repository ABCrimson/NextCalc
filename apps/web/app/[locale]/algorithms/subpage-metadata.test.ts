import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async (opts: { locale: string; namespace: string }) => {
    return (key: string) => `${opts.namespace}.${key}`;
  }),
}));

import { generateMetadata as astar } from './astar/page';
import { generateMetadata as dijkstra } from './dijkstra/page';
import { generateMetadata as graphTraversal } from './graph-traversal/page';
import { generateMetadata as metaLearning } from './meta-learning/page';
import { generateMetadata as mst } from './mst/page';
import { generateMetadata as pagerank } from './pagerank/page';
import { generateMetadata as quantum } from './quantum/page';
import { generateMetadata as transformers } from './transformers/page';

const PAGES = {
  astar,
  dijkstra,
  'graph-traversal': graphTraversal,
  mst,
  pagerank,
  quantum,
  transformers,
  'meta-learning': metaLearning,
};

async function titleOf(generate: (typeof PAGES)[keyof typeof PAGES]) {
  const metadata = await generate({ params: Promise.resolve({ locale: 'en' }) });
  return { title: metadata.title, description: metadata.description };
}

describe('algorithm sub-page metadata', () => {
  it.each(Object.entries(PAGES))('%s exports a bare title and a description', async (_id, gen) => {
    const { title, description } = await titleOf(gen);
    expect(typeof title).toBe('string');
    expect(title).not.toBe('');
    // The algorithms layout template appends " | Algorithms | NextCalc Pro".
    expect(title).not.toContain('NextCalc Pro');
    expect(typeof description).toBe('string');
    expect(description).not.toBe('');
  });

  it('gives each of the eight pages a distinct title', async () => {
    const titles = await Promise.all(
      Object.values(PAGES).map(async (g) => (await titleOf(g)).title),
    );
    expect(new Set(titles).size).toBe(8);
  });

  it('translates in the requested locale', async () => {
    const { getTranslations } = await import('next-intl/server');
    await astar({ params: Promise.resolve({ locale: 'de' }) });
    expect(getTranslations).toHaveBeenLastCalledWith({
      locale: 'de',
      namespace: 'algorithms.astar',
    });
  });
});
