'use client';

import { LogisticMap, LorenzAttractor } from '@nextcalc/math-engine/chaos';
import { GitBranch, Wind, Zap } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BifurcationDiagramRenderer } from '@/components/chaos/bifurcation-diagram-renderer';
import { LogisticMapRenderer } from '@/components/chaos/logistic-map-renderer';

function Lorenz3DLoading() {
  const t = useTranslations('chaos');
  return (
    <div className="h-full flex items-center justify-center text-white/60">{t('loading3d')}</div>
  );
}

const Lorenz3DRenderer = dynamic(
  () =>
    import('@/components/chaos/lorenz-3d-renderer').then((m) => ({
      default: m.Lorenz3DRenderer,
    })),
  {
    ssr: false,
    loading: () => <Lorenz3DLoading />,
  },
);

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface Point3D {
  x: number;
  y: number;
  z: number;
}

/** Theme-aware card for the about section: semantic tokens only, no hue. */
const ABOUT_CARD =
  'group relative p-6 rounded-xl bg-card text-card-foreground border border-border hover:border-foreground/40 transition-all duration-300';

interface BifurcationPoint {
  r: number;
  x: number;
}

const BIFURCATION_R_STEPS = 500; // 500 r-values gives dense coverage
/** Longest stretch of synchronous work before the sweep hands the thread back. */
const SWEEP_SLICE_MS = 16;

/** Hands the main thread back: `scheduler.yield()` where it exists, a zero-delay timer elsewhere. */
function yieldToEventLoop(): Promise<void> {
  return globalThis.scheduler?.yield?.() ?? new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/**
 * Samples the logistic map across r in [2.5, 4.0): 500 r-values, 500 discarded
 * transient iterations and 150 plotted points each (75,000 points in total).
 * Yields one r-column at a time and returns the thread to the event loop every
 * {@link SWEEP_SLICE_MS} ms; it stops as soon as `signal` aborts.
 */
async function* bifurcationColumns(signal: AbortSignal): AsyncGenerator<BifurcationPoint[]> {
  const rStart = 2.5;
  const rEnd = 4.0;
  const burnIn = 500; // discard transient behaviour
  const plotPoints = 150;

  let sliceStart = performance.now();
  for (let i = 0; i < BIFURCATION_R_STEPS; i++) {
    if (signal.aborted) return;
    const rValue = rStart + (i / BIFURCATION_R_STEPS) * (rEnd - rStart);
    const column: BifurcationPoint[] = [];
    try {
      const logistic = new LogisticMap(rValue);
      const result = logistic.timeSeries(0.5, burnIn + plotPoints, 0);
      for (let j = burnIn; j < result.length; j++) {
        const xValue = result[j];
        if (xValue !== undefined) {
          column.push({ r: rValue, x: xValue });
        }
      }
    } catch (err) {
      console.error('Bifurcation error at r =', rValue, err);
    }
    yield column;
    if (performance.now() - sliceStart >= SWEEP_SLICE_MS) {
      await yieldToEventLoop();
      sliceStart = performance.now();
    }
  }
}

/** Min and max of each Lorenz axis, computed in a single pass. */
function lorenzRanges(
  data: readonly Point3D[],
): Record<keyof Point3D, { min: number; max: number }> {
  const ranges = {
    x: { min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY },
    y: { min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY },
    z: { min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY },
  };
  for (const p of data) {
    for (const key of ['x', 'y', 'z'] as const) {
      const range = ranges[key];
      if (p[key] < range.min) range.min = p[key];
      if (p[key] > range.max) range.max = p[key];
    }
  }
  return ranges;
}

export default function ChaosTheoryPage() {
  const t = useTranslations('chaos');
  const format = useFormatter();
  // Lorenz parameters
  const [sigma, setSigma] = useState(10);
  const [rho, setRho] = useState(28);
  const [beta, setBeta] = useState(8 / 3);
  const [timeSteps, setTimeSteps] = useState(2000);

  // Logistic map parameters
  const [r, setR] = useState(3.72);
  const [iterations, setIterations] = useState(150);

  const [lorenzData, setLorenzData] = useState<Point3D[]>([]);
  const [logisticData, setLogisticData] = useState<number[]>([]);
  const [bifurcationData, setBifurcationData] = useState<BifurcationPoint[]>([]);
  const [isAnimating, setIsAnimating] = useState(false);
  const [isBifurcating, setIsBifurcating] = useState(false);
  const [activeTab, setActiveTab] = useState('lorenz');
  // A ref (not state) so two tab-change events in one batch cannot both start the sweep.
  const bifurcationRequested = useRef(false);
  const sweepController = useRef<AbortController | null>(null);
  const simulatedOnce = useRef(false);
  const [bifurcationProgress, setBifurcationProgress] = useState(0);

  // Hiding (Activity) or unmounting cancels a sweep still in flight.
  useEffect(() => () => sweepController.current?.abort(), []);

  const lorenzRange = useMemo(() => lorenzRanges(lorenzData), [lorenzData]);
  const bifurcationRRange = useMemo(() => {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const p of bifurcationData) {
      if (p.r < min) min = p.r;
      if (p.r > max) max = p.r;
    }
    return { min, max };
  }, [bifurcationData]);

  // --- Lorenz simulation ---
  // Parameters are passed explicitly so callers can run a simulation with values
  // that differ from the current React state (e.g. the "classic params" button)
  // without waiting for a state update to flush. They default to current state.
  const simulateLorenz = (
    sigmaValue = sigma,
    rhoValue = rho,
    betaValue = beta,
    stepsValue = timeSteps,
  ) => {
    setIsAnimating(true);
    try {
      const lorenz = new LorenzAttractor(sigmaValue, rhoValue, betaValue);
      const result = lorenz.simulate(stepsValue, 0.01, { x: 1, y: 1, z: 1 });
      setLorenzData([...result]);
    } catch (err) {
      console.error('Lorenz simulation error:', err);
    } finally {
      setTimeout(() => setIsAnimating(false), 400);
    }
  };

  // --- Logistic map simulation ---
  const simulateLogistic = () => {
    try {
      const logistic = new LogisticMap(r);
      const result = logistic.timeSeries(0.5, iterations, 0);
      setLogisticData([...result]);
    } catch (err) {
      console.error('Logistic map error:', err);
    }
  };

  // --- Bifurcation diagram ---
  const generateBifurcationDiagram = async () => {
    sweepController.current?.abort();
    const controller = new AbortController();
    sweepController.current = controller;
    // This run answers the tab's request: opening the tab again does not start another.
    bifurcationRequested.current = true;
    setIsBifurcating(true);
    setBifurcationProgress(0);
    // Let the loading state paint before the sweep starts.
    await yieldToEventLoop();

    const points: BifurcationPoint[] = [];
    let columns = 0;
    for await (const column of bifurcationColumns(controller.signal)) {
      points.push(...column);
      columns++;
      if (!controller.signal.aborted) setBifurcationProgress(columns / BIFURCATION_R_STEPS);
    }
    // Aborted: a newer run owns the state; otherwise a hide or unmount stopped
    // this run, so reset it to idle.
    if (controller.signal.aborted) {
      if (sweepController.current === controller) {
        sweepController.current = null;
        bifurcationRequested.current = false;
        setIsBifurcating(false);
        setBifurcationProgress(0);
      }
      return;
    }
    setBifurcationData(points);
    setIsBifurcating(false);
  };

  // The diagram is expensive (75,000 points), so it is computed the first time
  // its tab is opened rather than on mount. A show never restarts a sweep that a
  // hide stopped: Regenerate, or opening the tab again, starts it.
  const handleTabChange = (value: string) => {
    setActiveTab(value);
    if (value === 'bifurcation' && !bifurcationRequested.current) {
      bifurcationRequested.current = true;
      void generateBifurcationDiagram();
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: first mount only; Activity re-runs effects on every show
  useEffect(() => {
    if (simulatedOnce.current) return;
    simulatedOnce.current = true;
    simulateLorenz();
    simulateLogistic();
  }, []);

  return (
    <div className="min-h-screen py-12 px-4">
      <div className="container mx-auto max-w-6xl">
        {/* Header */}
        <header className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <Wind className="size-10 text-cyan-500" />
            <h1 className="text-4xl font-bold text-foreground">{t('title')}</h1>
          </div>
          <p className="text-lg text-muted-foreground">{t('subtitle')}</p>
          <div className="flex gap-2 mt-4">
            <Badge variant="outline">{t('lorenz')}</Badge>
            <Badge variant="outline">{t('logistic')}</Badge>
            <Badge variant="outline">{t('bifurcation')}</Badge>
          </div>
        </header>

        <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="lorenz">{t('lorenz')}</TabsTrigger>
            <TabsTrigger value="logistic">{t('logistic')}</TabsTrigger>
            <TabsTrigger value="bifurcation">{t('bifurcation')}</TabsTrigger>
          </TabsList>

          {/* ── Lorenz Attractor ── */}
          <TabsContent value="lorenz" className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
              {/* Controls */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-foreground">{t('lorenzParameters')}</CardTitle>
                  <CardDescription>{t('lorenzParametersDesc')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-2">
                    <Label id="sigma-label" htmlFor="sigma" className="text-foreground">
                      σ ({t('prandtlNumber')}):{' '}
                      <span className="text-cyan-700 dark:text-cyan-400 font-mono">
                        {sigma.toFixed(2)}
                      </span>
                    </Label>
                    <Slider
                      id="sigma"
                      aria-labelledby="sigma-label"
                      min={0}
                      max={20}
                      step={0.5}
                      value={[sigma]}
                      onValueChange={([value]) => setSigma(value ?? 10)}
                    />
                    <p className="text-xs text-muted-foreground">{t('controlsRotation')}</p>
                  </div>

                  <div className="space-y-2">
                    <Label id="rho-label" htmlFor="rho" className="text-foreground">
                      ρ ({t('rayleighNumber')}):{' '}
                      <span className="text-purple-700 dark:text-purple-400 font-mono">
                        {rho.toFixed(2)}
                      </span>
                    </Label>
                    <Slider
                      id="rho"
                      aria-labelledby="rho-label"
                      min={0}
                      max={50}
                      step={1}
                      value={[rho]}
                      onValueChange={([value]) => setRho(value ?? 28)}
                    />
                    <p className="text-xs text-muted-foreground">{t('chaosEmerges')}</p>
                  </div>

                  <div className="space-y-2">
                    <Label id="beta-label" htmlFor="beta" className="text-foreground">
                      β ({t('geometricFactor')}):{' '}
                      <span className="text-rose-700 dark:text-rose-400 font-mono">
                        {beta.toFixed(2)}
                      </span>
                    </Label>
                    <Slider
                      id="beta"
                      aria-labelledby="beta-label"
                      min={0}
                      max={10}
                      step={0.1}
                      value={[beta]}
                      onValueChange={([value]) => setBeta(value ?? 8 / 3)}
                    />
                    <p className="text-xs text-muted-foreground">{t('classicValue')}</p>
                  </div>

                  <div className="space-y-2">
                    <Label id="steps-label" htmlFor="steps" className="text-foreground">
                      {t('timeSteps')}:{' '}
                      <span className="text-amber-800 dark:text-amber-400 font-mono">
                        {format.number(timeSteps)}
                      </span>
                    </Label>
                    <Slider
                      id="steps"
                      aria-labelledby="steps-label"
                      min={100}
                      max={5000}
                      step={100}
                      value={[timeSteps]}
                      onValueChange={([value]) => setTimeSteps(value ?? 2000)}
                    />
                  </div>

                  <Button
                    onClick={() => simulateLorenz()}
                    disabled={isAnimating}
                    className="w-full"
                    size="lg"
                  >
                    {isAnimating ? t('simulating') : t('simulateLorenz')}
                  </Button>

                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => {
                      const classicSigma = 10;
                      const classicRho = 28;
                      const classicBeta = 8 / 3;
                      setSigma(classicSigma);
                      setRho(classicRho);
                      setBeta(classicBeta);
                      // Pass the classic values directly so the simulation does not
                      // read stale React state before the setters above flush.
                      simulateLorenz(classicSigma, classicRho, classicBeta, timeSteps);
                    }}
                  >
                    {t('classicParams')}
                  </Button>
                </CardContent>
              </Card>

              {/* Visualization */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-foreground">
                    <Zap className="size-5 text-cyan-700 dark:text-cyan-400" />
                    {t('trajectory3d')}
                  </CardTitle>
                  <CardDescription>{t('trajectory3dDesc')}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-[420px] rounded-lg border border-border overflow-hidden bg-[#050912]">
                    {lorenzData.length > 0 ? (
                      <Lorenz3DRenderer data={lorenzData} />
                    ) : (
                      <div className="h-full flex items-center justify-center text-white/60">
                        {t('clickSimulate')}
                      </div>
                    )}
                  </div>

                  {lorenzData.length > 0 && (
                    <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                      {(
                        [
                          {
                            label: t('xRange'),
                            color: 'text-cyan-700 dark:text-cyan-400',
                            key: 'x',
                          },
                          {
                            label: t('yRange'),
                            color: 'text-purple-700 dark:text-purple-400',
                            key: 'y',
                          },
                          {
                            label: t('zRange'),
                            color: 'text-rose-700 dark:text-rose-400',
                            key: 'z',
                          },
                        ] as const
                      ).map(({ label, color, key }) => (
                        <div
                          key={key}
                          className="p-2 bg-background/50 rounded border border-border"
                        >
                          <div className={`${color} font-semibold`}>{label}</div>
                          <div className="text-muted-foreground font-mono">
                            {lorenzRange[key].min.toFixed(1)}
                            {' to '}
                            {lorenzRange[key].max.toFixed(1)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── Logistic Map ── */}
          <TabsContent value="logistic" className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
              {/* Controls */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-foreground">{t('logisticParams')}</CardTitle>
                  <CardDescription>x(n+1) = r · x(n) · (1 − x(n))</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-2">
                    <Label id="r-label" htmlFor="r" className="text-foreground">
                      {t('growthRate')}:{' '}
                      <span className="text-emerald-700 dark:text-emerald-400 font-mono">
                        {r.toFixed(3)}
                      </span>
                    </Label>
                    <Slider
                      id="r"
                      aria-labelledby="r-label"
                      min={0}
                      max={4}
                      step={0.01}
                      value={[r]}
                      onValueChange={([value]) => setR(value ?? 3.72)}
                    />
                    <div className="text-xs space-y-0.5 text-muted-foreground">
                      <div>r &lt; 1: {t('extinction')}</div>
                      <div>1 &lt; r &lt; 3: {t('stableFixedPoint')}</div>
                      <div>3 &lt; r &lt; 3.57: {t('periodDoubling')}</div>
                      <div>r &gt; 3.57: {t('chaosRegime')}</div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label
                      id="chaos-iterations-label"
                      htmlFor="chaos-iterations"
                      className="text-foreground"
                    >
                      {t('iterations')}:{' '}
                      <span className="text-sky-700 dark:text-sky-400 font-mono">{iterations}</span>
                    </Label>
                    <Slider
                      id="chaos-iterations"
                      aria-labelledby="chaos-iterations-label"
                      min={10}
                      max={500}
                      step={10}
                      value={[iterations]}
                      onValueChange={([value]) => setIterations(value ?? 150)}
                    />
                  </div>

                  <Button onClick={simulateLogistic} className="w-full" size="lg">
                    {t('simulateLogistic')}
                  </Button>
                </CardContent>
              </Card>

              {/* Visualization */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-foreground">{t('timeSeries')}</CardTitle>
                  <CardDescription>{t('timeSeriesDesc')}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-[420px] rounded-lg border border-border overflow-hidden bg-[#07091a]">
                    {logisticData.length > 0 ? (
                      <LogisticMapRenderer data={logisticData} title="x(n)" />
                    ) : (
                      <div className="h-full flex items-center justify-center text-white/60">
                        {t('simulateToSee')}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── Bifurcation Diagram ── */}
          <TabsContent value="bifurcation" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-foreground">
                  <GitBranch className="size-5 text-emerald-700 dark:text-emerald-400" />
                  {t('bifurcation')}
                </CardTitle>
                <CardDescription>{t('bifurcationDesc')}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex gap-3 mb-4">
                  <Button
                    onClick={() => void generateBifurcationDiagram()}
                    variant="outline"
                    disabled={isBifurcating}
                    className="flex-1"
                  >
                    {isBifurcating ? t('computing') : t('regenerate')}
                  </Button>
                </div>

                <div className="h-[560px] rounded-lg border border-border overflow-hidden bg-[#060a18]">
                  {bifurcationData.length > 0 ? (
                    <BifurcationDiagramRenderer data={bifurcationData} enableGPU={true} />
                  ) : (
                    <div className="h-full flex items-center justify-center text-white/60">
                      {isBifurcating
                        ? `${t('computingBifurcation')} ${format.number(bifurcationProgress, { style: 'percent' })}`
                        : t('clickRegenerate')}
                    </div>
                  )}
                </div>

                {bifurcationData.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 bg-background/50 rounded border border-border">
                      <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {t('totalPoints')}
                      </div>
                      <div className="text-muted-foreground font-mono">
                        {format.number(bifurcationData.length)}
                      </div>
                    </div>
                    <div className="p-2 bg-background/50 rounded border border-border">
                      <div className="text-cyan-700 dark:text-cyan-400 font-semibold">
                        {t('rRange')}
                      </div>
                      <div className="text-muted-foreground font-mono">
                        {bifurcationRRange.min.toFixed(2)}
                        {' – '}
                        {bifurcationRRange.max.toFixed(2)}
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Educational Content */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-semibold text-foreground">{t('aboutTitle')}</h2>

          <div className="grid gap-6 md:grid-cols-2">
            <div className={ABOUT_CARD}>
              <h3 className="text-lg font-semibold mb-2 text-foreground">{t('lorenz')}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{t('lorenzAbout')}</p>
            </div>

            <div className={ABOUT_CARD}>
              <h3 className="text-lg font-semibold mb-2 text-foreground">
                {t('strangeAttractors')}
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {t('strangeAttractorsAbout')}
              </p>
            </div>

            <div className={ABOUT_CARD}>
              <h3 className="text-lg font-semibold mb-2 text-foreground">{t('logistic')}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{t('logisticAbout')}</p>
            </div>

            <div className={ABOUT_CARD}>
              <h3 className="text-lg font-semibold mb-2 text-foreground">
                {t('applicationsTitle')}
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {t('applicationsAbout')}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
