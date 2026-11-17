import { Hono } from 'hono';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { validateJson } from './validate.js';

const schema = z.object({
  name: z.string().min(1),
  count: z.number().int().default(1),
});

function post(app: Hono, body: unknown): Response | Promise<Response> {
  return app.request('/echo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('validateJson', () => {
  it('hands a valid body to the route as the schema output type', async () => {
    const app = new Hono().post('/echo', validateJson(schema), (c) => {
      const body = c.req.valid('json');
      // `count` has a default, so the output type is a number although the input may omit it.
      expectTypeOf(body).toEqualTypeOf<{ name: string; count: number }>();
      return c.json(body);
    });

    const res = await post(app, { name: 'a' });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(JSON.stringify({ name: 'a', count: 1 }));
  });

  it('answers 400 with the exact shared envelope text for an invalid body', async () => {
    const app = new Hono().post('/echo', validateJson(schema), (c) => c.json(c.req.valid('json')));
    const body = { name: '' };
    const issues = schema.safeParse(body).error?.issues ?? [];
    expect(issues).toHaveLength(1);

    const res = await post(app, body);
    expect(res.status).toBe(400);
    expect(await res.text()).toBe(
      JSON.stringify({
        success: false,
        error: { message: 'Validation error', code: 'VALIDATION_ERROR', details: issues },
      }),
    );
  });

  it('answers with the custom body when a worker supplies toBody', async () => {
    const app = new Hono().post(
      '/echo',
      validateJson(schema, (issues) => ({ failed: issues.length })),
      (c) => c.json(c.req.valid('json')),
    );

    const res = await post(app, { count: 'x' });
    expect(res.status).toBe(400);
    expect(await res.text()).toBe(JSON.stringify({ failed: 2 }));
  });

  it('keeps the route Env typed after the middleware', async () => {
    type AppEnv = { Bindings: { GREETING: string } };
    const app = new Hono<AppEnv>().post('/echo', validateJson(schema), (c) => {
      expectTypeOf(c.env.GREETING).toEqualTypeOf<string>();
      return c.json({ greeting: c.env.GREETING, name: c.req.valid('json').name });
    });

    const res = await app.request(
      '/echo',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'n' }),
      },
      { GREETING: 'hi' },
    );
    expect(await res.text()).toBe(JSON.stringify({ greeting: 'hi', name: 'n' }));
  });
});
