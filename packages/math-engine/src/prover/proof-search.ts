/**
 * Proof Search - Automated Theorem Proving Algorithms
 *
 * Implements various proof search strategies:
 * - Forward chaining (data-driven reasoning)
 * - Backward chaining (goal-driven reasoning)
 * - Propositional resolution refutation over CNF clauses
 * - Proof tree construction and visualization
 * - Depth-limited and iterative deepening search
 * - Cooperative cancellation through `AbortSignal`
 * - Proof checking (`verifyProof`): every strategy returns steps that cite step indices
 */

import { applyAnyRule, findRuleByName, INFERENCE_RULES } from './inference-rules';
import type { Formula } from './logic-core';
import { toString as formulaToString, implies, LogicalOperator, not } from './logic-core';

/**
 * Proof step in a derivation
 */
export interface ProofStep {
  /** The formula derived in this step */
  formula: Formula;
  /** Rule applied to derive this formula */
  rule?: string;
  /** Indices of premises used (references to earlier steps) */
  premises: number[];
  /** Justification text */
  justification: string;
}

/**
 * Complete proof structure
 */
export interface Proof {
  /** List of premises (assumptions) */
  premises: Formula[];
  /** Goal to prove */
  goal: Formula;
  /** Sequence of proof steps */
  steps: ProofStep[];
  /** Whether the proof is valid */
  valid: boolean;
  /** Proof strategy used */
  strategy: 'forward' | 'backward' | 'resolution' | 'natural-deduction';
}

/**
 * Proof tree node for visualization
 */
export interface ProofTreeNode {
  formula: Formula;
  rule?: string | undefined;
  children: ProofTreeNode[];
  depth: number;
}

/**
 * Configuration for proof search
 */
export interface ProofSearchConfig {
  /** Maximum search depth (read by `backwardChaining`) */
  maxDepth: number;
  /** Maximum number of steps (read by `forwardChaining` and `resolutionProof`) */
  maxSteps: number;
  /** Wall-clock budget in milliseconds; an exhausted budget returns `null` */
  timeout: number;
  /**
   * Cancels the search: when the signal is aborted the search throws its `reason`
   * (`signal.throwIfAborted()`), checked at every search iteration.
   */
  signal?: AbortSignal | undefined;
}

const DEFAULT_CONFIG: ProofSearchConfig = {
  maxDepth: 10,
  maxSteps: 100,
  timeout: 5000,
};

/** Rule names of the structural steps `verifyProof` understands besides `INFERENCE_RULES` */
const ASSUMPTION = 'Assumption';
const IMPLICATION_INTRODUCTION = 'Implication Introduction';
const DISJUNCTION_INTRODUCTION = 'Disjunction Introduction';
const BICONDITIONAL_INTRODUCTION = 'Biconditional Introduction';
const DOUBLE_NEGATION_INTRODUCTION = 'Double Negation Introduction';
const REITERATION = 'Reiteration';
const NEGATED_GOAL = 'Negated Goal';
const CNF_CLAUSE = 'CNF Clause';

/** Scope-free structural rules: does `conclusion` follow from the cited `premises`? */
const STRUCTURAL_RULES: Record<string, (premises: Formula[], conclusion: Formula) => boolean> = {
  [DISJUNCTION_INTRODUCTION]: ([a, ...rest], c) =>
    a !== undefined &&
    rest.length === 0 &&
    c.type === 'binary' &&
    c.operator === LogicalOperator.OR &&
    (formulasEqual(c.left, a) || formulasEqual(c.right, a)),
  [BICONDITIONAL_INTRODUCTION]: ([a, b, ...rest], c) =>
    a?.type === 'binary' &&
    a.operator === LogicalOperator.IMPLIES &&
    b !== undefined &&
    rest.length === 0 &&
    formulasEqual(b, implies(a.right, a.left)) &&
    c.type === 'binary' &&
    c.operator === LogicalOperator.IFF &&
    formulasEqual(c.left, a.left) &&
    formulasEqual(c.right, a.right),
  [DOUBLE_NEGATION_INTRODUCTION]: ([a, ...rest], c) =>
    a !== undefined && rest.length === 0 && formulasEqual(c, not(not(a))),
  [REITERATION]: ([a, ...rest], c) => a !== undefined && rest.length === 0 && formulasEqual(c, a),
  [CNF_CLAUSE]: ([a, ...rest], c) =>
    a !== undefined &&
    rest.length === 0 &&
    flattenCNF(toCNF(a)).some((clause) => formulasEqual(clause, c)),
};

/**
 * Forward chaining proof search (data-driven)
 *
 * Start from premises and apply rules until goal is reached
 */
export function forwardChaining(
  premises: Formula[],
  goal: Formula,
  config: Partial<ProofSearchConfig> = {},
): Proof | null {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const startTime = Date.now();

  const steps: ProofStep[] = [];
  const known = new Set<string>();
  const knownFormulas: Formula[] = [...premises];

  // Add premises as initial steps
  premises.forEach((formula) => {
    steps.push({
      formula,
      premises: [],
      justification: 'Premise',
    });
    known.add(formulaToKey(formula));
  });

  /**
   * Helper: register a newly derived formula if it is not already known.
   * Returns true if the formula was new.
   */
  function addDerived(formula: Formula, ruleName: string, premiseIndices: number[]): boolean {
    const key = formulaToKey(formula);
    if (known.has(key)) return false;
    known.add(key);
    knownFormulas.push(formula);
    steps.push({
      formula,
      rule: ruleName,
      premises: premiseIndices,
      justification: `${ruleName} from steps ${premiseIndices.join(', ')}`,
    });
    return true;
  }

  let stepCount = 0;

  while (stepCount < cfg.maxSteps) {
    cfg.signal?.throwIfAborted();
    if (Date.now() - startTime > cfg.timeout) {
      return null; // Timeout
    }

    // Check if goal is reached; a goal that is a premise is restated as the last step
    const goalIndex = knownFormulas.findIndex((f) => formulasEqual(f, goal));
    if (goalIndex !== -1) {
      if (goalIndex !== steps.length - 1) {
        steps.push({
          formula: goal,
          rule: REITERATION,
          premises: [goalIndex],
          justification: `${REITERATION} from step ${goalIndex}`,
        });
      }
      return {
        premises,
        goal,
        steps,
        valid: true,
        strategy: 'forward',
      };
    }

    // Try to derive new formulas — exhaustively scan all pairs in this round
    let newDerivation = false;
    const currentLen = knownFormulas.length;

    for (let i = 0; i < currentLen && stepCount < cfg.maxSteps; i++) {
      for (let j = i; j < currentLen && stepCount < cfg.maxSteps; j++) {
        cfg.signal?.throwIfAborted();
        if (Date.now() - startTime > cfg.timeout) return null;

        const fi = knownFormulas[i];
        const fj = knownFormulas[j];
        if (!fi || !fj) continue;

        // --- Standard inference rule application (both orderings) ---
        const pairs: Array<{ pair: Formula[]; indices: number[] }> = [
          { pair: i === j ? [fi] : [fi, fj], indices: i === j ? [i] : [i, j] },
        ];
        // Also try reversed order so rules like Modus Ponens that care about
        // argument position can fire in either direction.
        if (i !== j) {
          pairs.push({ pair: [fj, fi], indices: [j, i] });
        }

        // Every applicable rule fires (single-premise rules such as Double Negation
        // Elimination, Contrapositive and Biconditional Elimination on i === j).
        // Conjunction Introduction applies to any pair, so it only fires when the
        // conjunction it builds is a subformula of the goal or of a premise.
        for (const { pair, indices } of pairs) {
          for (const { rule, conclusions } of applyAnyRule(pair)) {
            for (const conclusion of conclusions) {
              if (
                rule === INFERENCE_RULES.conjunctionIntro &&
                !isSubformula(conclusion, goal) &&
                !premises.some((premise) => isSubformula(conclusion, premise))
              ) {
                continue;
              }
              if (addDerived(conclusion, rule.name, indices)) {
                newDerivation = true;
                stepCount++;
                // Stop at the goal so it is the proof's last step
                if (formulasEqual(conclusion, goal)) {
                  return { premises, goal, steps, valid: true, strategy: 'forward' };
                }
              }
            }
          }
        }
      }
    }

    if (!newDerivation) {
      break; // No more derivations possible
    }
  }

  return null; // Goal not reached
}

/**
 * Where a known fact comes from: a premise (by step index) or an open
 * assumption made while proving an implication (by assumption id).
 */
type FactRef = { kind: 'premise'; index: number } | { kind: 'assumption'; id: number };

interface Fact {
  formula: Formula;
  ref: FactRef;
}

/** A successful backward search, as a tree that linearizes into proof steps. */
type Derivation =
  | { kind: 'fact'; formula: Formula; ref: FactRef }
  | { kind: 'rule'; formula: Formula; rule: string; children: Derivation[] }
  | {
      kind: 'implies-intro';
      formula: Formula;
      assumption: Formula;
      assumptionId: number;
      body: Derivation;
    };

/**
 * Backward chaining proof search (goal-driven)
 *
 * Start from goal and work backwards to premises. The search returns a
 * derivation tree for the successful branch only; it is then written out as
 * steps that cite step indices, with each implication proved by an explicit
 * `Assumption` step and a discharging `Implication Introduction` step, so the
 * result passes `verifyProof`.
 */
export function backwardChaining(
  premises: Formula[],
  goal: Formula,
  config: Partial<ProofSearchConfig> = {},
): Proof | null {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const startTime = Date.now();
  let nextAssumptionId = 0;

  /** Track formulas already being pursued to avoid infinite loops. */
  const pursuing = new Set<string>();

  function search(currentGoal: Formula, depth: number, knownFacts: Fact[]): Derivation | null {
    cfg.signal?.throwIfAborted();
    if (Date.now() - startTime > cfg.timeout) {
      return null;
    }

    if (depth > cfg.maxDepth) {
      return null;
    }

    // Avoid re-entering on the same goal (prevents cycles)
    const goalKey = formulaToKey(currentGoal);
    if (pursuing.has(goalKey)) {
      return null;
    }
    pursuing.add(goalKey);

    try {
      return searchInner(currentGoal, depth, knownFacts);
    } finally {
      pursuing.delete(goalKey);
    }
  }

  function byRule(formula: Formula, rule: string, children: Derivation[]): Derivation {
    return { kind: 'rule', formula, rule, children };
  }

  function asFact(fact: Fact): Derivation {
    return { kind: 'fact', formula: fact.formula, ref: fact.ref };
  }

  function searchInner(currentGoal: Formula, depth: number, knownFacts: Fact[]): Derivation | null {
    // Check if current goal is in known facts
    const match = knownFacts.find((f) => formulasEqual(f.formula, currentGoal));
    if (match) {
      return asFact(match);
    }

    // --- Decompose goal based on its structure ---

    // AND: prove both conjuncts independently
    if (currentGoal.type === 'binary' && currentGoal.operator === LogicalOperator.AND) {
      const left = search(currentGoal.left, depth + 1, knownFacts);
      if (!left) return null;

      const right = search(currentGoal.right, depth + 1, knownFacts);
      if (!right) return null;

      return byRule(currentGoal, 'Conjunction Introduction', [left, right]);
    }

    // IMPLIES: assume antecedent and prove consequent
    if (currentGoal.type === 'binary' && currentGoal.operator === LogicalOperator.IMPLIES) {
      const assumptionId = nextAssumptionId++;
      const body = search(currentGoal.right, depth + 1, [
        ...knownFacts,
        { formula: currentGoal.left, ref: { kind: 'assumption', id: assumptionId } },
      ]);
      return body
        ? {
            kind: 'implies-intro',
            formula: currentGoal,
            assumption: currentGoal.left,
            assumptionId,
            body,
          }
        : null;
    }

    // OR: try to prove either disjunct
    if (currentGoal.type === 'binary' && currentGoal.operator === LogicalOperator.OR) {
      for (const side of [currentGoal.left, currentGoal.right]) {
        const result = search(side, depth + 1, knownFacts);
        if (result) return byRule(currentGoal, DISJUNCTION_INTRODUCTION, [result]);
      }
    }

    // IFF: decompose into two implications and prove both
    if (currentGoal.type === 'binary' && currentGoal.operator === LogicalOperator.IFF) {
      const lr = search(implies(currentGoal.left, currentGoal.right), depth + 1, knownFacts);
      const rl = lr && search(implies(currentGoal.right, currentGoal.left), depth + 1, knownFacts);
      if (lr && rl) {
        return byRule(currentGoal, BICONDITIONAL_INTRODUCTION, [lr, rl]);
      }
    }

    // NOT-NOT: to prove ¬¬A, prove A (double negation introduction)
    if (currentGoal.type === 'not' && currentGoal.operand.type === 'not') {
      const inner = search(currentGoal.operand.operand, depth + 1, knownFacts);
      return inner ? byRule(currentGoal, DOUBLE_NEGATION_INTRODUCTION, [inner]) : null;
    }

    // --- Try modus ponens backward: to prove B, find A → B and then prove A ---
    for (const fact of knownFacts) {
      const fi = fact.formula;
      if (
        fi.type === 'binary' &&
        fi.operator === LogicalOperator.IMPLIES &&
        formulasEqual(fi.right, currentGoal)
      ) {
        const antecedent = search(fi.left, depth + 1, knownFacts);
        if (antecedent) {
          return byRule(currentGoal, 'Modus Ponens', [antecedent, asFact(fact)]);
        }
      }
    }

    // --- Conjunction elimination: if goal is part of a known conjunction ---
    for (const fact of knownFacts) {
      const fi = fact.formula;
      if (fi.type !== 'binary' || fi.operator !== LogicalOperator.AND) continue;

      if (formulasEqual(fi.left, currentGoal) || formulasEqual(fi.right, currentGoal)) {
        return byRule(currentGoal, 'Conjunction Elimination', [asFact(fact)]);
      }
    }

    // --- Double negation elimination on known facts ---
    for (const fact of knownFacts) {
      const fi = fact.formula;
      if (
        fi.type === 'not' &&
        fi.operand.type === 'not' &&
        formulasEqual(fi.operand.operand, currentGoal)
      ) {
        return byRule(currentGoal, 'Double Negation Elimination', [asFact(fact)]);
      }
    }

    // --- Try to find a rule that can derive the goal from known facts ---
    for (let i = 0; i < knownFacts.length; i++) {
      for (let j = i; j < knownFacts.length; j++) {
        const fi = knownFacts[i];
        const fj = knownFacts[j];
        if (!fi || !fj) continue;

        // Try both orderings so position-sensitive rules fire
        const orderings: Fact[][] =
          i === j
            ? [[fi]]
            : [
                [fi, fj],
                [fj, fi],
              ];

        for (const facts of orderings) {
          for (const { rule, conclusions } of applyAnyRule(facts.map((f) => f.formula))) {
            if (conclusions.some((conclusion) => formulasEqual(conclusion, currentGoal))) {
              return byRule(currentGoal, rule.name, facts.map(asFact));
            }
          }
        }
      }
    }

    return null;
  }

  const premiseFacts: Fact[] = premises.map((formula, index) => ({
    formula,
    ref: { kind: 'premise', index },
  }));
  const derivation = search(goal, 0, premiseFacts);
  if (!derivation) {
    return null;
  }

  // Linearize the derivation tree: children first, each step citing step indices
  const steps: ProofStep[] = premises.map((formula) => ({
    formula,
    premises: [],
    justification: 'Premise',
  }));
  const assumptionSteps = new Map<number, number>();

  function push(formula: Formula, rule: string, cited: number[]): number {
    steps.push({
      formula,
      rule,
      premises: cited,
      justification: cited.length > 0 ? `${rule} from steps ${cited.join(', ')}` : rule,
    });
    return steps.length - 1;
  }

  function linearize(node: Derivation): number {
    switch (node.kind) {
      case 'fact': {
        const index =
          node.ref.kind === 'premise' ? node.ref.index : assumptionSteps.get(node.ref.id);
        if (index === undefined) {
          throw new Error('Derivation cites an assumption outside its scope');
        }
        return index;
      }
      case 'rule':
        return push(node.formula, node.rule, node.children.map(linearize));
      case 'implies-intro': {
        const assumptionStep = push(node.assumption, ASSUMPTION, []);
        assumptionSteps.set(node.assumptionId, assumptionStep);
        const conclusionStep = linearize(node.body);
        assumptionSteps.delete(node.assumptionId);
        return push(node.formula, IMPLICATION_INTRODUCTION, [assumptionStep, conclusionStep]);
      }
    }
  }

  const last = linearize(derivation);
  // A goal that is itself a premise is restated so the proof ends with the goal
  if (last < premises.length) {
    push(goal, REITERATION, [last]);
  }

  return {
    premises,
    goal,
    steps,
    valid: true,
    strategy: 'backward',
  };
}

/**
 * Resolution-based theorem proving
 *
 * Convert to CNF and apply resolution until empty clause or saturation
 */
export function resolutionProof(
  premises: Formula[],
  goal: Formula,
  config: Partial<ProofSearchConfig> = {},
): Proof | null {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const startTime = Date.now();

  // To prove goal from premises, show that premises ∧ ¬goal is unsatisfiable
  const negatedGoal = not(goal);
  const allFormulas = [...premises, negatedGoal];

  const steps: ProofStep[] = premises.map((formula) => ({
    formula,
    premises: [],
    justification: 'Premise',
  }));
  steps.push({
    formula: negatedGoal,
    rule: NEGATED_GOAL,
    premises: [],
    justification: 'Negated goal',
  });

  // Convert each formula to CNF, then flatten top-level AND conjunctions into
  // individual clauses.  A CNF formula is a conjunction of disjunctive clauses;
  // resolution operates on individual clauses, not on the whole conjunction.
  // Each clause is a step citing its source; clauseSteps[k] is the step of clauseSet[k].
  const clauses: Formula[] = [];
  const clauseSteps: number[] = [];
  allFormulas.forEach((formula, source) => {
    for (const clause of flattenCNF(toCNF(formula))) {
      // A tautological clause (L and ¬L) never helps a refutation
      if (isTautologicalClause(clause)) continue;
      clauses.push(clause);
      clauseSteps.push(steps.length);
      steps.push({
        formula: clause,
        rule: CNF_CLAUSE,
        premises: [source],
        justification: `${CNF_CLAUSE} of step ${source}`,
      });
    }
  });

  let clauseSet = [...clauses];
  const seen = new Set(clauseSet.map(clauseKey));
  let iteration = 0;

  while (iteration < cfg.maxSteps) {
    cfg.signal?.throwIfAborted();
    if (Date.now() - startTime > cfg.timeout) {
      return null;
    }

    const newClauses: Formula[] = [];
    const newClauseSteps: number[] = [];

    // Apply resolution to all pairs
    for (let i = 0; i < clauseSet.length; i++) {
      for (let j = i + 1; j < clauseSet.length; j++) {
        if (Date.now() - startTime > cfg.timeout) {
          return null;
        }
        const ci = clauseSet[i];
        const cj = clauseSet[j];
        if (!ci || !cj) continue;
        const resolvent = tryResolve(ci, cj);

        if (resolvent) {
          const cited = [clauseSteps[i]!, clauseSteps[j]!];
          // Check if empty clause (contradiction found)
          if (isEmptyClause(resolvent)) {
            steps.push({
              formula: resolvent,
              rule: 'Resolution',
              premises: cited,
              justification: `Resolution of steps ${cited.join(' and ')} yields contradiction`,
            });

            return {
              premises,
              goal,
              steps,
              valid: true,
              strategy: 'resolution',
            };
          }

          // Check if new clause
          if (!isTautologicalClause(resolvent) && !seen.has(clauseKey(resolvent))) {
            seen.add(clauseKey(resolvent));
            newClauses.push(resolvent);
            newClauseSteps.push(steps.length);
            steps.push({
              formula: resolvent,
              rule: 'Resolution',
              premises: cited,
              justification: `Resolution of steps ${cited.join(' and ')}`,
            });
          }
        }
      }
    }

    if (newClauses.length === 0) {
      break; // Saturation reached
    }

    clauseSet = [...clauseSet, ...newClauses];
    clauseSteps.push(...newClauseSteps);
    iteration++;
  }

  return null; // Could not prove
}

/**
 * Build proof tree for visualization
 */
export function buildProofTree(proof: Proof): ProofTreeNode {
  function buildNode(stepIndex: number, depth = 0): ProofTreeNode {
    const step = proof.steps[stepIndex];
    if (!step) {
      throw new Error(`Step ${stepIndex} not found in proof`);
    }

    return {
      formula: step.formula,
      rule: step.rule,
      children: step.premises.map((i) => buildNode(i, depth + 1)),
      depth,
    };
  }

  return buildNode(proof.steps.length - 1);
}

/**
 * Iterative deepening search
 *
 * Deepens backward chaining (goal-driven, the only strategy with a depth bound)
 * from depth 1 to `maxDepth`, runs forward chaining (data-driven, depth-independent)
 * once after the depth-1 attempt, and finally falls back to resolution, which is
 * refutation-complete for propositional logic. An aborted `options.signal` throws its reason.
 */
export function iterativeDeepeningProof(
  premises: Formula[],
  goal: Formula,
  maxDepth = 10,
  options: { signal?: AbortSignal } = {},
): Proof | null {
  const { signal } = options;
  for (let depth = 1; depth <= maxDepth; depth++) {
    // Try backward chaining first (goal-driven is usually more efficient)
    const backResult = backwardChaining(premises, goal, {
      maxDepth: depth,
      maxSteps: 50,
      timeout: 1000,
      signal,
    });
    if (backResult) return backResult;

    // Forward chaining does not depend on the depth, so one run decides it
    if (depth === 1) {
      const fwdResult = forwardChaining(premises, goal, { maxSteps: 50, timeout: 1000, signal });
      if (fwdResult) return fwdResult;
    }
  }

  // Final attempt: resolution (which is refutation-complete for propositional logic)
  return resolutionProof(premises, goal, { maxSteps: 200, timeout: 3000, signal });
}

/**
 * Verify a user-provided proof
 *
 * The first `proof.premises.length` steps must restate the premises in order. Every later
 * step names a rule and cites only earlier steps that are still in scope; its formula must
 * follow from the cited steps (in the cited order) by that rule. The rule is either one of
 * `INFERENCE_RULES` (by display name) or one of the structural rules:
 *
 * - `Assumption` (cites nothing) opens a scope; `Implication Introduction` cites
 *   `[assumption, conclusion]`, derives `assumption → conclusion` and closes the innermost
 *   open scope. Steps inside a closed scope cannot be cited afterwards, and every
 *   assumption must be discharged.
 * - `Disjunction Introduction`, `Biconditional Introduction` (from `A → B`, `B → A`),
 *   `Double Negation Introduction` and `Reiteration`.
 * - Refutations (`strategy: 'resolution'`): `Negated Goal` (cites nothing, states `¬goal`),
 *   `CNF Clause` (a clause of the cited step's CNF) and clause-level `Resolution`; the
 *   proof ends in the empty clause `⊥` instead of the goal.
 */
export function verifyProof(proof: Proof): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const knownFormulas = new Map<number, Formula>();
  /** Step indices of the open assumptions, outermost first */
  const open: number[] = [];
  /** Open assumptions at the moment each step was written */
  const scopes = new Map<number, readonly number[]>();
  const isRefutation = proof.strategy === 'resolution';
  let negatedGoalSeen = false;

  // The leading steps restate the premises
  proof.premises.forEach((premise, i) => {
    const step = proof.steps[i];
    if (!step || !formulasEqual(step.formula, premise) || step.premises.length > 0) {
      errors.push(`Step ${i}: Expected premise ${i} to be restated here`);
    }
    knownFormulas.set(i, premise);
    scopes.set(i, []);
  });

  // Verify each derived step
  for (let i = proof.premises.length; i < proof.steps.length; i++) {
    const step = proof.steps[i];
    if (!step) continue;
    const at = `Step ${i}`;

    // Check that all premise indices refer to earlier steps that are still in scope.
    // Implication Introduction may cite its own assumption, which it then closes.
    for (const premiseIdx of step.premises) {
      const scope = scopes.get(premiseIdx);
      if (!knownFormulas.has(premiseIdx) || !scope) {
        errors.push(`${at}: Invalid premise reference ${premiseIdx}`);
      } else if (!scope.every((n, k) => open[k] === n)) {
        errors.push(`${at}: Step ${premiseIdx} lies inside a discharged assumption`);
      }
    }

    const premiseFormulas = step.premises
      .map((idx) => knownFormulas.get(idx))
      .filter((f): f is Formula => f !== undefined);

    if (!step.rule) {
      errors.push(`${at}: No inference rule given`);
    } else if (step.rule === ASSUMPTION) {
      if (step.premises.length > 0) errors.push(`${at}: An assumption cites no steps`);
      open.push(i);
    } else if (step.rule === IMPLICATION_INTRODUCTION) {
      const [assumption] = step.premises;
      const [a, c] = premiseFormulas;
      if (step.premises.length !== 2 || assumption === undefined || !a || !c) {
        errors.push(`${at}: ${IMPLICATION_INTRODUCTION} cites [assumption, conclusion]`);
      } else if (open.at(-1) !== assumption) {
        errors.push(`${at}: Step ${assumption} is not the innermost open assumption`);
      } else {
        // Any step in scope may be the conclusion, including one from an outer scope
        open.pop();
        if (!formulasEqual(step.formula, implies(a, c))) {
          errors.push(`${at}: ${IMPLICATION_INTRODUCTION} does not derive the stated conclusion`);
        }
      }
    } else if (step.rule === NEGATED_GOAL) {
      if (!isRefutation) {
        errors.push(`${at}: ${NEGATED_GOAL} belongs only to a refutation`);
      } else if (step.premises.length > 0 || !formulasEqual(step.formula, not(proof.goal))) {
        errors.push(`${at}: ${NEGATED_GOAL} must state the negated goal and cite nothing`);
      } else {
        negatedGoalSeen = true;
      }
    } else {
      const structural = STRUCTURAL_RULES[step.rule];
      const rule = structural ? undefined : findRuleByName(step.rule);
      if (structural) {
        if (!structural(premiseFormulas, step.formula)) {
          errors.push(`${at}: ${step.rule} does not derive the stated conclusion`);
        }
      } else if (!rule) {
        errors.push(`${at}: Unknown inference rule "${step.rule}"`);
      } else if (
        rule.name === 'Resolution' &&
        isRefutation &&
        premiseFormulas.length === 2 &&
        clauseResolves(premiseFormulas, step.formula)
      ) {
        // Clause-level resolution, which also resolves unit clauses
      } else if (!rule.isApplicable(premiseFormulas)) {
        errors.push(`${at}: ${rule.name} does not apply to the cited steps`);
      } else if (!rule.apply(premiseFormulas).some((c) => formulasEqual(c, step.formula))) {
        errors.push(`${at}: ${rule.name} does not derive the stated conclusion`);
      }
    }

    knownFormulas.set(i, step.formula);
    scopes.set(i, [...open]);
  }

  for (const assumption of open) {
    errors.push(`Assumption at step ${assumption} is never discharged`);
  }

  // Check that goal is reached (a refutation reaches the empty clause from ¬goal)
  const lastStep = proof.steps[proof.steps.length - 1];
  if (isRefutation) {
    if (!negatedGoalSeen) {
      errors.push('Refutation does not assume the negated goal');
    }
    if (!lastStep || !isEmptyClause(lastStep.formula)) {
      errors.push('Refutation does not derive the empty clause');
    }
  } else if (!lastStep || !formulasEqual(lastStep.formula, proof.goal)) {
    errors.push('Proof does not derive the stated goal');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/** Clause-level resolution of the two cited clauses yields `conclusion`. */
function clauseResolves([c1, c2]: Formula[], conclusion: Formula): boolean {
  const resolvent = c1 && c2 ? tryResolve(c1, c2) : null;
  return resolvent !== null && formulasEqual(resolvent, conclusion);
}

/**
 * Whether `formula` equals `container` or one of its subformulas
 */
function isSubformula(formula: Formula, container: Formula): boolean {
  if (formulasEqual(formula, container)) return true;
  switch (container.type) {
    case 'atomic':
      return false;
    case 'not':
      return isSubformula(formula, container.operand);
    case 'binary':
      return isSubformula(formula, container.left) || isSubformula(formula, container.right);
    case 'quantified':
      return isSubformula(formula, container.scope);
  }
}

/**
 * Convert formula to unique string key for deduplication
 */
function formulaToKey(formula: Formula): string {
  switch (formula.type) {
    case 'atomic':
      return `${formula.symbol}(${formula.args.map((a) => JSON.stringify(a)).join(',')})`;
    case 'not':
      return `NOT(${formulaToKey(formula.operand)})`;
    case 'binary':
      return `${formula.operator}(${formulaToKey(formula.left)},${formulaToKey(formula.right)})`;
    case 'quantified':
      return `${formula.quantifier}(${formula.variable},${formulaToKey(formula.scope)})`;
  }
}

/**
 * Convert an arbitrary propositional formula to Conjunctive Normal Form (CNF).
 *
 * The transformation proceeds through five standard stages:
 *   1. Eliminate biconditionals  (A ↔ B  →  (A → B) ∧ (B → A))
 *   2. Eliminate implications    (A → B  →  ¬A ∨ B)
 *   3. Push negations inward     (De Morgan's laws + double-negation elimination)
 *   4. Distribute OR over AND    (A ∨ (B ∧ C)  →  (A ∨ B) ∧ (A ∨ C))
 *
 * Quantified sub-formulas are treated as opaque atoms (first-order CNF
 * would require Skolemisation, which is out of scope here).
 */
function toCNF(formula: Formula): Formula {
  return distribute(pushNegations(eliminateImplications(eliminateBiconditionals(formula))));
}

/**
 * Stage 1 – eliminate biconditionals.
 * A ↔ B  →  (A → B) ∧ (B → A)
 */
function eliminateBiconditionals(f: Formula): Formula {
  switch (f.type) {
    case 'atomic':
      return f;

    case 'not':
      return { type: 'not', operand: eliminateBiconditionals(f.operand) };

    case 'binary': {
      const left = eliminateBiconditionals(f.left);
      const right = eliminateBiconditionals(f.right);

      if (f.operator === LogicalOperator.IFF) {
        // (A ↔ B)  →  (A → B) ∧ (B → A)
        return {
          type: 'binary',
          operator: LogicalOperator.AND,
          left: { type: 'binary', operator: LogicalOperator.IMPLIES, left, right },
          right: { type: 'binary', operator: LogicalOperator.IMPLIES, left: right, right: left },
        };
      }

      return { type: 'binary', operator: f.operator, left, right };
    }

    case 'quantified':
      // Treat quantified sub-formulas as atoms for propositional CNF.
      return f;
  }
}

/**
 * Stage 2 – eliminate implications.
 * A → B  →  ¬A ∨ B
 * Must be called after eliminateBiconditionals (no IFF nodes remain).
 */
function eliminateImplications(f: Formula): Formula {
  switch (f.type) {
    case 'atomic':
      return f;

    case 'not':
      return { type: 'not', operand: eliminateImplications(f.operand) };

    case 'binary': {
      const left = eliminateImplications(f.left);
      const right = eliminateImplications(f.right);

      if (f.operator === LogicalOperator.IMPLIES) {
        // A → B  →  ¬A ∨ B
        return {
          type: 'binary',
          operator: LogicalOperator.OR,
          left: { type: 'not', operand: left },
          right,
        };
      }

      return { type: 'binary', operator: f.operator, left, right };
    }

    case 'quantified':
      return f;
  }
}

/**
 * Stage 3 – push negations inward (NNF).
 * Applies De Morgan's laws and eliminates double negations.
 * Must be called after eliminateImplications (no IMPLIES / IFF nodes remain).
 */
function pushNegations(f: Formula): Formula {
  switch (f.type) {
    case 'atomic':
      return f;

    case 'not': {
      const inner = f.operand;

      switch (inner.type) {
        case 'not':
          // ¬¬A  →  A
          return pushNegations(inner.operand);

        case 'binary': {
          if (inner.operator === LogicalOperator.AND) {
            // ¬(A ∧ B)  →  ¬A ∨ ¬B
            return pushNegations({
              type: 'binary',
              operator: LogicalOperator.OR,
              left: { type: 'not', operand: inner.left },
              right: { type: 'not', operand: inner.right },
            });
          }

          if (inner.operator === LogicalOperator.OR) {
            // ¬(A ∨ B)  →  ¬A ∧ ¬B
            return pushNegations({
              type: 'binary',
              operator: LogicalOperator.AND,
              left: { type: 'not', operand: inner.left },
              right: { type: 'not', operand: inner.right },
            });
          }

          // IMPLIES / IFF should have been eliminated already; fall through
          // and keep negation on the surface for safety.
          return { type: 'not', operand: pushNegations(inner) };
        }

        case 'atomic':
        case 'quantified':
          // ¬atom or ¬quantified — already a literal, nothing to push
          return { type: 'not', operand: inner };

        default:
          // inner.type is exhaustively handled above; this defensive default
          // keeps the negation on the surface for any future Formula variant
          // instead of falling through to the outer switch's next case.
          return { type: 'not', operand: inner };
      }
    }

    case 'binary': {
      const left = pushNegations(f.left);
      const right = pushNegations(f.right);
      return { type: 'binary', operator: f.operator, left, right };
    }

    case 'quantified':
      return f;
  }
}

/**
 * Stage 4 – distribute OR over AND.
 * Converts a formula already in NNF to CNF by applying:
 *   A ∨ (B ∧ C)  →  (A ∨ B) ∧ (A ∨ C)
 *   (A ∧ B) ∨ C  →  (A ∨ C) ∧ (B ∨ C)
 */
function distribute(f: Formula): Formula {
  switch (f.type) {
    case 'atomic':
    case 'not':
    case 'quantified':
      return f;

    case 'binary': {
      if (f.operator === LogicalOperator.AND) {
        // AND: recursively distribute children, AND is already a CNF connective
        return {
          type: 'binary',
          operator: LogicalOperator.AND,
          left: distribute(f.left),
          right: distribute(f.right),
        };
      }

      if (f.operator === LogicalOperator.OR) {
        const left = distribute(f.left);
        const right = distribute(f.right);

        // left is a conjunction — distribute OR into it
        if (left.type === 'binary' && left.operator === LogicalOperator.AND) {
          return distribute({
            type: 'binary',
            operator: LogicalOperator.AND,
            left: { type: 'binary', operator: LogicalOperator.OR, left: left.left, right },
            right: { type: 'binary', operator: LogicalOperator.OR, left: left.right, right },
          });
        }

        // right is a conjunction — distribute OR into it
        if (right.type === 'binary' && right.operator === LogicalOperator.AND) {
          return distribute({
            type: 'binary',
            operator: LogicalOperator.AND,
            left: { type: 'binary', operator: LogicalOperator.OR, left, right: right.left },
            right: { type: 'binary', operator: LogicalOperator.OR, left, right: right.right },
          });
        }

        // Neither side is a conjunction — already in clause form
        return { type: 'binary', operator: LogicalOperator.OR, left, right };
      }

      // IMPLIES / IFF should not be present after earlier stages; preserve
      return {
        type: 'binary',
        operator: f.operator,
        left: distribute(f.left),
        right: distribute(f.right),
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Resolution helpers
// ---------------------------------------------------------------------------

/**
 * Flatten a CNF formula (a conjunction of clauses) into an array of individual
 * clauses.  AND nodes at the top level are recursively split; anything that is
 * not an AND node is treated as a single clause.
 *
 * @example
 *   flattenCNF((A ∨ B) ∧ (¬A ∨ C))  →  [A ∨ B, ¬A ∨ C]
 *   flattenCNF(A)                    →  [A]
 */
function flattenCNF(f: Formula): Formula[] {
  if (f.type === 'binary' && f.operator === LogicalOperator.AND) {
    return [...flattenCNF(f.left), ...flattenCNF(f.right)];
  }
  return [f];
}

/**
 * Flatten a right-associative OR tree into an ordered list of literals.
 * E.g. (A ∨ (B ∨ C)) → [A, B, C]
 */
function clauseToLiterals(clause: Formula): Formula[] {
  if (clause.type === 'binary' && clause.operator === LogicalOperator.OR) {
    return [...clauseToLiterals(clause.left), ...clauseToLiterals(clause.right)];
  }
  return [clause];
}

/**
 * Rebuild a disjunction from a list of literals.
 * Returns the bottom literal for a unit clause, or atom('⊥') for an empty clause.
 */
function literalsToClause(literals: Formula[]): Formula {
  if (literals.length === 0) {
    return { type: 'atomic', symbol: '⊥', args: [] };
  }

  let result = literals[0]!;
  for (let i = 1; i < literals.length; i++) {
    result = { type: 'binary', operator: LogicalOperator.OR, left: result, right: literals[i]! };
  }
  return result;
}

/**
 * Return true iff the two literals are complementary (L and ¬L).
 */
function areComplementaryLiterals(a: Formula, b: Formula): boolean {
  if (a.type === 'not') {
    return formulasEqual(a.operand, b);
  }
  if (b.type === 'not') {
    return formulasEqual(a, b.operand);
  }
  return false;
}

/**
 * Deduplicate a list of literals using structural equality.
 */
function deduplicateLiterals(literals: Formula[]): Formula[] {
  const unique: Formula[] = [];
  for (const lit of literals) {
    if (!unique.some((u) => formulasEqual(u, lit))) {
      unique.push(lit);
    }
  }
  return unique;
}

/**
 * Resolution rule for CNF clauses.
 *
 * Given two clauses (disjunctions of literals), if one contains a literal L
 * and the other contains its complement ¬L, the resolvent is the disjunction
 * of all remaining literals (with duplicates removed).
 *
 * Returns null when no complementary pair exists (no resolution is possible).
 * Returns atom('⊥') when the resolvent is the empty clause (contradiction).
 *
 * @example
 *   tryResolve(A ∨ B, ¬A ∨ C)  →  B ∨ C
 *   tryResolve(A, ¬A)           →  ⊥  (empty clause)
 *   tryResolve(A ∨ B, C ∨ D)   →  null
 */
function tryResolve(c1: Formula, c2: Formula): Formula | null {
  const lits1 = clauseToLiterals(c1);
  const lits2 = clauseToLiterals(c2);

  for (let i = 0; i < lits1.length; i++) {
    for (let j = 0; j < lits2.length; j++) {
      const l1 = lits1[i]!;
      const l2 = lits2[j]!;

      if (areComplementaryLiterals(l1, l2)) {
        // Remove the resolved literals and combine the rests
        // Every copy of the resolved literal goes (factoring), so a repeated literal
        // cannot leave a complementary pair behind in the resolvent
        const remaining1 = lits1.filter((lit) => !formulasEqual(lit, l1));
        const remaining2 = lits2.filter((lit) => !formulasEqual(lit, l2));
        const combined = deduplicateLiterals([...remaining1, ...remaining2]);
        return literalsToClause(combined);
      }
    }
  }

  return null; // No complementary pair found
}

/**
 * Canonical key of a clause: its sorted, unique literal strings.
 */
function clauseKey(clause: Formula): string {
  return JSON.stringify(
    [...new Set(clauseToLiterals(clause).map((l) => formulaToString(l)))].sort(),
  );
}

/**
 * True when a clause holds a literal both plain and negated.
 */
function isTautologicalClause(clause: Formula): boolean {
  const literals = new Set(clauseToLiterals(clause).map((l) => formulaToString(l)));
  return clauseToLiterals(clause).some(
    (l) => l.type === 'not' && literals.has(formulaToString(l.operand)),
  );
}

/**
 * Check if clause is empty (contradiction)
 */
function isEmptyClause(formula: Formula): boolean {
  return formula.type === 'atomic' && formula.symbol === '⊥';
}

/**
 * Helper to check formula equality (re-exported for convenience)
 */
export function formulasEqual(f1: Formula, f2: Formula): boolean {
  if (f1.type !== f2.type) return false;

  switch (f1.type) {
    case 'atomic':
      return f2.type === 'atomic' && f1.symbol === f2.symbol && f1.args.length === f2.args.length;

    case 'not':
      return f2.type === 'not' && formulasEqual(f1.operand, f2.operand);

    case 'binary':
      return (
        f2.type === 'binary' &&
        f1.operator === f2.operator &&
        formulasEqual(f1.left, f2.left) &&
        formulasEqual(f1.right, f2.right)
      );

    case 'quantified':
      return (
        f2.type === 'quantified' &&
        f1.quantifier === f2.quantifier &&
        f1.variable === f2.variable &&
        formulasEqual(f1.scope, f2.scope)
      );
  }
}
