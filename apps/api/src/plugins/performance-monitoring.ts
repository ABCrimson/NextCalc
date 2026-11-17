/**
 * Apollo Server 5 Plugin Collection
 *
 * Custom plugins using AS5 plugin lifecycle hooks:
 * - requestDidStart → didResolveOperation → executionDidStart → willResolveField
 * - willSendResponse / didEncounterErrors
 * - contextCreationDidFail / unexpectedErrorProcessingRequest
 */

import type {
  ApolloServerPlugin,
  GraphQLRequestContext,
  GraphQLRequestListener,
} from '@apollo/server';
import { ApolloServerErrorCode, ApolloServerValidationErrorCode } from '@apollo/server/errors';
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
 * Count selections recursively to compute query complexity.
 *
 * Each leaf field contributes a base cost of 1. Nested selection sets
 * multiply by a depth factor so deeply nested queries are penalised.
 *
 * @param selections - The SelectionSet selections array from the parsed query.
 * @param depthFactor - Multiplier applied at each nesting level (default 10).
 */
function countSelections(
  selections: readonly {
    readonly kind: string;
    readonly selectionSet?:
      | {
          readonly selections: readonly {
            readonly kind: string;
            readonly selectionSet?: unknown;
          }[];
        }
      | undefined;
  }[],
  depthFactor: number,
): number {
  let total = 0;
  for (const sel of selections) {
    if (sel.selectionSet && Array.isArray(sel.selectionSet.selections)) {
      // This field has nested selections — add the depth factor plus recurse
      total +=
        depthFactor +
        countSelections(sel.selectionSet.selections as typeof selections, depthFactor);
    } else {
      // Leaf field — base cost of 1
      total += 1;
    }
  }
  return total;
}

/**
 * Query complexity guard (prevents DoS via deeply nested queries).
 *
 * Recursively walks the selection set so nested fields are counted.
 * Each nesting level adds a multiplier (depthFactor) to penalise
 * deeply nested queries that could cause expensive resolver chains.
 */
export const queryComplexityPlugin = (
  maxComplexity = 1000,
): ApolloServerPlugin<GraphQLContext> => ({
  async requestDidStart() {
    return {
      async didResolveOperation(requestContext) {
        const selections = requestContext.operation?.selectionSet.selections;
        if (!selections) return;

        const estimatedComplexity = countSelections(selections, 10);

        if (estimatedComplexity > maxComplexity) {
          throw new QueryComplexityError(estimatedComplexity, maxComplexity);
        }
      },
    };
  },
});

/**
 * Error tracking with AS5 contextCreationDidFail hook.
 */
export const errorTrackingPlugin = (): ApolloServerPlugin<GraphQLContext> => ({
  async contextCreationDidFail({ error }) {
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
