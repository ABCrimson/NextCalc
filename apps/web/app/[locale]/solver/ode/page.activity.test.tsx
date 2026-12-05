import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { describe, expect, it } from 'vitest';
import ODESolverPage from './page';

describe('ODESolverPage under Activity', () => {
  it('solves the initial condition once, not again on every show', async () => {
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <ODESolverPage />
      </Activity>
    );
    const { rerender } = render(page('visible'));
    // The mount solve leaves one trajectory, so the CSV export exists.
    expect(screen.getByRole('button', { name: /^CSV$/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'clear' }));
    expect(screen.queryByRole('button', { name: /^CSV$/ })).toBeNull();

    act(() => {
      rerender(page('hidden'));
    });
    act(() => {
      rerender(page('visible'));
    });

    // Showing the page again must not append a trajectory the user never asked for.
    expect(screen.queryByRole('button', { name: /^CSV$/ })).toBeNull();
  });
});
