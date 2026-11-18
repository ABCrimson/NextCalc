'use client';

import { useFormatter } from 'next-intl';
import { useMemo, useState } from 'react';
import { buildCalendarGrid, parseCalendarDate } from './calendar-dates';

interface ActivityCalendarProps {
  data: Array<{ date: string; count: number }>;
}

interface TooltipState {
  x: number;
  y: number;
  date: string;
  count: number;
}

const WEEKS = 52;
const DAYS_PER_WEEK = 7;
const CELL_SIZE = 12;
const CELL_GAP = 2;
const CELL_STRIDE = CELL_SIZE + CELL_GAP;
const LEFT_OFFSET = 32;
const TOP_OFFSET = 24;

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const DAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];

/**
 * Activity levels, empty first. Each level pairs a light-theme and a dark-theme
 * colour (the `dark:` variant follows `[data-theme=dark]`); the full class
 * names stay literal so Tailwind generates them. Light fills darken with
 * activity, dark fills brighten. Every in-range cell also carries the
 * `CELL_OUTLINE` stroke, which keeps the cell shape at 3:1 or more against the
 * card in both themes even when the fill alone is close to the card colour.
 */
const ACTIVITY_LEVELS = [
  {
    fill: 'fill-[oklch(0.93_0.01_264)] dark:fill-[oklch(0.25_0.01_264)]',
    swatch: 'bg-[oklch(0.93_0.01_264)] dark:bg-[oklch(0.25_0.01_264)]',
  },
  {
    fill: 'fill-[oklch(0.84_0.08_264)] dark:fill-[oklch(0.35_0.08_264)]',
    swatch: 'bg-[oklch(0.84_0.08_264)] dark:bg-[oklch(0.35_0.08_264)]',
  },
  {
    fill: 'fill-[oklch(0.74_0.15_264)] dark:fill-[oklch(0.45_0.15_264)]',
    swatch: 'bg-[oklch(0.74_0.15_264)] dark:bg-[oklch(0.45_0.15_264)]',
  },
  {
    fill: 'fill-[oklch(0.62_0.20_264)] dark:fill-[oklch(0.55_0.20_264)]',
    swatch: 'bg-[oklch(0.62_0.20_264)] dark:bg-[oklch(0.55_0.20_264)]',
  },
  {
    fill: 'fill-[oklch(0.50_0.25_264)] dark:fill-[oklch(0.65_0.25_264)]',
    swatch: 'bg-[oklch(0.50_0.25_264)] dark:bg-[oklch(0.65_0.25_264)]',
  },
] as const;

/** Outline of an in-range cell: 3.1:1 on the light card, 3.7:1 on the dark card. */
const CELL_OUTLINE = 'stroke-[oklch(0.65_0.01_264)] dark:stroke-[oklch(0.55_0.01_264)]';
const SWATCH_OUTLINE = 'border border-[oklch(0.65_0.01_264)] dark:border-[oklch(0.55_0.01_264)]';
/** Cells after today are decorative filler, drawn faint in each theme. */
const OUT_OF_RANGE_FILL = 'fill-[oklch(0.96_0.005_264)] dark:fill-[oklch(0.18_0.005_264)]';
/** Axis text uses the theme token: 4.5:1 or more on the card in both themes. */
const AXIS_TEXT = 'fill-muted-foreground';

function getActivityLevel(count: number, max: number): number {
  if (count === 0) return 0;
  const ratio = Math.min(count / Math.max(max, 1), 1);
  if (ratio < 0.25) return 1;
  if (ratio < 0.5) return 2;
  if (ratio < 0.75) return 3;
  return 4;
}

export function ActivityCalendar({ data }: ActivityCalendarProps) {
  const format = useFormatter();
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const { grid, monthPositions, maxCount } = useMemo(() => {
    const cells = buildCalendarGrid(data, new Date(), WEEKS);
    let currentMax = 0;
    const monthPos: Array<{ label: string; weekIndex: number }> = [];
    let lastMonth = -1;

    cells.forEach((week, w) => {
      for (const cell of week) {
        if (cell.count > currentMax) currentMax = cell.count;
        if (cell.month !== lastMonth && cell.inRange) {
          monthPos.push({ label: MONTH_LABELS[cell.month] ?? '', weekIndex: w });
          lastMonth = cell.month;
        }
      }
    });

    return { grid: cells, monthPositions: monthPos, maxCount: currentMax };
  }, [data]);

  const formatDate = (dateStr: string): string => {
    return format.dateTime(parseCalendarDate(dateStr), {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const svgWidth = LEFT_OFFSET + WEEKS * CELL_STRIDE;
  const svgHeight = TOP_OFFSET + DAYS_PER_WEEK * CELL_STRIDE + 8;

  return (
    <div className="relative w-full overflow-x-auto">
      <svg
        width={svgWidth}
        height={svgHeight}
        aria-label="Activity calendar showing contributions over the past year"
        role="img"
      >
        {/* Month labels */}
        {monthPositions.map(({ label, weekIndex }) => (
          <text
            key={`${label}-${weekIndex}`}
            x={LEFT_OFFSET + weekIndex * CELL_STRIDE}
            y={14}
            fontSize={10}
            className={AXIS_TEXT}
            fontFamily="inherit"
          >
            {label}
          </text>
        ))}

        {/* Day labels */}
        {DAY_LABELS.map((label, dayIndex) =>
          label ? (
            <text
              key={label}
              x={LEFT_OFFSET - 4}
              y={TOP_OFFSET + dayIndex * CELL_STRIDE + CELL_SIZE - 2}
              fontSize={9}
              className={AXIS_TEXT}
              textAnchor="end"
              fontFamily="inherit"
            >
              {label}
            </text>
          ) : null,
        )}

        {/* Contribution cells */}
        {grid.map((week, weekIndex) =>
          week.map((cell, dayIndex) => (
            // biome-ignore lint/a11y/noStaticElementInteractions: <rect> is inside a role="img" SVG; all children are presentational; hover is a tooltip-only progressive enhancement
            <rect
              key={cell.dateStr}
              x={LEFT_OFFSET + weekIndex * CELL_STRIDE}
              y={TOP_OFFSET + dayIndex * CELL_STRIDE}
              width={CELL_SIZE}
              height={CELL_SIZE}
              rx={2}
              ry={2}
              className={
                cell.inRange
                  ? `${ACTIVITY_LEVELS[getActivityLevel(cell.count, maxCount)]?.fill ?? ''} ${CELL_OUTLINE}`
                  : OUT_OF_RANGE_FILL
              }
              strokeWidth={cell.inRange ? 1 : 0}
              opacity={cell.inRange ? 1 : 0.4}
              style={{ cursor: cell.inRange ? 'pointer' : 'default' }}
              onMouseEnter={(e) => {
                if (!cell.inRange) return;
                const rect = (e.target as SVGRectElement).getBoundingClientRect();
                setTooltip({
                  x: rect.left + rect.width / 2,
                  y: rect.top - 8,
                  date: cell.dateStr,
                  count: cell.count,
                });
              }}
              onMouseLeave={() => setTooltip(null)}
              aria-label={
                cell.inRange
                  ? `${formatDate(cell.dateStr)}: ${cell.count} contribution${cell.count !== 1 ? 's' : ''}`
                  : undefined
              }
            />
          )),
        )}
      </svg>

      {/* Tooltip */}
      {tooltip && (
        <div
          className="pointer-events-none fixed z-50 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-overlay"
          style={{
            left: tooltip.x,
            top: tooltip.y,
            transform: 'translate(-50%, -100%)',
          }}
          role="tooltip"
        >
          <span className="font-medium">{formatDate(tooltip.date)}</span>
          <span className="ml-1.5 text-muted-foreground">
            {tooltip.count} contribution{tooltip.count !== 1 ? 's' : ''}
          </span>
        </div>
      )}

      {/* Legend */}
      <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        <span>Less</span>
        {ACTIVITY_LEVELS.map(({ swatch }) => (
          <span
            key={swatch}
            className={`inline-block size-3 rounded-sm ${swatch} ${SWATCH_OUTLINE}`}
            aria-hidden="true"
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}
