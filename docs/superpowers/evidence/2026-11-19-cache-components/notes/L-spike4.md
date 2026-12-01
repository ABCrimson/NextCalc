# L spike 4 (head 17391b3)

## Step 0
- git status --short: empty (clean) at start; HEAD 17391b3. Port 3005: no netstat line before start.

## Step 1 (head build, server, statuses)
- Build: cc/spike3b-build.sh (export lines + plain build line of bin/e2e-run.sh), log cc/spike4-head-build.log: exit 0, 'Tasks: 2 successful, 2 total', 'Cached: 2 cached, 2 total', FULL TURBO (cache hit; the replayed log carries no route table). .next/BUILD_ID 2026-11-19 14:24:50 (K restore build), .next/types/root-params.d.ts 'No root params detected.' (head tree).
- Server: cc/spike4-start.sh (env of e2e-run.sh, next start --port 3005), log cc/spike4-head-server.log, pnpm win PID 2268 (children cmd.exe + node.exe next start). Stopped by PID tree (cc/spike4-tree.ps1 -Stop): no netstat line on :3005 afterwards, curl 000.
- Table (curl; title = first <title> element in the final body):

| path | first status (no -L) | location | final status (-L) | redirects | title (first 200 chars) |
|---|---|---|---|---|---|
| /en/no-such-page | 200 |  | 200 | 0 | NextCalc Pro - Modern Scientific Calculator |
| /en/forum/no-such/deeper | 200 |  | 200 | 0 | NextCalc Pro - Modern Scientific Calculator |
| /en/forum/user/nonexistent | 200 |  | 200 | 0 | User Profile |
| /en/problems/nonexistent | 200 |  | 200 | 0 | (none; body: HTML document, Unicode text, U, 232481 bytes) |
| /en/share/nonexistent-code | 200 |  | 200 | 0 | Shared Calculation Not Found / NextCalc Pro |
| /en/learn/nonexistent-topic | 200 |  | 200 | 0 | Topic Not Found / NextCalc Pro |
| /xx/matrix | 307 | http://localhost:3005/en/xx/matrix | 200 | 1 | NextCalc Pro - Modern Scientific Calculator |
| /wasm/nope | 404 |  | 404 | 0 | NextCalc Pro - Modern Scientific Calculator |
| /favicons/nope.png | 404 |  | 404 | 0 | NextCalc Pro - Modern Scientific Calculator |
| /sitemap.xml | 200 |  | 200 | 0 | (none; body: XML Sitemap document, ASCII te, 378073 bytes) |
| /en | 200 |  | 200 | 0 | NextCalc Pro - Modern Scientific Calculator |
- Correction to the stop line: after the stop netstat shows only TIME_WAIT client sockets on :3005, no LISTENING line; curl 000.

## Step 2 (spike tree, deterministic sitemap, plain build)
- git apply cc/spike3b.patch: applied (check passed). apps/web/app/layout.test.ts moved (mv) to cc/spike4-aside/layout.test.ts.
- lib/stack-env.ts: appended export const buildEnv = { BUILD_DATE: new Date().toISOString() } as const (separate from stackEnv, with a doc comment). next.config.ts: import { buildEnv, stackEnv }; env: { ...stackEnv, ...buildEnv }. app/sitemap.ts:133 const now = new Date(process.env['BUILD_DATE'] ?? 0); sitemap() stays synchronous.
- Build (cc/spike3b-build.sh, log cc/spike4-build.log): exit 0; 'Tasks: 2 successful, 2 total', 'Cached: 0 cached, 2 total'; 'Compiled successfully in 62s'; 'Generating static pages using 23 workers (553/553) in 8.8s'.
- Route table (cc/i-count.mjs): 59 patterns; ƒ 49, ◐ 5, ○ 4, ● 1 = the expected counts. Non-ƒ rows:
  - ○ /_not-found
  - ◐ /[locale]/[...rest]
  - ◐ /[locale]/forum/[id]
  - ◐ /[locale]/forum/user/[id]
  - ● /[locale]/opengraph-image/[__metadata_id__]
  - ◐ /[locale]/problems/[id]
  - ◐ /[locale]/share/[code]
  - ○ /manifest.webmanifest
  - ○ /robots.txt
  - ○ /sitemap.xml
- The sitemap marker: ○ /sitemap.xml (static again; in spike3b build 3 it was ƒ: 50 ƒ / 3 ○).

## Step 3 (spike server, same statuses)
- Server on the step-2 build: cc/spike4-start.sh, log cc/spike4-server.log, pnpm win PID 53216 (cc/spike4-server.pid). EADDRINUSE lines: 0. Left running for step 4.
- Spike table:

| path | first status (no -L) | location | final status (-L) | redirects | title (first 200 chars) |
|---|---|---|---|---|---|
| /en/no-such-page | 200 |  | 200 | 0 | NextCalc Pro - Modern Scientific Calculator |
| /en/forum/no-such/deeper | 200 |  | 200 | 0 | NextCalc Pro - Modern Scientific Calculator |
| /en/forum/user/nonexistent | 200 |  | 200 | 0 | User Profile |
| /en/problems/nonexistent | 200 |  | 200 | 0 | (none; body: HTML document, Unicode text, U, 241516 bytes) |
| /en/share/nonexistent-code | 200 |  | 200 | 0 | Shared Calculation Not Found / NextCalc Pro |
| /en/learn/nonexistent-topic | 200 |  | 200 | 0 | Topic Not Found / NextCalc Pro |
| /xx/matrix | 307 | http://localhost:3005/en/xx/matrix | 200 | 1 | NextCalc Pro - Modern Scientific Calculator |
| /wasm/nope | 404 |  | 404 | 0 | (none; body: HTML document, ASCII text, wit, 22930 bytes) |
| /favicons/nope.png | 404 |  | 404 | 0 | (none; body: HTML document, ASCII text, wit, 22978 bytes) |
| /sitemap.xml | 200 |  | 200 | 0 | (none; body: XML Sitemap document, ASCII te, 378073 bytes) |
| /en | 200 |  | 200 | 0 | NextCalc Pro - Modern Scientific Calculator |

- Side by side (head | spike), first status / final status / title:

| path | head | spike | same? |
|---|---|---|---|
| /en/no-such-page |  200 / 200 NextCalc Pro - Modern Scientific Calculator  |  200 / 200 NextCalc Pro - Modern Scientific Calculator  | same |
| /en/forum/no-such/deeper |  200 / 200 NextCalc Pro - Modern Scientific Calculator  |  200 / 200 NextCalc Pro - Modern Scientific Calculator  | same |
| /en/forum/user/nonexistent |  200 / 200 User Profile  |  200 / 200 User Profile  | same |
| /en/problems/nonexistent |  200 / 200 (none; body: HTML document, Unicode text, U, 232481 bytes)  |  200 / 200 (none; body: HTML document, Unicode text, U, 241516 bytes)  | DIFFERENT |
| /en/share/nonexistent-code |  200 / 200 Shared Calculation Not Found / NextCalc Pro  |  200 / 200 Shared Calculation Not Found / NextCalc Pro  | same |
| /en/learn/nonexistent-topic |  200 / 200 Topic Not Found / NextCalc Pro  |  200 / 200 Topic Not Found / NextCalc Pro  | same |
| /xx/matrix |  307 / 200 NextCalc Pro - Modern Scientific Calculator  |  307 / 200 NextCalc Pro - Modern Scientific Calculator  | same |
| /wasm/nope |  404 / 404 NextCalc Pro - Modern Scientific Calculator  |  404 / 404 (none; body: HTML document, ASCII text, wit, 22930 bytes)  | DIFFERENT |
| /favicons/nope.png |  404 / 404 NextCalc Pro - Modern Scientific Calculator  |  404 / 404 (none; body: HTML document, ASCII text, wit, 22978 bytes)  | DIFFERENT |
| /sitemap.xml |  200 / 200 (none; body: XML Sitemap document, ASCII te, 378073 bytes)  |  200 / 200 (none; body: XML Sitemap document, ASCII te, 378073 bytes)  | same |
| /en |  200 / 200 NextCalc Pro - Modern Scientific Calculator  |  200 / 200 NextCalc Pro - Modern Scientific Calculator  | same |

- Differences named:
  1. /wasm/nope: status unchanged (404/404) but the body changed. Head: the app's own 404 inside app/layout.tsx (title 'NextCalc Pro - Modern Scientific Calculator'). Spike: 22930 bytes, '<html id="__next_error__">' with no lang, no <title> in the HTML, the global-error chunk loaded, the 404 only in the RSC payload (NEXT_HTTP_ERROR_FALLBACK;404 x6, '404: This page could not be found.' x2), header x-nextjs-postponed: 1, Content-Type: application/wasm (the next.config header rule for /wasm/* applies to the error page too).
  2. /favicons/nope.png: same as 1 (404/404; spike 22978 bytes, <html id="__next_error__">, no <title>, x-nextjs-postponed: 1, Content-Type text/html). Head: app 404 with the app title.
  3. Every other row is identical in status and title: /en/no-such-page, /en/forum/no-such/deeper (200 + app title, streamed not-found, as on head), /en/forum/user/nonexistent (200 'User Profile'), /en/problems/nonexistent (200, no <title> in both; both logs show the same 4 'Next.js request error' lines for this path, database unreachable by design, and 2 for /en/forum/user/nonexistent), /en/share/nonexistent-code, /en/learn/nonexistent-topic, /xx/matrix (307 -> /en/xx/matrix -> 200, app title), /sitemap.xml (200, 378073 bytes in both), /en (200). Spike /en/no-such-page html: lang="en" with the 4 font variable classes and a robots noindex meta (as the streamed not-found emits).
  4. Sitemap now static: .next/server/app/sitemap.xml.body, every <lastmod> = 2026-11-19T20:44:35.578Z (16 entries carry lastmod, all one value = BUILD_DATE of the build).
  5. /en/problems/nonexistent is marked DIFFERENT by the paste only for its body size (head 232481 bytes, spike 241516 bytes); status and the missing <title> are the same. Head response headers were not captured for /wasm and /favicons (only status and title), so the Content-Type comparison is spike-only.
- Step 4 prelude: bin/e2e-run.sh always runs 'e2e-serve.sh stop' and starts its own next start (E2E_SKIP_BUILD=1 skips only the build), so my step-3 server (win PID 53216) was stopped by PID tree first; no LISTENING on :3005 after.

## Step 4 (soft locale switch)
- Spec apps/web/e2e/zz-spike4-locale.spec.ts (untracked). Run: E2E_SKIP_BUILD=1 bash bin/e2e-run.sh cc-spike4 e2e/zz-spike4-locale.spec.ts (its own server on the step-2 .next, stopped by the script). Output e2e/cc-spike4/: 'home page rendered error boundaries (expect 0): 0', 'chromium exit 0', 'chromium expected 1 unexpected 0 flaky 0 skipped 0 duration 6s'. Values from chromium.log lines 'SPIKE4 <label> <json>'. Opening the menu: button 'Language: English' (navigation.tsx:126), menuitem 'Deutsch'; navigation /en/matrix -> /en/solver through the Tools dropdown (nav-locators toolsMenuItem). A window property __spike4Marker detects a full load (it survives only a soft navigation).
- Raw lines:
```
SPIKE4 before-de {"url":"/en/matrix","lang":"en","htmlCount":1,"mainContentCount":1,"mainCount":1,"hiddenMainSubtrees":0,"mainContentDisplays":["block"],"dataTheme":"light","headScriptCount":13,"headInlineScripts":["js:(function(){try{var m=/(?:^|;\\s*)theme=(light|dark","js:(function(){var c={\"light\":\"#fbfaf7\",\"dark\":\"#0c10"],"windowMarker":"kept","violations":[]}
SPIKE4 after-de {"url":"/de/matrix","lang":"de","htmlCount":1,"mainContentCount":2,"mainCount":2,"hiddenMainSubtrees":1,"mainContentDisplays":["block","none (hidden subtree)"],"dataTheme":null,"headScriptCount":15,"headInlineScripts":["js:(function(){try{var m=/(?:^|;\\s*)theme=(light|dark","js:(function(){var c={\"light\":\"#fbfaf7\",\"dark\":\"#0c10","js:(function(){try{var m=/(?:^|;\\s*)theme=(light|dark","js:(function(){var c={\"light\":\"#fbfaf7\",\"dark\":\"#0c10"],"windowMarker":"kept","violations":[]}
SPIKE4 errors-after-de {"pageErrors":[],"consoleErrors":["Refused to execute script from 'http://localhost:3005/en/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/en/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled."]}
SPIKE4 after-en {"url":"/en/matrix","lang":"en","htmlCount":1,"mainContentCount":2,"mainCount":2,"hiddenMainSubtrees":1,"mainContentDisplays":["block","none (hidden subtree)"],"dataTheme":null,"headScriptCount":15,"headInlineScripts":["js:(function(){try{var m=/(?:^|;\\s*)theme=(light|dark","js:(function(){var c={\"light\":\"#fbfaf7\",\"dark\":\"#0c10","js:(function(){try{var m=/(?:^|;\\s*)theme=(light|dark","js:(function(){var c={\"light\":\"#fbfaf7\",\"dark\":\"#0c10"],"windowMarker":"kept","violations":[]}
SPIKE4 after-solver {"url":"/en/solver","lang":"en","htmlCount":1,"mainContentCount":2,"mainCount":2,"hiddenMainSubtrees":1,"mainContentDisplays":["block","none (hidden subtree)"],"dataTheme":null,"headScriptCount":15,"headInlineScripts":["js:(function(){try{var m=/(?:^|;\\s*)theme=(light|dark","js:(function(){var c={\"light\":\"#fbfaf7\",\"dark\":\"#0c10","js:(function(){try{var m=/(?:^|;\\s*)theme=(light|dark","js:(function(){var c={\"light\":\"#fbfaf7\",\"dark\":\"#0c10"],"windowMarker":"kept-2","violations":[]}
SPIKE4 errors-final {"pageErrors":[],"consoleErrors":["Refused to execute script from 'http://localhost:3005/en/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/en/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled."]}
```
- Numbers:
  | moment | url | html lang | html elements | #main-content | main elements | hidden main subtrees | main#main-content displays | data-theme | head scripts | inline theme scripts in head | window marker | CSP violations |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|
  | before (load /en/matrix) | /en/matrix | en | 1 | 1 | 1 | 0 | block | light | 13 | 2 (themeInit, themeColorSync) | kept | 0 |
  | after Deutsch | /de/matrix | de | 1 | 2 | 2 | 1 | block, none (hidden subtree) | null (attribute gone) | 15 | 4 (each of the 2 twice) | kept (soft) | 0 |
  | after English | /en/matrix | en | 1 | 2 | 2 | 1 | block, none (hidden subtree) | null | 15 | 4 | kept (soft) | 0 |
  | after nav to /en/solver | /en/solver | en | 1 | 2 | 2 | 1 | block, none (hidden subtree) | null | 15 | 4 | kept-2 (soft) | 0 |
- pageerror: 0. console errors: 2, the same at every read (collected from the first load on, so they may come from the initial load): 'Refused to execute script from http://localhost:3005/en/_vercel/insights/script.js because its MIME type (text/html) is not executable ...' and the same for /en/_vercel/speed-insights/script.js (Vercel Analytics/SpeedInsights outside Vercel). securitypolicyviolation events: 0.
- Reading: the locale switch stayed a soft navigation (window marker kept; layout.md:145 promises a full load only across multiple root layouts, and here one root layout [locale] is reused with a new param). html lang follows the locale (en -> de -> en), one html element. data-theme: before = 'light', written by the theme-init script (lib/theme-constants.ts:98 sets data-theme from the cookie or matchMedia; the server sends none without a theme cookie). After the switch the attribute is gone (null) and stays gone: React re-rendered <html> without data-theme, and the re-inserted inline scripts did not run again (the head now holds two copies of each, 13 -> 15 scripts, and data-theme was not restored). The previous route stays mounted hidden: 2 #main-content after the switch (one display:none), still 2 after the ordinary /en/matrix -> /en/solver navigation (one visible block, one hidden), the same kept-hidden route seen in density.spec.ts:63. Which route the hidden copy holds was not recorded.

## Step 5 (ensureStatic = false)
- Installed doc next/dist/docs/01-app/03-api-reference/03-file-conventions/02-route-segment-config/ensureStatic.md (read whole, 169 lines). On false:
  - :41 'The export accepts 'auto', 'shell', 'prefetch', 'navigation', or false. The default is 'auto', which is equivalent to omitting the export.'
  - :52 '`false` does not select a static level. It preserves normal rendering behavior and prevents another segment from applying 'shell', 'prefetch', or 'navigation' to the route.'
  - :115 'With Partial Prefetching, `false` keeps the route's normal rendering behavior and fails the build if another segment sets 'shell', 'prefetch', or 'navigation'. Use it to signal that a segment is not meant to be statically optimized.'
  - :145-148 mixing false with a level in parent/child fails: 'A child segment cannot override a parent segment with an incompatible `ensureStatic`.'; :20 works only with cacheComponents.
- Code: next/dist/server/app-render/segment-config/ensure-static.js:36-42 getEnsureStaticLevel maps 'auto' and false both to level 0; :74-82 without Partial Prefetching false warns '... has no effect unless the route is using Partial Prefetching'; :91-93 'false and "auto" are equivalent once resolved'; :185-199 compareEnsureStatic: false is incompatible only with a non-auto, non-false value. This app sets partialPrefetching: true (next.config.ts:55), so no warning is expected.
- Edit: app/[locale]/layout.tsx:35 'export const ensureStatic = false;' right after ':34 export const instant = false;'. No server was running (e2e-run.sh had stopped its own).
- Build (log cc/spike4-build-ensure.log): exit 0; 'Tasks: 2 successful, 2 total', 'Cached: 0 cached, 2 total'; 'Compiled successfully in 15.0s'; '(553/553) in 7.9s'. New errors or warnings: none (grep -i 'ensureStatic|error|warn|⚠' minus the Upstash lines: only the pre-existing Serwist/turbopack WARNING at line 9). Route table: 59 patterns, ƒ 49, ◐ 5, ○ 4, ● 1, the non-ƒ list identical to step 2 (diff empty).
- Answer: NO. ensureStatic = false would not fail the build if a route under this layout started producing a static shell. By the doc (:52, :115) false only blocks other segments from requiring a static level; by the code it resolves to the same level 0 as 'auto' and adds no validation. The build proves it: with false on the root layout the 5 ◐ (partially prerendered) routes under [locale] still build with exit 0 and no message. The guard against a static shell served without the nonce is not ensureStatic; candidates to test next: a build-time check of the route table (no ◐/○/● under /[locale] except an allowlist), or reading the nonce request-time in every page (instant = false only disables validation).

## Step 6
- git diff > cc/spike4.patch (971 lines; includes the deletion of app/layout.test.ts, which sits in cc/spike4-aside/layout.test.ts; the untracked spec is not in the patch). git status --short > cc/spike4-status.txt (18 tracked entries + '?? apps/web/e2e/zz-spike4-locale.spec.ts'). Tree LEFT as is for the restoring agent; cc/spike-backup.tar untouched (5867520 bytes, 13:42).
- Port 3005: no LISTENING line in netstat; curl http://localhost:3005/en -> 000 (exit 7, connection refused).
