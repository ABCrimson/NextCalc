/**
 * NextCalc Pro - Export Service
 *
 * A Cloudflare Worker providing LaTeX expression export functionality:
 * - PDF export with customizable formatting
 * - PNG export for raster images
 * - SVG export for vector graphics
 *
 * Uses R2 for file storage and serves signed URLs for downloads.
 *
 * Identity: an export is private (EXPORTS_PRIVATE, `users/<id>/…`, presigned
 * URL) only when the request carries `Authorization: Bearer <JWT>` — an HS256
 * token signed with EXPORT_JWT_SECRET, with an `exp` claim and the user's UUID
 * in `sub`. Without a token the export is public; a token that does not
 * verify is rejected (401). Every export route is rate limited per client IP
 * through the EXPORT_RATE_LIMITER binding.
 *
 * @author NextCalc Pro Team
 * @version 1.0.0
 */

import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { defineMiddleware } from 'hono/factory';
import { verify } from 'hono/jwt';
import { logger } from 'hono/logger';
import { z } from 'zod';

// LatexRenderError comes from math-svg.js: the route tests mock svg-internal.js
import { LatexRenderError } from './handlers/math-svg.js';
import { exportToPdf, type PdfExportRequest, validateLatexSyntax } from './handlers/pdf.js';
import { exportToPng, getRecommendedDpi, type PngExportRequest } from './handlers/png.js';
import { exportToSvg, type SvgExportRequest } from './handlers/svg.js';
import { r2ConfigFromEnv } from './utils/r2.js';

/**
 * Worker bindings come from `Cloudflare.Env`: generated from wrangler.jsonc
 * into worker-configuration.d.ts (`pnpm cf-typegen`), plus the secrets that
 * wrangler.jsonc cannot declare, merged in by src/env.d.ts.
 */
type Bindings = Cloudflare.Env;

/** Per-request values set by middleware. */
type Variables = {
  /** User id from a verified token; undefined for anonymous (public) exports. */
  userId: string | undefined;
};

type AppEnv = { Bindings: Bindings; Variables: Variables };

/**
 * Initialize Hono application with type-safe bindings
 */
const app = new Hono<AppEnv>();

/**
 * Request validation schemas (hoisted to module scope for use with
 * `@hono/zod-validator`'s `zValidator('json', …)` middleware).
 */
/** BCP 47 language tag (`en`, `de`, `zh-Hans`, ...). */
const langSchema = z
  .string()
  .max(35)
  .regex(/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/);

const pdfExportSchema = z.object({
  latex: z.string().min(1).max(10000),
  options: z
    .object({
      pageSize: z.enum(['letter', 'a4', 'legal']).optional(),
      margin: z.number().min(0).max(2).optional(),
      fontSize: z.number().min(8).max(24).optional(),
      title: z.string().max(200).optional(),
      includeMetadata: z.boolean().optional(),
      lang: langSchema.optional(),
    })
    .optional(),
});

const pngExportSchema = z.object({
  latex: z.string().min(1).max(10000),
  options: z
    .object({
      // Output box in pixels: the image is scaled to fit it (aspect ratio
      // preserved). When neither is given the image renders at `dpi`.
      width: z.number().min(100).max(4000).optional(),
      height: z.number().min(50).max(2000).optional(),
      dpi: z.number().min(72).max(600).optional(),
      backgroundColor: z
        .string()
        .regex(/^#[0-9A-Fa-f]{6}$/)
        .optional(),
      transparent: z.boolean().optional(),
    })
    .optional(),
});

const svgExportSchema = z.object({
  latex: z.string().min(1).max(10000),
  options: z
    .object({
      fontSize: z.number().min(8).max(72).optional(),
      color: z
        .string()
        .regex(/^#[0-9A-Fa-f]{6}$/)
        .optional(),
      backgroundColor: z.string().optional(),
      inline: z.boolean().optional(),
      lang: langSchema.optional(),
    })
    .optional(),
});

/**
 * Middleware configuration
 */

// CORS: one middleware for the app's lifetime. The allow-list is the
// comma-separated ALLOWED_ORIGINS var, parsed once per distinct value. No
// credentials mode: clients authenticate with the Authorization bearer header.
let allowedOriginsSource: string | undefined;
let allowedOrigins: ReadonlySet<string> = new Set();

function allowedOriginsFor(source: string | undefined): ReadonlySet<string> {
  if (source !== allowedOriginsSource) {
    allowedOriginsSource = source;
    allowedOrigins = new Set(
      (source ?? '')
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin !== ''),
    );
  }
  return allowedOrigins;
}

app.use(
  '/*',
  cors({
    origin: (origin, c) => (allowedOriginsFor(c.env.ALLOWED_ORIGINS).has(origin) ? origin : null),
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  }),
);

// Request logging
app.use('*', logger());

/**
 * Per-client-IP limit on every export route, checked before any rendering or
 * R2 write. `CF-Connecting-IP` is set by Cloudflare's edge on every request.
 */
const exportRateLimit = defineMiddleware<AppEnv>(async (c, next) => {
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
  const { success } = await c.env.EXPORT_RATE_LIMITER.limit({ key: ip });
  if (!success) {
    return c.json(
      { success: false, error: { message: 'Too many export requests', code: 'RATE_LIMITED' } },
      429,
    );
  }
  await next();
  return undefined;
});

const BEARER_PREFIX = 'Bearer ';

/**
 * Resolves the export owner from a verified token. No Authorization header
 * means an anonymous (public) export; a header that does not carry a valid,
 * unexpired HS256 token with a UUID `sub` is rejected.
 */
const exportIdentity = defineMiddleware<AppEnv>(async (c, next) => {
  const authorization = c.req.header('Authorization');
  if (authorization === undefined) {
    c.set('userId', undefined);
    await next();
    return undefined;
  }

  const secret = c.env.EXPORT_JWT_SECRET;
  if (!secret) {
    return c.json(
      {
        success: false,
        error: { message: 'Private exports are not configured', code: 'AUTH_DISABLED' },
      },
      503,
    );
  }

  const unauthorized = () =>
    c.json({ success: false, error: { message: 'Unauthorized', code: 'UNAUTHORIZED' } }, 401);

  if (!authorization.startsWith(BEARER_PREFIX)) return unauthorized();
  try {
    const payload = await verify(authorization.slice(BEARER_PREFIX.length), secret, 'HS256');
    const userId = z.uuid().safeParse(payload['sub']);
    if (typeof payload.exp !== 'number' || !userId.success) return unauthorized();
    c.set('userId', userId.data);
  } catch {
    return unauthorized();
  }
  await next();
  return undefined;
});

app.use('/export/pdf', exportRateLimit, exportIdentity);
app.use('/export/png', exportRateLimit, exportIdentity);
app.use('/export/svg', exportRateLimit, exportIdentity);

/**
 * Global error handler
 */
app.onError((c) => {
  console.error('Unhandled error:', c.error);

  return c.json(
    {
      success: false,
      error: {
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
      },
    },
    500,
  );
});

/**
 * Health check endpoint
 *
 * @route GET /health
 */
app.get('/health', (c) => {
  return c.json({
    status: 'healthy',
    service: 'export-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

/**
 * Root endpoint - API information
 *
 * @route GET /
 */
app.get('/', (c) => {
  return c.json({
    name: 'NextCalc Pro - Export Service',
    version: '1.0.0',
    description: 'LaTeX expression export service (PDF, PNG, SVG)',
    endpoints: {
      pdf: 'POST /export/pdf - Export to PDF',
      png: 'POST /export/png - Export to PNG',
      svg: 'POST /export/svg - Export to SVG',
      health: 'GET /health - Health check',
    },
  });
});

/**
 * Export LaTeX expression to PDF
 *
 * @route POST /export/pdf
 * @body {latex: string, options?: PdfExportOptions}
 * @returns PDF download URL
 *
 * @example
 * POST /export/pdf
 * {
 *   "latex": "E = mc^2",
 *   "options": {
 *     "pageSize": "a4",
 *     "fontSize": 14,
 *     "title": "Einstein's Mass-Energy Equivalence"
 *   }
 * }
 */
app.post(
  '/export/pdf',
  zValidator('json', pdfExportSchema, (result, c) => {
    if (!result.success) {
      return c.json(
        {
          success: false,
          error: {
            message: 'Validation error',
            code: 'VALIDATION_ERROR',
            details: result.error.issues,
          },
        },
        400,
      );
    }
    return undefined;
  }),
  async (c) => {
    try {
      const validated = c.req.valid('json');

      // Validate LaTeX syntax
      if (!validateLatexSyntax(validated.latex)) {
        return c.json(
          {
            success: false,
            error: {
              message: 'Invalid LaTeX syntax',
              code: 'INVALID_LATEX',
            },
          },
          400,
        );
      }

      // Private bucket only for a user identified by a verified token
      const userId = c.get('userId');
      const isPrivate = userId !== undefined;
      const bucket = isPrivate ? c.env.EXPORTS_PRIVATE : c.env.EXPORTS_PUBLIC;
      const r2Config = r2ConfigFromEnv(c.env);

      const maxFileSize = parseInt(c.env.MAX_FILE_SIZE || '5242880', 10);

      // Export to PDF
      const result = await exportToPdf(
        { ...validated, ...(userId !== undefined ? { userId } : {}) } as PdfExportRequest,
        bucket,
        maxFileSize,
        isPrivate,
        r2Config,
      );

      return c.json({
        success: true,
        data: result,
      });
    } catch (error) {
      if (error instanceof LatexRenderError) {
        return c.json(
          { success: false, error: { message: error.message, code: 'INVALID_LATEX' } },
          400,
        );
      }
      console.error('Error in /export/pdf:', error);
      return c.json(
        {
          success: false,
          error: {
            message: 'Failed to export PDF',
            code: 'EXPORT_ERROR',
          },
        },
        500,
      );
    }
  },
);

/**
 * Export LaTeX expression to PNG
 *
 * @route POST /export/png
 * @body {latex: string, options?: PngExportOptions}
 * @returns PNG download URL
 *
 * @example
 * POST /export/png
 * {
 *   "latex": "\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}",
 *   "options": {
 *     "width": 1200,
 *     "height": 400,
 *     "dpi": 144,
 *     "transparent": true
 *   }
 * }
 */
app.post(
  '/export/png',
  zValidator('json', pngExportSchema, (result, c) => {
    if (!result.success) {
      return c.json(
        {
          success: false,
          error: {
            message: 'Validation error',
            code: 'VALIDATION_ERROR',
            details: result.error.issues,
          },
        },
        400,
      );
    }
    return undefined;
  }),
  async (c) => {
    try {
      const validated = c.req.valid('json');

      // Validate LaTeX syntax
      if (!validateLatexSyntax(validated.latex)) {
        return c.json(
          {
            success: false,
            error: {
              message: 'Invalid LaTeX syntax',
              code: 'INVALID_LATEX',
            },
          },
          400,
        );
      }

      // Private bucket only for a user identified by a verified token
      const userId = c.get('userId');
      const isPrivate = userId !== undefined;
      const bucket = isPrivate ? c.env.EXPORTS_PRIVATE : c.env.EXPORTS_PUBLIC;
      const r2Config = r2ConfigFromEnv(c.env);

      const maxFileSize = parseInt(c.env.MAX_FILE_SIZE || '5242880', 10);

      // Export to PNG
      const result = await exportToPng(
        { ...validated, ...(userId !== undefined ? { userId } : {}) } as PngExportRequest,
        bucket,
        maxFileSize,
        isPrivate,
        r2Config,
      );

      return c.json({
        success: true,
        data: result,
      });
    } catch (error) {
      if (error instanceof LatexRenderError) {
        return c.json(
          { success: false, error: { message: error.message, code: 'INVALID_LATEX' } },
          400,
        );
      }
      console.error('Error in /export/png:', error);
      return c.json(
        {
          success: false,
          error: {
            message: 'Failed to export PNG',
            code: 'EXPORT_ERROR',
          },
        },
        500,
      );
    }
  },
);

/**
 * Export LaTeX expression to SVG
 *
 * @route POST /export/svg
 * @body {latex: string, options?: SvgExportOptions}
 * @returns SVG download URL
 *
 * @example
 * POST /export/svg
 * {
 *   "latex": "\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}",
 *   "options": {
 *     "fontSize": 24,
 *     "color": "#2563eb",
 *     "inline": false
 *   }
 * }
 */
app.post(
  '/export/svg',
  zValidator('json', svgExportSchema, (result, c) => {
    if (!result.success) {
      return c.json(
        {
          success: false,
          error: {
            message: 'Validation error',
            code: 'VALIDATION_ERROR',
            details: result.error.issues,
          },
        },
        400,
      );
    }
    return undefined;
  }),
  async (c) => {
    try {
      const validated = c.req.valid('json');

      // Validate LaTeX syntax
      if (!validateLatexSyntax(validated.latex)) {
        return c.json(
          {
            success: false,
            error: {
              message: 'Invalid LaTeX syntax',
              code: 'INVALID_LATEX',
            },
          },
          400,
        );
      }

      // Private bucket only for a user identified by a verified token
      const userId = c.get('userId');
      const isPrivate = userId !== undefined;
      const bucket = isPrivate ? c.env.EXPORTS_PRIVATE : c.env.EXPORTS_PUBLIC;
      const r2Config = r2ConfigFromEnv(c.env);

      const maxFileSize = parseInt(c.env.MAX_FILE_SIZE || '5242880', 10);

      // Export to SVG
      const result = await exportToSvg(
        { ...validated, ...(userId !== undefined ? { userId } : {}) } as SvgExportRequest,
        bucket,
        maxFileSize,
        isPrivate,
        r2Config,
      );

      return c.json({
        success: true,
        data: result,
      });
    } catch (error) {
      console.error('Error in /export/svg:', error);
      return c.json(
        {
          success: false,
          error: {
            message: 'Failed to export SVG',
            code: 'EXPORT_ERROR',
          },
        },
        500,
      );
    }
  },
);

/**
 * Get recommended DPI for different use cases
 *
 * @route GET /export/dpi/:useCase
 */
app.get('/export/dpi/:useCase', (c) => {
  const useCase = c.req.param('useCase') as 'web' | 'print' | 'retina' | 'presentation';

  if (!['web', 'print', 'retina', 'presentation'].includes(useCase)) {
    return c.json(
      {
        success: false,
        error: {
          message: 'Invalid use case',
          code: 'INVALID_USE_CASE',
        },
      },
      400,
    );
  }

  const dpi = getRecommendedDpi(useCase);

  return c.json({
    success: true,
    data: {
      useCase,
      recommendedDpi: dpi,
    },
  });
});

/**
 * 404 handler
 */
app.notFound((c) => {
  return c.json(
    {
      success: false,
      error: {
        message: 'Endpoint not found',
        code: 'NOT_FOUND',
        path: c.req.path,
      },
    },
    404,
  );
});

/**
 * Export the Hono app
 */
export default app;
