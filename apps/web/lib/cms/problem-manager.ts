/**
 * Problem Manager - Content Management System for Problems
 *
 * Handles CRUD operations for problems, hints, test cases, and examples.
 * Provides type-safe interfaces for problem creation and management.
 *
 * @module cms/problem-manager
 */

import 'server-only';

import fs from 'node:fs/promises';
import path from 'node:path';
import { type Difficulty, type Prisma, type Problem, prisma } from '@nextcalc/database';
import matter from 'gray-matter';
import { z } from 'zod';

// ============================================================================
// Single-problem projections
// ============================================================================

/** Relations every single-problem read loads. */
const PROBLEM_DETAIL_INCLUDE = {
  topics: { include: { topic: true } },
  examples: { orderBy: { order: 'asc' } },
} satisfies Prisma.ProblemInclude;

/** Attempt and favorite counts shown on a problem's page. */
const PROBLEM_COUNTS_INCLUDE = {
  _count: { select: { attempts: true, favorites: true } },
} satisfies Prisma.ProblemInclude;

/**
 * Public projection. The answer key stays on the server: hints carry only
 * their order and cost (the requestHint action serves their content to
 * signed-in users), test cases only their visible inputs, and the worked
 * solution is omitted. Answers are graded server-side by submitAnswer.
 */
const PUBLIC_PROBLEM_OMIT = { solution: true, solutionCode: true } satisfies Prisma.ProblemOmit;

const PUBLIC_PROBLEM_INCLUDE = {
  ...PROBLEM_DETAIL_INCLUDE,
  hints: { select: { id: true, order: true, pointCost: true }, orderBy: { order: 'asc' } },
  testCases: {
    where: { isHidden: false },
    select: { id: true, input: true, order: true },
    orderBy: { order: 'asc' },
  },
} satisfies Prisma.ProblemInclude;

/** Admin projection: every hint, every test case (hidden ones included) and the solution. */
const ADMIN_PROBLEM_INCLUDE = {
  ...PROBLEM_DETAIL_INCLUDE,
  hints: { orderBy: { order: 'asc' } },
  testCases: { orderBy: { order: 'asc' } },
} satisfies Prisma.ProblemInclude;

// ============================================================================
// Validation Schemas (Zod)
// ============================================================================

export const ProblemCreateSchema = z.object({
  title: z.string().min(5).max(255),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  description: z.string().min(10),
  difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'MASTER']),
  content: z.string().min(50), // Markdown problem statement
  solution: z.string().min(50), // Markdown solution
  solutionCode: z.string().optional(),
  estimatedTime: z.number().int().min(1).max(300).default(15),
  points: z.number().int().min(1).max(1000).default(10),
  topics: z.array(z.string()).min(1), // Topic IDs
  hints: z
    .array(
      z.object({
        content: z.string(),
        order: z.number().int().default(0),
        pointCost: z.number().int().default(5),
      }),
    )
    .optional(),
  testCases: z
    .array(
      z.object({
        input: z.string(),
        expected: z.string(),
        isHidden: z.boolean().default(false),
        order: z.number().int().default(0),
      }),
    )
    .optional(),
});

export const ProblemUpdateSchema = ProblemCreateSchema.partial();

export const ProblemFilterSchema = z.object({
  difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'MASTER']).optional(),
  topicIds: z.array(z.string()).optional(),
  search: z.string().optional(),
  minPoints: z.number().int().optional(),
  maxPoints: z.number().int().optional(),
  limit: z.number().int().min(1).max(100).default(20),
  offset: z.number().int().min(0).default(0),
  sortBy: z.enum(['popularity', 'difficulty', 'createdAt', 'points']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type ProblemCreateInput = z.infer<typeof ProblemCreateSchema>;
export type ProblemUpdateInput = z.infer<typeof ProblemUpdateSchema>;
export type ProblemFilters = z.infer<typeof ProblemFilterSchema>;

// ============================================================================
// Problem Manager Class
// ============================================================================

export const ProblemManager = {
  /**
   * Create a new problem with hints and test cases
   */
  async createProblem(data: ProblemCreateInput): Promise<Problem> {
    const validated = ProblemCreateSchema.parse(data);

    const problem = await prisma.problem.create({
      data: {
        title: validated.title,
        slug: validated.slug,
        description: validated.description,
        difficulty: validated.difficulty as Difficulty,
        content: validated.content,
        solution: validated.solution,
        ...(validated.solutionCode !== undefined && { solutionCode: validated.solutionCode }),
        estimatedTime: validated.estimatedTime,
        points: validated.points,

        // Create relationships
        topics: {
          create: validated.topics.map((topicId) => ({
            topicId,
          })),
        },

        ...(validated.hints && {
          hints: {
            create: validated.hints.map((hint, idx) => ({
              content: hint.content,
              order: hint.order ?? idx,
              pointCost: hint.pointCost,
            })),
          },
        }),

        ...(validated.testCases && {
          testCases: {
            create: validated.testCases.map((tc, idx) => ({
              input: tc.input,
              expected: tc.expected,
              isHidden: tc.isHidden,
              order: tc.order ?? idx,
            })),
          },
        }),
      },
      include: {
        topics: { include: { topic: true } },
        hints: { orderBy: { order: 'asc' } },
        testCases: { orderBy: { order: 'asc' } },
      },
    });

    return problem;
  },

  /**
   * Update an existing problem
   */
  async updateProblem(id: string, data: ProblemUpdateInput): Promise<Problem> {
    const validated = ProblemUpdateSchema.parse(data);

    const updateData: Prisma.ProblemUpdateInput = {
      ...(validated.title && { title: validated.title }),
      ...(validated.slug && { slug: validated.slug }),
      ...(validated.description && { description: validated.description }),
      ...(validated.difficulty && { difficulty: validated.difficulty as Difficulty }),
      ...(validated.content && { content: validated.content }),
      ...(validated.solution && { solution: validated.solution }),
      ...(validated.solutionCode !== undefined && { solutionCode: validated.solutionCode }),
      ...(validated.estimatedTime && { estimatedTime: validated.estimatedTime }),
      ...(validated.points && { points: validated.points }),
    };

    // Update topic relationships if provided
    if (validated.topics) {
      updateData.topics = {
        deleteMany: {},
        create: validated.topics.map((topicId) => ({ topicId })),
      };
    }

    return await prisma.problem.update({
      where: { id },
      data: updateData,
      include: {
        topics: { include: { topic: true } },
        hints: { orderBy: { order: 'asc' } },
        testCases: { orderBy: { order: 'asc' } },
      },
    });
  },

  /**
   * Soft delete a problem
   */
  async deleteProblem(id: string): Promise<void> {
    await prisma.problem.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  },

  /**
   * Hard delete a problem (admin only)
   */
  async hardDeleteProblem(id: string): Promise<void> {
    await prisma.problem.delete({
      where: { id },
    });
  },

  /**
   * Get problems with filtering, pagination, and sorting
   */
  async getProblems(filters: Partial<ProblemFilters> = {}) {
    const validated = ProblemFilterSchema.parse(filters);

    const where: Prisma.ProblemWhereInput = {
      deletedAt: null,
      ...(validated.difficulty && { difficulty: validated.difficulty as Difficulty }),
      ...(validated.topicIds &&
        validated.topicIds.length > 0 && {
          topics: {
            some: {
              topicId: { in: validated.topicIds },
            },
          },
        }),
      ...(validated.minPoints && { points: { gte: validated.minPoints } }),
      ...(validated.maxPoints && { points: { lte: validated.maxPoints } }),
      ...(validated.search && {
        OR: [
          { title: { contains: validated.search, mode: 'insensitive' } },
          { description: { contains: validated.search, mode: 'insensitive' } },
        ],
      }),
    };

    const orderBy: Prisma.ProblemOrderByWithRelationInput =
      validated.sortBy === 'popularity'
        ? { popularity: validated.sortOrder }
        : validated.sortBy === 'difficulty'
          ? { difficulty: validated.sortOrder }
          : validated.sortBy === 'points'
            ? { points: validated.sortOrder }
            : { createdAt: validated.sortOrder };

    const [problems, total] = await Promise.all([
      prisma.problem.findMany({
        where,
        include: {
          topics: {
            include: {
              topic: {
                select: { id: true, name: true, slug: true, category: true },
              },
            },
          },
          _count: {
            select: {
              attempts: true,
              favorites: true,
            },
          },
        },
        orderBy,
        take: validated.limit,
        skip: validated.offset,
      }),
      prisma.problem.count({ where }),
    ]);

    return {
      problems,
      total,
      hasMore: validated.offset + validated.limit < total,
      page: Math.floor(validated.offset / validated.limit) + 1,
      totalPages: Math.ceil(total / validated.limit),
    };
  },

  /**
   * Catalogue-wide counts for the problems browser: live problems, the topics
   * they are tagged with, and the difficulty levels in use.
   */
  async getCatalogueStats(): Promise<{ problems: number; topics: number; difficulties: number }> {
    const live = { deletedAt: null } satisfies Prisma.ProblemWhereInput;
    const [problems, topics, difficulties] = await Promise.all([
      prisma.problem.count({ where: live }),
      prisma.topic.count({ where: { problems: { some: { problem: live } } } }),
      prisma.problem.groupBy({ by: ['difficulty'], where: live }),
    ]);
    return { problems, topics, difficulties: difficulties.length };
  },

  /**
   * Get a single problem by slug. The public projection (the default) leaves
   * the answer key out; `includeAnswerKey` (admins) loads all of it.
   */
  async getProblemBySlug(slug: string, includeAnswerKey = false) {
    const problem = includeAnswerKey
      ? await prisma.problem.findUnique({
          where: { slug },
          include: { ...ADMIN_PROBLEM_INCLUDE, ...PROBLEM_COUNTS_INCLUDE },
        })
      : await prisma.problem.findUnique({
          where: { slug },
          omit: PUBLIC_PROBLEM_OMIT,
          include: { ...PUBLIC_PROBLEM_INCLUDE, ...PROBLEM_COUNTS_INCLUDE },
        });

    if (!problem || problem.deletedAt) {
      return null;
    }

    return problem;
  },

  /**
   * Counts one public view of a problem. Reads never write: callers record a
   * view explicitly (the problem API does it in `after()`, once the response
   * is sent), so admin reads and re-renders leave popularity untouched.
   */
  async recordProblemView(id: string): Promise<void> {
    await prisma.problem.update({
      where: { id },
      data: { popularity: { increment: 1 } },
      select: { id: true },
    });
  },

  /**
   * Get a problem by ID, with the same projection rules as getProblemBySlug.
   */
  async getProblemById(id: string, includeAnswerKey = false) {
    const problem = includeAnswerKey
      ? await prisma.problem.findUnique({ where: { id }, include: ADMIN_PROBLEM_INCLUDE })
      : await prisma.problem.findUnique({
          where: { id },
          omit: PUBLIC_PROBLEM_OMIT,
          include: PUBLIC_PROBLEM_INCLUDE,
        });

    if (!problem || problem.deletedAt) {
      return null;
    }

    return problem;
  },

  /**
   * Import problems from markdown files
   * Expected format:
   * ---
   * title: Problem Title
   * slug: problem-slug
   * difficulty: INTERMEDIATE
   * topics: [topic-id-1, topic-id-2]
   * points: 20
   * estimatedTime: 30
   * ---
   *
   * ## Problem
   * Problem content here...
   *
   * ## Solution
   * Solution content here...
   *
   * ## Hints
   * - Hint 1
   * - Hint 2
   *
   * ## Test Cases
   * ```json
   * [
   *   {"input": "...", "expected": "...", "isHidden": false}
   * ]
   * ```
   */
  async importProblemsFromMarkdown(directory: string): Promise<Problem[]> {
    const allowedRoot = path.resolve(process.cwd(), 'content');
    const resolvedDir = path.resolve(directory);
    if (!resolvedDir.startsWith(allowedRoot)) {
      throw new Error('Directory traversal not allowed');
    }

    const files = await fs.readdir(directory);
    const markdownFiles = files.filter((f) => f.endsWith('.md'));

    const problems: Problem[] = [];

    for (const file of markdownFiles) {
      try {
        const filePath = path.join(directory, file);
        const fileContent = await fs.readFile(filePath, 'utf-8');
        const { data: frontmatter, content } = matter(fileContent);

        // Parse markdown sections
        const sections = ProblemManager.parseMarkdownSections(content);

        const problemData: ProblemCreateInput = {
          title: frontmatter['title'] as string,
          slug: (frontmatter['slug'] as string | undefined) || file.replace('.md', ''),
          description:
            (frontmatter['description'] as string | undefined) ||
            sections.problem?.substring(0, 200) ||
            '',
          difficulty: frontmatter['difficulty'] as Difficulty,
          topics: (frontmatter['topics'] as string[]) || [],
          content: sections.problem || content,
          solution: sections.solution || '',
          solutionCode: sections.code,
          estimatedTime: (frontmatter['estimatedTime'] as number | undefined) || 15,
          points: (frontmatter['points'] as number | undefined) || 10,
          hints: sections.hints?.map((hint, idx) => ({
            content: hint,
            order: idx,
            pointCost: 5,
          })),
          testCases: sections.testCases,
        };

        const problem = await ProblemManager.createProblem(problemData);
        problems.push(problem);
      } catch (error) {
        console.error(`Failed to import ${file}:`, error);
      }
    }

    return problems;
  },

  /**
   * Parse markdown sections
   */
  parseMarkdownSections(markdown: string) {
    const sections: {
      problem?: string;
      solution?: string;
      code?: string;
      hints?: string[];
      testCases?: Array<{ input: string; expected: string; isHidden: boolean; order: number }>;
    } = {};

    const problemMatch = markdown.match(/##\s*Problem\s*\n([\s\S]*?)(?=##|$)/i);
    if (problemMatch?.[1]) sections.problem = problemMatch[1].trim();

    const solutionMatch = markdown.match(/##\s*Solution\s*\n([\s\S]*?)(?=##|$)/i);
    if (solutionMatch?.[1]) sections.solution = solutionMatch[1].trim();

    const codeMatch = markdown.match(/##\s*Code\s*\n```[\s\S]*?\n([\s\S]*?)```/i);
    if (codeMatch?.[1]) sections.code = codeMatch[1].trim();

    const hintsMatch = markdown.match(/##\s*Hints\s*\n([\s\S]*?)(?=##|$)/i);
    if (hintsMatch?.[1]) {
      sections.hints = hintsMatch[1]
        .split('\n')
        .filter((line) => line.trim().startsWith('-'))
        .map((line) => line.replace(/^-\s*/, '').trim());
    }

    const testCasesMatch = markdown.match(/##\s*Test Cases\s*\n```json\s*\n([\s\S]*?)```/i);
    if (testCasesMatch?.[1]) {
      try {
        sections.testCases = JSON.parse(testCasesMatch[1]);
      } catch (_e) {
        console.error('Failed to parse test cases JSON');
      }
    }

    return sections;
  },

  /**
   * Calculate success rate for a problem
   */
  async calculateSuccessRate(problemId: string): Promise<number> {
    const attempts = await prisma.attempt.findMany({
      where: { problemId },
      select: { correct: true },
    });

    if (attempts.length === 0) return 0;

    const successful = attempts.filter((a) => a.correct).length;
    return (successful / attempts.length) * 100;
  },

  /**
   * Update success rate for all problems
   */
  async updateAllSuccessRates(): Promise<void> {
    const problems = await prisma.problem.findMany({
      where: { deletedAt: null },
      select: { id: true },
    });

    await Promise.all(
      problems.map(async (problem) => {
        const successRate = await ProblemManager.calculateSuccessRate(problem.id);
        await prisma.problem.update({
          where: { id: problem.id },
          data: { successRate },
        });
      }),
    );
  },
} as const;

export default ProblemManager;
