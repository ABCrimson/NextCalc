import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflinePages } from './offline-cached-pages';

const pages = [
  { name: 'Plot', href: '/en/plot' },
  { name: 'Matrix', href: '/en/matrix' },
];

describe('OfflinePages', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists only the pages present in Cache Storage', async () => {
    vi.stubGlobal('caches', {
      match: vi.fn(async (url: string) => (url === '/en/plot' ? new Response('x') : undefined)),
    });
    render(<OfflinePages pages={pages} label="Cached pages" emptyMessage="none" />);
    const link = await screen.findByRole('link', { name: 'Plot' });
    expect(link).toHaveAttribute('href', '/en/plot');
    expect(screen.queryByRole('link', { name: 'Matrix' })).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Cached pages' })).toBeInTheDocument();
  });

  it('shows the empty message when nothing is cached', async () => {
    vi.stubGlobal('caches', { match: vi.fn(async () => undefined) });
    render(<OfflinePages pages={pages} label="Cached pages" emptyMessage="none cached" />);
    await waitFor(() => expect(screen.getByText('none cached')).toBeInTheDocument());
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows the empty message when Cache Storage is unavailable', async () => {
    vi.stubGlobal('caches', undefined);
    render(<OfflinePages pages={pages} label="Cached pages" emptyMessage="none cached" />);
    await waitFor(() => expect(screen.getByText('none cached')).toBeInTheDocument());
  });
});
