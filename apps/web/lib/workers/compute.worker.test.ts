/**
 * compute.worker.ts imported directly (ruling 97): outside a worker scope it installs nothing and posts
 * nothing; its exported handlers answer the calculator protocol as before and route the Line protocol.
 */
import { parse, simplify } from '@nextcalc/math-engine';
import { describe, expect, it, vi } from 'vitest';
import {
  type ComputeRequest,
  type ComputeResponse,
  dispatchWorkerMessage,
  handleComputeRequest,
} from './compute.worker';
import { createLineSession } from './line-handlers';
import type { LineEvent } from './line-protocol';

// Runs before the imports above are evaluated: records anything the module posts at import time.
const importTime = vi.hoisted(() => {
  const posted: unknown[] = [];
  Reflect.set(globalThis, 'postMessage', (message: unknown) => {
    posted.push(message);
  });
  return { posted };
});

describe('compute.worker module', () => {
  it('imports outside a worker scope without installing onmessage or posting ready (ruling 97)', () => {
    expect(importTime.posted).toEqual([]);
    expect(Reflect.get(globalThis, 'onmessage')).toBeNull();
  });
});

describe('handleComputeRequest (the calculator protocol, unchanged)', () => {
  it('evaluates, passing the evaluation context through', () => {
    expect(handleComputeRequest({ id: 'e', type: 'evaluate', expression: '2+3' })).toEqual({
      id: 'e',
      type: 'success',
      result: 5,
    });
    expect(
      handleComputeRequest({
        id: 'd',
        type: 'evaluate',
        expression: 'sin(90)',
        context: { angleMode: 'deg' },
      }),
    ).toEqual({ id: 'd', type: 'success', result: expect.closeTo(1, 12) });
  });

  it('parses and simplifies', () => {
    expect(handleComputeRequest({ id: 'p', type: 'parse', expression: 'x + 1' })).toEqual({
      id: 'p',
      type: 'success',
      result: parse('x + 1'),
    });
    expect(handleComputeRequest({ id: 's', type: 'simplify', expression: 'x + x' })).toEqual({
      id: 's',
      type: 'success',
      result: simplify(parse('x + x')),
    });
  });

  it('answers an engine error or an unknown type with an error response', () => {
    expect(handleComputeRequest({ id: 'b', type: 'evaluate', expression: '2+' })).toEqual({
      id: 'b',
      type: 'error',
      error: expect.stringMatching(/\S/),
    });
    // Reason for the cast: an unknown type cannot be written as a ComputeRequest; the worker can receive one.
    const unknown = { id: 'u', type: 'nope', expression: '1' } as unknown as ComputeRequest;
    expect(handleComputeRequest(unknown)).toEqual({
      id: 'u',
      type: 'error',
      error: 'Unknown compute type: nope',
    });
  });
});

describe('dispatchWorkerMessage', () => {
  it('routes calculator requests and verify requests to their handlers', () => {
    const posted: Array<ComputeResponse | LineEvent> = [];
    const session = createLineSession();
    const post = (message: ComputeResponse | LineEvent): void => {
      posted.push(message);
    };
    dispatchWorkerMessage({ id: 'e', type: 'evaluate', expression: '2+3' }, session, post);
    dispatchWorkerMessage({ type: 'verify', id: 'v', operation: 'graph', args: {} }, session, post);
    expect(posted).toEqual([
      { id: 'e', type: 'success', result: 5 },
      { type: 'verify.error', id: 'v', error: 'unsupported operation: graph' },
    ]);
  });

  it('marks line.cancel in the session and runs line.run to line.done', async () => {
    const posted: Array<ComputeResponse | LineEvent> = [];
    const session = createLineSession();
    const post = (message: ComputeResponse | LineEvent): void => {
      posted.push(message);
    };
    dispatchWorkerMessage({ type: 'line.cancel', runId: 7 }, session, post);
    expect(session.isCancelled(7)).toBe(true);
    expect(posted).toEqual([]);
    // The empty input applies to no view in any registry, so this case holds after Tasks 14-23 too.
    dispatchWorkerMessage(
      { type: 'line.run', runId: 8, input: '', angleUnit: 'rad', viewDeadlineMs: 60 },
      session,
      post,
    );
    await vi.waitFor(() => expect(posted.at(-1)).toMatchObject({ type: 'line.done', runId: 8 }));
    expect(posted.map((message) => message.type)).toEqual(['line.classified', 'line.done']);
  });
});
