/**
 * Manager for the compute worker.
 *
 * Owns the worker lifecycle, message routing and error recovery. When no worker
 * can be used (construction fails, the worker never signals ready, or it keeps
 * crashing) requests run on the main thread through a dynamic import of the
 * math engine, so an evaluation never waits on a worker that cannot answer.
 */

import type { EvaluationContext } from '@nextcalc/math-engine';
import type { ComputeRequest, ComputeResponse } from './compute.worker';

type PendingRequest = {
  // biome-ignore lint/suspicious/noExplicitAny: heterogeneous promise map requires untyped resolve
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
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

  /** Terminate the current worker and clear its timers. */
  private discardWorker(): void {
    clearTimeout(this.readyTimer);
    this.readyTimer = undefined;
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.terminate();
      this.worker = null;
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
  private handleMessage(event: MessageEvent<ComputeResponse | { type: 'ready' }>): void {
    const data = event.data;

    // Handle worker ready signal
    if (data.type === 'ready') {
      clearTimeout(this.readyTimer);
      this.readyTimer = undefined;
      this.settleReady();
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

      this.pendingRequests.set(id, { resolve, reject, timeout });

      const request: ComputeRequest = {
        id,
        type,
        expression,
        ...(context && { context }),
      };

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
   * Terminate the worker
   */
  terminate(): void {
    this.disposed = true;
    clearTimeout(this.restartTimer);
    this.restartTimer = undefined;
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
