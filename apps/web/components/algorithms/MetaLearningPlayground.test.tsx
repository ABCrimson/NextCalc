/**
 * MetaLearningPlayground: the MAML outer step uses the exact meta-gradient,
 * training advances the meta-parameters on every tick, and the task plot's
 * y-range holds every point and model line.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The shared motion mock covers HTML tags only; the loss chart animates SVG
// circles, so every `m.<tag>` renders its plain element here.
vi.mock('motion/react', async () => {
  const { createElement } = await import('react');
  const motionProps = new Set(['initial', 'animate', 'exit', 'transition', 'variants']);
  const m = new Proxy(
    {},
    {
      get:
        (_target, tag: string) =>
        ({ children, ...props }: Record<string, unknown> & { children?: unknown }) =>
          createElement(
            tag,
            Object.fromEntries(Object.entries(props).filter(([key]) => !motionProps.has(key))),
            children as never,
          ),
    },
  );
  return { m, motion: m };
});

const {
  createDefaultTasks,
  MetaLearningPlayground,
  metaGradient,
  metaLoss,
  metaTrainStep,
  plotYRange,
} = await import('./MetaLearningPlayground');

const INNER_STEPS = 5;
const INNER_LR = 0.01;

/** Meta-parameters shown in the "Meta-Parameters" card. */
function shownWeights(): [string, string] {
  const value = (label: string) =>
    screen.getByText(label).parentElement?.querySelector('.font-mono')?.textContent ?? '';
  return [value('Weight (w):'), value('Bias (b):')];
}

/** Loss values from the chart's per-point `<title>` elements, in step order. */
function chartLosses(container: HTMLElement): number[] {
  return [...container.querySelectorAll('circle > title')].map((title) =>
    Number(title.textContent?.split(':')[1]),
  );
}

describe('MAML meta-gradient', () => {
  it('matches a central finite difference of the post-adaptation loss', () => {
    const tasks = createDefaultTasks();
    for (const params of [
      [0.5, 0.5],
      [-1.2, 2.3],
      [3, -1],
    ] as const) {
      const grad = metaGradient(params, tasks, INNER_STEPS, INNER_LR);
      const h = 1e-6;
      const fd = [0, 1].map((k) => {
        const plus = [...params];
        const minus = [...params];
        plus[k]! += h;
        minus[k]! -= h;
        return (
          (metaLoss(plus, tasks, INNER_STEPS, INNER_LR) -
            metaLoss(minus, tasks, INNER_STEPS, INNER_LR)) /
          (2 * h)
        );
      });
      expect(grad[0]).toBeCloseTo(fd[0]!, 6);
      expect(grad[1]).toBeCloseTo(fd[1]!, 6);
    }
  });

  it('strictly decreases the post-adaptation loss over 10 outer steps', () => {
    let state = {
      metaParameters: [0.5, 0.5] as readonly number[],
      tasks: createDefaultTasks(),
      innerSteps: INNER_STEPS,
      innerLearningRate: INNER_LR,
      outerLearningRate: 0.01,
    };
    let previous = metaLoss(state.metaParameters, state.tasks, INNER_STEPS, INNER_LR);
    for (let i = 0; i < 10; i++) {
      const { metaParameters, avgLoss } = metaTrainStep(state);
      expect(avgLoss).toBeLessThan(previous);
      expect(avgLoss).toBeCloseTo(metaLoss(metaParameters, state.tasks, INNER_STEPS, INNER_LR), 12);
      previous = avgLoss;
      state = { ...state, metaParameters };
    }
  });
});

describe('plotYRange', () => {
  it('contains every point and both model lines of the steepest task', () => {
    const task = createDefaultTasks()[8]!; // y = 5.5x - 3.5
    const lines = [
      [0.5, 0.5],
      [4, -3],
    ] as const;
    const { min, max } = plotYRange(task, lines);
    for (const { y } of task.data) {
      expect(y).toBeGreaterThanOrEqual(min);
      expect(y).toBeLessThanOrEqual(max);
    }
    for (const [w, b] of lines) {
      for (const x of [-1.1, 1.1]) {
        expect(w * x + b).toBeGreaterThanOrEqual(min);
        expect(w * x + b).toBeLessThanOrEqual(max);
      }
    }
    // Task 9 reaches y < -8, outside the former fixed [-4, 4] range.
    expect(Math.min(...task.data.map((p) => p.y))).toBeLessThan(-8);
  });
});

describe('MetaLearningPlayground training', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('advances the meta-parameters on every training tick', () => {
    const single = render(
      <MetaLearningPlayground animationSpeed="fast" showExplanations={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Single Outer Step/ }));
    const afterOneStep = shownWeights();
    single.unmount();

    const onTrainingCompleted = vi.fn();
    const { container } = render(
      <MetaLearningPlayground
        animationSpeed="fast"
        showExplanations={false}
        onTrainingCompleted={onTrainingCompleted}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Start Training/ }));
    for (let i = 0; i < 15; i++) {
      act(() => {
        vi.advanceTimersByTime(250);
      });
    }

    expect(screen.getByText('Step 10/10')).toBeTruthy();
    expect(shownWeights()).not.toEqual(afterOneStep);

    expect(onTrainingCompleted).toHaveBeenCalledOnce();
    const finalParams = onTrainingCompleted.mock.calls[0]![0].metaParameters as number[];
    expect(finalParams.map((v) => v.toFixed(4))).toEqual(shownWeights());

    const losses = chartLosses(container);
    expect(losses).toHaveLength(10);
    for (let i = 1; i < losses.length; i++) {
      expect(losses[i]).toBeLessThan(losses[i - 1]!);
    }
  });
});

describe('MetaLearningPlayground slider names', () => {
  it('names every slider thumb after its visible label', () => {
    render(<MetaLearningPlayground showExplanations={false} />);
    for (const name of [
      'Inner Steps',
      'Outer Steps',
      'Inner Learning Rate',
      'Outer Learning Rate',
    ]) {
      expect(screen.getByRole('slider', { name })).toBeInTheDocument();
    }
  });
});
