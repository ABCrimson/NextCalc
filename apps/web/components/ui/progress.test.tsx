import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Progress } from './progress';

function indicator(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-slot="progress-indicator"]');
}

describe('Progress', () => {
  it('exposes the current value to assistive technology', () => {
    const { container } = render(<Progress value={60} aria-label="Upload" />);
    const bar = screen.getByRole('progressbar', { name: 'Upload' });
    expect(bar).toHaveAttribute('aria-valuenow', '60');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
    expect(bar).toHaveAttribute('data-state', 'loading');
    expect(indicator(container)?.style.translate).toBe('-40% 0');
  });

  it('scales the fill against a custom max', () => {
    const { container } = render(<Progress value={3} max={4} aria-label="Steps" />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '3');
    expect(bar).toHaveAttribute('aria-valuemax', '4');
    expect(bar).toHaveAttribute('aria-valuetext', '75%');
    expect(indicator(container)?.style.translate).toBe('-25% 0');
  });

  it('clamps out-of-range values into [0, max]', () => {
    const { container, rerender } = render(<Progress value={140} aria-label="Over" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('progressbar')).toHaveAttribute('data-state', 'complete');
    expect(indicator(container)?.style.translate).toBe('0% 0');
    rerender(<Progress value={-5} aria-label="Under" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    expect(indicator(container)?.style.translate).toBe('-100% 0');
  });

  it('reports indeterminate when no value is given', () => {
    render(<Progress aria-label="Loading" />);
    const bar = screen.getByRole('progressbar');
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(bar).toHaveAttribute('data-state', 'indeterminate');
  });
});
