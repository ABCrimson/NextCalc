/**
 * Next.js Instrumentation Hook
 *
 * This file is loaded once when the Next.js server starts up. It runs
 * before any route handler or proxy and is the place to initialise
 * observability tooling (OpenTelemetry, Sentry, etc.).
 *
 * The `register()` export is called once per server instance, in each
 * runtime (Node.js and Edge) that Next.js starts.
 *
 * @see node_modules/next/dist/docs/app/api-reference/file-conventions/instrumentation.md
 */

import * as Sentry from '@sentry/nextjs';
import type { Instrumentation } from 'next';
import { configureErrorTracking, createSentryErrorTracking } from '@/lib/monitoring/error-tracking';

const sentryDsn = () => process.env['SENTRY_DSN'] ?? process.env['NEXT_PUBLIC_SENTRY_DSN'];

/** Initialises the Sentry SDK for the current runtime. */
function initSentry(dsn: string): void {
  Sentry.init({
    dsn,
    tracesSampleRate: Number.parseFloat(process.env['SENTRY_TRACES_SAMPLE_RATE'] ?? '0.1'),
    environment: process.env['NODE_ENV'] ?? 'development',
  });
}

export async function register() {
  if (process.env['NEXT_RUNTIME'] === 'nodejs') {
    // ---------------------------------------------------------------
    // Server-side instrumentation (Node.js runtime)
    // ---------------------------------------------------------------

    const startTime = Date.now();

    // Structured log entry so it is parseable by log aggregation
    const entry = {
      level: 'info',
      message: 'NextCalc server instrumentation registered',
      timestamp: new Date().toISOString(),
      service: 'nextcalc-web',
      runtime: 'nodejs',
      nodeVersion: process.version,
      env: process.env['NODE_ENV'] ?? 'development',
    };
    console.log(JSON.stringify(entry));

    // ---------------------------------------------------------------
    // Sentry SDK — initialised only when a DSN is configured
    // ---------------------------------------------------------------
    const dsn = sentryDsn();
    if (dsn) {
      initSentry(dsn);
      // Route manual captureError/captureMessage/setUser/addBreadcrumb to Sentry.
      configureErrorTracking(createSentryErrorTracking(Sentry));
      console.log(
        JSON.stringify({
          level: 'info',
          message: 'Sentry server SDK initialised',
          timestamp: new Date().toISOString(),
          service: 'nextcalc-web',
        }),
      );
    }

    // ---------------------------------------------------------------
    // OpenTelemetry — placeholder for future integration
    // ---------------------------------------------------------------
    // When ready, add @opentelemetry/sdk-node + auto-instrumentations here.
    // Example:
    //   const { NodeSDK } = await import('@opentelemetry/sdk-node');
    //   const sdk = new NodeSDK({ ... });
    //   sdk.start();

    const bootMs = Date.now() - startTime;
    console.log(
      JSON.stringify({
        level: 'info',
        message: 'Server instrumentation complete',
        timestamp: new Date().toISOString(),
        service: 'nextcalc-web',
        bootMs,
      }),
    );
  }

  if (process.env['NEXT_RUNTIME'] === 'edge') {
    // ---------------------------------------------------------------
    // Edge runtime instrumentation (Edge routes; proxy runs on Node.js)
    // ---------------------------------------------------------------
    const edgeDsn = sentryDsn();
    if (edgeDsn) {
      initSentry(edgeDsn);
    }
  }
}

/**
 * Called when Next.js captures a request error, in both the Node.js and Edge
 * runtimes. Logs a structured entry, then forwards the error to Sentry with the
 * full request and route metadata; the forward is a no-op while the SDK is not
 * initialised (no DSN).
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const err = error instanceof Error ? error : new Error(String(error));
  const digest =
    typeof error === 'object' && error !== null && 'digest' in error
      ? String(error.digest)
      : undefined;

  console.error(
    JSON.stringify({
      level: 'error',
      message: 'Next.js request error',
      timestamp: new Date().toISOString(),
      service: 'nextcalc-web',
      error: {
        name: err.name,
        message: err.message,
        digest,
        ...(process.env['NODE_ENV'] === 'development' ? { stack: err.stack } : {}),
      },
      request: {
        path: request.path,
        method: request.method,
      },
      context: {
        routerKind: context.routerKind,
        routePath: context.routePath,
        routeType: context.routeType,
        renderSource: context.renderSource,
      },
    }),
  );

  Sentry.captureRequestError(error, request, context);
};
