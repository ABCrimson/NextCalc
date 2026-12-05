/**
 * useLine (spec 4.2, 4.3): debounce, IME, commit, abort and stale runIds, withheld results, the example
 * run, the status machine, the performance marks and an Activity hide and show, against a fake compute manager; K6b against the
 * real manager in its main-thread fallback.
 */
import type { Classification, ViewResult, ViewSpec } from '@nextcalc/math-engine/intent';
import type { Receipt } from '@nextcalc/math-engine/verify';
import { act, renderHook, waitFor } from '@testing-library/react';
import { Activity, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { TRY_CHIP_INPUTS } from '@/lib/line/messages';
import { type ComputeManager, getComputeManager } from '@/lib/workers/compute-manager';
import { isLineEvent, type LineEvent, type LineRunHandle } from '@/lib/workers/line-protocol';
import { LINE_DEBOUNCE_MS, useLine } from './use-line';

// The view registry is empty until Task 14: the K6b fallback runs one fake checked view.
const fakes = vi.hoisted(() => {
  const receipt: Receipt = {
    v: 1,
    operation: 'evaluate',
    input: { expression: '2+3' },
    claim: '5',
    readAs: '2 + 3',
    verdict: 'checked',
    obligations: [],
    checks: [],
    assumptions: [],
    seed: 'use-line',
    elapsedMs: 0,
  };
  const view: ViewResult = {
    id: 'value',
    verdict: 'checked',
    receipt,
    display: { id: 'value', plain: '5', latex: '5' },
    elapsedMs: 0,
  };
  const FAKE_CHECKED_SPEC: ViewSpec = {
    id: 'value',
    rank: 10,
    applies: () => true,
    run: () => view,
  };
  return { receipt, view, FAKE_CHECKED_SPEC };
});

vi.mock('@nextcalc/math-engine/intent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nextcalc/math-engine/intent')>()),
  VIEW_SPECS: [fakes.FAKE_CHECKED_SPEC],
}));

// getComputeManager keeps its real implementation (K6b; mockReset restores it before each case); the
// fake-manager cases replace its return value in beforeEach.
vi.mock('@/lib/workers/compute-manager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/workers/compute-manager')>();
  return { ...actual, getComputeManager: vi.fn(actual.getComputeManager) };
});

type Outcome = Awaited<LineRunHandle['done']>;
type Unit = 'rad' | 'deg';

interface FakeRun {
  readonly runId: number;
  readonly input: string;
  readonly angleUnit: Unit;
  readonly cancel: Mock<() => void>;
  readonly emit: (event: LineEvent) => void;
  readonly finish: (outcome: Outcome) => void;
}

function createFakeManager() {
  const runs: FakeRun[] = [];
  const runLine = vi.fn(
    (input: string, opts: { readonly angleUnit: Unit }, onEvent: (event: LineEvent) => void) => {
      const runId = runs.length + 1;
      const done = Promise.withResolvers<Outcome>();
      const cancel = vi.fn(() => {
        done.resolve('cancelled');
      });
      runs.push({
        runId,
        input,
        angleUnit: opts.angleUnit,
        cancel,
        emit: (event) => {
          act(() => {
            onEvent(event);
          });
        },
        finish: (outcome) => {
          done.resolve(outcome);
        },
      });
      const handle: LineRunHandle = { runId, cancel, done: done.promise };
      return handle;
    },
  );
  return { runs, runLine };
}

const NUMBER: Classification['intent'] = { kind: 'number', text: '2+3' };

const classified = (runId: number, intent: Classification['intent']): LineEvent => ({
  type: 'line.classified',
  runId,
  classification: { intent, rewrites: [], readAs: '' },
});

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const renderLine = (angleUnit: Unit = 'deg') =>
  renderHook((props: { readonly angleUnit: Unit }) => useLine(props), {
    initialProps: { angleUnit },
  });

describe('useLine with a fake compute manager', () => {
  let fake: ReturnType<typeof createFakeManager>;
  /** Each performance mark with the number of views rendered when it was set. */
  let seen: Array<readonly [string, number]>;
  let probe: () => number;
  const marks = (): string[] => seen.map(([name]) => name);

  beforeEach(() => {
    vi.useFakeTimers();
    fake = createFakeManager();
    // Reason for the cast: the hook calls only runLine, the one member the fake implements.
    vi.mocked(getComputeManager).mockReturnValue(fake as unknown as ComputeManager);
    seen = [];
    probe = () => -1;
    vi.spyOn(performance, 'mark').mockImplementation((name: string) => {
      seen.push([name, probe()]);
      // Reason for the cast: the hook ignores the returned entry.
      return {} as PerformanceMark;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('W5: on mount runs the example with example true and no line:input mark; the first input replaces it', () => {
    const { result } = renderLine();
    expect(fake.runLine).toHaveBeenCalledTimes(1);
    expect(fake.runs[0]).toMatchObject({ runId: 1, input: TRY_CHIP_INPUTS[0], angleUnit: 'deg' });
    expect(result.current.input).toBe('');
    expect(result.current.state).toMatchObject({ status: 'running', runId: 1, example: true });
    expect(marks()).toEqual(['line:run:1']);
    const example = fake.runs[0]!;
    example.emit(
      classified(1, { kind: 'function', text: TRY_CHIP_INPUTS[0], variable: 'x', params: [] }),
    );
    example.emit({ type: 'line.view', runId: 1, view: fakes.view });
    example.emit({ type: 'line.done', runId: 1, elapsedMs: 12 });
    expect(result.current.state).toMatchObject({ status: 'settled', example: true });
    expect(result.current.state.views).toEqual([fakes.view]);
    // The hook announces nothing: the polite region is Task 18's, which reads state.example.
    act(() => result.current.setInput('2'));
    expect(example.cancel).toHaveBeenCalledTimes(1);
    expect(result.current.state).toMatchObject({ status: 'pending', example: false });
    // The example's views go with its label (spec 4.3 Empty: the first input event replaces the example run).
    expect(result.current.state.views).toEqual([]);
    expect(marks()).toContain('line:input:1');
  });

  it('W2: ten keystrokes 20 ms apart start one run 80 ms after the last; the next run cancels it', async () => {
    const { result } = renderLine();
    for (let i = 1; i <= 10; i++) {
      act(() => result.current.setInput('1'.repeat(i)));
      await advance(20);
    }
    expect(fake.runLine).toHaveBeenCalledTimes(1); // the example run only
    await advance(LINE_DEBOUNCE_MS - 21);
    expect(fake.runLine).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fake.runLine).toHaveBeenCalledTimes(2);
    expect(fake.runs[1]).toMatchObject({ runId: 2, input: '1111111111' });
    act(() => result.current.setInput('2'));
    await advance(LINE_DEBOUNCE_MS);
    expect(fake.runLine).toHaveBeenCalledTimes(3);
    expect(fake.runs[1]!.cancel).toHaveBeenCalledTimes(1);
    expect(marks().filter((name) => name.startsWith('line:input:'))).toHaveLength(11);
  });

  it('W1: drops every event of a run that is no longer current', async () => {
    const { result } = renderLine();
    act(() => result.current.setInput('2+3'));
    await advance(LINE_DEBOUNCE_MS);
    act(() => result.current.setInput('2+4'));
    await advance(LINE_DEBOUNCE_MS);
    const stale = fake.runs[1]!;
    const current = fake.runs[2]!;
    stale.emit(classified(stale.runId, NUMBER));
    stale.emit({ type: 'line.view', runId: stale.runId, view: fakes.view });
    stale.emit({ type: 'line.done', runId: stale.runId, elapsedMs: 5 });
    expect(result.current.state).toMatchObject({
      status: 'running',
      runId: current.runId,
      classification: null,
      views: [],
    });
    current.emit(classified(current.runId, { kind: 'number', text: '2+4' }));
    expect(result.current.state.classification?.intent).toEqual({ kind: 'number', text: '2+4' });
  });

  it('W4: a line.withheld lands in withheld and never in views', () => {
    const { result } = renderLine();
    const example = fake.runs[0]!;
    const refuted: Receipt = { ...fakes.receipt, verdict: 'refuted' };
    example.emit(classified(1, NUMBER));
    example.emit({
      type: 'line.withheld',
      runId: 1,
      id: 'value',
      receipt: refuted,
      reason: 'refuted',
    });
    example.emit({ type: 'line.withheld', runId: 1, id: 'graph', receipt: null, reason: 'error' });
    example.emit({ type: 'line.done', runId: 1, elapsedMs: 3 });
    expect(result.current.state.views).toEqual([]);
    expect(result.current.state.withheld).toEqual([
      { id: 'value', reason: 'refuted', receipt: refuted },
      { id: 'graph', reason: 'error', receipt: null },
    ]);
    expect(result.current.state.status).toBe('settled');
  });

  it('W3: starts no run during an IME composition, and one 80 ms after compositionend (ruling 108 g)', async () => {
    const { result } = renderLine();
    // A composition that changes nothing starts no run.
    act(() => {
      result.current.compositionProps.onCompositionStart();
      result.current.compositionProps.onCompositionEnd();
    });
    await advance(500);
    expect(fake.runLine).toHaveBeenCalledTimes(1);
    act(() => result.current.compositionProps.onCompositionStart());
    act(() => result.current.setInput('に'));
    act(() => result.current.setInput('にほ'));
    await advance(500);
    expect(fake.runLine).toHaveBeenCalledTimes(1);
    expect(result.current.state.status).toBe('pending');
    act(() => result.current.compositionProps.onCompositionEnd());
    await advance(LINE_DEBOUNCE_MS - 1);
    expect(fake.runLine).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fake.runLine).toHaveBeenCalledTimes(2);
    expect(fake.runs[1]!.input).toBe('にほ');
  });

  it('commit() runs at once with a value given in the same tick and cancels the pending debounce', async () => {
    const { result } = renderLine();
    act(() => {
      result.current.setInput('2+3');
      result.current.commit();
    });
    expect(fake.runLine).toHaveBeenCalledTimes(2);
    expect(fake.runs[1]!.input).toBe('2+3');
    expect(result.current.state.status).toBe('running');
    await advance(LINE_DEBOUNCE_MS * 2);
    expect(fake.runLine).toHaveBeenCalledTimes(2);
  });

  it('walks LineState.status through empty, pending, running, settled, error and unsupported', async () => {
    const { result } = renderLine();
    act(() => result.current.setInput('   '));
    expect(result.current.state).toEqual({
      status: 'empty',
      runId: null,
      classification: null,
      views: [],
      withheld: [],
      example: false,
    });
    expect(fake.runs[0]!.cancel).toHaveBeenCalledTimes(1);

    act(() => result.current.setInput('2+3'));
    expect(result.current.state.status).toBe('pending');
    await advance(LINE_DEBOUNCE_MS);
    expect(result.current.state.status).toBe('running');
    const typed = fake.runs[1]!;
    typed.emit(classified(typed.runId, NUMBER));
    expect(result.current.state.status).toBe('running');
    typed.emit({ type: 'line.done', runId: typed.runId, elapsedMs: 4 });
    expect(result.current.state.status).toBe('settled');

    act(() => result.current.setInput('2+'));
    await advance(LINE_DEBOUNCE_MS);
    const broken = fake.runs[2]!;
    broken.emit(classified(broken.runId, { kind: 'error', code: 'unexpected-end', at: 2 }));
    broken.emit({ type: 'line.done', runId: broken.runId, elapsedMs: 1 });
    expect(result.current.state.status).toBe('error');

    act(() => result.current.setInput('3 m'));
    await advance(LINE_DEBOUNCE_MS);
    const units = fake.runs[3]!;
    units.emit(classified(units.runId, { kind: 'unsupported', reason: 'units' }));
    expect(result.current.state.status).toBe('unsupported');
  });

  it('marks line:input per input, line:run at dispatch and line:first-view after the render that shows it', async () => {
    // The probe reads the count of the latest render: renderHook sets result.current in its own effect, after
    // the hook's effects of the same commit (@testing-library/react 16.3.3, dist/pure.js:336-344), so
    // result.current would still hold the previous render when the first-view effect marks.
    let rendered = 0;
    const { result } = renderHook(
      (props: { readonly angleUnit: Unit }) => {
        const line = useLine(props);
        rendered = line.state.views.length;
        return line;
      },
      { initialProps: { angleUnit: 'deg' } },
    );
    probe = () => rendered;
    act(() => result.current.setInput('2+3'));
    await advance(LINE_DEBOUNCE_MS);
    const run = fake.runs[1]!;
    run.emit(classified(run.runId, NUMBER));
    run.emit({ type: 'line.view', runId: run.runId, view: fakes.view });
    run.emit({ type: 'line.view', runId: run.runId, view: { ...fakes.view, id: 'graph' } });
    // The first-view mark comes from an effect: the view is already rendered (1), never 0 as it would be
    // if the mark were set when the event arrived; the second view sets no second mark.
    expect(seen).toEqual([
      ['line:run:1', -1],
      ['line:input:1', 0],
      ['line:run:2', 0],
      ['line:first-view:2', 1],
    ]);
  });

  it('re-runs the last input with a new angleUnit (ruling 103: the caller owns the unit)', () => {
    const { rerender } = renderLine('deg');
    rerender({ angleUnit: 'rad' });
    expect(fake.runLine).toHaveBeenCalledTimes(2);
    expect(fake.runs[1]).toMatchObject({ input: TRY_CHIP_INPUTS[0], angleUnit: 'rad' });
    expect(fake.runs[0]!.cancel).toHaveBeenCalledTimes(1);
  });

  it('settles a run whose done resolves timeout', async () => {
    const { result } = renderLine();
    await act(async () => {
      fake.runs[0]!.finish('timeout');
    });
    expect(result.current.state.status).toBe('settled');
  });

  it('shows nothing of the previous run when the current run times out before line.classified', async () => {
    const { result } = renderLine();
    act(() => result.current.setInput('2+3'));
    await advance(LINE_DEBOUNCE_MS);
    const answered = fake.runs[1]!;
    answered.emit(classified(answered.runId, NUMBER));
    answered.emit({ type: 'line.view', runId: answered.runId, view: fakes.view });
    answered.emit({ type: 'line.done', runId: answered.runId, elapsedMs: 3 });
    act(() => result.current.setInput('2+4'));
    await advance(LINE_DEBOUNCE_MS);
    // Ruling 110 f: the views of "2+3" never read as the settled answer to "2+4".
    await act(async () => {
      fake.runs[2]!.finish('timeout');
    });
    expect(result.current.state).toMatchObject({
      status: 'settled',
      runId: 3,
      classification: null,
      views: [],
      withheld: [],
    });
  });

  it('stays pending while a newer input waits, through the current run’s classified, done and timeout (E12)', async () => {
    const { result } = renderLine();
    act(() => result.current.setInput('2+'));
    await advance(LINE_DEBOUNCE_MS);
    const a = fake.runs[1]!;
    act(() => result.current.setInput('2+3'));
    expect(result.current.state.status).toBe('pending');
    // The classified guard matters only for an error or unsupported intent: a number intent keeps state.status anyway.
    a.emit(classified(a.runId, { kind: 'error', code: 'unexpected-end', at: 2 }));
    expect(result.current.state.status).toBe('pending');
    a.emit({ type: 'line.done', runId: a.runId, elapsedMs: 3 });
    expect(result.current.state.status).toBe('pending');
    await act(async () => {
      a.finish('timeout');
    });
    expect(result.current.state.status).toBe('pending');
    await advance(LINE_DEBOUNCE_MS);
    expect(result.current.state).toMatchObject({ status: 'running', runId: 3 });
  });

  it('keeps the state when the current run posts an event type the reducer does not know', () => {
    const { result } = renderLine();
    const example = fake.runs[0]!;
    example.emit(classified(1, NUMBER));
    const before = result.current.state;
    // isLineEvent admits any 'line.' type (line-protocol.ts), so a message from a mismatched worker build
    // reaches the reducer as a LineEvent.
    const bogus: unknown = { type: 'line.bogus', runId: example.runId };
    if (!isLineEvent(bogus)) throw new Error('isLineEvent no longer admits an unknown line.* type');
    expect(() => example.emit(bogus)).not.toThrow();
    expect(result.current.state).toBe(before);
  });

  it('cancels the current run and the pending debounce on unmount', async () => {
    // Unmount during the example run cancels that run.
    renderLine().unmount();
    expect(fake.runs[0]!.cancel).toHaveBeenCalledTimes(1);
    // Unmount with a debounce armed starts no run.
    const { result, unmount } = renderLine();
    act(() => result.current.setInput('2+3'));
    unmount();
    await vi.advanceTimersByTimeAsync(LINE_DEBOUNCE_MS * 2);
    expect(fake.runLine).toHaveBeenCalledTimes(2); // the two example runs only
    expect(fake.runs[1]!.cancel).toHaveBeenCalledTimes(1);
  });

  describe('under Activity (preserving-ui-state.md:540, :600: a hide cleans the effects up, a show runs them again)', () => {
    let mode: 'visible' | 'hidden';
    const renderInActivity = (strict = false) => {
      mode = 'visible';
      // reactStrictMode puts StrictMode at the root (@testing-library/react 16.3.3, dist/pure.js:132-133); a
      // StrictMode inside the wrapper component did not replay the effects on mount here.
      return renderHook(() => useLine({ angleUnit: 'deg' }), {
        reactStrictMode: strict,
        wrapper: ({ children }: { readonly children: ReactNode }) => (
          <Activity mode={mode}>{children}</Activity>
        ),
      });
    };
    const show = (next: 'visible' | 'hidden', rerender: () => void) => {
      mode = next;
      act(() => rerender());
    };
    /** The runs whose cancel was never called. */
    const live = () => fake.runs.filter((run) => run.cancel.mock.calls.length === 0);

    it('a hide cancels the run in flight and the next show runs the kept input again', async () => {
      const { result, rerender } = renderInActivity();
      act(() => result.current.setInput('2+3'));
      await advance(LINE_DEBOUNCE_MS);
      expect(result.current.state).toMatchObject({ status: 'running', runId: 2 });
      show('hidden', rerender);
      expect(fake.runs[1]!.cancel).toHaveBeenCalledTimes(1);
      show('visible', rerender);
      expect(fake.runLine).toHaveBeenCalledTimes(3);
      expect(fake.runs[2]).toMatchObject({ runId: 3, input: '2+3' });
      expect(result.current.input).toBe('2+3');
      const again = fake.runs[2]!;
      again.emit(classified(again.runId, NUMBER));
      again.emit({ type: 'line.view', runId: again.runId, view: fakes.view });
      again.emit({ type: 'line.done', runId: again.runId, elapsedMs: 4 });
      expect(result.current.state).toMatchObject({ status: 'settled', runId: 3, example: false });
      expect(result.current.state.views).toEqual([fakes.view]);
    });

    it('a debounce pending at the hide runs its input on the next show, not while hidden', async () => {
      const { result, rerender } = renderInActivity();
      act(() => result.current.setInput('2+3'));
      show('hidden', rerender);
      await advance(LINE_DEBOUNCE_MS * 2);
      expect(fake.runLine).toHaveBeenCalledTimes(1); // the example run only
      show('visible', rerender);
      expect(fake.runLine).toHaveBeenCalledTimes(2);
      expect(fake.runs[1]!.input).toBe('2+3');
      expect(result.current.state).toMatchObject({ status: 'running', runId: 2 });
    });

    it('a hide during the example run runs the example again on the next show', () => {
      const { result, rerender } = renderInActivity();
      show('hidden', rerender);
      expect(fake.runs[0]!.cancel).toHaveBeenCalledTimes(1);
      show('visible', rerender);
      expect(fake.runLine).toHaveBeenCalledTimes(2);
      expect(fake.runs[1]!.input).toBe(TRY_CHIP_INPUTS[0]);
      expect(result.current.state).toMatchObject({ status: 'running', runId: 2, example: true });
    });

    it('a cleared input starts no run on the next show', async () => {
      const { result, rerender } = renderInActivity();
      act(() => result.current.setInput('2+3'));
      await advance(LINE_DEBOUNCE_MS);
      act(() => result.current.setInput(''));
      show('hidden', rerender);
      show('visible', rerender);
      expect(fake.runLine).toHaveBeenCalledTimes(2);
      expect(result.current.state.status).toBe('empty');
    });

    it('a run that settled before the hide is not run again on the next show', async () => {
      const { result, rerender } = renderInActivity();
      act(() => result.current.setInput('2+3'));
      await advance(LINE_DEBOUNCE_MS);
      const typed = fake.runs[1]!;
      typed.emit(classified(typed.runId, NUMBER));
      typed.emit({ type: 'line.done', runId: typed.runId, elapsedMs: 4 });
      await act(async () => {
        typed.finish({ elapsedMs: 4 });
      });
      show('hidden', rerender);
      show('visible', rerender);
      expect(fake.runLine).toHaveBeenCalledTimes(2);
      expect(result.current.state).toMatchObject({ status: 'settled', runId: 2 });
    });

    it('under StrictMode a show leaves exactly one live run of the kept input', async () => {
      const { result, rerender } = renderInActivity(true);
      // StrictMode's extra cleanup and setup on mount cancel the first example run and start it once more.
      expect(fake.runLine).toHaveBeenCalledTimes(2);
      expect(live().map((run) => run.input)).toEqual([TRY_CHIP_INPUTS[0]]);
      act(() => result.current.setInput('2+3'));
      await advance(LINE_DEBOUNCE_MS);
      show('hidden', rerender);
      expect(live()).toEqual([]);
      show('visible', rerender);
      expect(live().map((run) => run.input)).toEqual(['2+3']);
      expect(result.current.state).toMatchObject({ status: 'running', runId: live()[0]!.runId });
    });
  });
});

describe('useLine with the real compute manager (K6b)', () => {
  it('settles a typed input on the main thread when no worker can start', {
    timeout: 20_000,
  }, async () => {
    // `new Worker(…)` throws, so the manager settles ready with no worker (compute-manager.ts initWorker).
    vi.stubGlobal('Worker', undefined);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Load the handlers' module graph before the run's 2000 ms hard timer starts (a cold load is not a run).
    await import('@/lib/workers/line-handlers');
    try {
      const { result } = renderHook(() => useLine({ angleUnit: 'rad' }));
      act(() => result.current.setInput('2+3'));
      await waitFor(
        () => {
          expect(result.current.state).toMatchObject({ status: 'settled', example: false });
        },
        { timeout: 15_000 },
      );
      expect(result.current.state.classification?.intent.kind).toBe('number');
      expect(result.current.state.views.length).toBeGreaterThanOrEqual(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
