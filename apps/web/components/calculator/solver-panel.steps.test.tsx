/**
 * SolverPanel against the real math engine: the chosen variable reaches the
 * step solver, and the integral explanations render real symbols.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SolverPanel } from './solver-panel';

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

  function makeTranslator(namespace: string) {
    const root = resolveDotPath(messages, namespace) ?? {};
    const t = (key: string, values?: Record<string, string | number>) => {
      const node = resolveDotPath(root, key);
      if (typeof node !== 'string') return key;
      return values
        ? node.replace(/\{(\w+)\}/g, (match, name) =>
            name in values ? String(values[name]) : match,
          )
        : node;
    };
    t.has = (key: string) => typeof resolveDotPath(root, key) === 'string';
    return t;
  }

  return {
    ...actual,
    useTranslations: (namespace: string) => makeTranslator(namespace),
    useMessages: () => messages,
    useLocale: () => 'en',
  };
});

// happy-dom reports quirks mode, which KaTeX refuses; standards mode lets the real MathML render.
beforeAll(() => {
  Object.defineProperty(document, 'compatMode', { value: 'CSS1Compat', configurable: true });
});

async function solveIn(tab: RegExp, label: string, input: string, variable?: string) {
  const user = userEvent.setup();
  render(<SolverPanel />);
  await user.click(screen.getByRole('tab', { name: tab }));

  const field = screen.getByRole('textbox', { name: / input$/ });
  await user.clear(field);
  await user.type(field, input);

  if (variable) {
    await user.click(screen.getByRole('combobox', { name: 'Variable to solve for' }));
    await user.click(await screen.findByRole('option', { name: variable }));
  }

  const solve = screen.getByRole('button', { name: 'Show Steps' });
  expect(solve).toHaveAccessibleDescription(`${label}: ${input}`);
  await user.click(solve);
  const region = await screen.findByRole('region', { name: 'Step-by-step solution' });
  await user.click(within(region).getByRole('button', { name: 'Expand all steps' }));
  return region;
}

describe('SolverPanel — derivative variable', () => {
  it('differentiates x*y with respect to the selected variable y', async () => {
    solveWithStepsSpy.calls.length = 0;
    await solveIn(/derivative/i, 'Differentiate', 'x*y', 'y');
    const { astToString } = await import('@nextcalc/math-engine/symbolic');
    expect(solveWithStepsSpy.calls).toHaveLength(1);
    const call = solveWithStepsSpy.calls[0];
    if (!call) throw new Error('solveWithSteps was not called');
    expect(call.args[2]).toEqual({ variable: 'y' });
    // d/dy (x*y) = x — the d/dx answer would be y
    const answer = (call.result as { answer: Parameters<typeof astToString>[0] }).answer;
    expect(astToString(answer)).toBe('x');
  });
});

describe('SolverPanel — integral explanations', () => {
  it('renders the power-rule explanation with real symbols, not escape text', async () => {
    const region = await solveIn(/integral/i, 'Integrate', 'x^2');
    const text = region.textContent ?? '';
    expect(text).toContain('∫x^n dx = x^(n+1)/(n+1) for n ≠ -1.');
    expect(text).not.toMatch(/\\u[0-9a-f]{4}/i);
  });

  it('renders the constant-multiple explanation with a real middle dot', async () => {
    const region = await solveIn(/integral/i, 'Integrate', '3*x');
    const text = region.textContent ?? '';
    expect(text).toContain('∫c·f dx = c·∫f dx');
    expect(text).not.toMatch(/\\u[0-9a-f]{4}/i);
  });
});

describe('SolverPanel — answer LaTeX keeps grouping', () => {
  async function finalAnswerLabel(tab: RegExp, label: string, input: string) {
    const region = await solveIn(tab, label, input);
    const answer = within(region).getByRole('region', { name: 'Final answer' });
    // KaTeX's MathML carries the TeX source in its annotation element.
    const selector = 'annotation[encoding="application/x-tex"]';
    await waitFor(() => expect(answer.querySelector(selector)).not.toBeNull());
    return answer.querySelector(selector)?.textContent ?? '';
  }

  it('parenthesises the right operand of a subtraction: d/dx (x - (x^2 + y*x))', async () => {
    expect(await finalAnswerLabel(/derivative/i, 'Differentiate', 'x - (x^2 + y*x)')).toBe(
      String.raw`1 - \left(2x + y\right)`,
    );
  });

  it('parenthesises a product base of a power: d/dx (2*x)^3', async () => {
    expect(await finalAnswerLabel(/derivative/i, 'Differentiate', '(2*x)^3')).toContain(
      String.raw`\left(2x\right)^{2}`,
    );
  });

  it('parenthesises a negated base of a power: d/dx (-x)^3', async () => {
    expect(await finalAnswerLabel(/derivative/i, 'Differentiate', '(-x)^3')).toContain(
      String.raw`\left(-x\right)^{2}`,
    );
  });

  it('parenthesises the subtracted sum in an antiderivative: ∫ x - (x^2 + x) dx', async () => {
    expect(await finalAnswerLabel(/integral/i, 'Integrate', 'x - (x^2 + x)')).toBe(
      String.raw`\frac{x^{2}}{2} - \left(\frac{x^{3}}{3} + \frac{x^{2}}{2}\right) + C`,
    );
  });

  it('writes modulo as \\bmod, not as a bare % (a KaTeX comment): simplify x mod 3', async () => {
    const label = await finalAnswerLabel(/simplify/i, 'Simplify', 'x mod 3');
    expect(label).toContain(String.raw`\bmod`);
    expect(label).not.toContain('%');
  });
});
