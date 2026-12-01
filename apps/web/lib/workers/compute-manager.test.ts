import type { Classification, ViewResult, ViewSpec } from '@nextcalc/math-engine/intent';
import type { Receipt } from '@nextcalc/math-engine/verify';
import { afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { ComputeManager } from './compute-manager';
import { type LineEvent, VERIFY_TIMEOUT_MS } from './line-protocol';

// The view registry is empty until Task 14: the fallback runs one fake checked view (K6a).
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
    seed: 'compute-manager',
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

const CLASSIFIED: Classification = {
  intent: { kind: 'number', text: '2+3' },
  rewrites: [],
  readAs: '2 + 3',
};

class FakeWorker {
  static instances: FakeWorker[] = [];
  static failConstruction = false;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  posted: unknown[] = [];
  terminated = false;

  constructor() {
    if (FakeWorker.failConstruction) throw new Error('no worker support');
    FakeWorker.instances.push(this);
  }

  postMessage(message: unknown): void {
    this.posted.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }

  fail(): void {
    this.onerror?.({} as ErrorEvent);
  }
}

const lastWorker = (): FakeWorker => FakeWorker.instances[FakeWorker.instances.length - 1]!;

// The main-thread fallback loads the engine with dynamic imports: runOnMainThread imports
// '@nextcalc/math-engine' and the Line and verify fallbacks import './line-handlers'. The first
// load transforms the whole mathjs/math-engine graph: the file's first case paid 2.5 s for it in
// a lone run and ran past its 10 s case timeout (11.3 s) in a gate under load. Loading both
// here, after the hoisted vi.mock of '@nextcalc/math-engine/intent' is registered, puts that
// one-time cost under this hook's own 60 s timeout, so each case's timeout bounds the case alone
// and the fallback still sees the mock.
beforeAll(async () => {
  await Promise.all([import('@nextcalc/math-engine'), import('./line-handlers')]);
}, 60_000);

describe('ComputeManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWorker.instances = [];
    FakeWorker.failConstruction = false;
    vi.stubGlobal('Worker', FakeWorker);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('evaluates on the main thread when Worker construction fails', async () => {
    FakeWorker.failConstruction = true;
    using manager = new ComputeManager();
    await expect(manager.evaluate('2+3')).resolves.toBe(5);
  });

  it('falls back to the main thread when the worker never signals ready', async () => {
    using manager = new ComputeManager();
    const result = manager.evaluate('2+3');
    await vi.advanceTimersByTimeAsync(5000);
    await expect(result).resolves.toBe(5);
    expect(lastWorker().terminated).toBe(true);
  });

  it('routes requests through a ready worker', async () => {
    using manager = new ComputeManager();
    lastWorker().emit({ type: 'ready' });
    const result = manager.evaluate('2+3');
    await vi.advanceTimersByTimeAsync(0);
    const request = lastWorker().posted[0] as { id: string; type: string };
    expect(request.type).toBe('evaluate');
    lastWorker().emit({ id: request.id, type: 'success', result: 42 });
    await expect(result).resolves.toBe(42);
  });

  it('terminates and respawns the worker when an evaluation times out', async () => {
    using manager = new ComputeManager();
    const first = lastWorker();
    first.emit({ type: 'ready' });
    const result = manager.evaluate('loop');
    const rejection = expect(result).rejects.toThrow('Computation timeout');
    await vi.advanceTimersByTimeAsync(10000);
    await rejection;
    expect(first.terminated).toBe(true);

    await vi.advanceTimersByTimeAsync(100);
    expect(FakeWorker.instances).toHaveLength(2);
  });

  it('stops restarting after repeated crashes and computes on the main thread', async () => {
    using manager = new ComputeManager();
    const early = manager.evaluate('2+3');
    for (let crash = 0; crash < 4; crash++) {
      lastWorker().fail();
      await vi.advanceTimersByTimeAsync(1000);
    }
    // Initial worker plus three restarts; the fourth crash is not restarted.
    expect(FakeWorker.instances).toHaveLength(4);
    await expect(manager.evaluate('2+3')).resolves.toBe(5);
    await expect(early).resolves.toBe(5);
  });

  it('a request issued before a pre-ready crash is served by the respawned worker', async () => {
    using manager = new ComputeManager();
    const result = manager.evaluate('2+3');
    await vi.advanceTimersByTimeAsync(0);
    lastWorker().fail();
    await vi.advanceTimersByTimeAsync(100);
    lastWorker().emit({ type: 'ready' });
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeWorker.instances).toHaveLength(2);
    const request = lastWorker().posted[0] as { id: string };
    lastWorker().emit({ id: request.id, type: 'success', result: 42 });
    await expect(result).resolves.toBe(42);
  });

  it('rejects pending requests when terminated', async () => {
    const manager = new ComputeManager();
    lastWorker().emit({ type: 'ready' });
    const result = manager.evaluate('2+3');
    const rejection = expect(result).rejects.toThrow('Worker terminated');
    await vi.advanceTimersByTimeAsync(0);
    manager.terminate();
    await rejection;
  });
});

describe('ComputeManager: the Line protocol (spec 4.1, ruling 97)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWorker.instances = [];
    FakeWorker.failConstruction = false;
    vi.stubGlobal('Worker', FakeWorker);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('K4: posts line.run with its defaults and routes line.* events to the run they name', async () => {
    using manager = new ComputeManager();
    const worker = lastWorker();
    worker.emit({ type: 'ready' });
    const first: LineEvent[] = [];
    const second: LineEvent[] = [];
    const a = manager.runLine('2+3', { angleUnit: 'rad' }, (event) => {
      first.push(event);
    });
    const b = manager.runLine('sin(30)', { angleUnit: 'deg', viewDeadlineMs: 30 }, (event) => {
      second.push(event);
    });
    await vi.advanceTimersByTimeAsync(0);
    expect([a.runId, b.runId]).toEqual([1, 2]);
    expect(worker.posted).toEqual([
      { type: 'line.run', runId: 1, input: '2+3', angleUnit: 'rad', viewDeadlineMs: 60 },
      { type: 'line.run', runId: 2, input: 'sin(30)', angleUnit: 'deg', viewDeadlineMs: 30 },
    ]);
    worker.emit({ type: 'line.classified', runId: 2, classification: CLASSIFIED });
    worker.emit({ type: 'line.view', runId: 1, view: fakes.view });
    worker.emit({ type: 'line.done', runId: 1, elapsedMs: 7 });
    worker.emit({ type: 'line.done', runId: 2, elapsedMs: 9 });
    expect(first.map((event) => event.type)).toEqual(['line.view', 'line.done']);
    expect(second.map((event) => event.type)).toEqual(['line.classified', 'line.done']);
    await expect(a.done).resolves.toEqual({ elapsedMs: 7 });
    await expect(b.done).resolves.toEqual({ elapsedMs: 9 });
    // A finished run's late event, and an unknown run's, are dropped silently.
    worker.emit({ type: 'line.view', runId: 1, view: fakes.view });
    worker.emit({ type: 'line.view', runId: 99, view: fakes.view });
    expect(first).toHaveLength(2);
  });

  it('K4: cancel posts line.cancel, resolves cancelled and drops the stale run’s later events', async () => {
    using manager = new ComputeManager();
    const worker = lastWorker();
    worker.emit({ type: 'ready' });
    const events: LineEvent[] = [];
    const handle = manager.runLine('2+3', { angleUnit: 'rad' }, (event) => {
      events.push(event);
    });
    await vi.advanceTimersByTimeAsync(0);
    handle.cancel();
    expect(worker.posted.at(-1)).toEqual({ type: 'line.cancel', runId: handle.runId });
    await expect(handle.done).resolves.toBe('cancelled');
    worker.emit({ type: 'line.classified', runId: handle.runId, classification: CLASSIFIED });
    worker.emit({ type: 'line.done', runId: handle.runId, elapsedMs: 3 });
    expect(events).toEqual([]);
  });

  it('K4: verify posts its message and settles by id: verify.result resolves, verify.error rejects', async () => {
    using manager = new ComputeManager();
    const worker = lastWorker();
    worker.emit({ type: 'ready' });
    const solveArgs = { equation: 'x^2 = 4', variable: 'x', claim: '{"kind":"none"}' };
    const ok = manager.verify({ operation: 'solve', args: solveArgs });
    const bad = manager.verify({
      operation: 'evaluate',
      args: { expression: '2+3', claimed: 5 },
      options: { budgetMs: 40 },
    });
    const badRejection = expect(bad).rejects.toThrow('verify args.claimed must be a number');
    await vi.advanceTimersByTimeAsync(0);
    const [solveMessage, evaluateMessage] = worker.posted as Array<Record<string, unknown>>;
    expect(solveMessage).toEqual({
      type: 'verify',
      id: expect.any(String),
      operation: 'solve',
      args: solveArgs,
    });
    expect(solveMessage !== undefined && 'options' in solveMessage).toBe(false);
    expect(evaluateMessage).toEqual({
      type: 'verify',
      id: expect.any(String),
      operation: 'evaluate',
      args: { expression: '2+3', claimed: 5 },
      options: { budgetMs: 40 },
    });
    worker.emit({
      type: 'verify.error',
      id: evaluateMessage?.['id'],
      error: 'verify args.claimed must be a number',
    });
    worker.emit({ type: 'verify.result', id: solveMessage?.['id'], receipt: fakes.receipt });
    await expect(ok).resolves.toBe(fakes.receipt);
    await badRejection;
  });

  it('verify rejects after VERIFY_TIMEOUT_MS and respawns the worker', async () => {
    using manager = new ComputeManager();
    const first = lastWorker();
    first.emit({ type: 'ready' });
    const result = manager.verify({ operation: 'solve', args: { equation: 'x = 1' } });
    const rejection = expect(result).rejects.toThrow('Verification timeout');
    await vi.advanceTimersByTimeAsync(VERIFY_TIMEOUT_MS);
    await rejection;
    expect(first.terminated).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(FakeWorker.instances).toHaveLength(2);
  });

  it('K3: a hard timeout recycles the worker at once and re-sends the pending requests to it', async () => {
    using manager = new ComputeManager();
    const first = lastWorker();
    first.emit({ type: 'ready' });
    const evaluation = manager.evaluate('2+3');
    const verification = manager.verify({ operation: 'solve', args: { equation: 'x = 1' } });
    const events: LineEvent[] = [];
    const handle = manager.runLine('loop', { angleUnit: 'rad' }, (event) => {
      events.push(event);
    });
    await vi.advanceTimersByTimeAsync(0);
    expect((first.posted as Array<{ type: string }>).map((m) => m.type)).toEqual([
      'evaluate',
      'verify',
      'line.run',
    ]);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(handle.done).resolves.toBe('timeout');
    expect(first.terminated).toBe(true);
    // No backoff: the new worker exists at once, and it received the two pending requests as they were.
    expect(FakeWorker.instances).toHaveLength(2);
    const second = lastWorker();
    expect(second.posted).toEqual([first.posted[0], first.posted[1]]);
    second.emit({ type: 'ready' });
    const [evaluateMessage, verifyMessage] = second.posted as Array<{ id: string }>;
    second.emit({ id: evaluateMessage?.id, type: 'success', result: 5 });
    second.emit({ type: 'verify.result', id: verifyMessage?.id, receipt: fakes.receipt });
    await expect(evaluation).resolves.toBe(5);
    await expect(verification).resolves.toBe(fakes.receipt);
    expect(events).toEqual([]);
  });

  it('K3: hard timeouts never count toward MAX_RESTARTS', async () => {
    using manager = new ComputeManager();
    for (let round = 0; round < 4; round++) {
      lastWorker().emit({ type: 'ready' });
      const handle = manager.runLine('loop', { angleUnit: 'rad' }, () => {});
      await vi.advanceTimersByTimeAsync(2000);
      await expect(handle.done).resolves.toBe('timeout');
    }
    // Four recycles; counted restarts would have left the worker after the third (MAX_RESTARTS = 3).
    expect(FakeWorker.instances).toHaveLength(5);
    lastWorker().emit({ type: 'ready' });
    lastWorker().fail();
    // The crash is the first counted restart: its backoff is RESTART_BACKOFF_MS * 2 ** 0 = 100 ms.
    await vi.advanceTimersByTimeAsync(100);
    expect(FakeWorker.instances).toHaveLength(6);
  });

  it('K5: line.done resets the restart count', async () => {
    using manager = new ComputeManager();
    for (let crash = 0; crash < 3; crash++) {
      lastWorker().fail();
      await vi.advanceTimersByTimeAsync(1000);
    }
    // Three counted restarts: one more crash without a reset would end on the main thread.
    expect(FakeWorker.instances).toHaveLength(4);
    lastWorker().emit({ type: 'ready' });
    const handle = manager.runLine('2+3', { angleUnit: 'rad' }, () => {});
    await vi.advanceTimersByTimeAsync(0);
    lastWorker().emit({ type: 'line.done', runId: handle.runId, elapsedMs: 4 });
    await expect(handle.done).resolves.toEqual({ elapsedMs: 4 });
    lastWorker().fail();
    await vi.advanceTimersByTimeAsync(100);
    expect(FakeWorker.instances).toHaveLength(5);
  });

  it('K6a: with no worker, runLine delivers the run on the main thread', {
    timeout: 20_000,
  }, async () => {
    FakeWorker.failConstruction = true;
    using manager = new ComputeManager();
    const events: LineEvent[] = [];
    const handle = manager.runLine('2+3', { angleUnit: 'rad', hardTimeoutMs: 60_000 }, (event) => {
      events.push(event);
    });
    // vi.waitFor advances the fake clock by its interval on every check, so the setTimeout(0) yields run.
    await vi.waitFor(() => expect(events.at(-1)?.type).toBe('line.done'), { timeout: 15_000 });
    expect(events.map((event) => event.type)).toEqual([
      'line.classified',
      'line.view',
      'line.done',
    ]);
    expect(events[1]).toEqual({ type: 'line.view', runId: handle.runId, view: fakes.view });
    await expect(handle.done).resolves.toEqual({ elapsedMs: expect.any(Number) });
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it('K6a: with no worker, verify answers on the main thread', { timeout: 20_000 }, async () => {
    FakeWorker.failConstruction = true;
    using manager = new ComputeManager();
    const claim = JSON.stringify({
      kind: 'set',
      roots: [{ value: -2 }, { value: 2 }],
      complete: true,
    });
    const receipt = await manager.verify({
      operation: 'solve',
      args: { equation: 'x^2 = 4', variable: 'x', claim },
      options: { budgetMs: 10_000 },
    });
    expect(receipt.operation).toBe('solve');
    expect(receipt.verdict).toBe('proved');
    await expect(manager.verify({ operation: 'graph', args: {} })).rejects.toThrow(
      'unsupported operation: graph',
    );
  });

  it('K6a: in fallback mode the hard timeout resolves timeout and starts no worker', async () => {
    using manager = new ComputeManager();
    // The worker never signals ready: after 5000 ms the manager computes on the main thread.
    await vi.advanceTimersByTimeAsync(5000);
    expect(FakeWorker.instances).toHaveLength(1);
    const handle = manager.runLine('2+3', { angleUnit: 'rad', hardTimeoutMs: 1 }, () => {});
    await vi.advanceTimersByTimeAsync(10);
    await expect(handle.done).resolves.toBe('timeout');
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('terminate resolves active and later runs as cancelled', async () => {
    const manager = new ComputeManager();
    lastWorker().emit({ type: 'ready' });
    const active = manager.runLine('2+3', { angleUnit: 'rad' }, () => {});
    await vi.advanceTimersByTimeAsync(0);
    manager.terminate();
    await expect(active.done).resolves.toBe('cancelled');
    const later = manager.runLine('2+3', { angleUnit: 'rad' }, () => {});
    await expect(later.done).resolves.toBe('cancelled');
  });

  it('types verify options without the clock, which cannot be structured-cloned (spec 4.1)', () => {
    type Options = NonNullable<Parameters<ComputeManager['verify']>[0]['options']>;
    expectTypeOf<Options>().not.toHaveProperty('now');
    expectTypeOf<Options>().toHaveProperty('budgetMs');
  });

  it('a run whose worker crashes resolves timeout at once, and its successor is not recycled', async () => {
    using manager = new ComputeManager();
    lastWorker().emit({ type: 'ready' });
    const handle = manager.runLine('2+3', { angleUnit: 'rad' }, () => {});
    let outcome: unknown;
    void handle.done.then((value) => {
      outcome = value;
    });
    await vi.advanceTimersByTimeAsync(0);
    lastWorker().fail();
    await vi.advanceTimersByTimeAsync(0);
    expect(outcome).toBe('timeout');
    await vi.advanceTimersByTimeAsync(100);
    lastWorker().emit({ type: 'ready' });
    await vi.advanceTimersByTimeAsync(2000);
    expect(FakeWorker.instances).toHaveLength(2);
  });
});
