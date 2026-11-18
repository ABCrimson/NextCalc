'use client';

import { AnimatePresence, m } from 'motion/react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  type MouseEvent,
  type TouchEvent as ReactTouchEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useCanvasSize } from '@/components/plots/use-canvas-size';
import { plexMono, plexSans } from '@/styles/fonts';

interface LogisticMapRendererProps {
  data: number[];
  title?: string;
}

const MARGIN = { top: 44, right: 36, bottom: 52, left: 64 } as const;

/**
 * Index window [dispMinI, dispMaxI] shown for the current zoom and horizontal pan.
 * Drawing and hit-testing both use it, so the tooltip names the point under the cursor.
 */
function visibleIndexRange(length: number, zoom: number, panX: number, plotW: number) {
  const zoomedRangeI = length / zoom;
  const centerI = length / 2 - (panX * length) / plotW;
  return {
    dispMinI: Math.max(0, Math.floor(centerI - zoomedRangeI / 2)),
    dispMaxI: Math.min(length - 1, Math.ceil(centerI + zoomedRangeI / 2)),
  };
}

/**
 * Canvas 2D renderer for a logistic-map time series: axes, ticks, labels, the
 * gradient line with glow and fill, per-point markers when zoomed in, plus
 * wheel/pinch zoom, drag pan and a hover tooltip. A series is at most a few
 * thousand points, which Canvas 2D draws well within a frame.
 *
 * The backing store follows the container's device-pixel size (`useCanvasSize`): it is
 * resized only when that size changes, and a resize redraws without a prop change.
 */
export function LogisticMapRenderer({ data, title = 'x(n)' }: LogisticMapRendererProps) {
  const t = useTranslations('chaos.logisticRenderer');
  const format = useFormatter();
  const zoomText = useCallback(
    (value: number) => format.number(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    [format],
  );

  // Shared refs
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

  // Interaction state
  const [isPanning, setIsPanning] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [hoveredPoint, setHoveredPoint] = useState<{
    index: number;
    value: number;
    x: number;
    y: number;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const lastPinchDistRef = useRef<number | null>(null);

  const resetView = useCallback(() => {
    startTransition(() => {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    });
  }, []);

  const zoomBy = useCallback((factor: number) => {
    startTransition(() => {
      setZoom((prev) => Math.max(1, Math.min(20, prev * factor)));
    });
  }, []);

  const dataStats = useMemo(() => {
    if (data.length === 0) return { min: 0, max: 1, range: 1 };
    let min = data[0] ?? 0;
    let max = data[0] ?? 0;
    for (const v of data) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { min, max, range: max - min || 1 };
  }, [data]);

  // -------------------------------------------------------------------------
  // Canvas 2D draw
  // -------------------------------------------------------------------------
  const draw2D = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || size.pixelWidth === 0 || data.length === 0) return;

    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) return;

    // Draw in CSS pixels; the extent comes from the same rounded device-pixel size
    // as the backing store, so the plot fills the canvas exactly.
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    const W = size.pixelWidth / size.dpr;
    const H = size.pixelHeight / size.dpr;
    const m = MARGIN;
    const plotW = W - m.left - m.right;
    const plotH = H - m.top - m.bottom;

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#07091a');
    bg.addColorStop(0.5, '#0c1120');
    bg.addColorStop(1, '#07091a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const plotBg = ctx.createLinearGradient(m.left, m.top, m.left, m.top + plotH);
    plotBg.addColorStop(0, 'rgba(12,20,44,0.85)');
    plotBg.addColorStop(1, 'rgba(8,14,32,0.70)');
    ctx.fillStyle = plotBg;
    ctx.fillRect(m.left, m.top, plotW, plotH);

    ctx.strokeStyle = 'rgba(99,102,241,0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(m.left, m.top, plotW, plotH);

    const { min: minVal, max: maxVal, range } = dataStats;
    const pad = range * 0.08;
    const fullMinY = minVal - pad;
    const fullMaxY = maxVal + pad;
    const fullRangeY = fullMaxY - fullMinY;

    const zoomedRangeY = fullRangeY / zoom;
    const centerY = fullMinY + fullRangeY / 2 + (pan.y * fullRangeY) / plotH;
    const dispMinY = centerY - zoomedRangeY / 2;
    const dispMaxY = centerY + zoomedRangeY / 2;

    const { dispMinI, dispMaxI } = visibleIndexRange(data.length, zoom, pan.x, plotW);

    const xScale = (i: number) => m.left + ((i - dispMinI) / (dispMaxI - dispMinI)) * plotW;
    const yScale = (v: number) => m.top + plotH - ((v - dispMinY) / (dispMaxY - dispMinY)) * plotH;

    ctx.save();
    const NUM_H = 8;
    const NUM_V = 8;

    for (let i = 0; i <= NUM_H; i++) {
      const y = m.top + (i * plotH) / NUM_H;
      const val = dispMaxY - (i / NUM_H) * (dispMaxY - dispMinY);
      ctx.globalAlpha = i % 2 === 0 ? 0.45 : 0.2;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(m.left, y);
      ctx.lineTo(m.left + plotW, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#64748b';
      ctx.font = `10px ${plexMono.style.fontFamily}`;
      ctx.textAlign = 'right';
      ctx.fillText(
        format.number(val, { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
        m.left - 8,
        y + 3.5,
      );
    }

    for (let i = 0; i <= NUM_V; i++) {
      const x = m.left + (i * plotW) / NUM_V;
      const idx = Math.round(dispMinI + (i / NUM_V) * (dispMaxI - dispMinI));
      ctx.globalAlpha = i % 2 === 0 ? 0.45 : 0.2;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, m.top);
      ctx.lineTo(x, m.top + plotH);
      ctx.stroke();
      const minSpacing = plotW / NUM_V;
      if (minSpacing >= 36 || i === 0 || i === NUM_V) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#64748b';
        ctx.font = `10px ${plexMono.style.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.fillText(format.number(idx), x, m.top + plotH + 16);
      }
    }

    ctx.restore();
    ctx.globalAlpha = 1;

    const axisGrad = ctx.createLinearGradient(m.left, m.top, m.left, m.top + plotH);
    axisGrad.addColorStop(0, 'rgba(129,140,248,0.9)');
    axisGrad.addColorStop(1, 'rgba(167,139,250,0.9)');
    ctx.strokeStyle = axisGrad;
    ctx.lineWidth = 2;
    ctx.shadowBlur = 6;
    ctx.shadowColor = 'rgba(129,140,248,0.5)';
    ctx.beginPath();
    ctx.moveTo(m.left, m.top);
    ctx.lineTo(m.left, m.top + plotH);
    ctx.lineTo(m.left + plotW, m.top + plotH);
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(m.left, m.top, plotW, plotH);
    ctx.clip();

    const lineGrad = ctx.createLinearGradient(m.left, 0, m.left + plotW, 0);
    lineGrad.addColorStop(0, '#06d6a0');
    lineGrad.addColorStop(0.25, '#0ea5e9');
    lineGrad.addColorStop(0.55, '#818cf8');
    lineGrad.addColorStop(0.8, '#c084fc');
    lineGrad.addColorStop(1, '#f472b6');

    const pointsPerPixel = (dispMaxI - dispMinI) / plotW;
    const useBezier = pointsPerPixel < 0.8;

    ctx.beginPath();
    let first = true;
    for (let i = dispMinI; i <= dispMaxI; i++) {
      const v = data[i];
      if (v === undefined) continue;
      const px = xScale(i);
      const py = yScale(v);
      if (first) {
        ctx.moveTo(px, py);
        first = false;
      } else if (useBezier && i > dispMinI) {
        const prev = data[i - 1];
        if (prev !== undefined) {
          const prevX = xScale(i - 1);
          const prevY = yScale(prev);
          const cpx = (prevX + px) / 2;
          ctx.bezierCurveTo(cpx, prevY, cpx, py, px, py);
        } else {
          ctx.lineTo(px, py);
        }
      } else {
        ctx.lineTo(px, py);
      }
    }

    ctx.save();
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.18;
    ctx.shadowBlur = 20;
    ctx.shadowColor = 'rgba(129,140,248,0.7)';
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 4;
    ctx.shadowColor = 'rgba(129,140,248,0.4)';
    ctx.stroke();
    ctx.shadowBlur = 0;

    const lastIdx = Math.min(dispMaxI, data.length - 1);
    const firstIdx = Math.max(dispMinI, 0);
    const lastV = data[lastIdx];
    const firstV = data[firstIdx];
    if (lastV !== undefined && firstV !== undefined) {
      ctx.lineTo(xScale(lastIdx), m.top + plotH);
      ctx.lineTo(xScale(firstIdx), m.top + plotH);
      ctx.closePath();
      const fillGrad = ctx.createLinearGradient(m.left, m.top, m.left, m.top + plotH);
      fillGrad.addColorStop(0, 'rgba(129,140,248,0.22)');
      fillGrad.addColorStop(0.5, 'rgba(6,214,160,0.10)');
      fillGrad.addColorStop(1, 'rgba(6,214,160,0.01)');
      ctx.fillStyle = fillGrad;
      ctx.globalAlpha = 1;
      ctx.fill();
    }

    if (pointsPerPixel < 2.5) {
      for (let i = dispMinI; i <= dispMaxI; i++) {
        const v = data[i];
        if (v === undefined) continue;
        const px = xScale(i);
        const py = yScale(v);
        const t = (i - dispMinI) / Math.max(1, dispMaxI - dispMinI);
        const hue = 165 + t * 120;
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${hue},75%,60%,0.18)`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = `hsl(${hue},75%,68%)`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 1.2, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    }

    ctx.restore();

    ctx.save();
    ctx.shadowBlur = 5;
    ctx.shadowColor = 'rgba(129,140,248,0.5)';
    ctx.fillStyle = '#a5b4fc';
    ctx.font = `bold 13px ${plexSans.style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(t('axisIteration'), m.left + plotW / 2, H - 10);
    ctx.translate(14, m.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a5b4fc';
    ctx.font = `bold 13px ${plexSans.style.fontFamily}`;
    ctx.fillText(title, 0, 0);
    ctx.restore();

    ctx.save();
    const titleGrad = ctx.createLinearGradient(0, 0, W, 0);
    titleGrad.addColorStop(0, '#818cf8');
    titleGrad.addColorStop(0.5, '#c084fc');
    titleGrad.addColorStop(1, '#818cf8');
    ctx.fillStyle = titleGrad;
    ctx.font = `bold 15px ${plexSans.style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.shadowBlur = 8;
    ctx.shadowColor = 'rgba(129,140,248,0.7)';
    ctx.fillText(t('title'), m.left + plotW / 2, 26);
    ctx.restore();

    if (zoom !== 1 || pan.x !== 0 || pan.y !== 0) {
      ctx.save();
      const bx = W - 76,
        by = 8,
        bw = 66,
        bh = 22;
      ctx.fillStyle = 'rgba(6,182,212,0.14)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(6,182,212,0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#06b6d4';
      ctx.font = `bold 10px ${plexMono.style.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(t('zoomBadge', { zoom: zoomText(zoom) }), bx + bw / 2, by + 14);
      ctx.restore();
    }
  }, [data, zoom, pan, title, dataStats, size, t, format, zoomText]);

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
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    startTransition(() => {
      setZoom((prev) => Math.max(1, Math.min(20, prev * factor)));
    });
  }, []);

  const handleMouseDown = useCallback(
    (e: MouseEvent) => {
      setIsPanning(true);
      setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    },
    [pan],
  );

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (isPanning) {
        setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
      }
      const canvas = canvasRef.current;
      if (!canvas || data.length === 0) return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const m = MARGIN;
      const plotW = rect.width - m.left - m.right;
      if (mx < m.left || mx > rect.width - m.right || my < m.top || my > rect.height - m.bottom) {
        setHoveredPoint(null);
        return;
      }
      const relX = (mx - m.left) / plotW;
      const { dispMinI, dispMaxI } = visibleIndexRange(data.length, zoom, pan.x, plotW);
      const idx = Math.round(dispMinI + relX * (dispMaxI - dispMinI));
      if (idx >= 0 && idx < data.length) {
        const v = data[idx];
        if (v !== undefined) setHoveredPoint({ index: idx, value: v, x: mx, y: my });
      }
    },
    [isPanning, dragStart, data, zoom, pan.x],
  );

  const handleMouseUp = useCallback(() => setIsPanning(false), []);
  const handleMouseLeave = useCallback(() => {
    setIsPanning(false);
    setHoveredPoint(null);
  }, []);

  const handleTouchStart = useCallback((e: ReactTouchEvent) => {
    if (e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      if (t0 && t1) {
        const dx = t0.clientX - t1.clientX;
        const dy = t0.clientY - t1.clientY;
        lastPinchDistRef.current = Math.sqrt(dx * dx + dy * dy);
      }
    }
  }, []);

  const handleTouchMove = useCallback((e: ReactTouchEvent) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      if (t0 && t1 && lastPinchDistRef.current !== null) {
        const dx = t0.clientX - t1.clientX;
        const dy = t0.clientY - t1.clientY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const factor = dist / lastPinchDistRef.current;
        lastPinchDistRef.current = dist;
        startTransition(() => {
          setZoom((prev) => Math.max(1, Math.min(20, prev * factor)));
        });
      }
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    lastPinchDistRef.current = null;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  return (
    <div ref={containerRef} className="relative size-full">
      <canvas
        ref={canvasRef}
        className="size-full"
        style={{ cursor: isPanning ? 'grabbing' : 'grab', touchAction: 'none' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        role="img"
        aria-label={t('ariaLabel', { count: data.length })}
      />

      {/* Zoom controls */}
      <fieldset
        className="absolute top-3 right-3 flex flex-col gap-1 border-0 p-0 m-0"
        aria-label={t('zoomControls')}
      >
        <button
          type="button"
          onClick={() => zoomBy(1.3)}
          className="size-8 flex items-center justify-center rounded-lg text-sm font-bold
            bg-black/60 backdrop-blur-sm border border-white/10 text-white/80
            hover:bg-white/10 hover:text-white hover:border-white/25
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
            transition-colors duration-150"
          aria-label={t('zoomIn')}
        >
          +
        </button>
        <div
          className="w-8 h-6 flex items-center justify-center rounded text-[10px]
            font-mono text-white/50 bg-black/40 border border-white/5"
          role="status"
          aria-live="polite"
          aria-label={t('zoomLevel', { zoom: zoomText(zoom) })}
        >
          {t('zoomShort', { zoom: zoomText(zoom) })}
        </div>
        <button
          type="button"
          onClick={() => zoomBy(1 / 1.3)}
          className="size-8 flex items-center justify-center rounded-lg text-sm font-bold
            bg-black/60 backdrop-blur-sm border border-white/10 text-white/80
            hover:bg-white/10 hover:text-white hover:border-white/25
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
            transition-colors duration-150"
          aria-label={t('zoomOut')}
        >
          −
        </button>
      </fieldset>

      {/* Tooltip */}
      <AnimatePresence>
        {hoveredPoint && (
          <m.div
            initial={{ opacity: 0, scale: 0.85, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 8 }}
            transition={{ duration: 0.12 }}
            className="absolute pointer-events-none px-3 py-2 rounded-lg shadow-xl"
            style={{
              left: hoveredPoint.x + 16,
              top: hoveredPoint.y - 44,
              background: 'linear-gradient(135deg,rgba(12,20,44,0.96),rgba(20,30,58,0.96))',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(129,140,248,0.3)',
              boxShadow:
                '0 8px 32px oklch(0 0 0 / 0.5),0 0 0 1px oklch(0.6801 0.1583 276.93 / 0.15)',
            }}
          >
            <div className="text-xs font-mono space-y-0.5">
              <div className="text-indigo-300 font-semibold">
                {t('tooltipIndex', { index: format.number(hoveredPoint.index) })}
              </div>
              <div className="text-cyan-300">
                {t('tooltipValue', {
                  value: format.number(hoveredPoint.value, {
                    minimumFractionDigits: 6,
                    maximumFractionDigits: 6,
                  }),
                })}
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>

      {/* Reset button */}
      <AnimatePresence>
        {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
          <m.button
            initial={{ opacity: 0, scale: 0.85, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: -8 }}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            onClick={resetView}
            className="absolute top-3 left-3 px-3 py-1.5 text-xs font-semibold rounded-lg"
            style={{
              background: 'linear-gradient(135deg,rgba(6,182,212,0.18),rgba(129,140,248,0.18))',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(6,182,212,0.38)',
              color: '#06b6d4',
              boxShadow: '0 4px 16px oklch(0.7148 0.1257 215.22 / 0.15)',
            }}
            aria-label={t('resetLabel')}
          >
            {t('reset')}
          </m.button>
        )}
      </AnimatePresence>

      {/* Info bar */}
      <m.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="absolute bottom-3 left-3 px-2.5 py-1.5 rounded-lg text-[10px] font-mono pointer-events-none"
        style={{
          background: 'rgba(8,14,32,0.75)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(100,116,139,0.25)',
          color: '#64748b',
        }}
      >
        {t.rich('points', {
          count: format.number(data.length),
          num: (chunks) => <span className="text-indigo-300 font-semibold">{chunks}</span>,
        })}
        <span className="mx-1.5">·</span>
        {t('zoomHint')}
        <span className="mx-1.5">·</span>
        {t('panHint')}
      </m.div>

      {/* Loading overlay */}
      <AnimatePresence>
        {isPending && (
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
            style={{ background: 'rgba(0,0,0,0.08)', backdropFilter: 'blur(1px)' }}
          >
            <span className="px-3 py-1.5 rounded bg-black/60 text-foreground text-xs font-medium">
              {t('rendering')}
            </span>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
