'use client';

/**
 * ZKPComputeVisualizer
 *
 * GPU-accelerated Zero-Knowledge Proof batch verifier visualiser.
 *
 * What it does:
 * 1. Generates N Schnorr protocol rounds (commitment → challenge → response).
 * 2. Runs the WebGPU batch_verify compute kernel (when available) and the CPU
 *    verifier, and cross-checks the GPU verdicts against the BigInt reference ones: on any
 *    disagreement the BigInt reference verdicts are shown and the mismatch is flagged.
 * 3. Renders a live animated grid of "commitment cells" — each cell shows its
 *    state (pending → verifying → verified / failed) with a fill per state.
 * 4. Displays a side-by-side CPU vs GPU timing comparison.
 *
 * Follows project conventions:
 * - React 19.3: no forwardRef, ref as prop, named imports only.
 * - TypeScript strict mode / `exactOptionalPropertyTypes`.
 * - Zero `any` / `as any`.
 * - Opaque paper card style with a hairline border.
 * - Text in ink tokens (Tailwind semantic classes). Verified and failed cells carry an icon and
 *   every cell's aria-label names its state; the cell fills (cellColor) still differ by hue.
 * - Motion for all animations.
 * - ARIA labels, live regions, roving-tabindex grid navigation, reduced motion.
 */

import { BarChart2, Cpu, Info, Lock, Play, RotateCcw, ShieldCheck, X, Zap } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useFormatter, useTranslations } from 'next-intl';
import type { KeyboardEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  type BatchVerifyResult,
  cpuBatchVerify,
  gpuBatchVerify,
  isWebGPUAvailable,
  referenceBatchVerify,
  type SchnorrRound,
} from './webgpu-zkp';
import { modPow, randomBelow } from './zkp-math';

// ─── Types ────────────────────────────────────────────────────────────────────

type CellState = 'idle' | 'verifying' | 'verified' | 'failed';

interface CommitmentCell {
  index: number;
  t: number; // commitment
  c: number; // challenge
  s: number; // response
  y: number; // public key
  state: CellState;
  isValid: boolean;
}

export interface ZKPComputeVisualizerProps {
  /** Number of Schnorr rounds to demonstrate. Default: 64. */
  roundCount?: number;
  /** Whether to inject some failing rounds. Default: true. */
  injectFailures?: boolean;
  className?: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

// Small demo prime for visual purposes (not cryptographically secure)
const DEMO_P = 32452843;
const DEMO_G = 5;

const PANEL = 'bg-card ' + 'border border-border ';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function safeNumber(n: bigint): number {
  // Clamp to safe u32 range for the GPU buffer (our prime is < 2^25)
  const MAX = BigInt(DEMO_P);
  return Number(n % MAX);
}

function generateRound(injectFailure: boolean): SchnorrRound {
  const p = BigInt(DEMO_P);
  const g = BigInt(DEMO_G);

  // Prover's secret x ∈ [1, 1_000_000]
  const x = randomBelow(1_000_000n) + 1n;
  const y = safeNumber(modPow(g, x, p)); // public key y = g^x mod p

  // Commitment: random r, t = g^r mod p
  const rRand = randomBelow(1_000_000n) + 1n;
  const t = safeNumber(modPow(g, rRand, p));

  // Challenge c
  const c = Number(randomBelow(1_000_000n)) + 1;
  const cBig = BigInt(c);

  // Response: s = r + c*x mod (p-1)
  const pMinus1 = p - 1n;
  let s = safeNumber((rRand + cBig * x) % pMinus1);

  if (injectFailure) {
    // Corrupt the response slightly so verification fails
    s = (s + 1) % DEMO_P;
  }

  return { t, c, s, y, g: DEMO_G, p: DEMO_P };
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ZKPComputeVisualizer({
  roundCount = 64,
  injectFailures = true,
  className,
}: ZKPComputeVisualizerProps) {
  const format = useFormatter();
  const t = useTranslations('algorithms.zkp');
  const reduceMotion = useReducedMotion();
  // ── State ──────────────────────────────────────────────────────────────────
  const [cells, setCells] = useState<CommitmentCell[]>([]);
  const [gpuResult, setGpuResult] = useState<BatchVerifyResult | null>(null);
  const [cpuResult, setCpuResult] = useState<BatchVerifyResult | null>(null);
  const [phase, setPhase] = useState<'idle' | 'generating' | 'gpu' | 'cpu' | 'revealing' | 'done'>(
    'idle',
  );
  /** Rounds where the GPU verdict differs from the BigInt reference verdict (0 when no GPU ran). */
  const [gpuMismatches, setGpuMismatches] = useState(0);
  const [webGPUSupported, setWebGPUSupported] = useState<boolean | null>(null);
  const [selectedCell, setSelectedCell] = useState<number | null>(null);
  /** The single gridcell in the tab order (roving tabindex). */
  const [activeCell, setActiveCell] = useState(0);
  const cellRefs = useRef(new Map<number, HTMLButtonElement>());
  const roundsRef = useRef<SchnorrRound[]>([]);
  /** Bumped by every rebuild, run, hide and unmount; async work from an older run stops. */
  const runIdRef = useRef(0);
  const timersRef = useRef(new Set<number>());
  /** Verdicts of the reveal in progress; a hide finishes the reveal from them. */
  const pendingVerdictsRef = useRef<readonly boolean[] | null>(null);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
  }, []);

  const cancelPending = useCallback(() => {
    runIdRef.current++;
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current.clear();
  }, []);

  useEffect(() => cancelPending, [cancelPending]);

  // ── WebGPU detection ───────────────────────────────────────────────────────
  useEffect(() => {
    let active = true;
    isWebGPUAvailable().then(
      (ok) => {
        if (active) setWebGPUSupported(ok);
      },
      () => {
        if (active) setWebGPUSupported(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  // ── Build rounds + initial cells ───────────────────────────────────────────
  const buildRounds = useCallback(() => {
    cancelPending();
    pendingVerdictsRef.current = null;
    const rounds: SchnorrRound[] = [];
    for (let i = 0; i < roundCount; i++) {
      // Inject ~15% failures when enabled
      const fail = injectFailures && Math.random() < 0.15;
      rounds.push(generateRound(fail));
    }
    roundsRef.current = rounds;

    const initial: CommitmentCell[] = rounds.map((r, i) => ({
      index: i,
      t: r.t,
      c: r.c,
      s: r.s,
      y: r.y,
      state: 'idle',
      isValid: false,
    }));
    setCells(initial);
    setGpuResult(null);
    setCpuResult(null);
    setGpuMismatches(0);
    setSelectedCell(null);
    setActiveCell(0);
    setPhase('generating');

    // Briefly show "generating" then transition to next phase
    schedule(() => setPhase('idle'), 300);
  }, [roundCount, injectFailures, cancelPending, schedule]);

  // Seed once: Activity re-runs effects on show, and a re-seed would replace the rounds and verdicts it kept.
  const seededRef = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: seeds once; buildRounds changes with roundCount/injectFailures and a re-seed would wipe verification state.
  useEffect(() => {
    if (seededRef.current) return;
    seededRef.current = true;
    buildRounds();
  }, []);

  // Activity hide: the cancelPending cleanup stops a run or the generating timer. A reveal whose verdicts exist is finished; a run cut off before them settles to idle; a finished run stays.
  useLayoutEffect(
    () => () => {
      const verdicts = pendingVerdictsRef.current;
      pendingVerdictsRef.current = null;
      if (verdicts) {
        setCells((prev) =>
          prev.map((c, i) => {
            if (c.state !== 'verifying') return c;
            const ok = verdicts[i] ?? false;
            return { ...c, state: ok ? 'verified' : 'failed', isValid: ok };
          }),
        );
        setPhase('done');
        return;
      }
      setPhase((p) => (p === 'done' ? 'done' : 'idle'));
      setCells((prev) =>
        prev.some((c) => c.state === 'verifying')
          ? prev.map((c) => (c.state === 'verifying' ? { ...c, state: 'idle' } : c))
          : prev,
      );
    },
    [],
  );

  // ── Run verification ───────────────────────────────────────────────────────
  const runVerification = useCallback(async () => {
    const rounds = roundsRef.current;
    if (rounds.length === 0 || phase === 'gpu' || phase === 'cpu' || phase === 'revealing') return;
    cancelPending();
    pendingVerdictsRef.current = null;
    const runId = runIdRef.current;

    // Reset cell states to "verifying"
    setCells((prev) => prev.map((c) => ({ ...c, state: 'verifying', isValid: false })));
    // A new run has no timing yet: a hide that cuts it off settles to idle with no stale panel.
    setGpuResult(null);
    setCpuResult(null);
    setGpuMismatches(0);

    // ── GPU pass ────────────────────────────────────────────────────────────
    setPhase('gpu');
    let gpuRes: BatchVerifyResult | null = null;
    try {
      gpuRes = await gpuBatchVerify(rounds);
    } catch {
      gpuRes = null;
    }
    if (runIdRef.current !== runId) return;

    // ── CPU pass: timing comparison and ground truth for the GPU verdicts ───
    setPhase('cpu');
    const cpuRes = cpuBatchVerify(rounds);
    const reference = referenceBatchVerify(rounds);
    const mismatches = gpuRes ? reference.filter((ok, i) => gpuRes.verified[i] !== ok).length : 0;
    setGpuResult(gpuRes);
    setCpuResult(cpuRes);
    setGpuMismatches(mismatches);

    // GPU verdicts are shown only when every one agrees with the BigInt reference.
    const verdicts = gpuRes && mismatches === 0 ? gpuRes.verified : reference;
    const applyVerdicts = (start: number, end: number) =>
      setCells((prev) =>
        prev.map((cell, i) => {
          if (i < start || i >= end) return cell;
          const ok = verdicts[i] ?? false;
          return { ...cell, state: ok ? 'verified' : 'failed', isValid: ok };
        }),
      );

    if (!gpuRes) {
      applyVerdicts(0, rounds.length);
      setPhase('done');
      return;
    }

    // Reveal the GPU-batch verdicts in small waves; 'done' follows the last one.
    pendingVerdictsRef.current = verdicts;
    setPhase('revealing');
    const WAVE_SIZE = 8;
    const WAVE_DELAY_MS = 45;
    const animateWave = (start: number) => {
      if (runIdRef.current !== runId) return;
      const end = Math.min(start + WAVE_SIZE, rounds.length);
      applyVerdicts(start, end);
      if (end < rounds.length) {
        schedule(() => animateWave(end), WAVE_DELAY_MS);
      } else {
        pendingVerdictsRef.current = null;
        setPhase('done');
      }
    };
    animateWave(0);
  }, [phase, cancelPending, schedule]);

  // ── Derived stats ──────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const total = cells.length;
    const verified = cells.filter((c) => c.state === 'verified').length;
    const failed = cells.filter((c) => c.state === 'failed').length;
    const pending = total - verified - failed;
    // A speedup for wrong answers is meaningless: none is shown when the GPU disagreed.
    const speedup =
      gpuResult && cpuResult && gpuResult.elapsedMs > 0 && gpuMismatches === 0
        ? cpuResult.elapsedMs / gpuResult.elapsedMs
        : null;
    return { total, verified, failed, pending, speedup };
  }, [cells, gpuResult, cpuResult, gpuMismatches]);

  const selectedCellData: CommitmentCell | null =
    selectedCell !== null ? (cells[selectedCell] ?? null) : null;
  const selectedRound: SchnorrRound | null =
    selectedCell !== null ? (roundsRef.current[selectedCell] ?? null) : null;

  // ── Cell colour ────────────────────────────────────────────────────────────
  const cellColor = (state: CellState): string => {
    switch (state) {
      case 'verified':
        return 'bg-emerald-500/20 border-emerald-500/60';
      case 'failed':
        return 'bg-red-500/20 border-red-500/60';
      case 'verifying':
        return 'bg-indigo-500/10 border-indigo-400/40';
      default:
        return 'bg-muted/30 border-border';
    }
  };

  const cellTextColor = (state: CellState): string => {
    switch (state) {
      case 'verified':
        return 'text-foreground';
      case 'failed':
        return 'text-destructive';
      case 'verifying':
        return 'text-muted-foreground';
      default:
        return 'text-muted-foreground';
    }
  };

  // ── Keyboard: roving-tabindex navigation over the grid ────────────────────
  const cols = 8;
  const moveTo = useCallback((index: number) => {
    setActiveCell(index);
    setSelectedCell(index);
    cellRefs.current.get(index)?.focus();
  }, []);
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      const last = cells.length - 1;
      if (last < 0) return;
      const current = Math.min(activeCell, last);
      const rowStart = current - (current % cols);
      let next = current;
      switch (e.key) {
        case 'ArrowRight':
          next = Math.min(last, current + 1);
          break;
        case 'ArrowLeft':
          next = Math.max(0, current - 1);
          break;
        case 'ArrowDown':
          next = Math.min(last, current + cols);
          break;
        case 'ArrowUp':
          next = Math.max(0, current - cols);
          break;
        case 'Home':
          next = e.ctrlKey ? 0 : rowStart;
          break;
        case 'End':
          next = e.ctrlKey ? last : Math.min(last, rowStart + cols - 1);
          break;
        case 'Escape':
          setSelectedCell(null);
          return;
        default:
          return;
      }
      e.preventDefault();
      moveTo(next);
    },
    // cols is a module-invariant constant (8); excluded as it never changes.
    [activeCell, cells.length, moveTo],
  );

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <section
      className={`space-y-6 ${className ?? ''}`}
      aria-label="WebGPU-accelerated Zero-Knowledge Proof batch verifier"
    >
      {/* Header card */}
      <div className={`rounded-2xl p-5 ${PANEL}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/25">
              <Zap className="size-5 text-muted-foreground" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-foreground">GPU Batch ZKP Verification</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {roundCount} Schnorr rounds parallelised via WebGPU compute
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* WebGPU support pill */}
            {webGPUSupported !== null && (
              <span
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border
                  ${
                    webGPUSupported
                      ? 'bg-muted border-border text-foreground'
                      : 'border-border text-muted-foreground'
                  }`}
                role="status"
                aria-label={`WebGPU ${webGPUSupported ? 'available' : 'unavailable — CPU fallback'}`}
              >
                {webGPUSupported ? <Zap className="size-3" /> : <Cpu className="size-3" />}
                {webGPUSupported ? 'WebGPU available' : 'CPU fallback'}
              </span>
            )}

            <button
              type="button"
              onClick={buildRounds}
              disabled={phase === 'gpu' || phase === 'cpu' || phase === 'revealing'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold
                border border-border bg-card/50 text-muted-foreground
                hover:text-foreground hover:bg-accent hover:border-border/80
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
                disabled:opacity-40 transition-colors"
              aria-label="Generate new rounds"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              New Rounds
            </button>

            <button
              type="button"
              onClick={runVerification}
              disabled={
                phase === 'gpu' || phase === 'cpu' || phase === 'revealing' || cells.length === 0
              }
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold
                bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500/40
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
                disabled:opacity-40 transition-colors"
              aria-label="Run batch verification"
            >
              <Play className="size-3.5" aria-hidden="true" />
              {phase === 'gpu'
                ? 'GPU running...'
                : phase === 'cpu'
                  ? 'CPU running...'
                  : 'Run Verification'}
            </button>
          </div>
        </div>
      </div>

      {/* Main grid + detail pane */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6">
        {/* Commitment cell grid */}
        <div className={`rounded-2xl p-5 ${PANEL}`}>
          <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
            Commitment Cells
            <span className="ml-auto text-xs text-muted-foreground font-normal">
              Click a cell to inspect
            </span>
          </h4>

          {/* biome-ignore lint/a11y/useSemanticElements: role="grid" is a keyboard-navigable interactive grid widget (arrow-key navigation), distinct from a static data table; <table> does not carry this interaction model */}
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
            role="grid"
            aria-label={`${roundCount} ZKP commitment cells`}
            aria-rowcount={Math.ceil(roundCount / cols)}
            aria-colcount={cols}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
          >
            {Array.from({ length: Math.ceil(cells.length / cols) }, (_, rowIdx) => (
              // biome-ignore lint/a11y/useFocusableInteractive: per the WAI-ARIA grid pattern, role="row" is a structural grouping — focus moves between the gridcells (roving tabIndex + arrow-key navigation on the grid), never onto rows, so rows must not be focusable
              // biome-ignore lint/a11y/useSemanticElements: this is an interactive grid widget (role="grid"), not a static data table; the suggested <tr> requires a <table>/<tbody> ancestor and would break the CSS-grid layout that style={{ display: 'contents' }} preserves
              <div
                key={`row-${rowIdx}`}
                role="row"
                aria-rowindex={rowIdx + 1}
                style={{ display: 'contents' }}
              >
                {cells.slice(rowIdx * cols, rowIdx * cols + cols).map((cell) => (
                  <m.button
                    key={cell.index}
                    ref={(el) => {
                      if (el) cellRefs.current.set(cell.index, el);
                      else cellRefs.current.delete(cell.index);
                    }}
                    type="button"
                    tabIndex={cell.index === Math.min(activeCell, cells.length - 1) ? 0 : -1}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{
                      opacity: 1,
                      scale: cell.state === 'verifying' && !reduceMotion ? [1, 1.06, 1] : 1,
                    }}
                    transition={{
                      opacity: { duration: 0.2, delay: cell.index * 0.004 },
                      scale:
                        cell.state === 'verifying' && !reduceMotion
                          ? { duration: 0.8, repeat: Infinity, ease: 'easeInOut' }
                          : { duration: 0.18 },
                    }}
                    onClick={() => {
                      setActiveCell(cell.index);
                      setSelectedCell((prev) => (prev === cell.index ? null : cell.index));
                    }}
                    className={`relative aspect-square rounded-md border text-[9px] font-mono
                  flex flex-col items-center justify-center gap-0.5 cursor-pointer focus-visible:outline-2
                  focus-visible:outline-offset-2 focus-visible:outline-ring
                  ${cellColor(cell.state)}
                  ${selectedCell === cell.index ? 'ring-2 ring-white/30' : ''}
                `}
                    aria-label={`Round ${cell.index + 1}: ${cell.state}${cell.state === 'verified' ? ' — proof accepted' : cell.state === 'failed' ? ' — proof rejected' : ''}`}
                    aria-selected={selectedCell === cell.index}
                    role="gridcell"
                  >
                    {cell.state === 'verified' && (
                      <ShieldCheck className="size-3 text-muted-foreground" aria-hidden="true" />
                    )}
                    {cell.state === 'failed' && (
                      <X className="size-3 text-destructive" aria-hidden="true" />
                    )}
                    {(cell.state === 'idle' || cell.state === 'verifying') && (
                      <span className={`text-[8px] ${cellTextColor(cell.state)}`}>
                        {String(cell.index + 1).padStart(2, '0')}
                      </span>
                    )}
                  </m.button>
                ))}
              </div>
            ))}
          </div>

          {/* Legend */}
          <section
            className="flex items-center gap-4 mt-4 flex-wrap"
            aria-label="Cell state legend"
          >
            {(
              [
                { state: 'idle' as CellState, label: 'Idle' },
                { state: 'verifying' as CellState, label: 'Verifying' },
                { state: 'verified' as CellState, label: 'Verified' },
                { state: 'failed' as CellState, label: 'Failed' },
              ] as const
            ).map(({ state, label }) => (
              <div key={state} className="flex items-center gap-1.5">
                <div
                  className={`size-3 rounded-sm border ${cellColor(state)}`}
                  aria-hidden="true"
                />
                <span className="text-[11px] text-muted-foreground">{label}</span>
              </div>
            ))}
          </section>
        </div>

        {/* Right column: stats + cell detail */}
        <div className="space-y-4">
          {/* Progress stats */}
          <section
            className={`rounded-2xl p-4 ${PANEL}`}
            aria-live="polite"
            aria-label="Verification progress"
          >
            <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
              <BarChart2 className="size-4 text-muted-foreground" aria-hidden="true" />
              Progress
            </h4>
            <dl className="space-y-2">
              {(
                [
                  { label: 'Total', value: stats.total, color: 'text-foreground' },
                  { label: 'Verified', value: stats.verified, color: 'text-foreground' },
                  { label: 'Failed', value: stats.failed, color: 'text-destructive' },
                  { label: 'Pending', value: stats.pending, color: 'text-muted-foreground' },
                ] as const
              ).map(({ label, value, color }) => (
                <div key={label} className="flex items-center justify-between">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className={`text-sm font-bold font-mono ${color}`}>{value}</dd>
                </div>
              ))}
            </dl>

            {stats.total > 0 && (
              <div className="mt-3 h-2 rounded-full bg-muted/50 overflow-hidden">
                <m.div
                  className="h-full rounded-full bg-linear-to-r/oklab from-emerald-500 to-cyan-500"
                  animate={{ width: `${((stats.verified + stats.failed) / stats.total) * 100}%` }}
                  transition={{ duration: 0.3 }}
                  aria-hidden="true"
                />
              </div>
            )}
          </section>

          {/* Timing comparison */}
          <AnimatePresence>
            {(gpuResult !== null || cpuResult !== null) && (
              <m.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className={`rounded-2xl p-4 ${PANEL}`}
                aria-label="Timing comparison"
              >
                <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
                  <Zap className="size-4 text-muted-foreground" aria-hidden="true" />
                  Timing
                </h4>
                <dl className="space-y-2">
                  {gpuResult && (
                    <div className="flex items-center justify-between">
                      <dt className="text-xs text-muted-foreground flex items-center gap-1">
                        <Zap className="size-3 text-muted-foreground" aria-hidden="true" />
                        GPU
                      </dt>
                      <dd className="text-sm font-bold font-mono text-foreground">
                        {gpuResult.elapsedMs.toFixed(2)}ms
                      </dd>
                    </div>
                  )}
                  {gpuResult?.kernelMs !== undefined && (
                    <div className="flex items-center justify-between">
                      <dt className="text-xs text-muted-foreground">{t('kernelTime')}</dt>
                      <dd className="text-sm font-bold font-mono text-foreground">
                        {gpuResult.kernelMs.toFixed(3)}ms
                      </dd>
                    </div>
                  )}
                  {cpuResult && (
                    <div className="flex items-center justify-between">
                      <dt className="text-xs text-muted-foreground flex items-center gap-1">
                        <Cpu className="size-3 text-muted-foreground" aria-hidden="true" />
                        CPU
                      </dt>
                      <dd className="text-sm font-bold font-mono text-foreground">
                        {cpuResult.elapsedMs.toFixed(2)}ms
                      </dd>
                    </div>
                  )}
                  {stats.speedup !== null && stats.speedup > 0 && (
                    <div className="flex items-center justify-between pt-1 border-t border-border/50">
                      <dt className="text-xs text-muted-foreground">Speedup</dt>
                      <dd className="text-sm font-bold font-mono text-foreground">
                        {stats.speedup.toFixed(1)}x
                      </dd>
                    </div>
                  )}
                  {gpuResult === null && cpuResult !== null && (
                    <p className="text-[11px] flex items-start gap-1 mt-1 text-muted-foreground">
                      <Info className="size-3 mt-0.5 shrink-0" aria-hidden="true" />
                      WebGPU unavailable — CPU fallback used
                    </p>
                  )}
                </dl>
                <p className="text-[11px] text-muted-foreground mt-2">{t('timingBasis')}</p>
                {gpuMismatches > 0 && (
                  <p
                    className="text-[11px] flex items-start gap-1 mt-2 text-destructive"
                    role="alert"
                  >
                    <Info className="size-3 mt-0.5 shrink-0" aria-hidden="true" />
                    {t('gpuMismatch', { count: gpuMismatches })}
                  </p>
                )}
              </m.div>
            )}
          </AnimatePresence>

          {/* Cell detail panel */}
          <AnimatePresence mode="wait">
            {(() => {
              // Narrow to non-null inside IIFE so TypeScript is satisfied throughout
              const cell = selectedCellData;
              const round = selectedRound;
              if (cell === null || round === null) return null;
              return (
                <m.div
                  key={cell.index}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.18 }}
                  className={`rounded-2xl p-4 ${PANEL}`}
                  aria-label={`Round ${cell.index + 1} details`}
                >
                  <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
                    <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
                    Round {cell.index + 1}
                    <span
                      className={`ml-auto text-[11px] font-semibold px-2 py-0.5 rounded-full border
                        ${
                          cell.state === 'verified'
                            ? 'bg-muted border-border text-foreground'
                            : cell.state === 'failed'
                              ? 'bg-background border-foreground text-destructive'
                              : 'bg-muted border-border text-muted-foreground'
                        }`}
                    >
                      {cell.state}
                    </span>
                  </h4>

                  <dl className="space-y-2 text-xs">
                    {(
                      [
                        { label: 't (commitment)', value: round.t },
                        { label: 'c (challenge)', value: round.c },
                        { label: 's (response)', value: round.s },
                        { label: 'y (public key)', value: round.y },
                      ] as const
                    ).map(({ label, value }) => (
                      <div key={label} className="space-y-0.5">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd>
                          <code className="block font-mono text-[10px] bg-muted/40 px-2 py-1 rounded border border-border/50 text-foreground break-all">
                            {format.number(value)}
                          </code>
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <div className="mt-3 pt-3 border-t border-border/50">
                    <p className="text-[11px] text-muted-foreground font-mono">
                      Check: g^s ≡ t·y^c (mod p)
                    </p>
                    {cell.state !== 'idle' && cell.state !== 'verifying' && (
                      <p
                        className={`text-[11px] font-semibold mt-1 ${
                          cell.state === 'verified' ? 'text-foreground' : 'text-destructive'
                        }`}
                      >
                        {cell.state === 'verified'
                          ? 'Equation holds — proof accepted'
                          : 'Equation failed — proof rejected'}
                      </p>
                    )}
                  </div>
                </m.div>
              );
            })()}
          </AnimatePresence>
        </div>
      </div>

      {/* Educational note */}
      <div
        className={`rounded-2xl p-4 ${PANEL} flex items-start gap-3`}
        role="note"
        aria-label="Educational note about this demo"
      >
        <Info className="size-4 mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="text-xs text-muted-foreground leading-relaxed">
          <span className="text-foreground font-semibold">{t('gpuKernelNoteTitle')} </span>
          {t('gpuKernelNote', { count: roundCount })}
        </p>
      </div>
    </section>
  );
}
