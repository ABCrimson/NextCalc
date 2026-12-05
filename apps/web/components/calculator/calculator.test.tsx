/**
 * Component tests for Calculator
 * Tests user interactions, state management, and accessibility
 */

import { type EvaluationContext, evaluate } from '@nextcalc/math-engine';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCalculatorStore, useCalculatorStore } from '@/lib/stores/calculator-store';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { Calculator } from './calculator';

// The URL the calculator restores share params from; each test may replace it.
const searchParamsRef = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => searchParamsRef.current,
  usePathname: () => '/',
}));

// Mock ShareButton to avoid needing ApolloProvider in tests
vi.mock('./share-button', () => ({
  ShareButton: () => null,
}));

// Run the real math engine in-thread instead of the Web Worker, so the tests
// see the same results (and the same evaluation context) the worker would.
vi.mock('@/lib/workers/compute-manager', () => ({
  getComputeManager: () => ({
    evaluate: async (expr: string, context?: EvaluationContext) => {
      const result = evaluate(expr, context);
      if (!result.success) throw result.error;
      return result.value;
    },
  }),
}));

// The calculator renders through the shipped English catalogue, so every
// accessible name below is the one users hear.
vi.unmock('next-intl');

// Accessible names of the display parts: "Current expression" and
// "Calculator display".
const EXPRESSION_LABEL = /^(current )?expression$/i;
const DISPLAY_LABEL = /^(calculator )?display$/i;

/** Clicks the keys whose accessible names are given, in order. */
async function press(user: ReturnType<typeof userEvent.setup>, ...names: (string | RegExp)[]) {
  for (const name of names) {
    await user.click(screen.getByRole('button', { name }));
  }
}

/** Reads the numeric value shown in the result element, without grouping separators. */
function shownResult(): number {
  return Number(screen.getByRole('group', { name: /^result/i }).textContent?.replace(/,/g, ''));
}

describe('Calculator Component', () => {
  beforeEach(() => {
    // Clear localStorage before each test
    localStorage.clear();
    // Reset Zustand store state
    resetCalculatorStore();
    searchParamsRef.current = new URLSearchParams();
  });

  it('renders calculator components', () => {
    renderWithIntl(<Calculator />);

    // Check that main components are present
    expect(screen.getByRole('region', { name: DISPLAY_LABEL })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /calculator keyboard/i })).toBeInTheDocument();
  });

  it('handles number input', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    // Click number buttons — digit aria-labels are just the digit
    const button2 = screen.getByRole('button', { name: '2' });
    await user.click(button2);

    // Verify display updates
    await waitFor(() => {
      expect(screen.getByLabelText(EXPRESSION_LABEL)).toHaveTextContent('2');
    });
  });

  it('performs basic arithmetic calculation', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    // Input: 2 + 2
    await user.click(screen.getByRole('button', { name: '2' }));
    await user.click(screen.getByRole('button', { name: /plus/i }));
    await user.click(screen.getByRole('button', { name: '2' }));
    await user.click(screen.getByRole('button', { name: /equals/i }));

    // Wait for calculation result
    await waitFor(
      () => {
        const resultElement = screen.getByLabelText(/result:/i);
        expect(resultElement).toHaveTextContent('4');
      },
      { timeout: 3000 },
    );
  });

  it('clears calculator when C button is pressed', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    // Input some numbers
    await user.click(screen.getByRole('button', { name: '5' }));
    await user.click(screen.getByRole('button', { name: '6' }));

    // Click clear button
    await user.click(screen.getByRole('button', { name: /clear all/i }));

    // Verify display is cleared
    await waitFor(() => {
      const expressionElement = screen.getByLabelText(EXPRESSION_LABEL);
      expect(expressionElement.textContent).toBe('\u00A0');
    });
  });

  it('handles keyboard input', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    // Type using keyboard
    await user.keyboard('5+3');

    await waitFor(() => {
      expect(screen.getByLabelText(EXPRESSION_LABEL)).toHaveTextContent('5+3');
    });
  });

  it('handles Enter key for evaluation', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    // Type expression and press Enter - use button clicks for reliable input
    await user.click(screen.getByRole('button', { name: '1' }));
    await user.click(screen.getByRole('button', { name: '0' }));
    await user.click(screen.getByRole('button', { name: /multiply/i }));
    await user.click(screen.getByRole('button', { name: '5' }));
    await user.keyboard('{Enter}');

    // Wait for result
    await waitFor(
      () => {
        const resultElement = screen.getByLabelText(/result:/i);
        expect(resultElement).toHaveTextContent('50');
      },
      { timeout: 3000 },
    );
  });

  it('shows pending state during calculation', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    // Input and evaluate
    await user.click(screen.getByRole('button', { name: '2' }));
    await user.click(screen.getByRole('button', { name: /equals/i }));

    // The evaluation settles on the entered value and the busy flag drops.
    await waitFor(() => expect(shownResult()).toBe(2));
    expect(screen.getByRole('group', { name: /^result/i })).toHaveAttribute('aria-busy', 'false');
  });

  it('has proper ARIA labels for accessibility', () => {
    renderWithIntl(<Calculator />);

    // Check for important ARIA labels
    expect(screen.getByRole('region', { name: DISPLAY_LABEL })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /calculator keyboard/i })).toBeInTheDocument();
    // Multiple status elements exist (sr-only live region, expression, result)
    const statusElements = screen.getAllByRole('status');
    expect(statusElements.length).toBeGreaterThan(0);
  });

  it('handles special functions', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    // The sin key's name is its face text followed by its description.
    await user.click(screen.getByRole('button', { name: /^sin, sine$/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(EXPRESSION_LABEL)).toHaveTextContent('sin');
    });
  });

  it('puts every key in the tab order as a native button inside labelled groups', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    const keyboard = screen.getByRole('group', { name: /calculator keyboard/i });
    expect(keyboard).toHaveAccessibleDescription(/scientific calculator keyboard active/i);
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
    expect(screen.queryByRole('gridcell')).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: /utility controls/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /scientific functions/i })).toBeInTheDocument();
    // Native buttons carry no explicit tabindex: Tab alone reaches each of them.
    for (const key of within(keyboard).getAllByRole('button')) {
      expect(key).not.toHaveAttribute('tabindex');
      expect(key).not.toHaveAttribute('role');
    }

    // The first Tab stop inside the keyboard is its first enabled button.
    const first = within(keyboard)
      .getAllByRole('button')
      .find((key) => !(key as HTMLButtonElement).disabled);
    first?.focus();
    await user.tab();
    expect(document.activeElement?.tagName).toBe('BUTTON');
    expect(keyboard).toContainElement(document.activeElement as HTMLElement);
  });

  it('keeps the keys enabled while an evaluation runs, so typing is never lost', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    await press(user, '5', /equals/i);
    useCalculatorStore.setState({ status: 'evaluating' });

    await waitFor(() =>
      expect(screen.getByRole('group', { name: /^(result|no ?result)/i })).toHaveAttribute(
        'aria-busy',
        'true',
      ),
    );
    expect(screen.getByRole('button', { name: '2' })).toBeEnabled();
  });

  it('shows an error for an invalid expression and clears it with the clear key', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    await press(user, /plus/i, /equals/i);

    await waitFor(() => expect(useCalculatorStore.getState().status).toBe('error'));
    expect(useCalculatorStore.getState().state.result).toBeNull();
    expect(screen.getByRole('group', { name: /^result/i })).toHaveTextContent(en.common.error);

    await press(user, /clear all/i);
    expect(useCalculatorStore.getState().status).toBe('idle');
    expect(screen.getByRole('group', { name: /^(result|no ?result)/i })).not.toHaveTextContent(
      en.common.error,
    );
  });

  it('evaluates trig in degrees while the DEG indicator is shown', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    // Default angle mode is DEG: sin(30°) = 1/2 (radians would give -0.988)
    await press(user, /^sin, sine$/i, '3', '0', ')', /equals/i);

    await waitFor(() => expect(shownResult()).toBeCloseTo(0.5, 10));
  });

  it('evaluates trig in radians after toggling to RAD', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    await press(user, /angle mode: degrees/i, /^sin, sine$/i, '3', '0', ')', /equals/i);

    // sin(30 rad) = -0.98803162409...
    await waitFor(() => expect(shownResult()).toBeCloseTo(Math.sin(30), 6));
  });

  it('computes a base-10 logarithm with the log key', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    await press(user, /base-10 logarithm/i, '1', '0', '0', ')', /equals/i);

    await waitFor(() => expect(shownResult()).toBe(2));
  });

  it('computes combinations with the nCr key', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    await press(user, /combinations/i, '5', ',', '2', ')', /equals/i);

    // C(5, 2) = 10
    await waitFor(() => expect(shownResult()).toBe(10));
  });

  // One key sequence per SCIENTIFIC_ROW key, in the default DEG mode, each
  // checked against its closed form.
  it.each<[string, (string | RegExp)[], number]>([
    ['sine: sin(30°) = 1/2', [/^sin, sine$/i, '3', '0', ')'], 0.5],
    ['cosine: cos(60°) = 1/2', [/^cos, cosine$/i, '6', '0', ')'], 0.5],
    ['tangent: tan(45°) = 1', [/^tan, tangent$/i, '4', '5', ')'], 1],
    ['log: log10(1000) = 3', [/base-10 logarithm/i, '1', '0', '0', '0', ')'], 3],
    ['ln: ln(e) = 1', [/natural logarithm/i, /euler's number/i, ')'], 1],
    ['exp: exp(1) = e', [/exponential/i, '1', ')'], Math.E],
    ['sqrt: sqrt(9) = 3', [/square root/i, '9', ')'], 3],
    ['square: 7^2 = 49', ['7', /^x², square$/i], 49],
    ['abs: |-5| = 5', [/absolute value/i, /minus/i, '5', ')'], 5],
    ['factorial: 5! = 120', ['5', /factorial/i], 120],
    ['nCr: C(6, 3) = 20', [/combinations/i, '6', ',', '3', ')'], 20],
    ['mod: 7 mod 3 = 1', ['7', /modulo/i, '3'], 1],
  ])('%s', async (_name, keys, expected) => {
    const user = userEvent.setup();
    renderWithIntl(<Calculator />);

    await press(user, ...keys, /equals/i);

    await waitFor(() => expect(shownResult()).toBeCloseTo(expected, 10));
  });

  describe('share link restore', () => {
    it('restores the whole shared expression when no result is shared', async () => {
      searchParamsRef.current = new URLSearchParams({ expr: '2+3*4' });
      renderWithIntl(<Calculator />);

      await waitFor(() =>
        expect(screen.getByLabelText(EXPRESSION_LABEL)).toHaveTextContent('2+3*4'),
      );
    });

    it('restores the shared expression and evaluates it in the shared angle mode', async () => {
      const user = userEvent.setup();
      searchParamsRef.current = new URLSearchParams({ expr: 'sin(30)', angle: 'rad' });
      renderWithIntl(<Calculator />);

      await waitFor(() =>
        expect(screen.getByLabelText(EXPRESSION_LABEL)).toHaveTextContent('sin(30)'),
      );
      await press(user, /equals/i);

      // sin(30 rad) = -0.98803162409...
      await waitFor(() => expect(shownResult()).toBeCloseTo(Math.sin(30), 10));
    });

    it('does not restore again when Activity shows the calculator after a hide', async () => {
      const user = userEvent.setup();
      searchParamsRef.current = new URLSearchParams({ expr: '2+3' });
      const tree = (mode: 'visible' | 'hidden') => (
        <Activity mode={mode}>
          <Calculator />
        </Activity>
      );
      const { rerender } = renderWithIntl(tree('visible'));

      await waitFor(() => expect(screen.getByLabelText(EXPRESSION_LABEL)).toHaveTextContent('2+3'));
      await press(user, '5');
      await waitFor(() =>
        expect(screen.getByLabelText(EXPRESSION_LABEL)).toHaveTextContent('2+35'),
      );

      act(() => rerender(tree('hidden')));
      act(() => rerender(tree('visible')));

      expect(screen.getByLabelText(EXPRESSION_LABEL)).toHaveTextContent('2+35');
    });
  });

  describe('global keyboard listener', () => {
    it('leaves Ctrl/Cmd zoom shortcuts to the browser', async () => {
      const user = userEvent.setup();
      renderWithIntl(<Calculator />);

      await user.keyboard('{Control>}-{/Control}{Control>}0{/Control}{Meta>}={/Meta}');
      await user.keyboard('{Alt>}5{/Alt}');

      expect(screen.getByLabelText(EXPRESSION_LABEL).textContent).toBe('\u00A0');
    });

    it('does not take keys typed in an editable element or a dialog', async () => {
      const user = userEvent.setup();
      renderWithIntl(
        <>
          <Calculator />
          <div contentEditable suppressContentEditableWarning data-testid="editor" />
          <select aria-label="unit">
            <option>1</option>
          </select>
          <div role="dialog" aria-label="dialog">
            <button type="button">inside dialog</button>
          </div>
        </>,
      );

      await press(user, '9');
      const expression = () => screen.getByLabelText(EXPRESSION_LABEL);

      await user.click(screen.getByTestId('editor'));
      expect(document.activeElement).toBe(screen.getByTestId('editor'));
      await user.keyboard('12{Backspace}');
      expect(expression()).toHaveTextContent(/^9$/);

      screen.getByRole('combobox', { name: 'unit' }).focus();
      await user.keyboard('3');
      expect(expression()).toHaveTextContent(/^9$/);

      screen.getByRole('button', { name: 'inside dialog' }).focus();
      await user.keyboard('4{Backspace}{Escape}');
      expect(expression()).toHaveTextContent(/^9$/);
    });

    it('does not evaluate on Enter when focus is on a control outside the keypad', async () => {
      const user = userEvent.setup();
      const onOutside = vi.fn();
      renderWithIntl(
        <>
          <Calculator />
          <button type="button" onClick={onOutside}>
            outside
          </button>
        </>,
      );

      await press(user, '6', /multiply/i, '7');
      screen.getByRole('button', { name: 'outside' }).focus();
      await user.keyboard('{Enter}');

      // Enter activates the focused button natively and the keypad stays unevaluated.
      expect(onOutside).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText(EXPRESSION_LABEL)).toHaveTextContent('6*7');
      expect(useCalculatorStore.getState().state.result).toBeNull();
    });

    it('evaluates on Enter when the page body has focus', async () => {
      const user = userEvent.setup();
      renderWithIntl(<Calculator />);

      await user.keyboard('6*7');
      (document.activeElement as HTMLElement | null)?.blur();
      await user.keyboard('{Enter}');

      await waitFor(() => expect(shownResult()).toBe(42));
    });
  });
});
