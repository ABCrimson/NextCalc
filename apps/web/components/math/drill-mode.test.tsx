import { registerAllTemplates, templateEngine } from '@nextcalc/math-engine/problems/templates';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { completePracticeSession, startPracticeSession } from '@/lib/actions/practice';
import { DrillMode } from './drill-mode';

// Server actions touch auth/prisma — mock them (drill must work signed-out)
vi.mock('@/lib/actions/practice', () => ({
  startPracticeSession: vi.fn(async () => ({
    success: false,
    error: 'Sign in to save practice progress',
  })),
  completePracticeSession: vi.fn(async () => ({
    success: false,
    error: 'Sign in to save practice results',
  })),
}));

// KaTeX renders async in happy-dom — render raw expressions instead
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression }: { expression: string }) => <span>{expression}</span>,
}));

// Radix Select portals its listbox and needs pointer events happy-dom lacks;
// a native <select> drives the same onValueChange contract.
vi.mock('@/components/ui/select', () => ({
  Select: ({
    value,
    onValueChange,
    children,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    children: ReactNode;
  }) => (
    <select
      aria-label="drill.templateLabel"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
    >
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectLabel: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectGroup: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => (
    <option value={value}>{children}</option>
  ),
}));

const TEMPLATE_ID = 'linear-equation-basic';
const SEED = 'abc123';

function narrowParams(instance: { parameters: Record<string, unknown> }) {
  const { a, b, c } = instance.parameters as { a: number; b: number; c: number };
  return { a, b, c };
}

beforeAll(() => {
  registerAllTemplates();
});

describe('DrillMode', () => {
  it('renders the same statement for the same template+seed (deterministic)', () => {
    const noop = () => {};
    const expected = templateEngine.generate(TEMPLATE_ID, SEED);

    const first = render(
      <DrillMode templateId={TEMPLATE_ID} seed={SEED} onSeedChange={noop} onExit={noop} />,
    );
    const statementA = first.container.textContent;
    // The engine formats signed terms itself (2x - 4, never 2x + -4); the math
    // renderer shows the TeX between the `$` delimiters.
    const { a, b, c } = narrowParams(expected);
    const signed = b < 0 ? `- ${-b}` : `+ ${b}`;
    expect(statementA).toContain(`${a === 1 ? '' : a}x ${signed} = ${c}`);
    expect(statementA).toContain(expected.statement.replaceAll('$', ''));
    first.unmount();

    const second = render(
      <DrillMode templateId={TEMPLATE_ID} seed={SEED} onSeedChange={noop} onExit={noop} />,
    );
    expect(second.container.textContent).toBe(statementA);
  });

  it('accepts an equivalent (unreduced) expression form of the answer', async () => {
    const user = userEvent.setup();
    const noop = () => {};
    const instance = templateEngine.generate(TEMPLATE_ID, SEED);
    const { a, b, c } = narrowParams(instance);

    render(<DrillMode templateId={TEMPLATE_ID} seed={SEED} onSeedChange={noop} onExit={noop} />);

    // Answer with the raw expression (c - b)/a instead of the reduced value
    await user.type(screen.getByLabelText('drill.answerLabel'), `(${c} - ${b})/${a}`);
    await user.click(screen.getByRole('button', { name: /drill\.checkAnswer/ }));

    expect(await screen.findByText('drill.correct')).toBeInTheDocument();
    expect(screen.queryByText('drill.incorrect')).not.toBeInTheDocument();
  });

  it('rejects a wrong answer and surfaces the matching common-mistake explanation', async () => {
    const user = userEvent.setup();
    const noop = () => {};
    const instance = templateEngine.generate(TEMPLATE_ID, SEED);
    const { a, b, c } = narrowParams(instance);
    // The classic sign mistake the template's detector looks for: (c + b)/a
    const wrongAnswer = String((c + b) / a);

    render(<DrillMode templateId={TEMPLATE_ID} seed={SEED} onSeedChange={noop} onExit={noop} />);

    await user.type(screen.getByLabelText('drill.answerLabel'), wrongAnswer);
    await user.click(screen.getByRole('button', { name: /drill\.checkAnswer/ }));

    expect(await screen.findByText('drill.incorrect')).toBeInTheDocument();
    expect(screen.getByText(/added instead of subtracted/i)).toBeInTheDocument();
  });

  it('announces feedback and the save notice through status regions mounted before them', async () => {
    const user = userEvent.setup();
    const noop = () => {};
    const { a, b, c } = narrowParams(templateEngine.generate(TEMPLATE_ID, SEED));

    render(<DrillMode templateId={TEMPLATE_ID} seed={SEED} onSeedChange={noop} onExit={noop} />);

    // Screen readers only announce changes to a live region already in the tree
    const regions = screen.getAllByRole('status');
    for (const region of regions) expect(region).toBeEmptyDOMElement();

    await user.type(screen.getByLabelText('drill.answerLabel'), `(${c} - ${b})/${a}`);
    await user.click(screen.getByRole('button', { name: /drill\.checkAnswer/ }));

    const verdict = await screen.findByText('drill.correct');
    expect(regions.some((region) => region.contains(verdict))).toBe(true);
    // The signed-out save failure lands in a pre-mounted region too
    const notice = await screen.findByText('drill.signInToSave');
    expect(regions.some((region) => region.contains(notice))).toBe(true);
  });

  it('rejects an off-by-sign answer without a matching detector', async () => {
    const user = userEvent.setup();
    const noop = () => {};
    const instance = templateEngine.generate(TEMPLATE_ID, SEED);
    const { a, b, c } = narrowParams(instance);
    const negated = String(-((c - b) / a));

    render(<DrillMode templateId={TEMPLATE_ID} seed={SEED} onSeedChange={noop} onExit={noop} />);

    await user.type(screen.getByLabelText('drill.answerLabel'), negated);
    await user.click(screen.getByRole('button', { name: /drill\.checkAnswer/ }));

    expect(await screen.findByText('drill.incorrect')).toBeInTheDocument();
  });

  it('Generate another mints a fresh crypto seed via onSeedChange', async () => {
    const user = userEvent.setup();
    const onSeedChange = vi.fn();

    render(
      <DrillMode
        templateId={TEMPLATE_ID}
        seed={SEED}
        onSeedChange={onSeedChange}
        onExit={() => {}}
      />,
    );

    await user.click(screen.getByRole('button', { name: /drill\.generateAnother/ }));

    expect(onSeedChange).toHaveBeenCalledTimes(1);
    const next = onSeedChange.mock.calls[0]?.[0] as { templateId: string; seed: string };
    expect(next.templateId).toBe(TEMPLATE_ID);
    expect(next.seed).not.toBe(SEED);
    expect(next.seed).toMatch(/^[a-z2-9]{8}$/);
  });

  it('saves a drill segment once, as a percentage, and starts a fresh session for later answers', async () => {
    const user = userEvent.setup();
    const noop = () => {};
    vi.mocked(startPracticeSession)
      .mockResolvedValueOnce({ success: true, data: { sessionId: 'session-1' } })
      .mockResolvedValueOnce({ success: true, data: { sessionId: 'session-2' } });
    vi.mocked(completePracticeSession).mockResolvedValue({
      success: true,
      data: {
        sessionId: 'session-1',
        score: 10,
        accuracy: 100,
        bestStreak: 1,
        totalTime: 1,
        pointsEarned: 10,
      },
    });

    const answerCorrectly = async (seed: string) => {
      const { a, b, c } = narrowParams(templateEngine.generate(TEMPLATE_ID, seed));
      await user.type(screen.getByLabelText('drill.answerLabel'), `(${c} - ${b})/${a}`);
      await user.click(screen.getByRole('button', { name: /drill\.checkAnswer/ }));
      expect(await screen.findByText('drill.correct')).toBeInTheDocument();
    };
    const endDrill = async () => {
      const button = screen.getByRole('button', { name: /drill\.endDrill/ });
      await waitFor(() => expect(button).toBeEnabled());
      await user.click(button);
    };

    const view = render(
      <DrillMode templateId={TEMPLATE_ID} seed={SEED} onSeedChange={noop} onExit={noop} />,
    );

    // Segment 1: one correct answer, then End drill
    await answerCorrectly(SEED);
    await endDrill();
    await waitFor(() => expect(completePracticeSession).toHaveBeenCalledTimes(1));
    const first = vi.mocked(completePracticeSession).mock.calls[0]?.[1] as FormData;
    expect(first.get('sessionId')).toBe('session-1');
    expect(first.get('accuracy')).toBe('100');
    expect(first.get('correctCount')).toBe('1');
    // Points are computed on the server, never sent
    expect(first.has('pointsEarned')).toBe(false);
    expect(first.has('score')).toBe(false);

    // Segment 2: the next answer opens a new session and is saved on its own
    view.rerender(
      <DrillMode templateId={TEMPLATE_ID} seed="def456" onSeedChange={noop} onExit={noop} />,
    );
    await answerCorrectly('def456');
    await waitFor(() => expect(startPracticeSession).toHaveBeenCalledTimes(2));
    await endDrill();
    await waitFor(() => expect(completePracticeSession).toHaveBeenCalledTimes(2));
    const second = vi.mocked(completePracticeSession).mock.calls[1]?.[1] as FormData;
    expect(second.get('sessionId')).toBe('session-2');
    expect(second.get('correctCount')).toBe('1');
  });

  it('switching template saves the segment under the topic it started in, once', async () => {
    const user = userEvent.setup();
    const onSeedChange = vi.fn();
    vi.mocked(startPracticeSession).mockResolvedValueOnce({
      success: true,
      data: { sessionId: 'session-1' },
    });

    render(
      <DrillMode
        templateId={TEMPLATE_ID}
        seed={SEED}
        onSeedChange={onSeedChange}
        onExit={() => {}}
      />,
    );

    const { a, b, c } = narrowParams(templateEngine.generate(TEMPLATE_ID, SEED));
    await user.type(screen.getByLabelText('drill.answerLabel'), `(${c} - ${b})/${a}`);
    await user.click(screen.getByRole('button', { name: /drill\.checkAnswer/ }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /drill\.endDrill/ })).toBeEnabled(),
    );

    await user.selectOptions(screen.getByRole('combobox'), 'derivative-power-rule');

    await waitFor(() => expect(completePracticeSession).toHaveBeenCalledTimes(1));
    const saved = vi.mocked(completePracticeSession).mock.calls[0]?.[1] as FormData;
    expect(saved.get('sessionId')).toBe('session-1');
    expect(saved.get('topicSlug')).toBe('algebra');
    expect(saved.get('correctCount')).toBe('1');
    expect(onSeedChange).toHaveBeenCalledTimes(1);
    const next = onSeedChange.mock.calls[0]?.[0] as { templateId: string; seed: string };
    expect(next.templateId).toBe('derivative-power-rule');
    // The segment was reset: End drill has nothing left to save
    expect(screen.getByRole('button', { name: /drill\.endDrill/ })).toBeDisabled();
  });

  it('reveals hints progressively and counts them', async () => {
    const user = userEvent.setup();
    const noop = () => {};
    const instance = templateEngine.generate(TEMPLATE_ID, SEED);

    render(<DrillMode templateId={TEMPLATE_ID} seed={SEED} onSeedChange={noop} onExit={noop} />);

    const hintButton = screen.getByRole('button', { name: /drill\.showHint/ });
    await user.click(hintButton);
    expect(screen.getByText('drill.hintCost:{"count":1}')).toBeInTheDocument();
    expect(screen.getByText(instance.hints[0] ?? '')).toBeInTheDocument();

    await user.click(hintButton);
    expect(screen.getByText('drill.hintCost:{"count":2}')).toBeInTheDocument();
  });

  it('dispatches its session actions inside a transition (isPending tracks them)', async () => {
    const user = userEvent.setup();
    const noop = () => {};
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(startPracticeSession).mockResolvedValueOnce({
      success: true,
      data: { sessionId: 'session-1' },
    });

    render(<DrillMode templateId={TEMPLATE_ID} seed={SEED} onSeedChange={noop} onExit={noop} />);

    const { a, b, c } = narrowParams(templateEngine.generate(TEMPLATE_ID, SEED));
    await user.type(screen.getByLabelText('drill.answerLabel'), `(${c} - ${b})/${a}`);
    await user.click(screen.getByRole('button', { name: /drill\.checkAnswer/ }));
    await waitFor(() => expect(startPracticeSession).toHaveBeenCalledTimes(1));
    const endButton = screen.getByRole('button', { name: /drill\.endDrill/ });
    await waitFor(() => expect(endButton).toBeEnabled());
    await user.click(endButton);
    await waitFor(() => expect(completePracticeSession).toHaveBeenCalledTimes(1));

    const outsideTransition = consoleError.mock.calls.filter((args) =>
      String(args[0]).includes('called outside of a transition'),
    );
    expect(outsideTransition).toEqual([]);
    consoleError.mockRestore();
  });
});
