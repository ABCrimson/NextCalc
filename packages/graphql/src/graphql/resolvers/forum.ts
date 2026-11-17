/**
 * Forum Post Resolvers
 *
 * Handles forum post CRUD operations with soft delete support.
 */

import type { ForumPost, Prisma } from '@nextcalc/database';
import type { GraphQLResolveInfo } from 'graphql';
import { markFirstView } from '../../lib/cache';
import { setCacheHint } from '../../lib/cache-control';
import type { GraphQLContext } from '../../lib/context';
import { requireAuth, requireOwnership } from '../../lib/context';
import {
  buildConnection,
  buildCursorParams,
  type CursorPaginationArgs,
} from '../../lib/cursor-pagination';
import { NotFoundError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { createForumPostSchema, updateForumPostSchema, validate } from '../../lib/validation';
import { pageBounds } from './page-bounds';

/** GraphQL `enum ForumSort`: the order of Query.forumPosts. */
type ForumSort = 'HOT' | 'NEW' | 'TOP';

/**
 * ILIKE pattern that matches `term` anywhere, with the LIKE wildcards `%`
 * and `_` and the escape character `\` taken literally.
 */
function containsPattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, '\\$&')}%`;
}

/**
 * One page of forum posts ranked by TOP or HOT over the whole filtered set.
 *
 * Upvotes live in the polymorphic `upvotes` table (no foreign key) and the
 * ranking needs them for every candidate row, so one raw query selects the
 * page of ids and Prisma loads those rows. Pinned posts come first. TOP
 * orders by upvote count; HOT by
 * (upvotes + 0.5 * comments) / (max(1, age in hours) + 2) ^ 1.5.
 * Ties fall to the newest post, then to id, so pages never overlap.
 * `createdAt` is a UTC `timestamp`, so the age is measured from `now()` in UTC.
 */
async function rankedForumPosts(
  context: GraphQLContext,
  args: {
    sort: Exclude<ForumSort, 'NEW'>;
    limit: number;
    offset: number;
    tags?: string[];
    searchQuery?: string;
  },
): Promise<ForumPost[]> {
  const tags = args.tags?.length ? args.tags : null;
  const pattern = args.searchQuery ? containsPattern(args.searchQuery) : null;

  const rows = await context.prisma.$queryRaw<{ id: string }[]>`
    SELECT p.id
    FROM forum_posts p
    CROSS JOIN LATERAL (
      SELECT count(*)::float8 AS n FROM upvotes u
      WHERE u."targetId" = p.id AND u."targetType" = 'POST'
    ) up
    CROSS JOIN LATERAL (
      SELECT count(*)::float8 AS n FROM comments c
      WHERE c."postId" = p.id AND c."deletedAt" IS NULL
    ) cm
    WHERE p."deletedAt" IS NULL
      AND (${tags}::text[] IS NULL OR p.tags && ${tags}::text[])
      AND (${pattern}::text IS NULL OR p.title ILIKE ${pattern} OR p.content ILIKE ${pattern})
    ORDER BY
      p."isPinned" DESC,
      CASE WHEN ${args.sort}::text = 'TOP' THEN up.n
        ELSE (up.n + 0.5 * cm.n) / power(
          greatest(1, extract(epoch FROM (now() AT TIME ZONE 'UTC') - p."createdAt")::float8 / 3600) + 2,
          1.5
        )
      END DESC,
      p."createdAt" DESC,
      p.id DESC
    LIMIT ${args.limit} OFFSET ${args.offset}
  `;

  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const posts = await context.prisma.forumPost.findMany({
    where: { id: { in: ids }, deletedAt: null },
  });
  const byId = new Map(posts.map((post) => [post.id, post]));
  // A post deleted between the two queries is dropped, not returned as null.
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export const forumResolvers = {
  Query: {
    forumPost: async (_parent: unknown, args: { id: string }, context: GraphQLContext) => {
      const post = await context.prisma.forumPost.findUnique({
        where: { id: args.id },
      });

      if (!post || post.deletedAt) {
        throw new NotFoundError('ForumPost', args.id);
      }

      // Count one view per viewer (user id, else client IP) per day. The
      // write is awaited: a serverless instance may freeze once the response
      // is sent, dropping a write still in flight. A failed increment is
      // logged and never fails the read. A read with no viewer identity
      // (apps/web SSR/RSC SchemaLink contexts carry no user and no IP) is not
      // counted; the browser fetch counts it.
      const viewer = context.user?.id ?? context.req.ip;
      if (viewer && (await markFirstView(`view:post:${args.id}:${viewer}`))) {
        try {
          await context.prisma.forumPost.update({
            where: { id: args.id },
            data: { views: { increment: 1 } },
          });
        } catch (error) {
          logger.error('Forum post view increment failed', {
            postId: args.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      return post;
    },

    forumPosts: async (
      _parent: unknown,
      args: {
        limit?: number;
        offset?: number;
        tags?: string[];
        searchQuery?: string;
        sort?: ForumSort;
      },
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ) => {
      // Public listing, same for every viewer — cache briefly. Shorter than
      // the worksheet gallery since forum activity (new posts/comments)
      // changes the list more frequently.
      setCacheHint(info, { maxAge: 30, scope: 'PUBLIC' });

      const { limit, offset } = pageBounds(args);
      const sort = args.sort ?? 'NEW';

      const where: Prisma.ForumPostWhereInput = { deletedAt: null };

      if (args.tags?.length) {
        where.tags = { hasSome: args.tags };
      }

      if (args.searchQuery) {
        where.OR = [
          { title: { contains: args.searchQuery, mode: 'insensitive' } },
          { content: { contains: args.searchQuery, mode: 'insensitive' } },
        ];
      }

      const [totalCount, posts] = await Promise.all([
        context.prisma.forumPost.count({ where }),
        sort === 'NEW'
          ? context.prisma.forumPost.findMany({
              where,
              take: limit,
              skip: offset,
              orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
            })
          : rankedForumPosts(context, { ...args, sort, limit, offset }),
      ]);

      return {
        nodes: posts,
        pageInfo: {
          hasNextPage: offset + limit < totalCount,
          hasPreviousPage: offset > 0,
          totalCount,
          currentPage: Math.floor(offset / limit) + 1,
          totalPages: Math.ceil(totalCount / limit),
        },
      };
    },

    /**
     * Cursor-paginated forum posts (Relay-style)
     */
    forumPostsConnection: async (
      _parent: unknown,
      args: CursorPaginationArgs & {
        tags?: string[];
        searchQuery?: string;
      },
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ) => {
      setCacheHint(info, { maxAge: 30, scope: 'PUBLIC' });

      const where: Prisma.ForumPostWhereInput = { deletedAt: null };

      if (args.tags?.length) {
        where.tags = { hasSome: args.tags };
      }

      if (args.searchQuery) {
        where.OR = [
          { title: { contains: args.searchQuery, mode: 'insensitive' } },
          { content: { contains: args.searchQuery, mode: 'insensitive' } },
        ];
      }

      const params = buildCursorParams(args);

      const [items, totalCount] = await Promise.all([
        context.prisma.forumPost.findMany({
          where,
          take: params.take,
          skip: params.skip,
          ...(params.cursor ? { cursor: params.cursor } : {}),
          orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        }),
        context.prisma.forumPost.count({ where }),
      ]);

      return buildConnection(items, params, totalCount);
    },
  },

  Mutation: {
    createForumPost: async (
      _parent: unknown,
      args: { input: { title: string; content: string; tags: string[] } },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);
      const input = validate(createForumPostSchema, args.input);

      return context.prisma.forumPost.create({
        data: {
          title: input.title,
          content: input.content,
          tags: input.tags,
          userId: user.id,
        },
      });
    },

    updateForumPost: async (
      _parent: unknown,
      args: { id: string; input: { title?: string; content?: string; tags?: string[] } },
      context: GraphQLContext,
    ) => {
      requireAuth(context);
      const input = validate(updateForumPostSchema, args.input);

      const post = await context.prisma.forumPost.findUnique({
        where: { id: args.id },
      });

      if (!post || post.deletedAt) {
        throw new NotFoundError('ForumPost', args.id);
      }

      requireOwnership(context, post.userId);

      return context.prisma.forumPost.update({
        where: { id: args.id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
          ...(input.tags !== undefined ? { tags: input.tags } : {}),
        },
      });
    },

    deleteForumPost: async (_parent: unknown, args: { id: string }, context: GraphQLContext) => {
      const user = requireAuth(context);

      const post = await context.prisma.forumPost.findUnique({
        where: { id: args.id },
      });

      if (!post || post.deletedAt) {
        throw new NotFoundError('ForumPost', args.id);
      }

      requireOwnership(context, post.userId);

      await context.prisma.forumPost.update({
        where: { id: args.id },
        data: { deletedAt: new Date() },
      });

      // Audit log runs in parallel with any other post-mutation work
      await context.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'delete',
          entity: 'forumPost',
          entityId: args.id,
          metadata: { title: post.title },
        },
      });

      return true;
    },
  },

  ForumPost: {
    user: async (parent: ForumPost, _args: unknown, context: GraphQLContext) => {
      return context.loaders.userById.load(parent.userId);
    },

    /**
     * Top-level comments for a post. Default-args path is batched via the
     * commentsByPostId DataLoader (prevents N+1 when resolving comments for
     * many posts, e.g. a forum listing); custom limit/offset falls back to
     * a direct query since per-call pagination can't be batched behind a
     * single DataLoader key without losing correctness.
     */
    comments: async (
      parent: ForumPost,
      args: { limit?: number; offset?: number },
      context: GraphQLContext,
    ) => {
      const usesDefaultArgs = (args.limit ?? 20) === 20 && (args.offset ?? 0) === 0;

      if (usesDefaultArgs) {
        return context.loaders.commentsByPostId.load(parent.id);
      }

      const { limit, offset } = pageBounds(args);
      return context.prisma.comment.findMany({
        where: {
          postId: parent.id,
          parentId: null, // Top-level comments only
          deletedAt: null,
        },
        take: limit,
        skip: offset,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
    },

    commentCount: async (parent: ForumPost, _args: unknown, context: GraphQLContext) => {
      return context.loaders.commentCountByPostId.load(parent.id);
    },

    upvoteCount: async (parent: ForumPost, _args: unknown, context: GraphQLContext) => {
      return context.loaders.upvoteCountByTargetId.load(parent.id);
    },

    hasUpvoted: async (parent: ForumPost, _args: unknown, context: GraphQLContext) => {
      if (!context.user) return false;
      return context.loaders.hasUpvoted.load(`${context.user.id}:${parent.id}:POST`);
    },
  },
};
