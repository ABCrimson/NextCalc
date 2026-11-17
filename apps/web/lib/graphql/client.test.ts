import { gql } from '@apollo/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUTH_REQUIRED_OPERATIONS, makeClient, UNAUTHENTICATED_EVENT } from '@/lib/graphql/client';

const QUERY = gql`
  query Secret {
    secret
  }
`;

const CREATE_FORUM_POST = gql`
  mutation CreateForumPost($title: String!) {
    createForumPost(title: $title) {
      id
    }
  }
`;

function stubUnauthenticatedFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        data: null,
        errors: [{ message: 'no', extensions: { code: 'UNAUTHENTICATED' } }],
      }),
    ),
  );
}

describe('apollo client auth errors (web-lib-config-19)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('emits an event, without navigating, for requiresAuth operations', async () => {
    stubUnauthenticatedFetch();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = vi.fn();
    window.addEventListener(UNAUTHENTICATED_EVENT, handler);
    await makeClient().query({ query: QUERY, context: { requiresAuth: true } });
    window.removeEventListener(UNAUTHENTICATED_EVENT, handler);
    expect(handler).toHaveBeenCalledTimes(1);
    const event = handler.mock.calls[0]![0] as CustomEvent<{ operationName: string }>;
    expect(event.detail.operationName).toBe('Secret');
  });

  it('stays quiet for auth-optional operations', async () => {
    stubUnauthenticatedFetch();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = vi.fn();
    window.addEventListener(UNAUTHENTICATED_EVENT, handler);
    await makeClient().query({ query: QUERY });
    window.removeEventListener(UNAUTHENTICATED_EVENT, handler);
    expect(handler).not.toHaveBeenCalled();
  });

  it('marks auth-required operations by name, without explicit context', async () => {
    expect(AUTH_REQUIRED_OPERATIONS.has('CreateForumPost')).toBe(true);
    stubUnauthenticatedFetch();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = vi.fn();
    window.addEventListener(UNAUTHENTICATED_EVENT, handler);
    await makeClient().mutate({ mutation: CREATE_FORUM_POST, variables: { title: 't' } });
    window.removeEventListener(UNAUTHENTICATED_EVENT, handler);
    expect(handler).toHaveBeenCalledTimes(1);
    const event = handler.mock.calls[0]![0] as CustomEvent<{ operationName: string }>;
    expect(event.detail.operationName).toBe('CreateForumPost');
  });

  it('lets a caller opt an auth-required operation out with requiresAuth: false', async () => {
    stubUnauthenticatedFetch();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = vi.fn();
    window.addEventListener(UNAUTHENTICATED_EVENT, handler);
    await makeClient().mutate({
      mutation: CREATE_FORUM_POST,
      variables: { title: 't' },
      context: { requiresAuth: false },
    });
    window.removeEventListener(UNAUTHENTICATED_EVENT, handler);
    expect(handler).not.toHaveBeenCalled();
  });

  it('keeps logging every error after the first UNAUTHENTICATED one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          data: null,
          errors: [
            { message: 'no', extensions: { code: 'UNAUTHENTICATED' } },
            { message: 'bad', extensions: { code: 'BAD_USER_INPUT' } },
          ],
        }),
      ),
    );
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = vi.fn();
    window.addEventListener(UNAUTHENTICATED_EVENT, handler);
    await makeClient().query({ query: QUERY, context: { requiresAuth: true } });
    window.removeEventListener(UNAUTHENTICATED_EVENT, handler);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });
});
