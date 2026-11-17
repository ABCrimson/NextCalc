/**
 * Validation Schemas for Learning Platform API
 *
 * Zod schemas for runtime validation of API requests
 */

import { z } from 'zod';
import { MAX_WORKSHEET_CELLS, worksheetCellSchema } from './worksheet';

// ============================================================================
// Problem Schemas
// ============================================================================

export const ProblemListQuerySchema = z.object({
  difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'MASTER']).optional(),
  topicIds: z
    .string()
    .optional()
    .transform((val) => (val ? val.split(',') : undefined)),
  search: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  sortBy: z.enum(['popularity', 'difficulty', 'createdAt', 'points']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const ProblemSubmissionSchema = z.object({
  submission: z.string().min(1),
  timeSpent: z.number().int().min(0),
  hintsUsed: z.number().int().min(0).default(0),
});

// ============================================================================
// Progress Schemas
// ============================================================================

export const AttemptCreateSchema = z.object({
  problemId: z.string(),
  correct: z.boolean(),
  timeSpent: z.number().int().min(0),
  hintsUsed: z.number().int().min(0).default(0),
  submission: z.string(),
  feedback: z.string().optional(),
});

export const FavoriteCreateSchema = z.object({
  problemId: z.string(),
});

// ============================================================================
// Server Action Schemas
// ============================================================================

export const AnswerSubmissionSchema = z.object({
  problemId: z.string().min(1),
  // Bounded: the answer drives symbolic simplification and numeric probing
  answer: z.string().min(1).max(1000),
  timeSpent: z.coerce.number().int().min(0).default(0),
  hintsUsed: z.coerce.number().int().min(0).default(0),
});

export const HintRequestSchema = z.object({
  problemId: z.string().min(1),
  hintOrder: z.coerce.number().int().min(1),
});

export const FavoriteToggleSchema = z.object({
  problemId: z.string().min(1),
});

export const BookmarkToggleSchema = z.object({
  definitionId: z.string().min(1).max(255),
});

// ============================================================================
// Worksheet Schemas
// ============================================================================

/** Upper bound on a saved worksheet's serialised cell list, in characters. */
export const MAX_WORKSHEET_CELLS_JSON_LENGTH = 512_000;

/**
 * A worksheet's cell list, validated after decoding with `worksheetJsonReviver`
 * both when it is saved and when it is loaded back for the editor.
 */
export const WorksheetCellsSchema = z.array(worksheetCellSchema).max(MAX_WORKSHEET_CELLS);

export const SaveWorksheetSchema = z.object({
  worksheetId: z.string().optional(),
  title: z.string().min(1).max(255),
  // JSON array written with worksheetJsonReplacer, minimum "[]"
  cells: z.string().min(2).max(MAX_WORKSHEET_CELLS_JSON_LENGTH),
  expectedVersion: z.coerce.number().int().min(0).default(0),
});

export const LoadWorksheetSchema = z.object({
  worksheetId: z.string().min(1),
});

export const DeleteWorksheetSchema = z.object({
  worksheetId: z.string().min(1),
});

/** Publish/unpublish a worksheet to the public GPU Lab gallery. */
export const SetWorksheetVisibilitySchema = z.object({
  worksheetId: z.string().min(1),
  visibility: z.enum(['PUBLIC', 'PRIVATE']),
});

/**
 * One answered practice problem. Correctness and points are decided on the
 * server by grading `answer` against the stored problem, never sent by the client.
 */
export const PracticeAttemptSchema = z.object({
  sessionId: z.string().optional(),
  problemId: z.string().min(1),
  answer: z.string().min(1).max(1000),
  timeSpent: z.coerce.number().int().min(0).default(0),
  // Session config (used to create session on first attempt)
  topic: z.string().optional(),
  difficulty: z.string().optional(),
  questionCount: z.coerce.number().int().min(1).default(5),
  timeLimit: z.coerce.number().int().min(0).optional(),
  adaptive: z.boolean().default(false),
});

/**
 * Client-reported session results. Points and the stored score are computed
 * on the server (from graded Attempt rows, or 10 per self-reported correct
 * answer capped by the session's wall-clock duration), so neither is accepted
 * here. `accuracy` is a percentage in [0, 100], the scale the profile renders.
 */
export const PracticeSessionCompleteSchema = z.object({
  sessionId: z.string().min(1),
  accuracy: z.coerce.number().min(0).max(100),
  bestStreak: z.coerce.number().int().min(0).max(10_000),
  totalTime: z.coerce.number().int().min(0),
  // Self-reported aggregates for sessions without graded Attempt rows (drill
  // and the static-bank practice page)
  correctCount: z.coerce.number().int().min(0).max(10_000).optional(),
  topicSlug: z.string().min(1).max(255).optional(),
});

// ============================================================================
// Knowledge Base Schemas
// ============================================================================

export const TopicQuerySchema = z.object({
  category: z
    .enum([
      'CALCULUS',
      'ALGEBRA',
      'TOPOLOGY',
      'ANALYSIS',
      'GEOMETRY',
      'NUMBER_THEORY',
      'ALGORITHMS',
      'GAME_THEORY',
      'CHAOS_THEORY',
      'CRYPTOGRAPHY',
      'QUANTUM',
      'OPTIMIZATION',
      'PROBABILITY',
      'STATISTICS',
    ])
    .optional(),
});

export const SearchQuerySchema = z.object({
  q: z.string().min(2),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// ============================================================================
// Type Exports
// ============================================================================

export type ProblemListQuery = z.infer<typeof ProblemListQuerySchema>;
export type ProblemSubmission = z.infer<typeof ProblemSubmissionSchema>;
export type AttemptCreate = z.infer<typeof AttemptCreateSchema>;
export type FavoriteCreate = z.infer<typeof FavoriteCreateSchema>;
export type TopicQuery = z.infer<typeof TopicQuerySchema>;
export type SearchQuery = z.infer<typeof SearchQuerySchema>;
export type AnswerSubmission = z.infer<typeof AnswerSubmissionSchema>;
export type HintRequest = z.infer<typeof HintRequestSchema>;
export type FavoriteToggle = z.infer<typeof FavoriteToggleSchema>;
export type BookmarkToggle = z.infer<typeof BookmarkToggleSchema>;
export type PracticeAttempt = z.infer<typeof PracticeAttemptSchema>;
export type PracticeSessionComplete = z.infer<typeof PracticeSessionCompleteSchema>;
export type SaveWorksheet = z.infer<typeof SaveWorksheetSchema>;
export type LoadWorksheet = z.infer<typeof LoadWorksheetSchema>;
export type DeleteWorksheet = z.infer<typeof DeleteWorksheetSchema>;
export type SetWorksheetVisibility = z.infer<typeof SetWorksheetVisibilitySchema>;
