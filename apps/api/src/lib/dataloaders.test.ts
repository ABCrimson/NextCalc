/**
 * Soft-delete visibility of the by-id loaders.
 *
 * Comment.post and Comment.parent resolve through forumPostById and
 * commentById, so those loaders must never hand back a soft-deleted row.
 */

import type { PrismaClient } from '@nextcalc/database';
import { describe, expect, it, vi } from 'vitest';
import { createDataLoaders } from './dataloaders';

describe('by-id loaders exclude soft-deleted rows', () => {
  it('forumPostById queries only rows with deletedAt null', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const loaders = createDataLoaders({ forumPost: { findMany } } as unknown as PrismaClient);

    await expect(loaders.forumPostById.load('post1')).resolves.toBeNull();
    expect(findMany).toHaveBeenCalledWith({ where: { id: { in: ['post1'] }, deletedAt: null } });
  });

  it('commentById queries only rows with deletedAt null', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const loaders = createDataLoaders({ comment: { findMany } } as unknown as PrismaClient);

    await expect(loaders.commentById.load('comment1')).resolves.toBeNull();
    expect(findMany).toHaveBeenCalledWith({ where: { id: { in: ['comment1'] }, deletedAt: null } });
  });
});
