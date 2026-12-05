import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip';

/** A tooltip inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger>Upvote</TooltipTrigger>
          <TooltipContent>Sign in to vote</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </Activity>
  );
}

async function hideAndShow(rerender: (ui: ReactNode) => void): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

describe('Tooltip under Activity (preserving-ui-state.md, "Expandable UI")', () => {
  it('closes a tooltip that keyboard focus opened when the page is hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    // Keyboard focus opens a tooltip at once; a navigation shortcut then hides the page with it open.
    await user.tab();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Sign in to vote');

    await hideAndShow(rerender);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
