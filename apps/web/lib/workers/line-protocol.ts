/**
 * The Line's half of the compute-worker protocol (spec 4.1): the requests the main thread posts, the events
 * the worker posts back, and the constants both sides share. Types and constants only, so the manager, the
 * useLine hook and the handlers import it without importing the worker entry; compute.worker.ts re-exports
 * the two unions, where spec 4.1 places them.
 */
import type { Classification, ViewId, ViewResult } from '@nextcalc/math-engine/intent';
import type { Operation, Receipt, VerifyOptions } from '@nextcalc/math-engine/verify';

export type LineRequest =
  | {
      readonly type: 'line.run';
      readonly runId: number;
      readonly input: string;
      readonly angleUnit: 'rad' | 'deg';
      readonly viewDeadlineMs: number;
    } // default 60
  | { readonly type: 'line.cancel'; readonly runId: number }
  | {
      readonly type: 'verify';
      readonly id: string;
      readonly operation: Operation;
      readonly args: Readonly<Record<string, string | number | boolean>>;
      readonly options?: Omit<VerifyOptions, 'now'>;
    }; // a function cannot be structured-cloned

export type LineEvent =
  | {
      readonly type: 'line.classified';
      readonly runId: number;
      readonly classification: Classification;
    }
  | { readonly type: 'line.view'; readonly runId: number; readonly view: ViewResult }
  | {
      readonly type: 'line.withheld';
      readonly runId: number;
      readonly id: ViewId;
      readonly receipt: Receipt | null;
      readonly reason: 'unverified' | 'refuted' | 'budget' | 'error';
    }
  | { readonly type: 'line.done'; readonly runId: number; readonly elapsedMs: number }
  | { readonly type: 'verify.result'; readonly id: string; readonly receipt: Receipt }
  | { readonly type: 'verify.error'; readonly id: string; readonly error: string };

/** The reasons of a line.withheld event, as a runtime list for the i18n key test (E17). */
export const WITHHELD_REASONS = ['unverified', 'refuted', 'budget', 'error'] as const;
export type WithheldReason = (typeof WITHHELD_REASONS)[number];

/** Per-view soft deadline (spec 4.3 Deadlines). */
export const LINE_VIEW_DEADLINE_MS = 60;
/** Whole-run hard timeout; past it the manager recycles the worker (spec 4.3 Deadlines, ruling 97). */
export const LINE_HARD_TIMEOUT_MS = 2000;
/** A verify request's timeout: the manager's request timeout for the calculator protocol. */
export const VERIFY_TIMEOUT_MS = 10_000;

/** One Line run started by ComputeManager.runLine (spec 4.1). */
export interface LineRunHandle {
  readonly runId: number;
  cancel(): void; // posts line.cancel; later events for this runId are dropped
  readonly done: Promise<{ readonly elapsedMs: number } | 'cancelled' | 'timeout'>;
}

/**
 * True for a message the worker posts on the Line protocol: its `type` starts with 'line.' or 'verify.'.
 * Meant for worker-to-main messages; the calculator protocol's 'success', 'error' and 'ready' never match.
 */
export function isLineEvent(data: unknown): data is LineEvent {
  if (typeof data !== 'object' || data === null || !('type' in data)) return false;
  const { type } = data;
  return typeof type === 'string' && (type.startsWith('line.') || type.startsWith('verify.'));
}
