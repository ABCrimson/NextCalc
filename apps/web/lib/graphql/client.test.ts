import { gql } from '@apollo/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeClient, UNAUTHENTICATED_EVENT } from '@/lib/graphql/client';

const QUERY = gql`
  query Secret {
    secret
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
