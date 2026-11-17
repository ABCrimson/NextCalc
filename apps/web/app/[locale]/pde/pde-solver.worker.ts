/**
 * Module worker that runs the 2D PDE solvers off the main thread.
 *
 * The page posts one {@link PdeSolveRequest}; the worker answers with one
 * {@link PdeSolveResponse} and transfers every frame's buffer instead of
 * copying it.
 *
 * @module app/pde/pde-solver.worker
 */

import { type PdeFrames, solveHeatPDE2D, solveWavePDE2D } from './pde-solvers';

export interface HeatSolveParams {
  initial: number[][];
  dx: number;
  dt: number;
  alpha: number;
  numSteps: number;
}

export interface WaveSolveParams {
  initial: number[][];
  /** Omitted: the field starts at rest. */
  initialVelocity?: number[][];
  dx: number;
  dt: number;
  c: number;
  numSteps: number;
}

export type PdeSolveRequest =
  | { kind: 'heat'; params: HeatSolveParams }
  | { kind: 'wave'; params: WaveSolveParams };

export type PdeSolveResponse = { ok: true; result: PdeFrames } | { ok: false; error: string };

/** Runs the requested solver; this is the whole worker apart from messaging. */
export function handlePdeSolveRequest(request: PdeSolveRequest): PdeSolveResponse {
  try {
    if (request.kind === 'heat') {
      const { initial, dx, dt, alpha, numSteps } = request.params;
      return { ok: true, result: solveHeatPDE2D(initial, dx, dt, alpha, numSteps) };
    }
    const { initial, initialVelocity, dx, dt, c, numSteps } = request.params;
    return { ok: true, result: solveWavePDE2D(initial, initialVelocity, dx, dt, c, numSteps) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** The buffers a response can hand over to the receiver without copying. */
export function responseTransferList(response: PdeSolveResponse): ArrayBuffer[] {
  return response.ok ? response.result.frames.map((frame) => frame.buffer) : [];
}

// Wire up messaging only inside a worker scope, so tests can import the handler.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = (event: MessageEvent<PdeSolveRequest>) => {
    const response = handlePdeSolveRequest(event.data);
    self.postMessage(response, { transfer: responseTransferList(response) });
  };
}
