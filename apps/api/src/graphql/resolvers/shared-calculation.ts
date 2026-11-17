/**
 * Shared Calculation Resolvers
 *
 * Handles creating and retrieving shared calculations via short URL codes.
 * Anonymous sharing is permitted (no auth required for the mutation).
 */

import crypto from 'node:crypto';
import type { GraphQLContext } from '../../lib/context';
import { ValidationError } from '../../lib/errors';
import { shareCalculationSchema, validate } from '../../lib/validation';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const CODE_LENGTH = 8;
const MAX_INSERT_ATTEMPTS = 5;

/**
 * Generate a cryptographically random 8-character alphanumeric code.
 * Each character comes from crypto.randomInt, which is uniform over the 62-symbol
 * alphabet (no modulo bias).
 */
function generateShortCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  }
  return code;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'P2002';
}

export const sharedCalculationResolvers = {
  Query: {
    /**
     * Look up a shared calculation by its short code.
     * Returns null if not found or if the share has expired.
     */
    sharedCalculation: async (
      _parent: unknown,
      args: { shortCode: string },
      context: GraphQLContext,
    ) => {
      const shortCode = args.shortCode.trim();
      if (shortCode.length === 0 || shortCode.length > 8) {
        return null;
      }

      const shared = await context.prisma.sharedCalculation.findUnique({
        where: { shortCode },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              image: true,
            },
          },
        },
      });

      if (!shared) return null;

      // Check expiry
      if (shared.expiresAt && shared.expiresAt < new Date()) {
        return null;
      }

      return shared;
    },
  },

  Mutation: {
    /**
     * Create a shared calculation.
     * Authentication is optional — anonymous shares are allowed.
     * When the user is signed in, the share is linked to their account.
     */
    shareCalculation: async (
      _parent: unknown,
      args: {
        latex: string;
        expression: string;
        title?: string;
        description?: string;
        result?: string;
      },
      context: GraphQLContext,
    ) => {
      const input = validate(shareCalculationSchema, {
        latex: args.latex,
        expression: args.expression,
        ...(args.title ? { title: args.title } : {}),
        ...(args.description ? { description: args.description } : {}),
        ...(args.result ? { result: args.result } : {}),
      });

      // Insert directly and retry on a unique violation: a lookup first would race.
      for (let attempt = 0; attempt < MAX_INSERT_ATTEMPTS; attempt++) {
        try {
          return await context.prisma.sharedCalculation.create({
            data: {
              shortCode: generateShortCode(),
              latex: input.latex,
              expression: input.expression,
              ...(input.title ? { title: input.title } : {}),
              ...(input.description ? { description: input.description } : {}),
              ...(input.result ? { result: input.result } : {}),
              ...(context.user ? { userId: context.user.id } : {}),
            },
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  image: true,
                },
              },
            },
          });
        } catch (error) {
          if (!isUniqueViolation(error)) throw error;
        }
      }
      throw new ValidationError('Failed to generate a unique share code. Please try again.');
    },
  },
};
