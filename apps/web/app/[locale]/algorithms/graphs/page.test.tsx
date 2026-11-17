import { beforeEach, describe, expect, it, vi } from 'vitest';

const { permanentRedirect } = vi.hoisted(() => ({
  permanentRedirect: vi.fn((): never => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

vi.mock('next/navigation', () => ({ permanentRedirect }));

import GraphsPage from './page';

beforeEach(() => {
  permanentRedirect.mockClear();
});

describe('/algorithms/graphs', () => {
  it('permanently redirects to the locale-prefixed pagerank page', async () => {
    await expect(GraphsPage({ params: Promise.resolve({ locale: 'fr' }) })).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(permanentRedirect).toHaveBeenCalledWith('/fr/algorithms/pagerank');
  });
});
