/**
 * Modern Worksheet Resolvers for Apollo Server v5
 *
 * Handles worksheet CRUD operations, sharing, and real-time subscriptions.
 * Features:
 * - Proper authorization with custom error classes
 * - Cache invalidation strategies
 * - Real-time subscriptions via PubSub
 * - Enhanced error handling and logging
 */

import type {
  Prisma,
  SharePermission,
  User,
  Worksheet,
  WorksheetShare,
  WorksheetVisibility,
} from '@nextcalc/database';
import type { GraphQLResolveInfo } from 'graphql';
import { withFilter } from 'graphql-subscriptions';
import { markFirstView } from '../../lib/cache';
import { setCacheHint } from '../../lib/cache-control';
import type { GraphQLContext } from '../../lib/context';
import { requireAuth, requireOwnership } from '../../lib/context';
import {
  buildConnection,
  buildCursorParams,
  type CursorPaginationArgs,
} from '../../lib/cursor-pagination';
import {
  AuthenticationError,
  ConflictError,
  ForbiddenError,
  isUniqueViolation,
  NotFoundError,
} from '../../lib/errors';
import {
  publishUserWorksheetsChanged,
  publishWorksheetUpdate,
  pubsub,
  subscriptionChannels,
  subscriptionFilters,
} from '../../lib/subscription';
import {
  createWorksheetSchema,
  shareWorksheetSchema,
  updateWorksheetSchema,
  validate,
} from '../../lib/validation';

/** Event published on a worksheet's update channel. */
export interface WorksheetUpdatedPayload {
  worksheetUpdated: Worksheet;
  worksheetId: string;
}

/** The fields of a worksheet that decide who may read it. */
type WorksheetAccessFields = Pick<Worksheet, 'id' | 'userId' | 'visibility'>;

/** True when the viewer owns the row or is an admin. */
const isOwnerOrAdmin = (viewer: User | null, ownerId: string): boolean =>
  viewer !== null && (viewer.id === ownerId || viewer.role === 'ADMIN');

/** The fields of a share that decide whom it grants what. */
type ShareGrant = Pick<WorksheetShare, 'sharedWith' | 'permission'>;

/**
 * A share names its recipient by email or by user id. Emails are stored and
 * compared lowercased; user ids are kept exactly as given.
 */
const normalizeRecipient = (sharedWith: string): string =>
  sharedWith.includes('@') ? sharedWith.toLowerCase() : sharedWith;

/** True when the share names the viewer, by user id or by email. */
const shareNamesViewer = (share: ShareGrant, viewer: User): boolean =>
  share.sharedWith === viewer.id ||
  normalizeRecipient(share.sharedWith) === viewer.email.toLowerCase();

/**
 * The viewer's share on the worksheet, if any. `shares` is the worksheet's
 * share list when the caller already loaded it; otherwise it is fetched.
 */
async function findViewerShare(
  worksheetId: string,
  context: GraphQLContext,
  shares?: ReadonlyArray<ShareGrant>,
): Promise<ShareGrant | undefined> {
  const viewer = context.user;
  if (!viewer) return undefined;
  const list =
    shares ??
    (await context.prisma.worksheetShare.findMany({
      where: { worksheetId },
      select: { sharedWith: true, permission: true },
    }));
  return list.find((share) => shareNamesViewer(share, viewer));
}

/**
 * The read rule shared by Query.worksheet and Subscription.worksheetUpdated:
 * PUBLIC and UNLISTED worksheets are readable by anyone; PRIVATE ones only by
 * the owner, an admin, or a viewer named by a share on the worksheet. The
 * share lookup runs only when the cheaper checks fail.
 */
async function canReadWorksheet(
  worksheet: WorksheetAccessFields,
  context: GraphQLContext,
  shares?: ReadonlyArray<ShareGrant>,
): Promise<boolean> {
  if (worksheet.visibility === 'PUBLIC' || worksheet.visibility === 'UNLISTED') return true;
  const viewer = context.user;
  if (!viewer) return false;
  if (isOwnerOrAdmin(viewer, worksheet.userId)) return true;
  return (await findViewerShare(worksheet.id, context, shares)) !== undefined;
}

/**
 * Throws NotFoundError unless `folderId` names a folder the user owns.
 * A foreign folder reads as missing so its existence is not disclosed.
 */
async function requireOwnFolder(context: GraphQLContext, folderId: string, userId: string) {
  const folder = await context.prisma.folder.findUnique({ where: { id: folderId } });
  if (!folder || folder.userId !== userId) {
    throw new NotFoundError('Folder', folderId);
  }
}

export const worksheetResolvers = {
  Query: {
    /**
     * Get worksheet by ID
     * Checks visibility and sharing permissions
     */
    worksheet: async (_parent: unknown, args: { id: string }, context: GraphQLContext) => {
      const worksheet = await context.prisma.worksheet.findUnique({
        where: { id: args.id },
        include: {
          user: true,
          shares: true,
        },
      });

      if (!worksheet || worksheet.deletedAt) {
        throw new NotFoundError('Worksheet', args.id);
      }

      if (!(await canReadWorksheet(worksheet, context, worksheet.shares))) {
        throw new ForbiddenError('You do not have permission to access this worksheet');
      }

      return worksheet;
    },

    /**
     * Get paginated worksheets with filtering
     */
    worksheets: async (
      _parent: unknown,
      args: {
        limit?: number;
        offset?: number;
        visibility?: WorksheetVisibility;
        userId?: string;
        folderId?: string;
        searchQuery?: string;
      },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);
      const limit = Math.min(Math.max(args.limit ?? 20, 1), 100);
      const offset = Math.max(args.offset ?? 0, 0);

      // Prevent accessing other users' private worksheets
      const targetUserId = args.userId || user.id;
      if (targetUserId !== user.id && user.role !== 'ADMIN') {
        // Non-admins can only see their own worksheets
        throw new ForbiddenError("You do not have permission to access other users' worksheets");
      }

      // Build where clause
      const where: Prisma.WorksheetWhereInput = {
        deletedAt: null,
        userId: targetUserId,
      };

      if (args.visibility) {
        where.visibility = args.visibility;
      }

      if (args.folderId) {
        where.folderId = args.folderId;
      }

      if (args.searchQuery) {
        where.OR = [
          { title: { contains: args.searchQuery, mode: 'insensitive' } },
          { description: { contains: args.searchQuery, mode: 'insensitive' } },
        ];
      }

      // Get total count and worksheets in parallel
      const [totalCount, worksheets] = await Promise.all([
        context.prisma.worksheet.count({ where }),
        context.prisma.worksheet.findMany({
          where,
          take: limit,
          skip: offset,
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        }),
      ]);

      return {
        nodes: worksheets,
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
     * Get public worksheets (gallery view)
     */
    publicWorksheets: async (
      _parent: unknown,
      args: {
        limit?: number;
        offset?: number;
        searchQuery?: string;
      },
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ) => {
      // Public gallery listing — same response for every viewer, safe to
      // cache at the shared/CDN level for a short window.
      setCacheHint(info, { maxAge: 60, scope: 'PUBLIC' });

      const limit = Math.min(Math.max(args.limit ?? 20, 1), 100);
      const offset = Math.max(args.offset ?? 0, 0);

      const where: Prisma.WorksheetWhereInput = {
        deletedAt: null,
        visibility: 'PUBLIC',
      };

      if (args.searchQuery) {
        where.OR = [
          { title: { contains: args.searchQuery, mode: 'insensitive' } },
          { description: { contains: args.searchQuery, mode: 'insensitive' } },
        ];
      }

      const [totalCount, worksheets] = await Promise.all([
        context.prisma.worksheet.count({ where }),
        context.prisma.worksheet.findMany({
          where,
          take: limit,
          skip: offset,
          orderBy: [{ views: 'desc' }, { updatedAt: 'desc' }, { id: 'desc' }],
        }),
      ]);

      return {
        nodes: worksheets,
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
     * Cursor-paginated worksheets with filtering (Relay-style)
     */
    worksheetsConnection: async (
      _parent: unknown,
      args: CursorPaginationArgs & {
        visibility?: WorksheetVisibility;
        userId?: string;
        folderId?: string;
        searchQuery?: string;
      },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);

      // Prevent accessing other users' private worksheets
      const targetUserId = args.userId || user.id;
      if (targetUserId !== user.id && user.role !== 'ADMIN') {
        throw new ForbiddenError("You do not have permission to access other users' worksheets");
      }

      const where: Prisma.WorksheetWhereInput = {
        deletedAt: null,
        userId: targetUserId,
      };

      if (args.visibility) {
        where.visibility = args.visibility;
      }

      if (args.folderId) {
        where.folderId = args.folderId;
      }

      if (args.searchQuery) {
        where.OR = [
          { title: { contains: args.searchQuery, mode: 'insensitive' } },
          { description: { contains: args.searchQuery, mode: 'insensitive' } },
        ];
      }

      const params = buildCursorParams(args);

      const [items, totalCount] = await Promise.all([
        context.prisma.worksheet.findMany({
          where,
          take: params.take,
          skip: params.skip,
          ...(params.cursor ? { cursor: params.cursor } : {}),
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          include: { user: true, folder: true },
        }),
        context.prisma.worksheet.count({ where }),
      ]);

      return buildConnection(items, params, totalCount);
    },

    /**
     * Cursor-paginated public worksheets (Relay-style)
     */
    publicWorksheetsConnection: async (
      _parent: unknown,
      args: CursorPaginationArgs & {
        searchQuery?: string;
      },
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ) => {
      // Public gallery listing — same response for every viewer, safe to
      // cache at the shared/CDN level for a short window.
      setCacheHint(info, { maxAge: 60, scope: 'PUBLIC' });

      const where: Prisma.WorksheetWhereInput = {
        deletedAt: null,
        visibility: 'PUBLIC',
      };

      if (args.searchQuery) {
        where.OR = [
          { title: { contains: args.searchQuery, mode: 'insensitive' } },
          { description: { contains: args.searchQuery, mode: 'insensitive' } },
        ];
      }

      const params = buildCursorParams(args);

      const [items, totalCount] = await Promise.all([
        context.prisma.worksheet.findMany({
          where,
          take: params.take,
          skip: params.skip,
          ...(params.cursor ? { cursor: params.cursor } : {}),
          orderBy: [{ views: 'desc' }, { updatedAt: 'desc' }, { id: 'desc' }],
          include: { user: true },
        }),
        context.prisma.worksheet.count({ where }),
      ]);

      return buildConnection(items, params, totalCount);
    },
  },

  Mutation: {
    /**
     * Create a new worksheet
     */
    createWorksheet: async (
      _parent: unknown,
      args: {
        input: {
          title: string;
          description?: string;
          content: unknown;
          visibility?: WorksheetVisibility;
          folderId?: string;
        };
      },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);
      const input = validate(createWorksheetSchema, args.input);

      if (input.folderId) {
        await requireOwnFolder(context, input.folderId, user.id);
      }

      const worksheet = await context.prisma.worksheet.create({
        data: {
          title: input.title,
          ...(input.description !== undefined ? { description: input.description } : {}),
          content: input.content as object,
          visibility: input.visibility || 'PRIVATE',
          ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
          userId: user.id,
        },
      });

      // Publish subscription event (lightweight — only the created worksheet)
      await publishUserWorksheetsChanged(user.id, [worksheet]);

      return worksheet;
    },

    /**
     * Update worksheet. The owner and admins may change any field; a viewer
     * holding an EDIT share may change the title, description and content,
     * while visibility and folder stay with the owner.
     */
    updateWorksheet: async (
      _parent: unknown,
      args: {
        id: string;
        input: {
          title?: string;
          description?: string;
          content?: unknown;
          visibility?: WorksheetVisibility;
          folderId?: string;
        };
      },
      context: GraphQLContext,
    ) => {
      const viewer = requireAuth(context);
      const input = validate(updateWorksheetSchema, args.input);

      const worksheet = await context.prisma.worksheet.findUnique({
        where: { id: args.id },
      });

      if (!worksheet || worksheet.deletedAt) {
        throw new NotFoundError('Worksheet', args.id);
      }

      if (!isOwnerOrAdmin(viewer, worksheet.userId)) {
        const share = await findViewerShare(worksheet.id, context);
        if (share?.permission !== 'EDIT') {
          throw new ForbiddenError('You do not have permission to edit this worksheet');
        }
        if (input.visibility !== undefined || input.folderId !== undefined) {
          throw new ForbiddenError('Only the owner can change visibility or folder');
        }
      }

      // The target folder must belong to the worksheet's owner (an admin
      // moving someone's worksheet moves it within that owner's folders).
      // A null folderId moves the worksheet to the root and needs no check.
      if (input.folderId) {
        await requireOwnFolder(context, input.folderId, worksheet.userId);
      }

      const updated = await context.prisma.worksheet.update({
        where: { id: args.id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.content !== undefined ? { content: input.content as object } : {}),
          ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
          ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
          // Optimistic-concurrency revision — schema documents version as
          // "incremented on every update" (matches the web server action).
          version: { increment: 1 },
        },
      });

      // Publish subscription event for real-time updates
      await publishWorksheetUpdate(args.id, updated);

      return updated;
    },

    /**
     * Delete worksheet (soft delete)
     */
    deleteWorksheet: async (_parent: unknown, args: { id: string }, context: GraphQLContext) => {
      const user = requireAuth(context);

      const worksheet = await context.prisma.worksheet.findUnique({
        where: { id: args.id },
      });

      if (!worksheet || worksheet.deletedAt) {
        throw new NotFoundError('Worksheet', args.id);
      }

      requireOwnership(context, worksheet.userId);

      await context.prisma.worksheet.update({
        where: { id: args.id },
        data: { deletedAt: new Date() },
      });

      await context.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'delete',
          entity: 'worksheet',
          entityId: args.id,
          metadata: { title: worksheet.title },
        },
      });

      return true;
    },

    /**
     * Share worksheet with another user
     */
    shareWorksheet: async (
      _parent: unknown,
      args: {
        input: {
          worksheetId: string;
          sharedWith: string;
          permission?: SharePermission;
        };
      },
      context: GraphQLContext,
    ) => {
      requireAuth(context);
      const input = validate(shareWorksheetSchema, args.input);

      const worksheet = await context.prisma.worksheet.findUnique({
        where: { id: input.worksheetId },
      });

      if (!worksheet || worksheet.deletedAt) {
        throw new NotFoundError('Worksheet', input.worksheetId);
      }

      requireOwnership(context, worksheet.userId);

      try {
        return await context.prisma.worksheetShare.create({
          data: {
            worksheetId: input.worksheetId,
            sharedWith: normalizeRecipient(input.sharedWith),
            permission: input.permission || 'VIEW',
          },
          include: {
            worksheet: true,
          },
        });
      } catch (error) {
        // @@unique([worksheetId, sharedWith]): the recipient already has a share.
        if (isUniqueViolation(error)) {
          throw new ConflictError(
            'This worksheet is already shared with this recipient',
            'sharedWith',
          );
        }
        throw error;
      }
    },

    /**
     * Remove worksheet share
     */
    unshareWorksheet: async (
      _parent: unknown,
      args: { worksheetId: string; shareId: string },
      context: GraphQLContext,
    ) => {
      requireAuth(context);

      const worksheet = await context.prisma.worksheet.findUnique({
        where: { id: args.worksheetId },
      });

      if (!worksheet || worksheet.deletedAt) {
        throw new NotFoundError('Worksheet', args.worksheetId);
      }

      requireOwnership(context, worksheet.userId);

      await context.prisma.worksheetShare.delete({
        where: { id: args.shareId, worksheetId: args.worksheetId },
      });

      return true;
    },

    /**
     * Count a view of a PUBLIC or UNLISTED worksheet.
     *
     * A private, deleted or missing id gets the same NOT_FOUND, so the answer
     * never reveals that a private worksheet exists. Each viewer (user id,
     * else client IP) counts once per day, so repeat calls cannot inflate the
     * gallery ranking.
     */
    incrementWorksheetViews: async (
      _parent: unknown,
      args: { id: string },
      context: GraphQLContext,
    ) => {
      const where = {
        id: args.id,
        deletedAt: null,
        visibility: { in: ['PUBLIC', 'UNLISTED'] satisfies WorksheetVisibility[] },
      };
      const viewer = context.user?.id ?? context.req.ip;
      const firstView = viewer ? await markFirstView(`view:worksheet:${args.id}:${viewer}`) : true;

      const found = firstView
        ? (await context.prisma.worksheet.updateMany({ where, data: { views: { increment: 1 } } }))
            .count
        : await context.prisma.worksheet.count({ where });

      if (found === 0) {
        throw new NotFoundError('Worksheet', args.id);
      }

      return true;
    },
  },

  Subscription: {
    /**
     * Live updates to one worksheet, for real-time collaboration.
     *
     * Subscribing applies the Query.worksheet read rule. Each event travels
     * on the worksheet's own channel and then passes the same rule again
     * against the published row, so a subscriber stops receiving events as
     * soon as the owner makes the worksheet private (unless they hold a
     * share). Dropped events never reach `resolve`: graphql-js turns a
     * resolver result of undefined on this non-null field into an error
     * event, so filtering happens on the source stream instead.
     */
    worksheetUpdated: {
      subscribe: withFilter<WorksheetUpdatedPayload, { worksheetId: string }, GraphQLContext>(
        async (_parent, args, context) => {
          if (!args || !context) throw new Error('worksheetUpdated: missing args or context');
          requireAuth(context);
          const worksheet = await context.prisma.worksheet.findUnique({
            where: { id: args.worksheetId },
            include: { shares: true },
          });
          if (!worksheet || worksheet.deletedAt) {
            throw new NotFoundError('Worksheet', args.worksheetId);
          }
          if (!(await canReadWorksheet(worksheet, context, worksheet.shares))) {
            throw new ForbiddenError('You do not have permission to access this worksheet');
          }
          return pubsub.asyncIterableIterator(subscriptionChannels.worksheetUpdated(worksheet.id));
        },
        async (payload, args, context) =>
          payload !== undefined &&
          args !== undefined &&
          context !== undefined &&
          subscriptionFilters.worksheetUpdated(payload, args) &&
          canReadWorksheet(payload.worksheetUpdated, context),
      ),
      resolve: (payload: WorksheetUpdatedPayload) => payload.worksheetUpdated,
    },

    /**
     * Changes to one user's worksheet list. Only that user (or an admin)
     * may subscribe, and events travel on the user's own channel.
     */
    userWorksheetsChanged: {
      subscribe: (_parent: unknown, args: { userId: string }, context: GraphQLContext) => {
        if (!context.user) {
          throw new AuthenticationError('You must be logged in to subscribe to worksheet changes');
        }

        if (context.user.id !== args.userId && context.user.role !== 'ADMIN') {
          throw new ForbiddenError('You can only subscribe to your own worksheet changes');
        }

        return pubsub.asyncIterableIterator(
          subscriptionChannels.userWorksheetsChanged(args.userId),
        );
      },
      resolve: (payload: { userWorksheetsChanged: Worksheet[]; userId: string }) =>
        payload.userWorksheetsChanged,
    },
  },

  Worksheet: {
    /**
     * Resolve worksheet owner (batched via DataLoader)
     */
    user: async (parent: Worksheet, _args: unknown, context: GraphQLContext) => {
      return context.loaders.userById.load(parent.userId);
    },

    /**
     * Resolve the worksheet's folder (batched via DataLoader). Folders are
     * private to their owner, so the edge resolves only when the viewer owns
     * the folder or is an admin; a public worksheet must not open a path to
     * the private worksheets filed beside it.
     */
    folder: async (parent: Worksheet, _args: unknown, context: GraphQLContext) => {
      if (!parent.folderId) return null;
      const folder = await context.loaders.folderById.load(parent.folderId);
      if (!folder || !isOwnerOrAdmin(context.user, folder.userId)) return null;
      return folder;
    },

    /**
     * Resolve worksheet shares (batched via DataLoader). A share names its
     * recipient by email, so only the owner or an admin sees the list.
     */
    shares: async (parent: Worksheet, _args: unknown, context: GraphQLContext) => {
      if (!isOwnerOrAdmin(context.user, parent.userId)) return [];
      return context.loaders.worksheetSharesByWorksheetId.load(parent.id);
    },
  },

  WorksheetShare: {
    /**
     * Resolve the share's worksheet (batched via DataLoader).
     * `worksheet` is non-null in the schema — soft-deleted worksheets
     * (deletedAt set) still resolve since the FK row still exists, but a
     * truly missing worksheet throws NotFoundError to honor the contract.
     */
    worksheet: async (parent: { worksheetId: string }, _args: unknown, context: GraphQLContext) => {
      const worksheet = await context.loaders.worksheetById.load(parent.worksheetId);
      if (!worksheet) {
        throw new NotFoundError('Worksheet', parent.worksheetId);
      }
      return worksheet;
    },
  },
};
