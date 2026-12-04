/**
 * Resolves the `[id]` segment of `/problems/[id]` to a problem.
 *
 * The problem browser lists database problems and links them by slug; the
 * static math-engine bank keeps its own ids. A param resolves database-first
 * (slug, then row id, both through the public projection that leaves the
 * answer key on the server), then against the bank, so bank URLs keep working.
 */

import { MathTopic } from '@nextcalc/math-engine/knowledge';
import {
  getProblem as getBankProblem,
  getRelatedProblems as getBankRelatedProblems,
  type Hint,
  type Problem,
  ProblemType,
} from '@nextcalc/math-engine/problems';
import { io } from 'next/cache';
import { cache } from 'react';
import { ProblemManager } from '@/lib/cms/problem-manager';

/** The fields of a database problem the detail page reads (public projection). */
export interface DbProblemRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  content: string;
  difficulty: string;
  points: number;
  estimatedTime: number;
  topics: ReadonlyArray<{
    topic: { id: string; name: string; slug: string; category: string };
  }>;
  hints: ReadonlyArray<{ order: number; pointCost: number }>;
}

/** A related problem as the detail page lists it. */
export interface RelatedProblemCard {
  /** The `/problems/[id]` segment: a database slug or a bank id. */
  href: string;
  title: string;
  badges: ReadonlyArray<string>;
  summary: string;
}

export type ResolvedProblem =
  | {
      source: 'db';
      /** The row in the solver's shape; its `id` is the slug. */
      problem: Problem;
      row: DbProblemRow;
    }
  | { source: 'bank'; problem: Problem };

/** Prisma `Difficulty` to the math-engine ordinal (MASTER is the highest seeded level). */
const DB_DIFFICULTY_TO_LEVEL: Record<string, Problem['difficulty']> = {
  BEGINNER: 1,
  INTERMEDIATE: 2,
  ADVANCED: 3,
  MASTER: 4,
};

/**
 * Prisma `Category` to the math-engine topic shown on the solver's badge.
 * Categories without a math-engine topic of their own take the nearest field.
 */
const DB_CATEGORY_TO_TOPIC: Record<string, Problem['topic']> = {
  CALCULUS: MathTopic.Calculus,
  ALGEBRA: MathTopic.Algebra,
  TOPOLOGY: MathTopic.Topology,
  ANALYSIS: MathTopic.Analysis,
  GEOMETRY: MathTopic.Geometry,
  NUMBER_THEORY: MathTopic.NumberTheory,
  PROBABILITY: MathTopic.Probability,
  STATISTICS: MathTopic.Statistics,
  ALGORITHMS: MathTopic.DiscreteMath,
  GAME_THEORY: MathTopic.DiscreteMath,
  CRYPTOGRAPHY: MathTopic.NumberTheory,
  CHAOS_THEORY: MathTopic.DifferentialEquations,
  QUANTUM: MathTopic.LinearAlgebra,
  OPTIMIZATION: MathTopic.Analysis,
};

/**
 * Maps a database row to the solver's problem shape. The public projection
 * carries no answer key, so the solution is empty and each hint has its order
 * and cost but no text: the requestHint action serves the text on reveal.
 * Database problems are graded on a submitted answer, hence `Computation`.
 */
export function toSolverProblem(row: DbProblemRow): Problem {
  const category = row.topics[0]?.topic.category;
  const hints: Hint[] = row.hints.map((h) => ({
    order: h.order,
    text: '',
    reveals: 'approach',
    cost: h.pointCost,
  }));
  return {
    id: row.slug,
    title: row.title,
    topic:
      (category !== undefined ? DB_CATEGORY_TO_TOPIC[category] : undefined) ?? MathTopic.Algebra,
    difficulty: DB_DIFFICULTY_TO_LEVEL[row.difficulty] ?? 1,
    type: ProblemType.Computation,
    statement: row.content,
    solution: { answer: '', explanation: '', steps: [], insights: [] },
    hints,
    prerequisites: [],
    related: [],
    tags: row.topics.map(({ topic }) => topic.name),
    estimatedTime: row.estimatedTime,
    points: row.points,
  };
}

/**
 * Resolves a param once per request: `generateMetadata` and the page share
 * the result through React `cache`.
 */
export const resolveProblem = cache(async (param: string): Promise<ResolvedProblem | null> => {
  // Request time from here: the problem row.
  await io();
  const row =
    (await ProblemManager.getProblemBySlug(param)) ?? (await ProblemManager.getProblemById(param));
  if (row) {
    return { source: 'db', problem: toSolverProblem(row), row };
  }
  const bank = getBankProblem(param);
  return bank ? { source: 'bank', problem: bank } : null;
});

/**
 * Up to three related problems: database problems sharing the first topic
 * (the problem itself excluded), or the bank's own related list.
 */
export async function getRelatedProblemCards(
  resolved: ResolvedProblem,
  difficultyLabel: (difficulty: string) => string,
): Promise<RelatedProblemCard[]> {
  if (resolved.source === 'bank') {
    return getBankRelatedProblems(resolved.problem.id)
      .slice(0, 3)
      .map((p) => ({
        href: p.id,
        title: p.title,
        badges: [p.topic, p.type],
        summary: p.statement,
      }));
  }

  const topicId = resolved.row.topics[0]?.topic.id;
  if (topicId === undefined) return [];

  const { problems } = await ProblemManager.getProblems({ topicIds: [topicId], limit: 4 });
  return problems
    .filter((p) => p.id !== resolved.row.id)
    .slice(0, 3)
    .map((p) => ({
      href: p.slug,
      title: p.title,
      badges: [...p.topics.map(({ topic }) => topic.name), difficultyLabel(p.difficulty)],
      summary: p.description,
    }));
}
