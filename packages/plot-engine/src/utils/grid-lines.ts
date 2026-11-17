/**
 * Grid-line positions shared by every 2D backend.
 *
 * Renderers ask {@link gridLines} for the positions along one axis instead of
 * stepping `x += step` themselves: a zero, negative or NaN step would loop
 * forever, and a step that is tiny relative to the visible range would
 * allocate millions of vertices. The helper replaces such a step with a
 * "nice" one (1, 2 or 5 times a power of ten) and computes every position as
 * an integer multiple of the step, so positions never drift and the loop is
 * bounded by the line count.
 *
 * @module utils/grid-lines
 */

/** Default cap on the number of grid lines along one axis. */
const DEFAULT_MAX_LINES = 200;

/** Mantissas of a nice step, in increasing order. */
const NICE_MANTISSAS = [1, 2, 5] as const;

/**
 * Most lines a step can put on a range of length `span`: an interval of that
 * length placed anywhere holds at most `floor(span / step) + 1` multiples of
 * the step.
 */
function maxLineCount(span: number, step: number): number {
  return Math.floor(span / step) + 1;
}

/**
 * The smallest step of the form 1, 2 or 5 times 10^k that puts at most
 * `targetLines` grid lines on a range of length `span`, wherever the range
 * starts.
 *
 * @param span Length of the range; must be finite and positive.
 * @param targetLines Most lines wanted; values below 1 count as 1.
 * @returns The step, or NaN when `span` is not finite and positive.
 */
export function niceStep(span: number, targetLines: number): number {
  if (!Number.isFinite(span) || span <= 0) return Number.NaN;
  const target = Math.max(1, Number.isFinite(targetLines) ? Math.floor(targetLines) : 1);
  // Start one decade below the raw step span / target and walk upwards; the
  // answer is at most two decades above the start, so the loop is short.
  let exponent = Math.floor(Math.log10(span / target)) - 1;
  for (let decade = 0; decade < 8; decade++, exponent++) {
    for (const mantissa of NICE_MANTISSAS) {
      const step = mantissa * 10 ** exponent;
      if (step > 0 && maxLineCount(span, step) <= target) return step;
    }
  }
  // Unreachable for finite spans: 10^(log10(span) + 1) exceeds span, giving one line.
  return 10 ** Math.ceil(Math.log10(span) + 1);
}

/**
 * Grid-line positions in `[min, max]` at multiples of `step`.
 *
 * When `step` is not finite, not positive, or would produce more than
 * `maxLines` lines, the step of {@link niceStep}`(max - min, maxLines)` is used
 * instead. Position k is computed as `k * step`, never by repeated addition.
 *
 * @param min Lower end of the range.
 * @param max Upper end of the range.
 * @param step Requested spacing between lines.
 * @param maxLines Most lines to return (values below 1 count as 1).
 * @returns Positions in increasing order; `[]` when the range is empty,
 *   inverted, non-finite, or wider than the largest finite double.
 */
export function gridLines(
  min: number,
  max: number,
  step: number,
  maxLines = DEFAULT_MAX_LINES,
): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return [];
  const span = max - min;
  if (!Number.isFinite(span)) return [];
  const limit = Math.max(1, Number.isFinite(maxLines) ? Math.floor(maxLines) : DEFAULT_MAX_LINES);

  const lineCount = (s: number): number => Math.floor(max / s) - Math.ceil(min / s) + 1;

  let spacing = step;
  // `!(count <= limit)` also rejects a NaN count (an overflowing min/step)
  if (!Number.isFinite(spacing) || spacing <= 0 || !(lineCount(spacing) <= limit)) {
    spacing = niceStep(span, limit);
  }

  const first = Math.ceil(min / spacing);
  const count = Math.min(lineCount(spacing), limit + 1);
  const values: number[] = [];
  // Loop over the line index, bounded by the count: `first + i` may stop
  // changing for huge |first|, so never step `k` until it reaches a bound.
  for (let i = 0; i < count; i++) {
    const value = (first + i) * spacing;
    if (value >= min && value <= max) values.push(value);
  }
  return values;
}
