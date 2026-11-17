/**
 * Folder Resolvers
 *
 * Handles folder CRUD operations and hierarchical relationships.
 */

import type { Folder, User } from '@nextcalc/database';
import type { GraphQLContext } from '../../lib/context';
import { requireAuth, requireOwnership } from '../../lib/context';
import {
  buildConnection,
  buildCursorParams,
  type CursorPaginationArgs,
} from '../../lib/cursor-pagination';
import { CHILD_LIST_LIMIT } from '../../lib/dataloaders';
import {
  ForbiddenError,
  isUniqueViolation,
  NotFoundError,
  ValidationError,
} from '../../lib/errors';
import { createFolderSchema, updateFolderSchema, validate } from '../../lib/validation';

/** The error a duplicate name in one location raises. */
const duplicateNameError = () =>
  new ValidationError('A folder with this name already exists in this location', 'name');

/** True when the viewer owns the folder or is an admin. */
const canViewFolder = (viewer: User | null, folder: Pick<Folder, 'userId'>): boolean =>
  viewer !== null && (viewer.id === folder.userId || viewer.role === 'ADMIN');

export const folderResolvers = {
  Query: {
    /**
     * Get folder by ID
     */
    folder: async (_parent: unknown, args: { id: string }, context: GraphQLContext) => {
      const user = requireAuth(context);

      const folder = await context.prisma.folder.findUnique({
        where: { id: args.id },
      });

      if (!folder) {
        throw new NotFoundError('Folder', args.id);
      }

      // Only owner or admin can view folder
      if (folder.userId !== user.id && user.role !== 'ADMIN') {
        throw new ForbiddenError('You do not have permission to access this folder');
      }

      return folder;
    },

    /**
     * Get all folders for a user
     */
    folders: async (_parent: unknown, args: { userId?: string }, context: GraphQLContext) => {
      const user = requireAuth(context);
      const targetUserId = args.userId || user.id;

      // Only allow viewing own folders unless admin
      if (targetUserId !== user.id && user.role !== 'ADMIN') {
        throw new ForbiddenError("You do not have permission to access other users' folders");
      }

      return context.prisma.folder.findMany({
        where: { userId: targetUserId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
    },

    /**
     * Cursor-paginated folders (Relay-style)
     */
    foldersConnection: async (
      _parent: unknown,
      args: CursorPaginationArgs & {
        userId?: string;
      },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);
      const targetUserId = args.userId || user.id;

      // Only allow viewing own folders unless admin
      if (targetUserId !== user.id && user.role !== 'ADMIN') {
        throw new ForbiddenError("You do not have permission to access other users' folders");
      }

      const where = { userId: targetUserId };
      const params = buildCursorParams(args);

      const [items, totalCount] = await Promise.all([
        context.prisma.folder.findMany({
          where,
          take: params.take,
          skip: params.skip,
          ...(params.cursor ? { cursor: params.cursor } : {}),
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
        }),
        context.prisma.folder.count({ where }),
      ]);

      return buildConnection(items, params, totalCount);
    },
  },

  Mutation: {
    /**
     * Create a new folder
     */
    createFolder: async (
      _parent: unknown,
      args: {
        input: {
          name: string;
          description?: string;
          parentId?: string;
        };
      },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);
      const input = validate(createFolderSchema, args.input);

      // Validate parent folder if provided
      if (input.parentId) {
        const parent = await context.prisma.folder.findUnique({
          where: { id: input.parentId },
        });

        if (!parent || parent.userId !== user.id) {
          throw new NotFoundError('Folder', input.parentId);
        }
      }

      // Check for duplicate folder name in same location
      const existing = await context.prisma.folder.findFirst({
        where: {
          userId: user.id,
          name: input.name,
          parentId: input.parentId || null,
        },
      });

      if (existing) {
        throw duplicateNameError();
      }

      try {
        return await context.prisma.folder.create({
          data: {
            name: input.name,
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
            userId: user.id,
          },
        });
      } catch (error) {
        // A concurrent create can pass the check above; the unique indexes on
        // (userId, name, parentId) and, for root folders, (userId, name)
        // reject the second insert.
        if (isUniqueViolation(error)) {
          throw duplicateNameError();
        }
        throw error;
      }
    },

    /**
     * Update folder
     */
    updateFolder: async (
      _parent: unknown,
      args: {
        id: string;
        input: {
          name?: string;
          description?: string;
          parentId?: string;
        };
      },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);
      const input = validate(updateFolderSchema, args.input);

      const folder = await context.prisma.folder.findUnique({
        where: { id: args.id },
      });

      if (!folder) {
        throw new NotFoundError('Folder', args.id);
      }

      requireOwnership(context, folder.userId);

      // Prevent circular references
      if (input.parentId) {
        if (input.parentId === args.id) {
          throw new ValidationError('A folder cannot be its own parent', 'parentId');
        }

        // The new parent must belong to the folder's owner, as createFolder
        // requires. A foreign folder reads as missing.
        const newParent = await context.loaders.folderById.load(input.parentId);
        if (!newParent || newParent.userId !== folder.userId) {
          throw new NotFoundError('Folder', input.parentId);
        }

        // Check if new parent is a descendant of current folder (depth-limited),
        // walking up from the parent loaded above.
        // Serial DataLoader loads are acceptable here — folder trees are shallow
        // in practice, and this runs only on folder moves (rare mutation path).
        const MAX_DEPTH = 10;
        let ancestor: Folder | null = newParent;
        for (let depth = 0; depth < MAX_DEPTH && ancestor?.parentId; depth++) {
          if (ancestor.parentId === args.id) {
            throw new ValidationError('Cannot move folder to a descendant', 'parentId');
          }
          ancestor = await context.loaders.folderById.load(ancestor.parentId);
        }
      }

      // Check for duplicate name if renaming
      if (input.name && input.name !== folder.name) {
        const existing = await context.prisma.folder.findFirst({
          where: {
            userId: user.id,
            name: input.name,
            parentId: input.parentId !== undefined ? input.parentId : folder.parentId,
            id: { not: args.id },
          },
        });

        if (existing) {
          throw duplicateNameError();
        }
      }

      try {
        return await context.prisma.folder.update({
          where: { id: args.id },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
          },
        });
      } catch (error) {
        // A concurrent rename or move can pass the check above.
        if (isUniqueViolation(error)) {
          throw duplicateNameError();
        }
        throw error;
      }
    },

    /**
     * Delete folder
     */
    deleteFolder: async (_parent: unknown, args: { id: string }, context: GraphQLContext) => {
      const user = requireAuth(context);

      const folder = await context.prisma.folder.findUnique({
        where: { id: args.id },
        include: {
          _count: { select: { worksheets: true, children: true } },
        },
      });

      if (!folder) {
        throw new NotFoundError('Folder', args.id);
      }

      requireOwnership(context, folder.userId);

      // Check if folder has worksheets or subfolders
      if (folder._count.worksheets > 0) {
        throw new ValidationError('Cannot delete folder containing worksheets', 'id');
      }

      if (folder._count.children > 0) {
        throw new ValidationError('Cannot delete folder containing subfolders', 'id');
      }

      // Delete must complete before audit log (FK constraint), so run sequentially
      await context.prisma.folder.delete({
        where: { id: args.id },
      });

      await context.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'delete',
          entity: 'folder',
          entityId: args.id,
          metadata: { name: folder.name },
        },
      });

      return true;
    },
  },

  /**
   * Field resolvers re-check folder ownership on every edge. A folder is
   * private to its owner (and admins); the checks keep a folder reached by
   * any path from exposing its contents, and keep rows that another user
   * placed under it (parent or folderId pointing at a foreign folder) out of
   * the owner's view.
   */
  Folder: {
    /**
     * Resolve folder owner (batched via DataLoader)
     */
    user: async (parent: Folder, _args: unknown, context: GraphQLContext) => {
      return context.loaders.userById.load(parent.userId);
    },

    /**
     * Resolve parent folder (batched via DataLoader); null unless the viewer
     * may see the parent.
     */
    parent: async (parent: Folder, _args: unknown, context: GraphQLContext) => {
      if (!parent.parentId || !canViewFolder(context.user, parent)) return null;
      const folder = await context.loaders.folderById.load(parent.parentId);
      return folder && canViewFolder(context.user, folder) ? folder : null;
    },

    /**
     * Resolve child folders (batched via DataLoader): the first 200 children
     * owned by this folder's owner (the owner filter runs in SQL), and only
     * for a viewer who may see this folder.
     */
    children: async (parent: Folder, _args: unknown, context: GraphQLContext) => {
      if (!canViewFolder(context.user, parent)) return [];
      return context.loaders.childFoldersByParentId.load(`${parent.id}:${parent.userId}`);
    },

    /**
     * Resolve worksheets in folder: only worksheets owned by this folder's
     * owner (filtered in SQL), and only for a viewer who may see this folder.
     * Default arguments (limit 50, offset 0) are batched through the
     * DataLoader; any other page is a direct query with `limit` clamped to
     * 1..100.
     */
    worksheets: async (
      parent: Folder,
      args: { limit?: number | null; offset?: number | null } | undefined,
      context: GraphQLContext,
    ) => {
      if (!canViewFolder(context.user, parent)) return [];
      const limit = Math.min(100, Math.max(1, Math.trunc(args?.limit ?? CHILD_LIST_LIMIT)));
      const offset = Math.max(0, Math.trunc(args?.offset ?? 0));
      if (limit === CHILD_LIST_LIMIT && offset === 0) {
        return context.loaders.worksheetsByFolderId.load(`${parent.id}:${parent.userId}`);
      }
      return context.prisma.worksheet.findMany({
        where: { folderId: parent.id, userId: parent.userId, deletedAt: null },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: limit,
        skip: offset,
      });
    },
  },
};
