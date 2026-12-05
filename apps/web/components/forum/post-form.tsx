'use client';

/**
 * Forum Post Creation Form
 *
 * Form for creating new forum posts.
 * Uses an Apollo Client mutation (typed by the generated document) that
 * evicts every cached forumPosts list variant, so any list refetches on its
 * next mount, and clears the form and redirects on success. GraphQL
 * errors from the server are shown verbatim; transport failures (server error
 * response, unreachable API) show the demo-mode notice.
 */

import { CombinedGraphQLErrors } from '@apollo/client';
import { AlertCircle, Hash, Loader2, Send } from 'lucide-react';
import { m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useCallback, useLayoutEffect, useState } from 'react';
import { getTagStyle, TAGS } from '@/components/forum/forum-shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useRouter } from '@/i18n/navigation';
import { CREATE_FORUM_POST_MUTATION } from '@/lib/graphql/forum-operations';
import { usePendingMutation } from '@/lib/hooks/use-pending-mutation';
import { cn } from '@/lib/utils';

export function PostForm() {
  const router = useRouter();
  const t = useTranslations('forum');

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [createPost, { pending }] = usePendingMutation(CREATE_FORUM_POST_MUTATION, {
    // Drops every cached forumPosts variant (tag and search keyArgs included),
    // active or not, so each list refetches on its next mount.
    update(cache, { data }) {
      if (!data?.createForumPost) return;
      cache.evict({ id: 'ROOT_QUERY', fieldName: 'forumPosts' });
      cache.gc();
    },
    onCompleted(data) {
      // Activity keeps this page mounted, so Back would offer the published post again: start the next one empty.
      setTitle('');
      setContent('');
      setSelectedTags([]);
      setValidationError(null);
      router.push(`/forum/${data.createForumPost.id}`);
    },
    onError(error) {
      // Server-side GraphQL errors carry a user-facing message; anything else
      // (HTTP 5xx, unreachable API) means the backend is unavailable.
      setValidationError(CombinedGraphQLErrors.is(error) ? error.message : t('postFormDemoMode'));
    },
  });

  const toggleTag = useCallback((tagName: string) => {
    setSelectedTags((prev) =>
      prev.includes(tagName) ? prev.filter((t) => t !== tagName) : [...prev, tagName],
    );
  }, []);

  // Activity hides this page instead of unmounting it: clear the error so it is not shown again on return. The draft stays.
  useLayoutEffect(() => () => setValidationError(null), []);

  const handleSubmit = useCallback(() => {
    setValidationError(null);

    if (!title.trim()) {
      setValidationError('Title is required');
      return;
    }
    if (title.trim().length < 5) {
      setValidationError('Title must be at least 5 characters');
      return;
    }
    if (!content.trim()) {
      setValidationError('Content is required');
      return;
    }
    if (content.trim().length < 10) {
      setValidationError('Content must be at least 10 characters');
      return;
    }
    if (selectedTags.length === 0) {
      setValidationError('Select at least one tag');
      return;
    }

    createPost({
      variables: {
        input: {
          title: title.trim(),
          content: content.trim(),
          tags: selectedTags,
        },
      },
    });
  }, [title, content, selectedTags, createPost]);

  return (
    <m.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="rounded-2xl border border-border p-6 space-y-5 bg-card"
    >
      <div className="space-y-2">
        <Label htmlFor="post-title" className="text-foreground">
          Title
        </Label>
        <Input
          id="post-title"
          placeholder="What's on your mind?"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="bg-card"
          maxLength={200}
        />
        <p className="text-[10px] text-muted-foreground text-right">{title.length}/200</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="post-content" className="text-foreground">
          Content
        </Label>
        <Textarea
          id="post-content"
          placeholder="Share your question, idea, or discovery. You can use markdown for formatting."
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="min-h-[160px] bg-card"
          rows={6}
        />
      </div>

      <div className="space-y-2">
        <Label className="text-foreground flex items-center gap-1.5">
          <Hash className="size-3.5 text-muted-foreground" />
          Tags
        </Label>
        <div className="flex flex-wrap gap-2">
          {TAGS.map((tag) => {
            const isSelected = selectedTags.includes(tag.name);
            return (
              <button
                key={tag.name}
                type="button"
                onClick={() => toggleTag(tag.name)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all',
                  'border bg-linear-to-r/oklab',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  getTagStyle(tag.name),
                  isSelected && 'ring-2 ring-white/20 scale-105',
                )}
              >
                #{tag.name}
              </button>
            );
          })}
        </div>
        {selectedTags.length > 0 && (
          <p className="text-[10px] text-muted-foreground">Selected: {selectedTags.join(', ')}</p>
        )}
      </div>

      {validationError && (
        <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded-lg px-3 py-2">
          <AlertCircle className="size-4 shrink-0" />
          {validationError}
        </div>
      )}

      <div className="flex justify-end gap-3 pt-2">
        <Button variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button
          onClick={handleSubmit}
          disabled={pending}
          className="gap-2 bg-linear-to-r/oklab from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          Publish Post
        </Button>
      </div>
    </m.div>
  );
}
