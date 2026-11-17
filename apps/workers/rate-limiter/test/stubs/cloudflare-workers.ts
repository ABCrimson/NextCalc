/**
 * Node-environment mock for the `cloudflare:workers` virtual module.
 *
 * This file is only used by Vitest (node environment). The real
 * `cloudflare:workers` module is provided by the Cloudflare runtime and
 * is not available in Node. We expose a minimal DurableObject base class so
 * that the real RateLimiterDurableObject can extend it: the tests construct it
 * directly over the in-memory storage in src/durable-objects/in-memory-storage.ts.
 */

export class DurableObject<Env = unknown> {
  ctx: DurableObjectState;
  env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}
