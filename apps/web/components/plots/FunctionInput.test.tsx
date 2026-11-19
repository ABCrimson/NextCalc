/**
 * FunctionInput tests: rows added in quick succession get distinct ids, the
 * inline validation error is linked to its input (aria-describedby +
 * aria-invalid), the component is fully controlled by its `functions` prop,
 * every edit reaches the parent, and each row plots in its series (the swatch shows the series token until a
 * colour is picked, new rows take the first free series, the line style and legend entries follow it). Rendering goes through a stateful parent
 * so typing builds up the way it does on a page. next-intl's useTranslations
 * is mocked globally (test/setup.ts) to return message keys.
 */

import type { PlotThemeSpec } from '@nextcalc/plot-engine';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type FunctionDefinition,
  FunctionInput,
  functionLegendEntries,
  functionLineStyle,
  nextSeries,
} from './FunctionInput';
import { PlotLegend } from './PlotLegend';

/** A resolved plot theme as the probe helper returns it: rgb() strings (E15). */
const { THEME } = vi.hoisted(() => ({
  THEME: {
    scheme: 'light',
    paper: 'rgb(250, 249, 246)',
    grid: 'rgba(38, 41, 51, 0.07)',
    gridMajor: 'rgba(38, 41, 51, 0.12)',
    axisInk: 'rgb(101, 106, 117)',
    labelInk: 'rgb(101, 106, 117)',
    series: [
      'rgb(37, 99, 235)',
      'rgb(180, 83, 9)',
      'rgb(126, 34, 206)',
      'rgb(14, 116, 144)',
      'rgb(77, 124, 15)',
      'rgb(91, 33, 182)',
      'rgb(190, 18, 60)',
      'rgb(3, 105, 161)',
    ],
    fonts: { sans: 'sans-serif', mono: 'monospace' },
  } satisfies PlotThemeSpec,
}));

vi.mock('@/lib/plot/plot-theme', () => ({ usePlotTheme: () => THEME }));

function makeFn(overrides: Partial<FunctionDefinition> = {}): FunctionDefinition {
  return {
    id: 'f1',
    expression: '',
    label: 'f1(x)',
    series: 1,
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

  it('shows the series token colour on the swatch when no colour was picked', () => {
    render(<FunctionInput functions={[makeFn({ series: 1 })]} onChange={vi.fn()} />);
    expect(screen.getByLabelText(/^functionPanel\.colorLabel/)).toHaveValue('#2563eb');
  });

  it('lets a picked colour win over the series token', () => {
    const onChange = vi.fn();
    render(<Harness initial={[makeFn({ series: 3, color: '#ff8800' })]} spy={onChange} />);
    const swatch = screen.getByLabelText(/^functionPanel\.colorLabel/);
    expect(swatch).toHaveValue('#ff8800');

    fireEvent.change(swatch, { target: { value: '#00aa55' } });
    const row = ((onChange.mock.calls.at(-1)?.[0] ?? []) as FunctionDefinition[])[0];
    expect(row).toMatchObject({ series: 3, color: '#00aa55' });
  });

  it('adds a row on the first free series with no colour', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Harness
        initial={[makeFn({ id: 'a', series: 1 }), makeFn({ id: 'b', series: 3 })]}
        spy={onChange}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'functionPanel.addButton' }));

    const added = ((onChange.mock.calls.at(-1)?.[0] ?? []) as FunctionDefinition[])[2];
    expect(added?.series).toBe(2);
    expect(added !== undefined && 'color' in added).toBe(false);
    expect(nextSeries([1, 2, 3, 4, 5, 6, 7, 8].map((series) => ({ series })))).toBe(1);
  });

  it('draws a row in its series colour and dash, the picked colour keeping the dash', () => {
    expect(functionLineStyle({ series: 4 }, THEME)).toEqual({
      width: 2,
      color: 'rgb(14, 116, 144)',
      dash: [8, 3, 2, 3],
    });
    expect(functionLineStyle({ series: 2, color: '#ff8800' }, THEME)).toEqual({
      width: 2,
      color: '#ff8800',
      dash: [6, 3],
    });
    expect(functionLineStyle({ series: 1 }, null)).toEqual({
      width: 2,
      color: 'transparent',
      dash: [],
    });
  });

  it('gives the legend one entry per plotted function, two for the initial /plot state', () => {
    const entries = functionLegendEntries([
      makeFn({ id: 'default-1', label: 'sin(x)', series: 1 }),
      makeFn({ id: 'default-2', label: 'cos(x)', series: 2, color: '#ff8800' }),
    ]);
    expect(entries).toEqual([
      { label: 'sin(x)', series: 1 },
      { label: 'cos(x)', series: 2, color: '#ff8800' },
    ]);
    const { container } = render(<PlotLegend entries={entries} theme={THEME} />);
    expect(container.querySelectorAll('svg')).toHaveLength(2);
  });
});
