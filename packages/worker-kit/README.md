# @nextcalc/worker-kit

The request-validation code shared by the three Cloudflare Workers (`apps/workers/*`), so a rejected JSON body gets the same response everywhere. It ships source (a just-in-time package): wrangler bundles it into each worker.

## Exports

- `@nextcalc/worker-kit/validate`: `validateJson(schema, toBody?)` is `zValidator('json', schema, hook)` from `@hono/zod-validator`. A rejected body answers 400 with `toBody(issues)`; on success `c.req.valid('json')` is the schema's output type. The return type is inferred, so the route's `Env` and validated types flow through.
- `@nextcalc/worker-kit/envelope`: `validationErrorBody(issues)` returns the default body `{ success: false, error: { message: 'Validation error', code: 'VALIDATION_ERROR', details: issues } }`; the key order is part of the wire format. `ValidationErrorBody` and `ValidationIssues` are its types.

export-service and rate-limiter use the default body. cas-service passes `createValidationErrorResponse` (`apps/workers/cas-service/src/utils/validators.ts`), which wraps the issues in `details.errors` and adds `metadata.timestamp`.

Parameter and query validators with their own error codes (rate-limiter's `INVALID_IDENTIFIER`, `INVALID_TIER`, `INVALID_INPUT`, `INVALID_CURSOR`) stay in the worker.

## Tests

`pnpm test` runs this package's project of the root Vitest config (`vitest run --root ../.. --project @nextcalc/worker-kit`).
