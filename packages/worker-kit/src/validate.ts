import { zValidator } from '@hono/zod-validator';
import type { ZodType } from 'zod';
import { type ValidationIssues, validationErrorBody } from './envelope.js';

/**
 * Validates the JSON request body against `schema`. A rejected body answers 400 with
 * `toBody(issues)`, the shared {@link validationErrorBody} envelope unless a worker passes its own
 * (cas-service wraps the issues and adds a timestamp). On success `c.req.valid('json')` is the
 * schema's parsed output type. The hook is declared inline so zValidator contextually types
 * `result` and `c`, and the return type stays inferred so the validated type reaches the handler.
 */
export function validateJson<T extends ZodType>(
  schema: T,
  toBody: (issues: ValidationIssues) => object = validationErrorBody,
) {
  return zValidator('json', schema, (result, c) =>
    result.success ? undefined : c.json(toBody(result.error.issues), 400),
  );
}
