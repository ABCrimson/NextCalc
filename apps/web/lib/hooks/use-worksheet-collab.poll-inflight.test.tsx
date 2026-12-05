import type { WorksheetCell } from '@nextcalc/contracts';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// No graphql-sse client: the polling fallback is the only cross-device transport.
vi.mock('@/lib/graphql/sse-client', () => ({ getSseClient: () => null }));

import { useWorksheetCollab } from '@/lib/hooks/use-worksheet-collab';
import { useCollabStore } from '@/lib/stores/collab-store';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';

const mathCell: WorksheetCell = {
  id: 'm1',
  kind: 'math',
  input: '1 + 1',
  result: '2',
  latex: null,
  variables: [],
  status: 'success',
  errorMessage: null,
  createdAt: 1,
  updatedAt: 2,
};

/** Answers the poll's fetch that is held in flight. */
let release: (response: Response) => void;
/** Every held fetch's resolver, in call order. */
let releases: Array<(response: Response) => void>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', undefined);
  releases = [];
  fetchMock = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        release = resolve;
        releases.push(resolve);
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
  useWorksheetStore.getState().resetWorksheet();
  useWorksheetStore.getState().markClean(1, 'w1');
  useCollabStore.setState({ session: null });
});

afterEach(() => {
  act(() => {
    useCollabStore.setState({ session: null });
  });
  vi.unstubAllGlobals();
});

describe('useWorksheetCollab poll answer for a worksheet the store no longer holds', () => {
  it('drops a poll answer that arrives after Stop session, keeping the worksheet opened since', async () => {
    const { result, unmount } = renderHook(() => useWorksheetCollab('s1'));
    act(() => result.current.startCollab('s1'));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => result.current.stopCollab('s1'));

    act(() => {
      useWorksheetStore
        .getState()
        .hydrate({ worksheetId: 'w2', title: 'W2', cells: [mathCell], version: 4 });
    });
    const w2At = useWorksheetStore.getState().worksheet.updatedAt;

    await act(async () => {
      release(
        Response.json({
          data: {
            worksheet: {
              id: 'w1',
              title: 'W1 remote',
              content: [mathCell],
              updatedAt: new Date(w2At + 3000).toISOString(),
            },
          },
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(useWorksheetStore.getState().worksheetId).toBe('w2');
    expect(useWorksheetStore.getState().worksheet.title).toBe('W2');
    unmount();
  });

  it('drops a remote row of the worksheet the transport opened for once another worksheet is open, the session left live across a remount', async () => {
    const first = renderHook(() => useWorksheetCollab('s1'));
    act(() => first.result.current.startCollab('s1'));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // The session stays in useCollabStore; a mount that finds it reopens the transport on w1.
    first.unmount();
    const second = renderHook(() => useWorksheetCollab('s1'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).variables).toEqual({
      worksheetId: 'w1',
    });

    act(() => {
      useWorksheetStore
        .getState()
        .hydrate({ worksheetId: 'w2', title: 'W2', cells: [mathCell], version: 4 });
    });
    const w2At = useWorksheetStore.getState().worksheet.updatedAt;

    await act(async () => {
      releases.at(-1)?.(
        Response.json({
          data: {
            worksheet: {
              id: 'w1',
              title: 'W1 remote',
              content: [mathCell],
              updatedAt: new Date(w2At + 3000).toISOString(),
            },
          },
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(useWorksheetStore.getState().worksheetId).toBe('w2');
    expect(useWorksheetStore.getState().worksheet.title).toBe('W2');
    second.unmount();
  });
});
