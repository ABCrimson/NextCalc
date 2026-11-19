/**
 * @nextcalc/math-engine/intent: the Line's reading of its input and its views (spec 3.9).
 * Not re-exported from the package root (see the tree-shaking note in src/index.ts). Each view lands with the
 * task that adds it. `intent/` may import producers; `verify/` never imports `intent/` (spec 3.2).
 */
export type { Classification, Intent, LineErrorCode, UnsupportedReason } from './classify';
export { classifyInput, LINE_ERROR_CODES, UNSUPPORTED_REASONS } from './classify';
export { compileFunction1D } from './compile';
export type { Rewrite, RewriteReason } from './normalize';
export { KNOWN_FUNCTIONS, normalizeLineInput, REWRITE_REASONS } from './normalize';
export type {
  GraphSpec,
  SerializedStep,
  ViewContext,
  ViewDisplay,
  ViewId,
  ViewResult,
  ViewSpec,
} from './views';
export {
  DERIVATIVE_VIEW,
  GRAPH_VIEW,
  LINE_WINDOW,
  ROOTS_VIEW,
  VALUE_VIEW,
  VIEW_IDS,
  VIEW_RANKS,
  VIEW_SPECS,
  viewsFor,
} from './views';
