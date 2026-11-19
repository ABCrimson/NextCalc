/**
 * Manager for the compute worker.
 *
 * Owns the worker lifecycle and the two protocols the worker speaks: the calculator's evaluate, parse and
 * simplify requests (answered by id), and the Line's (spec 4.1): runLine streams line.* events per runId
 * and verify answers verify.* by id. When no worker can be used (construction fails, the worker never
 * signals ready, or it keeps crashing) both run on the main thread through dynamic imports, so a request
 * never waits on a worker that cannot answer. A Line run past its hard timeout replaces the worker at once
 * without counting a restart, and the pending requests are sent to the new worker again (ruling 97).
 */

import type { EvaluationContext } from '@nextcalc/math-engine';
import type { Receipt } from '@nextcalc/math-engine/verify';
import type { ComputeRequest, ComputeResponse } from './compute.worker';
import type { LineSession } from './line-handlers';
import {
  isLineEvent,
  LINE_HARD_TIMEOUT_MS,
  LINE_VIEW_DEADLINE_MS,
  type LineEvent,
  type LineRequest,
  type LineRunHandle,
  VERIFY_TIMEOUT_MS,
} from './line-protocol';

type RunRequest = Extract<LineRequest, { type: 'line.run' }>;
type VerifyMessage = Extract<LineRequest, { type: 'verify' }>;
type LineRunOutcome = Awaited<LineRunHandle['done']>;

type PendingRequest = {
  // biome-ignore lint/suspicious/noExplicitAny: heterogeneous promise map requires untyped resolve
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
  /** The message as posted; a Line recycle sends it to the new worker again (ruling 97). */
  message: ComputeRequest | VerifyMessage;
};

/** A Line run whose `done` has not settled. */
type ActiveLineRun = {
  readonly onEvent: (event: LineEvent) => void;
  readonly settle: (outcome: LineRunOutcome) => void;
  hardTimer: ReturnType<typeof setTimeout> | undefined;
  /** Where the run was dispatched; null while it waits for `ready`. */
  target: 'worker' | 'main' | null;
};

/** Time a fresh worker has to post its ready message before the main thread takes over. */
const READY_TIMEOUT_MS = 5000;
/** Consecutive worker restarts allowed before the manager stays on the main thread. */
const MAX_RESTARTS = 3;
/** First restart delay; doubles with every consecutive restart. */
const RESTART_BACKOFF_MS = 100;

export class ComputeManager {
  private worker: Worker | null = null;
  private pendingRequests = new Map<string, PendingRequest>();
  private ready = Promise.withResolvers<void>();
  private readySettled = false;
  private readyTimer: ReturnType<typeof setTimeout> | undefined;
  private restartTimer: ReturnType<typeof setTimeout> | undefined;
  private restarts = 0;
  private disposed = false;
  private lineRuns = new Map<number, ActiveLineRun>();
  private nextRunId = 1;
  /** Cancel flags of the main-thread runs: a run is cancelled once it is no longer active. */
  private readonly mainThreadSession: LineSession = {
    cancel: (runId) => this.finishLineRun(runId, 'cancelled'),
    isCancelled: (runId) => !this.lineRuns.has(runId),
  };

  constructor() {
    this.initWorker();
  }

  /**
   * Initialize the compute worker. A construction failure or a missing ready
   * signal settles `ready` with no worker, which routes requests to the main thread.
   */
  private initWorker(): void {
    this.restartTimer = undefined;
    if (this.disposed) return;

    try {
      // In Next.js, we need to use URL constructor for worker
      const worker = new Worker(new URL('./compute.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = this.handleMessage.bind(this);
      worker.onerror = this.handleError.bind(this);
      this.worker = worker;
      this.readyTimer = setTimeout(() => {
        console.warn('Compute worker did not become ready; computing on the main thread');
        this.abandonWorker();
      }, READY_TIMEOUT_MS);
    } catch (error) {
      console.error('Failed to initialize compute worker:', error);
      this.abandonWorker();
    }
  }

  /** Drop the worker and settle `ready` so requests use the main thread. */
  private abandonWorker(): void {
    this.discardWorker();
    this.rejectAll(new Error('Worker unavailable'));
    this.settleReady();
  }

  /** Settle `ready` and remember it, so a respawn only allocates a new deferred when needed. */
  private settleReady(): void {
    this.readySettled = true;
    this.ready.resolve();
  }

  /**
   * Terminate the current worker and clear its timers. Line runs dispatched to it can no longer finish:
   * they resolve 'timeout', and their undelivered views stay silent (spec 4.1).
   */
  private discardWorker(): void {
    clearTimeout(this.readyTimer);
    this.readyTimer = undefined;
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.terminate();
      this.worker = null;
    }
    for (const [runId, run] of [...this.lineRuns]) {
      if (run.target === 'worker') this.finishLineRun(runId, 'timeout');
    }
  }

  private rejectAll(error: Error): void {
    for (const [id, pending] of this.pendingRequests.entries()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
      this.pendingRequests.delete(id);
    }
  }

  /**
   * Replace the worker after a failure: reject in-flight requests, then respawn
   * with exponential backoff. After MAX_RESTARTS consecutive restarts without a
   * successful response the manager stays on the main thread.
   */
  private respawn(reason: string): void {
    this.discardWorker();
    this.rejectAll(new Error(reason));
    if (this.disposed) return;

    this.restarts += 1;
    if (this.restarts > MAX_RESTARTS) {
      console.warn('Compute worker keeps failing; computing on the main thread');
      this.settleReady();
      return;
    }

    // Keep an unsettled deferred so requests already awaiting it wake on the next worker.
    if (this.readySettled) {
      this.ready = Promise.withResolvers<void>();
      this.readySettled = false;
    }
    const delay = RESTART_BACKOFF_MS * 2 ** (this.restarts - 1);
    this.restartTimer = setTimeout(() => this.initWorker(), delay);
  }

  /**
   * Handle messages from worker
   */
  private handleMessage(
    event: MessageEvent<ComputeResponse | LineEvent | { type: 'ready' }>,
  ): void {
    const data = event.data;

    // Handle worker ready signal
    if (data.type === 'ready') {
      clearTimeout(this.readyTimer);
      this.readyTimer = undefined;
      this.settleReady();
      return;
    }

    // The Line protocol (spec 4.1): line.* by runId, verify.* by id.
    if (isLineEvent(data)) {
      this.handleLineEvent(data);
      return;
    }

    const response = data;
    const pending = this.pendingRequests.get(response.id);

    if (!pending) {
      console.warn(`Received response for unknown request: ${response.id}`);
      return;
    }

    // Clear timeout
    clearTimeout(pending.timeout);
    this.pendingRequests.delete(response.id);
    this.restarts = 0;

    if (response.type === 'success') {
      pending.resolve(response.result);
    } else {
      pending.reject(new Error(response.error || 'Computation failed'));
    }
  }

  /** A Line-protocol message from the worker. A verify answer or a run's line.done proves the worker healthy: `restarts` resets. */
  private handleLineEvent(event: LineEvent): void {
    switch (event.type) {
      case 'verify.result':
      case 'verify.error': {
        const pending = this.pendingRequests.get(event.id);
        if (!pending) return; // already timed out or rejected
        clearTimeout(pending.timeout);
        this.pendingRequests.delete(event.id);
        this.restarts = 0;
        if (event.type === 'verify.result') pending.resolve(event.receipt);
        else pending.reject(new Error(event.error));
        return;
      }
      default:
        if (event.type === 'line.done') this.restarts = 0;
        this.routeLineEvent(event);
    }
  }

  /** Delivers a line.* event to its run; an event for an unknown, cancelled or timed-out run is dropped. */
  private routeLineEvent(event: LineEvent): void {
    if (!('runId' in event)) return;
    const run = this.lineRuns.get(event.runId);
    if (run === undefined) return;
    run.onEvent(event);
    if (event.type === 'line.done') this.finishLineRun(event.runId, { elapsedMs: event.elapsedMs });
  }

  /** Settles a run's `done` once and forgets the run, so its later events are dropped. */
  private finishLineRun(runId: number, outcome: LineRunOutcome): void {
    const run = this.lineRuns.get(runId);
    if (run === undefined) return;
    this.lineRuns.delete(runId);
    clearTimeout(run.hardTimer);
    run.settle(outcome);
  }

  private cancelLineRun(runId: number): void {
    const run = this.lineRuns.get(runId);
    if (run === undefined) return;
    if (run.target === 'worker' && this.worker) {
      const cancel: LineRequest = { type: 'line.cancel', runId };
      this.worker.postMessage(cancel);
    }
    this.finishLineRun(runId, 'cancelled');
  }

  /** Sends a run to the worker, or runs it on the main thread when there is none (spec 4.1 fallback). */
  private async dispatchLineRun(request: RunRequest, hardTimeoutMs: number): Promise<void> {
    // Wait for the worker to be ready, or for the fallback decision
    await this.ready.promise;
    const run = this.lineRuns.get(request.runId);
    if (run === undefined) return; // cancelled while waiting
    if (this.disposed) {
      this.finishLineRun(request.runId, 'cancelled');
      return;
    }

    const worker = this.worker;
    if (worker) {
      run.target = 'worker';
      run.hardTimer = setTimeout(() => this.lineRunTimedOut(request.runId), hardTimeoutMs);
      worker.postMessage(request);
      return;
    }

    // Fallback: the same loop on the main thread. Its hard timeout terminates nothing; finishing the run
    // is its cancel flag, read between views through mainThreadSession.
    run.target = 'main';
    run.hardTimer = setTimeout(() => this.finishLineRun(request.runId, 'timeout'), hardTimeoutMs);
    const { runLineRequest } = await import('./line-handlers');
    if (!this.lineRuns.has(request.runId)) return;
    await runLineRequest(request, this.mainThreadSession, (event) => this.routeLineEvent(event));
  }

  private lineRunTimedOut(runId: number): void {
    if (!this.lineRuns.has(runId)) return;
    this.finishLineRun(runId, 'timeout');
    this.recycleForLine();
  }

  /**
   * The Line's exit from a runaway view (ruling 97): terminate the worker and start a new one at once. This
   * is not respawn(): it never counts toward MAX_RESTARTS and sends every pending calculator and verify request
   * to the new worker (they are pure; a request runs again after every recycle until it is answered or its own
   * timeout rejects it); a new worker that fails to construct or does not post `ready` within READY_TIMEOUT_MS
   * rejects them (abandonWorker).
   */
  private recycleForLine(): void {
    if (this.disposed || this.worker === null) return; // a respawn is already under way
    this.discardWorker();
    // Requests that wait for `ready` from now on wait for the new worker.
    if (this.readySettled) {
      this.ready = Promise.withResolvers<void>();
      this.readySettled = false;
    }
    this.initWorker();
    const worker = this.worker;
    if (worker === null) return; // construction failed: abandonWorker rejected the pending requests
    for (const pending of this.pendingRequests.values()) worker.postMessage(pending.message);
  }

  /**
   * Handle worker errors
   */
  private handleError(error: ErrorEvent): void {
    console.error('Worker error:', error);
    this.respawn('Worker encountered an error');
  }

  /**
   * Run a request on the main thread through the math engine.
   */
  private async runOnMainThread(
    type: ComputeRequest['type'],
    expression: string,
    context?: EvaluationContext,
  ): Promise<unknown> {
    const engine = await import('@nextcalc/math-engine');
    switch (type) {
      case 'evaluate': {
        const result = engine.evaluate(expression, context);
        if (result.success) return result.value;
        throw result.error;
      }
      case 'parse':
        return engine.parse(expression);
      case 'simplify':
        return engine.simplify(engine.parse(expression));
      default: {
        const exhaustive: never = type;
        throw new Error(`Unknown compute type: ${exhaustive}`);
      }
    }
  }

  /**
   * Send a compute request to the worker (or the main thread when no worker is usable)
   */
  private async sendRequest<T>(
    type: ComputeRequest['type'],
    expression: string,
    context?: EvaluationContext,
    timeoutMs = 10000,
  ): Promise<T> {
    if (this.disposed) {
      throw new Error('Worker terminated');
    }

    // Wait for the worker to be ready, or for the fallback decision
    await this.ready.promise;

    const worker = this.worker;
    if (!worker) {
      if (this.disposed) throw new Error('Worker terminated');
      return (await this.runOnMainThread(type, expression, context)) as T;
    }

    const id = crypto.randomUUID();

    return new Promise<T>((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (!this.pendingRequests.has(id)) return;
        // The worker is still computing: stop it and start a fresh one.
        this.pendingRequests.delete(id);
        reject(new Error('Computation timeout'));
        this.respawn('Worker restarted after a computation timed out');
      }, timeoutMs);

      const request: ComputeRequest = {
        id,
        type,
        expression,
        ...(context && { context }),
      };

      this.pendingRequests.set(id, { resolve, reject, timeout, message: request });
      worker.postMessage(request);
    });
  }

  /**
   * Evaluate an expression in the worker
   */
  async evaluate(
    expression: string,
    context?: EvaluationContext,
  ): Promise<number | bigint | string> {
    return this.sendRequest('evaluate', expression, context);
  }

  /**
   * Parse an expression in the worker
   */
  async parse(expression: string): Promise<unknown> {
    return this.sendRequest('parse', expression);
  }

  /**
   * Simplify an expression in the worker
   */
  async simplify(expression: string): Promise<unknown> {
    return this.sendRequest('simplify', expression);
  }

  /**
   * Run one Line input (spec 4.1): events reach `onEvent` as the views land, and `done` settles once with
   * the run's elapsed time, 'cancelled' or 'timeout'.
   */
  runLine(
    input: string,
    opts: {
      readonly angleUnit: 'rad' | 'deg';
      readonly viewDeadlineMs?: number;
      readonly hardTimeoutMs?: number;
    }, // 60, 2000
    onEvent: (event: LineEvent) => void,
  ): LineRunHandle {
    const runId = this.nextRunId;
    this.nextRunId += 1;
    const done = Promise.withResolvers<LineRunOutcome>();
    this.lineRuns.set(runId, { onEvent, settle: done.resolve, hardTimer: undefined, target: null });
    const request: RunRequest = {
      type: 'line.run',
      runId,
      input,
      angleUnit: opts.angleUnit,
      viewDeadlineMs: opts.viewDeadlineMs ?? LINE_VIEW_DEADLINE_MS,
    };
    void this.dispatchLineRun(request, opts.hardTimeoutMs ?? LINE_HARD_TIMEOUT_MS).catch(
      (error: unknown) => {
        // A failed chunk load, or an onEvent that throws during a main-thread run, reaches here; `done` must settle.
        console.error('Line run failed:', error);
        this.finishLineRun(runId, 'timeout');
      },
    );
    return { runId, cancel: () => this.cancelLineRun(runId), done: done.promise };
  }

  /** Run one verifier (spec 4.1 `verify`) in the worker, or on the main thread when there is none. */
  async verify(
    request: Omit<Extract<LineRequest, { type: 'verify' }>, 'type' | 'id'>,
  ): Promise<Receipt> {
    if (this.disposed) throw new Error('Worker terminated');
    await this.ready.promise;
    const message: VerifyMessage = {
      type: 'verify',
      id: crypto.randomUUID(),
      operation: request.operation,
      args: request.args,
      ...(request.options === undefined ? {} : { options: request.options }),
    };

    const worker = this.worker;
    if (!worker) {
      if (this.disposed) throw new Error('Worker terminated');
      const { handleVerifyRequest } = await import('./line-handlers');
      const answer = handleVerifyRequest(message);
      if (answer.type === 'verify.result') return answer.receipt;
      throw new Error(answer.type === 'verify.error' ? answer.error : 'Verification failed');
    }

    return new Promise<Receipt>((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (!this.pendingRequests.has(message.id)) return;
        // The worker is stuck: stop it and start a fresh one, as for a computation timeout.
        this.pendingRequests.delete(message.id);
        reject(new Error('Verification timeout'));
        this.respawn('Worker restarted after a verification timed out');
      }, VERIFY_TIMEOUT_MS);
      this.pendingRequests.set(message.id, { resolve, reject, timeout, message });
      worker.postMessage(message);
    });
  }

  /**
   * Terminate the worker
   */
  terminate(): void {
    this.disposed = true;
    clearTimeout(this.restartTimer);
    this.restartTimer = undefined;
    for (const runId of [...this.lineRuns.keys()]) this.finishLineRun(runId, 'cancelled');
    this.discardWorker();
    this.rejectAll(new Error('Worker terminated'));
    this.settleReady();
  }

  /**
   * Enables `using` declarations (TC39 Explicit Resource Management).
   * `using mgr = new ComputeManager()` will auto-terminate on scope exit.
   */
  [Symbol.dispose](): void {
    this.terminate();
  }
}

// Singleton instance
let computeManagerInstance: ComputeManager | null = null;

/**
 * Get the global compute manager instance
 */
export function getComputeManager(): ComputeManager {
  if (!computeManagerInstance) {
    computeManagerInstance = new ComputeManager();
  }
  return computeManagerInstance;
}
