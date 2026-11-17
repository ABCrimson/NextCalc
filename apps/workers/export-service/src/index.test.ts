/**
 * Export Service - Vitest Unit Tests
 *
 * Tests every public route of the Export Service Hono application.
 * Uses Hono's `app.request()` helper which skips network I/O entirely.
 *
 * Mocking strategy:
 * - The R2 bucket methods (put, get, head, list, delete) are mocked with
 *   vi.fn() so tests never touch actual Cloudflare infrastructure.
 * - The SVG handler's internal KaTeX rendering (`generateSvgFromLatex`)
 *   is vi.mock()ed so the routing, validation, and R2 upload paths are
 *   exercised without invoking the real KaTeX → SVG render.
 *   The mock returns a minimal but structurally valid SVG string.
 * - `@cf-wasm/resvg` is mocked so the route tests stay independent of the
 *   rasteriser (src/handlers/png.test.ts renders with the real WASM build).
 *   The mock's `Resvg.async()` returns an instance with an intrinsic
 *   width/height whose `.render()` yields width/height and a minimal
 *   PNG-like Uint8Array.
 * - `modern-pdf-lib` is mocked because it must interoperate with the resvg mock
 *   (embedPng receives the mock PNG buffer).  The mock's createPdf
 *   returns a document supporting setTitle/addPage/embedPng/save.
 * - All validation and routing logic is exercised with the real handler code.
 */

import { sign } from 'hono/jwt';
import { describe, expect, it, type Mock, vi } from 'vitest';
import { pdfExportSchema, pngExportSchema, svgExportSchema } from './schemas.js';

// ---------------------------------------------------------------------------
// Mock aws4fetch so private-export presigning works without network access.
// The mock AwsClient.sign() appends standard SigV4 query parameters to the
// URL so the rest of the stack can proceed normally.
// ---------------------------------------------------------------------------
vi.mock('aws4fetch', () => {
  class AwsClient {
    async sign(request: Request, _opts?: unknown): Promise<Request> {
      const url = new URL(request.url);
      url.searchParams.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
      url.searchParams.set('X-Amz-Credential', 'TESTKEY/20260624/auto/s3/aws4_request');
      url.searchParams.set('X-Amz-Date', '20260624T000000Z');
      url.searchParams.set('X-Amz-Expires', '3600');
      url.searchParams.set('X-Amz-Signature', 'mock-signature');
      return new Request(url.toString(), { method: 'GET' });
    }
  }

  return { AwsClient };
});

// ---------------------------------------------------------------------------
// Mock the svg-internal renderer BEFORE importing app so the module graph
// resolves with the stub already in place. svg-internal is the only module that
// runs the KaTeX -> SVG render; stubbing generateSvgFromLatex keeps the tests
// deterministic and fast while still exercising the full Hono routing, Zod
// validation, R2 upload and response-shaping code paths.
// ---------------------------------------------------------------------------
vi.mock('./handlers/svg-internal.js', () => ({
  generateSvgFromLatex: vi
    .fn()
    .mockResolvedValue(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><text>mock</text></svg>',
    ),
  generateRasterSvgFromLatex: vi
    .fn()
    .mockResolvedValue(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><text>mock</text></svg>',
    ),
}));

// ---------------------------------------------------------------------------
// Mock @cf-wasm/resvg — Resvg.async() returns an instance (intrinsic size
// 200 x 50) whose .render() produces a minimal result with width, height,
// and asPng() returning a Uint8Array.
// ---------------------------------------------------------------------------
vi.mock('@cf-wasm/resvg', () => {
  const pngBytes = new Uint8Array(100);
  return {
    Resvg: {
      async: vi.fn().mockResolvedValue({
        width: 200,
        height: 50,
        free: vi.fn(),
        render: vi.fn().mockReturnValue({
          width: 200,
          height: 50,
          asPng: () => pngBytes,
          free: vi.fn(),
        }),
      }),
    },
  };
});

// ---------------------------------------------------------------------------
// Mock modern-pdf-lib (0.40.2) — createPdf() returns a lightweight document mock
// supporting every method the PDF handler uses: metadata setters, addPage,
// embedPng, save, the tagged-PDF accessibility surface (use(accessibilityPlugin),
// createStructureTree() + the standalone tagFigure() helper, assignMcid, and page
// beginMarkedContent/endMarkedContentSequence), and deduplicateImages() which
// returns a DeduplicationReport. The mock interoperates with the resvg mock —
// embedPng receives the mock PNG buffer — and save() returns a non-empty
// Uint8Array so the downstream file-size check and R2 upload run.
// ---------------------------------------------------------------------------
vi.mock('modern-pdf-lib', () => {
  const mockPage = {
    drawImage: vi.fn(),
    beginMarkedContent: vi.fn(),
    endMarkedContentSequence: vi.fn(),
  };

  const mockImage = {
    width: 200,
    height: 50,
  };

  const mockStructureTree = {
    addElement: vi.fn().mockReturnValue({ type: 'Figure' }),
    assignMcid: vi.fn().mockReturnValue(0),
  };

  const mockDoc = {
    use: vi.fn(),
    setTitle: vi.fn(),
    setAuthor: vi.fn(),
    setSubject: vi.fn(),
    setCreator: vi.fn(),
    setProducer: vi.fn(),
    setCreationDate: vi.fn(),
    setLanguage: vi.fn(),
    createStructureTree: vi.fn().mockReturnValue(mockStructureTree),
    addPage: vi.fn().mockReturnValue(mockPage),
    embedPng: vi.fn().mockResolvedValue(mockImage),
    save: vi.fn().mockResolvedValue(new Uint8Array(512)),
  };

  return {
    createPdf: vi.fn().mockReturnValue(mockDoc),
    accessibilityPlugin: vi.fn().mockReturnValue({ name: 'accessibility' }),
    tagFigure: vi.fn().mockReturnValue({ type: 'Figure' }),
    deduplicateImages: vi
      .fn()
      .mockReturnValue({ totalImages: 0, uniqueImages: 0, duplicatesRemoved: 0, bytesSaved: 0 }),
    initWasm: vi.fn().mockResolvedValue(undefined),
    PageSizes: {
      A4: [595.28, 841.89],
      Letter: [612, 792],
      Legal: [612, 1008],
    },
  };
});

import { LatexRenderError } from './handlers/math-svg.js';
import { generateRasterSvgFromLatex, generateSvgFromLatex } from './handlers/svg-internal.js';
import app from './index.js';

// ---------------------------------------------------------------------------
// R2 mock factory
// ---------------------------------------------------------------------------

// R2Object / R2Bucket are ambient globals from the wrangler-generated
// worker-configuration.d.ts (tsconfig.json "include") — no import needed.
type MockR2Object = R2Object;

function createMockR2Bucket(
  overrides: Partial<{
    putResult: MockR2Object | null;
  }> = {},
): R2Bucket {
  const defaultPutResult: MockR2Object = {
    key: 'public/2026-02-18/mock-uuid.svg',
    version: '1',
    size: 1024,
    etag: 'abc123',
    httpEtag: '"abc123"',
    checksums: { toJSON: () => ({}) },
    uploaded: new Date(),
    httpMetadata: { contentType: 'image/svg+xml' },
    customMetadata: {},
    storageClass: 'Standard',
    writeHttpMetadata: vi.fn(),
  } as MockR2Object;

  return {
    put: vi.fn().mockResolvedValue(overrides.putResult ?? defaultPutResult),
    get: vi.fn().mockResolvedValue(null),
    delete: vi.fn().mockResolvedValue(undefined),
    head: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue({ objects: [], truncated: false, delimitedPrefixes: [] }),
    createMultipartUpload: vi.fn(),
    resumeMultipartUpload: vi.fn(),
  } as R2Bucket;
}

// ---------------------------------------------------------------------------
// Environment binding factory
// ---------------------------------------------------------------------------

const JWT_SECRET = 'test-export-jwt-secret';
const USER_ID = '550e8400-e29b-41d4-a716-446655440000';

/** Authorization header carrying an HS256 token for `sub`, valid for one hour. */
async function bearer(
  sub: string,
  secret = JWT_SECRET,
  claims: Record<string, unknown> = {},
): Promise<Record<string, string>> {
  const token = await sign(
    { sub, exp: Math.floor(Date.now() / 1000) + 3600, ...claims },
    secret,
    'HS256',
  );
  return { Authorization: `Bearer ${token}` };
}

function createRateLimiter(success = true) {
  return { limit: vi.fn(async () => ({ success })) };
}

function createTestEnv(overrides: Record<string, unknown> = {}) {
  return {
    ALLOWED_ORIGINS: 'http://localhost:3005',
    EXPORT_JWT_SECRET: JWT_SECRET,
    EXPORT_RATE_LIMITER: createRateLimiter(),
    EXPORTS_PUBLIC: createMockR2Bucket(),
    EXPORTS_PRIVATE: createMockR2Bucket(),
    SIGNED_URL_EXPIRY: '3600',
    MAX_FILE_SIZE: '5242880',
    // R2 S3 secrets required for private export presigned URL generation.
    // The aws4fetch mock above intercepts the actual signing, so these are
    // test-only placeholder values — no real network calls are made.
    R2_ACCOUNT_ID: 'test-account-id',
    R2_ACCESS_KEY_ID: 'test-access-key-id',
    R2_SECRET_ACCESS_KEY: 'test-secret-access-key',
    R2_PRIVATE_BUCKET: 'nextcalc-exports-private',
    R2_PUBLIC_BASE_URL: 'https://exports.nextcalc.pro',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------

function makeRequest(
  url: string,
  options: RequestInit = {},
  env = createTestEnv(),
): Promise<Response> {
  return Promise.resolve(app.request(url, options, env));
}

function postJson(
  url: string,
  body: unknown,
  env = createTestEnv(),
  headers: Record<string, string> = {},
): Promise<Response> {
  return makeRequest(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.7',
        ...headers,
      },
      body: JSON.stringify(body),
    },
    env,
  );
}

// ---------------------------------------------------------------------------
// GET /health
// ---------------------------------------------------------------------------

describe('GET /health', () => {
  it('returns 200 with healthy status and export-service name', async () => {
    const res = await makeRequest('/health');
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      status: string;
      service: string;
      version: string;
    };
    expect(json.status).toBe('healthy');
    expect(json.service).toBe('export-service');
    expect(json.version).toBe('1.0.0');
  });

  it('includes a valid ISO 8601 timestamp', async () => {
    const res = await makeRequest('/health');
    const json = (await res.json()) as { timestamp: string };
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

    const json = (await res.json()) as {
      name: string;
      version: string;
      endpoints: Record<string, string>;
    };
    expect(json.name).toContain('Export Service');
    expect(json.version).toBe('1.0.0');
    expect(json).not.toHaveProperty('documentation');

    const { endpoints } = json;
    expect(endpoints).toHaveProperty('pdf');
    expect(endpoints).toHaveProperty('png');
    expect(endpoints).toHaveProperty('svg');
    expect(endpoints).toHaveProperty('health');
  });
});

// ---------------------------------------------------------------------------
// 404 handler
// ---------------------------------------------------------------------------

describe('Unknown routes', () => {
  it('returns 404 with NOT_FOUND code for an unknown path', async () => {
    const res = await makeRequest('/unknown/route');
    expect(res.status).toBe(404);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------
// CORS headers
// ---------------------------------------------------------------------------

describe('CORS middleware', () => {
  it('echoes the allowed origin back in ACAO header', async () => {
    const env = createTestEnv({ ALLOWED_ORIGINS: 'http://localhost:3005' });
    const res = await makeRequest(
      '/health',
      {
        headers: { Origin: 'http://localhost:3005' },
      },
      env,
    );
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:3005');
  });

  it('responds to OPTIONS preflight with a 2xx status', async () => {
    const res = await makeRequest('/export/svg', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:3005',
        'Access-Control-Request-Method': 'POST',
      },
    });
    expect([200, 204]).toContain(res.status);
  });

  it('answers a preflight from a production origin with ACAO and no credentials header', async () => {
    const env = createTestEnv({ ALLOWED_ORIGINS: 'https://nextcalc.io,https://nextcalc.pro' });
    const res = await makeRequest(
      '/export/pdf',
      {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://nextcalc.pro',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'authorization,content-type',
        },
      },
      env,
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://nextcalc.pro');
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
    expect(res.headers.get('Access-Control-Max-Age')).toBe('86400');
  });

  it('sends no ACAO header to an origin outside ALLOWED_ORIGINS', async () => {
    const env = createTestEnv({ ALLOWED_ORIGINS: 'https://nextcalc.io,https://nextcalc.pro' });
    const preflight = await makeRequest(
      '/export/pdf',
      {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
      },
      env,
    );
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const simple = await makeRequest(
      '/health',
      { headers: { Origin: 'http://localhost:3005' } },
      env,
    );
    expect(simple.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('follows a changed ALLOWED_ORIGINS value between requests', async () => {
    const headers = { Origin: 'https://nextcalc.pro' };
    const before = await makeRequest(
      '/health',
      { headers },
      createTestEnv({ ALLOWED_ORIGINS: 'https://nextcalc.io' }),
    );
    expect(before.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const after = await makeRequest(
      '/health',
      { headers },
      createTestEnv({ ALLOWED_ORIGINS: 'https://nextcalc.io, https://nextcalc.pro' }),
    );
    expect(after.headers.get('Access-Control-Allow-Origin')).toBe('https://nextcalc.pro');
  });
});

// ---------------------------------------------------------------------------
// POST /export/svg
// ---------------------------------------------------------------------------

describe('POST /export/svg', () => {
  it('returns 200 with success:true and data when given valid LaTeX', async () => {
    const res = await postJson('/export/svg', {
      latex: 'E = mc^2',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as { success: boolean; data: Record<string, unknown> };
    expect(json.success).toBe(true);
    expect(json.data).toBeDefined();
  });

  it('uses EXPORTS_PRIVATE bucket when a verified token identifies the user', async () => {
    const env = createTestEnv();
    const privateBucket = env.EXPORTS_PRIVATE as ReturnType<typeof createMockR2Bucket>;

    await postJson('/export/svg', { latex: 'x^2' }, env, await bearer(USER_ID));

    expect((privateBucket.put as Mock).mock.calls.length).toBeGreaterThan(0);
  });

  it('uses EXPORTS_PUBLIC bucket when no userId is provided', async () => {
    const env = createTestEnv();
    const publicBucket = env.EXPORTS_PUBLIC as ReturnType<typeof createMockR2Bucket>;

    await postJson('/export/svg', { latex: 'x^2' }, env);

    expect((publicBucket.put as Mock).mock.calls.length).toBeGreaterThan(0);
  });

  it('returns 400 VALIDATION_ERROR when latex is missing', async () => {
    const res = await postJson('/export/svg', { options: {} });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when latex is an empty string', async () => {
    const res = await postJson('/export/svg', { latex: '' });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 INVALID_LATEX for an expression with unbalanced braces', async () => {
    // missing closing brace — validateLatexSyntax returns false
    const res = await postJson('/export/svg', { latex: 'x^{2' });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('INVALID_LATEX');
  });

  it('accepts optional fontSize and color options', async () => {
    const res = await postJson('/export/svg', {
      latex: '\\alpha + \\beta',
      options: {
        fontSize: 24,
        color: '#2563eb',
        inline: true,
      },
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as { success: boolean };
    expect(json.success).toBe(true);
  });

  it('returns 400 VALIDATION_ERROR when lang is not a BCP 47 tag', async () => {
    const res = await postJson('/export/svg', { latex: 'x', options: { lang: 'not a tag' } });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('accepts a BCP 47 lang option', async () => {
    const res = await postJson('/export/svg', { latex: 'x', options: { lang: 'zh-Hans' } });
    expect(res.status).toBe(200);
  });

  it('returns 400 VALIDATION_ERROR when color has invalid hex format', async () => {
    const res = await postJson('/export/svg', {
      latex: 'x^2',
      options: {
        color: 'blue', // not a #RRGGBB hex string
      },
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('response data includes a key, url, and format:svg', async () => {
    const res = await postJson('/export/svg', { latex: 'x^2 + y^2 = r^2' });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { key: string; url: string; format: string };
    };
    expect(json.success).toBe(true);
    expect(typeof json.data.key).toBe('string');
    expect(typeof json.data.url).toBe('string');
    expect(json.data.format).toBe('svg');
  });

  it('returns 400 VALIDATION_ERROR when fontSize is above maximum of 72', async () => {
    const res = await postJson('/export/svg', {
      latex: 'x',
      options: { fontSize: 100 },
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });
});

// ---------------------------------------------------------------------------
// POST /export/png
// ---------------------------------------------------------------------------

describe('POST /export/png', () => {
  it('returns 200 with success:true and data when given valid LaTeX', async () => {
    const res = await postJson('/export/png', {
      latex: 'E = mc^2',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as { success: boolean; data: Record<string, unknown> };
    expect(json.success).toBe(true);
    expect(json.data).toBeDefined();
  });

  it('response data includes a key, url, format:png, dimensions and dpi', async () => {
    const res = await postJson('/export/png', { latex: 'x^2 + y^2 = r^2' });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: {
        key: string;
        url: string;
        format: string;
        dimensions: { width: number; height: number };
        dpi: number;
      };
    };
    expect(json.success).toBe(true);
    expect(typeof json.data.key).toBe('string');
    expect(typeof json.data.url).toBe('string');
    expect(json.data.format).toBe('png');
    expect(json.data.dimensions.width).toBe(200);
    expect(json.data.dimensions.height).toBe(50);
    expect(typeof json.data.dpi).toBe('number');
  });

  it('uses EXPORTS_PRIVATE bucket when a verified token identifies the user', async () => {
    const env = createTestEnv();
    const privateBucket = env.EXPORTS_PRIVATE as ReturnType<typeof createMockR2Bucket>;

    await postJson('/export/png', { latex: 'x^2' }, env, await bearer(USER_ID));

    expect((privateBucket.put as Mock).mock.calls.length).toBeGreaterThan(0);
  });

  it('uses EXPORTS_PUBLIC bucket when no userId is provided', async () => {
    const env = createTestEnv();
    const publicBucket = env.EXPORTS_PUBLIC as ReturnType<typeof createMockR2Bucket>;

    await postJson('/export/png', { latex: 'x^2' }, env);

    expect((publicBucket.put as Mock).mock.calls.length).toBeGreaterThan(0);
  });

  it('returns 400 VALIDATION_ERROR when latex field is missing', async () => {
    const res = await postJson('/export/png', {
      options: { dpi: 144 },
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when dpi is below minimum of 72', async () => {
    const res = await postJson('/export/png', {
      latex: 'x^2',
      options: { dpi: 10 },
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when dpi exceeds maximum of 600', async () => {
    const res = await postJson('/export/png', {
      latex: 'x^2',
      options: { dpi: 1200 },
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 INVALID_LATEX when LaTeX has unbalanced dollar signs', async () => {
    const res = await postJson('/export/png', {
      latex: '$x^2', // odd number of $ signs
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('INVALID_LATEX');
  });

  it('returns 400 VALIDATION_ERROR when width is below minimum of 100', async () => {
    const res = await postJson('/export/png', {
      latex: 'x',
      options: { width: 50 },
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });
});

// ---------------------------------------------------------------------------
// POST /export/pdf
// ---------------------------------------------------------------------------

describe('POST /export/pdf', () => {
  it('returns 200 with success:true when given valid LaTeX', async () => {
    const res = await postJson('/export/pdf', {
      latex: 'E = mc^2',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as { success: boolean; data: Record<string, unknown> };
    expect(json.success).toBe(true);
    expect(json.data).toBeDefined();
  });

  it('response data contains format:pdf, pages, and pageSize fields', async () => {
    const res = await postJson('/export/pdf', {
      latex: 'x^2',
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { format: string; pages: number; pageSize: string };
    };
    expect(json.data.format).toBe('pdf');
    expect(json.data.pages).toBe(1);
    expect(['a4', 'letter', 'legal']).toContain(json.data.pageSize);
  });

  it('uses custom pageSize from options', async () => {
    const res = await postJson('/export/pdf', {
      latex: 'x^2',
      options: { pageSize: 'letter' },
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      success: boolean;
      data: { pageSize: string };
    };
    expect(json.success).toBe(true);
    expect(json.data.pageSize).toBe('letter');
  });

  it('uses EXPORTS_PRIVATE bucket when a verified token identifies the user', async () => {
    const env = createTestEnv();
    const privateBucket = env.EXPORTS_PRIVATE as ReturnType<typeof createMockR2Bucket>;

    await postJson('/export/pdf', { latex: 'x^2' }, env, await bearer(USER_ID));

    expect((privateBucket.put as Mock).mock.calls.length).toBeGreaterThan(0);
  });

  it('returns 400 VALIDATION_ERROR when latex is missing', async () => {
    const res = await postJson('/export/pdf', { options: { pageSize: 'a4' } });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when latex is empty', async () => {
    const res = await postJson('/export/pdf', { latex: '' });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 INVALID_LATEX for unbalanced braces in LaTeX', async () => {
    // missing closing brace — validateLatexSyntax returns false
    const res = await postJson('/export/pdf', { latex: '\\frac{x}{y' });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('INVALID_LATEX');
  });

  it('returns 400 VALIDATION_ERROR when pageSize is not a valid enum value', async () => {
    const res = await postJson('/export/pdf', {
      latex: 'x',
      options: { pageSize: 'tabloid' }, // not allowed
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when fontSize is below minimum of 8', async () => {
    const res = await postJson('/export/pdf', {
      latex: 'x',
      options: { fontSize: 4 },
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR when title exceeds 200 characters', async () => {
    const res = await postJson('/export/pdf', {
      latex: 'x',
      options: { title: 'a'.repeat(201) },
    });
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('A TeX error from the raster renderer is a client error', () => {
  it.each(['/export/png', '/export/pdf'])(
    '%s answers 400 INVALID_LATEX with the renderer message',
    async (path) => {
      vi.mocked(generateRasterSvgFromLatex).mockRejectedValueOnce(
        new LatexRenderError('Missing close brace'),
      );
      const res = await postJson(path, { latex: 'a & b' });
      expect(res.status).toBe(400);

      const json = (await res.json()) as {
        success: boolean;
        error: { code: string; message: string };
      };
      expect(json).toEqual({
        success: false,
        error: { code: 'INVALID_LATEX', message: 'Missing close brace' },
      });
    },
  );

  it.each(['/export/png', '/export/pdf'])(
    '%s still answers 500 EXPORT_ERROR for any other failure',
    async (path) => {
      vi.mocked(generateRasterSvgFromLatex).mockRejectedValueOnce(new Error('boom'));
      const res = await postJson(path, { latex: 'x' });
      expect(res.status).toBe(500);

      const json = (await res.json()) as { error: { code: string } };
      expect(json.error.code).toBe('EXPORT_ERROR');
    },
  );
});

describe('The SVG route does not map a renderer TeX error', () => {
  it('/export/svg answers 500 EXPORT_ERROR even for a LatexRenderError', async () => {
    vi.mocked(generateSvgFromLatex).mockRejectedValueOnce(
      new LatexRenderError('Missing close brace'),
    );
    const res = await postJson('/export/svg', { latex: 'a & b' });
    expect(res.status).toBe(500);

    const json = (await res.json()) as {
      success: boolean;
      error: { code: string; message: string };
    };
    expect(json).toEqual({
      success: false,
      error: { code: 'EXPORT_ERROR', message: 'Failed to export SVG' },
    });
  });
});

// ---------------------------------------------------------------------------
// GET /export/dpi/:useCase
// ---------------------------------------------------------------------------

describe('GET /export/dpi/:useCase', () => {
  const cases: Array<{ useCase: string; expectedDpi: number }> = [
    { useCase: 'web', expectedDpi: 72 },
    { useCase: 'retina', expectedDpi: 144 },
    { useCase: 'presentation', expectedDpi: 150 },
    { useCase: 'print', expectedDpi: 300 },
  ];

  for (const { useCase, expectedDpi } of cases) {
    it(`returns ${expectedDpi} DPI for useCase="${useCase}"`, async () => {
      const res = await makeRequest(`/export/dpi/${useCase}`);
      expect(res.status).toBe(200);

      const json = (await res.json()) as {
        success: boolean;
        data: { useCase: string; recommendedDpi: number };
      };
      expect(json.success).toBe(true);
      expect(json.data.useCase).toBe(useCase);
      expect(json.data.recommendedDpi).toBe(expectedDpi);
    });
  }

  it('returns 400 INVALID_USE_CASE for an unrecognised use case', async () => {
    const res = await makeRequest('/export/dpi/mobile');
    expect(res.status).toBe(400);

    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('INVALID_USE_CASE');
  });

  it('returns 400 for an unknown use case segment', async () => {
    const res = await makeRequest('/export/dpi/UNKNOWN_CASE');
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// Export identity and abuse limits
// ---------------------------------------------------------------------------

describe('Export identity comes from a verified token, never from the body', () => {
  it.each(['svg', 'png', 'pdf'])(
    'POST /export/%s ignores a body userId: the export goes to the public bucket',
    async (format) => {
      const env = createTestEnv();
      const publicBucket = env.EXPORTS_PUBLIC as ReturnType<typeof createMockR2Bucket>;
      const privateBucket = env.EXPORTS_PRIVATE as ReturnType<typeof createMockR2Bucket>;

      const res = await postJson(`/export/${format}`, { latex: 'x^2', userId: USER_ID }, env);

      expect(res.status).toBe(200);
      expect((privateBucket.put as Mock).mock.calls.length).toBe(0);
      const key = (publicBucket.put as Mock).mock.calls[0]?.[0] as string;
      expect(key.startsWith('public/')).toBe(true);
    },
  );

  it('writes under the token subject prefix', async () => {
    const env = createTestEnv();
    const privateBucket = env.EXPORTS_PRIVATE as ReturnType<typeof createMockR2Bucket>;

    await postJson('/export/svg', { latex: 'x^2' }, env, await bearer(USER_ID));

    const key = (privateBucket.put as Mock).mock.calls[0]?.[0] as string;
    expect(key.startsWith(`users/${USER_ID}/`)).toBe(true);
  });

  it('returns 401 for a token signed with another secret', async () => {
    const res = await postJson(
      '/export/svg',
      { latex: 'x^2' },
      createTestEnv(),
      await bearer(USER_ID, 'not-the-secret'),
    );
    expect(res.status).toBe(401);
  });

  it('returns 401 for an expired token', async () => {
    const res = await postJson(
      '/export/svg',
      { latex: 'x^2' },
      createTestEnv(),
      await bearer(USER_ID, JWT_SECRET, { exp: Math.floor(Date.now() / 1000) - 60 }),
    );
    expect(res.status).toBe(401);
  });

  it('returns 401 for a token whose subject is not a user id', async () => {
    const res = await postJson(
      '/export/svg',
      { latex: 'x^2' },
      createTestEnv(),
      await bearer('../../public'),
    );
    expect(res.status).toBe(401);
  });

  it('returns 503 when a token is sent but EXPORT_JWT_SECRET is not provisioned', async () => {
    const res = await postJson(
      '/export/svg',
      { latex: 'x^2' },
      createTestEnv({ EXPORT_JWT_SECRET: undefined }),
      await bearer(USER_ID),
    );
    expect(res.status).toBe(503);
  });
});

describe('Per-IP export rate limit', () => {
  it('returns 429 when the client IP is over its limit, before anything is stored', async () => {
    const env = createTestEnv({ EXPORT_RATE_LIMITER: createRateLimiter(false) });
    const publicBucket = env.EXPORTS_PUBLIC as ReturnType<typeof createMockR2Bucket>;

    const res = await postJson('/export/svg', { latex: 'x^2' }, env);

    expect(res.status).toBe(429);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('RATE_LIMITED');
    expect((publicBucket.put as Mock).mock.calls.length).toBe(0);
  });

  it('keys the limit on the connecting IP', async () => {
    const limiter = createRateLimiter();
    await postJson(
      '/export/png',
      { latex: 'x^2' },
      createTestEnv({ EXPORT_RATE_LIMITER: limiter }),
    );
    expect(limiter.limit).toHaveBeenCalledWith({ key: '203.0.113.7' });
  });
});

describe('JSON validation error body, byte for byte', () => {
  const body = { options: {} };

  it.each([
    ['/export/pdf', pdfExportSchema],
    ['/export/png', pngExportSchema],
    ['/export/svg', svgExportSchema],
  ] as const)('POST %s answers 400 with the exact envelope text', async (route, schema) => {
    const issues = schema.safeParse(body).error?.issues;
    expect(issues?.length).toBe(1);

    const res = await postJson(route, body);
    expect(res.status).toBe(400);
    expect(await res.text()).toBe(
      JSON.stringify({
        success: false,
        error: { message: 'Validation error', code: 'VALIDATION_ERROR', details: issues },
      }),
    );
  });
});
