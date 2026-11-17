/**
 * Error Tracking and Monitoring Utilities
 *
 * A centralized error-tracking facade. It logs structured JSON to the console
 * by default and forwards to Sentry once {@link configureErrorTracking} is
 * wired with {@link createSentryErrorTracking}.
 *
 * @module lib/monitoring/error-tracking
 */

/**
 * Error context with additional metadata
 */
export interface ErrorContext {
  /** Component or module where error occurred */
  component?: string;
  /** User ID if authenticated */
  userId?: string;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
  /** Error level/severity */
  level?: 'info' | 'warning' | 'error' | 'fatal';
  /** Error digest from Next.js */
  digest?: string;
  /** Tags for categorization */
  tags?: Record<string, string>;
}

/**
 * Error tracking service interface
 * Implement this to connect to specific monitoring services
 */
export interface ErrorTrackingService {
  captureError(error: Error, context?: ErrorContext): Promise<void>;
  captureMessage(message: string, context?: ErrorContext): Promise<void>;
  setUser(userId: string, userData?: Record<string, unknown>): void;
  addBreadcrumb(message: string, data?: Record<string, unknown>): void;
}

// ============================================================================
// Structured Log Helper (browser-safe JSON logging)
// ============================================================================

type WebLogLevel = 'debug' | 'info' | 'warn' | 'error';

function structuredLog(level: WebLogLevel, message: string, meta?: Record<string, unknown>): void {
  const entry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    service: 'nextcalc-web',
    ...(meta ?? {}),
  };

  const output = JSON.stringify(entry);

  if (level === 'error') {
    console.error(output);
  } else if (level === 'warn') {
    console.warn(output);
  } else if (level === 'debug') {
    console.debug(output);
  } else {
    console.log(output);
  }
}

// ============================================================================
// Default Console Implementation (Development/Fallback)
// ============================================================================

class ConsoleErrorTracking implements ErrorTrackingService {
  async captureError(error: Error, context?: ErrorContext): Promise<void> {
    structuredLog('error', 'Error captured', {
      errorName: error.name,
      errorMessage: error.message,
      stack: error.stack,
      ...(context ?? {}),
    });
  }

  async captureMessage(message: string, context?: ErrorContext): Promise<void> {
    const level: WebLogLevel =
      context?.level === 'error' || context?.level === 'fatal'
        ? 'error'
        : context?.level === 'warning'
          ? 'warn'
          : 'info';

    structuredLog(level, message, context ? { ...context } : undefined);
  }

  setUser(userId: string, userData?: Record<string, unknown>): void {
    structuredLog('debug', 'User context set', { userId, ...userData });
  }

  addBreadcrumb(message: string, data?: Record<string, unknown>): void {
    structuredLog('debug', `Breadcrumb: ${message}`, data);
  }
}

// ============================================================================
// Sentry Implementation (production)
// ============================================================================

/**
 * The subset of the Sentry SDK this adapter uses. Typed via `typeof import()`
 * so error-tracking.ts gains full Sentry type-safety with NO runtime import —
 * keeping @sentry/nextjs code-split out of DSN-less builds. Pass the (lazily
 * loaded) Sentry module from instrumentation-client.ts / instrumentation.ts.
 */
type SentrySdk = Pick<
  typeof import('@sentry/nextjs'),
  'captureException' | 'captureMessage' | 'setUser' | 'addBreadcrumb'
>;

function toSentryLevel(level: ErrorContext['level']): 'fatal' | 'error' | 'warning' | 'info' {
  switch (level) {
    case 'fatal':
      return 'fatal';
    case 'warning':
      return 'warning';
    case 'info':
      return 'info';
    default:
      return 'error';
  }
}

/** Map an {@link ErrorContext} onto Sentry's capture context. */
function toSentryScope(context?: ErrorContext) {
  return {
    level: toSentryLevel(context?.level),
    ...(context?.tags ? { tags: context.tags } : {}),
    ...(context?.userId ? { user: { id: context.userId } } : {}),
    extra: {
      ...(context?.component ? { component: context.component } : {}),
      ...(context?.digest ? { digest: context.digest } : {}),
      ...(context?.metadata ?? {}),
    },
  };
}

/**
 * Adapt a loaded Sentry module to the ErrorTrackingService interface so manual
 * captureError/captureMessage/setUser/addBreadcrumb calls reach Sentry instead
 * of only the console. Wire it via {@link configureErrorTracking} once Sentry
 * has initialised (DSN present).
 */
export function createSentryErrorTracking(sentry: SentrySdk): ErrorTrackingService {
  return {
    async captureError(error: Error, context?: ErrorContext): Promise<void> {
      sentry.captureException(error, toSentryScope(context));
    },

    async captureMessage(message: string, context?: ErrorContext): Promise<void> {
      sentry.captureMessage(message, toSentryScope(context));
    },

    setUser(userId: string, userData?: Record<string, unknown>): void {
      sentry.setUser({ id: userId, ...(userData ?? {}) });
    },

    addBreadcrumb(message: string, data?: Record<string, unknown>): void {
      sentry.addBreadcrumb({ message, ...(data ? { data } : {}) });
    },
  };
}

// ============================================================================
// Singleton Instances
// ============================================================================

let errorTrackingService: ErrorTrackingService = new ConsoleErrorTracking();

/**
 * Configure the error tracking service
 * Call this early in app initialization to set up your preferred service
 */
export function configureErrorTracking(service: ErrorTrackingService): void {
  errorTrackingService = service;
}

// ============================================================================
// Public API
// ============================================================================

/** Normalize any thrown value to an `Error`. */
function toError(value: unknown): Error {
  return Error.isError(value) ? value : new Error(String(value));
}

/**
 * Capture and report an error (any thrown value is normalized to an `Error`)
 */
export async function captureError(error: unknown, context?: ErrorContext): Promise<void> {
  try {
    await errorTrackingService.captureError(toError(error), context);
  } catch (e) {
    // Fail silently to avoid cascading errors
    structuredLog('error', 'Failed to capture error', {
      error: toError(e).message,
    });
  }
}

/**
 * Capture and report a message
 */
export async function captureMessage(message: string, context?: ErrorContext): Promise<void> {
  try {
    await errorTrackingService.captureMessage(message, context);
  } catch (e) {
    structuredLog('error', 'Failed to capture message', {
      error: toError(e).message,
    });
  }
}

/**
 * Set the current user for error context
 */
export function setUser(userId: string, userData?: Record<string, unknown>): void {
  try {
    errorTrackingService.setUser(userId, userData);
  } catch (e) {
    structuredLog('error', 'Failed to set user', {
      error: toError(e).message,
    });
  }
}

/**
 * Add a breadcrumb for debugging context
 */
export function addBreadcrumb(message: string, data?: Record<string, unknown>): void {
  try {
    errorTrackingService.addBreadcrumb(message, data);
  } catch (e) {
    structuredLog('error', 'Failed to add breadcrumb', {
      error: toError(e).message,
    });
  }
}
