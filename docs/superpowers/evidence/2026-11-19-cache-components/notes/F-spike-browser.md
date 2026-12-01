# F: browser suite on the cacheComponents spike tree

Run: bash bin/e2e-run.sh cc-spike (one run; output e2e/cc-spike/). Precondition met: E-spike.md build 2 plain build exit 0; git status showed the 4 modified files.

## Stats
- chromium.json: expected 416, unexpected 2, flaky 0, skipped 2 (155s). Head deps-1119j: 418 expected, 0 unexpected, 2 skipped.
- mobile.json: expected 6, unexpected 0, flaky 0, skipped 0. error-boundaries.txt: 0.
- Walker script: cc/F-walk.mjs.

## Unexpected tests (1 attempt each, no retries recorded)
1. density.spec.ts:63 "compact never carries over a client-side navigation from /matrix to /solver". First error line: expect(locator).toHaveCount(expected) failed; Locator locator('[data-density]'), Expected 0, Received 1 (14 polls, 5000ms). Spec line 83.
   Cause: Next keeps the previous route mounted in a hidden Activity (inference, not directly observed). Evidence: the failure screenshot and page snapshot show /solver rendered (heading "Equation Solver"), and the same test passes on head (0 failures in deps-1119j); the only [data-density] element is the compact root of /matrix (the test sets it at line 66: COMPACT_ROOT = '#main-content [data-density="compact"]'), the solver page has none; the accessibility snapshot excludes hidden nodes. The earlier assertion at line 82 (data-nav-marker kept) passed, so the navigation was client-side. Not measured: the element's display value (no DOM dump taken).
2. line-performance.spec.ts:178 "PF benchmarks: the same numbers with STIX Two Math not yet loaded (never gating)". Error: Test timeout of 120000ms exceeded (125034 ms). No assertion line. Cause: timing/unknown; the test holds a font request unanswered in a second context and opens home there; I did not find which await hung (no trace). Not shown to be related to cacheComponents; a re-run on both trees would be needed. Marked "never gating" by its title.

By cause: hidden-Activity retained route 1 (inferred), timeout of unknown cause 1. Strict-mode "resolved to 2 elements", offline/service-worker, CSP nonce: none seen. State surviving a navigation: none (the marker check passed).

## Log lines (e2e/cc-spike/server.log, build.log)
Server log, distinct error shapes (counts of lines):
- 2633 "Error: Route "/[locale]...": Next.js encountered the unstable value `new Date()` while prerendering." each followed by "Learn more: https://nextjs.org/docs/messages/blocking-prerender-current-time" (2633) and 2635 stack frames through createSyncIOError (sync-io-messages.js). By route: /[locale]/~offline 1325, /[locale]/[...rest] 871, /[locale] 107, /units 71, /solver 34, /plot 33, /forum 22, then /matrix 14, /game-theory 13, /fourier 13, /auth/signin 13, /practice 12, /pde 11, /algorithms 10, /worksheet 9, /stats 9 and others (33 distinct route strings in all). These are runtime (next start) errors: the head server.log has 0 "unstable value" lines.
- 1 "unstable value `require('node:crypto').randomBytes(size)`" and 1 "unstable value `crypto.getRandomValues()`" (route errors, different sources).
- 64 "prisma:error undefined" (expected: database unreachable; present in head too? not compared).
- 2 "Error: [object ErrorEvent]" with digest 3718881842 (not investigated).
- ForumPosts METRICS lines with errors:1 (database unreachable, expected).
Build log: 1 warning (serwist/turbopack notice, from typecheck task); no errors.
Open point: the 2633 `new Date()` errors show the spike's removal of `now` in i18n/request.ts did not clear all clock reads at request time (source not located: the stack frames are Next-internal; I did not map them to app code).

## Restore (duty 2)
- tar -xf cc/spike-backup.tar: git status --short and git diff --stat both printed nothing; no untracked files appeared (spike-new-files not needed).
- Head rebuild with the build line of e2e-run.sh (env overrides as in the script) -> cc/spike-restore-build.log: exit 0; turbo "@nextcalc/web:typecheck: cache hit, replaying logs", "@nextcalc/web:build: cache hit, suppressing logs", Tasks 2 successful, Cached 2 cached, 2 total. So turbo restored the cached outputs of the head build rather than compiling again.
- netstat -ano | grep ":3005 " | grep LISTENING: no output after the suite and after the rebuild.
- Final git status --short: empty; git diff --stat: empty.
