import { render } from '@testing-library/react';
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ProgressRing } from './progress-ring';

// vitest.setup.ts replaces motion/react with a stub; these tests exercise the real library.
vi.unmock('motion/react');

function withMotion(reducedMotion: 'always' | 'never', children: ReactNode) {
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion={reducedMotion}>{children}</MotionConfig>
    </LazyMotion>
  );
}

function progressCircle(container: HTMLElement): SVGCircleElement {
  const circles = container.querySelectorAll('circle');
  const circle = circles[circles.length - 1];
  if (!circle) throw new Error('no progress circle');
  return circle;
}

const dashoffset = (circle: SVGCircleElement) =>
  Number.parseFloat(
    circle.style.strokeDashoffset || circle.getAttribute('stroke-dashoffset') || '',
  );

describe('ProgressRing', () => {
  // size 100, stroke 8: r = 46, circumference = 2πr; 75% leaves a quarter of it as the offset.
  const circumference = 2 * Math.PI * 46;

  it('renders the final arc on the first frame when reduced motion is on', () => {
    const { container } = render(withMotion('always', <ProgressRing value={75} />));
    expect(dashoffset(progressCircle(container))).toBeCloseTo(circumference * 0.25, 3);
  });

  it('starts the arc empty and animates it when reduced motion is off', () => {
    const { container } = render(withMotion('never', <ProgressRing value={75} />));
    expect(dashoffset(progressCircle(container))).toBeCloseTo(circumference, 3);
  });

  it('exposes the clamped value to assistive technology', () => {
    const { getByRole } = render(withMotion('never', <ProgressRing value={140} />));
    expect(getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  });
});
