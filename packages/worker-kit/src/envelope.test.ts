import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { validationErrorBody } from './envelope.js';

describe('validationErrorBody', () => {
  it('serializes the shared envelope with its keys in wire order', () => {
    const issues = z.object({ name: z.string() }).safeParse({}).error?.issues ?? [];
    expect(issues).toHaveLength(1);

    expect(JSON.stringify(validationErrorBody(issues))).toBe(
      JSON.stringify({
        success: false,
        error: { message: 'Validation error', code: 'VALIDATION_ERROR', details: issues },
      }),
    );
  });

  it('passes the issues through as reported', () => {
    expect(validationErrorBody([]).error.details).toEqual([]);
  });
});
