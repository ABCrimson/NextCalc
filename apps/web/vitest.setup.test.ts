import { render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

/**
 * Guards the global browser mocks in `vitest.setup.ts` against the config's
 * `mockReset: true`, which resets every spy to its creation-time
 * implementation before each test. Each assertion runs in two tests so the
 * second one observes the state after a reset.
 */
describe('vitest.setup global mocks survive mockReset', () => {
  for (const run of ['first', 'second']) {
    it(`window.matchMedia returns a MediaQueryList (${run} test)`, () => {
      const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
      expect(mql).toBeDefined();
      expect(mql.matches).toBe(false);
      expect(mql.media).toBe('(prefers-reduced-motion: reduce)');
      expect(typeof mql.addEventListener).toBe('function');
    });
  }
});

describe('vitest.setup motion/react mock', () => {
  it('renders m.circle and m.path inside an svg with stable component identity', async () => {
    const { m } = await import('motion/react');
    expect(m.circle).toBe(m.circle);
    const { container } = render(
      createElement(
        'svg',
        null,
        createElement(m.circle, { cx: '5', cy: '5', r: '2', initial: { r: 0 }, animate: { r: 2 } }),
        createElement(m.path, { d: 'M0 0L1 1' }),
      ),
    );
    expect(container.querySelector('circle')?.getAttribute('r')).toBe('2');
    expect(container.querySelector('path')?.getAttribute('d')).toBe('M0 0L1 1');
  });

  it('renders m.header', async () => {
    const { m } = await import('motion/react');
    render(createElement(m.header, null, 'Top'));
    expect(screen.getByRole('banner').textContent).toBe('Top');
  });

  it('MotionConfig and LazyMotion pass children through', async () => {
    const { MotionConfig, LazyMotion, domAnimation } = await import('motion/react');
    render(
      createElement(
        MotionConfig,
        { reducedMotion: 'user' },
        createElement(LazyMotion, { features: domAnimation }, createElement('p', null, 'wrapped')),
      ),
    );
    expect(screen.getByText('wrapped')).toBeDefined();
  });

  it('renders ProgressRing, which reads useReducedMotionConfig', async () => {
    const { ProgressRing } = await import('@/components/ui/progress-ring');
    const { container } = render(createElement(ProgressRing, { value: 50 }));
    expect(container.querySelectorAll('circle').length).toBeGreaterThan(0);
  });

  it('motion.div filters initial/animate props from the DOM', async () => {
    const { motion } = await import('motion/react');
    const { container } = render(
      createElement(motion.div, {
        id: 'x',
        initial: { opacity: 0 },
        animate: { opacity: 1 },
      }),
    );
    const el = container.firstElementChild;
    expect(el?.getAttribute('initial')).toBeNull();
    expect(el?.getAttribute('animate')).toBeNull();
    expect(el?.id).toBe('x');
  });
});
