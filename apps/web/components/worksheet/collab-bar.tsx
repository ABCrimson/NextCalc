'use client';

/**
 * CollabBar — real-time collaboration toolbar strip
 *
 * Shows:
 *   - "Share & Collaborate" button (opens ShareDialog)
 *   - "Live" animated indicator when a session is active
 *   - Avatar rail of connected collaborators with colour-coded circles
 *   - Peer count badge
 *
 * Used inside the WorksheetEditor toolbar alongside existing action buttons.
 *
 * Accessibility:
 *   - Collaborator avatars have aria-label with peer name
 *   - Live indicator has role="status" and aria-live="polite"
 *   - Focus ring: focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
 *   - Dialog is accessible via Radix UI
 *
 * Animations:
 *   - Motion `m` enter/exit animations for the live badge and avatar rail
 *   - The CSS ping pulse is disabled under prefers-reduced-motion (motion-reduce:animate-none)
 */

import { Share2, Users } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useWorksheetCollab } from '@/lib/hooks/use-worksheet-collab';
import {
  useCollabSession,
  useCollabStatus,
  useCollabStore,
  useLocalPeer,
  useRemotePeers,
} from '@/lib/stores/collab-store';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';
import { cn } from '@/lib/utils';
import { ShareDialog } from './share-dialog';

// ---------------------------------------------------------------------------
// Live indicator
// ---------------------------------------------------------------------------

function LiveIndicator() {
  return (
    <m.span
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
      role="status"
      aria-label="Collaboration is live"
      aria-live="polite"
    >
      <span className="inline-flex rounded-full size-2 bg-emerald-500" aria-hidden="true" />
      Live
    </m.span>
  );
}

// ---------------------------------------------------------------------------
// Collaborator avatar stack
// ---------------------------------------------------------------------------

interface AvatarStackProps {
  maxVisible?: number;
}

function AvatarStack({ maxVisible = 4 }: AvatarStackProps) {
  const status = useCollabStatus();
  const remotePeers = useRemotePeers();
  const localPeer = useLocalPeer();

  if (status !== 'live' && status !== 'connecting') return null;

  const allPeers = [
    { id: localPeer.id, name: localPeer.name, color: localPeer.color, isLocal: true },
    ...remotePeers.map((p) => ({ id: p.id, name: p.name, color: p.color, isLocal: false })),
  ];

  const visible = allPeers.slice(0, maxVisible);
  const overflow = allPeers.length - maxVisible;

  return (
    <m.div
      layout
      className="flex items-center"
      aria-label={`${allPeers.length} collaborator${allPeers.length !== 1 ? 's' : ''} active`}
      role="group"
    >
      <ul className="flex items-center -space-x-2" aria-label="Active collaborators">
        <AnimatePresence initial={false}>
          {visible.map((peer) => (
            <m.li
              key={peer.id}
              layout
              initial={{ opacity: 0, scale: 0.6, x: 8 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.6, x: 8 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            >
              <span
                className={cn(
                  'flex items-center justify-center size-7 rounded-full',
                  'text-xs font-bold text-background',
                  'ring-2 ring-background',
                  peer.isLocal && 'ring-primary/40',
                  'cursor-default select-none',
                )}
                style={{ backgroundColor: peer.color }}
                role="img"
                aria-label={`${peer.name}${peer.isLocal ? ' (you)' : ''}`}
                title={`${peer.name}${peer.isLocal ? ' (you)' : ''}`}
              >
                {peer.name.charAt(0).toUpperCase()}
              </span>
            </m.li>
          ))}
        </AnimatePresence>

        {overflow > 0 && (
          <m.li layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="ml-1">
            <span
              className="flex items-center justify-center size-7 rounded-full bg-muted border border-border/60 text-xs font-medium text-muted-foreground ring-2 ring-background cursor-default select-none"
              role="img"
              aria-label={`${overflow} more collaborator${overflow !== 1 ? 's' : ''}`}
              title={`${overflow} more`}
            >
              +{overflow}
            </span>
          </m.li>
        )}
      </ul>
    </m.div>
  );
}

// ---------------------------------------------------------------------------
// Auto-join from URL param
// ---------------------------------------------------------------------------

function AutoJoinEffect({ joinSession }: { joinSession: (id: string) => void }) {
  const session = useCollabSession();
  // The ?collab= param stays in the URL after Disconnect, so auto-join runs at
  // most once per page load.
  const autoJoinedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (autoJoinedRef.current) return;
    if (session) return; // already in a session

    const params = new URLSearchParams(window.location.search);
    const collabId = params.get('collab');
    if (!collabId) return;

    // joinSession sends the local worksheet snapshot to other tabs, so it must
    // run only after the worksheet store has rehydrated from localStorage.
    // Wait on the real Zustand persist hydration signal instead of a guessed delay.
    if (useWorksheetStore.persist.hasHydrated()) {
      autoJoinedRef.current = true;
      joinSession(collabId);
      return;
    }

    const unsubscribe = useWorksheetStore.persist.onFinishHydration(() => {
      // Skip if a session was started by some other path while we waited.
      if (autoJoinedRef.current || useCollabStore.getState().session) return;
      autoJoinedRef.current = true;
      joinSession(collabId);
    });

    return unsubscribe;
  }, [session, joinSession]);

  return null;
}

// ---------------------------------------------------------------------------
// Main CollabBar component
// ---------------------------------------------------------------------------

export function CollabBar() {
  const [dialogOpen, setDialogOpen] = useState(false);
  // The share dialog belongs to the visit that opened it: hiding the page (Activity) closes it
  // (preserving-ui-state.md, "Dialog and initialization logic").
  useLayoutEffect(() => () => setDialogOpen(false), []);
  const status = useCollabStatus();
  const session = useCollabSession();
  // The one transport of this page: it outlives the share dialog and follows the session.
  const { startCollab, stopCollab, joinSession } = useWorksheetCollab(
    session?.worksheetSessionId ?? null,
  );
  const remotePeers = useRemotePeers();

  const isLive = status === 'live';
  const isConnecting = status === 'connecting';
  const hasSession = session !== null;
  const peerCount = remotePeers.length;

  const handleOpenDialog = useCallback(() => {
    setDialogOpen(true);
  }, []);

  return (
    <>
      {/* Auto-join from URL collab param */}
      <AutoJoinEffect joinSession={joinSession} />

      {/* Collab section in toolbar */}
      <div className="flex items-center gap-2" role="toolbar" aria-label="Collaboration controls">
        {/* Live indicator */}
        <AnimatePresence>{isLive && <LiveIndicator key="live" />}</AnimatePresence>

        {/* Avatar stack — shown when session is active */}
        <AnimatePresence>
          {hasSession && (
            <m.div
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: 'auto' }}
              exit={{ opacity: 0, width: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <AvatarStack />
            </m.div>
          )}
        </AnimatePresence>

        {/* Share & Collaborate button */}
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'gap-2 text-xs h-8 transition-all duration-200',
            isLive &&
              'border-emerald-500/40 text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 hover:border-emerald-500/60',
            isConnecting && 'border-amber-500/40 text-amber-700 dark:text-amber-400',
          )}
          onClick={handleOpenDialog}
          aria-label={
            hasSession
              ? `Collaboration settings — ${peerCount + 1} collaborator${peerCount + 1 !== 1 ? 's' : ''} active`
              : 'Open share and collaborate panel'
          }
          aria-expanded={dialogOpen}
          aria-haspopup="dialog"
        >
          {hasSession ? (
            <Users className="size-3.5" aria-hidden="true" />
          ) : (
            <Share2 className="size-3.5" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{hasSession ? 'Collaborating' : 'Share'}</span>
          {hasSession && peerCount > 0 && (
            <span
              className={cn(
                'inline-flex items-center justify-center size-4 rounded-full text-[10px] font-bold',
                isLive
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                  : 'bg-muted text-muted-foreground',
              )}
              aria-hidden="true"
            >
              {peerCount + 1}
            </span>
          )}
        </Button>
      </div>

      {/* Share dialog */}
      <ShareDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        startCollab={startCollab}
        stopCollab={stopCollab}
      />
    </>
  );
}
