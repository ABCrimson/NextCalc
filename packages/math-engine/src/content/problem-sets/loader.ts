/**
 * Problem Set Loader - Load and Parse Problem Sets from Markdown
 *
 * Parses a markdown document into a problem set: title, front-matter metadata,
 * and the "Problem N" / "Question N" sections with their difficulty, tags, hints and
 * solution. Also builds an index of sets by category, difficulty and tag.
 */

import { type MarkdownSection, type ParsedMarkdown, parseMarkdown } from '../markdown/parser';

/**
 * Problem set structure
 */
export interface ProblemSet {
  /** Set ID */
  id: string;
  /** Title */
  title: string;
  /** Description */
  description?: string;
  /** Category */
  category: string;
  /** Difficulty range (lowest, highest); `[1, 1]` for a set without problems */
  difficultyRange: [number, number];
  /** Problems in this set */
  problems: Problem[];
  /** Metadata */
  metadata: Record<string, unknown>;
  /** Prerequisites */
  prerequisites?: string[];
  /** Learning objectives */
  learningObjectives?: string[];
}

/**
 * Individual problem
 */
export interface Problem {
  /** Problem ID (within set): `problem-<number>` */
  id: string;
  /** Problem number: the N of the "Problem N" heading */
  number: number;
  /** Problem statement */
  statement: string;
  /** Difficulty (1-5) */
  difficulty: 1 | 2 | 3 | 4 | 5;
  /** Solution */
  solution?: ProblemSolution | undefined;
  /** Hints */
  hints: string[];
  /** Tags */
  tags: string[];
  /** Points/weight */
  points?: number;
}

/**
 * Problem solution
 */
export interface ProblemSolution {
  /** Final answer */
  answer: string;
  /** Step-by-step explanation */
  steps?: string[];
  /** Explanation */
  explanation?: string;
}

/**
 * Load problem set from markdown
 */
export function loadProblemSet(markdown: string, setId: string): ProblemSet {
  const parsed = parseMarkdown(markdown);

  const title = parsed.title || 'Untitled Problem Set';
  const category = (parsed.metadata['category'] as string) || 'general';
  const description = parsed.metadata['description'] as string | undefined;
  const prerequisites = (parsed.metadata['prerequisites'] as string[]) || [];
  const learningObjectives = (parsed.metadata['learningObjectives'] as string[]) || [];

  const problems = extractProblems(parsed);

  const difficulties = problems.map((p) => p.difficulty);
  const difficultyRange: [number, number] =
    difficulties.length === 0 ? [1, 1] : [Math.min(...difficulties), Math.max(...difficulties)];

  return {
    id: setId,
    title,
    ...(description && { description }),
    category,
    difficultyRange,
    problems,
    metadata: parsed.metadata,
    prerequisites,
    learningObjectives,
  };
}

/**
 * Extract problems from parsed markdown, in document order at any heading depth.
 * A problem section's own subsections (Solution, ...) are not searched for problems.
 */
function extractProblems(doc: ParsedMarkdown): Problem[] {
  const problems: Problem[] = [];
  const seen = new Set<number>();

  function walk(sections: MarkdownSection[]): void {
    for (const section of sections) {
      // Look for problem sections (e.g., "Problem 1", "Question 3")
      const problemMatch = section.heading.match(/^(?:Problem|Question)\s+(\d+)/i);
      if (problemMatch?.[1]) {
        const number = parseInt(problemMatch[1], 10);
        if (seen.has(number)) {
          throw new Error(`Duplicate problem number ${number}`);
        }
        seen.add(number);
        const problem = parseProblemSection(section, number);
        if (problem) {
          problems.push(problem);
        }
      } else {
        walk(section.subsections);
      }
    }
  }

  walk(doc.sections);
  return problems;
}

/**
 * Parse a problem section
 */
function parseProblemSection(section: MarkdownSection, number: number): Problem | null {
  const content = section.content;

  // Extract statement (first paragraph)
  const statementMatch = content.match(/^([\s\S]+?)(?:\n\n|\n##)/);
  const statement = statementMatch?.[1]?.trim() ?? content;

  // Extract difficulty from tags or metadata
  const difficultyMatch = content.match(/Difficulty:\s*(\d)/i);
  const difficulty = difficultyMatch?.[1] ? parseInt(difficultyMatch[1]!, 10) : 3;

  // Extract tags
  const tagsMatch = content.match(/Tags:\s*\[([^\]]+)\]/i);
  const tags = tagsMatch?.[1] ? tagsMatch[1].split(',').map((t: string) => t.trim()) : [];

  // Extract hints
  const hints = extractListItems(content, 'Hints?');

  // Extract solution
  const solution = extractSolution(section);

  return {
    id: `problem-${number}`,
    number,
    statement,
    difficulty: Math.min(5, Math.max(1, difficulty)) as 1 | 2 | 3 | 4 | 5,
    solution: solution || undefined,
    hints,
    tags,
  };
}

/**
 * Extract solution from subsections
 */
function extractSolution(section: MarkdownSection): ProblemSolution | undefined {
  const solutionSection = section.subsections.find((s: MarkdownSection) =>
    s.heading.match(/^Solution/i),
  );

  if (!solutionSection) return undefined;

  const content = solutionSection.content;

  // Extract answer
  const answerMatch = content.match(/Answer:\s*\$?\$?([^$\n]+)\$?\$?/i);
  const answer = answerMatch?.[1]?.trim() ?? '';

  // Extract steps
  const steps = extractListItems(content, 'Steps?');

  // Extract explanation
  const explanationMatch = content.match(/Explanation:([\s\S]+?)(?:\n\n|\n##|$)/i);
  const explanation = explanationMatch?.[1]?.trim();

  return {
    answer,
    steps: steps.length > 0 ? steps : [],
    explanation: explanation || '',
  };
}

/**
 * Extract list items under a heading
 */
function extractListItems(content: string, headingPattern: string): string[] {
  const regex = new RegExp(`${headingPattern}:?\\s*\\n((?:[-*]\\s+.+\\n?)+)`, 'i');
  const match = content.match(regex);

  if (!match) return [];

  const listText = match[1];
  if (!listText) return [];

  const items: string[] = [];

  for (const line of listText.split('\n')) {
    const itemMatch = line.match(/^[-*]\s+(.+)$/);
    if (itemMatch?.[1]) {
      items.push(itemMatch[1].trim());
    }
  }

  return items;
}

/**
 * Result of loading several problem sets
 */
export interface ProblemSetLoadResult {
  /** The sets that loaded, in input order */
  sets: ProblemSet[];
  /** One entry per file that failed to load */
  errors: Array<{ filename: string; error: Error }>;
}

/**
 * Load several problem sets from a map of filename to markdown. A file that fails to
 * load is reported in `errors`; the other files still load.
 */
export function loadProblemSetsFromFiles(files: Record<string, string>): ProblemSetLoadResult {
  const sets: ProblemSet[] = [];
  const errors: ProblemSetLoadResult['errors'] = [];

  for (const [filename, content] of Object.entries(files)) {
    const setId = filename.replace(/\.md$/, '');
    try {
      sets.push(loadProblemSet(content, setId));
    } catch (error) {
      errors.push({ filename, error: error instanceof Error ? error : new Error(String(error)) });
    }
  }

  return { sets, errors };
}

/**
 * Create problem set index
 */
export function createProblemSetIndex(sets: ProblemSet[]): ProblemSetIndex {
  const byCategory = new Map<string, ProblemSet[]>();
  const byDifficulty = new Map<number, ProblemSet[]>();
  const byTag = new Map<string, Problem[]>();

  for (const set of sets) {
    // Index by category
    if (!byCategory.has(set.category)) {
      byCategory.set(set.category, []);
    }
    byCategory.get(set.category)!.push(set);

    // Index by difficulty
    // A set without problems has no difficulty to index
    if (set.problems.length > 0) {
      const avgDifficulty = Math.round((set.difficultyRange[0] + set.difficultyRange[1]) / 2);
      if (!byDifficulty.has(avgDifficulty)) {
        byDifficulty.set(avgDifficulty, []);
      }
      byDifficulty.get(avgDifficulty)!.push(set);
    }

    // Index problems by tag
    for (const problem of set.problems) {
      for (const tag of problem.tags) {
        if (!byTag.has(tag)) {
          byTag.set(tag, []);
        }
        byTag.get(tag)!.push(problem);
      }
    }
  }

  return {
    sets,
    byCategory,
    byDifficulty,
    byTag,
  };
}

/**
 * Problem set index
 */
export interface ProblemSetIndex {
  sets: ProblemSet[];
  byCategory: Map<string, ProblemSet[]>;
  byDifficulty: Map<number, ProblemSet[]>;
  byTag: Map<string, Problem[]>;
}
