# Cache Components measurements: baseline (Task 1)

- Tree: b5e9d50c (`git rev-parse --short HEAD`); `git status --short` printed nothing.
- Measured: 2026-12-04 14:52Z.
- Labels: cc-base2 (gate), cc-base2-build, cc-base2-e2e, cc-base2-3eng, cc-base2-pf, cc-base2-http, cc-base2-ttfb, cc-base2-dev.
- Next: next 16.6.0-canary.3 (`apps/web/package.json`); the build banner reads `Next.js 16.6.0-canary.3 (webpack)`.
- Browsers: Playwright 1.66.0-alpha-2026-12-04; Chrome 160.0.8195.7, Firefox 160.0, WebKit 27.2 (AppleWebKit/605.1.15), read from the user-agent strings of the JSON reports.
- Host load (total CPU %, three samples 2 s apart): at the start 6 2 1; just before the keystroke run 5 4 3; just before the first-byte run 4 11 1; just before the development run 4 1 2.
- Re-runs: the first run of cc-base2-3eng read `chromium expected 43 unexpected 1 flaky 0 skipped 4` (line.spec.ts:59 [webkit] E1, `toHaveAttribute` failed; not in an earlier failure list); the spec alone and the whole block re-run were green, and the block below is the re-run. The keystroke block was re-run once to take its load sample; the first run read warm p75 97.1 ms and cold p75 97.7 ms.
- Read with: K2 divides the `whole` medians and records the first-byte `median` ones (ruling 236); the `dev-page` total counts the console and page errors of Chromium on the held development server: the rc.1 measurement read one, Apollo's server-data inline script without the CSP nonce on /en/forum, which Task 3 fixed (rulings 227 and 230), and this measurement reads none.
- Re-recorded after the bump waves of 2026-12-01 and 2026-12-04 (rulings 481, 485, 495 and 498; commits c4a3716 and 3352b52..b5e9d50c); the measurement of tree 0db9043 on next 16.5.0-rc.1 is this file at commit f735f86.

## Gate

```
biome exit 0
turbo exit 0
coverage exit 0
boundaries exit 0
biome: Checked 1391 files
turbo: Tasks:    21 successful, 21 total
@nextcalc/cas-service: Test Files  3 passed (3) | Tests  166 passed (166)
@nextcalc/export-service: Test Files  7 passed (7) | Tests  195 passed (195)
@nextcalc/graphql: Test Files  25 passed (25) | Tests  725 passed | 1 expected fail (726)
@nextcalc/math-engine: Test Files  129 passed (129) | Tests  5574 passed | 1 expected fail (5575)
@nextcalc/plot-engine: Test Files  32 passed (32) | Tests  692 passed (692)
@nextcalc/rate-limiter: Test Files  4 passed (4) | Tests  130 passed (130)
@nextcalc/web: Test Files  340 passed (340) | Tests  3347 passed (3347)
@nextcalc/worker-kit: Test Files  2 passed (2) | Tests  6 passed (6)
coverage: Test Files  543 passed (543) | Tests  10841 passed | 2 expected fail (10843)
coverage: All files 81.57 | 74.49 | 80.41 | 82.98
boundaries: Checked 1256 files in 11 packages, no issues found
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
build-check cc-base2-build: done (log .claude/run/2026-11-16/logs/builds/cc-base2-build/build.log)
```

## Browser suite

```
home page rendered error boundaries (expect 0): 0
chromium exit 0
mobile exit 0
chromium expected 532 unexpected 0 flaky 0 skipped 2 duration 104s
mobile expected 6 unexpected 0 flaky 0 skipped 0 duration 1s
```

## Line in three engines

```
chromium exit 0
chromium expected 44 unexpected 0 flaky 0 skipped 4 duration 22s
```

## Keystroke gate

```
chromium exit 0
chromium expected 2 unexpected 0 flaky 0 skipped 0 duration 23s
keystroke warm p75 96.6 ms (gate 150 ms)
keystroke cold p75 95.1 ms (gate 150 ms)
```

## Server log

```
server-log check cc-base2-e2e: next-encountered 0 unstable-value 0 (332 lines read)
server-log check cc-base2-3eng: next-encountered 0 unstable-value 0 (13 lines read)
server-log check cc-base2-pf: next-encountered 0 unstable-value 0 (13 lines read)
server-log check cc-base2-http: next-encountered 0 unstable-value 0 (96 lines read)
server-log check cc-base2-ttfb: next-encountered 0 unstable-value 0 (13 lines read)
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
http-status cc-base2-http: 11 probes, 0 unanswered
```

## Time to first byte

```
ttfb cc-base2-ttfb /en median 11.9 ms (50 requests, status 200 x50)
ttfb cc-base2-ttfb /en whole 12.1 ms (the same 50 requests, time to the whole response)
ttfb cc-base2-ttfb /en/learn median 12.8 ms (50 requests, status 200 x50)
ttfb cc-base2-ttfb /en/learn whole 13.0 ms (the same 50 requests, time to the whole response)
ttfb cc-base2-ttfb /en/forum median 12.0 ms (50 requests, status 200 x50)
ttfb cc-base2-ttfb /en/forum whole 12.4 ms (the same 50 requests, time to the whole response)
```

## Development server

```
dev-check cc-base2-dev: ready on http://localhost:3006 after 6 s
dev-check cc-base2-dev: /en 200
dev-check cc-base2-dev: /en/forum 200
dev-check cc-base2-dev: /en/learn 200
dev-check cc-base2-dev: next-encountered 0 navigation-insights 0 (116 lines read)
dev-check cc-base2-dev: held on http://localhost:3006 (windows pid 81184); stop with bash .claude/run/2026-11-16/bin/dev-check.sh stop
dev-page /en console-errors 0 page-errors 0
dev-page /en/forum console-errors 0 page-errors 0
dev-page /en/learn console-errors 0 page-errors 0
dev-page-check cc-base2-dev errors 0
dev-check: stopped 81184
dev-check: apps/web/next-env.d.ts restored; git diff --exit-code exit 0
```

## Against the rc.1 measurement (f735f86)

Each numeric value of the nine blocks above is compared, line by line, with the same line of the committed rc.1
measurement (the labels and the development server's process id are normalised). The table lists the values that
differ (the value is the `<N>` in the line shown); timings and sizes are reported, not judged.

| value | rc.1 | now | note |
|---|---|---|---|
| Gate: biome: Checked <N> files | 1364 | 1391 | new test files (information only, ruling 182) |
| Gate: @nextcalc/graphql: Test Files  <N> passed (24) \| Tests  718 passed \| 1 expected fail (719) | 24 | 25 | the @apollo/server lane's schema and error tests: +1 file, +7 tests |
| Gate: @nextcalc/graphql: Test Files  24 passed (<N>) \| Tests  718 passed \| 1 expected fail (719) | 24 | 25 | the @apollo/server lane's schema and error tests: +1 file, +7 tests |
| Gate: @nextcalc/graphql: Test Files  24 passed (24) \| Tests  <N> passed \| 1 expected fail (719) | 718 | 725 | the @apollo/server lane's schema and error tests: +1 file, +7 tests |
| Gate: @nextcalc/graphql: Test Files  24 passed (24) \| Tests  718 passed \| 1 expected fail (<N>) | 719 | 726 | the @apollo/server lane's schema and error tests: +1 file, +7 tests |
| Gate: @nextcalc/web: Test Files  <N> passed (338) \| Tests  3341 passed (3341) | 338 | 340 | Tasks 3 and 4 and the M0 close: +2 files, +6 tests |
| Gate: @nextcalc/web: Test Files  338 passed (<N>) \| Tests  3341 passed (3341) | 338 | 340 | Tasks 3 and 4 and the M0 close: +2 files, +6 tests |
| Gate: @nextcalc/web: Test Files  338 passed (338) \| Tests  <N> passed (3341) | 3341 | 3347 | Tasks 3 and 4 and the M0 close: +2 files, +6 tests |
| Gate: @nextcalc/web: Test Files  338 passed (338) \| Tests  3341 passed (<N>) | 3341 | 3347 | Tasks 3 and 4 and the M0 close: +2 files, +6 tests |
| Gate: coverage: Test Files  <N> passed (540) \| Tests  10828 passed \| 2 expected fail (10830) | 540 | 543 | web +2 files / +6 tests, plus the graphql +1 file / +7 tests: +3 files, +13 tests |
| Gate: coverage: Test Files  540 passed (<N>) \| Tests  10828 passed \| 2 expected fail (10830) | 540 | 543 | web +2 files / +6 tests, plus the graphql +1 file / +7 tests: +3 files, +13 tests |
| Gate: coverage: Test Files  540 passed (540) \| Tests  <N> passed \| 2 expected fail (10830) | 10828 | 10841 | web +2 files / +6 tests, plus the graphql +1 file / +7 tests: +3 files, +13 tests |
| Gate: coverage: Test Files  540 passed (540) \| Tests  10828 passed \| 2 expected fail (<N>) | 10830 | 10843 | web +2 files / +6 tests, plus the graphql +1 file / +7 tests: +3 files, +13 tests |
| Gate: coverage: All files <N> \| 74.47 \| 80.38 \| 82.95 | 81.54 | 81.57 |  |
| Gate: coverage: All files 81.54 \| <N> \| 80.38 \| 82.95 | 74.47 | 74.49 |  |
| Gate: coverage: All files 81.54 \| 74.47 \| <N> \| 82.95 | 80.38 | 80.41 |  |
| Gate: coverage: All files 81.54 \| 74.47 \| 80.38 \| <N> | 82.95 | 82.98 |  |
| Gate: boundaries: Checked <N> files in 11 packages, no issues found | 1249 | 1256 | new test files (information only, ruling 182) |
| Browser suite: chromium expected <N> unexpected 0 flaky 0 skipped 2 duration 99s | 418 | 532 | Tasks 3 and 4 and the M0 close: +114 cases (csp.spec.ts 110, request-time.spec.ts 4) |
| Browser suite: chromium expected 418 unexpected 0 flaky 0 skipped 2 duration <N>s | 99 | 104 |  |
| Line in three engines: chromium expected 44 unexpected 0 flaky 0 skipped 4 duration <N>s | 23 | 22 |  |
| Keystroke gate: keystroke warm p75 <N> ms (gate 150 ms) | 95.5 | 96.6 |  |
| Keystroke gate: keystroke cold p75 <N> ms (gate 150 ms) | 96.2 | 95.1 |  |
| Server log: server-log check cc-base2-e2e: next-encountered 0 unstable-value 0 (<N> lines read) | 157 | 332 | more browser cases in the whole suite (+114) |
| Time to first byte: ttfb cc-base2-ttfb /en median <N> ms (50 requests, status 200 x50) | 12.0 | 11.9 |  |
| Time to first byte: ttfb cc-base2-ttfb /en whole <N> ms (the same 50 requests, time to the whole response) | 12.2 | 12.1 |  |
| Time to first byte: ttfb cc-base2-ttfb /en/learn median <N> ms (50 requests, status 200 x50) | 12.9 | 12.8 |  |
| Time to first byte: ttfb cc-base2-ttfb /en/learn whole <N> ms (the same 50 requests, time to the whole resp... | 13.6 | 13.0 |  |
| Time to first byte: ttfb cc-base2-ttfb /en/forum median <N> ms (50 requests, status 200 x50) | 12.5 | 12.0 |  |
| Time to first byte: ttfb cc-base2-ttfb /en/forum whole <N> ms (the same 50 requests, time to the whole resp... | 12.9 | 12.4 |  |
| Development server: dev-check cc-base2-dev: ready on http://localhost:3006 after <N> s | 9 | 6 |  |
| Development server: dev-page /en/forum console-errors <N> page-errors 0 | 1 | 0 | Task 3 put the CSP nonce on Apollo's server-data script (rulings 227 and 230) |
| Development server: dev-page-check cc-base2-dev errors <N> | 1 | 0 | Task 3 put the CSP nonce on Apollo's server-data script (rulings 227 and 230) |

154 of 187 numeric values are equal to the rc.1 measurement and 33 differ (the labels with their digits and the two process ids are not counted; keeping the digits of the `-e2e` and `-3eng` label suffixes gives 156 of 189); 0 lines differ in their text.

The `## Production build` lines are the first `build-check.sh cc-base2-build` run; `logs/builds/cc-base2-build/build.log` holds a second run on the same tree, before the whole suite, whose counted lines are identical.
