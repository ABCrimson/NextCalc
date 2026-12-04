/**
 * Apollo Server Plugin Collection
 *
 * Custom plugins using Apollo Server plugin lifecycle hooks:
 * - requestDidStart → didResolveOperation → executionDidStart → willResolveField
 * - willSendResponse / didEncounterErrors
 * - contextCreationDidFail / unexpectedErrorProcessingRequest
 */

import {
  type ApolloServerPlugin,
  type GraphQLRequestContext,
  type GraphQLRequestListener,
  HeaderMap,
} from '@apollo/server';
import { ApolloServerErrorCode, ApolloServerValidationErrorCode } from '@apollo/server/errors';
import {
  type ConstValueNode,
  type DocumentNode,
  type FieldNode,
  type FragmentDefinitionNode,
  type GraphQLArgument,
  type GraphQLCompositeType,
  GraphQLError,
  type GraphQLField,
  type GraphQLNamedType,
  type GraphQLOutputType,
  type GraphQLSchema,
  Kind,
  type OperationDefinitionNode,
  type SelectionSetNode,
  type ValueNode,
} from 'graphql';
import type { GraphQLContext } from '../lib/context';
import { QueryComplexityError } from '../lib/errors';
import { logger } from '../lib/logger';
import { sendError, sendMetrics, sendUsage } from '../lib/monitoring';

/**
 * Error codes the client caused and can act on. These are expected outcomes,
 * so they are logged at info and never reported to the error tracker; every
 * other code (INTERNAL_SERVER_ERROR, SERVICE_UNAVAILABLE) or a missing code is.
 */
const CLIENT_ERROR_CODES: ReadonlySet<string> = new Set([
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'PAYMENT_REQUIRED',
  'RATE_LIMIT_EXCEEDED',
  ApolloServerErrorCode.BAD_USER_INPUT,
  ApolloServerErrorCode.BAD_REQUEST,
  ApolloServerErrorCode.GRAPHQL_PARSE_FAILED,
  ApolloServerErrorCode.GRAPHQL_VALIDATION_FAILED,
  ApolloServerErrorCode.PERSISTED_QUERY_NOT_FOUND,
  ApolloServerErrorCode.PERSISTED_QUERY_NOT_SUPPORTED,
  ApolloServerErrorCode.OPERATION_RESOLUTION_FAILURE,
  ApolloServerValidationErrorCode.INTROSPECTION_DISABLED,
  ApolloServerValidationErrorCode.MAX_RECURSIVE_SELECTIONS_EXCEEDED,
]);

interface PerformanceMetrics {
  operationName?: string | null;
  operationType?: string;
  duration: number;
  resolverDurations: Map<string, number>;
  errors: number;
  timestamp: string;
}

/**
 * Performance monitoring with resolver timing and slow query detection.
 */
export const performanceMonitoringPlugin = (): ApolloServerPlugin<GraphQLContext> => ({
  async requestDidStart(): Promise<GraphQLRequestListener<GraphQLContext>> {
    const startTime = performance.now();
    const resolverDurations = new Map<string, number>();

    return {
      async didResolveOperation(requestContext: GraphQLRequestContext<GraphQLContext>) {
        logger.debug('GraphQL operation resolved', {
          operationName: requestContext.operationName ?? 'anonymous',
          operationType: requestContext.operation?.operation,
        });
      },

      async executionDidStart() {
        return {
          willResolveField({ info }) {
            const start = performance.now();
            return () => {
              const duration = performance.now() - start;
              const fieldPath = `${info.parentType.name}.${info.fieldName}`;
              const existing = resolverDurations.get(fieldPath) || 0;
              resolverDurations.set(fieldPath, existing + duration);

              if (duration > 100) {
                logger.warn('Slow resolver detected', {
                  field: fieldPath,
                  durationMs: duration,
                });
              }
            };
          },
        };
      },

      async willSendResponse(requestContext: GraphQLRequestContext<GraphQLContext>) {
        const duration = performance.now() - startTime;
        const errors = requestContext.errors?.length || 0;

        const metrics: PerformanceMetrics = {
          ...(requestContext.operationName != null
            ? { operationName: requestContext.operationName }
            : {}),
          ...(requestContext.operation?.operation
            ? { operationType: requestContext.operation.operation }
            : {}),
          duration,
          resolverDurations,
          errors,
          timestamp: new Date().toISOString(),
        };

        // Individual errors are logged (at their own level) by errorTrackingPlugin;
        // this summary is graded by latency only.
        const logLevel: 'warn' | 'info' = duration > 1000 ? 'warn' : 'info';

        logger[logLevel]('GraphQL request completed', {
          operationName: metrics.operationName ?? 'anonymous',
          operationType: metrics.operationType,
          durationMs: duration,
          errors,
        });

        if (duration > 500 && resolverDurations.size > 0) {
          const top = Array.from(resolverDurations.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10);

          logger.info('Resolver breakdown for slow query', {
            operationName: metrics.operationName ?? 'anonymous',
            totalMs: duration,
            resolvers: top.map(([field, ms]) => ({
              field,
              ms,
              pct: `${((ms / duration) * 100).toFixed(1)}%`,
            })),
          });
        }

        await sendMetrics(metrics);
      },
    };
  },
});

/**
 * Largest operation cost the server executes.
 *
 * Costs of the web client's operations (apps/web/lib/graphql), computed with
 * `operationCost` against the executable schema: ForumPost (post detail,
 * comments(limit: 100), each with up to 50 replies) 46,221; ForumPosts at its
 * 100-row maximum 2,201; GpuLabWorksheets at 100 rows 1,301; ForumUserProfile
 * 309; every other operation 265 or less. The authorization tests' widest
 * query (publicWorksheets → user → folders → worksheets, three default-size
 * lists) costs 60,861. 100,000 leaves ForumPost 54% headroom, while one more
 * nested list level (forumPosts(limit: 100) → comments(limit: 100) →
 * replies { user { name } } costs 1,010,201) is far over it.
 */
export const MAX_QUERY_COMPLEXITY = 100_000;

/** Deepest field nesting the server executes; the deepest web operation (ForumPost) has 5 levels. */
export const MAX_QUERY_DEPTH = 12;

/** Rows a list field is assumed to return when no `limit`/`first`/`last` applies. */
const DEFAULT_LIST_SIZE = 20;

/**
 * Page-size bounds the list resolvers apply (pageBounds, buildCursorParams): 1..100.
 * calculationHistory caps at 200, but its rows have no list fields.
 */
const MAX_LIST_SIZE = 100;

const PAGE_SIZE_ARGUMENTS: readonly string[] = ['limit', 'first', 'last'];

/**
 * The schema may come from a different graphql-js instance than this module:
 * graphql's exports map serves a separate development build under the
 * `development` condition (Vitest resolves it), while @graphql-tools loads the
 * default build. graphql's `is*Type` guards are instanceof checks that throw
 * across instances, so the cost walker inspects types through the schema's own
 * methods and each type's `Symbol.toStringTag`, which both builds share.
 */
const typeTag = (type: GraphQLOutputType | GraphQLNamedType): string => type[Symbol.toStringTag];

const isCompositeType = (type: GraphQLNamedType | undefined): type is GraphQLCompositeType =>
  type !== undefined &&
  ['GraphQLObjectType', 'GraphQLInterfaceType', 'GraphQLUnionType'].includes(typeTag(type));

/** Strips NonNull and List wrappers; `isList` is true when a List wrapper was present. */
function unwrapOutputType(type: GraphQLOutputType): { named: GraphQLNamedType; isList: boolean } {
  let current: GraphQLOutputType = type;
  let isList = false;
  while ('ofType' in current) {
    if (typeTag(current) === 'GraphQLList') isList = true;
    current = current.ofType;
  }
  return { named: current, isList };
}

interface CostInput {
  schema: GraphQLSchema;
  document: DocumentNode;
  operation: OperationDefinitionNode;
  variables: Readonly<Record<string, unknown>> | undefined;
}

/** Thrown when an operation nests fields deeper than {@link MAX_QUERY_DEPTH}. */
function depthError(maxDepth: number): GraphQLError {
  return new GraphQLError(`Query too deep: field depth exceeds ${maxDepth} levels`, {
    extensions: {
      code: ApolloServerErrorCode.GRAPHQL_VALIDATION_FAILED,
      maxDepth,
      http: { status: 400, headers: new HeaderMap() },
    },
  });
}

/**
 * Estimated cost of an operation: the number of fields it resolves.
 *
 * A leaf field costs 1; a field with a selection costs 1 + multiplier × the
 * cost of its selection. The multiplier is 1 for a single object. For a list,
 * or a type named `…Connection`, it is the largest `limit`/`first`/`last`
 * argument the request sets (a literal, a request variable, or the variable's
 * default in the operation), else the largest schema default of those
 * arguments, else 20 rows; capped at the resolvers' 100. A list field of a connection type (its `nodes`
 * or `edges`) has multiplier 1: the connection field already counted the page.
 * Named fragments cost what their selection costs (each is costed once per
 * depth), inline fragments narrow the parent type, and `__typename` and
 * introspection fields cost 0.
 *
 * @throws GraphQLError (GRAPHQL_VALIDATION_FAILED) when nesting exceeds `maxDepth`.
 */
export function operationCost(
  { schema, document, operation, variables }: CostInput,
  maxDepth = MAX_QUERY_DEPTH,
): number {
  const fragments = new Map<string, FragmentDefinitionNode>();
  for (const definition of document.definitions) {
    if (definition.kind === Kind.FRAGMENT_DEFINITION) {
      fragments.set(definition.name.value, definition);
    }
  }
  const variableDefaults = new Map<string, ConstValueNode>();
  for (const definition of operation.variableDefinitions ?? []) {
    if (definition.defaultValue) {
      variableDefaults.set(definition.variable.name.value, definition.defaultValue);
    }
  }
  const fragmentCosts = new Map<string, number>();

  const intOf = (value: ValueNode | undefined): number | undefined => {
    if (value?.kind === Kind.INT) return Number.parseInt(value.value, 10);
    if (value?.kind === Kind.VARIABLE) {
      const name = value.name.value;
      const supplied = variables?.[name];
      if (typeof supplied === 'number') return supplied;
      return intOf(variableDefaults.get(name));
    }
    return undefined;
  };

  const schemaDefault = (argument: GraphQLArgument): number | undefined => {
    const fallback = argument.default;
    if (fallback?.literal !== undefined) return intOf(fallback.literal);
    return typeof fallback?.value === 'number' ? fallback.value : undefined;
  };

  /** Largest page size the request asks for; schema defaults only when it sets none. */
  const pageSize = (field: GraphQLField<unknown, unknown>, node: FieldNode): number => {
    const pageArguments = field.args.filter((arg) => PAGE_SIZE_ARGUMENTS.includes(arg.name));
    const sizeOf = (read: (argument: GraphQLArgument) => number | undefined) =>
      pageArguments.map(read).filter((size) => size !== undefined);

    let sizes = sizeOf((argument) =>
      intOf(node.arguments?.find((arg) => arg.name.value === argument.name)?.value),
    );
    if (sizes.length === 0) sizes = sizeOf(schemaDefault);
    const size = sizes.length > 0 ? Math.max(...sizes) : DEFAULT_LIST_SIZE;
    return Math.min(Math.max(size, 1), MAX_LIST_SIZE);
  };

  const selectionCost = (
    selectionSet: SelectionSetNode,
    parentType: GraphQLCompositeType,
    depth: number,
  ): number => {
    let total = 0;
    for (const selection of selectionSet.selections) {
      switch (selection.kind) {
        case Kind.FIELD:
          total += fieldCost(selection, parentType, depth + 1);
          break;
        case Kind.INLINE_FRAGMENT: {
          const condition = selection.typeCondition
            ? schema.getType(selection.typeCondition.name.value)
            : parentType;
          if (isCompositeType(condition)) {
            total += selectionCost(selection.selectionSet, condition, depth);
          }
          break;
        }
        case Kind.FRAGMENT_SPREAD: {
          const key = `${selection.name.value}@${depth}`;
          let cost = fragmentCosts.get(key);
          if (cost === undefined) {
            const fragment = fragments.get(selection.name.value);
            const condition = fragment && schema.getType(fragment.typeCondition.name.value);
            cost =
              fragment && isCompositeType(condition)
                ? selectionCost(fragment.selectionSet, condition, depth)
                : 0;
            fragmentCosts.set(key, cost);
          }
          total += cost;
          break;
        }
      }
    }
    return total;
  };

  const fieldCost = (node: FieldNode, parentType: GraphQLCompositeType, depth: number): number => {
    if (node.name.value.startsWith('__')) return 0;
    if (depth > maxDepth) throw depthError(maxDepth);
    if (!node.selectionSet) return 1;

    const field = schema.getField(parentType, node.name.value);
    if (!field) return 1;
    const { named, isList } = unwrapOutputType(field.type);
    if (!isCompositeType(named)) return 1;

    const isConnection = named.name.endsWith('Connection');
    const parentIsConnection = parentType.name.endsWith('Connection');
    const multiplier = (isList && !parentIsConnection) || isConnection ? pageSize(field, node) : 1;
    return 1 + multiplier * selectionCost(node.selectionSet, named, depth);
  };

  const rootType = schema.getRootType(operation.operation);
  return rootType ? selectionCost(operation.selectionSet, rootType, 0) : 0;
}

/**
 * Query cost and depth guard (prevents DoS through large or deeply nested
 * operations). Runs after validation, so fragments are known to exist and be
 * acyclic; rejects an operation whose {@link operationCost} exceeds
 * `maxComplexity` or whose field nesting exceeds `maxDepth`.
 */
export const queryComplexityPlugin = (
  maxComplexity = MAX_QUERY_COMPLEXITY,
  maxDepth = MAX_QUERY_DEPTH,
): ApolloServerPlugin<GraphQLContext> => ({
  async requestDidStart() {
    return {
      async didResolveOperation({ schema, document, operation, request }) {
        if (!operation) return;
        const complexity = operationCost(
          { schema, document, operation, variables: request.variables },
          maxDepth,
        );

        if (complexity > maxComplexity) {
          throw new QueryComplexityError(complexity, maxComplexity);
        }
      },
    };
  },
});

/**
 * Error tracking with the contextCreationDidFail hook.
 */
export const errorTrackingPlugin = (): ApolloServerPlugin<GraphQLContext> => ({
  async contextCreationDidFail({ error }) {
    // The context function rejects throttled requests with RateLimitError; a
    // client error code here is an expected outcome, not a server fault.
    const code = error instanceof GraphQLError ? error.extensions['code'] : undefined;
    if (typeof code === 'string' && CLIENT_ERROR_CODES.has(code)) {
      logger.info('GraphQL context rejected the request', { message: error.message, code });
      return;
    }

    logger.error('Context creation failed in error tracking plugin', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    await sendError(error instanceof Error ? error : new Error(String(error)), {
      operationName: 'contextCreation',
    });
  },

  async unexpectedErrorProcessingRequest({ error }) {
    logger.error('Unexpected Apollo Server error', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    await sendError(error instanceof Error ? error : new Error(String(error)), {
      operationName: 'unexpectedError',
    });
  },

  async requestDidStart() {
    return {
      async didEncounterErrors(requestContext) {
        for (const error of requestContext.errors ?? []) {
          const code = error.extensions?.['code'];
          const details = {
            message: error.message,
            path: error.path?.join('.'),
            code: typeof code === 'string' ? code : undefined,
            operationName: requestContext.operationName ?? 'anonymous',
          };

          if (typeof code === 'string' && CLIENT_ERROR_CODES.has(code)) {
            logger.info('GraphQL client error', details);
            continue;
          }

          logger.error('GraphQL resolver error', details);
          await sendError(error, {
            ...(requestContext.operationName != null
              ? { operationName: requestContext.operationName }
              : {}),
            ...(error.path ? { path: error.path } : {}),
            extensions: error.extensions,
          });
        }
      },
    };
  },
});

/**
 * Usage analytics tracking.
 */
export const usageReportingPlugin = (): ApolloServerPlugin<GraphQLContext> => ({
  async requestDidStart() {
    return {
      async willSendResponse(requestContext) {
        const opName = requestContext.request.operationName;
        // The parsed operation, not the query text: correct for fragments first,
        // leading comments, shorthand `{ … }` and persisted (hash-only) queries.
        const opType = requestContext.operation?.operation;
        const userId = requestContext.contextValue.user?.id;

        await sendUsage({
          ...(opName != null ? { operationName: opName } : {}),
          ...(opType ? { operationType: opType } : {}),
          ...(userId ? { userId } : {}),
          timestamp: new Date().toISOString(),
        });
      },
    };
  },
});
