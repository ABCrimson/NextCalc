'use client';

/**
 * VariableSliders — Desmos-style interactive parameter sliders for 2D plots.
 *
 * Automatically detects free parameters in one or more math expressions (any
 * identifier that is not a known axis variable, math constant, or built-in
 * function name) and renders a compact slider row for each one.
 *
 * Features:
 *  - Per-slider min/max editing via inline click-to-edit number inputs
 *  - Step size auto-chosen from range (1/200 of span, clamped to 4 d.p.)
 *  - Real-time value display (4 significant figures)
 *  - Desmos-style play-button animation per slider (loop / bounce / once
 *    modes, 0.5–4× speed) driven by ONE component-level rAF loop whose tick
 *    is a React 19.3 useEffectEvent (reads latest state, no re-subscribes)
 *  - prefers-reduced-motion respected: nothing auto-plays, and flipping the
 *    OS setting on mid-animation pauses every slider
 *  - Keyboard navigation (arrow keys, Home/End)
 *  - Fully ARIA-labelled range inputs for screen readers
 *  - Motion entrance animation
 *  - Zero `any` — strict TypeScript throughout
 *
 * @module components/plot/variable-sliders
 */

import { extractVariables } from '@nextcalc/math-engine';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  MoveRight,
  Pause,
  Play,
  Repeat,
  SlidersHorizontal,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { ChangeEvent, KeyboardEvent } from 'react';
import { useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/hooks/use-reduced-motion';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Identifiers that should never appear as slider parameters.
 * Covers: axis variables, math constants, and every built-in function name
 * that the math-engine parser recognises as a FunctionNode (not a SymbolNode).
 * `extractVariables` already skips FunctionNode names, but constants like
 * "pi", "e", "i" and "tau" appear as SymbolNodes and need explicit exclusion.
 */
const EXCLUDED_NAMES = new Set([
  // Axis / parameter variables
  'x',
  'y',
  'z',
  't',
  'theta',
  'u',
  'v',
  'r',
  'n',
  // Mathematical constants
  'pi',
  'e',
  'i',
  'tau',
  'inf',
  'infinity',
  'nan',
  // Greek forms commonly typed by users
  'π',
  'τ',
]);

const DEFAULT_MIN = -10;
const DEFAULT_MAX = 10;
const DEFAULT_VALUE = 1;

/** Time for one full min→max sweep at 1× speed. */
export const SWEEP_DURATION_MS = 4000;

/** Speed multipliers cycled by the speed button. */
export const SPEED_STEPS = [0.5, 1, 2, 4] as const;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SliderConfig {
  /** Current slider value */
  value: number;
  /** Range minimum */
  min: number;
  /** Range maximum */
  max: number;
}

/** Map from parameter name to its current slider configuration. */
export type SliderValues = Record<string, SliderConfig>;

/** Animation playback mode for a single slider. */
export type SliderAnimMode = 'loop' | 'bounce' | 'once';

/** Runtime animation state for a single slider — local UI state only. */
interface SliderAnim {
  mode: SliderAnimMode;
  speed: number;
  direction: 1 | -1;
}

export interface VariableSlidersProps {
  /**
   * One or more expression strings to scan for free parameters.
   * When multiple expressions are provided (e.g. x(t) and y(t)) the union of
   * their free parameters is displayed.
   */
  expressions: string[];
  /**
   * Called every time any slider value changes, with the full map of
   * { paramName -> value } suitable for passing to `evaluate()`.
   */
  onChange: (values: Record<string, number>) => void;
  /** Optional extra class names applied to the container */
  className?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Round a step to at most 4 decimal places to avoid floating-point noise. */
function niceStep(min: number, max: number): number {
  const span = Math.abs(max - min) || 1;
  const raw = span / 200;
  // Clamp to 4 decimal places
  return Math.max(0.0001, parseFloat(raw.toFixed(4)));
}

/** Format a value for display: up to 4 significant figures, no trailing zeros. */
function formatValue(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  return parseFloat(v.toPrecision(4)).toString();
}

/** Parse a free-text number input; return `fallback` if invalid. */
function parseNumber(raw: string, fallback: number): number {
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Given a set of expressions, extract all free parameter names (identifiers
 * that are not in the excluded set and not empty).
 */
function detectParameters(expressions: string[]): string[] {
  const seen = new Set<string>();
  for (const expr of expressions) {
    if (!expr.trim()) continue;
    try {
      const vars = extractVariables(expr);
      for (const v of vars) {
        if (!EXCLUDED_NAMES.has(v)) {
          seen.add(v);
        }
      }
    } catch {
      // Invalid / incomplete expression — ignore and continue
    }
  }
  return Array.from(seen).sort();
}

/** Next animation mode in the loop → bounce → once cycle. */
export function nextMode(mode: SliderAnimMode): SliderAnimMode {
  if (mode === 'loop') return 'bounce';
  if (mode === 'bounce') return 'once';
  return 'loop';
}

/** Next speed multiplier in the 0.5× → 1× → 2× → 4× cycle. */
export function nextSpeed(speed: number): number {
  const idx = (SPEED_STEPS as readonly number[]).indexOf(speed);
  return SPEED_STEPS[(idx + 1) % SPEED_STEPS.length] ?? 1;
}

/**
 * Returns `config` with new bounds applied and the stored value clamped into
 * the new [min, max], so state, display and `onChange` always agree.
 */
export function applyBounds(
  config: SliderConfig,
  bounds: { min?: number; max?: number },
): SliderConfig {
  const min = bounds.min ?? config.min;
  const max = bounds.max ?? config.max;
  return { min, max, value: Math.min(max, Math.max(min, config.value)) };
}

/** Inputs for a single rAF-driven animation step (one slider, one frame). */
export interface SliderStepInput {
  value: number;
  min: number;
  max: number;
  mode: SliderAnimMode;
  speed: number;
  direction: 1 | -1;
  /** Elapsed time since the previous frame, in milliseconds. */
  dt: number;
}

export interface SliderStepResult {
  /** Next slider value, already clamped to [min, max]. */
  value: number;
  /** Next travel direction (only ever flips in 'bounce' mode). */
  direction: 1 | -1;
  /** True once a 'once'-mode sweep has reached max — caller should stop it. */
  finished: boolean;
}

/**
 * Pure, framework-free step function for the Desmos-style slider animation.
 * Advances `value` by `(span / SWEEP_DURATION_MS) * dt * speed` in `direction`,
 * then applies the mode's boundary behavior:
 *  - loop: wraps back to `min` at `max`
 *  - bounce: clamps at the bound and flips `direction`
 *  - once: clamps at `max` and reports `finished: true`
 *
 * Callers are expected to have already verified `max > min` (a degenerate
 * span is a caller-level no-op, not a step to compute).
 */
export function stepSliderValue({
  value,
  min,
  max,
  mode,
  speed,
  direction,
  dt,
}: SliderStepInput): SliderStepResult {
  const span = max - min;
  const delta = (span / SWEEP_DURATION_MS) * dt * speed * direction;
  let next = value + delta;
  let nextDirection = direction;
  let finished = false;

  if (mode === 'loop') {
    if (next >= max) next = min;
  } else if (mode === 'bounce') {
    if (next >= max) {
      next = max;
      nextDirection = -1;
    } else if (next <= min) {
      next = min;
      nextDirection = 1;
    }
  } else {
    // 'once' — stop exactly at max
    if (next >= max) {
      next = max;
      finished = true;
    }
  }

  return { value: next, direction: nextDirection, finished };
}

// ---------------------------------------------------------------------------
// Sub-component: inline editable min/max label
// ---------------------------------------------------------------------------

interface EditableBoundProps {
  value: number;
  label: string;
  onChange: (next: number) => void;
}

function EditableBound({ value, label, onChange }: EditableBoundProps) {
  const t = useTranslations('plots.sliders');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const startEdit = useCallback(() => {
    setDraft(String(value));
    setEditing(true);
  }, [value]);

  // Auto-focus when entering edit mode
  useEffect(() => {
    if (editing) {
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = useCallback(() => {
    const next = parseNumber(draft, value);
    onChange(next);
    setEditing(false);
  }, [draft, value, onChange]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') commit();
      if (e.key === 'Escape') setEditing(false);
    },
    [commit],
  );

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="number"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        aria-label={label}
        className={[
          'w-14 h-5 px-1 text-[10px] font-mono text-center rounded',
          'bg-muted border border-input text-foreground',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        ].join(' ')}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={startEdit}
      aria-label={t('editBound', { label, value: formatValue(value) })}
      title={t('editBoundTitle', { label })}
      className={[
        'w-14 h-5 px-1 text-[10px] font-mono text-center rounded cursor-pointer',
        'text-muted-foreground hover:text-foreground hover:bg-muted/60',
        'transition-colors duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      ].join(' ')}
    >
      {formatValue(value)}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Sub-component: single slider row
// ---------------------------------------------------------------------------

interface SliderRowProps {
  name: string;
  config: SliderConfig;
  anim: SliderAnim | undefined;
  onValueChange: (name: string, value: number) => void;
  onMinChange: (name: string, min: number) => void;
  onMaxChange: (name: string, max: number) => void;
  onTogglePlay: (name: string) => void;
  onCycleMode: (name: string) => void;
  onCycleSpeed: (name: string) => void;
}

const MODE_ICONS = {
  loop: Repeat,
  bounce: ArrowLeftRight,
  once: MoveRight,
} as const;

function SliderRow({
  name,
  config,
  anim,
  onValueChange,
  onMinChange,
  onMaxChange,
  onTogglePlay,
  onCycleMode,
  onCycleSpeed,
}: SliderRowProps) {
  const t = useTranslations('plots.sliders');
  const { value, min, max } = config;
  const step = niceStep(min, max);

  // Clamp current value to [min, max] when bounds change
  const clampedValue = Math.min(max, Math.max(min, value));

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      onValueChange(name, parseFloat(e.target.value));
    },
    [name, onValueChange],
  );

  const handleMinChange = useCallback(
    (next: number) => {
      // Ensure min < max
      if (next >= max) return;
      onMinChange(name, next);
    },
    [name, max, onMinChange],
  );

  const handleMaxChange = useCallback(
    (next: number) => {
      if (next <= min) return;
      onMaxChange(name, next);
    },
    [name, min, onMaxChange],
  );

  const playing = anim !== undefined;
  const ModeIcon = anim ? MODE_ICONS[anim.mode] : Repeat;
  const modeLabel = anim
    ? anim.mode === 'loop'
      ? t('modeLoop')
      : anim.mode === 'bounce'
        ? t('modeBounce')
        : t('modeOnce')
    : t('modeLoop');

  const iconButtonClass = [
    'flex-shrink-0 size-5 flex items-center justify-center rounded',
    'hover:bg-cyan-500/20 text-foreground',
    'transition-colors duration-150',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
  ].join(' ');

  return (
    <m.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -8 }}
      transition={{ duration: 0.18 }}
      className="flex items-center gap-2 min-w-0"
    >
      {/* Parameter name badge */}
      <span
        className={[
          'flex-shrink-0 size-6 flex items-center justify-center',
          'rounded bg-linear-to-br/oklab from-cyan-500/20 to-blue-500/20',
          'border border-cyan-500/30',
          'text-xs font-bold font-mono text-foreground',
        ].join(' ')}
        aria-hidden="true"
      >
        {name}
      </span>

      {/* Play/Pause animation toggle */}
      <button
        type="button"
        onClick={() => onTogglePlay(name)}
        aria-pressed={playing}
        aria-label={playing ? t('pause', { name }) : t('play', { name })}
        className={iconButtonClass}
      >
        {playing ? (
          <Pause className="size-3.5" aria-hidden="true" />
        ) : (
          <Play className="size-3.5" aria-hidden="true" />
        )}
      </button>

      {/* Mode + speed controls — only while animating */}
      {anim && (
        <>
          <button
            type="button"
            onClick={() => onCycleMode(name)}
            aria-label={`${t('animationMode', { name })}: ${modeLabel}`}
            title={modeLabel}
            className={iconButtonClass}
          >
            <ModeIcon className="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onCycleSpeed(name)}
            aria-label={t('speed', { name, speed: anim.speed })}
            className={[
              'flex-shrink-0 h-5 min-w-7 px-1 rounded text-[10px] font-mono font-bold',
              'hover:bg-cyan-500/20 text-foreground',
              'transition-colors duration-150',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            ].join(' ')}
          >
            {anim.speed}×
          </button>
        </>
      )}

      {/* Min bound (click to edit) */}
      <EditableBound value={min} label={t('minFor', { name })} onChange={handleMinChange} />

      {/* The range slider */}
      <div className="relative flex-1 min-w-0 flex items-center">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={clampedValue}
          onChange={handleChange}
          aria-label={t('sliderAria', {
            name,
            value: formatValue(clampedValue),
            min,
            max,
          })}
          aria-valuetext={formatValue(clampedValue)}
          className={[
            'w-full h-1.5 cursor-pointer appearance-none rounded-full',
            // Track styling via CSS custom properties injected below
            'bg-linear-to-r/oklab from-cyan-500/40 to-blue-500/40',
            '[&::-webkit-slider-thumb]:appearance-none',
            '[&::-webkit-slider-thumb]:size-3.5',
            '[&::-webkit-slider-thumb]:rounded-full',
            '[&::-webkit-slider-thumb]:bg-linear-to-br/oklab',
            '[&::-webkit-slider-thumb]:from-cyan-400 [&::-webkit-slider-thumb]:to-blue-400',
            '[&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-cyan-300/50',
            '[&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:active:cursor-grabbing',
            '[&::-webkit-slider-thumb]:transition-transform',
            '[&::-webkit-slider-thumb]:hover:scale-125',
            '[&::-moz-range-thumb]:size-3.5',
            '[&::-moz-range-thumb]:rounded-full',
            '[&::-moz-range-thumb]:bg-linear-to-br/oklab',
            '[&::-moz-range-thumb]:from-cyan-400 [&::-moz-range-thumb]:to-blue-400',
            '[&::-moz-range-thumb]:border [&::-moz-range-thumb]:border-cyan-300/50',
            '[&::-moz-range-thumb]:cursor-grab',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          ].join(' ')}
        />
      </div>

      {/* Max bound (click to edit) */}
      <EditableBound value={max} label={t('maxFor', { name })} onChange={handleMaxChange} />

      {/* Current value readout */}
      <span className="flex-shrink-0 w-14 text-right text-xs font-mono font-semibold text-foreground tabular-nums">
        {formatValue(clampedValue)}
      </span>
    </m.div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

/**
 * VariableSliders renders a compact panel of interactive range sliders for
 * every free parameter detected in the provided math expressions.
 *
 * The panel is hidden when no free parameters are found (e.g. pure x-only
 * expressions), so it is safe to mount unconditionally on the plot page.
 *
 * Usage:
 * ```tsx
 * const [sliderValues, setSliderValues] = useState<Record<string, number>>({});
 *
 * // In evaluate call:
 * evaluate(expression, { variables: { x, ...sliderValues } })
 *
 * <VariableSliders
 *   expressions={[fn.expression]}
 *   onChange={setSliderValues}
 * />
 * ```
 */
export function VariableSliders({ expressions, onChange, className = '' }: VariableSlidersProps) {
  const t = useTranslations('plots.sliders');
  const bodyId = useId();

  // Detect free parameter names from all expressions
  const paramNames = useMemo(() => detectParameters(expressions), [expressions]);

  // Slider configuration map: paramName -> { value, min, max }
  const [sliders, setSliders] = useState<SliderValues>(() => {
    const init: SliderValues = {};
    for (const name of paramNames) {
      init[name] = { value: DEFAULT_VALUE, min: DEFAULT_MIN, max: DEFAULT_MAX };
    }
    return init;
  });

  // Per-slider animation state — local UI state, NOT part of the
  // SliderConfig/onChange contract. Entry present == slider is playing.
  const [anims, setAnims] = useState<Record<string, SliderAnim>>({});

  // Collapsed state for the panel
  const [collapsed, setCollapsed] = useState(false);

  const reducedMotion = useReducedMotion();

  // Respect prefers-reduced-motion: nothing here ever auto-plays, and if the
  // user enables reduce-motion while sliders are animating, pause them all.
  // Adjusted during render on a real flip only: an effect would re-run on every
  // Activity show and stop an animation the visitor started on purpose.
  const [prevReducedMotion, setPrevReducedMotion] = useState(reducedMotion);
  if (prevReducedMotion !== reducedMotion) {
    setPrevReducedMotion(reducedMotion);
    if (reducedMotion) setAnims({});
  }

  // When detected parameter list changes:
  //  - Add entries for newly appeared parameters
  //  - Remove entries for parameters that vanished
  useEffect(() => {
    setSliders((prev) => {
      const next: SliderValues = {};
      for (const name of paramNames) {
        next[name] = prev[name] ?? { value: DEFAULT_VALUE, min: DEFAULT_MIN, max: DEFAULT_MAX };
      }
      // Check if anything actually changed to avoid infinite loops
      const prevKeys = Object.keys(prev).sort().join(',');
      const nextKeys = Object.keys(next).sort().join(',');
      if (prevKeys === nextKeys) {
        return prev;
      }
      return next;
    });
  }, [paramNames]);

  // Fire onChange whenever any slider changes
  useEffect(() => {
    const values: Record<string, number> = {};
    for (const [name, cfg] of Object.entries(sliders)) {
      values[name] = cfg.value;
    }
    onChange(values);
  }, [sliders, onChange]);

  const handleValueChange = useCallback((name: string, value: number) => {
    setSliders((prev) => {
      const existing = prev[name];
      if (!existing) return prev;
      return { ...prev, [name]: { ...existing, value } };
    });
  }, []);

  const handleMinChange = useCallback((name: string, min: number) => {
    setSliders((prev) => {
      const existing = prev[name];
      if (!existing) return prev;
      return { ...prev, [name]: applyBounds(existing, { min }) };
    });
  }, []);

  const handleMaxChange = useCallback((name: string, max: number) => {
    setSliders((prev) => {
      const existing = prev[name];
      if (!existing) return prev;
      return { ...prev, [name]: applyBounds(existing, { max }) };
    });
  }, []);

  // ---- Animation controls (React Compiler ON — plain handlers) ----

  const togglePlay = (name: string) => {
    if (anims[name]) {
      setAnims((prev) => {
        const { [name]: _removed, ...rest } = prev;
        return rest;
      });
      return;
    }
    // A finished 'once' run restarts from min for an obvious visual cue
    const cfg = sliders[name];
    if (cfg && cfg.value >= cfg.max) {
      handleValueChange(name, cfg.min);
    }
    setAnims((prev) => ({ ...prev, [name]: { mode: 'loop', speed: 1, direction: 1 } }));
  };

  const cycleMode = (name: string) => {
    setAnims((prev) => {
      const anim = prev[name];
      if (!anim) return prev;
      return { ...prev, [name]: { ...anim, mode: nextMode(anim.mode), direction: 1 } };
    });
  };

  const cycleSpeed = (name: string) => {
    setAnims((prev) => {
      const anim = prev[name];
      if (!anim) return prev;
      return { ...prev, [name]: { ...anim, speed: nextSpeed(anim.speed) } };
    });
  };

  // ---- Single component-level rAF driver ----
  //
  // The tick is a React 19.3 Effect Event: it reads the LATEST sliders/anims
  // without being reactive, so the driver effect below only re-subscribes
  // when animation starts/stops — never per frame or per value change.
  const tick = useEffectEvent((dt: number) => {
    for (const [name, anim] of Object.entries(anims)) {
      const cfg = sliders[name];
      if (!cfg) {
        // Parameter vanished (expression edited) — drop its animation
        setAnims((prev) => {
          const { [name]: _removed, ...rest } = prev;
          return rest;
        });
        continue;
      }
      if (cfg.max - cfg.min <= 0) continue;

      const result = stepSliderValue({
        value: cfg.value,
        min: cfg.min,
        max: cfg.max,
        mode: anim.mode,
        speed: anim.speed,
        direction: anim.direction,
        dt,
      });

      if (result.direction !== anim.direction) {
        setAnims((prev) => {
          const a = prev[name];
          return a ? { ...prev, [name]: { ...a, direction: result.direction } } : prev;
        });
      }

      if (result.finished) {
        // 'once' sweep completed — clear the animation entry
        setAnims((prev) => {
          const { [name]: _removed, ...rest } = prev;
          return rest;
        });
      }

      // Route through the existing value path so onChange keeps firing
      handleValueChange(name, result.value);
    }
  });

  const hasAnims = Object.keys(anims).length > 0;

  useEffect(() => {
    if (!hasAnims) return;
    let rafId = 0;
    let last = performance.now();
    const frame = (now: number) => {
      // Clamp dt so a backgrounded tab doesn't teleport sliders on return
      const dt = Math.min(now - last, 100);
      last = now;
      tick(dt);
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [hasAnims]);

  // Don't render anything when there are no free parameters
  if (paramNames.length === 0) return null;

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={[
        'relative rounded-xl overflow-hidden',
        'bg-card',
        'border border-border',
        className,
      ].join(' ')}
      role="region"
      aria-label={t('panelLabel')}
    >
      {/* Subtle gradient overlay */}
      <div
        className="absolute inset-0 bg-linear-to-br/oklab from-cyan-500/5 to-blue-500/5 pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative">
        {/* Header row */}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className={[
            'w-full flex items-center justify-between px-4 py-2.5',
            'text-left hover:bg-white/5 transition-colors duration-150',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          ].join(' ')}
          aria-expanded={!collapsed}
          aria-controls={bodyId}
        >
          <div className="flex items-center gap-2">
            <SlidersHorizontal
              className="size-3.5 flex-shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-foreground">{t('parameters')}</span>
            <span
              className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-cyan-500/20 text-[10px] font-bold text-foreground"
              role="img"
              aria-label={t('detected', { count: paramNames.length })}
            >
              {paramNames.length}
            </span>
          </div>
          <span className="text-muted-foreground" aria-hidden="true">
            {collapsed ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
          </span>
        </button>

        {/* Slider body */}
        <AnimatePresence initial={false}>
          {!collapsed && (
            <m.div
              id={bodyId}
              key="body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeInOut' }}
              className="overflow-hidden"
            >
              <div className="px-4 pb-3 pt-1 space-y-2.5">
                {/* Column header labels */}
                <div className="flex items-center gap-2 pb-1">
                  <span className="flex-shrink-0 w-6" aria-hidden="true" />
                  <span className="flex-shrink-0 w-5" aria-hidden="true" />
                  <span className="w-14 text-[9px] font-semibold text-muted-foreground text-center uppercase tracking-wide">
                    {t('min')}
                  </span>
                  <span className="flex-1 text-[9px] font-semibold text-muted-foreground text-center uppercase tracking-wide">
                    {t('dragToAdjust')}
                  </span>
                  <span className="w-14 text-[9px] font-semibold text-muted-foreground text-center uppercase tracking-wide">
                    {t('max')}
                  </span>
                  <span className="w-14 text-[9px] font-semibold text-muted-foreground text-right uppercase tracking-wide">
                    {t('value')}
                  </span>
                </div>

                <AnimatePresence>
                  {paramNames.map((name) => {
                    const cfg = sliders[name];
                    if (!cfg) return null;
                    return (
                      <SliderRow
                        key={name}
                        name={name}
                        config={cfg}
                        anim={anims[name]}
                        onValueChange={handleValueChange}
                        onMinChange={handleMinChange}
                        onMaxChange={handleMaxChange}
                        onTogglePlay={togglePlay}
                        onCycleMode={cycleMode}
                        onCycleSpeed={cycleSpeed}
                      />
                    );
                  })}
                </AnimatePresence>

                {/* Hint text */}
                <p className="text-[10px] text-muted-foreground pt-0.5">{t('editRangeHint')}</p>
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </m.div>
  );
}
