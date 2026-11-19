/**
 * AxisLabels tests: a zoomed viewport keeps adaptive tick steps distinct
 * when the caller's formatter uses significant digits; tick generation
 * terminates and stays bounded for extreme viewports; the overlay exposes
 * a range summary instead of per-tick labels.
 */

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AxisLabels } from './AxisLabels';

const format = (v: number): string => Number(v.toPrecision(4)).toString();

function tickTexts(container: HTMLElement, axis: 'x' | 'y'): string[] {
  return Array.from(container.querySelectorAll(`[data-tick-axis="${axis}"]`)).map(
    (el) => el.textContent ?? '',
  );
}

describe('AxisLabels', () => {
  // Ruling 60: the tick labels sit on the paper plot frame, so they are ink
  // (Task 14's class map: a bare text-<hue>-300 becomes text-foreground).
  it('writes every tick label in ink, not in a dark-only palette hue', () => {
    const { container } = render(
      <AxisLabels viewport={{ xMin: -5, xMax: 5, yMin: -5, yMax: 5 }} width={400} height={340} />,
    );
    const labels = Array.from(container.querySelectorAll('[data-tick-axis] > span'));
    expect(labels.length).toBeGreaterThan(2);
    for (const label of labels) {
      expect(label).toHaveClass('font-medium', 'text-foreground');
      expect(label.className).not.toMatch(/text-cyan-/);
    }
  });

  // Ruling 143: a label has no paper box over the canvas (it cut the curve and the grid behind a tick);
  // each glyph carries a paper-coloured halo instead: a stroke painted under the fill.
  it('gives every tick and axis name a paper halo and no background box', () => {
    const { container } = render(
      <AxisLabels
        viewport={{ xMin: -5, xMax: 5, yMin: -5, yMax: 5 }}
        width={400}
        height={340}
        xAxisConfig={{ label: 'x' }}
        yAxisConfig={{ label: 'y' }}
      />,
    );
    const ticks = Array.from(container.querySelectorAll('[data-tick-axis]'));
    const names = Array.from(container.querySelectorAll('span.tracking-wide')).map(
      (span) => span.parentElement,
    );
    expect(ticks.length).toBeGreaterThan(2);
    expect(names).toHaveLength(2);
    for (const box of [...ticks, ...names]) {
      expect(box).not.toBeNull();
      const classes = (box?.className ?? '').split(/\s+/);
      expect(classes.filter((c) => c.startsWith('bg-') && c !== 'bg-transparent')).toEqual([]);
      expect(classes).toContain('[paint-order:stroke_fill]');
      expect(classes).toContain('[-webkit-text-stroke:3px_var(--color-background)]');
      expect(classes).toContain('forced-colors:[-webkit-text-stroke:0]');
    }
  });

  it('renders distinct y tick labels on a zoomed viewport', () => {
    const { container } = render(
      <AxisLabels
        viewport={{ xMin: 0, xMax: 0.1, yMin: 0, yMax: 0.1 }}
        width={400}
        height={340}
        yAxisConfig={{ label: 'y', ticks: { format } }}
      />,
    );
    const labels = tickTexts(container, 'y');
    expect(labels.length).toBeGreaterThan(1);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain('0.02');
  });

  it('terminates and stays bounded when panned near 1e16', () => {
    const { container } = render(
      <AxisLabels
        viewport={{ xMin: 1e16, xMax: 1e16 + 4, yMin: -1e16, yMax: -1e16 + 4 }}
        width={400}
        height={340}
      />,
    );
    expect(tickTexts(container, 'x').length).toBeLessThanOrEqual(200);
    expect(tickTexts(container, 'y').length).toBeLessThanOrEqual(200);
  });

  it('labels ticks at exact multiples of the step without float drift', () => {
    const { container } = render(
      <AxisLabels
        viewport={{ xMin: 0, xMax: 1, yMin: 0, yMax: 1 }}
        width={600}
        height={400}
        xAxisConfig={{ label: 'x', ticks: { format: (v) => String(v) } }}
      />,
    );
    // step 0.1 over [0, 1]; accumulation or 3 * 0.1 would print 0.30000000000000004
    expect(tickTexts(container, 'x')).toEqual([
      '0',
      '0.1',
      '0.2',
      '0.3',
      '0.4',
      '0.5',
      '0.6',
      '0.7',
      '0.8',
      '0.9',
      '1',
    ]);
  });

  it('exposes a range summary on the container and no per-tick aria-labels', () => {
    const { container } = render(
      <AxisLabels
        viewport={{ xMin: -6.28, xMax: 6.28, yMin: -1.5, yMax: 1.5 }}
        width={400}
        height={340}
        xAxisConfig={{ label: 'x' }}
        yAxisConfig={{ label: 'y' }}
      />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute('role')).toBe('img');
    // The echo mock renders `key:{values}`.
    expect(root.getAttribute('aria-label')).toBe(
      'axisSummary.cartesian:{"xMin":"-6.28","xMax":"6.28","yMin":"-1.5","yMax":"1.5"}',
    );
    expect(root.querySelectorAll('[aria-label]').length).toBe(0);
  });

  it('keeps default tick labels distinct on a narrow viewport at a large offset', () => {
    const { container } = render(
      <AxisLabels
        viewport={{ xMin: 1000.5, xMax: 1001.5, yMin: -1, yMax: 1 }}
        width={800}
        height={340}
      />,
    );
    expect(tickTexts(container, 'x')).toEqual([
      '1000.5',
      '1000.6',
      '1000.7',
      '1000.8',
      '1000.9',
      '1001',
      '1001.1',
      '1001.2',
      '1001.3',
      '1001.4',
      '1001.5',
    ]);
  });

  // Ruling 77: an edge tick is anchored inward, never centred on the overlay edge where the
  // plot frame would cut it in half.
  it('anchors the first and last ticks inside the overlay', () => {
    const { container } = render(
      <AxisLabels viewport={{ xMin: 0, xMax: 10, yMin: 2, yMax: 12 }} width={400} height={340} />,
    );
    const transformOf = (axis: 'x' | 'y', text: string): string => {
      const tick = Array.from(
        container.querySelectorAll<HTMLElement>(`[data-tick-axis="${axis}"]`),
      ).find((el) => el.textContent === text);
      expect(tick, `${axis} ${text}`).toBeDefined();
      return tick?.style.transform ?? '';
    };
    // Step 2 on 400 px (calculateAdaptiveStep): x ticks 0, 2, ..., 10 at 0, 80, ..., 400 px.
    expect(transformOf('x', '0')).toBe('translateX(0)');
    expect(transformOf('x', '4')).toBe('translateX(-50%)');
    expect(transformOf('x', '10')).toBe('translateX(-100%)');
    // Step 2 on 340 px: y 12 at the top (0 px), y 2 at the bottom (340 px); the origin is off screen, so no y tick is dropped.
    expect(transformOf('y', '12')).toBe('translateY(0)');
    expect(transformOf('y', '4')).toBe('translateY(-50%)');
    expect(transformOf('y', '2')).toBe('translateY(-100%)');
    expect(container.innerHTML).not.toMatch(/cyan-/);
  });

  // Review finding R26-1: the axis names sat on the tick rows and covered the last x tick and the top
  // y tick. The jsdom box has no layout, so the boxes come from the style arithmetic and the classes:
  // a tick is text-xs (16 px line) plus py-0.5 (4 px) = 20 px high and px-1 (8 px) wider than its
  // text, which is font-mono at 0.6 em = 7.2 px a character at 12 px; an axis name is text-sm
  // (20 px line) plus py-1 (8 px) = 28 px high.
  describe('axis names', () => {
    const TICK_HEIGHT = 20;
    const NAME_HEIGHT = 28;
    const nameOf = (container: HTMLElement, text: string): HTMLElement => {
      const span = Array.from(container.querySelectorAll('span.tracking-wide')).find(
        (el) => el.textContent === text,
      );
      const box = span?.parentElement;
      if (!box) throw new Error(`axis name ${text} not rendered`);
      return box;
    };
    const px = (value: string): number => Number.parseFloat(value);
    const names = { xAxisConfig: { label: 'x' }, yAxisConfig: { label: 'y' } };

    it('puts the x name above the tick row, anchored at the right edge', () => {
      const { container } = render(
        <AxisLabels
          viewport={{ xMin: 0, xMax: 10, yMin: -5, yMax: 5 }}
          width={400}
          height={340}
          {...names}
        />,
      );
      const name = nameOf(container, 'x');
      const tickTops = Array.from(
        container.querySelectorAll<HTMLElement>('[data-tick-axis="x"]'),
      ).map((el) => el.style.top);
      expect(new Set(tickTops).size).toBe(1);
      expect(name.style.top).not.toBe(tickTops[0]);
      expect(name.style.transform).toBe('translateX(-100%)');
      // The box ends above the tick row, so it cannot reach a tick.
      expect(px(name.style.top)).toBeGreaterThanOrEqual(0);
      expect(px(name.style.top) + NAME_HEIGHT).toBeLessThanOrEqual(px(tickTops[0] ?? ''));
    });

    it('keeps the x name above the tick row when the axis rides the bottom edge', () => {
      const { container } = render(
        <AxisLabels
          viewport={{ xMin: 0, xMax: 10, yMin: 1, yMax: 11 }}
          width={400}
          height={340}
          {...names}
        />,
      );
      const name = nameOf(container, 'x');
      const tick = container.querySelector<HTMLElement>('[data-tick-axis="x"]');
      expect(px(name.style.top) + NAME_HEIGHT).toBeLessThanOrEqual(px(tick?.style.top ?? ''));
      expect(px(tick?.style.top ?? '') + TICK_HEIGHT).toBeLessThanOrEqual(340);
    });

    it('keeps the x name off the tick row when the axis runs along the top edge', () => {
      const { container } = render(
        <AxisLabels
          viewport={{ xMin: 0, xMax: 10, yMin: -10, yMax: 0 }}
          width={400}
          height={340}
          {...names}
        />,
      );
      const name = nameOf(container, 'x');
      const tick = container.querySelector<HTMLElement>('[data-tick-axis="x"]');
      expect(px(name.style.top)).toBeGreaterThanOrEqual(px(tick?.style.top ?? '') + TICK_HEIGHT);
      expect(px(name.style.top) + NAME_HEIGHT).toBeLessThanOrEqual(340);
    });

    it('starts the y name to the right of the widest y tick, so it never covers a y tick', () => {
      const { container } = render(
        <AxisLabels
          viewport={{ xMin: -5, xMax: 5, yMin: 0, yMax: 1000 }}
          width={400}
          height={340}
          {...names}
        />,
      );
      const name = nameOf(container, 'y');
      const ticks = Array.from(container.querySelectorAll<HTMLElement>('[data-tick-axis="y"]'));
      // The top tick sits at 0 px and spans 0..20 px, where the name's box (top 10 px) lies.
      expect(ticks.map((el) => el.textContent)).toContain('1000');
      const widest = Math.max(...ticks.map((el) => (el.textContent ?? '').length * 7.2 + 8));
      for (const tick of ticks) {
        expect(px(name.style.left)).toBeGreaterThanOrEqual(px(tick.style.left) + widest);
      }
    });
  });

  // Ruling 144 b: the origin is labelled once. When the x axis's "0" sits on the y axis column and the y axis's "0"
  // sits on the x axis row, the two would stand at the same crossing: the x axis's "0" labels the origin and the y
  // axis drops its own tick at 0. Otherwise every y tick stays.
  describe('the origin label', () => {
    const zeroTicks = (container: HTMLElement): string[] =>
      Array.from(container.querySelectorAll<HTMLElement>('[data-tick-axis]'))
        .filter((el) => el.textContent === '0')
        .map((el) => el.getAttribute('data-tick-axis') ?? '');

    it('labels the origin once, with the x tick, and keeps every other y tick', () => {
      const { container } = render(
        <AxisLabels viewport={{ xMin: -5, xMax: 5, yMin: -5, yMax: 5 }} width={400} height={340} />,
      );
      expect(zeroTicks(container)).toEqual(['x']);
      expect(tickTexts(container, 'x')).toEqual(['-4', '-2', '0', '2', '4']);
      expect(tickTexts(container, 'y')).toEqual(['-4', '-2', '2', '4']);
    });

    it('labels the origin once when it sits on the viewport edge', () => {
      // -0 is a viewport bound the plot can hold after a pan; 0 <= -0 and -0 <= 0 both hold.
      const { container } = render(
        <AxisLabels
          viewport={{ xMin: -0, xMax: 10, yMin: 0, yMax: 10 }}
          width={400}
          height={340}
        />,
      );
      expect(zeroTicks(container)).toEqual(['x']);
      expect(tickTexts(container, 'y')).toEqual(['2', '4', '6', '8', '10']);
    });

    it('labels the origin once when a bound sits a float epsilon outside it', () => {
      // Five ArrowUp pans from the /plot default leave yMin at 2.22e-16: the y generator still renders its 0.
      const { container } = render(
        <AxisLabels
          viewport={{ xMin: -2 * Math.PI, xMax: 2 * Math.PI, yMin: 2.220446049250313e-16, yMax: 3 }}
          width={400}
          height={340}
        />,
      );
      expect(zeroTicks(container)).toEqual(['x']);
    });

    it('keeps the y 0 when the y axis line is off screen (0 outside the x range)', () => {
      const { container } = render(
        <AxisLabels viewport={{ xMin: 1, xMax: 11, yMin: -5, yMax: 5 }} width={400} height={340} />,
      );
      expect(zeroTicks(container)).toEqual(['y']);
      expect(tickTexts(container, 'y')).toEqual(['-4', '-2', '0', '2', '4']);
    });

    it('is unchanged when 0 is inside the x range but outside the y range', () => {
      const { container } = render(
        <AxisLabels viewport={{ xMin: -5, xMax: 5, yMin: 1, yMax: 11 }} width={400} height={340} />,
      );
      expect(zeroTicks(container)).toEqual(['x']);
      expect(tickTexts(container, 'y')).toEqual(['2', '4', '6', '8', '10']);
    });

    it('keys on the tick value, so a formatter that does not print "0" still drops the y tick', () => {
      const { container } = render(
        <AxisLabels
          viewport={{ xMin: -5, xMax: 5, yMin: -5, yMax: 5 }}
          width={400}
          height={340}
          xAxisConfig={{ label: 'x', ticks: { format: (v) => (v === 0 ? 'O' : String(v)) } }}
          yAxisConfig={{ label: 'y', ticks: { format: (v) => (v === 0 ? 'O' : String(v)) } }}
        />,
      );
      expect(tickTexts(container, 'x')).toContain('O');
      expect(tickTexts(container, 'y')).toEqual(['-4', '-2', '2', '4']);
    });

    it('keeps the y 0 when the origin is at the top edge and the x axis falls back to the bottom', () => {
      // Five ArrowDown pans from the /plot default leave yMax at -2.22e-16: the y generator renders its 0 on the
      // top row, the x 0 stands on the bottom row (the fallback for an axis line outside the view): two crossings.
      const { container } = render(
        <AxisLabels
          viewport={{
            xMin: -2 * Math.PI,
            xMax: 2 * Math.PI,
            yMin: -3,
            yMax: -2.220446049250313e-16,
          }}
          width={400}
          height={340}
        />,
      );
      expect(zeroTicks(container)).toEqual(['x', 'y']);
    });

    it('keeps the y 0 when the origin is at the right edge and the y axis falls back to the left', () => {
      // The x 0 stands on the right edge (xMax is 1e-15 below 0), the y 0 on the left column (the fallback).
      const { container } = render(
        <AxisLabels
          viewport={{ xMin: -4 * Math.PI, xMax: -1e-15, yMin: -5, yMax: 5 }}
          width={400}
          height={340}
        />,
      );
      expect(zeroTicks(container)).toEqual(['x', 'y']);
    });
  });
});
