import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';
import { CheckWorkPanel } from './check-work-panel';

// Warm the equivalence module the component dynamic-imports on first check
beforeAll(async () => {
  await import('@nextcalc/math-engine/equivalence');
});

describe('CheckWorkPanel live region', () => {
  it('announces the verdict through a status region mounted before it', async () => {
    const user = userEvent.setup();
    render(<CheckWorkPanel canonical="x^2 - 5*x + 6" />);

    // Screen readers only announce changes to a live region already in the tree
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();

    await user.type(screen.getByPlaceholderText('inputPlaceholder'), '(x - 2)*(x - 3)');
    await user.click(screen.getByRole('button', { name: 'check' }));

    const verdict = await screen.findByText('equivalent');
    expect(region).toContainElement(verdict);
    expect(screen.getByRole('status')).toBe(region);
  });
});
