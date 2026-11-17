'use client';

import type { KatexOptions } from 'katex';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

// Module-level cache: avoids redundant async resolution when multiple MathRenderers mount
let katexPromise: Promise<typeof import('katex')> | null = null;
function getKatex() {
  if (!katexPromise) {
    katexPromise = import('katex');
  }
  return katexPromise;
}

/**
 * MathRenderer Component
 *
 * Renders mathematical expressions using KaTeX with full accessibility support.
 *
 * @example
 * ```tsx
 * <MathRenderer expression="\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}" displayMode />
 * <MathRenderer expression="x^2 + y^2 = r^2" />
 * ```
 *
 * Features:
 * - Client-side KaTeX rendering, with the KaTeX module loaded on demand and shared
 * - Display mode (block) and inline mode support
 * - Error handling: by default, invalid TeX shows KaTeX's own error markup and any
 *   other failure shows a plain-text message; with `throwOnError` set, every render
 *   error (invalid TeX included) reaches the nearest error boundary
 *
 * Accessibility:
 * - KaTeX's default `htmlAndMathml` output carries MathML, which screen readers read
 * - `ariaLabel` replaces that MathML with caller-supplied prose (role="math")
 * - Display-mode equations are focusable so wide ones can be scrolled by keyboard
 */

export interface MathRendererProps {
  /** LaTeX expression to render */
  expression: string;

  /** Display mode (block) vs inline rendering */
  displayMode?: boolean;

  /** Additional CSS classes */
  className?: string;

  /**
   * Prose alternative for screen readers. Omit it to let assistive technology
   * read KaTeX's MathML; pass prose (never raw TeX) to override it.
   */
  ariaLabel?: string;

  /** Throw render errors to the nearest error boundary (default: false, shows the error inline) */
  throwOnError?: boolean;

  /** Enable macros for custom LaTeX commands */
  macros?: Record<string, string>;

  /** Trust user input (allows \url, \href, etc.) - USE WITH CAUTION */
  trust?: boolean;
}

export function MathRenderer({
  expression,
  displayMode = false,
  className,
  ariaLabel,
  throwOnError = false,
  macros,
  trust = false,
}: MathRendererProps) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const [renderError, setRenderError] = useState<Error | null>(null);

  // A content key, so a fresh but equal macros object does not re-render KaTeX.
  const macrosKey = macros === undefined ? undefined : JSON.stringify(macros);

  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;

    // Dynamic import to avoid ~280KB in initial bundle (module-level cached)
    getKatex().then((katex) => {
      const container = containerRef.current;
      if (cancelled || !container) return;

      // Default `output` is 'htmlAndMathml': KaTeX's CSS-based HTML layout for
      // visual fidelity plus MathML for screen readers.
      const options: KatexOptions = {
        displayMode,
        throwOnError,
        errorColor: 'var(--color-destructive)',
        // A private copy, because KaTeX writes global definitions into `macros`.
        ...(macrosKey !== undefined && {
          macros: JSON.parse(macrosKey) as Record<string, string>,
        }),
        trust,
        strict: 'warn',
      };

      try {
        katex.default.render(expression, container, options);
        setRenderError(null);
      } catch (error) {
        container.replaceChildren();
        setRenderError(error instanceof Error ? error : new Error(String(error)));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [expression, displayMode, throwOnError, macrosKey, trust]);

  // Rethrown during render so the nearest error boundary receives it.
  if (renderError && throwOnError) throw renderError;

  return (
    <>
      <span
        ref={containerRef}
        className={cn(
          'math-renderer',
          displayMode && 'block my-4 overflow-x-auto',
          !displayMode && 'inline-block mx-1',
          className,
        )}
        // A caller's prose label needs a role that supports naming; without one
        // the span stays generic and KaTeX's MathML is what assistive tech reads.
        {...(ariaLabel && { role: 'math', 'aria-label': ariaLabel })}
        // Make complex equations focusable for keyboard navigation
        tabIndex={displayMode ? 0 : undefined}
      />
      {renderError && (
        <span className="text-destructive text-sm font-mono" role="status">
          Math Error: {renderError.message}
        </span>
      )}
    </>
  );
}

/**
 * InlineMath Component
 *
 * Convenience wrapper for inline math rendering.
 *
 * @example
 * ```tsx
 * <InlineMath expression="x^2" />
 * ```
 */
export function InlineMath({ expression, ...props }: Omit<MathRendererProps, 'displayMode'>) {
  return <MathRenderer expression={expression} displayMode={false} {...props} />;
}

/**
 * DisplayMath Component
 *
 * Convenience wrapper for display (block) math rendering.
 *
 * @example
 * ```tsx
 * <DisplayMath expression="\int_0^\infty e^{-x^2} dx = \frac{\sqrt{\pi}}{2}" />
 * ```
 */
export function DisplayMath({ expression, ...props }: Omit<MathRendererProps, 'displayMode'>) {
  return <MathRenderer expression={expression} displayMode={true} {...props} />;
}

/**
 * Common mathematical expressions and symbols
 */
export const MathSymbols = {
  // Greek letters
  alpha: '\\alpha',
  beta: '\\beta',
  gamma: '\\gamma',
  delta: '\\delta',
  epsilon: '\\epsilon',
  theta: '\\theta',
  lambda: '\\lambda',
  mu: '\\mu',
  pi: '\\pi',
  sigma: '\\sigma',
  phi: '\\phi',
  omega: '\\omega',

  // Operators
  sum: '\\sum',
  product: '\\prod',
  integral: '\\int',
  limit: '\\lim',
  infinity: '\\infty',

  // Relations
  equals: '=',
  notEquals: '\\neq',
  lessThan: '<',
  greaterThan: '>',
  lessOrEqual: '\\leq',
  greaterOrEqual: '\\geq',
  approximately: '\\approx',

  // Sets
  in: '\\in',
  notIn: '\\notin',
  subset: '\\subset',
  superset: '\\supset',
  union: '\\cup',
  intersection: '\\cap',
  emptySet: '\\emptyset',

  // Logic
  forall: '\\forall',
  exists: '\\exists',
  and: '\\land',
  or: '\\lor',
  not: '\\neg',
  implies: '\\implies',
  iff: '\\iff',
} as const;
