import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A graphql-sse client as `singleConnection: true` runs it: its dispose aborts the subscription, and the sink's
 * `complete` arrives later, after the client's own round trip (graphql-sse lib/client.js, the `subscribe` catch
 * awaits `complete()` before `.then(() => sink.complete())`). The fake schedules that late `complete` 10 ms after
 * the dispose. `sinks` keeps every sink the hook passed, so a case can end a live subscription from the server.
 */
const sse = vi.hoisted(() => {
  const sinks: Array<{ complete: () => void }> = [];
  return {
    sinks,
    client: {
      subscribe(_request: unknown, sink: { complete: () => void }) {
        sinks.push(sink);
        return () => {
          setTimeout(() => sink.complete(), 10);
        };
      },
    },
  };
});
vi.mock('@/lib/graphql/sse-client', () => ({ getSseClient: () => sse.client }));

import { useWorksheetCollab } from '@/lib/hooks/use-worksheet-collab';
import { useCollabStore } from '@/lib/stores/collab-store';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  sse.sinks.length = 0;
  // No BroadcastChannel: the SSE subscription and the polling fallback are the only transports.
  vi.stubGlobal('BroadcastChannel', undefined);
  fetchMock = vi.fn(async () => Response.json({ data: { worksheet: null } }));
  vi.stubGlobal('fetch', fetchMock);
  useWorksheetStore.getState().resetWorksheet();
  // The transport subscribes only for a worksheet saved under a database id.
  useWorksheetStore.getState().markClean(1, 'w1');
  useCollabStore.setState({ session: null });
});

afterEach(() => {
  act(() => {
    useCollabStore.setState({ session: null });
  });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useWorksheetCollab after the SSE subscription is disposed (F4)', () => {
  it('starts no poll from the late complete of a subscription Stop session disposed', async () => {
    const { result, unmount } = renderHook(() => useWorksheetCollab('s1'));
    act(() => result.current.startCollab('s1'));
    expect(sse.sinks).toHaveLength(1);
    act(() => result.current.stopCollab('s1'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20);
    });
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('starts no poll from the late complete of a subscription a hide disposed', async () => {
    let mode: 'visible' | 'hidden' = 'visible';
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Activity mode={mode}>{children}</Activity>
    );
    const { result, rerender, unmount } = renderHook(() => useWorksheetCollab('s1'), { wrapper });
    act(() => result.current.startCollab('s1'));
    expect(sse.sinks).toHaveLength(1);

    mode = 'hidden';
    act(() => {
      rerender();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(fetchMock).not.toHaveBeenCalled();
    unmount();
  });

  it('still falls back to polling when the server completes a live subscription', async () => {
    const { result, unmount } = renderHook(() => useWorksheetCollab('s1'));
    act(() => result.current.startCollab('s1'));
    expect(sse.sinks).toHaveLength(1);

    act(() => sse.sinks[0]?.complete());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    unmount();
  });
});
