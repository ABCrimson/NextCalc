/**
 * Request schemas shared by the rate-limiter routes and their tests.
 *
 * They live outside `index.ts` because the Workers runtime treats every named export of the main
 * module as an entrypoint; `index.ts` exports only the Durable Object class.
 */

import { z } from 'zod';

export const identifierSchema = z.string().min(1).max(200);
export const tierSchema = z.enum(['free', 'pro', 'enterprise']);

/** The `/check` request body. */
export const checkSchema = z.object({
  identifier: identifierSchema,
  tier: tierSchema.optional().default('free'),
});
