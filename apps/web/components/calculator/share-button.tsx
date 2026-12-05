'use client';

/**
 * ShareButton — Calculator share control
 *
 * Renders a Share button in the calculator display area. On click it opens a
 * small popover that previews the query-param share URL. The calculation is
 * persisted through the `shareCalculation` GraphQL mutation only when the user
 * clicks Copy Link or Share via, and the resulting short code is reused for the
 * same expression and result, so repeated shares never create duplicate rows.
 * The permalink can be copied to the clipboard or shared via the native Web
 * Share API.
 *
 * Falls back to the query-param share URL when the mutation fails
 * (e.g. the API is unreachable).
 *
 * Accessibility:
 *   - All interactive elements are keyboard-reachable (Tab / Enter / Space).
 *   - Focus returns to the trigger button when the popover closes (Radix Popover).
 *   - Screen reader announcements use an `aria-live="polite"` region.
 *   - Respects `prefers-reduced-motion` for animations.
 *
 * @module components/calculator/share-button
 */

import { useMutation } from '@apollo/client/react';
import { Check, Copy, ExternalLink, Loader2, Share2 } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { Popover as PopoverPrimitive } from 'radix-ui';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SHARE_CALCULATION_MUTATION } from '@/lib/graphql/operations';
import { useReducedMotion } from '@/lib/hooks/use-reduced-motion';
import { convertToLatex } from '@/lib/latex';
import {
  copyPermalinkUrl,
  copyShareUrl,
  createPermalinkUrl,
  createShareUrl,
  type SharePayload,
} from '@/lib/share';
import { cn } from '@/lib/utils';
import type { ComputeMode } from '@/types/calculator';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Props accepted by ShareButton. */
export interface ShareButtonProps {
  /** The expression currently shown in the display. An empty string disables the button. */
  readonly expression: string;
  /** The evaluated result (stringified). Optional — omitted if no result yet. */
  readonly result?: string;
  /** Current calculator mode. */
  readonly mode?: ComputeMode;
  /** Current angle mode. */
  readonly angle?: 'deg' | 'rad';
  /** Additional CSS class names for the trigger button wrapper. */
  readonly className?: string;
}

// ---------------------------------------------------------------------------
// Copy status state — discriminated union for clearer intent
// ---------------------------------------------------------------------------

type CopyStatus = 'idle' | 'copying' | 'copied' | 'error';
type ShareState = 'idle' | 'creating' | 'ready' | 'fallback';

/** A short code and the calculation it was minted for. */
interface CachedShareCode {
  readonly key: string;
  readonly code: string;
}

/** Mutation response shape for shareCalculation. */
interface ShareCalculationData {
  shareCalculation: {
    id: string;
    shortCode: string;
    latex: string;
    expression: string;
    title: string | null;
    description: string | null;
    result: string | null;
    createdAt: string;
  } | null;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Inline status line shown below the URL preview. */
function StatusLine({ status, shareState }: { status: CopyStatus; shareState: ShareState }) {
  const t = useTranslations('calc.sharePanel');

  if (shareState === 'creating') {
    return (
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="text-xs mt-1 font-medium text-muted-foreground"
      >
        {t('statusCreating')}
      </p>
    );
  }

  const messages: Record<CopyStatus, string | null> = {
    idle: null,
    copying: t('statusCopying'),
    copied: t('statusCopied'),
    error: t('statusError'),
  };

  const msg = messages[status];
  if (!msg) return null;

  return (
    <p
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={cn(
        'text-xs mt-1 font-medium transition-colors',
        status === 'copied' && 'text-calculator-equals',
        status === 'error' && 'text-destructive',
        status === 'copying' && 'text-muted-foreground',
      )}
    >
      {msg}
    </p>
  );
}

/** Small URL preview badge inside the popover. */
function UrlPreview({ url, isLoading }: { url: string; isLoading: boolean }) {
  const t = useTranslations('calc.sharePanel');

  return (
    <div className="rounded-lg bg-muted/60 border border-border px-3 py-2">
      {isLoading ? (
        <div className="flex items-center gap-2">
          <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden="true" />
          <p className="text-xs font-mono text-muted-foreground">{t('generating')}</p>
        </div>
      ) : (
        <p className="text-xs font-mono text-muted-foreground truncate select-all" title={url}>
          {url}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function ShareButton({ expression, result, mode, angle, className }: ShareButtonProps) {
  const t = useTranslations('calc.sharePanel');
  const prefersReducedMotion = useReducedMotion();

  const [open, setOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const [shareState, setShareState] = useState<ShareState>('idle');
  const [hasWebShare, setHasWebShare] = useState(false);
  // The last minted short code, keyed by the calculation it belongs to.
  const [cached, setCached] = useState<CachedShareCode | null>(null);
  // The popover and its copy status belong to the visit that opened them: hiding the page
  // (Activity) closes the popover and drops the status, whose 2.5 s reset timer the hide clears
  // (preserving-ui-state.md, "Expandable UI").
  useLayoutEffect(
    () => () => {
      setOpen(false);
      setCopyStatus('idle');
    },
    [],
  );

  // Detect Web Share API availability (browser-side only)
  useEffect(() => {
    setHasWebShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  // Unique ID for the aria-describedby relationship
  const descId = useId();

  // Apollo mutation for persisting the share
  const [shareCalculation] = useMutation<ShareCalculationData>(SHARE_CALCULATION_MUTATION);

  // Build the payload from current props
  const payload = useMemo(
    (): SharePayload => ({
      expression,
      ...(result !== undefined ? { result } : {}),
      ...(mode !== undefined ? { mode } : {}),
      ...(angle !== undefined ? { angle } : {}),
    }),
    [expression, result, mode, angle],
  );

  // One short code per (expression, result): the mutation input carries nothing else.
  const shareKey = JSON.stringify([expression, result ?? null]);
  const shortCode = cached?.key === shareKey ? cached.code : null;

  // The popover shows the permalink once one exists, otherwise the query-param URL
  const previewUrl = shortCode ? createPermalinkUrl(shortCode) : createShareUrl(payload);

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    setOpen(nextOpen);
    setCopyStatus('idle');
  }, []);

  // The in-flight mutation for one calculation, so concurrent callers share one round trip.
  const inflightRef = useRef<{ key: string; promise: Promise<string | null> } | null>(null);

  /**
   * Returns the short code for the current calculation, creating the share row
   * once per calculation. Resolves to `null` when the API is unavailable.
   */
  const ensureShortCode = useCallback((): Promise<string | null> => {
    if (shortCode) return Promise.resolve(shortCode);
    if (inflightRef.current?.key === shareKey) return inflightRef.current.promise;

    setShareState('creating');
    const promise = (async (): Promise<string | null> => {
      try {
        const { data } = await shareCalculation({
          variables: {
            latex: convertToLatex(expression),
            expression,
            ...(result !== undefined ? { result } : {}),
          },
        });
        const code = data?.shareCalculation?.shortCode;
        if (code) {
          setCached({ key: shareKey, code });
          setShareState('ready');
          return code;
        }
      } catch {
        // API unreachable: the query-param URL is the fallback
      }
      // A failed attempt may be retried by the next click
      if (inflightRef.current?.key === shareKey) inflightRef.current = null;
      setShareState('fallback');
      return null;
    })();
    inflightRef.current = { key: shareKey, promise };
    return promise;
  }, [expression, result, shareCalculation, shareKey, shortCode]);

  // Reset timer ref — cleared on unmount, on hide and before each new reset
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Copy to clipboard. WebKit requires transient user activation for the clipboard
  // write, so no await may precede it: the pending mutation is handed to
  // ClipboardItem as a promised Blob instead.
  const handleCopy = useCallback(async () => {
    setCopyStatus('copying');

    let success: boolean;
    if (shortCode) {
      success = await copyPermalinkUrl(shortCode);
    } else if (
      typeof ClipboardItem !== 'undefined' &&
      typeof navigator.clipboard?.write === 'function'
    ) {
      const text = ensureShortCode().then(
        (code) =>
          new Blob([code ? createPermalinkUrl(code) : createShareUrl(payload)], {
            type: 'text/plain',
          }),
      );
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]);
        success = true;
      } catch {
        success = false;
      }
    } else {
      const code = await ensureShortCode();
      success = code ? await copyPermalinkUrl(code) : await copyShareUrl(payload);
    }

    setCopyStatus(success ? 'copied' : 'error');

    if (success) {
      // Clear any pending reset timer before scheduling a new one
      if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        setCopyStatus('idle');
        resetTimerRef.current = null;
      }, 2500);
    }
  }, [ensureShortCode, payload, shortCode]);

  // Clear the reset timer when the component unmounts or Activity hides it
  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current);
    };
  }, []);

  // Web Share API. navigator.share needs transient user activation, so it is called
  // before any await; a code that is not minted yet is created in the background.
  const handleWebShare = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.share) return;

    const url = shortCode ? createPermalinkUrl(shortCode) : createShareUrl(payload);
    if (!shortCode) void ensureShortCode();
    const shareText = expression
      ? `${expression}${result ? ` = ${result}` : ''}`
      : t('shareFallbackText');

    try {
      await navigator.share({
        title: t('shareTitle'),
        text: shareText,
        url,
      });
    } catch {
      // A dismissed share sheet (AbortError) and an unsupported payload both leave nothing to do
    }
    // Close popover after sharing regardless of result
    setOpen(false);
  }, [ensureShortCode, expression, payload, result, shortCode, t]);

  const isDisabled = expression.trim() === '';
  const isCreating = shareState === 'creating';

  // Animation variants respecting prefers-reduced-motion
  const popoverVariants = prefersReducedMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, scale: 0.96, y: -6 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.96, y: -6 },
      };

  const transition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.18, ease: [0.4, 0, 0.2, 1] as const };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <PopoverPrimitive.Trigger asChild>
        <Button
          variant="ghost"
          size="sm"
          disabled={isDisabled}
          aria-label={t('triggerLabel')}
          aria-describedby={isDisabled ? undefined : descId}
          className={cn(
            'gap-1.5 text-muted-foreground hover:text-foreground transition-colors',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            className,
          )}
        >
          <Share2 className="size-4" aria-hidden="true" />
          <span>{t('trigger')}</span>
        </Button>
      </PopoverPrimitive.Trigger>

      {/* Hidden description for screen readers */}
      <span id={descId} className="sr-only">
        {t('triggerDescription')}
      </span>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-label={t('panelLabel')}
          className="z-50 w-72 outline-none"
          onOpenAutoFocus={(e) => {
            // Prevent Radix from stealing focus away from the first focusable
            // child — we manage focus ourselves below.
            e.preventDefault();
          }}
        >
          <AnimatePresence mode="wait">
            {open && (
              <m.div
                key="share-popover"
                variants={popoverVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={transition}
                className={cn('rounded-2xl border border-border bg-popover p-4 shadow-overlay')}
              >
                {/* Header */}
                <div className="mb-3">
                  <h3 className="text-sm font-semibold text-foreground leading-none">
                    {t('heading')}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    {shareState === 'creating' ? t('hintCreating') : t('hint')}
                  </p>
                </div>

                {/* URL Preview */}
                <UrlPreview url={previewUrl} isLoading={isCreating} />

                {/* Status announcement */}
                <StatusLine status={copyStatus} shareState={shareState} />

                {/* Actions */}
                <div className="mt-3 flex flex-col gap-2">
                  {/* Copy Link */}
                  <button
                    type="button"
                    onClick={handleCopy}
                    disabled={copyStatus === 'copying' || isCreating}
                    className={cn(
                      'flex items-center justify-center gap-2 w-full rounded-xl px-3 py-2.5',
                      'text-sm font-semibold transition-all duration-200',
                      'bg-primary text-primary-foreground',
                      'hover:bg-primary/90 hover:-translate-y-0.5',
                      'active:scale-[0.98]',
                      'disabled:pointer-events-none disabled:opacity-60',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    )}
                    aria-label={copyStatus === 'copied' ? t('copiedLabel') : t('copyLabel')}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {copyStatus === 'copied' ? (
                        <m.span
                          key="check"
                          initial={
                            prefersReducedMotion ? { opacity: 0 } : { scale: 0.6, opacity: 0 }
                          }
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.6, opacity: 0 }}
                          transition={{ duration: prefersReducedMotion ? 0 : 0.15 }}
                          className="flex items-center gap-2"
                        >
                          <Check className="size-4" aria-hidden="true" />
                          {t('copied')}
                        </m.span>
                      ) : isCreating ? (
                        <m.span
                          key="loading"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: prefersReducedMotion ? 0 : 0.12 }}
                          className="flex items-center gap-2"
                        >
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          {t('creating')}
                        </m.span>
                      ) : (
                        <m.span
                          key="copy"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: prefersReducedMotion ? 0 : 0.12 }}
                          className="flex items-center gap-2"
                        >
                          <Copy className="size-4" aria-hidden="true" />
                          {t('copy')}
                        </m.span>
                      )}
                    </AnimatePresence>
                  </button>

                  {/* Web Share API — only rendered when available */}
                  {hasWebShare && (
                    <button
                      type="button"
                      onClick={handleWebShare}
                      disabled={isCreating}
                      className={cn(
                        'flex items-center justify-center gap-2 w-full rounded-xl px-3 py-2.5',
                        'text-sm font-medium transition-all duration-200',
                        'border border-border bg-background text-foreground',
                        'hover:bg-accent hover:border-accent-foreground/20',
                        'active:scale-[0.98]',
                        'disabled:pointer-events-none disabled:opacity-60',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                      )}
                      aria-label={t('systemShareLabel')}
                    >
                      <ExternalLink className="size-4" aria-hidden="true" />
                      {t('systemShare')}
                    </button>
                  )}
                </div>

                {/* Expression summary */}
                {expression && (
                  <p className="mt-3 pt-3 border-t border-border text-xs text-muted-foreground font-mono truncate">
                    <span className="text-muted-foreground mr-1">{t('expressionPrefix')}</span>
                    {expression}
                    {result !== undefined && (
                      <>
                        <span className="text-muted-foreground mx-1">=</span>
                        <span className="text-calculator-equals">{result}</span>
                      </>
                    )}
                  </p>
                )}
              </m.div>
            )}
          </AnimatePresence>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
