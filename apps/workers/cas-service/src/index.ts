/**
 * NextCalc Pro - Computer Algebra System (CAS) Microservice
 *
 * A Cloudflare Worker providing symbolic mathematics operations:
 * - Equation solving (linear, quadratic, polynomial)
 * - Symbolic differentiation (single and higher-order)
 * - Symbolic and numeric integration
 *
 * Built with Hono framework and mathjs for edge computing performance.
 *
 * @author NextCalc Pro Team
 * @version 1.0.0
 */

import { zValidator } from '@hono/zod-validator';
import { type Context, Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { differentiateMathExpression } from './handlers/differentiate.js';
import { computeArcLength, integrateMathExpression } from './handlers/integrate.js';
import { solveMathExpression } from './handlers/solve.js';
import {
  arcLengthSchema,
  createErrorResponse,
  differentiateSchema,
  integrateSchema,
  solveSchema,
} from './utils/validators.js';

/** Hono environment: the bindings are the generated `Env` (worker-configuration.d.ts). */
type AppEnv = { Bindings: Env };

/**
 * Initialize Hono application with type-safe bindings
 */
const app = new Hono<AppEnv>();

/**
 * Middleware configuration
 */

/** Parsed `ALLOWED_ORIGINS` lists, memoised per raw binding string. */
const allowedOriginCache = new Map<string, ReadonlySet<string>>();

function allowedOrigins(raw: string | undefined): ReadonlySet<string> {
  const key = raw ?? '';
  let origins = allowedOriginCache.get(key);
  if (origins === undefined) {
    origins = new Set(
      key
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    );
    allowedOriginCache.set(key, origins);
  }
  return origins;
}

// CORS configuration - allows frontend to access API. No Worker uses cookies,
// so credentials are not enabled.
app.use(
  '/*',
  cors({
    origin: (origin: string, c: Context<AppEnv>) =>
      allowedOrigins(c.env.ALLOWED_ORIGINS).has(origin) ? origin : null,
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  }),
);

// Request logging for observability
app.use('*', logger());

/**
 * Per-client-IP limit on every POST route, checked before any computation.
 * `CF-Connecting-IP` is set by Cloudflare's edge on every request.
 */
app.post('*', async (c, next) => {
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
  const { success } = await c.env.CAS_RATE_LIMITER.limit({ key: ip });
  if (!success) {
    return c.json(createErrorResponse('Too many requests', 'RATE_LIMITED'), 429, {
      'Retry-After': '60',
    });
  }
  await next();
  return undefined;
});

/**
 * Global error handler
 */
app.onError((c) => {
  // Log the full error server-side, but never leak the error message to the client
  // (matches export-service and rate-limiter, which return generic 500 bodies).
  console.error('Unhandled error:', c.error);

  return c.json(createErrorResponse('Internal server error', 'INTERNAL_ERROR'), 500);
});

/**
 * Health check endpoint
 * Used for monitoring and load balancer health checks
 *
 * @route GET /health
 * @returns 200 OK with service status
 */
app.get('/health', (c) => {
  return c.json({
    status: 'healthy',
    service: 'cas-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

/**
 * Root endpoint - API information
 *
 * @route GET /
 * @returns Service metadata and available endpoints
 */
app.get('/', (c) => {
  return c.json({
    name: 'NextCalc Pro - CAS Service',
    version: '1.0.0',
    description: 'Computer Algebra System microservice for symbolic mathematics',
    endpoints: {
      solve: 'POST /solve - Solve algebraic equations',
      differentiate: 'POST /differentiate - Compute derivatives',
      integrate: 'POST /integrate - Compute integrals',
      arcLength: 'POST /arc-length - Compute curve arc length',
      health: 'GET /health - Health check',
    },
  });
});

/**
 * Solve algebraic equations
 *
 * @route POST /solve
 * @body {expression: string, variable?: string, precision?: number}
 * @returns Solutions to the equation. `solutionType` is 'numeric', 'complex' or 'identity' (the
 * equation holds for every value; `solutions` is empty). Equations the polynomial fit rejects
 * (not a polynomial, or degree 10 and above) are solved by a numeric root scan and report the
 * scanned `searchInterval`.
 *
 * @example
 * POST /solve
 * {
 *   "expression": "2x + 5 = 13",
 *   "variable": "x",
 *   "precision": 10
 * }
 *
 * Response:
 * {
 *   "success": true,
 *   "data": {
 *     "solutions": [4],
 *     "expression": "2x + 5 = 13",
 *     "variable": "x",
 *     "solutionType": "numeric"
 *   }
 * }
 */
app.post(
  '/solve',
  zValidator('json', solveSchema, (result, c) => {
    if (!result.success) {
      return c.json(
        createErrorResponse('Validation error', 'VALIDATION_ERROR', {
          errors: result.error.issues,
        }),
        400,
      );
    }
    return undefined;
  }),
  async (c) => {
    try {
      const validatedRequest = c.req.valid('json');

      // Solve equation
      const result = await solveMathExpression(validatedRequest);

      return c.json(result, result.success ? 200 : 400);
    } catch (error) {
      console.error('Error in /solve:', error);
      return c.json(createErrorResponse('Failed to process solve request', 'SOLVE_ERROR'), 500);
    }
  },
);

/**
 * Compute symbolic derivatives
 *
 * @route POST /differentiate
 * @body {expression: string, variable?: string, order?: number, simplify?: boolean}
 * @returns Derivative of the expression
 *
 * @example
 * POST /differentiate
 * {
 *   "expression": "x^2 + 3x + 2",
 *   "variable": "x",
 *   "order": 1,
 *   "simplify": true
 * }
 *
 * Response:
 * {
 *   "success": true,
 *   "data": {
 *     "derivative": "2 * x + 3",
 *     "originalExpression": "x^2 + 3x + 2",
 *     "variable": "x",
 *     "order": 1,
 *     "simplified": true,
 *     "latex": "2\\cdot x+3"
 *   }
 * }
 */
app.post(
  '/differentiate',
  zValidator('json', differentiateSchema, (result, c) => {
    if (!result.success) {
      return c.json(
        createErrorResponse('Validation error', 'VALIDATION_ERROR', {
          errors: result.error.issues,
        }),
        400,
      );
    }
    return undefined;
  }),
  async (c) => {
    try {
      const validatedRequest = c.req.valid('json');

      // Compute derivative
      const result = await differentiateMathExpression(validatedRequest);

      return c.json(result, result.success ? 200 : 400);
    } catch (error) {
      console.error('Error in /differentiate:', error);
      return c.json(
        createErrorResponse('Failed to process differentiate request', 'DIFFERENTIATE_ERROR'),
        500,
      );
    }
  },
);

/**
 * Compute symbolic or numeric integrals
 *
 * @route POST /integrate
 * @body {expression: string, variable?: string, lowerBound?: number, upperBound?: number, simplify?: boolean}
 * @returns Integral of the expression. A definite integral carries `numericValue` and the
 * quadrature's `estimatedError`. Handler failures are 400 responses with
 * code VALIDATION_ERROR, PARSE_ERROR, NO_CLOSED_FORM (no antiderivative and no bounds),
 * NON_REAL_OR_SINGULAR (the integrand is not real and finite on the interval), NOT_CONVERGED (the
 * quadrature missed its tolerance) or INTEGRATION_ERROR (any other quadrature failure).
 * A rate-limited request gets 429 RATE_LIMITED; an unexpected error gets 500 INTEGRATE_ERROR.
 *
 * @example
 * POST /integrate
 * {
 *   "expression": "x^2",
 *   "variable": "x",
 *   "lowerBound": 0,
 *   "upperBound": 1,
 *   "simplify": true
 * }
 *
 * Response:
 * {
 *   "success": true,
 *   "data": {
 *     "integral": "x ^ 3 / 3",
 *     "originalExpression": "x^2",
 *     "variable": "x",
 *     "definite": true,
 *     "bounds": {"lower": 0, "upper": 1},
 *     "numericValue": 0.3333333333333333,
 *     "estimatedError": 0,
 *     "simplified": true,
 *     "latex": "\\frac{{ x}^{3}}{3}"
 *   }
 * }
 */
app.post(
  '/integrate',
  zValidator('json', integrateSchema, (result, c) => {
    if (!result.success) {
      return c.json(
        createErrorResponse('Validation error', 'VALIDATION_ERROR', {
          errors: result.error.issues,
        }),
        400,
      );
    }
    return undefined;
  }),
  async (c) => {
    try {
      const validatedRequest = c.req.valid('json');

      // Compute integral
      const result = await integrateMathExpression(validatedRequest);

      return c.json(result, result.success ? 200 : 400);
    } catch (error) {
      console.error('Error in /integrate:', error);
      return c.json(
        createErrorResponse('Failed to process integrate request', 'INTEGRATE_ERROR'),
        500,
      );
    }
  },
);

/**
 * Compute arc length of a curve
 *
 * @route POST /arc-length
 * @body {expression: string, variable?: string, lowerBound: number, upperBound: number}
 * @returns Arc length value
 *
 * @example
 * POST /arc-length
 * {
 *   "expression": "x^2",
 *   "variable": "x",
 *   "lowerBound": 0,
 *   "upperBound": 1
 * }
 */
app.post(
  '/arc-length',
  zValidator('json', arcLengthSchema, (result, c) => {
    if (!result.success) {
      return c.json(
        createErrorResponse('Validation error', 'VALIDATION_ERROR', {
          errors: result.error.issues,
        }),
        400,
      );
    }
    return undefined;
  }),
  async (c) => {
    try {
      const validatedRequest = c.req.valid('json');

      // Compute arc length
      const result = await computeArcLength(
        validatedRequest.expression,
        validatedRequest.variable,
        validatedRequest.lowerBound,
        validatedRequest.upperBound,
      );

      return c.json(result, result.success ? 200 : 400);
    } catch (error) {
      console.error('Error in /arc-length:', error);
      return c.json(
        createErrorResponse('Failed to process arc-length request', 'ARC_LENGTH_ERROR'),
        500,
      );
    }
  },
);

/**
 * 404 handler for unknown routes
 */
app.notFound((c) => {
  return c.json(createErrorResponse('Endpoint not found', 'NOT_FOUND', { path: c.req.path }), 404);
});

/**
 * Export the Hono app as default for Cloudflare Workers
 */
export default app;
