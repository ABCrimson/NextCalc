import { beforeEach, describe, expect, it, vi } from 'vitest';

const { permanentRedirect } = vi.hoisted(() => ({
  permanentRedirect: vi.fn((): never => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

vi.mock('next/navigation', () => ({ permanentRedirect }));

import CryptoPage from './page';

beforeEach(() => {
  permanentRedirect.mockClear();
});

describe('/algorithms/crypto', () => {
  it('permanently redirects to the locale-prefixed zero-knowledge page', async () => {
    await expect(CryptoPage({ params: Promise.resolve({ locale: 'de' }) })).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(permanentRedirect).toHaveBeenCalledWith('/de/algorithms/zero-knowledge');
  });
});
