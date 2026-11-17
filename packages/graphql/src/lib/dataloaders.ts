/**
 * DataLoaders for N+1 Query Prevention
 *
 * Batches and caches database queries within a single request.
 * Each request gets fresh DataLoader instances (no cross-request caching).
 *
 * @see https://github.com/graphql/dataloader
 */

import type {
  Comment,
  Folder,
  ForumPost,
  PrismaClient,
  Upvote,
  User,
  Worksheet,
  WorksheetShare,
} from '@nextcalc/database';
import DataLoader from 'dataloader';

/**
 * Compound key for hasUpvoted DataLoader: "userId:targetId:targetType"
 */
function upvoteKey(userId: string, targetId: string, targetType: string): string {
  return `${userId}:${targetId}:${targetType}`;
}

export interface DataLoaders {
  userById: DataLoader<string, User | null>;
  folderById: DataLoader<string, Folder | null>;
  worksheetById: DataLoader<string, Worksheet | null>;
  worksheetSharesByWorksheetId: DataLoader<string, WorksheetShare[]>;
  /** Key format: "parentId:ownerUserId"; at most 200 children owned by that user, name order. */
  childFoldersByParentId: DataLoader<string, Folder[]>;
  upvoteCountByTargetId: DataLoader<string, number>;
  commentCountByPostId: DataLoader<string, number>;
  forumPostById: DataLoader<string, ForumPost | null>;
  commentById: DataLoader<string, Comment | null>;
  repliesByParentCommentId: DataLoader<string, Comment[]>;
  /** Key format: "folderId:ownerUserId"; first 50 non-deleted worksheets owned by that user, newest first. */
  worksheetsByFolderId: DataLoader<string, Worksheet[]>;
  foldersByUserId: DataLoader<string, Folder[]>;
  forumPostsByUserId: DataLoader<string, ForumPost[]>;
  commentsByPostId: DataLoader<string, Comment[]>;
  /**
   * Batched User.worksheets default-args listing.
   * Key format: "userId:scope" where scope is "all" (owner/admin — the first
   * page of non-deleted worksheets) or "public" (any other viewer — the first
   * page of PUBLIC ones). The scope is part of the key and the visibility
   * filter runs in SQL, so a PUBLIC-only viewer's page is never shrunk by
   * non-public rows.
   */
  worksheetsByUserId: DataLoader<string, Worksheet[]>;
  /** Batched hasUpvoted check. Key format: "userId:targetId:targetType" */
  hasUpvoted: DataLoader<string, boolean>;
}

/** Default page size mirrored from the GraphQL schema's `limit: Int = 20` args. */
const DEFAULT_PAGE_SIZE = 20;

/** Bound for folder lists (`User.folders`, `Folder.children`). */
const FOLDER_LIST_LIMIT = 200;

/** Default page size of `Folder.worksheets` and `Comment.replies` (`limit: Int = 50`). */
export const CHILD_LIST_LIMIT = 50;

/** Splits a compound loader key `"<a>:<b>"` (ids are cuids and never contain a colon). */
function splitKey(key: string): [string, string] {
  const i = key.indexOf(':');
  return [key.slice(0, i), key.slice(i + 1)];
}

export function createDataLoaders(prisma: PrismaClient): DataLoaders {
  return {
    userById: new DataLoader<string, User | null>(async (ids) => {
      const users = await prisma.user.findMany({
        where: { id: { in: [...ids] } },
      });
      const userMap = new Map(users.map((u) => [u.id, u]));
      return ids.map((id) => userMap.get(id) ?? null);
    }),

    folderById: new DataLoader<string, Folder | null>(async (ids) => {
      const folders = await prisma.folder.findMany({
        where: { id: { in: [...ids] } },
      });
      const folderMap = new Map(folders.map((f) => [f.id, f]));
      return ids.map((id) => folderMap.get(id) ?? null);
    }),

    worksheetById: new DataLoader<string, Worksheet | null>(async (ids) => {
      const worksheets = await prisma.worksheet.findMany({
        where: { id: { in: [...ids] } },
      });
      const worksheetMap = new Map(worksheets.map((w) => [w.id, w]));
      return ids.map((id) => worksheetMap.get(id) ?? null);
    }),

    worksheetSharesByWorksheetId: new DataLoader<string, WorksheetShare[]>(async (worksheetIds) => {
      const shares = await prisma.worksheetShare.findMany({
        where: { worksheetId: { in: [...worksheetIds] } },
      });
      const shareMap = Map.groupBy(shares, (s) => s.worksheetId);
      return worksheetIds.map((id) => shareMap.get(id) ?? []);
    }),

    childFoldersByParentId: new DataLoader<string, Folder[]>(async (compoundKeys) =>
      Promise.all(
        compoundKeys.map((key) => {
          const [parentId, userId] = splitKey(key);
          return prisma.folder.findMany({
            where: { parentId, userId },
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            take: FOLDER_LIST_LIMIT,
          });
        }),
      ),
    ),

    upvoteCountByTargetId: new DataLoader<string, number>(async (targetIds) => {
      const counts = await prisma.upvote.groupBy({
        by: ['targetId'],
        where: { targetId: { in: [...targetIds] } },
        _count: { id: true },
      });
      const countMap = new Map(counts.map((c) => [c.targetId, c._count.id]));
      return targetIds.map((id) => countMap.get(id) ?? 0);
    }),

    commentCountByPostId: new DataLoader<string, number>(async (postIds) => {
      const counts = await prisma.comment.groupBy({
        by: ['postId'],
        where: { postId: { in: [...postIds] }, deletedAt: null },
        _count: { id: true },
      });
      const countMap = new Map(counts.map((c) => [c.postId, c._count.id]));
      return postIds.map((id) => countMap.get(id) ?? 0);
    }),

    forumPostById: new DataLoader<string, ForumPost | null>(async (ids) => {
      const posts = await prisma.forumPost.findMany({
        where: { id: { in: [...ids] }, deletedAt: null },
      });
      const postMap = new Map(posts.map((p) => [p.id, p]));
      return ids.map((id) => postMap.get(id) ?? null);
    }),

    commentById: new DataLoader<string, Comment | null>(async (ids) => {
      const comments = await prisma.comment.findMany({
        where: { id: { in: [...ids] }, deletedAt: null },
      });
      const commentMap = new Map(comments.map((c) => [c.id, c]));
      return ids.map((id) => commentMap.get(id) ?? null);
    }),

    repliesByParentCommentId: new DataLoader<string, Comment[]>(async (parentIds) =>
      Promise.all(
        parentIds.map((parentId) =>
          prisma.comment.findMany({
            where: { parentId, deletedAt: null },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: CHILD_LIST_LIMIT,
          }),
        ),
      ),
    ),

    worksheetsByFolderId: new DataLoader<string, Worksheet[]>(async (compoundKeys) =>
      Promise.all(
        compoundKeys.map((key) => {
          const [folderId, userId] = splitKey(key);
          return prisma.worksheet.findMany({
            where: { folderId, userId, deletedAt: null },
            orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
            take: CHILD_LIST_LIMIT,
          });
        }),
      ),
    ),

    foldersByUserId: new DataLoader<string, Folder[]>(async (userIds) =>
      Promise.all(
        userIds.map((userId) =>
          prisma.folder.findMany({
            where: { userId },
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            take: FOLDER_LIST_LIMIT,
          }),
        ),
      ),
    ),

    forumPostsByUserId: new DataLoader<string, ForumPost[]>(async (userIds) =>
      Promise.all(
        userIds.map((userId) =>
          prisma.forumPost.findMany({
            where: { userId, deletedAt: null },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: DEFAULT_PAGE_SIZE,
          }),
        ),
      ),
    ),

    commentsByPostId: new DataLoader<string, Comment[]>(async (postIds) =>
      Promise.all(
        postIds.map((postId) =>
          prisma.comment.findMany({
            where: { postId, parentId: null, deletedAt: null },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: DEFAULT_PAGE_SIZE,
          }),
        ),
      ),
    ),

    worksheetsByUserId: new DataLoader<string, Worksheet[]>(async (compoundKeys) =>
      Promise.all(
        compoundKeys.map((key) => {
          const [userId, scope] = splitKey(key);
          return prisma.worksheet.findMany({
            where:
              scope === 'public'
                ? { userId, deletedAt: null, visibility: 'PUBLIC' }
                : { userId, deletedAt: null },
            orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
            take: DEFAULT_PAGE_SIZE,
          });
        }),
      ),
    ),

    hasUpvoted: new DataLoader<string, boolean>(async (keys) => {
      // Parse compound keys back to components
      const parsed = keys.map((k) => {
        const [userId, targetId, targetType] = k.split(':') as [string, string, string];
        return { userId, targetId, targetType };
      });

      // Batch query: find all upvotes matching any (userId, targetId, targetType) combo
      // Group by unique userId to minimize queries
      const uniqueUserIds = [...new Set(parsed.map((p) => p.userId))];
      const uniqueTargetIds = [...new Set(parsed.map((p) => p.targetId))];

      const upvotes = await prisma.upvote.findMany({
        where: {
          userId: { in: uniqueUserIds },
          targetId: { in: uniqueTargetIds },
        },
        select: { userId: true, targetId: true, targetType: true },
      });

      const upvoteSet = new Set(
        upvotes.map((u: Pick<Upvote, 'userId' | 'targetId' | 'targetType'>) =>
          upvoteKey(u.userId, u.targetId, u.targetType),
        ),
      );

      return keys.map((k) => upvoteSet.has(k));
    }),
  };
}
