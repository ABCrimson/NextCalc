'use client';

import { AnimatePresence, m } from 'motion/react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  type MouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useCanvasSize } from '@/components/plots/use-canvas-size';
import { plexMono, plexSans } from '@/styles/fonts';

interface FrequencySpectrumRendererProps {
  frequencies: number[];
  magnitudes: number[];
  phases?: number[];
  sampleRate?: number;
  showPhase?: boolean;
}

/**
 * Canvas 2D frequency-spectrum renderer: per-bar gradient bars with glow, band
 * labels, axes, ticks and titles, plus wheel zoom, drag pan and a hover tooltip.
 * Spectra here are at most a few thousand bins, which Canvas 2D draws within a frame.
 *
 * Magnitude mode plots `magnitudes` upward from a zero baseline at the bottom. With
 * `showPhase` and `phases` it plots the signed phases (radians) instead, as bars rising
 * above or falling below a zero baseline on a [-pi, pi] axis; the peak and energy
 * footer, which describe magnitudes, is hidden.
 *
 * The backing store follows the container's device-pixel size (`useCanvasSize`): it is
 * resized only when that size changes, and a resize redraws without a prop change.
 */
export function FrequencySpectrumRenderer({
  frequencies,
  magnitudes,
  phases,
  sampleRate = 1,
  showPhase = false,
}: FrequencySpectrumRendererProps) {
  const t = useTranslations('fourier');
  const format = useFormatter();
  const fixed = useCallback(
    (value: number, digits: number) =>
      format.number(value, { minimumFractionDigits: digits, maximumFractionDigits: digits }),
    [format],
  );
  /** A frequency as "x.x Hz" below 1 kHz, otherwise "x.xx kHz". */
  const frequencyText = useCallback(
    (hz: number) =>
      hz >= 1000
        ? t('spectrumRenderer.kilohertz', { value: fixed(hz / 1000, 2) })
        : t('spectrumRenderer.hertz', { value: fixed(hz, 1) }),
    [t, fixed],
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const animationFrameRef = useRef<number | null>(null);
  const size = useCanvasSize(containerRef);
  const pixelWidth = size?.pixelWidth ?? 0;
  const pixelHeight = size?.pixelHeight ?? 0;

  // Resize the backing store only when the device-pixel size changes.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || pixelWidth === 0 || pixelHeight === 0) return;
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }, [pixelWidth, pixelHeight]);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState(0);
  const [isPanning, setIsPanning] = useState(false);
  const [dragStart, setDragStart] = useState(0);
  const [hoveredBin, setHoveredBin] = useState<{
    index: number;
    frequency: number;
    magnitude: number;
    phase?: number;
    screenX: number;
    screenY: number;
  } | null>(null);

  const phaseMode = showPhase && phases !== undefined;
  const values = phaseMode ? phases : magnitudes;

  const spectrumStats = useMemo(() => {
    if (magnitudes.length === 0) return { maxMagnitude: 1, totalEnergy: 0, dominantFrequency: 0 };
    let maxMagnitude = Number.NEGATIVE_INFINITY;
    let dominantIndex = 0;
    let totalEnergy = 0;
    for (let i = 0; i < magnitudes.length; i++) {
      const mag = magnitudes[i] ?? 0;
      totalEnergy += mag * mag;
      if (mag > maxMagnitude) {
        maxMagnitude = mag;
        dominantIndex = i;
      }
    }
    return { maxMagnitude, totalEnergy, dominantFrequency: frequencies[dominantIndex] ?? 0 };
  }, [magnitudes, frequencies]);

  /** Value at the top of the y axis; the bottom is 0 (magnitude) or minus the top (phase). */
  const axisMax = phaseMode ? Math.PI : spectrumStats.maxMagnitude;

  // -------------------------------------------------------------------------
  // Canvas 2D draw
  // -------------------------------------------------------------------------
  const draw2D = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || size.pixelWidth === 0 || magnitudes.length === 0) return;

    const startTime = performance.now();
    const ctx = canvas.getContext('2d', {
      alpha: false,
      desynchronized: true,
      willReadFrequently: false,
    });
    if (!ctx) return;

    // Draw in CSS pixels; the extent comes from the same rounded device-pixel size
    // as the backing store, so the plot fills the canvas exactly.
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    const w = size.pixelWidth / size.dpr;
    const h = size.pixelHeight / size.dpr;
    const margin = { top: 40, right: 40, bottom: 60, left: 70 };
    const plotWidth = w - margin.left - margin.right;
    const plotHeight = h - margin.top - margin.bottom;

    const bgGradient = ctx.createLinearGradient(0, 0, 0, h);
    bgGradient.addColorStop(0, '#0a0f1e');
    bgGradient.addColorStop(0.5, '#0f1419');
    bgGradient.addColorStop(1, '#0a0f1e');
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, w, h);

    const plotGradient = ctx.createRadialGradient(
      margin.left + plotWidth / 2,
      margin.top + plotHeight / 2,
      0,
      margin.left + plotWidth / 2,
      margin.top + plotHeight / 2,
      Math.max(plotWidth, plotHeight) / 2,
    );
    plotGradient.addColorStop(0, 'rgba(15,23,42,0.9)');
    plotGradient.addColorStop(1, 'rgba(15,23,42,0.5)');
    ctx.fillStyle = plotGradient;
    ctx.fillRect(margin.left, margin.top, plotWidth, plotHeight);

    const borderGradient = ctx.createLinearGradient(0, margin.top, 0, margin.top + plotHeight);
    borderGradient.addColorStop(0, 'rgba(16,185,129,0.4)');
    borderGradient.addColorStop(0.5, 'rgba(99,102,241,0.4)');
    borderGradient.addColorStop(1, 'rgba(139,92,246,0.4)');
    ctx.strokeStyle = borderGradient;
    ctx.lineWidth = 2;
    ctx.strokeRect(margin.left, margin.top, plotWidth, plotHeight);

    if (sampleRate > 1) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.font = `bold 11px ${plexSans.style.fontFamily}`;
      ctx.textAlign = 'center';
      const bassEnd = Math.min(250, sampleRate / 2);
      const bassX = margin.left + (bassEnd / (sampleRate / 2)) * plotWidth;
      ctx.fillStyle = '#10b981';
      ctx.fillText(t('spectrumRenderer.bandBass'), (margin.left + bassX) / 2, margin.top + 20);
      const midEnd = Math.min(4000, sampleRate / 2);
      const midX = margin.left + (midEnd / (sampleRate / 2)) * plotWidth;
      ctx.fillStyle = '#06b6d4';
      ctx.fillText(t('spectrumRenderer.bandMid'), (bassX + midX) / 2, margin.top + 20);
      ctx.fillStyle = '#8b5cf6';
      ctx.fillText(
        t('spectrumRenderer.bandTreble'),
        (midX + margin.left + plotWidth) / 2,
        margin.top + 20,
      );
      ctx.restore();
    }

    // Compute visible window BEFORE drawing grid so ticks match zoomed view
    const visibleBins = Math.min(magnitudes.length, Math.floor(magnitudes.length / zoom));
    const startBin = Math.max(0, Math.min(magnitudes.length - visibleBins, Math.floor(pan)));
    const endBin = Math.min(magnitudes.length, startBin + visibleBins);

    const maxFreq =
      sampleRate > 1 ? sampleRate / 2 : (frequencies[frequencies.length - 1] ?? magnitudes.length);
    const visibleStartFreq = (startBin / magnitudes.length) * maxFreq;
    const visibleEndFreq = (endBin / magnitudes.length) * maxFreq;
    const visibleFreqRange = visibleEndFreq - visibleStartFreq;

    // Nice tick step helper
    const niceTickStep = (range: number, targetTicks = 6): number => {
      if (range <= 0) return 1;
      const rough = range / targetTicks;
      const mag = 10 ** Math.floor(Math.log10(rough));
      const residual = rough / mag;
      const nice = residual <= 1.5 ? 1 : residual <= 3 ? 2 : residual <= 7 ? 5 : 10;
      return nice * mag;
    };

    ctx.save();
    ctx.strokeStyle = 'rgba(30,41,59,0.6)';
    ctx.lineWidth = 1;
    const numHLines = 8;
    for (let i = 0; i <= numHLines; i++) {
      const y = margin.top + (i * plotHeight) / numHLines;
      ctx.globalAlpha = i % 2 === 0 ? 0.7 : 0.3;
      ctx.beginPath();
      ctx.moveTo(margin.left, y);
      ctx.lineTo(margin.left + plotWidth, y);
      ctx.stroke();
      const value = axisMax * (1 - ((phaseMode ? 2 : 1) * i) / numHLines);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#94a3b8';
      ctx.font = `bold 11px ${plexMono.style.fontFamily}`;
      ctx.textAlign = 'right';
      ctx.shadowBlur = 4;
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.fillText(fixed(value, phaseMode ? 2 : 1), margin.left - 10, y + 4);
    }

    // X-axis ticks: use visible window range, not full frequency range
    const xTickStep = niceTickStep(visibleFreqRange);
    const xTickStart = Math.ceil(visibleStartFreq / xTickStep) * xTickStep;
    ctx.strokeStyle = 'rgba(30,41,59,0.6)';
    ctx.lineWidth = 1;
    for (let f = xTickStart; f <= visibleEndFreq; f += xTickStep) {
      const frac = (f - visibleStartFreq) / visibleFreqRange;
      const x = margin.left + frac * plotWidth;
      if (x < margin.left - 1 || x > margin.left + plotWidth + 1) continue;
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.moveTo(x, margin.top);
      ctx.lineTo(x, margin.top + plotHeight);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#94a3b8';
      ctx.font = `bold 11px ${plexMono.style.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.shadowBlur = 4;
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      const label =
        f >= 1000 ? t('spectrumRenderer.kiloTick', { value: fixed(f / 1000, 1) }) : fixed(f, 0);
      ctx.fillText(label, x, margin.top + plotHeight + 20);
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    const axisGradient = ctx.createLinearGradient(0, margin.top, 0, margin.top + plotHeight);
    axisGradient.addColorStop(0, 'rgba(16,185,129,0.9)');
    axisGradient.addColorStop(0.5, 'rgba(99,102,241,0.9)');
    axisGradient.addColorStop(1, 'rgba(139,92,246,0.9)');
    ctx.strokeStyle = axisGradient;
    ctx.lineWidth = 3;
    ctx.shadowBlur = 6;
    ctx.shadowColor = 'rgba(99,102,241,0.5)';
    ctx.beginPath();
    ctx.moveTo(margin.left, margin.top);
    ctx.lineTo(margin.left, margin.top + plotHeight);
    ctx.lineTo(margin.left + plotWidth, margin.top + plotHeight);
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(margin.left, margin.top, plotWidth, plotHeight);
    ctx.clip();
    const barCount = endBin - startBin;
    const barWidth = plotWidth / barCount;
    const barGap = Math.max(0.5, Math.min(2, barWidth * 0.1));

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    for (let i = startBin; i < endBin; i++) {
      const value = values[i] ?? 0;
      if (!Number.isFinite(value) || value === 0) continue;
      const magnitude = Math.abs(value);
      const x = margin.left + ((i - startBin) / barCount) * plotWidth;
      const baselineY = phaseMode ? margin.top + plotHeight / 2 : margin.top + plotHeight;
      const fullHeight = phaseMode ? plotHeight / 2 : plotHeight;
      const barHeight = Math.min(fullHeight, (magnitude / axisMax) * fullHeight);
      const y = value > 0 || !phaseMode ? baselineY - barHeight : baselineY;
      const progress = (i - startBin) / barCount;
      let hue: number;
      let saturation: number;
      let lightness: number;
      if (progress < 0.25) {
        const t = progress / 0.25;
        hue = 160 - t * 20;
        saturation = 70 + t * 10;
        lightness = 50 + (magnitude / axisMax) * 15;
      } else if (progress < 0.5) {
        const t = (progress - 0.25) / 0.25;
        hue = 140 + t * 50;
        saturation = 80 + t * 5;
        lightness = 50 + (magnitude / axisMax) * 15;
      } else if (progress < 0.75) {
        const t = (progress - 0.5) / 0.25;
        hue = 190 + t * 50;
        saturation = 85 - t * 15;
        lightness = 50 + (magnitude / axisMax) * 15;
      } else {
        const t = (progress - 0.75) / 0.25;
        hue = 240 + t * 40;
        saturation = 70 + t * 10;
        lightness = 50 + (magnitude / axisMax) * 15;
      }
      const color = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
      const barGradient = ctx.createLinearGradient(x, y + barHeight, x, y);
      barGradient.addColorStop(0, `hsla(${hue}, ${saturation}%, ${lightness - 10}%, 0.8)`);
      barGradient.addColorStop(0.5, color);
      barGradient.addColorStop(1, `hsla(${hue}, ${saturation}%, ${lightness + 10}%, 0.9)`);
      ctx.fillStyle = `hsla(${hue}, ${saturation}%, ${lightness}%, 0.3)`;
      ctx.fillRect(x - 1, y - 2, barWidth - barGap + 2, barHeight + 2);
      ctx.fillStyle = barGradient;
      ctx.shadowBlur = 6;
      ctx.shadowColor = color;
      ctx.fillRect(x, y, barWidth - barGap, barHeight);
      ctx.shadowBlur = 0;
      if (barHeight > 5) {
        ctx.fillStyle = `hsla(${hue}, ${saturation}%, ${lightness + 20}%, 0.6)`;
        ctx.fillRect(x, y, barWidth - barGap, 2);
      }
      if (!phaseMode && magnitude === spectrumStats.maxMagnitude) {
        ctx.save();
        ctx.strokeStyle = `hsla(${hue}, 100%, 80%, 0.9)`;
        ctx.lineWidth = 2;
        ctx.shadowBlur = 8;
        ctx.shadowColor = color;
        ctx.strokeRect(x - 2, y - 2, barWidth - barGap + 4, barHeight + 4);
        ctx.restore();
      }
    }
    ctx.restore();

    ctx.save();
    const xLabelGradient = ctx.createLinearGradient(0, 0, w, 0);
    xLabelGradient.addColorStop(0, '#10b981');
    xLabelGradient.addColorStop(0.5, '#06b6d4');
    xLabelGradient.addColorStop(1, '#8b5cf6');
    ctx.fillStyle = xLabelGradient;
    ctx.font = `bold 14px ${plexSans.style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.shadowBlur = 6;
    ctx.shadowColor = 'rgba(99,102,241,0.6)';
    ctx.fillText(t('spectrumRenderer.axisFrequency'), margin.left + plotWidth / 2, h - 15);
    ctx.translate(20, margin.top + plotHeight / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText(phaseMode ? t('spectrumRenderer.axisPhase') : t('magnitude'), 0, 0);
    ctx.restore();

    const titleGradient = ctx.createLinearGradient(0, 25, w, 25);
    titleGradient.addColorStop(0, '#a5b4fc');
    titleGradient.addColorStop(0.5, '#c4b5fd');
    titleGradient.addColorStop(1, '#a5b4fc');
    ctx.fillStyle = titleGradient;
    ctx.font = `bold 16px ${plexSans.style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.shadowBlur = 8;
    ctx.shadowColor = 'rgba(99,102,241,0.8)';
    ctx.fillText(
      phaseMode ? t('phaseSpectrum') : t('magnitudeSpectrum'),
      margin.left + plotWidth / 2,
      25,
    );

    const endTime = performance.now();
    const frameTime = endTime - startTime;
    ctx.shadowBlur = 0;
    const badgeX = w - 180,
      badgeY = 8,
      badgeW = 170,
      badgeH = 26;
    ctx.fillStyle = 'rgba(6,182,212,0.15)';
    ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
    ctx.strokeStyle = 'rgba(6,182,212,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(badgeX, badgeY, badgeW, badgeH);
    ctx.fillStyle = '#06b6d4';
    ctx.font = `bold 10px ${plexMono.style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      t('spectrumRenderer.badge', {
        bins: magnitudes.length,
        ms: fixed(frameTime, 1),
        fps: fixed(1000 / frameTime, 0),
      }),
      badgeX + badgeW / 2,
      badgeY + 17,
    );
  }, [
    magnitudes,
    values,
    frequencies,
    zoom,
    pan,
    axisMax,
    phaseMode,
    spectrumStats,
    sampleRate,
    size,
    t,
    fixed,
  ]);

  useEffect(() => {
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = requestAnimationFrame(draw2D);
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [draw2D]);
  // -------------------------------------------------------------------------
  // Interaction handlers
  // -------------------------------------------------------------------------
  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const delta = -e.deltaY / 500;
    setZoom((prevZoom) => Math.max(1, Math.min(10, prevZoom * (1 + delta))));
  }, []);

  const handleMouseDown = useCallback(
    (e: MouseEvent) => {
      setIsPanning(true);
      setDragStart(e.clientX - pan);
    },
    [pan],
  );

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (isPanning) {
        const newPan = e.clientX - dragStart;
        const maxPan = magnitudes.length - magnitudes.length / zoom;
        setPan(Math.max(0, Math.min(maxPan, newPan)));
      }
      const canvas = canvasRef.current;
      if (!canvas || magnitudes.length === 0) return;
      const rect = canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const margin = { top: 40, right: 40, bottom: 60, left: 70 };
      if (
        mouseX < margin.left ||
        mouseX > rect.width - margin.right ||
        mouseY < margin.top ||
        mouseY > rect.height - margin.bottom
      ) {
        setHoveredBin(null);
        return;
      }
      const plotWidth = rect.width - margin.left - margin.right;
      const relativeX = (mouseX - margin.left) / plotWidth;
      const visibleBins = Math.min(magnitudes.length, Math.floor(magnitudes.length / zoom));
      const startBin = Math.max(0, Math.min(magnitudes.length - visibleBins, Math.floor(pan)));
      const binIndex = Math.floor(startBin + relativeX * visibleBins);
      if (binIndex >= 0 && binIndex < magnitudes.length) {
        const magnitude = magnitudes[binIndex] ?? 0;
        const frequency =
          frequencies[binIndex] ?? (binIndex * sampleRate) / (2 * magnitudes.length);
        const phase = phases?.[binIndex];
        setHoveredBin({
          index: binIndex,
          frequency,
          magnitude,
          ...(phase !== undefined && { phase }),
          screenX: mouseX,
          screenY: mouseY,
        });
      } else {
        setHoveredBin(null);
      }
    },
    [isPanning, dragStart, magnitudes, frequencies, phases, zoom, pan, sampleRate],
  );

  const handleMouseUp = useCallback(() => setIsPanning(false), []);
  const handleMouseLeave = useCallback(() => {
    setIsPanning(false);
    setHoveredBin(null);
  }, []);
  const resetView = useCallback(() => {
    setZoom(1);
    setPan(0);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  return (
    <div ref={containerRef} className="relative size-full group">
      <canvas
        ref={canvasRef}
        className="size-full transition-transform duration-200 ease-out"
        style={{ cursor: isPanning ? 'grabbing' : 'grab', willChange: 'transform' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        role="img"
        aria-label={t('spectrumRenderer.ariaLabel', { count: magnitudes.length })}
      />

      <AnimatePresence>
        {hoveredBin && (
          <m.div
            initial={{ opacity: 0, scale: 0.8, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 10 }}
            transition={{ duration: 0.15 }}
            className="absolute pointer-events-none px-3 py-2 rounded-lg shadow-xl"
            style={{
              left: hoveredBin.screenX + 15,
              top: hoveredBin.screenY - 70,
              background:
                'linear-gradient(135deg, rgba(15,23,42,0.95) 0%, rgba(30,41,59,0.95) 100%)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(99,102,241,0.3)',
              boxShadow:
                '0 8px 32px oklch(0 0 0 / 0.4), 0 0 0 1px oklch(0.5854 0.2041 277.12 / 0.2)',
            }}
          >
            <div className="text-xs font-mono space-y-0.5">
              <div className="text-emerald-300 font-semibold">
                {frequencyText(hoveredBin.frequency)}
              </div>
              <div className="text-cyan-300">
                {t('spectrumRenderer.tooltipMagnitude', { value: fixed(hoveredBin.magnitude, 3) })}
              </div>
              {hoveredBin.phase !== undefined && (
                <div className="text-purple-300">
                  {t('spectrumRenderer.tooltipPhase', { value: fixed(hoveredBin.phase, 3) })}
                </div>
              )}
            </div>
          </m.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {(zoom !== 1 || pan !== 0) && (
          <m.button
            initial={{ opacity: 0, scale: 0.8, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: -10 }}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={resetView}
            className="absolute top-2 left-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all duration-200"
            style={{
              background:
                'linear-gradient(135deg, rgba(6,182,212,0.2) 0%, rgba(99,102,241,0.2) 100%)',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(6,182,212,0.4)',
              color: '#06b6d4',
              boxShadow: '0 4px 16px oklch(0.7148 0.1257 215.22 / 0.2)',
            }}
            aria-label={t('spectrumRenderer.resetLabel')}
          >
            {t('spectrumRenderer.reset')}
          </m.button>
        )}
      </AnimatePresence>

      <m.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="absolute bottom-2 left-2 px-3 py-1.5 rounded-lg text-xs font-mono"
        style={{
          background: 'linear-gradient(135deg, rgba(15,23,42,0.8) 0%, rgba(30,41,59,0.8) 100%)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(100,116,139,0.3)',
          color: '#94a3b8',
          boxShadow: '0 4px 12px oklch(0 0 0 / 0.3)',
        }}
      >
        {!phaseMode && (
          <>
            <span className="text-emerald-300 font-semibold">
              {t('spectrumRenderer.peak', {
                value: frequencyText(spectrumStats.dominantFrequency),
              })}
            </span>
            <span className="mx-2 text-muted-foreground">•</span>
            <span className="text-cyan-300">
              {t('spectrumRenderer.energy', { value: fixed(spectrumStats.totalEnergy, 1) })}
            </span>
            <span className="mx-2 text-muted-foreground">•</span>
          </>
        )}
        {t('spectrumRenderer.zoomHint')}
        <span className="mx-2 text-muted-foreground">•</span>
        {t('spectrumRenderer.panHint')}
      </m.div>
    </div>
  );
}
