/**
 * Custom GraphQL Error Classes
 *
 * Custom error types for Apollo Server's error handling.
 * Provides structured, type-safe errors with proper error codes and metadata.
 *
 * @see https://www.apollographql.com/docs/apollo-server/data/errors/
 */

import { HeaderMap } from '@apollo/server';
import { GraphQLError, type GraphQLErrorOptions } from 'graphql';
import { logger } from './logger';

/**
 * HTTP status and headers for an error that ends the whole request.
 *
 * Apollo Server reads `extensions.http` from an error to set the HTTP
 * response status and headers, then removes it from the JSON body. Only
 * errors raised outside execution use it (the context function, a plugin's
 * validation step); without it Apollo answers such errors with HTTP 500.
 * Resolver errors carry none, so a partial GraphQL result keeps HTTP 200.
 */
export interface RequestLevelHttp {
  status: number;
  /** Seconds until the client may retry; sent as the Retry-After header. */
  retryAfter?: number;
}

/**
 * Retry-After value in whole delta-seconds (RFC 9110 §10.2.3), at least 1 so
 * a client never reads it as "retry now".
 */
const retryAfterHeader = (seconds: number): string => String(Math.max(1, Math.ceil(seconds)));

/**
 * Base error class for all GraphQL errors
 */
export class BaseGraphQLError extends GraphQLError {
  constructor(
    message: string,
    code: string,
    options?: GraphQLErrorOptions & {
      field?: string;
      http?: RequestLevelHttp;
    },
  ) {
    const { field, http, ...graphQLErrorOptions } = options ?? {};
    super(message, {
      ...graphQLErrorOptions,
      extensions: {
        code,
        ...(field ? { field } : {}),
        ...(http
          ? {
              http: {
                status: http.status,
                headers: new HeaderMap(
                  http.retryAfter != null
                    ? [['retry-after', retryAfterHeader(http.retryAfter)]]
                    : [],
                ),
              },
            }
          : {}),
        timestamp: new Date().toISOString(),
        ...options?.extensions,
      },
    });
  }
}

/**
 * Authentication required error
 */
export class AuthenticationError extends BaseGraphQLError {
  constructor(message = 'Authentication required', field?: string) {
    super(message, 'UNAUTHENTICATED', {
      ...(field ? { field } : {}),
    });
  }
}

/**
 * Authorization/permission error
 */
export class ForbiddenError extends BaseGraphQLError {
  constructor(message = 'You do not have permission to perform this action', field?: string) {
    super(message, 'FORBIDDEN', {
      ...(field ? { field } : {}),
    });
  }
}

/**
 * Resource not found error
 */
export class NotFoundError extends BaseGraphQLError {
  constructor(resource: string, identifier?: string, field?: string) {
    const message = identifier
      ? `${resource} with identifier "${identifier}" not found`
      : `${resource} not found`;

    super(message, 'NOT_FOUND', {
      ...(field ? { field } : {}),
      extensions: {
        resource,
        ...(identifier ? { identifier } : {}),
      },
    });
  }
}

/**
 * Input validation error
 */
export class ValidationError extends BaseGraphQLError {
  constructor(message: string, field?: string, validationErrors?: Record<string, string[]>) {
    super(message, 'BAD_USER_INPUT', {
      ...(field ? { field } : {}),
      ...(validationErrors ? { extensions: { validationErrors } } : {}),
    });
  }
}

/**
 * Rate limit exceeded error
 */
export class RateLimitError extends BaseGraphQLError {
  constructor(
    retryAfter: number, // seconds
    message = 'Rate limit exceeded',
  ) {
    super(message, 'RATE_LIMIT_EXCEEDED', {
      http: { status: 429, retryAfter },
      extensions: {
        retryAfter,
        retryAt: new Date(Date.now() + retryAfter * 1000).toISOString(),
      },
    });
  }
}

/**
 * Internal server error (use sparingly, log details internally)
 *
 * The underlying error is passed as the standard `cause` (graphql 17 deprecates
 * `originalError`), so this error keeps its own stack and Apollo Server's dev
 * stacktrace extension lists the cause after a "Caused by:" line.
 */
export class InternalServerError extends BaseGraphQLError {
  constructor(message = 'An internal server error occurred', cause?: Error, field?: string) {
    super(message, 'INTERNAL_SERVER_ERROR', {
      ...(field ? { field } : {}),
      ...(cause ? { cause } : {}),
    });

    // Log the underlying error for debugging but don't expose details to client
    if (cause) {
      logger.error('Internal server error details', {
        originalMessage: cause.message,
        stack: cause.stack,
      });
    }
  }
}

/**
 * Conflict error (e.g., duplicate resource)
 */
export class ConflictError extends BaseGraphQLError {
  constructor(message: string, field?: string, conflictingResource?: string) {
    super(message, 'CONFLICT', {
      ...(field ? { field } : {}),
      ...(conflictingResource ? { extensions: { conflictingResource } } : {}),
    });
  }
}

/**
 * Payment required error (for premium features)
 */
export class PaymentRequiredError extends BaseGraphQLError {
  constructor(message = 'This feature requires a premium subscription', requiredPlan?: string) {
    super(message, 'PAYMENT_REQUIRED', {
      ...(requiredPlan ? { extensions: { requiredPlan } } : {}),
    });
  }
}

/**
 * Service unavailable error (maintenance, third-party API down, etc.)
 */
export class ServiceUnavailableError extends BaseGraphQLError {
  constructor(
    service: string,
    retryAfter?: number,
    message = `${service} is temporarily unavailable`,
  ) {
    super(message, 'SERVICE_UNAVAILABLE', {
      http: { status: 503, ...(retryAfter != null ? { retryAfter } : {}) },
      extensions: {
        service,
        ...(retryAfter != null
          ? {
              retryAfter,
              retryAt: new Date(Date.now() + retryAfter * 1000).toISOString(),
            }
          : {}),
      },
    });
  }
}

/**
 * Query complexity exceeded the configured limit (DoS protection).
 *
 * Uses Apollo's GRAPHQL_VALIDATION_FAILED code since a too-complex query is
 * effectively rejected at validation time, before any resolver runs.
 */
export class QueryComplexityError extends BaseGraphQLError {
  constructor(complexity: number, maxComplexity: number) {
    super(`Query too complex: ${complexity} (max: ${maxComplexity})`, 'GRAPHQL_VALIDATION_FAILED', {
      http: { status: 400 },
      extensions: { complexity, maxComplexity },
    });
  }
}

/**
 * Helper to check if an error is a custom GraphQL error
 */
export const isGraphQLError = (error: unknown): error is BaseGraphQLError => {
  return error instanceof BaseGraphQLError;
};

/**
 * True when a Prisma query failed on a unique constraint (error code P2002).
 */
export const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'P2002';

/**
 * Helper to sanitize errors for production
 * Removes sensitive information from error messages
 */
export const sanitizeError = (error: GraphQLError): GraphQLError => {
  // In production, mask internal server errors
  if (process.env.NODE_ENV === 'production') {
    if (error.extensions?.['code'] === 'INTERNAL_SERVER_ERROR' || !error.extensions?.['code']) {
      return new InternalServerError();
    }
  }

  return error;
};
