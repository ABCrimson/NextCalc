/**
 * PolarAxisLabels tests: angular ticks are reduced fractions of pi, the adaptive
 * step picks the largest fitting division, and the overlay exposes one summary label.
 */

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatPiFraction, PolarAxisLabels } from './PolarAxisLabels';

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
      <PolarAxisLabels rRange={{ min: 0, max: 4 }} width={500} height={500} angularSteps={12} />,
    );
    const root = container.firstElementChild as HTMLElement;
    // The echo mock renders `key:{values}`.
    expect(root.getAttribute('aria-label')).toBe('axisSummary.polar:{"rMin":"0.0","rMax":"4.0"}');
    expect(root.querySelectorAll('[aria-label]').length).toBe(0);
    const angles = Array.from(root.querySelectorAll('[data-angular-tick]')).map(
      (el) => el.textContent,
    );
    expect(angles).toContain('2π/3');
    expect(angles.some((a) => /\d\.\d/.test(a ?? ''))).toBe(false);
  });

  it('adapts the angular step to the largest division that fits', () => {
    // maxRadius = 250 - 40 = 210; circumference ~1319 px; 1319 / 50 -> 26 labels -> 24 divisions
    const { container } = render(
      <PolarAxisLabels rRange={{ min: 0, max: 4 }} width={500} height={500} />,
    );
    expect(container.querySelectorAll('[data-angular-tick]').length).toBe(24);
  });
});
