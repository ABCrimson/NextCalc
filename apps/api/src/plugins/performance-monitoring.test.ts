/**
 * Apollo plugin behaviour: usage reporting reads the resolved operation, error
 * tracking keeps expected client errors out of the error channel, and the
 * complexity guard costs operations against the real schema.
 */

import type { GraphQLRequestListener } from '@apollo/server';
import { makeExecutableSchema } from '@graphql-tools/schema';
import { GraphQLError, parse } from 'graphql';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { typeDefs } from '../graphql/schema';
import { RateLimitError } from '../lib/errors';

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
  MAX_QUERY_COMPLEXITY,
  MAX_QUERY_DEPTH,
  performanceMonitoringPlugin,
  queryComplexityPlugin,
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

  it('logs a rate-limited context failure at info and does not report it', async () => {
    await errorTrackingPlugin().contextCreationDidFail?.({ error: new RateLimitError(30) });

    expect(logger.info).toHaveBeenCalledWith(
      'GraphQL context rejected the request',
      expect.objectContaining({ code: 'RATE_LIMIT_EXCEEDED' }),
    );
    expect(logger.error).not.toHaveBeenCalled();
    expect(sendError).not.toHaveBeenCalled();
  });

  it('reports any other context failure as an error', async () => {
    const error = new Error('redis down');
    await errorTrackingPlugin().contextCreationDidFail?.({ error });

    expect(logger.error).toHaveBeenCalledWith(
      'Context creation failed in error tracking plugin',
      expect.objectContaining({ error: 'redis down' }),
    );
    expect(sendError).toHaveBeenCalledWith(error, { operationName: 'contextCreation' });
  });
});

describe('queryComplexityPlugin', () => {
  // The executable schema the server builds (resolvers do not affect cost).
  const schema = makeExecutableSchema({ typeDefs });

  type ResolveContext = Parameters<NonNullable<Listener['didResolveOperation']>>[0];

  function resolveContextFor(source: string, variables?: Record<string, unknown>) {
    const document = parse(source);
    const operation = document.definitions.find((d) => d.kind === 'OperationDefinition');
    return {
      schema,
      document,
      operation,
      operationName: operation?.name?.value ?? null,
      request: { query: source, ...(variables ? { variables } : {}) },
      contextValue: { user: null },
      source,
    } as unknown as ResolveContext;
  }

  /** Runs the plugin's didResolveOperation; resolves with the thrown error, if any. */
  async function check(
    source: string,
    max = MAX_QUERY_COMPLEXITY,
    variables?: Record<string, unknown>,
  ): Promise<GraphQLError | undefined> {
    const ctx = resolveContextFor(source, variables);
    const listener = (await queryComplexityPlugin(max).requestDidStart?.(ctx)) as Listener;
    try {
      await listener.didResolveOperation?.(ctx);
      return undefined;
    } catch (error) {
      if (error instanceof GraphQLError) return error;
      throw error;
    }
  }

  /** The operation's computed cost, read from the error a zero budget raises. */
  async function costOf(source: string, variables?: Record<string, unknown>): Promise<number> {
    const error = await check(source, 0, variables);
    const complexity = error?.extensions['complexity'];
    if (typeof complexity !== 'number') throw new Error(`no complexity for ${source}`);
    return complexity;
  }

  const userSummary = 'fragment UserSummary on User { id name image }';

  // apps/web/lib/graphql/forum-operations.ts FORUM_POST_QUERY: the largest web operation.
  const forumPostQuery = `
    query ForumPost($id: ID!) {
      forumPost(id: $id) {
        id title content tags views isPinned isClosed createdAt updatedAt
        commentCount upvoteCount hasUpvoted
        user { ...UserSummary bio role createdAt }
        comments(limit: 100) {
          id content createdAt upvoteCount hasUpvoted
          user { ...UserSummary }
          parent { id }
          replies {
            id content createdAt upvoteCount hasUpvoted
            user { ...UserSummary }
          }
        }
      }
    }
    ${userSummary}`;

  // apps/web/lib/graphql/forum-operations.ts FORUM_POSTS_QUERY: the second largest, at the
  // listing's own maximum page size.
  const forumPostsQuery = `
    query ForumPosts($limit: Int = 20, $offset: Int = 0, $tags: [String!], $searchQuery: String) {
      forumPosts(limit: $limit, offset: $offset, tags: $tags, searchQuery: $searchQuery) {
        nodes {
          id title content tags views isPinned isClosed createdAt upvoteCount hasUpvoted
          user { ...UserSummary }
          commentCount
        }
        pageInfo { hasNextPage hasPreviousPage totalCount currentPage totalPages }
      }
    }
    ${userSummary}`;

  it('accepts the largest web operations with headroom', async () => {
    const forumPost = await costOf(forumPostQuery);
    const forumPosts = await costOf(forumPostsQuery, { limit: 100 });

    // Recorded beside MAX_QUERY_COMPLEXITY; a schema change that moves them shows here.
    expect(forumPost).toBe(46_221);
    expect(forumPosts).toBe(2_201);
    expect(await check(forumPostQuery)).toBeUndefined();
    expect(await check(forumPostsQuery, MAX_QUERY_COMPLEXITY, { limit: 100 })).toBeUndefined();
    expect(forumPost * 1.25).toBeLessThan(MAX_QUERY_COMPLEXITY);
  });

  const heavySelection = `forumPosts(limit: 100) {
      nodes { comments(limit: 100) { replies { user { name } } } }
    }`;

  it('rejects an expensive selection hidden in a named fragment', async () => {
    const error = await check(`query Q { ...Heavy } fragment Heavy on Query { ${heavySelection} }`);

    expect(error?.extensions['code']).toBe('GRAPHQL_VALIDATION_FAILED');
    expect(error?.extensions['complexity']).toBeGreaterThan(MAX_QUERY_COMPLEXITY);
  });

  it('costs a fragment and an inline fragment the same as the inline selection', async () => {
    const inline = await costOf(`query Q { ${heavySelection} }`);

    expect(await costOf(`query Q { ...Heavy } fragment Heavy on Query { ${heavySelection} }`)).toBe(
      inline,
    );
    expect(await costOf(`query Q { ... on Query { ${heavySelection} } }`)).toBe(inline);
  });

  it('multiplies a list by its limit argument', async () => {
    const shape = (limit: number) =>
      `query Q { comments(postId: "x", limit: ${limit}) { replies { user { name } } } }`;

    // cost = 1 + limit × (cost of one comment's selection).
    const perComment = (await costOf(shape(1))) - 1;
    expect(perComment).toBeGreaterThan(1);
    expect(await costOf(shape(100))).toBe(1 + 100 * perComment);
  });

  it('costs a zero or negative limit as one row, the resolvers’ lower bound', async () => {
    const shape = (limit: number) =>
      `query Q { comments(postId: "x", limit: ${limit}) { replies { user { name } } } }`;

    expect(await costOf(shape(0))).toBe(await costOf(shape(1)));
    expect(await costOf(shape(-5))).toBe(await costOf(shape(1)));
    expect(
      await costOf('query Q($n: Int) { comments(postId: "x", limit: $n) { id } }', { n: 0 }),
    ).toBe(2);

    const error = await check(
      'query Q { comments(postId: "x", limit: 0) { replies(limit: 100) { replies(limit: 100) { replies(limit: 100) { id } } } } }',
    );
    expect(error?.extensions['code']).toBe('GRAPHQL_VALIDATION_FAILED');
    expect(error?.extensions['complexity']).toBe(1_010_102);
  });

  it('multiplies a list without a page-size argument by 20 rows', async () => {
    // Folder.children takes no limit/first/last: 1 + 20 × (id: 1).
    expect(await costOf('query Q { folder(id: "f") { children { id } } }')).toBe(1 + (1 + 20 * 1));
  });

  it('caps a list multiplier at the resolvers’ page size of 100', async () => {
    const cost = (limit: number) =>
      costOf(`query Q { comments(postId: "x", limit: ${limit}) { id } }`);

    expect(await cost(1_000_000)).toBe(await cost(100));
  });

  it('reads a limit supplied as a variable, then its operation default, then the schema default', async () => {
    const source = 'query Q($n: Int) { comments(postId: "x", limit: $n) { id } }';

    expect(await costOf(source, { n: 100 })).toBe(1 + 100);
    expect(await costOf(source, { n: 3 })).toBe(1 + 3);
    expect(await costOf('query Q($n: Int = 7) { comments(postId: "x", limit: $n) { id } }')).toBe(
      1 + 7,
    );
    // Schema: comments(limit: Int = 20), calculationHistory(limit: Int = 50).
    expect(await costOf(source)).toBe(1 + 20);
    expect(await costOf('query Q { calculationHistory { id } }')).toBe(1 + 50);
  });

  it('counts a connection page once, not again for its nodes or edges list', async () => {
    expect(await costOf('query Q { publicWorksheets(limit: 10) { nodes { id } } }')).toBe(
      1 + 10 * (1 + 1),
    );
    expect(
      await costOf('query Q { forumPostsConnection(first: 5) { edges { node { id } } } }'),
    ).toBe(1 + 5 * (1 + (1 + 1)));
  });

  it('costs __typename and introspection fields at zero', async () => {
    expect(await costOf('query Q { __typename health { status } }')).toBe(2);
  });

  /** folder { parent { … { id } } } with `depth` field levels in total. */
  const nested = (depth: number) =>
    `query Q { folder(id: "f") ${'{ parent '.repeat(depth - 2)}{ id }${' }'.repeat(depth - 2)} }`;

  it(`accepts depth ${MAX_QUERY_DEPTH} and rejects depth ${MAX_QUERY_DEPTH + 1}`, async () => {
    expect(await check(nested(MAX_QUERY_DEPTH))).toBeUndefined();

    const error = await check(nested(MAX_QUERY_DEPTH + 1));
    expect(error?.extensions['code']).toBe('GRAPHQL_VALIDATION_FAILED');
    expect(error?.message).toMatch(/depth/i);
  });

  it('rejects depth reached through fragments', async () => {
    const error = await check(
      `query Q { ...F } fragment F on Query { folder(id: "f") ${'{ parent '.repeat(MAX_QUERY_DEPTH)}{ id }${' }'.repeat(MAX_QUERY_DEPTH)} }`,
    );
    expect(error?.message).toMatch(/depth/i);
  });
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
