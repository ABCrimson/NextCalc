import type { ZodError } from 'zod';

/** The issues zod reports for a failed parse. */
export type ValidationIssues = ZodError['issues'];

/** The body every worker answers a rejected request body with (status 400). */
export interface ValidationErrorBody {
  success: false;
  error: {
    message: 'Validation error';
    code: 'VALIDATION_ERROR';
    details: ValidationIssues;
  };
}

/**
 * The shared validation-failure envelope: `details` carries the zod issues as reported.
 * The key order is part of the wire format (clients and tests compare the serialized text).
 */
export function validationErrorBody(issues: ValidationIssues): ValidationErrorBody {
  return {
    success: false,
    error: {
      message: 'Validation error',
      code: 'VALIDATION_ERROR',
      details: issues,
    },
  };
}
