/**
 * SymbolicPanel against the real math engine: the "Show Steps" solution is
 * computed for the variable the user chose, so it agrees with the quick result.
 * Renders through the real next-intl provider with the panel's own message
 * catalogue (`messages`), so a missing or misnamed key fails the test.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { SymbolicPanel } from './symbolic-panel';
import { duplicateIds, unresolvedReferences } from './test-dom-audit';

vi.unmock('next-intl');

// The analysis panel is a separate component with its own tests; a stub keeps
// this file about the symbolic panel.
vi.mock('@/components/plots/PlotAnalysisPanel', () => ({
  PlotAnalysisPanel: () => <div data-testid="plot-analysis" />,
}));

// KaTeX cannot render in happy-dom's quirks-mode document, so the renderer is a
// stub that exposes the props it receives.
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: (props: { expression: string; ariaLabel?: string }) => (
    <span
      data-testid="math"
      data-expression={props.expression}
      data-has-aria-label={String(props.ariaLabel !== undefined)}
    />
  ),
}));

const messages = {
  symbolicPanel: {
    category: {
      Identification: 'Identify',
      Simplification: 'Simplify',
      Differentiation: 'Differentiate',
      Integration: 'Integrate',
      Rearrangement: 'Rearrange',
      Isolation: 'Isolate',
      Factorization: 'Factor',
      Formula: 'Formula',
      Substitution: 'Substitute',
      Expansion: 'Expand',
      Identity: 'Identity',
      FinalAnswer: 'Answer',
      Evaluation: 'Evaluate',
      Default: 'Step',
    },
    operation: 'Operation: {operation}',
    stepsRegion: 'Step-by-step solution',
    solutionHeading: 'Solution — {count, plural, one {# step} other {# steps}}',
    computedIn: 'Computed in {ms} ms',
    collapseAll: 'Collapse all',
    expandAll: 'Expand all',
    collapseAllLabel: 'Collapse all steps',
    expandAllLabel: 'Expand all steps',
    stepsListLabel: '{count, plural, one {# solution step} other {# solution steps}}',
    finalAnswer: 'Final answer',
    finalAnswerHeading: 'Final Answer',
    copyFinalAnswer: 'Copy final answer to clipboard',
    showSteps: 'Show Steps',
    hideSteps: 'Hide Steps',
    tabDifferentiate: 'Differentiate (d/d{variable})',
    tabIntegrate: 'Integrate (∫d{variable})',
    differentiateInfo:
      'Symbolic differentiation with chain, product, and quotient rules. After computing, the analysis panel below will show intercepts and critical points.',
    integrateInfo:
      'Symbolic integration supports power rule, exponential, logarithmic, trigonometric, and integration by parts. Special functions Si(x) and Ci(x) are returned for sin(x)/x and cos(x)/x respectively. Complex expressions will suggest numerical integration.',
    functionLabel: 'Function f({variable})',
    integrandLabel: 'Integrand f({variable})',
    expressionHelp:
      'Enter a mathematical expression using x, +, -, *, /, ^, sin, cos, tan, exp, ln, sqrt',
    integrandHelp: 'Enter a mathematical expression to integrate',
    withRespectTo: 'With respect to',
    calculating: 'Calculating...',
    calculateDerivative: 'Calculate d/d{variable}',
    calculateIntegral: 'Calculate ∫ d{variable}',
    differentiateFailed: 'Failed to differentiate expression',
    integrateFailed: 'Failed to integrate expression',
    calculationResult: 'Calculation result',
    integrationResult: 'Integration result',
    result: 'Result:',
    analysisNote:
      'Analysis computed over {variable} ∈ [−6, 6]. Scroll into range and re-compute if your function lives on a different domain.',
    exampleExpressions: 'Example Expressions:',
    exampleIntegrands: 'Example Integrands:',
    supportedFunctions: 'Supported Functions',
    group: {
      trigonometric: 'Trigonometric:',
      inverseTrig: 'Inverse Trig:',
      hyperbolic: 'Hyperbolic:',
      exponential: 'Exponential:',
      logarithmic: 'Logarithmic:',
      power: 'Power:',
      other: 'Other:',
      operations: 'Operations:',
    },
    integrateNote:
      'Note: Complex expressions may suggest numerical integration. Division and chain rule patterns have limited support.',
    example: {
      polynomial: 'Polynomial',
      trigonometric: 'Trigonometric',
      exponential: 'Exponential',
      logarithmic: 'Logarithmic',
      productRule: 'Product rule',
      quotientRule: 'Quotient rule',
      chainRule: 'Chain rule',
      polyExp: 'Poly × Exp',
      logTrig: 'Log × Trig',
      radicalChain: 'Radical chain',
      powerRule: 'Power rule',
      ibpXSin: 'IBP: x·sin',
      sineIntegral: 'Sine Integral',
      cosineIntegral: 'Cosine Integral',
      ibpX2Exp: 'IBP: x²·eˣ',
      ibpXLn: 'IBP: x·ln',
      inverseTrig: 'Inverse trig',
    },
  },
};

const renderPanel = () => renderWithIntl(<SymbolicPanel />, { messages });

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

describe('SymbolicPanel — calculate buttons', () => {
  it('names each calculate button by the text it shows (WCAG 2.5.3 Label in Name)', async () => {
    const user = userEvent.setup();
    renderPanel();

    const derivative = screen.getByRole('button', { name: 'Calculate d/dx' });
    expect(derivative).toHaveTextContent('Calculate d/dx');
    expect(derivative).not.toHaveAttribute('aria-label');

    await user.click(screen.getByRole('tab', { name: /^Integrate/ }));
    const integral = screen.getByRole('button', { name: 'Calculate ∫ dx' });
    expect(integral).toHaveTextContent('Calculate ∫ dx');
    expect(integral).not.toHaveAttribute('aria-label');
  });
});

describe('SymbolicPanel — step solution variable', () => {
  it('computes the derivative steps with respect to the chosen variable', async () => {
    solveWithStepsSpy.calls.length = 0;
    renderPanel();

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'x*y' } });
    fireEvent.change(screen.getAllByLabelText('With respect to')[0] as HTMLElement, {
      target: { value: 'y' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate d/dy' }));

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
    renderPanel();
    await user.click(screen.getByRole('tab', { name: /^Integrate/ }));

    fireEvent.change(screen.getByLabelText(/^Integrand f/), { target: { value: 'cos(t)' } });
    fireEvent.change(screen.getByLabelText('With respect to'), { target: { value: 't' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate ∫ dt' }));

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
    renderPanel();

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'x - (x^2 + x)' } });
    await user.click(
      screen.getByRole('button', {
        name: 'Calculate d/dx',
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Show Steps' }));

    await expectFinalAnswerTex(
      String.raw`\frac{d}{dx}\left[x - \left(x^{2} + x\right)\right] = -2x`,
    );
  });

  it('renders the integral statement from the parsed integrand, not the raw input', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('tab', { name: /^Integrate/ }));

    fireEvent.change(screen.getByLabelText(/^Integrand f/), { target: { value: 'x - (x^2 + x)' } });
    await user.click(screen.getByRole('button', { name: 'Calculate ∫ dx' }));
    await user.click(await screen.findByRole('button', { name: 'Show Steps' }));

    await expectFinalAnswerTex(
      String.raw`\int x - \left(x^{2} + x\right) \, dx = -\frac{x^{3}}{3} + C`,
    );
  });
});

describe('SymbolicPanel — results belong to their tab', () => {
  it('does not show a derivative under the Integrate tab', async () => {
    const user = userEvent.setup();
    renderPanel();

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'x^2' } });
    await user.click(screen.getByRole('button', { name: 'Calculate d/dx' }));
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
    renderPanel();
    await user.click(screen.getByRole('tab', { name: /^Integrate/ }));

    fireEvent.change(screen.getByLabelText(/^Integrand f/), { target: { value: 'x^x' } });
    await user.click(screen.getByRole('button', { name: 'Calculate ∫ dx' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /^Differentiate/ }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('SymbolicPanel — variable input', () => {
  it('differentiates with respect to x when the variable field is empty', async () => {
    const user = userEvent.setup();
    renderPanel();

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'x^2' } });
    fireEvent.change(screen.getAllByLabelText('With respect to')[0] as HTMLElement, {
      target: { value: '' },
    });
    await user.click(screen.getByRole('button', { name: 'Calculate d/dx' }));

    const region = await screen.findByRole('region', { name: 'Calculation result' });
    // d/dx x^2 = 2x; with an empty variable the derivative was 0
    expect(region.textContent).toContain('d/dx [x^2] = (2 * x)');
  });

  it('shows the simplified derivative: d/dx sin(x) = cos(x), not (cos(x) * 1)', async () => {
    const user = userEvent.setup();
    renderPanel();

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'sin(x)' } });
    await user.click(screen.getByRole('button', { name: 'Calculate d/dx' }));

    const region = await screen.findByRole('region', { name: 'Calculation result' });
    expect(region.textContent).toContain('d/dx [sin(x)] = cos(x)');
    expect(region.textContent).not.toContain('* 1');
  });

  it('shows the critical-point analysis for a variable other than x', async () => {
    const user = userEvent.setup();
    renderPanel();

    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 't^2' } });
    fireEvent.change(screen.getAllByLabelText('With respect to')[0] as HTMLElement, {
      target: { value: 't' },
    });
    await user.click(screen.getByRole('button', { name: 'Calculate d/dt' }));

    await screen.findByRole('region', { name: 'Calculation result' });
    expect(screen.getByText(/Analysis computed over t ∈/)).toBeInTheDocument();
  });
});

/**
 * The final answer is announced through KaTeX's MathML, so its renderer must
 * get the TeX as the expression and no `ariaLabel` that would replace it.
 */
async function expectFinalAnswerTex(tex: string) {
  const section = await screen.findByRole('region', { name: 'Final answer' });
  const math = await within(section).findByTestId('math');
  expect(math.dataset['hasAriaLabel']).toBe('false');
  expect(math.dataset['expression']).toBe(tex);
}

/**
 * Holds the next dynamic import of the parser until the returned function is
 * called, so a test decides when an in-flight computation finishes.
 */
function holdNextComputation(): () => void {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.resetModules();
  vi.doMock('@nextcalc/math-engine/parser', async (importOriginal) => {
    await gate;
    return importOriginal();
  });
  return release;
}

/** Releases a held computation and lets its dynamic imports and state updates settle. */
async function finish(release: () => void) {
  await act(async () => {
    release();
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
}

describe('SymbolicPanel — stale computations', () => {
  afterEach(() => {
    vi.doUnmock('@nextcalc/math-engine/parser');
    vi.resetModules();
  });

  it('keeps the newest result when an older computation finishes last', async () => {
    renderPanel();
    const input = screen.getByLabelText(/^Function f/);

    fireEvent.change(input, { target: { value: 'x^2' } });
    const releaseOlder = holdNextComputation();
    fireEvent.click(screen.getByRole('button', { name: 'Calculate d/dx' }));

    // Let the older run reach its held parser import before the newer run is armed
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    // Editing the field supersedes the older run and frees the button again
    fireEvent.change(input, { target: { value: 'x^3' } });
    const releaseNewer = holdNextComputation();
    fireEvent.click(await screen.findByRole('button', { name: 'Calculate d/dx' }));

    await finish(releaseNewer);
    const region = await screen.findByRole('region', { name: 'Calculation result' });
    expect(region.textContent).toContain('d/dx [x^3]');

    await finish(releaseOlder);
    // d/dx x^3 carries the exponent 2; the older d/dx x^2 would carry 1
    const shown = screen.getByRole('region', { name: 'Calculation result' }).textContent;
    expect(shown).toContain('(x)^(2)');
    expect(shown).not.toContain('(x)^(1)');
  });

  it('drops the result of a computation the user has edited away from', async () => {
    renderPanel();
    const input = screen.getByLabelText(/^Function f/);

    fireEvent.change(input, { target: { value: 'x^2' } });
    const release = holdNextComputation();
    fireEvent.click(screen.getByRole('button', { name: 'Calculate d/dx' }));
    fireEvent.change(input, { target: { value: 'x^3' } });

    await finish(release);
    expect(screen.queryByRole('region', { name: 'Calculation result' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Calculate d/dx' })).toBeEnabled();
  });
});

describe('SymbolicPanel — copy feedback timer', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function showStepsAndCopy(user: ReturnType<typeof userEvent.setup>) {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(
      screen.getByRole('button', {
        name: 'Calculate d/dx',
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Show Steps' }));
    const copy = await screen.findByRole('button', { name: 'Copy final answer to clipboard' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => {
      fireEvent.click(copy);
    });
    return copy;
  }

  it('leaves no timer behind when the panel unmounts within two seconds', async () => {
    const user = userEvent.setup();
    const view = renderPanel();
    await showStepsAndCopy(user);
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('re-arms a single timer on a second copy', async () => {
    const user = userEvent.setup();
    renderPanel();
    const copy = await showStepsAndCopy(user);
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('drops the copied check when Activity hides the panel within two seconds', async () => {
    const Route = ({ mode }: { mode: 'visible' | 'hidden' }) => (
      <Activity mode={mode}>
        <SymbolicPanel />
      </Activity>
    );
    const user = userEvent.setup();
    const view = renderWithIntl(<Route mode="visible" />, { messages });
    const copy = await showStepsAndCopy(user);
    expect(copy.querySelector('.text-green-500')).not.toBeNull();
    vi.useRealTimers();
    await act(async () => {
      view.rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      view.rerender(<Route mode="visible" />);
    });

    await waitFor(
      () =>
        expect(
          screen
            .getByRole('button', { name: 'Copy final answer to clipboard' })
            .querySelector('.text-green-500'),
        ).toBeNull(),
      { timeout: 500 },
    );
  });
});

describe('SymbolicPanel on a page with another instance', () => {
  it('shares no DOM id and resolves every label, description and control reference inside its own instance', async () => {
    const user = userEvent.setup();
    const { container } = renderWithIntl(
      <>
        <section aria-label="first">
          <SymbolicPanel />
        </section>
        <section aria-label="second">
          <SymbolicPanel />
        </section>
      </>,
      { messages },
    );
    const instances = ['first', 'second'].map((name) => screen.getByRole('region', { name }));
    for (const instance of instances) {
      expect(within(instance).getByLabelText(/^Function f/)).toBeTruthy();
      await user.click(
        within(instance).getByRole('button', {
          name: 'Calculate d/dx',
        }),
      );
      await user.click(await within(instance).findByRole('button', { name: 'Show Steps' }));
      expect(
        within(instance)
          .getByRole('button', { expanded: true, name: /Hide/ })
          .getAttribute('aria-controls'),
      ).toBeTruthy();
    }

    expect(duplicateIds(container)).toEqual([]);
    for (const instance of instances) {
      expect(unresolvedReferences(instance)).toEqual([]);
    }
  });
});
