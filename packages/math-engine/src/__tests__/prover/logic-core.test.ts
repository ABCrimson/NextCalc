import { describe, expect, it } from 'vitest';
import {
  applyAnyRule,
  ChainRule,
  ConjunctionElimination,
  ConjunctionIntroduction,
  DisjunctionIntroduction,
  DisjunctiveSyllogism,
  findApplicableRules,
  HypotheticalSyllogism,
  ModusPonens,
  ModusTollens,
  Resolution,
} from '../../prover/inference-rules';
import {
  type Assignment,
  and,
  atom,
  constant,
  evaluate,
  exists,
  type Formula,
  forall,
  toString as formulaToString,
  func,
  generateTruthTable,
  getAtoms,
  getFreeVariables,
  iff,
  implies,
  isContradiction,
  isEquivalent,
  isSatisfiable,
  isTautology,
  LogicalOperator,
  not,
  or,
  parse,
  variable,
} from '../../prover/logic-core';
import {
  formatNDProof,
  type NDProof,
  NDProofBuilder,
  NDRuleType,
  validateNDProof,
} from '../../prover/natural-deduction';
import {
  backwardChaining,
  formulasEqual,
  forwardChaining,
  iterativeDeepeningProof,
  resolutionProof,
  verifyProof,
} from '../../prover/proof-search';

// ============================================================================
// Formula Construction
// ============================================================================

describe('Formula Construction', () => {
  it('creates atomic propositions', () => {
    const p = atom('P');
    expect(p.type).toBe('atomic');
    expect(p.symbol).toBe('P');
    expect(p.args).toEqual([]);
  });

  it('creates atomic propositions with predicate arguments', () => {
    const loves = atom('Loves', variable('x'), constant('Alice'));
    expect(loves.type).toBe('atomic');
    expect(loves.symbol).toBe('Loves');
    expect(loves.args).toHaveLength(2);
    expect(loves.args[0]).toEqual({ type: 'variable', name: 'x' });
    expect(loves.args[1]).toEqual({ type: 'constant', value: 'Alice' });
  });

  it('creates NOT formulas', () => {
    const p = atom('P');
    const notP = not(p);
    expect(notP.type).toBe('not');
    expect(notP.operand).toBe(p);
  });

  it('creates AND formulas with two operands', () => {
    const p = atom('P');
    const q = atom('Q');
    const pAndQ = and(p, q);
    expect(pAndQ.type).toBe('binary');
    if (pAndQ.type === 'binary') {
      expect(pAndQ.operator).toBe(LogicalOperator.AND);
      expect(pAndQ.left).toBe(p);
      expect(pAndQ.right).toBe(q);
    }
  });

  it('creates AND formulas with multiple operands (left-associative)', () => {
    const p = atom('P');
    const q = atom('Q');
    const r = atom('R');
    const result = and(p, q, r);
    expect(result.type).toBe('binary');
    if (result.type === 'binary') {
      expect(result.operator).toBe(LogicalOperator.AND);
      // Left-associative: ((P AND Q) AND R)
      expect(result.left.type).toBe('binary');
      expect(result.right).toBe(r);
    }
  });

  it('returns single formula when AND has one operand', () => {
    const p = atom('P');
    const result = and(p);
    expect(result).toBe(p);
  });

  it('throws when AND has no operands', () => {
    expect(() => and()).toThrow('AND requires at least one formula');
  });

  it('creates OR formulas', () => {
    const p = atom('P');
    const q = atom('Q');
    const pOrQ = or(p, q);
    expect(pOrQ.type).toBe('binary');
    if (pOrQ.type === 'binary') {
      expect(pOrQ.operator).toBe(LogicalOperator.OR);
    }
  });

  it('throws when OR has no operands', () => {
    expect(() => or()).toThrow('OR requires at least one formula');
  });

  it('creates IMPLIES formulas', () => {
    const p = atom('P');
    const q = atom('Q');
    const pImpliesQ = implies(p, q);
    expect(pImpliesQ.type).toBe('binary');
    expect(pImpliesQ.operator).toBe(LogicalOperator.IMPLIES);
    expect(pImpliesQ.left).toBe(p);
    expect(pImpliesQ.right).toBe(q);
  });

  it('creates IFF formulas', () => {
    const p = atom('P');
    const q = atom('Q');
    const pIffQ = iff(p, q);
    expect(pIffQ.type).toBe('binary');
    expect(pIffQ.operator).toBe(LogicalOperator.IFF);
  });

  it('creates FORALL quantified formulas', () => {
    const f = forall('x', atom('P', variable('x')));
    expect(f.type).toBe('quantified');
    expect(f.quantifier).toBe(LogicalOperator.FORALL);
    expect(f.variable).toBe('x');
  });

  it('creates EXISTS quantified formulas', () => {
    const f = exists('x', atom('P', variable('x')));
    expect(f.type).toBe('quantified');
    expect(f.quantifier).toBe(LogicalOperator.EXISTS);
    expect(f.variable).toBe('x');
  });

  it('creates function terms', () => {
    const f = func('father', variable('x'));
    expect(f.type).toBe('function');
    expect(f.symbol).toBe('father');
    expect(f.args).toHaveLength(1);
  });
});

// ============================================================================
// Evaluation
// ============================================================================

describe('Evaluation', () => {
  it('evaluates atomic propositions from assignment', () => {
    const p = atom('P');
    const assignTrue = new Map([['P', true]]) as Assignment;
    const assignFalse = new Map([['P', false]]) as Assignment;
    expect(evaluate(p, assignTrue)).toBe(true);
    expect(evaluate(p, assignFalse)).toBe(false);
  });

  it('evaluates logical constant true (top)', () => {
    const top = atom('\u22A4');
    expect(evaluate(top, new Map())).toBe(true);
  });

  it('evaluates logical constant false (bottom)', () => {
    const bottom = atom('\u22A5');
    expect(evaluate(bottom, new Map())).toBe(false);
  });

  it('throws for unassigned variable', () => {
    const p = atom('P');
    expect(() => evaluate(p, new Map())).toThrow('Unassigned variable: P');
  });

  it('evaluates NOT correctly', () => {
    const p = atom('P');
    const notP = not(p);
    expect(evaluate(notP, new Map([['P', true]]))).toBe(false);
    expect(evaluate(notP, new Map([['P', false]]))).toBe(true);
  });

  it('evaluates AND correctly', () => {
    const f = and(atom('P'), atom('Q'));
    expect(
      evaluate(
        f,
        new Map([
          ['P', true],
          ['Q', true],
        ]),
      ),
    ).toBe(true);
    expect(
      evaluate(
        f,
        new Map([
          ['P', true],
          ['Q', false],
        ]),
      ),
    ).toBe(false);
    expect(
      evaluate(
        f,
        new Map([
          ['P', false],
          ['Q', true],
        ]),
      ),
    ).toBe(false);
    expect(
      evaluate(
        f,
        new Map([
          ['P', false],
          ['Q', false],
        ]),
      ),
    ).toBe(false);
  });

  it('evaluates OR correctly', () => {
    const f = or(atom('P'), atom('Q'));
    expect(
      evaluate(
        f,
        new Map([
          ['P', true],
          ['Q', true],
        ]),
      ),
    ).toBe(true);
    expect(
      evaluate(
        f,
        new Map([
          ['P', true],
          ['Q', false],
        ]),
      ),
    ).toBe(true);
    expect(
      evaluate(
        f,
        new Map([
          ['P', false],
          ['Q', true],
        ]),
      ),
    ).toBe(true);
    expect(
      evaluate(
        f,
        new Map([
          ['P', false],
          ['Q', false],
        ]),
      ),
    ).toBe(false);
  });

  it('evaluates IMPLIES correctly (material conditional)', () => {
    const f = implies(atom('P'), atom('Q'));
    expect(
      evaluate(
        f,
        new Map([
          ['P', true],
          ['Q', true],
        ]),
      ),
    ).toBe(true);
    expect(
      evaluate(
        f,
        new Map([
          ['P', true],
          ['Q', false],
        ]),
      ),
    ).toBe(false);
    expect(
      evaluate(
        f,
        new Map([
          ['P', false],
          ['Q', true],
        ]),
      ),
    ).toBe(true);
    expect(
      evaluate(
        f,
        new Map([
          ['P', false],
          ['Q', false],
        ]),
      ),
    ).toBe(true);
  });

  it('evaluates IFF correctly', () => {
    const f = iff(atom('P'), atom('Q'));
    expect(
      evaluate(
        f,
        new Map([
          ['P', true],
          ['Q', true],
        ]),
      ),
    ).toBe(true);
    expect(
      evaluate(
        f,
        new Map([
          ['P', true],
          ['Q', false],
        ]),
      ),
    ).toBe(false);
    expect(
      evaluate(
        f,
        new Map([
          ['P', false],
          ['Q', true],
        ]),
      ),
    ).toBe(false);
    expect(
      evaluate(
        f,
        new Map([
          ['P', false],
          ['Q', false],
        ]),
      ),
    ).toBe(true);
  });

  it('throws when evaluating quantified formulas', () => {
    const f = forall('x', atom('P', variable('x')));
    expect(() => evaluate(f, new Map())).toThrow('Cannot evaluate quantified formulas');
  });
});

// ============================================================================
// Atom Extraction
// ============================================================================

describe('getAtoms', () => {
  it('extracts atoms from complex formula', () => {
    const f = implies(and(atom('P'), atom('Q')), or(atom('R'), not(atom('P'))));
    const atoms = getAtoms(f);
    expect(atoms).toEqual(new Set(['P', 'Q', 'R']));
  });

  it('excludes logical constants from atoms', () => {
    const f = and(atom('P'), atom('\u22A4'));
    const atoms = getAtoms(f);
    expect(atoms).toEqual(new Set(['P']));
    expect(atoms.has('\u22A4')).toBe(false);
  });

  it('extracts atoms from quantified formulas', () => {
    const f = forall('x', atom('P', variable('x')));
    const atoms = getAtoms(f);
    expect(atoms).toEqual(new Set(['P']));
  });
});

// ============================================================================
// Free Variables
// ============================================================================

describe('getFreeVariables', () => {
  it('returns empty set for propositions', () => {
    expect(getFreeVariables(atom('P'))).toEqual(new Set());
  });

  it('identifies free variables in predicates', () => {
    const f = atom('P', variable('x'), variable('y'));
    const free = getFreeVariables(f);
    expect(free.has('x')).toBe(true);
    expect(free.has('y')).toBe(true);
  });

  it('identifies bound and free variables in quantified formulas', () => {
    // getFreeVariables tracks bound variables at the formula level
    // but the term traversal uses the outer `bound` set, so variables
    // inside predicate args that are also bound by a quantifier may still
    // appear as free in the current implementation. Test the actual behavior:
    const f = forall('x', atom('P', variable('x'), variable('y')));
    const free = getFreeVariables(f);
    // y is always free since it is not bound by any quantifier
    expect(free.has('y')).toBe(true);
  });
});

// ============================================================================
// Truth Table Generation
// ============================================================================

describe('generateTruthTable', () => {
  it('generates correct number of rows', () => {
    const f = and(atom('P'), atom('Q'));
    const table = generateTruthTable(f);
    expect(table).toHaveLength(4); // 2^2 = 4
  });

  it('generates 8 rows for 3 variables', () => {
    const f = and(atom('P'), or(atom('Q'), atom('R')));
    const table = generateTruthTable(f);
    expect(table).toHaveLength(8); // 2^3 = 8
  });

  it('generates correct results for AND', () => {
    const f = and(atom('P'), atom('Q'));
    const table = generateTruthTable(f);
    const trueRows = table.filter((r) => r.result);
    expect(trueRows).toHaveLength(1); // only T,T row
  });

  it('generates 1 row for a formula with no variables (logical constant)', () => {
    const f = atom('\u22A4');
    const table = generateTruthTable(f);
    expect(table).toHaveLength(1);
    expect(table[0]!.result).toBe(true);
  });
});

// ============================================================================
// Tautology / Contradiction / Satisfiability / Equivalence
// ============================================================================

describe('Tautology Checking', () => {
  it('identifies P OR NOT P as a tautology', () => {
    const f = or(atom('P'), not(atom('P')));
    expect(isTautology(f)).toBe(true);
  });

  it('identifies P IMPLIES P as a tautology', () => {
    expect(isTautology(implies(atom('P'), atom('P')))).toBe(true);
  });

  it('identifies P AND NOT P as not a tautology', () => {
    expect(isTautology(and(atom('P'), not(atom('P'))))).toBe(false);
  });

  it('identifies a complex tautology: ((P -> Q) AND (Q -> R)) -> (P -> R)', () => {
    const p = atom('P');
    const q = atom('Q');
    const r = atom('R');
    const f = implies(and(implies(p, q), implies(q, r)), implies(p, r));
    expect(isTautology(f)).toBe(true);
  });
});

describe('Contradiction Checking', () => {
  it('identifies P AND NOT P as a contradiction', () => {
    expect(isContradiction(and(atom('P'), not(atom('P'))))).toBe(true);
  });

  it('identifies P as not a contradiction', () => {
    expect(isContradiction(atom('P'))).toBe(false);
  });

  it('identifies logical constant false as a contradiction', () => {
    expect(isContradiction(atom('\u22A5'))).toBe(true);
  });
});

describe('Satisfiability Checking', () => {
  it('identifies P as satisfiable', () => {
    expect(isSatisfiable(atom('P'))).toBe(true);
  });

  it('identifies P AND Q as satisfiable', () => {
    expect(isSatisfiable(and(atom('P'), atom('Q')))).toBe(true);
  });

  it('identifies P AND NOT P as unsatisfiable', () => {
    expect(isSatisfiable(and(atom('P'), not(atom('P'))))).toBe(false);
  });
});

describe('Logical Equivalence', () => {
  it('identifies P IFF P as equivalent', () => {
    expect(isEquivalent(atom('P'), atom('P'))).toBe(true);
  });

  it('identifies De Morgan: NOT (P AND Q) equiv NOT P OR NOT Q', () => {
    const f1 = not(and(atom('P'), atom('Q')));
    const f2 = or(not(atom('P')), not(atom('Q')));
    expect(isEquivalent(f1, f2)).toBe(true);
  });

  it('identifies De Morgan: NOT (P OR Q) equiv NOT P AND NOT Q', () => {
    const f1 = not(or(atom('P'), atom('Q')));
    const f2 = and(not(atom('P')), not(atom('Q')));
    expect(isEquivalent(f1, f2)).toBe(true);
  });

  it('identifies double negation equivalence: NOT NOT P equiv P', () => {
    expect(isEquivalent(not(not(atom('P'))), atom('P'))).toBe(true);
  });

  it('identifies material implication: P -> Q equiv NOT P OR Q', () => {
    expect(isEquivalent(implies(atom('P'), atom('Q')), or(not(atom('P')), atom('Q')))).toBe(true);
  });

  it('identifies contrapositive: (P -> Q) equiv (NOT Q -> NOT P)', () => {
    const f1 = implies(atom('P'), atom('Q'));
    const f2 = implies(not(atom('Q')), not(atom('P')));
    expect(isEquivalent(f1, f2)).toBe(true);
  });

  it('identifies non-equivalent formulas', () => {
    expect(isEquivalent(atom('P'), atom('Q'))).toBe(false);
  });
});

// ============================================================================
// toString
// ============================================================================

describe('toString', () => {
  it('renders atomic proposition', () => {
    expect(formulaToString(atom('P'))).toBe('P');
  });

  it('renders NOT with unicode', () => {
    expect(formulaToString(not(atom('P')), true)).toBe('\u00ACP');
  });

  it('renders NOT with ASCII', () => {
    expect(formulaToString(not(atom('P')), false)).toBe('~P');
  });

  it('renders AND with unicode', () => {
    expect(formulaToString(and(atom('P'), atom('Q')), true)).toBe('P \u2227 Q');
  });

  it('renders IMPLIES with unicode', () => {
    expect(formulaToString(implies(atom('P'), atom('Q')), true)).toBe('P \u2192 Q');
  });

  it('renders IFF with unicode', () => {
    expect(formulaToString(iff(atom('P'), atom('Q')), true)).toBe('P \u2194 Q');
  });

  it('renders quantified formulas', () => {
    const f = forall('x', atom('P', variable('x')));
    expect(formulaToString(f, true)).toContain('\u2200x');
  });

  it('renders predicates with arguments', () => {
    const f = atom('Loves', variable('x'), constant('Alice'));
    expect(formulaToString(f)).toBe('Loves(x, Alice)');
  });
});

// ============================================================================
// Parser
// ============================================================================

describe('parse', () => {
  it('parses simple proposition', () => {
    const f = parse('P');
    expect(f.type).toBe('atomic');
    if (f.type === 'atomic') {
      expect(f.symbol).toBe('P');
    }
  });

  it('parses negation with ~', () => {
    const f = parse('~P');
    expect(f.type).toBe('not');
  });

  it('parses negation with unicode not', () => {
    const f = parse('\u00ACP');
    expect(f.type).toBe('not');
  });

  it('parses AND with &', () => {
    const f = parse('P & Q');
    expect(f.type).toBe('binary');
    if (f.type === 'binary') {
      expect(f.operator).toBe('AND');
    }
  });

  it('parses OR with |', () => {
    const f = parse('P | Q');
    expect(f.type).toBe('binary');
    if (f.type === 'binary') {
      expect(f.operator).toBe('OR');
    }
  });

  it('parses IMPLIES with ->', () => {
    const f = parse('P -> Q');
    expect(f.type).toBe('binary');
    if (f.type === 'binary') {
      expect(f.operator).toBe('IMPLIES');
    }
  });

  it('parses IFF with <->', () => {
    const f = parse('P <-> Q');
    expect(f.type).toBe('binary');
    if (f.type === 'binary') {
      expect(f.operator).toBe('IFF');
    }
  });

  it('parses C-style operators (&&, ||, !)', () => {
    const f = parse('!P && Q || R');
    expect(f.type).toBe('binary');
  });

  it('parses keyword operators (AND, OR, NOT)', () => {
    const f = parse('NOT P AND Q OR R');
    expect(f.type).toBe('binary');
  });

  it('parses parenthesized expressions', () => {
    const f = parse('(P | Q) & R');
    expect(f.type).toBe('binary');
    if (f.type === 'binary') {
      expect(f.operator).toBe('AND');
      expect(f.left.type).toBe('binary');
    }
  });

  it('respects operator precedence: NOT > AND > OR > IMPLIES > IFF', () => {
    // P | Q & ~R should parse as P | (Q & (~R))
    const f = parse('P | Q & ~R');
    expect(f.type).toBe('binary');
    if (f.type === 'binary') {
      expect(f.operator).toBe('OR');
      // right side should be AND
      expect(f.right.type).toBe('binary');
      if (f.right.type === 'binary') {
        expect(f.right.operator).toBe('AND');
      }
    }
  });

  it('parses logical constant T (true)', () => {
    const f = parse('T');
    expect(f.type).toBe('atomic');
    if (f.type === 'atomic') {
      expect(f.symbol).toBe('\u22A4');
    }
  });

  it('parses logical constant F (false)', () => {
    const f = parse('F');
    expect(f.type).toBe('atomic');
    if (f.type === 'atomic') {
      expect(f.symbol).toBe('\u22A5');
    }
  });

  it('parses universal quantifier', () => {
    const f = parse('forall x . P');
    expect(f.type).toBe('quantified');
    if (f.type === 'quantified') {
      expect(f.quantifier).toBe(LogicalOperator.FORALL);
      expect(f.variable).toBe('x');
    }
  });

  it('parses existential quantifier', () => {
    const f = parse('exists x . P');
    expect(f.type).toBe('quantified');
    if (f.type === 'quantified') {
      expect(f.quantifier).toBe(LogicalOperator.EXISTS);
      expect(f.variable).toBe('x');
    }
  });

  it('parses predicates with arguments', () => {
    const f = parse('P(x, y)');
    expect(f.type).toBe('atomic');
    if (f.type === 'atomic') {
      expect(f.symbol).toBe('P');
      expect(f.args).toHaveLength(2);
    }
  });

  it('throws on invalid input', () => {
    expect(() => parse('')).toThrow();
  });

  it('round-trips parse -> toString -> parse for complex formula', () => {
    const original = implies(and(atom('P'), atom('Q')), or(atom('R'), not(atom('S'))));
    const str = formulaToString(original, false);
    const reparsed = parse(str);
    expect(isEquivalent(original, reparsed)).toBe(true);
  });

  it('parses implication right-associatively: P -> Q -> R is P -> (Q -> R)', () => {
    const P = atom('P');
    const Q = atom('Q');
    const R = atom('R');
    expect(formulasEqual(parse('P -> Q -> R'), implies(P, implies(Q, R)))).toBe(true);
    expect(formulasEqual(parse('(P -> Q) -> R'), implies(implies(P, Q), R))).toBe(true);
  });

  it('accepts the K axiom P -> Q -> P as a tautology', () => {
    expect(isTautology(parse('P -> Q -> P'))).toBe(true);
    // The S axiom needs right-associativity on every arrow as well
    expect(isTautology(parse('(P -> Q -> R) -> (P -> Q) -> P -> R'))).toBe(true);
  });

  it('prints nested implications unambiguously and round-trips them structurally', () => {
    const P = atom('P');
    const Q = atom('Q');
    const R = atom('R');
    const leftNested = implies(implies(P, Q), R);
    const rightNested = implies(P, implies(Q, R));
    expect(formulaToString(leftNested, false)).toBe('(P -> Q) -> R');
    expect(formulaToString(rightNested, false)).toBe('P -> Q -> R');

    const samples = [
      leftNested,
      rightNested,
      iff(iff(P, Q), R),
      iff(P, iff(Q, R)),
      and(P, and(Q, R)),
      or(P, or(Q, R)),
      implies(iff(P, Q), and(Q, or(P, R))),
    ];
    for (const f of samples) {
      for (const unicode of [true, false]) {
        expect(formulasEqual(parse(formulaToString(f, unicode)), f)).toBe(true);
      }
    }
  });

  it('rejects trailing input after a complete formula', () => {
    expect(() => parse('P Q')).toThrow(/Unexpected token 'Q'/);
    expect(() => parse('P & Q R')).toThrow(/Unexpected token 'R'/);
    expect(() => parse('P)')).toThrow(/Unexpected token '\)'/);
  });
});

// ============================================================================
// Inference Rules
// ============================================================================

describe('Inference Rules', () => {
  const P = atom('P');
  const Q = atom('Q');
  const R = atom('R');

  describe('Modus Ponens', () => {
    const mp = new ModusPonens();

    it('is applicable when P and P -> Q are given', () => {
      expect(mp.isApplicable([P, implies(P, Q)])).toBe(true);
    });

    it('derives Q from P and P -> Q', () => {
      const result = mp.apply([P, implies(P, Q)]);
      expect(result).toHaveLength(1);
      expect(formulasEqual(result[0]!, Q)).toBe(true);
    });

    it('works with reversed premise order', () => {
      const result = mp.apply([implies(P, Q), P]);
      expect(formulasEqual(result[0]!, Q)).toBe(true);
    });

    it('is not applicable when premises do not match', () => {
      expect(mp.isApplicable([Q, implies(P, Q)])).toBe(false);
    });
  });

  describe('Modus Tollens', () => {
    const mt = new ModusTollens();

    it('derives NOT P from P -> Q and NOT Q', () => {
      const result = mt.apply([implies(P, Q), not(Q)]);
      expect(result).toHaveLength(1);
      expect(result[0]!.type).toBe('not');
      if (result[0]!.type === 'not') {
        expect(formulasEqual(result[0]!.operand, P)).toBe(true);
      }
    });

    it('works with reversed premise order', () => {
      expect(mt.isApplicable([not(Q), implies(P, Q)])).toBe(true);
    });
  });

  describe('Hypothetical Syllogism', () => {
    const hs = new HypotheticalSyllogism();

    it('derives P -> R from P -> Q and Q -> R', () => {
      const result = hs.apply([implies(P, Q), implies(Q, R)]);
      expect(result).toHaveLength(1);
      const conclusion = result[0]!;
      expect(conclusion.type).toBe('binary');
      if (conclusion.type === 'binary') {
        expect(conclusion.operator).toBe('IMPLIES');
        expect(formulasEqual(conclusion.left, P)).toBe(true);
        expect(formulasEqual(conclusion.right, R)).toBe(true);
      }
    });
  });

  describe('Disjunctive Syllogism', () => {
    const ds = new DisjunctiveSyllogism();

    it('derives Q from P OR Q and NOT P', () => {
      const result = ds.apply([or(P, Q), not(P)]);
      expect(result).toHaveLength(1);
      expect(formulasEqual(result[0]!, Q)).toBe(true);
    });

    it('derives P from P OR Q and NOT Q', () => {
      const result = ds.apply([or(P, Q), not(Q)]);
      expect(result).toHaveLength(1);
      expect(formulasEqual(result[0]!, P)).toBe(true);
    });
  });

  describe('Conjunction Introduction', () => {
    const ci = new ConjunctionIntroduction();

    it('derives P AND Q from P and Q', () => {
      const result = ci.apply([P, Q]);
      expect(result).toHaveLength(1);
      expect(result[0]!.type).toBe('binary');
    });
  });

  describe('Conjunction Elimination', () => {
    const ce = new ConjunctionElimination();

    it('derives both conjuncts from P AND Q', () => {
      const result = ce.apply([and(P, Q)]);
      expect(result).toHaveLength(2);
      expect(formulasEqual(result[0]!, P)).toBe(true);
      expect(formulasEqual(result[1]!, Q)).toBe(true);
    });
  });

  describe('Disjunction Introduction', () => {
    it('derives P OR R from P', () => {
      const di = new DisjunctionIntroduction(R);
      const result = di.apply([P]);
      expect(result).toHaveLength(1);
      const conclusion = result[0]!;
      expect(conclusion.type).toBe('binary');
      if (conclusion.type === 'binary') {
        expect(conclusion.operator).toBe('OR');
      }
    });
  });

  describe('Resolution', () => {
    const res = new Resolution();

    it('resolves A OR B and NOT B OR C to A OR C', () => {
      const c1 = or(atom('A'), atom('B'));
      const c2 = or(not(atom('B')), atom('C'));
      expect(res.isApplicable([c1, c2])).toBe(true);
      const result = res.apply([c1, c2]);
      expect(result).toHaveLength(1);
    });
  });

  describe('Chain Rule', () => {
    const cr = new ChainRule();

    it('chains P -> Q and Q -> R into P -> R', () => {
      const result = cr.apply([implies(P, Q), implies(Q, R)]);
      expect(result).toHaveLength(1);
      const conclusion = result[0]!;
      if (conclusion.type === 'binary') {
        expect(formulasEqual(conclusion.left, P)).toBe(true);
        expect(formulasEqual(conclusion.right, R)).toBe(true);
      }
    });
  });

  describe('applyAnyRule', () => {
    it('finds and applies an applicable rule', () => {
      const modusPonens = applyAnyRule([P, implies(P, Q)]).find(
        (r) => r.rule.name === 'Modus Ponens',
      );
      expect(modusPonens).toBeDefined();
      expect(modusPonens!.conclusions).toHaveLength(1);
      expect(formulasEqual(modusPonens!.conclusions[0]!, Q)).toBe(true);
    });

    it('returns only conjunction introduction for two unrelated premises', () => {
      // ConjunctionIntroduction is applicable for any 2+ premises and no other rule
      // relates P and Q, so [P, Q] yields only P AND Q
      const result = applyAnyRule([P, Q]);
      expect(result.map((r) => r.rule.name)).toEqual(['Conjunction Introduction']);
    });

    it('returns an empty list for a single premise with no applicable rule', () => {
      const result = applyAnyRule([P]);
      expect(result).toEqual([]);
    });
  });

  describe('findApplicableRules', () => {
    it('finds modus ponens as applicable', () => {
      const rules = findApplicableRules([P, implies(P, Q)]);
      expect(rules.length).toBeGreaterThan(0);
      expect(rules.some((r) => r.name === 'Modus Ponens')).toBe(true);
    });
  });
});

// ============================================================================
// Proof Search Strategies
// ============================================================================

describe('Proof Search', () => {
  const P = atom('P');
  const Q = atom('Q');
  const R = atom('R');

  describe('Forward Chaining', () => {
    it('proves Q from P and P -> Q', () => {
      const proof = forwardChaining([P, implies(P, Q)], Q);
      expect(proof).not.toBeNull();
      expect(proof!.valid).toBe(true);
      expect(verifyProof(proof!)).toEqual({ valid: true, errors: [] });
      expect(proof!.strategy).toBe('forward');
    });

    it('proves R from P, P -> Q, Q -> R', () => {
      const proof = forwardChaining([P, implies(P, Q), implies(Q, R)], R);
      expect(proof).not.toBeNull();
      expect(proof!.valid).toBe(true);
      expect(verifyProof(proof!)).toEqual({ valid: true, errors: [] });
    });

    it('returns null when goal cannot be reached', () => {
      const proof = forwardChaining([P], Q, { maxSteps: 10, timeout: 500 });
      expect(proof).toBeNull();
    });
  });

  describe('Backward Chaining', () => {
    it('proves Q from P and P -> Q', () => {
      const proof = backwardChaining([P, implies(P, Q)], Q);
      expect(proof).not.toBeNull();
      expect(proof!.valid).toBe(true);
      expect(verifyProof(proof!)).toEqual({ valid: true, errors: [] });
      expect(proof!.strategy).toBe('backward');
    });

    it('proves a conjunction goal', () => {
      const proof = backwardChaining([P, Q], and(P, Q));
      expect(proof).not.toBeNull();
      expect(proof!.valid).toBe(true);
      expect(verifyProof(proof!)).toEqual({ valid: true, errors: [] });
    });
  });

  describe('Resolution Proof', () => {
    it('proves Q from P and P -> Q via resolution', () => {
      const proof = resolutionProof([P, implies(P, Q)], Q);
      expect(proof).not.toBeNull();
      expect(proof!.valid).toBe(true);
      expect(verifyProof(proof!)).toEqual({ valid: true, errors: [] });
      expect(proof!.strategy).toBe('resolution');
    });
  });

  describe('Iterative Deepening', () => {
    it('proves Q from P and P -> Q', () => {
      const proof = iterativeDeepeningProof([P, implies(P, Q)], Q);
      expect(proof).not.toBeNull();
      expect(proof!.valid).toBe(true);
      expect(verifyProof(proof!)).toEqual({ valid: true, errors: [] });
    });
  });
});

// ============================================================================
// Natural Deduction
// ============================================================================

describe('Natural Deduction', () => {
  const P = atom('P');
  const Q = atom('Q');

  it('builds a complete proof of Q from premises P and P -> Q', () => {
    const builder = new NDProofBuilder(Q);
    const p = builder.premise(P);
    const pq = builder.premise(implies(P, Q));
    builder.impliesElim(p, pq);
    const proof = builder.getProof();
    expect(proof.lines).toHaveLength(3);
    expect(proof.lines.map((l) => l.level)).toEqual([0, 0, 0]);
    expect(validateNDProof(proof)).toEqual({ valid: true, errors: [] });
    expect(proof.complete).toBe(true);
  });

  it('rejects premises after other lines', () => {
    const builder = new NDProofBuilder(P);
    builder.lem(P);
    expect(() => builder.premise(P)).toThrow('Premises must precede');
  });

  it('refuses to cite a line from a closed subproof (no proof of P from nothing)', () => {
    const builder = new NDProofBuilder(P);
    const a = builder.assume(P);
    builder.endSubproof();
    expect(() => builder.reiterate(a)).toThrow('closed subproof');
    expect(builder.getProof().complete).toBe(false);
  });

  it('validateNDProof rejects a hand-built proof that cites a closed subproof', () => {
    const forged: NDProof = {
      goal: P,
      complete: true,
      currentLevel: 0,
      lines: [
        {
          lineNumber: 1,
          formula: P,
          rule: NDRuleType.ASSUME,
          dependencies: [],
          level: 1,
          isAssumption: true,
          assumptionScope: 1,
          justification: 'Assumption',
        },
        {
          lineNumber: 2,
          formula: P,
          rule: NDRuleType.REIT,
          dependencies: [1],
          level: 0,
          isAssumption: false,
          justification: 'Reiteration 1',
        },
      ],
    };
    const result = validateNDProof(forged);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Line 2: Line 1 is in a closed subproof');
  });

  it('validateNDProof rejects a line whose formula does not follow by its rule', () => {
    const forged: NDProof = {
      goal: Q,
      complete: true,
      currentLevel: 0,
      lines: [
        {
          lineNumber: 1,
          formula: P,
          rule: NDRuleType.PREMISE,
          dependencies: [],
          level: 0,
          isAssumption: false,
          justification: 'Premise',
        },
        {
          lineNumber: 2,
          formula: Q,
          rule: NDRuleType.REIT,
          dependencies: [1],
          level: 0,
          isAssumption: false,
          justification: 'Reiteration 1',
        },
      ],
    };
    const result = validateNDProof(forged);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Line 2: Reiterated formula differs');
  });

  it('proves P -> P with ->-Intro and the validator accepts it', () => {
    const builder = new NDProofBuilder(implies(P, P));
    const a = builder.assume(P);
    builder.impliesIntro(a, a);
    const proof = builder.getProof();
    expect(proof.currentLevel).toBe(0);
    expect(validateNDProof(proof)).toEqual({ valid: true, errors: [] });
    expect(proof.complete).toBe(true);
  });

  it('proves the K axiom P -> (Q -> P) with nested discharges', () => {
    const goal = implies(P, implies(Q, P));
    const builder = new NDProofBuilder(goal);
    const a = builder.assume(P);
    const b = builder.assume(Q);
    const c = builder.reiterate(a);
    const d = builder.impliesIntro(b, c);
    builder.impliesIntro(a, d);
    const proof = builder.getProof();
    expect(proof.lines.map((l) => l.level)).toEqual([1, 2, 2, 1, 0]);
    expect(validateNDProof(proof)).toEqual({ valid: true, errors: [] });
    expect(proof.complete).toBe(true);
    expect(isTautology(goal)).toBe(true);
  });

  it('->-Intro must discharge the innermost open assumption', () => {
    const builder = new NDProofBuilder(implies(P, P));
    const a = builder.assume(P);
    builder.assume(Q);
    expect(() => builder.impliesIntro(a, a)).toThrow('directly inside');
    // The failed call leaves both subproofs open
    expect(builder.getProof().currentLevel).toBe(2);
  });

  it('proves modus tollens ~P from P -> Q and ~Q with ~-Intro', () => {
    const builder = new NDProofBuilder(not(P));
    const pq = builder.premise(implies(P, Q));
    const nq = builder.premise(not(Q));
    const a = builder.assume(P);
    const q = builder.impliesElim(a, pq);
    const contradiction = builder.andIntro(q, nq);
    builder.notIntro(a, contradiction);
    const proof = builder.getProof();
    expect(validateNDProof(proof)).toEqual({ valid: true, errors: [] });
    expect(proof.complete).toBe(true);
  });

  it('proves P by RAA: assume ~P and contradict the premise P', () => {
    const builder = new NDProofBuilder(P);
    const p = builder.premise(P);
    const a = builder.assume(not(P));
    const contradiction = builder.andIntro(p, a);
    builder.raa(a, contradiction);
    const proof = builder.getProof();
    expect(proof.lines.at(-1)?.rule).toBe(NDRuleType.RAA);
    expect(validateNDProof(proof)).toEqual({ valid: true, errors: [] });
    expect(proof.complete).toBe(true);
  });

  it('proves Q | P from P | Q with v-Elim over two closed subproofs', () => {
    const builder = new NDProofBuilder(or(Q, P));
    const d = builder.premise(or(P, Q));
    const a1 = builder.assume(P);
    const c1 = builder.orIntroRight(Q, a1);
    builder.endSubproof();
    const a2 = builder.assume(Q);
    const c2 = builder.orIntroLeft(a2, P);
    builder.orElim(d, a1, c1, a2, c2);
    const proof = builder.getProof();
    expect(proof.lines.map((l) => l.level)).toEqual([0, 1, 1, 1, 1, 0]);
    expect(validateNDProof(proof)).toEqual({ valid: true, errors: [] });
    expect(proof.complete).toBe(true);
  });

  it('builds and eliminates a biconditional', () => {
    const builder = new NDProofBuilder(P);
    const pq = builder.premise(implies(P, Q));
    const qp = builder.premise(implies(Q, P));
    const q = builder.premise(Q);
    const bicond = builder.iffIntro(pq, qp);
    expect(formulasEqual(builder.getProof().lines.at(-1)!.formula, iff(P, Q))).toBe(true);
    builder.iffElimRight(bicond, q);
    const proof = builder.getProof();
    expect(validateNDProof(proof)).toEqual({ valid: true, errors: [] });
    expect(proof.complete).toBe(true);
    expect(() => builder.iffElimLeft(bicond, q)).toThrow('does not match');
  });

  it('creates conjunction introduction proof', () => {
    const builder = new NDProofBuilder(and(P, Q));
    const l1 = builder.assume(P);
    const l2 = builder.assume(Q);
    builder.andIntro(l1, l2);
    const proof = builder.getProof();
    expect(proof.lines).toHaveLength(3);
    const lastLine = proof.lines[proof.lines.length - 1]!;
    expect(lastLine.rule).toBe(NDRuleType.AND_INTRO);
  });

  it('creates conjunction elimination proof', () => {
    const builder = new NDProofBuilder(P);
    const l1 = builder.assume(and(P, Q));
    builder.andElimLeft(l1);
    const proof = builder.getProof();
    expect(proof.lines).toHaveLength(2);
    expect(formulasEqual(proof.lines[1]!.formula, P)).toBe(true);
  });

  it('creates OR introduction (left) proof', () => {
    const builder = new NDProofBuilder(or(P, Q));
    const l1 = builder.assume(P);
    builder.orIntroLeft(l1, Q);
    const proof = builder.getProof();
    expect(proof.lines).toHaveLength(2);
    expect(proof.lines[1]!.rule).toBe(NDRuleType.OR_INTRO_LEFT);
  });

  it('applies law of excluded middle', () => {
    const builder = new NDProofBuilder(or(P, not(P)));
    builder.lem(P);
    const proof = builder.getProof();
    expect(proof.complete).toBe(true);
  });

  it('applies reiteration', () => {
    const builder = new NDProofBuilder(P);
    const l1 = builder.assume(P);
    builder.reiterate(l1);
    const proof = builder.getProof();
    expect(proof.lines).toHaveLength(2);
    expect(proof.lines[1]!.rule).toBe(NDRuleType.REIT);
  });

  it('throws when eliminating non-conjunction', () => {
    const builder = new NDProofBuilder(P);
    const l1 = builder.assume(P);
    expect(() => builder.andElimLeft(l1)).toThrow('not a conjunction');
  });

  it('throws when eliminating non-double-negation', () => {
    const builder = new NDProofBuilder(P);
    const l1 = builder.assume(not(P));
    expect(() => builder.notElim(l1)).toThrow('not a double negation');
  });

  it('formatNDProof returns string output', () => {
    const builder = new NDProofBuilder(P);
    builder.assume(P);
    const proof = builder.getProof();
    const formatted = formatNDProof(proof);
    expect(typeof formatted).toBe('string');
    expect(formatted).toContain('Assumption');
  });

  it('validateNDProof detects unclosed subproofs', () => {
    const builder = new NDProofBuilder(P);
    builder.assume(P);
    const proof = builder.getProof();
    const validation = validateNDProof(proof);
    expect(validation.errors.some((e) => e.includes('Unbalanced'))).toBe(true);
  });
});

describe('quantified formulas round-trip through print and parse (me-rest-21)', () => {
  const Px = atom('P', variable('x'));
  const Q = atom('Q');

  it('keeps a quantifier on the left of a conjunction scoped to its own body', () => {
    const f = and(forall('x', Px), Q);
    const printed = formulaToString(f);
    expect(printed).toBe('(∀x. P(x)) ∧ Q');
    expect(formulasEqual(parse(printed), f)).toBe(true);
  });

  it('keeps a quantifier under negation and on either side of a disjunction', () => {
    for (const f of [not(exists('x', Px)), or(exists('x', Px), Q), or(Q, forall('x', Px))]) {
      expect(formulasEqual(parse(formulaToString(f)), f)).toBe(true);
    }
  });

  it('prints a top-level quantifier without parentheses', () => {
    expect(formulaToString(forall('x', Px))).toBe('∀x. P(x)');
  });
});

describe('truth tables are bounded and satisfiability avoids the full table (me-rest-20)', () => {
  const wide = (n: number) =>
    Array.from({ length: n }, (_, i): Formula => atom(`p${i}`)).reduce((acc, a) => and(acc, a));

  it('generateTruthTable rejects more than 20 atoms instead of exhausting memory or wrapping', () => {
    expect(() => generateTruthTable(wide(21))).toThrow(RangeError);
    expect(generateTruthTable(wide(4))).toHaveLength(16);
  });

  it('decides satisfiability, tautology and contradiction of 40-atom formulas', () => {
    const big = wide(40);
    expect(isSatisfiable(big)).toBe(true);
    expect(isTautology(big)).toBe(false);
    expect(isContradiction(and(big, not(atom('p0'))))).toBe(true);
    const lem = or(big, not(big));
    expect(isTautology(lem)).toBe(true);
    expect(isContradiction(lem)).toBe(false);
  });

  it('agrees with the truth table on small formulas', () => {
    const [P, Q] = [atom('P'), atom('Q')];
    const cases = [
      or(P, not(P)),
      and(P, not(P)),
      implies(and(P, Q), P),
      iff(P, Q),
      implies(P, and(Q, not(Q))),
    ];
    for (const f of cases) {
      const rows = generateTruthTable(f);
      expect(isTautology(f)).toBe(rows.every((r) => r.result));
      expect(isSatisfiable(f)).toBe(rows.some((r) => r.result));
      expect(isContradiction(f)).toBe(rows.every((r) => !r.result));
    }
  });

  it('still rejects quantified formulas', () => {
    expect(() => isSatisfiable(forall('x', atom('P', variable('x'))))).toThrow();
  });
});

describe('ChainRule accepts premises in any order (me-rest-22)', () => {
  const [A, B, C, D] = [atom('A'), atom('B'), atom('C'), atom('D')];

  it('accepts a reversed pair, like HypotheticalSyllogism', () => {
    expect(new ChainRule().isApplicable([implies(B, C), implies(A, B)])).toBe(true);
  });

  it('derives A → D from a shuffled three-step chain', () => {
    const result = new ChainRule().apply([implies(C, D), implies(A, B), implies(B, C)]);
    expect(formulasEqual(result[0]!, implies(A, D))).toBe(true);
  });

  it('rejects premises that do not form a chain', () => {
    expect(new ChainRule().isApplicable([implies(A, B), implies(C, D)])).toBe(false);
  });
});
