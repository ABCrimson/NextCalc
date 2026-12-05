'use client';

/**
 * Comment Thread Component
 *
 * Displays a nested, threaded comment list with inline reply forms.
 * Supports upvoting and collapsing long threads. Replying needs a signed-in
 * user and an open post; failed reply and delete mutations surface inline.
 */

import { ChevronDown, ChevronUp, Loader2, MessageSquare, Reply, Trash2 } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useCallback, useLayoutEffect, useState } from 'react';
import { type CommentNode, type CommentReply, getInitials } from '@/components/forum/forum-shared';
import { UpvoteButton } from '@/components/forum/upvote-button';
import { Button } from '@/components/ui/button';
import { RelativeTime } from '@/components/ui/relative-time';
import { Textarea } from '@/components/ui/textarea';
import { useSession } from '@/lib/auth/hooks';
import { CREATE_COMMENT_MUTATION, DELETE_COMMENT_MUTATION } from '@/lib/graphql/forum-operations';
import { useFragment } from '@/lib/graphql/generated';
import { UserSummaryFragmentDoc } from '@/lib/graphql/generated/graphql';
import { usePendingMutation } from '@/lib/hooks/use-pending-mutation';
import { cn } from '@/lib/utils';

// ============================================================================
// SINGLE COMMENT
// ============================================================================

interface SingleCommentProps {
  comment: CommentNode | CommentReply;
  postId: string;
  isReply?: boolean;
  canReply: boolean;
  currentUserId: string | null;
  onCommentAdded: () => void;
}

function SingleComment({
  comment,
  postId,
  isReply = false,
  canReply,
  currentUserId,
  onCommentAdded,
}: SingleCommentProps) {
  const t = useTranslations('forum');
  const [showReplyForm, setShowReplyForm] = useState(false);
  const [replyContent, setReplyContent] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [actionError, setActionError] = useState<'reply' | 'delete' | null>(null);
  // A failed reply's or delete's message and the inline delete confirmation belong to the
  // visit that showed them: hiding the page (Activity) drops both, and a typed reply survives
  // (preserving-ui-state.md, "Resetting stale status messages" and "Expandable UI").
  useLayoutEffect(
    () => () => {
      setActionError(null);
      setShowDeleteConfirm(false);
    },
    [],
  );

  const [createComment, { pending: submitting }] = usePendingMutation(CREATE_COMMENT_MUTATION, {
    onCompleted() {
      setReplyContent('');
      setShowReplyForm(false);
      onCommentAdded();
    },
    onError() {
      setActionError('reply');
    },
  });

  const [deleteComment, { pending: deleting }] = usePendingMutation(DELETE_COMMENT_MUTATION, {
    onCompleted() {
      onCommentAdded();
    },
    onError() {
      setActionError('delete');
    },
  });

  const handleSubmitReply = useCallback(() => {
    if (!replyContent.trim()) return;
    setActionError(null);
    createComment({
      variables: {
        input: {
          postId,
          content: replyContent.trim(),
          parentId: comment.id,
        },
      },
    });
  }, [createComment, postId, comment.id, replyContent]);

  const handleDelete = useCallback(() => {
    setActionError(null);
    deleteComment({ variables: { id: comment.id } });
    setShowDeleteConfirm(false);
  }, [deleteComment, comment.id]);

  const user = useFragment(UserSummaryFragmentDoc, comment.user);
  const isOwner = currentUserId === user.id;

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={cn('relative', isReply && 'ml-8 pl-4 border-l-2 border-border/50')}
    >
      <div className="flex gap-3 py-3">
        {/* Avatar */}
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold bg-linear-to-br/oklab from-muted/60 to-muted/30 border border-border">
          {user.image && !avatarError ? (
            // biome-ignore lint/performance/noImgElement: external OAuth avatar URL not in next/image remotePatterns
            <img
              src={user.image}
              alt={user.name ?? 'User'}
              className="size-full rounded-full object-cover"
              onError={() => setAvatarError(true)}
            />
          ) : (
            <span className="text-muted-foreground">{getInitials(user.name)}</span>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-semibold text-foreground">
              {user.name ?? 'Anonymous'}
            </span>
            <span className="text-[10px] text-muted-foreground">
              <RelativeTime date={comment.createdAt} style="narrow" />
            </span>
          </div>

          <p className="text-sm text-foreground/90 whitespace-pre-wrap break-words">
            {comment.content}
          </p>

          {/* Actions row */}
          <div className="flex items-center gap-3 mt-2">
            <UpvoteButton
              targetId={comment.id}
              targetType="COMMENT"
              initialCount={comment.upvoteCount}
              initialUpvoted={comment.hasUpvoted}
            />

            {!isReply && canReply && (
              <button
                type="button"
                onClick={() => setShowReplyForm(!showReplyForm)}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded px-1"
              >
                <Reply className="size-3" />
                {t('reply')}
              </button>
            )}

            {isOwner && !showDeleteConfirm && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={deleting}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded px-1"
              >
                {deleting ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Trash2 className="size-3" />
                )}
                Delete
              </button>
            )}
            {isOwner && showDeleteConfirm && (
              <span className="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="text-destructive hover:text-destructive/80 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded px-1"
                >
                  {deleting ? <Loader2 className="size-3 animate-spin" /> : 'Confirm Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  className="text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded px-1"
                >
                  Cancel
                </button>
              </span>
            )}
          </div>

          {/* Inline reply form */}
          <AnimatePresence>
            {showReplyForm && (
              <m.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-3 space-y-2 overflow-hidden"
              >
                <Textarea
                  value={replyContent}
                  onChange={(e) => setReplyContent(e.target.value)}
                  placeholder="Write a reply..."
                  className="text-sm min-h-[60px] bg-card"
                  rows={2}
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={handleSubmitReply}
                    disabled={!replyContent.trim() || submitting}
                    className="gap-1 bg-linear-to-r/oklab from-primary to-calculator-special hover:from-primary/90 hover:to-calculator-special/90 text-primary-foreground"
                  >
                    {submitting ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Reply className="size-3" />
                    )}
                    {t('reply')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setShowReplyForm(false);
                      setReplyContent('');
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </m.div>
            )}
          </AnimatePresence>

          {actionError && (
            <p role="alert" className="mt-2 text-xs font-medium text-destructive">
              {actionError === 'reply' ? t('replyFailed') : t('deleteCommentFailed')}
            </p>
          )}
        </div>
      </div>
    </m.div>
  );
}

// ============================================================================
// COMMENT THREAD (top-level comments with nested replies)
// ============================================================================

interface CommentThreadProps {
  comments: CommentNode[];
  postId: string;
  /** Closed posts accept no new replies. */
  isClosed?: boolean;
  onCommentAdded: () => void;
}

export function CommentThread({
  comments,
  postId,
  isClosed = false,
  onCommentAdded,
}: CommentThreadProps) {
  const { session, status } = useSession();
  const canReply = status === 'authenticated' && !isClosed;
  const currentUserId = session?.user?.id ?? null;

  // Separate top-level from replies (top-level has no parent)
  const topLevel = comments.filter((c) => c.parent === null);

  if (topLevel.length === 0) {
    return (
      <div className="text-center py-8">
        <MessageSquare className="size-10 mx-auto text-muted-foreground mb-3" />
        <p className="text-sm text-muted-foreground">
          No comments yet. Be the first to share your thoughts!
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-1 divide-y divide-border/30">
      {topLevel.map((comment) => (
        <CommentWithReplies
          key={comment.id}
          comment={comment}
          postId={postId}
          canReply={canReply}
          currentUserId={currentUserId}
          onCommentAdded={onCommentAdded}
        />
      ))}
    </div>
  );
}

// ============================================================================
// COMMENT WITH COLLAPSIBLE REPLIES
// ============================================================================

interface CommentWithRepliesProps {
  comment: CommentNode;
  postId: string;
  canReply: boolean;
  currentUserId: string | null;
  onCommentAdded: () => void;
}

function CommentWithReplies({
  comment,
  postId,
  canReply,
  currentUserId,
  onCommentAdded,
}: CommentWithRepliesProps) {
  const COLLAPSE_THRESHOLD = 3;
  const [expanded, setExpanded] = useState(false);
  const replies = comment.replies ?? [];
  const hasMany = replies.length > COLLAPSE_THRESHOLD;
  const visibleReplies = expanded || !hasMany ? replies : replies.slice(0, COLLAPSE_THRESHOLD);

  return (
    <div>
      <SingleComment
        comment={comment}
        postId={postId}
        canReply={canReply}
        currentUserId={currentUserId}
        onCommentAdded={onCommentAdded}
      />

      {visibleReplies.map((reply) => (
        <SingleComment
          key={reply.id}
          comment={reply}
          postId={postId}
          isReply
          canReply={canReply}
          currentUserId={currentUserId}
          onCommentAdded={onCommentAdded}
        />
      ))}

      {hasMany && (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="ml-12 flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded"
        >
          {expanded ? (
            <>
              <ChevronUp className="size-3" />
              Hide {replies.length - COLLAPSE_THRESHOLD} replies
            </>
          ) : (
            <>
              <ChevronDown className="size-3" />
              Show {replies.length - COLLAPSE_THRESHOLD} more replies
            </>
          )}
        </button>
      )}
    </div>
  );
}
