/** The Value, Graph, Roots and Derivative views (spec 4.2, 4.5) and ViewList's mapping. Plot2D and the plot theme are mocked. */
import {
  classifyInput,
  compileFunction1D,
  DERIVATIVE_VIEW,
  GRAPH_VIEW,
  ROOTS_VIEW,
  type ViewResult,
  type ViewSpec,
} from '@nextcalc/math-engine/intent';
import { type Receipt, verifyRoots } from '@nextcalc/math-engine/verify';
import { seriesDash } from '@nextcalc/plot-engine';
import type { Plot2DCartesianConfig, Plot2DRelationConfig } from '@nextcalc/plot-engine/types';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plot2DProps } from '@/components/plots/Plot2D';
import { usePlotTheme } from '@/lib/plot/plot-theme';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { graphMarkers, ViewList } from '../view-list';
import { DerivativeView } from './derivative-view';
import { GRAPH_TABLE_ROWS, GraphView, graphYRange } from './graph-view';
import { RootsView } from './roots-view';
import { ValueView } from './value-view';

vi.unmock('next-intl');
const plotted: Plot2DProps[] = [];
vi.mock('@/components/plots/Plot2D', () => ({
  Plot2D: (props: Plot2DProps) => {
    plotted.push(props);
    return <canvas data-testid="plot2d" />;
  },
}));
vi.mock('@/lib/plot/plot-theme', () => ({ usePlotTheme: vi.fn() }));
vi.mock('@nextcalc/math-engine/intent', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/math-engine/intent')>();
  return { ...actual, compileFunction1D: vi.fn(actual.compileFunction1D) };
});

const THEME = {
  scheme: 'light',
  paper: 'PAPER',
  grid: 'GRID',
  gridMajor: 'GRID-MAJOR',
  axisInk: 'AXIS',
  labelInk: 'LABEL',
  series: ['SERIES-1', 'SERIES-2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'],
  fonts: { sans: 'sans', mono: 'mono' },
} as unknown as NonNullable<ReturnType<typeof usePlotTheme>>;

const OPTS = { now: () => 0 } as const;
const PROVED: Receipt = verifyRoots(
  'x^2 = 2',
  'x',
  { kind: 'set', roots: [{ value: -Math.SQRT2 }, { value: Math.SQRT2 }], complete: true },
  OPTS,
);
const CHECKED: Receipt = { ...PROVED, verdict: 'checked' };

type ValueDisplay = Extract<ViewResult['display'], { id: 'value' }>;
const valueView = (fields: Partial<Omit<ValueDisplay, 'id'>> = {}): ViewResult => ({
  id: 'value',
  verdict: 'proved',
  receipt: PROVED,
  display: { id: 'value', plain: '0.5', latex: '\\frac{1}{2}', ...fields },
  elapsedMs: 1,
});
const graphView = (spec: Extract<ViewResult['display'], { id: 'graph' }>['spec']): ViewResult => ({
  id: 'graph',
  verdict: 'checked',
  receipt: CHECKED,
  display: { id: 'graph', spec },
  elapsedMs: 1,
});
const lastConfig = () => plotted.at(-1)?.config;

beforeEach(() => {
  plotted.length = 0;
  vi.mocked(usePlotTheme).mockReturnValue(THEME);
  vi.mocked(compileFunction1D).mockClear();
});

describe('ValueView (spec 4.2)', () => {
  it('shows display.plain beside its seal, = and the exact fraction, and the receipt lines', () => {
    renderWithIntl(<ValueView view={valueView({ exact: '1/2' })} />);
    expect(screen.getByTestId('value-plain')).toHaveTextContent('0.5');
    expect(screen.getByTestId('value-exact').textContent).toBe('= 1/2');
    const seal = screen.getByTestId('value-plain').parentElement?.querySelector('output');
    expect(seal).toHaveTextContent(en.witness.verdict.proved.label);
    const lines = document.querySelectorAll('details li[data-check]');
    expect(lines.length).toBe(PROVED.checks.length);
    expect(lines.length).toBeGreaterThan(0);
  });

  it('joins a rounded value to its exact form with ≈, never = (ruling 117)', () => {
    renderWithIntl(
      <ValueView
        view={valueView({
          plain: '0.3333333333333333',
          latex: '\\frac{1}{3}',
          exact: '1/3',
          rounded: true,
        })}
      />,
    );
    expect(screen.getByTestId('value-plain')).toHaveTextContent('0.3333333333333333');
    expect(screen.getByTestId('value-exact').textContent).toBe('≈ 1/3');
  });

  it('does not repeat an exact form equal to the shown value: 14, not 14 = 14 (G-6)', () => {
    renderWithIntl(<ValueView view={valueView({ plain: '14', latex: '14', exact: '14' })} />);
    expect(screen.getByTestId('value-plain')).toHaveTextContent('14');
    expect(screen.queryByTestId('value-exact')).toBeNull();
  });

  it('shows no exact form when the display has none, and nothing for a non-value display', () => {
    const { container, rerender } = renderWithIntl(<ValueView view={valueView()} />);
    expect(screen.queryByTestId('value-exact')).toBeNull();
    rerender(
      <ValueView
        view={graphView({
          kind: 'function',
          text: 'x',
          variable: 'x',
          window: [-10, 10],
          angleUnit: 'rad',
        })}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('GraphView (spec 4.2, 4.5)', () => {
  it('compiles a function spec with its angle unit and draws it in the series-1 token with its dash', async () => {
    renderWithIntl(
      <GraphView
        view={graphView({
          kind: 'function',
          text: 'sin(x)',
          variable: 'x',
          window: [-10, 10],
          angleUnit: 'deg',
        })}
        markers={[]}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('plot2d')).toBeInTheDocument());
    expect(compileFunction1D).toHaveBeenCalledWith('sin(x)', 'x', { angleMode: 'deg' });
    const config = lastConfig() as Plot2DCartesianConfig;
    expect(config.type).toBe('2d-cartesian');
    expect(config.functions).toHaveLength(1);
    expect(config.functions[0]?.fn(90)).toBeCloseTo(1, 12);
    expect(config.functions[0]?.style?.line).toMatchObject({
      color: 'SERIES-1',
      dash: seriesDash(0),
    });
    expect(config.viewport).toMatchObject({ xMin: -10, xMax: 10 });
    expect(config.xAxis.grid.color).toBe('GRID-MAJOR');
    const seal = document.querySelector('output');
    expect(seal).toHaveTextContent(en.witness.verdict.checked.label);
    expect(document.querySelectorAll('details li[data-check]').length).toBe(CHECKED.checks.length);
  });

  it('compiles an equation as F = (lhs) - (rhs), the string the worker verified', async () => {
    renderWithIntl(
      <GraphView
        view={graphView({
          kind: 'equation',
          lhs: '2x',
          rhs: '4',
          variable: 'x',
          window: [-10, 10],
          angleUnit: 'rad',
        })}
        markers={[]}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('plot2d')).toBeInTheDocument());
    expect(compileFunction1D).toHaveBeenCalledWith('(2x) - (4)', 'x', { angleMode: 'rad' });
    expect((lastConfig() as Plot2DCartesianConfig).functions[0]?.fn(2)).toBe(0);
  });

  it('draws a relation through the 2d-relation config on its x and y windows', async () => {
    renderWithIntl(
      <GraphView
        view={graphView({
          kind: 'relation',
          text: 'y < x^2',
          angleUnit: 'rad',
          window: [-10, 10],
          yWindow: [-10, 10],
        })}
        markers={[]}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('plot2d')).toBeInTheDocument());
    const config = lastConfig() as Plot2DRelationConfig;
    expect(config.type).toBe('2d-relation');
    expect(config.viewport).toEqual({ xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
    expect(config.relations).toHaveLength(1);
    expect(config.relations[0]?.op).toBe('<');
    expect(config.relations[0]?.style?.line?.color).toBe('SERIES-1');
    expect(config.relations[0]?.field(0, 1)).toBe(1); // F = y - x^2
    expect(compileFunction1D).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: en.line.graph.showValues })).toBeNull();
  });

  it('"Show values" renders an 11-row (x, f(x)) table and toggles back', async () => {
    renderWithIntl(
      <GraphView
        view={graphView({
          kind: 'function',
          text: 'x^2',
          variable: 'x',
          window: [-10, 10],
          angleUnit: 'rad',
        })}
        markers={[]}
      />,
    );
    const show = await screen.findByRole('button', { name: en.line.graph.showValues });
    expect(show).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(show);
    const table = screen.getByRole('table');
    const rows = table.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(GRAPH_TABLE_ROWS);
    expect(GRAPH_TABLE_ROWS).toBe(11);
    expect([...rows].map((row) => row.querySelector('th')?.textContent)).toEqual([
      '-10',
      '-8',
      '-6',
      '-4',
      '-2',
      '0',
      '2',
      '4',
      '6',
      '8',
      '10',
    ]);
    expect(rows[0]?.querySelector('td')).toHaveTextContent('100');
    expect(rows[5]?.querySelector('td')).toHaveTextContent('0');
    const hide = screen.getByRole('button', { name: en.line.graph.hideValues });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    expect(hide).toHaveAttribute('aria-controls', table.id);
    fireEvent.click(hide);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('"Show values" merges the verified roots into one table sorted by x, each x once (register row 37)', async () => {
    renderWithIntl(
      <GraphView
        view={graphView({
          kind: 'function',
          text: 'x^3 - 3x^2 + 2x',
          variable: 'x',
          window: [-10, 10],
          angleUnit: 'rad',
        })}
        markers={[0, 1, 2]}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: en.line.graph.showValues }));
    const rows = [...screen.getByRole('table').querySelectorAll('tbody tr')];
    const xs = rows.map((row) => row.querySelector('th')?.textContent);
    expect(xs).toEqual(['-10', '-8', '-6', '-4', '-2', '0', '1', '2', '4', '6', '8', '10']);
    // A root replaces the sample at its x (0 and 2) and adds a row at its own (1); each reads f(x) = 0.
    const roots = rows.filter((row) => row.hasAttribute('data-marker-row'));
    expect(roots.map((row) => row.querySelector('th')?.textContent)).toEqual(['0', '1', '2']);
    for (const row of roots) expect(row.querySelector('td')).toHaveTextContent('0');
  });

  it('waits for the token theme before it mounts Plot2D', async () => {
    vi.mocked(usePlotTheme).mockReturnValue(null);
    renderWithIntl(
      <GraphView
        view={graphView({
          kind: 'function',
          text: 'x',
          variable: 'x',
          window: [-10, 10],
          angleUnit: 'rad',
        })}
        markers={[]}
      />,
    );
    await screen.findByRole('button', { name: en.line.graph.showValues });
    expect(screen.queryByTestId('plot2d')).toBeNull();
  });

  it('sizes the y range from the finite samples, padded 5 per cent', () => {
    expect(graphYRange((x) => x * x, [-10, 10])).toEqual([-5, 105]);
    expect(graphYRange(() => Number.NaN, [-10, 10])).toEqual([-10, 10]);
    expect(graphYRange(() => 3, [-10, 10])).toEqual([2, 4]);
  });
});

describe('ViewList with view bodies', () => {
  it('draws the value body and the graph canvas under their titles, with no markers while no roots view is shown', async () => {
    renderWithIntl(
      <ViewList
        views={[
          valueView({ exact: '1/2' }),
          graphView({
            kind: 'function',
            text: 'x',
            variable: 'x',
            window: [-10, 10],
            angleUnit: 'rad',
          }),
        ]}
        withheld={[]}
      />,
    );
    const value = document.querySelector('[data-view-id="value"]');
    expect(value?.querySelector('[data-testid="value-plain"]')).toHaveTextContent('0.5');
    await waitFor(() =>
      expect(document.querySelector('[data-view-id="graph"] canvas')).not.toBeNull(),
    );
    expect(document.querySelectorAll('[data-marker]')).toHaveLength(0);
  });
});

describe('RootsView and the graph markers (spec 4.2, 1260, acceptance 7)', () => {
  const CTX = { angleUnit: 'rad', softDeadlineAt: Number.POSITIVE_INFINITY, now: () => 0 } as const;
  const viewOf = (spec: ViewSpec, input: string): ViewResult => {
    const view = spec.run(classifyInput(input).intent, CTX);
    if (view === null) throw new Error(`${spec.id} gave no view for ${input}`);
    return view;
  };
  const rootTexts = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-root]')].map((node) => node.textContent);

  it('lists the certified decimals under the claim words, with the seal, and no multiplicity of 1', () => {
    const { container } = renderWithIntl(
      <RootsView view={viewOf(ROOTS_VIEW, 'x^3 - 3x^2 + 2x')} />,
    );
    expect(rootTexts(container)).toEqual(['0.00000000', '1.0000000', '2.00000000']);
    expect(container.querySelector('[data-multiplicity]')).toBeNull();
    expect(screen.getAllByText('All real solutions').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Proved').length).toBeGreaterThan(0);
  });

  it('shows a certified multiplicity above 1 and none for a non-polynomial', () => {
    const { container, rerender } = renderWithIntl(<RootsView view={viewOf(ROOTS_VIEW, 'x^2')} />);
    expect(container.querySelector('[data-multiplicity="2"]')?.textContent).toBe('(×2)');
    rerender(<RootsView view={viewOf(ROOTS_VIEW, 'sin(x)/x')} />);
    expect(container.querySelector('[data-multiplicity]')).toBeNull();
    expect(screen.getAllByText('Solutions found').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Checked').length).toBeGreaterThan(0);
  });

  it('renders nothing for a view that is not a roots view', () => {
    const { container } = renderWithIntl(<RootsView view={viewOf(GRAPH_VIEW, 'x^2 - 4')} />);
    expect(container.querySelector('[data-root]')).toBeNull();
  });

  it('draws the markers only after the roots view lands, exactly the roots in [-10, 10]', async () => {
    const input = 'x^3 - 3x^2 + 2x';
    const graph = viewOf(GRAPH_VIEW, input);
    const roots = viewOf(ROOTS_VIEW, input);
    const { container, rerender } = renderWithIntl(<ViewList views={[graph]} withheld={[]} />);
    const layer = () => container.querySelector('[data-testid="graph-markers"]');
    // The layer sits on the plot, which mounts once the graph's dynamic import resolves (Task 19).
    await waitFor(() => expect(layer()).not.toBeNull());
    expect(plotted.at(-1)?.enableInteractions).toBe(false);
    expect(layer()?.getAttribute('data-markers')).toBe('');
    expect(layer()?.querySelectorAll('[data-marker]')).toHaveLength(0);
    rerender(<ViewList views={[graph, roots]} withheld={[]} />);
    await waitFor(() => expect(layer()?.getAttribute('data-markers')).toBe('0,1,2'));
    expect(layer()?.querySelectorAll('[data-marker]')).toHaveLength(3);
    expect(container.querySelectorAll('[data-view-id="roots"] [data-root]')).toHaveLength(3);
  });

  it('draws no markers from a roots view the list does not show', () => {
    const roots = viewOf(ROOTS_VIEW, 'x^3 - 3x^2 + 2x');
    expect(
      graphMarkers([{ ...roots, receipt: { ...roots.receipt, verdict: 'unverified' } }]),
    ).toEqual([]);
  });

  it('draws no markers from a withheld roots view', async () => {
    const input = 'x^3 - 3x^2 + 2x';
    const { container } = renderWithIntl(
      <ViewList
        views={[viewOf(GRAPH_VIEW, input), viewOf(ROOTS_VIEW, input)]}
        withheld={[{ id: 'roots', reason: 'refuted', receipt: null }]}
      />,
    );
    const layer = () => container.querySelector('[data-testid="graph-markers"]');
    await waitFor(() => expect(layer()).not.toBeNull());
    expect(layer()?.getAttribute('data-markers')).toBe('');
    expect(container.querySelector('[data-view-id="roots"]')).toBeNull();
  });

  it('graphMarkers keeps real roots inside LINE_WINDOW only, ascending', () => {
    const some = viewOf(ROOTS_VIEW, 'sin(x)/x');
    const markers = graphMarkers([some]);
    expect(markers.length).toBeGreaterThan(0);
    expect(markers.every((m) => m >= -10 && m <= 10)).toBe(true);
    expect([...markers].sort((a, b) => a - b)).toEqual(markers);
    expect(markers.some((m) => Math.abs(m - Math.PI) < 1e-12)).toBe(true);
    expect(graphMarkers([viewOf(ROOTS_VIEW, 'x^2 = -1')])).toEqual([]);
    expect(graphMarkers([])).toEqual([]);
  });
});

describe('DerivativeView (spec 3.9.3 derivative row, 1166, acceptance 5)', () => {
  const CTX = { angleUnit: 'rad', softDeadlineAt: Number.POSITIVE_INFINITY, now: () => 0 } as const;
  const run = (spec: typeof DERIVATIVE_VIEW, input: string) => {
    const view = spec.run(classifyInput(input).intent, CTX);
    if (view === null) throw new Error(`${spec.id} gave no view for ${input}`);
    return view;
  };

  it('shows the verified claim as MathTex of its LaTeX beside the seal', () => {
    const view = run(DERIVATIVE_VIEW, 'x^3 - 3x^2 + 2x');
    const { container } = renderWithIntl(<DerivativeView view={view} />);
    const node = container.querySelector('[data-derivative]');
    expect(node?.getAttribute('data-plain')).toBe('(((3 * (x)^(2)) - (6 * x)) + 2)');
    expect(node?.querySelector('math')).not.toBeNull();
    expect(screen.getAllByText('Proved').length).toBeGreaterThan(0);
  });

  it('renders nothing for a view that is not a derivative view', () => {
    const { container } = renderWithIntl(<DerivativeView view={run(ROOTS_VIEW, 'x^2 - 4')} />);
    expect(container.querySelector('[data-derivative]')).toBeNull();
  });

  it('ViewList renders graph, roots and derivative in rank order for the example (acceptance 5)', () => {
    const input = 'x^3 - 3x^2 + 2x';
    const views = [GRAPH_VIEW, ROOTS_VIEW, DERIVATIVE_VIEW].map((spec) => run(spec, input));
    const { container } = renderWithIntl(<ViewList views={views} withheld={[]} />);
    const ids = [...container.querySelectorAll('[data-testid="line-views"] > li')].map((li) =>
      li.getAttribute('data-view-id'),
    );
    expect(ids).toEqual(['graph', 'roots', 'derivative']);
    expect(container.querySelector('[data-view-id="derivative"] [data-derivative]')).not.toBeNull();
  });

  it('pairs a Checked derivative seal with its sample count (P5, P12)', () => {
    const view = run(DERIVATIVE_VIEW, 'sin(x)^2');
    expect(view.verdict).toBe('checked');
    const { container } = renderWithIntl(<DerivativeView view={view} />);
    expect(container.textContent).toMatch(/· \d+ points/);
  });
});
