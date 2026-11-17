'use client';

/**
 * Toolbar for managing plot annotations.
 *
 * Provides three modes: idle, placing a text label, and placing an arrow
 * (two-click: first click = tail, second click = head).  The toolbar also
 * shows a "Clear All" button and communicates the current placement mode so
 * the parent can style the canvas cursor accordingly.
 *
 * The component is purely controlled — all state lives in the parent.
 *
 * @module components/plots/AnnotationToolbar
 */

import { MousePointerClick, MoveRight, Tag, Trash2 } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useEffect } from 'react';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AnnotationMode =
  | 'idle'
  | 'placing-label'
  | 'placing-arrow-tail' // waiting for the first click (tail)
  | 'placing-arrow-head'; // waiting for the second click (head)

export interface AnnotationToolbarProps {
  mode: AnnotationMode;
  onModeChange: (mode: AnnotationMode) => void;
  onClearAll: () => void;
  /** Total number of annotations currently on the plot. */
  annotationCount: number;
}

// ---------------------------------------------------------------------------
// Animation variants
// ---------------------------------------------------------------------------

const hintVariants = {
  hidden: { opacity: 0, y: -6, height: 0 },
  visible: {
    opacity: 1,
    y: 0,
    height: 'auto',
    transition: { duration: 0.2, ease: [0.4, 0, 0.2, 1] as const },
  },
  exit: { opacity: 0, y: -4, height: 0, transition: { duration: 0.15 } },
};

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

type HintKey = 'hintLabel' | 'hintArrowTail' | 'hintArrowHead';

function modeHintKey(mode: AnnotationMode): HintKey | null {
  switch (mode) {
    case 'placing-label':
      return 'hintLabel';
    case 'placing-arrow-tail':
      return 'hintArrowTail';
    case 'placing-arrow-head':
      return 'hintArrowHead';
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// ToolbarButton — internal reusable button
// ---------------------------------------------------------------------------

interface ToolbarButtonProps {
  label: string;
  title: string;
  icon: ReactNode;
  isActive?: boolean;
  isDestructive?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function ToolbarButton({
  label,
  title,
  icon,
  isActive = false,
  isDestructive = false,
  disabled = false,
  onClick,
}: ToolbarButtonProps) {
  const base = [
    'inline-flex items-center gap-1.5 px-2.5 py-1.5',
    'rounded-lg text-xs font-medium border',
    'transition-all duration-150 ease-out',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    'disabled:opacity-40 disabled:pointer-events-none',
  ];

  // Theme tokens keep each state legible in both themes: the destructive label
  // is foreground text beside a destructive icon, the active state uses the
  // plot accent.
  const style = isDestructive
    ? 'text-foreground border-destructive/60 bg-destructive/10 hover:bg-destructive/20 hover:border-destructive [&_svg]:text-destructive'
    : isActive
      ? 'text-accent-plot-fg border-accent-plot/70 bg-accent-plot/10 shadow-sm shadow-accent-plot/25'
      : 'text-muted-foreground border-border bg-background/50 hover:bg-background/80 hover:text-foreground hover:border-border';

  return (
    <m.button
      type="button"
      title={title}
      aria-description={title}
      aria-pressed={isActive}
      disabled={disabled}
      onClick={onClick}
      whileHover={{ scale: disabled ? 1 : 1.03 }}
      whileTap={{ scale: disabled ? 1 : 0.97 }}
      className={[...base, style].join(' ')}
    >
      {icon}
      <span>{label}</span>
    </m.button>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function AnnotationToolbar({
  mode,
  onModeChange,
  onClearAll,
  annotationCount,
}: AnnotationToolbarProps) {
  const t = useTranslations('plots.annotations');
  // Press Escape to cancel any active placement mode.
  useEffect(() => {
    if (mode === 'idle') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onModeChange('idle');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, onModeChange]);

  const hintKey = modeHintKey(mode);
  const isPlacing = mode !== 'idle';

  return (
    <div className="flex flex-col gap-1.5" role="toolbar" aria-label={t('toolbarLabel')}>
      {/* Button row */}
      <div className="flex items-center flex-wrap gap-1.5">
        {/* Add Label */}
        <ToolbarButton
          label={t('addLabel')}
          title={t('addLabelTitle')}
          icon={<Tag className="size-3.5" />}
          isActive={mode === 'placing-label'}
          onClick={() => onModeChange(mode === 'placing-label' ? 'idle' : 'placing-label')}
        />

        {/* Add Arrow */}
        <ToolbarButton
          label={
            mode === 'placing-arrow-tail'
              ? t('setStart')
              : mode === 'placing-arrow-head'
                ? t('setEnd')
                : t('addArrow')
          }
          title={t('addArrowTitle')}
          icon={<MoveRight className="size-3.5" />}
          isActive={mode === 'placing-arrow-tail' || mode === 'placing-arrow-head'}
          onClick={() => {
            if (mode === 'placing-arrow-tail' || mode === 'placing-arrow-head') {
              onModeChange('idle');
            } else {
              onModeChange('placing-arrow-tail');
            }
          }}
        />

        {/* Clear All */}
        <ToolbarButton
          label={t('clearAll')}
          title={t('clearAllTitle')}
          icon={<Trash2 className="size-3.5" />}
          isDestructive
          disabled={annotationCount === 0}
          onClick={onClearAll}
        />

        {/* Count badge */}
        {annotationCount > 0 && (
          <span
            className="ml-auto text-[10px] font-mono text-muted-foreground tabular-nums"
            role="status"
            aria-live="polite"
            aria-label={t('count', { count: annotationCount })}
          >
            {t('count', { count: annotationCount })}
          </span>
        )}
      </div>

      {/* Placement hint pill */}
      <AnimatePresence mode="wait">
        {isPlacing && hintKey && (
          <m.div
            key={mode}
            variants={hintVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="
              flex items-center gap-2 px-3 py-1.5 rounded-md overflow-hidden
              text-xs text-accent-plot-fg
              bg-accent-plot/10 border border-accent-plot/30
            "
            role="status"
            aria-live="polite"
          >
            <MousePointerClick className="size-3.5 shrink-0 animate-pulse" />
            <span>{t(hintKey)}</span>
            <span className="ml-auto text-[10px] text-muted-foreground shrink-0">
              {t('escToCancel')}
            </span>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
