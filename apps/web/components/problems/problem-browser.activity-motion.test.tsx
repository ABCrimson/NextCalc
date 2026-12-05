import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  domAnimation,
  LazyMotion,
  MotionConfig,
  MotionGlobalConfig,
  processFrame,
} from 'motion/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Problem } from '@/types/problems';
import { ProblemBrowser } from './problem-browser';

vi.mock('@/components/ui/progress-ring', () => ({
  ProgressRing: ({ value }: { value: number }) => <span>{value}%</span>,
}));

// test/setup.ts replaces motion/react with a stub whose AnimatePresence passes its children through; this file
// runs the real library, so AnimatePresence keeps an exiting child until its exit animation completes.
vi.unmock('motion/react');

// On a manual clock Motion runs every animation in JS and advances it only when a test drives a frame with
// processFrame (motion-dom 15.0.1 frameloop/process-frame.mjs:6-39), so no exit can finish on its own here.
beforeEach(() => {
  MotionGlobalConfig.useManualTiming = true;
});

afterEach(() => {
  MotionGlobalConfig.useManualTiming = false;
  vi.useRealTimers();
});

// Thirteen problems fill two pages of twelve.
const problems: Problem[] = Array.from({ length: 13 }, (_, i) => ({
  id: `p${i + 1}`,
  title: `Problem number ${i + 1}`,
  description: 'Solve it',
  difficulty: 'beginner',
  topics: ['algebra'],
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-02'),
}));

const browser = (mode: 'visible' | 'hidden') => (
  <LazyMotion features={domAnimation}>
    <MotionConfig reducedMotion="never">
      <Activity mode={mode}>
        <ProblemBrowser problems={problems} onProblemSelect={vi.fn()} />
      </Activity>
    </MotionConfig>
  </LazyMotion>
);

describe('ProblemBrowser list under Activity with real motion', () => {
  it('drops the page left by a search the hide applies during the hidden render, so it does not fade out on show', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { rerender } = render(browser('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Page 2' }));
    // mode="wait": the first page's exit (0.2 s) runs to its end before the second page mounts.
    for (const at of [1_000, 2_000, 3_000]) {
      await act(async () => {
        processFrame(at);
      });
    }
    // The second page holds the one problem the first page has no room for.
    const secondPage = screen.getByText(/^Problem number \d+$/).textContent ?? '';
    expect(secondPage).not.toBe('');

    // Typed 100 ms before the hide: the 300 ms debounce is still pending, so the hide's passive cleanup
    // applies the query and returns the list to page 1, which changes the AnimatePresence child's key.
    fireEvent.change(screen.getByLabelText('Search problems'), { target: { value: 'Problem' } });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    act(() => {
      rerender(browser('hidden'));
    });
    expect(screen.queryByText(secondPage)).toBeNull();
    act(() => {
      rerender(browser('visible'));
    });

    expect(screen.queryByText(secondPage)).toBeNull();
    expect(screen.getAllByText(/^Problem number \d+$/)).toHaveLength(12);
  });

  it('keeps the shown list on a plain hide and show, so the grid and its cards do not play their entrance again', async () => {
    const { rerender } = render(browser('visible'));
    // Past every entrance: the grid's fade and the last card's delayed slide (0.55 s delay) have finished.
    for (const at of [1_000, 2_000, 3_000, 4_000]) {
      await act(async () => {
        processFrame(at);
      });
    }

    act(() => {
      rerender(browser('hidden'));
    });
    act(() => {
      rerender(browser('visible'));
    });

    // Each card's m.div wraps its article; a remounted card would start again from its initial opacity.
    const articles = screen.getAllByRole('article');
    expect(articles).toHaveLength(12);
    for (const article of articles) {
      expect((article.parentElement as HTMLElement).style.opacity).toBe('1');
    }
  });
});
