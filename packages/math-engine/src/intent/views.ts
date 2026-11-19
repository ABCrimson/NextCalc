/**
 * The Line's views (spec 3.9.3): each ViewSpec is a thin adapter that calls a producer and then its verifier.
 * This file starts as the registry only; the value (Task 14), graph (Task 16), roots (Task 21) and derivative
 * (Task 23) views are appended to VIEW_SPECS in rank order. The worker, not `run`, decides to withhold a view.
 */
import type { TraceParams, TraceRuleId } from '../trace/step-trace';
import type { AngleUnit, Receipt, Verdict, Witness } from '../verify';
import type { Intent } from './classify';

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

/** Every view of 2.0 in rank order; each view task appends its constant (VALUE_VIEW, GRAPH_VIEW, ...). */
export const VIEW_SPECS: readonly ViewSpec[] = [];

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
