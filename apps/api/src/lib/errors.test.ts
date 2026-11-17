/**
 * HTTP metadata on request-level errors (api-database-types-09).
 *
 * Apollo Server reads `extensions.http` (status and headers) from an error to
 * set the HTTP response, then strips it from the JSON body. Errors raised
 * before execution (rate limiting in the context function, the complexity
 * check in a plugin) need it, or Apollo answers 500. Resolver errors carry no
 * HTTP status: a partial GraphQL result keeps HTTP 200.
 */

import { HeaderMap } from '@apollo/server';
import { describe, expect, it } from 'vitest';
import {
  AuthenticationError,
  ConflictError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
  PaymentRequiredError,
  QueryComplexityError,
  RateLimitError,
  ServiceUnavailableError,
  ValidationError,
} from './errors';

describe('request-level errors carry extensions.http', () => {
  it('RateLimitError sets status 429 and a Retry-After header in seconds', () => {
    const http = new RateLimitError(42).extensions['http'] as {
      status: number;
      headers: HeaderMap;
    };
    expect(http.status).toBe(429);
    expect(http.headers).toBeInstanceOf(HeaderMap);
    expect(http.headers.get('retry-after')).toBe('42');
  });

  it('RateLimitError rounds a fractional retryAfter up and never goes below 1 second', () => {
    expect(
      (new RateLimitError(0.2).extensions['http'] as { headers: HeaderMap }).headers.get(
        'retry-after',
      ),
    ).toBe('1');
    expect(
      (new RateLimitError(-5).extensions['http'] as { headers: HeaderMap }).headers.get(
        'retry-after',
      ),
    ).toBe('1');
  });

  it('ServiceUnavailableError sets 503, with Retry-After only when given', () => {
    const withRetry = new ServiceUnavailableError('cas', 10).extensions['http'] as {
      status: number;
      headers: HeaderMap;
    };
    expect(withRetry.status).toBe(503);
    expect(withRetry.headers.get('retry-after')).toBe('10');
    const without = new ServiceUnavailableError('cas').extensions['http'] as {
      status: number;
      headers: HeaderMap;
    };
    expect(without.status).toBe(503);
    expect(without.headers.has('retry-after')).toBe(false);
  });

  it('QueryComplexityError sets 400', () => {
    expect(new QueryComplexityError(2000, 1000).extensions['http']).toMatchObject({ status: 400 });
  });
});

describe('resolver-level errors leave the HTTP status alone', () => {
  it.each([
    new AuthenticationError(),
    new ForbiddenError(),
    new NotFoundError('Worksheet', 'x'),
    new ValidationError('bad'),
    new InternalServerError(),
    new ConflictError('dup'),
    new PaymentRequiredError(),
  ])('$extensions.code has no http extension', (error) => {
    expect(error.extensions).not.toHaveProperty('http');
  });
});

describe('statusCode is not a client-visible extension', () => {
  it.each([
    new AuthenticationError(),
    new RateLimitError(1),
    new ServiceUnavailableError('cas'),
    new QueryComplexityError(2, 1),
  ])('$extensions.code omits statusCode', (error) => {
    expect(error.extensions).not.toHaveProperty('statusCode');
  });
});
