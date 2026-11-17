/**
 * User Resolvers
 *
 * Handles user-related queries and field resolvers.
 */

import type { User } from '@nextcalc/database';
import type { GraphQLContext } from '../../lib/context';
import { ForbiddenError, NotFoundError } from '../../lib/errors';

/** Largest page a list field on User returns, whatever `limit` asks for. */
const MAX_PAGE_SIZE = 100;

/** Clamps `limit` to 1..MAX_PAGE_SIZE and `offset` to 0 or more. */
function pageArgs(args: { limit?: number; offset?: number }): { take: number; skip: number } {
  return {
    take: Math.min(Math.max(args.limit ?? 20, 1), MAX_PAGE_SIZE),
    skip: Math.max(args.offset ?? 0, 0),
  };
}

/** Whether the viewer may read private fields of `parent`: the user themself or an admin. */
function isSelfOrAdmin(parent: User, context: GraphQLContext): boolean {
  return context.user?.id === parent.id || context.user?.role === 'ADMIN';
}

export const userResolvers = {
  Query: {
    /**
     * Get currently authenticated user
     */
    me: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      if (!context.user) {
        return null;
      }
      return context.user;
    },

    /**
     * Get user by ID
     * Only admins or the user themselves can view full profile
     */
    user: async (_parent: unknown, args: { id: string }, context: GraphQLContext) => {
      const requestingUser = context.user;

      const user = await context.prisma.user.findUnique({
        where: { id: args.id },
      });

      if (!user) {
        throw new NotFoundError('User', args.id);
      }

      // Only allow viewing if:
      // 1. Requesting user is an admin
      // 2. Requesting user is viewing their own profile
      if (requestingUser?.role === 'ADMIN' || requestingUser?.id === args.id) {
        return user;
      }

      throw new ForbiddenError('You do not have permission to view this user');
    },
  },

  User: {
    /**
     * Email address, readable only by the user themself and by admins. A User
     * is reachable from public author edges (forum posts, comments, public
     * worksheets), so everyone else gets null.
     */
    email: (parent: User, _args: unknown, context: GraphQLContext) =>
      isSelfOrAdmin(parent, context) ? parent.email : null,

    /**
     * Get user's worksheets with optional filtering.
     *
     * The `limit`/`offset`/`visibility` args are schema-default-filled
     * (limit: Int = 20, offset: Int = 0), so "default args" means the
     * caller didn't override any of them. That path is batched via the
     * worksheetsByUserId DataLoader (N+1 prevention when resolving many
     * User.worksheets fields, e.g. a forum author list). Custom args
     * (explicit pagination or an explicit visibility filter) fall back to
     * a direct, per-call Prisma query since those can't be batched behind
     * a single DataLoader key without losing correctness.
     */
    worksheets: async (
      parent: User,
      args: {
        limit?: number;
        offset?: number;
        visibility?: 'PRIVATE' | 'UNLISTED' | 'PUBLIC';
      },
      context: GraphQLContext,
    ) => {
      const isOwnerOrAdmin = isSelfOrAdmin(parent, context);

      const usesDefaultArgs =
        (args.limit ?? 20) === 20 && (args.offset ?? 0) === 0 && !args.visibility;

      if (usesDefaultArgs) {
        const scope = isOwnerOrAdmin ? 'all' : 'public';
        return context.loaders.worksheetsByUserId.load(`${parent.id}:${scope}`);
      }

      // Build where clause based on visibility and permissions
      const where: {
        userId: string;
        deletedAt: null;
        visibility?: 'PRIVATE' | 'UNLISTED' | 'PUBLIC';
      } = {
        userId: parent.id,
        deletedAt: null,
      };

      // If not the owner or admin, only show PUBLIC worksheets
      if (!isOwnerOrAdmin) {
        where.visibility = 'PUBLIC';
      } else if (args.visibility) {
        where.visibility = args.visibility;
      }

      return context.prisma.worksheet.findMany({
        where,
        ...pageArgs(args),
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      });
    },

    /**
     * Get user's folders (batched via DataLoader — no pagination args on
     * this field, so it's always eligible for batching). Folders are private:
     * a User is reachable from public edges (worksheet and forum authors), so
     * the list is empty unless the viewer is that user or an admin.
     */
    folders: async (parent: User, _args: unknown, context: GraphQLContext) => {
      if (!isSelfOrAdmin(parent, context)) return [];
      return context.loaders.foldersByUserId.load(parent.id);
    },

    /**
     * Get total worksheet count
     */
    worksheetCount: async (parent: User, _args: unknown, context: GraphQLContext) => {
      return context.prisma.worksheet.count({
        where: {
          userId: parent.id,
          deletedAt: null,
        },
      });
    },

    /**
     * Get user's forum posts. Default-args path is batched via the
     * forumPostsByUserId DataLoader; custom limit/offset falls back to a
     * direct query (see worksheets() above for the same rationale).
     */
    forumPosts: async (
      parent: User,
      args: { limit?: number; offset?: number },
      context: GraphQLContext,
    ) => {
      const usesDefaultArgs = (args.limit ?? 20) === 20 && (args.offset ?? 0) === 0;

      if (usesDefaultArgs) {
        return context.loaders.forumPostsByUserId.load(parent.id);
      }

      return context.prisma.forumPost.findMany({
        where: {
          userId: parent.id,
          deletedAt: null,
        },
        ...pageArgs(args),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
    },

    /**
     * Number of the user's forum posts that are not deleted.
     */
    forumPostCount: async (parent: User, _args: unknown, context: GraphQLContext) => {
      return context.prisma.forumPost.count({
        where: { userId: parent.id, deletedAt: null },
      });
    },

    /**
     * Upvotes received on the user's forum posts that are not deleted. Upvote
     * is polymorphic (targetId + targetType, no foreign key), so one typed raw
     * query joins it to forum_posts; Prisma binds `parent.id` as a parameter.
     */
    totalUpvotes: async (parent: User, _args: unknown, context: GraphQLContext) => {
      const rows = await context.prisma.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total
        FROM upvotes u JOIN forum_posts p ON p.id = u."targetId"
        WHERE u."targetType" = 'POST' AND p."userId" = ${parent.id} AND p."deletedAt" IS NULL
      `;
      return rows[0]?.total ?? 0;
    },
  },
};
