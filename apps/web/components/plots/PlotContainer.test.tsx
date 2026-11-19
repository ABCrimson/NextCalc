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

describe('PlotContainer is a ruled section (ruling 105 a, spec 5.6)', () => {
  it('frames the plot with a top rule, no tint and no clipping box', () => {
    const { container } = render(
      <PlotContainer title="Cartesian" description="Drag to pan">
        <canvas data-testid="plot" />
      </PlotContainer>,
    );
    expect(container.innerHTML).not.toMatch(/bg-linear-|from-[a-z]+-\d|via-[a-z]+-\d|to-[a-z]+-\d/);
    expect(screen.getByRole('heading', { name: 'Cartesian' }).closest('.border-t')).not.toBeNull();
    // No ancestor of the plot clips it (the edge tick labels overhang the canvas box by design).
    for (
      let el = screen.getByTestId('plot').parentElement;
      el && el !== container;
      el = el.parentElement
    ) {
      expect(el).not.toHaveClass('overflow-hidden');
      expect(el).not.toHaveClass('rounded-xl');
    }
  });

  it('draws the loading and error states without a tint or a clipping box', () => {
    const { container, rerender } = render(
      <PlotContainer isLoading>
        <div />
      </PlotContainer>,
    );
    expect(container.innerHTML).not.toMatch(/bg-linear-|overflow-hidden/);
    rerender(
      <PlotContainer error="failed">
        <div />
      </PlotContainer>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/bg-linear-|overflow-hidden/);
  });
});
