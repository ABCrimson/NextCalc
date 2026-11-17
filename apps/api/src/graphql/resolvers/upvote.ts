/**
 * Upvote Resolvers
 *
 * Handles toggling upvotes on posts and comments.
 * The toggle is race-safe: delete-by-unique-key, else create and accept P2002.
 */

import type { UpvoteTarget } from '@nextcalc/database';
import type { GraphQLContext } from '../../lib/context';
import { requireAuth } from '../../lib/context';
import { NotFoundError } from '../../lib/errors';

export const upvoteResolvers = {
  Mutation: {
    toggleUpvote: async (
      _parent: unknown,
      args: { targetId: string; targetType: UpvoteTarget },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);

      // Verify target exists
      if (args.targetType === 'POST') {
        const post = await context.prisma.forumPost.findUnique({
          where: { id: args.targetId },
          select: { id: true, deletedAt: true },
        });
        if (!post || post.deletedAt) {
          throw new NotFoundError('ForumPost', args.targetId);
        }
      } else {
        const comment = await context.prisma.comment.findUnique({
          where: { id: args.targetId },
          select: { id: true, deletedAt: true },
        });
        if (!comment || comment.deletedAt) {
          throw new NotFoundError('Comment', args.targetId);
        }
      }

      const key = {
        userId: user.id,
        targetId: args.targetId,
        targetType: args.targetType,
      };

      // deleteMany on the unique key removes the upvote in one statement, so
      // concurrent clicks cannot both observe it. When nothing was removed, create
      // it; a unique violation means a concurrent click created it first, which is
      // the same end state.
      const removed = await context.prisma.upvote.deleteMany({ where: key });
      if (removed.count === 0) {
        try {
          await context.prisma.upvote.create({ data: key });
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'P2002')) {
            throw error;
          }
        }
      }

      const upvoteCount = await context.prisma.upvote.count({
        where: { targetId: args.targetId, targetType: args.targetType },
      });

      return { upvoted: removed.count === 0, upvoteCount };
    },
  },
};
