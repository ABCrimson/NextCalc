# Cache Components measurements: closing (Task 30)

- Tree: b042c0ce (`git rev-parse --short HEAD`); `git status --short` printed nothing.
- Measured: 2026-12-05 13:43Z.
- Labels: cc-t30 (gate), cc-t30-build, cc-t30-e2e, cc-t30-3eng, cc-t30-pf, cc-t30-http; Task 31 adds cc-t31-build, cc-t31-ttfb, cc-t31-default, cc-t31-default-e2e and cc-t31-dev.
- Next: next 16.6.0-canary.4 (`apps/web/package.json`).
- Counts: the test and browser counts are higher than `m3.md`'s (web 437 files and 3679 tests against 385 and 3462, chromium 556 against 546, coverage 640 files and 11174 tests against 588 and 10957) because of the fix waves, the gap, census and review work and the pins waves of rulings 546 to 585 that came after Task 27.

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

Spec section 10 item 3, the whole-run clause, is measured by `cc-t30-e2e`: every spec file takes `test` from `apps/web/e2e/test.ts`, whose auto fixture fails a case on any `securitypolicyviolation` event, so chromium expected 556 with unexpected 0 means no `securitypolicyviolation` in the whole chromium run; the one expected-fail case of `csp-guard.spec.ts` proves that the fixture bites (ruling 580 (b)).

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
not measured in this task
```

## Development server

```
not measured in this task
```
