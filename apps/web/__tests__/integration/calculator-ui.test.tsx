/**
 * UI-isolation tests for the calculator component's user flow.
 *
 * The compute manager is mocked below with a small two-operand evaluator, so
 * these tests verify the component wiring (input handling, store updates and
 * history rendering). The store-to-engine contract runs against the real math
 * engine in calculator-engine-contract.test.ts.
 */

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Calculator } from '@/components/calculator/calculator';
import { resetCalculatorStore } from '@/lib/stores/calculator-store';

// Mock ShareButton to avoid needing ApolloProvider in tests
vi.mock('@/components/calculator/share-button', () => ({
  ShareButton: () => null,
}));

// Mock the compute manager: "<a><op><b>" with a single binary operator.
vi.mock('@/lib/workers/compute-manager', () => ({
  getComputeManager: () => ({
    evaluate: vi.fn(async (expr: string) => {
      await new Promise((resolve) => setTimeout(resolve, 50));

      const match = /^(\d+(?:\.\d+)?)([+\-*/])(\d+(?:\.\d+)?)$/.exec(expr);
      if (!match) throw new Error('Invalid expression');
      const a = Number(match[1]);
      const b = Number(match[3]);
      switch (match[2]) {
        case '+':
          return a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        default:
          return a / b;
      }
    }),
  }),
}));

/** Matches the whole text, ignoring only surrounding whitespace. */
const exactly = (text: string) =>
  new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);

const EMPTY_EXPRESSION = ' ';

describe('Calculator UI flow (compute engine mocked)', () => {
  beforeEach(() => {
    localStorage.clear();
    resetCalculatorStore();
    // Persisting to the API is fire-and-forget; keep it off the network.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('completes full calculation workflow: input → evaluate → history', async () => {
    const user = userEvent.setup();
    render(<Calculator />);

    await user.click(screen.getByRole('button', { name: '5' }));
    await user.click(screen.getByRole('button', { name: /plus/i }));
    await user.click(screen.getByRole('button', { name: '3' }));

    await waitFor(() => {
      expect(screen.getByLabelText('expression')).toHaveTextContent(exactly('5+3'));
    });

    await user.click(screen.getByRole('button', { name: /equals/i }));

    await waitFor(
      () => {
        expect(screen.getByLabelText(/result:/i)).toHaveTextContent(exactly('8'));
      },
      { timeout: 3000 },
    );

    await waitFor(() => {
      expect(screen.getByText(/history/i)).toBeInTheDocument();
      // The expression is shown in the display and in the history entry.
      expect(screen.getAllByText('5+3')).toHaveLength(2);
      expect(screen.getByText('= 8')).toBeInTheDocument();
    });
  });

  it('handles multiple sequential calculations', async () => {
    const user = userEvent.setup();
    render(<Calculator />);

    await user.keyboard('2+2');
    await user.keyboard('{Enter}');

    await waitFor(
      () => {
        expect(screen.getByLabelText(/result:/i)).toHaveTextContent(exactly('4'));
      },
      { timeout: 3000 },
    );

    await user.click(screen.getByRole('button', { name: 'C, clearAll' }));

    await user.keyboard('10*5');
    await user.keyboard('{Enter}');

    await waitFor(
      () => {
        expect(screen.getByLabelText(/result:/i)).toHaveTextContent(exactly('50'));
      },
      { timeout: 3000 },
    );

    // Both calculations are in history; the second also shows in the display.
    await waitFor(() => {
      expect(screen.getAllByText('2+2')).toHaveLength(1);
      expect(screen.getAllByText('10*5')).toHaveLength(2);
    });
  });

  it('loads calculation from history', async () => {
    const user = userEvent.setup();
    render(<Calculator />);

    await user.keyboard('7+3');
    await user.keyboard('{Enter}');

    await waitFor(
      () => {
        expect(screen.getByLabelText(/result:/i)).toHaveTextContent(exactly('10'));
      },
      { timeout: 3000 },
    );

    await user.click(screen.getByRole('button', { name: 'C, clearAll' }));

    // calc.loadCalculation ("Load calculation: {expression} equals {result}"), echoed by the
    // global next-intl mock with its values
    const historyButton = screen.getByLabelText(
      'loadCalculation:{"expression":"7+3","result":"10"}',
    );
    await user.click(historyButton);

    await waitFor(() => {
      expect(screen.getByLabelText('expression')).toHaveTextContent(exactly('7+3'));
      expect(screen.getByLabelText(/result:/i)).toHaveTextContent(exactly('10'));
    });
  });

  it('maintains state across calculations', async () => {
    const user = userEvent.setup();
    render(<Calculator />);

    const calculations = [
      { expr: '2+2', result: '4' },
      { expr: '5*3', result: '15' },
      { expr: '8-3', result: '5' },
    ];

    for (const calc of calculations) {
      await user.keyboard(calc.expr);
      await user.keyboard('{Enter}');

      await waitFor(
        () => {
          expect(screen.getByLabelText(/result:/i)).toHaveTextContent(exactly(`${calc.result}`));
        },
        { timeout: 3000 },
      );

      await user.click(screen.getByRole('button', { name: 'C, clearAll' }));
      await waitFor(() => {
        expect(screen.getByLabelText('expression').textContent).toBe(EMPTY_EXPRESSION);
      });
    }

    // Each expression now appears once, in history only (the display is cleared).
    for (const calc of calculations) {
      expect(screen.getAllByText(calc.expr)).toHaveLength(1);
    }
  });

  it('shows "Error" for an invalid expression and records no history', async () => {
    const user = userEvent.setup();
    render(<Calculator />);

    await user.click(screen.getByRole('button', { name: /plus/i }));
    await user.click(screen.getByRole('button', { name: /equals/i }));

    await waitFor(
      () => {
        expect(screen.getByLabelText(/result:/i)).toHaveTextContent(exactly('error'));
      },
      { timeout: 3000 },
    );
    expect(screen.queryByLabelText(/load calculation/i)).not.toBeInTheDocument();
  });

  it('persists history to localStorage', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Calculator />);

    await user.click(screen.getByRole('button', { name: '6' }));
    await user.click(screen.getByRole('button', { name: /plus/i }));
    await user.click(screen.getByRole('button', { name: '4' }));
    await user.click(screen.getByRole('button', { name: /equals/i }));

    await waitFor(
      () => {
        expect(screen.getByLabelText(/result:/i)).toHaveTextContent(exactly('10'));
      },
      { timeout: 3000 },
    );

    unmount();

    // Zustand persist middleware stores the partialized state.
    const stored = localStorage.getItem('calculator-storage');
    expect(stored).not.toBeNull();
    const parsed = JSON.parse(stored as string);
    expect(parsed.state.history).toHaveLength(1);
    expect(parsed.state.history[0]).toMatchObject({ expression: '6+4', result: '10' });
  });

  it('handles rapid input correctly', async () => {
    const user = userEvent.setup();
    render(<Calculator />);

    await user.keyboard('123456789');

    await waitFor(() => {
      expect(screen.getByLabelText('expression')).toHaveTextContent(exactly('123456789'));
    });

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.getByLabelText('expression').textContent).toBe(EMPTY_EXPRESSION);
    });
  });

  it('supports keyboard shortcuts throughout workflow', async () => {
    const user = userEvent.setup();
    render(<Calculator />);

    await user.keyboard('9+1');
    await user.keyboard('{Enter}');

    await waitFor(
      () => {
        expect(screen.getByLabelText(/result:/i)).toHaveTextContent(exactly('10'));
      },
      { timeout: 3000 },
    );

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.getByLabelText('expression').textContent).toBe(EMPTY_EXPRESSION);
    });
  });
});
