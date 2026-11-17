import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { type RemoteCollaborator, useCollabStore, usePeersOnCell } from './collab-store';

describe('usePeersOnCell', () => {
  beforeEach(() => {
    useCollabStore.setState({ session: null });
  });

  it('usePeersOnCell does not re-render a cell without peers on a heartbeat', () => {
    let renders = 0;
    const h = renderHook(() => {
      renders++;
      return usePeersOnCell('c1');
    });
    const peer = {
      id: 'p1',
      name: 'P',
      color: 'blue' as RemoteCollaborator['color'],
      activeCellId: 'c2',
      lastSeenAt: 1,
    };
    act(() =>
      useCollabStore.setState({
        session: {
          worksheetSessionId: 's',
          shareUrl: '',
          transport: 'polling',
          status: 'live',
          peers: { p1: peer },
          startedAt: '',
        },
      }),
    );
    const before = renders;
    act(() =>
      useCollabStore.setState((s) => ({
        session: s.session && { ...s.session, peers: { p1: { ...peer, lastSeenAt: 2 } } },
      })),
    );
    expect(renders).toBe(before);
    expect(h.result.current).toEqual([]);

    const onC2 = renderHook(() => usePeersOnCell('c2'));
    expect(onC2.result.current).toHaveLength(1);
    expect(onC2.result.current[0]?.id).toBe('p1');
  });
});

describe('startSession share URL', () => {
  beforeEach(() => {
    useCollabStore.setState({ session: null });
  });

  it('keeps the locale-prefixed worksheet path of the current page', () => {
    const previous = window.location.href;
    window.history.replaceState(null, '', '/de/worksheet?collab=old#cell-1');
    try {
      useCollabStore.getState().startSession('ws-session-1', 'broadcastchannel');
      const shareUrl = new URL(useCollabStore.getState().session?.shareUrl ?? '');
      expect(shareUrl.pathname).toBe('/de/worksheet');
      expect(shareUrl.searchParams.getAll('collab')).toEqual(['ws-session-1']);
    } finally {
      window.history.replaceState(null, '', previous);
    }
  });
});

describe('collab actions', () => {
  it('exposes no no-op action for the local active cell (it lives in localActiveCellRef)', () => {
    expect(Object.hasOwn(useCollabStore.getState(), 'setLocalActiveCell')).toBe(false);
  });
});
