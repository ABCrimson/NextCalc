/**
 * CAS Service - Vitest Unit Tests
 *
 * Tests every public route of the CAS Hono application using Hono's built-in
 * `app.request()` helper, which bypasses network I/O entirely and exercises
 * the real handler code including Zod validation and mathjs computation.
 *
 * Strategy:
 * - Import the `app` directly; no HTTP server is started.
 * - Supply env bindings via the second argument to `app.request()`.
 * - Validate response status codes, JSON shapes, and header values.
 *
 * Integration results are checked by differentiating the returned
 * antiderivative and comparing it with the integrand at sample points.
 */

import { derivative, evaluate } from 'mathjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import app from './index.js';
import {
  arcLengthSchema,
  differentiateSchema,
  integrateSchema,
  solveSchema,
} from './utils/validators.js';

// ---------------------------------------------------------------------------
// Shared test environment binding
// ---------------------------------------------------------------------------

/** A rate-limiter binding that admits or rejects every call. */
function createRateLimiter(success = true): RateLimit {
  return { limit: async () => ({ success }) };
}

/** Env supplied to every request: the CORS allow-list and an admitting rate limiter. */
const TEST_ENV: Env = {
  ALLOWED_ORIGINS: 'http://localhost:3005',
  CAS_RATE_LIMITER: createRateLimiter(),
};

const PRODUCTION_ENV: Env = {
  ...TEST_ENV,
  ALLOWED_ORIGINS: 'https://nextcalc.io,https://nextcalc.pro',
};

interface HealthBody {
  status: string;
  service: string;
  version: string;
  timestamp: string;
}

interface RootBody {
  name: string;
  version: string;
  endpoints: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Helper: fire a request against the Hono app
// ---------------------------------------------------------------------------

async function makeRequest(
  url: string,
  options: RequestInit = {},
  env: Env = TEST_ENV,
): Promise<Response> {
  return await app.request(url, options, env);
}

/**
 * Asserts that `antiderivative` differentiates back to `integrand` (in x) at
 * sample points where the integrand is a finite real number.
 */
function expectAntiderivative(antiderivative: string, integrand: string): void {
  const d = derivative(antiderivative, 'x');
  for (const x of [-1.7, 0.3, 1.9, 3.2]) {
    expect(d.evaluate({ x }) as number).toBeCloseTo(evaluate(integrand, { x }) as number, 8);
  }
}

function postJson(url: string, body: unknown, env: Env = TEST_ENV): Promise<Response> {
  return makeRequest(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    env,
  );
}

// ---------------------------------------------------------------------------
// GET /health
// ---------------------------------------------------------------------------

describe('GET /health', () => {
  it('returns 200 with healthy status and service name', async () => {
    const res = await makeRequest('/health');
    expect(res.status).toBe(200);

    const json = (await res.json()) as HealthBody;
    expect(json.status).toBe('healthy');
    expect(json.service).toBe('cas-service');
    expect(json.version).toBe('1.0.0');
    expect(typeof json.timestamp).toBe('string');
  });

  it('returns a valid ISO 8601 timestamp', async () => {
    const res = await makeRequest('/health');
    const json = (await res.json()) as HealthBody;
    // ISO 8601 strings are parseable by Date constructor without NaN
    expect(Number.isNaN(Date.parse(json.timestamp))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// GET /
// ---------------------------------------------------------------------------

describe('GET /', () => {
  it('returns 200 with service metadata and endpoints map', async () => {
    const res = await makeRequest('/');
    expect(res.status).toBe(200);

    const json = (await res.json()) as RootBody;
    expect(json.name).toContain('CAS Service');
    expect(json.version).toBe('1.0.0');
    expect(json).not.toHaveProperty('documentation');

    const { endpoints } = json;
    expect(endpoints).toHaveProperty('solve');
    expect(endpoints).toHaveProperty('differentiate');
    expect(endpoints).toHaveProperty('integrate');
    expect(endpoints).toHaveProperty('health');
  });
});

// ---------------------------------------------------------------------------
// 404 handler
// ---------------------------------------------------------------------------

describe('Unknown routes', () => {
  it('returns 404 with NOT_FOUND code for a completely unknown path', async () => {
    const res = await makeRequest('/does-not-exist');
    expect(res.status).toBe(404);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('NOT_FOUND');
  });

  it('returns 404 for a nested unknown path', async () => {
    const res = await makeRequest('/api/v99/magic');
    expect(res.status).toBe(404);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------
// CORS headers
// ---------------------------------------------------------------------------

describe('CORS middleware', () => {
  it('returns Access-Control-Allow-Origin header matching the allowed origin', async () => {
    const res = await makeRequest('/health', {
      headers: { Origin: 'http://localhost:3005' },
    });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:3005');
  });

  it('responds to OPTIONS preflight with 204 or 200', async () => {
    const res = await makeRequest('/solve', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:3005',
        'Access-Control-Request-Method': 'POST',
      },
    });
    expect([200, 204]).toContain(res.status);
  });

  it('does not set Access-Control-Allow-Credentials (no Worker uses cookies)', async () => {
    const res = await makeRequest('/health', {
      headers: { Origin: 'http://localhost:3005' },
    });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:3005');
    expect(res.headers.has('Access-Control-Allow-Credentials')).toBe(false);
  });

  it('answers a preflight from an allowed production origin without credentials', async () => {
    const res = await makeRequest(
      '/solve',
      {
        method: 'OPTIONS',
        headers: { Origin: 'https://nextcalc.pro', 'Access-Control-Request-Method': 'POST' },
      },
      PRODUCTION_ENV,
    );
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://nextcalc.pro');
    expect(res.headers.has('Access-Control-Allow-Credentials')).toBe(false);
  });

  it('gives a preflight from an unlisted origin no Access-Control-Allow-Origin', async () => {
    const res = await makeRequest(
      '/solve',
      {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
      },
      PRODUCTION_ENV,
    );
    expect(res.headers.has('Access-Control-Allow-Origin')).toBe(false);
  });

  it('does not allow localhost when the production allow-list omits it', async () => {
    const res = await makeRequest(
      '/health',
      { headers: { Origin: 'http://localhost:3005' } },
      PRODUCTION_ENV,
    );
    expect(res.headers.has('Access-Control-Allow-Origin')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

describe('Rate limiting', () => {
  const rejecting: Env = { ...TEST_ENV, CAS_RATE_LIMITER: createRateLimiter(false) };

  it.each(['/solve', '/differentiate', '/integrate', '/arc-length'])(
    'answers POST %s with 429 RATE_LIMITED and Retry-After when the limiter rejects',
    async (path) => {
      const res = await postJson(path, { expression: 'x' }, rejecting);
      expect(res.status).toBe(429);
      expect(res.headers.get('Retry-After')).toBe('60');
      const json = (await res.json()) as { success: boolean; error: { code: string } };
      expect(json.success).toBe(false);
      expect(json.error.code).toBe('RATE_LIMITED');
    },
  );

  it('keys the limiter by CF-Connecting-IP', async () => {
    const limit = vi.fn(async (_options: RateLimitOptions) => ({ success: true }));
    const env: Env = { ...TEST_ENV, CAS_RATE_LIMITER: { limit } };
    await makeRequest(
      '/integrate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7' },
        body: JSON.stringify({ expression: 'x' }),
      },
      env,
    );
    expect(limit).toHaveBeenCalledWith({ key: '203.0.113.7' });
  });

  it('does not rate-limit GET routes', async () => {
    const res = await makeRequest('/health', {}, rejecting);
    expect(res.status).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// POST /solve
// ---------------------------------------------------------------------------
//
// The handler solves polynomial equations (degree <= 9) in closed form or by
// Durand-Kerner and other equations by a numeric scan of [-100, 100].

describe('POST /solve', () => {
  it('solves the trivial identity x = 0 and returns solution 0', async () => {
    const res = await postJson('/solve', {
      expression: 'x = 0',
      variable: 'x',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { solutions: number[]; variable: string };
    };
    expect(json.success).toBe(true);
    expect(json.data.variable).toBe('x');
    expect(json.data.solutions).toHaveLength(1);
    expect(json.data.solutions[0]).toBe(0);
  });

  it('solves linear equation 2*x + 5 = 13 and returns x = 4', async () => {
    const res = await postJson('/solve', {
      expression: '2*x + 5 = 13',
      variable: 'x',
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; data?: { solutions: number[] } };
    expect(json.success).toBe(true);
    expect(json.data?.solutions).toContain(4);
  });

  it('solves quadratic x^2 - 5*x + 6 = 0 and returns roots 2 and 3', async () => {
    const res = await postJson('/solve', {
      expression: 'x^2 - 5*x + 6 = 0',
      variable: 'x',
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; data?: { solutions: number[] } };
    expect(json.success).toBe(true);
    expect(json.data?.solutions).toContain(2);
    expect(json.data?.solutions).toContain(3);
  });

  it('defaults variable to x when not supplied', async () => {
    const res = await postJson('/solve', {
      expression: 'x = 0',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { variable: string };
    };
    expect(json.success).toBe(true);
    expect(json.data.variable).toBe('x');
  });

  it('returns 400 VALIDATION_ERROR when expression field is missing', async () => {
    const res = await postJson('/solve', {
      variable: 'x',
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when expression has no equals sign', async () => {
    const res = await postJson('/solve', {
      expression: 'x + 5',
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    // The solveSchema refine requires "=" — ZodError triggers VALIDATION_ERROR
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when expression is an empty string', async () => {
    const res = await postJson('/solve', {
      expression: '',
      variable: 'x',
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when precision is out of range (> 15)', async () => {
    const res = await postJson('/solve', {
      expression: 'x = 0',
      variable: 'x',
      precision: 100,
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when precision is below minimum of 1', async () => {
    const res = await postJson('/solve', {
      expression: 'x = 0',
      variable: 'x',
      precision: 0,
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns success:false when expression has two equals signs', async () => {
    const res = await postJson('/solve', {
      expression: '1 = 1 = 1',
      variable: 'x',
    });
    const json = (await res.json()) as { success: boolean };
    expect(json.success).toBe(false);
  });

  it('includes metadata with timestamp on a successful solve', async () => {
    const res = await postJson('/solve', {
      expression: 'x = 0',
      variable: 'x',
    });
    const json = (await res.json()) as {
      success: boolean;
      metadata: { timestamp: string };
    };
    expect(json.success).toBe(true);
    expect(json.metadata).toBeDefined();
    expect(typeof json.metadata.timestamp).toBe('string');
  });

  it('respects custom precision option on successful solve', async () => {
    const res = await postJson('/solve', {
      expression: 'x = 0',
      variable: 'x',
      precision: 3,
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as { success: boolean };
    expect(json.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// POST /differentiate
// ---------------------------------------------------------------------------

describe('POST /differentiate', () => {
  it('differentiates x^2 and returns a derivative containing 2', async () => {
    const res = await postJson('/differentiate', {
      expression: 'x^2',
      variable: 'x',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { derivative: string; variable: string; order: number };
    };
    expect(json.success).toBe(true);
    expect(json.data.variable).toBe('x');
    expect(json.data.order).toBe(1);
    // d/dx(x^2) = 2x. mathjs renders this as "2 * x" (or "2*x").
    // Assert the actual content, whitespace-insensitive, not mere presence of "2".
    const compact = json.data.derivative.replace(/\s+/g, '');
    // Coefficient 2 multiplied by a single x, with no remaining exponent.
    expect(compact).toMatch(/^2\*?x$/);
    // Exactly one occurrence of the variable x.
    expect((compact.match(/x/g) ?? []).length).toBe(1);
  });

  it('differentiates a polynomial x^3 + 3*x + 2', async () => {
    const res = await postJson('/differentiate', {
      expression: 'x^3 + 3*x + 2',
      variable: 'x',
      simplify: true,
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { derivative: string };
    };
    expect(json.success).toBe(true);
    // d/dx(x^3 + 3x + 2) = 3x^2 + 3. mathjs simplifies this to the factored
    // form "3 * (x ^ 2 + 1)" = 3(x^2 + 1). Assert the actual cubic-derivative
    // content (whitespace-insensitive) instead of a non-empty-length check.
    const compact = json.data.derivative.replace(/\s+/g, '');
    // The leading coefficient 3 must be present.
    expect(compact).toMatch(/3/);
    // The quadratic term x^2 must appear — proof we differentiated the cubic.
    expect(compact).toMatch(/x\^2/);
    // The original cubic term x^3 must be gone (it was differentiated away).
    expect(compact).not.toMatch(/x\^3/);
    // The standalone constant +2 must not survive differentiation.
    expect(compact).not.toMatch(/2$/);
    // Verify numeric equivalence to 3x^2 + 3 by evaluating the returned
    // derivative at sample points (x = 2 -> 15, x = 0 -> 3).
    expect(evaluate(json.data.derivative, { x: 2 })).toBe(15);
    expect(evaluate(json.data.derivative, { x: 0 })).toBe(3);
  });

  it('computes second-order derivative of x^4 (should contain 12)', async () => {
    const res = await postJson('/differentiate', {
      expression: 'x^4',
      variable: 'x',
      order: 2,
      simplify: true,
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { derivative: string; order: number };
    };
    expect(json.success).toBe(true);
    expect(json.data.order).toBe(2);
    expect(json.data.derivative).toMatch(/12/);
  });

  it('differentiates sin(x) and returns cos(x)', async () => {
    const res = await postJson('/differentiate', {
      expression: 'sin(x)',
      variable: 'x',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { derivative: string };
    };
    expect(json.success).toBe(true);
    expect(json.data.derivative.toLowerCase()).toContain('cos');
  });

  it('differentiates a constant and returns 0', async () => {
    const res = await postJson('/differentiate', {
      expression: '5',
      variable: 'x',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { derivative: string };
    };
    expect(json.success).toBe(true);
    expect(json.data.derivative).toBe('0');
  });

  it('defaults variable to x and order to 1', async () => {
    const res = await postJson('/differentiate', {
      expression: 'x^2',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { variable: string; order: number };
    };
    expect(json.success).toBe(true);
    expect(json.data.variable).toBe('x');
    expect(json.data.order).toBe(1);
  });

  it('returns 400 VALIDATION_ERROR when expression field is missing', async () => {
    const res = await postJson('/differentiate', {
      variable: 'x',
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when expression is an empty string', async () => {
    const res = await postJson('/differentiate', {
      expression: '',
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when order exceeds maximum of 5', async () => {
    const res = await postJson('/differentiate', {
      expression: 'x^2',
      variable: 'x',
      order: 6,
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when order is less than 1', async () => {
    const res = await postJson('/differentiate', {
      expression: 'x^2',
      variable: 'x',
      order: 0,
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns success:false for an unparseable expression', async () => {
    const res = await postJson('/differentiate', {
      expression: '@@invalid@@',
      variable: 'x',
    });
    const json = (await res.json()) as { success: boolean };
    expect(json.success).toBe(false);
  });

  it('returns optional latex field as a string when present', async () => {
    const res = await postJson('/differentiate', {
      expression: 'x^2',
      variable: 'x',
    });
    const json = (await res.json()) as {
      success: boolean;
      data: { latex?: string };
    };
    expect(json.success).toBe(true);
    // LaTeX output is optional but should be a string when present
    if (json.data.latex !== undefined) {
      expect(typeof json.data.latex).toBe('string');
    }
  });

  it('marks simplified:true in the response when simplify option is true', async () => {
    const res = await postJson('/differentiate', {
      expression: 'x^2',
      variable: 'x',
      simplify: true,
    });
    const json = (await res.json()) as {
      success: boolean;
      data: { simplified: boolean };
    };
    expect(json.success).toBe(true);
    expect(json.data.simplified).toBe(true);
  });

  it('marks simplified:false in the response when simplify option is false', async () => {
    const res = await postJson('/differentiate', {
      expression: 'x^2',
      variable: 'x',
      simplify: false,
    });
    const json = (await res.json()) as {
      success: boolean;
      data: { simplified: boolean };
    };
    expect(json.success).toBe(true);
    expect(json.data.simplified).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// POST /integrate
// ---------------------------------------------------------------------------

describe('POST /integrate', () => {
  it('integrates x^2 symbolically to an antiderivative of x^2', async () => {
    const res = await postJson('/integrate', {
      expression: 'x^2',
      variable: 'x',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: {
        integral: string;
        variable: string;
        definite: boolean;
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.variable).toBe('x');
    expect(json.data.definite).toBe(false);
    expectAntiderivative(json.data.integral, 'x^2');
  });

  it('integrates x^2 + 3*x term by term instead of dropping terms', async () => {
    const res = await postJson('/integrate', { expression: 'x^2 + 3*x' });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; data: { integral: string } };
    expect(json.success).toBe(true);
    expectAntiderivative(json.data.integral, 'x^2 + 3*x');
  });

  it('integrates x^2 from 0 to 1 with numeric value close to 1/3', async () => {
    const res = await postJson('/integrate', {
      expression: 'x^2',
      variable: 'x',
      lowerBound: 0,
      upperBound: 1,
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: {
        definite: boolean;
        numericValue: number;
        bounds: { lower: number; upper: number };
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.definite).toBe(true);
    expect(json.data.bounds.lower).toBe(0);
    expect(json.data.bounds.upper).toBe(1);
    // Adaptive Simpson quadrature is exact for polynomials up to degree 3
    expect(json.data.numericValue).toBeCloseTo(1 / 3, 4);
  });

  it('integrates a constant "5" to "5 * x"', async () => {
    const res = await postJson('/integrate', {
      expression: '5',
      variable: 'x',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { integral: string };
    };
    expect(json.success).toBe(true);
    expectAntiderivative(json.data.integral, '5');
  });

  it('integrates bare variable x to x^2/2', async () => {
    const res = await postJson('/integrate', {
      expression: 'x',
      variable: 'x',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { integral: string };
    };
    expect(json.success).toBe(true);
    expectAntiderivative(json.data.integral, 'x');
  });

  it('defaults variable to x', async () => {
    const res = await postJson('/integrate', {
      expression: 'x',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { variable: string };
    };
    expect(json.success).toBe(true);
    expect(json.data.variable).toBe('x');
  });

  it('returns 400 VALIDATION_ERROR when expression is empty', async () => {
    const res = await postJson('/integrate', {
      expression: '',
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when expression is missing', async () => {
    const res = await postJson('/integrate', {
      variable: 'x',
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when only lowerBound is provided without upperBound', async () => {
    const res = await postJson('/integrate', {
      expression: 'x^2',
      variable: 'x',
      lowerBound: 0,
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when lowerBound >= upperBound', async () => {
    const res = await postJson('/integrate', {
      expression: 'x^2',
      variable: 'x',
      lowerBound: 5,
      upperBound: 1,
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 NO_CLOSED_FORM for an integrand without a known antiderivative and no bounds', async () => {
    const res = await postJson('/integrate', {
      expression: 'sin(x) * cos(x) / (x^2 + 1)',
      variable: 'x',
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { success: boolean; error: { code: string } };
    expect(json.success).toBe(false);
    expect(json.error.code).toBe('NO_CLOSED_FORM');
  });

  it('returns 400 NON_REAL_OR_SINGULAR instead of a null value for 1/x on [-1, 1]', async () => {
    const res = await postJson('/integrate', { expression: '1/x', lowerBound: -1, upperBound: 1 });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { success: boolean; error: { code: string } };
    expect(json.success).toBe(false);
    expect(json.error.code).toBe('NON_REAL_OR_SINGULAR');
  });

  it('integrates a definite integral and marks definite:true with bounds in response', async () => {
    const res = await postJson('/integrate', {
      expression: 'x',
      variable: 'x',
      lowerBound: 0,
      upperBound: 2,
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: {
        definite: boolean;
        bounds: { lower: number; upper: number };
        numericValue: number;
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.definite).toBe(true);
    expect(json.data.bounds).toEqual({ lower: 0, upper: 2 });
    // integral of x from 0 to 2 = 2
    expect(json.data.numericValue).toBeCloseTo(2, 3);
  });
});

// ---------------------------------------------------------------------------
// POST /arc-length
// ---------------------------------------------------------------------------

describe('POST /arc-length', () => {
  it('computes arc length of y=x from 0 to 1 which is sqrt(2) ≈ 1.41421', async () => {
    const res = await postJson('/arc-length', {
      expression: 'x',
      variable: 'x',
      lowerBound: 0,
      upperBound: 1,
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: number;
    };
    expect(json.success).toBe(true);
    // Arc length of y=x from 0→1 is sqrt(2) ≈ 1.41421
    expect(json.data).toBeCloseTo(Math.SQRT2, 3);
  });

  it('computes arc length of y=x^2 from 0 to 1 (approximately 1.4789)', async () => {
    const res = await postJson('/arc-length', {
      expression: 'x^2',
      variable: 'x',
      lowerBound: 0,
      upperBound: 1,
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: number;
    };
    expect(json.success).toBe(true);
    // Arc length of y=x^2 from 0 to 1 ≈ 1.4789
    expect(json.data).toBeCloseTo(1.4789, 2);
  });

  it('returns 400 VALIDATION_ERROR when lowerBound >= upperBound', async () => {
    const res = await postJson('/arc-length', {
      expression: 'x^2',
      variable: 'x',
      lowerBound: 3,
      upperBound: 1,
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when lowerBound is missing', async () => {
    const res = await postJson('/arc-length', {
      expression: 'x^2',
      variable: 'x',
      upperBound: 1,
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when expression is missing', async () => {
    const res = await postJson('/arc-length', {
      variable: 'x',
      lowerBound: 0,
      upperBound: 1,
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });
});

// ---------------------------------------------------------------------------
// Validation error body, byte for byte
// ---------------------------------------------------------------------------

describe('JSON validation error body', () => {
  const FROZEN_NOW = '2026-11-17T05:00:00.000Z';

  afterEach(() => {
    vi.useRealTimers();
  });

  const cases = [
    { route: '/solve', schema: solveSchema, body: { variable: 'x' } },
    { route: '/differentiate', schema: differentiateSchema, body: { variable: 'x' } },
    { route: '/integrate', schema: integrateSchema, body: { variable: 'x' } },
    { route: '/arc-length', schema: arcLengthSchema, body: { expression: 'x', variable: 'x' } },
  ] as const;

  it.each(cases)(
    'POST $route answers 400 with the exact envelope text (issues wrapped in errors, timestamp last)',
    async ({ route, schema, body }) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(FROZEN_NOW));

      const parsed = schema.safeParse(body);
      expect(parsed.success).toBe(false);
      const issues = parsed.error?.issues;
      expect(issues?.length).toBeGreaterThan(0);

      const res = await postJson(route, body);
      expect(res.status).toBe(400);
      expect(await res.text()).toBe(
        JSON.stringify({
          success: false,
          error: {
            message: 'Validation error',
            code: 'VALIDATION_ERROR',
            details: { errors: issues },
          },
          metadata: { timestamp: FROZEN_NOW },
        }),
      );
    },
  );
});
