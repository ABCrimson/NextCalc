/**
 * PolarAxisLabels tests: angular ticks are reduced fractions of pi on the rays
 * the renderers draw, the adaptive step picks the largest fitting divisor of
 * 12, labels sit in the renderers' frame (theta = 0 right, counter-clockwise),
 * there is one ring label per drawn ring, and the overlay exposes one summary label.
 */

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { angleLabelCount, formatPiFraction, PolarAxisLabels } from './PolarAxisLabels';

describe('formatPiFraction', () => {
  it('reduces multiples of pi/6 to symbolic fractions', () => {
    const labels = Array.from({ length: 12 }, (_, i) => formatPiFraction(i, 12));
    expect(labels).toEqual([
      '0',
      'π/6',
      'π/3',
      'π/2',
      '2π/3',
      '5π/6',
      'π',
      '7π/6',
      '4π/3',
      '3π/2',
      '5π/3',
      '11π/6',
    ]);
  });

  it('keeps the quarter labels at 8 divisions', () => {
    expect(Array.from({ length: 8 }, (_, i) => formatPiFraction(i, 8))).toEqual([
      '0',
      'π/4',
      'π/2',
      '3π/4',
      'π',
      '5π/4',
      '3π/2',
      '7π/4',
    ]);
  });
});

describe('PolarAxisLabels', () => {
  it('shows no decimal angle labels for 12 steps and exposes a range summary', () => {
    const { container } = render(
      <PolarAxisLabels rRange={{ min: 0, max: 4 }} width={500} height={500} />,
    );
    const root = container.firstElementChild as HTMLElement;
    // The echo mock renders `key:{values}`.
    expect(root.getAttribute('aria-label')).toBe('axisSummary.polar:{"rMin":"0","rMax":"4"}');
    expect(root.querySelectorAll('[aria-label]').length).toBe(0);
    const angles = Array.from(root.querySelectorAll('[data-angular-tick]')).map(
      (el) => el.textContent,
    );
    expect(angles).toContain('2π/3');
    expect(angles.some((a) => /\d\.\d/.test(a ?? ''))).toBe(false);
  });

  it('adapts the angular step to the largest divisor of 12 that fits', () => {
    // Outer ring radius = 250 px; circumference ~1571 px; 1571 / 50 -> 31 labels -> 12 rays
    const { container } = render(
      <PolarAxisLabels rRange={{ min: 0, max: 4 }} width={500} height={500} />,
    );
    expect(container.querySelectorAll('[data-angular-tick]').length).toBe(12);
  });

  it('thins angle labels to 6 or 4 on small canvases, never to a count off the rays', () => {
    expect(angleLabelCount(250)).toBe(12);
    expect(angleLabelCount(60)).toBe(6); // 377 px -> 7 labels
    expect(angleLabelCount(40)).toBe(4); // 251 px -> 5 labels
    expect(angleLabelCount(10)).toBe(4);
  });

  it('places labels on the grid the renderers draw (5 rings, theta = 0 right, pi/2 up)', () => {
    const { container } = render(
      <PolarAxisLabels rRange={{ min: 0, max: 5 }} width={400} height={300} />,
    );
    const rings = Array.from(container.querySelectorAll<HTMLElement>('[data-radial-tick]'));
    expect(rings.map((el) => el.textContent)).toEqual(['r=1', 'r=2', 'r=3', 'r=4', 'r=5']);
    // Ring i crosses the theta = 0 ray at x = 200 + 30 i (rMax = 5 spans 150 px).
    expect(rings.map((el) => Number.parseFloat(el.style.left))).toEqual([230, 260, 290, 320, 350]);

    const ticks = Array.from(container.querySelectorAll<HTMLElement>('[data-angular-tick]'));
    const at = (label: string) => {
      const el = ticks.find((tick) => tick.textContent === label);
      if (!el) throw new Error(`no angle label ${label}`);
      return { x: Number.parseFloat(el.style.left), y: Number.parseFloat(el.style.top) };
    };
    const up = at('π/2');
    expect(Math.hypot(up.x - 200, up.y - 0)).toBeLessThanOrEqual(30);
    expect(up.y).toBeLessThan(150);
    const right = at('0');
    expect(right.x).toBeGreaterThan(350);
    expect(right.y).toBeCloseTo(150, 6);
    const left = at('π');
    expect(left.x).toBeLessThan(50);
    const down = at('3π/2');
    expect(down.y).toBeGreaterThan(250);
  });

  it('formats ring values with up to 4 significant digits', () => {
    const { container } = render(
      <PolarAxisLabels rRange={{ min: 0, max: 1 / 3 }} width={400} height={400} />,
    );
    const first = container.querySelector('[data-radial-tick]');
    expect(first?.textContent).toBe('r=0.06667');
  });
});
