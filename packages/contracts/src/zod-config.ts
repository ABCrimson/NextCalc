/**
 * Turns zod's JIT off in the browser, before any schema module's body runs.
 *
 * zod 4.6.7 decides per object schema, when it is built, whether to compile a
 * parser with `new Function`; the first object schema first probes
 * `new Function("")`. The web app's enforced CSP (apps/web/proxy.ts) has no
 * `'unsafe-eval'` outside development, so the browser blocks the probe and
 * reports it as an `eval` violation, although zod swallows the throw and falls
 * back to its interpreted parser. With `jitless` set zod skips the probe and
 * the compile.
 *
 * Every module that builds a zod schema and can reach a browser bundle imports
 * this one; an import runs before the importing module's body, so the switch
 * is set before its first `z.object`. The policy binds the browser window
 * only: proxy.ts sends it with pages, never with a worker's script. Where
 * there is no `window` (server rendering, the GraphQL API, the seed) zod keeps
 * its compiled parser; in the Workers services zod skips the probe itself.
 *
 * The guard names only `globalThis`, an ECMAScript global: @nextcalc/graphql
 * compiles this source with lib ["ESNext"] and no DOM types.
 */

import { z } from 'zod';

if ('window' in globalThis) {
  z.config({ jitless: true });
}
