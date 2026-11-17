/**
 * Server-side filters of the problems browser, read from the URL
 * (`?search=&difficulty=&topic=&page=`) so a filter covers the whole
 * catalogue, not only the page that is loaded.
 */

import { type Category, prisma } from '@nextcalc/database';
import type { DifficultyLevel } from '@/components/ui/difficulty-badge';
import type { MathTopic } from '@/components/ui/topic-tag';
import { getAllTopics } from '@/components/ui/topic-tag';
import type { ProblemFilters as ManagerFilters } from '@/lib/cms/problem-manager';

type SearchParams = Record<string, string | string[] | undefined>;

export interface ProblemsUrlFilters {
  search?: string;
  difficulty?: DifficultyLevel;
  topic?: MathTopic;
}

/** UI difficulty to the Prisma `Difficulty` enum. */
const UI_DIFFICULTY_TO_PRISMA = {
  beginner: 'BEGINNER',
  intermediate: 'INTERMEDIATE',
  advanced: 'ADVANCED',
  master: 'MASTER',
} as const satisfies Record<DifficultyLevel, ManagerFilters['difficulty']>;

/**
 * Prisma `Category` to the browser's MathTopic. Categories without a
 * counterpart (ALGORITHMS, GAME_THEORY, CHAOS_THEORY, CRYPTOGRAPHY, QUANTUM,
 * OPTIMIZATION) are absent.
 */
const CATEGORY_TOPICS: ReadonlyArray<readonly [Category, MathTopic]> = [
  ['CALCULUS', 'calculus'],
  ['ALGEBRA', 'algebra'],
  ['TOPOLOGY', 'topology'],
  ['ANALYSIS', 'complex-analysis'],
  ['GEOMETRY', 'geometry'],
  ['NUMBER_THEORY', 'number-theory'],
  ['PROBABILITY', 'probability'],
  ['STATISTICS', 'statistics'],
];

/** The MathTopic a Prisma category maps to, if any. */
export function mathTopicForCategory(category: string): MathTopic | undefined {
  return CATEGORY_TOPICS.find(([c]) => c === category)?.[1];
}

/** Longest search term passed to the database. */
const MAX_SEARCH_LENGTH = 200;

function first(raw: string | string[] | undefined): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw;
}

function isDifficulty(value: string): value is DifficultyLevel {
  return Object.hasOwn(UI_DIFFICULTY_TO_PRISMA, value);
}

function isMathTopic(value: string): value is MathTopic {
  return getAllTopics().some((topic) => topic === value);
}

/** The filters a URL names; unknown values are dropped. */
export function parseProblemsFilters(params: SearchParams): ProblemsUrlFilters {
  const search = first(params['search'])?.trim().slice(0, MAX_SEARCH_LENGTH);
  const difficulty = first(params['difficulty']);
  const topic = first(params['topic']);
  return {
    ...(search ? { search } : {}),
    ...(difficulty !== undefined && isDifficulty(difficulty) ? { difficulty } : {}),
    ...(topic !== undefined && isMathTopic(topic) ? { topic } : {}),
  };
}

/** The query string (with `?`, or empty) for these filters and, if given, a page. */
export function problemsQuery(filters: ProblemsUrlFilters, page?: number): string {
  const query = new URLSearchParams();
  if (filters.search) query.set('search', filters.search);
  if (filters.difficulty) query.set('difficulty', filters.difficulty);
  if (filters.topic) query.set('topic', filters.topic);
  if (page !== undefined) query.set('page', String(page));
  const text = query.toString();
  return text ? `?${text}` : '';
}

/**
 * The ProblemManager.getProblems filters for the URL filters. A topic matches
 * database topics by slug, or by a category that maps to it; a topic that
 * matches none yields `null` (no problem can match).
 */
export async function toManagerFilters(
  filters: ProblemsUrlFilters,
): Promise<Partial<ManagerFilters> | null> {
  let topicIds: string[] | undefined;
  if (filters.topic) {
    const topic = filters.topic;
    const categories = CATEGORY_TOPICS.filter(([, mapped]) => mapped === topic).map(
      ([category]) => category,
    );
    const rows = await prisma.topic.findMany({
      where: { OR: [{ slug: topic }, { category: { in: categories } }] },
      select: { id: true },
    });
    if (rows.length === 0) return null;
    topicIds = rows.map((r) => r.id);
  }
  return {
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.difficulty ? { difficulty: UI_DIFFICULTY_TO_PRISMA[filters.difficulty] } : {}),
    ...(topicIds ? { topicIds } : {}),
  };
}
