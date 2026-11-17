'use client';

import { m } from 'motion/react';
import { type Messages, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef } from 'react';
import type { AngleMode, CalculatorAction } from '@/types/calculator';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface KeyboardProps {
  onInput: (action: CalculatorAction) => void;
  disabled?: boolean;
  /** Current angle mode shown on the DEG/RAD toggle. */
  angleMode?: AngleMode;
  /** Current memory value — used to show M indicator. */
  memory?: number | null;
}

/**
 * Canonical label for every button we render.
 * Discriminated on `kind` so each category gets its own styling and dispatch.
 */
type ButtonKind =
  | 'digit'
  | 'operator'
  | 'equals'
  | 'clear'
  | 'scientific'
  | 'memory'
  | 'angle-toggle';

/** A `calc` message whose value is a plain string, usable as a key description. */
type CalcDescriptionKey = {
  [K in keyof Messages['calc']]: Messages['calc'][K] extends string ? K : never;
}[keyof Messages['calc']];

interface CalcButton {
  /** Visible label on the key face. */
  readonly label: string;
  /**
   * `calc` message that describes the key. The accessible name is the face
   * text followed by this description; without one it is the face text alone.
   */
  readonly ariaKey?: CalcDescriptionKey;
  readonly kind: ButtonKind;
  /**
   * The string payload sent as BUTTON_CLICK.
   * For special actions (angle toggle, memory ops) this is ignored — the
   * click handler dispatches the right action type instead.
   */
  readonly payload?: string;
}

// ---------------------------------------------------------------------------
// Layout definition
// ---------------------------------------------------------------------------

/**
 * Row 1: angle mode toggle + memory controls.
 * These sit above the scientific functions to make their special nature clear.
 */
const UTILITY_ROW: readonly CalcButton[] = [
  { label: 'DEG', kind: 'angle-toggle' },
  { label: 'M+', ariaKey: 'memoryAdd', kind: 'memory' },
  { label: 'MR', ariaKey: 'memoryRecall', kind: 'memory' },
  { label: 'MC', ariaKey: 'memoryClear', kind: 'memory' },
  { label: '(', kind: 'scientific', payload: '(' },
  { label: ')', kind: 'scientific', payload: ')' },
  { label: ',', kind: 'scientific', payload: ',' },
] as const;

/**
 * Row 2: scientific functions that produce a function call token such as
 * "sin(" which the math engine can parse.
 */
const SCIENTIFIC_ROW: readonly CalcButton[] = [
  { label: 'sin', ariaKey: 'sine', kind: 'scientific', payload: 'sin(' },
  { label: 'cos', ariaKey: 'cosine', kind: 'scientific', payload: 'cos(' },
  { label: 'tan', ariaKey: 'tangent', kind: 'scientific', payload: 'tan(' },
  { label: 'log', ariaKey: 'log', kind: 'scientific', payload: 'log10(' },
  { label: 'ln', ariaKey: 'ln', kind: 'scientific', payload: 'ln(' },
  { label: 'exp', ariaKey: 'exp', kind: 'scientific', payload: 'exp(' },
  { label: '√', ariaKey: 'sqrt', kind: 'scientific', payload: 'sqrt(' },
  { label: 'x²', ariaKey: 'square', kind: 'scientific', payload: '^2' },
  { label: '|x|', ariaKey: 'abs', kind: 'scientific', payload: 'abs(' },
  { label: 'n!', ariaKey: 'factorial', kind: 'scientific', payload: '!' },
  { label: 'nCr', ariaKey: 'combinations', kind: 'scientific', payload: 'nCr(' },
  { label: 'mod', ariaKey: 'modulo', kind: 'scientific', payload: '%' },
] as const;

/**
 * Rows 3-7: the standard numeric / operator grid (5 columns, same as before).
 */
const NUMERIC_ROWS: readonly (readonly CalcButton[])[] = [
  [
    { label: '7', kind: 'digit', payload: '7' },
    { label: '8', kind: 'digit', payload: '8' },
    { label: '9', kind: 'digit', payload: '9' },
    { label: '/', ariaKey: 'divide', kind: 'operator', payload: '/' },
    { label: '^', ariaKey: 'power', kind: 'operator', payload: '^' },
  ],
  [
    { label: '4', kind: 'digit', payload: '4' },
    { label: '5', kind: 'digit', payload: '5' },
    { label: '6', kind: 'digit', payload: '6' },
    { label: '*', ariaKey: 'multiply', kind: 'operator', payload: '*' },
    { label: 'π', ariaKey: 'pi', kind: 'scientific', payload: 'pi' },
  ],
  [
    { label: '1', kind: 'digit', payload: '1' },
    { label: '2', kind: 'digit', payload: '2' },
    { label: '3', kind: 'digit', payload: '3' },
    { label: '-', ariaKey: 'minus', kind: 'operator', payload: '-' },
    { label: 'e', ariaKey: 'euler', kind: 'scientific', payload: 'e' },
  ],
  [
    { label: '0', kind: 'digit', payload: '0' },
    { label: '.', ariaKey: 'decimalPoint', kind: 'digit', payload: '.' },
    { label: '=', ariaKey: 'equals', kind: 'equals' },
    { label: '+', ariaKey: 'plus', kind: 'operator', payload: '+' },
    { label: 'C', ariaKey: 'clearAll', kind: 'clear' },
  ],
] as const;

// ---------------------------------------------------------------------------
// Styling helpers
// ---------------------------------------------------------------------------

const BASE =
  'relative overflow-hidden font-semibold transition-all duration-200 active:scale-95 hover:-translate-y-0.5 rounded-2xl backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function getButtonStyle(kind: ButtonKind, isActiveToggle = false): string {
  switch (kind) {
    case 'equals':
      return `${BASE} bg-linear-to-br/oklab from-calculator-equals to-calculator-equals/80 hover:from-calculator-equals-hover hover:to-calculator-equals-hover/80 text-white shadow-lg shadow-calculator-equals/30 hover:shadow-xl hover:shadow-calculator-equals/50 ring-1 ring-white/10`;

    case 'operator':
      return `${BASE} bg-linear-to-br/oklab from-calculator-operator to-calculator-operator/80 hover:from-calculator-operator-hover hover:to-calculator-operator-hover/80 text-white shadow-lg shadow-calculator-operator/30 hover:shadow-xl hover:shadow-calculator-operator/50 ring-1 ring-white/10`;

    case 'clear':
      return `${BASE} bg-linear-to-br/oklab from-destructive to-destructive/80 hover:from-destructive/90 hover:to-destructive/70 text-white shadow-lg shadow-destructive/30 hover:shadow-xl hover:shadow-destructive/50 ring-1 ring-white/10`;

    case 'scientific':
      return `${BASE} bg-linear-to-br/oklab from-calculator-special to-calculator-special/80 hover:from-calculator-special-hover hover:to-calculator-special-hover/80 text-white shadow-md shadow-calculator-special/20 hover:shadow-lg hover:shadow-calculator-special/40 ring-1 ring-white/10`;

    case 'memory':
      return `${BASE} bg-linear-to-br/oklab from-violet-600 to-violet-600/80 hover:from-violet-500 hover:to-violet-500/80 text-white shadow-md shadow-violet-600/20 hover:shadow-lg hover:shadow-violet-600/40 ring-1 ring-white/10`;

    case 'angle-toggle':
      return isActiveToggle
        ? `${BASE} bg-linear-to-br/oklab from-amber-500 to-amber-500/80 hover:from-amber-400 hover:to-amber-400/80 text-white shadow-md shadow-amber-500/30 hover:shadow-lg hover:shadow-amber-500/50 ring-1 ring-white/10`
        : `${BASE} bg-linear-to-br/oklab from-amber-700/60 to-amber-700/40 hover:from-amber-600/70 hover:to-amber-600/50 text-white shadow-md ring-1 ring-white/10`;

    default:
      return `${BASE} bg-linear-to-br/oklab from-calculator-button to-calculator-button/90 hover:from-calculator-button-hover hover:to-calculator-button-hover/90 text-foreground shadow-md hover:shadow-lg border border-border/50 hover:border-border/70`;
  }
}

// ---------------------------------------------------------------------------
// Global key routing
// ---------------------------------------------------------------------------

/** Targets whose keystrokes are never calculator input. */
const EDITABLE_OR_DIALOG =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="dialog"], [role="alertdialog"], dialog';

/** Whether the element is editable through an inherited `contenteditable`. */
function isEditable(element: Element | null): boolean {
  return element instanceof HTMLElement && element.isContentEditable;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function Keyboard({
  onInput,
  disabled = false,
  angleMode = 'deg',
  memory = null,
}: KeyboardProps) {
  const t = useTranslations('calc');
  const keyboardRef = useRef<HTMLDivElement>(null);
  const instructionsId = useId();

  // Page-wide typing goes to the calculator, except where the key belongs to
  // someone else: browser and OS shortcuts (Ctrl/Cmd/Alt chords, such as the
  // Ctrl/Cmd +, - and 0 zoom keys), IME composition, editable fields and open
  // dialogs. Enter evaluates only when focus is on the keypad or nowhere, so
  // Enter on any other control keeps activating that control.
  const handleKeyPress = useCallback(
    (event: KeyboardEvent) => {
      if (disabled) return;
      if (event.defaultPrevented || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(EDITABLE_OR_DIALOG) || isEditable(target)) return;

      const key = event.key;

      if (key === 'Enter') {
        const onKeypad = target !== null && keyboardRef.current?.contains(target) === true;
        if (!onKeypad && target !== document.body && target !== document.documentElement) return;
      } else if (!(/^[0-9+\-*/().^%,]$/.test(key) || key === 'Escape' || key === 'Backspace')) {
        return;
      }

      event.preventDefault();
      onInput({ type: 'KEY_PRESS', payload: key });
    },
    [onInput, disabled],
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.addEventListener('keydown', handleKeyPress);
    return () => document.removeEventListener('keydown', handleKeyPress);
  }, [handleKeyPress]);

  // -------------------------------------------------------------------------
  // Click dispatch logic
  // -------------------------------------------------------------------------

  const handleButtonClick = useCallback(
    (btn: CalcButton) => {
      if (disabled) return;

      switch (btn.kind) {
        case 'equals':
          onInput({ type: 'EVALUATE' });
          return;

        case 'clear':
          onInput({ type: 'CLEAR' });
          return;

        case 'angle-toggle':
          onInput({ type: 'SET_ANGLE_MODE', payload: angleMode === 'deg' ? 'rad' : 'deg' });
          return;

        case 'memory':
          if (btn.label === 'M+') {
            onInput({ type: 'MEMORY_ADD' });
            return;
          }
          if (btn.label === 'MR') {
            onInput({ type: 'MEMORY_RECALL' });
            return;
          }
          if (btn.label === 'MC') {
            onInput({ type: 'MEMORY_CLEAR' });
            return;
          }
          return;

        default:
          onInput({ type: 'BUTTON_CLICK', payload: btn.payload ?? btn.label });
      }
    },
    [disabled, angleMode, onInput],
  );

  // -------------------------------------------------------------------------
  // Shared motion config
  // -------------------------------------------------------------------------

  const sharedTap = disabled ? {} : { scale: 0.95 };
  const sharedHover = disabled ? {} : { scale: 1.05, y: -2 };

  // -------------------------------------------------------------------------
  // Render helpers
  // -------------------------------------------------------------------------

  const renderButton = (btn: CalcButton, rowIdx: number, colIdx: number) => {
    const isAngleToggle = btn.kind === 'angle-toggle';
    // For the angle toggle, show the CURRENT mode so users know what is active
    const faceLabel = isAngleToggle ? angleMode.toUpperCase() : btn.label;
    // The name starts with the face text (WCAG 2.5.3 Label in Name) and the
    // translated description follows it.
    const description = isAngleToggle
      ? t(angleMode === 'deg' ? 'angleDeg' : 'angleRad')
      : btn.ariaKey
        ? t(btn.ariaKey)
        : undefined;
    const ariaLabel = description ? `${faceLabel}, ${description}` : faceLabel;

    // Memory recall is disabled when nothing is stored
    const isMrDisabled = btn.label === 'MR' && memory === null;
    const isMcDisabled = btn.label === 'MC' && memory === null;
    const isEffectivelyDisabled = disabled || isMrDisabled || isMcDisabled;

    return (
      <m.button
        key={`${rowIdx}-${colIdx}-${btn.label}`}
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: isEffectivelyDisabled ? 0.4 : 1, scale: 1 }}
        transition={{
          duration: 0.3,
          delay: 0.3 + rowIdx * 0.04 + colIdx * 0.015,
          ease: [0.4, 0, 0.2, 1],
        }}
        whileHover={isEffectivelyDisabled ? {} : sharedHover}
        whileTap={isEffectivelyDisabled ? {} : sharedTap}
        onClick={() => handleButtonClick(btn)}
        disabled={isEffectivelyDisabled}
        className={`${getButtonStyle(btn.kind, isAngleToggle && angleMode === 'deg')} w-full text-sm ${isEffectivelyDisabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
        aria-label={ariaLabel}
      >
        <span className="relative z-10 leading-none py-2.5 px-1 flex items-center justify-center min-h-11">
          {faceLabel}
        </span>
        {/* Shine sweep */}
        <m.div
          className="absolute inset-0 bg-linear-to-tr/oklab from-transparent via-white/10 to-transparent"
          initial={{ x: '-100%' }}
          whileHover={{ x: '100%' }}
          transition={{ duration: 0.6 }}
        />
      </m.button>
    );
  };

  // -------------------------------------------------------------------------
  // JSX
  // -------------------------------------------------------------------------

  return (
    <>
      {/* Screen reader instructions */}
      <p id={instructionsId} className="sr-only">
        {t('keyboardSrInstructions')}
      </p>

      {/* Memory indicator — shows stored value when memory is non-null */}
      {memory !== null && (
        <div
          className="flex items-center gap-1.5 text-xs text-violet-400 font-mono mb-1"
          role="status"
          aria-live="polite"
          aria-label={t('memoryContains', { value: memory })}
        >
          <span className="inline-block size-2 rounded-full bg-violet-400" aria-hidden="true" />M ={' '}
          {memory}
        </div>
      )}

      <m.div
        ref={keyboardRef}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.2, ease: [0.4, 0, 0.2, 1] }}
        className="space-y-2"
        role="group"
        aria-label={t('keyboard')}
        aria-describedby={instructionsId}
      >
        {/* ---------------------------------------------------------------- */}
        {/* Row 1: Utility — angle toggle + memory + parentheses              */}
        {/* ---------------------------------------------------------------- */}
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${UTILITY_ROW.length}, minmax(0, 1fr))` }}
          role="group"
          aria-label={t('utilityControls')}
        >
          {UTILITY_ROW.map((btn, colIdx) => renderButton(btn, 0, colIdx))}
        </div>

        {/* ---------------------------------------------------------------- */}
        {/* Row 2: Scientific functions (12 buttons, 6 per sub-row)           */}
        {/* ---------------------------------------------------------------- */}
        <div role="group" aria-label={t('scientificFunctions')} className="space-y-2">
          <div className="grid grid-cols-6 gap-2">
            {SCIENTIFIC_ROW.slice(0, 6).map((btn, colIdx) => renderButton(btn, 1, colIdx))}
          </div>
          <div className="grid grid-cols-6 gap-2">
            {SCIENTIFIC_ROW.slice(6).map((btn, colIdx) => renderButton(btn, 2, colIdx))}
          </div>
        </div>

        {/* ---------------------------------------------------------------- */}
        {/* Divider                                                           */}
        {/* ---------------------------------------------------------------- */}
        <div className="border-t border-border/30 my-1" aria-hidden="true" />

        {/* ---------------------------------------------------------------- */}
        {/* Rows 3–6: Numeric + operator grid (5 columns)                    */}
        {/* ---------------------------------------------------------------- */}
        {NUMERIC_ROWS.map((row, rowIdx) => (
          <div key={row[0]?.label ?? rowIdx} className="grid grid-cols-5 gap-2">
            {row.map((btn, colIdx) => renderButton(btn, rowIdx + 3, colIdx))}
          </div>
        ))}
      </m.div>
    </>
  );
}
