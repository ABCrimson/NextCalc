/**
 * SymbolicPanel against the real math engine: the "Show Steps" solution is
 * computed for the variable the user chose, so it agrees with the quick result.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SymbolicPanel } from './symbolic-panel';

const solveWithStepsSpy = vi.hoisted(() => ({
  calls: [] as Array<{ args: unknown[]; result: unknown }>,
}));

vi.mock('@nextcalc/math-engine/symbolic', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/math-engine/symbolic')>();
  return {
    ...actual,
    solveWithSteps: (...args: Parameters<typeof actual.solveWithSteps>) => {
      const result = actual.solveWithSteps(...args);
      solveWithStepsSpy.calls.push({ args, result });
      return result;
    },
  };
});

describe('SymbolicPanel — step solution variable', () => {
  it('computes the derivative steps with respect to the chosen variable', async () => {
    solveWithStepsSpy.calls.length = 0;
    render(<SymbolicPanel />);

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'x*y' } });
    fireEvent.change(screen.getAllByLabelText('With respect to')[0] as HTMLElement, {
      target: { value: 'y' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Calculate derivative of x*y with respect to y' }),
    );

    await waitFor(() => expect(solveWithStepsSpy.calls).toHaveLength(1));
    const call = solveWithStepsSpy.calls[0];
    if (!call) throw new Error('solveWithSteps was not called');
    expect(call.args[2]).toEqual({ variable: 'y' });

    const { astToString } = await import('@nextcalc/math-engine/symbolic');
    const answer = (call.result as { answer: Parameters<typeof astToString>[0] }).answer;
    // d/dy (x*y) = x — the same as the quick result, not d/dx = y
    expect(astToString(answer)).toBe('x');
  });

  it('computes integration steps, not simplification steps, for the chosen variable', async () => {
    solveWithStepsSpy.calls.length = 0;
    const user = userEvent.setup();
    render(<SymbolicPanel />);
    await user.click(screen.getByRole('tab', { name: /^Integrate/ }));

    fireEvent.change(screen.getByLabelText(/^Integrand f/), { target: { value: 'cos(t)' } });
    fireEvent.change(screen.getByLabelText('With respect to'), { target: { value: 't' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Calculate integral of cos(t) with respect to t' }),
    );

    await waitFor(() => expect(solveWithStepsSpy.calls).toHaveLength(1));
    const call = solveWithStepsSpy.calls[0];
    if (!call) throw new Error('solveWithSteps was not called');
    expect(call.args[2]).toEqual({ variable: 't' });
    const result = call.result as {
      problemType: string;
      steps: ReadonlyArray<{ category: string }>;
      answer: Parameters<typeof import('@nextcalc/math-engine/symbolic').astToString>[0];
    };
    expect(result.problemType).toBe('Integral');
    expect(result.steps.some((step) => step.category === 'Integration')).toBe(true);
    const { astToString } = await import('@nextcalc/math-engine/symbolic');
    // ∫cos(t) dt = sin(t)
    expect(astToString(result.answer)).toBe('sin(t)');
  });
});

describe('SymbolicPanel — final answer LaTeX keeps grouping', () => {
  it('parenthesises the subtracted sum in d/dx (x - (x^2 + x)) = 1 - (2x + 1)', async () => {
    const user = userEvent.setup();
    render(<SymbolicPanel />);

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'x - (x^2 + x)' } });
    await user.click(
      screen.getByRole('button', {
        name: 'Calculate derivative of x - (x^2 + x) with respect to x',
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Show Steps' }));

    const finalAnswer = await screen.findByRole('math', { name: /^Final answer: / });
    expect(finalAnswer.getAttribute('aria-label')).toBe(
      String.raw`Final answer: \frac{d}{dx}\left[x - \left(x^{2} + x\right)\right] = 1 - \left(2x + 1\right)`,
    );
  });

  it('renders the integral statement from the parsed integrand, not the raw input', async () => {
    const user = userEvent.setup();
    render(<SymbolicPanel />);
    await user.click(screen.getByRole('tab', { name: /^Integrate/ }));

    fireEvent.change(screen.getByLabelText(/^Integrand f/), { target: { value: 'x - (x^2 + x)' } });
    await user.click(
      screen.getByRole('button', { name: 'Calculate integral of x - (x^2 + x) with respect to x' }),
    );
    await user.click(await screen.findByRole('button', { name: 'Show Steps' }));

    const finalAnswer = await screen.findByRole('math', { name: /^Final answer: / });
    expect(finalAnswer.getAttribute('aria-label')).toBe(
      String.raw`Final answer: \int x - \left(x^{2} + x\right) \, dx = \frac{x^{2}}{2} - \left(\frac{x^{3}}{3} + \frac{x^{2}}{2}\right) + C`,
    );
  });
});

describe('SymbolicPanel — results belong to their tab', () => {
  it('does not show a derivative under the Integrate tab', async () => {
    const user = userEvent.setup();
    render(<SymbolicPanel />);

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'x^2' } });
    await user.click(
      screen.getByRole('button', { name: 'Calculate derivative of x^2 with respect to x' }),
    );
    expect(await screen.findByRole('region', { name: 'Calculation result' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /^Integrate/ }));
    expect(screen.queryByRole('region', { name: 'Integration result' })).not.toBeInTheDocument();
    expect(screen.queryByText(/∫ \[x\^2\] dx =/)).not.toBeInTheDocument();

    // Back on the Differentiate tab the derivative is still there
    await user.click(screen.getByRole('tab', { name: /^Differentiate/ }));
    expect(screen.getByRole('region', { name: 'Calculation result' })).toBeInTheDocument();
  });

  it('does not show an integration error under the Differentiate tab', async () => {
    const user = userEvent.setup();
    render(<SymbolicPanel />);
    await user.click(screen.getByRole('tab', { name: /^Integrate/ }));

    fireEvent.change(screen.getByLabelText(/^Integrand f/), { target: { value: 'x^x' } });
    await user.click(
      screen.getByRole('button', { name: 'Calculate integral of x^x with respect to x' }),
    );
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /^Differentiate/ }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('SymbolicPanel — variable input', () => {
  it('differentiates with respect to x when the variable field is empty', async () => {
    const user = userEvent.setup();
    render(<SymbolicPanel />);

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'x^2' } });
    fireEvent.change(screen.getAllByLabelText('With respect to')[0] as HTMLElement, {
      target: { value: '' },
    });
    await user.click(
      screen.getByRole('button', { name: 'Calculate derivative of x^2 with respect to x' }),
    );

    const region = await screen.findByRole('region', { name: 'Calculation result' });
    // The unsimplified d/dx x^2; with an empty variable the derivative was 0
    expect(region.textContent).toContain('d/dx [x^2] = ((2 * (x)^(1)) * 1)');
  });

  it('shows the critical-point analysis for a variable other than x', async () => {
    const user = userEvent.setup();
    render(<SymbolicPanel />);

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 't^2' } });
    fireEvent.change(screen.getAllByLabelText('With respect to')[0] as HTMLElement, {
      target: { value: 't' },
    });
    await user.click(
      screen.getByRole('button', { name: 'Calculate derivative of t^2 with respect to t' }),
    );

    await screen.findByRole('region', { name: 'Calculation result' });
    expect(screen.getByText(/Analysis computed over t ∈/)).toBeInTheDocument();
  });
});
