/**
 * Accessibility tests using jest-axe
 *
 * jest-axe runs axe-core's default rule set (WCAG A/AA plus best practices) on
 * the happy-dom tree. happy-dom has no layout, so `color-contrast` cannot be
 * evaluated here; contrast is checked on real rendering by the Playwright axe
 * specs (e2e/accessibility.spec.ts).
 */

import { render } from '@testing-library/react';
import { axe } from 'jest-axe';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Calculator } from '@/components/calculator/calculator';
import { Display } from '@/components/calculator/display';
import { History } from '@/components/calculator/history';
import { Keyboard } from '@/components/calculator/keyboard';
import { resetCalculatorStore } from '@/lib/stores/calculator-store';

// Mock ShareButton to avoid needing ApolloProvider in tests
vi.mock('@/components/calculator/share-button', () => ({
  ShareButton: () => null,
}));

// Mock compute manager
vi.mock('@/lib/workers/compute-manager', () => ({
  getComputeManager: () => ({
    evaluate: vi.fn(async () => 42),
  }),
}));

describe('Accessibility Tests (axe, WCAG A/AA rules)', () => {
  beforeEach(() => {
    localStorage.clear();
    resetCalculatorStore();
  });

  it('Calculator component has no accessibility violations', async () => {
    const { container } = render(<Calculator />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('Display component has no accessibility violations', async () => {
    const { container } = render(<Display expression="2+2" result={4} status="idle" />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('Keyboard component has no accessibility violations', async () => {
    const mockOnInput = vi.fn();
    const { container } = render(<Keyboard onInput={mockOnInput} disabled={false} />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('History component has no accessibility violations', async () => {
    const mockEntries = [
      {
        id: '1',
        expression: '2+2',
        result: '4',
        timestamp: Date.now(),
      },
      {
        id: '2',
        expression: '5*3',
        result: '15',
        timestamp: Date.now(),
      },
    ];

    const { container } = render(<History entries={mockEntries} />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('Display in pending state has no accessibility violations', async () => {
    const { container } = render(<Display expression="2+2" result={null} status="evaluating" />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('Display with LaTeX mode has proper ARIA labels', async () => {
    const { container, getByLabelText } = render(
      <Display expression="sin(x)" result={null} status="idle" />,
    );

    // The expression is labelled with the calc.expression message
    expect(getByLabelText('expression')).toHaveTextContent('sin(x)');

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('Keyboard buttons have proper ARIA roles and labels', () => {
    const mockOnInput = vi.fn();
    const { getAllByRole } = render(<Keyboard onInput={mockOnInput} />);

    const buttons = getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);

    // All keys are native buttons with a non-empty accessible label
    for (const button of buttons) {
      expect(button.tagName).toBe('BUTTON');
      expect(button.getAttribute('aria-label')).toMatch(/\S/);
    }
  });

  it('ARIA live region announces calculator state changes', () => {
    const { getAllByRole } = render(<Calculator />);

    // Should have live regions for screen readers (multiple status elements exist)
    const liveRegions = getAllByRole('status');
    expect(liveRegions.length).toBeGreaterThan(0);

    // Find the sr-only live region with aria-atomic
    const srOnlyLiveRegion = liveRegions.find(
      (el) => el.classList.contains('sr-only') && el.getAttribute('aria-atomic') === 'true',
    );
    expect(srOnlyLiveRegion).toBeInTheDocument();
    expect(srOnlyLiveRegion).toHaveAttribute('aria-live', 'polite');
  });

  it('Disabled buttons have proper ARIA states', () => {
    const mockOnInput = vi.fn();
    const { getAllByRole } = render(<Keyboard onInput={mockOnInput} disabled={true} />);

    const buttons = getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);

    // Native disabled carries the state; no redundant aria-disabled
    for (const button of buttons) {
      expect(button).toBeDisabled();
      expect(button).not.toHaveAttribute('aria-disabled');
    }
  });

  it('Calculator maintains focus management', () => {
    const mockOnInput = vi.fn();
    const { getAllByRole } = render(<Keyboard onInput={mockOnInput} />);

    const buttons = getAllByRole('button');
    const firstButton = buttons[0];

    // Ensure button exists before testing
    if (!firstButton) {
      throw new Error('First button not found');
    }

    // Focus first button
    firstButton.focus();

    // Should have visible focus indicator (focus-visible:outline-ring)
    expect(firstButton).toHaveClass(/focus-visible:outline/);
  });

  it('History items have proper semantic structure', () => {
    const mockEntries = [
      {
        id: '1',
        expression: '10+5',
        result: '15',
        timestamp: Date.now(),
      },
    ];

    const { getByLabelText } = render(<History entries={mockEntries} onSelect={vi.fn()} />);

    // The button is labelled with calc.loadCalculation and its expression and result
    // ("Load calculation: {expression} equals {result}"); the global next-intl mock echoes it.
    const historyButton = getByLabelText('loadCalculation:{"expression":"10+5","result":"15"}');
    expect(historyButton).toBeInTheDocument();
  });

  it('Keyboard is a labelled group of native buttons described by its instructions', () => {
    const mockOnInput = vi.fn();
    const { getByRole, getAllByRole, getByText } = render(<Keyboard onInput={mockOnInput} />);

    const keyboard = getByRole('group', { name: 'Calculator keyboard' });
    const instructions = getByText(/calculator keyboard active/i);
    expect(keyboard).toHaveAttribute('aria-describedby', instructions.id);

    // 7 utility + 12 scientific + 4 rows of 5 numeric/operator keys, every one a native button
    const keys = getAllByRole('button');
    expect(keys).toHaveLength(39);
    for (const key of keys) expect(keyboard).toContainElement(key);
  });

  it('Display has proper region landmarks', () => {
    const { getByRole } = render(<Display expression="5+5" result={10} />);

    // Should have region landmark
    const displayRegion = getByRole('region', { name: 'display' });
    expect(displayRegion).toBeInTheDocument();
  });

  it('Results have proper busy states during calculation', () => {
    const { getByLabelText, rerender } = render(
      <Display expression="2+2" result={null} status="evaluating" />,
    );

    // While evaluating, the result group shows common.calculating and is busy
    // (the global next-intl mock echoes keys and their values)
    expect(getByLabelText('result:{"result":"calculating"}')).toHaveAttribute('aria-busy', 'true');

    // Idle without a result: calc.noResult, not busy
    rerender(<Display expression="2+2" result={null} status="idle" />);
    expect(getByLabelText('noResult')).toHaveAttribute('aria-busy', 'false');
  });

  it('Screen reader instructions are provided', () => {
    const mockOnInput = vi.fn();
    const { container } = render(<Keyboard onInput={mockOnInput} />);

    // Should have screen reader only instructions
    const srOnly = container.querySelector('.sr-only');
    expect(srOnly).toBeInTheDocument();
    expect(srOnly?.textContent).toMatch(/calculator keyboard active/i);
  });
});
