import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/ui/math-renderer', () => ({ MathRenderer: () => null }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/lib/graphql/generated', () => ({
  useFragment: (_doc: unknown, value: unknown) => value,
}));
vi.mock('motion/react', () => ({
  m: new Proxy(
    {},
    {
      get:
        () =>
        ({ children, className }: { children?: ReactNode; className?: string }) => (
          <div className={className}>{children}</div>
        ),
    },
  ),
}));

import { SharedCalculationView } from './shared-calculation-view';

const shared = {
  id: '1',
  shortCode: 'abc',
  latex: 'x',
  expression: '1+1',
  title: null,
  description: null,
  result: '2',
  createdAt: '2026-01-01T00:00:00Z',
  expiresAt: null,
  user: { id: 'u', name: null, image: null },
} as unknown as Parameters<typeof SharedCalculationView>[0]['shared'];

/** The share view as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <SharedCalculationView shared={shared} />
    </Activity>
  );
}

describe('SharedCalculationView under Activity (S14)', () => {
  it('drops the copied status when hidden and shown again', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);
    await user.click(screen.getByRole('button', { name: /copyLink/ }));
    await waitFor(() => expect(screen.getByText('copied')).toBeInTheDocument());

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });
    expect(screen.queryByText('copied')).toBeNull();
    expect(screen.getByRole('button', { name: /copyLink/ })).toBeInTheDocument();
  });
});
