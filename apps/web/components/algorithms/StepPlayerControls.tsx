'use client';

/**
 * Playback controls shared by the graph visualizers: play/pause, step forward,
 * reset, a step-delay slider and a progress slider, all driven by a `StepPlayer`.
 */

import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import type { StepPlayer } from './use-step-player';

export interface StepPlayerControlsProps {
  player: StepPlayer;
  /** Number of steps in the run. */
  total: number;
  /** Delay between steps in milliseconds; a larger value plays more slowly. */
  speedMs: number;
  onSpeedChange: (ms: number) => void;
  /** Bounds and increment of the step-delay slider, in milliseconds. */
  speedRange: { min: number; max: number; step: number };
}

export function StepPlayerControls({
  player,
  total,
  speedMs,
  onSpeedChange,
  speedRange,
}: StepPlayerControlsProps) {
  const t = useTranslations('algorithms');

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button
          onClick={player.toggle}
          className="flex-1"
          variant={player.isPlaying ? 'default' : 'outline'}
        >
          {player.isPlaying ? (
            <>
              <Pause className="size-4 mr-2" aria-hidden="true" />
              {t('player.pause')}
            </>
          ) : (
            <>
              <Play className="size-4 mr-2" aria-hidden="true" />
              {t('player.play')}
            </>
          )}
        </Button>
        <Button
          onClick={player.stepForward}
          variant="outline"
          size="icon"
          aria-label={t('controls.stepForward')}
        >
          <SkipForward className="size-4" aria-hidden="true" />
        </Button>
        <Button
          onClick={player.reset}
          variant="outline"
          size="icon"
          aria-label={t('controls.reset')}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between">
          <span className="text-sm font-medium">{t('player.stepDelay')}</span>
          <span className="text-sm text-muted-foreground">
            {t('player.stepDelayValue', { ms: speedMs })}
          </span>
        </div>
        <Slider
          aria-label={t('player.stepDelay')}
          value={[speedMs]}
          onValueChange={([v]) => v !== undefined && onSpeedChange(v)}
          min={speedRange.min}
          max={speedRange.max}
          step={speedRange.step}
        />
      </div>

      <div className="space-y-2">
        <div className="flex justify-between">
          <span className="text-sm font-medium">{t('player.progress')}</span>
          <span className="text-sm text-muted-foreground tabular-nums">
            {player.step + 1} / {total}
          </span>
        </div>
        <Slider
          aria-label={t('player.progress')}
          value={[player.step]}
          onValueChange={([v]) => v !== undefined && player.seek(v)}
          min={0}
          max={Math.max(total - 1, 0)}
          step={1}
        />
      </div>
    </div>
  );
}
