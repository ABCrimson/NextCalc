'use client';

/**
 * 3D Surface Editor Component
 *
 * Advanced 3D object editor with:
 * - Custom equation input (parametric and implicit surfaces)
 * - Preset geometric shapes (sphere, torus, mobius, klein bottle, etc.)
 * - Real-time parameter adjustment
 * - Color map selection
 * - Resolution and wireframe controls
 * - Export functionality
 *
 * @module components/plots/SurfaceEditor3D
 */

import { type ExpressionNode, evaluate, extractVariables, parse } from '@nextcalc/math-engine';
import type { CubemapResolution, Plot3DSurfaceConfig, SpaceTheme } from '@nextcalc/plot-engine';
import { SPACE_THEMES } from '@nextcalc/plot-engine';
import {
  Box,
  Grid3x3,
  Info,
  Lightbulb,
  Palette,
  ScanLine,
  Shapes,
  Sparkles,
  Waves,
} from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import type { RendererWithExtras } from './Plot3D';
import { Plot3D } from './Plot3D';

/**
 * Preset 3D surface shapes: geometry only. Names and descriptions live in the
 * `plots.surfaceEditor.presets.<key>` messages.
 */
const PRESET_SHAPES = {
  sphere: {
    fn: (x: number, y: number) => {
      const r = 5;
      const z2 = r * r - x * x - y * y;
      return z2 >= 0 ? Math.sqrt(z2) : NaN;
    },
    viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5, zMin: -5, zMax: 5 },
  },
  sinc: {
    fn: (x: number, y: number) => {
      const r = Math.sqrt(x * x + y * y);
      return r !== 0 ? Math.sin(r) / r : 1;
    },
    viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10, zMin: -0.5, zMax: 1 },
  },
  ripple: {
    fn: (x: number, y: number) => {
      const r = Math.sqrt(x * x + y * y);
      return Math.cos(r) * Math.exp(-r / 10);
    },
    viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10, zMin: -1, zMax: 1 },
  },
  saddle: {
    fn: (x: number, y: number) => x * x - y * y,
    viewport: { xMin: -3, xMax: 3, yMin: -3, yMax: 3, zMin: -9, zMax: 9 },
  },
  egg: {
    fn: (x: number, y: number) => Math.sin(x) + Math.cos(y),
    viewport: {
      xMin: -2 * Math.PI,
      xMax: 2 * Math.PI,
      yMin: -2 * Math.PI,
      yMax: 2 * Math.PI,
      zMin: -2,
      zMax: 2,
    },
  },
  monkey: {
    fn: (x: number, y: number) => x * x * x - 3 * x * y * y,
    viewport: { xMin: -2, xMax: 2, yMin: -2, yMax: 2, zMin: -8, zMax: 8 },
  },
  peaks: {
    fn: (x: number, y: number) => {
      const term1 = 3 * (1 - x) * (1 - x) * Math.exp(-(x * x) - (y + 1) * (y + 1));
      const term2 = -10 * (x / 5 - x * x * x - y * y * y * y * y) * Math.exp(-x * x - y * y);
      const term3 = -(1 / 3) * Math.exp(-(x + 1) * (x + 1) - y * y);
      return term1 + term2 + term3;
    },
    viewport: { xMin: -3, xMax: 3, yMin: -3, yMax: 3, zMin: -7, zMax: 9 },
  },
  gaussian: {
    fn: (x: number, y: number) => {
      const sigma = 2;
      return Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
    },
    viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5, zMin: 0, zMax: 1 },
  },
  torus: {
    fn: (x: number, y: number) => {
      const R = 3; // Major radius
      const r = 1; // Minor radius
      const d = Math.sqrt(x * x + y * y);
      const term = r * r - (d - R) * (d - R);
      return term >= 0 ? Math.sqrt(term) : NaN;
    },
    viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5, zMin: -2, zMax: 2 },
  },
  helix: {
    fn: (x: number, y: number) => {
      const r = Math.sqrt(x * x + y * y);
      const theta = Math.atan2(y, x);
      return theta + r / 3;
    },
    viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5, zMin: -3, zMax: 3 },
  },
};

const COLOR_MAPS = [
  'viridis',
  'plasma',
  'turbo',
  'rainbow',
  'inferno',
  'coolwarm',
  'cividis',
  'magma',
  'spectral',
] as const;

type ColorMap = (typeof COLOR_MAPS)[number];
type PresetKey = keyof typeof PRESET_SHAPES;
const PRESET_KEYS = [
  'sphere',
  'sinc',
  'ripple',
  'saddle',
  'egg',
  'monkey',
  'peaks',
  'gaussian',
  'torus',
  'helix',
] as const satisfies readonly PresetKey[];

/** Why a custom surface equation cannot be plotted. */
export type SurfaceEquationError =
  | { kind: 'parse'; detail: string }
  | { kind: 'variables'; names: string };

export type SurfaceEquationResult =
  | { fn: (x: number, y: number) => number; error: null }
  | { fn: null; error: SurfaceEquationError };

/**
 * Compiles `z = f(x, y)` with the math engine's parser and evaluator: no
 * JavaScript is evaluated, so the equation works under the production CSP
 * (no 'unsafe-eval') and cannot run arbitrary code. The AST is parsed once;
 * each call evaluates it with one shared bindings object, and evaluation
 * failures or non-finite values become NaN holes in the surface.
 */
export function compileSurfaceEquation(equation: string): SurfaceEquationResult {
  let ast: ExpressionNode;
  try {
    ast = parse(equation);
  } catch (err) {
    return {
      fn: null,
      error: { kind: 'parse', detail: err instanceof Error ? err.message : String(err) },
    };
  }

  const unknown = [...extractVariables(ast)].filter((name) => name !== 'x' && name !== 'y');
  if (unknown.length > 0) {
    return { fn: null, error: { kind: 'variables', names: unknown.join(', ') } };
  }

  const bindings: Record<string, number> = { x: 0, y: 0 };
  return {
    fn: (x: number, y: number) => {
      bindings['x'] = x;
      bindings['y'] = y;
      const result = evaluate(ast, { variables: bindings });
      if (!result.success) return Number.NaN;
      const value = Number(result.value);
      return Number.isFinite(value) ? value : Number.NaN;
    },
    error: null,
  };
}

export interface SurfaceEditor3DProps {
  initialPreset?: PresetKey;
  width?: number;
  height?: number;
}

export function SurfaceEditor3D({
  initialPreset = 'sinc',
  width: _width = 800,
  height: _height = 600,
}: SurfaceEditor3DProps) {
  const format = useFormatter();
  const t = useTranslations('plots');
  // State
  const [selectedPreset, setSelectedPreset] = useState<PresetKey>(initialPreset);
  const [customEquation, setCustomEquation] = useState('sin(sqrt(x*x + y*y))');
  const [useCustom, setUseCustom] = useState(false);
  const [resolution, setResolution] = useState(60);
  const [colorMap, setColorMap] = useState<ColorMap>('viridis');
  const [wireframe, setWireframe] = useState(false);

  // Renderer effects state
  const [envMapEnabled, setEnvMapEnabled] = useState(false);
  const [ssaoEnabled, setSsaoEnabled] = useState(false);
  const [spaceTheme, setSpaceTheme] = useState<SpaceTheme>('neutron-star-collision');
  const [cubemapRes, setCubemapRes] = useState<CubemapResolution>(512);

  // Ref to the renderer so we can call extended methods after init
  const rendererRef = useRef<RendererWithExtras | null>(null);

  // Plot3D builds a fresh renderer on mount and again on every Activity show (its init
  // effect re-runs), so re-apply the toggles the hidden page kept: a new renderer starts
  // with both effects off. Plot3D hands null when a hide disposes its renderer, so a toggle
  // clicked before the next one is ready reaches no disposed renderer.
  const handleRendererReady = useCallback(
    (renderer: RendererWithExtras | null) => {
      rendererRef.current = renderer;
      if (!renderer) return;
      if (envMapEnabled) {
        renderer.setEnvMapEnabled(true, { theme: spaceTheme, resolution: cubemapRes });
      }
      if (ssaoEnabled) renderer.setSsaoEnabled(true);
    },
    [envMapEnabled, ssaoEnabled, spaceTheme, cubemapRes],
  );

  // Toggle HDR environment map
  const handleEnvMapToggle = useCallback(() => {
    const next = !envMapEnabled;
    setEnvMapEnabled(next);
    rendererRef.current?.setEnvMapEnabled(next, { theme: spaceTheme, resolution: cubemapRes });
  }, [envMapEnabled, spaceTheme, cubemapRes]);

  // Change space theme
  const handleThemeChange = useCallback(
    (theme: SpaceTheme) => {
      setSpaceTheme(theme);
      if (envMapEnabled) {
        rendererRef.current?.setEnvMapEnabled(true, { theme });
      }
    },
    [envMapEnabled],
  );

  // Change cubemap resolution
  const handleResolutionChange = useCallback(
    (res: CubemapResolution) => {
      setCubemapRes(res);
      if (envMapEnabled) {
        rendererRef.current?.setEnvMapEnabled(true, { resolution: res });
      }
    },
    [envMapEnabled],
  );

  // Toggle SSAO post-processing
  const handleSsaoToggle = useCallback(() => {
    const next = !ssaoEnabled;
    setSsaoEnabled(next);
    rendererRef.current?.setSsaoEnabled(next);
  }, [ssaoEnabled]);

  // Compile the custom equation; the error is derived here, never set during render.
  const customSurface = useMemo(
    () => (useCustom ? compileSurfaceEquation(customEquation) : null),
    [useCustom, customEquation],
  );
  const equationError = customSurface?.error ?? null;
  const error =
    equationError === null
      ? null
      : equationError.kind === 'variables'
        ? t('surfaceEditor.unknownVariables', { names: equationError.names })
        : t('surfaceEditor.parseError', { detail: equationError.detail });

  const presetName = useCallback((key: PresetKey) => t(`surfaceEditor.presets.${key}.name`), [t]);
  const presetDescription = (key: PresetKey) => t(`surfaceEditor.presets.${key}.description`);
  const gridSize = `${format.number(resolution)}×${format.number(resolution)}`;
  const vertexCount = format.number(resolution * resolution);

  // Build surface configuration
  const surfaceConfig = useMemo<Plot3DSurfaceConfig>(() => {
    const preset = PRESET_SHAPES[selectedPreset];
    const fn = customSurface?.fn ?? preset.fn;
    const isCustom = customSurface?.fn != null;

    return {
      type: '3d-surface',
      fn: (x: number, y: number) => {
        try {
          return fn(x, y);
        } catch {
          return NaN;
        }
      },
      viewport: preset.viewport,
      resolution: { x: resolution, y: resolution },
      colorMap,
      wireframe,
      title: isCustom ? t('surfaceEditor.customSurface') : presetName(selectedPreset),
    };
  }, [selectedPreset, customSurface, resolution, colorMap, wireframe, t, presetName]);

  // Handle preset change
  const handlePresetChange = useCallback((preset: PresetKey) => {
    setSelectedPreset(preset);
    setUseCustom(false);
  }, []);

  // Handle custom equation enable
  const handleCustomEnable = useCallback(() => {
    setUseCustom(true);
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Control Panel */}
      <div className="lg:col-span-1 space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shapes className="size-5" />
              {t('surfaceEditor.title')}
            </CardTitle>
            <CardDescription>{t('surfaceEditor.subtitle')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Preset Shapes */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Box className="size-4" />
                {t('surfaceEditor.presetShapes')}
              </Label>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-full justify-between">
                    <span>{presetName(selectedPreset)}</span>
                    <Sparkles className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-full max-h-96 overflow-y-auto">
                  <DropdownMenuLabel>{t('surfaceEditor.selectPreset')}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {PRESET_KEYS.map((key) => (
                    <DropdownMenuItem
                      key={key}
                      onClick={() => handlePresetChange(key)}
                      className="flex flex-col items-start"
                    >
                      <span className="font-semibold">{presetName(key)}</span>
                      <span className="text-xs text-muted-foreground">
                        {presetDescription(key)}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* Custom Equation */}
            <div className="space-y-2">
              <Label htmlFor="custom-eq">{t('surfaceEditor.customEquation')}</Label>
              <div className="flex gap-2">
                <Input
                  id="custom-eq"
                  value={customEquation}
                  onChange={(e) => setCustomEquation(e.target.value)}
                  placeholder="sin(sqrt(x*x + y*y))"
                  className="font-mono text-sm"
                />
                <Button
                  onClick={handleCustomEnable}
                  variant={useCustom ? 'default' : 'outline'}
                  size="sm"
                >
                  {t('surfaceEditor.use')}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t('surfaceEditor.available')}</p>
            </div>

            {/* Error Display */}
            {error && (
              <Alert variant="destructive" live="assertive">
                <Info className="size-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Resolution Control */}
            <div className="space-y-2">
              <Label className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Grid3x3 className="size-4" />
                  {t('surfaceEditor.resolution')}
                </span>
                <span className="text-sm font-mono">{gridSize}</span>
              </Label>
              <Slider
                aria-label={t('surfaceEditor.resolution')}
                value={[resolution]}
                onValueChange={([val]) => val !== undefined && setResolution(val)}
                min={20}
                max={720}
                step={10}
                className="w-full"
              />
              <p className="text-xs text-muted-foreground">{t('surfaceEditor.resolutionHint')}</p>

              {/* Performance warning for high resolutions */}
              {resolution > 300 && (
                <Alert variant={resolution > 500 ? 'destructive' : 'default'} className="mt-2">
                  <Info className="size-4" />
                  <AlertDescription>
                    {resolution > 500 ? (
                      <>
                        <strong>{t('surfaceEditor.extremeTitle', { grid: gridSize })}</strong>{' '}
                        {t('surfaceEditor.extremeBody', { vertices: vertexCount })}
                      </>
                    ) : (
                      <>
                        <strong>{t('surfaceEditor.highTitle', { grid: gridSize })}</strong>{' '}
                        {t('surfaceEditor.highBody', { vertices: vertexCount })}
                      </>
                    )}
                  </AlertDescription>
                </Alert>
              )}
            </div>

            {/* Color Map */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Palette className="size-4" />
                {t('surfaceEditor.colorMap')}
              </Label>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-full justify-between capitalize">
                    {t(`surfaceEditor.colorMaps.${colorMap}`)}
                    <Palette className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-full max-h-96 overflow-y-auto">
                  {COLOR_MAPS.map((map) => (
                    <DropdownMenuItem
                      key={map}
                      onClick={() => setColorMap(map)}
                      className="capitalize"
                    >
                      {t(`surfaceEditor.colorMaps.${map}`)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* Wireframe Toggle */}
            <div className="flex items-center justify-between">
              <Label htmlFor="wireframe" className="flex items-center gap-2">
                <Waves className="size-4" />
                {t('surfaceEditor.wireframe')}
              </Label>
              <Button
                id="wireframe"
                variant={wireframe ? 'default' : 'outline'}
                size="sm"
                onClick={() => setWireframe(!wireframe)}
              >
                {wireframe ? t('surfaceEditor.on') : t('surfaceEditor.off')}
              </Button>
            </div>

            {/* HDR Environment Map Toggle */}
            <div className="flex items-center justify-between">
              <Label htmlFor="hdr-env" className="flex items-center gap-2">
                <Lightbulb className="size-4" />
                <span>
                  {t('surfaceEditor.hdrLighting')}
                  <span className="block text-[10px] text-muted-foreground font-normal leading-tight">
                    {t('surfaceEditor.hdrHint')}
                  </span>
                </span>
              </Label>
              <Button
                id="hdr-env"
                variant={envMapEnabled ? 'default' : 'outline'}
                size="sm"
                onClick={handleEnvMapToggle}
                aria-pressed={envMapEnabled}
              >
                {envMapEnabled ? t('surfaceEditor.on') : t('surfaceEditor.off')}
              </Button>
            </div>

            {/* Space Theme & Resolution controls (visible when HDR is on) */}
            {envMapEnabled && (
              <div className="space-y-3 pl-6 border-l-2 border-primary/20">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    {t('surfaceEditor.spaceTheme')}
                  </Label>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full justify-between text-xs"
                      >
                        {t(`surfaceEditor.spaceThemes.${spaceTheme}`)}
                        <Lightbulb className="size-3" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-full">
                      {SPACE_THEMES.map((theme) => (
                        <DropdownMenuItem
                          key={theme.id}
                          onClick={() => handleThemeChange(theme.id)}
                          className="text-xs"
                        >
                          {t(`surfaceEditor.spaceThemes.${theme.id}`)}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    {t('surfaceEditor.cubemapResolution', { size: format.number(cubemapRes) })}
                  </Label>
                  <div className="flex gap-1">
                    {([512, 1024, 2048, 4096] as const).map((res) => (
                      <Button
                        key={res}
                        variant={cubemapRes === res ? 'default' : 'outline'}
                        size="sm"
                        className="flex-1 text-xs px-1"
                        onClick={() => handleResolutionChange(res)}
                      >
                        {res === 512 ? '1080p' : res === 1024 ? '2K' : res === 2048 ? '4K' : '8K'}
                      </Button>
                    ))}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {cubemapRes >= 4096
                      ? t('surfaceEditor.cubemapVeryHigh')
                      : cubemapRes >= 2048
                        ? t('surfaceEditor.cubemapHigh')
                        : t('surfaceEditor.cubemapBalanced')}
                  </p>
                </div>
              </div>
            )}

            {/* SSAO Toggle */}
            <div className="flex items-center justify-between">
              <Label htmlFor="ssao" className="flex items-center gap-2">
                <ScanLine className="size-4" />
                <span>
                  SSAO
                  <span className="block text-[10px] text-muted-foreground font-normal leading-tight">
                    {t('surfaceEditor.ssaoHint')}
                  </span>
                </span>
              </Label>
              <Button
                id="ssao"
                variant={ssaoEnabled ? 'default' : 'outline'}
                size="sm"
                onClick={handleSsaoToggle}
                aria-pressed={ssaoEnabled}
              >
                {ssaoEnabled ? t('surfaceEditor.on') : t('surfaceEditor.off')}
              </Button>
            </div>

            {/* Shape Info */}
            {!useCustom && (
              <div className="p-3 rounded-lg bg-muted border">
                <p className="text-sm font-semibold mb-1">{presetName(selectedPreset)}</p>
                <p className="text-xs text-muted-foreground">{presetDescription(selectedPreset)}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 3D Visualization */}
      <div className="lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('surfaceEditor.visualization')}</CardTitle>
            <CardDescription>{t('surfaceEditor.visualizationHint')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="relative w-full aspect-[4/3] overflow-hidden rounded-lg">
              <Plot3D
                config={surfaceConfig}
                enableControls={true}
                className="absolute inset-0"
                onRendererReady={handleRendererReady}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
