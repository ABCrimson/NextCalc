/**
 * The Line's worker handlers (spec 4.1, ruling 97): one run's event sequence, the withheld reasons
 * (P7: only proved or checked views are posted as line.view), cancel between views (K1), the per-view
 * soft deadline (K2), and the verify dispatch. Fake view specs stand in for the registry; the receipts
 * are hand-built, so no verifier's behaviour is assumed.
 */
import {
  classifyInput,
  type Intent,
  type ViewContext,
  type ViewId,
  type ViewResult,
  type ViewSpec,
} from '@nextcalc/math-engine/intent';
import {
  type CheckOutcome,
  type Receipt,
  type Verdict,
  verifyRoots,
} from '@nextcalc/math-engine/verify';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { createLineSession, handleVerifyRequest, runLineRequest } from './line-handlers';
import { isLineEvent, type LineEvent, type LineRequest, WITHHELD_REASONS } from './line-protocol';

const RECEIPT: Receipt = {
  v: 1,
  operation: 'evaluate',
  input: { expression: '2+3' },
  claim: '5',
  readAs: '2 + 3',
  verdict: 'checked',
  obligations: [],
  checks: [],
  assumptions: [],
  seed: 'line-handlers',
  elapsedMs: 0,
};

const receipt = (verdict: Verdict, checks: readonly CheckOutcome[] = []): Receipt => ({
  ...RECEIPT,
  verdict,
  checks,
});

const skipped = (reason: 'budget' | 'inconclusive'): CheckOutcome => ({
  checkId: 'roots.finite',
  obligations: ['roots.wellFormed'],
  strength: 'exact',
  params: {},
  status: 'skipped',
  reason,
});

const viewOf = (id: ViewId, r: Receipt): ViewResult => ({
  id,
  verdict: r.verdict,
  receipt: r,
  display: { id: 'value', plain: '5', latex: '5' },
  elapsedMs: 0,
});

const spec = (
  id: ViewId,
  rank: number,
  run: (intent: Intent, ctx: ViewContext) => ViewResult | null,
): ViewSpec => ({ id, rank, applies: () => true, run });

const RUN: Extract<LineRequest, { type: 'line.run' }> = {
  type: 'line.run',
  runId: 1,
  input: '2+3',
  angleUnit: 'rad',
  viewDeadlineMs: 60,
};

const noYield = async (): Promise<void> => {};

function collect(): { readonly events: LineEvent[]; readonly post: (event: LineEvent) => void } {
  const events: LineEvent[] = [];
  return {
    events,
    post: (event) => {
      events.push(event);
    },
  };
}

describe('runLineRequest (spec 4.1 worker behaviour)', () => {
  it('posts line.classified, the proved and checked views in rank order, then line.done', async () => {
    let t = 1000;
    const { events, post } = collect();
    await runLineRequest(RUN, createLineSession(), post, {
      now: () => t,
      yieldToEventLoop: noYield,
      specs: [
        spec('graph', 20, () => {
          t += 5;
          return viewOf('graph', receipt('checked'));
        }),
        spec('value', 10, () => {
          t += 5;
          return viewOf('value', receipt('proved'));
        }),
      ],
    });
    expect(events).toEqual([
      { type: 'line.classified', runId: 1, classification: classifyInput('2+3') },
      { type: 'line.view', runId: 1, view: viewOf('value', receipt('proved')) },
      { type: 'line.view', runId: 1, view: viewOf('graph', receipt('checked')) },
      { type: 'line.done', runId: 1, elapsedMs: 10 },
    ]);
  });

  it('withholds unverified, refuted, budget and error views and posts nothing for null (P7)', async () => {
    const { events, post } = collect();
    const unverified = receipt('unverified', [skipped('inconclusive'), skipped('budget')]);
    const refuted = receipt('refuted');
    const budget = receipt('unverified', [skipped('budget'), skipped('budget')]);
    const noChecks = receipt('unverified');
    await runLineRequest(RUN, createLineSession(), post, {
      now: () => 0,
      yieldToEventLoop: noYield,
      specs: [
        spec('value', 10, () => viewOf('value', unverified)),
        spec('exact', 15, () => viewOf('exact', refuted)),
        spec('graph', 20, () => viewOf('graph', budget)),
        spec('roots', 30, () => {
          throw new Error('producer failed');
        }),
        spec('derivative', 40, () => null),
        spec('check', 50, () => viewOf('check', noChecks)),
      ],
    });
    expect(events).toEqual([
      { type: 'line.classified', runId: 1, classification: classifyInput('2+3') },
      { type: 'line.withheld', runId: 1, id: 'value', receipt: unverified, reason: 'unverified' },
      { type: 'line.withheld', runId: 1, id: 'exact', receipt: refuted, reason: 'refuted' },
      { type: 'line.withheld', runId: 1, id: 'graph', receipt: budget, reason: 'budget' },
      { type: 'line.withheld', runId: 1, id: 'roots', receipt: null, reason: 'error' },
      { type: 'line.withheld', runId: 1, id: 'check', receipt: noChecks, reason: 'unverified' },
      { type: 'line.done', runId: 1, elapsedMs: 0 },
    ]);
    expect(events.filter((event) => event.type === 'line.view')).toEqual([]);
  });

  it('K1: a line.cancel between views stops the run at the next yield, with no line.done', async () => {
    const session = createLineSession();
    const { events, post } = collect();
    let yields = 0;
    await runLineRequest(RUN, session, post, {
      now: () => 0,
      // The second yield comes after the first view: the cancel lands between views.
      yieldToEventLoop: async () => {
        yields += 1;
        if (yields === 2) session.cancel(1);
      },
      specs: [
        spec('value', 10, () => viewOf('value', receipt('proved'))),
        spec('graph', 20, () => viewOf('graph', receipt('checked'))),
        spec('roots', 30, () => viewOf('roots', receipt('proved'))),
      ],
    });
    expect(events.map((event) => event.type)).toEqual(['line.classified', 'line.view']);
    expect(session.isCancelled(1)).toBe(true);
    expect(session.isCancelled(2)).toBe(false);
  });

  it('K1: a run cancelled before its first view posts only line.classified', async () => {
    const session = createLineSession();
    session.cancel(1);
    const { events, post } = collect();
    await runLineRequest(RUN, session, post, {
      now: () => 0,
      yieldToEventLoop: noYield,
      specs: [spec('value', 10, () => viewOf('value', receipt('proved')))],
    });
    expect(events.map((event) => event.type)).toEqual(['line.classified']);
  });

  it('K2: gives each view its own soft deadline and withholds a view that overran it as budget', async () => {
    let t = 1000;
    const seen: Array<{ readonly deadline: number; readonly unit: string }> = [];
    const overran = receipt('unverified', [skipped('budget')]);
    // A view that honours ctx as spec 3.9.3 requires: past the deadline its receipt is all budget skips.
    const timed = (id: ViewId, rank: number, cost: number): ViewSpec =>
      spec(id, rank, (_intent, ctx) => {
        seen.push({ deadline: ctx.softDeadlineAt, unit: ctx.angleUnit });
        t += cost;
        return ctx.now() > ctx.softDeadlineAt
          ? viewOf(id, overran)
          : viewOf(id, receipt('checked'));
      });
    const { events, post } = collect();
    await runLineRequest({ ...RUN, angleUnit: 'deg' }, createLineSession(), post, {
      now: () => t,
      yieldToEventLoop: noYield,
      specs: [timed('value', 10, 100), timed('graph', 20, 5)],
    });
    expect(seen).toEqual([
      { deadline: 1060, unit: 'deg' },
      { deadline: 1160, unit: 'deg' },
    ]);
    expect(events).toEqual([
      { type: 'line.classified', runId: 1, classification: classifyInput('2+3') },
      { type: 'line.withheld', runId: 1, id: 'value', receipt: overran, reason: 'budget' },
      { type: 'line.view', runId: 1, view: viewOf('graph', receipt('checked')) },
      { type: 'line.done', runId: 1, elapsedMs: 105 },
    ]);
  });
});

describe('handleVerifyRequest (spec 4.1 verify)', () => {
  it("answers a 'solve' request with the verifyRoots receipt, and the event survives structured clone", () => {
    const claim = {
      kind: 'set',
      roots: [{ value: -Math.SQRT2 }, { value: Math.SQRT2 }],
      complete: true,
    } as const;
    const event = handleVerifyRequest({
      type: 'verify',
      id: 'v1',
      operation: 'solve',
      args: { equation: 'x^2 = 2', variable: 'x', claim: JSON.stringify(claim) },
      options: { budgetMs: 10_000 },
    });
    if (event.type !== 'verify.result')
      throw new Error(`expected verify.result, got ${event.type}`);
    const direct = verifyRoots('x^2 = 2', 'x', claim, { budgetMs: 10_000 });
    expect(event.id).toBe('v1');
    expect({ ...event.receipt, elapsedMs: 0 }).toEqual({ ...direct, elapsedMs: 0 });
    expect(event.receipt.verdict).toBe('proved');
    expect(structuredClone(event)).toEqual(event);
  });

  it('answers verify.error for an operation with no dispatch row', () => {
    for (const operation of ['graph', 'integrate'] as const) {
      expect(handleVerifyRequest({ type: 'verify', id: operation, operation, args: {} })).toEqual({
        type: 'verify.error',
        id: operation,
        error: `unsupported operation: ${operation}`,
      });
    }
  });

  it('answers verify.error when an argument is not a string', () => {
    expect(
      handleVerifyRequest({
        type: 'verify',
        id: 'v2',
        operation: 'solve',
        args: { equation: 1, variable: 'x', claim: '{"kind":"none"}' },
      }),
    ).toEqual({ type: 'verify.error', id: 'v2', error: 'verify args.equation must be a string' });
  });
});

describe('line-protocol', () => {
  it('isLineEvent accepts line.* and verify.* events and nothing else', () => {
    expect(isLineEvent({ type: 'line.done', runId: 1, elapsedMs: 3 })).toBe(true);
    expect(isLineEvent({ type: 'verify.error', id: 'a', error: 'e' })).toBe(true);
    expect(isLineEvent({ type: 'ready' })).toBe(false);
    expect(isLineEvent({ id: 'a', type: 'success', result: 5 })).toBe(false);
    expect(isLineEvent(null)).toBe(false);
    expect(isLineEvent('line.done')).toBe(false);
  });

  it('WITHHELD_REASONS lists exactly the reasons of line.withheld (E17)', () => {
    expectTypeOf<(typeof WITHHELD_REASONS)[number]>().toEqualTypeOf<
      Extract<LineEvent, { type: 'line.withheld' }>['reason']
    >();
    expect(WITHHELD_REASONS).toEqual(['unverified', 'refuted', 'budget', 'error']);
  });
});

describe('handleVerifyRequest: the evaluate row (Task 13, E10)', () => {
  it('answers verify.result with the verifyEvaluation receipt for its id', () => {
    const event = handleVerifyRequest({
      type: 'verify',
      id: 'v-evaluate-1',
      operation: 'evaluate',
      args: { expression: '7/2', claimed: 3.6 },
      options: { budgetMs: 10_000 },
    });
    expect(event).toMatchObject({
      type: 'verify.result',
      id: 'v-evaluate-1',
      receipt: { operation: 'evaluate', input: { expression: '7/2' }, verdict: 'refuted' },
    });
  });

  it('forwards the angle unit: sin(30) in DEG at the engine value is proved', () => {
    const event = handleVerifyRequest({
      type: 'verify',
      id: 'v-evaluate-2',
      operation: 'evaluate',
      args: { expression: 'sin(30)', claimed: 0.49999999999999994 },
      options: { angleUnit: 'deg', budgetMs: 10_000 },
    });
    expect(event).toMatchObject({
      type: 'verify.result',
      id: 'v-evaluate-2',
      receipt: { verdict: 'proved', claim: '0.49999999999999994' },
    });
  });
});

describe("handleVerifyRequest: the 'differentiate' row (E10, Task 22)", () => {
  it('answers verify.result with the verifyDerivative receipt', () => {
    const event = handleVerifyRequest({
      type: 'verify',
      id: 'd1',
      operation: 'differentiate',
      args: { f: 'x^3 - 3x^2 + 2x', claimed: '3*x^2 - 6*x + 2', variable: 'x' },
      options: { budgetMs: 10_000 },
    });
    expect(event.type).toBe('verify.result');
    if (event.type !== 'verify.result') return;
    expect(event.id).toBe('d1');
    expect(event.receipt).toMatchObject({
      operation: 'differentiate',
      verdict: 'proved',
      input: { f: 'x^3 - 3x^2 + 2x', variable: 'x' },
    });
  });

  it('refutes a wrong polynomial derivative on the worker path too', () => {
    const event = handleVerifyRequest({
      type: 'verify',
      id: 'd2',
      operation: 'differentiate',
      args: { f: 'x^2', claimed: '2*x + 1', variable: 'x' },
      options: { budgetMs: 10_000 },
    });
    expect(event).toMatchObject({
      type: 'verify.result',
      id: 'd2',
      receipt: { verdict: 'refuted' },
    });
  });
});
