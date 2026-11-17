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
  createConstantNode,
  createOperatorNode,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isSymbolNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { extractVariables, parse } from '../parser/parser';
import { Complex, type Solution, solve } from '../solver/solve';
import {
  curateTrace,
  formatTraceNumber,
  TraceCollector,
  type TraceParams,
  type TraceRuleId,
  type TraceStep,
} from '../trace/step-trace';
import { differentiate } from './differentiate';
import { analyzeExpression } from './expression-tree';
import { astToString, integrate } from './integrate';
import { type LimitDirection, type LimitPoint, limit } from './limits';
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

/**
 * Complete solution with steps
 */
export interface StepSolution {
  /** Original problem */
  readonly problem: string;
  /** Problem type */
  readonly problemType: ProblemType;
  /** All solution steps */
  readonly steps: ReadonlyArray<SolutionStep>;
  /** Final answer */
  readonly answer: ExpressionNode | number | ReadonlyArray<Solution>;
  /** Total time (for performance tracking) */
  readonly timeMs?: number;
}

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

/** Does `node` (or any descendant) reference the variable? */
function containsVariable(node: ExpressionNode, variable: string): boolean {
  if (isSymbolNode(node)) return node.name === variable;
  if (node.args) {
    for (const arg of node.args) {
      if (containsVariable(arg, variable)) return true;
    }
  }
  return false;
}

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

/**
 * Sample offsets used for finite-difference degree detection. The extra
 * non-integer offsets let classification succeed for expressions with a
 * pole at an integer sample point (e.g. the LCD product of a rational
 * equation, which is undefined exactly at the excluded values).
 */
const SAMPLE_OFFSETS = [0, 0.1357, 0.2468] as const;

/**
 * Detect the degree / family of a polynomial-like residual expression.
 * The `expr` here is the LHS after moving everything to the left (LHS − RHS).
 *
 * @param checkRational - when false, skip the rational-equation check
 *   (used when reclassifying the already-multiplied LCD product, which may
 *   still contain division nodes symbolically but is polynomial numerically).
 */
function detectEquationType(
  expr: ExpressionNode,
  variable: string,
  checkRational = true,
): EquationType {
  const exprStr = astToString(expr);

  // Rational check runs first: a variable in a denominator makes the finite
  // difference sampling below unreliable (poles). Denominators containing
  // transcendental functions stay on the Newton path by design.
  if (
    checkRational &&
    hasVariableDenominator(expr, variable) &&
    !/\b(sin|cos|tan|exp|log|ln)\b/.test(exprStr)
  ) {
    return 'rational';
  }

  // Check for transcendental functions
  if (/\b(sin|cos|tan|asin|acos|atan|sinh|cosh|tanh)\b/.test(exprStr)) {
    return 'trigonometric';
  }
  if (/\bexp\b/.test(exprStr)) {
    return 'exponential';
  }
  if (/\b(log|ln|log10|log2)\b/.test(exprStr)) {
    return 'logarithmic';
  }

  // Polynomial degree detection by sampling. Retry with shifted sample
  // grids when a sample point is undefined (pole of a cancelled factor).
  for (const offset of SAMPLE_OFFSETS) {
    const type = classifyByFiniteDifferences(expr, variable, offset);
    if (type !== null) return type;
  }
  return 'transcendental';
}

/**
 * Relative tolerance for finite differences: a difference counts as zero
 * when it is within the floating rounding noise of the samples (64 ulps of
 * the largest sample magnitude).
 */
const FINITE_DIFFERENCE_REL_TOL = 64 * Number.EPSILON;

/**
 * Finite-difference polynomial degree classification on the uniform grid
 * `offset, offset+1, …, offset+4`. Returns null when any sample is
 * undefined (caller retries with a different offset).
 */
function classifyByFiniteDifferences(
  expr: ExpressionNode,
  variable: string,
  offset: number,
): EquationType | null {
  try {
    const c0 = evalAt(expr, variable, offset);
    const c1 = evalAt(expr, variable, offset + 1);
    const c2 = evalAt(expr, variable, offset + 2);
    const c3 = evalAt(expr, variable, offset + 3);
    const c4 = evalAt(expr, variable, offset + 4);

    if (c0 === null || c1 === null || c2 === null || c3 === null || c4 === null) {
      return null;
    }

    // Finite differences to detect degree
    const d1 = c1 - c0;
    const d2 = c2 - c1;
    const d3 = c3 - c2;
    const d4 = c4 - c3;

    // Second differences (for quadratic: constant second diff)
    const dd1 = d2 - d1;
    const dd2 = d3 - d2;
    const dd3 = d4 - d3;

    // Third differences (for cubic: constant third diff)
    const ddd1 = dd2 - dd1;
    const ddd2 = dd3 - dd2;

    // Tolerance relative to the sample magnitude, so scaling the equation
    // (1e-9·x² − 1e-9 = 0, 1e9·x² + 0.1x − 3 = 0) does not change its degree
    const tol =
      FINITE_DIFFERENCE_REL_TOL *
      Math.max(Math.abs(c0), Math.abs(c1), Math.abs(c2), Math.abs(c3), Math.abs(c4));

    if (Math.abs(d1) <= tol && Math.abs(d2) <= tol) return 'linear'; // constant
    if (Math.abs(dd1 - dd2) <= tol && Math.abs(dd1) > tol) return 'quadratic';
    if (Math.abs(ddd1 - ddd2) <= tol && Math.abs(ddd1) > tol) return 'cubic';
    if (Math.abs(ddd1) > tol) return 'higher-polynomial';

    // Fall-through: try linear
    if (Math.abs(dd1) <= tol) return 'linear';

    return 'transcendental';
  } catch {
    return null;
  }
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

/** Format a set of solutions as a joined LaTeX string */
function solutionsToLatex(solutions: ReadonlyArray<Solution>, variable: string): string {
  if (solutions.length === 0) return '\\text{No real solutions}';
  return solutions
    .map((s) => rootToLatex(s.value as number | { real: number; imag: number }, variable))
    .join(' \\;,\\quad ');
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
    if (problem.includes('=') && !problem.includes('d/d')) {
      return ProblemType.Equation;
    }
    if (problem.includes('d/d') || problem.includes('derivative')) {
      return ProblemType.Derivative;
    }
    if (/^\s*lim/.test(problem)) {
      return ProblemType.Limit;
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

    // — Parse LHS and RHS —
    const eqParts = problem.split('=').map((s) => s.trim());
    if (eqParts.length !== 2) throw new Error('Invalid equation format');
    const lhsStr = eqParts[0] ?? '';
    const rhsStr = eqParts[1] ?? '';
    const lhs = parse(lhsStr);
    const rhs = parse(rhsStr);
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
    const eqType = detectEquationType(simplified, variable);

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
    let solutions: ReadonlyArray<Solution>;

    switch (eqType) {
      case 'linear':
        solutions = this.solveLinearWithSteps(simplified, variable, steps, lhsStr, rhsStr);
        break;
      case 'quadratic':
        solutions = this.solveQuadraticWithSteps(simplified, variable, steps);
        break;
      case 'cubic':
        solutions = this.solveCubicWithSteps(simplified, variable, steps);
        break;
      case 'rational':
        solutions = this.solveRationalWithSteps(simplified, variable, steps);
        break;
      case 'trigonometric':
        solutions = this.solveTrigWithSteps(simplified, variable, steps, problem);
        break;
      default:
        solutions = this.solveNumericalWithSteps(simplified, variable, steps, eqType);
        break;
    }

    // Final answer step
    const finalLatex = solutionsToLatex(solutions, variable);
    const solutionsParam = solutions.map((s) => solutionValueToParam(s.value)).join(', ');
    steps.push(
      this.createStep(
        simplified,
        simplified,
        'Final Answer',
        solutions.length === 0
          ? 'No real solutions'
          : solutions.length === 1
            ? '1 solution found'
            : `${solutions.length} solutions found`,
        solutions.length === 0
          ? 'This equation has no real solutions.'
          : `The solution${solutions.length > 1 ? 's are' : ' is'}: ${finalLatex}`,
        StepCategory.FinalAnswer,
        finalLatex,
        solutions.length === 0
          ? { ruleId: 'answer.none' }
          : solutions.length === 1
            ? { ruleId: 'answer.single', params: { solution: solutionsParam, variable } }
            : {
                ruleId: 'answer.multiple',
                params: { count: solutions.length, solutions: solutionsParam, variable },
              },
      ),
    );

    return { problem, problemType: ProblemType.Equation, steps, answer: solutions };
  }

  // ---- Linear equation: ax + b = 0  →  x = -b/a ----

  private solveLinearWithSteps(
    expr: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
    _lhsStr: string,
    _rhsStr: string,
  ): ReadonlyArray<Solution> {
    // Extract a, b by evaluation
    const b = evalAt(expr, variable, 0);
    const ab = evalAt(expr, variable, 1);
    if (b === null || ab === null) {
      return this.solveNumericalWithSteps(expr, variable, steps, 'linear');
    }
    const a = ab - b;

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
        `${a} \\cdot ${variable} + \\left(${b}\\right) = 0`,
        {
          ruleId: 'linear.coefficients',
          params: { a: formatTraceNumber(a), b: formatTraceNumber(b), variable },
        },
      ),
    );

    if (Math.abs(a) < 1e-10) {
      // Degenerate case
      const noSol = Math.abs(b) > 1e-10;
      steps.push(
        this.createStep(
          expr,
          expr,
          'Degenerate',
          noSol ? 'No solutions' : 'All real numbers are solutions',
          noSol
            ? `The coefficient of ${variable} is 0 and the constant ${b} ≠ 0, so there is no solution.`
            : `Both coefficients are 0, so every value of ${variable} is a solution.`,
          StepCategory.FinalAnswer,
          noSol ? '\\text{No solution}' : `${variable} \\in \\mathbb{R}`,
          noSol
            ? { ruleId: 'linear.noSolution', params: { b: formatTraceNumber(b) } }
            : { ruleId: 'linear.allReals' },
        ),
      );
      return solve(expr, variable);
    }

    // Step: isolate the variable term
    steps.push(
      this.createStep(
        expr,
        expr,
        'Isolate',
        `Isolate the ${variable} term`,
        `Subtract the constant term from both sides: ${a} ${variable} = ${-b}.`,
        StepCategory.Isolation,
        `${a} ${variable} = ${-b}`,
        {
          ruleId: 'linear.isolate',
          params: { a: formatTraceNumber(a), negB: formatTraceNumber(-b), variable },
        },
      ),
    );

    // Step: divide by coefficient
    const xVal = -b / a;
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

    return [{ value: xVal, multiplicity: 1 }];
  }

  // ---- Quadratic equation: ax² + bx + c = 0 ----

  private solveQuadraticWithSteps(
    expr: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
  ): ReadonlyArray<Solution> {
    // Extract a, b, c by evaluation
    const c = evalAt(expr, variable, 0);
    const v1 = evalAt(expr, variable, 1);
    const v2 = evalAt(expr, variable, 2);
    if (c === null || v1 === null || v2 === null) {
      return this.solveNumericalWithSteps(expr, variable, steps, 'quadratic');
    }
    const a = (v2 + c - 2 * v1) / 2;
    const b = v1 - c - a;

    // Step: identify coefficients
    const aStr = formatCoeff(a);
    const bStr = formatCoeff(b);
    const cStr = formatCoeff(c);
    steps.push(
      this.createStep(
        expr,
        expr,
        'Identify coefficients',
        'Extract quadratic coefficients a, b, c',
        `The equation is in standard form a${variable}² + b${variable} + c = 0. ` +
          `Here a = ${a}, b = ${b}, c = ${c}.`,
        StepCategory.Identification,
        `${aStr}${variable}^{2} ${b >= 0 ? '+' : ''} ${bStr}${variable} ${c >= 0 ? '+' : ''} ${cStr} = 0`,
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

    // Step: try factoring (integer roots only)
    const discriminant = b * b - 4 * a * c;
    const sqrtD = Math.sqrt(Math.max(0, discriminant));
    const root1 = (-b + sqrtD) / (2 * a);
    const root2 = (-b - sqrtD) / (2 * a);
    const canFactor = discriminant >= 0 && Math.abs(sqrtD - Math.round(sqrtD)) < 1e-9;

    if (canFactor) {
      const r1 = Math.round(root1 * 1e9) / 1e9;
      const r2 = Math.round(root2 * 1e9) / 1e9;

      // Show factoring step
      const f1Latex = `\\left(${variable} ${r1 <= 0 ? '+' : '-'} ${Math.abs(r1)}\\right)`;
      const f2Latex =
        r1 === r2 ? `^{2}` : `\\left(${variable} ${r2 <= 0 ? '+' : '-'} ${Math.abs(r2)}\\right)`;
      const aPrefix = a !== 1 ? `${a} \\cdot ` : '';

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

      const solutions: Solution[] =
        r1 === r2
          ? [{ value: r1, multiplicity: 2 }]
          : [
              { value: r1, multiplicity: 1 },
              { value: r2, multiplicity: 1 },
            ];
      return solutions;
    }

    // Cannot factor nicely → use the quadratic formula
    steps.push(
      this.createStep(
        expr,
        expr,
        'Quadratic Formula',
        'Apply the quadratic formula',
        `Since the discriminant Δ = b² − 4ac = (${b})² − 4·(${a})·(${c}) = ${discriminant} ` +
          `${discriminant >= 0 ? 'is non-negative, the formula gives real solutions' : 'is negative, the solutions are complex'}.`,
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

    if (discriminant >= 0) {
      const sqrtVal = Math.sqrt(discriminant);
      const r1exact = (-b + sqrtVal) / (2 * a);
      const r2exact = (-b - sqrtVal) / (2 * a);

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

      if (Math.abs(r1exact - r2exact) < 1e-10) {
        return [{ value: r1exact, multiplicity: 2 }];
      }
      return [
        { value: r1exact, multiplicity: 1 },
        { value: r2exact, multiplicity: 1 },
      ];
    }

    // Complex roots
    const realPart = -b / (2 * a);
    const imagPart = Math.sqrt(-discriminant) / (2 * a);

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

    return [
      { value: new Complex(realPart, imagPart), multiplicity: 1 },
      { value: new Complex(realPart, -imagPart), multiplicity: 1 },
    ];
  }

  // ---- Cubic equation  ----

  private solveCubicWithSteps(
    expr: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
  ): ReadonlyArray<Solution> {
    // Extract coefficients a, b, c, d from ax³ + bx² + cx + d = 0
    const d = evalAt(expr, variable, 0);
    const v1 = evalAt(expr, variable, 1);
    const v2 = evalAt(expr, variable, 2);
    const v3 = evalAt(expr, variable, 3);

    if (d === null || v1 === null || v2 === null || v3 === null) {
      return this.solveNumericalWithSteps(expr, variable, steps, 'cubic');
    }

    const a = (v3 - 3 * v2 + 3 * v1 - d) / 6;
    const b = (v2 - 2 * v1 + d) / 2 - 3 * a;
    const c = v1 - d - a - b;

    steps.push(
      this.createStep(
        expr,
        expr,
        'Identify coefficients',
        'Extract cubic coefficients a, b, c, d',
        `The equation is in standard form a${variable}³ + b${variable}² + c${variable} + d = 0 ` +
          `with a = ${formatDecimal(a)}, b = ${formatDecimal(b)}, c = ${formatDecimal(c)}, d = ${formatDecimal(d)}.`,
        StepCategory.Identification,
        `${formatCoeff(a)}${variable}^{3} + ${formatCoeff(b)}${variable}^{2} + ${formatCoeff(c)}${variable} + ${formatDecimal(d)} = 0`,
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
        `t^3 + ${formatDecimal(p)} \\cdot t + ${formatDecimal(q)} = 0`,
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

    // Cardano's discriminant Δ = −4p³ − 27q²
    const delta = -4 * p * p * p - 27 * q * q;

    steps.push(
      this.createStep(
        expr,
        expr,
        'Discriminant',
        'Compute the cubic discriminant',
        `Δ = −4p³ − 27q² = ${formatDecimal(delta)}. ` +
          (delta > 0
            ? 'Since Δ > 0, the cubic has three distinct real roots.'
            : delta === 0
              ? 'Since Δ = 0, the cubic has a repeated root.'
              : 'Since Δ < 0, the cubic has one real root and two complex conjugate roots.'),
        StepCategory.Identification,
        `\\Delta = -4p^3 - 27q^2 = ${formatDecimal(delta)}`,
        { ruleId: 'cubic.discriminant', params: { delta: formatTraceNumber(delta) } },
      ),
    );

    // Delegate numerical computation to the solver for exact values
    const solutions = solve(expr, variable);

    const solutionLatex = solutions
      .map((s, i) => rootToLatex(s.value, `${variable}_{${i + 1}}`))
      .join(', \\quad ');

    steps.push(
      this.createStep(
        expr,
        expr,
        'Compute roots',
        'Solve for the roots numerically',
        `Applying Cardano's formula and back-substituting gives the roots: ` +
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

    return solutions;
  }

  // ---- Rational equation: clear denominators, delegate, check extraneous ----

  private solveRationalWithSteps(
    expr: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
  ): ReadonlyArray<Solution> {
    const denominators = collectVariableDenominators(expr, variable);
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

    // Best-effort cancelled form for display and delegation. Correctness
    // does not depend on symbolic cancellation: the delegated solvers work
    // numerically via sampling, which is valid wherever the product is
    // defined (it extends continuously across the cleared poles).
    let cleared: ExpressionNode = product;
    try {
      const simplified = simplify(expand(product));
      if (!hasVariableDenominator(simplified, variable)) {
        cleared = simplified;
      }
    } catch {
      // keep the raw product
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
    // product may still contain division nodes symbolically even though it
    // is polynomial numerically) and delegate to the matching step solver.
    const clearedType = detectEquationType(cleared, variable, false);

    let candidates: ReadonlyArray<Solution>;
    switch (clearedType) {
      case 'linear':
        candidates = this.solveLinearWithSteps(cleared, variable, steps, '', '');
        break;
      case 'quadratic':
        candidates = this.solveQuadraticWithSteps(cleared, variable, steps);
        break;
      case 'cubic':
        candidates = this.solveCubicWithSteps(cleared, variable, steps);
        break;
      default:
        candidates = this.solveNumericalWithSteps(cleared, variable, steps, clearedType);
        break;
    }

    // Extraneous-root check: evaluate every original denominator at each
    // candidate; roots that zero a denominator are outside the domain.
    const kept: Solution[] = [];
    for (const candidate of candidates) {
      if (typeof candidate.value !== 'number') {
        kept.push(candidate);
        continue;
      }
      const rootValue = candidate.value;
      const zeroedDenominator = denominators.some((d) => {
        const denomValue = evalAt(d, variable, rootValue);
        return denomValue !== null && Math.abs(denomValue) < 1e-9;
      });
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
        kept.length === candidates.length
          ? `All ${candidates.length === 1 ? 'candidate satisfies' : 'candidates satisfy'} the domain restrictions — none are extraneous.`
          : `${kept.length} of ${candidates.length} candidate${candidates.length === 1 ? '' : 's'} satisfy the domain restrictions; the rest are extraneous.`,
        StepCategory.Evaluation,
        kept.length === 0 ? '\\text{No valid solutions remain}' : solutionsToLatex(kept, variable),
        { ruleId: 'rational.checkExtraneous', params: { kept: kept.length } },
      ),
    );

    return kept;
  }

  // ---- Trigonometric equation ----

  private solveTrigWithSteps(
    expr: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
    _originalProblem: string,
  ): ReadonlyArray<Solution> {
    const exprStr = astToString(expr);

    // Identify the primary trig function present
    const trigMatch = exprStr.match(/\b(sin|cos|tan)\b/);
    const trigFn = trigMatch ? trigMatch[1] : 'sin';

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
        { ruleId: 'trig.identify', params: { fn: trigFn ?? 'sin', variable } },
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
        { ruleId: 'trig.isolate', params: { fn: trigFn ?? 'sin', variable } },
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
        { ruleId: 'trig.inverse', params: { fn: trigFn ?? 'sin', variable } },
      ),
    );

    // Numerical principal solution
    const solutions = solve(expr, variable);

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

    return solutions;
  }

  // ---- Numerical fallback ----

  private solveNumericalWithSteps(
    expr: ExpressionNode,
    variable: string,
    steps: SolutionStep[],
    eqType: string,
  ): ReadonlyArray<Solution> {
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
    let solutions: ReadonlyArray<Solution>;
    let iterations: string | number = '≤ 100';
    try {
      const trace = new TraceCollector();
      solutions = solve(expr, variable, { trace });
      const converged = trace.steps.find((s) => s.ruleId === 'numeric.converged');
      const traceIterations = converged?.params['iterations'];
      if (traceIterations !== undefined) iterations = traceIterations;
    } catch {
      steps.push(
        this.createStep(
          expr,
          expr,
          'No convergence',
          'Newton-Raphson did not converge',
          'The Newton-Raphson iteration did not converge for the default initial guess. ' +
            'The equation may have no real solution near the starting point.',
          StepCategory.Evaluation,
          '\\text{No convergence}',
          { ruleId: 'numeric.failed' },
        ),
      );
      return [];
    }

    const numLatex =
      solutions.length > 0
        ? solutions.map((s) => rootToLatex(s.value, variable)).join(', \\quad ')
        : '\\text{No convergence}';

    steps.push(
      this.createStep(
        expr,
        expr,
        'Converged',
        'Newton-Raphson converged to a solution',
        solutions.length > 0
          ? `The iteration converged in under 100 steps. ` +
              `Solutions: ${solutions.map((s) => rootToLatex(s.value, variable)).join(', ')}.`
          : 'The Newton-Raphson iteration did not converge for the default initial guess.',
        StepCategory.Evaluation,
        numLatex,
        {
          ruleId: 'numeric.converged',
          params: {
            solutions: solutions.map((s) => solutionValueToParam(s.value)).join(', '),
            iterations,
          },
        },
      ),
    );

    return solutions;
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
      cubic: `A cubic equation has exactly 1 or 3 real solutions. We use the Tschirnhaus-Vieta substitution to convert it to a depressed cubic and apply Cardano's formula.`,
      'higher-polynomial': `Higher-degree polynomial equations are solved numerically using Newton-Raphson iteration.`,
      rational: `The unknown appears in a denominator. We record the domain restrictions (denominators must not be zero), multiply both sides by the denominators to clear the fractions, solve the resulting polynomial equation, and check every candidate root against the restrictions to exclude extraneous solutions.`,
      trigonometric: `Trigonometric equations are solved by isolating the trig function, computing the principal value using the inverse function, and then applying the appropriate periodicity formula.`,
      exponential: `Exponential equations are solved by taking the natural logarithm of both sides.`,
      logarithmic: `Logarithmic equations are solved by exponentiating both sides with the appropriate base.`,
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

/** Format a coefficient for LaTeX: omit 1, show −1 as − */
function formatCoeff(n: number): string {
  if (n === 1) return '';
  if (n === -1) return '-';
  return formatDecimal(n);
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
 * solution.answer; // 1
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

  // Final answer step — limit.value | limit.infinite | limit.dne
  const exprLatex = astToLatex(expr);
  let finalRuleId: TraceRuleId;
  let finalParams: TraceParams;
  let valueLatex: string;
  let description: string;
  let explanation: string;
  let answer: number;

  if (result.value === 'infinity' || result.value === '-infinity') {
    const sign = result.value === 'infinity' ? '∞' : '-∞';
    finalRuleId = 'limit.infinite';
    finalParams = { sign };
    valueLatex = result.value === 'infinity' ? '\\infty' : '-\\infty';
    description = 'The limit is infinite';
    explanation = `The expression grows without bound: the limit is ${sign}.`;
    answer = result.value === 'infinity' ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  } else if (typeof result.value === 'number') {
    const valueParam = formatTraceNumber(result.value);
    finalRuleId = 'limit.value';
    finalParams = { value: valueParam };
    valueLatex = valueParam;
    description = `The limit is ${valueParam}`;
    explanation = `Combining the steps above, the limit evaluates to ${valueParam}.`;
    answer = result.value;
  } else {
    finalRuleId = 'limit.dne';
    finalParams = {};
    valueLatex = '\\text{DNE}';
    description = 'The limit does not exist';
    explanation =
      'No finite or infinite limit could be established — the limit does not exist (or could not be determined).';
    answer = Number.NaN;
  }

  stepNumber += 1;
  steps.push({
    stepNumber,
    from: expr,
    to: createConstantNode(answer),
    operation: 'Final Answer',
    description,
    explanation,
    category: StepCategory.FinalAnswer,
    latex: `${lim} ${exprLatex} = ${valueLatex}`,
    ruleId: finalRuleId,
    params: finalParams,
  });

  const endTime = performance.now();
  return {
    problem: expression,
    problemType: ProblemType.Limit,
    steps,
    answer,
    timeMs: endTime - startTime,
  };
}
