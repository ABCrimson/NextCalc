'use client';

/**
 * Elite PDE Solver Visualization Page
 *
 * Features:
 * - GPU-accelerated heatmap rendering at 60fps
 * - Ruled paper cards with smooth animations
 * - Interactive time scrubbing and playback controls
 * - Real-time performance monitoring
 * - Multiple initial condition presets
 * - Support for Heat and Wave equations
 * - Click to inspect exact values
 * - Smooth time interpolation
 *
 * @module app/pde/page
 */

import { Flame, Info, Pause, Play, Radio, RotateCcw, Settings, Sparkles, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WebGPUHeatmap } from '@/components/plots/webgpu-heatmap';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  generateInitialCondition,
  type InitialConditionType,
} from '@/lib/simulation/initial-conditions';
import {
  handlePdeSolveRequest,
  type PdeSolveRequest,
  type PdeSolveResponse,
} from './pde-solver.worker';
import {
  frameToRows,
  HEAT_FRAME_DT,
  type PdeFrames,
  planHeatStep,
  waveCfl,
  waveTimeStep,
} from './pde-solvers';

type EquationType = 'heat' | 'wave';

// ============================================================================
// MAIN COMPONENT
// ============================================================================

/** Grid spacing of the simulation domain. */
const GRID_DX = 1.0;

export default function PDESolverPage() {
  const t = useTranslations('pde');
  // Solver state
  const [equationType, setEquationType] = useState<EquationType>('heat');
  const [gridSize, setGridSize] = useState(80);
  const [timeSteps, setTimeSteps] = useState(200);
  const [currentStep, setCurrentStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [simulation, setSimulation] = useState<PdeFrames | null>(null);
  const frameCount = simulation?.frames.length ?? 0;
  const [diffusionCoeff, setDiffusionCoeff] = useState(0.1);
  const [waveSpeed, setWaveSpeed] = useState(1.0);
  const [smoothRendering, setSmoothRendering] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [initialCondition, setInitialCondition] = useState<InitialConditionType>('center');

  // UI state
  const [isComputing, setIsComputing] = useState(false);
  const [computeTime, setComputeTime] = useState(0);

  const heatPlan = planHeatStep(GRID_DX, HEAT_FRAME_DT, diffusionCoeff);
  const waveCflValue = waveCfl(GRID_DX, waveTimeStep(GRID_DX, waveSpeed), waveSpeed);

  // Refs
  const animationFrameRef = useRef<number | null>(null);
  /** Inputs of the last finished solve; Activity re-runs the solve effect on show (preserving-ui-state.md:601). */
  const solvedKeyRef = useRef<string | null>(null);

  /**
   * Toggle animation playback
   */
  const toggleAnimation = useCallback(() => {
    setIsPlaying((prev) => !prev);
  }, []);

  /**
   * Reset to initial frame
   */
  const resetAnimation = useCallback(() => {
    setCurrentStep(0);
    setIsPlaying(false);
  }, []);

  /**
   * Solve on mount and whenever a solver parameter or the initial condition
   * changes. Activity also re-runs this effect when it shows the page again
   * (preserving-ui-state.md:601). A solve whose inputs match the last finished
   * one is skipped, so the frames and the scrubbed step survive the return
   * (and so do they when the inputs return to those of the finished solve).
   * The solve runs in a module worker; a newer run, unmounting or hiding
   * terminates the previous worker. Without Worker support the solver runs on
   * the main thread.
   */
  useEffect(() => {
    const key = `${equationType}|${initialCondition}|${gridSize}|${timeSteps}|${diffusionCoeff}|${waveSpeed}`;
    if (solvedKeyRef.current === key) {
      // Inputs match the last finished solve. If they came back while a newer run was in flight, its cleanup
      // terminated that worker: end its computing state (a no-op on an Activity show).
      setIsComputing(false);
      return undefined;
    }
    const initial = generateInitialCondition(initialCondition, gridSize);
    const request: PdeSolveRequest =
      equationType === 'heat'
        ? {
            kind: 'heat',
            params: {
              initial,
              dx: GRID_DX,
              dt: HEAT_FRAME_DT,
              alpha: diffusionCoeff,
              numSteps: timeSteps,
            },
          }
        : {
            kind: 'wave',
            params: {
              initial,
              dx: GRID_DX,
              dt: waveTimeStep(GRID_DX, waveSpeed),
              c: waveSpeed,
              numSteps: timeSteps,
            },
          };
    const startTime = performance.now();

    const finish = (response: PdeSolveResponse) => {
      if (response.ok) {
        solvedKeyRef.current = key;
        setSimulation(response.result);
        setCurrentStep(0);
        setComputeTime(performance.now() - startTime);
      } else {
        console.error('PDE solver error:', response.error);
      }
      setIsComputing(false);
    };

    if (typeof Worker === 'undefined') {
      finish(handlePdeSolveRequest(request));
      return undefined;
    }

    setIsComputing(true);
    const worker = new Worker(new URL('./pde-solver.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<PdeSolveResponse>) => {
      worker.terminate();
      finish(event.data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      finish({ ok: false, error: event.message });
    };
    worker.postMessage(request);

    return () => worker.terminate();
  }, [equationType, initialCondition, gridSize, timeSteps, diffusionCoeff, waveSpeed]);

  /**
   * High-performance animation loop
   */
  useEffect(() => {
    if (isPlaying && frameCount > 0) {
      let lastUpdateTime = performance.now();
      const targetFrameTime = 1000 / (30 * playbackSpeed); // Adjust based on playback speed

      const animate = (currentTime: number) => {
        if (currentTime - lastUpdateTime >= targetFrameTime) {
          setCurrentStep((prev) => {
            if (prev >= frameCount - 1) {
              setIsPlaying(false);
              return prev;
            }
            return prev + 1;
          });
          lastUpdateTime = currentTime;
        }

        if (isPlaying) {
          animationFrameRef.current = requestAnimationFrame(animate);
        }
      };

      animationFrameRef.current = requestAnimationFrame(animate);

      return () => {
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
        }
      };
    }
    return undefined;
  }, [isPlaying, frameCount, playbackSpeed]);

  /**
   * The displayed frame expanded into rows for the heatmap; an all-zero grid
   * before the first solve finishes.
   */
  const currentGrid = useMemo((): number[][] => {
    const frame = simulation?.frames[currentStep] ?? simulation?.frames[0];
    if (!simulation || !frame) {
      return Array.from({ length: gridSize }, () => new Array<number>(gridSize).fill(0));
    }
    return frameToRows(frame, simulation.width, simulation.height);
  }, [simulation, currentStep, gridSize]);

  /**
   * Calculate the global value range across ALL simulation frames.
   *
   * Memoised on the simulation's identity so we don't iterate every cell
   * on every render. A fixed global range keeps the color scale consistent
   * and makes amplitude changes (especially wave decay/propagation) obvious.
   */
  const valueRange = useMemo((): { min: number; max: number } => {
    if (!simulation || simulation.frames.length === 0) return { min: 0, max: 100 };

    let globalMin = Number.POSITIVE_INFINITY;
    let globalMax = Number.NEGATIVE_INFINITY;

    for (const frame of simulation.frames) {
      for (const value of frame) {
        if (value < globalMin) globalMin = value;
        if (value > globalMax) globalMax = value;
      }
    }

    if (!Number.isFinite(globalMin)) globalMin = 0;
    if (!Number.isFinite(globalMax)) globalMax = 100;

    // Guarantee a non-zero range so the shader never divides by zero.
    if (globalMin === globalMax) {
      globalMin -= 1;
      globalMax += 1;
    }

    return { min: globalMin, max: globalMax };
  }, [simulation]);

  return (
    <div className="min-h-screen py-12 px-4 bg-linear-to-br/oklab from-background via-background/95 to-background">
      <div className="container mx-auto max-w-7xl">
        {/* Header */}
        <header className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-xl bg-linear-to-br/oklab from-orange-500/20 to-red-500/20 border border-orange-500/30">
              <Flame className="size-8 text-orange-700 dark:text-orange-400" />
            </div>
            <div>
              <h1 className="text-4xl font-bold text-foreground font-serif">{t('studioTitle')}</h1>
              <p className="text-sm text-muted-foreground mt-1">{t('description')}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-4">
            <Badge variant="outline" className="gap-1 bg-muted/50 border-border">
              <Zap className="size-3 text-yellow-800 dark:text-yellow-400" />
              {t('webgpuAccelerated')}
            </Badge>
            <Badge variant="outline" className="bg-muted/50 border-border">
              {t('rendering60fps')}
            </Badge>
            <Badge variant="outline" className="bg-muted/50 border-border">
              {t('grid', { size: gridSize })}
            </Badge>
            <Badge variant="outline" className="bg-muted/50 border-border">
              {t('timeStepsCount', { count: timeSteps })}
            </Badge>
            {computeTime > 0 && (
              <Badge
                variant="outline"
                className="gap-1 bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
              >
                <Sparkles className="size-3" />
                {t('solvedIn', { ms: computeTime.toFixed(0) })}
              </Badge>
            )}
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
          {/* Control Panel */}
          <div className="space-y-4">
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="size-5 text-blue-700 dark:text-blue-400" />
                  {t('solverConfiguration')}
                </CardTitle>
                <CardDescription>{t('solverConfigurationDesc')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Equation Type */}
                <div className="space-y-2">
                  <p id="equation-type-label" className="text-sm font-medium">
                    {t('equationType')}
                  </p>
                  <ToggleGroup
                    type="single"
                    value={equationType}
                    // Re-pressing the current item reports ''; the group keeps its value.
                    onValueChange={(v) => {
                      if (v === 'heat' || v === 'wave') setEquationType(v);
                    }}
                    aria-labelledby="equation-type-label"
                    className="grid w-full grid-cols-2 bg-muted/50"
                  >
                    <ToggleGroupItem value="heat" className="gap-2">
                      <Flame className="size-4" aria-hidden="true" />
                      {t('heat')}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="wave" className="gap-2">
                      <Radio className="size-4" aria-hidden="true" />
                      {t('wave')}
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <p className="text-xs text-muted-foreground font-mono">
                    {equationType === 'heat' ? t('heatFormula') : t('waveFormula')}
                  </p>
                </div>

                {/* Grid Size */}
                <div className="space-y-2">
                  <Label id="grid-size-label" htmlFor="grid-size" className="text-sm font-medium">
                    {t('gridResolution', { size: gridSize })}
                  </Label>
                  <Slider
                    id="grid-size"
                    aria-labelledby="grid-size-label"
                    min={20}
                    max={100}
                    step={10}
                    value={[gridSize]}
                    onValueChange={([value]) => setGridSize(value ?? 50)}
                    className="py-2"
                  />
                  <p className="text-xs text-muted-foreground">{t('gpuHighRes')}</p>
                </div>

                {/* Time Steps */}
                <div className="space-y-2">
                  <Label id="time-steps-label" htmlFor="time-steps" className="text-sm font-medium">
                    {t('timeStepsLabel', { count: timeSteps })}
                  </Label>
                  <Slider
                    id="time-steps"
                    aria-labelledby="time-steps-label"
                    min={50}
                    max={500}
                    step={50}
                    value={[timeSteps]}
                    onValueChange={([value]) => setTimeSteps(value ?? 100)}
                    className="py-2"
                  />
                </div>

                {/* Equation-specific parameters */}
                {equationType === 'heat' ? (
                  <div className="space-y-2">
                    <Label id="diffusion-label" htmlFor="diffusion" className="text-sm font-medium">
                      {t('diffusionCoeffLabel', { value: diffusionCoeff.toFixed(2) })}
                    </Label>
                    <Slider
                      id="diffusion"
                      aria-labelledby="diffusion-label"
                      min={0.01}
                      max={0.3}
                      step={0.01}
                      value={[diffusionCoeff]}
                      onValueChange={([value]) => setDiffusionCoeff(value ?? 0.1)}
                      className="py-2"
                    />
                    <p className="text-xs text-muted-foreground">{t('higherDiffusion')}</p>
                    <p className="text-xs text-muted-foreground">
                      {t('effectiveR', { r: heatPlan.r.toFixed(3), substeps: heatPlan.substeps })}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label
                      id="wave-speed-label"
                      htmlFor="wave-speed"
                      className="text-sm font-medium"
                    >
                      {t('waveSpeedLabel', { value: waveSpeed.toFixed(2) })}
                    </Label>
                    <Slider
                      id="wave-speed"
                      aria-labelledby="wave-speed-label"
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={[waveSpeed]}
                      onValueChange={([value]) => setWaveSpeed(value ?? 1.0)}
                      className="py-2"
                    />
                    <p className="text-xs text-muted-foreground">{t('propagationSpeed')}</p>
                    <p className="text-xs text-muted-foreground">
                      {t('effectiveCfl', { cfl: waveCflValue.toFixed(3) })}
                    </p>
                  </div>
                )}

                {/* Playback Speed */}
                <div className="space-y-2">
                  <Label
                    id="playback-speed-label"
                    htmlFor="playback-speed"
                    className="text-sm font-medium"
                  >
                    {t('playbackSpeed', { value: playbackSpeed.toFixed(1) })}
                  </Label>
                  <Slider
                    id="playback-speed"
                    aria-labelledby="playback-speed-label"
                    min={0.25}
                    max={4.0}
                    step={0.25}
                    value={[playbackSpeed]}
                    onValueChange={([value]) => setPlaybackSpeed(value ?? 1.0)}
                    className="py-2"
                  />
                </div>
              </CardContent>
            </Card>

            {/* Initial Conditions */}
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="text-sm">{t('initialConditionPresets')}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('center')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'center' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.centerSpot')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('line')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'line' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.hotLine')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('corners')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'corners' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.corners')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('ring')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'ring' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.ring')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('cross')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'cross' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.cross')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('gaussian')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'gaussian' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.gaussian')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('doubleGaussian')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'doubleGaussian' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.doubleGaussian')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('sawtooth')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'sawtooth' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.sawtooth')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('squarePulse')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'squarePulse' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.squarePulse')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setInitialCondition('sinc')}
                    className={`justify-start text-sm h-auto py-2 border-border hover:bg-muted/50 ${initialCondition === 'sinc' ? 'bg-muted/60 ring-1 ring-primary/40' : 'bg-muted/30'}`}
                    disabled={isComputing}
                  >
                    {t('preset.sincFunction')}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Visualization Panel */}
          <Card className="border-border bg-card">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Zap className="size-5 text-yellow-800 dark:text-yellow-400" />
                    {t('solutionHeatmap')}
                  </CardTitle>
                  <CardDescription className="mt-1">
                    {t('frame', { current: currentStep + 1, total: frameCount || 1 })}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Heatmap Visualization */}
              <div className="relative bg-linear-to-br/oklab from-background to-card rounded-lg p-2 border border-border flex items-center justify-center min-h-[300px]">
                {isComputing ? (
                  <div className="flex items-center justify-center w-full py-16">
                    <div className="text-center space-y-4">
                      <div className="size-16 border-4 border-primary/30 border-t-primary rounded-full animate-spin mx-auto" />
                      <p className="text-sm text-muted-foreground">{t('computingPDE')}</p>
                    </div>
                  </div>
                ) : (
                  <WebGPUHeatmap
                    data={currentGrid}
                    minValue={valueRange.min}
                    maxValue={valueRange.max}
                    colorMode={equationType}
                    width={600}
                    height={600}
                    smoothing={smoothRendering}
                  />
                )}
              </div>

              {/* Animation Controls */}
              {frameCount > 0 && (
                <div className="space-y-4">
                  {/* Play/Pause/Reset */}
                  <div className="flex gap-2">
                    <Button
                      onClick={toggleAnimation}
                      variant="outline"
                      className="flex-1 bg-muted/50 border-border hover:bg-muted/70"
                      disabled={isComputing}
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="size-4 mr-2" aria-hidden="true" />
                          {t('pause')}
                        </>
                      ) : (
                        <>
                          <Play className="size-4 mr-2" aria-hidden="true" />
                          {t('play')}
                        </>
                      )}
                    </Button>
                    <Button
                      onClick={resetAnimation}
                      aria-label={t('reset')}
                      variant="outline"
                      className="bg-muted/50 border-border hover:bg-muted/70"
                      disabled={isComputing}
                    >
                      <RotateCcw className="size-4" aria-hidden="true" />
                    </Button>
                  </div>

                  {/* Time Scrubber */}
                  <div className="space-y-2">
                    <p id="time-scrubber-label" className="text-sm font-medium">
                      {t('timeStep', { step: currentStep })}
                    </p>
                    <Slider
                      aria-labelledby="time-scrubber-label"
                      value={[currentStep]}
                      onValueChange={([value]) => setCurrentStep(value ?? 0)}
                      min={0}
                      max={frameCount - 1}
                      step={1}
                      disabled={isPlaying || isComputing}
                      className="py-2"
                    />
                  </div>

                  {/* Rendering Options */}
                  <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-border">
                    <Label htmlFor="smooth-rendering" className="text-sm font-medium">
                      {t('smoothInterpolation')}
                    </Label>
                    <input
                      id="smooth-rendering"
                      type="checkbox"
                      checked={smoothRendering}
                      onChange={(e) => setSmoothRendering(e.target.checked)}
                      className="size-4 rounded border-input bg-muted text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    />
                  </div>
                </div>
              )}

              {/* Color Scale Legend */}
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">{t('colorScale')}</Label>
                <div
                  className="h-8 rounded-lg border border-border"
                  style={{
                    background:
                      equationType === 'heat'
                        ? // Inferno-inspired: near-black → deep purple → vivid magenta → hot orange → pale yellow
                          'linear-gradient(to right, rgb(0,0,4), rgb(66,3,78), rgb(147,13,125), rgb(230,87,13), rgb(250,165,0), rgb(252,255,164))'
                        : // Diverging blue→dark→red: deep blue → near-black → deep red
                          'linear-gradient(to right, rgb(4,14,46), rgb(21,68,204), rgb(38,107,166), rgb(10,15,20), rgb(166,31,15), rgb(230,51,10), rgb(153,5,5))',
                  }}
                />
                <div className="flex justify-between text-xs text-muted-foreground font-mono">
                  <span>{valueRange.min.toFixed(2)}</span>
                  <span>{((valueRange.min + valueRange.max) / 2).toFixed(2)}</span>
                  <span>{valueRange.max.toFixed(2)}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Educational Content */}
        <section className="mt-12 space-y-6">
          <div className="flex items-center gap-2 mb-4">
            <Info className="size-5 text-blue-700 dark:text-blue-400" />
            <h2 className="text-2xl font-semibold">{t('aboutTitle')}</h2>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="group relative p-6 rounded-lg bg-linear-to-br/oklab from-orange-100/60 dark:from-orange-950/40 to-orange-100/60 dark:to-orange-900/40 border border-orange-500/40 hover:border-orange-400/70 transition-all duration-300">
              <h3 className="text-lg font-semibold mb-2 text-orange-800 dark:text-orange-300 flex items-center gap-2">
                <Flame className="size-5" />
                {t('heatEquation')}
              </h3>
              <p className="text-sm text-orange-800 dark:text-orange-200/80">{t('heatAbout')}</p>
            </div>

            <div className="group relative p-6 rounded-lg bg-linear-to-br/oklab from-blue-100/60 dark:from-blue-950/40 to-blue-100/60 dark:to-blue-900/40 border border-blue-500/40 hover:border-blue-400/70 transition-all duration-300">
              <h3 className="text-lg font-semibold mb-2 text-blue-800 dark:text-blue-300 flex items-center gap-2">
                <Radio className="size-5" />
                {t('waveEquation')}
              </h3>
              <p className="text-sm text-blue-800 dark:text-blue-200/80">{t('waveAbout')}</p>
            </div>

            <div className="group relative p-6 rounded-lg bg-linear-to-br/oklab from-purple-100/60 dark:from-purple-950/40 to-purple-100/60 dark:to-purple-900/40 border border-purple-500/40 hover:border-purple-400/70 transition-all duration-300">
              <h3 className="text-lg font-semibold mb-2 text-purple-800 dark:text-purple-300">
                {t('finiteDifference')}
              </h3>
              <p className="text-sm text-purple-800 dark:text-purple-200/80">
                {t('finiteDifferenceAbout')}
              </p>
            </div>

            <div className="group relative p-6 rounded-lg bg-linear-to-br/oklab from-emerald-100/60 dark:from-emerald-950/40 to-emerald-100/60 dark:to-emerald-900/40 border border-emerald-500/40 hover:border-emerald-400/70 transition-all duration-300">
              <h3 className="text-lg font-semibold mb-2 text-emerald-800 dark:text-emerald-300">
                {t('applicationsTitle')}
              </h3>
              <p className="text-sm text-emerald-800 dark:text-emerald-200/80">
                {t('applicationsAbout')}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
