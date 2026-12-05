import { ApolloClient, ApolloLink, gql, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { usePendingMutation } from './use-pending-mutation';

const MUTATION = gql`
  mutation Ping {
    ping
  }
`;

/** A client whose `mutate` hands back promises the test settles by hand, one per call. */
function setup() {
  const client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });
  const calls: PromiseWithResolvers<unknown>[] = [];
  vi.spyOn(client, 'mutate').mockImplementation(() => {
    const call = Promise.withResolvers<unknown>();
    calls.push(call);
    // `never`: the stub stands in for the generic `mutate`, whose result type it cannot name.
    return call.promise as never;
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApolloProvider client={client}>{children}</ApolloProvider>
  );
  const hook = renderHook(() => usePendingMutation(MUTATION), { wrapper });
  return { calls, hook };
}

describe('usePendingMutation', () => {
  it('is pending while the call runs, then resolves with the result Apollo returns', async () => {
    const { calls, hook } = setup();
    expect(hook.result.current[1].pending).toBe(false);

    let run: Promise<unknown> = Promise.resolve();
    act(() => {
      run = hook.result.current[0]();
    });
    expect(hook.result.current[1].pending).toBe(true);

    await act(async () => {
      calls[0]?.resolve({ data: { ping: true } });
      await run;
    });
    expect(hook.result.current[1].pending).toBe(false);
    await expect(run).resolves.toEqual({ data: { ping: true } });
  });

  it('is not pending after a rejection, and the call still rejects with the error', async () => {
    const { calls, hook } = setup();
    let run: Promise<unknown> = Promise.resolve();
    act(() => {
      run = hook.result.current[0]();
    });
    expect(hook.result.current[1].pending).toBe(true);

    const error = new Error('Failed to fetch');
    await act(async () => {
      calls[0]?.reject(error);
      await run.catch(() => undefined);
    });
    expect(hook.result.current[1].pending).toBe(false);
    await expect(run).rejects.toBe(error);
  });

  it('stays pending until the last of two overlapping calls settles', async () => {
    const { calls, hook } = setup();
    let first: Promise<unknown> = Promise.resolve();
    let second: Promise<unknown> = Promise.resolve();
    act(() => {
      first = hook.result.current[0]();
      second = hook.result.current[0]();
    });
    expect(calls).toHaveLength(2);

    await act(async () => {
      calls[0]?.resolve({ data: { ping: true } });
      await first;
    });
    expect(hook.result.current[1].pending).toBe(true);

    await act(async () => {
      calls[1]?.resolve({ data: { ping: true } });
      await second;
    });
    expect(hook.result.current[1].pending).toBe(false);
  });
});
