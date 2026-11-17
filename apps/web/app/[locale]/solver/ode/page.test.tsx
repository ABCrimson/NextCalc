import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import ODESolverPage from './page';

describe('ODESolverPage control names', () => {
  it('names every slider thumb by its visible label', () => {
    render(<ODESolverPage />);
    expect(screen.getByRole('slider', { name: /Interval: \[x₀, 10\]/ })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /Step size h = 0\.1$/ })).toBeInTheDocument();
    // The direction field is shown by default, so its opacity slider is rendered.
    expect(screen.getByRole('slider', { name: /Opacity: \d+%/ })).toBeInTheDocument();
    for (const slider of screen.getAllByRole('slider')) expect(slider).toHaveAccessibleName();
  });

  it('names the numerical-method picker by its label', () => {
    render(<ODESolverPage />);
    expect(screen.getByRole('combobox', { name: 'Numerical Method' })).toBeInTheDocument();
  });

  it('offers the equation type as a named radiogroup, not tabs without panels', async () => {
    render(<ODESolverPage />);
    expect(screen.queryByRole('tab', { name: '1st Order' })).toBeNull();
    expect(screen.getByRole('radiogroup', { name: 'Equation Type' })).toBeInTheDocument();
    const first = screen.getByRole('radio', { name: '1st Order' });
    expect(first).toBeChecked();
    await userEvent.click(first);
    expect(screen.getByRole('radio', { name: '1st Order' })).toBeChecked();
  });

  it('names the direction-field switch by its label', () => {
    render(<ODESolverPage />);
    expect(screen.getByRole('switch', { name: 'Show field' })).toBeInTheDocument();
  });

  it('names the icon-only clear button', () => {
    render(<ODESolverPage />);
    expect(screen.getByRole('button', { name: 'clear' })).toBeInTheDocument();
  });
});
