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
      <AxisLabels viewport={{ xMin: 0, xMax: 10, yMin: 0, yMax: 10 }} width={400} height={340} />,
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
    // Step 2 on 340 px: y 10 at the top (0 px), y 0 at the bottom (340 px).
    expect(transformOf('y', '10')).toBe('translateY(0)');
    expect(transformOf('y', '4')).toBe('translateY(-50%)');
    expect(transformOf('y', '0')).toBe('translateY(-100%)');
    expect(container.innerHTML).not.toMatch(/cyan-/);
  });
});
