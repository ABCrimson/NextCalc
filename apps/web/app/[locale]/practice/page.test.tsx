import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { startPracticeSession, completePracticeSession, practiceModeProps } = vi.hoisted(() => ({
  startPracticeSession: vi.fn(async () => ({ success: true, data: { sessionId: 's1' } })),
  completePracticeSession: vi.fn(async () => ({ success: true })),
  practiceModeProps: { current: null as Record<string, unknown> | null },
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
}));
vi.mock('motion/react', () => {
  const passthrough = ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  );
  return { m: { div: passthrough }, useReducedMotion: () => true };
});
vi.mock('@/app/actions/practice', () => ({ startPracticeSession, completePracticeSession }));
vi.mock('@/components/math/drill-mode', () => ({ DrillMode: () => null }));
vi.mock('@/components/math/practice-mode', () => ({
  PracticeMode: (props: Record<string, unknown> & { onComplete: (m: unknown) => void }) => {
    practiceModeProps.current = props;
    return (
      <button
        type="button"
        onClick={() =>
          props.onComplete({
            accuracy: 100,
            bestStreak: 1,
            timePerProblem: [1],
            correctAnswers: 1,
          })
        }
      >
        finish
      </button>
    );
  },
}));

import PracticePage from './page';

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  practiceModeProps.current = null;
  startPracticeSession.mockClear();
  completePracticeSession.mockClear();
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

const outsideTransitionWarnings = () =>
  errorSpy.mock.calls.filter((c: unknown[]) => String(c[0]).includes('outside of a transition'));

describe('PracticePage session actions', () => {
  it('offers no adaptive toggle', () => {
    render(<PracticePage />);
    expect(screen.queryByLabelText(/adaptiveDifficulty/)).toBeNull();
    expect(document.getElementById('adaptive')).toBeNull();
  });

  it('starts and completes a session inside transitions, without the adaptive flag', async () => {
    const user = userEvent.setup();
    render(<PracticePage />);

    await user.click(screen.getByRole('button', { name: /startPracticeSession/ }));
    await act(async () => {});

    expect(startPracticeSession).toHaveBeenCalledTimes(1);
    const fd = (startPracticeSession.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect(fd.has('adaptive')).toBe(false);
    expect(outsideTransitionWarnings()).toEqual([]);
    expect(practiceModeProps.current).not.toBeNull();
    expect(practiceModeProps.current?.['config']).not.toHaveProperty('adaptiveDifficulty');

    await user.click(screen.getByRole('button', { name: 'finish' }));
    await act(async () => {});
    expect(completePracticeSession).toHaveBeenCalledTimes(1);
    expect(outsideTransitionWarnings()).toEqual([]);
  });
});
