import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AlgorithmsLoading from './algorithms/loading';
import ForumLoading from './forum/loading';
import RootLoading from './loading';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => `t:${key}`,
}));

describe('route loading states', () => {
  it('root loading exposes a status region with a text alternative', async () => {
    render(await RootLoading());
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('t:loadingApp');
    expect(status).toHaveTextContent('t:initializing');
  });

  it.each([
    ['algorithms', AlgorithmsLoading],
    ['forum', ForumLoading],
  ])('%s loading exposes a status region with screen-reader text', async (_name, Component) => {
    render(await Component());
    expect(screen.getByRole('status')).toHaveTextContent('t:loading');
  });
});
