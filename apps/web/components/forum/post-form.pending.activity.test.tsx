import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { describe, expect, it, vi } from 'vitest';

// The real useMutation and forum operations; the router, translations and motion are stubbed.
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);

import { PostForm } from './post-form';

const client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });

/** The form as /forum/new renders it, inside the Activity boundary a navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <ApolloProvider client={client}>
      <Activity mode={mode}>
        <PostForm />
      </Activity>
    </ApolloProvider>
  );
}

describe('PostForm under Activity: a publish that settles while the page is hidden (V2)', () => {
  it('enables Publish again on return, so the kept draft can be sent again', async () => {
    const pending = Promise.withResolvers<unknown>();
    // `never`: the stub stands in for the generic `mutate`, whose result type it cannot name.
    vi.spyOn(client, 'mutate').mockReturnValue(pending.promise as never);
    const { rerender } = render(<Route mode="visible" />);

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'A published post' } });
    fireEvent.change(screen.getByLabelText('Content'), { target: { value: 'Body of the post' } });
    // The tag list is never empty (TAGS), so the first tag button exists.
    fireEvent.click(screen.getAllByRole('button', { name: /^#/ })[0] as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: /Publish Post/ }));
    expect(screen.getByRole('button', { name: /Publish Post/ })).toBeDisabled();

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      pending.reject(new Error('Failed to fetch'));
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });

    expect(screen.getByLabelText('Title')).toHaveValue('A published post');
    expect(screen.getByRole('button', { name: /Publish Post/ })).toBeEnabled();
  });
});
