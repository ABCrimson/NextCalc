import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { Activity, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// No SSE client by default; a case that counts the SSE subscriptions sets a fake one.
const sse = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/graphql/sse-client', () => ({ getSseClient: () => sse.client }));

import { useCollabStore } from '@/lib/stores/collab-store';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';
import { CollabBar } from './collab-bar';

/** The hook's heartbeat period (use-worksheet-collab.ts HEARTBEAT_INTERVAL_MS). */
const HEARTBEAT_INTERVAL_MS = 4_000;

const NativeChannel = globalThis.BroadcastChannel;

/** Channels the product opened and has not closed. */
const openChannels = new Set<BroadcastChannel>();

/** A real BroadcastChannel that records whether it is still open. */
class CountedChannel extends NativeChannel {
  constructor(name: string) {
    super(name);
    openChannels.add(this);
  }
  override close() {
    openChannels.delete(this);
    super.close();
  }
}

/** Listener channels the tests opened; closed after each case. */
const listeners: BroadcastChannel[] = [];

/** Listens on a session's channel as another tab of the same origin does. */
function listen(sessionId: string) {
  const heard: Array<Record<string, unknown>> = [];
  const channel = new NativeChannel(`nextcalc-collab-${sessionId}`);
  channel.onmessage = (event: MessageEvent<Record<string, unknown>>) => {
    heard.push(event.data);
  };
  listeners.push(channel);
  return { of: (type: string) => heard.filter((message) => message['type'] === type) };
}

/**
 * Counts the heartbeat intervals started and not cleared. Vitest's happy-dom environment defines the timer
 * functions as getters on the global object, so they are replaced with vi.stubGlobal (test/activity-kit.ts).
 */
function trackHeartbeats() {
  const live = new Set<unknown>();
  const nativeSetInterval = globalThis.setInterval;
  const nativeClearInterval = globalThis.clearInterval;
  vi.stubGlobal('setInterval', (handler: () => void, timeout?: number) => {
    const id = nativeSetInterval(handler, timeout);
    if (timeout === HEARTBEAT_INTERVAL_MS) live.add(id);
    return id;
  });
  vi.stubGlobal('clearInterval', (id: Parameters<typeof clearInterval>[0]) => {
    live.delete(id);
    nativeClearInterval(id);
  });
  return () => live.size;
}

/**
 * Installs a fake SSE client whose subscriptions are counted: each `subscribe` adds one live subscription and
 * the dispose it returns removes it (once, however often it is called).
 */
function countSseSubscriptions() {
  const live = new Set<object>();
  sse.client = {
    subscribe: () => {
      const subscription = {};
      live.add(subscription);
      return () => {
        live.delete(subscription);
      };
    },
  };
  return () => live.size;
}

/** An edit of the first cell: a new updatedAt the patch subscription broadcasts. */
function editFirstCell() {
  const cellId = useWorksheetStore.getState().worksheet.cells[0]?.id;
  if (!cellId) throw new Error('worksheet has no cell');
  act(() => {
    useWorksheetStore.getState().updateMathInput(cellId, 'y');
  });
}

/** Opens the share panel, starts a session as host and returns its id. */
function startAsHost() {
  fireEvent.click(screen.getByRole('button', { name: 'Open share and collaborate panel' }));
  fireEvent.click(
    screen.getByRole('button', { name: 'Start a collaborative session for this worksheet' }),
  );
  const sessionId = useCollabStore.getState().session?.worksheetSessionId;
  if (!sessionId) throw new Error('no session started');
  return sessionId;
}

function closePanel() {
  fireEvent.click(screen.getByRole('button', { name: 'Close the collaboration panel' }));
}

const bar = (mode: 'visible' | 'hidden'): ReactElement => (
  <Activity mode={mode}>
    <CollabBar />
  </Activity>
);

beforeEach(() => {
  openChannels.clear();
  vi.stubGlobal('BroadcastChannel', CountedChannel);
  useCollabStore.setState({ session: null });
  useWorksheetStore.getState().resetWorksheet();
  window.history.replaceState(null, '', '/en/worksheet');
});

afterEach(() => {
  act(() => {
    useCollabStore.setState({ session: null });
  });
  for (const channel of listeners.splice(0)) channel.close();
  for (const channel of [...openChannels]) channel.close();
  sse.client = null;
  vi.unstubAllGlobals();
});

describe('CollabBar collaboration transport (G2)', () => {
  it('keeps broadcasting the host edits after the share panel is closed', async () => {
    render(<CollabBar />);
    const sessionId = startAsHost();
    expect(sessionId).toBe(useWorksheetStore.getState().worksheet.id);
    const peer = listen(sessionId);

    closePanel();
    editFirstCell();

    await waitFor(() => expect(peer.of('patch')).toHaveLength(1));
  });

  it('broadcasts the edits of a tab that joined through ?collab=', async () => {
    window.history.replaceState(null, '', '/en/worksheet?collab=s1');
    expect(useWorksheetStore.persist.hasHydrated()).toBe(true);
    render(<CollabBar />);
    expect(useCollabStore.getState().session?.worksheetSessionId).toBe('s1');
    const peer = listen('s1');

    editFirstCell();

    await waitFor(() => expect(peer.of('patch')).toHaveLength(1));
  });

  it('closes the joined channel and heartbeat when a joiner disconnects', () => {
    const heartbeats = trackHeartbeats();
    window.history.replaceState(null, '', '/en/worksheet?collab=s1');
    render(<CollabBar />);
    expect(openChannels.size).toBe(1);
    expect(heartbeats()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /^Collaboration settings/ }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Disconnect from collaboration session and return to solo mode',
      }),
    );

    expect(useCollabStore.getState().session).toBeNull();
    expect(openChannels.size).toBe(0);
    expect(heartbeats()).toBe(0);
  });

  it('keeps answering joins with a welcome after the host bar remounts (an evicted route rendered fresh)', async () => {
    const first = render(<CollabBar />);
    const sessionId = startAsHost();
    closePanel();
    first.unmount();
    render(<CollabBar />);
    await waitFor(() => expect(openChannels.size).toBe(1));

    const peer = listen(sessionId);
    const joiner = new NativeChannel(`nextcalc-collab-${sessionId}`);
    listeners.push(joiner);
    joiner.postMessage({
      type: 'join',
      peer: { id: 'joiner-peer', name: 'Joiner', color: 'blue' },
      worksheetSessionId: sessionId,
      worksheet: null,
    });

    await waitFor(() => expect(peer.of('welcome')).toHaveLength(1));
  });

  it('marks the join of a host bar rendered fresh mid-session as a rejoin', async () => {
    const first = render(<CollabBar />);
    const sessionId = startAsHost();
    closePanel();
    const peer = listen(sessionId);
    first.unmount();
    render(<CollabBar />);

    await waitFor(() => expect(peer.of('join').length).toBeGreaterThan(0));
    expect(peer.of('join').at(-1)?.['rejoin']).toBe(true);
  });

  it('marks the join of a guest bar rendered fresh mid-session as a rejoin', async () => {
    window.history.replaceState(null, '', '/en/worksheet?collab=s1');
    const peer = listen('s1');
    const first = render(<CollabBar />);
    expect(useCollabStore.getState().session?.worksheetSessionId).toBe('s1');
    await waitFor(() => expect(peer.of('join')).toHaveLength(1));
    expect(peer.of('join')[0]?.['rejoin']).toBeUndefined();
    first.unmount();
    render(<CollabBar />);

    await waitFor(() => expect(peer.of('join')).toHaveLength(2));
    expect(peer.of('join')[1]?.['rejoin']).toBe(true);
    expect(useCollabStore.getState().session?.worksheetSessionId).toBe('s1');
  });

  it('adopts a newer cell a peer sends in its welcome after the bar is rendered fresh', async () => {
    const first = render(<CollabBar />);
    const sessionId = startAsHost();
    closePanel();
    const guest = new NativeChannel(`nextcalc-collab-${sessionId}`);
    listeners.push(guest);
    // The guest follows the protocol: it answers only a rejoin, as a guest does.
    guest.onmessage = (event: MessageEvent<Record<string, unknown>>) => {
      if (event.data['type'] !== 'join' || event.data['rejoin'] !== true) return;
      const worksheet = structuredClone(useWorksheetStore.getState().worksheet);
      const updatedAt = worksheet.updatedAt + 1_000;
      const [cell] = worksheet.cells;
      if (cell?.kind !== 'math') throw new Error('worksheet has no math cell');
      worksheet.cells[0] = { ...cell, input: 'edited while evicted', updatedAt };
      guest.postMessage({
        type: 'welcome',
        peer: { id: 'guest-peer', name: 'Guest', color: 'blue' },
        worksheetSessionId: sessionId,
        worksheet: { ...worksheet, updatedAt },
      });
    };
    first.unmount();
    render(<CollabBar />);

    await waitFor(() => {
      const cell = useWorksheetStore.getState().worksheet.cells[0];
      expect(cell?.kind === 'math' ? cell.input : undefined).toBe('edited while evicted');
    });
  });
});

describe('CollabBar collaboration transport under Activity (backlog item 8, census S1)', () => {
  it('rejoins a live session on show and broadcasts the edits made after it', async () => {
    const { rerender } = render(bar('visible'));
    const sessionId = startAsHost();
    closePanel();
    const peer = listen(sessionId);

    act(() => {
      rerender(bar('hidden'));
    });
    act(() => {
      rerender(bar('visible'));
    });

    await waitFor(() => expect(peer.of('join')).toHaveLength(1));
    editFirstCell();
    await waitFor(() => expect(peer.of('patch')).toHaveLength(1));
  });

  it('marks the join it sends on show as a rejoin, so guests send the edits it missed', async () => {
    const sessionId = useWorksheetStore.getState().worksheet.id;
    const peer = listen(sessionId);
    const { rerender } = render(bar('visible'));
    expect(startAsHost()).toBe(sessionId);
    closePanel();
    await waitFor(() => expect(peer.of('join')).toHaveLength(1));
    expect(peer.of('join')[0]?.['rejoin']).toBeUndefined();

    act(() => {
      rerender(bar('hidden'));
    });
    act(() => {
      rerender(bar('visible'));
    });

    await waitFor(() => expect(peer.of('join')).toHaveLength(2));
    expect(peer.of('join')[1]?.['rejoin']).toBe(true);
  });

  it('runs one channel and one heartbeat per shown visit, and none after a session ended while hidden', () => {
    const heartbeats = trackHeartbeats();
    const { rerender } = render(bar('visible'));
    startAsHost();
    closePanel();
    expect(openChannels.size).toBe(1);
    expect(heartbeats()).toBe(1);

    act(() => {
      rerender(bar('hidden'));
    });
    expect(openChannels.size).toBe(0);
    expect(heartbeats()).toBe(0);
    expect(useCollabStore.getState().session?.status).toBe('live');

    act(() => {
      rerender(bar('visible'));
    });
    expect(openChannels.size).toBe(1);
    expect(heartbeats()).toBe(1);

    act(() => {
      rerender(bar('hidden'));
    });
    act(() => {
      useCollabStore.getState().endSession();
    });
    act(() => {
      rerender(bar('visible'));
    });
    expect(useCollabStore.getState().session).toBeNull();
    expect(openChannels.size).toBe(0);
    expect(heartbeats()).toBe(0);
  });

  it('drops a collaborator who left while the page was hidden once it is shown again', async () => {
    const { rerender } = render(bar('visible'));
    const sessionId = startAsHost();
    closePanel();
    const other = new NativeChannel(`nextcalc-collab-${sessionId}`);
    listeners.push(other);
    const peer = { id: 'peer-b', name: 'Bea', color: '#f00' };
    other.postMessage({
      type: 'heartbeat',
      peer,
      worksheetSessionId: sessionId,
      activeCellId: null,
    });
    await waitFor(() => expect(useCollabStore.getState().session?.peers['peer-b']).toBeDefined());

    act(() => {
      rerender(bar('hidden'));
    });
    other.postMessage({ type: 'leave', peer, worksheetSessionId: sessionId });
    act(() => {
      rerender(bar('visible'));
    });

    await waitFor(
      () => expect(useCollabStore.getState().session?.peers['peer-b']).toBeUndefined(),
      { timeout: 2_500 },
    );
  });

  it('keeps one SSE subscription per shown visit, and none after a session ended while hidden', () => {
    const subscriptions = countSseSubscriptions();
    // The transport subscribes only for a worksheet saved under a database id.
    useWorksheetStore.getState().markClean(1, 'worksheet-db-1');
    const { rerender } = render(bar('visible'));
    startAsHost();
    closePanel();
    expect(subscriptions()).toBe(1);

    for (const step of [1, 2]) {
      act(() => {
        rerender(bar('hidden'));
      });
      expect(subscriptions(), `hide ${step}`).toBe(0);
      act(() => {
        rerender(bar('visible'));
      });
      expect(subscriptions(), `show ${step}`).toBe(1);
    }

    act(() => {
      rerender(bar('hidden'));
    });
    act(() => {
      useCollabStore.getState().endSession();
    });
    act(() => {
      rerender(bar('visible'));
    });
    expect(useCollabStore.getState().session).toBeNull();
    expect(subscriptions()).toBe(0);
  });
});

describe('CollabBar collaboration transport under Strict Mode (development)', () => {
  it('sends a plain join on a first start, and only rejoins from a bar rendered fresh mid-session', async () => {
    const sessionId = useWorksheetStore.getState().worksheet.id;
    const peer = listen(sessionId);
    const first = render(
      <StrictMode>
        <CollabBar />
      </StrictMode>,
    );
    expect(startAsHost()).toBe(sessionId);
    closePanel();
    await waitFor(() => expect(peer.of('join')).toHaveLength(1));
    expect(peer.of('join')[0]?.['rejoin']).toBeUndefined();

    first.unmount();
    render(
      <StrictMode>
        <CollabBar />
      </StrictMode>,
    );

    // Strict Mode's extra setup on mount sends a second join; both ask for a rejoin.
    await waitFor(() => expect(peer.of('join')).toHaveLength(3));
    expect(
      peer
        .of('join')
        .slice(1)
        .map((join) => join['rejoin']),
    ).toEqual([true, true]);
    expect(openChannels.size).toBe(1);
  });
});
