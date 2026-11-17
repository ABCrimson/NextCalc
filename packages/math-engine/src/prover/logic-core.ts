/**
 * Logic Core - Propositional and First-Order Logic Foundation
 *
 * Provides fundamental logical constructs for theorem proving:
 * - Propositional logic syntax and semantics
 * - First-order logic (FOL) with quantifiers
 * - Formula validation and normalization
 * - Truth table generation
 * - Tautology and contradiction detection
 */

/**
 * Logical operator types
 */
export const LogicalOperator = {
  /** Negation (¬, ~, NOT) */
  NOT: 'NOT',
  /** Conjunction (∧, &, AND) */
  AND: 'AND',
  /** Disjunction (∨, |, OR) */
  OR: 'OR',
  /** Implication (→, =>, IMPLIES) */
  IMPLIES: 'IMPLIES',
  /** Biconditional (↔, <=>, IFF) */
  IFF: 'IFF',
  /** Universal quantifier (∀, FORALL) */
  FORALL: 'FORALL',
  /** Existential quantifier (∃, EXISTS) */
  EXISTS: 'EXISTS',
} as const satisfies Record<string, string>;

export type LogicalOperator = (typeof LogicalOperator)[keyof typeof LogicalOperator];

/**
 * Formula node types in the Abstract Syntax Tree
 */
export type Formula = AtomicFormula | NotFormula | BinaryFormula | QuantifiedFormula;

/**
 * Atomic proposition or predicate
 */
export interface AtomicFormula {
  type: 'atomic';
  /** Predicate symbol (e.g., 'P', 'Q', 'Loves') */
  symbol: string;
  /** Arguments for predicates (empty for propositions) */
  args: Term[];
}

/**
 * Negation formula
 */
export interface NotFormula {
  type: 'not';
  operand: Formula;
}

/**
 * Binary logical operation
 */
export interface BinaryFormula {
  type: 'binary';
  operator:
    | typeof LogicalOperator.AND
    | typeof LogicalOperator.OR
    | typeof LogicalOperator.IMPLIES
    | typeof LogicalOperator.IFF;
  left: Formula;
  right: Formula;
}

/**
 * Quantified formula (∀x.P(x) or ∃x.P(x))
 */
export interface QuantifiedFormula {
  type: 'quantified';
  quantifier: typeof LogicalOperator.FORALL | typeof LogicalOperator.EXISTS;
  variable: string;
  scope: Formula;
}

/**
 * Terms in first-order logic
 */
export type Term = VariableTerm | ConstantTerm | FunctionTerm;

export interface VariableTerm {
  type: 'variable';
  name: string;
}

export interface ConstantTerm {
  type: 'constant';
  value: string | number;
}

export interface FunctionTerm {
  type: 'function';
  symbol: string;
  args: Term[];
}

/**
 * Variable assignment for truth evaluation
 */
export type Assignment = Map<string, boolean>;

/**
 * Creates an atomic formula (proposition)
 */
export function atom(symbol: string, ...args: Term[]): AtomicFormula {
  return { type: 'atomic', symbol, args };
}

/**
 * Creates a variable term
 */
export function variable(name: string): VariableTerm {
  return { type: 'variable', name };
}

/**
 * Creates a constant term
 */
export function constant(value: string | number): ConstantTerm {
  return { type: 'constant', value };
}

/**
 * Creates a function term
 */
export function func(symbol: string, ...args: Term[]): FunctionTerm {
  return { type: 'function', symbol, args };
}

/**
 * Creates a negation
 */
export function not(operand: Formula): NotFormula {
  return { type: 'not', operand };
}

/**
 * Creates a conjunction (AND)
 */
export function and(...formulas: Formula[]): Formula {
  if (formulas.length === 0) {
    throw new Error('AND requires at least one formula');
  }
  const first = formulas[0];
  if (!first) {
    throw new Error('AND requires at least one formula');
  }
  if (formulas.length === 1) {
    return first;
  }

  return formulas.reduce((acc, f) => ({
    type: 'binary',
    operator: LogicalOperator.AND,
    left: acc,
    right: f,
  }));
}

/**
 * Creates a disjunction (OR)
 */
export function or(...formulas: Formula[]): Formula {
  if (formulas.length === 0) {
    throw new Error('OR requires at least one formula');
  }
  const first = formulas[0];
  if (!first) {
    throw new Error('OR requires at least one formula');
  }
  if (formulas.length === 1) {
    return first;
  }

  return formulas.reduce((acc, f) => ({
    type: 'binary',
    operator: LogicalOperator.OR,
    left: acc,
    right: f,
  }));
}

/**
 * Creates an implication (A → B)
 */
export function implies(left: Formula, right: Formula): BinaryFormula {
  return { type: 'binary', operator: LogicalOperator.IMPLIES, left, right };
}

/**
 * Creates a biconditional (A ↔ B)
 */
export function iff(left: Formula, right: Formula): BinaryFormula {
  return { type: 'binary', operator: LogicalOperator.IFF, left, right };
}

/**
 * Creates a universal quantification (∀x.P(x))
 */
export function forall(variable: string, scope: Formula): QuantifiedFormula {
  return { type: 'quantified', quantifier: LogicalOperator.FORALL, variable, scope };
}

/**
 * Creates an existential quantification (∃x.P(x))
 */
export function exists(variable: string, scope: Formula): QuantifiedFormula {
  return { type: 'quantified', quantifier: LogicalOperator.EXISTS, variable, scope };
}

/**
 * Extract all atomic propositions from a formula.
 *
 * The built-in logical constants '⊤' (true) and '⊥' (false) are excluded
 * because they do not need an assignment entry — evaluate() handles them
 * directly and always returns the correct truth value.
 */
export function getAtoms(formula: Formula): Set<string> {
  const atoms = new Set<string>();

  function traverse(f: Formula): void {
    switch (f.type) {
      case 'atomic':
        if (f.symbol !== '⊤' && f.symbol !== '⊥') {
          atoms.add(f.symbol);
        }
        break;
      case 'not':
        traverse(f.operand);
        break;
      case 'binary':
        traverse(f.left);
        traverse(f.right);
        break;
      case 'quantified':
        traverse(f.scope);
        break;
    }
  }

  traverse(formula);
  return atoms;
}

/**
 * Extract all free variables from a formula
 */
export function getFreeVariables(formula: Formula, bound = new Set<string>()): Set<string> {
  const free = new Set<string>();

  function traverseTerm(term: Term): void {
    switch (term.type) {
      case 'variable':
        if (!bound.has(term.name)) {
          free.add(term.name);
        }
        break;
      case 'function':
        term.args.forEach(traverseTerm);
        break;
    }
  }

  function traverse(f: Formula, boundVars: Set<string>): void {
    switch (f.type) {
      case 'atomic':
        f.args.forEach(traverseTerm);
        break;
      case 'not':
        traverse(f.operand, boundVars);
        break;
      case 'binary':
        traverse(f.left, boundVars);
        traverse(f.right, boundVars);
        break;
      case 'quantified': {
        const newBound = new Set(boundVars);
        newBound.add(f.variable);
        traverse(f.scope, newBound);
        break;
      }
    }
  }

  traverse(formula, bound);
  return free;
}

/**
 * Evaluate a propositional formula under an assignment.
 *
 * The logical constants '⊤' (true) and '⊥' (false) are evaluated without
 * consulting the assignment map — they always return true and false
 * respectively, matching the semantics of the 'T'/'⊤' and 'F'/'⊥' tokens
 * emitted by the parser.
 */
export function evaluate(formula: Formula, assignment: Assignment): boolean {
  switch (formula.type) {
    case 'atomic': {
      if (formula.symbol === '⊤') return true;
      if (formula.symbol === '⊥') return false;
      const value = assignment.get(formula.symbol);
      if (value === undefined) {
        throw new Error(`Unassigned variable: ${formula.symbol}`);
      }
      return value;
    }

    case 'not':
      return !evaluate(formula.operand, assignment);

    case 'binary': {
      const left = evaluate(formula.left, assignment);
      const right = evaluate(formula.right, assignment);

      switch (formula.operator) {
        case LogicalOperator.AND:
          return left && right;
        case LogicalOperator.OR:
          return left || right;
        case LogicalOperator.IMPLIES:
          return !left || right;
        case LogicalOperator.IFF:
          return left === right;
        default: {
          const _exhaustive: never = formula.operator;
          throw new Error(`Unknown operator: ${_exhaustive}`);
        }
      }
    }

    case 'quantified':
      throw new Error('Cannot evaluate quantified formulas without a domain');
  }
}

/**
 * Truth table row
 */
export interface TruthTableRow {
  assignment: Assignment;
  result: boolean;
}

/** Largest number of atoms `generateTruthTable` accepts (2^20 rows) */
export const MAX_TRUTH_TABLE_ATOMS = 20;

/**
 * Generate truth table for a propositional formula
 *
 * @throws RangeError when the formula has more than `MAX_TRUTH_TABLE_ATOMS` atoms
 */
export function generateTruthTable(formula: Formula): TruthTableRow[] {
  const atoms = Array.from(getAtoms(formula)).sort();
  if (atoms.length > MAX_TRUTH_TABLE_ATOMS) {
    throw new RangeError(
      `Truth table over ${atoms.length} atoms exceeds the limit of ${MAX_TRUTH_TABLE_ATOMS}`,
    );
  }

  const rows: TruthTableRow[] = [];

  // Generate all possible assignments (2^n rows); n <= 20 keeps `i >> j` exact
  const numRows = 2 ** atoms.length;

  for (let i = 0; i < numRows; i++) {
    const assignment = new Map<string, boolean>();

    for (let j = 0; j < atoms.length; j++) {
      const bit = (i >> j) & 1;
      const atom = atoms[j];
      if (atom !== undefined) {
        assignment.set(atom, bit === 1);
      }
    }

    const result = evaluate(formula, assignment);
    rows.push({ assignment, result });
  }

  return rows;
}

/**
 * Three-valued (Kleene) evaluation under a partial assignment: `true`/`false` when every
 * extension of the assignment agrees, `undefined` when the value is still open.
 */
function evaluatePartial(formula: Formula, assignment: Assignment): boolean | undefined {
  switch (formula.type) {
    case 'atomic':
      if (formula.symbol === '⊤') return true;
      if (formula.symbol === '⊥') return false;
      return assignment.get(formula.symbol);

    case 'not': {
      const value = evaluatePartial(formula.operand, assignment);
      return value === undefined ? undefined : !value;
    }

    case 'binary': {
      const left = evaluatePartial(formula.left, assignment);
      const right = evaluatePartial(formula.right, assignment);
      switch (formula.operator) {
        case LogicalOperator.AND:
          if (left === false || right === false) return false;
          return left === true && right === true ? true : undefined;
        case LogicalOperator.OR:
          if (left === true || right === true) return true;
          return left === false && right === false ? false : undefined;
        case LogicalOperator.IMPLIES:
          if (left === false || right === true) return true;
          return left === true && right === false ? false : undefined;
        case LogicalOperator.IFF:
          return left === undefined || right === undefined ? undefined : left === right;
        default: {
          const _exhaustive: never = formula.operator;
          throw new Error(`Unknown operator: ${_exhaustive}`);
        }
      }
    }

    case 'quantified':
      throw new Error('Cannot evaluate quantified formulas without a domain');
  }
}

/**
 * Check if a formula is satisfiable (can be true)
 *
 * Backtracking search with Kleene pruning: a branch closes as soon as the partial assignment
 * fixes the formula, so no truth table is materialized and the atom count is not capped.
 */
export function isSatisfiable(formula: Formula): boolean {
  const atoms = Array.from(getAtoms(formula)).sort();
  const assignment: Assignment = new Map();

  function search(index: number): boolean {
    const value = evaluatePartial(formula, assignment);
    if (value !== undefined) return value;

    const name = atoms[index];
    if (name === undefined) return false;

    for (const choice of [true, false]) {
      assignment.set(name, choice);
      if (search(index + 1)) return true;
    }
    assignment.delete(name);
    return false;
  }

  return search(0);
}

/**
 * Check if a formula is a tautology (always true): its negation is unsatisfiable
 */
export function isTautology(formula: Formula): boolean {
  return !isSatisfiable(not(formula));
}

/**
 * Check if a formula is a contradiction (always false)
 */
export function isContradiction(formula: Formula): boolean {
  return !isSatisfiable(formula);
}

/**
 * Check logical equivalence of two formulas
 */
export function isEquivalent(f1: Formula, f2: Formula): boolean {
  return isTautology(iff(f1, f2));
}

/**
 * Check two formulas for structural equality: same shape, operators, quantifiers, bound
 * variables and predicate symbols, with predicate arguments compared term by term
 * (so `P(a)` and `P(b)` differ). This is syntactic identity, not logical equivalence
 * (see {@link isEquivalent}) and not equality up to renaming of bound variables.
 */
export function formulasEqual(f1: Formula, f2: Formula): boolean {
  switch (f1.type) {
    case 'atomic':
      return (
        f2.type === 'atomic' &&
        f1.symbol === f2.symbol &&
        f1.args.length === f2.args.length &&
        f1.args.every((arg, i) => {
          const arg2 = f2.args[i];
          return arg2 !== undefined && termsEqual(arg, arg2);
        })
      );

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

/**
 * Check two terms for structural equality: variables by name, constants by value,
 * function terms by symbol and arguments.
 */
function termsEqual(t1: Term, t2: Term): boolean {
  switch (t1.type) {
    case 'variable':
      return t2.type === 'variable' && t1.name === t2.name;

    case 'constant':
      return t2.type === 'constant' && t1.value === t2.value;

    case 'function':
      return (
        t2.type === 'function' &&
        t1.symbol === t2.symbol &&
        t1.args.length === t2.args.length &&
        t1.args.every((arg, i) => {
          const arg2 = t2.args[i];
          return arg2 !== undefined && termsEqual(arg, arg2);
        })
      );
  }
}

/** Notation used to print a formula: plain text (Unicode or ASCII) or LaTeX math. */
interface PrintStyle {
  not: string;
  and: string;
  or: string;
  implies: string;
  iff: string;
  quantifier: (kind: 'forall' | 'exists', variable: string) => string;
  name: (symbol: string) => string;
  constant: (value: string | number) => string;
}

const UNICODE_STYLE: PrintStyle = {
  not: '¬',
  and: '∧',
  or: '∨',
  implies: '→',
  iff: '↔',
  quantifier: (kind, v) => `${kind === 'forall' ? '∀' : '∃'}${v}. `,
  name: (symbol) => symbol,
  constant: String,
};

const ASCII_STYLE: PrintStyle = {
  not: '~',
  and: '&',
  or: '|',
  implies: '->',
  iff: '<->',
  quantifier: (kind, v) => `${kind === 'forall' ? 'FORALL' : 'EXISTS'}${v}. `,
  name: (symbol) => symbol,
  constant: String,
};

/** Escape a name for LaTeX math mode: multi-letter names are set upright with `\mathit`. */
function latexMathName(name: string): string {
  if (name === '⊤') return '\\top';
  if (name === '⊥') return '\\bot';
  const escaped = name.replace(/[\\{}#$%&_^~]/g, (c) => {
    switch (c) {
      case '\\':
        return '\\backslash ';
      case '^':
        return '\\hat{\\ }';
      case '~':
        return '\\sim ';
      default:
        return `\\${c}`;
    }
  });
  return [...name].length > 1 ? `\\mathit{${escaped}}` : escaped;
}

const LATEX_STYLE: PrintStyle = {
  not: '\\lnot ',
  and: '\\land',
  or: '\\lor',
  implies: '\\to',
  iff: '\\leftrightarrow',
  quantifier: (kind, v) => `\\${kind} ${latexMathName(v)}\\, `,
  name: latexMathName,
  constant: (value) => latexMathName(String(value)),
};

function printFormula(formula: Formula, style: PrintStyle): string {
  function termToString(term: Term): string {
    switch (term.type) {
      case 'variable':
        return style.name(term.name);
      case 'constant':
        return style.constant(term.value);
      case 'function':
        return `${style.name(term.symbol)}(${term.args.map(termToString).join(', ')})`;
    }
  }

  function inner(f: Formula, parentPrecedence = 0): string {
    switch (f.type) {
      case 'atomic':
        if (f.args.length === 0) {
          return style.name(f.symbol);
        }
        return `${style.name(f.symbol)}(${f.args.map(termToString).join(', ')})`;

      case 'not': {
        const precedence = 4;
        const result = `${style.not}${inner(f.operand, precedence)}`;
        return parentPrecedence > precedence ? `(${result})` : result;
      }

      case 'binary': {
        let precedence: number;
        let symbol: string;

        switch (f.operator) {
          case LogicalOperator.AND:
            precedence = 3;
            symbol = style.and;
            break;
          case LogicalOperator.OR:
            precedence = 2;
            symbol = style.or;
            break;
          case LogicalOperator.IMPLIES:
            precedence = 1;
            symbol = style.implies;
            break;
          case LogicalOperator.IFF:
            precedence = 0;
            symbol = style.iff;
            break;
          default: {
            const _exhaustive: never = f.operator;
            throw new Error(`Unknown operator: ${_exhaustive}`);
          }
        }

        // `→` is right-associative, so a nested `→` on the left needs parentheses; `∧`, `∨` and
        // `↔` parse left-associatively, so an equal-precedence right operand needs them, and `↔`
        // also parenthesizes a nested left `↔` because readers disagree on its grouping.
        const isImplies = f.operator === LogicalOperator.IMPLIES;
        const isIff = f.operator === LogicalOperator.IFF;
        const leftPrecedence = isImplies || isIff ? precedence + 1 : precedence;
        const rightPrecedence = isImplies ? precedence : precedence + 1;
        const result = `${inner(f.left, leftPrecedence)} ${symbol} ${inner(f.right, rightPrecedence)}`;
        return parentPrecedence > precedence ? `(${result})` : result;
      }

      case 'quantified': {
        const kind = f.quantifier === LogicalOperator.FORALL ? 'forall' : 'exists';
        // The scope extends as far right as possible, so any enclosing operator needs parentheses
        const result = `${style.quantifier(kind, f.variable)}${inner(f.scope, 0)}`;
        return parentPrecedence > 0 ? `(${result})` : result;
      }
    }
  }

  return inner(formula);
}

/**
 * Convert formula to string representation
 */
function formulaToString(formula: Formula, unicode = true): string {
  return printFormula(formula, unicode ? UNICODE_STYLE : ASCII_STYLE);
}

/**
 * Convert a formula to LaTeX math-mode source (without `$` delimiters): `\lnot`, `\land`, `\lor`,
 * `\to`, `\leftrightarrow`, `\forall`, `\exists`. Compiles under plain pdflatex (no Unicode).
 */
export function formulaToLatex(formula: Formula): string {
  return printFormula(formula, LATEX_STYLE);
}

const LATEX_TEXT_MATH: Readonly<Record<string, string>> = {
  '¬': '$\\lnot$',
  '∧': '$\\land$',
  '∨': '$\\lor$',
  '→': '$\\to$',
  '↔': '$\\leftrightarrow$',
  '∀': '$\\forall$',
  '∃': '$\\exists$',
  '⊤': '$\\top$',
  '⊥': '$\\bot$',
  '⊢': '$\\vdash$',
};

/**
 * Escape text for LaTeX text mode: `# $ % & _ { } ~ ^ \` are made literal and the logic symbols
 * `¬ ∧ ∨ → ↔ ∀ ∃ ⊤ ⊥ ⊢` become inline math.
 */
export function escapeLatexText(text: string): string {
  return text.replace(/[\\{}#$%&_^~¬∧∨→↔∀∃⊤⊥⊢]/g, (c) => {
    switch (c) {
      case '\\':
        return '\\textbackslash{}';
      case '^':
        return '\\textasciicircum{}';
      case '~':
        return '\\textasciitilde{}';
      default:
        return LATEX_TEXT_MATH[c] ?? `\\${c}`;
    }
  });
}

// Public alias preserves the historical `toString` export name without
// declaring a local binding that shadows the global `Object.prototype.toString`.
export { formulaToString as toString };

/**
 * Parse a formula string supporting propositional and first-order logic.
 *
 * Grammar (lowest to highest precedence):
 *   formula  ::= iff
 *   iff      ::= implies (('<->' | '↔') implies)*
 *   implies  ::= or [('->' | '→' | '=>') implies]      (right-associative)
 *   or       ::= and (('|' | '∨' | 'OR') and)*
 *   and      ::= not (('&' | '∧' | 'AND') not)*
 *   not      ::= ('~' | '¬' | 'NOT') not | quantified
 *   quantified ::= ('forall' | '∀' | 'exists' | '∃') IDENT '.' formula | primary
 *   primary  ::= '(' formula ')' | IDENT ['(' termList ')'] | 'T' | '⊤' | 'F' | '⊥'
 *   termList ::= term (',' term)*
 *   term     ::= IDENT ['(' termList ')']
 */
export function parse(input: string): Formula {
  const tokens = tokenize(input);
  let position = 0;

  function current(): string | undefined {
    return tokens[position];
  }

  function consume(expected?: string): string {
    const token = tokens[position++];
    if (expected !== undefined && token !== expected) {
      throw new Error(`Expected '${expected}', got '${String(token)}'`);
    }
    if (!token) {
      throw new Error('Unexpected end of input');
    }
    return token;
  }

  function parseExpression(): Formula {
    return parseIff();
  }

  function parseIff(): Formula {
    let left: Formula = parseImplies();

    while (current() === '<->' || current() === '↔') {
      consume();
      const right = parseImplies();
      left = iff(left, right);
    }

    return left;
  }

  /** Implication is right-associative: `P -> Q -> R` is `P -> (Q -> R)`. */
  function parseImplies(): Formula {
    const left: Formula = parseOr();

    if (current() === '->' || current() === '→' || current() === '=>') {
      consume();
      return implies(left, parseImplies());
    }

    return left;
  }

  function parseOr(): Formula {
    let left: Formula = parseAnd();

    while (current() === '|' || current() === '∨' || current() === 'OR') {
      consume();
      const right = parseAnd();
      left = { type: 'binary', operator: LogicalOperator.OR, left, right };
    }

    return left;
  }

  function parseAnd(): Formula {
    let left: Formula = parseNot();

    while (current() === '&' || current() === '∧' || current() === 'AND') {
      consume();
      const right = parseNot();
      left = { type: 'binary', operator: LogicalOperator.AND, left, right };
    }

    return left;
  }

  function parseNot(): Formula {
    if (current() === '~' || current() === '¬' || current() === 'NOT') {
      consume();
      return not(parseNot());
    }

    return parseQuantified();
  }

  /**
   * Parse a quantified formula: (forall|∀|exists|∃) variable '.' formula
   * Falls through to parsePrimary when no quantifier is present.
   */
  function parseQuantified(): Formula {
    const tok = current();

    if (tok === 'forall' || tok === '∀' || tok === 'exists' || tok === '∃') {
      consume(); // consume the quantifier keyword

      // The bound variable must be a single identifier (may be lower or upper case)
      const varTok = consume();
      if (!varTok.match(/^[a-zA-Z][a-zA-Z0-9_]*$/)) {
        throw new Error(`Expected variable name after quantifier, got '${varTok}'`);
      }

      // Require a '.' separator between the variable and the scope formula
      consume('.');

      const scope = parseExpression();
      const quantifier =
        tok === 'forall' || tok === '∀' ? LogicalOperator.FORALL : LogicalOperator.EXISTS;
      return { type: 'quantified', quantifier, variable: varTok, scope };
    }

    return parsePrimary();
  }

  /**
   * Parse a term used inside predicate argument lists.
   *   term ::= IDENT ['(' termList ')']
   */
  function parseTerm(): Term {
    const name = consume();
    if (!name.match(/^[a-zA-Z][a-zA-Z0-9_]*$/)) {
      throw new Error(`Expected term, got '${name}'`);
    }

    // Function term: symbol followed by '('
    if (current() === '(') {
      consume('(');
      const args: Term[] = [];
      if (current() !== ')') {
        args.push(parseTerm());
        while (current() === ',') {
          consume(',');
          args.push(parseTerm());
        }
      }
      consume(')');
      return { type: 'function', symbol: name, args };
    }

    // Variable term: lowercase or single character — treat as variable
    if (/^[a-z]/.test(name)) {
      return { type: 'variable', name };
    }

    // Constant term: uppercase identifier used as a ground constant
    return { type: 'constant', value: name };
  }

  function parsePrimary(): Formula {
    const tok = current();

    // Grouped sub-formula
    if (tok === '(') {
      consume('(');
      const expr = parseExpression();
      consume(')');
      return expr;
    }

    // Logical constant TRUE: 'T' or '⊤'
    if (tok === 'T' || tok === '⊤') {
      consume();
      // Represent as P & ~P being false makes no sense; use a tautological atom pair.
      // Canonical representation: atom('⊤') with no args.
      return atom('⊤');
    }

    // Logical constant FALSE: 'F' or '⊥'
    if (tok === 'F' || tok === '⊥') {
      consume();
      return atom('⊥');
    }

    // Identifier — may be a proposition or a predicate with arguments
    const symbol = consume();

    // Allow any identifier: uppercase for propositions/predicates, lowercase for bound vars
    if (!symbol.match(/^[a-zA-Z][a-zA-Z0-9_]*$/)) {
      throw new Error(`Invalid symbol: '${symbol}'`);
    }

    // Predicate with argument list: P(x, y, ...)
    if (current() === '(') {
      consume('(');
      const args: Term[] = [];
      if (current() !== ')') {
        args.push(parseTerm());
        while (current() === ',') {
          consume(',');
          args.push(parseTerm());
        }
      }
      consume(')');
      return atom(symbol, ...args);
    }

    // Plain proposition or variable reference (no args)
    return atom(symbol);
  }

  const result = parseExpression();
  if (position < tokens.length) {
    throw new Error(`Unexpected token '${tokens[position]}' at position ${position}`);
  }
  return result;
}

/**
 * Tokenize a logic formula string.
 *
 * Produces the following token types:
 *   - Multi-char operators : '<->', '->', '=>'
 *   - Keyword operators    : 'AND', 'OR', 'NOT', 'FORALL', 'EXISTS'
 *   - Quantifier keywords  : 'forall', 'exists'  (lower-case accepted)
 *   - Unicode operators    : '∧', '∨', '¬', '→', '↔', '∀', '∃', '⊤', '⊥'
 *   - Identifiers          : sequences of [A-Za-z][A-Za-z0-9_]*
 *   - Punctuation          : '(', ')', '.', ','
 *   - Single-char operators: '~', '|', '&'
 *
 * Whitespace is skipped.  Unknown characters are emitted as single-char tokens
 * so that the parser can produce a meaningful error message.
 */
function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let i = 0;

  while (i < input.length) {
    const char = input[i];

    // Skip whitespace
    if (char !== undefined && /\s/.test(char)) {
      i++;
      continue;
    }

    // ---- Multi-character ASCII operators (longest match first) ----

    if (input.slice(i, i + 3) === '<->') {
      tokens.push('<->');
      i += 3;
      continue;
    }

    if (input.slice(i, i + 2) === '->' || input.slice(i, i + 2) === '=>') {
      tokens.push(input.slice(i, i + 2));
      i += 2;
      continue;
    }

    // C-style logical operators: &&, ||
    if (input.slice(i, i + 2) === '&&') {
      tokens.push('AND');
      i += 2;
      continue;
    }

    if (input.slice(i, i + 2) === '||') {
      tokens.push('OR');
      i += 2;
      continue;
    }

    // C-style NOT: '!' (only when not followed by '=' to avoid confusion)
    if (char === '!' && input[i + 1] !== '=') {
      tokens.push('¬');
      i++;
      continue;
    }

    // ---- Identifiers and reserved keywords ----
    // Identifiers may contain underscores and digits after the first letter.
    if (char !== undefined && /[A-Za-z_]/.test(char)) {
      let identifier = '';
      let currentChar = input[i];
      while (i < input.length && currentChar !== undefined && /[A-Za-z0-9_]/.test(currentChar)) {
        identifier += currentChar;
        i++;
        currentChar = input[i];
      }

      // Normalize well-known keywords to their canonical forms so the parser
      // only needs to check a single spelling.
      switch (identifier) {
        case 'AND':
          tokens.push('AND');
          break;
        case 'OR':
          tokens.push('OR');
          break;
        case 'NOT':
          tokens.push('NOT');
          break;
        case 'FORALL':
          // Uppercase variant treated identically to the lower-case keyword
          tokens.push('forall');
          break;
        case 'EXISTS':
          tokens.push('exists');
          break;
        case 'forall':
        case 'exists':
          tokens.push(identifier);
          break;
        default:
          tokens.push(identifier);
      }
      continue;
    }

    // ---- Unicode single-codepoint tokens ----
    // Use codePointAt so surrogate pairs are handled correctly.
    const cp = input.codePointAt(i);
    const cpLen = cp !== undefined && cp > 0xffff ? 2 : 1;

    if (char === '∧') {
      tokens.push('∧');
      i += cpLen;
      continue;
    }
    if (char === '∨') {
      tokens.push('∨');
      i += cpLen;
      continue;
    }
    if (char === '¬') {
      tokens.push('¬');
      i += cpLen;
      continue;
    }
    if (char === '→') {
      tokens.push('→');
      i += cpLen;
      continue;
    }
    if (char === '↔') {
      tokens.push('↔');
      i += cpLen;
      continue;
    }
    if (char === '∀') {
      tokens.push('∀');
      i += cpLen;
      continue;
    }
    if (char === '∃') {
      tokens.push('∃');
      i += cpLen;
      continue;
    }
    if (char === '⊤') {
      tokens.push('⊤');
      i += cpLen;
      continue;
    }
    if (char === '⊥') {
      tokens.push('⊥');
      i += cpLen;
      continue;
    }

    // ---- Single-character punctuation and operators ----
    if (char !== undefined) {
      tokens.push(char);
    }
    i++;
  }

  return tokens;
}
