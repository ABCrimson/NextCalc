/**
 * PlotContainer text: loading and error chrome come from message keys; an
 * error thrown by a child shows the localized generic message, not the raw
 * engine text.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PlotContainer } from './PlotContainer';

function Boom(): never {
  throw new Error('raw engine failure');
}

describe('PlotContainer localized text', () => {
  it('names the loading skeleton through a message key', () => {
    render(
      <PlotContainer isLoading>
        <div />
      </PlotContainer>,
    );
    expect(screen.getByRole('status', { name: 'loadingAria' })).toBeInTheDocument();
    expect(screen.getByText('rendering')).toBeInTheDocument();
  });

  it('shows the localized generic message for a thrown child error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <PlotContainer>
        <Boom />
      </PlotContainer>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('unexpectedError');
    expect(screen.queryByText('raw engine failure')).toBeNull();
    expect(screen.getByRole('button', { name: 'retry' })).toBeInTheDocument();
    spy.mockRestore();
  });
});
