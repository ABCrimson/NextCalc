/** The Line shell (spec 4.2, 4.3, 4.5): hooks, status region, keys, warm-up, chips. useLine is mocked. */
import type { Classification, ViewId, ViewResult } from '@nextcalc/math-engine/intent';
import type { AssumptionId, Receipt, Verdict } from '@nextcalc/math-engine/verify';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { warmMathFont } from '@/components/math/math';
import { type LineState, useLine } from '@/lib/line/use-line';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { Line } from './line';

vi.unmock('next-intl');
vi.mock('@/lib/line/use-line', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/line/use-line')>();
  return { ...actual, useLine: vi.fn() };
});
vi.mock('@/components/math/math', () => ({
  MathTex: ({ tex }: { tex: string }) => <span data-testid="tex">{tex}</span>,
  warmMathFont: vi.fn(),
}));
// No theme, so no plot: jsdom resolves no token colour (the plot engine's "Unrecognised colour" warning) and
// has no canvas context; the views' plotting is views.test.tsx's.
vi.mock('@/lib/plot/plot-theme', () => ({ usePlotTheme: () => null }));

const EMPTY: LineState = {
  status: 'empty',
  runId: null,
  classification: null,
  views: [],
  withheld: [],
  example: false,
};

function receipt(verdict: Verdict, assumptions: readonly AssumptionId[] = []): Receipt {
  return {
    v: 1,
    operation: 'graph',
    input: {},
    claim: 'claim-text',
    readAs: 'read-as-text',
    verdict,
    obligations: [],
    checks: [],
    assumptions: assumptions.map((id) => ({ id, params: {} })),
    seed: 'seed',
    elapsedMs: 0,
  };
}

function view(id: ViewId, verdict: Verdict, assumptions: readonly AssumptionId[] = []): ViewResult {
  return {
    id,
    verdict,
    receipt: receipt(verdict, assumptions),
    display: { id: 'value', plain: '42', latex: '42' },
    elapsedMs: 1,
  };
}

const FUNCTION_X2: Classification = {
  intent: { kind: 'function', text: 'x^2', variable: 'x', params: [] },
  rewrites: [],
  readAs: 'x^{2}',
};

const setInput = vi.fn();
const commit = vi.fn();
const compositionProps = { onCompositionStart: vi.fn(), onCompositionEnd: vi.fn() };
function hook(state: Partial<LineState>, input = ''): void {
  vi.mocked(useLine).mockReturnValue({
    input,
    setInput,
    commit,
    state: { ...EMPTY, ...state },
    compositionProps,
  });
}
const statusRegion = () => document.getElementById('line-status');
const field = () => screen.getByRole('textbox', { name: en.line.input.label });

beforeEach(() => {
  hook({});
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Line', () => {
  it('renders the E18 root hooks and passes the angle unit to useLine', () => {
    hook({
      status: 'settled',
      runId: 3,
      classification: FUNCTION_X2,
      views: [view('graph', 'checked')],
    });
    renderWithIntl(<Line angleUnit="deg" />);
    const root = screen.getByTestId('line');
    expect(root).toHaveAttribute('data-line-status', 'settled');
    expect(root).toHaveAttribute('data-example', 'false');
    expect(field()).toHaveAttribute('id', 'line-input');
    const describedBy = field().getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(describedBy).toHaveLength(2);
    for (const id of describedBy) expect(document.getElementById(id)).not.toBeNull();
    expect(describedBy).toContain(screen.getByTestId('line-status-text').id);
    expect(statusRegion()).toHaveAttribute('aria-live', 'polite');
    expect(statusRegion()).toHaveAttribute('role', 'status');
    expect(useLine).toHaveBeenCalledWith({ angleUnit: 'deg' });
  });

  it('runs initialInput once as typed input', () => {
    renderWithIntl(<Line initialInput="2+3" angleUnit="rad" />);
    expect(setInput).toHaveBeenCalledTimes(1);
    expect(setInput).toHaveBeenCalledWith('2+3');
    expect(commit).toHaveBeenCalledTimes(1);
    expect(setInput.mock.invocationCallOrder[0]).toBeLessThan(
      commit.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('shows "Checking" only after 300 ms of running, never a pulse', () => {
    vi.useFakeTimers();
    hook({ status: 'running', runId: 1, classification: FUNCTION_X2 });
    renderWithIntl(<Line angleUnit="rad" />);
    const status = screen.getByTestId('line-status-text');
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(status).toHaveTextContent('');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(status).toHaveTextContent(en.line.status.checking);
    expect(status.className).not.toMatch(/animate-/);
  });

  it('announces once per settled run, at most once per second, never for the example run (Y2 unit half)', () => {
    vi.useFakeTimers();
    hook({ status: 'running', runId: 1, classification: FUNCTION_X2 });
    const { rerender } = renderWithIntl(<Line angleUnit="rad" />);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(statusRegion()).toHaveTextContent(''); // never while running
    hook({
      status: 'settled',
      runId: 1,
      classification: FUNCTION_X2,
      views: [view('graph', 'checked'), view('roots', 'proved')],
    });
    rerender(<Line angleUnit="rad" />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(statusRegion()).toHaveTextContent('2 results: Graph and Roots');
    // A second run settles 200 ms later: it waits for the one-second interval.
    act(() => {
      vi.advanceTimersByTime(200);
    });
    hook({
      status: 'settled',
      runId: 2,
      classification: FUNCTION_X2,
      views: [view('graph', 'checked')],
    });
    rerender(<Line angleUnit="rad" />);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(statusRegion()).toHaveTextContent('2 results: Graph and Roots');
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(statusRegion()).toHaveTextContent('1 result: Graph');
    // The example run settles without a word.
    hook({ status: 'settled', runId: 3, example: true, views: [view('graph', 'checked')] });
    rerender(<Line angleUnit="rad" />);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(statusRegion()).toHaveTextContent('1 result: Graph');
  });

  it('announces a second run whose sentence repeats the first (spec 4.5: once per settled run)', () => {
    vi.useFakeTimers();
    hook({
      status: 'settled',
      runId: 1,
      classification: FUNCTION_X2,
      views: [view('graph', 'checked')],
    });
    const { rerender } = renderWithIntl(<Line angleUnit="rad" />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    const first = statusRegion()?.firstChild;
    expect(statusRegion()).toHaveTextContent('1 result: Graph');
    hook({
      status: 'settled',
      runId: 2,
      classification: FUNCTION_X2,
      views: [view('graph', 'checked')],
    });
    rerender(<Line angleUnit="rad" />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(statusRegion()).toHaveTextContent('1 result: Graph');
    expect(statusRegion()?.firstChild).not.toBe(first);
  });

  it('announces a function-space rewrite with the settled run (acceptance 6, web half)', () => {
    vi.useFakeTimers();
    hook({
      status: 'settled',
      runId: 1,
      classification: {
        intent: { kind: 'number', text: 'sin(30)' },
        rewrites: [{ from: 'sin 30', to: 'sin(30)', at: 0, reason: 'function-space' }],
        readAs: '\\sin(30)',
      },
      views: [view('value', 'proved')],
    });
    renderWithIntl(<Line angleUnit="deg" />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(statusRegion()).toHaveTextContent('sin 30 is read as the function call sin(30)');
    expect(statusRegion()).toHaveTextContent('1 result: Value');
  });

  it('focuses the Line on `/` from the page, not from a field, Shift+/ or the Keypad disclosure (E19)', () => {
    renderWithIntl(<Line angleUnit="rad" />);
    const other = document.createElement('input');
    const keypad = document.createElement('details');
    keypad.id = 'keypad-disclosure';
    const key = document.createElement('button');
    keypad.append(key);
    document.body.append(other, keypad);

    expect(fireEvent.keyDown(other, { key: '/', code: 'Slash' })).toBe(true);
    expect(document.activeElement).not.toBe(field());
    expect(fireEvent.keyDown(key, { key: '/', code: 'Slash' })).toBe(true);
    expect(document.activeElement).not.toBe(field());
    expect(fireEvent.keyDown(document.body, { key: '?', code: 'Slash', shiftKey: true })).toBe(
      true,
    );
    expect(document.activeElement).not.toBe(field());
    // From the page body: focused, and the `/` is not typed (preventDefault).
    expect(fireEvent.keyDown(document.body, { key: '/', code: 'Slash' })).toBe(false);
    expect(document.activeElement).toBe(field());
    // In the Line itself `/` is a character (1/2), not a shortcut.
    expect(fireEvent.keyDown(field(), { key: '/', code: 'Slash' })).toBe(true);
    other.remove();
    keypad.remove();
  });

  it('Escape on the Line clears it, then blurs it', () => {
    hook({}, 'x^2');
    const { rerender } = renderWithIntl(<Line angleUnit="rad" />);
    field().focus();
    fireEvent.keyDown(field(), { key: 'Escape', code: 'Escape' });
    expect(setInput).toHaveBeenCalledWith('');
    expect(document.activeElement).toBe(field());
    hook({}, '');
    rerender(<Line angleUnit="rad" />);
    fireEvent.keyDown(field(), { key: 'Escape', code: 'Escape' });
    expect(document.activeElement).not.toBe(field());
    // Escape elsewhere does nothing to the Line.
    setInput.mockClear();
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
    expect(setInput).not.toHaveBeenCalled();
  });

  it('starts the STIX Two Math warm-up once, on the first focus or pointer entry (spec 5.3)', () => {
    renderWithIntl(<Line angleUnit="rad" />);
    const root = screen.getByTestId('line');
    expect(warmMathFont).not.toHaveBeenCalled();
    fireEvent.focusIn(field());
    fireEvent.pointerEnter(root);
    fireEvent.focusIn(field());
    expect(warmMathFont).toHaveBeenCalledTimes(1);
  });

  it('shows the assumption chips of the first receipt that lists them (spec:1309)', () => {
    hook({
      status: 'settled',
      runId: 1,
      classification: FUNCTION_X2,
      views: [
        view('value', 'proved', ['angle.degrees', 'domain.real']),
        view('graph', 'checked', ['angle.radians', 'log.natural', 'domain.real']),
      ],
    });
    renderWithIntl(<Line angleUnit="deg" />);
    const chips = screen.getByTestId('line-assumptions').querySelectorAll('[data-assumption]');
    expect([...chips].map((chip) => chip.getAttribute('data-assumption'))).toEqual([
      'angle.degrees',
      'log.natural',
    ]);
    expect(chips[0]).toHaveTextContent(en.line.angle.deg);
    expect(chips[1]).toHaveTextContent(en.witness.assumptions.log.natural);
  });

  it('shows no assumption chips when no receipt lists one', () => {
    hook({
      status: 'settled',
      runId: 1,
      classification: FUNCTION_X2,
      views: [view('graph', 'checked', ['domain.real'])],
    });
    renderWithIntl(<Line angleUnit="rad" />);
    expect(screen.queryByTestId('line-assumptions')).toBeNull();
  });

  it('a try-chip pick sets the input and commits at once (E12)', () => {
    renderWithIntl(<Line angleUnit="rad" />);
    fireEvent.click(
      screen.getByTestId('line-try-chips').querySelector('[data-try-chip="2"]') as Element,
    );
    expect(setInput).toHaveBeenCalledWith('sin(30)');
    expect(commit).toHaveBeenCalledTimes(1);
    expect(setInput.mock.invocationCallOrder[0]).toBeLessThan(
      commit.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('lists withheld views only once the run has settled', () => {
    const withheld = [
      { id: 'roots' as const, reason: 'refuted' as const, receipt: receipt('refuted') },
    ];
    hook({ status: 'running', runId: 1, classification: FUNCTION_X2, withheld });
    const { rerender } = renderWithIntl(<Line angleUnit="rad" />);
    expect(screen.queryByTestId('line-withheld')).toBeNull();
    hook({ status: 'settled', runId: 1, classification: FUNCTION_X2, withheld });
    rerender(<Line angleUnit="rad" />);
    expect(screen.getByTestId('line-withheld')).toBeInTheDocument();
  });

  it('reserves the example’s space until it settles, and never after the visitor edits (register row 34)', () => {
    const readAs = () => {
      const id = field().getAttribute('aria-describedby')?.split(' ')[0] ?? '';
      return document.getElementById(id);
    };
    const views = () => screen.getByTestId('line').querySelector(':scope > [aria-busy]');
    const reserved = () => ({
      readAs: readAs()?.classList.contains('min-h-[21px]'),
      views: views()?.classList.contains('min-h-[717px]'),
      label: screen.queryByTestId('line-example') !== null,
    });
    // The first HTML (no run yet), then the example running: its frame holds the space.
    const { rerender } = renderWithIntl(<Line angleUnit="rad" />);
    expect(reserved()).toEqual({ readAs: true, views: true, label: true });
    hook({ status: 'running', runId: 1, example: true });
    rerender(<Line angleUnit="rad" />);
    expect(reserved()).toEqual({ readAs: true, views: true, label: true });
    // Settled: the views fill it.
    hook({ status: 'settled', runId: 1, example: true, views: [view('graph', 'checked')] });
    rerender(<Line angleUnit="rad" />);
    expect(reserved()).toEqual({ readAs: false, views: false, label: true });
    // A visitor who types and clears sees the empty state with nothing reserved.
    hook({ status: 'running', runId: 1, example: true });
    rerender(<Line angleUnit="rad" />);
    fireEvent.change(field(), { target: { value: 'x' } });
    hook({});
    rerender(<Line angleUnit="rad" />);
    expect(reserved()).toEqual({ readAs: false, views: false, label: false });
  });

  it('labels the example run "Example" above its views (acceptance 12)', () => {
    hook({ status: 'settled', runId: 1, example: true, views: [view('graph', 'checked')] });
    renderWithIntl(<Line angleUnit="rad" />);
    expect(screen.getByTestId('line')).toHaveAttribute('data-example', 'true');
    const label = screen.getByTestId('line-example');
    expect(label).toHaveTextContent(en.line.example);
    expect(
      label.compareDocumentPosition(screen.getByTestId('line-views')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('spreads compositionProps from useLine on the textarea (ruling 108 g)', () => {
    renderWithIntl(<Line angleUnit="rad" />);
    fireEvent.compositionStart(field());
    expect(compositionProps.onCompositionStart).toHaveBeenCalledTimes(1);
    expect(compositionProps.onCompositionEnd).not.toHaveBeenCalled();
    fireEvent.compositionEnd(field());
    expect(compositionProps.onCompositionEnd).toHaveBeenCalledTimes(1);
  });

  it('dims the views of an earlier run while a newer run is pending or running (ruling 108 h)', () => {
    const views = [view('graph', 'checked')];
    const list = () => screen.getByTestId('line-views').parentElement;
    hook({ status: 'settled', runId: 1, classification: FUNCTION_X2, views });
    const { rerender } = renderWithIntl(<Line angleUnit="rad" />);
    expect(list()).toHaveAttribute('aria-busy', 'false');
    // A new input's debounce is armed, no new run yet: the views are still the current run's.
    hook({ status: 'pending', runId: 1, classification: FUNCTION_X2, views });
    rerender(<Line angleUnit="rad" />);
    expect(list()).toHaveAttribute('aria-busy', 'false');
    // Run 2 dispatched: the same array is run 1's views, so they are stale.
    hook({ status: 'running', runId: 2, classification: FUNCTION_X2, views });
    rerender(<Line angleUnit="rad" />);
    expect(list()).toHaveAttribute('aria-busy', 'true');
    expect(list()).toHaveClass('**:text-muted-foreground');
    // Another keystroke before run 2 classifies: still run 1's views.
    hook({ status: 'pending', runId: 2, classification: FUNCTION_X2, views });
    rerender(<Line angleUnit="rad" />);
    expect(list()).toHaveAttribute('aria-busy', 'true');
    // Run 2's line.classified and first view: a new array, the current run's.
    hook({
      status: 'running',
      runId: 2,
      classification: FUNCTION_X2,
      views: [view('graph', 'checked')],
    });
    rerender(<Line angleUnit="rad" />);
    expect(list()).toHaveAttribute('aria-busy', 'false');
    expect(list()).not.toHaveClass('**:text-muted-foreground');
  });

  it('dims a stale Graph view’s box with its text (register row 35, spec 4.3 Stale views)', async () => {
    const graph: ViewResult = {
      ...view('graph', 'checked'),
      display: {
        id: 'graph',
        spec: { kind: 'function', text: 'x^2', variable: 'x', window: [-10, 10], angleUnit: 'rad' },
      },
    };
    const views = [graph];
    // The box dims through `group-aria-busy/views:`: the class is on the box, the state on the views region.
    const dimmed = () => {
      const box = document.querySelector('[data-graph-box]');
      if (box === null) throw new Error('no graph box');
      expect(box).toHaveClass('group-aria-busy/views:opacity-60');
      return box.closest('.group\\/views')?.getAttribute('aria-busy');
    };
    hook({ status: 'settled', runId: 1, classification: FUNCTION_X2, views });
    const { rerender } = renderWithIntl(<Line angleUnit="rad" />);
    await screen.findByRole('button', { name: en.line.graph.showValues });
    expect(dimmed()).toBe('false');
    hook({ status: 'running', runId: 2, classification: FUNCTION_X2, views });
    rerender(<Line angleUnit="rad" />);
    expect(dimmed()).toBe('true');
    hook({ status: 'settled', runId: 2, classification: FUNCTION_X2, views: [graph] });
    rerender(<Line angleUnit="rad" />);
    expect(dimmed()).toBe('false');
  });

  it('underlines the whole input and names no position for an error without one, and from `at` for a decimal comma (rulings 108 f, 109 b)', () => {
    hook(
      {
        status: 'error',
        runId: 1,
        classification: {
          intent: { kind: 'error', code: 'generic', at: null },
          rewrites: [],
          readAs: '',
        },
      },
      '2 ~ 3',
    );
    const { rerender } = renderWithIntl(<Line angleUnit="rad" />);
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    const underlined = screen.getByTestId('line-error-underline').querySelector('.decoration-wavy');
    expect(underlined?.textContent).toBe('2 ~ 3');
    expect(screen.getByTestId('line-error')).toHaveTextContent(/^This input cannot be read$/);
    hook(
      {
        status: 'error',
        runId: 2,
        classification: {
          intent: { kind: 'error', code: 'decimal-comma', at: 1, hint: '1.5' },
          rewrites: [],
          readAs: '',
        },
      },
      '1,5',
    );
    rerender(<Line angleUnit="rad" />);
    const fromAt = screen.getByTestId('line-error-underline').querySelector('.decoration-wavy');
    expect(fromAt?.textContent).toBe(',5');
    expect(screen.getByTestId('line-error').textContent).toBe('Write decimals with a point: 1.5');
  });
});
