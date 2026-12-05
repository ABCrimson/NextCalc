import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu';

type RootProps = { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void };

/** A menu inside the Activity boundary a client navigation toggles. */
function Route({ mode, ...root }: RootProps & { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <DropdownMenu {...root}>
        <DropdownMenuTrigger>Options</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Edit</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Activity>
  );
}

async function hideAndShow(rerender: (ui: ReactNode) => void, root: RootProps = {}): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" {...root} />);
  });
  await act(async () => {
    rerender(<Route mode="visible" {...root} />);
  });
}

describe('DropdownMenu under Activity (preserving-ui-state.md, "Expandable UI")', () => {
  it('closes an uncontrolled menu the visitor opened when the page is hidden', async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<Route mode="visible" onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole('button', { name: 'Options' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    await hideAndShow(rerender, { onOpenChange });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('opens from defaultOpen and closes it on hide', async () => {
    const { rerender } = render(<Route mode="visible" defaultOpen />);
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    await hideAndShow(rerender, { defaultOpen: true });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('leaves a controlled menu to its parent: still open after the hide, onOpenChange not called', async () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(<Route mode="visible" open onOpenChange={onOpenChange} />);
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    await hideAndShow(rerender, { open: true, onOpenChange });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
