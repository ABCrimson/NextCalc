/**
 * Step-by-Step Problem Solver
 *
 * Generates detailed solution steps with explanations for:
 * - Algebraic simplification
 * - Equation solving (linear, quadratic, cubic, trigonometric)
 * - Differentiation
 * - Integration
 * - Limit computation
 * - Expansion and factorization
 *
 * Each step includes:
 * - Mathematical transformation
 * - Rule applied
 * - Natural language explanation
 * - LaTeX formatting
 */

import type { ExpressionNode } from '../parser/ast';
import {
  assertNever,
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import {
  extractVariables,
  isRelationalExpression,
  parse,
  parseRelationSystem,
} from '../parser/parser';
import { extractPolynomial, extractRationalFunction, type Polynomial } from '../solver/polynomial';
import {
  type Complex,
  isPolynomialRoot,
  polynomialResidual,
  type Solution,
  type SolveResult,
  solve,
  solvePolynomial,
} from '../solver/solve';
import {
  curateTrace,
  formatTraceNumber,
  TraceCollector,
  type TraceParams,
  type TraceRuleId,
  type TraceStep,
} from '../trace/step-trace';
import { containsVariable, someNode } from './ast-walk';
import { differentiate } from './differentiate';
import { analyzeExpression } from './expression-tree';
import { astToString, integrate } from './integrate';
import { type LimitDirection, type LimitPoint, type LimitResult, limit } from './limits';
import { astToLatex } from './series';
import { astEquals, expand, factor, simplify } from './simplify';

/**
 * Solution step
 */
export interface SolutionStep {
  /** Step number */
  readonly stepNumber: number;
  /** Expression before transformation */
  readonly from: ExpressionNode;
  /** Expression after transformation */
  readonly to: ExpressionNode;
  /** Rule or operation applied */
  readonly operation: string;
  /** Brief description */
  readonly description: string;
  /** Detailed explanation */
  readonly explanation: string;
  /** Category of step */
  readonly category: StepCategory;
  /** LaTeX representation of the step */
  readonly latex?: string;
  /**
   * Stable rule identifier — makes the step i18n-addressable
   * (`solver.stepRules.<ruleId>.{title,detail}` on the web layer).
   */
  readonly ruleId?: TraceRuleId;
  /**
   * Plain-value interpolation params for the localized rule description.
   * Always plain strings/numbers (never LaTeX — braces break ICU).
   */
  readonly params?: TraceParams;
}

/**
 * Step category — drives the badge colour in the UI
 */
export const StepCategory = {
  Identification: 'Identification',
  Simplification: 'Simplification',
  Expansion: 'Expansion',
  Factorization: 'Factorization',
  Substitution: 'Substitution',
  Rearrangement: 'Rearrangement',
  Isolation: 'Isolation',
  Differentiation: 'Differentiation',
  Integration: 'Integration',
  Evaluation: 'Evaluation',
  Identity: 'Identity',
  Formula: 'Formula',
  Limit: 'Limit',
  FinalAnswer: 'FinalAnswer',
} as const;
export type StepCategory = (typeof StepCategory)[keyof typeof StepCategory];

/** Fields every {@link StepSolution} carries, whatever its problem type. */
interface StepSolutionBase {
  /** Original problem */
  readonly problem: string;
  /** All solution steps */
  readonly steps: ReadonlyArray<SolutionStep>;
  /** Total time (for performance tracking) */
  readonly timeMs?: number;
}

/**
 * Complete solution with steps, discriminated by `problemType`: an equation's answer is the
 * solver's {@link SolveResult}, a limit's is a {@link LimitResult}, and every other problem's is
 * the resulting expression.
 */
export type StepSolution = StepSolutionBase &
  (
    | { readonly problemType: typeof ProblemType.Equation; readonly answer: SolveResult }
    | { readonly problemType: typeof ProblemType.Limit; readonly answer: LimitResult }
    | {
        readonly problemType: Exclude<
          ProblemType,
          typeof ProblemType.Equation | typeof ProblemType.Limit
        >;
        readonly answer: ExpressionNode;
      }
  );

/**
 * Problem type classification
 */
export const ProblemType = {
  Simplification: 'Simplification',
  Equation: 'Equation',
  Derivative: 'Derivative',
  Integral: 'Integral',
  Limit: 'Limit',
  Expansion: 'Expansion',
  Factorization: 'Factorization',
} as const;
export type ProblemType = (typeof ProblemType)[keyof typeof ProblemType];

/** Options for {@link StepSolver.solve} and {@link solveWithSteps}. */
export interface StepSolveOptions {
  /**
   * The variable to solve, differentiate, integrate or factor with respect
   * to, or take a limit in. When omitted, the problem text names it where it
   * can: a derivative's `d/dV` prefix, an integral's trailing `dV`, a limit's
   * `lim V->a`. Failing that (and always for equations and factorizations)
   * the variable is inferred from the expression's free variables (preferring
   * `x`, then the alphabetically first).
   */
  readonly variable?: string;
  /**
   * Approach point and direction for a Limit problem. When omitted, the
   * problem text must carry them: `lim x->0 sin(x)/x`, `lim x->0+ 1/x`,
   * `lim x->inf 1/x`.
   */
  readonly limit?: LimitWithStepsConfig;
}

/** The variable used when none is stated and none can be inferred. */
const DEFAULT_VARIABLE = 'x';

/**
 * Pick the variable of an expression: `x` when it occurs, otherwise the
 * alphabetically first free variable, otherwise `x`.
 */
function inferVariable(source: string | ExpressionNode): string {
  let names: string[];
  try {
    names = [...extractVariables(source)].sort();
  } catch {
    return DEFAULT_VARIABLE;
  }
  if (names.includes(DEFAULT_VARIABLE)) return DEFAULT_VARIABLE;
  return names[0] ?? DEFAULT_VARIABLE;
}

/** Parse a limit approach point: a number, `inf`/`infinity`/`∞`, or their negatives. */
function parseApproachPoint(raw: string): LimitPoint | null {
  const text = raw.trim().toLowerCase();
  if (text === 'inf' || text === 'infinity' || text === '∞' || text === '+inf' || text === '+∞') {
    return 'infinity';
  }
  if (text === '-inf' || text === '-infinity' || text === '-∞') return '-infinity';
  if (text === 'pi' || text === 'π') return Math.PI;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/**
 * Split `lim x->a expr` (also `limit`, `→`, `lim_{x->a}`) into its parts.
 * A trailing `+` or `-` on a finite point selects a one-sided limit.
 */
function parseLimitProblem(
  problem: string,
): { variable: string; config: LimitWithStepsConfig; expression: string } | null {
  const match = /^\s*lim(?:it)?\s*_?\{?\s*([a-zA-Z])\s*(?:->|→)\s*([^\s}]+?)\s*\}?\s+(.+)$/.exec(
    problem,
  );
  if (!match) return null;
  const [, variable = DEFAULT_VARIABLE, rawPoint = '', expression = ''] = match;
  let pointText = rawPoint;
  let direction: LimitDirection = 'both';
  if (/\d[+-]$/.test(pointText)) {
    direction = pointText.endsWith('+') ? 'right' : 'left';
    pointText = pointText.slice(0, -1);
  }
  const point = parseApproachPoint(pointText);
  if (point === null) return null;
  return { variable, config: { point, direction }, expression: expression.trim() };
}

// ============================================================================
// EQUATION TYPE DETECTION
// ============================================================================

type EquationType =
  | 'linear'
  | 'quadratic'
  | 'cubic'
  | 'higher-polynomial'
  | 'rational'
  | 'trigonometric'
  | 'exponential'
  | 'logarithmic'
  | 'transcendental';

/**
 * True when the expression contains a division whose denominator involves
 * the variable — the marker of a rational equation.
 */
function hasVariableDenominator(expr: ExpressionNode, variable: string): boolean {
  if (isOperatorNode(expr) && expr.op === '/') {
    const denominator = expr.args[1];
    if (containsVariable(denominator, variable)) return true;
  }
  if (expr.args) {
    for (const arg of expr.args) {
      if (hasVariableDenominator(arg, variable)) return true;
    }
  }
  return false;
}

/**
 * Collect every distinct denominator sub-expression that contains the
 * variable (deduplicated by their string form).
 */
function collectVariableDenominators(expr: ExpressionNode, variable: string): ExpressionNode[] {
  const found = new Map<string, ExpressionNode>();

  const walk = (node: ExpressionNode): void => {
    if (isOperatorNode(node) && node.op === '/') {
      const denominator = node.args[1];
      if (containsVariable(denominator, variable)) {
        found.set(astToString(denominator), denominator);
      }
    }
    if (node.args) {
      for (const arg of node.args) walk(arg);
    }
  };

  walk(expr);
  return [...found.values()];
}

/** Trigonometric and hyperbolic functions that mark a trigonometric equation. */
const TRIG_FUNCTIONS: ReadonlySet<string> = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
]);
const EXPONENTIAL_FUNCTIONS: ReadonlySet<string> = new Set(['exp']);
const LOG_FUNCTIONS: ReadonlySet<string> = new Set(['log', 'ln', 'log10', 'log2']);
/** Functions whose presence keeps an equation with a variable denominator on the Newton path. */
const RATIONAL_BLOCKING_FUNCTIONS: ReadonlySet<string> = new Set([
  'sin',
  'cos',
  'tan',
  'exp',
  'log',
  'ln',
]);

type PrimaryTrigFunction = 'sin' | 'cos' | 'tan';

function isPrimaryTrigFunction(name: string): name is PrimaryTrigFunction {
  return name === 'sin' || name === 'cos' || name === 'tan';
}

/**
 * The first of sin, cos or tan called in the tree, walking operands left to right; `sin` when
 * none is called (the equation is trigonometric through another function such as atan).
 */
function primaryTrigFunction(expr: ExpressionNode): PrimaryTrigFunction {
  let found: PrimaryTrigFunction = 'sin';
  someNode(expr, (node) => {
    if (!isFunctionNode(node) || !isPrimaryTrigFunction(node.fn)) return false;
    found = node.fn;
    return true;
  });
  return found;
}

/** True when the tree calls a function whose name is in `names`. */
function callsFunctionIn(expr: ExpressionNode, names: ReadonlySet<string>): boolean {
  return someNode(expr, (node) => isFunctionNode(node) && names.has(node.fn));
}

/**
 * Structural test: true when `expr` is built from terms free of `variable`, the variable
 * itself, `+`, `-`, `*`, division by a term free of `variable` and powers whose exponent is a
 * constant non-negative integer: a polynomial in `variable`, of any degree and with any constant
 * terms (it names the family of a polynomial whose coefficients {@link extractPolynomial} does not
 * deliver, such as one of degree above its limit).
 */
function isPolynomialIn(expr: ExpressionNode, variable: string): boolean {
  if (!containsVariable(expr, variable)) return true;
  if (isSymbolNode(expr)) return true;
  if (isUnaryOperatorNode(expr)) return isPolynomialIn(expr.args[0], variable);
  if (!isOperatorNode(expr)) return false;
  const [left, right] = expr.args;
  switch (expr.op) {
    case '+':
    case '-':
    case '*':
      return isPolynomialIn(left, variable) && isPolynomialIn(right, variable);
    case '/':
      return isPolynomialIn(left, variable) && !containsVariable(right, variable);
    case '^': {
      if (containsVariable(right, variable) || !isPolynomialIn(left, variable)) return false;
      const exponent = evalAt(right, variable, 0);
      return exponent !== null && Number.isInteger(exponent) && exponent >= 0;
    }
    case '%':
      return false;
  }
}

/** Functions with a pole where another function vanishes: tan, sec at cos = 0; cot, csc at sin = 0. */
const HIDDEN_DENOMINATORS: ReadonlyMap<string, 'sin' | 'cos'> = new Map([
  ['tan', 'cos'],
  ['sec', 'cos'],
  ['cot', 'sin'],
  ['csc', 'sin'],
]);

/**
 * Every sub-expression in `variable` that must not vanish for `expr` to be defined: the
 * denominators of its divisions and the hidden denominators of tan, sec, cot and csc.
 * Floating-point evaluation next to such a pole stays finite, so a pole is found through
 * its denominator, not through the value of `expr`.
 */
function domainDenominators(expr: ExpressionNode, variable: string): ExpressionNode[] {
  const found = new Map<string, ExpressionNode>();
  for (const d of collectVariableDenominators(expr, variable)) found.set(astToString(d), d);
  const walk = (node: ExpressionNode): void => {
    if (isFunctionNode(node)) {
      const hidden = HIDDEN_DENOMINATORS.get(node.fn);
      const [arg] = node.args;
      if (hidden !== undefined && arg !== undefined && containsVariable(arg, variable)) {
        const d = createFunctionNode(hidden, [arg]);
        found.set(astToString(d), d);
      }
    }
    for (const child of node.args ?? []) walk(child);
  };
  walk(expr);
  return [...found.values()];
}

/**
 * True when `expr` has a power whose base contains `variable` and whose exponent is not a
 * constant non-negative integer (`x^(-1)`, `x^(1/2)`, `x^x`): such a power is undefined at some
 * real (a pole at a zero of the base, or a negative base), as a division by the variable is.
 */
function hasRestrictedVariablePower(expr: ExpressionNode, variable: string): boolean {
  return someNode(expr, (node) => {
    if (!isOperatorNode(node) || node.op !== '^') return false;
    const [base, exponentNode] = node.args;
    if (!containsVariable(base, variable)) return false;
    if (containsVariable(exponentNode, variable)) return true;
    const exponent = evalAt(exponentNode, variable, 0);
    return exponent === null || !Number.isInteger(exponent) || exponent < 0;
  });
}

/**
 * Tolerance of the candidate check. A candidate `r` of the equation `f = 0` (`f` = LHS − RHS as
 * written) is checked in one of two ways.
 *
 * When `f` is itself a polynomial ({@link extractPolynomial}), f(r) is evaluated exactly
 * ({@link polynomialResidual}) and `r` is kept when it passes the back-substitution bound of
 * {@link isPolynomialRoot}, |f(r)| ≤ 16·ε·Σ|a_i|·|r|^i (a tolerance scaled to the size of the
 * equation's terms at `r`), or, for a real `r` from the numerical search, its acceptance test
 * |f(r)| ≤ 1e-6 · max(1, |f′(r)|) with the exact f(r). Otherwise it is rejected: the decision
 * involves no rounding of f(r).
 *
 * Otherwise a real `r` is
 * - excluded when `f(r)` is undefined, or a domain denominator `d` lies within
 *   `poleTol · max(1, |r|)` of a zero, measured as {@link distanceToZero} (`r` is at, or
 *   rounds to, a point outside the domain). The distance is `|d(r)| / |d′(r)|`, so it does not
 *   change when `d` is scaled;
 * - undecided when the rounding noise of evaluating `f` at `r`, N = 16·ε·M(r) with M the
 *   magnitude of `f` ({@link magnitudeOf}), is too large to place `r` within the relative band
 *   `1e-6 · max(1, |r|)` of a root, that is N / |f′(r)| exceeds it;
 * - kept when `|f(r)| ≤ 1e-6 · max(1, |f′(r)|) + N`: the Newton correction `f/f′` that would move
 *   `r` onto a root is at most 1e-6, the acceptance test the numerical solver applies, up to the
 *   rounding noise of the evaluation; rejected otherwise.
 * `f′` is a central difference with step `1e-6 · max(1, |r|)`. Complex candidates of a
 * non-polynomial `f` are kept: the real-domain check does not apply to them.
 */
const CANDIDATE_CHECK_TOL = 1e-6;

/** Rounding-noise factor of the candidate check: N = 16·ε·M(r). */
const EVALUATION_NOISE = 16 * Number.EPSILON;

/** Pole tolerance for roots of a complete (closed-form) set, which are accurate to rounding. */
const CLOSED_FORM_POLE_TOL = 1e-9;

/**
 * Distance from `root` to the nearest zero of `d`, estimated by the Newton step
 * `|d(root)| / |d′(root)|` with `d′` a central difference of step
 * `CANDIDATE_CHECK_TOL · max(1, |root|)` (one-sided when only one side is defined). Returns 0
 * when `d(root)` is undefined or 0, and `Infinity` when no slope is available or it is 0.
 */
function distanceToZero(d: ExpressionNode, variable: string, root: number): number {
  const dValue = evalAt(d, variable, root);
  if (dValue === null || dValue === 0) return 0;
  const h = CANDIDATE_CHECK_TOL * Math.max(1, Math.abs(root));
  const above = evalAt(d, variable, root + h);
  const below = evalAt(d, variable, root - h);
  let slope: number;
  if (above !== null && below !== null) slope = Math.abs(above - below) / (2 * h);
  else if (above !== null) slope = Math.abs(above - dValue) / h;
  else if (below !== null) slope = Math.abs(dValue - below) / h;
  else return Number.POSITIVE_INFINITY;
  return slope === 0 ? Number.POSITIVE_INFINITY : Math.abs(dValue) / slope;
}

/** Verdict of {@link checkCandidate}. */
type CandidateVerdict = 'kept' | 'excluded' | 'rejected' | 'undecided';

/**
 * The magnitude expression of `expr`: the same tree on absolute values, with every subtraction
 * an addition, every constant and the variable taken in absolute value, a quotient as the
 * magnitude of its numerator over the absolute value of its denominator, and any other node (a
 * function call, `%`) as the absolute value of the node itself. Its value M(r) bounds the size of
 * the intermediate results when `expr` is evaluated at `r`, so ε·M(r) is the scale of the
 * rounding error of that evaluation.
 */
function magnitudeOf(expr: ExpressionNode, variable: string): ExpressionNode {
  const abs = (node: ExpressionNode) => createFunctionNode('abs', [node]);
  if (isConstantNode(expr) || isSymbolNode(expr) || isFunctionNode(expr)) return abs(expr);
  if (isUnaryOperatorNode(expr)) return magnitudeOf(expr.args[0], variable);
  if (!isOperatorNode(expr)) return abs(expr);
  const [left, right] = expr.args;
  switch (expr.op) {
    case '+':
    case '-':
      return createOperatorNode('+', 'add', [
        magnitudeOf(left, variable),
        magnitudeOf(right, variable),
      ] as const);
    case '*':
      return createOperatorNode('*', 'multiply', [
        magnitudeOf(left, variable),
        magnitudeOf(right, variable),
      ] as const);
    case '/':
      return createOperatorNode('/', 'divide', [magnitudeOf(left, variable), abs(right)] as const);
    case '^':
      return containsVariable(right, variable)
        ? abs(expr)
        : createOperatorNode('^', 'pow', [magnitudeOf(left, variable), right] as const);
    case '%':
      return abs(expr);
  }
}

/** The candidate check of {@link CANDIDATE_CHECK_TOL} for one candidate. */
function checkCandidate(
  original: ExpressionNode,
  originalPolynomial: Polynomial | null,
  denominators: readonly ExpressionNode[],
  variable: string,
  root: number | Complex,
  poleTol: number,
): CandidateVerdict {
  if (originalPolynomial !== null) {
    if (isPolynomialRoot(originalPolynomial, root)) return 'kept';
    if (typeof root !== 'number') return 'rejected';
    const slope = originalPolynomial.coefficients.reduceRight(
      (acc, a, i) => (i === 0 ? acc : acc * root + i * a),
      0,
    );
    return polynomialResidual(originalPolynomial, root) <=
      CANDIDATE_CHECK_TOL * Math.max(1, Math.abs(slope))
      ? 'kept'
      : 'rejected';
  }
  if (typeof root !== 'number') return 'kept';
  const scale = Math.max(1, Math.abs(root));
  const value = evalAt(original, variable, root);
  const outsideDomain = denominators.some(
    (d) => distanceToZero(d, variable, root) <= poleTol * scale,
  );
  if (value === null || outsideDomain) return 'excluded';
  const h = CANDIDATE_CHECK_TOL * scale;
  const above = evalAt(original, variable, root + h);
  const below = evalAt(original, variable, root - h);
  const slope = above !== null && below !== null ? Math.abs(above - below) / (2 * h) : 0;
  const noise = EVALUATION_NOISE * (evalAt(magnitudeOf(original, variable), variable, root) ?? 0);
  if (noise > CANDIDATE_CHECK_TOL * scale * slope) return 'undecided';
  return Math.abs(value) <= CANDIDATE_CHECK_TOL * Math.max(1, slope) + noise ? 'kept' : 'rejected';
}

/**
 * Equation family of a residual, with its polynomial when a closed-form path applies: the
 * polynomial of degree ≤ 1, 2 or 3 extracted from the tree for `linear`, `quadratic` and `cubic`.
 */
type EquationClass =
  | { readonly type: 'linear' | 'quadratic' | 'cubic'; readonly polynomial: Polynomial }
  | {
      readonly type: Exclude<EquationType, 'linear' | 'quadratic' | 'cubic'>;
      readonly polynomial: null;
    };

/** The closed-form class of a polynomial of degree ≤ 3 (degree ≤ 1 is linear); null above. */
function polynomialClass(polynomial: Polynomial): EquationClass | null {
  const degree = polynomial.coefficients.length - 1;
  if (degree <= 1) return { type: 'linear', polynomial };
  if (degree === 2) return { type: 'quadratic', polynomial };
  if (degree === 3) return { type: 'cubic', polynomial };
  return null;
}

/** The expression `Σ coefficients[i]·variable^i`, highest power first; 0 for no coefficients. */
function polynomialNode(coefficients: readonly number[], variable: string): ExpressionNode {
  const x = createSymbolNode(variable);
  const terms = coefficients.flatMap((c, i): ExpressionNode[] => {
    if (c === 0) return [];
    if (i === 0) return [createConstantNode(c)];
    const power = i === 1 ? x : createOperatorNode('^', 'pow', [x, createConstantNode(i)] as const);
    return [
      c === 1
        ? power
        : createOperatorNode('*', 'multiply', [createConstantNode(c), power] as const),
    ];
  });
  const [first, ...rest] = terms.toReversed();
  if (first === undefined) return createConstantNode(0);
  return rest.reduce<ExpressionNode>(
    (sum, term) => createOperatorNode('+', 'add', [sum, term] as const),
    first,
  );
}

/**
 * Detect the family of a residual expression (the LHS after moving everything to the left,
 * LHS − RHS). Degree and coefficients come from the structure of the tree
 * ({@link extractPolynomial}): a polynomial of degree ≤ 3 takes its closed-form path, a
 * polynomial whose coefficients are not extracted (degree above the limit, a constant the
 * evaluator does not fold) is `higher-polynomial`, and anything else (abs, floor, sqrt, x^0.5,
 * x^-1) is solved numerically.
 *
 * @param checkRational - when false, skip the rational-equation check (used when reclassifying
 *   the already-multiplied LCD product, which may still contain division nodes symbolically); a
 *   tree that is then not a polynomial is classified `rational` and solved numerically.
 */
function detectEquationType(
  expr: ExpressionNode,
  variable: string,
  checkRational = true,
): EquationClass {
  // A variable in a denominator marks a rational equation. Denominators containing
  // transcendental functions stay on the Newton path by design.
  if (
    checkRational &&
    hasVariableDenominator(expr, variable) &&
    !callsFunctionIn(expr, RATIONAL_BLOCKING_FUNCTIONS)
  ) {
    return { type: 'rational', polynomial: null };
  }

  // Check for transcendental functions
  if (callsFunctionIn(expr, TRIG_FUNCTIONS)) return { type: 'trigonometric', polynomial: null };
  if (callsFunctionIn(expr, EXPONENTIAL_FUNCTIONS)) {
    return { type: 'exponential', polynomial: null };
  }
  if (callsFunctionIn(expr, LOG_FUNCTIONS)) return { type: 'logarithmic', polynomial: null };
  if (
    someNode(
      expr,
      (n) => isOperatorNode(n) && n.op === '^' && containsVariable(n.args[1], variable),
    )
  ) {
    return { type: 'exponential', polynomial: null };
  }

  const polynomial = extractPolynomial(expr, variable);
  const closedForm = polynomial === null ? null : polynomialClass(polynomial);
  if (closedForm !== null) return closedForm;
  if (isPolynomialIn(expr, variable)) return { type: 'higher-polynomial', polynomial: null };
  return { type: checkRational ? 'transcendental' : 'rational', polynomial: null };
}

function evalAt(expr: ExpressionNode, variable: string, x: number): number | null {
  try {
    const result = evaluate(expr, { variables: { [variable]: x } });
    if (!result.success) return null;
    const v = Number(result.value);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** Equation type → classification rule id (i18n-addressable). */
const CLASSIFY_RULE_IDS: Record<EquationType, TraceRuleId> = {
  linear: 'equation.classify.linear',
  quadratic: 'equation.classify.quadratic',
  cubic: 'equation.classify.cubic',
  'higher-polynomial': 'equation.classify.higherPolynomial',
  rational: 'equation.classify.rational',
  trigonometric: 'equation.classify.trigonometric',
  exponential: 'equation.classify.exponential',
  logarithmic: 'equation.classify.logarithmic',
  transcendental: 'equation.classify.transcendental',
};

/** Format a solution value as a plain (ICU-safe) param string. */
function solutionValueToParam(value: number | Complex): string {
  return typeof value === 'number' ? formatTraceNumber(value) : value.toString();
}

// ============================================================================
// LATEX HELPERS
// ============================================================================

/** Convert a numeric root value to a LaTeX string (compact) */
function rootToLatex(value: number | { real: number; imag: number }, variable: string): string {
  return `${variable} = ${rootValueToString(value)}`;
}

/**
 * Format a root value compactly (`2`, `0.5`, `-0.5 + 0.866i`, `-i`). The
 * result is valid both as LaTeX and as plain text.
 */
function rootValueToString(value: number | { real: number; imag: number }): string {
  if (typeof value === 'number') {
    // Trim trailing zeros
    return Number.isInteger(value) ? String(value) : value.toFixed(6).replace(/\.?0+$/, '');
  }
  const { real, imag } = value;
  const rStr = Number.isInteger(real) ? String(real) : real.toFixed(4).replace(/\.?0+$/, '');
  const iStr = Number.isInteger(Math.abs(imag))
    ? String(Math.abs(imag))
    : Math.abs(imag)
        .toFixed(4)
        .replace(/\.?0+$/, '');
  if (imag === 0) return rStr;
  if (real === 0) {
    return imag === 1 ? 'i' : imag === -1 ? '-i' : `${imag > 0 ? '' : '-'}${iStr}i`;
  }
  return `${rStr} ${imag > 0 ? '+' : '-'} ${iStr}i`;
}

/** Format the roots of a `set` result as a joined LaTeX string */
function solutionsToLatex(roots: ReadonlyArray<Solution>, variable: string): string {
  if (roots.length === 0) return '\\text{No real solutions}';
  return roots.map((s) => rootToLatex(s.value, variable)).join(' \\;,\\quad ');
}

/**
 * The two sides of an equation, parsed once through the shared relation parser (`=` and `==`
 * are both equality). Text without a relation is taken as `expr = 0`, as {@link solve} does.
 * Inequalities and chained relations (`a = b = c`) are not single equations and throw a
 * `RangeError` worded as {@link solve}'s.
 */
function parseEquationSides(problem: string): readonly [ExpressionNode, ExpressionNode] {
  if (!isRelationalExpression(problem)) return [parse(problem), createConstantNode(0)];
  const [relation, ...rest] = parseRelationSystem(problem);
  if (relation === undefined || rest.length > 0) {
    throw new RangeError(`solve() handles a single equation, not a chain: ${problem}`);
  }
  if (relation.op !== '=') {
    throw new RangeError(`solve() handles equations only, not the relation '${relation.op}'`);
  }
  return relation.args;
}

// ============================================================================
// MAIN SOLVER CLASS
// ============================================================================

/**
 * Step-by-step solver
 */
export class StepSolver {
  private stepCounter = 0;

  /**
   * Solve a problem with step-by-step explanation
   */
  solve(problem: string, problemType?: ProblemType, options: StepSolveOptions = {}): StepSolution {
    const startTime = performance.now();
    this.stepCounter = 0;

    const detectedType = problemType ?? this.detectProblemType(problem);

    let solution: StepSolution;

    switch (detectedType) {
      case ProblemType.Simplification:
        solution = this.solveSimplification(problem);
        break;
      case ProblemType.Equation:
        solution = this.solveEquation(problem, options.variable);
        break;
      case ProblemType.Derivative:
        solution = this.solveDerivative(problem, options.variable);
        break;
      case ProblemType.Integral:
        solution = this.solveIntegral(problem, options.variable);
        break;
      case ProblemType.Limit:
        // limitWithSteps measures its own time and numbers its own steps
        return this.solveLimit(problem, options);
      case ProblemType.Expansion:
        solution = this.solveExpansion(problem);
        break;
      case ProblemType.Factorization:
        solution = this.solveFactorization(problem, options.variable);
        break;
      default: {
        const unhandled: never = detectedType;
        throw new Error(`Unsupported problem type: ${String(unhandled)}`);
      }
    }

    const endTime = performance.now();
    return { ...solution, timeMs: endTime - startTime };
  }

  // --------------------------------------------------------------------------
  // PROBLEM TYPE DETECTION
  // --------------------------------------------------------------------------

  private detectProblemType(problem: string): ProblemType {
    // A limit's `x->a` arrow carries a '>', so limits are recognized before relations.
    if (/^\s*lim/.test(problem)) {
      return ProblemType.Limit;
    }
    if (problem.includes('d/d') || problem.includes('derivative')) {
      return ProblemType.Derivative;
    }
    // Any relation (`=`, `==`, `<`, `<=`, …) is routed to the equation solver, which accepts
    // a single equation and rejects the rest with a RangeError.
    if (isRelationalExpression(problem)) {
      return ProblemType.Equation;
    }
    if (problem.includes('integrate') || problem.includes('∫')) {
      return ProblemType.Integral;
    }
    if (problem.includes('expand')) {
      return ProblemType.Expansion;
    }
    if (problem.includes('factor')) {
      return ProblemType.Factorization;
    }
    return ProblemType.Simplification;
  }

  // --------------------------------------------------------------------------
  // SIMPLIFICATION
  // --------------------------------------------------------------------------

  private solveSimplification(problem: string): StepSolution {
    const steps: SolutionStep[] = [];
    const expr = parse(problem);

    steps.push(
      this.createStep(
        expr,
        expr,
        'Start',
        'Original expression',
        'We begin with the given expression.',
        StepCategory.Simplification,
        astToLatex(expr),
      ),
    );

    const analysis = analyzeExpression(expr);
    steps.push(
      this.createStep(
        expr,
        expr,
        'Analyze',
        `Expression type: ${analysis.type}`,
        `This is a ${analysis.type.toLowerCase()} expression with ${analysis.variables.length} variable(s).`,
        StepCategory.Identification,
        astToLatex(expr),
      ),
    );

    const simplified = this.simplifyWithSteps(expr, steps);

    steps.push(
      this.createStep(
        simplified,
        simplified,
        'Final Answer',
        'Simplified form',
        'This is the most simplified form of the expression.',
        StepCategory.FinalAnswer,
        astToLatex(simplified),
      ),
    );

    return { problem, problemType: ProblemType.Simplification, steps, answer: simplified };
  }

  // --------------------------------------------------------------------------
  // EQUATION SOLVING  (the main enhancement)
  // --------------------------------------------------------------------------

  private solveEquation(problem: string, requestedVariable?: string): StepSolution {
    const steps: SolutionStep[] = [];

    const [lhs, rhs] = parseEquationSides(problem);
    const variable =
      requestedVariable ?? inferVariable(createOperatorNode('-', 'subtract', [lhs, rhs] as const));

    // Step 1: Present the equation
    steps.push(
      this.createStep(
        lhs,
        lhs,
        'Start',
        'Original equation',
        `We need to find all values of ${variable} that satisfy the equation.`,
        StepCategory.Identification,
        `${astToLatex(lhs)} = ${astToLatex(rhs)}`,
        { ruleId: 'equation.start' },
      ),
    );

    // Step 2: Move everything to the left side → LHS − RHS = 0
    const residual = createOperatorNode('-', 'subtract', [lhs, rhs] as const);
    const simplified = simplify(residual);

    const rhsIsZero = isConstantNode(rhs) && (rhs.value === 0 || rhs.value === 0n);
    if (!rhsIsZero) {
      steps.push(
        this.createStep(
          lhs,
          simplified,
          'Rearrange',
          'Move all terms to the left side',
          `Subtract ${astToLatex(rhs)} from both sides so the right side equals zero. ` +
            `This gives: ${astToLatex(simplified)} = 0.`,
          StepCategory.Rearrangement,
          `${astToLatex(simplified)} = 0`,
          { ruleId: 'equation.moveTermsLeft', params: { rhs: astToString(rhs) } },
        ),
      );
    }

    // Step 3: Detect equation type and produce type-specific steps
    // The equation as written is read first: its constants are exact there, while simplify may
    // fold a large integer power such as 3^40 into a double. An equation that is a rational
    // function as written, with a variable denominator, is rational whatever simplify cancels.
    const residualPolynomial = extractPolynomial(residual, variable);
    const residualRational =
      residualPolynomial === null ? extractRationalFunction(residual, variable) : null;
    const equationClass: EquationClass =
      (residualPolynomial === null ? null : polynomialClass(residualPolynomial)) ??
      (residualRational !== null && residualRational.denominator.coefficients.length >= 2
        ? { type: 'rational', polynomial: null }
        : detectEquationType(simplified, variable));
    const eqType = equationClass.type;

    steps.push(
      this.createStep(
        simplified,
        simplified,
        'Classify',
        this.equationTypeLabel(eqType),
        this.equationTypeExplanation(eqType, variable),
        StepCategory.Identification,
        `${astToLatex(simplified)} = 0`,
        { ruleId: CLASSIFY_RULE_IDS[eqType] },
      ),
    );

    // Step 4+: Type-specific solving steps
    let result: SolveResult;

    switch (equationClass.type) {
      case 'linear':
        result = this.solveLinearWithSteps(simplified, equationClass.polynomial, variable, steps);
        break;
      case 'quadratic':
        result = this.solveQuadraticWithSteps(
          simplified,
          equationClass.polynomial,
          variable,
          steps,
        );
        break;
      case 'cubic':
        result = this.solveCubicWithSteps(simplified, equationClass.polynomial, variable, steps);
        break;
      case 'rational':
        result = this.solveRationalWithSteps(simplified, residual, variable, steps);
        break;
      case 'trigonometric':
        result = this.solveTrigWithSteps(simplified, variable, steps);
        break;
      default:
        result = this.solveNumericalWithSteps(simplified, variable, steps, eqType);
        break;
    }

    // Simplification may cancel a factor or merge powers and so drop a domain restriction
    // (x^2/x → x): every candidate goes back into the equation as written.
    result = this.checkCandidatesInOriginal(residual, result, variable, steps);

    // Every real solves the equation only when it is defined at every real: a residual as written
    // with a domain denominator ((1/x)^0 = 1, 0/(1/x) = 0) or a restricted power of the variable
    // (0*x^(-1) = 0) is undefined somewhere, and no path here decides where it holds.
    if (
      result.kind === 'allReals' &&
      (domainDenominators(residual, variable).length > 0 ||
        hasRestrictedVariablePower(residual, variable))
    ) {
      result = { kind: 'set', roots: [], complete: false };
    }

    // An equation that is neither a polynomial nor a rational function as written was solved in
    // its simplified form, which may differ from it in domain or branch ((x^4)^(1/2) → x^2): no
    // answer about it is definitive, and only real candidates that survive the check are reported.
    if (residualPolynomial === null && residualRational === null) {
      result =
        result.kind === 'set'
          ? {
              kind: 'set',
              roots: result.roots.filter((r) => typeof r.value === 'number'),
              complete: false,
            }
          : { kind: 'set', roots: [], complete: false };
    }

    // No path here enumerates every root once the variable sits inside a function
    // (abs, floor, sin, ...), so such a set is never complete.
    if (
      someNode(
        simplified,
        (n) => isFunctionNode(n) && n.args.some((a) => containsVariable(a, variable)),
      )
    ) {
      result =
        result.kind === 'set'
          ? { ...result, complete: false }
          : { kind: 'set', roots: [], complete: false };
    }

    steps.push(this.finalAnswerStep(simplified, result, variable));

    return { problem, problemType: ProblemType.Equation, steps, answer: result };
  }

  /**
   * Substitute every candidate of a root set into `original` (LHS − RHS as written) with
   * {@link checkCandidate}, and drop the excluded, rejected and undecided ones with a step each.
   * Removing points outside the domain keeps a complete set complete; a rejected root means a
   * path returned a non-root, and an undecided one could not be confirmed in floating point, so
   * in both cases the set is no longer claimed complete (and is never turned into `none`).
   */
  private checkCandidatesInOriginal(
    original: ExpressionNode,
    result: SolveResult,
    variable: string,
    steps: SolutionStep[],
  ): SolveResult {
    if (result.kind !== 'set' || result.roots.length === 0) return result;
    const originalPolynomial = extractPolynomial(original, variable);
    const denominators = domainDenominators(original, variable);
    const poleTol = result.complete ? CLOSED_FORM_POLE_TOL : CANDIDATE_CHECK_TOL;
    const kept: Solution[] = [];
    let unconfirmed = false;
    for (const candidate of result.roots) {
      const rootValue = candidate.value;
      const verdict = checkCandidate(
        original,
        originalPolynomial,
        denominators,
        variable,
        rootValue,
        poleTol,
      );
      if (verdict === 'kept') {
        kept.push(candidate);
        continue;
      }
      unconfirmed ||= verdict !== 'excluded';
      const root =
        typeof rootValue === 'number' ? formatDecimal(rootValue) : rootValueToString(rootValue);
      const rootParam = solutionValueToParam(rootValue);
      steps.push(
        verdict === 'undecided'
          ? this.createStep(
              original,
              original,
              'Unconfirmed root',
              `${variable} = ${root} cannot be confirmed`,
              `Substituting ${variable} = ${root} into the original equation cannot decide whether ` +
                `the two sides are equal: the rounding error of the evaluation is larger than the ` +
                `difference it would have to detect, so the value is not reported as a solution.`,
              StepCategory.Evaluation,
              `${variable} \\overset{?}{=} ${root}`,
              {
                ruleId: 'equation.rootUnconfirmed',
                params: { root: rootParam, variable },
              },
            )
          : verdict === 'excluded'
            ? this.createStep(
                original,
                original,
                'Exclude root',
                `${variable} = ${root} is outside the domain`,
                `Substituting ${variable} = ${root} into the original equation leaves it undefined ` +
                  `(a denominator vanishes or a function is outside its domain), so it is not a solution.`,
                StepCategory.Evaluation,
                `${variable} \\neq ${root}`,
                {
                  ruleId: 'equation.rootExcluded',
                  params: { root: rootParam, variable },
                },
              )
            : this.createStep(
                original,
                original,
                'Reject root',
                `${variable} = ${root} does not satisfy the equation`,
                `Substituting ${variable} = ${root} into the original equation leaves the two sides ` +
                  `unequal, so it is not a solution.`,
                StepCategory.Evaluation,
                `${variable} \\neq ${root}`,
                {
                  ruleId: 'equation.rootRejected',
                  params: { root: rootParam, variable },
                },
              ),
      );
    }
    if (kept.length === result.roots.length) return result;
    const complete = result.complete && !unconfirmed;
    if (kept.length === 0 && complete) return { kind: 'none' };
    return { kind: 'set', roots: kept, complete };
  }

  /**
   * The final answer step of an equation, by result kind: every real number (`linear.allReals`),
   * no solution (`answer.none`), roots found (`answer.single` / `answer.multiple`), or no
   * solution established (no rule id).
   */
  private finalAnswerStep(
    expr: ExpressionNode,
    result: SolveResult,
    variable: string,
  ): SolutionStep {
    switch (result.kind) {
      case 'allReals':
        return this.createStep(
          expr,
          expr,
          'Final Answer',
          'All real numbers are solutions',
          `The equation holds for every value of ${variable}.`,
          StepCategory.FinalAnswer,
          `${variable} \\in \\mathbb{R}`,
          { ruleId: 'linear.allReals' },
        );
      case 'none':
        return this.createStep(
          expr,
          expr,
          'Final Answer',
          'No solutions',
          'No value of the variable satisfies this equation.',
          StepCategory.FinalAnswer,
          '\\text{No solution}',
          { ruleId: 'answer.none' },
        );
      case 'set': {
        const { roots, complete } = result;
        if (roots.length === 0) {
          return complete
            ? this.createStep(
                expr,
                expr,
                'Final Answer',
                'No real solutions',
                'This equation has no real solutions.',
                StepCategory.FinalAnswer,
                '\\text{No real solutions}',
                { ruleId: 'answer.none' },
              )
            : this.createStep(
                expr,
                expr,
                'Final Answer',
                'No solution found',
                'No solution was established; the equation may still have solutions this method does not reach.',
                StepCategory.FinalAnswer,
                '\\text{No solution found}',
              );
        }
        const finalLatex = solutionsToLatex(roots, variable);
        const solutionsParam = roots.map((s) => solutionValueToParam(s.value)).join(', ');
        const found = roots.length === 1 ? '1 solution found' : `${roots.length} solutions found`;
        return this.createStep(
          expr,
          expr,
          'Final Answer',
          found,
          `The solution${roots.length > 1 ? 's are' : ' is'}: ${finalLatex}` +
            (complete ? '' : ' (other solutions may exist).'),
          StepCategory.FinalAnswer,
          finalLatex,
          roots.length === 1
            ? { ruleId: 'answer.single', params: { solution: solutionsParam, variable } }
            : {
                ruleId: 'answer.multiple',
                params: { count: roots.length, solutions: solutionsParam, variable },
              },
        );
      }
      default:
        return assertNever(result);
    }
  }

  // ---- Linear equation: ax + b = 0  →  x = -b/a ----

  /**
   * Steps for a polynomial of degree ≤ 1, `a·x + b` with `a` and `b` from the tree. The answer
   * is {@link solvePolynomial}'s: the root −b/a (rounded once from the exact quotient; an empty
   * incomplete set when that root fails its check, as an overflowing one does), `none` or
   * `allReals` for a constant; an inexact constant that is 0 within rounding gets no answer (an
   * empty incomplete set, with no numerical search), and any other inexact constant goes to the
   * numerical path.
   */
  private solveLinearWithSteps(
    expr: ExpressionNode,
    poly: Polynomial,
    variable: string,
    steps: SolutionStep[],
  ): SolveResult {
    const [b = 0, a = 0] = poly.coefficients;

    // Step: identify coefficients
    steps.push(
      this.createStep(
        expr,
        expr,
        'Identify coefficients',
        'Extract the coefficient and constant term',
        `The equation is in the form ${variable}·a + b = 0. ` +
          `Here a = ${a} (coefficient of ${variable}) and b = ${b} (constant term).`,
        StepCategory.Identification,
        `${polynomialLatex([a, b], variable)} = 0`,
        {
          ruleId: 'linear.coefficients',
          params: { a: formatTraceNumber(a), b: formatTraceNumber(b), variable },
        },
      ),
    );

    const result = solvePolynomial(poly);
    if (result === null) return this.solveNumericalWithSteps(expr, variable, steps, 'linear');

    if (poly.coefficients.length === 0 && result.kind === 'set') {
      // No coefficient is left and an inexact constant took part, so the constant is 0 only
      // within rounding: float64 cannot tell 0 = 0 from 0 = b. A degree-1 root that is no float
      // also gives an empty set, and goes on to the isolate step below.
      steps.push(
        this.createStep(
          expr,
          expr,
          'Undecided',
          'The sides agree only within rounding',
          `The variable cancels and the constant term is 0 only within the rounding of its ` +
            `floating-point constants, so neither every value of ${variable} nor no value can be ` +
            `established.`,
          StepCategory.Evaluation,
          '0 \\overset{?}{=} 0',
          { ruleId: 'linear.undecided', params: { variable } },
        ),
      );
      return result;
    }

    if (result.kind === 'none') {
      // Degenerate case: 0 = b. The final answer step states the outcome; a
      // contradiction gets the reason (b ≠ 0) first.
      steps.push(
        this.createStep(
          expr,
          expr,
          'Degenerate',
          'The variable cancels',
          `The coefficient of ${variable} is 0 and the constant ${b} ≠ 0, so there is no solution.`,
          StepCategory.Evaluation,
          '\\text{No solution}',
          { ruleId: 'linear.noSolution', params: { b: formatTraceNumber(b) } },
        ),
      );
      return result;
    }
    if (result.kind !== 'set') return result;

    // Step: isolate the variable term
    steps.push(
      this.createStep(
        expr,
        expr,
        'Isolate',
        `Isolate the ${variable} term`,
        `Subtract the constant term from both sides: ${a} ${variable} = ${-b}.`,
        StepCategory.Isolation,
        `${polynomialLatex([a, 0], variable)} = ${formatDecimal(-b)}`,
        {
          ruleId: 'linear.isolate',
          params: { a: formatTraceNumber(a), negB: formatTraceNumber(-b), variable },
        },
      ),
    );

    // Step: divide by coefficient
    const [root] = result.roots;
    if (root === undefined || typeof root.value !== 'number') return result;
    const xVal = root.value;
    const xLatex = Number.isInteger(xVal) ? String(xVal) : `\\frac{${-b}}{${a}}`;

    steps.push(
      this.createStep(
        expr,
        createConstantNode(xVal),
        'Divide',
        `Divide both sides by ${a}`,
        `Dividing both sides of the equation by the coefficient ${a} isolates ${variable}: ${variable} = ${xVal}.`,
        StepCategory.Isolation,
        `${variable} = ${xLatex}`,
        {
          ruleId: 'linear.divide',
          params: { a: formatTraceNumber(a), solution: formatTraceNumber(xVal), variable },
        },
      ),
    );

    return result;
  }

  // ---- Quadratic equation: ax² + bx + c = 0 ----

  /**
   * Steps for the quadratic `a·x² + b·x + c` with `a`, `b`, `c` from the tree. The answer is
   * {@link solvePolynomial}'s (sign-stable formula, exact discriminant); the steps show the
   * factorization when the discriminant is a perfect square, the quadratic formula otherwise.
   */
  private solveQuadraticWithSteps(
    expr: ExpressionNode,
    poly: Polynomial,
    variable: string,
    steps: SolutionStep[],
  ): SolveResult {
    const [c = 0, b = 0, a = 1] = poly.coefficients;

    // Step: identify coefficients
    steps.push(
      this.createStep(
        expr,
        expr,
        'Identify coefficients',
        'Extract quadratic coefficients a, b, c',
        `The equation is in standard form a${variable}² + b${variable} + c = 0. ` +
          `Here a = ${a}, b = ${b}, c = ${c}.`,
        StepCategory.Identification,
        `${polynomialLatex([a, b, c], variable)} = 0`,
        {
          ruleId: 'quadratic.coefficients',
          params: {
            a: formatTraceNumber(a),
            b: formatTraceNumber(b),
            c: formatTraceNumber(c),
            variable,
          },
        },
      ),
    );

    const result = solvePolynomial(poly);
    if (result === null || result.kind !== 'set') {
      return result ?? this.solveNumericalWithSteps(expr, variable, steps, 'quadratic');
    }
    const realRoots = result.roots.flatMap((s) => (typeof s.value === 'number' ? [s.value] : []));
    const complexRoot = result.roots.flatMap((s) =>
      typeof s.value === 'number' ? [] : [s.value],
    )[0];

    // Step: try factoring when the discriminant is a perfect square
    const discriminant = b * b - 4 * a * c;
    const sqrtD = Math.sqrt(Math.max(0, discriminant));
    const canFactor =
      discriminant >= 0 && Math.abs(sqrtD - Math.round(sqrtD)) < 1e-9 && realRoots.length > 0;

    if (canFactor) {
      const r1 = realRoots[0] ?? 0;
      const r2 = realRoots[1] ?? r1;

      // Show factoring step
      const f1Latex = `\\left(${variable} ${r1 <= 0 ? '+' : '-'} ${Math.abs(r1)}\\right)`;
      const f2Latex =
        r1 === r2 ? `^{2}` : `\\left(${variable} ${r2 <= 0 ? '+' : '-'} ${Math.abs(r2)}\\right)`;
      const aPrefix = a === 1 ? '' : a === -1 ? '-' : `${a} \\cdot `;

      steps.push(
        this.createStep(
          expr,
          expr,
          'Factor',
          'Factor the quadratic expression',
          `Find two numbers whose product is a·c = ${a * c} and whose sum is b = ${b}. ` +
            `The expression factors as ${a !== 1 ? `${a}·` : ''}(${variable} ${r1 <= 0 ? '+' : '−'} ${Math.abs(r1)})(${variable} ${r2 <= 0 ? '+' : '−'} ${Math.abs(r2)}).`,
          StepCategory.Factorization,
          r1 === r2 ? `${aPrefix}${f1Latex}^{2} = 0` : `${aPrefix}${f1Latex}${f2Latex} = 0`,
          {
            ruleId: 'quadratic.factor',
            params: {
              ac: formatTraceNumber(a * c),
              b: formatTraceNumber(b),
              r1: formatTraceNumber(r1),
              r2: formatTraceNumber(r2),
              variable,
            },
          },
        ),
      );

      // Zero-product property
      if (r1 !== r2) {
        steps.push(
          this.createStep(
            expr,
            expr,
            'Zero-Product Property',
            'Set each factor equal to zero',
            `By the zero-product property, if a product equals zero then at least one factor is zero. ` +
              `So either ${variable} ${r1 <= 0 ? '+' : '−'} ${Math.abs(r1)} = 0 or ${variable} ${r2 <= 0 ? '+' : '−'} ${Math.abs(r2)} = 0.`,
            StepCategory.Isolation,
            `${variable} ${r1 <= 0 ? '+' : '-'} ${Math.abs(r1)} = 0 \\quad \\text{or} \\quad ${variable} ${r2 <= 0 ? '+' : '-'} ${Math.abs(r2)} = 0`,
            {
              ruleId: 'quadratic.zeroProduct',
              params: { r1: formatTraceNumber(r1), r2: formatTraceNumber(r2), variable },
            },
          ),
        );

        steps.push(
          this.createStep(
            expr,
            expr,
            'Solve each factor',
            'Isolate the variable in each factor',
            `Solving the first factor: ${variable} = ${r1}. Solving the second factor: ${variable} = ${r2}.`,
            StepCategory.Isolation,
            `${variable} = ${r1} \\quad \\text{or} \\quad ${variable} = ${r2}`,
            {
              ruleId: 'quadratic.solveFactors',
              params: { r1: formatTraceNumber(r1), r2: formatTraceNumber(r2), variable },
            },
          ),
        );
      } else {
        steps.push(
          this.createStep(
            expr,
            expr,
            'Repeated root',
            'The quadratic has a repeated root',
            `Since the discriminant is 0, both roots are equal: ${variable} = ${r1} (multiplicity 2).`,
            StepCategory.Isolation,
            `${variable} = ${r1} \\quad (\\text{multiplicity } 2)`,
            {
              ruleId: 'quadratic.repeatedRoot',
              params: { r: formatTraceNumber(r1), variable },
            },
          ),
        );
      }

      return result;
    }

    // Cannot factor nicely → use the quadratic formula
    steps.push(
      this.createStep(
        expr,
        expr,
        'Quadratic Formula',
        'Apply the quadratic formula',
        `Since the discriminant Δ = b² − 4ac = (${b})² − 4·(${a})·(${c}) = ${discriminant} ` +
          `${complexRoot === undefined ? 'is non-negative, the formula gives real solutions' : 'is negative, the solutions are complex'}.`,
        StepCategory.Formula,
        `${variable} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} = \\frac{${-b} \\pm \\sqrt{${discriminant}}}{${2 * a}}`,
        {
          ruleId: 'quadratic.formula',
          params: {
            a: formatTraceNumber(a),
            b: formatTraceNumber(b),
            c: formatTraceNumber(c),
            discriminant: formatTraceNumber(discriminant),
          },
        },
      ),
    );

    if (complexRoot === undefined) {
      const r1exact = realRoots[0];
      const r2exact = realRoots[1] ?? r1exact;
      if (r1exact === undefined || r2exact === undefined) return result;

      steps.push(
        this.createStep(
          expr,
          expr,
          'Evaluate',
          'Compute both roots',
          `Substituting the values and computing: ${variable}₁ = ${r1exact.toFixed(6).replace(/\.?0+$/, '')} ` +
            `and ${variable}₂ = ${r2exact.toFixed(6).replace(/\.?0+$/, '')}.`,
          StepCategory.Evaluation,
          `${variable}_1 = ${formatDecimal(r1exact)}, \\quad ${variable}_2 = ${formatDecimal(r2exact)}`,
          {
            ruleId: 'quadratic.evaluateRoots',
            params: {
              r1: formatTraceNumber(r1exact),
              r2: formatTraceNumber(r2exact),
              variable,
            },
          },
        ),
      );
      return result;
    }

    // Complex roots
    const realPart = complexRoot.real;
    const imagPart = Math.abs(complexRoot.imag);

    steps.push(
      this.createStep(
        expr,
        expr,
        'Complex roots',
        'The solutions involve imaginary numbers',
        `Since the discriminant Δ = ${discriminant} < 0, the square root is imaginary. ` +
          `The two complex conjugate solutions are ${variable} = ${formatDecimal(realPart)} ± ${formatDecimal(imagPart)}i.`,
        StepCategory.Evaluation,
        `${variable} = ${formatDecimal(realPart)} \\pm ${formatDecimal(imagPart)}i`,
        {
          ruleId: 'quadratic.complexRoots',
          params: {
            realPart: formatTraceNumber(realPart),
            imagPart: formatTraceNumber(imagPart),
            discriminant: formatTraceNumber(discriminant),
            variable,
          },
        },
      ),
    );

    return result;
  }

  // ---- Cubic equation  ----

  /**
   * Steps for the cubic `a·x³ + b·x² + c·x + d` with its coefficients from the tree. The answer
   * is {@link solvePolynomial}'s: the depressed cubic solved by the trigonometric form (three real
   * roots) or the sign-stable cube-root form (one real root), each root polished by Newton on the
   * original cubic and checked by back-substitution.
   */
  private solveCubicWithSteps(
    expr: ExpressionNode,
    poly: Polynomial,
    variable: string,
    steps: SolutionStep[],
  ): SolveResult {
    const [d = 0, c = 0, b = 0, a = 1] = poly.coefficients;

    steps.push(
      this.createStep(
        expr,
        expr,
        'Identify coefficients',
        'Extract cubic coefficients a, b, c, d',
        `The equation is in standard form a${variable}³ + b${variable}² + c${variable} + d = 0 ` +
          `with a = ${formatDecimal(a)}, b = ${formatDecimal(b)}, c = ${formatDecimal(c)}, d = ${formatDecimal(d)}.`,
        StepCategory.Identification,
        `${polynomialLatex([a, b, c, d], variable)} = 0`,
        {
          ruleId: 'cubic.coefficients',
          params: {
            a: formatTraceNumber(a),
            b: formatTraceNumber(b),
            c: formatTraceNumber(c),
            d: formatTraceNumber(d),
            variable,
          },
        },
      ),
    );

    // Depressed cubic via Tschirnhaus–Vieta substitution: t = x − b/(3a)
    const p = (3 * a * c - b * b) / (3 * a * a);
    const q = (2 * b * b * b - 9 * a * b * c + 27 * a * a * d) / (27 * a * a * a);

    steps.push(
      this.createStep(
        expr,
        expr,
        'Depress the cubic',
        `Substitution: ${variable} = t − b/(3a) removes the quadratic term`,
        `Substituting ${variable} = t − (${formatDecimal(b / (3 * a))}) transforms the cubic into the depressed form ` +
          `t³ + pt + q = 0 where p = ${formatDecimal(p)} and q = ${formatDecimal(q)}.`,
        StepCategory.Substitution,
        `${polynomialLatex([1, 0, p, q], 't')} = 0`,
        {
          ruleId: 'cubic.depress',
          params: {
            shift: formatTraceNumber(b / (3 * a)),
            p: formatTraceNumber(p),
            q: formatTraceNumber(q),
          },
        },
      ),
    );

    const result = solvePolynomial(poly);
    if (result === null) return this.solveNumericalWithSteps(expr, variable, steps, 'cubic');
    if (result.kind !== 'set') return result;
    const solutions = result.roots;

    // The discriminant Δ = −4p³ − 27q² as a number; the root structure stated is the one the
    // closed form established (from the exact discriminant when the coefficients are exact).
    const delta = -4 * p * p * p - 27 * q * q;
    const realCount = solutions.filter((s) => typeof s.value === 'number').length;
    const structure = solutions.some((s) => (s.multiplicity ?? 1) > 1)
      ? 'the cubic has a repeated root.'
      : realCount === 3
        ? 'the cubic has three distinct real roots.'
        : 'the cubic has one real root and two complex conjugate roots.';

    steps.push(
      this.createStep(
        expr,
        expr,
        'Discriminant',
        'Compute the cubic discriminant',
        `Δ = −4p³ − 27q² = ${formatDecimal(delta)}, so ${structure}`,
        StepCategory.Identification,
        `\\Delta = -4p^3 - 27q^2 = ${formatDecimal(delta)}`,
        { ruleId: 'cubic.discriminant', params: { delta: formatTraceNumber(delta) } },
      ),
    );

    const solutionLatex = solutions
      .map((s, i) => rootToLatex(s.value, `${variable}_{${i + 1}}`))
      .join(', \\quad ');

    steps.push(
      this.createStep(
        expr,
        expr,
        'Compute roots',
        'Solve the depressed cubic',
        `Solving the depressed cubic (the trigonometric form when it has three real roots, the ` +
          `sign-stable cube-root form otherwise), refining each root by Newton's method on the ` +
          `original cubic and back-substituting gives the roots: ` +
          solutions.map((s) => rootToLatex(s.value, variable)).join(', ') +
          '.',
        StepCategory.Evaluation,
        solutionLatex,
        {
          ruleId: 'cubic.roots',
          params: {
            roots: solutions.map((s) => solutionValueToParam(s.value)).join(', '),
            variable,
          },
        },
      ),
    );

    return result;
  }

  // ---- Rational equation: clear denominators, delegate, check extraneous ----

  private solveRationalWithSteps(
    expr: ExpressionNode,
    original: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
  ): SolveResult {
    // simplify may cancel every variable denominator (x^2/x → x); the equation as written keeps them.
    const simplifiedDenominators = collectVariableDenominators(expr, variable);
    const denominators =
      simplifiedDenominators.length > 0
        ? simplifiedDenominators
        : collectVariableDenominators(original, variable);
    if (denominators.length === 0) {
      // Defensive: classification said rational but no denominator found
      return this.solveNumericalWithSteps(expr, variable, steps, 'rational');
    }

    // Step: domain restrictions — denominators must not vanish
    const denominatorsParam = denominators.map((d) => astToString(d)).join(', ');
    steps.push(
      this.createStep(
        expr,
        expr,
        'Domain restrictions',
        'State the domain restrictions',
        `Division by zero is undefined, so every denominator containing ${variable} must be non-zero: ` +
          `${denominators.map((d) => `${astToString(d)} ≠ 0`).join(', ')}. ` +
          `Any candidate solution violating these restrictions must be rejected as extraneous.`,
        StepCategory.Identification,
        denominators.map((d) => `${astToLatex(d)} \\neq 0`).join(' \\;,\\quad '),
        {
          ruleId: 'rational.domain',
          params: { denominators: denominatorsParam, variable },
        },
      ),
    );

    // Step: multiply through by every distinct denominator (the LCD up to
    // repeated factors) to clear the fractions.
    let product: ExpressionNode = expr;
    for (const d of denominators) {
      product = createOperatorNode('*', 'multiply', [product, d] as const);
    }

    // The cleared equation is the numerator N of the equation written as one fraction N/D
    // (extractRationalFunction, read from the equation as written): its roots that are not poles
    // are the solutions. When the tree is no rational function, the product is simplified for
    // display and delegation; when simplify leaves a variable denominator, the raw product is
    // kept, which is undefined at the cleared poles, so the delegated solver may find no root
    // there, or one only near a pole, which the domain check below excludes.
    const fraction =
      extractRationalFunction(original, variable) ?? extractRationalFunction(expr, variable);
    if (fraction !== null && fraction.numerator.coefficients.length === 0) {
      // N = 0: the equation holds wherever it is defined, which is no finite root set.
      steps.push(
        this.createStep(
          expr,
          expr,
          'Identity on the domain',
          'The numerator is identically zero',
          `Written as one fraction, the equation has numerator 0, so every value of ${variable} ` +
            `except the zeros of the denominators (${denominatorsParam}) solves it.`,
          StepCategory.Evaluation,
          denominators.map((d) => `${astToLatex(d)} \\neq 0`).join(' \\;,\\quad '),
        ),
      );
      return { kind: 'set', roots: [], complete: false };
    }
    let cleared: ExpressionNode = product;
    if (fraction !== null) {
      cleared = polynomialNode(fraction.numerator.coefficients, variable);
    } else {
      try {
        const simplified = simplify(expand(product));
        if (!hasVariableDenominator(simplified, variable)) {
          cleared = simplified;
        }
      } catch {
        // keep the raw product
      }
    }

    const lcdParam = denominators.map((d) => astToString(d)).join(' · ');
    steps.push(
      this.createStep(
        expr,
        cleared,
        'Multiply by LCD',
        'Multiply both sides by the denominators',
        `Multiplying both sides of the equation by ${lcdParam} clears all fractions. ` +
          `The equation becomes ${astToString(cleared)} = 0, which is polynomial in ${variable}.`,
        StepCategory.Rearrangement,
        `${astToLatex(cleared)} = 0`,
        { ruleId: 'rational.multiplyLcd', params: { lcd: lcdParam } },
      ),
    );

    // Reclassify the cleared equation (rational check disabled: the raw
    // product may still contain division nodes symbolically, and it is a rational function
    // is polynomial away from its poles) and delegate to the matching step solver.
    const clearedClass =
      (fraction === null ? null : polynomialClass(fraction.numerator)) ??
      detectEquationType(cleared, variable, false);

    let clearedResult: SolveResult;
    switch (clearedClass.type) {
      case 'linear':
        clearedResult = this.solveLinearWithSteps(
          cleared,
          clearedClass.polynomial,
          variable,
          steps,
        );
        break;
      case 'quadratic':
        clearedResult = this.solveQuadraticWithSteps(
          cleared,
          clearedClass.polynomial,
          variable,
          steps,
        );
        break;
      case 'cubic':
        clearedResult = this.solveCubicWithSteps(cleared, clearedClass.polynomial, variable, steps);
        break;
      default:
        clearedResult = this.solveNumericalWithSteps(cleared, variable, steps, clearedClass.type);
        break;
    }
    // Only a root set has candidates to check against the domain restrictions.
    if (clearedResult.kind !== 'set') return clearedResult;
    const candidates = clearedResult.roots;

    // Extraneous-root check: evaluate every original denominator at each
    // candidate; roots that zero a denominator are outside the domain.
    const kept: Solution[] = [];
    for (const candidate of candidates) {
      if (typeof candidate.value !== 'number') {
        kept.push(candidate);
        continue;
      }
      const rootValue = candidate.value;
      const poleTol = clearedResult.complete ? CLOSED_FORM_POLE_TOL : CANDIDATE_CHECK_TOL;
      const poleScale = Math.max(1, Math.abs(rootValue));
      const zeroedDenominator = denominators.some(
        (d) => distanceToZero(d, variable, rootValue) <= poleTol * poleScale,
      );
      if (zeroedDenominator) {
        steps.push(
          this.createStep(
            expr,
            expr,
            'Exclude extraneous root',
            `${variable} = ${formatDecimal(rootValue)} is extraneous`,
            `Substituting ${variable} = ${formatDecimal(rootValue)} makes a denominator zero, ` +
              `so it violates the domain restrictions and cannot be a solution of the original equation.`,
            StepCategory.Evaluation,
            `${variable} \\neq ${formatDecimal(rootValue)}`,
            {
              ruleId: 'rational.extraneousExcluded',
              params: { root: formatTraceNumber(rootValue), variable },
            },
          ),
        );
      } else {
        kept.push(candidate);
      }
    }

    // Step: summarize the extraneous-root check
    steps.push(
      this.createStep(
        expr,
        expr,
        'Check candidates',
        'Verify candidates against the domain restrictions',
        candidates.length === 0
          ? 'No candidate solutions were found, so none can be checked against the domain restrictions.'
          : kept.length === candidates.length
            ? `All ${candidates.length === 1 ? 'candidate satisfies' : 'candidates satisfy'} the domain restrictions — none are extraneous.`
            : `${kept.length} of ${candidates.length} candidate${candidates.length === 1 ? '' : 's'} satisfy the domain restrictions; the rest are extraneous.`,
        StepCategory.Evaluation,
        kept.length === 0 ? '\\text{No valid solutions remain}' : solutionsToLatex(kept, variable),
        { ruleId: 'rational.checkExtraneous', params: { kept: kept.length } },
      ),
    );

    // Excluding every root of a complete set leaves no solution at all.
    if (kept.length === 0 && clearedResult.complete) return { kind: 'none' };
    return { kind: 'set', roots: kept, complete: clearedResult.complete };
  }

  // ---- Trigonometric equation ----

  private solveTrigWithSteps(
    expr: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
  ): SolveResult {
    const trigFn = primaryTrigFunction(expr);

    steps.push(
      this.createStep(
        expr,
        expr,
        'Identify trig function',
        `Equation contains ${trigFn}(${variable})`,
        `This is a trigonometric equation involving ${trigFn}(${variable}). ` +
          `We isolate the trigonometric expression and then apply the inverse ${trigFn} function.`,
        StepCategory.Identification,
        `${astToLatex(expr)} = 0`,
        { ruleId: 'trig.identify', params: { fn: trigFn, variable } },
      ),
    );

    // Isolate the trig expression (heuristic description)
    steps.push(
      this.createStep(
        expr,
        expr,
        'Isolate trig expression',
        `Isolate ${trigFn}(${variable})`,
        `Rearrange the equation so that ${trigFn}(${variable}) = k for some constant k. ` +
          `Remember the domain restriction: ${
            trigFn === 'sin' || trigFn === 'cos'
              ? '|k| ≤ 1 for real solutions'
              : 'k can be any real number'
          }.`,
        StepCategory.Isolation,
        `\\${trigFn}(${variable}) = k`,
        { ruleId: 'trig.isolate', params: { fn: trigFn, variable } },
      ),
    );

    steps.push(
      this.createStep(
        expr,
        expr,
        'Apply inverse',
        `Apply arc${trigFn}`,
        `Applying arc${trigFn} to both sides gives the principal value solution. ` +
          `For the general solution, add the appropriate period: ` +
          (trigFn === 'sin'
            ? `${variable} = arcsin(k) + 2πn  or  ${variable} = π − arcsin(k) + 2πn`
            : trigFn === 'cos'
              ? `${variable} = arccos(k) + 2πn  or  ${variable} = −arccos(k) + 2πn`
              : `${variable} = arctan(k) + πn`) +
          ` (n ∈ ℤ).`,
        StepCategory.Formula,
        trigFn === 'sin'
          ? `${variable} = \\arcsin(k) + 2\\pi n \\quad \\text{or} \\quad ${variable} = \\pi - \\arcsin(k) + 2\\pi n`
          : trigFn === 'cos'
            ? `${variable} = \\arccos(k) + 2\\pi n \\quad \\text{or} \\quad ${variable} = -\\arccos(k) + 2\\pi n`
            : `${variable} = \\arctan(k) + \\pi n`,
        { ruleId: 'trig.inverse', params: { fn: trigFn, variable } },
      ),
    );

    // Numerical principal solution
    const result = solve(expr, variable);
    if (result.kind !== 'set') return result;
    const solutions = result.roots;

    const numLatex =
      solutions.length > 0
        ? solutions.map((s) => rootToLatex(s.value, variable)).join(', \\quad ')
        : '\\text{No principal solution in this range}';

    steps.push(
      this.createStep(
        expr,
        expr,
        'Principal value',
        'Compute the principal value solution',
        `The principal value (smallest non-negative solution) found numerically: ` +
          solutions.map((s) => `${variable} ≈ ${rootValueToString(s.value)}`).join(', ') +
          '.',
        StepCategory.Evaluation,
        numLatex,
        {
          ruleId: 'trig.principal',
          params: {
            solutions: solutions.map((s) => solutionValueToParam(s.value)).join(', '),
            variable,
          },
        },
      ),
    );

    return result;
  }

  // ---- Numerical fallback ----

  private solveNumericalWithSteps(
    expr: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
    eqType: string,
  ): SolveResult {
    steps.push(
      this.createStep(
        expr,
        expr,
        'Numerical method',
        'Apply Newton-Raphson iteration',
        `This ${eqType} equation does not have a closed-form algebraic solution that can be derived symbolically. ` +
          `We apply Newton-Raphson iteration: ${variable}_{n+1} = ${variable}_n − f(${variable}_n)/f'(${variable}_n) ` +
          `starting from an initial guess, until |${variable}_{n+1} − ${variable}_n| < 10⁻¹⁰.`,
        StepCategory.Formula,
        `${variable}_{n+1} = ${variable}_n - \\frac{f(${variable}_n)}{f'(${variable}_n)}`,
        { ruleId: 'numeric.newton', params: { eqType, variable } },
      ),
    );

    // Run the solver with a trace attached so the converged-iteration count
    // can be surfaced in the step description.
    const trace = new TraceCollector();
    const result = solve(expr, variable, { trace });
    if (result.kind !== 'set') return result;
    if (result.roots.length === 0) {
      steps.push(
        this.createStep(
          expr,
          expr,
          'No convergence',
          'Newton-Raphson did not converge',
          'No Newton-Raphson run converged to a root.',
          StepCategory.Evaluation,
          '\\text{No convergence}',
          { ruleId: 'numeric.failed' },
        ),
      );
      return result;
    }
    const solutions = result.roots;
    const iterations =
      trace.steps.find((s) => s.ruleId === 'numeric.converged')?.params['iterations'] ?? '≤ 100';

    steps.push(
      this.createStep(
        expr,
        expr,
        'Converged',
        'Newton-Raphson converged to a solution',
        `The iteration converged in under 100 steps. ` +
          `Solutions: ${solutions.map((s) => rootToLatex(s.value, variable)).join(', ')}.`,
        StepCategory.Evaluation,
        solutions.map((s) => rootToLatex(s.value, variable)).join(', \\quad '),
        {
          ruleId: 'numeric.converged',
          params: {
            solutions: solutions.map((s) => solutionValueToParam(s.value)).join(', '),
            iterations,
          },
        },
      ),
    );

    return result;
  }

  // ---- Label helpers ----

  private equationTypeLabel(type: EquationType): string {
    const labels: Record<EquationType, string> = {
      linear: 'Linear equation (degree 1)',
      quadratic: 'Quadratic equation (degree 2)',
      cubic: 'Cubic equation (degree 3)',
      'higher-polynomial': 'Higher-degree polynomial',
      rational: 'Rational equation',
      trigonometric: 'Trigonometric equation',
      exponential: 'Exponential equation',
      logarithmic: 'Logarithmic equation',
      transcendental: 'Transcendental equation',
    };
    return labels[type];
  }

  private equationTypeExplanation(type: EquationType, variable: string): string {
    const explanations: Record<EquationType, string> = {
      linear: `A linear equation has exactly one solution (unless degenerate). We solve it by isolating ${variable}.`,
      quadratic: `A quadratic equation can have 0, 1, or 2 real solutions. We try factoring first; if the discriminant is not a perfect square, we apply the quadratic formula.`,
      cubic: `A cubic equation has 1 or 3 real solutions, counted with multiplicity 1 to 3. We use the Tschirnhaus-Vieta substitution to convert it to a depressed cubic, solve that by the trigonometric form (three real roots) or the sign-stable cube-root form of Cardano's formula (one real root), and refine each root by Newton's method.`,
      'higher-polynomial': `Higher-degree polynomial equations are solved numerically using Newton-Raphson iteration.`,
      rational: `The unknown appears in a denominator. We record the domain restrictions (denominators must not be zero), multiply both sides by the denominators to clear the fractions, solve the resulting polynomial equation, and check every candidate root against the restrictions to exclude extraneous solutions.`,
      trigonometric: `Trigonometric equations are solved by isolating the trig function, computing the principal value using the inverse function, and then applying the appropriate periodicity formula.`,
      exponential: `Exponential equations are solved numerically using Newton-Raphson iteration.`,
      logarithmic: `Logarithmic equations are solved numerically using Newton-Raphson iteration.`,
      transcendental: `Transcendental equations (mixing polynomials and transcendental functions) are solved numerically using Newton-Raphson iteration.`,
    };
    return explanations[type];
  }

  // --------------------------------------------------------------------------
  // DERIVATIVE
  // --------------------------------------------------------------------------

  private solveDerivative(problem: string, requestedVariable?: string): StepSolution {
    const steps: SolutionStep[] = [];

    const prefixVariable = /d\/d([a-zA-Z])/.exec(problem)?.[1];
    const exprStr = problem
      .replace(/d\/d[a-zA-Z]\s*/g, '')
      .replace(/derivative\s+of\s+/gi, '')
      .trim();
    const expr = parse(exprStr);
    const variable = requestedVariable ?? prefixVariable ?? inferVariable(expr);

    steps.push(
      this.createStep(
        expr,
        expr,
        'Start',
        'Find derivative',
        `We need to find the derivative of ${exprStr} with respect to ${variable}.`,
        StepCategory.Differentiation,
        `f(${variable}) = ${astToLatex(expr)}`,
      ),
    );

    const derivative = this.differentiateWithSteps(expr, variable, steps);
    const simplified = simplify(derivative);

    if (!astEquals(derivative, simplified)) {
      steps.push(
        this.createStep(
          derivative,
          simplified,
          'Simplify',
          'Simplify the derivative',
          'Apply algebraic simplification rules.',
          StepCategory.Simplification,
          astToLatex(simplified),
        ),
      );
    }

    steps.push(
      this.createStep(
        simplified,
        simplified,
        'Final Answer',
        'Final derivative',
        'This is the derivative of the original function.',
        StepCategory.FinalAnswer,
        `f'(${variable}) = ${astToLatex(simplified)}`,
      ),
    );

    return { problem, problemType: ProblemType.Derivative, steps, answer: simplified };
  }

  // --------------------------------------------------------------------------
  // EXPANSION
  // --------------------------------------------------------------------------

  private solveExpansion(problem: string): StepSolution {
    const steps: SolutionStep[] = [];

    const exprStr = problem.replace(/expand\s+/gi, '').trim();
    const expr = parse(exprStr);

    steps.push(
      this.createStep(
        expr,
        expr,
        'Start',
        'Expand expression',
        `We need to expand: ${exprStr}`,
        StepCategory.Expansion,
        astToLatex(expr),
      ),
    );

    const expanded = expand(expr);
    steps.push(
      this.createStep(
        expr,
        expanded,
        'Expand',
        'Apply distributive property',
        'Multiply out all products and apply binomial expansion where applicable.',
        StepCategory.Expansion,
        astToLatex(expanded),
      ),
    );

    const simplified = simplify(expanded);
    if (!astEquals(expanded, simplified)) {
      steps.push(
        this.createStep(
          expanded,
          simplified,
          'Simplify',
          'Combine like terms',
          'Collect and combine like terms.',
          StepCategory.Simplification,
          astToLatex(simplified),
        ),
      );
    }

    steps.push(
      this.createStep(
        simplified,
        simplified,
        'Final Answer',
        'Expanded form',
        'This is the fully expanded form.',
        StepCategory.FinalAnswer,
        astToLatex(simplified),
      ),
    );

    return { problem, problemType: ProblemType.Expansion, steps, answer: simplified };
  }

  // --------------------------------------------------------------------------
  // INTEGRAL
  // --------------------------------------------------------------------------

  private solveIntegral(problem: string, requestedVariable?: string): StepSolution {
    const steps: SolutionStep[] = [];

    let body = problem
      .trim()
      .replace(/^integrate\s+(?:of\s+)?/i, '')
      .replace(/^∫\s*/, '');
    // A trailing differential ("x^2 dx") names the variable
    const differential = /\s+d([a-zA-Z])$/.exec(body);
    if (differential) body = body.slice(0, differential.index);
    const exprStr = body.trim();
    const expr = parse(exprStr);
    const variable = requestedVariable ?? differential?.[1] ?? inferVariable(expr);
    const integrandLatex = astToLatex(expr);

    steps.push(
      this.createStep(
        expr,
        expr,
        'Start',
        'Find the antiderivative',
        `We need to find the antiderivative of ${exprStr} with respect to ${variable}.`,
        StepCategory.Integration,
        `\\int ${integrandLatex} \\, d${variable}`,
      ),
    );

    const rule = identifyIntegralRule(expr, variable);
    steps.push(
      this.createStep(
        expr,
        expr,
        'Identify rule',
        `Apply the ${rule.name}`,
        rule.explanation,
        StepCategory.Identification,
        `\\int ${integrandLatex} \\, d${variable}`,
      ),
    );

    // Linearity: show each term's antiderivative before combining them
    if (isOperatorNode(expr) && (expr.op === '+' || expr.op === '-')) {
      const terms = additiveTerms(expr);
      const termResults: Array<{ term: ExpressionNode; antiderivative: ExpressionNode }> = [];
      try {
        for (const term of terms) {
          termResults.push({ term, antiderivative: simplify(integrate(term, variable)) });
        }
      } catch {
        termResults.length = 0;
      }
      for (const { term, antiderivative } of termResults) {
        const termRule = identifyIntegralRule(term, variable);
        steps.push(
          this.createStep(
            term,
            antiderivative,
            'Integrate term',
            `Integrate ${astToString(term)} by the ${termRule.name}`,
            termRule.explanation,
            StepCategory.Integration,
            `\\int ${astToLatex(term)} \\, d${variable} = ${astToLatex(antiderivative)}`,
          ),
        );
      }
    }

    const antiderivative = integrate(expr, variable);
    steps.push(
      this.createStep(
        expr,
        antiderivative,
        'Integrate',
        'Combine the antiderivative',
        `Applying the ${rule.name} gives the antiderivative ${astToString(antiderivative)}.`,
        StepCategory.Integration,
        `\\int ${integrandLatex} \\, d${variable} = ${astToLatex(antiderivative)}`,
      ),
    );

    const simplified = simplify(antiderivative);
    if (!astEquals(antiderivative, simplified)) {
      steps.push(
        this.createStep(
          antiderivative,
          simplified,
          'Simplify',
          'Simplify the antiderivative',
          'Apply algebraic simplification rules.',
          StepCategory.Simplification,
          astToLatex(simplified),
        ),
      );
    }

    steps.push(
      this.createStep(
        simplified,
        simplified,
        'Final Answer',
        'Antiderivative (+ C)',
        `The antiderivative is ${astToString(simplified)}, plus an arbitrary constant of integration C.`,
        StepCategory.FinalAnswer,
        `\\int ${integrandLatex} \\, d${variable} = ${astToLatex(simplified)} + C`,
      ),
    );

    return { problem, problemType: ProblemType.Integral, steps, answer: simplified };
  }

  // --------------------------------------------------------------------------
  // LIMIT
  // --------------------------------------------------------------------------

  private solveLimit(problem: string, options: StepSolveOptions): StepSolution {
    const parsed = parseLimitProblem(problem);
    const config = options.limit ?? parsed?.config;
    if (!config) {
      throw new Error(
        'A limit needs an approach point: pass options.limit or write "lim x->a expression".',
      );
    }
    const expression = parsed?.expression ?? problem;
    const variable = options.variable ?? parsed?.variable ?? inferVariable(expression);
    return limitWithSteps(expression, variable, config);
  }

  // --------------------------------------------------------------------------
  // FACTORIZATION
  // --------------------------------------------------------------------------

  private solveFactorization(problem: string, requestedVariable?: string): StepSolution {
    const steps: SolutionStep[] = [];

    const exprStr = problem.replace(/^\s*factor(?:ize)?\s+(?:of\s+)?/i, '').trim();
    const expr = parse(exprStr);
    const variable = requestedVariable ?? inferVariable(expr);

    steps.push(
      this.createStep(
        expr,
        expr,
        'Start',
        'Factor expression',
        `We need to factor ${exprStr} with respect to ${variable}.`,
        StepCategory.Factorization,
        astToLatex(expr),
      ),
    );

    const simplified = simplify(expr);
    const factored = factor(expr, variable);
    const changed = !astEquals(simplified, factored);

    steps.push(
      this.createStep(
        expr,
        factored,
        'Factor',
        changed ? 'Factor the polynomial' : 'No further factorization',
        changed
          ? 'Look for a greatest common factor, then a difference of squares, then a factorable quadratic trinomial, and rewrite the expression as a product.'
          : 'The expression has no common factor, difference of squares or factorable quadratic pattern, so it stays as it is.',
        StepCategory.Factorization,
        `${astToLatex(expr)} = ${astToLatex(factored)}`,
      ),
    );

    steps.push(
      this.createStep(
        factored,
        factored,
        'Final Answer',
        'Factored form',
        'This is the factored form of the expression.',
        StepCategory.FinalAnswer,
        astToLatex(factored),
      ),
    );

    return { problem, problemType: ProblemType.Factorization, steps, answer: factored };
  }

  // --------------------------------------------------------------------------
  // SHARED HELPERS
  // --------------------------------------------------------------------------

  private simplifyWithSteps(expr: ExpressionNode, steps: SolutionStep[]): ExpressionNode {
    const simplified = simplify(expr);
    if (!astEquals(expr, simplified)) {
      steps.push(
        this.createStep(
          expr,
          simplified,
          'Simplify',
          'Apply simplification rules',
          'Apply algebraic identities and simplification rules.',
          StepCategory.Simplification,
          astToLatex(simplified),
        ),
      );
    }
    return simplified;
  }

  private differentiateWithSteps(
    expr: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
  ): ExpressionNode {
    const rule = this.identifyDerivativeRule(expr, variable);
    const derivative = differentiate(expr, variable);

    steps.push(
      this.createStep(
        expr,
        derivative,
        'Differentiate',
        `Apply ${rule}`,
        this.explainDerivativeRule(expr, rule),
        StepCategory.Differentiation,
        `\\frac{d}{d${variable}}\\left[${astToLatex(expr)}\\right] = ${astToLatex(derivative)}`,
      ),
    );

    return derivative;
  }

  private identifyDerivativeRule(expr: ExpressionNode, variable: string): string {
    if (!containsVariable(expr, variable)) return 'constant rule';
    if (isSymbolNode(expr)) return 'power rule';
    if (isOperatorNode(expr)) {
      switch (expr.op) {
        case '+':
        case '-':
          return 'sum/difference rule';
        case '*':
          return 'product rule';
        case '/':
          return 'quotient rule';
        case '^':
          return 'power rule';
        default:
          return 'derivative rule';
      }
    }
    if (isFunctionNode(expr)) {
      return `${expr.fn} derivative rule`;
    }
    return 'chain rule';
  }

  private explainDerivativeRule(_expr: ExpressionNode, rule: string): string {
    const explanations: Record<string, string> = {
      'constant rule': 'The derivative of a constant is 0.',
      'power rule': 'Apply the power rule: d/dx[x^n] = n·x^(n-1).',
      'sum/difference rule':
        'The derivative of a sum/difference is the sum/difference of derivatives.',
      'product rule': "Apply the product rule: d/dx[f·g] = f'·g + f·g'.",
      'quotient rule': "Apply the quotient rule: d/dx[f/g] = (f'·g − f·g')/g².",
      'chain rule': "Apply the chain rule: d/dx[f(g(x))] = f'(g(x))·g'(x).",
      'sin derivative rule': 'The derivative of sin(x) is cos(x).',
      'cos derivative rule': 'The derivative of cos(x) is −sin(x).',
      'tan derivative rule':
        "The derivative of tan(u) is sec\u00B2(u) \u00B7 u', by the chain rule applied to sin(u)/cos(u).",
      'asin derivative rule':
        "The derivative of arcsin(u) is u'/\u221A(1 - u\u00B2), derived from implicit differentiation of y = arcsin(u).",
      'acos derivative rule':
        "The derivative of arccos(u) is -u'/\u221A(1 - u\u00B2), the negative of the arcsin derivative.",
      'atan derivative rule':
        "The derivative of arctan(u) is u'/(1 + u\u00B2), derived from implicit differentiation of y = arctan(u).",
      'sinh derivative rule':
        "The derivative of sinh(u) is cosh(u) \u00B7 u', since d/dx[sinh(x)] = cosh(x).",
      'cosh derivative rule':
        "The derivative of cosh(u) is sinh(u) \u00B7 u', since d/dx[cosh(x)] = sinh(x).",
      'tanh derivative rule':
        "The derivative of tanh(u) is sech\u00B2(u) \u00B7 u' = (1 - tanh\u00B2(u)) \u00B7 u'.",
      'exp derivative rule': 'The derivative of e^x is e^x.',
      'log derivative rule': 'The derivative of ln(x) is 1/x.',
      'ln derivative rule': 'The derivative of ln(x) is 1/x.',
    };
    return explanations[rule] ?? `Apply the ${rule}.`;
  }

  private createStep(
    from: ExpressionNode,
    to: ExpressionNode,
    operation: string,
    description: string,
    explanation: string,
    category: StepCategory,
    latex?: string,
    meta?: { ruleId: TraceRuleId; params?: TraceParams },
  ): SolutionStep {
    return {
      stepNumber: ++this.stepCounter,
      from,
      to,
      operation,
      description,
      explanation,
      category,
      ...(latex ? { latex } : {}),
      ...(meta ? { ruleId: meta.ruleId, params: meta.params ?? {} } : {}),
    };
  }
}

// ============================================================================
// PRIVATE UTILITY FUNCTIONS
// ============================================================================

/** The operands of a top-level chain of `+` and `-`, left to right. */
function additiveTerms(node: ExpressionNode): ExpressionNode[] {
  if (isOperatorNode(node) && (node.op === '+' || node.op === '-')) {
    return [...additiveTerms(node.args[0]), ...additiveTerms(node.args[1])];
  }
  return [node];
}

/** Antiderivatives of the elementary functions of a bare variable. */
const STANDARD_INTEGRALS: Readonly<Record<string, string>> = {
  sin: '∫sin(u) du = −cos(u)',
  cos: '∫cos(u) du = sin(u)',
  tan: '∫tan(u) du = −ln|cos(u)|',
  sec: '∫sec(u) du = ln|sec(u) + tan(u)|',
  csc: '∫csc(u) du = −ln|csc(u) + cot(u)|',
  cot: '∫cot(u) du = ln|sin(u)|',
  sinh: '∫sinh(u) du = cosh(u)',
  cosh: '∫cosh(u) du = sinh(u)',
  tanh: '∫tanh(u) du = ln(cosh(u))',
  exp: '∫e^u du = e^u',
  log: '∫ln(u) du = u·ln(u) − u (integration by parts)',
  ln: '∫ln(u) du = u·ln(u) − u (integration by parts)',
  sqrt: '∫√u du = (2/3)·u^(3/2) (power rule with n = 1/2)',
};

/**
 * Name the outermost integration rule for an integrand and explain it,
 * written for the given variable.
 */
function identifyIntegralRule(
  expr: ExpressionNode,
  variable: string,
): { readonly name: string; readonly explanation: string } {
  const v = variable;
  if (!containsVariable(expr, v)) {
    return {
      name: 'constant rule',
      explanation: `The integrand does not depend on ${v}, so ∫k d${v} = k·${v}.`,
    };
  }
  if (isSymbolNode(expr)) {
    return {
      name: 'power rule',
      explanation: `∫${v}^n d${v} = ${v}^(n+1)/(n+1) for n ≠ −1; here n = 1, giving ${v}²/2.`,
    };
  }
  if (isOperatorNode(expr)) {
    const [left, right] = expr.args;
    switch (expr.op) {
      case '+':
      case '-':
        return {
          name: 'sum rule',
          explanation: `Integration is linear: ∫(f ${expr.op === '+' ? '+' : '−'} g) d${v} = ∫f d${v} ${expr.op === '+' ? '+' : '−'} ∫g d${v}, so each term is integrated separately.`,
        };
      case '*':
        return !containsVariable(left, v) || !containsVariable(right, v)
          ? {
              name: 'constant multiple rule',
              explanation: `A constant factor moves outside the integral: ∫c·f d${v} = c·∫f d${v}.`,
            }
          : {
              name: 'integration by parts',
              explanation: `Both factors depend on ${v}, so integrate by parts: ∫u dv = u·v − ∫v du, choosing u by the LIATE order.`,
            };
      case '/':
        if (!containsVariable(right, v)) {
          return {
            name: 'constant multiple rule',
            explanation: `The denominator is constant: ∫f/c d${v} = (1/c)·∫f d${v}.`,
          };
        }
        if (!containsVariable(left, v) && isSymbolNode(right)) {
          return {
            name: 'logarithmic rule',
            explanation: `∫1/${v} d${v} = ln|${v}|, scaled by the constant numerator.`,
          };
        }
        return {
          name: 'rational-function techniques',
          explanation:
            'The variable appears in the denominator: use substitution or partial fractions.',
        };
      case '^':
        if (isSymbolNode(left) && left.name === v && !containsVariable(right, v)) {
          const minusOne = isConstantNode(right) && Number(right.value) === -1;
          return minusOne
            ? { name: 'logarithmic rule', explanation: `∫${v}^(−1) d${v} = ln|${v}|.` }
            : {
                name: 'power rule',
                explanation: `∫${v}^n d${v} = ${v}^(n+1)/(n+1) for every constant n ≠ −1.`,
              };
        }
        if (!containsVariable(left, v) && isSymbolNode(right) && right.name === v) {
          return {
            name: 'exponential rule',
            explanation: `For a constant base a > 0, a ≠ 1: ∫a^${v} d${v} = a^${v}/ln(a).`,
          };
        }
        return {
          name: 'substitution rule',
          explanation: `Substitute u for the inner expression so that the integrand becomes a standard form in u.`,
        };
      default:
        break;
    }
  }
  if (isFunctionNode(expr)) {
    const fn = String(expr.fn);
    const arg = expr.args[0];
    const standard = STANDARD_INTEGRALS[fn];
    if (standard && arg && isSymbolNode(arg) && arg.name === v) {
      return {
        name: `standard integral of ${fn}`,
        explanation: `${standard}, with u = ${v}.`,
      };
    }
    return {
      name: 'substitution rule',
      explanation: `Substitute u for the argument of ${fn} so that ∫f(g(${v}))·g′(${v}) d${v} = ∫f(u) du.`,
    };
  }
  return {
    name: 'integration rules',
    explanation: 'Apply the standard antiderivative rules to the integrand.',
  };
}

/** LaTeX for a polynomial, highest power first: zero terms dropped, a unit coefficient on a power prints as nothing or a leading minus, a negative term as subtraction. */
function polynomialLatex(coefficients: readonly number[], variable: string): string {
  const degree = coefficients.length - 1;
  let out = '';
  coefficients.forEach((coefficient, index) => {
    if (coefficient === 0) return;
    const power = degree - index;
    const magnitude = formatDecimal(Math.abs(coefficient));
    const base = power === 0 ? '' : power === 1 ? variable : `${variable}^{${power}}`;
    const term = `${power > 0 && magnitude === '1' ? '' : magnitude}${base}`;
    out =
      out === ''
        ? `${coefficient < 0 ? '-' : ''}${term}`
        : `${out} ${coefficient < 0 ? '-' : '+'} ${term}`;
  });
  return out === '' ? '0' : out;
}

/** Compact decimal formatting — no trailing zeros */
function formatDecimal(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(6).replace(/\.?0+$/, '');
}

// ============================================================================
// PUBLIC API
// ============================================================================

/**
 * Create a step solver instance
 */
export function createStepSolver(): StepSolver {
  return new StepSolver();
}

/**
 * Quick solve with steps
 *
 * @param problem - Problem text, e.g. `"x^2 - 4 = 0"`, `"d/dy x*y"`, `"lim x->0 sin(x)/x"`
 * @param type - Problem type; detected from the text when omitted
 * @param options - The variable and, for limits, the approach point
 */
export function solveWithSteps(
  problem: string,
  type?: ProblemType,
  options?: StepSolveOptions,
): StepSolution {
  const solver = createStepSolver();
  return solver.solve(problem, type, options);
}

// ============================================================================
// LIMITS WITH STEPS
// ============================================================================

/** Configuration for {@link limitWithSteps}. */
export interface LimitWithStepsConfig {
  /** The point the variable approaches */
  readonly point: LimitPoint;
  /** Approach direction (default: 'both') */
  readonly direction?: LimitDirection;
}

/** LaTeX for the approach point, with one-sided superscripts. */
function limitPointToLatex(point: LimitPoint, direction: LimitDirection): string {
  const base =
    point === 'infinity' ? '\\infty' : point === '-infinity' ? '-\\infty' : formatDecimal(point);
  if (direction === 'left') return `${base}^{-}`;
  if (direction === 'right') return `${base}^{+}`;
  return base;
}

/** Map a plain trace value param ('∞', '-∞', 'undefined', '2.5') to LaTeX. */
function limitValueLatex(value: string): string {
  if (value === '∞') return '\\infty';
  if (value === '-∞') return '-\\infty';
  if (value === 'undefined') return '\\text{undefined}';
  return value;
}

interface LimitStepText {
  readonly operation: string;
  readonly description: string;
  readonly explanation: string;
  readonly latex: string;
}

/**
 * English fallback text for a curated limit trace step. These strings mirror
 * the localized `solver.stepRules.<ruleId>` messages on the web layer — the
 * UI prefers the translation and falls back to these.
 */
function limitStepText(step: TraceStep, variable: string, lim: string): LimitStepText {
  const str = (key: string): string => String(step.params[key] ?? '');
  const beforeLatex = `${lim} ${astToLatex(step.before)}`;
  const afterLatex = `${lim} ${astToLatex(step.after)}`;

  switch (step.ruleId) {
    case 'limit.setup':
      return {
        operation: 'Setup',
        description: 'Set up the limit',
        explanation:
          `We evaluate the limit of the expression as ${str('variable')} approaches ${str('point')}` +
          (str('direction') === 'both' ? '' : ` from the ${str('direction')}`) +
          '.',
        latex: beforeLatex,
      };
    case 'limit.pattern':
      return {
        operation: 'Known limit',
        description: `Recognize the standard limit ${str('pattern')}`,
        explanation:
          `This is the well-known limit ${str('pattern')} → ${str('value')}. ` +
          'It is a standard result that can be cited directly (provable via the squeeze theorem or series expansion).',
        latex: `${beforeLatex} = ${limitValueLatex(str('value'))}`,
      };
    case 'limit.direct':
      return {
        operation: 'Substitute',
        description: 'Substitute the point directly',
        explanation: `The expression is defined and continuous at the point, so the limit equals the function value: ${str('value')}.`,
        latex: `${beforeLatex} = ${limitValueLatex(str('value'))}`,
      };
    case 'limit.indeterminate':
      return {
        operation: 'Indeterminate form',
        description: `Indeterminate form ${str('form')}`,
        explanation:
          `Direct substitution gives the indeterminate form ${str('form')}, which carries no information ` +
          'about the limit — further analysis is required.',
        latex:
          str('form') === '∞/∞'
            ? `${beforeLatex} \\to \\tfrac{\\infty}{\\infty}`
            : `${beforeLatex} \\to \\tfrac{0}{0}`,
      };
    case 'limit.simplify':
      return {
        operation: 'Simplify',
        description: 'Simplify the expression algebraically',
        explanation:
          'Algebraic simplification (cancelling common factors, combining terms) produces an equivalent ' +
          'expression whose limit is easier to evaluate.',
        latex: afterLatex,
      };
    case 'limit.lhopital':
      return {
        operation: "L'Hôpital's rule",
        description: "Apply L'Hôpital's rule",
        explanation:
          `Since the limit has the indeterminate form ${str('form')}, L'Hôpital's rule applies: ` +
          'the limit of f/g equals the limit of f′/g′ (when the latter exists).',
        latex: `${lim} \\frac{f(${variable})}{g(${variable})} = ${lim} \\frac{f'(${variable})}{g'(${variable})}`,
      };
    case 'limit.lhopitalDifferentiate':
      return {
        operation: 'Differentiate',
        description: `Differentiate numerator and denominator (step ${str('iteration')})`,
        explanation:
          'Differentiate the numerator and the denominator separately, then examine the limit of the new quotient.',
        latex: `${beforeLatex} = ${afterLatex}`,
      };
    case 'limit.lhopitalResult':
      return {
        operation: 'Evaluate',
        description: "L'Hôpital's rule yields the limit",
        explanation: `Substituting into the differentiated quotient gives ${str('value')}.`,
        latex: `${beforeLatex} = ${limitValueLatex(str('value'))}`,
      };
    case 'limit.series':
      return {
        operation: 'Series expansion',
        description: 'Expand numerator and denominator as Taylor series',
        explanation:
          `The leading term of the numerator has order ${str('numPower')} and the denominator order ${str('denPower')}. ` +
          'Comparing leading orders (after cancelling common factors) determines the limit.',
        latex: beforeLatex,
      };
    case 'limit.seriesResult':
      return {
        operation: 'Evaluate',
        description: 'Series comparison yields the limit',
        explanation: `The ratio of the leading series coefficients gives ${str('value')}.`,
        latex: `${beforeLatex} = ${limitValueLatex(str('value'))}`,
      };
    case 'limit.numerical':
      return {
        operation: 'Numerical approximation',
        description: 'Approach the point numerically',
        explanation:
          'Symbolic methods were inconclusive; the expression is evaluated at points progressively ' +
          'closer to the limit point to detect convergence.',
        latex: beforeLatex,
      };
    case 'limit.numericalResult':
      return {
        operation: 'Evaluate',
        description: 'Numerical approximation converged',
        explanation: `The sampled values converge to ${str('value')}.`,
        latex: `${beforeLatex} \\approx ${limitValueLatex(str('value'))}`,
      };
    default:
      return {
        operation: 'Step',
        description: step.ruleId,
        explanation: '',
        latex: afterLatex,
      };
  }
}

/**
 * Compute a limit with textbook-shaped, i18n-addressable steps.
 *
 * Runs {@link limit} with a fresh {@link TraceCollector}, curates the raw
 * trace (display-rule whitelist, no-op drop, simplify-run merge) and maps
 * each trace step to a {@link SolutionStep} with `\lim` LaTeX notation.
 *
 * @param expression - Expression source, e.g. `"sin(x)/x"`
 * @param variable - The limit variable, e.g. `"x"`
 * @param config - Approach point and optional direction
 *
 * @example
 * ```typescript
 * const solution = limitWithSteps('sin(x)/x', 'x', { point: 0 });
 * solution.answer; // { kind: 'finite', value: 1, method: 'pattern' }
 * solution.steps.map((s) => s.ruleId); // ['limit.setup', 'limit.pattern', 'limit.value']
 * ```
 */
export function limitWithSteps(
  expression: string,
  variable: string,
  config: LimitWithStepsConfig,
): StepSolution {
  const startTime = performance.now();
  const expr = parse(expression);
  const direction = config.direction ?? 'both';

  const trace = new TraceCollector();
  const result = limit(expr, variable, { point: config.point, direction, trace });
  const curated = curateTrace(trace.steps);

  const lim = `\\lim_{${variable} \\to ${limitPointToLatex(config.point, direction)}}`;

  let stepNumber = 0;
  const steps: SolutionStep[] = curated.map((traceStep) => {
    stepNumber += 1;
    const text = limitStepText(traceStep, variable, lim);
    return {
      stepNumber,
      from: traceStep.before,
      to: traceStep.after,
      operation: text.operation,
      description: text.description,
      explanation: text.explanation,
      category: StepCategory.Limit,
      latex: text.latex,
      ruleId: traceStep.ruleId,
      params: traceStep.params,
    };
  });

  stepNumber += 1;
  steps.push({
    stepNumber,
    from: expr,
    operation: 'Final Answer',
    category: StepCategory.FinalAnswer,
    ...limitFinalStep(result, `${lim} ${astToLatex(expr)}`, expr),
  });

  const endTime = performance.now();
  return {
    problem: expression,
    problemType: ProblemType.Limit,
    steps,
    answer: result,
    timeMs: endTime - startTime,
  };
}

/**
 * The kind-specific part of a limit's final answer step: `limit.value` for a finite limit,
 * `limit.infinite` for an infinite one, `limit.dne` when the one-sided limits disagree. An
 * undetermined limit has no rule id of its own, so its step carries the English text only.
 */
function limitFinalStep(
  result: LimitResult,
  limitLatex: string,
  expr: ExpressionNode,
): Pick<SolutionStep, 'to' | 'description' | 'explanation' | 'latex' | 'ruleId' | 'params'> {
  switch (result.kind) {
    case 'finite': {
      const value = formatTraceNumber(result.value);
      return {
        to: createConstantNode(result.value),
        description: `The limit is ${value}`,
        explanation: `Combining the steps above, the limit evaluates to ${value}.`,
        latex: `${limitLatex} = ${value}`,
        ruleId: 'limit.value',
        params: { value },
      };
    }
    case 'infinite': {
      const sign = result.sign > 0 ? '∞' : '-∞';
      return {
        to: createConstantNode(result.sign * Number.POSITIVE_INFINITY),
        description: 'The limit is infinite',
        explanation: `The expression grows without bound: the limit is ${sign}.`,
        latex: `${limitLatex} = ${result.sign > 0 ? '\\infty' : '-\\infty'}`,
        ruleId: 'limit.infinite',
        params: { sign },
      };
    }
    case 'dne':
      return {
        to: expr,
        description: 'The limit does not exist',
        explanation: 'The one-sided limits differ, so the two-sided limit does not exist.',
        latex: `${limitLatex} = \\text{DNE}`,
        ruleId: 'limit.dne',
        params: {},
      };
    case 'unknown':
      return {
        to: expr,
        description: 'The limit could not be determined',
        explanation:
          'Neither the symbolic methods nor numerical sampling reached a conclusion about this limit.',
        latex: `${limitLatex} \\text{ is undetermined}`,
      };
    default:
      return assertNever(result);
  }
}
