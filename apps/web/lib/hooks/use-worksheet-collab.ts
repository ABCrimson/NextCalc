/**
 * useWorksheetCollab — real-time collaboration sync hook
 *
 * Transport hierarchy:
 *   1. BroadcastChannel (same-origin tabs, offline-capable, primary for presence)
 *   2. graphql-sse SSE (cross-device data sync via worksheetUpdated subscription)
 *
 * BroadcastChannel handles: presence (heartbeat), join/leave, patches (same-device)
 * SSE handles: cross-device worksheet data sync (worksheetUpdated subscription)
 *
 * Protocol (JSON messages over BroadcastChannel):
 *
 *   { type: 'join',       peer, worksheetSessionId, worksheet, rejoin? }
 *   { type: 'heartbeat',  peer, worksheetSessionId, activeCellId }
 *   { type: 'patch',      peer, worksheetSessionId, changedCells, worksheetTitle, worksheetUpdatedAt }
 *   { type: 'leave',      peer, worksheetSessionId }
 *   { type: 'welcome',    peer, worksheetSessionId, worksheet }   -- host → joiner; any peer → rejoiner
 *
 * A host answers every join with 'welcome'. A join with `rejoin: true` comes
 * from a tab whose page was hidden and is shown again, or whose collab bar is
 * rendered fresh while the store still holds its session (an evicted route):
 * its channel was closed meanwhile, so it missed the patches sent in between,
 * and every peer answers it with 'welcome'. A first start or join sends a
 * plain join. In development, Strict Mode's extra setup on mount
 * (preserving-ui-state.md, "Tracking whether an Effect has run before") makes
 * a bar rendered fresh mid-session send its rejoin twice and draw two rounds
 * of welcomes; a first start or join opens after the mount, so it stays plain.
 *
 * Conflict resolution: last-write-wins per cell, governed by cell.updatedAt.
 * The `patch` message carries only changed cells; receivers apply them only if
 * the incoming updatedAt is newer than the local version.
 *
 * Usage (CollabBar holds the one instance of a worksheet page):
 *   const { startCollab, stopCollab, joinSession } = useWorksheetCollab(
 *     session?.worksheetSessionId ?? null,
 *   );
 *
 * The transport's lifetime is an effect of the session it serves: it is open
 * while the collab store holds that session and the component is shown, and
 * its cleanup closes it. Under Activity a hidden page runs the cleanup and a
 * shown page opens the transport again for a session that is still in the
 * store. startCollab and joinSession only record the session and this tab's
 * role; the effect opens the channel.
 *
 * The hook renders nothing. Session and worksheet state live in useCollabStore
 * and useWorksheetStore; the hook keeps only this tab's attachment (the session
 * it started or joined, and its role) in local state.
 */

'use client';

import { parseStoredWorksheetCells, type WorksheetCell } from '@nextcalc/contracts';
import { print } from 'graphql';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WORKSHEET_SYNC_QUERY, WORKSHEET_UPDATED_SUBSCRIPTION } from '@/lib/graphql/operations';
import { getSseClient } from '@/lib/graphql/sse-client';
import {
  COLLAB_COLORS,
  type CollabColor,
  localActiveCellRef,
  type RemoteCollaborator,
  useCollabActions,
  useCollabStore,
} from '@/lib/stores/collab-store';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';

// ---------------------------------------------------------------------------
// Protocol types
// ---------------------------------------------------------------------------

interface CollabPeerDescriptor {
  id: string;
  name: string;
  color: CollabColor;
}

type CollabMessage =
  | {
      type: 'join';
      peer: CollabPeerDescriptor;
      worksheetSessionId: string;
      /** Full worksheet snapshot for late joiners. */
      worksheet: unknown;
      /**
       * Set when a shown page re-opens its transport or a fresh mount re-attaches
       * to a live session; every peer answers with 'welcome'.
       */
      rejoin?: boolean;
    }
  | {
      type: 'welcome';
      peer: CollabPeerDescriptor;
      worksheetSessionId: string;
      /** Host sends full worksheet state back to the new joiner. */
      worksheet: unknown;
    }
  | {
      type: 'heartbeat';
      peer: CollabPeerDescriptor;
      worksheetSessionId: string;
      activeCellId: string | null;
    }
  | {
      type: 'patch';
      peer: CollabPeerDescriptor;
      worksheetSessionId: string;
      /** Sparse array of changed cells (only changed cells included). */
      changedCells: WorksheetCell[];
      worksheetTitle?: string;
      worksheetUpdatedAt: number;
    }
  | {
      type: 'leave';
      peer: CollabPeerDescriptor;
      worksheetSessionId: string;
    };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const HEARTBEAT_INTERVAL_MS = 4_000;
const STALE_PEER_TIMEOUT_MS = 12_000;
const PRUNE_INTERVAL_MS = 6_000;
/** How long a shown page waits for peers to answer its rejoin before it drops the silent ones. */
const REJOIN_SETTLE_MS = 1_000;

// Polling fallback (used when the SSE live path is unavailable)
const POLL_INTERVAL_MS = 5_000;

/** Shape of the worksheet payload returned by both the SSE subscription and the polling query. */
interface RemoteWorksheet {
  id: string;
  title: string;
  content: unknown;
  updatedAt: string;
}

/**
 * Serialised typed documents (from codegen) for the raw fetch / graphql-sse
 * transports. Keeping these as graphql() documents means schema drift fails
 * codegen/typecheck instead of surfacing as runtime validation errors.
 */
const WORKSHEET_POLL_QUERY = print(WORKSHEET_SYNC_QUERY);
const WORKSHEET_UPDATED_SUBSCRIPTION_QUERY = print(WORKSHEET_UPDATED_SUBSCRIPTION);

/**
 * True while a patch from a peer is being written into the worksheet store.
 * The store subscriber skips broadcasting during that window, so applying a
 * remote edit never echoes it back (two tabs would otherwise ping-pong).
 * Store writes and their subscribers run synchronously, so a plain flag is
 * sufficient.
 */
let applyingRemote = false;

/**
 * The session this tab started as host, or null after a join or a stop. It is
 * module state, so it outlives a CollabBar that unmounts (an Activity route
 * evicted and rendered fresh) and the remount re-attaches as host.
 */
let hostedSessionId: string | null = null;

function withRemoteOrigin<T>(fn: () => T): T {
  applyingRemote = true;
  try {
    return fn();
  } finally {
    applyingRemote = false;
  }
}

// ---------------------------------------------------------------------------
// Colour assignment for unknown peers
// ---------------------------------------------------------------------------

function safeColor(value: unknown): CollabColor {
  if (typeof value === 'string' && (COLLAB_COLORS as readonly string[]).includes(value)) {
    return value as CollabColor;
  }
  return COLLAB_COLORS[0];
}

function descriptorToPeer(
  d: CollabPeerDescriptor,
  activeCellId: string | null = null,
): RemoteCollaborator {
  return {
    id: d.id,
    name: d.name,
    color: safeColor(d.color),
    activeCellId,
    lastSeenAt: Date.now(),
  };
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useWorksheetCollab(worksheetSessionId: string | null) {
  const actions = useCollabActions();
  const channelRef = useRef<BroadcastChannel | null>(null);

  // SSE subscription dispose ref
  const sseDisposeRef = useRef<(() => void) | null>(null);

  // Whether the SSE live path is currently delivering updates. While true, the
  // polling fallback stays dormant to avoid duplicating SSE-delivered data.
  const sseLiveRef = useRef(false);

  // Polling fallback refs (cross-device without SSE)
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // DB worksheet id the poller is currently tracking.
  const pollWorksheetIdRef = useRef<string | null>(null);
  // Newest `updatedAt` (epoch ms) already applied from a remote source. Shared
  // by the SSE and polling paths to suppress duplicate / stale updates.
  const lastRemoteUpdatedAtRef = useRef(0);
  // Guards against overlapping in-flight poll fetches.
  const pollInFlightRef = useRef(false);

  // Heartbeat timer
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Stale peer pruning timer
  const pruneTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Keep a stable reference to the current localPeer without causing re-renders.
  // The setup re-reads it, so a show picks up a name set while hidden.
  const localPeerRef = useRef(useCollabStore.getState().localPeer);
  useEffect(() => {
    localPeerRef.current = useCollabStore.getState().localPeer;
    return useCollabStore.subscribe((s) => {
      localPeerRef.current = s.localPeer;
    });
  }, []);

  // Whether this tab hosts the live session (it started it); set by the transport effect
  const isHostRef = useRef(false);

  // The session and role of this tab's latest start or join. Each start or join
  // stores a new object, so the transport effect opens a fresh transport even
  // when the session id is unchanged. A mount that finds a session already in
  // the store (a page rendered fresh mid-session, such as an evicted route)
  // re-attaches to it with the role this tab last held in it: host if this tab
  // started it, guest otherwise.
  const [attachment, setAttachment] = useState<{
    readonly sessionId: string | null;
    readonly host: boolean;
  }>(() => {
    const id = useCollabStore.getState().session?.worksheetSessionId ?? null;
    return { sessionId: id, host: id !== null && id === hostedSessionId };
  });

  // The attachment the transport effect last opened; a mount that finds a
  // session in the store starts with it. A setup that finds the same
  // attachment is a show after a hide or such a mount, and its join asks for a
  // rejoin. In development, Strict Mode runs an extra setup on mount
  // (preserving-ui-state.md, "Tracking whether an Effect has run before"): a
  // mount that finds the session then sends two rejoins and draws two rounds
  // of welcomes. A start or join opens the transport in a later commit, not on
  // mount, so its first join stays plain under Strict Mode too.
  const openedAttachmentRef = useRef<typeof attachment | null>(
    attachment.sessionId === null ? null : attachment,
  );

  // The session the transport serves: the caller's session id while the collab
  // store and this tab's attachment hold that same session, else null. The
  // store and the attachment can commit in separate renders, and neither half
  // alone opens a transport.
  const storeSessionId = useCollabStore((s) => s.session?.worksheetSessionId ?? null);
  const liveSessionId =
    worksheetSessionId !== null &&
    worksheetSessionId === storeSessionId &&
    worksheetSessionId === attachment.sessionId
      ? worksheetSessionId
      : null;

  // ---------------------------------------------------------------------------
  // Message dispatch
  // ---------------------------------------------------------------------------

  const dispatch = useCallback((msg: CollabMessage) => {
    // BroadcastChannel (primary — same-device sync)
    if (channelRef.current) {
      try {
        channelRef.current.postMessage(msg);
      } catch {
        // Channel may have been closed; ignore
      }
    }

    // SSE is receive-only (cross-device sync comes from worksheetUpdated subscription)
  }, []);

  // ---------------------------------------------------------------------------
  // Receive a collab message and mutate stores accordingly
  // ---------------------------------------------------------------------------

  const receive = useCallback(
    (msg: unknown, sessionId: string) => {
      if (typeof msg !== 'object' || msg === null) return;
      const m = msg as Record<string, unknown>;
      if (m['worksheetSessionId'] !== sessionId) return;

      const peerRaw = m['peer'] as CollabPeerDescriptor | undefined;
      if (!peerRaw || peerRaw.id === localPeerRef.current.id) return; // skip own messages

      const type = m['type'] as string;

      switch (type) {
        case 'join': {
          // A peer joined: upsert it. The host welcomes every joiner with the
          // full worksheet; every peer welcomes a rejoiner, which missed the
          // patches sent while its page was hidden.
          actions.upsertPeer(descriptorToPeer(peerRaw));
          actions.markLive();

          if (isHostRef.current || m['rejoin'] === true) {
            const worksheet = useWorksheetStore.getState().worksheet;
            const welcome: CollabMessage = {
              type: 'welcome',
              peer: localPeerRef.current,
              worksheetSessionId: sessionId,
              worksheet,
            };
            dispatch(welcome);
          }
          break;
        }

        case 'welcome': {
          // Host gave us the authoritative worksheet snapshot
          actions.upsertPeer(descriptorToPeer(peerRaw));
          actions.markLive();
          const wsData = m['worksheet'];
          if (
            wsData &&
            typeof wsData === 'object' &&
            'cells' in wsData &&
            Array.isArray((wsData as Record<string, unknown>)['cells'])
          ) {
            const incoming = wsData as { updatedAt?: number };
            const local = useWorksheetStore.getState().worksheet;
            // Only accept the welcome snapshot if it's newer
            if (!incoming.updatedAt || incoming.updatedAt >= (local.updatedAt ?? 0)) {
              withRemoteOrigin(() => useWorksheetStore.getState().applyPeerSnapshot(wsData));
            }
          }
          break;
        }

        case 'heartbeat': {
          const activeCellId = typeof m['activeCellId'] === 'string' ? m['activeCellId'] : null;
          actions.upsertPeer(descriptorToPeer(peerRaw, activeCellId));
          break;
        }

        case 'patch': {
          actions.upsertPeer(descriptorToPeer(peerRaw));
          const changedCells = m['changedCells'];
          if (!Array.isArray(changedCells)) break;

          // LWW merge per cell on updatedAt; cells are validated and written
          // verbatim (remote timestamps kept) without re-broadcasting.
          const title = m['worksheetTitle'];
          const updatedAt = m['worksheetUpdatedAt'];
          withRemoteOrigin(() =>
            useWorksheetStore.getState().applyRemoteCells(changedCells, {
              ...(typeof title === 'string' ? { title } : {}),
              ...(typeof updatedAt === 'number' ? { updatedAt } : {}),
            }),
          );
          break;
        }

        case 'leave': {
          actions.removePeer(peerRaw.id);
          break;
        }
      }
    },
    [actions, dispatch],
  );

  // ---------------------------------------------------------------------------
  // BroadcastChannel transport
  // ---------------------------------------------------------------------------

  const openBroadcastChannel = useCallback(
    (sessionId: string) => {
      if (typeof BroadcastChannel === 'undefined') return false;

      const channelName = `nextcalc-collab-${sessionId}`;
      const channel = new BroadcastChannel(channelName);
      channelRef.current = channel;

      channel.onmessage = (event: MessageEvent<unknown>) => {
        receive(event.data, sessionId);
      };

      channel.onmessageerror = () => {
        // Structured clone failed — ignore malformed message
      };

      return true;
    },
    [receive],
  );

  // ---------------------------------------------------------------------------
  // Shared remote-apply (used by both SSE and the polling fallback)
  // ---------------------------------------------------------------------------
  // Applies an authoritative worksheet snapshot using last-write-wins on
  // updatedAt. Returns true when the snapshot was applied. A snapshot of a
  // worksheet other than the store's current one is dropped: the transport
  // keeps the worksheet id it was opened with, and the store may hold another
  // worksheet opened since in the same tab. The lastRemoteUpdatedAtRef guard
  // ensures the same revision is never applied twice, regardless of which
  // transport delivered it first.

  const applyRemoteWorksheet = useCallback(
    (updated: RemoteWorksheet, version?: number): boolean => {
      const incomingUpdatedAt = new Date(updated.updatedAt).getTime();
      if (!Number.isFinite(incomingUpdatedAt)) return false;

      // Skip if we already applied this (or a newer) remote revision.
      if (incomingUpdatedAt <= lastRemoteUpdatedAtRef.current) return false;

      // The server row is untrusted input: decode and validate it like
      // loadWorksheet does, and drop a revision that fails the cell schema.
      const parsed = parseStoredWorksheetCells(updated.content);
      if (!parsed.success) return false;

      const localStore = useWorksheetStore.getState();
      // A remote row belongs to the worksheet this transport was opened for; the store may hold another one since.
      if (localStore.worksheetId !== updated.id) return false;
      // LWW: only adopt the remote snapshot when it is strictly newer locally.
      if (incomingUpdatedAt <= localStore.worksheet.updatedAt) {
        // Local is at least as new; record the revision so we don't reconsider it.
        lastRemoteUpdatedAtRef.current = incomingUpdatedAt;
        return false;
      }

      localStore.hydrate({
        worksheetId: updated.id,
        title: updated.title,
        cells: parsed.data,
        version: version ?? localStore.version,
      });
      lastRemoteUpdatedAtRef.current = incomingUpdatedAt;
      return true;
    },
    [],
  );

  // ---------------------------------------------------------------------------
  // Polling fallback (cross-device data sync when SSE is unavailable)
  // ---------------------------------------------------------------------------
  // Periodically fetches the authoritative worksheet snapshot via the GraphQL
  // `worksheet(id)` query — the same data the SSE `worksheetUpdated`
  // subscription delivers — and applies it through `applyRemoteWorksheet`
  // (shared LWW + dedupe). Active only while the SSE live path is down.

  const pollOnce = useCallback(async () => {
    const worksheetId = pollWorksheetIdRef.current;
    if (!worksheetId) return;
    // The SSE live path is delivering — let it own the sync.
    if (sseLiveRef.current) return;
    // Skip if a previous fetch is still resolving.
    if (pollInFlightRef.current) return;

    pollInFlightRef.current = true;
    try {
      const response = await fetch('/api/graphql', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({
          query: WORKSHEET_POLL_QUERY,
          variables: { worksheetId },
        }),
      });

      if (!response.ok) return;

      const payload = (await response.json()) as {
        data?: { worksheet?: RemoteWorksheet | null } | null;
      };
      // Stopped or re-pointed while the request was in flight (Stop session, a hide, unmount, another worksheet): drop the answer.
      if (pollWorksheetIdRef.current !== worksheetId) return;
      const worksheet = payload.data?.worksheet;
      if (worksheet) {
        applyRemoteWorksheet(worksheet);
      }
    } catch {
      // Network blip — keep the interval running and retry on the next tick.
    } finally {
      pollInFlightRef.current = false;
    }
  }, [applyRemoteWorksheet]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    pollWorksheetIdRef.current = null;
  }, []);

  const startPolling = useCallback(
    (worksheetId: string) => {
      // Nothing to poll without a persisted worksheet id, and never poll while
      // the SSE live path is active.
      if (!worksheetId || sseLiveRef.current) return;
      // Already polling this worksheet — don't stack intervals.
      if (pollTimerRef.current && pollWorksheetIdRef.current === worksheetId) return;

      // Re-point an existing timer at a new worksheet id.
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);

      pollWorksheetIdRef.current = worksheetId;
      // Fetch immediately so the fallback doesn't wait a full interval.
      void pollOnce();
      pollTimerRef.current = setInterval(() => {
        void pollOnce();
      }, POLL_INTERVAL_MS);
    },
    [pollOnce],
  );

  /**
   * Public entry point used by the session lifecycle. Arms the polling fallback
   * for the current DB-backed worksheet *only when SSE is unavailable* (e.g. the
   * browser cannot construct the graphql-sse client). When SSE is available,
   * `connectSSE` owns the fallback: its `error` and `complete` handlers start
   * polling for the rest of that subscription (both are terminal in
   * graphql-sse 2.6.4), and teardown stops it before the next setup
   * subscribes again.
   */
  const openPollingFallback = useCallback(
    (_sessionId: string) => {
      if (getSseClient()) return;
      const worksheetId = useWorksheetStore.getState().worksheetId;
      if (!worksheetId) return;
      startPolling(worksheetId);
    },
    [startPolling],
  );

  // ---------------------------------------------------------------------------
  // SSE transport (cross-device data sync via graphql-sse)
  // ---------------------------------------------------------------------------

  const connectSSE = useCallback(
    (worksheetId: string) => {
      const sseClient = getSseClient();
      if (!sseClient) return;

      // Dispose previous subscription if any
      sseDisposeRef.current?.();
      let active = true;

      const dispose = sseClient.subscribe(
        {
          query: WORKSHEET_UPDATED_SUBSCRIPTION_QUERY,
          variables: { worksheetId },
        },
        {
          next: (result) => {
            if (!active) return;
            const updated = (result.data as Record<string, unknown> | null)?.['worksheetUpdated'] as
              | (RemoteWorksheet & { version: number })
              | undefined;
            if (!updated) return;

            // SSE is delivering — keep the polling fallback dormant.
            sseLiveRef.current = true;
            stopPolling();

            applyRemoteWorksheet(updated, updated.version);
          },
          error: (err) => {
            if (!active) return;
            console.error('SSE subscription error:', err);
            // SSE failed — fall back to polling so cross-device sync continues.
            sseLiveRef.current = false;
            startPolling(worksheetId);
          },
          complete: () => {
            if (!active) return;
            // The server ended the subscription. graphql-sse never reconnects a
            // completed (or errored) subscription, so the polling fallback carries
            // the sync until teardown; the transport effect's next setup (a show,
            // or a new start or join) subscribes again.
            sseLiveRef.current = false;
            startPolling(worksheetId);
          },
        },
      );

      sseDisposeRef.current = () => {
        active = false;
        dispose();
      };
    },
    [applyRemoteWorksheet, startPolling, stopPolling],
  );

  // ---------------------------------------------------------------------------
  // Heartbeat sender
  // ---------------------------------------------------------------------------

  const sendHeartbeat = useCallback(
    (sessionId: string) => {
      const peer = localPeerRef.current;
      const msg: CollabMessage = {
        type: 'heartbeat',
        peer,
        worksheetSessionId: sessionId,
        activeCellId: localActiveCellRef.current,
      };
      dispatch(msg);
    },
    [dispatch],
  );

  // ---------------------------------------------------------------------------
  // Patch broadcaster — called by the editor on every worksheet mutation
  // ---------------------------------------------------------------------------

  const broadcastPatch = useCallback(
    (
      changedCells: WorksheetCell[],
      sessionId: string,
      worksheetTitle: string,
      worksheetUpdatedAt: number,
    ) => {
      if (!sessionId) return;
      const peer = localPeerRef.current;
      const msg: CollabMessage = {
        type: 'patch',
        peer,
        worksheetSessionId: sessionId,
        changedCells,
        worksheetTitle,
        worksheetUpdatedAt,
      };
      dispatch(msg);
    },
    [dispatch],
  );

  // ---------------------------------------------------------------------------
  // Session lifecycle
  // ---------------------------------------------------------------------------

  /**
   * Releases every transport and timer this hook owns: the BroadcastChannel,
   * the SSE subscription, the polling interval and the heartbeat/prune
   * intervals (the transport effect's cleanup clears its one-shot rejoin
   * prune itself). Idempotent; the transport effect's cleanup (a new start or
   * join, a hide, an ended session, unmount) and stopCollab route through it,
   * so re-entry never stacks a second channel or interval. A disposed SSE
   * subscription's late callbacks are ignored: graphql-sse delivers the sink's
   * `complete` (or `error`) after the dispose's own round trip, and a handler
   * that ran then would start the polling fallback again with nothing left to
   * clear it. A poll answer that arrives after teardown is dropped too, unless
   * a later setup polls the same worksheet again (`pollOnce` checks that it
   * still polls the worksheet it asked for, and `applyRemoteWorksheet` that
   * the store still holds it).
   */
  const teardown = useCallback(() => {
    channelRef.current?.close();
    channelRef.current = null;
    sseDisposeRef.current?.();
    sseDisposeRef.current = null;
    sseLiveRef.current = false;
    if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
    heartbeatTimerRef.current = null;
    if (pruneTimerRef.current) clearInterval(pruneTimerRef.current);
    pruneTimerRef.current = null;
    stopPolling();
  }, [stopPolling]);

  /** Starts a session as its host; the transport effect opens the transport. */
  const startCollab = useCallback(
    (sessionId: string) => {
      actions.startSession(sessionId, 'broadcastchannel');
      hostedSessionId = sessionId;
      setAttachment({ sessionId, host: true });
    },
    [actions],
  );

  const stopCollab = useCallback(
    (sessionId: string) => {
      // Send leave message
      const peer = localPeerRef.current;
      const leaveMsg: CollabMessage = {
        type: 'leave',
        peer,
        worksheetSessionId: sessionId,
      };
      dispatch(leaveMsg);

      teardown();
      lastRemoteUpdatedAtRef.current = 0;

      isHostRef.current = false;
      hostedSessionId = null;
      actions.endSession();
    },
    [dispatch, actions, teardown],
  );

  // ---------------------------------------------------------------------------
  // Auto-join from URL param (when a user follows a share link)
  // ---------------------------------------------------------------------------

  /** Joins a session as a guest; the transport effect opens the transport. */
  const joinSession = useCallback(
    (sessionId: string) => {
      actions.startSession(sessionId, 'broadcastchannel');
      hostedSessionId = null;
      setAttachment({ sessionId, host: false });
    },
    [actions],
  );

  // ---------------------------------------------------------------------------
  // Transport lifetime: open while the session is live and the page is shown
  // ---------------------------------------------------------------------------
  // React runs this cleanup when Activity hides the page and the setup again
  // when it shows it (preserving-ui-state.md, "Effect and media cleanup"), so a
  // shown page re-opens the channel, the SSE subscription (or the polling
  // fallback), the heartbeat and the pruning, and announces itself again with a
  // 'join' marked as a rejoin: peers that pruned it see it again, and every peer
  // answers with a 'welcome' that carries the patches it missed while hidden.
  // Peers that left while it was hidden do not answer, and are dropped once the
  // welcomes are in. A component rendered fresh while the store holds its
  // session (an evicted route) sends its first join as a rejoin too. A session
  // ended while hidden leaves liveSessionId null, and nothing opens.

  useEffect(() => {
    if (!liveSessionId) return;
    const sessionId = liveSessionId;
    isHostRef.current = attachment.host;

    const hasBc = openBroadcastChannel(sessionId);
    openPollingFallback(sessionId);

    // Connect SSE for cross-device data sync (if we have a worksheet DB ID)
    const worksheetId = useWorksheetStore.getState().worksheetId;
    if (worksheetId) {
      connectSSE(worksheetId);
    }

    if (hasBc) {
      // Immediately mark as live for BC (no handshake needed within same origin)
      actions.markLive();
    }

    // Announce our presence; the host answers a join with 'welcome', and every
    // peer answers a rejoin (the same attachment opened again after a hide, or
    // first opened by a mount that found the session in the store).
    const setupAt = Date.now();
    const rejoin = openedAttachmentRef.current === attachment;
    openedAttachmentRef.current = attachment;
    const joinMsg: CollabMessage = {
      type: 'join',
      peer: localPeerRef.current,
      worksheetSessionId: sessionId,
      worksheet: useWorksheetStore.getState().worksheet,
      ...(rejoin ? { rejoin: true } : {}),
    };
    dispatch(joinMsg);

    // Heartbeat loop
    heartbeatTimerRef.current = setInterval(() => sendHeartbeat(sessionId), HEARTBEAT_INTERVAL_MS);

    // Stale peer pruning
    pruneTimerRef.current = setInterval(
      () => actions.pruneStale(STALE_PEER_TIMEOUT_MS),
      PRUNE_INTERVAL_MS,
    );

    // A peer that left while this page was hidden sent a 'leave' that no
    // channel heard; every live peer answers the rejoin with a welcome, so a
    // peer still silent after REJOIN_SETTLE_MS has gone.
    const rejoinPrune = rejoin
      ? setTimeout(() => actions.pruneStale(Date.now() - setupAt + 1), REJOIN_SETTLE_MS)
      : undefined;

    return () => {
      clearTimeout(rejoinPrune);
      teardown();
    };
  }, [
    liveSessionId,
    attachment,
    actions,
    teardown,
    openBroadcastChannel,
    connectSSE,
    openPollingFallback,
    dispatch,
    sendHeartbeat,
  ]);

  // ---------------------------------------------------------------------------
  // Subscribe to worksheet store changes and broadcast patches
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (!worksheetSessionId) return;
    const sessionId = worksheetSessionId;

    // Track previous cell states for delta computation
    let prevCells = useWorksheetStore.getState().worksheet.cells;
    let prevTitle = useWorksheetStore.getState().worksheet.title;

    const unsub = useWorksheetStore.subscribe((state) => {
      const newCells = state.worksheet.cells;
      const newTitle = state.worksheet.title;
      const previousCells = prevCells;
      const previousTitle = prevTitle;
      prevCells = newCells;
      prevTitle = newTitle;

      const session = useCollabStore.getState().session;
      if (session?.status !== 'live' || applyingRemote) return;

      // Compute changed cells (by updatedAt or new IDs)
      const prevMap = new Map(previousCells.map((c) => [c.id, c]));
      const changed: WorksheetCell[] = [];
      for (const cell of newCells) {
        const prev = prevMap.get(cell.id);
        if (!prev || cell.updatedAt !== prev.updatedAt) {
          changed.push(cell);
        }
      }

      const titleChanged = newTitle !== previousTitle;

      if (changed.length > 0 || titleChanged) {
        broadcastPatch(changed, sessionId, newTitle, state.worksheet.updatedAt);
      }
    });

    return unsub;
  }, [worksheetSessionId, broadcastPatch]);

  return { startCollab, stopCollab, joinSession, broadcastPatch };
}

// ---------------------------------------------------------------------------
// Re-export for convenience
// ---------------------------------------------------------------------------
export { localActiveCellRef };
