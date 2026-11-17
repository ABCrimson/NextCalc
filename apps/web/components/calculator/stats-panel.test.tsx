import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StatsPanel } from './stats-panel';
import { duplicateIds, unresolvedReferences, urlReferenceCount } from './test-dom-audit';

/**
 * Mock the math-engine module
 */
vi.mock('@nextcalc/math-engine/stats', () => ({
  mean: (data: number[]) => data.reduce((a, b) => a + b, 0) / data.length,
  median: (data: number[]) => {
    const sorted = [...data].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 0) {
      const left = sorted[mid - 1];
      const right = sorted[mid];
      if (left === undefined || right === undefined) return 0;
      return (left + right) / 2;
    }
    return sorted[mid] ?? 0;
  },
  mode: (data: number[]) => {
    const frequencies = new Map<number, number>();
    let maxFreq = 0;
    for (const val of data) {
      const count = (frequencies.get(val) ?? 0) + 1;
      frequencies.set(val, count);
      maxFreq = Math.max(maxFreq, count);
    }
    if (maxFreq === 1) return [];
    return Array.from(frequencies.entries())
      .filter(([, freq]) => freq === maxFreq)
      .map(([val]) => val)
      .sort((a, b) => a - b);
  },
  variance: (data: number[], sample = true) => {
    const avg = data.reduce((a, b) => a + b, 0) / data.length;
    const sumSq = data.reduce((sum, val) => sum + (val - avg) ** 2, 0);
    return sumSq / (sample ? data.length - 1 : data.length);
  },
  stdDev: (data: number[], sample = true) => {
    const avg = data.reduce((a, b) => a + b, 0) / data.length;
    const sumSq = data.reduce((sum, val) => sum + (val - avg) ** 2, 0);
    const variance = sumSq / (sample ? data.length - 1 : data.length);
    return Math.sqrt(variance);
  },
  range: (data: number[]) => {
    const min = Math.min(...data);
    const max = Math.max(...data);
    return { min, max, range: max - min };
  },
  quartiles: (data: number[]) => {
    const sorted = [...data].sort((a, b) => a - b);
    const percentile = (arr: number[], p: number) => {
      const index = (arr.length - 1) * p;
      const lower = Math.floor(index);
      const upper = Math.ceil(index);
      const weight = index - lower;
      const lowerVal = arr[lower];
      const upperVal = arr[upper];
      if (lowerVal === undefined || upperVal === undefined) return 0;
      return lowerVal * (1 - weight) + upperVal * weight;
    };
    return {
      q1: percentile(sorted, 0.25),
      q2: percentile(sorted, 0.5),
      q3: percentile(sorted, 0.75),
      iqr: percentile(sorted, 0.75) - percentile(sorted, 0.25),
    };
  },
  linearRegression: (x: number[], y: number[]) => {
    const n = x.length;
    const xMean = x.reduce((a, b) => a + b, 0) / n;
    const yMean = y.reduce((a, b) => a + b, 0) / n;
    let num = 0,
      den = 0;
    for (let i = 0; i < n; i++) {
      const xi = x[i];
      const yi = y[i];
      if (xi === undefined || yi === undefined) continue;
      num += (xi - xMean) * (yi - yMean);
      den += (xi - xMean) ** 2;
    }
    const slope = num / den;
    const intercept = yMean - slope * xMean;
    const yPred = x.map((xi) => slope * (xi ?? 0) + intercept);
    const tss = y.reduce((sum, yi) => sum + ((yi ?? 0) - yMean) ** 2, 0);
    const rss = y.reduce((sum, yi, i) => {
      const pred = yPred[i];
      if (pred === undefined || yi === undefined) return sum;
      return sum + (yi - pred) ** 2;
    }, 0);
    return { kind: 'linear' as const, slope, intercept, r2: 1 - rss / tss };
  },
  polynomialRegression: () => ({
    kind: 'polynomial' as const,
    coefficients: [1, 2, 3],
    r2: 0.95,
  }),
  exponentialRegression: (_x: number[], y: number[]) => {
    if (y.some((v) => v <= 0)) throw new Error('y values must be positive');
    return {
      kind: 'exponential' as const,
      a: 1,
      b: 0.5,
      r2: 0.92,
    };
  },
  correlation: (x: number[], y: number[]) => {
    const n = x.length;
    const xMean = x.reduce((a, b) => a + b, 0) / n;
    const yMean = y.reduce((a, b) => a + b, 0) / n;
    let num = 0,
      denX = 0,
      denY = 0;
    for (let i = 0; i < n; i++) {
      const xi = x[i];
      const yi = y[i];
      if (xi === undefined || yi === undefined) continue;
      num += (xi - xMean) * (yi - yMean);
      denX += (xi - xMean) ** 2;
      denY += (yi - yMean) ** 2;
    }
    return num / Math.sqrt(denX * denY);
  },
  predict: (regression: Record<string, number>, x: number) => {
    if ('slope' in regression) {
      return (regression['slope'] ?? 0) * x + (regression['intercept'] ?? 0);
    }
    return 0;
  },
}));

// These are UI-isolation tests: the @nextcalc/math-engine/stats module is mocked
// above, so they exercise the StatsPanel component's rendering and interaction
// wiring, not the real statistics engine.
describe('StatsPanel (UI isolation, math engine mocked)', () => {
  // Clipboard mock is already set up in vitest.setup.ts

  describe('Rendering', () => {
    it('renders the component with title and description', async () => {
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByText('title')).toBeInTheDocument();
      });

      expect(screen.getByText('panelDescription')).toBeInTheDocument();
    });

    it('shows loading state initially', () => {
      render(<StatsPanel />);
      expect(screen.getByText('loading')).toBeInTheDocument();
    });

    it('renders input tabs', async () => {
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /tabManual/i })).toBeInTheDocument();
      });

      expect(screen.getByRole('tab', { name: /tabPaste/i })).toBeInTheDocument();
    });

    it('renders example buttons', async () => {
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /exampleNormal/i })).toBeInTheDocument();
      });

      expect(screen.getByRole('button', { name: /exampleBimodal/i })).toBeInTheDocument();
    });
  });

  describe('Data Input', () => {
    it('accepts manual comma-separated input', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5');

      expect(input).toHaveValue('1, 2, 3, 4, 5');
    });

    it('accepts paste data input', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /tabPaste/i })).toBeInTheDocument();
      });

      const pasteTab = screen.getByRole('tab', { name: /tabPaste/i });
      await user.click(pasteTab);

      const textarea = screen.getByPlaceholderText(/pastePlaceholder/i);
      await user.type(textarea, '1\n2\n3\n4\n5');

      expect(textarea).toHaveValue('1\n2\n3\n4\n5');
    });

    it('calculates statistics when button is clicked', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5');

      const calcButton = screen.getByRole('button', { name: /calculateStatistics/i });
      await user.click(calcButton);

      await waitFor(() => {
        expect(screen.getByText('descriptive')).toBeInTheDocument();
      });
    });

    it('calculates statistics on Enter key press', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5{Enter}');

      await waitFor(() => {
        expect(screen.getByText('descriptive')).toBeInTheDocument();
      });
    });

    it('shows data count after processing', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5{Enter}');

      await waitFor(() => {
        expect(screen.getByText('valuesCount:{"count":5}')).toBeInTheDocument();
      });
    });

    it('clears data when clear button is clicked', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5{Enter}');

      await waitFor(() => {
        expect(screen.getByText('valuesCount:{"count":5}')).toBeInTheDocument();
      });

      const clearButtons = screen.getAllByRole('button', { name: /^clear$/i });
      const clearButton = clearButtons[0];
      if (!clearButton) throw new Error('Clear button not found');
      await user.click(clearButton);

      await waitFor(() => {
        expect(screen.queryByText('valuesCount:{"count":5}')).not.toBeInTheDocument();
      });
    });
  });

  describe('Example Datasets', () => {
    it('loads normal distribution example', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /exampleNormal/i })).toBeInTheDocument();
      });

      const normalButton = screen.getByRole('button', { name: /exampleNormal/i });
      await user.click(normalButton);

      await waitFor(() => {
        expect(screen.getByText('valuesCount:{"count":15}')).toBeInTheDocument();
      });
    });

    it('loads bimodal distribution example', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /exampleBimodal/i })).toBeInTheDocument();
      });

      const bimodalButton = screen.getByRole('button', { name: /exampleBimodal/i });
      await user.click(bimodalButton);

      await waitFor(() => {
        expect(screen.getByText('valuesCount:{"count":12}')).toBeInTheDocument();
      });
    });

    it('loads linear relationship example for regression', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /linearExample/i })).toBeInTheDocument();
      });

      const linearButton = screen.getByRole('button', { name: /linearExample/i });
      await user.click(linearButton);

      await waitFor(() => {
        const xInput = screen.getByLabelText(/xAria/i);
        expect(xInput).toHaveValue();
      });
    });
  });

  describe('Descriptive Statistics', () => {
    it('displays all descriptive statistics', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5{Enter}');

      await waitFor(() => {
        expect(screen.getByText('mean')).toBeInTheDocument();
      });

      expect(screen.getByText('median')).toBeInTheDocument();
      expect(screen.getByText('mode')).toBeInTheDocument();
      expect(screen.getByText('min')).toBeInTheDocument();
      expect(screen.getByText('max')).toBeInTheDocument();
      expect(screen.getByText('range')).toBeInTheDocument();
      expect(screen.getByText('q1')).toBeInTheDocument();
      expect(screen.getByText('q3')).toBeInTheDocument();
      expect(screen.getByText('iqr')).toBeInTheDocument();
    });

    it('toggles between sample and population statistics', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5{Enter}');

      await waitFor(() => {
        expect(screen.getByText('stdDevKind:{"kind":"sample"}')).toBeInTheDocument();
      });

      const toggle = screen.getByLabelText(/sampleStatistics/i);
      await user.click(toggle);

      await waitFor(() => {
        expect(screen.getByText('stdDevKind:{"kind":"population"}')).toBeInTheDocument();
      });
    });

    it('displays box plot visualization', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5{Enter}');

      await waitFor(() => {
        const boxPlotElements = screen.getAllByText('boxPlotVisualization');
        expect(boxPlotElements.length).toBeGreaterThan(0);
      });

      expect(screen.getByRole('img', { name: /boxPlotLabel/ })).toBeInTheDocument();
    });

    it('copies individual statistics to clipboard', async () => {
      const user = userEvent.setup();
      // Setup clipboard spy for this test
      const writeTextSpy = vi.spyOn(navigator.clipboard, 'writeText');
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5{Enter}');

      await waitFor(() => {
        expect(screen.getByLabelText(/copyStat.*mean/)).toBeInTheDocument();
      });

      const copyButton = screen.getByLabelText(/copyStat.*mean/);
      await user.click(copyButton);

      await waitFor(() => {
        expect(writeTextSpy).toHaveBeenCalled();
      });
    });

    it('copies all statistics to clipboard', async () => {
      const user = userEvent.setup();
      // Setup clipboard spy for this test
      const writeTextSpy = vi.spyOn(navigator.clipboard, 'writeText');
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3, 4, 5{Enter}');

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /copyAll/i })).toBeInTheDocument();
      });

      const copyAllButton = screen.getByRole('button', { name: /copyAll/i });
      await user.click(copyAllButton);

      expect(writeTextSpy).toHaveBeenCalled();
    });
  });

  describe('Regression Analysis', () => {
    it('accepts X and Y data inputs', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByLabelText(/xAria/i)).toBeInTheDocument();
      });

      const xInput = screen.getByLabelText(/xAria/i);
      const yInput = screen.getByLabelText(/yAria/i);

      await user.type(xInput, '1, 2, 3, 4, 5');
      await user.type(yInput, '2, 4, 6, 8, 10');

      expect(xInput).toHaveValue('1, 2, 3, 4, 5');
      expect(yInput).toHaveValue('2, 4, 6, 8, 10');
    });

    it('calculates linear regression', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByLabelText(/xAria/i)).toBeInTheDocument();
      });

      const xInput = screen.getByLabelText(/xAria/i);
      const yInput = screen.getByLabelText(/yAria/i);

      await user.type(xInput, '1, 2, 3, 4, 5');
      await user.type(yInput, '2, 4, 6, 8, 10');

      const calcButton = screen.getByRole('button', { name: /calculateRegression/i });
      await user.click(calcButton);

      await waitFor(() => {
        expect(screen.getByText('regressionResults')).toBeInTheDocument();
      });
    });

    it('shows R² quality indicator', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByLabelText(/xAria/i)).toBeInTheDocument();
      });

      const xInput = screen.getByLabelText(/xAria/i);
      const yInput = screen.getByLabelText(/yAria/i);

      await user.type(xInput, '1, 2, 3, 4, 5');
      await user.type(yInput, '2, 4, 6, 8, 10');

      const calcButton = screen.getByRole('button', { name: /calculateRegression/i });
      await user.click(calcButton);

      await waitFor(() => {
        expect(screen.getByText(/R² =/)).toBeInTheDocument();
      });
    });

    it('changes regression type', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByLabelText(/regressionTypeAria/i)).toBeInTheDocument();
      });

      const select = screen.getByLabelText(/regressionTypeAria/i);
      await user.click(select);

      const polynomialOption = screen.getByRole('option', { name: /^polynomial$/ });
      await user.click(polynomialOption);

      // Should show degree selector
      await waitFor(() => {
        expect(screen.getByLabelText(/degreeAria/i)).toBeInTheDocument();
      });
    });

    it('makes predictions from regression model', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByLabelText(/xAria/i)).toBeInTheDocument();
      });

      const xInput = screen.getByLabelText(/xAria/i);
      const yInput = screen.getByLabelText(/yAria/i);

      await user.type(xInput, '1, 2, 3, 4, 5');
      await user.type(yInput, '2, 4, 6, 8, 10');

      const calcButton = screen.getByRole('button', { name: /calculateRegression/i });
      await user.click(calcButton);

      await waitFor(() => {
        expect(screen.getByLabelText(/predictionAria/i)).toBeInTheDocument();
      });

      const predictionInput = screen.getByLabelText(/predictionAria/i);
      await user.type(predictionInput, '6');

      const predictButton = screen.getByRole('button', { name: /predictY/i });
      await user.click(predictButton);

      await waitFor(() => {
        expect(screen.getByText('predictedY')).toBeInTheDocument();
      });
    });

    it('shows error for mismatched data lengths', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByLabelText(/xAria/i)).toBeInTheDocument();
      });

      const xInput = screen.getByLabelText(/xAria/i);
      const yInput = screen.getByLabelText(/yAria/i);

      await user.type(xInput, '1, 2, 3');
      await user.type(yInput, '2, 4, 6, 8, 10');

      const calcButton = screen.getByRole('button', { name: /calculateRegression/i });
      await user.click(calcButton);

      await waitFor(() => {
        expect(screen.getByText(/lengthMismatch/i)).toBeInTheDocument();
      });
    });
  });

  describe('Accessibility', () => {
    it('has proper ARIA labels', async () => {
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByLabelText(/manualAria/i)).toBeInTheDocument();
      });

      expect(screen.getByLabelText(/xAria/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/yAria/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/regressionTypeAria/i)).toBeInTheDocument();
    });

    it('supports keyboard navigation', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      // Tab should move focus to interactive elements
      await user.tab();

      // Verify focus moved away from body (something received focus)
      expect(document.activeElement).not.toBe(document.body);

      // Input should be reachable and typeable
      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.click(input);
      await user.type(input, '1, 2, 3, 4, 5');

      // Verify the input received the value
      expect(input).toHaveValue('1, 2, 3, 4, 5');
    });

    it('dismisses error with keyboard', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, 'invalid data');

      const calcButton = screen.getByRole('button', { name: /calculateStatistics/i });
      await user.click(calcButton);

      await waitFor(() => {
        expect(screen.getByLabelText(/dismissError/i)).toBeInTheDocument();
      });

      const dismissButton = screen.getByLabelText(/dismissError/i);
      await user.click(dismissButton);

      await waitFor(() => {
        expect(screen.queryByLabelText(/dismissError/i)).not.toBeInTheDocument();
      });
    });
  });

  describe('Error Handling', () => {
    it('shows error for invalid data', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/manualPlaceholder/i)).toBeInTheDocument();
      });

      const input = screen.getByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, 'abc, def, ghi');

      const calcButton = screen.getByRole('button', { name: /calculateStatistics/i });
      await user.click(calcButton);

      await waitFor(() => {
        expect(screen.getByText(/invalidData/i)).toBeInTheDocument();
      });
    });

    it('shows error for empty input', async () => {
      render(<StatsPanel />);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /calculateStatistics/i })).toBeInTheDocument();
      });

      const calcButton = screen.getByRole('button', { name: /calculateStatistics/i });
      expect(calcButton).toBeDisabled();
    });
  });

  describe('Derived state', () => {
    it('reads tab, comma and semicolon separated values in paste mode', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);
      await user.click(await screen.findByRole('tab', { name: /tabPaste/i }));

      const textarea = screen.getByPlaceholderText(/pastePlaceholder/i);
      await user.click(textarea);
      await user.paste('1\t2\t3\n4, 5; 6');
      await user.click(screen.getByRole('button', { name: /calculateStatistics/i }));

      expect(await screen.findByText('valuesCount:{"count":6}')).toBeInTheDocument();
    });

    it('reports rejected tokens instead of dropping them', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);
      await user.click(await screen.findByRole('tab', { name: /tabPaste/i }));

      const textarea = screen.getByPlaceholderText(/pastePlaceholder/i);
      await user.click(textarea);
      await user.paste('1\n2\nthree\n4x');
      await user.click(screen.getByRole('button', { name: /calculateStatistics/i }));

      expect(await screen.findByText(/rejectedValues.*count.*2.*three, 4x/)).toBeInTheDocument();
      expect(screen.queryByText(/^valuesCount/)).not.toBeInTheDocument();
    });

    it('drops a regression error once the inputs stop causing it', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await user.type(await screen.findByLabelText(/xAria/i), '1, 2, 3');
      await user.type(screen.getByLabelText(/yAria/i), '0, 1, 2');
      await user.click(screen.getByLabelText(/regressionTypeAria/i));
      await user.click(screen.getByRole('option', { name: /^exponential/ }));
      await user.click(screen.getByRole('button', { name: /calculateRegression/i }));

      expect(
        await screen.findByText(/regressionError.*y values must be positive/),
      ).toBeInTheDocument();

      await user.click(screen.getByLabelText(/regressionTypeAria/i));
      await user.click(screen.getByRole('option', { name: /^linear/ }));

      await waitFor(() => {
        expect(screen.queryByText(/regressionError/)).not.toBeInTheDocument();
      });
      expect(screen.getByText(/R² =/)).toBeInTheDocument();
    });

    it('recomputes the prediction when the regression type changes', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await user.type(await screen.findByLabelText(/xAria/i), '1, 2, 3, 4, 5');
      await user.type(screen.getByLabelText(/yAria/i), '2, 4, 6, 8, 10');
      await user.click(screen.getByRole('button', { name: /calculateRegression/i }));
      await user.type(await screen.findByLabelText(/predictionAria/i), '6');
      await user.click(screen.getByRole('button', { name: /predictY/i }));

      expect(await screen.findByText('12.0000')).toBeInTheDocument();

      await user.click(screen.getByLabelText(/regressionTypeAria/i));
      await user.click(screen.getByRole('option', { name: /^exponential/ }));

      await waitFor(() => {
        expect(screen.queryByText('12.0000')).not.toBeInTheDocument();
      });
      expect(screen.getByText('0.0000')).toBeInTheDocument();
    });
  });

  describe('Box plot accessibility', () => {
    it('adds no tab stops or button roles for the hover targets', async () => {
      const user = userEvent.setup();
      render(<StatsPanel />);

      await user.type(
        await screen.findByPlaceholderText(/manualPlaceholder/i),
        '1, 2, 3, 4, 5{Enter}',
      );
      const plot = await screen.findByRole('img', { name: /boxPlotLabel/ });

      expect(plot.querySelectorAll('[role="button"], [tabindex]')).toHaveLength(0);
    });
  });
});

describe('StatsPanel error surfacing', () => {
  it('announces a failing calculation through an assertive alert, without console output', async () => {
    const stats = await import('@nextcalc/math-engine/stats');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const spy = vi.spyOn(stats, 'mean').mockImplementation(() => {
      throw new Error('boom');
    });
    const user = userEvent.setup();
    render(<StatsPanel />);
    const input = await screen.findByPlaceholderText(/manualPlaceholder/i);
    await user.type(input, '1, 2, 3');
    await user.click(screen.getByRole('button', { name: /calculateStatistics/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('calculationFailed');
    expect(consoleError).not.toHaveBeenCalled();
    spy.mockRestore();
    consoleError.mockRestore();
  });

  it('shows a translated alert and stays silent when the stats module import rejects', async () => {
    vi.resetModules();
    vi.doMock('@nextcalc/math-engine/stats', () => {
      throw new Error('chunk failed');
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { StatsPanel: Fresh } = await import('./stats-panel');
    render(<Fresh />);
    expect(await screen.findByRole('alert')).toHaveTextContent('moduleLoadFailed');
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
    vi.doUnmock('@nextcalc/math-engine/stats');
  });

  it('shows a translated alert when copying a statistic or all statistics fails', async () => {
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValue(new Error('denied'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const user = userEvent.setup();
      render(<StatsPanel />);
      await user.type(await screen.findByPlaceholderText(/manualPlaceholder/i), '1, 2, 3');
      await user.click(screen.getByRole('button', { name: /calculateStatistics/i }));

      await user.click(await screen.findByLabelText(/copyStat.*mean/));
      expect(await screen.findByRole('alert')).toHaveTextContent('copyFailed');
      await user.click(screen.getByLabelText(/dismissError/i));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /copyAll/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent('copyFailed');
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      writeText.mockRestore();
      consoleError.mockRestore();
    }
  });

  it('leaves no pending timer after unmounting following a copy', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const { unmount } = render(<StatsPanel />);
      const input = await screen.findByPlaceholderText(/manualPlaceholder/i);
      await user.type(input, '1, 2, 3');
      await user.click(screen.getByRole('button', { name: /calculateStatistics/i }));
      const copy = (await screen.findAllByRole('button', { name: /copy/i }))[0];
      if (!copy) throw new Error('no copy button');
      await user.click(copy);
      const before = vi.getTimerCount();
      unmount();
      expect(vi.getTimerCount()).toBeLessThan(before);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('Two instances on one page', () => {
    it('share no DOM id and resolve every reference inside their own instance', async () => {
      const user = userEvent.setup();
      const { container } = render(
        <>
          <section aria-label="first">
            <StatsPanel />
          </section>
          <section aria-label="second">
            <StatsPanel />
          </section>
        </>,
      );
      const instances = ['first', 'second'].map((name) => screen.getByRole('region', { name }));
      for (const instance of instances) {
        await user.type(
          await within(instance).findByPlaceholderText(/manualPlaceholder/i),
          '1, 2, 3, 4, 5{Enter}',
        );
        await within(instance).findByRole('img', { name: /boxPlotLabel/ });
      }

      expect(duplicateIds(container)).toEqual([]);
      for (const instance of instances) {
        expect(urlReferenceCount(instance)).toBeGreaterThan(0);
        expect(unresolvedReferences(instance)).toEqual([]);
      }
    });
  });
});
