/**
 * FunctionInput tests: rows added in quick succession get distinct ids, the
 * inline validation error is linked to its input (aria-describedby +
 * aria-invalid), the component is fully controlled by its `functions` prop,
 * and every edit reaches the parent. Rendering goes through a stateful parent
 * so typing builds up the way it does on a page. next-intl's useTranslations
 * is mocked globally (vitest.setup.ts) to return message keys.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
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

/** Stateful parent: owns `functions` and feeds every onChange back in. */
function Harness({
  initial,
  spy = vi.fn(),
  plotType,
}: {
  initial: FunctionDefinition[];
  spy?: (functions: FunctionDefinition[]) => void;
  plotType?: '2d-cartesian' | '2d-polar' | '2d-parametric';
}) {
  const [functions, setFunctions] = useState(initial);
  return (
    <>
      <FunctionInput
        functions={functions}
        onChange={(next) => {
          spy(next);
          setFunctions(next);
        }}
        {...(plotType !== undefined ? { plotType } : {})}
      />
      <button type="button" onClick={() => setFunctions([])}>
        reset
      </button>
    </>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('FunctionInput', () => {
  it('gives rows added within the same millisecond distinct ids', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[]} spy={onChange} />);

    const add = screen.getByRole('button', { name: 'functionPanel.addButton' });
    await user.click(add);
    await user.click(add);

    const last = onChange.mock.calls.at(-1)?.[0] as FunctionDefinition[];
    expect(last).toHaveLength(2);
    expect(new Set(last.map((fn) => fn.id)).size).toBe(2);
  });

  it('links the validation error to the expression input', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[makeFn()]} />);

    const input = screen.getByLabelText('functionPanel.expressionField');
    await user.type(input, 'sin(');

    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const message = document.getElementById(describedBy ?? '');
    expect(message).toHaveTextContent(/functionPanel\.error/);
  });

  it('marks a valid expression as not invalid', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[makeFn()]} />);

    const input = screen.getByLabelText('functionPanel.expressionField');
    await user.type(input, 'x^2');

    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByText('functionPanel.valid')).toBeInTheDocument();
  });

  it('localizes the wrong-variable error through the message catalogue', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[makeFn()]} />);

    await user.type(screen.getByLabelText('functionPanel.expressionField'), 'y+1');

    expect(screen.getByText('functionPanel.errorExpectedX')).toBeInTheDocument();
  });

  it('uses the polar placeholder for polar plots', () => {
    render(<Harness initial={[makeFn()]} plotType="2d-polar" />);

    expect(screen.getByPlaceholderText('functionPanel.placeholderPolar')).toBeInTheDocument();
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
    expect(screen.getByLabelText('functionPanel.expressionField')).toHaveValue('cos(x)');
  });

  it('reports the edited row on every keystroke', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[makeFn()]} spy={onChange} />);

    await user.type(screen.getByLabelText('functionPanel.expressionField'), 'x^2');

    const expressions = onChange.mock.calls.map(
      (call) => (call[0] as FunctionDefinition[])[0]?.expression,
    );
    expect(expressions).toEqual(['x', 'x^', 'x^2']);
  });

  it('clears the input when the parent resets functions to []', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[makeFn()]} />);

    await user.type(screen.getByLabelText('functionPanel.expressionField'), 'x^2');
    await user.click(screen.getByRole('button', { name: 'reset' }));

    expect(screen.queryByLabelText('functionPanel.expressionField')).not.toBeInTheDocument();
    expect(screen.getByText('functionPanel.emptyTitle')).toBeInTheDocument();
  });

  it('is controlled: a parent that ignores onChange keeps the prop value', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FunctionInput functions={[makeFn({ expression: 'x' })]} onChange={onChange} />);

    const input = screen.getByLabelText('functionPanel.expressionField');
    await user.type(input, '+1');

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(input).toHaveValue('x');
  });
});
