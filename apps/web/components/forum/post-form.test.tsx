import { CombinedGraphQLErrors, gql, InMemoryCache, ServerError } from '@apollo/client';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface MutationOptions {
  update?: (cache: InMemoryCache, result: { data?: { createForumPost?: { id: string } } }) => void;
  onCompleted?: (data: { createForumPost: { id: string } }) => void;
  onError?: (error: Error) => void;
}

let lastOptions: MutationOptions = {};
const createPost = vi.fn();

vi.mock('@apollo/client/react', () => ({
  useMutation: (_doc: unknown, options: MutationOptions) => {
    lastOptions = options;
    return [createPost, { loading: false }];
  },
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => {
    throw new Error('post-form must use the locale-aware router from @/i18n/navigation');
  },
}));
const push = vi.fn();
const back = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push, back }) }));
vi.mock('motion/react', async () => (await import('@/app/[locale]/forum/motion-mock')).motionMock);
vi.mock('@/lib/graphql/forum-operations', () => ({ CREATE_FORUM_POST_MUTATION: {} }));

import { PostForm } from './post-form';

describe('PostForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastOptions = {};
  });

  it('evicts every cached forumPosts variant after a successful create', () => {
    const doc = gql`
      query ForumPosts($tags: [String!]) {
        forumPosts(tags: $tags) {
          nodes {
            id
          }
        }
      }
    `;
    const cache = new InMemoryCache({
      typePolicies: { Query: { fields: { forumPosts: { keyArgs: ['tags'] } } } },
    });
    const data = { forumPosts: { __typename: 'ForumPostConnection', nodes: [] } };
    cache.writeQuery({ query: doc, variables: {}, data });
    cache.writeQuery({ query: doc, variables: { tags: ['algebra'] }, data });
    expect(cache.readQuery({ query: doc, variables: {} })).not.toBeNull();

    render(<PostForm />);
    lastOptions.update?.(cache, { data: { createForumPost: { id: 'n1' } } });

    expect(cache.readQuery({ query: doc, variables: {} })).toBeNull();
    expect(cache.readQuery({ query: doc, variables: { tags: ['algebra'] } })).toBeNull();
  });

  it('shows a server validation message verbatim even when it contains "500"', () => {
    render(<PostForm />);
    const error = new CombinedGraphQLErrors({
      data: null,
      errors: [{ message: 'Content must be under 500 characters' }],
    });
    act(() => lastOptions.onError?.(error));
    expect(screen.getByText('Content must be under 500 characters')).toBeTruthy();
    expect(screen.queryByText('postFormDemoMode')).toBeNull();
  });

  it('shows the demo-mode message for a transport-level server error', () => {
    render(<PostForm />);
    const error = new ServerError('Response not successful: Received status code 500', {
      response: new Response('boom', { status: 500 }),
      bodyText: 'boom',
    });
    act(() => lastOptions.onError?.(error));
    expect(screen.getByText('postFormDemoMode')).toBeTruthy();
  });

  it('shows the demo-mode message when the network is unreachable', () => {
    render(<PostForm />);
    act(() => lastOptions.onError?.(new TypeError('Failed to fetch')));
    expect(screen.getByText('postFormDemoMode')).toBeTruthy();
  });

  it('redirects to the new post with the locale-aware router on success', () => {
    render(<PostForm />);
    act(() => lastOptions.onCompleted?.({ createForumPost: { id: 'n1' } }));
    expect(push).toHaveBeenCalledWith('/forum/n1');
  });

  it('does not submit an empty form', () => {
    render(<PostForm />);
    fireEvent.click(screen.getByRole('button', { name: /Publish Post/ }));
    expect(createPost).not.toHaveBeenCalled();
  });
});
