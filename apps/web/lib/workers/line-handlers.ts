/**
 * The Line's worker handlers as pure functions (spec 4.1, ruling 97). compute.worker.ts wires them to its
 * messages, the compute manager runs them on the main thread when no worker is available, and the tests
 * call them directly.
 */
import {
  classifyInput,
  VIEW_SPECS,
  type ViewContext,
  type ViewResult,
  type ViewSpec,
  viewsFor,
} from '@nextcalc/math-engine/intent';
import {
  type Receipt,
  type RootsClaim,
  type VerifyOptions,
  verifyDerivative,
  verifyEvaluation,
  verifyRoots,
} from '@nextcalc/math-engine/verify';
import type { LineEvent, LineRequest, WithheldReason } from './line-protocol';

type RunRequest = Extract<LineRequest, { type: 'line.run' }>;
type VerifyRequestMessage = Extract<LineRequest, { type: 'verify' }>;

/** The cancel flags of one worker (or of the main-thread fallback). */
export interface LineSession {
  cancel(runId: number): void;
  isCancelled(runId: number): boolean;
}

export function createLineSession(): LineSession {
  // One entry per cancelled run of this worker's lifetime: a few numbers per typed line.
  const cancelled = new Set<number>();
  return {
    cancel: (runId) => {
      cancelled.add(runId);
    },
    isCancelled: (runId) => cancelled.has(runId),
  };
}

export interface LineRunDeps {
  readonly now: () => number; // default () => performance.now()
  readonly yieldToEventLoop: () => Promise<void>; // default: a setTimeout(0) promise, so line.cancel is read
  readonly specs: readonly ViewSpec[]; // default VIEW_SPECS
}

/** Spec 4.1 step 3: a macrotask yield, so a line.cancel message queued behind this run is delivered. */
const yieldMacrotask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** Why a view that is not proved or checked is withheld. */
function withheldReason(receipt: Receipt): Exclude<WithheldReason, 'error'> {
  if (receipt.verdict === 'refuted') return 'refuted';
  const ranOutOfTime =
    receipt.checks.length > 0 &&
    receipt.checks.every((check) => check.status === 'skipped' && check.reason === 'budget');
  return ranOutOfTime ? 'budget' : 'unverified';
}

/**
 * One run: posts line.classified, then for each applicable view in rank order (yielding between views and
 * stopping silently when cancelled) either line.view (verdict proved or checked) or line.withheld (unverified,
 * refuted, budget when every check is skipped `budget`, error when run threw), then line.done.
 */
export async function runLineRequest(
  request: RunRequest,
  session: LineSession,
  post: (event: LineEvent) => void,
  deps: Partial<LineRunDeps> = {},
): Promise<void> {
  const now = deps.now ?? (() => performance.now());
  const pause = deps.yieldToEventLoop ?? yieldMacrotask;
  const specs = deps.specs ?? VIEW_SPECS;
  const { runId, angleUnit, viewDeadlineMs } = request;
  const startedAt = now();

  const classification = classifyInput(request.input);
  post({ type: 'line.classified', runId, classification });

  for (const spec of viewsFor(classification.intent, specs)) {
    await pause();
    if (session.isCancelled(runId)) return;
    const ctx: ViewContext = { angleUnit, softDeadlineAt: now() + viewDeadlineMs, now };
    let result: ViewResult | null;
    try {
      result = spec.run(classification.intent, ctx);
    } catch {
      post({ type: 'line.withheld', runId, id: spec.id, receipt: null, reason: 'error' });
      continue;
    }
    if (result === null) continue;
    // P7: only a proved or checked receipt is ever posted as a view.
    const { verdict } = result.receipt;
    if (verdict === 'proved' || verdict === 'checked') {
      post({ type: 'line.view', runId, view: result });
    } else {
      post({
        type: 'line.withheld',
        runId,
        id: spec.id,
        receipt: result.receipt,
        reason: withheldReason(result.receipt),
      });
    }
  }

  await pause();
  if (session.isCancelled(runId)) return;
  post({ type: 'line.done', runId, elapsedMs: now() - startedAt });
}

/** A string argument of a verify request; anything else is a malformed request. */
function stringArg(args: VerifyRequestMessage['args'], key: string): string {
  const value = args[key];
  if (typeof value !== 'string') throw new Error(`verify args.${key} must be a string`);
  return value;
}

/** verify.result with the receipt, or verify.error with the message; dispatches on `operation`. */
export function handleVerifyRequest(request: VerifyRequestMessage): LineEvent {
  const { id, operation, args } = request;
  // The worker always uses performance.now: a verify message carries no clock (spec 4.1).
  const options: VerifyOptions = request.options ?? {};
  try {
    switch (operation) {
      case 'solve': {
        // The claim crosses the boundary as JSON; verifyRoots judges its shape (roots.wellFormed).
        const claim: RootsClaim = JSON.parse(stringArg(args, 'claim'));
        const receipt = verifyRoots(
          stringArg(args, 'equation'),
          stringArg(args, 'variable'),
          claim,
          options,
        );
        return { type: 'verify.result', id, receipt };
      }
      case 'evaluate': {
        // The claim crosses the boundary as a number (structured clone keeps Infinity and NaN).
        const claimed = args['claimed'];
        if (typeof claimed !== 'number') throw new Error('verify args.claimed must be a number');
        const receipt = verifyEvaluation(stringArg(args, 'expression'), claimed, options);
        return { type: 'verify.result', id, receipt };
      }
      case 'differentiate': {
        const receipt = verifyDerivative(
          stringArg(args, 'f'),
          stringArg(args, 'claimed'),
          stringArg(args, 'variable'),
          options,
        );
        return { type: 'verify.result', id, receipt };
      }
      // 'graph' never gets a row: its claim is a closure.
      default:
        return { type: 'verify.error', id, error: `unsupported operation: ${operation}` };
    }
  } catch (error) {
    return {
      type: 'verify.error',
      id,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
