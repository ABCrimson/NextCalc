'use client';

import { astToLatex, evaluate } from '@nextcalc/math-engine';
import type { SolutionStep } from '@nextcalc/math-engine/symbolic';
import { AlertCircle, Check, ChevronDown, ChevronUp, Copy, Info, ListOrdered } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AnalysisFunction } from '@/components/plots/PlotAnalysisPanel';

const PlotAnalysisPanel = dynamic(
  () =>
    import('@/components/plots/PlotAnalysisPanel').then((m) => ({ default: m.PlotAnalysisPanel })),
  { ssr: false, loading: () => <div className="h-64 bg-muted rounded-xl" /> },
);

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MathRenderer } from '@/components/ui/math-renderer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useHidePresenceKey } from '@/lib/hooks/use-hide-presence-key';
import { cn } from '@/lib/utils';

// ============================================================================
// STEP DISPLAY TYPES — mirrors the solver-panel pattern
// ============================================================================

/** Category badge color mapping (same palette as SolverPanel) */
type StepCategoryStyle = {
  readonly bg: string;
  readonly text: string;
  readonly border: string;
};

/**
 * A rendered solution step ready for display.
 * The `latex` field is what gets passed to MathRenderer.
 */
interface RenderedStep {
  readonly stepNumber: number;
  readonly description: string;
  readonly explanation: string;
  readonly operation: string;
  readonly category: string;
  readonly latex: string;
}

// ============================================================================
// CONSTANTS
// ============================================================================

/** Step category → visual style mapping — identical to SolverPanel */
const CATEGORY_STYLES = {
  Identification: {
    bg: 'bg-sky-500/10',
    text: 'text-sky-700 dark:text-sky-300',
    border: 'border-sky-500/30',
  },
  Simplification: {
    bg: 'bg-blue-500/10',
    text: 'text-blue-700 dark:text-blue-300',
    border: 'border-blue-500/30',
  },
  Differentiation: {
    bg: 'bg-violet-500/10',
    text: 'text-violet-700 dark:text-violet-300',
    border: 'border-violet-500/30',
  },
  Integration: {
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-500/30',
  },
  Rearrangement: {
    bg: 'bg-amber-500/10',
    text: 'text-amber-700 dark:text-amber-300',
    border: 'border-amber-500/30',
  },
  Isolation: {
    bg: 'bg-yellow-500/10',
    text: 'text-yellow-700 dark:text-yellow-300',
    border: 'border-yellow-500/30',
  },
  Factorization: {
    bg: 'bg-pink-500/10',
    text: 'text-pink-700 dark:text-pink-300',
    border: 'border-pink-500/30',
  },
  Formula: {
    bg: 'bg-indigo-500/10',
    text: 'text-indigo-700 dark:text-indigo-300',
    border: 'border-indigo-500/30',
  },
  Substitution: {
    bg: 'bg-teal-500/10',
    text: 'text-teal-700 dark:text-teal-300',
    border: 'border-teal-500/30',
  },
  Expansion: {
    bg: 'bg-orange-500/10',
    text: 'text-orange-700 dark:text-orange-300',
    border: 'border-orange-500/30',
  },
  Identity: {
    bg: 'bg-muted',
    text: 'text-muted-foreground',
    border: 'border-border',
  },
  FinalAnswer: {
    bg: 'bg-primary/10',
    text: 'text-primary',
    border: 'border-primary/30',
  },
  Evaluation: {
    bg: 'bg-cyan-500/10',
    text: 'text-cyan-700 dark:text-cyan-300',
    border: 'border-cyan-500/30',
  },
} satisfies Record<string, StepCategoryStyle>;

type KnownCategory = keyof typeof CATEGORY_STYLES;

function isKnownCategory(category: string): category is KnownCategory {
  return Object.hasOwn(CATEGORY_STYLES, category);
}

const DEFAULT_CATEGORY_STYLE: StepCategoryStyle = {
  bg: 'bg-muted',
  text: 'text-muted-foreground',
  border: 'border-border',
};

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

/** Step category badge */
function CategoryBadge({ category }: { category: string }) {
  const t = useTranslations('symbolicPanel');
  const known = isKnownCategory(category);
  const style = known ? CATEGORY_STYLES[category] : DEFAULT_CATEGORY_STYLE;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold border',
        style.bg,
        style.text,
        style.border,
      )}
    >
      {t(known ? `category.${category}` : 'category.Default')}
    </span>
  );
}

interface StepCardProps {
  step: RenderedStep;
  index: number;
  isExpanded: boolean;
  onToggle: () => void;
  isFinal: boolean;
}

/**
 * Collapsible step card with Motion expand animation.
 * Keyboard accessible: Enter/Space to toggle.
 */
function StepCard({ step, index, isExpanded, onToggle, isFinal }: StepCardProps) {
  const t = useTranslations('symbolicPanel');
  const uid = useId();
  const headerId = `${uid}-header`;
  const bodyId = `${uid}-body`;

  return (
    <m.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1], delay: index * 0.04 }}
      className={cn(
        'rounded-lg border overflow-hidden',
        isFinal ? 'border-primary/40 bg-primary/5' : 'border-border bg-card',
      )}
    >
      {/* Step header — clickable toggle */}
      <button
        id={headerId}
        type="button"
        onClick={onToggle}
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? bodyId : undefined}
        className={cn(
          'w-full flex items-start gap-3 px-4 py-3 text-left',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          'transition-colors duration-150',
          isExpanded ? 'bg-muted/40' : 'hover:bg-muted/20',
        )}
      >
        {/* Step number bubble */}
        <span
          className={cn(
            'flex-none mt-0.5 inline-flex size-6 items-center justify-center rounded-full text-xs font-bold shrink-0',
            isFinal ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
          )}
          aria-hidden="true"
        >
          {step.stepNumber}
        </span>

        {/* Step description + category */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground leading-tight">
              {step.description}
            </span>
            <CategoryBadge category={step.category} />
          </div>
          {/* LaTeX preview — always visible */}
          <div className="mt-1.5 overflow-x-auto">
            <MathRenderer expression={step.latex} displayMode={false} className="text-base" />
          </div>
        </div>

        {/* Expand/collapse chevron */}
        <span className="flex-none mt-0.5 text-muted-foreground" aria-hidden="true">
          {isExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </span>
      </button>

      {/* Expandable explanation body */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <m.div
            id={bodyId}
            role="region"
            aria-labelledby={headerId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-0 border-t border-border/60">
              <p className="text-sm text-muted-foreground leading-relaxed mt-3">
                {step.explanation}
              </p>
              {/* Display-mode math for expanded state */}
              <div className="mt-3 rounded-md bg-muted/50 px-4 py-3 overflow-x-auto">
                <MathRenderer expression={step.latex} displayMode={true} className="text-base" />
              </div>
              <p className="mt-2 text-xs text-muted-foreground font-mono">
                {t('operation', { operation: step.operation })}
              </p>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </m.div>
  );
}

// ============================================================================
// STEPS PANEL SUB-COMPONENT
// ============================================================================

interface StepsPanelProps {
  steps: ReadonlyArray<RenderedStep>;
  finalLatex: string;
  timeMs: number;
  copiedSteps: boolean;
  onCopyFinal: () => Promise<void>;
}

/**
 * Renders the full step-by-step breakdown with expand/collapse controls,
 * animated step cards, and a final-answer callout.
 */
function StepsPanel({ steps, finalLatex, timeMs, copiedSteps, onCopyFinal }: StepsPanelProps) {
  const t = useTranslations('symbolicPanel');
  const lastStep = steps.at(-1);
  const [expandedSteps, setExpandedSteps] = useState<ReadonlySet<number>>(
    new Set(lastStep ? [lastStep.stepNumber] : []),
  );
  // The hide that drops `copiedSteps` (SymbolicPanel's cleanup) remounts the copy icon's AnimatePresence, so the
  // check does not fade out on show.
  const copyIconPresenceKey = useHidePresenceKey();

  const toggleStep = useCallback((stepNumber: number) => {
    setExpandedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepNumber)) {
        next.delete(stepNumber);
      } else {
        next.add(stepNumber);
      }
      return next;
    });
  }, []);

  const expandAll = useCallback(() => {
    setExpandedSteps(new Set(steps.map((s) => s.stepNumber)));
  }, [steps]);

  const collapseAll = useCallback(() => {
    setExpandedSteps(new Set());
  }, []);

  const allExpanded = expandedSteps.size === steps.length;

  return (
    <m.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4"
      role="region"
      aria-label={t('stepsRegion')}
    >
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            {t('solutionHeading', { count: steps.length })}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t('computedIn', { ms: timeMs.toFixed(1) })}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={allExpanded ? collapseAll : expandAll}
          className="text-xs h-7"
          aria-label={allExpanded ? t('collapseAllLabel') : t('expandAllLabel')}
        >
          {allExpanded ? (
            <>
              <ChevronUp className="size-3 mr-1" aria-hidden="true" />
              {t('collapseAll')}
            </>
          ) : (
            <>
              <ChevronDown className="size-3 mr-1" aria-hidden="true" />
              {t('expandAll')}
            </>
          )}
        </Button>
      </div>

      {/* Step list */}
      <ol className="list-none" aria-label={t('stepsListLabel', { count: steps.length })}>
        <AnimatePresence mode="popLayout">
          {steps.map((step, idx) => {
            const isLast = idx === steps.length - 1;
            return (
              <li key={step.stepNumber}>
                <StepCard
                  step={step}
                  index={idx}
                  isExpanded={expandedSteps.has(step.stepNumber)}
                  onToggle={() => toggleStep(step.stepNumber)}
                  isFinal={isLast}
                />
                {/* Animated arrow connector between steps */}
                {!isLast && (
                  <m.div
                    initial={{ opacity: 0, scaleY: 0 }}
                    animate={{ opacity: 1, scaleY: 1 }}
                    transition={{ duration: 0.2, delay: idx * 0.04 }}
                    className="flex items-center justify-center h-6 select-none"
                    aria-hidden="true"
                  >
                    <div className="flex flex-col items-center gap-0">
                      <div className="w-px h-3 bg-border" />
                      <svg
                        width="8"
                        height="5"
                        viewBox="0 0 8 5"
                        fill="none"
                        className="text-border"
                        aria-hidden="true"
                      >
                        <path d="M0 0L4 5L8 0" fill="currentColor" />
                      </svg>
                    </div>
                  </m.div>
                )}
              </li>
            );
          })}
        </AnimatePresence>
      </ol>

      {/* Final answer callout */}
      <section
        className="rounded-xl border border-primary/30 bg-primary/5 p-4"
        aria-label={t('finalAnswer')}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
              {t('finalAnswerHeading')}
            </p>
            <div className="overflow-x-auto">
              <MathRenderer expression={finalLatex} displayMode={true} className="text-lg" />
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onCopyFinal}
            aria-label={t('copyFinalAnswer')}
            className="flex-none size-8 text-muted-foreground hover:text-foreground"
          >
            <AnimatePresence key={copyIconPresenceKey} mode="wait" initial={false}>
              {copiedSteps ? (
                <m.span
                  key="check"
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <Check className="size-4 text-green-500" aria-hidden="true" />
                </m.span>
              ) : (
                <m.span
                  key="copy"
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <Copy className="size-4" aria-hidden="true" />
                </m.span>
              )}
            </AnimatePresence>
          </Button>
        </div>
      </section>
    </m.div>
  );
}

// ============================================================================
// HELPERS — convert raw SolutionStep data to RenderedStep
// ============================================================================

/**
 * Convert a SolutionStep (from step-solver) into a RenderedStep suitable for
 * display. Uses the `latex` field when present, otherwise renders the `to`
 * node through the engine's precedence-aware `astToLatex`.
 */
function toRenderedStep(step: SolutionStep): RenderedStep {
  return {
    stepNumber: step.stepNumber,
    description: step.description,
    explanation: step.explanation,
    operation: step.operation,
    category: step.category,
    latex: step.latex ?? astToLatex(step.to),
  };
}

/**
 * The variable to compute with: a single letter, or `x` when the field is
 * empty or holds anything else.
 */
function validateVariable(raw: string): string {
  const trimmed = raw.trim();
  return /^[a-zA-Z]$/.test(trimmed) ? trimmed : 'x';
}

type Operation = 'differentiate' | 'integrate';

// ============================================================================
// MAIN EXPORT
// ============================================================================

/**
 * Symbolic Mathematics Panel
 *
 * Provides UI for symbolic differentiation and integration.
 * After a successful operation the user can toggle "Show Steps" to view
 * an animated, collapsible step-by-step breakdown powered by the math
 * engine's `solveWithSteps()`. The quick-result view is always the default.
 *
 * After differentiation, shows an "Analysis: Intercepts & Critical Points"
 * panel for both the original function and its derivative.
 *
 * Accessibility:
 * - ARIA labels for all inputs and interactive regions
 * - Keyboard navigable (Tab / Enter / Space / arrow keys)
 * - Screen-reader friendly with aria-live regions
 * - Error announcements via aria-live="assertive"
 * - Step cards fully keyboard operable
 *
 * @example
 * <SymbolicPanel />
 */
export function SymbolicPanel() {
  const t = useTranslations('symbolicPanel');
  const uid = useId();
  const [expression, setExpression] = useState('x^2 + sin(x)');
  const [variable, setVariable] = useState('x');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<{ operation: Operation; message: string } | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  // The operation that produced `result`; each tab shows only its own result
  const [activeOperation, setActiveOperation] = useState<Operation | null>(null);

  // Step-by-step state
  const [steps, setSteps] = useState<ReadonlyArray<RenderedStep>>([]);
  const [showSteps, setShowSteps] = useState(false);
  const [stepsTimeMs, setStepsTimeMs] = useState(0);
  const [copiedSteps, setCopiedSteps] = useState(false);
  const [finalLatex, setFinalLatex] = useState('');

  // Identifies the newest computation; a run whose id is no longer current
  // (superseded by an edit or a later run) drops its outcome.
  const latestRunId = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Activity hides the page on navigation: drop the copy check with its timer (preserving-ui-state.md,
  // "Resetting stale status messages"). A run in flight keeps its id and finishes while hidden, so the
  // return shows its result and its own `finally` frees the buttons ("State updated while hidden").
  useLayoutEffect(
    () => () => {
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
      copyTimer.current = null;
      setCopiedSteps(false);
    },
    [],
  );

  const effectiveVariable = validateVariable(variable);

  /** Clears every shown outcome and supersedes any computation still in flight. */
  const resetStepState = () => {
    latestRunId.current += 1;
    setIsCalculating(false);
    setSteps([]);
    setShowSteps(false);
    setFinalLatex('');
    setStepsTimeMs(0);
    setCopiedSteps(false);
  };

  const runOperation = async (operation: Operation) => {
    const v = effectiveVariable;
    setError(null);
    setResult(null);
    setActiveOperation(null);
    resetStepState();
    const runId = latestRunId.current;
    const isCurrent = () => latestRunId.current === runId;
    setIsCalculating(true);

    try {
      const { differentiate, integrate, simplify, astToString, solveWithSteps, ProblemType } =
        await import('@nextcalc/math-engine/symbolic');
      const { parse } = await import('@nextcalc/math-engine/parser');
      if (!isCurrent()) return;

      // Quick result; the raw derivative carries chain-rule factors such as `* 1`
      const ast = parse(expression);
      const quick =
        operation === 'differentiate' ? simplify(differentiate(ast, v)) : integrate(ast, v);
      setResult(operation === 'differentiate' ? astToString(quick) : `${astToString(quick)} + C`);
      setActiveOperation(operation);

      // Step-by-step solution
      const t0 = performance.now();
      const solution = solveWithSteps(
        expression,
        operation === 'differentiate' ? ProblemType.Derivative : ProblemType.Integral,
        { variable: v },
      );
      const elapsed = performance.now() - t0;

      setSteps(solution.steps.map(toRenderedStep));
      setStepsTimeMs(elapsed);

      // The final answer is the one the steps arrive at; derivatives and
      // integrals always answer with an expression
      const answerLatex = astToLatex(
        solution.problemType === ProblemType.Equation || solution.problemType === ProblemType.Limit
          ? quick
          : solution.answer,
      );
      setFinalLatex(
        operation === 'differentiate'
          ? String.raw`\frac{d}{d${v}}\left[${astToLatex(ast)}\right] = ${answerLatex}`
          : String.raw`\int ${astToLatex(ast)} \, d${v} = ${answerLatex} + C`,
      );
    } catch (err) {
      if (!isCurrent()) return;
      setError({
        operation,
        message:
          err instanceof Error
            ? err.message
            : operation === 'differentiate'
              ? t('differentiateFailed')
              : t('integrateFailed'),
      });
    } finally {
      if (isCurrent()) setIsCalculating(false);
    }
  };

  const handleDifferentiate = () => runOperation('differentiate');
  const handleIntegrate = () => runOperation('integrate');

  const handleCopyFinal = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(finalLatex);
      setCopiedSteps(true);
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => {
        copyTimer.current = null;
        setCopiedSteps(false);
      }, 2000);
    } catch {
      // clipboard not available — silently ignore
    }
  }, [finalLatex]);

  const diffExamples = [
    { expr: 'x^2', label: t('example.polynomial') },
    { expr: 'sin(x)', label: t('example.trigonometric') },
    { expr: 'exp(x)', label: t('example.exponential') },
    { expr: 'ln(x)', label: t('example.logarithmic') },
    { expr: 'x^2 * sin(x)', label: t('example.productRule') },
    { expr: 'sin(x) / x', label: t('example.quotientRule') },
    { expr: 'atan(x^2)', label: t('example.chainRule') },
    { expr: 'x^3 * exp(x)', label: t('example.polyExp') },
    { expr: 'ln(x) * cos(x)', label: t('example.logTrig') },
    { expr: 'sqrt(x^2 + 1)', label: t('example.radicalChain') },
  ];

  const intExamples = [
    { expr: 'x^2', label: t('example.powerRule') },
    { expr: 'sin(x)', label: t('example.trigonometric') },
    { expr: 'exp(x)', label: t('example.exponential') },
    { expr: 'ln(x)', label: t('example.logarithmic') },
    { expr: 'x * sin(x)', label: t('example.ibpXSin') },
    { expr: 'sin(x) / x', label: t('example.sineIntegral') },
    { expr: 'cos(x) / x', label: t('example.cosineIntegral') },
    { expr: 'x^2 * exp(x)', label: t('example.ibpX2Exp') },
    { expr: 'x * ln(x)', label: t('example.ibpXLn') },
    { expr: 'asin(x)', label: t('example.inverseTrig') },
  ];

  // -------------------------------------------------------------------------
  // Analysis panel — build AnalysisFunction array for the original function
  // and its derivative when differentiation has been performed.
  // -------------------------------------------------------------------------

  const analysisFunctions = useMemo<AnalysisFunction[]>(() => {
    if (activeOperation !== 'differentiate' || !result) return [];

    const v = effectiveVariable;
    const fns: AnalysisFunction[] = [];

    const origExpr = expression.trim();
    if (origExpr) {
      fns.push({
        fn: (value: number) => {
          const r = evaluate(origExpr, { variables: { [v]: value } });
          return r.success ? Number(r.value) : NaN;
        },
        label: `f(${v}) = ${origExpr}`,
        color: '#60a5fa', // blue-400
      });
    }

    const derivExpr = result.trim();
    if (derivExpr) {
      fns.push({
        fn: (value: number) => {
          const r = evaluate(derivExpr, { variables: { [v]: value } });
          return r.success ? Number(r.value) : NaN;
        },
        label: `f'(${v}) = ${derivExpr}`,
        color: '#f472b6', // pink-400
      });
    }

    return fns;
  }, [activeOperation, result, expression, effectiveVariable]);

  const analysisViewport = { xMin: -6, xMax: 6, yMin: -10, yMax: 10 };

  // -------------------------------------------------------------------------
  // Shared: "Show Steps" toggle button + steps panel
  // -------------------------------------------------------------------------
  const hasSteps = steps.length > 0;

  const stepsToggleButton = hasSteps && (
    <Button
      variant={showSteps ? 'secondary' : 'outline'}
      size="sm"
      onClick={() => setShowSteps((v) => !v)}
      aria-expanded={showSteps}
      aria-controls={showSteps ? `${uid}-steps` : undefined}
      className="gap-2"
    >
      <ListOrdered className="size-4" aria-hidden="true" />
      {showSteps ? t('hideSteps') : t('showSteps')}
    </Button>
  );

  const stepsSection = hasSteps && (
    <AnimatePresence initial={false}>
      {showSteps && (
        <m.div
          id={`${uid}-steps`}
          key="steps"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.25, ease: 'easeInOut' }}
          className="overflow-hidden"
        >
          <div className="pt-2">
            <StepsPanel
              steps={steps}
              finalLatex={finalLatex}
              timeMs={stepsTimeMs}
              copiedSteps={copiedSteps}
              onCopyFinal={handleCopyFinal}
            />
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );

  return (
    <Card className="p-6">
      <Tabs defaultValue="differentiate" className="w-full">
        <TabsList className="grid w-full grid-cols-2 mb-6">
          <TabsTrigger value="differentiate">
            {t('tabDifferentiate', { variable: effectiveVariable })}
          </TabsTrigger>
          <TabsTrigger value="integrate">
            {t('tabIntegrate', { variable: effectiveVariable })}
          </TabsTrigger>
        </TabsList>

        {/* ================================================================
            DIFFERENTIATE TAB
        ================================================================ */}
        <TabsContent value="differentiate" className="space-y-6">
          {/* Info banner */}
          <Alert>
            <Info className="size-4" />
            <AlertDescription>{t('differentiateInfo')}</AlertDescription>
          </Alert>

          {/* Input section */}
          <div className="space-y-4">
            <div>
              <Label htmlFor={`${uid}-expression`} className="text-base">
                {t('functionLabel', { variable: effectiveVariable })}
              </Label>
              <Input
                id={`${uid}-expression`}
                value={expression}
                onChange={(e) => {
                  setExpression(e.target.value);
                  setActiveOperation(null);
                  resetStepState();
                }}
                placeholder="x^2 + sin(x)"
                className="font-mono mt-2"
                aria-describedby={`${uid}-expression-help`}
              />
              <p id={`${uid}-expression-help`} className="text-xs text-muted-foreground mt-1">
                {t('expressionHelp')}
              </p>
            </div>

            <div className="flex items-center gap-4">
              <Label htmlFor={`${uid}-variable`} className="text-base">
                {t('withRespectTo')}
              </Label>
              <Input
                id={`${uid}-variable`}
                value={variable}
                onChange={(e) => {
                  setVariable(e.target.value);
                  setActiveOperation(null);
                  resetStepState();
                }}
                placeholder="x"
                className="w-20 font-mono"
                maxLength={1}
              />
            </div>

            <Button
              onClick={handleDifferentiate}
              className="w-full"
              disabled={isCalculating || !expression.trim()}
            >
              {isCalculating
                ? t('calculating')
                : t('calculateDerivative', { variable: effectiveVariable })}
            </Button>
          </div>

          {/* Error display */}
          {error?.operation === 'differentiate' && (
            <Alert variant="destructive" role="alert" aria-live="assertive">
              <AlertCircle className="size-4" />
              <AlertDescription>{error.message}</AlertDescription>
            </Alert>
          )}

          {/* Quick result display + Show Steps toggle */}
          {activeOperation === 'differentiate' && result && !error && (
            <div className="space-y-3">
              <section
                className="p-6 bg-muted rounded-lg space-y-3"
                aria-label={t('calculationResult')}
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-sm text-muted-foreground font-semibold">{t('result')}</div>
                  {stepsToggleButton}
                </div>
                <div className="text-xl font-mono break-all">{result}</div>
                <div className="text-xs text-muted-foreground pt-2 border-t">
                  d/d{effectiveVariable} [{expression}] = {result}
                </div>
              </section>

              {stepsSection}
            </div>
          )}

          {/* Critical points analysis */}
          {analysisFunctions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                {t('analysisNote', { variable: effectiveVariable })}
              </p>
              <PlotAnalysisPanel
                functions={analysisFunctions}
                viewport={analysisViewport}
                samples={500}
              />
            </div>
          )}

          {/* Example expressions */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('exampleExpressions')}</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {diffExamples.map((example) => (
                <Button
                  key={example.expr}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setExpression(example.expr);
                    setActiveOperation(null);
                    resetStepState();
                  }}
                  className="justify-start font-mono text-xs"
                  title={example.label}
                >
                  <span className="truncate">{example.expr}</span>
                </Button>
              ))}
            </div>
          </div>

          {/* Help section */}
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold hover:text-primary">
              {t('supportedFunctions')}
            </summary>
            <div className="mt-2 space-y-2 text-muted-foreground">
              <p>
                <strong>{t('group.trigonometric')}</strong> sin(x), cos(x), tan(x), sec(x), csc(x),
                cot(x)
              </p>
              <p>
                <strong>{t('group.inverseTrig')}</strong> asin(x), acos(x), atan(x), asec(x),
                acsc(x), acot(x)
              </p>
              <p>
                <strong>{t('group.hyperbolic')}</strong> sinh(x), cosh(x), tanh(x)
              </p>
              <p>
                <strong>{t('group.exponential')}</strong> exp(x), 2^x, 10^x
              </p>
              <p>
                <strong>{t('group.logarithmic')}</strong> ln(x), log(x), log10(x)
              </p>
              <p>
                <strong>{t('group.other')}</strong> sqrt(x), abs(x), x^n
              </p>
              <p>
                <strong>{t('group.operations')}</strong> +, -, *, /, ^, ()
              </p>
            </div>
          </details>
        </TabsContent>

        {/* ================================================================
            INTEGRATE TAB
        ================================================================ */}
        <TabsContent value="integrate" className="space-y-6">
          {/* Info banner */}
          <Alert>
            <Info className="size-4" />
            <AlertDescription>{t('integrateInfo')}</AlertDescription>
          </Alert>

          {/* Input section */}
          <div className="space-y-4">
            <div>
              <Label htmlFor={`${uid}-expression-int`} className="text-base">
                {t('integrandLabel', { variable: effectiveVariable })}
              </Label>
              <Input
                id={`${uid}-expression-int`}
                value={expression}
                onChange={(e) => {
                  setExpression(e.target.value);
                  setActiveOperation(null);
                  resetStepState();
                }}
                placeholder="x^2 + sin(x)"
                className="font-mono mt-2"
                aria-describedby={`${uid}-expression-int-help`}
              />
              <p id={`${uid}-expression-int-help`} className="text-xs text-muted-foreground mt-1">
                {t('integrandHelp')}
              </p>
            </div>

            <div className="flex items-center gap-4">
              <Label htmlFor={`${uid}-variable-int`} className="text-base">
                {t('withRespectTo')}
              </Label>
              <Input
                id={`${uid}-variable-int`}
                value={variable}
                onChange={(e) => {
                  setVariable(e.target.value);
                  setActiveOperation(null);
                  resetStepState();
                }}
                placeholder="x"
                className="w-20 font-mono"
                maxLength={1}
              />
            </div>

            <Button
              onClick={handleIntegrate}
              className="w-full"
              disabled={isCalculating || !expression.trim()}
            >
              {isCalculating
                ? t('calculating')
                : t('calculateIntegral', { variable: effectiveVariable })}
            </Button>
          </div>

          {/* Error display */}
          {error?.operation === 'integrate' && (
            <Alert variant="destructive" role="alert" aria-live="assertive">
              <AlertCircle className="size-4" />
              <AlertDescription>{error.message}</AlertDescription>
            </Alert>
          )}

          {/* Quick result display + Show Steps toggle */}
          {activeOperation === 'integrate' && result && !error && (
            <div className="space-y-3">
              <section
                className="p-6 bg-muted rounded-lg space-y-3"
                aria-label={t('integrationResult')}
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-sm text-muted-foreground font-semibold">{t('result')}</div>
                  {stepsToggleButton}
                </div>
                <div className="text-xl font-mono break-all">{result}</div>
                <div className="text-xs text-muted-foreground pt-2 border-t">
                  &int; [{expression}] d{effectiveVariable} = {result}
                </div>
              </section>

              {stepsSection}
            </div>
          )}

          {/* Example expressions */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('exampleIntegrands')}</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {intExamples.map((example) => (
                <Button
                  key={example.expr}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setExpression(example.expr);
                    setActiveOperation(null);
                    resetStepState();
                  }}
                  className="justify-start font-mono text-xs"
                  title={example.label}
                >
                  <span className="truncate">{example.expr}</span>
                </Button>
              ))}
            </div>
          </div>

          {/* Help section */}
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold hover:text-primary">
              {t('supportedFunctions')}
            </summary>
            <div className="mt-2 space-y-2 text-muted-foreground">
              <p>
                <strong>{t('group.trigonometric')}</strong> sin(x), cos(x), tan(x), sec(x), csc(x),
                cot(x)
              </p>
              <p>
                <strong>{t('group.inverseTrig')}</strong> asin(x), acos(x), atan(x), asec(x),
                acsc(x), acot(x)
              </p>
              <p>
                <strong>{t('group.hyperbolic')}</strong> sinh(x), cosh(x), tanh(x)
              </p>
              <p>
                <strong>{t('group.exponential')}</strong> exp(x), 2^x, 10^x, a^x
              </p>
              <p>
                <strong>{t('group.logarithmic')}</strong> ln(x), log(x), log10(x), log2(x)
              </p>
              <p>
                <strong>{t('group.power')}</strong> x^n (n &ne; -1)
              </p>
              <p className="text-xs italic pt-2 border-t">{t('integrateNote')}</p>
            </div>
          </details>
        </TabsContent>
      </Tabs>
    </Card>
  );
}
