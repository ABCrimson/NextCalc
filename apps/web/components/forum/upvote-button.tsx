'use client';

/**
 * Reusable Upvote Button
 *
 * Animated upvote button using Motion and an Apollo Client mutation.
 * A click flips the button at once: `flip` holds the clicked state until the
 * latest mutation settles, and the shown count is the props' count moved by
 * one when the flip differs from the props. The mutation runs outside any
 * transition, so a client navigation started while it is in flight does not
 * wait for it (docs/ARCHITECTURE.md, "Client work and transitions"). On
 * success the server-confirmed {upvoted, upvoteCount} is written onto the
 * normalized ForumPost/Comment cache entity (the UpvoteResult payload itself
 * carries no id, so it is never normalized), which re-renders every watching
 * query with the confirmed values, and the flip gives way to those props. On
 * failure the flip reverts to the props and the error is surfaced inline.
 * When signed out the button stays focusable with aria-disabled (a native
 * disabled button never opens its tooltip) and the tooltip explains that
 * signing in is required.
 */

import { useMutation } from '@apollo/client/react';
import { ThumbsUp } from 'lucide-react';
import { m } from 'motion/react';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useSession } from '@/lib/auth/hooks';
import { TOGGLE_UPVOTE_MUTATION } from '@/lib/graphql/forum-operations';
import { cn } from '@/lib/utils';

interface UpvoteButtonProps {
  targetId: string;
  targetType: 'POST' | 'COMMENT';
  initialCount: number;
  initialUpvoted: boolean;
}

export function UpvoteButton({
  targetId,
  targetType,
  initialCount,
  initialUpvoted,
}: UpvoteButtonProps) {
  const format = useFormatter();
  const t = useTranslations('forum');
  const { status } = useSession();
  const isAuthenticated = status === 'authenticated';
  const [failed, setFailed] = useState(false);
  // A failed upvote's message belongs to the visit that showed it: hiding the page (Activity)
  // drops it (preserving-ui-state.md, "Resetting stale status messages").
  useLayoutEffect(() => () => setFailed(false), []);

  // The clicked state while a mutation is in flight; null shows the props. Only the latest
  // click's mutation clears it, so an earlier one settling does not undo a later flip.
  const [flip, setFlip] = useState<boolean | null>(null);
  const flipRequest = useRef(0);
  const upvoted = flip ?? initialUpvoted;
  const count =
    flip === null || flip === initialUpvoted ? initialCount : initialCount + (flip ? 1 : -1);

  const [toggleUpvote] = useMutation(TOGGLE_UPVOTE_MUTATION);

  const handleToggle = useCallback(() => {
    if (!isAuthenticated) return;

    setFailed(false);
    setFlip(!upvoted);
    const id = ++flipRequest.current;
    // Not awaited in a transition: the router commits a client navigation in one, and an async
    // action would hold it until the mutation settles (docs/ARCHITECTURE.md, "Client work and
    // transitions"). React applies the updates below to a page hidden under Activity as well.
    void toggleUpvote({
      variables: { targetId, targetType },
      update(cache, result) {
        const confirmed = result.data?.toggleUpvote;
        if (!confirmed) return;
        const cacheId = cache.identify({
          __typename: targetType === 'POST' ? 'ForumPost' : 'Comment',
          id: targetId,
        });
        if (!cacheId) return;
        cache.modify({
          id: cacheId,
          fields: {
            upvoteCount: () => confirmed.upvoteCount,
            hasUpvoted: () => confirmed.upvoted,
          },
        });
      },
    })
      .then(({ data, error }) => {
        // errorPolicy 'all' (client default) resolves with `error` set instead
        // of rejecting — treat both shapes as a failure.
        if (error || !data?.toggleUpvote) {
          throw error ?? new Error('toggleUpvote returned no data');
        }
      })
      .catch((err: unknown) => {
        console.error(`[ToggleUpvote] ${targetType} ${targetId}:`, err);
        setFailed(true);
      })
      .finally(() => {
        // The flip gives way to the props: the confirmed values on success, the old ones on failure.
        if (flipRequest.current === id) setFlip(null);
      });
  }, [isAuthenticated, upvoted, toggleUpvote, targetId, targetType]);

  const button = (
    <m.button
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        handleToggle();
      }}
      className={cn(
        'flex flex-col items-center gap-0.5 px-2 py-2 rounded-xl transition-all duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        upvoted
          ? 'bg-foreground text-background'
          : 'bg-muted/30 text-muted-foreground hover:bg-muted/50 hover:text-foreground',
        !isAuthenticated && 'cursor-default opacity-80',
      )}
      whileTap={{ scale: 0.85 }}
      aria-label={upvoted ? t('removeUpvoteAria', { count }) : t('upvoteAria', { count })}
      aria-disabled={!isAuthenticated}
    >
      <m.div
        animate={upvoted ? { scale: [1, 1.3, 1], rotate: [0, -10, 0] } : { scale: 1, rotate: 0 }}
        transition={{ duration: 0.3 }}
      >
        <ThumbsUp className={cn('size-4 transition-transform', upvoted && 'scale-110')} />
      </m.div>
      <span className="text-xs font-bold tabular-nums">
        {format.number(count, { notation: 'compact', maximumFractionDigits: 1 })}
      </span>
    </m.button>
  );

  if (!isAuthenticated) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent>
            <p>{t('signInToUpvote')}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1">
      {button}
      {failed && (
        <span role="alert" className="text-[10px] font-medium text-destructive">
          {t('upvoteFailed')}
        </span>
      )}
    </div>
  );
}
