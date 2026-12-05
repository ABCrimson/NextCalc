import type { WorksheetCell } from '@nextcalc/contracts';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/graphql/sse-client', () => ({ getSseClient: () => null }));

import { useWorksheetCollab } from '@/lib/hooks/use-worksheet-collab';
import { useCollabStore } from '@/lib/stores/collab-store';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';

class FakeChannel {
  static instances: FakeChannel[] = [];
  posted: Array<Record<string, unknown>> = [];
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  constructor(readonly name: string) {
    FakeChannel.instances.push(this);
  }
  postMessage(data: Record<string, unknown>) {
    this.posted.push(data);
  }
  close() {}
  deliver(data: unknown) {
    this.onmessage?.({ data } as MessageEvent<unknown>);
  }
  patches() {
    return this.posted.filter((m) => m['type'] === 'patch');
  }
}

const remotePeer = { id: 'remote-peer', name: 'Remote', color: 'blue' };

describe('useWorksheetCollab echo suppression (web-lib-config-08)', () => {
  beforeEach(() => {
    FakeChannel.instances = [];
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    useWorksheetStore.getState().resetWorksheet();
    // A hook that mounts while the store holds a session attaches to it, so each case starts solo.
    useCollabStore.setState({ session: null });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('does not re-broadcast a patch received from a peer, but broadcasts local edits', () => {
    const { result } = renderHook(() => useWorksheetCollab('s1'));
    act(() => result.current.startCollab('s1'));
    expect(useCollabStore.getState().session?.status).toBe('live');
    const channel = FakeChannel.instances[0]!;
    const cellId = useWorksheetStore.getState().worksheet.cells[0]!.id;

    const remoteCell: WorksheetCell = {
      id: cellId,
      kind: 'math',
      input: 'x+1',
      result: '2',
      latex: '2',
      variables: [],
      status: 'success',
      errorMessage: null,
      createdAt: 1,
      updatedAt: Date.now() + 10_000,
    };
    act(() =>
      channel.deliver({
        type: 'patch',
        peer: remotePeer,
        worksheetSessionId: 's1',
        changedCells: [remoteCell],
        worksheetTitle: 'Untitled Worksheet',
        worksheetUpdatedAt: remoteCell.updatedAt,
      }),
    );

    const applied = useWorksheetStore.getState().worksheet.cells[0]!;
    expect(applied.updatedAt).toBe(remoteCell.updatedAt);
    expect(applied.kind === 'math' && applied.result).toBe('2');
    expect(channel.patches()).toHaveLength(0);

    act(() => useWorksheetStore.getState().updateMathInput(cellId, 'y'));
    expect(channel.patches()).toHaveLength(1);
  });

  it('applies simulation cell patches from a peer (web-lib-config-37)', () => {
    const { result } = renderHook(() => useWorksheetCollab('s1'));
    act(() => result.current.startCollab('s1'));
    const channel = FakeChannel.instances[0]!;
    act(() => useWorksheetStore.getState().addCell('simulation'));
    const cells = useWorksheetStore.getState().worksheet.cells;
    const sim = cells[cells.length - 1]!;
    expect(sim.kind).toBe('simulation');
    const remoteSim = {
      ...sim,
      preset: 'remote-preset',
      params: { alpha: 3 },
      updatedAt: Date.now() + 10_000,
    } as WorksheetCell;
    act(() =>
      channel.deliver({
        type: 'patch',
        peer: remotePeer,
        worksheetSessionId: 's1',
        changedCells: [remoteSim],
        worksheetUpdatedAt: remoteSim.updatedAt,
      }),
    );
    const after = useWorksheetStore.getState().worksheet.cells.find((c) => c.id === sim.id)!;
    expect(after.kind === 'simulation' && after.preset).toBe('remote-preset');
    expect(after.kind === 'simulation' && after.params).toEqual({ alpha: 3 });
  });

  it('startCollab twice leaves one channel, one heartbeat and one prune timer (web-lib-config-37)', () => {
    vi.useFakeTimers();
    try {
      const closeSpy = vi.spyOn(FakeChannel.prototype, 'close');
      const { result } = renderHook(() => useWorksheetCollab('s1'));
      act(() => result.current.startCollab('s1'));
      act(() => result.current.startCollab('s1'));
      expect(FakeChannel.instances).toHaveLength(2);
      expect(closeSpy).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(2);
      act(() => result.current.joinSession('s1'));
      expect(closeSpy).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(2);
      act(() => result.current.stopCollab('s1'));
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('useWorksheetCollab join answers', () => {
  beforeEach(() => {
    FakeChannel.instances = [];
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    useWorksheetStore.getState().resetWorksheet();
    useCollabStore.setState({ session: null });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('a guest answers a rejoin with a welcome and a first join with none', () => {
    const { result } = renderHook(() => useWorksheetCollab('s1'));
    act(() => result.current.joinSession('s1'));
    const channel = FakeChannel.instances[0];
    if (!channel) throw new Error('joinSession opened no channel');
    const welcomes = () => channel.posted.filter((m) => m['type'] === 'welcome');
    const join = { type: 'join', peer: remotePeer, worksheetSessionId: 's1', worksheet: null };

    act(() => channel.deliver(join));
    expect(welcomes()).toHaveLength(0);

    act(() => channel.deliver({ ...join, rejoin: true }));
    expect(welcomes()).toHaveLength(1);
    expect(welcomes()[0]?.['worksheet']).toBe(useWorksheetStore.getState().worksheet);
  });
});
