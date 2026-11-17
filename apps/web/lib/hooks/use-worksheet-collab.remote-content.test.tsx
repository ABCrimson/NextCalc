import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/graphql/sse-client', () => ({ getSseClient: () => null }));

import { useWorksheetCollab } from '@/lib/hooks/use-worksheet-collab';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';

/** Stubs the polling fallback's GraphQL fetch with one worksheet row. */
function stubWorksheetRow(content: unknown) {
  const fetchMock = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          data: {
            worksheet: {
              id: 'ws1',
              title: 'Remote title',
              content,
              updatedAt: new Date(Date.now() + 60_000).toISOString(),
            },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('useWorksheetCollab remote worksheet content', () => {
  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', undefined);
    useWorksheetStore.getState().resetWorksheet();
    useWorksheetStore.getState().markClean(1, 'ws1');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('decodes a stored cell array (bigint tag included) and applies it', async () => {
    const fetchMock = stubWorksheetRow([
      {
        id: 'm1',
        kind: 'math',
        input: 'n = 2^64',
        result: '18446744073709551616',
        latex: null,
        variables: [{ name: 'n', value: { $bigint: '18446744073709551616' } }],
        status: 'success',
        errorMessage: null,
        createdAt: 1,
        updatedAt: 2,
      },
    ]);
    const { result } = renderHook(() => useWorksheetCollab('s1'));
    act(() => result.current.startCollab('s1'));

    await waitFor(() => expect(useWorksheetStore.getState().worksheet.title).toBe('Remote title'));
    expect(fetchMock).toHaveBeenCalled();
    const [cell] = useWorksheetStore.getState().worksheet.cells;
    expect(cell?.kind === 'math' && cell.variables[0]?.value).toBe(18446744073709551616n);
    act(() => result.current.stopCollab('s1'));
  });

  it('ignores a row whose cells fail the shared cell schema', async () => {
    const fetchMock = stubWorksheetRow([{ id: 'cell-1', type: 'markdown', content: '# legacy' }]);
    const before = useWorksheetStore.getState().worksheet;
    const { result } = renderHook(() => useWorksheetCollab('s1'));
    act(() => result.current.startCollab('s1'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(useWorksheetStore.getState().worksheet.title).toBe(before.title);
    expect(useWorksheetStore.getState().worksheet.cells).toEqual(before.cells);
    act(() => result.current.stopCollab('s1'));
  });
});
