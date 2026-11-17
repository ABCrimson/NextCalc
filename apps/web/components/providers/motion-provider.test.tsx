import { render, screen } from '@testing-library/react';
import { MotionConfigContext, motion } from 'motion/react';
import { useContext } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MotionProvider } from './motion-provider';

// vitest.setup.ts replaces motion/react with a stub; these tests exercise the real library.
vi.unmock('motion/react');

function ReducedMotionProbe() {
  const { reducedMotion } = useContext(MotionConfigContext);
  return <span data-testid="reduced-motion">{reducedMotion}</span>;
}

describe('MotionProvider', () => {
  it('makes every motion component follow the OS prefers-reduced-motion setting', () => {
    render(
      <MotionProvider>
        <ReducedMotionProbe />
      </MotionProvider>,
    );
    expect(screen.getByTestId('reduced-motion').textContent).toBe('user');
  });

  it('rejects the full motion component so only the lightweight m component ships', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() =>
        render(
          <MotionProvider>
            <motion.div />
          </MotionProvider>,
        ),
      ).toThrow(/LazyMotion/);
    } finally {
      consoleError.mockRestore();
    }
  });
});
