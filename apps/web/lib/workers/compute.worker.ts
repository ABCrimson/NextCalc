/**
 * Web Worker for the engine work the main thread hands off: the calculator's evaluate, parse and simplify
 * requests (ComputeRequest), and the Line's line.run, line.cancel and verify requests (LineRequest, spec
 * 4.1). The handlers are exported pure functions and the messaging is wired only inside a worker scope, so
 * tests import this module directly (ruling 97, the shape of app/[locale]/pde/pde-solver.worker.ts).
 */

import { type EvaluationContext, evaluate, parse, simplify } from '@nextcalc/math-engine';
import {
  createLineSession,
  handleVerifyRequest,
  type LineSession,
  runLineRequest,
} from './line-handlers';
import type { LineEvent, LineRequest } from './line-protocol';

export type { LineEvent, LineRequest };

// Message types for worker communication
export interface ComputeRequest {
  id: string;
  type: 'evaluate' | 'parse' | 'simplify';
  expression: string;
  context?: EvaluationContext;
}

export interface ComputeResponse {
  id: string;
  type: 'success' | 'error';
  // The math engine returns heterogeneous results (number, bigint, complex,
  // matrix, AST node, …) depending on the request type. Callers narrow.
  result?: unknown;
  error?: string;
}

/** Answers one calculator request; an engine error becomes an `error` response, never a throw. */
export function handleComputeRequest(request: ComputeRequest): ComputeResponse {
  const { id, type, expression, context } = request;
  try {
    let result: unknown;
    switch (type) {
      case 'evaluate': {
        const evalResult = evaluate(expression, context);
        if (!evalResult.success) throw evalResult.error;
        result = evalResult.value;
        break;
      }
      case 'parse':
        result = parse(expression);
        break;
      case 'simplify':
        // Parse and simplify the expression using symbolic simplification
        result = simplify(parse(expression));
        break;
      default:
        throw new Error(`Unknown compute type: ${type}`);
    }
    return { id, type: 'success', result };
  } catch (error) {
    return { id, type: 'error', error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Routes one message from the main thread: line.run starts a run whose events reach `post` as they happen,
 * line.cancel marks that run in `session`, verify is answered at once, and anything else is a calculator
 * request.
 */
export function dispatchWorkerMessage(
  data: ComputeRequest | LineRequest,
  session: LineSession,
  post: (message: ComputeResponse | LineEvent) => void,
): void {
  switch (data.type) {
    case 'line.run':
      void runLineRequest(data, session, post);
      return;
    case 'line.cancel':
      session.cancel(data.runId);
      return;
    case 'verify':
      post(handleVerifyRequest(data));
      return;
    default:
      post(handleComputeRequest(data));
  }
}

// Wire up messaging only inside a worker scope, so tests can import the handlers.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const session = createLineSession();
  const post = (message: ComputeResponse | LineEvent | { readonly type: 'ready' }): void => {
    self.postMessage(message);
  };
  self.onmessage = (event: MessageEvent<ComputeRequest | LineRequest>) => {
    dispatchWorkerMessage(event.data, session, post);
  };
  // Signal that the worker is ready
  post({ type: 'ready' });
}
