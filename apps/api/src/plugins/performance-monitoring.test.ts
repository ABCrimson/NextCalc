/**
 * Apollo plugin behaviour: usage reporting reads the resolved operation, and
 * error tracking keeps expected client errors out of the error channel.
 */

import type { GraphQLRequestListener } from '@apollo/server';
import { GraphQLError, parse } from 'graphql';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../lib/monitoring', () => ({
  sendError: vi.fn().mockResolvedValue(undefined),
  sendMetrics: vi.fn().mockResolvedValue(undefined),
  sendUsage: vi.fn().mockResolvedValue(undefined),
}));

import type { GraphQLContext } from '../lib/context';
import { logger } from '../lib/logger';
import { sendError, sendUsage } from '../lib/monitoring';
import {
  errorTrackingPlugin,
  performanceMonitoringPlugin,
  usageReportingPlugin,
} from './performance-monitoring';

type Listener = GraphQLRequestListener<GraphQLContext>;
type AnyContext = Parameters<NonNullable<Listener['willSendResponse']>>[0];

/**
 * Builds a request context whose resolved operation comes from `source`;
 * `persisted` drops the query text, as an APQ hash-only request does.
 */
function requestContextFor(source: string, persisted = false): AnyContext {
  const document = parse(source);
  const operation = document.definitions.find((d) => d.kind === 'OperationDefinition');
  return {
    request: persisted ? {} : { query: source },
    contextValue: { user: null },
    document,
    operation,
    operationName: operation?.name?.value ?? null,
    source,
    errors: undefined,
  } as unknown as AnyContext;
}

beforeEach(() => {
  vi.mocked(sendUsage).mockClear();
  vi.mocked(sendError).mockClear();
  for (const fn of Object.values(logger)) vi.mocked(fn).mockClear();
});

describe('usageReportingPlugin operation type', () => {
  const cases: [string, string, string | undefined][] = [
    [
      'a document that opens with a fragment',
      'fragment F on Query { me { id } } mutation M { a }',
      undefined,
    ],
    ['a document that opens with a comment', '# note\nsubscription S { a }', undefined],
    ['shorthand query syntax', '{ me { id } }', undefined],
    ['a persisted query with no query text', 'mutation Save { a }', 'persisted'],
  ];

  it.each(cases)('reports the resolved operation for %s', async (_label, source, mode) => {
    const ctx = requestContextFor(source, mode === 'persisted');
    const expected = (ctx.operation as { operation: string }).operation;

    const listener = (await usageReportingPlugin().requestDidStart?.(ctx)) as Listener;
    await listener.willSendResponse?.(ctx);

    expect(sendUsage).toHaveBeenCalledWith(expect.objectContaining({ operationType: expected }));
  });
});

describe('errorTrackingPlugin', () => {
  async function encounter(errors: GraphQLError[]) {
    const ctx = { ...requestContextFor('query Q { a }'), errors } as unknown as Parameters<
      NonNullable<Listener['didEncounterErrors']>
    >[0];
    const listener = (await errorTrackingPlugin().requestDidStart?.(ctx)) as Listener;
    await listener.didEncounterErrors?.(ctx);
  }

  it.each([
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'BAD_USER_INPUT',
    'GRAPHQL_VALIDATION_FAILED',
  ])('logs a %s error at info and does not report it', async (code) => {
    await encounter([new GraphQLError('expected', { extensions: { code } })]);

    expect(logger.info).toHaveBeenCalledWith(
      'GraphQL client error',
      expect.objectContaining({ code }),
    );
    expect(logger.error).not.toHaveBeenCalled();
    expect(sendError).not.toHaveBeenCalled();
  });

  it.each([['INTERNAL_SERVER_ERROR'], [undefined]])(
    'logs a %s error at error level and reports it',
    async (code) => {
      const error = new GraphQLError('boom', code ? { extensions: { code } } : {});
      await encounter([error]);

      expect(logger.error).toHaveBeenCalledWith(
        'GraphQL resolver error',
        expect.objectContaining({ message: 'boom' }),
      );
      expect(sendError).toHaveBeenCalledWith(error, expect.anything());
    },
  );
});

describe('performanceMonitoringPlugin', () => {
  it('does not log a request with only client errors at error level', async () => {
    const ctx = {
      ...requestContextFor('query Q { a }'),
      errors: [new GraphQLError('nope', { extensions: { code: 'NOT_FOUND' } })],
    } as unknown as AnyContext;

    const listener = (await performanceMonitoringPlugin().requestDidStart?.(ctx)) as Listener;
    await listener.willSendResponse?.(ctx);

    expect(logger.error).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      'GraphQL request completed',
      expect.objectContaining({ errors: 1 }),
    );
  });
});
