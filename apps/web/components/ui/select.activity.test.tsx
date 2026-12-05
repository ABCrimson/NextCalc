import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

/** A select inside the Activity boundary a client navigation toggles; its value is controlled, its list is not. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <Select value="deg">
        <SelectTrigger aria-label="Angle unit">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="deg">Degrees</SelectItem>
          <SelectItem value="rad">Radians</SelectItem>
        </SelectContent>
      </Select>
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

describe('Select under Activity (preserving-ui-state.md, "Expandable UI")', () => {
  it('closes a list the visitor opened when the page is hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" />);

    screen.getByRole('combobox', { name: 'Angle unit' }).focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();

    await hideAndShow(rerender);
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
