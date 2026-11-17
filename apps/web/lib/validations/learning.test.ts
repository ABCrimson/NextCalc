import { describe, expect, it } from 'vitest';
import { AnswerSubmissionSchema, HintRequestSchema } from './learning';

describe('HintRequestSchema', () => {
  // Hint.order is 0-based in the database (schema default 0; the seed numbers hints 0, 1, …)
  // and the solver sends the stored order, so the first hint of every DB problem is order 0.
  it('accepts the first database hint, order 0, coerced from form data', () => {
    expect(HintRequestSchema.parse({ problemId: 'p1', hintOrder: '0' })).toEqual({
      problemId: 'p1',
      hintOrder: 0,
    });
  });

  it('accepts later orders and rejects negative or fractional ones', () => {
    expect(HintRequestSchema.parse({ problemId: 'p1', hintOrder: '3' }).hintOrder).toBe(3);
    expect(HintRequestSchema.safeParse({ problemId: 'p1', hintOrder: '-1' }).success).toBe(false);
    expect(HintRequestSchema.safeParse({ problemId: 'p1', hintOrder: '1.5' }).success).toBe(false);
  });
});

describe('AnswerSubmissionSchema', () => {
  // The hint penalty comes from the stored hint reveals, so a client-sent count is dropped
  it('keeps only the problem, the answer and the time spent', () => {
    expect(
      AnswerSubmissionSchema.parse({
        problemId: 'p1',
        answer: '4',
        timeSpent: '12',
        hintsUsed: '3',
      }),
    ).toStrictEqual({ problemId: 'p1', answer: '4', timeSpent: 12 });
  });
});
