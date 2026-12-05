'use client';

import type { Definition } from '@nextcalc/math-engine/knowledge';
import {
  useActionState,
  useCallback,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from 'react';
import { KnowledgeExplorer } from '@/components/math/knowledge-explorer';
import type { ToggleBookmarkResult } from '@/lib/actions/learn';
import { toggleBookmark } from '@/lib/actions/learn';
import type { ActionResult } from '@/lib/actions/types';

interface BookmarkExplorerClientProps {
  definitions: ReadonlyArray<Definition>;
  bookmarkedIds: ReadonlyArray<string>;
}

const initialState: ActionResult<ToggleBookmarkResult> = { success: false };

export function BookmarkExplorerClient({
  definitions,
  bookmarkedIds,
}: BookmarkExplorerClientProps) {
  const [optimisticIds, toggleOptimistic] = useOptimistic(
    bookmarkedIds,
    (current: ReadonlyArray<string>, definitionId: string) =>
      current.includes(definitionId)
        ? current.filter((id) => id !== definitionId)
        : [...current, definitionId],
  );

  const [state, bookmarkAction] = useActionState(toggleBookmark, initialState);
  const [, startTransition] = useTransition();
  // The toggle's error belongs to the visit that saw it: hiding the page (Activity) dismisses the
  // result on screen (preserving-ui-state.md, "Resetting stale status messages"), and a result that
  // arrives later is a new object, so it shows, also one that settles while the page is hidden.
  // Dismissal is by result identity, so a toggle in flight never brings the old error back.
  // In development, Strict Mode runs this cleanup again when the page is shown (preserving-ui-state.md,
  // "State updated while hidden"), so there an error that settled while hidden is dismissed too.
  const [dismissed, setDismissed] = useState<typeof state | null>(null);
  const onScreenRef = useRef(state);
  useLayoutEffect(() => {
    onScreenRef.current = state;
  }, [state]);
  useLayoutEffect(() => () => setDismissed(onScreenRef.current), []);

  // The optimistic update and the action dispatch run inside one transition so
  // React holds the optimistic value until the server action settles.
  const handleToggleBookmark = useCallback(
    (definitionId: string) => {
      const fd = new FormData();
      fd.set('definitionId', definitionId);
      startTransition(() => {
        toggleOptimistic(definitionId);
        bookmarkAction(fd);
      });
    },
    [toggleOptimistic, bookmarkAction],
  );

  return (
    <>
      {state !== dismissed && state.error ? (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <KnowledgeExplorer
        definitions={definitions}
        bookmarkedIds={[...optimisticIds]}
        onToggleBookmark={handleToggleBookmark}
      />
    </>
  );
}
