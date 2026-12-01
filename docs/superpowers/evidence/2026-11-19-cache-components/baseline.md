# Cache Components measurements: baseline (Task 1)

- Tree: 0db9043 (`git rev-parse --short HEAD`); `git status --short` printed nothing.
- Measured: 2026-12-01 21:22Z.
- Labels: cc-t01 (gate), cc-t01-build, cc-t01-e2e, cc-t01-3eng, cc-t01-pf, cc-t01-http, cc-t01-ttfb, cc-t01-dev.
- Read with: K2 divides the `whole` medians and records the first-byte `median` ones (ruling 236); the one counted `dev-page` error is Apollo's server-data inline script without the CSP nonce on /en/forum, which Task 3 fixes (rulings 227 and 230).

## Gate

```
biome exit 0
turbo exit 0
coverage exit 0
boundaries exit 0
biome: Checked 1364 files
turbo: Tasks:    21 successful, 21 total
@nextcalc/cas-service: Test Files  3 passed (3) | Tests  166 passed (166)
@nextcalc/export-service: Test Files  7 passed (7) | Tests  195 passed (195)
@nextcalc/graphql: Test Files  24 passed (24) | Tests  718 passed | 1 expected fail (719)
@nextcalc/math-engine: Test Files  129 passed (129) | Tests  5574 passed | 1 expected fail (5575)
@nextcalc/plot-engine: Test Files  32 passed (32) | Tests  692 passed (692)
@nextcalc/rate-limiter: Test Files  4 passed (4) | Tests  130 passed (130)
@nextcalc/web: Test Files  338 passed (338) | Tests  3341 passed (3341)
@nextcalc/worker-kit: Test Files  2 passed (2) | Tests  6 passed (6)
coverage: Test Files  540 passed (540) | Tests  10828 passed | 2 expected fail (10830)
coverage: All files 81.54 | 74.47 | 80.38 | 82.95
boundaries: Checked 1249 files in 11 packages, no issues found
```

## Production build

```
web build exit 0
banner "Cache Components enabled": 0
banner "Partial Prefetching enabled": 0
warning "is deprecated": 1
  ⚠ `experimental.useCache` is deprecated. Please use the top-level `cacheComponents` option instead in next.config.ts.
warning "is no longer needed": 0
warning "without a corresponding `partialPrefetching`": 0
route table: 59 patterns: ƒ 55, ◐ 0, ○ 3, ● 1
● /[locale]/opengraph-image/[__metadata_id__]
○ /manifest.webmanifest
○ /robots.txt
○ /sitemap.xml
build-check cc-t01-build: done (log .claude/run/2026-11-16/logs/builds/cc-t01-build/build.log)
```

## Browser suite

```
home page rendered error boundaries (expect 0): 0
chromium exit 0
mobile exit 0
chromium expected 418 unexpected 0 flaky 0 skipped 2 duration 99s
mobile expected 6 unexpected 0 flaky 0 skipped 0 duration 1s
```

## Line in three engines

```
chromium exit 0
chromium expected 44 unexpected 0 flaky 0 skipped 4 duration 23s
```

## Keystroke gate

```
chromium exit 0
chromium expected 2 unexpected 0 flaky 0 skipped 0 duration 23s
keystroke warm p75 95.5 ms (gate 150 ms)
keystroke cold p75 96.2 ms (gate 150 ms)
```

## Server log

```
server-log check cc-t01-e2e: next-encountered 0 unstable-value 0 (157 lines read)
server-log check cc-t01-3eng: next-encountered 0 unstable-value 0 (13 lines read)
server-log check cc-t01-pf: next-encountered 0 unstable-value 0 (13 lines read)
server-log check cc-t01-http: next-encountered 0 unstable-value 0 (96 lines read)
server-log check cc-t01-ttfb: next-encountered 0 unstable-value 0 (13 lines read)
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
http-status cc-t01-http: 11 probes, 0 unanswered
```

## Time to first byte

```
ttfb cc-t01-ttfb /en median 12.0 ms (50 requests, status 200 x50)
ttfb cc-t01-ttfb /en whole 12.2 ms (the same 50 requests, time to the whole response)
ttfb cc-t01-ttfb /en/learn median 12.9 ms (50 requests, status 200 x50)
ttfb cc-t01-ttfb /en/learn whole 13.6 ms (the same 50 requests, time to the whole response)
ttfb cc-t01-ttfb /en/forum median 12.5 ms (50 requests, status 200 x50)
ttfb cc-t01-ttfb /en/forum whole 12.9 ms (the same 50 requests, time to the whole response)
```

## Development server

```
dev-check cc-t01-dev: ready on http://localhost:3006 after 9 s
dev-check cc-t01-dev: /en 200
dev-check cc-t01-dev: /en/forum 200
dev-check cc-t01-dev: /en/learn 200
dev-check cc-t01-dev: next-encountered 0 navigation-insights 0 (116 lines read)
dev-check cc-t01-dev: held on http://localhost:3006 (windows pid 56216); stop with bash .claude/run/2026-11-16/bin/dev-check.sh stop
dev-page /en console-errors 0 page-errors 0
dev-page /en/forum console-errors 1 page-errors 0
dev-page /en/learn console-errors 0 page-errors 0
dev-page-check cc-t01-dev errors 1
dev-check: stopped 56216
dev-check: apps/web/next-env.d.ts restored; git diff --exit-code exit 0
```
