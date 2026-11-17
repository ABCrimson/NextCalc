'use client';

import { Activity, Clock, Waves } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { FrequencySpectrumRenderer } from '@/components/fourier/frequency-spectrum-renderer';
import { TimeDomainRenderer } from '@/components/fourier/time-domain-renderer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  computeSpectrum,
  type FourierAlgorithm,
  type GeneratedSignalKind,
  generateSignal,
  type SignalSource,
} from './spectrum';

/** Theme-aware card for the about section: semantic tokens only, no hue. */
const ABOUT_CARD =
  'group relative p-6 rounded-xl bg-card text-card-foreground border border-border hover:border-foreground/40 transition-all duration-300';

const subscribeNoop = () => () => {};

export default function FourierAnalysisPage() {
  const t = useTranslations('fourier');
  const format = useFormatter();
  const [sampleSize, setSampleSize] = useState<number>(128);
  const [sampleRate, setSampleRate] = useState<number>(44100);
  const [algorithm, setAlgorithm] = useState<FourierAlgorithm>('fft');
  const [source, setSource] = useState<SignalSource>({ kind: 'sine', seed: 1 });
  const [frequency1, setFrequency1] = useState(440); // A4 note
  const [frequency2, setFrequency2] = useState(880); // A5 note
  const [amplitude1, setAmplitude1] = useState(1.0);
  const [amplitude2, setAmplitude2] = useState(0.5);

  // A preset is re-sampled when its parameters change; a custom signal is used as typed.
  const signal = useMemo(
    () =>
      source.kind === 'custom'
        ? source.values
        : generateSignal(
            source.kind,
            { sampleSize, sampleRate, frequency1, frequency2, amplitude1, amplitude2 },
            source.seed,
          ),
    [source, sampleSize, sampleRate, frequency1, frequency2, amplitude1, amplitude2],
  );

  // Either FFT (O(n log n)) or naive DFT (O(n²)), timed so the two can be compared.
  const analysis = useMemo(() => {
    const t0 = performance.now();
    const spectrum = computeSpectrum(signal, algorithm, sampleRate);
    return {
      spectrum,
      timing: { algorithm, durationMs: performance.now() - t0, sampleCount: signal.length },
    };
  }, [signal, algorithm, sampleRate]);
  const frequencyData = analysis.spectrum.frequencies.length > 0 ? analysis.spectrum : null;
  const algorithmTiming = analysis.timing;
  // The timing is measured on the client; the server render omits it so hydration matches.
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const selectPreset = (kind: GeneratedSignalKind) => {
    // A fresh seed draws new noise each time the noise preset is pressed.
    setSource({ kind, seed: Math.floor(Math.random() * 2 ** 32) });
  };

  const handleCustomSignal = (input: string) => {
    const values = input
      .split(',')
      .map((v) => Number.parseFloat(v.trim()))
      .filter((v) => Number.isFinite(v));
    if (values.length > 0) {
      setSource({ kind: 'custom', values });
    }
  };

  return (
    <div className="min-h-screen py-12 px-4 bg-linear-to-br/oklab from-background via-background/95 to-background">
      <div className="container mx-auto max-w-7xl">
        <header className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-xl bg-linear-to-br/oklab from-emerald-500/20 to-purple-500/20 border border-emerald-500/30">
              <Activity className="size-8 text-emerald-700 dark:text-emerald-400" />
            </div>
            <h1 className="text-4xl font-bold bg-linear-to-r/oklab from-emerald-400 via-cyan-400 to-purple-400 bg-clip-text text-transparent">
              {t('title')}
            </h1>
          </div>
          <p className="text-lg text-foreground/80">{t('subtitle')}</p>
          <div className="flex gap-2 mt-4 flex-wrap">
            <Badge
              variant="outline"
              className="border-cyan-500/50 text-cyan-700 dark:text-cyan-400 bg-cyan-500/10"
            >
              {t('fpsRendering')}
            </Badge>
            <Badge
              variant="outline"
              className="border-purple-500/50 text-purple-700 dark:text-purple-400 bg-purple-500/10"
            >
              FFT O(n log n)
            </Badge>
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Control Panel */}
          <Card className="lg:col-span-1 bg-linear-to-br/oklab from-background/90 to-card/90 border-border backdrop-blur-xl">
            <CardHeader>
              <CardTitle className="text-emerald-700 dark:text-emerald-400">
                {t('signalGenerator')}
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                {t('signalGeneratorDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Sample Size Slider */}
              <div className="space-y-2">
                <Label id="sample-size-label" htmlFor="sample-size" className="text-foreground/80">
                  {t('sampleSize')}:{' '}
                  <span className="text-cyan-700 dark:text-cyan-400 font-mono">{sampleSize}</span>
                </Label>
                <Slider
                  id="sample-size"
                  aria-labelledby="sample-size-label"
                  min={64}
                  max={1024}
                  step={64}
                  value={[sampleSize]}
                  onValueChange={([value]) => setSampleSize(value ?? 128)}
                  className="w-full"
                />
                <p className="text-xs text-muted-foreground">{t('higherValues')}</p>
              </div>

              {/* Sample Rate Slider */}
              <div className="space-y-2">
                <Label id="sample-rate-label" htmlFor="sample-rate" className="text-foreground/80">
                  {t('sampleRate')}:{' '}
                  <span className="text-cyan-700 dark:text-cyan-400 font-mono">
                    {sampleRate} Hz
                  </span>
                </Label>
                <Slider
                  id="sample-rate"
                  aria-labelledby="sample-rate-label"
                  min={8000}
                  max={48000}
                  step={1000}
                  value={[sampleRate]}
                  onValueChange={([value]) => setSampleRate(value ?? 44100)}
                  className="w-full"
                />
                <p className="text-xs text-muted-foreground">
                  {t('nyquistMax', { freq: format.number(sampleRate / 2) })}
                </p>
              </div>

              {/* Frequency Controls */}
              <div className="space-y-4 p-4 rounded-lg bg-muted/50 border border-border">
                <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  {t('frequencyComponents')}
                </h3>

                <div className="space-y-2">
                  <Label id="freq1-label" htmlFor="freq1" className="text-foreground/80">
                    {t('frequencyN', { n: 1 })}:{' '}
                    <span className="text-cyan-700 dark:text-cyan-400 font-mono">
                      {frequency1} Hz
                    </span>
                  </Label>
                  <Slider
                    id="freq1"
                    aria-labelledby="freq1-label"
                    min={20}
                    max={2000}
                    step={10}
                    value={[frequency1]}
                    onValueChange={([value]) => setFrequency1(value ?? 440)}
                    className="w-full"
                  />
                </div>

                <div className="space-y-2">
                  <Label id="amp1-label" htmlFor="amp1" className="text-foreground/80">
                    Amplitude 1:{' '}
                    <span className="text-cyan-700 dark:text-cyan-400 font-mono">
                      {amplitude1.toFixed(2)}
                    </span>
                  </Label>
                  <Slider
                    id="amp1"
                    aria-labelledby="amp1-label"
                    min={0}
                    max={1}
                    step={0.05}
                    value={[amplitude1]}
                    onValueChange={([value]) => setAmplitude1(value ?? 1.0)}
                    className="w-full"
                  />
                </div>

                <div className="space-y-2">
                  <Label id="freq2-label" htmlFor="freq2" className="text-foreground/80">
                    {t('frequencyN', { n: 2 })}:{' '}
                    <span className="text-cyan-700 dark:text-cyan-400 font-mono">
                      {frequency2} Hz
                    </span>
                  </Label>
                  <Slider
                    id="freq2"
                    aria-labelledby="freq2-label"
                    min={20}
                    max={2000}
                    step={10}
                    value={[frequency2]}
                    onValueChange={([value]) => setFrequency2(value ?? 880)}
                    className="w-full"
                  />
                </div>

                <div className="space-y-2">
                  <Label id="amp2-label" htmlFor="amp2" className="text-foreground/80">
                    Amplitude 2:{' '}
                    <span className="text-cyan-700 dark:text-cyan-400 font-mono">
                      {amplitude2.toFixed(2)}
                    </span>
                  </Label>
                  <Slider
                    id="amp2"
                    aria-labelledby="amp2-label"
                    min={0}
                    max={1}
                    step={0.05}
                    value={[amplitude2]}
                    onValueChange={([value]) => setAmplitude2(value ?? 0.5)}
                    className="w-full"
                  />
                </div>
              </div>

              {/* Algorithm Selection */}
              <div className="space-y-2">
                <p id="fourier-algorithm-label" className="text-sm font-medium text-foreground/80">
                  {t('algorithm')}
                </p>
                <ToggleGroup
                  type="single"
                  value={algorithm}
                  // Re-pressing the current item reports ''; the group keeps its value.
                  onValueChange={(v) => {
                    if (v === 'fft' || v === 'dft') setAlgorithm(v);
                  }}
                  aria-labelledby="fourier-algorithm-label"
                  className="grid w-full grid-cols-2 bg-muted/50"
                >
                  <ToggleGroupItem value="fft" className="data-[state=on]:bg-emerald-500/20">
                    {t('fftFast')}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="dft" className="data-[state=on]:bg-emerald-500/20">
                    {t('dftNaive')}
                  </ToggleGroupItem>
                </ToggleGroup>
                <p className="text-xs text-muted-foreground">{t('algorithmComplexity')}</p>
                {hydrated && (
                  <div className="flex items-center gap-2 mt-1 px-3 py-2 rounded-lg bg-muted/60 border border-border">
                    <Clock className="size-3.5 text-cyan-700 dark:text-cyan-400 shrink-0" />
                    <span className="text-xs font-mono text-cyan-800 dark:text-cyan-300">
                      {algorithmTiming.algorithm.toUpperCase()}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {algorithmTiming.sampleCount} samples in
                    </span>
                    <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                      {algorithmTiming.durationMs < 1
                        ? `${(algorithmTiming.durationMs * 1000).toFixed(0)} µs`
                        : `${algorithmTiming.durationMs.toFixed(2)} ms`}
                    </span>
                  </div>
                )}
              </div>

              {/* Preset Signals */}
              <div className="space-y-2">
                <Label className="text-foreground/80">{t('presetSignals')}</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    onClick={() => selectPreset('sine')}
                    className="border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-400"
                  >
                    {t('dualSine')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => selectPreset('square')}
                    className="border-cyan-500/50 hover:bg-cyan-500/10 hover:text-cyan-400"
                  >
                    {t('square')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => selectPreset('sawtooth')}
                    className="border-indigo-500/50 hover:bg-indigo-500/10 hover:text-indigo-400"
                  >
                    {t('sawtooth')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => selectPreset('music')}
                    className="border-purple-500/50 hover:bg-purple-500/10 hover:text-purple-400"
                  >
                    {t('music')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => selectPreset('noise')}
                    className="col-span-2 border-pink-500/50 hover:bg-pink-500/10 hover:text-pink-400"
                  >
                    {t('whiteNoise')}
                  </Button>
                </div>
              </div>

              {/* Custom Input */}
              <div className="space-y-2">
                <Label htmlFor="custom-signal" className="text-foreground/80">
                  {t('customSignal')}
                </Label>
                <Input
                  id="custom-signal"
                  placeholder="1, 2, 3, 4, 5, 4, 3, 2"
                  onBlur={(e) => handleCustomSignal(e.target.value)}
                  className="bg-muted/50 border-border text-foreground"
                />
              </div>
            </CardContent>
          </Card>

          {/* Visualizations */}
          <div className="lg:col-span-2 space-y-6">
            {/* Time Domain Visualization */}
            <Card className="bg-linear-to-br/oklab from-background/90 to-card/90 border-border backdrop-blur-xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-cyan-700 dark:text-cyan-400">
                  <Waves className="size-5" />
                  {t('timeDomainSignal')}
                </CardTitle>
                <CardDescription className="text-muted-foreground">
                  {t('signalMeta', {
                    count: signal.length,
                    rate: sampleRate,
                    ms: ((signal.length / sampleRate) * 1000).toFixed(2),
                  })}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[400px] rounded-lg overflow-hidden border border-border">
                  {signal.length > 0 ? (
                    <TimeDomainRenderer signal={signal} sampleRate={sampleRate} />
                  ) : (
                    <div className="h-full flex items-center justify-center text-muted-foreground">
                      {t('generateOrInput')}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Frequency Domain Results */}
            {frequencyData && (
              <Card className="bg-linear-to-br/oklab from-background/90 to-card/90 border-border backdrop-blur-xl">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-purple-700 dark:text-purple-400">
                    <Waves className="size-5" />
                    {t('frequencySpectrum')}
                  </CardTitle>
                  <CardDescription className="text-muted-foreground">
                    {t('spectrumMeta', {
                      bins: frequencyData.frequencies.length,
                      width: analysis.spectrum.binWidth.toFixed(2),
                    })}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Tabs defaultValue="magnitude" className="w-full">
                    <TabsList className="grid w-full grid-cols-2 bg-muted/50">
                      <TabsTrigger
                        value="magnitude"
                        className="data-[state=active]:bg-purple-500/20"
                      >
                        {t('magnitudeSpectrum')}
                      </TabsTrigger>
                      <TabsTrigger value="phase" className="data-[state=active]:bg-purple-500/20">
                        {t('phaseSpectrum')}
                      </TabsTrigger>
                    </TabsList>

                    <TabsContent value="magnitude" className="mt-4">
                      <div className="h-[400px] rounded-lg overflow-hidden border border-border">
                        <FrequencySpectrumRenderer
                          frequencies={frequencyData.frequencies}
                          magnitudes={frequencyData.magnitudes}
                          phases={frequencyData.phases}
                          sampleRate={sampleRate}
                          showPhase={false}
                        />
                      </div>
                    </TabsContent>

                    <TabsContent value="phase" className="mt-4">
                      <div className="h-[400px] rounded-lg overflow-hidden border border-border">
                        <FrequencySpectrumRenderer
                          frequencies={frequencyData.frequencies}
                          magnitudes={frequencyData.magnitudes}
                          phases={frequencyData.phases}
                          sampleRate={sampleRate}
                          showPhase={true}
                        />
                      </div>
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            )}
          </div>
        </div>

        {/* Educational Content */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-semibold text-foreground">{t('aboutTitle')}</h2>

          <div className="grid gap-6 md:grid-cols-2">
            <div className={ABOUT_CARD}>
              <h3 className="text-lg font-semibold mb-2 text-foreground">{t('fftTitle')}</h3>
              <p className="text-sm text-muted-foreground">{t('fftAbout')}</p>
            </div>

            <div className={ABOUT_CARD}>
              <h3 className="text-lg font-semibold mb-2 text-foreground">
                {t('applicationsTitle')}
              </h3>
              <p className="text-sm text-muted-foreground">{t('applicationsAbout')}</p>
            </div>

            <div className={ABOUT_CARD}>
              <h3 className="text-lg font-semibold mb-2 text-foreground">
                {t('frequencyResolution')}
              </h3>
              <p className="text-sm text-muted-foreground">{t('frequencyResolutionAbout')}</p>
            </div>

            <div className={ABOUT_CARD}>
              <h3 className="text-lg font-semibold mb-2 text-foreground">{t('nyquistTheorem')}</h3>
              <p className="text-sm text-muted-foreground">{t('nyquistTheoremAbout')}</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
