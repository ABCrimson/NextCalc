'use client';

import { m, useReducedMotion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { MathRenderer } from '@/components/ui/math-renderer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { convertToLatex } from '@/lib/latex';
import type { ShareAngleMode, ShareMode } from '@/lib/share';
import type { EvaluationStatus } from '@/lib/stores/calculator-store';
import { formatResultWithSeparators, useThousandsSeparator } from '@/lib/stores/settings-store';
import { ExportMenu } from './export-menu';
import { ShareButton } from './share-button';

interface DisplayProps {
  expression: string;
  result: number | string | null;
  /** Evaluation status from the calculator store; drives the pending and error text. */
  status?: EvaluationStatus;
  /** Current calculator mode — forwarded to the share payload. */
  mode?: ShareMode;
  /** Current angle mode — forwarded to the share payload. */
  angle?: ShareAngleMode;
}

// ---------------------------------------------------------------------------
// Static Framer Motion variants (no dependencies — defined at module scope)
// ---------------------------------------------------------------------------

const containerVariants = {
  initial: { opacity: 0, y: -20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, ease: [0.4, 0, 0.2, 1] as const },
};

const contentVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  transition: { duration: 0.3 },
};

export function Display({ expression, result, status = 'idle', mode, angle }: DisplayProps) {
  const t = useTranslations('calc');
  const tCommon = useTranslations('common');
  const prefersReduced = useReducedMotion();
  const latex = convertToLatex(expression);
  const thousandsSeparator = useThousandsSeparator();
  const locale = useLocale();
  const isPending = status === 'evaluating';

  // Localized pending / error text replaces the raw result while computing or on failure
  const displayResult = isPending
    ? tCommon('calculating')
    : status === 'error'
      ? tCommon('error')
      : result;

  // Format the display result with thousands separators when enabled
  const formattedResult = useMemo(
    () => formatResultWithSeparators(displayResult, thousandsSeparator, locale),
    [displayResult, thousandsSeparator, locale],
  );

  // Determine aria-live announcement
  const liveAnnouncement =
    displayResult !== null
      ? t('result', { result: formattedResult })
      : expression
        ? t('liveExpression', { expression })
        : t('ready');

  // Stringify result for share payload (share only actual computed results)
  const shareResult = useMemo<string | undefined>(() => {
    if (result === null || status !== 'idle') {
      return undefined;
    }
    return String(result);
  }, [result, status]);

  // resultVariants depends on isPending — keep it memoized
  const resultVariants = useMemo(
    () => ({
      initial: prefersReduced ? false : { scale: 0.95, opacity: 0 },
      animate: { scale: 1, opacity: isPending ? 0.7 : 1 },
      transition: prefersReduced
        ? { duration: 0 }
        : { duration: 0.2, ease: [0.4, 0, 0.2, 1] as const },
    }),
    [isPending, prefersReduced],
  );

  return (
    <m.div {...containerVariants}>
      {/* ARIA live region for screen readers */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      <Card className="p-6 rounded-2xl" role="region" aria-label={t('display')}>
        {/* Top bar: tab switcher on the left, share button on the right. The row wraps, so on
            a narrow card the actions drop under the tabs instead of overlapping them: the tabs
            are never narrower than their tab list (min-w-fit), and each panel's own width is
            contained so a long result scrolls inside it rather than widening the tabs. */}
        <div className="flex flex-wrap items-start justify-between mb-6 gap-x-3 gap-y-3 min-w-0">
          <Tabs defaultValue="plain" className="flex-1 min-w-fit">
            <TabsList className="p-1.5 rounded-xl border border-border">
              <TabsTrigger
                value="plain"
                className="data-[state=active]:bg-linear-to-br/oklab data-[state=active]:from-primary data-[state=active]:to-calculator-special data-[state=active]:text-primary-foreground rounded-lg transition-all duration-200 font-medium text-muted-foreground hover:text-foreground px-4 py-2"
              >
                {t('plain')}
              </TabsTrigger>
              <TabsTrigger
                value="latex"
                className="data-[state=active]:bg-linear-to-br/oklab data-[state=active]:from-primary data-[state=active]:to-calculator-special data-[state=active]:text-primary-foreground rounded-lg transition-all duration-200 font-medium text-muted-foreground hover:text-foreground px-4 py-2"
              >
                {t('latex')}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="plain" className="contain-inline-size">
              <m.div {...contentVariants} className="text-right space-y-3 min-w-0">
                <fieldset
                  className="m-0 min-w-0 border-0 p-0 text-base text-muted-foreground font-mono min-h-[1.75rem] tracking-wider overflow-x-auto whitespace-nowrap scrollbar-none"
                  aria-label={t('expression')}
                >
                  {expression || '\u00A0'}
                </fieldset>
                <m.div
                  key={String(displayResult)}
                  {...resultVariants}
                  className="text-5xl font-bold font-mono min-h-[3.5rem] overflow-x-auto whitespace-nowrap scrollbar-none text-foreground"
                  role="group"
                  aria-label={
                    displayResult !== null
                      ? t('result', { result: formattedResult })
                      : t('noResult')
                  }
                  aria-busy={isPending}
                >
                  {displayResult !== null ? formattedResult : '\u00A0'}
                </m.div>
              </m.div>
            </TabsContent>

            <TabsContent value="latex" className="contain-inline-size">
              <m.div {...contentVariants} className="text-right space-y-3 min-w-0">
                {expression && (
                  <fieldset
                    className="m-0 min-w-0 border-0 p-0 min-h-[1.75rem] text-foreground/80 overflow-x-auto"
                    aria-label={t('latexExpression', { expression })}
                  >
                    <MathRenderer expression={latex} displayMode={true} className="text-base" />
                  </fieldset>
                )}
                {displayResult !== null && (
                  <m.div
                    key={String(displayResult)}
                    {...resultVariants}
                    className="text-5xl font-bold font-mono overflow-x-auto whitespace-nowrap scrollbar-none text-foreground"
                    role="group"
                    aria-label={t('result', { result: formattedResult })}
                    aria-busy={isPending}
                  >
                    = {formattedResult}
                  </m.div>
                )}
              </m.div>
            </TabsContent>
          </Tabs>

          {/* Share + Export buttons — at the top-right of the display card, or on their own
              line under the tabs when the row wraps.
              exactOptionalPropertyTypes: use conditional spread so we never
              pass `undefined` to an optional prop typed without `undefined`. */}
          <div className="flex-shrink-0 self-start flex items-center gap-1">
            <ExportMenu latex={latex} />
            <ShareButton
              expression={expression}
              {...(shareResult !== undefined ? { result: shareResult } : {})}
              {...(mode !== undefined ? { mode } : {})}
              {...(angle !== undefined ? { angle } : {})}
            />
          </div>
        </div>
      </Card>
    </m.div>
  );
}
