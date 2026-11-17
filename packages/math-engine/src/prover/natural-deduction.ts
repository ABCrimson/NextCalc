/**
 * Natural Deduction System - Fitch-style proof construction for propositional logic
 *
 * - Premises at the top level and assumptions that open subproofs
 * - Introduction and elimination rules for ∧, ∨, →, ¬ and ↔, plus LEM, RAA and reiteration
 * - A stack of open subproofs: a line is citable only while every subproof it sits in is open
 * - Discharge rules (→-Intro, ¬-Intro, RAA, ∨-Elim) cite a whole closed subproof
 * - Independent validation of a finished proof object with per-line error messages
 */

import type { Formula } from './logic-core';
import {
  and,
  escapeLatexText,
  formulasEqual,
  formulaToLatex,
  toString as formulaToString,
  iff,
  implies,
  not,
  or,
} from './logic-core';

/**
 * Natural deduction rule types
 */
export const NDRuleType = {
  // Premises and assumptions
  PREMISE: 'Premise',
  ASSUME: 'Assume',

  // Conjunction
  AND_INTRO: '∧-Intro',
  AND_ELIM_LEFT: '∧-Elim-L',
  AND_ELIM_RIGHT: '∧-Elim-R',

  // Disjunction
  OR_INTRO_LEFT: '∨-Intro-L',
  OR_INTRO_RIGHT: '∨-Intro-R',
  OR_ELIM: '∨-Elim',

  // Implication
  IMPLIES_INTRO: '→-Intro',
  IMPLIES_ELIM: '→-Elim',

  // Negation
  NOT_INTRO: '¬-Intro',
  NOT_ELIM: '¬-Elim',

  // Biconditional
  IFF_INTRO: '↔-Intro',
  IFF_ELIM_LEFT: '↔-Elim-L',
  IFF_ELIM_RIGHT: '↔-Elim-R',

  // Classical logic
  LEM: 'LEM', // Law of Excluded Middle
  RAA: 'RAA', // Reductio ad Absurdum

  // Copy/Reiteration
  REIT: 'Reiteration',
} as const;
export type NDRuleType = (typeof NDRuleType)[keyof typeof NDRuleType];

/**
 * Natural deduction proof line
 */
export interface NDLine {
  /** Line number */
  lineNumber: number;
  /** Formula on this line */
  formula: Formula;
  /** Rule applied */
  rule: NDRuleType;
  /**
   * Cited line numbers. Discharge rules cite each closed subproof as its
   * assumption line followed by its conclusion line: →-Intro, ¬-Intro and RAA
   * cite `[assumption, conclusion]`; ∨-Elim cites
   * `[disjunction, assumption1, conclusion1, assumption2, conclusion2]`.
   */
  dependencies: number[];
  /** Nesting level: the number of subproofs open at this line */
  level: number;
  /** Is this an assumption (the first line of a subproof)? */
  isAssumption: boolean;
  /** For an assumption: its own line number, which identifies its subproof */
  assumptionScope?: number;
  /** Justification text */
  justification: string;
}

/**
 * Natural deduction proof
 */
export interface NDProof {
  /** All lines in the proof */
  lines: NDLine[];
  /** Goal to prove */
  goal: Formula;
  /** Is the proof complete: valid, every subproof closed, last line is the goal at level 0? */
  complete: boolean;
  /** Current nesting level */
  currentLevel: number;
}

/** Rules whose dependencies are `[assumption, conclusion]` of one closed subproof. */
const SINGLE_DISCHARGE_RULES: ReadonlySet<NDRuleType> = new Set([
  NDRuleType.IMPLIES_INTRO,
  NDRuleType.NOT_INTRO,
  NDRuleType.RAA,
]);

/** `A ∧ ¬A` or `¬A ∧ A` */
function isContradiction(formula: Formula): boolean {
  if (formula.type !== 'binary' || formula.operator !== 'AND') {
    return false;
  }
  const { left, right } = formula;
  return (
    (right.type === 'not' && formulasEqual(left, right.operand)) ||
    (left.type === 'not' && formulasEqual(right, left.operand))
  );
}

function binaryParts(
  formula: Formula,
  operator: 'AND' | 'OR' | 'IMPLIES' | 'IFF',
): { left: Formula; right: Formula } | null {
  return formula.type === 'binary' && formula.operator === operator
    ? { left: formula.left, right: formula.right }
    : null;
}

/** True when `prefix` is a prefix of `scope` (equal arrays included). */
function isPrefix(prefix: readonly number[], scope: readonly number[]): boolean {
  return prefix.length <= scope.length && prefix.every((n, i) => scope[i] === n);
}

function sameScope(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && isPrefix(a, b);
}

/**
 * Check that `formula` follows by `rule` from the cited formulas. Returns an
 * error message, or `null` when the step is correct. Scope (which lines may be
 * cited) is checked separately.
 */
function checkRule(rule: NDRuleType, formula: Formula, cited: readonly Formula[]): string | null {
  const [a, b, c, d, e] = cited;
  const arity: Record<NDRuleType, number> = {
    [NDRuleType.PREMISE]: 0,
    [NDRuleType.ASSUME]: 0,
    [NDRuleType.LEM]: 0,
    [NDRuleType.AND_INTRO]: 2,
    [NDRuleType.AND_ELIM_LEFT]: 1,
    [NDRuleType.AND_ELIM_RIGHT]: 1,
    [NDRuleType.OR_INTRO_LEFT]: 1,
    [NDRuleType.OR_INTRO_RIGHT]: 1,
    [NDRuleType.OR_ELIM]: 5,
    [NDRuleType.IMPLIES_INTRO]: 2,
    [NDRuleType.IMPLIES_ELIM]: 2,
    [NDRuleType.NOT_INTRO]: 2,
    [NDRuleType.NOT_ELIM]: 1,
    [NDRuleType.IFF_INTRO]: 2,
    [NDRuleType.IFF_ELIM_LEFT]: 2,
    [NDRuleType.IFF_ELIM_RIGHT]: 2,
    [NDRuleType.RAA]: 2,
    [NDRuleType.REIT]: 1,
  };
  if (cited.length !== arity[rule]) {
    return `${rule} cites ${arity[rule]} line(s), got ${cited.length}`;
  }

  switch (rule) {
    case NDRuleType.PREMISE:
    case NDRuleType.ASSUME:
      return null;
    case NDRuleType.LEM: {
      const parts = binaryParts(formula, 'OR');
      return parts && parts.right.type === 'not' && formulasEqual(parts.left, parts.right.operand)
        ? null
        : 'LEM must have the form A ∨ ¬A';
    }
    case NDRuleType.AND_INTRO:
      return a && b && formulasEqual(formula, and(a, b)) ? null : 'Formula is not A ∧ B';
    case NDRuleType.AND_ELIM_LEFT:
    case NDRuleType.AND_ELIM_RIGHT: {
      const parts = a ? binaryParts(a, 'AND') : null;
      if (!parts) return 'Cited line is not a conjunction';
      const side = rule === NDRuleType.AND_ELIM_LEFT ? parts.left : parts.right;
      return formulasEqual(formula, side) ? null : 'Formula is not the eliminated conjunct';
    }
    case NDRuleType.OR_INTRO_LEFT:
    case NDRuleType.OR_INTRO_RIGHT: {
      const parts = binaryParts(formula, 'OR');
      if (!parts || !a) return 'Formula is not a disjunction';
      const side = rule === NDRuleType.OR_INTRO_LEFT ? parts.left : parts.right;
      return formulasEqual(side, a) ? null : 'Cited line is not the introduced disjunct';
    }
    case NDRuleType.OR_ELIM: {
      const parts = a ? binaryParts(a, 'OR') : null;
      if (!parts || !b || !c || !d || !e) return 'Cited line is not a disjunction';
      if (!formulasEqual(b, parts.left) || !formulasEqual(d, parts.right)) {
        return 'Subproof assumptions must be the two disjuncts';
      }
      return formulasEqual(c, formula) && formulasEqual(e, formula)
        ? null
        : 'Both subproofs must conclude the derived formula';
    }
    case NDRuleType.IMPLIES_INTRO:
      return a && b && formulasEqual(formula, implies(a, b))
        ? null
        : 'Formula is not assumption → conclusion';
    case NDRuleType.IMPLIES_ELIM: {
      const parts = b ? binaryParts(b, 'IMPLIES') : null;
      if (!parts || !a) return 'Cited line is not an implication';
      if (!formulasEqual(a, parts.left)) return 'Antecedent does not match implication';
      return formulasEqual(formula, parts.right) ? null : 'Formula is not the consequent';
    }
    case NDRuleType.NOT_INTRO:
      if (!a || !b || !isContradiction(b)) return 'Subproof does not end in a contradiction';
      return formulasEqual(formula, not(a)) ? null : 'Formula is not the negated assumption';
    case NDRuleType.RAA:
      if (!a || !b || !isContradiction(b)) return 'Subproof does not end in a contradiction';
      return a.type === 'not' && formulasEqual(formula, a.operand)
        ? null
        : 'RAA discharges an assumption ¬A and concludes A';
    case NDRuleType.NOT_ELIM:
      return a?.type === 'not' &&
        a.operand.type === 'not' &&
        formulasEqual(formula, a.operand.operand)
        ? null
        : 'Cited line is not the double negation of the formula';
    case NDRuleType.IFF_INTRO: {
      const forward = a ? binaryParts(a, 'IMPLIES') : null;
      const backward = b ? binaryParts(b, 'IMPLIES') : null;
      if (!forward || !backward) return 'Cited lines must be A → B and B → A';
      if (
        !formulasEqual(forward.left, backward.right) ||
        !formulasEqual(forward.right, backward.left)
      ) {
        return 'Cited implications are not converses';
      }
      return formulasEqual(formula, iff(forward.left, forward.right))
        ? null
        : 'Formula is not A ↔ B';
    }
    case NDRuleType.IFF_ELIM_LEFT:
    case NDRuleType.IFF_ELIM_RIGHT: {
      const parts = a ? binaryParts(a, 'IFF') : null;
      if (!parts || !b) return 'Cited line is not a biconditional';
      const [from, to] =
        rule === NDRuleType.IFF_ELIM_LEFT ? [parts.left, parts.right] : [parts.right, parts.left];
      if (!formulasEqual(b, from)) return 'Cited side does not match the biconditional';
      return formulasEqual(formula, to) ? null : 'Formula is not the other side';
    }
    case NDRuleType.REIT:
      return a && formulasEqual(formula, a) ? null : 'Reiterated formula differs';
  }
}

/**
 * Natural Deduction Proof Builder (Fitch style).
 *
 * Each method checks that the cited lines are available — every subproof a
 * cited line sits in is still open — and throws on a misuse, so a builder can
 * only produce proofs that `validateNDProof` accepts.
 */
export class NDProofBuilder {
  private lines: NDLine[] = [];
  private lineCounter = 1;
  /** Assumption line numbers of the open subproofs, outermost first */
  private openSubproofs: number[] = [];
  /** Open-subproof stack at the moment each line was written */
  private scopes = new Map<number, readonly number[]>();

  private readonly goal: Formula;

  constructor(goal: Formula) {
    this.goal = goal;
  }

  private get currentLevel(): number {
    return this.openSubproofs.length;
  }

  /**
   * State a premise. Premises sit at level 0 and precede every subproof.
   */
  premise(formula: Formula): number {
    if (this.lines.some((l) => l.rule !== NDRuleType.PREMISE)) {
      throw new Error('Premises must precede all other lines');
    }
    return this.addLine(formula, NDRuleType.PREMISE, [], '');
  }

  /**
   * Start an assumption (opens a subproof)
   */
  assume(formula: Formula): number {
    const lineNumber = this.lineCounter++;
    this.openSubproofs.push(lineNumber);
    this.scopes.set(lineNumber, [...this.openSubproofs]);
    this.lines.push({
      lineNumber,
      formula,
      rule: NDRuleType.ASSUME,
      dependencies: [],
      level: this.currentLevel,
      isAssumption: true,
      assumptionScope: lineNumber,
      justification: 'Assumption',
    });

    return lineNumber;
  }

  /**
   * End the innermost subproof without discharging it here. Its lines can no
   * longer be cited; a discharge rule can still cite the closed subproof as a whole.
   */
  endSubproof(): void {
    if (this.openSubproofs.pop() === undefined) {
      throw new Error('No subproof to end');
    }
  }

  /**
   * Apply AND introduction: From A and B, derive A ∧ B
   */
  andIntro(line1: number, line2: number): number {
    return this.derive(NDRuleType.AND_INTRO, [line1, line2], (a, b) => and(a, b));
  }

  /**
   * Apply AND elimination (left): From A ∧ B, derive A
   */
  andElimLeft(line: number): number {
    const parts = binaryParts(this.getCitableLine(line).formula, 'AND');
    if (!parts) throw new Error(`Line ${line} is not a conjunction`);
    return this.derive(NDRuleType.AND_ELIM_LEFT, [line], () => parts.left);
  }

  /**
   * Apply AND elimination (right): From A ∧ B, derive B
   */
  andElimRight(line: number): number {
    const parts = binaryParts(this.getCitableLine(line).formula, 'AND');
    if (!parts) throw new Error(`Line ${line} is not a conjunction`);
    return this.derive(NDRuleType.AND_ELIM_RIGHT, [line], () => parts.right);
  }

  /**
   * Apply OR introduction (left): From A, derive A ∨ B
   */
  orIntroLeft(line: number, rightFormula: Formula): number {
    return this.derive(NDRuleType.OR_INTRO_LEFT, [line], (a) => or(a, rightFormula));
  }

  /**
   * Apply OR introduction (right): From B, derive A ∨ B
   */
  orIntroRight(leftFormula: Formula, line: number): number {
    return this.derive(NDRuleType.OR_INTRO_RIGHT, [line], (b) => or(leftFormula, b));
  }

  /**
   * Apply OR elimination: from A ∨ B, a subproof A ⊢ C and a subproof B ⊢ C,
   * derive C. The second subproof is closed here if it is still the innermost
   * open one; the first must already be closed.
   */
  orElim(
    disjunctionLine: number,
    leftAssumption: number,
    leftConclusion: number,
    rightAssumption: number,
    rightConclusion: number,
  ): number {
    const outer = this.scopeAfterClosing(rightAssumption);
    if (!isPrefix(this.scopeOf(disjunctionLine), outer)) {
      throw new Error(`Line ${disjunctionLine} is in a closed subproof`);
    }
    this.checkClosedSubproof(leftAssumption, leftConclusion, outer);
    this.checkClosedSubproof(rightAssumption, rightConclusion, outer);
    const conclusion = this.getLine(leftConclusion).formula;
    this.checkRuleOrThrow(NDRuleType.OR_ELIM, conclusion, [
      disjunctionLine,
      leftAssumption,
      leftConclusion,
      rightAssumption,
      rightConclusion,
    ]);
    this.openSubproofs = [...outer];
    return this.addChecked(
      conclusion,
      NDRuleType.OR_ELIM,
      [disjunctionLine, leftAssumption, leftConclusion, rightAssumption, rightConclusion],
      `${disjunctionLine}, ${leftAssumption}-${leftConclusion}, ${rightAssumption}-${rightConclusion}`,
    );
  }

  /**
   * Apply IMPLIES introduction: discharge the subproof A ⊢ B to derive A → B.
   * Closes the subproof if it is the innermost open one.
   */
  impliesIntro(assumptionLine: number, conclusionLine: number): number {
    return this.discharge(NDRuleType.IMPLIES_INTRO, assumptionLine, conclusionLine, (a, b) =>
      implies(a, b),
    );
  }

  /**
   * Apply IMPLIES elimination (Modus Ponens): From A and A → B, derive B
   */
  impliesElim(antecedentLine: number, implicationLine: number): number {
    const parts = binaryParts(this.getCitableLine(implicationLine).formula, 'IMPLIES');
    if (!parts) throw new Error(`Line ${implicationLine} is not an implication`);
    return this.derive(
      NDRuleType.IMPLIES_ELIM,
      [antecedentLine, implicationLine],
      () => parts.right,
    );
  }

  /**
   * Apply NOT introduction: discharge the subproof A ⊢ B ∧ ¬B to derive ¬A.
   * Closes the subproof if it is the innermost open one.
   */
  notIntro(assumptionLine: number, contradictionLine: number): number {
    return this.discharge(NDRuleType.NOT_INTRO, assumptionLine, contradictionLine, (a) => not(a));
  }

  /**
   * Apply Reductio ad Absurdum: discharge the subproof ¬A ⊢ B ∧ ¬B to derive A.
   * Closes the subproof if it is the innermost open one.
   */
  raa(assumptionLine: number, contradictionLine: number): number {
    return this.discharge(NDRuleType.RAA, assumptionLine, contradictionLine, (a) => {
      if (a.type !== 'not') {
        throw new Error(`Line ${assumptionLine} is not a negated assumption`);
      }
      return a.operand;
    });
  }

  /**
   * Apply NOT elimination (double negation): From ¬¬A, derive A
   */
  notElim(line: number): number {
    const l = this.getCitableLine(line);

    if (l.formula.type !== 'not') {
      throw new Error(`Line ${line} is not a negation`);
    }

    const inner = l.formula.operand;
    if (inner.type !== 'not') {
      throw new Error(`Line ${line} is not a double negation`);
    }

    return this.derive(NDRuleType.NOT_ELIM, [line], () => inner.operand);
  }

  /**
   * Apply biconditional introduction: From A → B and B → A, derive A ↔ B
   */
  iffIntro(forwardLine: number, backwardLine: number): number {
    const forward = binaryParts(this.getCitableLine(forwardLine).formula, 'IMPLIES');
    if (!forward) throw new Error(`Line ${forwardLine} is not an implication`);
    return this.derive(NDRuleType.IFF_INTRO, [forwardLine, backwardLine], () =>
      iff(forward.left, forward.right),
    );
  }

  /**
   * Apply biconditional elimination (left): From A ↔ B and A, derive B
   */
  iffElimLeft(iffLine: number, leftLine: number): number {
    const parts = binaryParts(this.getCitableLine(iffLine).formula, 'IFF');
    if (!parts) throw new Error(`Line ${iffLine} is not a biconditional`);
    return this.derive(NDRuleType.IFF_ELIM_LEFT, [iffLine, leftLine], () => parts.right);
  }

  /**
   * Apply biconditional elimination (right): From A ↔ B and B, derive A
   */
  iffElimRight(iffLine: number, rightLine: number): number {
    const parts = binaryParts(this.getCitableLine(iffLine).formula, 'IFF');
    if (!parts) throw new Error(`Line ${iffLine} is not a biconditional`);
    return this.derive(NDRuleType.IFF_ELIM_RIGHT, [iffLine, rightLine], () => parts.left);
  }

  /**
   * Apply Law of Excluded Middle: Derive A ∨ ¬A
   */
  lem(formula: Formula): number {
    return this.addChecked(or(formula, not(formula)), NDRuleType.LEM, [], 'LEM');
  }

  /**
   * Reiterate an available line (copy it to the current level)
   */
  reiterate(line: number): number {
    return this.derive(NDRuleType.REIT, [line], (a) => a);
  }

  /**
   * Get the current proof
   */
  getProof(): NDProof {
    const proof: NDProof = {
      lines: this.lines,
      goal: this.goal,
      complete: false,
      currentLevel: this.currentLevel,
    };
    proof.complete = validateNDProof(proof).valid;
    return proof;
  }

  /** Cite available lines, build the formula from theirs, check and add it. */
  private derive(
    rule: NDRuleType,
    citations: number[],
    build: (...formulas: Formula[]) => Formula,
  ): number {
    const formulas = citations.map((n) => this.getCitableLine(n).formula);
    return this.addChecked(build(...formulas), rule, citations, citations.join(', '));
  }

  /** Discharge one subproof `[assumption, conclusion]`, closing it if innermost. */
  private discharge(
    rule: NDRuleType,
    assumptionLine: number,
    conclusionLine: number,
    build: (assumption: Formula, conclusion: Formula) => Formula,
  ): number {
    const outer = this.scopeAfterClosing(assumptionLine);
    this.checkClosedSubproof(assumptionLine, conclusionLine, outer);
    const formula = build(
      this.getLine(assumptionLine).formula,
      this.getLine(conclusionLine).formula,
    );
    this.checkRuleOrThrow(rule, formula, [assumptionLine, conclusionLine]);
    this.openSubproofs = [...outer];
    return this.addChecked(
      formula,
      rule,
      [assumptionLine, conclusionLine],
      `${assumptionLine}-${conclusionLine}`,
    );
  }

  /** The open-subproof stack once `assumptionLine`'s subproof closes, if it is innermost. */
  private scopeAfterClosing(assumptionLine: number): readonly number[] {
    return this.openSubproofs.at(-1) === assumptionLine
      ? this.openSubproofs.slice(0, -1)
      : this.openSubproofs;
  }

  /**
   * A closed subproof is citable when it was opened directly inside the
   * `outer` scope and its conclusion sits at the subproof's own level.
   */
  private checkClosedSubproof(
    assumptionLine: number,
    conclusionLine: number,
    outer: readonly number[],
  ): void {
    const assumption = this.getLine(assumptionLine);
    if (!assumption.isAssumption) {
      throw new Error(`Line ${assumptionLine} is not an assumption`);
    }
    const subproofScope = this.scopeOf(assumptionLine);
    if (!sameScope(subproofScope, [...outer, assumptionLine])) {
      throw new Error(
        `Subproof ${assumptionLine} is not a closed subproof directly inside the current one`,
      );
    }
    this.getLine(conclusionLine);
    if (
      conclusionLine < assumptionLine ||
      !sameScope(this.scopeOf(conclusionLine), subproofScope)
    ) {
      throw new Error(
        `Line ${conclusionLine} is not at the top level of subproof ${assumptionLine}`,
      );
    }
  }

  private checkRuleOrThrow(rule: NDRuleType, formula: Formula, citations: number[]): void {
    const error = checkRule(
      rule,
      formula,
      citations.map((n) => this.getLine(n).formula),
    );
    if (error) {
      throw new Error(error);
    }
  }

  private addChecked(
    formula: Formula,
    rule: NDRuleType,
    citations: number[],
    justification: string,
  ): number {
    this.checkRuleOrThrow(rule, formula, citations);
    return this.addLine(formula, rule, citations, justification);
  }

  /**
   * Add a line to the proof
   */
  private addLine(
    formula: Formula,
    rule: NDRuleType,
    dependencies: number[],
    justification: string,
  ): number {
    const lineNumber = this.lineCounter++;
    this.scopes.set(lineNumber, [...this.openSubproofs]);

    this.lines.push({
      lineNumber,
      formula,
      rule,
      dependencies,
      level: this.currentLevel,
      isAssumption: false,
      justification: justification ? `${rule} ${justification}` : rule,
    });

    return lineNumber;
  }

  private scopeOf(lineNumber: number): readonly number[] {
    const scope = this.scopes.get(lineNumber);
    if (!scope) {
      throw new Error(`Line ${lineNumber} not found`);
    }
    return scope;
  }

  /**
   * Get a line by number
   */
  private getLine(lineNumber: number): NDLine {
    const line = this.lines.find((l) => l.lineNumber === lineNumber);
    if (!line) {
      throw new Error(`Line ${lineNumber} not found`);
    }
    return line;
  }

  /**
   * Get a line that may be cited now: every subproof it sits in is still open.
   */
  private getCitableLine(lineNumber: number): NDLine {
    const line = this.getLine(lineNumber);
    if (!isPrefix(this.scopeOf(lineNumber), this.openSubproofs)) {
      throw new Error(`Line ${lineNumber} is in a closed subproof`);
    }
    return line;
  }
}

/**
 * Format natural deduction proof as string
 */
export function formatNDProof(proof: NDProof, unicode = true): string {
  let output = '';

  for (const line of proof.lines) {
    const indent = '  '.repeat(line.level);
    const lineNum = `${line.lineNumber}.`.padEnd(4);
    const formula = formulaToString(line.formula, unicode).padEnd(30);
    const justification = line.justification;

    output += `${lineNum}${indent}${formula} ${justification}\n`;
  }

  if (proof.complete) {
    output += '\n✓ Proof complete\n';
  } else {
    output += '\n✗ Proof incomplete\n';
  }

  return output;
}

/**
 * Validate a natural deduction proof.
 *
 * Rebuilds the subproof structure from the line levels (an assumption opens a
 * subproof one level deeper; a line at a lower level closes the subproofs above
 * it), then checks every line: ordinary rules may cite only earlier lines whose
 * subproofs are all still open; discharge rules cite closed subproofs opened
 * directly inside the line's own scope; and each formula must follow from the
 * cited formulas by the stated rule. The last line must be the goal at level 0.
 */
export function validateNDProof(proof: NDProof): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Check nesting levels are balanced
  if (proof.currentLevel !== 0) {
    errors.push(`Unbalanced subproofs: ${proof.currentLevel} unclosed`);
  }

  const scopes = new Map<number, readonly number[]>();
  const byNumber = new Map<number, NDLine>();
  const open: number[] = [];
  let seenNonPremise = false;

  for (const line of proof.lines) {
    const at = `Line ${line.lineNumber}`;
    if (byNumber.has(line.lineNumber)) {
      errors.push(`${at}: Duplicate line number`);
      continue;
    }

    // Rebuild the open-subproof stack for this line
    const outerLevel = line.isAssumption ? line.level - 1 : line.level;
    if (outerLevel < 0 || outerLevel > open.length) {
      errors.push(`${at}: Level ${line.level} does not match the open subproofs`);
    }
    open.length = Math.max(0, Math.min(outerLevel, open.length));
    if (line.isAssumption) {
      open.push(line.lineNumber);
    }
    const scope = [...open];
    scopes.set(line.lineNumber, scope);
    byNumber.set(line.lineNumber, line);

    if (line.isAssumption !== (line.rule === NDRuleType.ASSUME)) {
      errors.push(`${at}: Only an Assume line opens a subproof`);
    }
    if (line.rule === NDRuleType.PREMISE) {
      if (line.level !== 0 || seenNonPremise) {
        errors.push(`${at}: Premises must precede all other lines at level 0`);
      }
    } else {
      seenNonPremise = true;
    }

    // Every dependency must be an earlier line
    const deps: NDLine[] = [];
    for (const dep of line.dependencies) {
      const depLine = byNumber.get(dep);
      if (!depLine || dep === line.lineNumber) {
        errors.push(`${at}: Invalid dependency ${dep}`);
      } else {
        deps.push(depLine);
      }
    }
    if (deps.length !== line.dependencies.length) {
      continue;
    }

    // Scope: which cited lines are available here
    const scopeOf = (n: number): readonly number[] => scopes.get(n) ?? [];
    const checkSubproof = (assumption: NDLine, conclusion: NDLine): void => {
      const subScope = scopeOf(assumption.lineNumber);
      if (!assumption.isAssumption || !sameScope(subScope, [...scope, assumption.lineNumber])) {
        errors.push(
          `${at}: Line ${assumption.lineNumber} does not open a closed subproof directly inside this scope`,
        );
      } else if (
        conclusion.lineNumber < assumption.lineNumber ||
        !sameScope(scopeOf(conclusion.lineNumber), subScope)
      ) {
        errors.push(
          `${at}: Line ${conclusion.lineNumber} is not at the top level of subproof ${assumption.lineNumber}`,
        );
      }
    };
    const checkCitable = (dep: NDLine): void => {
      if (!isPrefix(scopeOf(dep.lineNumber), scope)) {
        errors.push(`${at}: Line ${dep.lineNumber} is in a closed subproof`);
      }
    };

    const [d0, d1, d2, d3, d4] = deps;
    if (SINGLE_DISCHARGE_RULES.has(line.rule) && d0 && d1) {
      checkSubproof(d0, d1);
    } else if (line.rule === NDRuleType.OR_ELIM && d0 && d1 && d2 && d3 && d4) {
      checkCitable(d0);
      checkSubproof(d1, d2);
      checkSubproof(d3, d4);
    } else {
      deps.forEach(checkCitable);
    }

    // Logic: the formula follows from the cited formulas by the stated rule
    const ruleError = checkRule(
      line.rule,
      line.formula,
      deps.map((l) => l.formula),
    );
    if (ruleError) {
      errors.push(`${at}: ${ruleError}`);
    }
  }

  // Check if goal is reached at the top level
  const lastLine = proof.lines.at(-1);
  if (!lastLine) {
    errors.push('Empty proof');
  } else if (lastLine.level !== 0 || !formulasEqual(lastLine.formula, proof.goal)) {
    errors.push('Goal not reached');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Export a natural deduction proof to LaTeX.
 *
 * The result is a `tabular` (line number, indented formula, justification) that needs no
 * package beyond the LaTeX kernel: formulas use math-mode macros, justifications are escaped,
 * and each nesting level indents the formula by 1.5em.
 */
export function ndProofToLatex(proof: NDProof): string {
  let latex = '\\begin{tabular}{@{}r@{\\hspace{1em}}l@{\\hspace{2em}}l@{}}\n';

  for (const line of proof.lines) {
    const indent = `\\hspace*{${line.level * 1.5}em}`;
    const formula = `$${formulaToLatex(line.formula)}$`;
    const justification = escapeLatexText(line.justification);

    latex += `${line.lineNumber}. & ${indent}${formula} & ${justification} \\\\\n`;
  }

  latex += '\\end{tabular}';

  return latex;
}
