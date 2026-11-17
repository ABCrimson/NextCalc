/**
 * Input Validation with Zod
 *
 * Defines validation schemas for all GraphQL inputs to ensure:
 * - Type safety at runtime
 * - Data integrity
 * - Security (length and size limits)
 *
 * @see https://zod.dev
 */

import { MAX_WORKSHEET_CELLS, parseStoredWorksheetCells } from '@nextcalc/contracts';
import { z } from 'zod';
import { ValidationError } from './errors';

// ============================================================================
// COMMON SCHEMAS
// ============================================================================

/**
 * Every Prisma model id is `@default(cuid(2))`. A cuid2 is lowercase
 * alphanumeric, starts with a letter and is at most 32 characters long.
 */
export const idSchema = z
  .cuid2()
  .regex(/^[a-z]/, 'Invalid cuid2: must start with a letter')
  .max(32);

export const emailSchema = z.email().max(255);

export const nameSchema = z.string().trim().min(1).max(255);

export const urlSchema = z.url().max(2048);

export const textSchema = z.string().trim().max(10000);

export const markdownSchema = z.string().trim().max(50000);

// ============================================================================
// USER SCHEMAS
// ============================================================================

export const updateUserProfileSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  image: urlSchema.optional(),
});

export type UpdateUserProfileInput = z.infer<typeof updateUserProfileSchema>;

// ============================================================================
// WORKSHEET SCHEMAS
// ============================================================================

/**
 * A worksheet's `content` in its stored form: a JSON array of cells in the
 * shape of `@nextcalc/contracts` `worksheetCellSchema`, with bigint and
 * non-finite variable values tagged by `worksheetJsonReplacer`. It is checked
 * in its decoded form and kept as sent, so the tags survive into the jsonb
 * column and the web editor reads the row back unchanged.
 */
const storedWorksheetContentSchema = z
  .array(z.json())
  .max(MAX_WORKSHEET_CELLS)
  .superRefine((content, ctx) => {
    const decoded = parseStoredWorksheetCells(content);
    if (decoded.success) return;
    for (const issue of decoded.error.issues) {
      ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path });
    }
  })
  .describe(
    `Worksheet cell array (@nextcalc/contracts worksheetCellSchema), at most ${MAX_WORKSHEET_CELLS} cells`,
  );

export const createWorksheetSchema = z.object({
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().max(1000).optional(),
  content: storedWorksheetContentSchema,
  visibility: z.enum(['PRIVATE', 'UNLISTED', 'PUBLIC']).optional(),
  folderId: idSchema.optional(),
});

export type CreateWorksheetInput = z.infer<typeof createWorksheetSchema>;

export const updateWorksheetSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().max(1000).optional(),
  content: storedWorksheetContentSchema.optional(),
  visibility: z.enum(['PRIVATE', 'UNLISTED', 'PUBLIC']).optional(),
  folderId: idSchema.nullable().optional(),
});

export type UpdateWorksheetInput = z.infer<typeof updateWorksheetSchema>;

// ============================================================================
// FOLDER SCHEMAS
// ============================================================================

export const createFolderSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  parentId: idSchema.optional(),
});

export type CreateFolderInput = z.infer<typeof createFolderSchema>;

export const updateFolderSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  parentId: idSchema.nullable().optional(),
});

export type UpdateFolderInput = z.infer<typeof updateFolderSchema>;

// ============================================================================
// FORUM SCHEMAS
// ============================================================================

export const createForumPostSchema = z.object({
  title: z.string().trim().min(3).max(255),
  content: markdownSchema.min(10),
  tags: z.array(z.string().trim().min(1).max(50)).min(1).max(5),
});

export type CreateForumPostInput = z.infer<typeof createForumPostSchema>;

export const updateForumPostSchema = z.object({
  title: z.string().trim().min(3).max(255).optional(),
  content: markdownSchema.min(10).optional(),
  tags: z.array(z.string().trim().min(1).max(50)).min(1).max(5).optional(),
});

export type UpdateForumPostInput = z.infer<typeof updateForumPostSchema>;

// ============================================================================
// COMMENT SCHEMAS
// ============================================================================

export const createCommentSchema = z.object({
  postId: idSchema,
  content: z.string().trim().min(1).max(5000),
  parentId: idSchema.optional(),
});

export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const updateCommentSchema = z.object({
  content: z.string().trim().min(1).max(5000),
});

export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;

// ============================================================================
// SHARE SCHEMAS
// ============================================================================

export const shareWorksheetSchema = z.object({
  worksheetId: idSchema,
  sharedWith: z.string().trim().min(1).max(255), // Email or user ID
  permission: z.enum(['VIEW', 'EDIT']),
});

export type ShareWorksheetInput = z.infer<typeof shareWorksheetSchema>;

// ============================================================================
// SHARED CALCULATION SCHEMAS
// ============================================================================

export const shareCalculationSchema = z.object({
  latex: z.string().trim().min(1).max(10000),
  expression: z.string().trim().min(1).max(10000),
  title: z.string().trim().max(255).optional(),
  description: z.string().trim().max(2000).optional(),
  result: z.string().trim().max(10000).optional(),
});

export type ShareCalculationInput = z.infer<typeof shareCalculationSchema>;

// ============================================================================
// CALCULATION SCHEMAS
// ============================================================================

export const calculationSchema = z.object({
  expression: z.string().min(1).max(10000),
  variables: z.record(z.string(), z.unknown()).optional(),
  precision: z.number().int().min(1).max(64).optional(),
});

export type CalculationInput = z.infer<typeof calculationSchema>;

/**
 * A history entry as the calculator showed it. `result` comes from the client
 * because the calculator evaluates with its angle unit and exact mode, which
 * the server's evaluator does not know.
 */
export const saveCalculationSchema = z.object({
  expression: z.string().min(1).max(10000),
  result: z.string().min(1).max(10000),
  mode: z.enum(['approximate', 'exact', 'scientific']).nullish(),
  latex: z.string().max(10000).nullish(),
});

export type SaveCalculationInput = z.infer<typeof saveCalculationSchema>;

// ============================================================================
// FILTER SCHEMAS
// ============================================================================

export const worksheetFilterSchema = z.object({
  visibility: z.enum(['PRIVATE', 'UNLISTED', 'PUBLIC']).optional(),
  folderId: idSchema.optional(),
  search: z.string().trim().max(100).optional(),
});

export type WorksheetFilterInput = z.infer<typeof worksheetFilterSchema>;

export const forumPostFilterSchema = z.object({
  tags: z.array(z.string()).optional(),
  isPinned: z.boolean().optional(),
  isClosed: z.boolean().optional(),
  search: z.string().trim().max(100).optional(),
});

export type ForumPostFilterInput = z.infer<typeof forumPostFilterSchema>;

// ============================================================================
// PAGINATION SCHEMAS
// ============================================================================

export const paginationSchema = z.object({
  cursor: idSchema.optional(),
  limit: z.number().int().min(1).max(100).default(20),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

// ============================================================================
// VALIDATION HELPER
// ============================================================================

/**
 * Validate input against schema
 *
 * @param schema - Zod schema
 * @param input - Input to validate
 * @returns Validated and parsed input
 * @throws ValidationError whose `validationErrors` extension maps each full dot
 *   path (`content.cells.0.type`, `_root` for the value itself) to its messages.
 *   `z.flattenError` keys by the first path segment only, so the map is built here.
 */
export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);

  if (!result.success) {
    const fieldErrors: Record<string, string[]> = {};
    const summary: string[] = [];
    for (const issue of result.error.issues) {
      const path = issue.path.join('.');
      const key = path || '_root';
      fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
      summary.push(`${path}: ${issue.message}`);
    }
    throw new ValidationError(`Validation failed: ${summary.join(', ')}`, undefined, fieldErrors);
  }

  return result.data;
}
