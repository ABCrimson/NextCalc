/**
 * Arbitrary-Model Regression (Desmos-style tilde fitting)
 *
 * Fits user-supplied models of the form `y1 ~ a*exp(b*x1)` to columnar data
 * using damped Levenberg-Marquardt with analytic Jacobians obtained from the
 * symbolic differentiation engine. The tilde is split in this module — it is
 * never fed to the expression parser (mathjs has no `~` operator).
 *
 * Honesty contract: a fit NEVER silently succeeds. `FitResult` is a
 * discriminated union whose failure arm carries an explicit status
 * ('invalid-model' | 'insufficient-data' | 'singular' | 'diverged'), and the
 * success arm reports 'converged' vs 'max-iterations' plus structured
 * warnings (dropped rows, parameters pinned at bounds, zero variance).
 *
 * @module stats/fit
 */

import { Matrix, solveLinearSystem } from '../matrix';
import {
  type EvaluationResult,
  type ExpressionNode,
  evaluate,
  extractVariables,
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isSymbolNode,
  isUnaryOperatorNode,
  parse,
} from '../parser';
import { differentiate, simplifyDerivative } from '../symbolic/differentiate';
import { mean, median } from './descriptive';
import { linearRegression } from './regression';

/** Valid column / parameter identifier (also mirrored by the web data table). */
const IDENTIFIER_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

/** Error codes produced by {@link parseTildeModel}. */
export type TildeModelErrorCode =
  | 'no-tilde'
  | 'multiple-tildes'
  | 'invalid-dependent'
  | 'parse-error'
  | 'no-parameters'
  | 'reserved-name-collision';

/** Successfully parsed tilde model (the `ok: true` arm of {@link ParsedModel}). */
export interface TildeModel {
  /** Column name on the left of the tilde (the dependent variable). */
  readonly dependent: string;
  /** Parsed AST of the right-hand side. */
  readonly rhsAst: ExpressionNode;
  /** Trimmed right-hand-side source text. */
  readonly rhsText: string;
  /** Free parameters to fit (symbols that are neither columns nor built-in constants), sorted. */
  readonly parameters: readonly string[];
  /** Data columns referenced on the right-hand side, sorted. */
  readonly regressors: readonly string[];
}

/**
 * Result of parsing a tilde model expression.
 * A discriminated union so UI callers can render error state without try/catch.
 */
export type ParsedModel =
  | ({ readonly ok: true } & TildeModel)
  | { readonly ok: false; readonly code: TildeModelErrorCode; readonly message: string };

/** All symbol names appearing in an AST, INCLUDING built-in constants
 *  (unlike {@link extractVariables}, which excludes them). Used to detect
 *  when a data column shares a name with a built-in constant. */
function collectAllSymbolNames(node: ExpressionNode): Set<string> {
  const names = new Set<string>();
  function traverse(n: ExpressionNode): void {
    if (isSymbolNode(n) && n.name) {
      names.add(n.name);
    } else if (n.args) {
      n.args.forEach(traverse);
    }
  }
  traverse(node);
  return names;
}

/**
 * Splits a tilde model like `y1 ~ a*exp(b*x1)` into dependent column,
 * right-hand-side AST, fit parameters and regressors.
 *
 * @param input - Full model text containing exactly one `~`
 * @param columns - Data column names; the LHS must be one of these
 */
export function parseTildeModel(input: string, columns: readonly string[]): ParsedModel {
  const parts = input.split('~');
  if (parts.length === 1) {
    return {
      ok: false,
      code: 'no-tilde',
      message: 'Model must contain a "~" separating the dependent column from the formula',
    };
  }
  if (parts.length > 2) {
    return {
      ok: false,
      code: 'multiple-tildes',
      message: 'Model must contain exactly one "~"',
    };
  }

  const dependent = (parts[0] ?? '').trim();
  const rhsText = (parts[1] ?? '').trim();

  if (!IDENTIFIER_PATTERN.test(dependent) || !columns.includes(dependent)) {
    return {
      ok: false,
      code: 'invalid-dependent',
      message: `Left side of "~" must be a data column (one of: ${columns.join(', ')})`,
    };
  }

  let rhsAst: ExpressionNode;
  try {
    rhsAst = parse(rhsText);
  } catch (error) {
    return {
      ok: false,
      code: 'parse-error',
      message: error instanceof Error ? error.message : `Failed to parse formula: ${rhsText}`,
    };
  }

  // extractVariables already excludes built-in constants (pi/π, e, tau/τ, phi/φ).
  const symbols = extractVariables(rhsAst);
  const columnSet = new Set(columns);
  const parameters = [...symbols].filter((s) => !columnSet.has(s)).sort();
  const regressors = [...symbols].filter((s) => columnSet.has(s)).sort();

  // A data column named e/pi/tau/phi is invisible to extractVariables (it
  // is excluded there as a built-in constant), so it would silently never
  // become a regressor and the constant's numeric value would be used in
  // its place for every row. Detect the collision explicitly instead of
  // letting the fit quietly ignore the column's actual data.
  const allSymbols = collectAllSymbolNames(rhsAst);
  const reservedCollisions = [...allSymbols]
    .filter((s) => !symbols.has(s) && columnSet.has(s))
    .sort();
  if (reservedCollisions.length > 0) {
    return {
      ok: false,
      code: 'reserved-name-collision',
      message: `Column name "${reservedCollisions[0]}" collides with a built-in constant (e, pi, tau, phi) and cannot be used on the right-hand side of "~" — rename the column`,
    };
  }

  if (parameters.length === 0) {
    return {
      ok: false,
      code: 'no-parameters',
      message: 'Formula has no free parameters to fit — every symbol is a data column',
    };
  }

  return { ok: true, dependent, rhsAst, rhsText, parameters, regressors };
}

/** Canned model families with prebaked formulas and smart initial guesses. */
export type CannedModelKind =
  | 'linear'
  | 'quadratic'
  | 'exponential'
  | 'logarithmic'
  | 'logistic'
  | 'sinusoidal';

/** Fallback letters tried, in order, when a canned model's hardcoded parameter
 *  letter collides with a data column name (e.g. the y-column renamed to 'b'). */
const PARAM_LETTER_FALLBACKS: readonly string[] = [
  'm',
  'a',
  'b',
  'c',
  'd',
  'k',
  'p',
  'q',
  'r',
  's',
  'u',
  'v',
  'w',
];

/**
 * Resolves a canned model's hardcoded parameter letter to one that doesn't
 * collide with a data column name or another parameter already placed in
 * this formula — otherwise `parseTildeModel` would silently reclassify the
 * colliding letter as a regressor instead of a fit parameter (see
 * buildCannedModel's honesty w.r.t. column-name collisions).
 */
function resolveParamLetter(
  preferred: string,
  reserved: ReadonlySet<string>,
  used: Set<string>,
): string {
  if (!reserved.has(preferred) && !used.has(preferred)) {
    used.add(preferred);
    return preferred;
  }
  for (const candidate of PARAM_LETTER_FALLBACKS) {
    if (!reserved.has(candidate) && !used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
  // Pathological: every fallback letter is also a column name. Suffix until unique.
  let n = 2;
  let candidate = `${preferred}${n}`;
  while (reserved.has(candidate) || used.has(candidate)) {
    n += 1;
    candidate = `${preferred}${n}`;
  }
  used.add(candidate);
  return candidate;
}

/** A canned model: its formula plus the recipe that seeds its parameters. */
export interface CannedModelSpec {
  /** Model string, e.g. `y1 ~ a*exp(b*x1)`. */
  readonly model: string;
  readonly kind: CannedModelKind;
  /** Maps each canonical parameter letter (`a`, `L`, `x0`, ...) to the letter actually used. */
  readonly letters: Readonly<Record<string, string>>;
}

/**
 * Builds a canned model family over the given columns together with its seed
 * recipe. Parameter letters are renamed away from `xColumn`/`yColumn` (and
 * from each other) when they would otherwise collide with a data column name.
 */
export function buildCannedModelSpec(
  kind: CannedModelKind,
  xColumn: string,
  yColumn: string,
): CannedModelSpec {
  const reserved = new Set([xColumn, yColumn]);
  const used = new Set<string>();
  const letters: Record<string, string> = {};
  const letter = (preferred: string): string => {
    const resolved = resolveParamLetter(preferred, reserved, used);
    letters[preferred] = resolved;
    return resolved;
  };
  const spec = (model: string): CannedModelSpec => ({ model, kind, letters });

  switch (kind) {
    case 'linear': {
      const m = letter('m');
      const b = letter('b');
      return spec(`${yColumn} ~ ${m}*${xColumn} + ${b}`);
    }
    case 'quadratic': {
      const a = letter('a');
      const b = letter('b');
      const c = letter('c');
      return spec(`${yColumn} ~ ${a}*${xColumn}^2 + ${b}*${xColumn} + ${c}`);
    }
    case 'exponential': {
      const a = letter('a');
      const b = letter('b');
      return spec(`${yColumn} ~ ${a}*exp(${b}*${xColumn})`);
    }
    case 'logarithmic': {
      const a = letter('a');
      const b = letter('b');
      return spec(`${yColumn} ~ ${a} + ${b}*ln(${xColumn})`);
    }
    case 'logistic': {
      const l = letter('L');
      const k = letter('k');
      const x0 = letter('x0');
      return spec(`${yColumn} ~ ${l}/(1 + exp(-${k}*(${xColumn} - ${x0})))`);
    }
    case 'sinusoidal': {
      const a = letter('a');
      const b = letter('b');
      const c = letter('c');
      const d = letter('d');
      return spec(`${yColumn} ~ ${a}*sin(${b}*${xColumn} + ${c}) + ${d}`);
    }
  }
}

/**
 * Builds the model string for a canned model family over the given columns.
 * Parameter letters are renamed away from `xColumn`/`yColumn` (and from each
 * other) when they would otherwise collide with a data column name.
 *
 * @example buildCannedModel('exponential', 'x1', 'y1') // 'y1 ~ a*exp(b*x1)'
 */
export function buildCannedModel(kind: CannedModelKind, xColumn: string, yColumn: string): string {
  return buildCannedModelSpec(kind, xColumn, yColumn).model;
}

/** Optional per-parameter box constraints. */
export interface ParameterBounds {
  readonly min?: number;
  readonly max?: number;
}

/** Options for {@link fitModel}. */
export interface FitOptions {
  /** Maximum Levenberg-Marquardt iterations (default 100). */
  readonly maxIterations?: number;
  /** Relative convergence tolerance on SSR decrease and step size (default 1e-10). */
  readonly tolerance?: number;
  /** Initial LM damping factor λ (default 1e-3). */
  readonly lambdaInit?: number;
  /** Per-parameter starting values; wins over the built-in smart seeds. */
  readonly initialGuess?: Readonly<Record<string, number>>;
  /** Per-parameter box bounds; trial steps are clamped and each parameter that ends pinned at a bound is warned. */
  readonly bounds?: Readonly<Record<string, ParameterBounds>>;
}

/**
 * Structured, translatable warning attached to a successful fit.
 * (Structured rather than plain strings so UIs can localize with ICU args.)
 */
export type FitWarning =
  | { readonly code: 'dropped-rows'; readonly count: number }
  | { readonly code: 'bound-hit'; readonly name: string }
  | { readonly code: 'zero-variance' };

/** Successful fit. */
export interface FitSuccess {
  readonly ok: true;
  /** Fitted parameter values keyed by parameter name. */
  readonly parameters: Record<string, number>;
  /** Asymptotic standard errors (omitted when JᵀJ is singular or n ≤ p). */
  readonly standardErrors?: Record<string, number>;
  /** Coefficient of determination in the original data space. */
  readonly r2: number;
  /** Root mean squared error √(SSR/n). */
  readonly rmse: number;
  /** Per-row residuals yᵢ − ŷᵢ (rows with non-finite inputs are excluded). */
  readonly residuals: number[];
  /** Per-row model predictions ŷᵢ. */
  readonly predicted: number[];
  /** LM iterations executed. */
  readonly iterations: number;
  /** 'converged' or 'max-iterations' — the latter is a visible caution, never silent. */
  readonly status: 'converged' | 'max-iterations';
  readonly warnings: FitWarning[];
  /** The parsed model that was fitted. */
  readonly model: TildeModel;
  /** Evaluates the fitted model at arbitrary regressor values (NaN on domain errors). */
  readonly predict: (vars: Record<string, number>) => number;
}

/** Failed fit — always carries an explicit machine-readable status. */
export interface FitFailure {
  readonly ok: false;
  readonly status: 'invalid-model' | 'insufficient-data' | 'singular' | 'diverged';
  readonly message: string;
  readonly issues?: string[];
}

/** Discriminated fit result: check `.ok` before reading fit statistics. */
export type FitResult = FitSuccess | FitFailure;

/**
 * Fallback solve for the damped normal equations: column-scales JᵀJ to unit
 * diagonal (Marquardt's original scaling), solves, then un-scales the result.
 * `solveLinearSystem`'s pivot tolerance (4096·max(m,n)·ε·max|aᵢⱼ|) is relative
 * to the largest entry of the whole matrix: it survives a uniform rescale but
 * not a per-parameter one, so a parameter whose column is tiny next to the
 * others falls below it. Used ONLY when the raw (unscaled) solve reports
 * singular — well-conditioned fits keep
 * their existing unscaled numeric path unchanged. Without this, well-posed
 * data whose regressor has a tiny physical magnitude (e.g. micrometers
 * stored as meters) can trip the solver's epsilon purely from unit choice,
 * misreporting an identifiable fit as "singular".
 */
function solveScaledFallback(
  jtj: readonly (readonly number[])[],
  jtr: readonly number[],
  lambda: number,
): number[] | null {
  const p = jtr.length;
  const scale = jtj.map((row, j) => {
    const diag = row[j] ?? 0;
    return diag > 0 ? Math.sqrt(diag) : 1;
  });
  const scaledJtj = jtj.map((row, j) => row.map((v, k) => v / ((scale[j] ?? 1) * (scale[k] ?? 1))));
  const dampedScaled = scaledJtj.map((row, j) => row.map((v, k) => (j === k ? v + lambda : v)));
  const scaledJtr = jtr.map((v, j) => v / (scale[j] ?? 1));
  const scaledDelta = solveLinearSystem(dampedScaled, scaledJtr);
  if (scaledDelta === null) return null;
  return Array.from({ length: p }, (_, j) => (scaledDelta[j] ?? 0) / (scale[j] ?? 1));
}

/** Coerces an evaluator result to a finite number, or null on any failure. */
function toFiniteNumber(result: EvaluationResult): number | null {
  if (!result.success) return null;
  const raw = result.value;
  const value = typeof raw === 'bigint' ? Number(raw) : raw;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** True when the AST contains a function call with the given name. */
function containsFunction(node: ExpressionNode, fn: string): boolean {
  if (isFunctionNode(node) && node.fn === fn) return true;
  return node.args?.some((arg) => containsFunction(arg, fn)) ?? false;
}

/** Largest absolute value in a non-empty array. */
function maxAbs(values: readonly number[]): number {
  let max = 0;
  for (const v of values) {
    const a = Math.abs(v);
    if (a > max) max = a;
  }
  return max;
}

/** Smallest value of an array (`Infinity` when empty). Loop-based: spreading a large column into `Math.min` overflows the call stack. */
function minOf(values: readonly number[]): number {
  let min = Number.POSITIVE_INFINITY;
  for (const v of values) {
    if (v < min) min = v;
  }
  return min;
}

/** Largest value of an array (`-Infinity` when empty). Loop-based, see {@link minOf}. */
function maxOf(values: readonly number[]): number {
  let max = Number.NEGATIVE_INFINITY;
  for (const v of values) {
    if (v > max) max = v;
  }
  return max;
}

/** How to seed a model: the canned family and where each canonical letter sits. */
interface SeedRecipe {
  readonly kind: CannedModelKind;
  readonly letters: Readonly<Record<string, string>>;
}

/** Removes all whitespace so formulas compare independent of spacing. */
function stripWhitespace(text: string): string {
  return text.replace(/\s+/g, '');
}

const CANNED_KINDS: readonly CannedModelKind[] = [
  'linear',
  'quadratic',
  'exponential',
  'logarithmic',
  'logistic',
  'sinusoidal',
];

/**
 * Recognises a model produced by {@link buildCannedModelSpec} (including its
 * renamed letters) by comparing the right-hand side text, so the seed recipe
 * follows the formula's shape instead of literal parameter names.
 */
function recognizeCannedModel(model: TildeModel): SeedRecipe | null {
  const xColumn = model.regressors[0];
  if (xColumn === undefined || model.regressors.length !== 1) return null;
  const target = stripWhitespace(model.rhsText);
  for (const kind of CANNED_KINDS) {
    const spec = buildCannedModelSpec(kind, xColumn, model.dependent);
    const rhs = spec.model.slice(spec.model.indexOf('~') + 1);
    if (stripWhitespace(rhs) === target) return { kind, letters: spec.letters };
  }
  return null;
}

/**
 * Name-based seed recipe for a free-typed model: the original canned letters
 * combined with the function the formula contains. It is only a guess about
 * the formula's shape, so {@link fitModel} keeps it only when it fits the
 * data better than the all-ones start.
 */
function heuristicRecipe(model: TildeModel): SeedRecipe | null {
  const names = new Set(model.parameters);
  const has = (...letters: string[]): boolean => letters.every((l) => names.has(l));
  const identity = (...letters: string[]): Record<string, string> =>
    Object.fromEntries(letters.map((l) => [l, l]));
  if (has('L', 'k', 'x0')) {
    return { kind: 'logistic', letters: identity('L', 'k', 'x0') };
  }
  if (has('a', 'b', 'c', 'd') && containsFunction(model.rhsAst, 'sin')) {
    return { kind: 'sinusoidal', letters: identity('a', 'b', 'c', 'd') };
  }
  if (has('a', 'b') && containsFunction(model.rhsAst, 'exp')) {
    return { kind: 'exponential', letters: identity('a', 'b') };
  }
  return null;
}

/**
 * Smart initial guesses for a seed recipe; every parameter defaults to 1 when
 * no heuristic applies.
 *
 * Note: the sinusoidal frequency seed b = 2π/(xMax − xMin) is a heuristic —
 * sinusoidal fits are strongly guess-sensitive; pass `initialGuess` when the
 * frequency is roughly known.
 */
function defaultSeeds(
  model: TildeModel,
  x: readonly number[] | null,
  y: readonly number[],
  recipe: SeedRecipe | null,
): Record<string, number> {
  const seeds: Record<string, number> = {};
  for (const p of model.parameters) seeds[p] = 1;
  if (recipe === null) return seeds;
  const at = (letter: string): string | undefined => recipe.letters[letter];
  const set = (letter: string, value: number): void => {
    const name = at(letter);
    if (name !== undefined) seeds[name] = value;
  };

  switch (recipe.kind) {
    case 'logistic': {
      // Logistic L/(1 + exp(-k*(x - x0)))
      set('L', 1.05 * maxOf(y));
      set('k', 1);
      set('x0', x && x.length > 0 ? median([...x]) : 0);
      break;
    }
    case 'sinusoidal': {
      // Sinusoidal a*sin(b*x + c) + d
      set('a', (maxOf(y) - minOf(y)) / 2 || 1);
      set('d', mean([...y]));
      set('c', 0);
      if (x && x.length > 1) {
        const xMax = maxOf(x);
        const xMin = minOf(x);
        set('b', xMax > xMin ? (2 * Math.PI) / (xMax - xMin) : 1);
      }
      break;
    }
    case 'exponential': {
      // Exponential-family a*exp(b*x): seed from log-linear regression when possible.
      let seeded = false;
      if (x && x.length >= 2 && y.every((v) => v > 0)) {
        try {
          const logFit = linearRegression([...x], y.map(Math.log));
          if (Number.isFinite(logFit.slope) && Number.isFinite(logFit.intercept)) {
            set('a', Math.exp(logFit.intercept));
            set('b', logFit.slope);
            seeded = true;
          }
        } catch {
          // degenerate x — fall through to the magnitude seed
        }
      }
      if (!seeded) {
        set('a', maxAbs(y) || 1);
        set('b', 0.1);
      }
      break;
    }
    default:
      break;
  }

  return seeds;
}

/** A compiled AST node: reads the shared scope and returns the node value (NaN on failure). */
type NodeFn = () => number;

/** Single-argument functions with a direct closure; anything else falls back to the evaluator. */
const UNARY_FUNCTIONS: Readonly<Record<string, (a: number) => number>> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  exp: Math.exp,
  log: Math.log,
  ln: Math.log,
  log10: Math.log10,
  log2: Math.log2,
  abs: Math.abs,
};

/**
 * Compiles an AST into a closure over a shared mutable scope so a fit
 * evaluates it without re-walking the tree, allocating a visitor or spreading
 * a variables record per data row. Semantics mirror `evaluate`: a failure
 * (division by zero, undefined symbol, evaluator error) yields NaN, which the
 * caller's finiteness check rejects. Node kinds without a direct closure
 * delegate to `evaluate` over the same scope.
 */
function compileNode(node: ExpressionNode, scope: Record<string, number>): NodeFn {
  const fallback: NodeFn = () => {
    const result = evaluate(node, { variables: scope });
    return result.success ? Number(result.value) : Number.NaN;
  };

  if (isConstantNode(node)) {
    const value = Number(node.value);
    return () => value;
  }
  if (isSymbolNode(node)) {
    const name = node.name;
    if (Object.hasOwn(scope, name)) return () => scope[name] ?? Number.NaN;
    switch (name) {
      case 'pi':
      case 'π':
        return () => Math.PI;
      case 'e':
        return () => Math.E;
      case 'tau':
      case 'τ':
        return () => 2 * Math.PI;
      default:
        return () => Number.NaN;
    }
  }
  if (isOperatorNode(node)) {
    const left = compileNode(node.args[0], scope);
    const right = compileNode(node.args[1], scope);
    switch (node.op) {
      case '+':
        return () => left() + right();
      case '-':
        return () => left() - right();
      case '*':
        return () => left() * right();
      case '/':
        return () => {
          const l = left();
          const r = right();
          return r === 0 ? Number.NaN : l / r;
        };
      case '^':
        return () => left() ** right();
      case '%':
        return () => left() % right();
      default:
        return fallback;
    }
  }
  if (isUnaryOperatorNode(node)) {
    const arg = compileNode(node.args[0], scope);
    switch (node.op) {
      case '-':
        return () => -arg();
      case '+':
        return () => arg();
      default:
        return fallback;
    }
  }
  if (isFunctionNode(node) && node.args.length === 1) {
    const fn = UNARY_FUNCTIONS[node.fn];
    const only = node.args[0];
    if (fn !== undefined && only !== undefined) {
      const arg = compileNode(only, scope);
      return () => fn(arg());
    }
  }
  return fallback;
}

/** One fully evaluated LM point: predictions, Jacobian and SSR. */
interface EvalPoint {
  readonly f: number[];
  readonly jacobian: number[][];
  readonly ssr: number;
}

/**
 * Fits `model` (tilde syntax) to columnar `data` with damped Levenberg-Marquardt.
 *
 * - Analytic Jacobians via symbolic differentiation (no finite differences).
 * - Rows containing non-finite values in any used column are dropped (warned).
 * - Trial steps are clamped to `options.bounds`; a parameter that ends at a
 *   bound is warned once.
 * - Never returns a silent bad fit: failures carry an explicit status, and a
 *   non-converged success is flagged 'max-iterations'.
 */
export function fitModel(
  data: Readonly<Record<string, readonly number[]>>,
  model: string,
  options?: FitOptions,
): FitResult {
  const columns = Object.keys(data);
  const parsed = parseTildeModel(model, columns);
  if (!parsed.ok) {
    return {
      ok: false,
      status: 'invalid-model',
      message: parsed.message,
      issues: [parsed.code],
    };
  }

  const maxIterations = options?.maxIterations ?? 100;
  const tolerance = options?.tolerance ?? 1e-10;
  let lambda = options?.lambdaInit ?? 1e-3;

  // Analytic Jacobian ASTs, computed once per parameter.
  const parameters = parsed.parameters;
  const p = parameters.length;
  let jacobianAsts: ExpressionNode[];
  try {
    jacobianAsts = parameters.map((name) => simplifyDerivative(differentiate(parsed.rhsAst, name)));
  } catch (error) {
    return {
      ok: false,
      status: 'invalid-model',
      message: `Model is not differentiable with respect to its parameters: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }

  // Assemble finite rows over the used columns. `rowCount` is the LONGEST
  // used column (not the shortest): a ragged tail beyond a shorter column is
  // missing data, not absent rows, and must fall into the same
  // finite-row check below so it is counted in the 'dropped-rows' warning
  // instead of being silently truncated away with no warning at all.
  const usedColumns = [parsed.dependent, ...parsed.regressors];
  const rowCount = maxOf(usedColumns.map((c) => data[c]?.length ?? 0));
  const rows: Record<string, number>[] = [];
  const y: number[] = [];
  for (let i = 0; i < rowCount; i++) {
    const row: Record<string, number> = {};
    let finite = true;
    for (const c of usedColumns) {
      const v = data[c]?.[i];
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        finite = false;
        break;
      }
      row[c] = v;
    }
    if (!finite) continue;
    rows.push(row);
    y.push(row[parsed.dependent] ?? Number.NaN);
  }

  const warnings: FitWarning[] = [];
  const dropped = rowCount - rows.length;
  if (dropped > 0) {
    warnings.push({ code: 'dropped-rows', count: dropped });
  }

  const n = rows.length;
  if (n <= p) {
    return {
      ok: false,
      status: 'insufficient-data',
      message: `Need more than ${p} finite data rows to fit ${p} parameter${p === 1 ? '' : 's'} (got ${n})`,
    };
  }

  const boundsFor = (name: string): ParameterBounds | undefined => options?.bounds?.[name];
  const clamp = (name: string, value: number): number => {
    const b = boundsFor(name);
    let v = value;
    if (b?.min !== undefined && v < b.min) v = b.min;
    if (b?.max !== undefined && v > b.max) v = b.max;
    return v;
  };

  // The model and its Jacobian compile once into closures over one mutable
  // scope; each evaluation rewrites the scope in place instead of walking the
  // ASTs and spreading a variables record per row.
  const scope: Record<string, number> = {};
  for (const c of usedColumns) scope[c] = 0;
  for (const name of parameters) scope[name] = 0;
  const modelFn = compileNode(parsed.rhsAst, scope);
  const jacobianFns = jacobianAsts.map((ast) => compileNode(ast, scope));

  /** Evaluates model + Jacobian at a parameter vector; string on failure. */
  const evalPoint = (vec: readonly number[]): EvalPoint | string => {
    parameters.forEach((name, j) => {
      scope[name] = vec[j] ?? Number.NaN;
    });
    const f: number[] = [];
    const jacobian: number[][] = [];
    let ssr = 0;
    for (let i = 0; i < n; i++) {
      const row = rows[i];
      if (row === undefined) continue;
      for (const c of usedColumns) scope[c] = row[c] ?? Number.NaN;
      const fi = modelFn();
      if (!Number.isFinite(fi)) {
        return `model evaluation failed at data row ${i + 1}`;
      }
      const grad: number[] = [];
      for (let j = 0; j < p; j++) {
        const gj = jacobianFns[j]?.() ?? Number.NaN;
        if (!Number.isFinite(gj)) {
          return `derivative with respect to "${parameters[j]}" failed at data row ${i + 1}`;
        }
        grad.push(gj);
      }
      f.push(fi);
      jacobian.push(grad);
      const r = (y[i] ?? Number.NaN) - fi;
      ssr += r * r;
    }
    return { f, jacobian, ssr };
  };

  const toParamRecord = (vec: readonly number[]): Record<string, number> => {
    const record: Record<string, number> = {};
    parameters.forEach((name, j) => {
      record[name] = vec[j] ?? Number.NaN;
    });
    return record;
  };

  // Initial parameter vector: user guess > smart seeds > 1, clamped into bounds.
  // A formula built by buildCannedModelSpec is recognised by shape (so renamed
  // letters still seed). For a free-typed model the name-based guess is kept
  // only when it fits the data better than the all-ones start.
  const firstRegressor = parsed.regressors[0];
  const xForSeeds =
    firstRegressor === undefined ? null : rows.map((row) => row[firstRegressor] ?? Number.NaN);
  const startVector = (recipe: SeedRecipe | null): number[] => {
    const seeds = defaultSeeds(parsed, xForSeeds, y, recipe);
    return parameters.map((name) => clamp(name, options?.initialGuess?.[name] ?? seeds[name] ?? 1));
  };
  const canned = recognizeCannedModel(parsed);
  let params = startVector(canned);
  if (canned === null) {
    const guess = heuristicRecipe(parsed);
    if (guess !== null) {
      const candidate = startVector(guess);
      const baseline = evalPoint(params);
      const trialStart = evalPoint(candidate);
      if (
        typeof trialStart !== 'string' &&
        (typeof baseline === 'string' || trialStart.ssr < baseline.ssr)
      ) {
        params = candidate;
      }
    }
  }

  let current = evalPoint(params);
  if (typeof current === 'string') {
    return {
      ok: false,
      status: 'diverged',
      message: `Model could not be evaluated at the initial guess: ${current}`,
    };
  }

  let iterations = 0;
  let status: 'converged' | 'max-iterations' = 'max-iterations';
  let consecutiveSingular = 0;
  // First-order test tolerance: cosine of the angle between the residual and
  // each Jacobian column. Scale-free, so units and magnitudes do not matter.
  const gradientTolerance = Math.sqrt(tolerance);
  // A residual this small relative to y is rounding noise, whose gradient
  // direction carries no information.
  const yNormSq = y.reduce((acc, v) => acc + v * v, 0);
  const residualFloor = tolerance * tolerance * yNormSq;

  for (let iter = 1; iter <= maxIterations; iter++) {
    iterations = iter;

    // Normal equations: (JᵀJ + λ·diag(JᵀJ))·δ = Jᵀr
    const jtj: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const jtr = new Array<number>(p).fill(0);
    for (let i = 0; i < n; i++) {
      const gradRow = current.jacobian[i];
      const fi = current.f[i];
      if (gradRow === undefined || fi === undefined) continue;
      const ri = (y[i] ?? Number.NaN) - fi;
      for (let j = 0; j < p; j++) {
        const gj = gradRow[j] ?? 0;
        jtr[j] = (jtr[j] ?? 0) + gj * ri;
        const jtjRow = jtj[j];
        if (jtjRow === undefined) continue;
        for (let k = j; k < p; k++) {
          jtjRow[k] = (jtjRow[k] ?? 0) + gj * (gradRow[k] ?? 0);
        }
      }
    }
    // Mirror the upper triangle.
    for (let j = 0; j < p; j++) {
      for (let k = 0; k < j; k++) {
        const upper = jtj[k]?.[j];
        const rowJ = jtj[j];
        if (rowJ !== undefined && upper !== undefined) rowJ[k] = upper;
      }
    }

    const damped = jtj.map((row, j) =>
      row.map((v, k) => (j === k ? v + lambda * Math.max(v, 1e-12) : v)),
    );

    const delta = solveLinearSystem(damped, jtr) ?? solveScaledFallback(jtj, jtr, lambda);
    if (delta === null) {
      consecutiveSingular += 1;
      if (consecutiveSingular >= 5) {
        return {
          ok: false,
          status: 'singular',
          message:
            'Normal equations are singular — parameters are likely not identifiable from this data (e.g. all x values identical or redundant parameters)',
        };
      }
      lambda = Math.min(lambda * 8, 1e14);
      continue;
    }
    consecutiveSingular = 0;

    // Stationarity at the current point: either the gradient JᵀR is
    // negligible against |J_j|·|r| for every column, or the residual itself
    // is at the rounding floor. A small SSR drop or step alone is not enough:
    // at a large damping λ both vanish far from the minimum.
    const currentSsr = current.ssr;
    const stationary =
      currentSsr <= residualFloor ||
      jtr.every(
        (g, j) => Math.abs(g) <= gradientTolerance * Math.sqrt((jtj[j]?.[j] ?? 0) * currentSsr),
      );

    // Trial step, clamped to bounds.
    const trial = params.map((v, j) => {
      const name = parameters[j];
      const stepped = v + (delta[j] ?? 0);
      return name === undefined ? stepped : clamp(name, stepped);
    });
    if (trial.some((v) => !Number.isFinite(v))) {
      lambda = Math.min(lambda * 8, 1e14);
      continue;
    }

    const stepTiny = trial.every(
      (v, j) =>
        Math.abs(v - (params[j] ?? 0)) <= tolerance * (Math.abs(params[j] ?? 0) + tolerance),
    );

    const trialPoint = evalPoint(trial);
    if (typeof trialPoint === 'string') {
      // Reject steps into non-evaluable territory; keep the last accepted point.
      lambda = Math.min(lambda * 8, 1e14);
      continue;
    }

    if (trialPoint.ssr <= current.ssr) {
      const ssrDrop = current.ssr - trialPoint.ssr;
      params = trial;
      current = trialPoint;
      lambda = Math.max(lambda * 0.3, 1e-14);
      if ((ssrDrop <= tolerance * (current.ssr + tolerance) || stepTiny) && stationary) {
        status = 'converged';
        break;
      }
    } else {
      lambda = Math.min(lambda * 8, 1e14);
      if (stepTiny && stationary) {
        // The proposed step is negligible, does not improve SSR, and the
        // gradient is flat: local minimum.
        status = 'converged';
        break;
      }
    }
  }

  // Fit statistics in the original data space.
  const ssr = current.ssr;
  const yMean = mean(y);
  let tss = 0;
  for (const yi of y) tss += (yi - yMean) ** 2;
  let r2: number;
  if (tss === 0) {
    r2 = 0;
    warnings.push({ code: 'zero-variance' });
  } else {
    r2 = 1 - ssr / tss;
  }
  const rmse = Math.sqrt(ssr / n);
  const predicted = [...current.f];
  const residuals = y.map((yi, i) => yi - (predicted[i] ?? Number.NaN));

  // A bound-hit warning describes the returned parameters: it is raised for
  // each parameter that ends pinned at a bound, not for rejected trial steps.
  const pinned: string[] = [];
  parameters.forEach((name, j) => {
    const bound = boundsFor(name);
    const value = params[j];
    if (bound === undefined || value === undefined) return;
    if (value === bound.min || value === bound.max) pinned.push(name);
  });
  for (const name of pinned.sort()) {
    warnings.push({ code: 'bound-hit', name });
  }

  // Asymptotic standard errors from (JᵀJ)⁻¹ · SSR/(n − p), when invertible.
  let standardErrors: Record<string, number> | undefined;
  if (n > p) {
    const jtj: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    for (let i = 0; i < n; i++) {
      const gradRow = current.jacobian[i];
      if (gradRow === undefined) continue;
      for (let j = 0; j < p; j++) {
        const jtjRow = jtj[j];
        if (jtjRow === undefined) continue;
        for (let k = 0; k < p; k++) {
          jtjRow[k] = (jtjRow[k] ?? 0) + (gradRow[j] ?? 0) * (gradRow[k] ?? 0);
        }
      }
    }
    const variance = ssr / (n - p);
    // Marquardt scaling: invert D⁻¹·JᵀJ·D⁻¹ (unit diagonal, so the pivot
    // threshold is scale-invariant) once, then unscale: Cov = D⁻¹·S⁻¹·D⁻¹·σ².
    const scale = jtj.map((row, j) => Math.sqrt(row[j] ?? 0));
    const errors: Record<string, number> = {};
    let invertible = scale.every((d) => d > 0 && Number.isFinite(d));
    if (invertible) {
      try {
        const scaled = new Matrix(
          jtj.map((row, j) => row.map((v, k) => v / ((scale[j] ?? 1) * (scale[k] ?? 1)))),
        ).inverse();
        for (let j = 0; j < p; j++) {
          const d = scale[j] ?? 1;
          const diag = scaled.get(j, j) / (d * d);
          const name = parameters[j];
          if (!(diag >= 0) || !Number.isFinite(diag) || name === undefined) {
            invertible = false;
            break;
          }
          errors[name] = Math.sqrt(diag * variance);
        }
      } catch {
        invertible = false;
      }
    }
    if (invertible) standardErrors = errors;
  }

  const finalParams = toParamRecord(params);
  const predict = (vars: Record<string, number>): number => {
    const result = evaluate(parsed.rhsAst, { variables: { ...vars, ...finalParams } });
    return toFiniteNumber(result) ?? Number.NaN;
  };

  return {
    ok: true,
    parameters: finalParams,
    ...(standardErrors !== undefined ? { standardErrors } : {}),
    r2,
    rmse,
    residuals,
    predicted,
    iterations,
    status,
    warnings,
    model: parsed,
    predict,
  };
}
