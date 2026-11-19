/**
 * The Line's views (spec 3.9.3): each ViewSpec is a thin adapter that calls a producer and then its verifier.
 * VIEW_SPECS holds the value (Task 14), graph (Task 16), roots (Task 21) and derivative (Task 23) views in
 * rank order. The worker, not `run`, decides to withhold a view.
 */
import { evaluate } from '../parser/evaluator';
import { parse, parseRelationSystem } from '../parser/parser';
import { compileRelationField } from '../parser/relation';
import { type SolveResult, solve } from '../solver/solve';
import { differentiate } from '../symbolic/differentiate';
import { astToLatex, astToString } from '../symbolic/print';
import { simplify } from '../symbolic/simplify';
import {
  curateTrace,
  TraceCollector,
  type TraceParams,
  type TraceRuleId,
} from '../trace/step-trace';
import type { AngleUnit, Receipt, Verdict, Witness } from '../verify';
import {
  rootsClaimFromSolveResult,
  verifyDerivative,
  verifyGraphSamples,
  verifyRelationSamples,
  verifyRoots,
} from '../verify';
import { certifiedValue, verifyEvaluation } from '../verify/evaluation';
import { formatNumber } from '../verify/format';
import type { Intent } from './classify';
import { compileFunction1D } from './compile';

export const VIEW_IDS = ['value', 'exact', 'graph', 'roots', 'derivative', 'check'] as const;
export type ViewId = (typeof VIEW_IDS)[number];

export interface SerializedStep {
  readonly ruleId: TraceRuleId;
  readonly params: TraceParams;
  readonly beforeLatex: string; // astToLatex(step.before)
  readonly afterLatex: string; // astToLatex(step.after)
}

export type GraphSpec =
  | {
      readonly kind: 'function';
      readonly text: string;
      readonly variable: string;
      readonly window: readonly [number, number];
      readonly angleUnit: AngleUnit;
    }
  | {
      readonly kind: 'equation';
      readonly lhs: string;
      readonly rhs: string;
      readonly variable: string;
      readonly window: readonly [number, number];
      readonly angleUnit: AngleUnit;
    }
  | {
      readonly kind: 'relation';
      readonly text: string;
      readonly angleUnit: AngleUnit;
      readonly window: readonly [number, number];
      readonly yWindow: readonly [number, number];
    };
// No markers: a view cannot see its siblings. graph-view.tsx takes them as a prop (4.2).

export type ViewDisplay =
  | {
      readonly id: 'value';
      readonly plain: string;
      readonly latex: string;
      readonly exact?: string; // the certified value: '1/2'
      /** Present only when `plain` is rounded from `exact` (ruling 117): `≈`, else `=`. */
      readonly rounded?: true;
    }
  | { readonly id: 'exact'; readonly plain: string; readonly latex: string }
  | { readonly id: 'graph'; readonly spec: GraphSpec }
  | {
      readonly id: 'roots';
      readonly complete: boolean;
      readonly roots: ReadonlyArray<{
        readonly plain: string;
        readonly latex: string;
        readonly multiplicity?: number;
      }>;
    }
  | {
      readonly id: 'derivative';
      readonly variable: string;
      readonly plain: string;
      readonly latex: string;
    }
  | {
      readonly id: 'check';
      readonly equal: boolean;
      readonly witness?: Extract<Witness, { kind: 'point' }>;
    };

export interface ViewResult {
  readonly id: ViewId;
  readonly verdict: Verdict;
  readonly receipt: Receipt;
  readonly display: ViewDisplay;
  readonly steps?: readonly SerializedStep[]; // roots only, from curateTrace
  readonly elapsedMs: number;
}

export interface ViewContext {
  readonly angleUnit: AngleUnit;
  /** performance.now() value after which the view must stop and return a 'budget'-skipped receipt. */
  readonly softDeadlineAt: number;
  readonly now: () => number;
}

export interface ViewSpec {
  readonly id: ViewId;
  readonly rank: number; // ascending; ties broken by VIEW_IDS order
  applies(intent: Intent): boolean;
  /** null: the producer failed or produced nothing worth a view (the Line says nothing). */
  run(intent: Intent, ctx: ViewContext): ViewResult | null;
}

/** Spec 3.9.3's rank column (check 5, value 10, exact 15, graph 20, roots 30, derivative 40). */
export const VIEW_RANKS = {
  check: 5,
  value: 10,
  exact: 15,
  graph: 20,
  roots: 30,
  derivative: 40,
} as const satisfies Record<ViewId, number>;

/** The graph window, x and the relation yWindow alike, fixed in 2.0 (spec 3.9.3). */
export const LINE_WINDOW = [-10, 10] as const;

/** A plain decimal as LaTeX: formatNumber's e-notation becomes `m\times 10^{k}`, Infinity `\infty`. */
function decimalLatex(plain: string): string {
  if (plain === 'Infinity' || plain === '-Infinity') return plain.replace('Infinity', '\\infty');
  const m = /^(-?[0-9.]+)e([+-])([0-9]+)$/.exec(plain);
  if (m === null) return plain;
  return `${m[1] ?? ''}\\times 10^{${m[2] === '-' ? '-' : ''}${m[3] ?? ''}}`;
}

/**
 * The value view's display (spec 3.9.3 table, value row; spec:1162): a value proved by an exact
 * check shows what that check certified (the exact decimal and the fraction, or the table value and
 * the closed form), never the engine float, and is marked `rounded` exactly when that decimal is not
 * the exact value (ruling 117: a fraction with no terminating decimal, an irrational table value);
 * every other value shows the verified claim itself, with neither `exact` nor `rounded`. The LaTeX
 * is built from that plain string, never from the engine's constant printer, which rounds (1e-10
 * would print as 0).
 */
function valueDisplay(
  text: string,
  claimed: number,
  receipt: Receipt,
  angleUnit: AngleUnit,
): ViewDisplay {
  const exactPass =
    receipt.verdict === 'proved'
      ? receipt.checks.find((c) => c.status === 'pass' && c.strength === 'exact')
      : undefined;
  const id = exactPass?.checkId;
  const certified =
    id === 'value.exactRational' || id === 'value.specialAngle'
      ? certifiedValue(text, angleUnit, id)
      : null;
  if (certified === null) {
    const plain = formatNumber(claimed);
    return { id: 'value', plain, latex: decimalLatex(plain) };
  }
  return {
    id: 'value',
    plain: certified.plain,
    latex: decimalLatex(certified.plain),
    exact: certified.exact,
    ...(certified.rounded ? { rounded: true } : {}),
  };
}

/**
 * Value (rank 10, `number` intents; spec 3.9.3): the engine's evaluate() in the caller's angle unit
 * (the store's mode, ruling 103), checked by verifyEvaluation in the same unit. null when the
 * producer fails or gives no number. A run past its soft deadline still returns a result: the
 * verifier then gets budgetMs 0 and skips every check as `budget` (spec:1166), and the worker
 * withholds it.
 */
export const VALUE_VIEW: ViewSpec = {
  id: 'value',
  rank: VIEW_RANKS.value,
  applies: (intent) => intent.kind === 'number',
  run(intent, ctx) {
    if (intent.kind !== 'number') return null;
    const start = ctx.now();
    // evaluate() reads `angleMode` and ignores `mode` (engine-api DELTA), so only the unit is passed.
    const result = evaluate(intent.text, { angleMode: ctx.angleUnit });
    if (!result.success || typeof result.value !== 'number' || Number.isNaN(result.value)) {
      return null;
    }
    const claimed = result.value;
    const receipt = verifyEvaluation(intent.text, claimed, {
      angleUnit: ctx.angleUnit,
      now: ctx.now,
      budgetMs: Math.max(0, ctx.softDeadlineAt - ctx.now()),
    });
    return {
      id: 'value',
      verdict: receipt.verdict,
      receipt,
      display: valueDisplay(intent.text, claimed, receipt, ctx.angleUnit),
      elapsedMs: Math.max(0, ctx.now() - start),
    };
  },
};

/** A relation gets a Graph view only in exactly the variables x and y (spec:1156). */
const isGraphRelation = (variables: readonly string[]): boolean =>
  variables.length === 2 && variables.includes('x') && variables.includes('y');

/** spec:1164 and :1166: radians, the view's clock, and what is left of the soft deadline as the budget. */
const graphVerifyOptions = (ctx: ViewContext) =>
  ({
    angleUnit: 'rad',
    now: ctx.now,
    budgetMs: Math.max(0, ctx.softDeadlineAt - ctx.now()),
  }) as const;

/**
 * The Graph view (spec 3.9.3, :1156). Functions plot their text; an equation plots and verifies
 * F = (lhs) - (rhs), because neither `parse` nor mathjs reads `2x+3=7` as an expression; a relation
 * in x and y is checked by the signs of its field. Always radians (spec:1164). Returns null when the
 * producer cannot read the text, or for a relation chain (one `lhs op rhs` per view).
 */
export const GRAPH_VIEW: ViewSpec = {
  id: 'graph',
  rank: VIEW_RANKS.graph,
  applies(intent) {
    switch (intent.kind) {
      case 'function':
      case 'equation':
        return intent.params.length === 0;
      case 'relation':
        return isGraphRelation(intent.variables);
      default:
        return false;
    }
  },
  run(intent, ctx) {
    const start = ctx.now();
    const window = LINE_WINDOW;
    if (intent.kind === 'relation') {
      if (!isGraphRelation(intent.variables)) return null;
      let field: (x: number, y: number) => number;
      try {
        const relations = parseRelationSystem(intent.text);
        const [relation] = relations;
        if (relations.length !== 1 || relation === undefined) return null;
        field = compileRelationField(relation);
      } catch {
        return null;
      }
      const spec: GraphSpec = {
        kind: 'relation',
        text: intent.text,
        angleUnit: 'rad',
        window,
        yWindow: window,
      };
      const receipt = verifyRelationSamples(
        intent.text,
        window,
        window,
        field,
        graphVerifyOptions(ctx),
      );
      return {
        id: 'graph',
        verdict: receipt.verdict,
        receipt,
        display: { id: 'graph', spec },
        elapsedMs: ctx.now() - start,
      };
    }
    if (intent.kind !== 'function' && intent.kind !== 'equation') return null;
    if (intent.params.length > 0) return null;
    const text = intent.kind === 'function' ? intent.text : `(${intent.lhs}) - (${intent.rhs})`;
    let claimed: (x: number) => number;
    try {
      claimed = compileFunction1D(text, intent.variable, { angleMode: 'rad' });
    } catch {
      return null;
    }
    const spec: GraphSpec =
      intent.kind === 'function'
        ? { kind: 'function', text, variable: intent.variable, window, angleUnit: 'rad' }
        : {
            kind: 'equation',
            lhs: intent.lhs,
            rhs: intent.rhs,
            variable: intent.variable,
            window,
            angleUnit: 'rad',
          };
    const receipt = verifyGraphSamples(
      text,
      intent.variable,
      window,
      claimed,
      graphVerifyOptions(ctx),
    );
    return {
      id: 'graph',
      verdict: receipt.verdict,
      receipt,
      display: { id: 'graph', spec },
      elapsedMs: ctx.now() - start,
    };
  },
};

/** The equation the roots view solves, F = 0: a function's text, or `(lhs) - (rhs)` for an equation (spec:1157). */
function rootsInputOf(intent: Intent): { readonly F: string; readonly variable: string } | null {
  if (intent.kind === 'function' && intent.params.length === 0) {
    return { F: intent.text, variable: intent.variable };
  }
  if (intent.kind === 'equation' && intent.params.length === 0) {
    return { F: `(${intent.lhs}) - (${intent.rhs})`, variable: intent.variable };
  }
  return null;
}

type ShownRoot = Extract<ViewDisplay, { readonly id: 'roots' }>['roots'][number];

/**
 * What the roots view shows (spec:1157, 3.6.1): real roots in ascending order, each as its certified decimal
 * when the receipt has one (else the value as the receipt writes claims, roots.ts:131-137), with a
 * multiplicity only when certified; then the non-real roots in claim order. `latex` is the plain decimal:
 * astToLatex of a parsed decimal would round it (engine-api hazard "astToLatex constant formatting").
 */
function shownRoots(result: SolveResult, receipt: Receipt): ShownRoot[] {
  if (result.kind !== 'set') return [];
  const certified = receipt.certifiedRoots ?? [];
  const real: Array<{ readonly at: number; readonly root: ShownRoot }> = [];
  const nonReal: ShownRoot[] = [];
  for (const { value } of result.roots) {
    const re = typeof value === 'number' ? value : value.real;
    const im = typeof value === 'number' ? 0 : value.imag;
    if (im !== 0) {
      const imag = `${formatNumber(Math.abs(im))}i`;
      const plain =
        re === 0
          ? im < 0
            ? `-${imag}`
            : imag
          : `${formatNumber(re)} ${im < 0 ? '-' : '+'} ${imag}`;
      nonReal.push({ plain, latex: plain });
      continue;
    }
    const entry = certified.find((c) => c.value === re);
    const plain = entry?.decimal ?? formatNumber(re);
    real.push({
      at: re,
      root: {
        plain,
        latex: plain,
        ...(entry === undefined || entry.multiplicity === null
          ? {}
          : { multiplicity: entry.multiplicity }),
      },
    });
  }
  return [...real.sort((a, b) => a.at - b.at).map((r) => r.root), ...nonReal];
}

/**
 * The Roots view (spec 3.9.3, :1157): solves F = 0 with a trace and checks the claim with verifyRoots, in
 * radians (spec:1164) under what is left of the soft deadline (spec:1166). Returns null when solve throws,
 * answers every x, or finds nothing ("none found" is not an answer, spec:1145).
 */
export const ROOTS_VIEW: ViewSpec = {
  id: 'roots',
  rank: VIEW_RANKS.roots,
  applies: (intent) => rootsInputOf(intent) !== null,
  run(intent, ctx) {
    const input = rootsInputOf(intent);
    if (input === null) return null;
    const start = ctx.now();
    const trace = new TraceCollector();
    let result: SolveResult;
    try {
      result = solve(input.F, input.variable, { trace });
    } catch {
      return null; // the producer failed: the Line says nothing (spec:1145)
    }
    // Nothing worth a view: every x solves it, or an empty incomplete set ("none found", not "none exist").
    if (
      result.kind === 'allReals' ||
      (result.kind === 'set' && !result.complete && result.roots.length === 0)
    ) {
      return null;
    }
    // spec:1166: past the soft deadline budgetMs is 0, so verifyRoots skips every check `budget`.
    const receipt = verifyRoots(input.F, input.variable, rootsClaimFromSolveResult(result), {
      angleUnit: 'rad',
      now: ctx.now,
      budgetMs: Math.max(0, ctx.softDeadlineAt - ctx.now()),
    });
    return {
      id: 'roots',
      verdict: receipt.verdict,
      receipt,
      display: {
        id: 'roots',
        complete: result.kind === 'none' || result.complete,
        roots: shownRoots(result, receipt),
      },
      steps: curateTrace(trace.steps).map((step) => ({
        ruleId: step.ruleId,
        params: step.params,
        beforeLatex: astToLatex(step.before),
        afterLatex: astToLatex(step.after),
      })),
      elapsedMs: ctx.now() - start,
    };
  },
};

/**
 * The derivative view (spec 3.9.3 derivative row): the engine's d/dx, simplified, checked by verifyDerivative.
 * It displays exactly the string it verified (spec:1162): `plain` is the claim, `latex` is printed from it.
 * differentiate throws on %, floor, ceil, round and factorial, and simplify throws past 100 passes; a throw
 * means the producer has nothing to say, so the view is absent (spec:1145).
 */
export const DERIVATIVE_VIEW: ViewSpec = {
  id: 'derivative',
  rank: VIEW_RANKS.derivative,
  applies: (intent) => intent.kind === 'function',
  run(intent, ctx) {
    if (intent.kind !== 'function') return null;
    const start = ctx.now();
    let claim: string;
    let latex: string;
    try {
      claim = astToString(simplify(differentiate(parse(intent.text), intent.variable)));
      latex = astToLatex(parse(claim));
    } catch {
      return null;
    }
    const receipt = verifyDerivative(intent.text, claim, intent.variable, {
      angleUnit: 'rad',
      now: ctx.now,
      budgetMs: Math.max(0, ctx.softDeadlineAt - ctx.now()),
    });
    return {
      id: 'derivative',
      verdict: receipt.verdict,
      receipt,
      display: { id: 'derivative', variable: intent.variable, plain: claim, latex },
      elapsedMs: ctx.now() - start,
    };
  },
};

/** The registered views in rank order (spec 3.9.3); each S3 view task adds its constant. */
export const VIEW_SPECS: readonly ViewSpec[] = [
  VALUE_VIEW,
  GRAPH_VIEW,
  ROOTS_VIEW,
  DERIVATIVE_VIEW,
];

/**
 * The specs that apply to `intent`, in rank order, ties broken by VIEW_IDS order. `specs` defaults to
 * VIEW_SPECS; tests pass their own.
 */
export function viewsFor(
  intent: Intent,
  specs: readonly ViewSpec[] = VIEW_SPECS,
): readonly ViewSpec[] {
  return specs
    .filter((spec) => spec.applies(intent))
    .toSorted((a, b) => a.rank - b.rank || VIEW_IDS.indexOf(a.id) - VIEW_IDS.indexOf(b.id));
}
