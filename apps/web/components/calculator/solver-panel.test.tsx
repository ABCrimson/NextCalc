/**
 * Component tests for SolverPanel — focused on the Limit tab (roadmap #4,
 * StepTrace) added on top of the pre-existing equation/simplify/derivative/
 * integral tabs: tab wiring, approach-point parsing, ruleId localization
 * (translation vs. engine-English fallback), and category-badge fallback.
 *
 * The global `next-intl` mock in test/setup.ts stubs `t()` as an identity
 * function with no `.has()` method, which can't exercise `localizeStep`'s
 * translate-vs-fallback branch. This file overrides that mock with a real
 * lookup against the actual `solver` namespace in messages/en.json, so the
 * translated strings asserted against here are the genuine shipped copy
 * (not test-only fixtures) and `t.has()` behaves like next-intl's own
 * `resolvePath` (dot-segments walk nested objects).
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, Profiler } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SolverPanel } from './solver-panel';

// KaTeX checks document.compatMode once, at module load, and refuses to render in quirks mode,
// which is what happy-dom reports; a real page with a doctype is in standards mode, and the real
// MathML makes the answer slot's TeX annotation readable.
Object.defineProperty(document, 'compatMode', { value: 'CSS1Compat', configurable: true });

/** Lets one test swap the witness catalogue's separator, as a locale other than en does. */
const catalogue = vi.hoisted(() => ({ separator: undefined as string | undefined }));

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  const messages = (await import('../../messages/en.json')).default as Record<string, unknown>;

  function resolveDotPath(root: unknown, dotted: string): unknown {
    return dotted.split('.').reduce<unknown>((node, segment) => {
      if (node && typeof node === 'object' && segment in (node as object)) {
        return (node as Record<string, unknown>)[segment];
      }
      return undefined;
    }, root);
  }

  function interpolate(template: string, values?: Record<string, string | number>): string {
    if (!values) return template;
    return template.replace(/\{(\w+)\}/g, (match, name) =>
      name in values ? String(values[name]) : match,
    );
  }

  function makeTranslator(namespace: string) {
    const root = resolveDotPath(messages, namespace) ?? {};
    const t = (key: string, values?: Record<string, string | number>) => {
      if (key === 'receipt.separator' && catalogue.separator !== undefined) {
        return catalogue.separator;
      }
      const node = resolveDotPath(root, key);
      return typeof node === 'string' ? interpolate(node, values) : key;
    };
    t.has = (key: string) => typeof resolveDotPath(root, key) === 'string';
    return t;
  }

  return {
    ...actual,
    useTranslations: (namespace: string) => makeTranslator(namespace),
    useLocale: () => 'en',
    useFormatter: () => ({
      dateTime: (value: Date) => value.toISOString(),
      number: (value: number) => String(value),
      relativeTime: () => 'just now',
      list: (value: Iterable<string>) => [...value].join(', '),
    }),
    useMessages: () => messages,
    useTimeZone: () => 'UTC',
    useNow: () => new Date(),
  };
});

const mockSolveWithSteps = vi.fn();
const mockLimitWithSteps = vi.fn();

vi.mock('@nextcalc/math-engine/symbolic', () => ({
  ProblemType: {
    Simplification: 'Simplification',
    Equation: 'Equation',
    Derivative: 'Derivative',
    Integral: 'Integral',
    Limit: 'Limit',
    Expansion: 'Expansion',
    Factorization: 'Factorization',
  },
  solveWithSteps: (...args: unknown[]) => mockSolveWithSteps(...args),
  limitWithSteps: (...args: unknown[]) => mockLimitWithSteps(...args),
  integrate: vi.fn(),
  astToString: vi.fn(() => ''),
}));

vi.mock('@nextcalc/math-engine/verify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/math-engine/verify')>();
  return {
    ...actual,
    // Ruling 8: the real verifier on an injected clock; the panel's options (budgetMs) pass through.
    verifyRoots: vi.fn<typeof actual.verifyRoots>((equation, variable, claim, options) =>
      actual.verifyRoots(equation, variable, claim, { ...options, now: () => 0 }),
    ),
  };
});

beforeAll(async () => {
  // KaTeX's cold import is paid here, so no case's wait bounds it (ruling 487).
  await import('katex');
  const { verifyRoots } = await import('@nextcalc/math-engine/verify');
  verifyRoots('x^2 - 4 = 0', 'x', {
    kind: 'set',
    roots: [{ value: -2 }, { value: 2 }],
    complete: true,
  });
}, 30_000);

describe('SolverPanel — Limit tab (StepTrace)', () => {
  beforeEach(() => {
    mockSolveWithSteps.mockReset();
    mockLimitWithSteps.mockReset();
  });

  it('selecting the Limit tab reveals approach-point and direction controls', async () => {
    const user = userEvent.setup();
    render(<SolverPanel />);

    const limitTab = screen.getByRole('tab', { name: /limit/i });
    await user.click(limitTab);

    expect(screen.getByLabelText('Approach point')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('e.g. 0, inf, -inf')).toBeInTheDocument();
    // Two "Direction" accessible names exist (the <Label> and the select's
    // own aria-label) — assert at least one direction control is present.
    expect(screen.getAllByText('Direction').length).toBeGreaterThan(0);
    expect(screen.getByRole('combobox', { name: 'Direction' })).toBeInTheDocument();
  });

  it('parses accepted approach-point formats and forwards them to limitWithSteps', async () => {
    const user = userEvent.setup();
    mockLimitWithSteps.mockReturnValue({
      problem: 'sin(x)/x',
      problemType: 'Limit',
      steps: [
        {
          stepNumber: 1,
          description: 'Final answer',
          explanation: 'The limit is 1.',
          operation: 'Final Answer',
          category: 'FinalAnswer',
          latex: '1',
          to: null,
        },
      ],
      answer: { kind: 'finite', value: 1, method: 'pattern' },
      timeMs: 1,
    });

    render(<SolverPanel />);
    await user.click(screen.getByRole('tab', { name: /limit/i }));

    const pointInput = screen.getByLabelText('Approach point');
    // The Solve button is named by its visible "Show Steps" text; its
    // description carries `${meta.label}: ${input}` — in Limit mode meta.label is "Limit".
    const solveButton = screen.getByRole('button', { name: 'Show Steps' });
    expect(solveButton).toHaveAccessibleDescription(/^limit:/i);

    const cases: Array<[string, number | 'infinity' | '-infinity']> = [
      ['3', 3],
      ['inf', 'infinity'],
      ['∞', 'infinity'],
      ['-infinity', '-infinity'],
    ];

    for (const [raw, expectedPoint] of cases) {
      mockLimitWithSteps.mockClear();
      // fireEvent.change (not userEvent.clear+type): this input's `type`
      // resolves correctly in the happy-dom test environment, but the exact
      // per-keystroke edit simulation isn't the thing under test here —
      // only that whatever ends up in the field reaches parseLimitPoint().
      fireEvent.change(pointInput, { target: { value: raw } });
      await user.click(solveButton);

      await waitFor(() => expect(mockLimitWithSteps).toHaveBeenCalledTimes(1));
      const [, , config] = mockLimitWithSteps.mock.calls[0] as [
        string,
        string,
        { point: number | string },
      ];
      expect(config.point).toBe(expectedPoint);
    }
  });

  it('rejects an unparseable approach point with the invalidPoint alert, without calling limitWithSteps', async () => {
    const user = userEvent.setup();
    render(<SolverPanel />);
    await user.click(screen.getByRole('tab', { name: /limit/i }));

    const pointInput = screen.getByLabelText('Approach point');
    fireEvent.change(pointInput, { target: { value: 'banana' } });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Enter a valid approach point: a number, inf, or -inf.',
      );
    });
    expect(mockLimitWithSteps).not.toHaveBeenCalled();
  });
});

describe('SolverPanel — ruleId localization (localizeStep)', () => {
  beforeEach(() => {
    mockSolveWithSteps.mockReset();
    mockLimitWithSteps.mockReset();
  });

  it('resolves a ruleId-tagged step through solver.stepRules, not the engine English text', async () => {
    const user = userEvent.setup();
    mockSolveWithSteps.mockReturnValue({
      problem: '2*x + 3 = 7',
      problemType: 'Equation',
      steps: [
        {
          stepNumber: 1,
          description: 'ENGINE FALLBACK TITLE (should not render)',
          explanation: 'ENGINE FALLBACK DETAIL (should not render)',
          operation: 'Divide',
          category: 'Isolation',
          latex: 'x = 2',
          ruleId: 'linear.divide',
          params: { a: '2', variable: 'x', solution: '2' },
          to: null,
        },
      ],
      answer: { kind: 'set', roots: [{ value: 2, multiplicity: 1 }], complete: true },
      timeMs: 1,
    });

    render(<SolverPanel />);
    // The mocked answer is right for this equation, so the receipt is not refuted and its steps show.
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: '2*x + 3 = 7' },
    });
    // Default mode is "equation"; the Solve button is named by its visible
    // "Show Steps" text and described by `${meta.label}: ${input}`.
    const solveButton = screen.getByRole('button', { name: 'Show Steps' });
    expect(solveButton).toHaveAccessibleDescription(/^solve equation: /i);
    await user.click(solveButton);

    // en.json solver.stepRules.linear.divide.title (no placeholders).
    await waitFor(() => {
      expect(screen.getByText('Divide by the coefficient')).toBeInTheDocument();
    });
    // ICU-interpolated detail is auto-expanded (single step = last step).
    expect(
      screen.getByText('Dividing both sides by 2 isolates x, giving x = 2.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/ENGINE FALLBACK/)).not.toBeInTheDocument();
  });

  it('falls back to the engine English text when no translation exists for the ruleId', async () => {
    const user = userEvent.setup();
    mockSolveWithSteps.mockReturnValue({
      problem: '2*x + 3 = 7',
      problemType: 'Equation',
      steps: [
        {
          stepNumber: 1,
          description: 'Untranslated engine description',
          explanation: 'Untranslated engine explanation',
          operation: 'Mystery',
          category: 'TotallyUnknownCategory',
          latex: 'x = 2',
          ruleId: 'linear.totallyMadeUpRuleThatDoesNotExist',
          params: {},
          to: null,
        },
      ],
      answer: { kind: 'set', roots: [{ value: 2, multiplicity: 1 }], complete: true },
      timeMs: 1,
    });

    render(<SolverPanel />);
    // The mocked answer is right for this equation, so the receipt is not refuted and its steps show.
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: '2*x + 3 = 7' },
    });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));

    await waitFor(() => {
      expect(screen.getByText('Untranslated engine description')).toBeInTheDocument();
    });
    expect(screen.getByText('Untranslated engine explanation')).toBeInTheDocument();

    // Category badge gracefully falls back to the generic "Step" label when
    // neither CATEGORY_STYLES nor solver.stepCategories recognizes the id.
    expect(screen.getByText('Step')).toBeInTheDocument();
  });
});

describe('SolverPanel — async hygiene', () => {
  const solved = {
    problem: '2*x + 3 = 7',
    problemType: 'Equation',
    steps: [
      {
        stepNumber: 1,
        description: 'Only step',
        explanation: 'Detail',
        operation: 'Divide',
        category: 'Isolation',
        latex: 'x = 2',
        to: null,
      },
    ],
    answer: { kind: 'set', roots: [{ value: 2, multiplicity: 1 }], complete: true },
    timeMs: 1,
  };

  beforeEach(() => {
    mockSolveWithSteps.mockReset();
    mockLimitWithSteps.mockReset();
    mockSolveWithSteps.mockReturnValue(solved);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('drops the result of a solve that a tab switch superseded', async () => {
    render(<SolverPanel />);
    // The engine loads asynchronously, so the tab switch lands before the solve resolves.
    fireEvent.click(screen.getByRole('button', { name: 'Show Steps' }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: /simplify/i }), { button: 0 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByRole('region', { name: 'Step-by-step solution' })).not.toBeInTheDocument();
  });

  it('never commits the result beside a busy "Computing…" button', async () => {
    const user = userEvent.setup();
    // Profiler's onRender runs in every commit of the panel, so this sees each committed DOM state,
    // not only the ones a later query happens to catch.
    const torn: string[] = [];
    const onRender = () => {
      const shown = document.querySelector('[aria-label="Step-by-step solution"]') !== null;
      const busy = document.querySelector('button[aria-busy="true"]');
      if (shown && busy !== null) torn.push(busy.textContent ?? '');
    };
    render(
      <Profiler id="solver-panel" onRender={onRender}>
        <SolverPanel />
      </Profiler>,
    );
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: '2*x + 3 = 7' },
    });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));
    await screen.findByRole('region', { name: 'Step-by-step solution' });
    await screen.findByRole('button', { name: 'Show Steps' });
    expect(torn).toEqual([]);
  });

  it('gives no MathRenderer a raw-TeX aria-label', async () => {
    const user = userEvent.setup();
    // The limit tab's final answer is the last step's TeX, so it carries a backslash.
    mockLimitWithSteps.mockReturnValue({
      ...solved,
      steps: [{ ...solved.steps[0], latex: String.raw`\lim_{x \to 0} \frac{\sin x}{x} = 1` }],
    });
    const { container } = render(<SolverPanel />);
    await user.click(screen.getByRole('tab', { name: /limit/i }));
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));
    await screen.findByRole('region', { name: 'Step-by-step solution' });
    const labelled = [...container.querySelectorAll('[aria-label]')].map(
      (el) => el.getAttribute('aria-label') ?? '',
    );
    expect(labelled.length).toBeGreaterThan(0);
    expect(labelled.filter((label) => label.includes('\\'))).toEqual([]);
  });

  it('leaves no copy-feedback timer behind when the panel unmounts', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const view = render(<SolverPanel />);
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: '2*x + 3 = 7' },
    });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));
    const copy = await screen.findByRole('button', { name: 'Copy final answer to clipboard' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('drops the copied check mark when Activity hides the panel within two seconds', async () => {
    const Route = ({ mode }: { mode: 'visible' | 'hidden' }) => (
      <Activity mode={mode}>
        <SolverPanel />
      </Activity>
    );
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const view = render(<Route mode="visible" />);
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: '2*x + 3 = 7' },
    });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));
    const copy = await screen.findByRole('button', { name: 'Copy final answer to clipboard' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(copy.querySelector('.lucide-check')).not.toBeNull();
    await act(async () => {
      view.rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      view.rerender(<Route mode="visible" />);
    });
    expect(
      screen
        .getByRole('button', { name: 'Copy final answer to clipboard' })
        .querySelector('.lucide-check'),
    ).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('SolverPanel — equation final answer follows the SolveResult kind', () => {
  const equationWith = (answer: unknown) => ({
    problem: '0*x = 0',
    problemType: 'Equation',
    steps: [
      {
        stepNumber: 1,
        description: 'Only step',
        explanation: 'Detail',
        operation: 'Final Answer',
        category: 'FinalAnswer',
        latex: 'x',
        to: null,
      },
    ],
    answer,
    timeMs: 1,
  });

  beforeEach(() => {
    mockSolveWithSteps.mockReset();
  });

  it.each([
    [{ kind: 'allReals' }, String.raw`x \in \mathbb{R}`, '0*x = 0'],
    [{ kind: 'none' }, String.raw`\text{No solutions found}`, 'x^2 + 1 = 0'],
    [
      { kind: 'set', roots: [], complete: false },
      String.raw`\text{No solutions found}`,
      'x^2 + 1 = 0',
    ],
    [
      {
        kind: 'set',
        roots: [
          { value: 1, multiplicity: 1 },
          { value: 3, multiplicity: 1 },
        ],
        complete: false,
      },
      String.raw`x = 1 \;,\quad x = 3`,
      '(x - 1)*(x - 3)*sin(x) = 0',
    ],
  ])('renders %j as %s', async (answer, expected, equation) => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    mockSolveWithSteps.mockReturnValue(equationWith(answer));
    render(<SolverPanel />);
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: equation },
    });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));
    const copy = await screen.findByRole('button', { name: 'Copy final answer to clipboard' });
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(writeText).toHaveBeenCalledWith(expected);
  });
});

describe('SolverPanel — root receipts (S1, P4, P5, P7, P15)', () => {
  beforeEach(() => {
    mockSolveWithSteps.mockReset();
    mockLimitWithSteps.mockReset();
  });

  const finalStep = {
    stepNumber: 1,
    description: 'Final answer',
    explanation: 'Solved.',
    operation: 'Final Answer',
    category: 'FinalAnswer',
    latex: String.raw`x \in \mathbb{R}`,
    to: null,
  };

  async function solve(equation: string, answer: unknown, steps: readonly unknown[] = [finalStep]) {
    const user = userEvent.setup();
    mockSolveWithSteps.mockReturnValue({
      problem: equation,
      problemType: 'Equation',
      steps,
      answer,
      timeMs: 1,
    });
    render(<SolverPanel />);
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: equation },
    });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));
  }

  /**
   * The answer slot's TeX, waited for. The seal and the slot's MathRenderer commit together, but
   * MathRenderer writes KaTeX's output (with the MathML annotation that carries the TeX) in an
   * effect, after its dynamic import of katex resolves, so a wait on the seal does not cover it.
   */
  async function answerTex(): Promise<string> {
    const slot = screen.getByRole('region', { name: 'Final answer' });
    return waitFor(() => {
      const tex = slot.querySelector('annotation')?.textContent;
      if (!tex) throw new Error('the answer slot holds no typeset TeX yet');
      return tex;
    });
  }

  it('refutes an all-reals claim for the cubic: no verified answer, Refuted, no copy', async () => {
    await solve('x^3 - 3*x^2 + 2*x = 0', { kind: 'allReals' });
    await waitFor(() => expect(screen.getByText('No verified answer')).toBeInTheDocument());
    expect(screen.getByRole('status', { name: /Refuted/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Copy final answer to clipboard' }),
    ).not.toBeInTheDocument();
    const slot = screen.getByRole('region', { name: 'Final answer' });
    expect(slot.querySelector('.math-renderer')).toBeNull();
    expect(within(slot).queryByText(/every real/)).not.toBeInTheDocument();
    const details = document.querySelector('details');
    expect(details?.open).toBe(true);
    expect(details?.querySelector('s')).not.toBeNull();
    // P7: the step list drops the FinalAnswer step (the only step here), by role and name.
    expect(screen.getByRole('list', { name: '0 solution steps' })).toBeInTheDocument();
    // The engine's rejected output reaches the receipt, struck through (not only the summary's claim).
    await waitFor(() => expect(details?.querySelector('p > s .math-renderer')).not.toBeNull());
    // No raw LaTeX as text in the answer slot.
    expect(slot.textContent).not.toContain('\\');
    expect(slot.textContent).not.toContain('mathbb');
    // The refuted summary line wraps anywhere, so a 100-digit witness cannot widen the card (N2).
    expect(within(slot).getByText('At x = -1 the two sides differ by -6').className).toContain(
      'wrap-anywhere',
    );
    // Ruling 97: the live region names the verdict and the deciding check, without the witness value.
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'Refuted: A check found a counterexample',
    );
  });

  it('proves the correct roots of the cubic and labels the claim complete', async () => {
    await solve('x^3 - 3*x^2 + 2*x = 0', {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    });
    await waitFor(() => expect(screen.getByRole('status', { name: /Proved/ })).toBeInTheDocument());
    // Ruling 97, strict: the verdict word, the localized separator, the deciding check's sentence.
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'Proved: Proved by exact computation',
    );
    expect(screen.getByText('All real solutions')).toBeInTheDocument();
    expect(screen.queryByText('No verified answer')).not.toBeInTheDocument();
    const { verifyRoots } = await import('@nextcalc/math-engine/verify');
    expect(vi.mocked(verifyRoots)).toHaveBeenCalledWith(
      expect.any(String),
      'x',
      expect.objectContaining({ kind: 'set' }),
      { budgetMs: 40 },
    );
    expect(
      screen.getByRole('button', { name: 'Copy final answer to clipboard' }),
    ).toBeInTheDocument();
  });

  it('never shows the previous receipt after a new solve', async () => {
    const user = userEvent.setup();
    await solve('x^3 - 3*x^2 + 2*x = 0', {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    });
    await waitFor(() => expect(screen.getByRole('status', { name: /Proved/ })).toBeInTheDocument());
    mockSolveWithSteps.mockReturnValue({
      problem: 'x^3 - 3*x^2 + 2*x = 0',
      problemType: 'Equation',
      steps: [finalStep],
      answer: { kind: 'allReals' },
      timeMs: 1,
    });
    // findByRole retries until the button reads "Show Steps"; the result now commits with isPending false, so the first lookup finds it.
    await user.click(await screen.findByRole('button', { name: 'Show Steps' }));
    await waitFor(() => expect(screen.getByText('No verified answer')).toBeInTheDocument());
    expect(screen.queryByRole('status', { name: /Proved/ })).not.toBeInTheDocument();
    // A new receipt starts from its own default: the refuted one opens (receipt identity keys the view).
    expect(document.querySelector('details')?.open).toBe(true);
  });

  it('shows the certified decimals and only certified multiplicities (3.6.1, row 8)', async () => {
    const user = userEvent.setup();
    await solve('x^3 - 4*x^2 + 5*x - 2 = 0', {
      kind: 'set',
      // The solver states multiplicity 3 for 2; only the double root 1 is certified with its multiplicity.
      roots: [
        { value: 1, multiplicity: 2 },
        { value: 2, multiplicity: 3 },
      ],
      complete: true,
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const copy = await screen.findByRole('button', { name: 'Copy final answer to clipboard' });
    await user.click(copy);
    expect(writeText).toHaveBeenCalledWith(
      String.raw`x = 1.0000000 \; (\text{multiplicity } 2) \;,\quad x = 2.00000000`,
    );
  });

  it('claims nothing for an empty incomplete set: no "Solutions found" label (ruling 96)', async () => {
    await solve('e^x = -1', { kind: 'set', roots: [], complete: false });
    await waitFor(() =>
      expect(screen.getByRole('status', { name: /Not checked/ })).toBeInTheDocument(),
    );
    expect(screen.queryByText('Solutions found')).not.toBeInTheDocument();
    expect(document.querySelector('details')?.textContent).not.toContain('Solutions found');
  });

  it('clears the answer, seal, receipt and live region when the variable changes (ruling 95)', async () => {
    const user = userEvent.setup();
    await solve('x^3 - 3*x^2 + 2*x = 0', {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    });
    await waitFor(() => expect(screen.getByRole('status', { name: /Proved/ })).toBeInTheDocument());
    await user.click(screen.getByRole('combobox', { name: 'Variable to solve for' }));
    await user.click(await screen.findByRole('option', { name: 'y' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Final answer' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(document.querySelector('details')).toBeNull();
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe('');
  });

  it('labels an incomplete non-polynomial answer "Solutions found" and names its check (acceptance 9, P5)', async () => {
    await solve('sin(x) = 0', { kind: 'set', roots: [{ value: 0 }], complete: false });
    await waitFor(() => expect(screen.getByText('Solutions found')).toBeInTheDocument());
    expect(screen.getByRole('status', { name: /Checked/ })).toBeInTheDocument();
    expect(
      screen.getByText('Each claimed value satisfies the equation within rounding'),
    ).toBeInTheDocument();
  });

  it('keeps the sign of a pure-imaginary root in the answer slot (WL-1, P15)', async () => {
    await solve('x^2 + 1 = 0', {
      kind: 'set',
      roots: [{ value: { real: 0, imag: 1 } }, { value: { real: 0, imag: -1 } }],
      complete: true,
    });
    await waitFor(() =>
      expect(screen.getByRole('status', { name: /Checked/ })).toBeInTheDocument(),
    );
    // P15: the complete-complex label is shown beside the seal.
    expect(screen.getByText('All solutions, complex included')).toBeInTheDocument();
    expect(await answerTex()).toContain(String.raw`x = 1i \;,\quad x = -1i`);
  });

  it('shows no derivation step of a refuted answer (WL-2, ruling 45 a, P7)', async () => {
    await solve(
      'x^4 - 4*x^3 + 6*x^2 - 4*x + 1 = 0',
      {
        kind: 'set',
        roots: [{ value: 0.999886960110829 }, { value: 1 }, { value: 1.0001219921556208 }],
        complete: false,
      },
      [
        {
          stepNumber: 1,
          description: 'Apply Newton-Raphson iteration',
          explanation: 'Iterate.',
          operation: 'Formula',
          category: 'Formula',
          latex: String.raw`x_{n+1} = x_n - \frac{f(x_n)}{f'(x_n)}`,
          to: null,
        },
        {
          stepNumber: 2,
          description: 'Converge to a solution',
          explanation: 'The iteration converged.',
          operation: 'Evaluation',
          category: 'Evaluate',
          latex: String.raw`x = 0.999887, \quad x = 1, \quad x = 1.000122`,
          to: null,
        },
        { ...finalStep, stepNumber: 3, latex: String.raw`x = 0.999887, \quad x = 1` },
      ],
    );
    await waitFor(() =>
      expect(screen.getByRole('status', { name: /Refuted/ })).toBeInTheDocument(),
    );
    expect(screen.getByRole('list', { name: '0 solution steps' })).toBeInTheDocument();
    // No step to expand or collapse, so no toggle (RW-1).
    expect(screen.queryByRole('button', { name: /^(Expand|Collapse) all steps$/ })).toBeNull();
    const details = document.querySelector('details');
    expect(details).not.toBeNull();
    // Wait for the receipt's struck-through output to be typeset, so the reads below are not
    // vacuous: every MathRenderer of this commit writes its TeX on the same katex promise.
    await waitFor(() => expect(details?.querySelector('annotation')).not.toBeNull());
    const outside = [...document.querySelectorAll('*')].filter(
      (el) =>
        details?.contains(el) !== true &&
        el.tagName !== 'BODY' &&
        el.tagName !== 'HTML' &&
        (el.textContent ?? '').includes('0.999887') &&
        el.children.length === 0,
    );
    expect(outside).toEqual([]);
    expect(
      [...document.querySelectorAll('annotation')].filter(
        (a) => details?.contains(a) !== true && (a.textContent ?? '').includes('0.999887'),
      ),
    ).toEqual([]);
  });

  it('typesets an exponent-form root as a power of ten (WL-4, ruling 45 c)', async () => {
    await solve('x - 1.2345678901234567e99 = 0', {
      kind: 'set',
      roots: [{ value: 1.2345678901234567e99 }],
      complete: true,
    });
    await waitFor(() => expect(screen.getByRole('status', { name: /Proved/ })).toBeInTheDocument());
    const slot = screen.getByRole('region', { name: 'Final answer' });
    const tex = await answerTex();
    expect(tex).toContain(String.raw`\times 10^{99}`);
    expect(tex).not.toMatch(/\de[+-]?\d/);
    expect(slot.textContent).not.toMatch(/\de[+-]?\d/);
  });

  it('typesets an exponent-form root of a checked answer as a power of ten (WL-4)', async () => {
    await solve('ln(x) = ln(10^100)', { kind: 'set', roots: [{ value: 1e100 }], complete: false });
    await waitFor(() =>
      expect(screen.getByRole('status', { name: /Checked/ })).toBeInTheDocument(),
    );
    expect(await answerTex()).toContain(String.raw`x = 1 \times 10^{100}`);
  });

  it('joins the live-region verdict and sentence with the localized separator (WL-6)', async () => {
    catalogue.separator = '　：';
    try {
      await solve('x^3 - 3*x^2 + 2*x = 0', {
        kind: 'set',
        roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
        complete: true,
      });
      await waitFor(() =>
        expect(screen.getByRole('status', { name: /Proved/ })).toBeInTheDocument(),
      );
      expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
        'Proved　：Proved by exact computation',
      );
    } finally {
      catalogue.separator = undefined;
    }
  });

  it('names the point count of a sampled all-reals pass in the seal (P5)', async () => {
    await solve('sin(x)^2 + cos(x)^2 = 1', { kind: 'allReals' });
    // The test translator does not evaluate ICU plurals, so the suffix reads as its template.
    await waitFor(() =>
      expect(screen.getByRole('status', { name: /^Checked · .*# points/ })).toBeInTheDocument(),
    );
  });
});
