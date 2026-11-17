/**
 * FunctionInput tests: rows added in quick succession get distinct ids, the
 * inline validation error is linked to its input (aria-describedby +
 * aria-invalid), and a new `functions` prop replaces the rows.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FunctionDefinition, FunctionInput } from './FunctionInput';

function makeFn(overrides: Partial<FunctionDefinition> = {}): FunctionDefinition {
  return {
    id: 'f1',
    expression: '',
    label: 'f1(x)',
    color: '#2563eb',
    isValid: false,
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('FunctionInput', () => {
  it('gives rows added within the same millisecond distinct ids', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FunctionInput functions={[]} onChange={onChange} />);

    const add = screen.getByRole('button', { name: /Add Function/ });
    await user.click(add);
    await user.click(add);

    const last = onChange.mock.calls.at(-1)?.[0] as FunctionDefinition[];
    expect(last).toHaveLength(2);
    expect(new Set(last.map((fn) => fn.id)).size).toBe(2);
  });

  it('links the validation error to the expression input', async () => {
    const user = userEvent.setup();
    render(<FunctionInput functions={[makeFn()]} onChange={vi.fn()} />);

    const input = screen.getByLabelText('Expression');
    await user.type(input, 'sin(');

    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const message = document.getElementById(describedBy ?? '');
    expect(message?.textContent).toMatch(/\S/);
    expect(message).toHaveTextContent(/invalid|error|expected/i);
  });

  it('marks a valid expression as not invalid', async () => {
    const user = userEvent.setup();
    render(<FunctionInput functions={[makeFn()]} onChange={vi.fn()} />);

    const input = screen.getByLabelText('Expression');
    await user.type(input, 'x^2');

    expect(input).toHaveAttribute('aria-invalid', 'false');
  });

  it('shows the rows of a new functions prop', () => {
    const { rerender } = render(
      <FunctionInput functions={[makeFn({ expression: 'x' })]} onChange={vi.fn()} />,
    );
    rerender(
      <FunctionInput
        functions={[makeFn({ id: 'f2', expression: 'cos(x)', isValid: true })]}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Expression')).toHaveValue('cos(x)');
  });
});
