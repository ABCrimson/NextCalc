'use client';

import type { Definition } from '@nextcalc/math-engine/knowledge';
import {
  useActionState,
  useCallback,
  useLayoutEffect,
  useOptimistic,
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
  // The toggle's error belongs to the visit that caused it: hiding the page (Activity) clears it
  // (preserving-ui-state.md, "Resetting stale status messages"); the next toggle shows its own.
  const [resultShown, setResultShown] = useState(false);
  useLayoutEffect(() => () => setResultShown(false), []);

  // The optimistic update and the action dispatch run inside one transition so
  // React holds the optimistic value until the server action settles.
  const handleToggleBookmark = useCallback(
    (definitionId: string) => {
      const fd = new FormData();
      fd.set('definitionId', definitionId);
      setResultShown(true);
      startTransition(() => {
        toggleOptimistic(definitionId);
        bookmarkAction(fd);
      });
    },
    [toggleOptimistic, bookmarkAction],
  );

  return (
    <>
      {resultShown && state.error ? (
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
