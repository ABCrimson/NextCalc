'use client';

import { Brain, ChevronRight, Target, TrendingUp, Users } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { analyzeGame as analyzePayoffs, type GameAnalysis } from './analyze';
import { PRESETS_2x2, PRESETS_3x3, type Preset, type PresetKey } from './presets';

// ─── Animation Variants ───────────────────────────────────────────────────────

const fadeInUp = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { type: 'spring' as const, stiffness: 300, damping: 30 },
};

const staggerContainer = {
  animate: { transition: { staggerChildren: 0.06 } },
};

const cardHover = {
  rest: { scale: 1 },
  hover: { scale: 1.01, transition: { type: 'spring' as const, stiffness: 400, damping: 25 } },
};

// ─── Sub-components ───────────────────────────────────────────────────────────

interface PresetButtonProps {
  label: string;
  description: string;
  preset: Preset;
  isActive: boolean;
  onClick: () => void;
}

function PresetButton({ label, description, isActive, onClick }: PresetButtonProps) {
  return (
    <m.button
      type="button"
      onClick={onClick}
      whileHover={{ x: 4 }}
      whileTap={{ scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 400, damping: 25 }}
      aria-pressed={isActive}
      className={[
        'w-full text-left px-3 py-2.5 rounded-lg border transition-all duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        'group flex items-start gap-2',
        isActive
          ? 'bg-primary/15 border-primary/50 text-foreground'
          : 'bg-background/40 border-border/60 text-foreground/80 hover:bg-primary/8 hover:border-primary/30 hover:text-foreground',
      ].join(' ')}
    >
      <ChevronRight
        className={[
          'size-3.5 mt-0.5 shrink-0 transition-transform duration-200',
          isActive ? 'text-primary rotate-90' : 'text-muted-foreground group-hover:text-primary',
        ].join(' ')}
        aria-hidden="true"
      />
      <span className="min-w-0">
        <span className="block text-sm font-medium leading-tight">{label}</span>
        <span className="block text-xs text-muted-foreground mt-0.5 leading-snug">
          {description}
        </span>
      </span>
    </m.button>
  );
}

interface MatrixCellProps {
  row: number;
  col: number;
  drafts: [string, string];
  invalid: [boolean, boolean];
  isNashEquilibrium: boolean;
  onUpdate: (row: number, col: number, player: 0 | 1, value: string) => void;
}

function MatrixCell({ row, col, drafts, invalid, isNashEquilibrium, onUpdate }: MatrixCellProps) {
  const t = useTranslations('gameTheory');
  const position = { row: row + 1, col: col + 1 };
  return (
    <m.div
      className={[
        'relative rounded-lg border p-2.5 transition-all duration-200',
        isNashEquilibrium
          ? 'bg-linear-to-br/oklab from-primary/20 via-primary/10 to-primary/5 border-primary/50 shadow-[0_0_12px_0_oklch(0.65_0.22_264_/_0.25)]'
          : 'bg-linear-to-br/oklab from-background/80 to-card/60 border-border/70 hover:border-border',
      ].join(' ')}
      aria-label={t(isNashEquilibrium ? 'cellAriaNash' : 'cellAria', position)}
    >
      {isNashEquilibrium && (
        <m.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          className="absolute -top-1.5 -right-1.5 size-3.5 bg-primary rounded-full border-2 border-background shadow-sm"
          aria-hidden="true"
        />
      )}
      <div className="flex gap-1 items-center">
        <span className="text-[10px] font-medium text-primary/80 w-4 shrink-0">
          {t('player1Short')}
        </span>
        <Input
          type="text"
          inputMode="decimal"
          value={drafts[0]}
          onChange={(e) => onUpdate(row, col, 0, e.target.value)}
          className="h-6 text-xs px-1.5 bg-background/60 border-border/50 focus-visible:border-primary/60"
          aria-label={t('payoffInputAria', { player: 1, ...position })}
          aria-invalid={invalid[0] || undefined}
        />
      </div>
      <div className="flex gap-1 items-center mt-1">
        <span className="text-[10px] font-medium text-[oklch(0.63_0.20_300)]/80 w-4 shrink-0">
          {t('player2Short')}
        </span>
        <Input
          type="text"
          inputMode="decimal"
          value={drafts[1]}
          onChange={(e) => onUpdate(row, col, 1, e.target.value)}
          className="h-6 text-xs px-1.5 bg-background/60 border-border/50 focus-visible:border-[oklch(0.63_0.20_300)]/60"
          aria-label={t('payoffInputAria', { player: 2, ...position })}
          aria-invalid={invalid[1] || undefined}
        />
      </div>
    </m.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function GameTheoryPage() {
  const t = useTranslations('gameTheory');
  const format = useFormatter();
  const [gridSize, setGridSize] = useState<2 | 3>(2);
  const [payoffMatrix, setPayoffMatrix] = useState<number[][][]>([
    [
      [3, 3],
      [0, 5],
    ],
    [
      [5, 0],
      [1, 1],
    ],
  ]);
  const [result, setResult] = useState<GameAnalysis | null>(null);
  const [activePreset, setActivePreset] = useState<PresetKey>('prisoners-dilemma');
  // Raw text of the cells being edited, keyed `row-col-player`; absent keys show the committed number.
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const activePresets = gridSize === 2 ? PRESETS_2x2 : PRESETS_3x3;

  const analyzeGame = () => {
    try {
      setResult(analyzePayoffs(payoffMatrix));
    } catch (error) {
      console.error('Game theory analysis error:', error);
    }
  };

  const loadPreset = (preset: Preset) => {
    setActivePreset(preset.key);
    setGridSize(preset.size);
    setPayoffMatrix(preset.matrix);
    setDrafts({});
    setResult(null);
  };

  const updatePayoff = (row: number, col: number, player: 0 | 1, value: string) => {
    setDrafts((previous) => ({ ...previous, [`${row}-${col}-${player}`]: value }));
    const numValue = value.trim() === '' ? Number.NaN : Number(value);
    // Incomplete or malformed text ('-', '1e', '') stays in the draft and never reaches the matrix.
    if (!Number.isFinite(numValue)) return;
    const newMatrix = payoffMatrix.map((r) => r.map((c) => [...c] as [number, number]));
    const cell = newMatrix[row]?.[col];
    if (cell) {
      cell[player] = numValue;
    }
    setPayoffMatrix(newMatrix);
    setResult(null);
  };

  const changeGridSize = (newSize: 2 | 3) => {
    setGridSize(newSize);
    setActivePreset(newSize === 2 ? 'prisoners-dilemma' : 'rock-paper-scissors');
    const defaultPreset = newSize === 2 ? PRESETS_2x2[0] : PRESETS_3x3[0];
    if (defaultPreset) {
      setPayoffMatrix(defaultPreset.matrix);
    } else {
      const newMatrix: number[][][] = Array.from({ length: newSize }, () =>
        Array.from({ length: newSize }, () => [0, 0]),
      );
      setPayoffMatrix(newMatrix);
    }
    setDrafts({});
    setResult(null);
  };

  const isNashEquilibrium = (row: number, col: number): boolean => {
    if (!result) return false;
    return result.nashEquilibria.some((eq) => eq.player1 === row && eq.player2 === col);
  };

  // The active preset names each row and column strategy
  const activePresetObj =
    (gridSize === 2 ? PRESETS_2x2 : PRESETS_3x3).find((p) => p.key === activePreset) ?? null;
  const rowLabels = (activePresetObj?.rowLabels ?? []).map((key) => t(`strategy.${key}`));
  const colLabels = (activePresetObj?.colLabels ?? []).map((key) => t(`strategy.${key}`));
  const strategyFallback = (index: number) => t('strategyFallback', { index: index + 1 });
  const draftFor = (row: number, col: number, player: 0 | 1): string =>
    drafts[`${row}-${col}-${player}`] ?? String(payoffMatrix[row]?.[col]?.[player] ?? 0);
  const isInvalidDraft = (row: number, col: number, player: 0 | 1): boolean => {
    const draft = drafts[`${row}-${col}-${player}`];
    return draft !== undefined && (draft.trim() === '' || !Number.isFinite(Number(draft)));
  };
  const formatProbability = (value: number) =>
    format.number(value, { style: 'percent', maximumFractionDigits: 1 });
  const formatPayoff = (value: number) => format.number(value, { maximumFractionDigits: 3 });

  return (
    <div className="min-h-screen py-12 px-4 bg-linear-to-br/oklab from-background via-background/95 to-background">
      {/* Background texture */}
      <div
        className="fixed inset-0 pointer-events-none opacity-[0.025]"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          backgroundSize: '200px 200px',
        }}
        aria-hidden="true"
      />

      <div className="container mx-auto max-w-6xl relative">
        {/* ── Header ─────────────────────────────────────────────────────── */}
        <m.header
          className="mb-10"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 28 }}
        >
          <div className="flex items-center gap-4 mb-3">
            <div className="p-2.5 rounded-xl bg-linear-to-br/oklab from-primary/20 to-[oklch(0.63_0.20_300)]/20 border border-primary/30 shadow-[0_0_20px_0_oklch(0.55_0.27_264_/_0.2)]">
              <Brain className="size-8 text-primary" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-4xl font-bold bg-linear-to-r/oklab from-primary via-[oklch(0.65_0.22_200)] to-[oklch(0.63_0.20_300)] bg-clip-text text-transparent leading-tight">
                {t('title')}
              </h1>
              <p className="text-base text-muted-foreground mt-0.5">{t('subtitle')}</p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Badge
              variant="outline"
              className="border-primary/40 text-primary bg-primary/8 text-xs"
            >
              <Target className="size-3 mr-1.5" aria-hidden="true" />
              {t('nashEquilibriumBadge')}
            </Badge>
            <Badge
              variant="outline"
              className="border-[oklch(0.65_0.20_155)]/40 text-[oklch(0.65_0.20_155)] bg-[oklch(0.65_0.20_155)]/8 text-xs"
            >
              <TrendingUp className="size-3 mr-1.5" aria-hidden="true" />
              {t('dominatedStrategies')}
            </Badge>
            <Badge
              variant="outline"
              className="border-[oklch(0.63_0.20_300)]/40 text-[oklch(0.63_0.20_300)] bg-[oklch(0.63_0.20_300)]/8 text-xs"
            >
              <Users className="size-3 mr-1.5" aria-hidden="true" />
              {t('twoPlayerNormalForm')}
            </Badge>
          </div>
        </m.header>

        {/* ── Main Grid ──────────────────────────────────────────────────── */}
        <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
          {/* ── Control Panel ─────────────────────────────────────────────── */}
          <m.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28, delay: 0.1 }}
          >
            <Card className="bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)] h-full">
              <CardHeader className="pb-4">
                <CardTitle className="text-foreground text-lg">{t('gameSetup')}</CardTitle>
                <CardDescription>{t('gameSetupDesc')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Matrix size */}
                <div className="space-y-2">
                  <p
                    id="matrix-size-label"
                    className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    {t('matrixSize')}
                  </p>
                  <ToggleGroup
                    type="single"
                    value={gridSize.toString()}
                    // Re-pressing the current item reports ''; the group keeps its value.
                    onValueChange={(v) => {
                      if (v === '2') changeGridSize(2);
                      else if (v === '3') changeGridSize(3);
                    }}
                    aria-labelledby="matrix-size-label"
                    className="grid w-full grid-cols-2 bg-muted/50 border border-border"
                  >
                    <ToggleGroupItem value="2" className="text-sm">
                      {t('twoByTwo')}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="3" className="text-sm">
                      {t('threeByThree')}
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>

                {/* Preset list */}
                <div className="space-y-2">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {t('classicGames')}
                  </Label>
                  <m.div
                    key={gridSize}
                    variants={staggerContainer}
                    initial="initial"
                    animate="animate"
                    className="space-y-1.5 max-h-[420px] overflow-y-auto pr-0.5 scrollbar-thin"
                  >
                    <AnimatePresence mode="wait">
                      {activePresets.map((preset) => (
                        <m.div key={preset.key} variants={fadeInUp}>
                          <PresetButton
                            label={t(`presetInfo.${preset.key}.label`)}
                            description={t(`presetInfo.${preset.key}.description`)}
                            preset={preset}
                            isActive={activePreset === preset.key}
                            onClick={() => loadPreset(preset)}
                          />
                        </m.div>
                      ))}
                    </AnimatePresence>
                  </m.div>
                </div>

                {/* Analyze button */}
                <Button
                  onClick={analyzeGame}
                  className="w-full bg-linear-to-r/oklab from-primary to-[oklch(0.63_0.20_300)] hover:from-primary/90 hover:to-[oklch(0.63_0.20_300)]/90 text-primary-foreground shadow-[0_4px_16px_0_oklch(0.55_0.27_264_/_0.35)] hover:shadow-[0_6px_20px_0_oklch(0.55_0.27_264_/_0.45)] transition-all duration-200"
                  size="lg"
                >
                  <Target className="size-4 mr-2" aria-hidden="true" />
                  {t('findNashEquilibrium')}
                </Button>
              </CardContent>
            </Card>
          </m.div>

          {/* ── Payoff Matrix ──────────────────────────────────────────────── */}
          <m.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28, delay: 0.15 }}
          >
            <Card className="bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
              <CardHeader className="pb-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-foreground text-lg">
                      <Users className="size-4 text-muted-foreground" aria-hidden="true" />
                      {t('payoffMatrix')}
                    </CardTitle>
                    <CardDescription className="mt-1">
                      {t('matrixHint')}
                      {result && result.nashEquilibria.length > 0 && (
                        <span className="ml-2 text-primary">{t('highlightedHint')}</span>
                      )}
                    </CardDescription>
                  </div>
                  {activePresetObj && (
                    <Badge
                      variant="outline"
                      className="shrink-0 border-primary/30 text-primary bg-primary/8 text-xs"
                    >
                      {t(`presetInfo.${activePresetObj.key}.label`)}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {/* Legend */}
                <div className="flex items-center gap-4 mb-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-full bg-primary/70 inline-block"
                      aria-hidden="true"
                    />
                    {t('playerRows')}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-full bg-[oklch(0.63_0.20_300)]/70 inline-block"
                      aria-hidden="true"
                    />
                    {t('playerCols')}
                  </span>
                  {result && result.nashEquilibria.length > 0 && (
                    <span className="flex items-center gap-1.5">
                      <span
                        className="size-2.5 rounded-full bg-primary inline-block ring-2 ring-background"
                        aria-hidden="true"
                      />
                      {t('nashEquilibriumBadge')}
                    </span>
                  )}
                </div>

                {/* Matrix grid */}
                <div className="overflow-auto">
                  <table
                    className="border-separate border-spacing-2"
                    aria-label={t('payoffMatrixAria')}
                  >
                    <thead>
                      <tr>
                        <th className="pb-1 min-w-[80px]" />
                        {Array.from({ length: gridSize }, (_, colIdx) => {
                          const colKey = `col-${String.fromCharCode(65 + colIdx)}`;
                          return (
                            <th
                              key={colKey}
                              scope="col"
                              className="text-center pb-1 min-w-[90px]"
                              aria-label={t('playerColumnAria', {
                                label:
                                  colLabels[colIdx] ?? t('columnFallback', { index: colIdx + 1 }),
                              })}
                            >
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-[oklch(0.63_0.20_300)]/80 block">
                                {t('player2Short')}
                              </span>
                              <span className="text-xs font-medium text-foreground/70">
                                {colLabels[colIdx] ?? t('columnFallback', { index: colIdx + 1 })}
                              </span>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: gridSize }, (_, rowIdx) => {
                        const rowKey = `row-${String.fromCharCode(65 + rowIdx)}`;
                        return (
                          <tr key={rowKey}>
                            <th
                              scope="row"
                              className="flex flex-col justify-center pr-2 min-w-[80px]"
                              aria-label={t('playerRowAria', {
                                label: rowLabels[rowIdx] ?? t('rowFallback', { index: rowIdx + 1 }),
                              })}
                            >
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-primary/80">
                                {t('player1Short')}
                              </span>
                              <span className="text-xs font-medium text-foreground/70 leading-tight">
                                {rowLabels[rowIdx] ?? t('rowFallback', { index: rowIdx + 1 })}
                              </span>
                            </th>
                            {Array.from({ length: gridSize }, (_, colIdx) => {
                              const cellKey = `cell-${String.fromCharCode(65 + rowIdx)}-${String.fromCharCode(65 + colIdx)}`;
                              return (
                                <td key={cellKey} className="align-top">
                                  <MatrixCell
                                    row={rowIdx}
                                    col={colIdx}
                                    drafts={[
                                      draftFor(rowIdx, colIdx, 0),
                                      draftFor(rowIdx, colIdx, 1),
                                    ]}
                                    invalid={[
                                      isInvalidDraft(rowIdx, colIdx, 0),
                                      isInvalidDraft(rowIdx, colIdx, 1),
                                    ]}
                                    isNashEquilibrium={isNashEquilibrium(rowIdx, colIdx)}
                                    onUpdate={updatePayoff}
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </m.div>
        </div>

        {/* ── Results ────────────────────────────────────────────────────── */}
        <AnimatePresence>
          {result && (
            <m.div
              key="results"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
              className="grid gap-6 lg:grid-cols-2 mt-6"
            >
              {/* Nash Equilibria */}
              <Card className="bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <div className="size-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
                    {t('nashEquilibria')}
                  </CardTitle>
                  <CardDescription>{t('nashDesc')}</CardDescription>
                </CardHeader>
                <CardContent>
                  {result.nashEquilibria.length > 0 ? (
                    <m.div
                      className="space-y-3"
                      variants={staggerContainer}
                      initial="initial"
                      animate="animate"
                    >
                      {result.nashEquilibria.map((eq, index) => {
                        const p1Payoff = payoffMatrix[eq.player1]?.[eq.player2]?.[0] ?? 0;
                        const p2Payoff = payoffMatrix[eq.player1]?.[eq.player2]?.[1] ?? 0;
                        const rowLabel = rowLabels[eq.player1] ?? strategyFallback(eq.player1);
                        const colLabel = colLabels[eq.player2] ?? strategyFallback(eq.player2);
                        return (
                          <m.div
                            key={`${eq.player1}-${eq.player2}`}
                            variants={fadeInUp}
                            className="p-4 rounded-xl bg-linear-to-br/oklab from-primary/15 via-primary/8 to-transparent border border-primary/30 shadow-[inset_0_1px_0_0_oklch(1_0_0_/_0.08)]"
                          >
                            <div className="flex items-center justify-between mb-3">
                              <span className="text-sm font-semibold text-foreground">
                                {t('equilibrium', { index: index + 1 })}
                              </span>
                              <Badge
                                variant="outline"
                                className="border-primary/40 text-primary bg-primary/10 text-xs font-mono"
                              >
                                ({p1Payoff}, {p2Payoff})
                              </Badge>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div className="p-2.5 rounded-lg bg-background/50 border border-border/60">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-primary/70 mb-1">
                                  {t('player1')}
                                </div>
                                <div className="text-sm font-medium text-foreground">
                                  {rowLabel}
                                </div>
                                <div className="text-xs text-muted-foreground mt-0.5">
                                  {t('payoff')}:{' '}
                                  <span className="font-mono text-primary">{p1Payoff}</span>
                                </div>
                              </div>
                              <div className="p-2.5 rounded-lg bg-background/50 border border-border/60">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-[oklch(0.63_0.20_300)]/70 mb-1">
                                  {t('player2')}
                                </div>
                                <div className="text-sm font-medium text-foreground">
                                  {colLabel}
                                </div>
                                <div className="text-xs text-muted-foreground mt-0.5">
                                  {t('payoff')}:{' '}
                                  <span className="font-mono text-[oklch(0.63_0.20_300)]">
                                    {p2Payoff}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </m.div>
                        );
                      })}
                    </m.div>
                  ) : (
                    <m.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="flex flex-col items-center justify-center py-10 text-center gap-3"
                    >
                      <div className="size-12 rounded-full bg-muted/60 border border-border flex items-center justify-center">
                        <Target className="size-5 text-muted-foreground" aria-hidden="true" />
                      </div>
                      <div>
                        <div className="text-sm font-medium text-foreground">{t('noPureNash')}</div>
                        {!result.mixedEquilibrium && (
                          <div className="text-xs text-muted-foreground mt-1 max-w-xs">
                            {t('mixedStrategyHint')}
                          </div>
                        )}
                      </div>
                    </m.div>
                  )}

                  {result.mixedEquilibrium && (
                    <m.div
                      variants={fadeInUp}
                      initial="initial"
                      animate="animate"
                      className="mt-3 p-4 rounded-xl bg-linear-to-br/oklab from-[oklch(0.65_0.20_155)]/12 via-[oklch(0.65_0.20_155)]/6 to-transparent border border-[oklch(0.65_0.20_155)]/30"
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-sm font-semibold text-foreground">
                          {t('mixedEquilibrium')}
                        </span>
                        <Badge
                          variant="outline"
                          className="border-[oklch(0.65_0.20_155)]/40 text-[oklch(0.65_0.20_155)] bg-[oklch(0.65_0.20_155)]/10 text-xs font-mono"
                        >
                          ({formatPayoff(result.mixedEquilibrium.payoffs[0])},{' '}
                          {formatPayoff(result.mixedEquilibrium.payoffs[1])})
                        </Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          {
                            player: t('player1'),
                            labels: rowLabels,
                            mix: result.mixedEquilibrium.player1,
                            payoff: result.mixedEquilibrium.payoffs[0],
                            colorClass: 'text-primary',
                          },
                          {
                            player: t('player2'),
                            labels: colLabels,
                            mix: result.mixedEquilibrium.player2,
                            payoff: result.mixedEquilibrium.payoffs[1],
                            colorClass: 'text-[oklch(0.63_0.20_300)]',
                          },
                        ].map(({ player, labels, mix, payoff, colorClass }) => (
                          <div
                            key={player}
                            className="p-2.5 rounded-lg bg-background/50 border border-border/60"
                          >
                            <div
                              className={`text-[10px] font-semibold uppercase tracking-wider mb-1 ${colorClass}`}
                            >
                              {player}
                            </div>
                            <ul className="space-y-0.5">
                              {mix.map((probability, strategy) => (
                                <li
                                  key={labels[strategy] ?? strategy}
                                  className="flex justify-between gap-2 text-sm text-foreground"
                                >
                                  <span>{labels[strategy] ?? strategyFallback(strategy)}</span>
                                  <span className={`font-mono tabular-nums ${colorClass}`}>
                                    {formatProbability(probability)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <div className="text-xs text-muted-foreground mt-1">
                              {t('expectedPayoff', { value: formatPayoff(payoff) })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </m.div>
                  )}
                </CardContent>
              </Card>

              {/* Dominated Strategies */}
              <Card className="bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 backdrop-blur-md border border-border shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <div
                      className="size-2 rounded-full bg-destructive shrink-0"
                      aria-hidden="true"
                    />
                    {t('dominatedStrategies')}
                  </CardTitle>
                  <CardDescription>{t('dominatedDesc')}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {[
                      {
                        label: t('player1'),
                        side: 'row' as const,
                        strategies: result.dominatedStrategies.player1,
                        colorClass: 'text-primary',
                        accentStyle: 'border-primary/30 text-primary bg-primary/8',
                      },
                      {
                        label: t('player2'),
                        side: 'col' as const,
                        strategies: result.dominatedStrategies.player2,
                        colorClass: 'text-[oklch(0.63_0.20_300)]',
                        accentStyle:
                          'border-[oklch(0.63_0.20_300)]/30 text-[oklch(0.63_0.20_300)] bg-[oklch(0.63_0.20_300)]/8',
                      },
                    ].map(({ label, side, strategies, colorClass, accentStyle }) => (
                      <div
                        key={label}
                        className="p-3.5 rounded-xl bg-background/40 border border-border/60"
                      >
                        <div
                          className={`text-xs font-semibold uppercase tracking-wider mb-2.5 ${colorClass}`}
                        >
                          {label}
                        </div>
                        {strategies.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {strategies.map((strategy) => (
                              <Badge
                                key={strategy}
                                variant="outline"
                                className={`text-xs ${accentStyle}`}
                              >
                                {(side === 'row' ? rowLabels : colLabels)[strategy] ??
                                  strategyFallback(strategy)}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <div className="text-sm text-muted-foreground">{t('noDominated')}</div>
                        )}
                      </div>
                    ))}

                    {/* Summary insight */}
                    <div className="p-3.5 rounded-xl bg-muted/30 border border-border/40 mt-2">
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {t('iesdsHint')}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </m.div>
          )}
        </AnimatePresence>

        {/* ── Educational Content ────────────────────────────────────────── */}
        <m.section
          className="mt-12 space-y-6"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 200, damping: 28, delay: 0.3 }}
          aria-labelledby="about-heading"
        >
          <h2 id="about-heading" className="text-2xl font-semibold text-foreground">
            {t('aboutTitle')}
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            {[
              {
                title: t('nashEquilibriumBadge'),
                body: t('nashAbout'),
                accentFrom: 'from-primary/15',
                accentTo: 'to-primary/5',
                borderColor: 'border-primary/25',
                hoverBorder: 'hover:border-primary/50',
                titleColor: 'text-primary',
              },
              {
                title: t('preset.prisonersDilemma'),
                body: t('prisonersDilemmaAbout'),
                accentFrom: 'from-[oklch(0.63_0.20_300)]/15',
                accentTo: 'to-[oklch(0.63_0.20_300)]/5',
                borderColor: 'border-[oklch(0.63_0.20_300)]/25',
                hoverBorder: 'hover:border-[oklch(0.63_0.20_300)]/50',
                titleColor: 'text-[oklch(0.63_0.20_300)]',
              },
              {
                title: t('applicationsTitle'),
                body: t('applicationsAbout'),
                accentFrom: 'from-[oklch(0.65_0.20_155)]/15',
                accentTo: 'to-[oklch(0.65_0.20_155)]/5',
                borderColor: 'border-[oklch(0.65_0.20_155)]/25',
                hoverBorder: 'hover:border-[oklch(0.65_0.20_155)]/50',
                titleColor: 'text-[oklch(0.65_0.20_155)]',
              },
              {
                title: t('dominatedStrategies'),
                body: t('dominatedAbout'),
                accentFrom: 'from-destructive/12',
                accentTo: 'to-destructive/4',
                borderColor: 'border-destructive/25',
                hoverBorder: 'hover:border-destructive/50',
                titleColor: 'text-destructive',
              },
            ].map(({ title, body, accentFrom, accentTo, borderColor, hoverBorder, titleColor }) => (
              <m.div
                key={title}
                variants={cardHover}
                initial="rest"
                whileHover="hover"
                className={[
                  'group p-5 rounded-xl border transition-all duration-300',
                  'bg-linear-to-br/oklab',
                  accentFrom,
                  accentTo,
                  borderColor,
                  hoverBorder,
                  'backdrop-blur-sm shadow-[0_4px_16px_0_oklch(0_0_0_/_0.12)]',
                  'hover:shadow-[0_8px_24px_0_oklch(0_0_0_/_0.2)]',
                ].join(' ')}
              >
                <h3 className={`text-base font-semibold mb-2 ${titleColor}`}>{title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{body}</p>
              </m.div>
            ))}
          </div>
        </m.section>
      </div>
    </div>
  );
}
