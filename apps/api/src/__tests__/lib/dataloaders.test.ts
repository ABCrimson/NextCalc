/**
 * DataLoaders Unit Tests
 *
 * Tests all 16 DataLoader instances returned by createDataLoaders() by:
 * - Mocking PrismaClient with vi.fn() for each model method used
 * - Verifying correct data mapping for single and batched IDs
 * - Ensuring null/empty defaults for missing records
 * - Verifying ID-order preservation in results
 * - Testing compound key parsing for hasUpvoted
 * - Testing DataLoader's built-in deduplication
 */

import DataLoader from 'dataloader';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataLoaders } from '../../lib/dataloaders';
import { createDataLoaders } from '../../lib/dataloaders';

// ---------------------------------------------------------------------------
// Mock PrismaClient factory
// ---------------------------------------------------------------------------

/**
 * Builds a mock PrismaClient that exposes vi.fn() stubs for every model
 * method that dataloaders.ts calls. Typed so we never need `as any`.
 */
function createMockPrisma() {
  return {
    user: {
      findMany: vi.fn(),
    },
    folder: {
      findMany: vi.fn(),
    },
    worksheetShare: {
      findMany: vi.fn(),
    },
    worksheet: {
      findMany: vi.fn(),
    },
    upvote: {
      groupBy: vi.fn(),
      findMany: vi.fn(),
    },
    comment: {
      findMany: vi.fn(),
      groupBy: vi.fn(),
    },
    forumPost: {
      findMany: vi.fn(),
    },
  };
}

type MockPrisma = ReturnType<typeof createMockPrisma>;

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const NOW = new Date('2026-03-04T00:00:00.000Z');

function makeUser(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    email: `${id}@example.com`,
    name: `User ${id}`,
    image: null,
    bio: null,
    role: 'USER' as const,
    emailVerified: null,
    tokenVersion: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeFolder(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `Folder ${id}`,
    description: null,
    parentId: null,
    userId: 'user1',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeWorksheetShare(id: string, worksheetId: string) {
  return {
    id,
    worksheetId,
    sharedWith: `shared-${id}@example.com`,
    permission: 'VIEW' as const,
    createdAt: NOW,
  };
}

function makeForumPost(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    title: `Post ${id}`,
    content: `Content for post ${id}`,
    tags: ['test'],
    views: 0,
    isPinned: false,
    isClosed: false,
    userId: 'user1',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeComment(id: string, postId: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    content: `Comment ${id}`,
    postId,
    userId: 'user1',
    parentId: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeWorksheet(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    title: `Worksheet ${id}`,
    description: null,
    content: { cells: [] },
    visibility: 'PRIVATE' as const,
    folderId: null,
    userId: 'user1',
    views: 0,
    version: 0,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('createDataLoaders', () => {
  let prisma: MockPrisma;
  let loaders: DataLoaders;

  beforeEach(() => {
    prisma = createMockPrisma();
    // PrismaClient type requires many models we don't use in dataloaders;
    // cast through unknown to satisfy the function signature without `as any`.
    loaders = createDataLoaders(prisma as unknown as Parameters<typeof createDataLoaders>[0]);
  });

  // =========================================================================
  // userById
  // =========================================================================

  describe('userById', () => {
    it('returns the correct user for a single ID', async () => {
      const user = makeUser('u1');
      prisma.user.findMany.mockResolvedValueOnce([user]);

      const result = await loaders.userById.load('u1');

      expect(result).toEqual(user);
      expect(prisma.user.findMany).toHaveBeenCalledOnce();
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['u1'] } },
      });
    });

    it('batches multiple IDs into a single query', async () => {
      const u1 = makeUser('u1');
      const u2 = makeUser('u2');
      const u3 = makeUser('u3');
      prisma.user.findMany.mockResolvedValueOnce([u2, u1, u3]);

      const [r1, r2, r3] = await Promise.all([
        loaders.userById.load('u1'),
        loaders.userById.load('u2'),
        loaders.userById.load('u3'),
      ]);

      expect(r1).toEqual(u1);
      expect(r2).toEqual(u2);
      expect(r3).toEqual(u3);
      // DataLoader batches into a single findMany call
      expect(prisma.user.findMany).toHaveBeenCalledOnce();
    });

    it('preserves ID order and returns null for missing IDs', async () => {
      const u1 = makeUser('u1');
      // u2 does not exist in the database
      prisma.user.findMany.mockResolvedValueOnce([u1]);

      const [r1, r2] = await Promise.all([
        loaders.userById.load('u1'),
        loaders.userById.load('u2'),
      ]);

      expect(r1).toEqual(u1);
      expect(r2).toBeNull();
    });

    it('deduplicates identical IDs within the same batch', async () => {
      const u1 = makeUser('u1');
      prisma.user.findMany.mockResolvedValueOnce([u1]);

      const [r1, r2] = await Promise.all([
        loaders.userById.load('u1'),
        loaders.userById.load('u1'),
      ]);

      expect(r1).toEqual(u1);
      expect(r2).toEqual(u1);
      expect(prisma.user.findMany).toHaveBeenCalledOnce();
      // DataLoader deduplicates, so `in` array should contain 'u1' only once
      const callArgs = prisma.user.findMany.mock.calls[0]?.[0] as {
        where: { id: { in: string[] } };
      };
      expect(callArgs.where.id.in).toHaveLength(1);
    });
  });

  // =========================================================================
  // folderById
  // =========================================================================

  describe('folderById', () => {
    it('returns the correct folder for a single ID', async () => {
      const folder = makeFolder('f1');
      prisma.folder.findMany.mockResolvedValueOnce([folder]);

      const result = await loaders.folderById.load('f1');

      expect(result).toEqual(folder);
    });

    it('batches and preserves order, returning null for missing IDs', async () => {
      const f1 = makeFolder('f1');
      const f3 = makeFolder('f3');
      // f2 is missing
      prisma.folder.findMany.mockResolvedValueOnce([f3, f1]);

      const [r1, r2, r3] = await Promise.all([
        loaders.folderById.load('f1'),
        loaders.folderById.load('f2'),
        loaders.folderById.load('f3'),
      ]);

      expect(r1).toEqual(f1);
      expect(r2).toBeNull();
      expect(r3).toEqual(f3);
      expect(prisma.folder.findMany).toHaveBeenCalledOnce();
    });
  });

  // =========================================================================
  // worksheetById
  // =========================================================================

  describe('worksheetById', () => {
    it('returns the correct worksheet for a single ID', async () => {
      const worksheet = makeWorksheet('ws1');
      prisma.worksheet.findMany.mockResolvedValueOnce([worksheet]);

      const result = await loaders.worksheetById.load('ws1');

      expect(result).toEqual(worksheet);
      expect(prisma.worksheet.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['ws1'] } },
      });
    });

    it('batches and preserves order, returning null for missing worksheets', async () => {
      const ws1 = makeWorksheet('ws1');
      const ws3 = makeWorksheet('ws3');
      // ws2 is missing (e.g. hard-deleted)
      prisma.worksheet.findMany.mockResolvedValueOnce([ws3, ws1]);

      const [r1, r2, r3] = await Promise.all([
        loaders.worksheetById.load('ws1'),
        loaders.worksheetById.load('ws2'),
        loaders.worksheetById.load('ws3'),
      ]);

      expect(r1).toEqual(ws1);
      expect(r2).toBeNull();
      expect(r3).toEqual(ws3);
      expect(prisma.worksheet.findMany).toHaveBeenCalledOnce();
    });

    it('returns soft-deleted worksheets (no deletedAt filter — the FK row still exists)', async () => {
      const softDeleted = makeWorksheet('ws1', { deletedAt: NOW });
      prisma.worksheet.findMany.mockResolvedValueOnce([softDeleted]);

      const result = await loaders.worksheetById.load('ws1');

      expect(result).toEqual(softDeleted);
    });
  });

  // =========================================================================
  // worksheetSharesByWorksheetId
  // =========================================================================

  describe('worksheetSharesByWorksheetId', () => {
    it('returns shares grouped by worksheetId', async () => {
      const s1 = makeWorksheetShare('s1', 'ws1');
      const s2 = makeWorksheetShare('s2', 'ws1');
      const s3 = makeWorksheetShare('s3', 'ws2');
      prisma.worksheetShare.findMany.mockResolvedValueOnce([s1, s2, s3]);

      const [r1, r2] = await Promise.all([
        loaders.worksheetSharesByWorksheetId.load('ws1'),
        loaders.worksheetSharesByWorksheetId.load('ws2'),
      ]);

      expect(r1).toEqual([s1, s2]);
      expect(r2).toEqual([s3]);
    });

    it('returns empty array for worksheets with no shares', async () => {
      prisma.worksheetShare.findMany.mockResolvedValueOnce([]);

      const result = await loaders.worksheetSharesByWorksheetId.load('ws-none');

      expect(result).toEqual([]);
    });

    it('batches into a single query', async () => {
      prisma.worksheetShare.findMany.mockResolvedValueOnce([]);

      await Promise.all([
        loaders.worksheetSharesByWorksheetId.load('ws1'),
        loaders.worksheetSharesByWorksheetId.load('ws2'),
        loaders.worksheetSharesByWorksheetId.load('ws3'),
      ]);

      expect(prisma.worksheetShare.findMany).toHaveBeenCalledOnce();
    });
  });

  // =========================================================================
  // childFoldersByParentId
  // =========================================================================

  describe('childFoldersByParentId', () => {
    it('returns each key its own children, aligned with the keys', async () => {
      const c1 = makeFolder('c1', { parentId: 'p1', name: 'Alpha' });
      const c2 = makeFolder('c2', { parentId: 'p1', name: 'Beta' });
      const c3 = makeFolder('c3', { parentId: 'p2', name: 'Gamma' });
      prisma.folder.findMany.mockResolvedValueOnce([c1, c2]).mockResolvedValueOnce([c3]);

      const [r1, r2] = await Promise.all([
        loaders.childFoldersByParentId.load('p1:user1'),
        loaders.childFoldersByParentId.load('p2:user1'),
      ]);

      expect(r1).toEqual([c1, c2]);
      expect(r2).toEqual([c3]);
    });

    it('returns empty array for parents with no children', async () => {
      prisma.folder.findMany.mockResolvedValueOnce([]);

      expect(await loaders.childFoldersByParentId.load('p-empty:user1')).toEqual([]);
    });
  });

  // =========================================================================
  // upvoteCountByTargetId
  // =========================================================================

  describe('upvoteCountByTargetId', () => {
    it('returns the upvote count for a single target', async () => {
      prisma.upvote.groupBy.mockResolvedValueOnce([{ targetId: 't1', _count: { id: 5 } }]);

      const result = await loaders.upvoteCountByTargetId.load('t1');

      expect(result).toBe(5);
    });

    it('batches and returns 0 for targets with no upvotes', async () => {
      prisma.upvote.groupBy.mockResolvedValueOnce([
        { targetId: 't1', _count: { id: 3 } },
        // t2 is missing from results
      ]);

      const [r1, r2] = await Promise.all([
        loaders.upvoteCountByTargetId.load('t1'),
        loaders.upvoteCountByTargetId.load('t2'),
      ]);

      expect(r1).toBe(3);
      expect(r2).toBe(0);
      expect(prisma.upvote.groupBy).toHaveBeenCalledOnce();
    });

    it('uses groupBy with the correct parameters', async () => {
      prisma.upvote.groupBy.mockResolvedValueOnce([]);

      await loaders.upvoteCountByTargetId.load('t1');

      expect(prisma.upvote.groupBy).toHaveBeenCalledWith({
        by: ['targetId'],
        where: { targetId: { in: ['t1'] } },
        _count: { id: true },
      });
    });
  });

  // =========================================================================
  // commentCountByPostId
  // =========================================================================

  describe('commentCountByPostId', () => {
    it('returns the comment count for a single post', async () => {
      prisma.comment.groupBy.mockResolvedValueOnce([{ postId: 'p1', _count: { id: 12 } }]);

      const result = await loaders.commentCountByPostId.load('p1');

      expect(result).toBe(12);
    });

    it('batches and returns 0 for posts with no comments', async () => {
      prisma.comment.groupBy.mockResolvedValueOnce([{ postId: 'p1', _count: { id: 7 } }]);

      const [r1, r2] = await Promise.all([
        loaders.commentCountByPostId.load('p1'),
        loaders.commentCountByPostId.load('p2'),
      ]);

      expect(r1).toBe(7);
      expect(r2).toBe(0);
      expect(prisma.comment.groupBy).toHaveBeenCalledOnce();
    });

    it('filters for non-deleted comments (deletedAt: null)', async () => {
      prisma.comment.groupBy.mockResolvedValueOnce([]);

      await loaders.commentCountByPostId.load('p1');

      expect(prisma.comment.groupBy).toHaveBeenCalledWith({
        by: ['postId'],
        where: { postId: { in: ['p1'] }, deletedAt: null },
        _count: { id: true },
      });
    });
  });

  // =========================================================================
  // forumPostById
  // =========================================================================

  describe('forumPostById', () => {
    it('returns the correct forum post for a single ID', async () => {
      const post = makeForumPost('fp1');
      prisma.forumPost.findMany.mockResolvedValueOnce([post]);

      const result = await loaders.forumPostById.load('fp1');

      expect(result).toEqual(post);
    });

    it('batches and preserves order, returning null for missing posts', async () => {
      const fp1 = makeForumPost('fp1');
      const fp3 = makeForumPost('fp3');
      prisma.forumPost.findMany.mockResolvedValueOnce([fp3, fp1]);

      const [r1, r2, r3] = await Promise.all([
        loaders.forumPostById.load('fp1'),
        loaders.forumPostById.load('fp2'),
        loaders.forumPostById.load('fp3'),
      ]);

      expect(r1).toEqual(fp1);
      expect(r2).toBeNull();
      expect(r3).toEqual(fp3);
      expect(prisma.forumPost.findMany).toHaveBeenCalledOnce();
    });

    it('deduplicates identical IDs', async () => {
      const fp1 = makeForumPost('fp1');
      prisma.forumPost.findMany.mockResolvedValueOnce([fp1]);

      const [r1, r2] = await Promise.all([
        loaders.forumPostById.load('fp1'),
        loaders.forumPostById.load('fp1'),
      ]);

      expect(r1).toEqual(fp1);
      expect(r2).toEqual(fp1);
      expect(prisma.forumPost.findMany).toHaveBeenCalledOnce();
    });
  });

  // =========================================================================
  // commentById
  // =========================================================================

  describe('commentById', () => {
    it('returns the correct comment for a single ID', async () => {
      const comment = makeComment('c1', 'p1');
      prisma.comment.findMany.mockResolvedValueOnce([comment]);

      const result = await loaders.commentById.load('c1');

      expect(result).toEqual(comment);
    });

    it('batches and returns null for missing comments', async () => {
      const c1 = makeComment('c1', 'p1');
      prisma.comment.findMany.mockResolvedValueOnce([c1]);

      const [r1, r2] = await Promise.all([
        loaders.commentById.load('c1'),
        loaders.commentById.load('c2'),
      ]);

      expect(r1).toEqual(c1);
      expect(r2).toBeNull();
      expect(prisma.comment.findMany).toHaveBeenCalledOnce();
    });
  });

  // =========================================================================
  // repliesByParentCommentId
  // =========================================================================

  describe('repliesByParentCommentId', () => {
    it('returns each key its own replies, aligned with the keys', async () => {
      const r1 = makeComment('r1', 'p1', { parentId: 'parent1' });
      const r2 = makeComment('r2', 'p1', { parentId: 'parent1' });
      const r3 = makeComment('r3', 'p1', { parentId: 'parent2' });
      prisma.comment.findMany.mockResolvedValueOnce([r1, r2]).mockResolvedValueOnce([r3]);

      const [result1, result2] = await Promise.all([
        loaders.repliesByParentCommentId.load('parent1'),
        loaders.repliesByParentCommentId.load('parent2'),
      ]);

      expect(result1).toEqual([r1, r2]);
      expect(result2).toEqual([r3]);
    });

    it('returns empty array for parent comments with no replies', async () => {
      prisma.comment.findMany.mockResolvedValueOnce([]);

      expect(await loaders.repliesByParentCommentId.load('parent-no-replies')).toEqual([]);
    });
  });

  // =========================================================================
  // worksheetsByFolderId
  // =========================================================================

  describe('worksheetsByFolderId', () => {
    it('returns each key its own worksheets, aligned with the keys', async () => {
      const w1 = makeWorksheet('w1', { folderId: 'f1' });
      const w2 = makeWorksheet('w2', { folderId: 'f1' });
      const w3 = makeWorksheet('w3', { folderId: 'f2' });
      prisma.worksheet.findMany.mockResolvedValueOnce([w1, w2]).mockResolvedValueOnce([w3]);

      const [r1, r2] = await Promise.all([
        loaders.worksheetsByFolderId.load('f1:user1'),
        loaders.worksheetsByFolderId.load('f2:user1'),
      ]);

      expect(r1).toEqual([w1, w2]);
      expect(r2).toEqual([w3]);
    });

    it('returns empty array for folders with no worksheets', async () => {
      prisma.worksheet.findMany.mockResolvedValueOnce([]);

      expect(await loaders.worksheetsByFolderId.load('f-empty:user1')).toEqual([]);
    });
  });

  // =========================================================================
  // foldersByUserId
  // =========================================================================

  describe('foldersByUserId', () => {
    it('returns each user their own folders, aligned with the keys', async () => {
      const f1 = makeFolder('f1', { userId: 'u1', name: 'Alpha' });
      const f2 = makeFolder('f2', { userId: 'u1', name: 'Beta' });
      const f3 = makeFolder('f3', { userId: 'u2', name: 'Gamma' });
      prisma.folder.findMany.mockResolvedValueOnce([f1, f2]).mockResolvedValueOnce([f3]);

      const [r1, r2] = await Promise.all([
        loaders.foldersByUserId.load('u1'),
        loaders.foldersByUserId.load('u2'),
      ]);

      expect(r1).toEqual([f1, f2]);
      expect(r2).toEqual([f3]);
    });

    it('returns empty array for users with no folders', async () => {
      prisma.folder.findMany.mockResolvedValueOnce([]);

      expect(await loaders.foldersByUserId.load('u-empty')).toEqual([]);
    });
  });

  // =========================================================================
  // forumPostsByUserId
  // =========================================================================

  describe('forumPostsByUserId', () => {
    it('returns each user their own posts, aligned with the keys', async () => {
      const p1 = makeForumPost('p1', { userId: 'u1' });
      const p2 = makeForumPost('p2', { userId: 'u2' });
      prisma.forumPost.findMany.mockResolvedValueOnce([p1]).mockResolvedValueOnce([p2]);

      const [r1, r2] = await Promise.all([
        loaders.forumPostsByUserId.load('u1'),
        loaders.forumPostsByUserId.load('u2'),
      ]);

      expect(r1).toEqual([p1]);
      expect(r2).toEqual([p2]);
    });

    it('returns empty array for users with no posts', async () => {
      prisma.forumPost.findMany.mockResolvedValueOnce([]);

      expect(await loaders.forumPostsByUserId.load('u-empty')).toEqual([]);
    });
  });

  // =========================================================================
  // commentsByPostId
  // =========================================================================

  describe('commentsByPostId', () => {
    it('returns each post its own top-level comments, aligned with the keys', async () => {
      const c1 = makeComment('c1', 'p1');
      const c2 = makeComment('c2', 'p2');
      prisma.comment.findMany.mockResolvedValueOnce([c1]).mockResolvedValueOnce([c2]);

      const [r1, r2] = await Promise.all([
        loaders.commentsByPostId.load('p1'),
        loaders.commentsByPostId.load('p2'),
      ]);

      expect(r1).toEqual([c1]);
      expect(r2).toEqual([c2]);
    });

    it('returns empty array for posts with no comments', async () => {
      prisma.comment.findMany.mockResolvedValueOnce([]);

      expect(await loaders.commentsByPostId.load('p-empty')).toEqual([]);
    });
  });

  // =========================================================================
  // worksheetsByUserId
  // =========================================================================

  describe('worksheetsByUserId', () => {
    it('scope "all" fetches the first page of non-deleted worksheets for the user', async () => {
      const w1 = makeWorksheet('w1', { userId: 'u1', visibility: 'PRIVATE' });
      const w2 = makeWorksheet('w2', { userId: 'u1', visibility: 'PUBLIC' });
      prisma.worksheet.findMany.mockResolvedValueOnce([w1, w2]);

      const result = await loaders.worksheetsByUserId.load('u1:all');

      expect(result).toEqual([w1, w2]);
      expect(prisma.worksheet.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'u1', deletedAt: null },
        }),
      );
    });

    it('scope "public" only fetches PUBLIC worksheets for the user', async () => {
      const publicWs = makeWorksheet('w1', { userId: 'u1', visibility: 'PUBLIC' });
      prisma.worksheet.findMany.mockResolvedValueOnce([publicWs]);

      const result = await loaders.worksheetsByUserId.load('u1:public');

      expect(result).toEqual([publicWs]);
      expect(prisma.worksheet.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'u1', deletedAt: null, visibility: 'PUBLIC' },
        }),
      );
    });

    it('issues one query per key for different users and scopes', async () => {
      prisma.worksheet.findMany
        .mockResolvedValueOnce([makeWorksheet('w1', { userId: 'u1' })]) // "all" query
        .mockResolvedValueOnce([makeWorksheet('w2', { userId: 'u2', visibility: 'PUBLIC' })]); // "public" query

      const [all, pub] = await Promise.all([
        loaders.worksheetsByUserId.load('u1:all'),
        loaders.worksheetsByUserId.load('u2:public'),
      ]);

      expect(all).toHaveLength(1);
      expect(pub).toHaveLength(1);
      expect(prisma.worksheet.findMany).toHaveBeenCalledTimes(2);
    });

    it('a "public" scope viewer never sees a same-user "all" scope result and vice versa', async () => {
      prisma.worksheet.findMany
        .mockResolvedValueOnce([makeWorksheet('private-and-public', { userId: 'u1' })])
        .mockResolvedValueOnce([]); // no PUBLIC worksheets for u1

      const [ownerView, strangerView] = await Promise.all([
        loaders.worksheetsByUserId.load('u1:all'),
        loaders.worksheetsByUserId.load('u1:public'),
      ]);

      expect(ownerView).toHaveLength(1);
      expect(strangerView).toHaveLength(0);
    });
  });

  // =========================================================================
  // hasUpvoted
  // =========================================================================

  describe('hasUpvoted', () => {
    it('returns true when the user has upvoted the target', async () => {
      prisma.upvote.findMany.mockResolvedValueOnce([
        { userId: 'u1', targetId: 't1', targetType: 'POST' },
      ]);

      const result = await loaders.hasUpvoted.load('u1:t1:POST');

      expect(result).toBe(true);
    });

    it('returns false when the user has not upvoted the target', async () => {
      prisma.upvote.findMany.mockResolvedValueOnce([]);

      const result = await loaders.hasUpvoted.load('u1:t1:POST');

      expect(result).toBe(false);
    });

    it('correctly parses compound keys with userId:targetId:targetType format', async () => {
      prisma.upvote.findMany.mockResolvedValueOnce([
        { userId: 'user-abc', targetId: 'post-123', targetType: 'POST' },
      ]);

      const result = await loaders.hasUpvoted.load('user-abc:post-123:POST');

      expect(result).toBe(true);
      expect(prisma.upvote.findMany).toHaveBeenCalledWith({
        where: {
          userId: { in: ['user-abc'] },
          targetId: { in: ['post-123'] },
        },
        select: { userId: true, targetId: true, targetType: true },
      });
    });

    it('batches multiple hasUpvoted checks into a single query', async () => {
      prisma.upvote.findMany.mockResolvedValueOnce([
        { userId: 'u1', targetId: 't1', targetType: 'POST' },
        { userId: 'u2', targetId: 't2', targetType: 'COMMENT' },
      ]);

      const [r1, r2, r3] = await Promise.all([
        loaders.hasUpvoted.load('u1:t1:POST'),
        loaders.hasUpvoted.load('u2:t2:COMMENT'),
        loaders.hasUpvoted.load('u1:t3:POST'), // u1 has not upvoted t3
      ]);

      expect(r1).toBe(true);
      expect(r2).toBe(true);
      expect(r3).toBe(false);
      expect(prisma.upvote.findMany).toHaveBeenCalledOnce();
    });

    it('deduplicates unique user and target IDs in the query', async () => {
      prisma.upvote.findMany.mockResolvedValueOnce([
        { userId: 'u1', targetId: 't1', targetType: 'POST' },
        { userId: 'u1', targetId: 't2', targetType: 'POST' },
      ]);

      await Promise.all([
        loaders.hasUpvoted.load('u1:t1:POST'),
        loaders.hasUpvoted.load('u1:t2:POST'),
      ]);

      // Both keys share userId 'u1', so unique user IDs should contain it once
      const callArgs = prisma.upvote.findMany.mock.calls[0]?.[0] as {
        where: { userId: { in: string[] }; targetId: { in: string[] } };
      };
      expect(callArgs.where.userId.in).toEqual(['u1']);
      expect(callArgs.where.targetId.in).toHaveLength(2);
      expect(callArgs.where.targetId.in).toContain('t1');
      expect(callArgs.where.targetId.in).toContain('t2');
    });

    it('distinguishes between POST and COMMENT target types', async () => {
      // Same user and target but different types
      prisma.upvote.findMany.mockResolvedValueOnce([
        { userId: 'u1', targetId: 't1', targetType: 'POST' },
        // u1:t1:COMMENT is NOT in the results
      ]);

      const [postUpvote, commentUpvote] = await Promise.all([
        loaders.hasUpvoted.load('u1:t1:POST'),
        loaders.hasUpvoted.load('u1:t1:COMMENT'),
      ]);

      expect(postUpvote).toBe(true);
      expect(commentUpvote).toBe(false);
    });

    it('handles mixed results across multiple users and targets', async () => {
      prisma.upvote.findMany.mockResolvedValueOnce([
        { userId: 'u1', targetId: 'p1', targetType: 'POST' },
        { userId: 'u2', targetId: 'c1', targetType: 'COMMENT' },
        { userId: 'u3', targetId: 'p1', targetType: 'POST' },
      ]);

      const keys = [
        'u1:p1:POST', // exists
        'u1:c1:COMMENT', // not exists (u1 didn't upvote c1)
        'u2:c1:COMMENT', // exists
        'u2:p1:POST', // not exists (u2 didn't upvote p1)
        'u3:p1:POST', // exists
        'u3:p2:POST', // not exists (p2 not in results)
      ];

      const results = await Promise.all(keys.map((k) => loaders.hasUpvoted.load(k)));

      expect(results).toEqual([true, false, true, false, true, false]);
    });
  });

  // =========================================================================
  // Cross-cutting: DataLoader caching within a single instance
  // =========================================================================

  describe('DataLoader per-request caching', () => {
    it('caches results within the same DataLoader instance (no re-fetch)', async () => {
      const user = makeUser('u1');
      prisma.user.findMany.mockResolvedValueOnce([user]);

      // First load triggers the batch function
      const first = await loaders.userById.load('u1');
      // Second load should return the cached value without a new query
      const second = await loaders.userById.load('u1');

      expect(first).toEqual(user);
      expect(second).toEqual(user);
      expect(prisma.user.findMany).toHaveBeenCalledOnce();
    });

    it('fresh DataLoader instances do not share cache', async () => {
      const user = makeUser('u1');
      prisma.user.findMany.mockResolvedValue([user]);

      // Load from first set of loaders
      await loaders.userById.load('u1');

      // Create a new set of loaders (simulating a new request)
      const freshLoaders = createDataLoaders(
        prisma as unknown as Parameters<typeof createDataLoaders>[0],
      );
      await freshLoaders.userById.load('u1');

      // Both sets should have issued their own query
      expect(prisma.user.findMany).toHaveBeenCalledTimes(2);
    });
  });

  // =========================================================================
  // Bounded per-key list queries (api-database-types-18 / -19)
  // =========================================================================

  describe('bounded list loaders', () => {
    /** Returns more rows than any bound, so a loader that slices in memory would still pass a length check. */
    const manyRows = <T>(make: (i: number) => T, n = 500): T[] =>
      Array.from({ length: n }, (_, i) => make(i));

    it('childFoldersByParentId issues one bounded query per key, filtered by parent and owner', async () => {
      prisma.folder.findMany.mockResolvedValue([]);
      await Promise.all([
        loaders.childFoldersByParentId.load('p1:u1'),
        loaders.childFoldersByParentId.load('p2:u2'),
      ]);
      expect(prisma.folder.findMany).toHaveBeenCalledTimes(2);
      expect(prisma.folder.findMany).toHaveBeenNthCalledWith(1, {
        where: { parentId: 'p1', userId: 'u1' },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: 200,
      });
      expect(prisma.folder.findMany).toHaveBeenNthCalledWith(2, {
        where: { parentId: 'p2', userId: 'u2' },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: 200,
      });
    });

    it('foldersByUserId passes take 200 per key and does not slice', async () => {
      const rows = manyRows((i) => makeFolder(`f${i}`));
      prisma.folder.findMany.mockResolvedValue(rows);
      const result = await loaders.foldersByUserId.load('u1');
      expect(prisma.folder.findMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: 200,
      });
      expect(result).toBe(rows);
    });

    it('forumPostsByUserId issues one query per key with take 20 and an id tiebreak', async () => {
      prisma.forumPost.findMany.mockResolvedValue([]);
      await Promise.all([
        loaders.forumPostsByUserId.load('u1'),
        loaders.forumPostsByUserId.load('u2'),
      ]);
      expect(prisma.forumPost.findMany).toHaveBeenCalledTimes(2);
      expect(prisma.forumPost.findMany).toHaveBeenNthCalledWith(2, {
        where: { userId: 'u2', deletedAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 20,
      });
    });

    it('commentsByPostId issues one query per key with take 20 and an id tiebreak', async () => {
      prisma.comment.findMany.mockResolvedValue([]);
      await Promise.all([loaders.commentsByPostId.load('p1'), loaders.commentsByPostId.load('p2')]);
      expect(prisma.comment.findMany).toHaveBeenCalledTimes(2);
      expect(prisma.comment.findMany).toHaveBeenNthCalledWith(1, {
        where: { postId: 'p1', parentId: null, deletedAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 20,
      });
    });

    it('repliesByParentCommentId issues one query per key with take 50 and an id tiebreak', async () => {
      prisma.comment.findMany.mockResolvedValue([]);
      await Promise.all([
        loaders.repliesByParentCommentId.load('c1'),
        loaders.repliesByParentCommentId.load('c2'),
      ]);
      expect(prisma.comment.findMany).toHaveBeenCalledTimes(2);
      expect(prisma.comment.findMany).toHaveBeenNthCalledWith(2, {
        where: { parentId: 'c2', deletedAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 50,
      });
    });

    it('worksheetsByFolderId filters folderId and userId in SQL with take 50', async () => {
      prisma.worksheet.findMany.mockResolvedValue([]);
      await Promise.all([
        loaders.worksheetsByFolderId.load('f1:u1'),
        loaders.worksheetsByFolderId.load('f2:u2'),
      ]);
      expect(prisma.worksheet.findMany).toHaveBeenCalledTimes(2);
      expect(prisma.worksheet.findMany).toHaveBeenNthCalledWith(1, {
        where: { folderId: 'f1', userId: 'u1', deletedAt: null },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: 50,
      });
    });

    it('worksheetsByUserId queries each key with its scope filter and take 20', async () => {
      prisma.worksheet.findMany.mockResolvedValue([]);
      await Promise.all([
        loaders.worksheetsByUserId.load('u1:all'),
        loaders.worksheetsByUserId.load('u1:public'),
      ]);
      expect(prisma.worksheet.findMany).toHaveBeenCalledTimes(2);
      expect(prisma.worksheet.findMany).toHaveBeenNthCalledWith(1, {
        where: { userId: 'u1', deletedAt: null },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: 20,
      });
      expect(prisma.worksheet.findMany).toHaveBeenNthCalledWith(2, {
        where: { userId: 'u1', deletedAt: null, visibility: 'PUBLIC' },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: 20,
      });
    });

    it('keeps results aligned with keys when keys resolve out of order', async () => {
      prisma.comment.findMany.mockImplementation(
        async ({ where }: { where: { postId: string } }) =>
          where.postId === 'pa' ? [makeComment('ca', 'pa')] : [],
      );
      const [a, b] = await Promise.all([
        loaders.commentsByPostId.load('pa'),
        loaders.commentsByPostId.load('pb'),
      ]);
      expect(a.map((c) => c.id)).toEqual(['ca']);
      expect(b).toEqual([]);
    });
  });

  // =========================================================================
  // Structure validation
  // =========================================================================

  describe('createDataLoaders return structure', () => {
    it('returns an object with all 16 DataLoader instances', () => {
      const loaderKeys: (keyof DataLoaders)[] = [
        'userById',
        'folderById',
        'worksheetById',
        'worksheetSharesByWorksheetId',
        'childFoldersByParentId',
        'upvoteCountByTargetId',
        'commentCountByPostId',
        'forumPostById',
        'commentById',
        'repliesByParentCommentId',
        'worksheetsByFolderId',
        'foldersByUserId',
        'forumPostsByUserId',
        'commentsByPostId',
        'worksheetsByUserId',
        'hasUpvoted',
      ];

      for (const key of loaderKeys) {
        expect(loaders[key]).toBeDefined();
        expect(loaders[key]).toBeInstanceOf(DataLoader);
      }
    });
  });
});
