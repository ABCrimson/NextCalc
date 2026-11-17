'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { captureError } from '@/lib/monitoring/error-tracking';

interface RootGlobalErrorProps {
  error: Error & { digest?: string };
  retry: () => void;
}

/**
 * Self-contained styles: global-error replaces the root layout, so no app CSS,
 * theme class or font is available. `light-dark()` follows the OS colour scheme
 * (the documented default for this boundary); hover and focus use pseudo-classes.
 */
const STYLES = `
  :root { color-scheme: light dark; }
  body { margin: 0; }
  .ge-page {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    box-sizing: border-box;
    font-family: system-ui, -apple-system, sans-serif;
    background: light-dark(oklch(0.985 0 0), oklch(0.145 0 0));
    color: light-dark(oklch(0.21 0.006 285), oklch(0.985 0 0));
  }
  .ge-wrap { max-width: 32rem; width: 100%; }
  .ge-card {
    background: light-dark(oklch(1 0 0), oklch(0.21 0.006 285));
    border: 1px solid light-dark(oklch(0.92 0.004 286), oklch(0.274 0.006 286));
    border-radius: 0.5rem;
    padding: 2rem;
    box-shadow: 0 10px 15px -3px oklch(0 0 0 / 0.1);
  }
  .ge-icon { display: flex; justify-content: center; margin-bottom: 1.5rem; }
  .ge-icon span {
    display: inline-flex;
    padding: 1rem;
    border-radius: 9999px;
    background: oklch(0.577 0.245 27 / 0.1);
    color: light-dark(oklch(0.577 0.245 27), oklch(0.704 0.191 22));
  }
  .ge-title { font-size: 1.5rem; font-weight: 700; text-align: center; margin: 0 0 1rem; }
  .ge-text { color: light-dark(oklch(0.442 0.017 286), oklch(0.705 0.015 286)); text-align: center; margin: 0 0 1.5rem; line-height: 1.5; }
  .ge-digest { font-size: 0.75rem; color: oklch(0.552 0.016 285); text-align: center; margin: 0 0 1.5rem; }
  .ge-details { margin-bottom: 1.5rem; }
  .ge-details summary { cursor: pointer; font-size: 0.875rem; padding: 0.5rem 0; user-select: none; }
  .ge-details pre {
    font-size: 0.75rem;
    padding: 1rem;
    border-radius: 0.375rem;
    overflow: auto;
    max-height: 12rem;
    margin: 0.5rem 0 0;
    line-height: 1.4;
    border: 1px solid light-dark(oklch(0.92 0.004 286), oklch(0.274 0.006 286));
  }
  .ge-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.75rem 1.5rem;
    background: oklch(0.546 0.245 263);
    color: oklch(1 0 0);
    border: none;
    border-radius: 0.375rem;
    font: inherit;
    font-size: 1rem;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.2s;
  }
  .ge-btn:hover, .ge-btn:focus-visible { background: oklch(0.488 0.243 264); }
  .ge-btn:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  .ge-reload { display: block; width: 100%; margin-top: 1rem; padding: 0; background: none; border: none; font: inherit; font-size: 0.875rem; color: inherit; text-align: center; text-decoration: underline; cursor: pointer; }
  .ge-dev { margin: 1rem 0 0; padding: 1rem; border-radius: 0.5rem; border: 1px solid oklch(0.623 0.214 259 / 0.2); background: oklch(0.623 0.214 259 / 0.1); font-size: 0.875rem; line-height: 1.5; }
`;

/**
 * Root Global Error Boundary
 *
 * Next.js honours `global-error.tsx` only in the root app directory. It replaces
 * the root layout when active, so it renders its own `<html>` and `<body>` and
 * catches errors thrown by the root layout, by `[locale]/layout.tsx` (no
 * `app/error.tsx` sits between them), and anything no lower boundary handles.
 * Errors in pages and nested layouts below `[locale]` are handled by
 * `[locale]/error.tsx`.
 *
 * Recovery uses `retry()` (re-fetches and re-renders the children) as the
 * primary action, with a full page reload as the fallback.
 *
 * Errors are reported through `captureError()` (Sentry when a DSN is set) at
 * `fatal` level.
 */
export default function RootGlobalError({ error, retry }: RootGlobalErrorProps) {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      console.error('Root global error boundary caught:', error);
    }

    captureError(error, {
      component: 'RootGlobalErrorBoundary',
      level: 'fatal',
      ...(error.digest ? { digest: error.digest } : {}),
      metadata: {
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
        url: typeof window !== 'undefined' ? window.location.href : undefined,
      },
    });
  }, [error]);

  const isDev = process.env.NODE_ENV === 'development';
  const displayMessage = isDev
    ? error.message || 'A critical error occurred'
    : 'A critical error has occurred. Please try again, reload the page, or contact support if the problem persists.';

  return (
    <html lang="en">
      <head>
        <title>Critical Error - NextCalc</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>{STYLES}</style>
      </head>
      <body>
        <div className="ge-page">
          <div className="ge-wrap">
            <div className="ge-card" role="alert">
              <div className="ge-icon">
                <span>
                  <AlertTriangle size={48} aria-hidden="true" />
                </span>
              </div>

              <h1 className="ge-title">Critical Application Error</h1>
              <p className="ge-text">{displayMessage}</p>

              {isDev && error.stack && (
                <details className="ge-details">
                  <summary>View stack trace</summary>
                  <pre>
                    <code>{error.stack}</code>
                  </pre>
                </details>
              )}

              {error.digest && <p className="ge-digest">Error ID: {error.digest}</p>}

              <button type="button" className="ge-btn" onClick={() => retry()}>
                <RefreshCw size={16} aria-hidden="true" />
                Try again
              </button>
              <button type="button" className="ge-reload" onClick={() => window.location.reload()}>
                Reload the page
              </button>
            </div>

            {isDev && (
              <p className="ge-dev">
                <strong>Development Mode:</strong> This root error boundary caught a critical error
                in the application. Check the browser console and stack trace above for details.
              </p>
            )}
          </div>
        </div>
      </body>
    </html>
  );
}
