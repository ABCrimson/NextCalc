# H spike sources

## Step 1: server.log census (cc-spike/server.log)
Parsed "Error: Route" blocks: 2635

### Per value
| count | value |
|---|---|
| 2633 | new Date() |
| 1 | crypto.getRandomValues() |
| 1 | require('node:crypto').randomBytes(size) |

### Per route
| count | route |
|---|---|
| 1325 | /[locale]/~offline |
| 871 | /[locale]/[...rest] |
| 107 | /[locale] |
| 71 | /[locale]/units |
| 34 | /[locale]/solver |
| 33 | /[locale]/plot |
| 22 | /[locale]/forum |
| 14 | /[locale]/matrix |
| 13 | /[locale]/fourier |
| 13 | /[locale]/auth/signin |
| 13 | /[locale]/game-theory |
| 12 | /[locale]/practice |
| 11 | /[locale]/pde |
| 10 | /[locale]/algorithms |
| 9 | /[locale]/chaos |
| 9 | /[locale]/worksheet |
| 9 | /[locale]/stats |
| 8 | /[locale]/complex |
| 6 | /[locale]/graphs-full |
| 6 | /[locale]/learn |
| 6 | /[locale]/ml-algorithms |
| 6 | /[locale]/symbolic |
| 6 | /[locale]/solver/ode |
| 5 | /[locale]/pde/3d |
| 4 | /[locale]/algorithms/zero-knowledge |
| 3 | /[locale]/formulas |
| 2 | /[locale]/gpu-lab |
| 2 | /[locale]/templates |
| 1 | /[locale]/forum/[id] |
| 1 | /[locale]/algorithms/astar |
| 1 | /[locale]/problems |
| 1 | /[locale]/algorithms/dijkstra |
| 1 | /[locale]/algorithms/transformers |

### Per value + first non-Next frame
| count | value / frame |
|---|---|
| 2633 | new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 1 | crypto.getRandomValues() | at cc (apps\web\.next\server\chunks\6617.js:1:47143) |
| 1 | require('node:crypto').randomBytes(size) | at a.connect (apps\web\.next\server\chunks\4194.js:287:13881) |

### Per route + value + frame
| count | route / frame |
|---|---|
| 1325 | /[locale]/~offline || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 871 | /[locale]/[...rest] || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 107 | /[locale] || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 71 | /[locale]/units || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 34 | /[locale]/solver || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 33 | /[locale]/plot || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 22 | /[locale]/forum || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 14 | /[locale]/matrix || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 13 | /[locale]/fourier || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 13 | /[locale]/auth/signin || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 13 | /[locale]/game-theory || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 12 | /[locale]/practice || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 11 | /[locale]/pde || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 10 | /[locale]/algorithms || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 9 | /[locale]/chaos || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 9 | /[locale]/worksheet || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 9 | /[locale]/stats || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 8 | /[locale]/complex || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 6 | /[locale]/graphs-full || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 6 | /[locale]/learn || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 6 | /[locale]/ml-algorithms || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 6 | /[locale]/symbolic || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 6 | /[locale]/solver/ode || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 5 | /[locale]/pde/3d || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 4 | /[locale]/algorithms/zero-knowledge || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 3 | /[locale]/formulas || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 2 | /[locale]/templates || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 1 | /[locale]/gpu-lab || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 1 | /[locale]/forum/[id] || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 1 | /[locale]/gpu-lab || crypto.getRandomValues() | at cc (apps\web\.next\server\chunks\6617.js:1:47143) |
| 1 | /[locale]/algorithms/astar || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 1 | /[locale]/problems || require('node:crypto').randomBytes(size) | at a.connect (apps\web\.next\server\chunks\4194.js:287:13881) |
| 1 | /[locale]/algorithms/dijkstra || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |
| 1 | /[locale]/algorithms/transformers || new Date() | at apps\web\.next\server\chunks\4194.js:331:19050 |

### Sample non-Next frames per distinct first frame

- /[locale] new Date()
    at apps\web\.next\server\chunks\4194.js:331:19050
    at f (apps\web\.next\server\chunks\4194.js:320:433866)

- /[locale]/gpu-lab crypto.getRandomValues()
    at cc (apps\web\.next\server\chunks\6617.js:1:47143)
    at options (apps\web\.next\server\chunks\6617.js:404:51557)
    at authOptions (apps\web\.next\server\chunks\6617.js:404:51633)
    at apps\web\.next\server\chunks\6617.js:404:52329

- /[locale]/problems require('node:crypto').randomBytes(size)
    at a.connect (apps\web\.next\server\chunks\4194.js:287:13881)
    at j.connect (apps\web\.next\server\chunks\4194.js:292:14886)
    at bS._connect (apps\web\.next\server\chunks\4194.js:292:18981)
    at bS.connect (apps\web\.next\server\chunks\4194.js:292:19607)

### Full text of the three non-Date errors (server.log)
- randomBytes (log line 34174), route "/[locale]/problems": unstable value `require('node:crypto').randomBytes(size)`; docs link https://nextjs.org/docs/messages/blocking-prerender-random. Frames: next sync-io-messages.js:46 -> io-utils.js:33 -> node-crypto.js:39 (Object.randomBytes) -> node:internal/deps/undici establishWebSocketConnection (undici:16072) -> new WebSocket (undici:16890) -> a.connect chunks/4194.js:287:13881 -> j.connect 292:14886 -> bS._connect 292:18981 -> bS.connect 292:19607.
- getRandomValues (log line 31060), route "/[locale]/gpu-lab": unstable value `crypto.getRandomValues()`; link .../blocking-prerender-crypto. Frames: web-crypto.js:28 -> cc chunks/6617.js:1:47143 -> options 6617.js:404:51557 -> authOptions 404:51633 -> 404:52329 -> e7 404:59380.
- "[object ErrorEvent]" x2 (log lines 13908 and 33925): text "Error: [object ErrorEvent]", frames only in next app-page.runtime.prod.js (tR 17:1375 ... e6 15:62829), digest '3718881842'. The JSON line after each: {"message":"Next.js request error", error.message "[object ErrorEvent]", request.path "/en/forum/1" (line 13921) and "/en/problems" (line 33938), routePath "/[locale]/forum/[id]" and "/[locale]/problems", routeType render, renderSource react-server-components}. Both are preceded by "prisma:error undefined".
- A typical new Date() frame list (log line 20-29): sync-io-messages.js:46 -> io-utils.js:33 -> date.js:36 (new Date) -> chunks/4194.js:331:19050 -> app-page.runtime.prod.js:15:94040 -> f chunks/4194.js:320:433866 -> runNextTicks / listOnTimeout / process.processTimers (a timer callback, not a render stack).

## Step 3: curl census (spike2 server, pid file cc/spike2-server.pid = 2719919, pnpm launcher; debug-prerender build served)
| path | final status | redirects | CSP | x-nextjs-* |
|---|---|---|---|---|
| /en | 200 | 0 | content-security-policy: script-src 'self' 'nonce-NjhmNjcyNzMtMjRmYS00YTcxLTg1MWItMWNmY2Q5M2QyZWJh' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/units | 200 | 0 | content-security-policy: script-src 'self' 'nonce-NGMzMTQ2NmYtMzkzZS00NjZkLTgzNjAtZjdlMzI5NGIzOTQ3' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/~offline | 200 | 0 | content-security-policy: script-src 'self' 'nonce-ZWQzZWI4MDMtYjBiMi00YjVjLTgyYTktYmFjMjM5OGZjZjYy' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/no-such-page | 200 | 0 | content-security-policy: script-src 'self' 'nonce-MTdhZDUxZjMtYzYyYi00NWY2LWEzMDItZWRlYTE0MmYzODIw' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/learn | 200 | 0 | content-security-policy: script-src 'self' 'nonce-MDc1OGIyZTgtNTcyNS00YzExLWI1ZWQtNDA4NGZhZmY1Yjdl' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/learn/algebra | 200 | 0 | content-security-policy: script-src 'self' 'nonce-N2YyNjNlNGItZGE0Zi00NjZhLTk3NzctYzFkMzEwYWVhMmI0' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/forum | 200 | 0 | content-security-policy: script-src 'self' 'nonce-ZGNhYjA5ZGItOTVlMS00ZDU3LWEwZTAtN2M1ZDQ5N2QwNGQ4' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/problems | 200 | 0 | content-security-policy: script-src 'self' 'nonce-M2Y0NDY3MmMtMmU4OS00OGFhLTllNWEtMGY3ZjNiZGUyOGVl' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/gpu-lab | 200 | 0 | content-security-policy: script-src 'self' 'nonce-OTQ3OTMyZjEtYTc4OS00ZmQ4LWEzNDMtYTFiMWM2OWRhY2Qx' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/settings | 200 | 1 | content-security-policy: script-src 'self' 'nonce-Y2I0ZjEzYzEtOTkzZi00ODM0LThmZGUtOTQ5YmYwNDkzNDJi' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self'
content-security-policy: script-src 'self' 'nonce-YTNiZGU5NWEtMTdjZi00NDhjLWFlZjctNjI3MzE5YWE4MDY4' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/worksheet | 200 | 0 | content-security-policy: script-src 'self' 'nonce-OTk0MmU4YmEtMmNhNS00OWM4LThiNWEtZWIzODg0N2YxMzJh' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /en/algorithms | 200 | 0 | content-security-policy: script-src 'self' 'nonce-OGFkZDRjM2YtNDJlZS00NDJiLTg1M2MtYjIxZjQ0MmU5ZjI2' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /de | 200 | 0 | content-security-policy: script-src 'self' 'nonce-MDMxMzE4MjktZGUyMi00MmRjLTkzNDEtNzdmNTViOTU2OWJl' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self' https://exports.nextcalc.pro https://*.upstash.io; frame-ancestors 'none'; base-uri 'self' | x-nextjs-stale-time: 300;x-nextjs-prerender: 1;x-nextjs-postponed: 1; |
| /sitemap.xml | 200 | 0 | none | none |
| /robots.txt | 200 | 0 | none | x-nextjs-cache: HIT; |
| /manifest.webmanifest | 200 | 0 | none | x-nextjs-cache: HIT; |

Server stopped by its own PIDs (pnpm.exe 54092 -> cmd 6708 -> node 19284; bash pid 2719919). Afterwards curl http://localhost:3005/en: connection refused (000), no listener on 3005.

## Step 1: server.log census of spike2-server.log (debug-prerender build)
Parsed "Error: Route" blocks: 15

### Per value
| count | value |
|---|---|
| 14 | new Date() |
| 1 | crypto.getRandomValues() |

### Per route
| count | route |
|---|---|
| 4 | /[locale] |
| 1 | /[locale]/units |
| 1 | /[locale]/~offline |
| 1 | /[locale]/[...rest] |
| 1 | /[locale]/learn |
| 1 | /[locale]/learn/[topic] |
| 1 | /[locale]/forum |
| 1 | /[locale]/problems |
| 1 | /[locale]/gpu-lab |
| 1 | /[locale]/auth/signin |
| 1 | /[locale]/worksheet |
| 1 | /[locale]/algorithms |

### Per value + first non-Next frame
| count | value / frame |
|---|---|
| 13 | new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | new Date() | at Zr.o (apps\web\.next\server\chunks\4194.js:202078:17) |
| 1 | crypto.getRandomValues() | at randomString (apps\web\.next\server\chunks\6617.js:3037:26) |

### Per route + value + frame
| count | route / frame |
|---|---|
| 4 | /[locale] || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | /[locale]/units || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | /[locale]/~offline || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | /[locale]/[...rest] || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | /[locale]/learn || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | /[locale]/learn/[topic] || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | /[locale]/forum || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | /[locale]/problems || new Date() | at Zr.o (apps\web\.next\server\chunks\4194.js:202078:17) |
| 1 | /[locale]/gpu-lab || crypto.getRandomValues() | at randomString (apps\web\.next\server\chunks\6617.js:3037:26) |
| 1 | /[locale]/auth/signin || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | /[locale]/worksheet || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |
| 1 | /[locale]/algorithms || new Date() | at apps\web\.next\server\chunks\4194.js:123629:73 |

### Sample non-Next frames per distinct first frame

- /[locale] new Date()
    at apps\web\.next\server\chunks\4194.js:123629:73
    at a (apps\web\.next\server\chunks\4194.js:105996:186)

- /[locale]/problems new Date()
    at Zr.o (apps\web\.next\server\chunks\4194.js:202078:17)
    at Zr (apps\web\.next\server\chunks\4194.js:202093:13)
    at #d (apps\web\.next\server\chunks\4194.js:203988:16)
    at apps\web\.next\server\chunks\4194.js:203648:77

- /[locale]/gpu-lab crypto.getRandomValues()
    at randomString (apps\web\.next\server\chunks\6617.js:3037:26)
    at createCSRFToken (apps\web\.next\server\chunks\6617.js:3091:23)
    at init (apps\web\.next\server\chunks\6617.js:3443:77)
    at AuthInternal (apps\web\.next\server\chunks\6617.js:8888:40)

## Step 4: sources

Method. The first spike server ran the plain (minified) build, whose chunks were overwritten by later builds, so its chunk offsets (4194.js:331:19050, 6617.js:1:47143, 4194.js:287:13881) cannot be reopened. The --debug-prerender build (spike2; cc/h-map.mjs resolves frames through each chunk's .map with node:module SourceMap) unminifies app code and writes source maps. A --debug-prerender build also runs the server on the dev runtime (app-page.runtime.dev.js; banner "Prerendering is running in debug mode with NODE_ENV='development'"), and spike2 had one request per path, so it logs 15 "Route" errors against the first log's 2635 (the suite hit pages thousands of times; /~offline 1325 and [...rest] 871).

Distinct errors in spike2-server.log:
| count | routes | expression | first non-Next frame, mapped |
|---|---|---|---|
| 13 | /[locale] (x4), units, ~offline, [...rest], learn, learn/[topic], forum, auth/signin, worksheet, algorithms | new Date() | chunks/4194.js:123629:73 -> next-intl 4.15.3 getDefaultNow.js:1:53 (development copy apps/web/node_modules/next-intl/dist/esm/development/server/react-server/getDefaultNow.js:3-7: `function defaultNow() { return new Date(); }`, `const getDefaultNow = cache(defaultNow);`), caller 4194.js:105996:186 -> getNow.js:1:116 |
| 1 | /[locale]/problems | new Date() | 4194.js:202078:17 -> @prisma/client 8.1.0-dev.12 client-engine-runtime/src/tracing.ts:64:29 (`let s = new Date, a = performance.now()`), via tracing.ts:80, interpreter/query-interpreter.ts:200 and :592 |
| 1 | /[locale]/gpu-lab | crypto.getRandomValues() | 6617.js:3037:26 -> @auth/core 0.41.3 lib/utils/web.js:87 randomString; callers lib/actions/callback/oauth/csrf-token.js:30 createCSRFToken, lib/init.js:106, lib/index.js:13 AuthInternal, index.js:111 Auth |
| 1 (first log only) | /[locale]/problems | require('node:crypto').randomBytes(size) | undici's WebSocket constructor (node:internal/deps/undici) called from @neondatabase/serverless 1.2.1 index.mjs:407 `this.ws = new WebSocket(l)` (spike2 chunk 4194.js:53796) |
| 2 (first log), 1 (spike2) | /en/forum/1, /en/problems | "[object ErrorEvent]" | not a sync-IO error; see source 5 |

1. next-intl getNow() / getDefaultNow(): 13 of 15 in spike2. The first log's 2633 "new Date()" errors share one first-frame (4194.js:331:19050, same call shape: an anonymous function directly under the next date.js frame, invoked from a timer); that chunk is gone, so the identity with this source rests on that parity plus spike2's per-route result, not on reopening the chunk.
   - Where: apps/web/app/[locale]/layout.tsx:77 `const now = await getNow();` (the spike's edit, passed at :79 `<NextIntlClientProvider now={now}>`). At head the same Date came from `now: new Date()` in apps/web/i18n/request.ts.
   - Expression new Date(). For: one request-time reference stamp for useFormatter().relativeTime in six client components and the gpu-lab server formatter (E-spike.md Step 2).
   - Remedy that fits: `await io()` (import { io } from 'next/cache'; installed next/cache.d.ts:17) directly before getNow(). io.md:86: "An uncached read of time or randomness after these APIs can still trigger a prerender error, even inside `<Suspense>`." and "Call `await io()` before the synchronous read, or before calling a helper that performs it." `connection()` is equivalent outside a cache scope (io.md "How io() differs from connection()"; connection.md "prefer io()"). Not "use cache" (a cached Date freezes the clock for all visitors), not "use client" (the provider is a Server Component serialising the value), not performance.now() (a duration clock, not wall time). The alternative without a new call is not passing `now` at all, which costs a client console error per relativeTime call and a hydration mismatch risk (E-spike.md Step 2).
2. Prisma query timestamp: 1 of 15 (/problems); a debug-build artefact.
   - packages/database/src/client.ts:62-64: `log: process.env['NODE_ENV'] === 'development' ? ['query', 'error', 'warn'] : ['error']`. The 'query' level registers onQuery, and tracing.ts:64 then reads `new Date` per query. spike2 runs NODE_ENV=development; the plain production build logs only 'error' (onQuery undefined, so the `o = i` branch with no Date), so this source is absent from the plain build.
   - Reached from apps/web/app/[locale]/problems/page.tsx:150-152 -> apps/web/lib/cms/problem-manager.ts getProblems (:232; findMany :266) and getCatalogueStats (:300; count :306).
   - Remedy: none for production. If DB reads in these routes should leave the runtime prefetch, put `await io()` before the first query (io.md: a DB query that already suspends needs no extra call; the sync timestamp is the only sync read).
3. @auth/core CSRF token: 1 of 15 (/gpu-lab) and 1 in the first log.
   - Where: apps/web/lib/graphql/rsc-client.ts:36 `const session = await auth();` inside registerApolloClient, reached from apps/web/app/[locale]/gpu-lab/page.tsx:54 `await query({ query: GPU_LAB_WORKSHEETS_QUERY })`. next-auth 5.0.0-beta.32 auth() runs @auth/core 0.41.3 Auth(); init() makes a fresh CSRF token whenever no csrf cookie is present (csrf-token.js:30 "New CSRF token").
   - Expression crypto.getRandomValues(); for the CSRF token. Every other auth() caller (learn/[topic]/page.tsx, forum/new, worksheets pages, lib/actions/*) reaches the same code; the log shows it for gpu-lab first, so other routes may log it too.
   - Remedy: third-party code, so `await io()` (or `await connection()`) in front of `auth()` at rsc-client.ts:36. "use cache" does not fit (per-request session), nor "use client", nor performance.now().
4. Neon WebSocket handshake randomBytes: 1, first log, /problems.
   - Expression require('node:crypto').randomBytes(size), run by undici's `new WebSocket(...)` (Sec-WebSocket-Key) that @neondatabase/serverless 1.2.1 index.mjs:407 constructs for the first pooled connect; adapter @prisma/adapter-neon 8.1.0-dev.12 is created at packages/database/src/client.ts:59. It fires once per process because the Prisma client is a singleton (client.ts:68).
   - Remedy: `await io()`/`connection()` before the first DB read, as in 2.
5. "[object ErrorEvent]": no Cache Components remedy applies. @neondatabase/serverless index.mjs:401 `c.addEventListener("error", f => { this.emit("error", f), this.emit("close") })` forwards the WebSocket error event of the failed connect to the e2e-overridden DATABASE_URL (127.0.0.1:1) as the pool error. Baselines at head already contain it: e2e/t31-all/server.log has 4 and e2e/t32/server.log has 4 (0 "unstable value" in both), so it predates the spike.

## Step 5: answers

(a) What is prerendered while a production server answers a request.
- cacheComponents silently turns on experimental.cachedNavigations (apps/web/node_modules/next/dist/server/config.js:1586-1596: "Enable cachedNavigations by default when cacheComponents is enabled"), and the spike sets partialPrefetching: true. app-render.js:2129-2133: `} else if (shouldUseCachedNavigations(renderOpts, requestStore)) { // Production Cache Components + Cached Navigations: use staged rendering so the RSC payload includes the shell byte length (`a`) and, with Partial Prefetching, an embedded runtime prefetch that the client caches during hydration.` (shouldUseCachedNavigations, app-render.js:3050-3051: `renderOpts.cacheComponents && renderOpts.experimental.cachedNavigations === true && !requestStore.draftMode.isEnabled`).
- app-render.js:2161-2164: "If the route should runtime-cache its navigation, spawn a runtime prerender after the resume render fills caches. The result is embedded in the initial RSC payload so the client can cache runtime-prefetchable content during hydration. This is enabled for Partial Prefetching routes." It waits for cacheReady() (:2156) and calls spawnRuntimePrefetchWithFilledCaches (:594, call at :2177), which runs finalRuntimeServerPrerender (:972) with a store of type 'prerender-runtime' (:992).
- So what is "prerendered" is a per-request runtime prefetch: a prerender of the part of the route computable from request values (cookies()/headers() resolve in it) once caches are filled, embedded in the response. It is not a build-time fallback shell and not a separate prefetch request.
- Why it errors: io-utils.js:24-36 handles store types 'prerender' and 'prerender-runtime' by calling abortOnSynchronousPlatformIOAccess with createSyncIOError (sync-io-messages.js:46, the "while prerendering" text). The root layout awaits cookies(), which resolves in the runtime prerender, so everything after it (getNow(), auth(), the Prisma/neon connect) is evaluated inside it. io.md:86 describes this: "With Partial Prefetching, these APIs can resolve during runtime prerendering. An uncached read of time or randomness after these APIs can still trigger a prerender error, even inside `<Suspense>`." staged-rendering.js:78: "After `partialPrefetching`: Sync IO errors in all stages other than dynamic." The frames end in listOnTimeout/processTimers, a timer, consistent with the spawn after cacheReady().
- `instant = false` does not switch this off: instant.md:87 "`instant = false` controls instant-navigation validation. The route still uses prerendering and streaming."
- The inference from the stack to this exact site (a 'prerender-runtime' store rather than the main render's own ShellRuntime stage, io-utils.js:63-71) rests on the only console.error site that this path reaches, app-render.js:1046-1050; I did not instrument it to prove which store fired.

(b) Fail the response or only log?
- Only logs. app-render.js:1046-1050: `const onUnexpectedAbort = () => { resultIsPartial = true; const syncInterruptReason = serverDynamicTracking.syncDynamicErrorWithStack; if (syncInterruptReason) { console.error(syncInterruptReason); } ...`. The caller discards a failed runtime prerender: app-render.js:613-621 "Runtime prerender failed. Close the stream gracefully — the navigation still works, we just won't get cached runtime data." The main render's own sync-IO interrupt only advances the staged render to the Dynamic stage (staged-rendering.js:164-166 "advance to the Dynamic stage and capture the interruption reason") and nothing on this production path logs it (the only non-dev consumers of syncInterruptReason are :1048 and :5114, the latter a validation path).
- Step 3 statuses (final, redirects followed): 200 for /en, /en/units, /en/~offline, /en/no-such-page, /en/learn, /en/learn/algebra, /en/forum, /en/problems, /en/gpu-lab, /en/worksheet, /en/algorithms, /de, /sitemap.xml, /robots.txt, /manifest.webmanifest; /en/settings 200 after one redirect. (/en/no-such-page returning 200 is a separate matter: under [...rest] the not-found UI is served with 200, not an effect of these errors; the head's status for it is unmeasured here.) The cost is functional only: the client does not receive the cached runtime prefetch for those routes and the server log gets an Error per request.

(c) Documented way to fail the build instead.
- None for this class. instant.md:61 "`'warning'`: Validates in development only. ... the build is unaffected." and :63 "In the future a validation level that supports validation during build will be supported."; :147-148 the two levels are "(dev only)". ensureStatic.md:82: "With `'shell'` and `'prefetch'`, request-specific work inside `<Suspense>` can move to a later navigation stage. These values do not add build validation." Only `ensureStatic = 'navigation'` is validated "during both `next dev` and `next build`" (ensureStatic.md:84), and it rejects cookies(), headers() and connection() anywhere in the server-rendered route, which the root layout uses, so it cannot be adopted here. Build-time sync-IO errors exist for prerendered bodies (migrating-to-cache-components.md:84,101: "does not clear synchronous IO build errors"), but this app's routes are dynamic (ƒ in the route table, root layout awaits cookies()), so the build never reaches these reads.
- Practical gate: run the production server and fail on any "unstable value" line in its log (what this spike did by hand), or use `next dev`, whose overlay surfaces the same insights.

## Step 6: restore
- Step 2 build (debug-prerender): exit 0, but turbo replayed the cache of spike-build-1 (hash 4bfc67e4a69543dd, "cache hit, suppressing logs"; same debug-prerender args, same tree), so it restored .next rather than recompiling; the restored chunks are unminified with .map files (checked).
- tar -xf spike-backup.tar: git status --short and git diff --stat both empty.
- Plain build of head: exit 0, also a turbo cache hit (1ad977b8eda7c298, FULL TURBO 1.238s), log cc/spike2-restore-build.log.
- Port 3005: no listener (netstat LISTENING count 0, curl 000).
