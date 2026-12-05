# Cache Components measurements: closing (Task 30)

- Tree: b042c0ce (`git rev-parse --short HEAD`); `git status --short` printed nothing.
- Measured: 2026-12-05 13:43Z.
- Labels: cc-t30 (gate), cc-t30-build, cc-t30-e2e, cc-t30-3eng, cc-t30-pf, cc-t30-http; Task 31 adds cc-t31-build, cc-t31-ttfb, cc-t31-default, cc-t31-default-e2e and cc-t31-dev.
- Next: next 16.6.0-canary.4 (`apps/web/package.json`).
- Task 31's lines (Time to first byte, the last three Server log lines, Development server, and the Host load and K9 lines below): measured at 57ab849d; `git diff --stat b042c0ce..57ab849d` lists this file and the comment-only fix 57ab849d (the two learn loader docblocks and one ROADMAP clause, ruling 593), so the tree differs from the one Task 30 measured in comment lines only (no non-comment line of apps/web changed).
- Host load (total CPU %, three samples 2 s apart): just before the first-byte run 2 2 0; just before the development run 6 2 2.
- K9 (ruling 576 (c)): read on next 16.6.0-canary.4 with the option's key as ruling 578 read it (`config-shared.d.ts:450`, default false, auto-on at `config.js:1635-1637`); the K2 lines and the default-form run below are this tree's; `io()` probe (ruling 592; labels cc-t31-probe-off and cc-t31-probe-default; raw outputs in the run directory under `cc/exec/cc-t31/probe/`): "Next.js encountered" lines per request on a fresh server, document / link prefetch / client navigation: io probe 0 / 0 / 0 with the option off and 1 / 0 / 0 in the default form; date probe 0 / 0 / 0 and 1 / 0 / 1; every cell equal to `m1.md`'s.
- Counts: the test and browser counts are higher than `m3.md`'s (web 437 files and 3679 tests against 385 and 3462, chromium 556 against 546, coverage 640 files and 11174 tests against 588 and 10957) because of the work that came after Task 27 (the orchestrator's rulings 565 to 585, 2026-12-04 and 2026-12-05): Task 28 (+2 web tests, +2 coverage tests; ruling 566), the fix waves, the gap, census and review work, and the pins waves.

## Gate

```
biome exit 0
turbo exit 0
coverage exit 0
boundaries exit 0
biome: Checked 1503 files
turbo: Tasks:    21 successful, 21 total
@nextcalc/cas-service: Test Files  3 passed (3) | Tests  166 passed (166)
@nextcalc/export-service: Test Files  7 passed (7) | Tests  195 passed (195)
@nextcalc/graphql: Test Files  25 passed (25) | Tests  725 passed | 1 expected fail (726)
@nextcalc/math-engine: Test Files  129 passed (129) | Tests  5575 passed | 1 expected fail (5576)
@nextcalc/plot-engine: Test Files  32 passed (32) | Tests  692 passed (692)
@nextcalc/rate-limiter: Test Files  4 passed (4) | Tests  130 passed (130)
@nextcalc/web: Test Files  437 passed (437) | Tests  3679 passed (3679)
@nextcalc/worker-kit: Test Files  2 passed (2) | Tests  6 passed (6)
coverage: Test Files  640 passed (640) | Tests  11174 passed | 2 expected fail (11176)
coverage: All files 83.92 | 76.5 | 82.79 | 85.41
boundaries: Checked 1365 files in 11 packages, no issues found
```

## Production build

```
web build exit 0
banner "Cache Components enabled": 1
  - Cache Components enabled
banner "Partial Prefetching enabled": 1
  - Partial Prefetching enabled
warning "is deprecated": 0
warning "is no longer needed": 0
warning "without a corresponding `partialPrefetching`": 0
route table: 59 patterns: ƒ 49, ◐ 5, ○ 4, ● 1
○ /_not-found
◐ /[locale]/[...rest]
◐ /[locale]/forum/[id]
◐ /[locale]/forum/user/[id]
● /[locale]/opengraph-image/[__metadata_id__]
◐ /[locale]/problems/[id]
◐ /[locale]/share/[code]
○ /manifest.webmanifest
○ /robots.txt
○ /sitemap.xml
build-check cc-t30-build: done (log .claude/run/2026-11-16/logs/builds/cc-t30-build/build.log)
```

## Browser suite

```
home page rendered error boundaries (expect 0): 0
chromium exit 0
mobile exit 0
chromium expected 556 unexpected 0 flaky 0 skipped 2 duration 124s
mobile expected 6 unexpected 0 flaky 0 skipped 0 duration 1s
```

Spec section 10 item 3, the whole-run clause, is measured by `cc-t30-e2e`: every spec file takes `test` from `apps/web/e2e/test.ts`, whose auto fixture fails a case on any `securitypolicyviolation` event, so chromium expected 556 with unexpected 0 means no `securitypolicyviolation` in any of the 525 cases that passed. The other 31 are declared failing with `test.fail`, where the fixture cannot change the outcome, so `chromium.json` was read for them: the one case of `csp-guard.spec.ts` fires a violation on purpose and its one error is the fixture's `securitypolicyviolation events in this test`, which proves that the fixture bites (ruling 580 (b)); each of the 30 parity cases of `math-parity.spec.ts` carries one error, its own `expect(failures).toEqual([])` (`apps/web/e2e/math-parity.spec.ts:361`), and none the fixture's, which Playwright adds to the same list because the fixture's teardown runs after a failed body.

## Line in three engines

```
chromium exit 0
chromium expected 44 unexpected 0 flaky 0 skipped 4 duration 24s
```

## Keystroke gate

```
chromium exit 0
chromium expected 2 unexpected 0 flaky 0 skipped 0 duration 25s
keystroke warm p75 98.6 ms (gate 150 ms)
keystroke cold p75 97.6 ms (gate 150 ms)
```

## Server log

```
server-log check cc-t30-e2e: next-encountered 0 unstable-value 0 (333 lines read)
server-log check cc-t30-3eng: next-encountered 0 unstable-value 0 (12 lines read)
server-log check cc-t30-pf: next-encountered 0 unstable-value 0 (12 lines read)
server-log check cc-t30-http: next-encountered 0 unstable-value 0 (95 lines read)
server-log check cc-t31-ttfb: next-encountered 0 unstable-value 0 (12 lines read)
chromium expected 556 unexpected 0 flaky 0 skipped 2 duration 145s
server-log check cc-t31-default-e2e: next-encountered 0 unstable-value 0 (339 lines read)
```

## HTTP statuses

```
| path | first status | location | final status | redirects |
|---|---|---|---|---|
| /en/no-such-page | 200 |  | 200 | 0 |
| /en/forum/no-such/deeper | 200 |  | 200 | 0 |
| /en/forum/user/nonexistent | 200 |  | 200 | 0 |
| /en/problems/nonexistent | 200 |  | 200 | 0 |
| /en/share/nonexistent-code | 200 |  | 200 | 0 |
| /en/learn/nonexistent-topic | 200 |  | 200 | 0 |
| /xx/matrix | 307 | http://localhost:3005/en/xx/matrix | 200 | 1 |
| /wasm/nope | 404 |  | 404 | 0 |
| /favicons/nope.png | 404 |  | 404 | 0 |
| /sitemap.xml | 200 |  | 200 | 0 |
| /en | 200 |  | 200 | 0 |
http-status cc-t30-http: 11 probes, 0 unanswered
```

## Time to first byte

```
ttfb cc-t31-ttfb /en median 3.8 ms (50 requests, status 200 x50)
ttfb cc-t31-ttfb /en whole 13.6 ms (the same 50 requests, time to the whole response)
ttfb cc-t31-ttfb /en/learn median 3.9 ms (50 requests, status 200 x50)
ttfb cc-t31-ttfb /en/learn whole 14.5 ms (the same 50 requests, time to the whole response)
ttfb cc-t31-ttfb /en/forum median 3.7 ms (50 requests, status 200 x50)
ttfb cc-t31-ttfb /en/forum whole 13.7 ms (the same 50 requests, time to the whole response)
K2 /en: base 12.1 ms, now 13.6 ms, ratio +0.124 (limit +0.250): within
K2 /en/learn: base 13.0 ms, now 14.5 ms, ratio +0.115 (limit +0.250): within
K2 /en/forum: base 12.4 ms, now 13.7 ms, ratio +0.105 (recorded, does not decide K2)
```

## Development server

```
dev-check cc-t31-dev: ready on http://localhost:3006 after 5 s
dev-check cc-t31-dev: /en 200
dev-check cc-t31-dev: /en/forum 200
dev-check cc-t31-dev: /en/learn 200
dev-check cc-t31-dev: next-encountered 0 navigation-insights 0 (117 lines read)
dev-check cc-t31-dev: held on http://localhost:3006 (windows pid 76500); stop with bash .claude/run/2026-11-16/bin/dev-check.sh stop
dev-page /en console-errors 0 page-errors 0
dev-page /en/forum console-errors 0 page-errors 0
dev-page /en/learn console-errors 0 page-errors 0
dev-page-check cc-t31-dev errors 0
dev-check: stopped 76500
dev-check: apps/web/next-env.d.ts restored; git diff --exit-code exit 0
```
