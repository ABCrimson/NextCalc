/**
 * Bounds for limit/offset list arguments.
 *
 * The comment and forum list resolvers (Query.comments, Query.forumPosts,
 * ForumPost.comments, Comment.replies) cap their page at MAX_PAGE_SIZE rows
 * and clamp a negative offset to 0, so a request such as
 * `comments(limit: 1000000)` cannot load an unbounded result.
 */

export const MAX_PAGE_SIZE = 100;

/** Clamps `limit` to 1..MAX_PAGE_SIZE (default `defaultLimit`) and `offset` to >= 0. */
export function pageBounds(
  args: { limit?: number | null; offset?: number | null },
  defaultLimit = 20,
): { limit: number; offset: number } {
  return {
    limit: Math.min(Math.max(args.limit ?? defaultLimit, 1), MAX_PAGE_SIZE),
    offset: Math.max(args.offset ?? 0, 0),
  };
}
