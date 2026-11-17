/**
 * Theorem Database - Storage and Management of Proven Theorems
 *
 * Provides:
 * - Storage of proven theorems with metadata
 * - Theorem indexing and retrieval
 * - Dependency tracking between theorems
 * - Proof verification and validation
 * - Export to LaTeX format
 */

import type { Formula, Term } from './logic-core';
import {
  escapeLatexText,
  formulaToLatex,
  toString as formulaToString,
  LogicalOperator,
  parse,
} from './logic-core';
import type { Proof } from './proof-search';
import { resolutionProof, verifyProof } from './proof-search';

/**
 * Stored theorem with proof and metadata
 */
export interface Theorem {
  /** Unique identifier */
  id: string;
  /** Human-readable name */
  name: string;
  /** Category (e.g., 'propositional', 'predicate', 'arithmetic') */
  category: string;
  /** Statement of the theorem */
  statement: Formula;
  /** Formal proof */
  proof: Proof;
  /** Tags for searching */
  tags: string[];
  /** Dependencies (other theorem IDs used in proof) */
  dependencies: string[];
  /** When the theorem was added */
  timestamp: Date;
  /** Description in natural language */
  description?: string | undefined;
  /** LaTeX representation */
  latex?: string | undefined;
}

/**
 * Theorem database
 */
export class TheoremDatabase {
  private theorems = new Map<string, Theorem>();
  private index = new Map<string, Set<string>>();
  private categoryIndex = new Map<string, Set<string>>();

  /**
   * Add a theorem to the database
   */
  add(theorem: Theorem): void {
    // Verify proof before adding
    const verification = verifyProof(theorem.proof);
    if (!verification.valid) {
      throw new Error(`Invalid proof: ${verification.errors.join(', ')}`);
    }
    if (theorem.proof.premises.length > 0) {
      throw new Error(`Theorem ${theorem.id}: proof relies on premises`);
    }
    if (formulaToString(theorem.statement) !== formulaToString(theorem.proof.goal)) {
      throw new Error(`Theorem ${theorem.id}: statement does not match the proof goal`);
    }

    // Check if ID is unique
    if (this.theorems.has(theorem.id)) {
      throw new Error(`Theorem with ID ${theorem.id} already exists`);
    }

    if (theorem.dependencies.includes(theorem.id)) {
      throw new Error(`Circular dependency: theorem ${theorem.id} depends on itself`);
    }

    // Store theorem
    this.theorems.set(theorem.id, theorem);

    // Update indices
    this.updateIndices(theorem);
  }

  /**
   * Get theorem by ID
   */
  get(id: string): Theorem | undefined {
    return this.theorems.get(id);
  }

  /**
   * Find theorems by tag
   */
  findByTag(tag: string): Theorem[] {
    const ids = this.index.get(tag) || new Set();
    return Array.from(ids)
      .map((id) => this.theorems.get(id))
      .filter((t): t is Theorem => t !== undefined);
  }

  /**
   * Find theorems by category
   */
  findByCategory(category: string): Theorem[] {
    const ids = this.categoryIndex.get(category) || new Set();
    return Array.from(ids)
      .map((id) => this.theorems.get(id))
      .filter((t): t is Theorem => t !== undefined);
  }

  /**
   * Search theorems by name or description
   */
  search(query: string): Theorem[] {
    const lowerQuery = query.toLowerCase();
    return Array.from(this.theorems.values()).filter(
      (theorem) =>
        theorem.name.toLowerCase().includes(lowerQuery) ||
        theorem.description?.toLowerCase().includes(lowerQuery),
    );
  }

  /**
   * Get all theorems
   */
  getAll(): Theorem[] {
    return Array.from(this.theorems.values());
  }

  /**
   * Get dependency graph for a theorem
   */
  getDependencies(id: string, visited = new Set<string>()): Set<string> {
    if (visited.has(id)) {
      return visited;
    }

    visited.add(id);
    const theorem = this.theorems.get(id);

    if (theorem) {
      for (const depId of theorem.dependencies) {
        this.getDependencies(depId, visited);
      }
    }

    return visited;
  }

  /**
   * Get theorems that depend on a given theorem
   */
  getDependents(id: string): Theorem[] {
    return Array.from(this.theorems.values()).filter((theorem) =>
      theorem.dependencies.includes(id),
    );
  }

  /**
   * Export theorem to LaTeX.
   *
   * The result needs `amsthm` (the `theorem` and `proof` environments) and compiles under
   * plain pdflatex: formulas use math-mode macros, text fields are escaped, and the proof
   * steps sit in an `enumerate` list.
   */
  toLatex(id: string): string {
    const theorem = this.theorems.get(id);
    if (!theorem) {
      throw new Error(`Theorem ${id} not found`);
    }

    let latex = '\\begin{theorem}';
    if (theorem.name) {
      latex += `[{${escapeLatexText(theorem.name)}}]`;
    }
    latex += '\n';

    if (theorem.latex) {
      latex += theorem.latex;
    } else {
      latex += `$${formulaToLatex(theorem.statement)}$`;
    }

    latex += '\n\\end{theorem}\n\n';

    // Add proof (an empty list is not valid LaTeX, so a proof without steps has no list)
    latex += '\\begin{proof}\n';

    if (theorem.proof.steps.length > 0) {
      latex += '\\begin{enumerate}\n';
      for (const step of theorem.proof.steps) {
        latex += `\\item ${escapeLatexText(step.justification)}: $${formulaToLatex(step.formula)}$\n`;
      }
      latex += '\\end{enumerate}\n';
    }

    latex += '\\end{proof}';

    return latex;
  }

  /**
   * Export all theorems to LaTeX document
   */
  exportAllToLatex(): string {
    let latex = `\\documentclass{article}
\\usepackage{amsmath}
\\usepackage{amsthm}

\\newtheorem{theorem}{Theorem}

\\begin{document}

\\title{Theorem Database}
\\maketitle

`;

    // Group by category
    const categories = new Map<string, Theorem[]>();
    for (const theorem of Array.from(this.theorems.values())) {
      if (!categories.has(theorem.category)) {
        categories.set(theorem.category, []);
      }
      categories.get(theorem.category)!.push(theorem);
    }

    for (const [category, theorems] of Array.from(categories)) {
      latex += `\\section{${escapeLatexText(category)}}\n\n`;
      for (const theorem of theorems) {
        latex += this.toLatex(theorem.id);
        latex += '\n\n';
      }
    }

    latex += '\\end{document}';

    return latex;
  }

  /**
   * Validate database integrity
   */
  validate(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    for (const theorem of Array.from(this.theorems.values())) {
      // Check dependencies exist
      for (const depId of theorem.dependencies) {
        if (!this.theorems.has(depId)) {
          errors.push(`Theorem ${theorem.id} depends on missing theorem ${depId}`);
        }
      }

      // Check for circular dependencies
      if (this.reachesItself(theorem.id)) {
        errors.push(`Circular dependency detected for theorem ${theorem.id}`);
      }

      // Re-verify proof
      const verification = verifyProof(theorem.proof);
      if (!verification.valid) {
        errors.push(`Theorem ${theorem.id} has invalid proof: ${verification.errors.join(', ')}`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * True when a walk along the dependency edges starting at `id` returns to `id`.
   */
  private reachesItself(id: string): boolean {
    const visited = new Set<string>();
    const stack = [...(this.theorems.get(id)?.dependencies ?? [])];

    for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
      if (next === id) {
        return true;
      }
      if (!visited.has(next)) {
        visited.add(next);
        stack.push(...(this.theorems.get(next)?.dependencies ?? []));
      }
    }

    return false;
  }

  /**
   * Export database to JSON
   */
  toJSON(): string {
    const data = Array.from(this.theorems.values()).map((theorem) => ({
      ...theorem,
      timestamp: theorem.timestamp.toISOString(),
    }));

    return JSON.stringify(data, null, 2);
  }

  /**
   * Import database from JSON produced by `toJSON`.
   *
   * The payload is checked against the theorem schema and every theorem goes through
   * `add`, so each proof is re-verified and duplicate ids are rejected. The import is
   * all-or-nothing: on any error the database is left as it was.
   */
  fromJSON(json: string): void {
    const data: unknown = JSON.parse(json);
    if (!Array.isArray(data)) {
      throw new Error('Invalid theorem database JSON: expected an array');
    }

    const theorems = data.map((item, index) => {
      const theorem = parseStoredTheorem(item);
      if (!theorem) {
        throw new Error(`Invalid theorem database JSON: item ${index} is not a theorem`);
      }
      return theorem;
    });

    const added: string[] = [];
    try {
      for (const theorem of theorems) {
        this.add(theorem);
        added.push(theorem.id);
      }
    } catch (error) {
      for (const id of added) {
        this.remove(id);
      }
      throw error;
    }
  }

  /**
   * Update search indices
   */
  private updateIndices(theorem: Theorem): void {
    // Tag index
    for (const tag of theorem.tags) {
      if (!this.index.has(tag)) {
        this.index.set(tag, new Set());
      }
      this.index.get(tag)!.add(theorem.id);
    }

    // Category index
    if (!this.categoryIndex.has(theorem.category)) {
      this.categoryIndex.set(theorem.category, new Set());
    }
    this.categoryIndex.get(theorem.category)!.add(theorem.id);
  }

  /**
   * Remove a theorem and its index entries
   */
  private remove(id: string): void {
    const theorem = this.theorems.get(id);
    if (!theorem) {
      return;
    }
    this.theorems.delete(id);
    for (const tag of theorem.tags) {
      removeFromIndex(this.index, tag, id);
    }
    removeFromIndex(this.categoryIndex, theorem.category, id);
  }

  /**
   * Clear database
   */
  clear(): void {
    this.theorems.clear();
    this.index.clear();
    this.categoryIndex.clear();
  }

  /**
   * Get statistics
   */
  getStats(): {
    totalTheorems: number;
    categories: Map<string, number>;
    tags: Map<string, number>;
  } {
    const categories = new Map<string, number>();
    const tags = new Map<string, number>();

    for (const theorem of Array.from(this.theorems.values())) {
      categories.set(theorem.category, (categories.get(theorem.category) || 0) + 1);

      for (const tag of theorem.tags) {
        tags.set(tag, (tags.get(tag) || 0) + 1);
      }
    }

    return {
      totalTheorems: this.theorems.size,
      categories,
      tags,
    };
  }
}

function removeFromIndex(index: Map<string, Set<string>>, key: string, id: string): void {
  const ids = index.get(key);
  if (ids) {
    ids.delete(id);
    if (ids.size === 0) {
      index.delete(key);
    }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value['every']((item) => typeof item === 'string');

function isTerm(value: unknown): value is Term {
  if (!isRecord(value)) return false;
  switch (value['type']) {
    case 'variable':
      return typeof value['name'] === 'string';
    case 'constant':
      return typeof value['value'] === 'string' || typeof value['value'] === 'number';
    case 'function':
      return (
        typeof value['symbol'] === 'string' &&
        Array.isArray(value['args']) &&
        value['args'].every(isTerm)
      );
    default:
      return false;
  }
}

const BINARY_OPERATORS: readonly unknown[] = [
  LogicalOperator.AND,
  LogicalOperator.OR,
  LogicalOperator.IMPLIES,
  LogicalOperator.IFF,
];
const QUANTIFIERS: readonly unknown[] = [LogicalOperator.FORALL, LogicalOperator.EXISTS];

function isFormula(value: unknown): value is Formula {
  if (!isRecord(value)) return false;
  switch (value['type']) {
    case 'atomic':
      return (
        typeof value['symbol'] === 'string' &&
        Array.isArray(value['args']) &&
        value['args'].every(isTerm)
      );
    case 'not':
      return isFormula(value['operand']);
    case 'binary':
      return (
        BINARY_OPERATORS.includes(value['operator']) &&
        isFormula(value['left']) &&
        isFormula(value['right'])
      );
    case 'quantified':
      return (
        QUANTIFIERS.includes(value['quantifier']) &&
        typeof value['variable'] === 'string' &&
        isFormula(value['scope'])
      );
    default:
      return false;
  }
}

const PROOF_STRATEGIES: readonly unknown[] = [
  'forward',
  'backward',
  'resolution',
  'natural-deduction',
];

function isProof(value: unknown): value is Proof {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value['premises']) &&
    value['premises'].every(isFormula) &&
    isFormula(value['goal']) &&
    Array.isArray(value['steps']) &&
    value['steps'].every(
      (step) =>
        isRecord(step) &&
        isFormula(step['formula']) &&
        (step['rule'] === undefined || typeof step['rule'] === 'string') &&
        Array.isArray(step['premises']) &&
        step['premises'].every((n) => Number.isInteger(n)) &&
        typeof step['justification'] === 'string',
    ) &&
    typeof value['valid'] === 'boolean' &&
    PROOF_STRATEGIES.includes(value['strategy'])
  );
}

/**
 * Check one entry of `toJSON` output and revive its timestamp; `null` when it is not a theorem.
 */
function parseStoredTheorem(item: unknown): Theorem | null {
  if (!isRecord(item)) return null;
  if (
    typeof item['id'] !== 'string' ||
    typeof item['name'] !== 'string' ||
    typeof item['category'] !== 'string' ||
    !isFormula(item['statement']) ||
    !isProof(item['proof']) ||
    !isStringArray(item['tags']) ||
    !isStringArray(item['dependencies']) ||
    typeof item['timestamp'] !== 'string' ||
    (item['description'] !== undefined && typeof item['description'] !== 'string') ||
    (item['latex'] !== undefined && typeof item['latex'] !== 'string')
  ) {
    return null;
  }

  const timestamp = new Date(item['timestamp']);
  if (Number.isNaN(timestamp.getTime())) return null;

  return {
    id: item['id'],
    name: item['name'],
    category: item['category'],
    statement: item['statement'],
    proof: item['proof'],
    tags: item['tags'],
    dependencies: item['dependencies'],
    timestamp,
    description: item['description'],
    latex: item['latex'],
  };
}

/**
 * Create a theorem from formula and proof
 */
export function createTheorem(
  id: string,
  name: string,
  category: string,
  statement: Formula,
  proof: Proof,
  options: {
    tags?: string[];
    description?: string;
    latex?: string;
    /** Ids of the theorems the proof relies on */
    dependencies?: string[];
  } = {},
): Theorem {
  return {
    id,
    name,
    category,
    statement,
    proof,
    tags: options.tags || [],
    dependencies: options.dependencies ?? [],
    timestamp: new Date(),
    description: options.description,
    latex: options.latex,
  };
}

/** The classical propositional laws as `[id, name, formula source, tags]`. */
const STANDARD_THEOREMS: readonly (readonly [string, string, string, string[]])[] = [
  ['excluded-middle', 'Law of excluded middle', 'P | ~P', ['excluded-middle']],
  ['non-contradiction', 'Law of non-contradiction', '~(P & ~P)', ['contradiction']],
  ['double-negation', 'Double negation elimination', '~~P -> P', ['negation']],
  ['de-morgan-and', "De Morgan's law for conjunction", '~(P & Q) <-> (~P | ~Q)', ['de-morgan']],
  ['de-morgan-or', "De Morgan's law for disjunction", '~(P | Q) <-> (~P & ~Q)', ['de-morgan']],
  ['contraposition', 'Contraposition', '(P -> Q) -> (~Q -> ~P)', ['implication']],
  ['weakening', 'Weakening (axiom K)', 'P -> (Q -> P)', ['implication']],
  [
    'hypothetical-syllogism',
    'Hypothetical syllogism',
    '((P -> Q) & (Q -> R)) -> (P -> R)',
    ['implication', 'syllogism'],
  ],
];

/**
 * Add the classical propositional laws (excluded middle, non-contradiction, double negation,
 * De Morgan, contraposition, weakening, hypothetical syllogism) to `database`, each with a
 * resolution refutation that `add` re-verifies. Theorems already present are left alone.
 * Returns the database; with no argument it fills a new one.
 */
export function loadStandardTheorems(
  database: TheoremDatabase = new TheoremDatabase(),
): TheoremDatabase {
  for (const [id, name, source, tags] of STANDARD_THEOREMS) {
    if (database.get(id)) {
      continue;
    }
    const statement = parse(source);
    const proof = resolutionProof([], statement);
    if (!proof) {
      throw new Error(`No proof found for standard theorem ${id}`);
    }
    database.add(createTheorem(id, name, 'propositional', statement, proof, { tags }));
  }
  return database;
}

/**
 * Shared database instance kept for the `prover` subpath barrel, which still re-exports it.
 * Prefer `loadStandardTheorems()` or `new TheoremDatabase()`: this instance is module-global
 * state, so anything added to it is visible to every caller in the process.
 */
export const theoremDB = /* @__PURE__ */ new TheoremDatabase();
