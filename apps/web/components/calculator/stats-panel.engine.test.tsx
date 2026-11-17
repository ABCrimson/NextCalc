/**
 * StatsPanel against the real statistics engine and the shipped English
 * catalogue (nothing mocked): the shown numbers must equal closed-form values.
 */

import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { StatsPanel } from './stats-panel';

vi.unmock('next-intl');

/** Text of the statistic card whose label is `label`, e.g. the number under "Mean". */
function cardOf(label: string | RegExp): HTMLElement {
  const labelEl = screen.getByText(label);
  const card = labelEl.closest('div[class*="rounded"]') ?? labelEl.parentElement;
  if (card === null) throw new Error(`no card for ${String(label)}`);
  return card as HTMLElement;
}

describe('StatsPanel with the real engine', () => {
  it('shows the textbook statistics of 2 4 4 4 5 5 7 9', async () => {
    const user = userEvent.setup();
    renderWithIntl(<StatsPanel />);

    await user.type(
      await screen.findByPlaceholderText(/comma or space-separated/i),
      '2, 4, 4, 4, 5, 5, 7, 9{Enter}',
    );

    expect(await screen.findByText('8 values')).toBeInTheDocument();
    // mean = 40/8 = 5, median = (4 + 5)/2 = 4.5, mode = 4, range = 9 - 2 = 7
    expect(within(cardOf('Mean')).getByText(/^5(\.0+)?$/)).toBeInTheDocument();
    expect(within(cardOf('Median')).getByText(/^4\.5/)).toBeInTheDocument();
    expect(within(cardOf('Minimum')).getByText(/^2(\.0+)?$/)).toBeInTheDocument();
    expect(within(cardOf('Maximum')).getByText(/^9(\.0+)?$/)).toBeInTheDocument();
    expect(within(cardOf('Range')).getByText(/^7(\.0+)?$/)).toBeInTheDocument();
  });
});
