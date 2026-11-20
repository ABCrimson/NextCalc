# NextCalc 2.0: Witness, entered through the Line, drawn in Ink & Light

> **Status:** draft, pending the owner's read, then `writing-plans`. The synthesis was ruled by the run orchestrator on 2026-11-16 (rulings 1-6, recorded in section 0.2). Those rulings are workflow decisions, not owner approval; no owner approval has been recorded for this spec.
> **Targets:** release 2.0.0 (every package is 1.5.2 today). **Branch at writing:** `modernize/2026-11-16`.
> **Inputs:** `.claude/run/2026-11-16/reports/design/trust.md` (Witness), `.../design/instrument.md` (Prism, which became the Line), `.../design/classroom.md` (Margin; sections 1, 4 slice 1 and 5 only), `.../understand/design-system-ux.md`, `docs/ROADMAP.md`. The audit ids cited (`me-core-01` and so on) come from `.claude/run/2026-11-16/reports/understand/*.md` and `_summaries.json`.
> **Concurrent work:** an audit fix wave (`.claude/run/2026-11-16/plan-a.json`, 609 findings) is editing this tree while this spec is being written. Section 0.3 says how to build on it.

## 0. How to read this spec

### 0.1 Glossary (the terms are load-bearing)

| Term | Meaning in this spec |
|---|---|
| **Producer** | The engine code that computes a result: `solve`, `differentiate`, `integrate`, `evaluate`, `factor`, `expand`, `limit`. |
| **Verifier** | Code in `packages/math-engine/src/verify/` that checks a producer's result by a *different* method. It never calls a producer (principle P2). |
| **Claim** | The exact statement the UI makes about a result, e.g. "the real solutions of F = 0 are exactly {0, 1, 2}". A verifier checks the claim, not the internal value. |
| **Obligation** | One part of a claim that must hold, e.g. `roots.members` (each listed value is a solution) and `roots.complete` (there are no others). A claim is the conjunction of its obligations. |
| **Check** | One method that discharges one or more obligations, e.g. `roots.exactIsolation`. Each check ends `pass`, `fail` (with a witness) or `skipped` (with a reason). |
| **Strength** | `exact` (BigInt-rational arithmetic or a closed-form table; certifies) or `numeric` (seeded float probes; evidence). |
| **Verdict** | One of four values for a whole receipt: **Proved**, **Checked**, **Unverified**, **Refuted**. Computed only by `combineVerdict` (section 3.5). |
| **Witness** | The concrete object a failing check produces: a point where the claim fails, an interval where a missed root must lie, or the independent value that disagrees. A Refuted verdict always carries one. |
| **Receipt** | The serializable record of a verification: claim, obligations, checks, witnesses, assumptions, seed. Rendered as hand-checkable lines. |
| **The Line** | The single input on the home page. Each input yields **views** (value, exact form, graph, roots, derivative, check). |
| **View** | One result derived from the Line's input, with its own receipt. **Verified or silent:** a view is rendered only if its verdict is Proved or Checked. |
| **Ink & Light** | The visual system: ink on warm paper, colour only for verdicts and plotted data, the live graph as the one place of spectacle. |

### 0.2 Orchestrator rulings this spec implements (binding; not reopened here)

1. The 2.0 flagship is **Witness** (verify layer, four verdicts, receipts, witness values), entered through **the Line** (home screen, views appear while typing, verified or silent; a Refuted internal result is never shown as an answer).
2. **Margin** is not designed here. Its first slice (engine `checkWorkLines` plus a WorkPad in drill mode) is the 2.1 follow-on (section 7). The persisted classroom model is 2.2 and out of scope.
3. **Ink & Light** takes trust.md section 5 as the base (colour is evidence; `light-dark()` OKLCH tokens; IBM Plex Sans and Mono; Source Serif 4 for results and headings; STIX Two Math through native MathML with a KaTeX HTML fallback until a cross-engine screenshot parity test passes; hairline rules instead of cards; motion only when the truth of something changes; the delete list). From instrument.md it adds the graph-paper Line with the live WebGPU graph as the single place of spectacle, density via a style query, and one route registry feeding nav, command palette, sitemap and a typographic index. On conflicting details trust.md wins on tokens and receipts; instrument.md wins on the Line, intent classification and continuity between tools.
4. Slices S1-S6 for 2.0.0 in this order; each ships alone (section 6). Later slices get one paragraph each (section 7).
5. The audit fix wave is not re-specified. This spec adds new modules and contracts, names the existing functions they call, and cites audit ids where a slice depends on a fix.
6. Every external API is marked **verified in installed docs: <file>** or **verify at implementation**. Section 0.4 is the graded table.

The rulings of the S1 final whole-branch review and of its fresh-eyes re-review (2026-11-18) are cited as "orchestrator ruling 40" to "orchestrator ruling 49", numbered as the run's revision brief numbers them, not as items of this list: 40, sampled all-reals passes are an accepted limitation (2.1); 41, totality by construction for `roots.allRealsProbe`; 42, a variable-free F proves nothing by sampling; 43, the producer's all-reals and inexact-constant fixes; 44, `divI` over 0/0; 45, the web rulings (a) to (f); 46, the controller's rulings ratified; 47, the items carried out of S1 (6.1); 48, totality by construction also blocked by a `^` whose exponent holds the variable on a base that is not a positive constant; 49, the solver's undecided step is localized and shown only when the variable cancels.

### 0.3 Building on a moving tree (read before every slice)

- **Re-read the current code** of every file a slice touches before editing it. The fix wave has already changed `equivalence.ts` (`allowConstantOfIntegration` is new on `GradedAnswer`) and is changing `solve.ts`, `evaluator.ts`, `calculator-store.ts`, `keyboard.tsx`, `globals.css`, `layout.tsx`, `[locale]/page.tsx`, `compute-manager.ts`, `math-renderer.tsx`, `step-trace.ts`, `command-palette.tsx` and `navigation.tsx`.
- **Names the fix wave plans, which this spec builds on.** They come from `plan-a.json`; confirm each against the landed code. If a landed name differs, use the landed name and say so in the slice PR.
  - `EvaluationContext` has the landed angle option `angleMode?: 'deg' | 'rad'` (`parser/evaluator.ts:61`; web-components-calculator-01, web-lib-config-02, tests-ci-structure-01). Producer calls read `evaluate(text, { angleMode })`. The verifier option keeps its own name, `angleUnit`.
  - `solve()` classifies by polynomial degree and rejects non-finite probes (me-core-01, me-core-02). It returns a union on `kind`, `SolveResult = { kind: 'set'; roots; complete } | { kind: 'allReals' } | { kind: 'none' }` (`solver/solve.ts`, `export type SolveResult`; wave C item C-me-01); there is no all-reals sentinel. `kind` and `complete` are solve's own claim, and only `rootsClaimFromSolveResult` (section 3.6.1) knows that encoding.
  - One route registry at `apps/web/lib/nav/routes.ts` (web-components-rest-49), already landed: `NAV_ROUTES`, `NavRoute`, `NavSection`, `NavMessageKey`, `routesIn` and `findActiveHref` (`routes.ts:50-74`, `:310`), consumed by `navigation.tsx` (`:18`, `:34-46`) and `command-palette.tsx` (`:32`). S6 extends that file and does not create a second registry (6.6).
  - The home page becomes an RSC with a client island at `apps/web/app/[locale]/_components/home-calculator.tsx` (design-system-ux-29).
  - `compute-manager.ts` gains a main-thread fallback, a ready timeout, and terminate-and-respawn on timeout (web-lib-config-11, web-lib-config-33).
  - `i18n/request.ts` gains an English fallback (web-lib-config-13). This spec still requires every new key in all 8 locales.
  - `math-renderer.tsx` stops writing KaTeX errors through `innerHTML` (design-system-ux-01, web-components-rest-12).
  - Local AST-to-LaTeX visitors in `solver-panel.tsx` and `symbolic-panel.tsx` are replaced by the engine's `astToLatex` (web-components-calculator-13).
- **If a dependency fix has not landed** when a slice starts, the slice either waits or ships the fallback that slice names.

### 0.4 External APIs this spec relies on (graded)

Grade **A** means verified in the installed package at the file named (2026-11-16; the `next` rows re-read at the pins shown on 2026-11-18, the Playwright row on 2026-11-19). Grade **V** means verify at implementation; do not ship on this spec's word.

| API | Installed version | Grade | Where, or what to check |
|---|---|---|---|
| React `<ViewTransition>`, `addTransitionType` | react 19.3.0-canary-6ff25743-20261117 | A | `node_modules/react/cjs/react.production.js` exports both |
| View transitions work in the App Router with no configuration; `experimental.viewTransition` was removed in 16.3.0 | next 16.5.0-canary.54 | A | `node_modules/next/dist/docs/01-app/02-guides/view-transitions.md:50`; `.../02-guides/upgrading/version-16.md:1272` |
| `<Link transitionTypes>` on `next/link` | next 16.5.0-canary.54 | A | `view-transitions.md:226`. Whether next-intl's `Link` from `@/i18n/navigation` forwards it: V (needed only in 2.2) |
| `next/font/google` options `subsets`, `preload`, `axes` | next 16.5.0-canary.54 | A | `node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md:89-196` |
| IBM Plex Sans: weights 100-700 plus `variable`; axes `wdth` 75-100 and `wght` 100-700; subsets cyrillic, cyrillic-ext, greek, latin, latin-ext, vietnamese | font data shipped in next | A | `node_modules/next/dist/compiled/@next/font/dist/google/font-data.json` |
| IBM Plex Mono: static weights 100-700, **no variable axis and no `greek` subset** | same | A | same file; the consequence is in section 5.3 |
| Source Serif 4: variable; axes `opsz` 8-60 and `wght` 200-900; subsets include cyrillic and greek | same | A | same file |
| STIX Two Math: weight 400 only, **no variable axis, empty subset list**; `next/font/google` requires `weight: '400'` (without it the build fails with "Missing weight") and sets `preload: false` itself for a font with no subsets | same; next | A | same file; `next/dist/compiled/@next/font/dist/google/validate-google-font-function-call.js:23-26`, `:46-53` |
| IBM Plex Sans JP (subsets cyrillic, latin, latin-ext; static weights 100-700, no `variable`) and Noto Sans SC (variable) | same | A (presence) / V (CJK glyph delivery with `preload: false`) | same file |
| `next/font` `weight` is required for a font that is not variable (so IBM Plex Sans JP needs an explicit `weight`) | next 16.5.0-canary.54 | A | `node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md:121` |
| KaTeX option `output` with values `html`, `mathml`, `htmlAndMathml`; options `throwOnError`, `trust`. With `throwOnError: false` KaTeX does not throw but renders invalid LaTeX as its source with error markup | katex 0.19.1 | A | `node_modules/katex/types/katex.d.ts:86`, `:102-110`, `:190` |
| Tailwind treats `light-dark(...)` as a colour value | tailwindcss 4.3.5 | A | `node_modules/tailwindcss/dist/lib.js` (the colour-function regex includes `light-dark`) |
| `compile(css, { base, loadStylesheet })` from `tailwindcss`, returning `build(candidates)` (used in-process by the contrast test, 5.2) | tailwindcss 4.3.5 | A | `node_modules/tailwindcss/dist/lib.d.mts` |
| `@theme` inside an `@import`ed CSS file; opacity modifiers such as `bg-ink/50` over `light-dark()` values; `@utility` | tailwindcss 4.3.5 | V | build a one-file probe at the start of S2, before migrating anything |
| CSS `light-dark()` with `color-scheme`; `color-mix(in oklch, ...)`; relative colour `oklch(from ...)` | browsers | V | Baseline status at S2 start. The contrast test computes the values itself |
| Style queries, `@container style(--density: compact)` | browsers | V | Firefox status at S2 start; the fallback is a `[data-density='compact']` ancestor selector |
| CSS anchor positioning (`position-anchor`, `position-area`, `position-try-fallbacks`) | browsers | V | used only by S4 popovers; the fallback is an `@supports not (position-area: block-end)` bottom sheet |
| Invoker commands (`commandfor`, `command="toggle-popover"`) and the Popover API | browsers | V | the fallback is `popovertarget` |
| `field-sizing: content`, `interpolate-size: allow-keywords`, `::details-content` | browsers | V | `interpolate-size` is already declared on `html` in `globals.css` |
| `scheduler.yield()` inside a dedicated worker | browsers | V | the fallback is `await new Promise((resolve) => setTimeout(resolve, 0))` |
| Vitest 5 `describe`, `it`, `expect`, `vi.fn` | vitest 5.1.1 | A | `node_modules/vitest/dist/index.d.ts` |
| Vitest 5 benchmark API | vitest 5.1.1 | V | the v5 types export `Bench`, `BenchRegistration` and `TestBenchmark`; no v4-style `bench` function was found in `dist/index.d.ts`. S1 uses a plain timing test (section 6.1) |
| fast-check `fc.assert`, `fc.property`, `fc.integer`, `fc.double` | fast-check 4.10.3 (math-engine devDependency only) | A | `packages/math-engine/node_modules/fast-check/lib/fast-check.d.ts`. `apps/web` has no fast-check; web property tests are out of scope unless a slice adds the dependency |
| Playwright projects chromium, firefox, webkit, Mobile Chrome, Mobile Safari; `toHaveScreenshot` | @playwright/test 1.66.0-alpha-2026-11-20 | A (projects) / V (screenshot options) | `apps/web/playwright.config.ts:63-97` (plus `setup` and `chromium-auth` when `E2E_DATABASE=1`) |
| `@axe-core/playwright` | 4.14.2-018a230.0.sha-018a230 | A (installed) / V (API) | `apps/web/package.json:70` |
| mathjs 15.2.0 `parse` on Line inputs (the table in section 3.9) | mathjs 15.2.0 | A | probed with `node -e` in `packages/math-engine` this session |

## 1. Summary

**What.** NextCalc 2.0 attaches an independent check to its answers and makes one input the front door. Every result the product shows gets a verdict from a second method that shares no code path with the method that produced it: **Proved** (an exact certificate holds), **Checked** (N seeded probes agree, and the UI says how many and where), **Unverified** (no check could run, said plainly) or **Refuted** (our own check caught our own answer, with the counterexample). A receipt lists the check as lines a person can redo by hand. The home page becomes **the Line**: one input that, as you type, yields views (value, exact form, graph, roots with steps, derivative, check-your-answer). A view appears only when its verdict is Proved or Checked.

**For whom.** The student who copies an answer into homework late at night; the engineer who pastes a number into a design; the teacher deciding whether to point a class at a free tool.

**The idea in one sentence.** Every answer arrives with its check, and when there is no check there is no answer on the Line.

**Why now.** The 2026-11-16 audit found that many wrong answers are silent: `solve()` calls a cubic "all reals" (me-core-01), integrals drop factors (me-symbolic-04), definite integrals cross poles (me-symbolic-05), limits report a one-sided infinity as existing (me-symbolic-02), `factor()` returns non-equal expressions (me-core-13, me-symbolic-06), the DEG toggle does nothing (web-components-calculator-01). The fix wave repairs those cases. This spec makes the next wrong answer visible before a user acts on it, and turns every fixed P0 into a permanent "must refute" fixture.

### 1.1 Goals (2.0.0)

1. A `@nextcalc/math-engine/verify` subpath with deterministic, seeded, budgeted verifiers for roots, evaluation, graph samples, derivative, antiderivative, definite integral, limit, factorization and identity, each returning a `Receipt`.
2. Receipts in the Solver panel (equation, derivative, integral, limit modes) and the Symbolic panel, with seal, receipt lines, witness chips and an evidence sparkline.
3. The Line on `/[locale]` with Value, Graph, Roots, Derivative, Exact and Check views, computed in the compute worker with abort and a per-view deadline, verified or silent.
4. The Ink & Light visual system: one token file, the four fonts, primitives restyled through remapped shadcn roles, the delete list executed, contrast enforced by a test.
5. A golden corpus with a ratchet test and a public `/[locale]/trust` page rendered from a committed, generated ledger file.
6. One route registry feeding nav, command palette, sitemap and a typographic index; a slimmed nav.
7. All new user-visible strings in 8 locales (en, ru, es, uk, de, fr, ja, zh), enforced by coverage tests.

### 1.2 Non-goals (named, not silently dropped)

- **Margin** (line-by-line work checking, WorkPad) is 2.1; the classroom model is 2.2 (ruling 2).
- **Linear algebra and units receipts** (`matrix.*`, `units.*` checks) are 2.1. The matrix and unit pages keep their current UI in 2.0.
- **Receipts that travel** (share links carrying verdict and seed, worksheet cells with seals, persisting `verdict`/`receipt` in Prisma or GraphQL) are 2.2.
- **Thread continuity** (expression handed between tools with view transitions, `?q=` on deep tools, sliders on the Line) is 2.2. In 2.0 the Line has no parameters and no cross-tool morph.
- **The full-bleed GPU stage** behind the Line is 2.3. In 2.0 the Graph view is an inline plot surface in the view list.
- **Honest plots** (pole markers, unresolved-feature hatching) are 2.1. The Graph view uses the plot engine as fixed by the audit wave.
- **Complex-valued verification** beyond polynomial roots, **arbitrary precision** (the WASM/MPFR build), **AI explanations**, **confidence percentages**, **telemetry of user expressions**, **new tools or math domains**: none in 2.0 (reasons in trust.md section 6 and instrument.md section 6; this spec adopts them).
- **Per-step seals** on derivation steps (`steps.equalityPreserved`) are not in 2.0; steps render without seals.
- **Improper-integral receipts** are 2.1 (7.1). In 2.0 a value claim for a convergent integral across or up to a singularity is always Unverified (3.6.3).
- **Fixing producer bugs.** A verifier that refutes a producer result never patches the producer; the fix belongs to the audit wave or a follow-up issue (section 6.5 ledger links it).

## 2. Principles the implementation must keep

Each principle names the test that enforces it. A PR that weakens a principle must change this section first.

| # | Principle | Enforced by |
|---|---|---|
| P1 | **No red verdict without a witness.** A check can only fail by producing a `Witness` (the `fail` variant of `CheckOutcome` requires it at the type level). `refuted` arises only from such a fail. | Type: `CheckOutcome` union (section 3.4). Test: `verify/verdict.test.ts` asserts every `fail` in every fixture receipt has a witness that re-evaluates to a mismatch through `verify/interp.ts` or `verify/rational.ts`. |
| P2 | **A verifier never shares a code path with the result it checks.** Files under `packages/math-engine/src/verify/` may import at runtime only: `../parser/parser` (`parse`, `parseRelationSystem`, `ParseError`, `extractVariables`, `isRelationalExpression`; the last tells `readEquation` a relation from a bare expression, controller ruling 66), `../parser/ast`, `../problems/templates/seeded-rng`, and other `verify/` files. Type-only imports (`import type`) are allowed from anywhere. Never: `solver/`, `symbolic/` (including `simplify`, `substitute`, `differentiate`, `integrate`, `limits`, `expand`, `factor`), `cas/`, `parser/evaluator`, `equivalence/`, `trace/` at runtime. The shared input reader (`parse`) is the one accepted common mode; its output is shown to the user as the "Read as" line. | `verify/import-fence.test.ts` holds `VERIFY_RUNTIME_IMPORT_ALLOWLIST` (3.2), reads every `.ts` file in `src/verify/` (excluding `*.test.ts` and the `corpus/` directory directly in `verify/`), collects static imports, re-exports, dynamic `import()` and `require()` calls (one whose argument is not a plain quoted string fails), and fails on any runtime import specifier outside the allowlist in the union of a comment-stripped scan and a scan of the raw text. `corpus/` may import producers because it runs producer then verifier. |
| P3 | **A skipped probe is never a failure.** A probe point where either side overflows (±Infinity, or a magnitude above `1e12`) or throws is dropped. Fewer than 8 clean points makes the check `skipped` with reason `insufficient-samples`. A domain error (NaN) is not an overflow and is handled per check (3.7): for an equality claim, any probe where exactly one side is NaN makes the check `skipped` with `domain-mismatch`, never failed; derivative and antiderivative comparisons drop points where either side is NaN. The one exception is the all-reals root claim (3.6.1 step 3), which asserts that F is defined and zero at every real number, so a domain error of F at a probe (`nonFiniteCause` is `domain`, 3.8) is a structural contradiction and fails with a witness. Because sampling cannot see a hole of measure zero, that check passes only an F that is total by construction, and a variable-free F only when `roots.identicallyZero` decided it (orchestrator rulings 41, 42 and 48, 3.6.1 step 3); otherwise it is skipped `inconclusive`. | `verify/identity.test.ts` (S4), against `identity.probe`: `ln(x)` against `ln(x)` with negative probes yields pass; `sqrt(x)` against `sqrt(-x)` yields skipped `domain-mismatch`, never fail. `verify/probe.test.ts` (S1) covers `isClean`, `approxEqual` and the point layout. `roots.test.ts`: `sqrt(x)^2 = x` claimed `allReals` is refuted by `roots.allRealsProbe`. |
| P4 | **Honest Unverified.** If every check of an obligation is skipped, the verdict is `unverified`, and copy says "Not checked" with the skip reason. No UI may show a Checked or Proved style for an unverified receipt. | `combineVerdict` table test; `verdict-seal.test.tsx` renders all four. |
| P5 | **Verdicts are categorical.** No percentages, scores or "confidence". A Checked summary states its deciding check's method: `verdictLabel` uses `witness.checks.<decidingCheck>.summary` with that check's params. The sampling checks (`roots.allRealsProbe`, `roots.signScan`, `graph.samples`, `graph.relationSigns`, `*.dualNumber`, `*.probe`, `definite.poleScan`, `definite.quadrature`, `limit.sequences`) always put `samples`, `lo` and `hi` in params, and their summary uses them ("checked at 24 points on [−10, 10]"), so a sampled pass states the range it covers (C1). For `limit.sequences`, `lo` and `hi` bound abs(x − p), or abs(x) at ±∞ (3.6.3). The other numeric checks state their method without a window. The seal appends "· N points" only when the deciding check has `samples`. | `witness-keys.test.ts` asserts in all 8 locales that every sampling check's summary uses `{samples}`, `{lo}` and `{hi}`, and that every other check id has a non-empty summary. |
| P6 | **Deterministic.** All probes come from `createSeededRandom` streams derived from the receipt seed and the check id. The same inputs and options produce a byte-identical receipt except `elapsedMs`. A budget skip is the only allowed nondeterminism, and it can only lower a verdict to unverified. | `verify/determinism.test.ts` runs each verifier twice with `now: () => 0` and compares `JSON.stringify` with `elapsedMs` removed. Every unit test that asserts a verdict also passes `now: () => 0`; only `budget.test.ts` uses an injected stepping clock. |
| P7 | **Verified or silent, and refuted is never an answer.** The Line renders a view's result only when its verdict is `proved` or `checked`. No surface renders a refuted value in an answer slot, and no copy action yields a refuted value. Panels may show a refuted engine output only inside the receipt, struck through, labelled as the engine's rejected output. A refuted answer renders no derivation steps: every step of it derives the rejected output (orchestrator ruling 45 (a)). | `line.test.tsx` (withheld views render no value); `solver-panel.test.tsx` (refuted answer slot reads "No verified answer", and a refuted answer's step list is empty); `copy-as.test.tsx` (S4). |
| P8 | **Latency budget.** A verifier call has `budgetMs` (default 40); when exceeded, remaining checks are emitted as `skipped` with reason `budget`, never as pass. On the Line: input debounce 80 ms, per-view soft deadline 60 ms, run hard timeout 2000 ms. Target: keystroke to first rendered view at p75 at most 150 ms on a 2023 mid-range laptop, unthrottled; median `verifyRoots` on a cubic at most 5 ms. | `verify/budget.test.ts` (injected clock forces overrun; asserts `budget` skips and no pass after the deadline); `roots.timing.test.ts`; the S3 performance test (6.3) computes, over `line-inputs.json`, the p75 of `line:first-view` minus the last `line:input` mark before the run (keystroke to first view, debounce included) and asserts it is at most 150 ms. |
| P9 | **Plain-value params.** `CheckOutcome.params` and `Witness` fields hold pre-formatted plain strings or numbers, never LaTeX, so ICU messages work in 8 locales. | `verify/params.test.ts` rejects `\`, `{`, `}` in any param string across all fixture receipts. |
| P10 | **Additive engine APIs.** No existing exported engine signature changes in 2.0 slices. New capability lands in new subpaths (`./verify`, `./intent`). | Typecheck of existing call sites; the PR template lists any changed export. |
| P11 | **Colour is evidence.** The only saturated colours in chrome are the four verdict tokens and the plot series tokens. Verdict tokens are used only by `components/witness/**` and `components/line/**`. Series tokens are used only by plot surfaces and legends. Links are ink (5.6). | `apps/web/test/design/colour-evidence.test.ts`: greps `app/` and `components/` for `refuted`, `proved`, `checked`, `unverified` colour utilities or variables outside the allowlist; parses `tokens.css` and fails if `--color-link` resolves to any colour with OKLCH chroma above 0.02 in either scheme; a ratchet file records the current count of raw colours per file under `app/`, `components/` and `lib/` (palette utilities such as `text-blue-400`, hex, `rgb(`, `hsl(`/`hsla(`/`hwb(` and `oklch(` literals; the pattern is 6.2's), and the count may only fall. |
| P12 | **Verdicts never by colour alone.** Every seal shows a glyph and a word; every receipt line shows a pass or fail glyph and a sentence. Glyphs are inline SVG, never text characters (4.5). | `verdict-seal.test.tsx`, `receipt.test.tsx` (accessible name contains the verdict word); `glyph-coverage.test.ts` (4.5); axe in e2e. |
| P13 | **Motion only when the truth of something changes.** No infinite CSS animation in the product (a user-started simulation canvas is not CSS). Durations come from motion tokens. `prefers-reduced-motion: reduce` sets them to 0. | `apps/web/test/design/motion.test.ts`: no `infinite` in any `*.css` under `apps/web` and no `animate-pulse`, `animate-gradient`, `animate-mesh`, `animate-float`, `animate-pulse-glow` class strings in `app/` or `components/`. |
| P14 | **Eight locales or it does not ship.** Every new message key exists, non-empty, in all of `messages/{en,ru,es,uk,de,fr,ja,zh}.json`. | Coverage tests driven by `CHECK_IDS`, `OBLIGATION_IDS`, `SKIP_REASONS`, `VIEW_IDS`, `LINE_ERROR_CODES` (sections 3 and 4). |
| P15 | **Claims match copy.** The words next to a result state the claim the receipt checked: "All real solutions" only for `complete` root claims, "Solutions found" for `some` (an empty incomplete set claims nothing and carries no label, controller ruling 96). The verified claim string is the only source of a displayed expression: what is shown is rendered from the string the verifier checked, never from the producer's internal AST (3.9.3). | `solver-panel.test.tsx` and `roots-view.test.tsx` assert the label per claim kind; `views.test.ts` asserts the display rule (3.9.3). |

### 2.1 Soundness acceptance contract

The verification surface is heuristic: sampling, float64 rounding and finite windows mean that an open-ended search for counterexamples never runs dry. The verifier is therefore judged against this contract, not against "no conceivable counterexample". A change that weakens a property below changes this subsection first.

**Properties.**

1. **C1 Asymmetry: no sampled check may fail.** A false Refuted and a false Checked or Proved are defects; Unverified is always an acceptable verdict. A `fail`, and so a Refuted verdict, comes only from (a) an exact-rational contradiction (`rational.ts`, `poly.ts`), (b) disjoint `evalInterval` enclosures at a point (3.8), or (c) a structural contradiction: a claimed root or an all-reals probe where F is not finite because of a domain error or a pole proved exactly (never an overflow, and never a candidate pole the exact prover of 3.8 cannot prove, which is `unresolved`: revision ruling 31), a value claimed where the expression is undefined, or a claim that is not well formed. A sampled or float mismatch of any size resolves to skipped `inconclusive` (or `unstable`, `insufficient-samples`, `domain-mismatch`), hence Unverified. A sampled pass at clean samples inside its tolerance remains evidence, the meaning of Checked, and its receipt states the range it covers (P5); only a sampled fail is excluded. For a root, Checked means the float evidence locates a root at the claim (revision rulings 36 to 38): a residual small only against large cancelling terms, or zero only because floats cannot see F, locates nothing, so a residual pass also needs an enclosure that holds 0 (3.6.1 steps 3 and 4) and, for a claimed root, a certified sign change of a continuous F across the claim unless F encloses to the exact-zero slack (step 4 (ii), controller ruling 76), an all-reals claim is also probed far from the origin, and a non-real claim is a member only by its exact root-disk radius. Revision ruling 34 applies this to `roots.signScan`: its non-polynomial outcomes are sampled evidence over the stated window and 2001 points, while a polynomial pass of it is a certificate (3.6.1 step 7, controller ruling 59). Revision ruling 35: a claim certifiably not a root is Refuted even when a true root lies a few thousand ulps away and F peaks at the claim (3.6.1 step 4 (iv)); C1 forbids false refutations, and this one is true.
2. **C2 A Refuted verdict requires a witness that reproduces** by one of the three routes of C1: re-evaluated in `rational.ts` it gives the exact contradiction; re-evaluated with `evalInterval` it gives disjoint enclosures (for a `bracket` witness, enclosures at both ends that exclude 0 with opposite signs over a cell on which F is certified continuous: every node's enclosure over the cell is finite, F calls none of the discontinuous functions, and no `^` has base and exponent enclosures that both hold 0 unless the exponent's is a single point, 3.6.1 step 7 (a), controller rulings 34 and 57; for a definite-integral `bound` or `value` witness, the Riemann enclosure of 3.6.3 excluding the claim); or the structural fact holds at the witness point. Where a check compares against a float tolerance, a discrepancy above 1e3 times that tolerance is a precondition for attempting the interval contradiction, never a sufficient ground to fail (3.7). P1 is the type-level half of this property; `verdict.test.ts` re-evaluates every witness by its route.
3. **C3 Proved is earned only by exact rational or interval certificates** (the six routes listed under 3.3), never by sampling. `roots.finite` (exact) certifies only `roots.wellFormed`, never that a value is a root.
4. **C4 Fixture tables are the acceptance.** Every counterexample raised against this design appears in the slice tests as a must-earn, never-refuted, never-checked or withheld row; the table below collects them. A counterexample found later is fixed by adding its row here and in the named test file, and making it pass.
5. **C5 The golden corpus ratchet (S5) only improves.** A corpus row may leave Unverified or Refuted only by becoming right; a change that turns a Proved or Checked corpus row into Refuted fails CI (`corpus.test.ts` reports it as a `regression`, 6.5). Lowering a case's `expect` or deleting a case also fails CI unless the expect floor file records an issue for it (`corpus/expect-floor.json`, 6.5).

**Accepted limitations in 2.0** (stated to users in the receipt wording where they apply):
- Convergent improper integrals are Unverified (3.6.3; receipts for them are 2.1, 7.1).
- A limit claimed as 0 is checked only down to the size of the last usable sample; a smaller nonzero limit is not told apart from 0, and the receipt line says so (`limit.sequences`, 3.6.3).
- A limit that is not a rational-function limit is Checked from samples with 10^-10 ≤ abs(x − p) < 1 (10 ≤ abs(x) < 10^11 at ±∞). Behaviour beyond that range, e.g. e^x/(x + 10^-20) at 0 claimed DNE, can be Checked wrongly; the receipt states the range (`limit.sequences`, 3.6.3). Rational-function limits are decided exactly (`limit.rational`).
- A sampled quadrature pass (Checked) can miss a feature narrower than a panel (a spike of width 10^-7 inside one of the 32 Gauss-Legendre panels and one of the 4000 scan panels); the receipt states the panel count (`definite.quadrature`, 3.6.3).
- A wrong derivative or antiderivative that is not a polynomial identity is never Refuted: the dual-number checks have no interval enclosure in 2.0, so a mismatch leaves the receipt Unverified (3.6.2, 3.6.3).
- `value.exactRational` passes any claim inside the outward-rounded enclosure I of the tree (3.6.2), so a claim a correctly rounded float evaluation would not give can read Proved; the Value view then displays the exact q (3.9.3), never the claim: `(10^20 + 1) - 10^20` claimed 5000 reads Proved and shows 1.
- An input with a numeric literal the float cannot hold (one whose decimal is not the shortest round-trip decimal of its float, such as `10000000000000001` or `2.0000000000000001`, or a radix literal such as `0x20000000000001`; 3.6.2) is Unverified whole: every check of its receipt is skipped `unsupported` in all five verifiers of 3.6.1 and 3.6.2, so a true answer to such an input reads Unverified until literals are read from the text (S4). The rule's other accepted cost (ruling 115): an exact input it calls inexact (a constant pasted with more digits than its float prints, a 17-digit print, `1.0x5`, any radix literal or any text with a quote) reads Unverified too.
- The sampled checks `graph.samples`, `graph.relationSigns` and `derivative.dualNumber` count a sample only where its interval enclosure localizes it (3.6.2; ruling 116, with the acceptance contract of each check, ruling 120), so a graph, relation or derivative whose enclosure is wide at a sample (interval dependency) or whose float evaluation absorbs or cancels a term (`x + 10^20 - 10^20`, `10^12 + sin(x)`, `x*10^20 - x*10^20 + sin(x)`) reads Unverified even when it is right, and the Line shows no such view for it. A discrepancy below a check's band reads Checked: `graph.samples` counts a plotted value within W = 10^3·tol·max(1, abs(lo), abs(hi)) of the enclosure [lo, hi] of f at x, so within 2W of the true value, about 2e-6·max(1, abs(v)) at the default tolerance (`10^-7*sin(x + 10^20 - 10^20)` drawn as 0 reads Checked), and `derivative.dualNumber` holds the dual derivative and the claim's value within the same band of an enclosure of a secant slope, which differs from f'(x) by a term in h^2 that the check does not bound (the term scale never widens a pass: `graph.samples` and `derivative.dualNumber` keep `approxEqual` with the term scale beside the band test, where it can only refuse a sample, while `graph.relationSigns` has none, rulings 122 and 124).
- A false claim that an integral diverges is refuted only when the integrand is bounded on [a, b] (a finite Riemann enclosure); a false `diverges` claim for an unbounded integrand with a finite integral stays Unverified (3.6.3).
- Roots outside the scan window of a non-polynomial equation are not certified absent: such claims are `some` claims, labelled "Solutions found" (3.6.1, P15).
- Expressions with more than 3 variables skip the exact witness search (3.8); their exact checks are skipped `inconclusive` when the normal forms differ.
- A displayed multiplicity is certified only for polynomial equations (3.6.1); otherwise none is shown.
- A claim within h of a true root can still be refuted by `roots.substitute` (iv) when the cell [r − h, r + h] also holds a pole beside the root and F is largest in absolute value at the claim (controller rulings 36 and 41). Example: `1/(x-1) = 2*10^9` at 1 + 2^−52, where abs(F) = 4.5e15 at the claim, the root 1 + 5e-10 is within h = 1e-9 and the pole 1 is too. Likewise a domain gap strictly inside the cell with F defined at both ends and largest at the claim (controller ruling 39 spares only a domain edge, where one end is undefined). Likewise an enclosure made unbounded by interval dependency alone when F also peaks at the claim (a steep bump over a denominator that never vanishes): `(x - 10000.0000001)*(3*10^9 + 1/((x - 10000)*(x - 10000) + 10^-13)) = 0` at 10000, 1e-7 from its root with h = 1e-5, is refuted, while the same claim written with `(x - 10000)^2` is Checked.
- An all-reals claim that is not a polynomial identity is Checked from the 24 seeded points on the window and the 16 far points ±10^k; a claim false only between them, or false only by less than float64 resolution (a saturated `tanh`, `erf` or `atan`, an absorbed term), can be Checked wrongly; the receipt states the points (`roots.allRealsProbe`, 3.6.1 step 3; orchestrator ruling 40). A sampled pass stays evidence, the meaning of Checked (C1). Examples, hand-built only (the solver never claims all reals for a function of the variable): `tanh(x - 30)^2 = 1` and `10^-280*(x^2+1)^33 + 1 - 1 = 0`, each claimed all reals, read Checked. Float64 resolution: step 3 passes a probe when F is zero within its float64 enclosure there, so a difference below about 1e-15 times the term scale is not seen at a probe; a variable-free F is never passed by sampling (orchestrator ruling 42, row 63), so such a difference can reach Checked only through a function of the variable. The S3 and S4 identity slices decide saturating and large-magnitude points by an exact or symbolic route (row 61 already routes there).

**The fixture table (C4).** "Never refuted" and "never checked" rows may land on any other verdict; Unverified always satisfies them (C1). Every "refuted" row names the route that reaches it (exact, interval or structural, C1).

| # | Row | Input and claim | Required verdict | Slice: test file |
|---|---|---|---|---|
| 1 | Double root from the solver | `x^3 - 4x^2 + 5x - 2 = 0`, set {1.000000001379327, 2}, complete | proved, the double root displayed as 1.000000; never refuted | S1: `roots.test.ts` |
| 2 | Double root from the solver | `x^3 - 3x + 2 = 0`, set {−2, 1.0000000045317594}, complete | proved; never refuted | S1: `roots.test.ts` |
| 3 | Triple root from the solver | `x^4 + 21x^3 + 165x^2 + 575x + 750 = 0` ((x + 5)³(x + 6)), set {−4.999929508921385, −6}, complete; and property (f): `solve()` on every expanded (x − r)³(x − s) = 0 | proved, the triple root displayed as −5.00 (3 certified digits); never refuted by `roots.exactIsolation` or `roots.substitute` | S1: `roots.test.ts`, `roots.property.test.ts` |
| 4 | Pole claimed as a root | `tan(x) = 0`, set {−π/2, π/2}, some | refuted by `roots.substitute` (interval: the enclosure of F at the claim excludes 0); never checked | S1: `roots.test.ts` |
| 5 | Pole beside a missing root | `1/(x - 0.005) = 0`, none | never refuted | S1: `roots.test.ts` |
| 6 | Exact certificate against a numeric near-zero | `x^2 + 1e-10 = 0`, the solver's complex pair, complete | checked; never refuted | S1: `roots.test.ts` |
| 7 | All-reals claim with a domain gap | `sqrt(x)^2 = x`, allReals | refuted by `roots.allRealsProbe` (structural: a domain error at a negative probe) | S1: `roots.test.ts` |
| 8 | Multiplicity display | `(x-1)^2(x-2) = 0` expanded, claim 1 with multiplicity 2, then 1, then 3 | multiplicity 2 shown; 1 and 3 omitted (`certifiedRoots`) | S1: `roots.test.ts` |
| 9 | No absolute tolerance floor | `approxEqual(Math.sin(1e-10), 0, 1e-9, 1e-10)` | false | S1: `probe.test.ts` |
| 10 | Domain mismatch | `sqrt(x)` against `sqrt(-x)`; `ln(x)` against `ln(x)` | skipped `domain-mismatch`, never fail; pass | S4: `identity.test.ts` |
| 11 | Shared rounding | `sqrt(10^16+1) - 10^8` claimed 0 | never checked | S3: `views.test.ts` |
| 12 | Small true value | `sin(10^-10)` claimed 0 | refuted by `value.dualEvaluation` (interval: the enclosure of sin(10^-10) excludes 0); never checked | S3: `views.test.ts` |
| 13 | Undefined special angle | `tan(90)` in DEG claimed 16331239353195370, and claimed Infinity | refuted by `value.specialAngle` (structural: tan is undefined at 90°) | S3: `views.test.ts` |
| 14 | Point constant at a pole | `csc(pi)`, `cot(pi)`, `1/sin(pi)` in RAD, claimed the engine's value | never checked | S3: `views.test.ts` |
| 15 | Special angles that are 0 | `sin(180)` and `cos(90)` in DEG, `sin(pi)` in RAD | proved, displayed 0 | S3: `views.test.ts` |
| 16 | Float-folded literals | d/dx `0.1*x^3 + 0.2*x^3` through `differentiate` then `simplify` | checked; never refuted | S3: `views.test.ts` |
| 17 | Small derivative | d/dx `10^-10*x^2` claimed 0 | refuted by `derivative.polynomialIdentity` (exact; witness x = 5001, the first integer where the exact difference exceeds 1e-6) | S3: `views.test.ts` |
| 18 | Dual power rule | d/dx `sin(x)^2` claimed `2*sin(x)*cos(x)`; the kernel values at x = −1 and of `x^3` at −2 | checked; kernel values exact (3.8) | S3: `views.test.ts`; S1: `interp.test.ts` |
| 19 | Printer precedence | 200 random ASTs `a`: `verifyIdentity(formatAst(a), astToString(a), { equal: true })`; the `astToLatex` table of 3.9.3 | never refuted; table pinned | S3: `views.test.ts` |
| 20 | Common domain of an antiderivative | ∫ 1/x dx = ln(x) | checked | S4: `calculus.test.ts` |
| 21 | Tiny definite integral | ∫ from 0 to 10^-4 of x dx = 0 | refuted by `definite.quadrature` (interval: the Riemann enclosure 5e-9 ± 1.3e-12 excludes 0) | S4: `calculus.test.ts` |
| 22 | Large but bounded integrand | ∫ from 0 to 100 of x^5 dx = 1e12/6 | checked | S4: `calculus.test.ts` |
| 23 | Large but bounded integrand | ∫ from 0 to 20 of e^x dx = e^20 − 1 | checked | S4: `calculus.test.ts` |
| 24 | Convergent improper integral | ∫ from 0 to 1 of 10^7/sqrt(x) dx = 2·10^7; ∫ from −1 to 1 of 1/sqrt(abs(x)) dx = 4 | unverified; never refuted | S4: `calculus.test.ts` |
| 25 | Logarithmic divergence | ∫ from 0 to 1 of 1/x dx = 5 | refuted by `definite.quadrature` (interval: the Riemann enclosure's lower bound is about 8.87); never checked | S4: `calculus.test.ts` |
| 26 | Absorption in a limit | lim x→+∞ of (1 + 1/x^2)^(x^2) = e | never refuted | S4: `calculus.test.ts` |
| 27 | Absorption in a limit | lim x→0 of ln(1 + x^3)/x^3 = 1 | never refuted | S4: `calculus.test.ts` |
| 28 | One side converges, one diverges | lim x→0 of e^(1/x) = DNE | never refuted | S4: `calculus.test.ts` |
| 29 | Cancellation in a limit | lim x→0 of (1 − cos(x))/x^2 = 1/2 | never refuted | S4: `calculus.test.ts` |
| 30 | Oscillation | lim x→0 of sin(pi/x) = 0; lim x→+∞ of sin(2*pi*x) = 0 | never checked | S4: `calculus.test.ts` |
| 31 | Zero-limit scale (accepted limitation) | lim x→0+ of sin(x) + 10^-8 claimed 0; lim x→0+ of x + 10^-8 claimed 0 | the first never refuted, a pass carrying the `lineZero` scale line; the second refuted by `limit.rational` (exact: the limit is 10^-8) | S4: `calculus.test.ts` |
| 32 | Multivariate witness | factor of `2*a + 4` (variable x) claimed `2*(x + 2)` (me-symbolic-06) | refuted by `factor.polynomialIdentity` (exact) | S4: `identity.test.ts` |
| 33 | Domain-dependent identity | `ln(x^2) ?= 2*ln(x)` | never checked equal | S4: `identity.test.ts` |
| 34 | Cancellation hiding a difference | `(sin(x)+10^10)^2 - 10^20 ?= sin(x)^2 + 2*10^10*sin(x)` | withheld (`equal: null`) | S4: `identity.test.ts` |
| 35 | Float-literal polynomial in the Exact view | `(x+0.1)^2` | withheld (`run` returns null) | S4: `views.test.ts` |
| 36 | Limit hidden beyond the sample range | lim x→+∞ of 10^20/(x + 10^20) = 0 (the samples at k = 8, 9, 10 read 0.999999999997, 0.99999999997, 0.9999999997) | proved by `limit.rational`; never refuted | S4: `calculus.test.ts` |
| 37 | Pole moved off the point | lim x→0 of 1/(x + 10^-20) = 10^20 (at k = 10 the sides read about −3.3e9 and +3.3e9) | proved by `limit.rational`; never refuted | S4: `calculus.test.ts` |
| 38 | Spike narrower than a panel | ∫ from 0 to 1 of 1 + 10^8·e^(−((x − 0.3001234)/10^-7)^2) dx = 18.72 (the true value; Q16 = Q32 = 1.0) | never refuted (the Riemann enclosure contains 18.72) | S4: `calculus.test.ts` |
| 39 | Bounded spike read as a pole | ∫ from −1 to 1 of 1/(x^2 + 10^-20) dx = π·10^10 | never refuted (a finite Riemann enclosure vetoes the diverging result); the same integral claimed `diverges` is refuted by `definite.divergence` (interval: the enclosure is finite) | S4: `calculus.test.ts` |
| 40 | Rounding above the 1e3 margin | `sin((x + 10^11) - 10^11) = sin(x)`, allReals (rounding up to 7.6e-6 against a 1e3-times tolerance of 2e-6) | never refuted (the enclosures overlap) | S1: `roots.test.ts` |
| 41 | Displayed digits across a rounding boundary | `(x - 2.00052)^3 = 0`, set {2.000496}, complete | proved, displayed 2.00 (the bracket's ends round to 2.000 and 2.001 at four digits); `roots.substitute` is skipped `inconclusive` (abs(F) = T = 1.4e-14 is above the pass tolerance 1e-9·T, revision ruling 30), so `roots.exactIsolation` alone decides `roots.members` | S1: `roots.test.ts` |
| 42 | No root-residual floor (revision ruling 30) | `exp(-x) = 0`, set {30, 1000}, some (at 30, abs(F) = T = 9.4e-14; at 1000, F is 0 only because exp(−1000) underflowed); `exp(-x-30) = 0`, allReals (abs(F) = T below 1e-9 at every window probe; since controller ruling 79 refuted at the far probe −100, F = exp(70)); `exp(-1000*x^2) + 1 = 1`, set {1}, some (F = 0 and T = 2, but exp underflowed) | never checked: the set claims are unverified (`roots.substitute` skipped `inconclusive`); the allReals claim is refuted by `roots.allRealsProbe` (interval) at the far probe −100 (controller ruling 79) | S1: `roots.test.ts` |
| 43 | Float divisor of exactly 0 that is not a pole (revision ruling 31) | `1/((x + 10^-17) - x) = 0` at 1, `1/(sqrt(x^2+1) - 1) = 0` at 1e-9, `1/ln(1 + exp(-1/x^2)) = 0` at 0.1, each claimed as a some set: the float divisor is exactly 0, the true divisor is not | never refuted (`nonFiniteCause` gives `unresolved`, so the claim is undecided); `1/(x-1) = 0` claimed {1} stays refuted (structural: the pole is proved exactly) | S1: `interp.test.ts`, `roots.test.ts` |
| 44 | A sign change across a jump (controller ruling 34) | `floor(x) - 0.5 = 0`, set {1}, some; `abs(x-1)/(x-1) = 0`, set {1.0000000000000002}, some (also `round(x) - 0.5` at 0.5, `ceil(x) - 0.5` at 0, `x % 1 - 0.5` at 0.5 (only the `%` guard of the certificate refuses its sign change; without it the claim reads checked, review q-code F8), `(x-1)/abs(x-1)`, `sqrt((x-1)^2)/(x-1) + (x-1)` and `atan(1/(x-1)) + 2*(x-1)` at 1.0000000000000002); `atan(1/(x-1)) + 2*(x-1) = 0`, none | the set claims never checked (rule (iii) needs the continuity certificate; `abs(x-1)/(x-1)` and the two other quotients by x − 1 are never checked either: F is about ±1 at the claim and at r + h alike, so it does not peak at the claim and (iv) leaves them undecided, controller ruling 41); the `none` claim never refuted (`roots.signScan` (a) needs the same certificate) | S1: `roots.test.ts` |
| 45 | Rounding that hides a residual (controller ruling 35) | `2*(x + 10^20 - 10^20) = 0`, set {5000}, some; `sin(x + 10^20 - 10^20) = 0`, set {3}, some, and allReals; `exp(x + 10^20 - 10^20) = 1`, allReals (each rounds to F = 0, but the point enclosure is wide) | never checked (a pass needs the point enclosure within the pass tolerance); since revision ruling 37 the `exp` allReals claim is refuted by `roots.allRealsProbe` at the far abscissa −10^6 (interval: F rounds to −1 there and its enclosure excludes 0; exp(x) = 1 holds only at 0) | S1: `roots.test.ts` |
| 46 | A solver root next to a true root (controller ruling 36) | `sin(10^10*x) = 0`, set {−9.499999999227446}, some (3.1e-13 from a root; abs(F) = 0.0031 is above the 1e3 bar); `x^2 = 2`, set {1.41422}, some | the first never refuted (the enclosure over [r − h, r + h] contains 0); the second unverified: (iv) fails it, `roots.exactIsolation` passes at j = 4, and rule 1a re-emits the fail as `unstable` | S1: `roots.test.ts` |
| 47 | A term sum that overflows (controller ruling 37) | `1.7e308*x - 1.7e308*x + 5 = 0`, set {1}, some (F = 5, T = Infinity) | never checked (a non-finite pass tolerance is no evidence) | S1: `roots.test.ts` |
| 48 | A real-axis scan of non-real claims (controller ruling 56) | `x^26 + 1 = 0`, set {i, −i} and set {i}, complete | unverified (`roots.signScan` skipped `unsupported`); never checked. `x^26 + 1 = 0`, none, stays checked | S1: `roots.test.ts` |
| 49 | The jump of `^` at 0^0 (controller ruling 57) | `x + 0^abs(x) = 0` and `0^(x^2) + x = 0`, set {0}, some; `0^x = 0.5`, `0^abs(x) = 0.5` and `((abs(x) - x)^2)^abs(x) = 0.5`, none | unverified; never checked, never refuted | S1: `roots.test.ts` |
| 50 | A float-noise sign change (controller ruling 58) | `(1 - cos(x))/x^2 = 0.50001`, set {0.000001007437}; `(sin(x)^2 + cos(x)^2 - 1)/10^-16 = 0.3` and `ln(sin(x)^2 + cos(x)^2) = 10^-20`, set {3.0326250000000003}; each some | unverified; never checked | S1: `roots.test.ts` |
| 51 | An uncertified polynomial scan cell (controller ruling 59) | `(x-0.2990)*(x-0.2992)*(x-0.2994)*(x^24+0.5) = 0`, set {0.2992} and set {0.299}, complete; `10^6*(x-0.3001)*(x-0.3004)*(x^24+0.5) = 0`, none; `10^6*(x-0.3001)*(x-0.3004)*(x+1)*(x^24+0.5) = 0`, set {−1}, complete | unverified (`roots.signScan` skipped `inconclusive`); never checked | S1: `roots.test.ts` |
| 52 | Close roots merged beside a multiple root (controller ruling 60) | `(x-1)*(x-1.0000000001)*(x+5)^3*(x+5.0003) = 0`, set {1, 1.0000000001, −4.999929508921385, −5.0003}, complete | unverified; never refuted | S1: `roots.test.ts` |
| 53 | A real root claimed with a negligible imaginary part (controller ruling 61) | `(x - 1)*(x^2 + 1) = 0`, set {1 + 1e-20·i, i, −i}; `x^2 - 1 = 0`, set {1 + 1e-17·i, −1}; each complete | unverified; never refuted | S1: `roots.test.ts` |
| 54 | A non-real claim far from its root (controller ruling 62) | `((x-3)^2+1)^6 = 0`, set {3.5 + i, 3.5 − i}; `((x-10)^2+1)^4 = 0`, set {10.5 + i, 10 − i}; each complete | unverified; never checked | S1: `roots.test.ts` |
| 55 | A numeric pass whose exact check lost to the budget (controller ruling 63) | `x^2 = 2`, set {1.4142135623730951}, some, with the clock out of budget before step 5 (rule (ii) passes by a certified sign change; proved without the budget). `x^3 - 3*x^2 + 3*x - 1 = 0` {1.001} and `x + 10^9 = 10^9 + 1` {2} passed step 4 by the term scale until revision ruling 36 (a), and `x^2 + 0.1 - 0.1 + 10^-18 = 0` {0} until controller ruling 76; step 4 now leaves them undecided, so there is nothing to re-emit | unverified; never checked | S1: `roots.test.ts` |
| 56 | More claims than the cap (controller ruling 65) | 2000 claims of `x^2 - 2 = 0` and of `sin(x) = 2`; 130000 claims of `sin(x) = 2`, complete | unverified, every step after `roots.finite` skipped `too-large`; never throws | S1: `roots.test.ts` |
| 57 | A residual that locates no root (revision ruling 36) | `sin(x) + 10^9 = 10^9`, set {0.5}; `tanh(x) = 1`, `solve()`'s 17 values from 25.8 to 2.4e8; `sin(x) + 10^20 - 10^20 = 0`, set {0.5} and set {3}; each some; `x^25 - 1.000000000025 + 17500000 - 17500000 = 0`, set {0.999}, complete; `sin(x) + 10^9 - sin(x) = 10^9 + 10^-3`, allReals | unverified; never checked (`roots.substitute` and `roots.allRealsProbe` skipped `inconclusive`: an enclosure that excludes 0, or no certified sign change of F across r ± h(r), controller rulings 76 and 80); `x - sin(x) = 0` and `sin(x) = 0` at 0, and `x^2 = 2` and `sin(x) = 0` at their float roots, stay checked or proved; `cos(x) = 1` at 0 reads unverified (controller ruling 76: no sign change about its double root) | S1: `roots.test.ts` |
| 58 | An identity that fails far from the window (revision ruling 37) | `abs(x-100) + x - 100 = 0`, allReals (true for x ≤ 100; every window probe lies in [−5, 5]) | refuted by `roots.allRealsProbe` (interval: at the far abscissa 1000, F = 1800 and its enclosure excludes 0); `(x+1)^2 = x^2 + 2x + 1` stays proved and `sin(x)^2 + cos(x)^2 = 1` stays checked, allReals | S1: `roots.test.ts` |
| 59 | A non-real claim near, but not at, a root (revision ruling 38) | `(x - 10^6)^2 + 1 = 0`, set {1000000.4 + i, 1000000 − i}, complete, and set {1000050 + i}, some; `x^2 + 1 = 0`, set {10^-6 + i, −i}, complete | unverified (`roots.substitute` skipped `inconclusive`: the root disks, of radius 0.76, 50 and 2e-6, exceed 1e-9·max(1, abs(z))); never refuted; `x^2 + 1 = 0` {i, −i} and `x^2 + 1e-10 = 0` at the solver's pair stay checked | S1: `roots.test.ts` |
| 60 | An allReals claim false only where F is large or overflows (controller ruling 79; review C1 and M1) | `10^9*abs(x-100) + 10^9*x - 10^11 = 0` and `abs(x-100)^5 + (x-100)*abs(x-100)^4 = 0`, allReals | refuted at 1000 (a certified non-zero fails at any finite magnitude). `exp(abs(x-100)) - exp(100-x) = 0` (every far probe above 100 overflows and is dropped) and `abs(x - 10^16) + x - 10^16 = 0` (its breakpoint lies beyond ±10^15, the reach of revision ruling 37) are not refuted, but controller ruling 81 closed their false Checked: both read unverified, `roots.allRealsProbe` skipped `inconclusive` (their enclosures at the far abscissae exceed the absolute tolerance) | S1: `roots.test.ts` (the refuted rows) |
| 61 | True identities the far abscissae leave unverified (controller rulings 81 and 82; review I3 and N3) | an identity reads Unverified when the point enclosure of F at some far abscissa (±10^k) exceeds the absolute tolerance of controller ruling 81 (1e-9·min(1, T)); x encloses to about ±0.125 at 10^15 and x^2 to about ±1e14 there, so identities whose enclosures stay tight at the far abscissae and whose F is total by construction (`exp(x)*exp(-x) = 1`, `abs(x) - abs(-x) = 0`) stay checked; since orchestrator ruling 41 a true identity with a domain-restricting node reads Unverified whatever its enclosures (`log(exp(x)) = x`, `sin(x)/cos(x) = tan(x)`, `x^2/x^2 = 1`: `roots.allRealsProbe` skipped `inconclusive`), while `sqrt(x^2) = abs(x)`, `x*sin(x)^2 + x*cos(x)^2 = x`, `sqrt(x^2+1)^2 = x^2+1`, `abs(x*2) = 2*abs(x)` and the listed trig/exp identities read Unverified (re-run 2026-11-17, each `roots.allRealsProbe` skipped `inconclusive`): `sqrt(x^2) = abs(x)`, `abs(x)^2 = x^2`, `cbrt(x)^3 = x`, `sqrt(x^4) = x^2`, `cosh(x) - sinh(x) = exp(-x)`, `exp(log(x^2+1)) = x^2 + 1`, `cosh(x)^2 - sinh(x)^2 = 1`, `10^40*(sin(x)^2 + cos(x)^2 - 1) = 0` (their enclosures at the far abscissae exceed the absolute tolerance of controller ruling 81), and `sin(2*x) = 2*sin(x)*cos(x)`, `cos(x)^2 - sin(x)^2 = cos(2*x)`, `sin(x + pi) = -sin(x)`, `tan(atan(x)) = x` (interval trig is wide at 10^12 and 10^15), `exp(x)^2 = exp(2*x)`, `sqrt(exp(x)) = exp(x/2)` (exp underflows at −10^3 and below); bounded identities such as `sin(x)^2 + cos(x)^2 = 1` stay checked. Routed to the S3/S4 identity slices: their identity probes must decide large-magnitude points by an exact or symbolic route; the float far probes cannot | unverified; never refuted; polynomial identities stay proved by `roots.identicallyZero` | S1: `roots.test.ts` (`sin(2*x) = 2*sin(x)*cos(x)` and `exp(x)^2 = exp(2*x)`; "asserts row 61 as it reads after ruling 41") |
| 62 | An all-reals claim undefined where no probe lands (orchestrator rulings 41 and 48; review U1, re-review M2) | `(1/x)^0 = 1`, `(x^(-1))^0 = 1`, `0/(1/x) = 0`, `x/x = 1`, `tan(x)*cos(x) - sin(x) = 0`, `0^(abs(x) - 0^abs(x)) = 0`, `0^(x^2 - 0^(x^2)) = 0`, allReals (each is undefined on a set of measure zero that no probe reaches; the last two at 0 only, where the exponent is −1) | never checked: unverified, `roots.allRealsProbe` skipped `inconclusive` (F is not total by construction, 3.6.1 step 3); `sin(x)^2 + cos(x)^2 = 1`, `exp(x)*exp(-x) = 1`, `abs(x) - abs(-x) = 0` and `2^x*2^(-x) = 1` stay checked; rows 7, 45, 58 and 60 keep their refuted verdicts. The producer no longer emits the claim: `solveWithSteps` answers the empty incomplete set for `(1/x)^0 = 1`, `(x^(-1))^0 = 1`, `0*x^(-1) = 0`, `0/(1/x) = 0` and `(x/x)^0 = 1` (orchestrator ruling 43 (a)), while `0*x = 0` and `x^0 = 1` stay allReals, proved | S1: `roots.test.ts`; `symbolic/step-solver.paths.test.ts` (producer) |
| 63 | A variable-free F decided only by sampling (orchestrator ruling 42; review U2) | `pi + 10^-15 = pi`, `sqrt(2)^2 = 2`, `pi = 3.141592653589793`, allReals (24 evaluations of one constant are one evaluation, and an enclosure that holds 0 does not show the constant is 0) | never checked: unverified, `roots.allRealsProbe` skipped `inconclusive` (step 2 neither passed nor failed); `1/3 = 1/3` and `0*x = 0` stay proved by `roots.identicallyZero`. The producer no longer emits the claim: an inexact polynomial that is 0 within rounding makes no claim, so `solve` and `solveWithSteps` answer the empty incomplete set for `pi + 10^-15 = pi`, `sqrt(2) = 1.4142135623730951`, `pi = 3.141592653589793`, `e = 2.718281828459045` and `sqrt(2)^2 = 2` (orchestrator ruling 43 (b)), and `solveWithSteps` shows the localized step `linear.undecided` ("Leave the equation undecided") only when the variable cancels; `10^-300*x + 10^300 = 0`, whose root 1e600 is no float, shows no such step and answers the same empty incomplete set (orchestrator ruling 49) | S1: `roots.test.ts`; `solver/solve.test.ts`, `symbolic/step-solver.paths.test.ts` (producer) |
| 64 | An exact-zero numerator over a divisor touching 0 (orchestrator ruling 44; review F1 of the members lens) | `0/x^2 + x = 0`, none, and set {}, complete; `0/(x-1)^2 + x - 1 = 0`, none; `0/abs(x) + exp(x) - 1 = 0`, set {7.783745890945912e-17}, some; `0/abs(x) + x = 0`, set {5e-324} and set {1e-12}, some (0/0 can occur on a cell where the numerator and divisor enclosures both hold 0, so the quotient encloses to the whole line, `divI`, 3.8) | the `none` claims and the empty complete set never refuted: unverified, `roots.signScan` skipped `inconclusive` (each was refuted); the some sets never checked: unverified, `roots.substitute` skipped `inconclusive` (each was checked) | S1: `interp.test.ts`, `roots.test.ts` |

## 3. Engine contracts

### 3.1 File layout: `packages/math-engine/src/verify/`

| File | Slice | Purpose |
|---|---|---|
| `index.ts` | S1 (grows in S3 and S4) | Public barrel. Exports the types in 3.4 and the claim types of 3.6 (`RootClaim`, `RootsClaim`, `DefiniteClaim`, `LimitPointArg`, `LimitClaim`, `IdentityClaim`), `combineVerdict`, every `verify*` function, `decideIdentity`, `rootsClaimFromSolveResult`, `claimKindLabel`, `limitPointArg`, `limitClaimFromResult`, `definiteClaimFromNumber`, `formatAst`, `VERDICTS`, `OPERATIONS`, `WITNESS_KINDS`, `CHECK_IDS`, `OBLIGATION_IDS`, `SKIP_REASONS`, `ASSUMPTION_IDS`. Each name lands with the slice that adds it. Nothing else. |
| `types.ts` | S1 | All exported types and id lists (3.4). Ids for later slices are appended by those slices. |
| `verdict.ts` | S1 | `combineVerdict` (3.5). |
| `probe.ts` | S1 | Seeded probe generation, tolerance comparison, clean-sample accounting (3.7). |
| `format.ts` | S1 | `formatNumber`, `formatRational`: plain strings for params and witnesses (P9). Own code, not `formatTraceNumber`. Also `formatAst(ast: ExpressionNode): string`, a plain-text printer written in `verify/`: minimal parentheses by precedence, `^` right-associative, `name(args)` for calls, `formatNumber` for constants; only the root relation prints `=`, and a relation nested in an operand, a function argument or another relation prints `==`, so the printed text parses back (`parse` rejects a nested `=`): `(x == 1) + 2 = 3` prints unchanged. It is used for `Receipt.readAs`, the claim text and `deriveSeed`. It is not `formatTraceNumber`, `astToString` or `astToLatex` (those live in `symbolic/`, fenced by P2). Tests: `parse(formatAst(parse(s)))` is structurally equal to `parse(s)` for every fixture and table input, and a snapshot pins `formatAst` output, because seeds depend on it. |
| `interp.ts` | S1 | Independent float64 interpreter over `ExpressionNode`, with `angleUnit`, plus forward-mode dual numbers for derivatives and outward-rounded interval evaluation (3.8). |
| `rational.ts` | S1 | Exact BigInt rationals (3.8). |
| `poly.ts` | S1 | Sparse multivariate polynomials over rationals, AST to polynomial, univariate Sturm sequences, real-root counting, polynomial gcd and the exact witness search (3.8). |
| `roots.ts` | S1 | `verifyRoots`, `rootsClaimFromSolveResult`, `claimKindLabel` (3.6). |
| `outcome.ts` | S3 | Shared check outcomes (ruling 95): `CheckSpec`, the `passed`, `failed` and `skipped` builders, `RAN_REASONS`, `ran`, `reemitAfterBudget` (P6). |
| `scope.ts` | S3 | Shared scope helpers (ruling 95): `chainTerms`, `TRIG_FUNCTIONS`, `LOG_FUNCTIONS`, `NON_ANALYTIC_FUNCTIONS`, `baseAssumptions`, `toAssumptions`. |
| `entry.ts` | S3 | Shared verifier entry (ruling 95): `isPlainVariable`, `MAX_TOLERANCE`, `isValidTolerance`, `isValidWindow`, `DEFAULT_TOLERANCE`, `toleranceOf`, `toleranceParam`, `startVerifierBudget`, `literalsAreExact` (rulings 110 a, 112, 113), `inexactLiteralsReceipt` (ruling 111). |
| `fixtures/audit-2026-11-16.ts` | S1 | The "must refute" list: wrong outputs from the audit, each tagged with its audit id (6.1). Grows in S3 and S4. |
| `fixtures/receipts.ts` | S1 | `S1_FIXTURE_CALLS` (the S1 rows of the 3.6.1 expected-results table and of 2.1 that the cross-cutting tests share), `s1FixtureReceipts`, `isRootsClaim`, and `witnessReproduces`, the route-by-route witness re-evaluation of C2. Test support, imported only by tests. |
| `fixtures/must-refute.test.ts` | S1 | Runs every `MUST_REFUTE` row and the P1 witness sweep: each refuted row's named deciding check fails with a witness that `witnessReproduces` re-evaluates. |
| `evaluation.ts` | S3 | `verifyEvaluation`, special-angle table. |
| `graph.ts` | S3 | `verifyGraphSamples`, `verifyRelationSamples`. |
| `calculus.ts` | S3 (derivative), S4 (rest) | `verifyDerivative` (S3); `verifyAntiderivative`, `verifyDefiniteIntegral`, `verifyLimit` and the claim adapters `limitPointArg`, `limitClaimFromResult`, `definiteClaimFromNumber` (S4, 6.4). |
| `quadrature.ts` | S4 | Composite Gauss-Legendre and singularity scan; independent of `symbolic/integrate-numerical.ts`. |
| `identity.ts` | S4 | `verifyIdentity`, `decideIdentity` (Check and Exact views), `verifyFactorization`. |
| `corpus/template-sources.ts` | S4 | `TEMPLATE_SOURCES`: the source function of every template whose canonical answer is an expression (6.4). Exempt from the import fence like the rest of `corpus/`. |
| `corpus/cases.ts`, `corpus/run.ts`, `corpus/expect-floor.json` | S5 | Golden corpus, runner and the generated expect floor of the ratchet (6.5). `corpus/` is exempt from the import fence. |
| `*.test.ts` beside each file | each slice | Unit and property tests. |

Exports map entries in `packages/math-engine/package.json` (same shape as `./trace`):

```json
"./verify": { "types": "./src/verify/index.ts", "default": "./src/verify/index.ts" },
"./verify/corpus": { "types": "./src/verify/corpus/run.ts", "default": "./src/verify/corpus/run.ts" },
"./intent": { "types": "./src/intent/index.ts", "default": "./src/intent/index.ts" }
```

`./verify` lands in S1, `./intent` in S3, `./verify/corpus` in S5. None of them is re-exported from `src/index.ts`, matching the tree-shaking note at the top of that file (the root already omits `./solver` and `./units`). `package.json` may be touched by the dependency bump; land the exports edit after re-reading the file.

### 3.2 Dependencies of `verify/` (the import fence, P2)

```ts
// verify/import-fence.test.ts: the allowlist, verbatim
export const VERIFY_RUNTIME_IMPORT_ALLOWLIST = [
  '../parser/parser',
  '../parser/ast',
  '../problems/templates/seeded-rng', // dependency-free leaf: imports nothing
] as const;
```

A specifier that resolves to another file inside `verify/` (`./<file>`) is allowed as well.

Accepted common mode (recorded so it is not relitigated): `parse` converts text to the AST for both producer and verifier. A parse bug therefore changes the question, not the check. Mitigation: the receipt carries the parsed form, and every surface shows it as the "Read as" line (section 4.3), so the user sees what was answered. Rejected alternative: a second parser in `verify/` would double the grammar surface and disagree on edge syntax (implicit multiplication, `e`, `pi`), producing false refutations, which cost more trust than the common mode does.

### 3.3 Which independent method checks which result

| Result kind (operation) | Producer (engine; re-read the current code) | Obligations | Checks and strength | Proved when | Slice |
|---|---|---|---|---|---|
| Equation roots (`solve`) | `solve()` in `solver/solve.ts`, reached through `solveWithSteps()` in `symbolic/step-solver.ts`. The Solver panel claims `solveWithSteps(...).answer` (4.3), whose rational-equation path states `none` and complete sets for non-polynomial F; those claims are decided only by `roots.substitute` and `roots.signScan`, never by an exact step | `roots.wellFormed`; `roots.members`; `roots.complete` (only for `complete` claims); `roots.identity` (only for the all-reals claim) | `roots.finite` exact; `roots.substitute` numeric; `roots.exactIsolation` exact; `roots.signScan` numeric; `roots.sturmCount` exact; `roots.allRealsProbe` numeric; `roots.identicallyZero` exact | F = lhs − rhs is a polynomial with rational coefficients, every claim is real and finite, each claim has a rational bracket of relative half-width at most 1e-5 containing exactly one root (Sturm), and the Sturm count of distinct real roots equals the number of distinct claims; a proved root is displayed as the decimal on which both ends of its bracket agree (3.6.1) | S1 |
| Numeric value (`evaluate`) | `evaluate()` in `parser/evaluator.ts` | `value.equals` | `value.exactRational` exact; `value.specialAngle` exact; `value.dualEvaluation` numeric (outward-rounded interval arithmetic) | the input is rational arithmetic (numbers, + − × ÷, integer powers) and the engine's float lies inside the outward-rounded interval evaluation of the same expression, which contains the exact rational q; the displayed value is q; or the input is `sin`, `cos` or `tan` of a table angle (3.6.2) | S3 |
| Graph samples (`graph`) | `compileFunction1D` (intent) over `evaluate()`; plot-engine sampling | `graph.samples` | `graph.samples` numeric (64 abscissae); `graph.relationSigns` numeric (64 seeded points, relations) | never (numeric only) | S3 |
| Derivative (`differentiate`) | `differentiate()` in `symbolic/differentiate.ts`, plus any simplification the caller applies | `derivative.equals` | `derivative.polynomialIdentity` exact; `derivative.dualNumber` numeric | f and the claimed f′ are polynomials and the claim equals the verifier's own polynomial derivative exactly | S3 |
| Antiderivative (`integrate`) | `integrate()` in `symbolic/integrate.ts` | `antiderivative.equals` | `antiderivative.polynomialIdentity` exact; `antiderivative.dualNumber` numeric | f and the claimed F are polynomials and the verifier's derivative of F equals f exactly | S4 |
| Definite integral (`integrateDefinite`) | `integrateDefinite()` in `symbolic/integrate.ts`, or the numeric integrator the UI calls | `definite.value` | `definite.poleScan`, `definite.signBound`, `definite.quadrature`, `definite.divergence`, all numeric; the last three fail only through the interval Riemann enclosure (3.6.3) | never in 2.0 | S4 |
| Limit (`limit`) | `limit()` in `symbolic/limits.ts`; `limitWithSteps()` in `symbolic/step-solver.ts` | `limit.value` | `limit.rational` exact; `limit.sequences` numeric (never fails) | f is a quotient of polynomials with rational coefficients in the limit variable, the point is rational or ±∞, and the claim matches the exact limit | S4 |
| Factorization (`factor`) | `factor()` in `symbolic/simplify.ts`, or the CAS `factor` | `factor.equals` | `factor.polynomialIdentity` exact; `factor.probe` numeric | both sides are polynomials and expand to the same normal form | S4 |
| Identity or rewrite (`identity`: the Check and Exact views) | user input (Check); `expand()` or `simplify()` (Exact) | `identity.decided` | `identity.polynomial` exact; `identity.probe` numeric | both sides are polynomials (equal or not is decided exactly; "not equal" carries an exact rational witness point) | S4 |

How Proved is earned, exhaustively for 2.0: (1) exact rational evaluation of rational arithmetic; (2) the closed-form special-angle table; (3) equality of polynomial normal forms in `poly.ts`, including derivative and antiderivative relations computed in `poly.ts`; (4) Sturm-certified real-root isolation and counting; (5) an exact rational witness for a disproved identity; (6) exact rational-function limits (`rationalFunctionLimit` in `poly.ts`). `roots.finite` (exact) certifies only `roots.wellFormed`: its pass shows that the claim is well formed, never that a value is a root. Nothing transcendental is Proved in 2.0, and agreement through the engine's own simplifier never counts (that is a producer path, P2).

### 3.4 Exported types (`verify/types.ts`)

```ts
import type { TraceParams } from '../trace/step-trace'; // type-only, allowed by P2

export const VERDICTS = ['proved', 'checked', 'unverified', 'refuted'] as const;
export type Verdict = (typeof VERDICTS)[number];
export type Strength = 'exact' | 'numeric';
export type AngleUnit = 'rad' | 'deg';

export const OPERATIONS = [
  'solve', 'evaluate', 'graph', 'differentiate', 'integrate',
  'integrateDefinite', 'limit', 'factor', 'identity',
] as const;
export type Operation = (typeof OPERATIONS)[number];

export const OBLIGATION_IDS = [
  // S1
  'roots.wellFormed', 'roots.members', 'roots.complete', 'roots.identity',
  // S3
  'value.equals', 'graph.samples', 'derivative.equals',
  // S4
  'antiderivative.equals', 'definite.value', 'limit.value', 'factor.equals', 'identity.decided',
] as const;
export type ObligationId = (typeof OBLIGATION_IDS)[number];

export const CHECK_IDS = [
  // S1
  'roots.finite', 'roots.substitute', 'roots.exactIsolation', 'roots.signScan',
  'roots.sturmCount', 'roots.allRealsProbe', 'roots.identicallyZero',
  // S3
  'value.exactRational', 'value.specialAngle', 'value.dualEvaluation',
  'graph.samples', 'graph.relationSigns', 'derivative.polynomialIdentity', 'derivative.dualNumber',
  // S4
  'antiderivative.polynomialIdentity', 'antiderivative.dualNumber',
  'definite.poleScan', 'definite.signBound', 'definite.quadrature', 'definite.divergence',
  'limit.rational', 'limit.sequences', 'factor.polynomialIdentity', 'factor.probe',
  'identity.polynomial', 'identity.probe',
] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export const SKIP_REASONS = [
  'insufficient-samples', // fewer than MIN_CLEAN_SAMPLES clean probe points
  'domain-mismatch',      // an equality claim whose sides are defined on different probe points (3.7)
  'budget',               // budgetMs was exhausted before this check ran
  'unsupported',          // the method does not apply (e.g. non-polynomial input to an exact check)
  'too-large',            // degree or coefficient size beyond the exact kernel's limits (3.8)
  'inconclusive',         // the method ran and could neither pass nor fail
  'unstable',             // an exact pass outranks this numeric check's fail on the same obligation (3.5 rule 1a)
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export const ASSUMPTION_IDS = [
  'angle.radians', 'angle.degrees', 'log.natural', 'domain.real',
  'domain.window', 'domain.common', 'precision.float64', 'constant.integration', 'claim.some',
] as const; // domain.common: compared only where both sides are defined (3.7)
export type AssumptionId = (typeof ASSUMPTION_IDS)[number];

export interface Assumption {
  readonly id: AssumptionId;
  readonly params: TraceParams; // e.g. domain.window: { lo: '-10', hi: '10' }
}
```

The lists above are the 2.0 end state. Each id is added by the slice named in its comment, never earlier, so each slice's i18n coverage test covers exactly what that slice ships.

```ts
// verify/types.ts, continued

export const WITNESS_KINDS = ['point', 'bracket', 'value', 'bound'] as const;
// A type test asserts Witness['kind'] equals (typeof WITNESS_KINDS)[number].

/** Evidence that a claim is false. Every field is a plain, pre-formatted value (P9). */
export type Witness =
  | {
      /** The claim fails at this point: re-evaluate both sides there. */
      readonly kind: 'point';
      readonly at: Readonly<Record<string, number>>;
      readonly expected: string; // what must hold, e.g. '0' or the independent value
      readonly actual: string;   // what the claim gives at `at`
    }
  | {
      /** Intermediate value theorem: a root lies strictly inside (lo, hi) and no claim does. */
      readonly kind: 'bracket';
      readonly variable: string;
      readonly lo: number;
      readonly hi: number;
      readonly fLo: string;
      readonly fHi: string;
    }
  | {
      /** The claim is wrong as a value, independent of any point (a NaN root, a wrong constant). */
      readonly kind: 'value';
      readonly expected: string;
      readonly actual: string;
    }
  | {
      /** Interval enclosures contradict the claim (every panel enclosure of the integrand ≥ 0, claim < 0; 3.6.3). */
      readonly kind: 'bound';
      readonly samples: number; // the number of panels whose enclosures were summed
      readonly min: string;
      readonly max: string;
      readonly claim: string;
    };

interface CheckBase {
  readonly checkId: CheckId;
  readonly obligations: readonly ObligationId[]; // what a pass discharges
  readonly strength: Strength;
  readonly params: TraceParams;                  // ICU arguments for witness.checks.<checkId>.line
  readonly samples?: number;                     // clean probe count; numeric checks only
  /** Sparkline series, at most 512 [x, y] pairs; numeric checks only. */
  readonly evidence?: ReadonlyArray<readonly [number, number]>;
}

export type CheckOutcome =
  | (CheckBase & { readonly status: 'pass' })
  | (CheckBase & { readonly status: 'fail'; readonly witness: Witness })
  | (CheckBase & { readonly status: 'skipped'; readonly reason: SkipReason });

export interface ObligationOutcome {
  readonly id: ObligationId;
  readonly verdict: Verdict;
}

export interface Receipt {
  readonly v: 1;
  readonly operation: Operation;
  /** What was checked, as plain values, e.g. { equation: 'x^3 - 3*x^2 + 2*x = 0', variable: 'x' }. */
  readonly input: Readonly<Record<string, string | number>>;
  /** The claim in plain text, e.g. 'x = 0, 1, 2 (all real solutions)'. */
  readonly claim: string;
  /** The parsed input as the verifier read it, plain text: the "Read as" line. */
  readonly readAs: string;
  readonly verdict: Verdict;
  readonly obligations: readonly ObligationOutcome[];
  readonly checks: readonly CheckOutcome[];
  readonly assumptions: readonly Assumption[];
  readonly seed: string;
  readonly elapsedMs: number;
  /** Operation 'solve' with F polynomial only: per distinct real claim, in claim order, what may be displayed (3.6.1). */
  readonly certifiedRoots?: ReadonlyArray<{
    readonly value: number;
    readonly decimal: string | null;      // the certified decimal to display (3.6.1); null when the receipt is not proved or roots.exactIsolation did not pass for this claim
    readonly multiplicity: number | null; // the claim's multiplicity when it equals the certified one; null (show none) otherwise, and whenever roots.exactIsolation did not pass for this claim
  }>;
}

export interface VerifyOptions {
  /** Base seed. Default `${operation}|${formatAst(inputAst)}|${claim}` (3.7). */
  readonly seed?: string;
  /** Probe count for numeric identity checks. Default DEFAULT_SAMPLES. */
  readonly samples?: number;
  /** Probe window for every free variable. Per-check defaults in 3.7. */
  readonly domain?: readonly [number, number];
  /** Override the scaled tolerance (`approxEqual`) of numeric comparisons. Per-check defaults in 3.7. */
  readonly tolerance?: number;
  /** Wall-clock budget for the whole call, in ms. Default DEFAULT_BUDGET_MS. */
  readonly budgetMs?: number;
  /** Must equal the angle unit the producer used. Default 'rad'. */
  readonly angleUnit?: AngleUnit;
  /** Clock injection for tests. Default performance.now. Never sent to the worker (4.1). */
  readonly now?: () => number;
}

export const MIN_CLEAN_SAMPLES = 8;
export const DEFAULT_SAMPLES = 24;
export const DEFAULT_BUDGET_MS = 40;
```

### 3.5 `combineVerdict` (`verify/verdict.ts`)

```ts
export function combineVerdict(
  checks: readonly CheckOutcome[],
  obligations: readonly ObligationId[],
): { readonly verdict: Verdict; readonly obligations: readonly ObligationOutcome[] };
```

Rules, in this order. This function is the only place verdicts are computed.

1. For each obligation O, consider the checks whose `obligations` include O:
   - any `fail` → O is `refuted`;
   - else any `pass` with strength `exact` → `proved`;
   - else any `pass` (numeric) → `checked`;
   - else (no checks, or all `skipped`) → `unverified`.

   1a. Exact certificates outrank numeric failures on the same obligation: if an obligation has an exact `pass` and a numeric `fail`, the numeric check is re-emitted as skipped `unstable` and the obligation becomes `unverified` (neither proved, because the evidence disagrees, nor refuted, because the failing check is the weaker method). Example: for `x^2 + 1e-10 = 0` with the solver's complex pair claimed `complete`, `roots.sturmCount` passes exactly while a numeric near-zero test could fire.
2. The receipt verdict is `refuted` if any obligation is refuted; otherwise it is the weakest obligation verdict in the order `proved` > `checked` > `unverified`.
3. A check passes only if it holds for everything it covers. A check that could evaluate only part of what it covers (one claimed root out of three) reports `skipped`, unless a covered element failed, in which case it reports `fail`. There are no partial passes.

The table test (`verdict.test.ts`) covers at least: all exact passes → proved; an exact pass on one obligation and a numeric pass on another → checked; one obligation with only skipped checks → unverified; any fail anywhere → refuted, even alongside exact passes on other obligations; an exact pass and a numeric fail on the same obligation → that numeric check re-emitted as skipped `unstable` and the obligation unverified (rule 1a); empty `checks` → unverified.

### 3.6 Verifier functions

All verifiers parse text inputs with `parse` (expressions) or `parseRelationSystem` (an `lhs = rhs` text). They never throw: a parse error returns a receipt whose only check is skipped with `unsupported` and whose `readAs` is the raw text. They honour `budgetMs`, and they record assumptions: `angle.radians` or `angle.degrees` whenever the AST contains a trig function, `log.natural` whenever it contains `log`, `domain.real` always, and `precision.float64` whenever a numeric check computed in floats: any numeric check that passed, failed or was skipped `inconclusive`, `insufficient-samples` or `unstable`, except a `roots.substitute` pass over non-real claims only, which the exact root disk decided (its float pre-filter only refuses). `x^2 + 1 = 0` claimed {i, −i} complete is checked with the assumptions [`domain.real`]; `x^2 - 4 = 0` claimed {2, −2} complete and `x^2 + 1 = 0` claimed {1.5i} incomplete keep `precision.float64`.

#### 3.6.1 Roots (S1, `verify/roots.ts`)

```ts
export interface RootClaim {
  /** Structurally compatible with `Solution` from solver/solve.ts (its Complex has real and imag). */
  readonly value: number | { readonly real: number; readonly imag: number };
  readonly multiplicity?: number;
}

export type RootsClaim =
  | { readonly kind: 'set'; readonly roots: readonly RootClaim[]; readonly complete: boolean }
  | { readonly kind: 'allReals' }
  | { readonly kind: 'none' }; // "no real solution"; always a complete claim

/** The only function that knows solve()'s output encoding: copies a SolveResult as solve states it
 *  (kind; roots in order as plain { value, multiplicity? }, a Complex as a plain { real, imag };
 *  and solve's own `complete`). Re-read solve.ts when it changes. */
export function rootsClaimFromSolveResult(result: RootsClaim): RootsClaim;
// SolveResult (solver/solve.ts) is structurally a RootsClaim, so solve(...) is passed as it is.
// An empty `some` set claims nothing, so its receipt is unverified.

export function verifyRoots(
  equation: string,   // 'lhs = rhs', or an expression meaning '= 0'
  variable: string,
  claim: RootsClaim,
  options?: VerifyOptions,
): Receipt;           // operation 'solve'
```

The claim is solve's own claim, and the UI copy must match it (P15). The rule for 2.0 callers is `complete = solve's own claim`: the caller passes `rootsClaimFromSolveResult(solve(...))` (or the `SolveResult` itself), so `kind` and `complete` are what solve states. The Solver panel's producer is `solveWithSteps(...).answer` (4.3), which differs from `solve()` on some inputs: its rational-equation path states `none` and complete sets for non-polynomial F (`1/(x-2) = 4` is the complete set {2.25}, `(x^3-8)/(x-2) = 0` the complete set {−1 ± 1.7320508075688772i}, `1/(x-1) = 2*10^9` and `0/x^2 + x = 0` are `none`); `verifyRoots` decides such a claim only by `roots.substitute` and `roots.signScan`, never by an exact step, and none of these reads checked or refuted (`roots.test.ts`, "verifyRoots on the Solver panel claim"). `verifyRoots` never trusts `complete`: completeness is established only by its own exact isolation and Sturm count (`roots.exactIsolation`, `roots.sturmCount`). A set that solve reports with `complete: false` (a non-polynomial equation, or a polynomial solved by multi-start, such as a quartic) is claimed as an incomplete set; the UI labels it "Solutions found", the receipt carries the assumption `claim.some`, and the receipt may still prove each member. When a complete claim contains complex values, the label is `witness.claim.completeComplex` ("All solutions, complex included").

**Obligations per claim kind.** `verifyRoots` passes exactly these obligations to `combineVerdict`:
- `set`: `roots.wellFormed` and `roots.members`, plus `roots.complete` when `complete` is true.
- `allReals`: `roots.wellFormed` and `roots.identity`.
- `none`: `roots.wellFormed` and `roots.complete`.

`roots.finite` runs for every claim kind and passes, as an exact check, for `allReals` and `none` (there is no claimed value to inspect). `roots.members` is never listed for `allReals` or `none`, because no check runs for it there.

Notation: F = lhs − rhs, parsed once. `abs(v)` is the absolute value. D is the scan window: for polynomial F of degree n with coefficients aᵢ, D = [−B, B] with B = 1 + max over i < n of abs(aᵢ/aₙ) (Cauchy bound, so every real root lies in D); otherwise D defaults to [−10, 10], widened to [−1.1·m, 1.1·m] when the largest claimed absolute root m exceeds 10. h(r) = 1e-9·max(1, abs(r)). T(x) is the term scale: flatten the top-level `+` and binary `−` chain of F (no expansion) and sum the absolute values of the terms evaluated at x by `interp.ts`. T is what lets `x^3 − 3x^2 + 2x` near x = 2 (terms 8, 12 and 4) tolerate rounding at the scale of 12 rather than 1. Two quantities are built from T and are never interchanged (revision ruling 30, controller ruling 21): the **pass tolerance** 1e-9·T(x), with no floor, governs every rule where a small residual is evidence for a pass (step 3's pass, step 4 rule (ii)), always together with "no operation in the evaluation of F at x underflowed" (`underflowsAnywhere`, 3.8), a finite pass tolerance (a term sum that overflowed admits nothing), and the point enclosure `evalInterval(F)` at x finite, within ±1e-9·T(x) (controller ruling 35: the enclosure holds the true F at the float x, so a pass certifies the true residual, not the rounded one; `2*(x + 10^20 - 10^20)` at 5000 rounds to 0 with the enclosure ±163840) and holding 0 (revision ruling 36 (a): a residual certified away from 0 is no zero, however small against T; `sin(x) + 10^9 = 10^9` at 0.5 has abs(F) = 0.48 within 1e-9·T = 2, and its enclosure excludes 0), and for a claimed root (step 4 (ii)) the localization of revision ruling 36 (b) as refined by controller ruling 76: unless the enclosure at r lies within the exact-zero slack ±2^−1022, F changes sign, certified, across [r − d, r + d], d = h(r) = 1e-9·max(1, abs(r)) (controller ruling 80), and is certified continuous there (Checked means the float evidence locates a root at the claim); the **residual scale** 1e-9·max(1, T(x)) governs every fail precondition (the 1e3 bar of steps 3 and 4 (iv), step 7 (a)) and every inconclusive trigger (step 7 (a′) and (b)). A floor on the pass would read `exp(-x) = 0` at x = 30 (abs(F) = T = 9.4e-14) as a root; dropping the floor from a fail precondition would newly interval-refute solver approximations near 0, which row 3 of 2.1 forbids.

**Entry and size (revision ruling 32).** When F has more than 1024 nodes (the `polyFromAst` cap, counted iteratively), every check that applies to the claim kind is skipped `too-large` before any evaluation, so no recursive evaluator can overflow the stack; when `options.tolerance` is given and is not a finite positive number at most 1e-6, or `options.domain` is given and is not a finite window (finite ends, lo < hi, a finite width hi − lo), every applicable check is skipped `unsupported` (controller ruling 37). Both receipts read the raw text back, like the parse-error receipt. Empty or blank input, and a variable that does not parse back as a symbol of exactly that name (`\theta`, `{x}`), give the parse-error receipt (controller ruling 37). When `options.tolerance` is given, `roots.allRealsProbe` and `roots.substitute` carry it as the param `tolerance` (P5). A `polyFromAst` null caused by a size cap (`polyFromAstChecked`, 3.8) makes every exact check that needs the polynomial skipped `too-large`, never `unsupported`. A claim of more than `MAX_CLAIMS` = 1024 values (3.7) has every step after `roots.finite` skipped `too-large` (controller ruling 65: 130000 claims overflowed the stack, and the grouping of distinct real claims is O(n log n), so even such a receipt stays bounded). When F has any free variable besides the solved one, every step after `roots.finite` is skipped `unsupported`. An empty set, complete or not, has `roots.substitute` and `roots.exactIsolation` (the checks of `roots.members`) skipped `unsupported`: nothing is claimed to be a member.

| Step | Check (strength) | Obligation | Rule |
|---|---|---|---|
| 1 | `roots.finite` (exact) | `roots.wellFormed` | Fail (structural: the claim is not well formed) if any claimed real value or complex part is NaN or ±Infinity outside the `allReals` form. Witness `{ kind: 'value', expected: 'a finite number', actual: 'NaN' }`. Otherwise pass; for `allReals` and `none` it always passes. A pass certifies only `roots.wellFormed`. |
| 2 | `roots.identicallyZero` (exact), `allReals` only | `roots.identity` | Skipped `unsupported` unless F is a polynomial. Pass if its normal form is 0. Otherwise fail with witness `point` at the first integer k in 0, 1, −1, 2, −2, … where the exact F(k) is not 0. |
| 3 | `roots.allRealsProbe` (numeric), `allReals` only | `roots.identity` | 24 seeded probes through `interp.ts`; the window [−5, 5] (`options.domain` when given, 3.7 Windows) is used only to draw the points, and the claim carries `domain.real` with no window. After them, 16 fixed far abscissae ±10^k for k = 1, 2, 3, 4, 6, 9, 12, 15 (in that order, + before −) are probed under the same rules as a window probe (revision ruling 37: `abs(x-100) + x - 100 = 0` claimed allReals holds on [−5, 5] and is refuted at 1000, where F = 1800); they never count toward `MIN_CLEAN_SAMPLES` or the param `samples`, and the param `far` names them ('±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15') beside `samples`, `lo` and `hi` (P5). A probe where F has a domain error or a pole (`nonFiniteCause` is `domain` or `pole`, 3.8; a pole only when proved exactly, revision ruling 31) fails with witness `point` (expected '0', actual 'undefined'): the claim asserts that every real number is a solution, so this is a structural contradiction. A non-finite value with cause `overflow` (±Infinity) or `unresolved` is dropped. Otherwise F is finite: fail at the first probe, window or far, where abs(F) exceeds 1e3 times the residual scale 1e-9·max(1, T) and the `evalInterval` enclosure of F there excludes 0, at any finite magnitude, before the 1e12 cleanliness drop (controller ruling 79: `10^9*abs(x-100) + 10^9*x - 10^11 = 0` is 1.8e12 at 1000 and `abs(x-100)^5 + (x-100)*abs(x-100)^4 = 0` is 1.2e15 there; both are refuted, as is `exp(-x-30) = 0` at −100, where F = exp(70)); witness `point`. A finite probe above 1e12 that does not fail is dropped. A clean probe x passes when abs(F(x)) ≤ the pass tolerance 1e-9·T(x) (finite), the point enclosure of F at x is finite and within ±1e-9·T(x) (controller ruling 35: `sin(x + 10^20 - 10^20) = 0` rounds to F = 0 at every probe, with the enclosure [−1, 1]) and holds 0 (revision ruling 36 (a): `sin(x) + 10^9 - sin(x) = 10^9 + 10^-3` has F = −10^-3 within 1e-9·T = 2 at every probe, certified non-zero; an identity probe needs no localization), and no operation in the evaluation of F at x underflowed (revision ruling 30: `exp(-x-30) = 0` has abs(F) = T below 1e-9 at every probe of [−5, 5] and is no identity), and the point enclosure also lies within the absolute tolerance ±(1e-9·min(1, T(x)) + 2^−1022) (controller ruling 81: an all-reals claim has no localization, so a residual small only against large cancelling terms locates nothing; `sin(x) + 10^40 - 10^40 = 0` rounds to 0 at every probe with an enclosure of about ±6e24, within 1e-9·T = 2e31; true identities with large terms, such as `(x+1)^2 = x^2 + 2x + 1` at 10^12 and 10^15, read this check `inconclusive`, while the exact `roots.identicallyZero` still proves the polynomial ones). Far probes keep the window rules (controller ruling 82): a far probe that neither passes nor fails leaves the check `inconclusive`, so `sin(2*x) = 2*sin(x)*cos(x)` (interval trig is wide at 10^12 and 10^15) and `exp(x)^2 = exp(2*x)` (exp underflows at −10^3 and below) read Unverified. If no probe qualifies for the fail but some clean probe does not pass, the check is skipped `inconclusive` (`sin((x + 10^11) - 10^11) = sin(x)` rounds to 7.6e-6, above the 1e3 bar of 2e-6, but its enclosures contain 0). Pass if every clean probe passes, F is total by construction, and, when F does not hold the variable, step 2 decided it; with no fail, a check that misses either of the last two conditions is skipped `inconclusive` (every fail path is unchanged). **Totality by construction** (orchestrator rulings 41 and 48): an all-reals claim asserts that F is defined at every real, and sampling cannot see a hole of measure zero (`(1/x)^0 = 1` is undefined at 0 only, which no probe reaches), so F must have no `/` or `%` whose divisor holds the variable, no `^` whose base holds it unless the exponent is a non-negative integer literal (`x^2`, `x^0`; `(x^(-1))^0` is not total), no `^` whose exponent holds it on a base that is not a positive constant, a positive number literal or the constant e or pi (ruling 48: `2^x` and `e^x` are total; `0^(abs(x) - 0^abs(x))` is 0^−1 at 0), and no function outside {`sin`, `cos`, `atan`, `acot`, `sinh`, `cosh`, `tanh`, `cbrt`, `exp`, `abs`, `ceil`, `floor`, `round`, `erf`} on an argument that holds the variable (`tan`, `sec`, `csc`, `cot`, `asin`, `acos`, `asec`, `acsc`, `sqrt`, `log`, `ln`, `log10`, `log2`, `factorial`, `nCr`, `nPr`, `Si`, `Ci` and `li` block a pass). The cost: true identities written with such nodes (`log(exp(x)) = x`, `sin(x)/cos(x) = tan(x)`, `sqrt(x^2+1)^2 = x^2+1`) read Unverified; no interval-over-ℝ positivity proof is added in S1 (2.1 rows 61 and 62). **Variable-free F** (orchestrator ruling 42): when F does not hold the variable and `roots.identicallyZero` neither passed nor failed, 24 evaluations of one constant are one evaluation, and an enclosure that holds 0 does not show the constant is 0 (`pi + 10^-15 = pi`, `sqrt(2)^2 = 2`; 2.1 row 63). A sampled pass of a total F remains evidence with the accepted limitation of 2.1 (orchestrator ruling 40). |
| 4 | `roots.substitute` (numeric), `set` only | `roots.members` | Real claim r, entering every evaluation as the point r: evaluate F at r, r ± h and r ± 4h with `interp.ts`; the pass tolerance is 1e-9·T(r) and the residual scale is res(r) = 1e-9·max(1, T(r)) (notation above). (i) Structural: fail if F is not finite at r because of a domain error or a pole (`nonFiniteCause`, 3.8; a pole only when proved exactly, revision ruling 31; an overflow, or a candidate pole the prover cannot prove (cause `unresolved`), is not structural and leaves this claim undecided). Witness `point`, expected '0', actual 'undefined'. Because r is the claim, not a probe, this overrides P3. (ii) Pass if abs(F(r)) ≤ 1e-9·T(r), with no floor, the pass tolerance is finite, the point enclosure of F at r is finite and within ±(1e-9·T(r) + 2^−1022) (controller ruling 35, so the true residual at the float r is within it; the 2^−1022 slack is controller ruling 38, because `evalInterval` widens an exact 0 by a few subnormal ulps while an exact root with F = T = 0 has pass tolerance 0), and no operation in the evaluation of F at r underflowed (revision ruling 30: `exp(-x) = 0` claimed 30 has abs(F) = T = 9.4e-14, and claimed 1000 has F = 0 only because exp(−1000) underflowed to 0; neither is a root), the point enclosure E(r) holds 0 (revision ruling 36 (a)), and the residual is localized (revision ruling 36 (b), refined by controller ruling 76): unless E(r) lies within the exact-zero slack ±2^−1022 (with the no-underflow guard), with d = h(r) = 1e-9·max(1, abs(r)) (controller ruling 80: the width of rule (iii) and of a non-real claim's membership radius; the 1e-4 zone only keeps a claim from being refuted or counted as missing, and at 1e-4 `sin(x) + 10^11 - 10^11 = 0` at 1e-5 and `abs(x) - 1000000 + 10^17 - 10^17 = 0` at 1000010, each certified off its root by the same F without the cancelling terms, changed sign and read Checked) and r − d and r + d finite floats, the point enclosures of F at r − d and at r + d are finite and exclude 0 with opposite signs, and F is certified continuous on [r − d, r + d] by the cell certificate of rule (iii) (one `evalIntervalNodes` pass: finite at every node, no discontinuous function, no `%`, the `^` jump guard of controller ruling 57). A certified sign change of a continuous F locates a root within d; same-sign sides locate nothing (`x^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0` at 0, a positive minimum below the enclosure width, read Checked under the first reading, "certified non-zero on each side, or a domain error there"), and a domain-edge side gives no sign (`sqrt(x) + 10^-18 + 0.1 - 0.1 = 0` at 0). An even-multiplicity root whose point enclosure is wider than the slack reads Unverified unless (iii) or an exact step decides it (`cos(x) = 1` at 0). `sin(x) + 10^9 = 10^9` at 0.5 fails (a) (abs(F) = 0.48 is within 1e-9·T = 2, but F is certified non-zero); `sin(x) + 10^20 - 10^20 = 0` at 0.5 and at 3, and `tanh(x) = 1` at `solve()`'s 25.8 to 2.4e8 (the equation has no solution), round F to 0 with an enclosure that holds 0 and fail (b), because F is no more certified non-zero, let alone of opposite signs, at r ± d than at r; `x^25 - 1.000000000025 + 17500000 - 17500000 = 0` at 0.999 (abs(F) = 0.025 within 0.035) fails (a); `sin(x) + 10^8 - 10^8 = 0` at 0 is undecided (F rounds to 0 at ±h, so neither (ii) nor (iii) sees a sign; it read Checked with the 1e-4 width). A claim that fails (ii) can still pass by (iii); otherwise it is undecided. A simple root at an inexact float passes by (iii) (`sin(x) = 0` at the float π: abs(F) = T = 1.2e-16 misses (ii), the certified sign change passes; at 0, F = T = 0 and the enclosure ±1e-323 is within the slack 2^−1022, so (ii) passes). An exact root passes by (ii) whatever its multiplicity when every operation's enclosure stays inside its domain (`x^2 = 0` at 0, `(x-1)^2 = 0` at 1, `abs(x-1) = 0` at 1, `acos(x) = 0` at 1, `x - sin(x) = 0` at 0: F = 0 and the enclosure is within the slack); at a domain edge (`sqrt(x - 1) = 0` at 1, where x − 1 encloses to ±5e-324) the enclosure is not finite and the claim is Unverified. An approximate root at a float near a non-dyadic root of even multiplicity (`(x-0.1)^2 = 0` at 0.1) has no sign change and an enclosure wider than its pass tolerance, so neither rule reaches it and it is undecided, which C1 allows (controller rulings 35 and 38 revise revision rulings 29 and 31 here). (iii) Pass if F(r − h) and F(r + h) are finite, the `evalInterval` point enclosures of F at r − h and at r + h exclude 0 with opposite signs (controller ruling 58: a float sign change can be rounding noise; `(1 - cos(x))/x^2 = 0.50001` at 0.000001007437, whose left side is at most 1/2, and `(sin(x)^2 + cos(x)^2 - 1)/10^-16 = 0.3` at 3.0326250000000003 change sign in floats only), and abs(F) grows away from r: max(abs F(r − h), abs F(r + h)) ≤ min(abs F(r − 4h), abs F(r + 4h)), and F is certified continuous on the cell [r − 4h, r + 4h] (controller ruling 34): F calls none of the discontinuous functions of the parser's `MathFunction` union (`floor`, `ceil`, `round`, `factorial`, `nCr`, `nPr`) and has no `%`, and `evalInterval` with x bound to the cell is finite and not NaN at every node of F (an argument partly outside a domain, a divisor meeting 0 and a tangent meeting its pole all give an infinite enclosure), and no `^` node has base and exponent enclosures that both hold 0 unless the exponent's is a single point (controller ruling 57: u^v jumps at u = 0, v = 0, yet its enclosure there is the finite hull of 0^0 = 1 and 0^e = 0; `x + 0^abs(x) = 0` at 0, where F is 1, and `0^x = 0.5` claimed `none` are each Unverified, while x^2 and x^0 stay certified). Every node's enclosure comes from one post-order pass over F (`evalIntervalNodes`, 3.8; controller ruling 40), O(n) interval operations per cell, so the certificate is bounded like every check (3.7): a per-node `evalInterval` walk is O(n²) and took 20 s for 40 claims on a 1003-node F. A whole-F enclosure is not enough: `floor(x) - 0.5` over a cell around 1 is [−0.5, 0.5], and `atan(1/(x-1)) + 2*(x-1)` is bounded around 1, yet both jump there and have no root. (iv) Fail if abs(F(r)) > 1e3·res(r) (the residual scale keeps its floor of 1: controller ruling 21), the `evalInterval` enclosure of F at r excludes 0, and the enclosure of F with x bound to [r − h, r + h] excludes 0 (controller ruling 36: no root lies within h), or is unbounded while F(r − h) and F(r + h) are both finite and abs(F(r)) > max(abs(F(r − h)), abs(F(r + h))) (controller rulings 39 and 41; this is a refutation condition, not a proof of a pole: interval dependency also makes a cell enclosure unbounded, and `(x - 10000.000001)/(x^2 - 20000*x + 100000000.001) = 0` at 10000, 1e-6 from its root with a denominator that never vanishes, is undecided because F is not largest at the claim (dependency with F peaking at the claim can still refute: 2.1 accepted limitations), while the float nearest π/2 for tan has abs(F) = 1.6e16 against about 6.4e8 at both ends and is refuted). A domain edge inside the cell leaves one end undefined, and the claim is undecided: `sqrt(x - 1) = 0` at 1 + 1e-11, `sqrt(2 - x) = 0` at 2 − 1e-11, `sqrt(x^2 - 2) = 0` at √2 + 1e-12, `sqrt(x)*1e6 = 0` at 1e-20 and `x^(1/4) = 0` at 1e-16 are each within 1e-11 of a root and never refuted; witness `point`, expected '0', actual F(r). With a root within h the claim is undecided: the solver's −9.499999999227446 for `sin(10^10*x) = 0` is 3.1e-13 from a root, and abs(F) = 0.0031 exceeds the 1e3 bar only because F is steep. This catches tan x = 0 → ±π/2 (workers-08): the float nearest π/2 lies below π/2, so F there is the finite 16331239353195370, the term scale T is the same, 1e3·res is about 1.6e10, the enclosure of tan at that point excludes 0 (3.8), and the cell [r − h, r + h] holds the pole, so its enclosure is not finite. (v) Otherwise the claim is undecided, and the check is skipped `inconclusive` unless another claim failed (rule 3 of 3.5). Complex claim z (non-real), for polynomial F: a member only by certificate (revision ruling 38). With G = F / gcd(F, F′) (`rootDisk`, the disk of step 6; G is computed once per call and shared with step 6) and the parts of z read by `exactRational`, the claim passes iff its exact root disk has radius r(z) ≤ tol·max(1, abs(z)), tol = `options.tolerance` ?? 1e-9 (controller ruling 37) read as its exact rational, compared on squared magnitudes by cross-multiplication: n²·abs(G(z))² ≤ tol²·max(1, abs(z)²)·abs(G′(z))² (`diskWithin`, 3.8; no quotient, no square root, every produced numerator and denominator capped at 4096 bits). No float residual grants a pass: the complex Horner residual of `(x-10^6)^2 + 1` at 1000000.4 + i passed against a term scale of 4e12, while its disk has r = 0.76, above 1e-9·abs(z) = 0.001. Before its disk, a claim passes a float pre-filter that can only refuse (controller ruling 83 (b), bound of controller ruling 86): with ρ = tol·max(1, abs(z)), the membership radius, when the complex Horner residual abs(F(z)) is not finite or exceeds B(z) = 1e3·ρ·D(abs(z) + ρ) + 64·2^−52·Σ abs(aᵢ)·abs(z)ⁱ, D(s) = Σ i·abs(aᵢ)·s^(i−1), the claim is undecided with no exact work (a root within ρ gives abs(F(z)) ≤ ρ·D(abs(z) + ρ), so a member is never refused, except when the float term sum or the bound is not finite (|z| around 10^15 or more at degree 21 and above), which refuses by design; the rounding allowance 64·2^-52 of the term sum is measured (worst 2.16·2^-53 over 60,167 roots up to degree 60), not proved beyond degree about 22; the 1e-6·term-sum bound of ruling 83 refused `x^2 = 0` at 1e-9·i, `x^20 = 0` at 5e-10·i and `x^2 + 10^-12 = 0` at 4e-10 + 1e-6·i, which are checked), and the budget clock is read before each exact disk, an exhausted budget skipping the check `budget` (controller ruling 83 (a): 1024 claims of `x^24 - 1 = 0` took 20 s of exact disks). G′(z) = 0 at a claim that is not a root leaves it undecided (`inconclusive`), and so does a disk wider than the radius; a value over the cap leaves it undecided `too-large` (the check reads skipped `too-large` only when every claim is non-real and every undecided one hit the cap, else `inconclusive`). The 1e-4 relative width of controller rulings 62 and 68 (the step-5 ladder's top, 1e-4·max(1, abs(z))) is only the "near a root, so not refuted and not counted as a missing root" zone, for real and non-real claims alike (step 5's fail, step 6's drop test and disk width): a claim inside it but outside the membership radius is undecided, hence Unverified (`x^2 + 1 = 0` claimed {10^-6 + i, −i}: r = 2e-6). There is no complex fail route in 2.0. Because no float underflows in the exact disk, controller ruling 22's `x^2 = 0` claimed 1e-200·i is now a member (the disk of G = x has r = 1e-200 ≤ 1e-9). For non-polynomial F with any complex claim, the whole check is skipped `unsupported` (`too-large` when a size cap of `polyFromAstChecked` made F not a polynomial, revision ruling 32; rule 3 of 3.5). |
| 5 | `roots.exactIsolation` (exact), `set` with all claims real, F polynomial of degree ≤ 24 | `roots.members` | Merge claims within h of each other. For each distinct claim r, try the half-widths hⱼ = 10^j·1e-9·max(1, abs(r)) for j = 0..5 (up to 1e-4 relative), both bracket ends converted by `rationalFromNumber` (3.8); a rung whose r − hⱼ or r + hⱼ overflows to ±Infinity is skipped (it has no bracket). Keep the first bracket (r − hⱼ, r + hⱼ] whose Sturm count is exactly 1 and that is disjoint from every other claim's chosen bracket. The bracket is half-open, as the Sturm count counts it: a root exactly at r − hⱼ is outside, one exactly at r + hⱼ inside. Pass if every claim gets one; param `halfWidth` records the largest hⱼ used. Fail only if the 1e-4 bracket counts 0, meaning no root lies near the claim; witness `point` at r with the exact F(r). A root exactly at r − h₅ lies outside, so `x^3 = 0` claimed {0.0001, multiplicity 3} is refuted (`roots.exactIsolation` fails, decimal null), while {−0.0001, multiplicity 3}, with the root at r + h₅, is proved (decimal 0.000, multiplicity 3) (review F3 of the members lens; `roots.test.ts`). Counts of 2 or more at every width, or brackets that cannot be made disjoint: skipped `inconclusive`. The ladder exists because the solver's Newton iteration converges only linearly at a multiple root: it returns a double root accurate to about 1e-9 to 1e-8 (`solve('x^3 - 4x^2 + 5x - 2 = 0')` gives 1.000000001379327) and a triple root to about 1e-5 relative (on the 2026-11-16 build, (x + 5)³(x + 6) = 0 gives −4.999929508921385, relative error 1.4e-5, and 8 of the 135 cases (x − r)³(x − s) with integers r ≠ s in [−6, 6] land between 1.1e-5 and 1.4e-5). The top rung stays below the 1e-3 perturbation that property (d) of 6.1 must refute. Skipped `too-large` above degree 24 or when an intermediate coefficient exceeds 4096 bits (the Sturm and gcd kernels stop as soon as a coefficient they build exceeds 4096 bits, controller ruling 33, 3.7, so a large input is not first built in full); skipped `unsupported` for complex claims. |
| 6 | `roots.sturmCount` (exact), F polynomial and claim `set` with `complete: true`, or `none` | `roots.complete` | N = Sturm count of distinct real roots of F on (−∞, +∞); D₀ = deg(F / gcd(F, F′)), the number of distinct complex roots. Pass if N equals the number of distinct real claims (0 for `none`), every distinct real claim has its own step-5 bracket (step 5's ladder, run here too when complex claims made step 5 skip; controller ruling 46: two claims h apart around one root, `x^2 - 4x + 3 = 0` claimed {1, 1.000000003}, count N = 2 while 3 is unclaimed) and, when the claim contains non-real values, the disk certificate of revision ruling 33 holds. The certificate: with G = F / gcd(F, F′) (the square-free part, degree n = D₀; the same G the step computes for D₀), each non-real claim z, its float parts read as exact rationals by `exactRational` (the float's exact binary value), gets the closed disk of squared radius r(z)² = n²·abs(G(z))² / abs(G′(z))² (`rootDisk`, 3.8, which keeps it as the fraction top / bottom and never divides, revision ruling 38), which holds at least one root of G (G′/G = Σ 1/(z − ζ) over the roots ζ, so min abs(z − ζ) ≤ n·abs(G(z))/abs(G′(z))); non-real claims with exactly equal (re, im) are one claim and one disk (controller ruling 52), and nothing else is merged (no float-distance merging of complex claims). It holds when their count equals D₀ − N (checked before any disk is built), every disk is within the step-5 ladder's top relative width (r² ≤ 1e-8·max(1, abs(z)²), compared as n²·abs(G(z))² ≤ 1e-8·max(1, abs(z)²)·abs(G′(z))², controller ruling 62; step 4's membership radius is the tighter tol·max(1, abs(z)) of revision ruling 38: a far claim such as 10.5 + i for `((x-10)^2+1)^4 = 0` gets a disk certified off the axis and disjoint, yet names no root to 1e-4), every disk is certified off the real axis (Im(z)² > r², strictly, compared as Im(z)²·abs(G′(z))² > n²·abs(G(z))²), and the disks are pairwise certified disjoint (abs(z_j − z_k)² > 2·(r_j² + r_k²), strictly, compared as abs(z_j − z_k)²·abs(G′_j)²·abs(G′_k)² > 2n²·(abs(G_j)²·abs(G′_k)² + abs(G_k)²·abs(G′_j)²), with G_j = G(z_j) and G′_j = G′(z_j); this implies abs(z_j − z_k) > r_j + r_k): each disk then holds its own non-real root, and G has exactly D₀ − N of them. All of it is exact rational arithmetic on squared magnitudes (no square root, no float, and since revision ruling 38 no r² quotient: every comparison is cross-multiplied), and every numerator and denominator it builds is capped at 4096 bits as it is produced (controller ruling 54). The cross-multiplication does not retire ledger minor M5: for `x^n - 1 = 0` claimed complete at the cos/sin floats, the disjointness products need up to 4841 bits for n = 12 (6515 for n = 16, 4161 to 9881 for n = 19 to 24), as many as the quotients did, so those claims stay Unverified (`too-large`), while n ≤ 11 and n = 13 to 15, 17 and 18 are checked (re-derived on 2026-11-17). The certificate never fails: G′(z) = 0 at a claim that is not a root, a disk wider than the ladder width, a disk that is not certified off the axis or disjoint (an overlap does not prove two claims are one root), or a count other than D₀ − N (a count below may hide a disk holding two roots; a count above cannot happen) make the check skipped `inconclusive`, and a value over the cap makes it skipped `too-large`. Every fail is exact. Fewer pairwise different claimed values than D₀ (before any merging, so a root is certainly missing) fails with witness `value` (expected: D₀). A real count below N fails with witness `bracket` when bisection with Sturm counts reaches an interval of width ≤ 1e-6 that contains exactly one root, no claimed position r within its width w(r) of it, and no root that a claim's step-5 bracket isolates (controller ruling 48: for `(x+5)^3*(x+6)*(x-1) = 0` claimed {−4.999929508921385, −6} the bracket of the first claim holds −5, so the witness is the unclaimed 1); report lo, hi and the exact F at both ends. The claimed positions are every finite real claim, merged or not, with w(r) = h(r) (controller ruling 70: a merged claim can sit up to h from its group's first claim, outside that claim's rung-0 bracket, so `(x-1)*(x-1.0000000018) = 0` claimed {1, 1.0000000009} is not refuted at 1.0000000018), widened to the ladder's top half-width 1e-4·max(1, abs(r)) when the claim's group has no step-5 bracket (controller ruling 69: a claim certified to isolate its own root never stands for a second root), and the real part of every non-real claim z with abs(Im z) ≤ h(Re z), with the ladder's top half-width (it has no group, so no bracket) (controller ruling 61: `x^2 - 1 = 0` claimed {1 + 1e-17·i, −1} claims the root 1, whatever the disk certificate decides), or with abs(Im z) ≤ w(z) = 1e-4·max(1, abs(z)), with the width w(z) (controller ruling 84: the 1e-4 zone means "not counted as missing" for real and non-real claims alike, so `x - 1 = 0` claimed {1 + 1e-6·i} complete is no longer refuted; {1 + 0.01·i} still is); they serve this drop test only, never R, the brackets or a pass. The 1e-4 width is controller ruling 60: two close roots can merge into one claim group without a bracket, and a claim of a multiple root up to 1e-4 relative from it is that root's claim (`(x-1)*(x-1.0000000001)*(x+5)^3*(x+5.0003) = 0` claimed {1, 1.0000000001, −4.999929508921385, −5.0003} was refuted at −5); a claim with a bracket keeps only h (controller rulings 69 and 70), so a root 5e-5 from the only claim (`(x-1)*(x-1.00005) = 0` claimed {1}, whose bracket isolates 1) is still refuted, as is one 2e-4 away. A witness interval is reported only when both its ends are floats exactly (`isFloatExact`); when the root found is the interval's right end, the interval is re-centred on it (width kept) so the root lies strictly inside, and dropped if the re-centred one fails the count or the drop test. The bisection visits at most 4096 intervals (3.7), then the check is skipped `inconclusive`. Any other disagreement (a disk certificate that does not hold while the pairwise different count does not fall short of D₀ (controller ruling 53 keeps that exact fail as it is); more real claims than N, which `roots.exactIsolation` judges per claim; or no isolating interval free of claims) makes the check skipped `inconclusive`. Skipped `too-large` as in step 5 (degree above 24, or a coefficient over 4096 bits while the Sturm sequence or the gcd for D₀ is built), and when a value of the disk certificate exceeds 4096 bits. F = 0 is skipped `unsupported` before the kernels run (every real is a root of it, and `sturmSequence` requires a non-zero polynomial). |
| 7 | `roots.signScan` (numeric), claim `set` with `complete: true`, or `none`; runs only when the exact kernel of steps 5 and 6 cannot be built: F is not a univariate polynomial (step 6 skipped `unsupported`; F = 0 is excluded), its degree is above 24, or its Sturm sequence passes 4096 bits (step 6 skipped `too-large` for these two). It does not run when step 6 is skipped `too-large` later, by the gcd for D₀ or a disk value over the cap; that leaves `roots.complete` unverified, never a stronger verdict (controller ruling 64) | `roots.complete` | A claim holding a non-real value: skipped `unsupported` before any evaluation (controller ruling 56: a real-axis scan is no evidence about non-real roots, and their completeness needs the disk certificate of step 6; `x^26 + 1 = 0` claimed {i, −i} passed the scan). Otherwise 2001 equally spaced points on D through `interp.ts`, grid step Δ. (a) A sign change between neighbours a and b with no claim in [a − h, b + h] fails with witness `bracket` only when it is interval-certified: abs(F(a)) and abs(F(b)) each exceed 1e3 times the residual scale 1e-9·max(1, T) (never the pass tolerance, controller ruling 21), F is certified continuous on the cell [a, b] by the certificate of step 4 (iii) (controller ruling 34: every node's enclosure over the cell (one `evalIntervalNodes` pass with x = [a, b], 3.8, O(n) per cell, controller ruling 40) is finite and not NaN, F calls none of the discontinuous functions `floor`, `ceil`, `round`, `factorial`, `nCr`, `nPr` and no `%`, whose jumps a finite enclosure does not reveal, and no `^` has base and exponent enclosures that both hold 0 unless the exponent's is a single point (controller ruling 57: `0^x = 0.5` claimed `none` was refuted at the jump at 0); a finite whole-F enclosure is not enough, as `atan(1/(x-1)) + 2*(x-1) = 0` claimed `none` shows: bounded across its jump at 1, no root), and the enclosures of F at a and at b exclude 0 with opposite signs, so a root lies in (a, b) by the intermediate value theorem. Neighbours are adjacent clean grid points, so a sign change across unclean points is still seen. An uncertified sign change makes the check skipped `inconclusive`, unless another gap fails (controller ruling 49: exempting a pole, abs(F) rising toward the gap from both sides, could only change the outcome for a polynomial, which has no pole). Rules (a′), (b) and the pass apply to polynomial F only; any other F is skipped `inconclusive` after (a). (a′) A clean grid point x with abs(F(x)) ≤ 1e-9·max(1, T(x)) (the residual scale) and no claim within Δ + h of it never fails: the check is skipped `inconclusive`. (b) A local minimum of abs(F) without a sign change (a maximal run of clean points with equal abs(F), whose clean neighbours both have larger abs(F) of one sign; a plateau of float ties is one minimum), refined by 30 golden-section steps over the run's span to abs(F) ≤ 1e-9·max(1, T) (the residual scale), whether or not a claim lies near it (controller ruling 51), never fails: the check is skipped `inconclusive`; rule 3 is a numeric search, not a certificate: one refined minimum per candidate span can miss a second dip in the same span; more than 62 such minima also make it skipped `inconclusive` (controller ruling 49, the 4001-evaluation bound of 3.7). (d) The cell certificate (controller ruling 59): a polynomial pass also needs every cell [a, b] between neighbouring grid points certified by outward-rounded interval Horner on the exact coefficients of F and F′ (`hornerEnclosure`, 3.8): (A) the enclosure of F over [a, b] excludes 0, so the cell holds no root; or (B) the enclosure of F′ over [a, b] excludes 0, so F is strictly monotone there and holds at most one root, and the point enclosures of F at a and b decide: certified opposite signs mean exactly one root, which needs a real claim in [a − h(a), b + h(b)] (the claim exemption of (a), which excuses a sign-change cell only here); certified equal signs mean none; an end whose enclosure holds 0 needs a real claim within h of that end. Any other cell, or a grid that does not reach −B and B, makes the check skipped `inconclusive`. Rules (a′) and (b) remain as searches; the pass rests on (d), so a polynomial pass of step 7 is a certificate, not sampled evidence: this answers the step-7 polynomial question Ruling 51 left open, and revision ruling 34's sampled meaning applies to non-polynomial F only. `(x-0.2990)*(x-0.2992)*(x-0.2994)*(x^24+0.5) = 0` claimed {0.2992}, where the exemption of (a) excused a cell holding three roots, and `10^6*(x-0.3001)*(x-0.3004)*(x^24+0.5) = 0` claimed `none`, whose two roots rule (b)'s search missed, are each Unverified; `x^25 - 1 = 0` claimed {1} and `x^26 + 1 = 0` claimed `none` stay Checked. (c) For non-polynomial F the check can fail but never pass: a would-be pass is skipped `inconclusive`, because D is not ℝ. For polynomial F, D is the Cauchy bound and a pass covers ℝ; it passes only when all 2001 values are clean (controller ruling 47: `10^12*(x-1.9)^2*(x^23 - 0.5^23) = 0` claimed {0.5} hides its double root 1.9 where abs(F) > 1e12) and the window contains [−B, B] (an `options.domain` narrower than the Cauchy bound gives skipped `inconclusive`). Fewer than 8 clean points: skipped `insufficient-samples`. The assumption `domain.window` records D. |

**Multiplicity.** A multiplicity is displayed only when it is verified. For polynomial F, set g₀ = F and gᵢ = gcd(gᵢ₋₁, gᵢ₋₁′) (`polyGcd`, 3.8, with the 4096-bit cap: a gcd or Sturm sequence over the cap leaves the multiplicity omitted). The certified multiplicity of a real claim is 1 + the number of i ≥ 1 whose gᵢ has a root in the claim's step-5 bracket (Sturm count ≥ 1). The claim's multiplicity is shown only if it equals this value; otherwise it is omitted. The multiplicity is null when `roots.exactIsolation` did not pass for that claim, because the count needs its bracket. `solveMultiStart` reports multiplicity 1 for every root (re-read `solver/solve.ts`), so for (x − 1)²(x − 2) the root 1 is shown with no multiplicity. For non-polynomial F no multiplicity is shown (2.1, accepted limitations).

**Displayed digits.** A root proved by step 5 is displayed as a decimal both ends of its rational bracket agree on: take the largest d ≤ 17 at which both ends round to the same d-significant-digit decimal, and show that decimal. The solver's double root 1.000000001379327 (bracket at h₁, [0.99999999138, 1.00000001138]) shows 1.000000 (d = 7); the triple root −4.999929508921385 of (x + 5)³(x + 6) (bracket at h₅, [−5.00043, −4.99943]) shows −5.00 (d = 3); a triple root at 2.00052 claimed as 2.000496 (bracket at h₅, [2.00030, 2.00070]) shows 2.00 (d = 3), where four digits would read 2.000 although the root rounds to 2.001. A bracket with no such d ≥ 1 (one that contains 0) is shown in fixed point with the largest number of fractional digits f ≤ 17 at which both ends round alike (a bracket of half-width 1e-9 around 0 shows 0.00000000); should neither rule yield a decimal, the decimal is the bracket itself, '[lo, hi]'. The decimal is `toPrecision(d)`'s string, so it is in e-notation when the root's decimal exponent is at least d or below −6 (`x - 0.0000001 = 0` claimed {1e-7} shows `1e-7`): `(x - 1000000000.5) = 0` claimed {1000000000.5} is proved with the decimal `1.00000000e+9` (review F5 of the members lens; `roots.test.ts`). Surfaces typeset such a string as a power of ten (orchestrator ruling 45 (c)); the engine's string is unchanged.

`verifyRoots` reports both in `Receipt.certifiedRoots` (3.4), one entry per distinct real claim; every surface that shows roots (the Solver panel, the Line's roots view) reads the decimal and the multiplicity from there and from nowhere else. A root whose `decimal` is null (its receipt is not Proved) is shown as the claim gives it.

Expected results, pinned by the S1 tests (6.1):

| Input | Claim | Verdict | Deciding check |
|---|---|---|---|
| `x^3 - 3x^2 + 2x = 0` | `allReals` (the pre-fix output, me-core-01) | refuted | `roots.identicallyZero`, witness x = −1 where F = −6; `roots.allRealsProbe` also fails |
| `x^3 - 3x^2 + 2x = 0` | set {0, 1, 2}, complete | proved | `roots.exactIsolation` and `roots.sturmCount` |
| `ln(x) = 0` | set {NaN} (pre-fix, me-core-02) | refuted | `roots.finite` |
| `tan(x) = 0` | set {−π/2, π/2}, some (workers-08) | refuted | `roots.substitute` step (iv): abs(F) is about 1.6e16, above 1e3 times the tolerance, and the enclosure of F at the claim excludes 0 |
| `(x-2)(x-3) = 0` | set {2}, complete | refuted | `roots.sturmCount`, witness bracket containing 3 |
| `x^2 = 2` | set {−1.4142135623730951, 1.4142135623730951}, complete | proved | each Sturm bracket contains one root; N = 2 |
| `x^3 - 4x^2 + 5x - 2 = 0` | set {1.000000001379327, 2} (the solver's output on the 2026-11-16 build, held as fixture data; wave C's closed form now returns {1 with multiplicity 2, 2}), complete | proved | `roots.exactIsolation` (the double root's bracket is found at h₁ = 1e-8 relative; displayed as 1.000000) and `roots.sturmCount` (N = 2); never refuted |
| `x^3 - 3x + 2 = 0` | set {−2, 1.0000000045317594} (the solver's output on the 2026-11-16 build, held as fixture data), complete | proved | as above; never refuted |
| `x^4 + 21x^3 + 165x^2 + 575x + 750 = 0` ((x + 5)³(x + 6)) | set {−4.999929508921385, −6} (the solver's output on the 2026-11-16 build), complete | proved | `roots.exactIsolation` (the triple root's bracket is found at h₅ = 1e-4 relative; displayed as −5.00) and `roots.sturmCount` (N = 2); never refuted |
| `(x - 2.00052)^3 = 0` | set {2.000496}, complete | proved | `roots.exactIsolation` (bracket at h₅) and `roots.sturmCount` (N = 1); displayed as 2.00; `roots.substitute` is skipped `inconclusive` (abs(F) = T = 1.4e-14 misses the pass tolerance 1e-9·T, and no sign change lies within h) |
| `x^3 - 4x^2 + 5x - 2 = 0` ((x − 1)²(x − 2)) | set {1 with multiplicity 2, 2}, complete; then 1 with multiplicity 1, then 3 | proved | `certifiedRoots` gives multiplicity 2 for the first claim and null for the other two |
| `2x - 2x = 0` | allReals | proved | `roots.identicallyZero` |
| `sqrt(x)^2 = x` | allReals | refuted | `roots.allRealsProbe` (structural: F has a domain error at a negative probe) |
| `sin((x + 10^11) - 10^11) = sin(x)` | allReals | unverified; never refuted | `roots.identicallyZero` skipped `unsupported`; `roots.allRealsProbe` skipped `inconclusive` (residuals up to 7.6e-6 exceed the 1e3 bar, but the enclosures contain 0) |
| `x^2 + 1 = 0` | set {i, −i}, complete | checked | `roots.substitute` passes by the exact root disk (radius 0 at i and −i, revision ruling 38); `roots.sturmCount` passes (0 real roots, 0 real claims; the disks of i and −i have radius 0, lie off the real axis and are disjoint, and their count 2 = D₀ − N, revision ruling 33); `roots.exactIsolation` is skipped (complex claims), so `roots.members` is only checked. Label "All solutions, complex included" |
| `x^2 + 1e-10 = 0` | the solver's output (±1e-5·i), complete | checked; never refuted | `roots.substitute` by the exact root disk (radius about 1.6e-21 ≤ 1e-9, revision ruling 38); `roots.sturmCount` (0 real roots; the two disks, of radius about 1.6e-21 about the floats ±1e-5·i, are off the axis and disjoint) |
| `x^4 + 5x^2 + 4 = 0` | set {i, 1.0000000015i, 2i, −2i}, complete (−i missing) | unverified; never checked | `roots.substitute` skipped `inconclusive` (revision ruling 38: the disk of 1.0000000015i, radius about 6e-9, exceeds 1e-9·max(1, abs(z)); the float residual passed it before); `roots.sturmCount` skipped `inconclusive`: the disk of 1.0000000015i (radius about 6e-9) meets the disk of i (radius 0, 1.5e-9 away), so the disks are not certified disjoint (revision ruling 33; float-distance merging read this claim checked) |
| `(x - 1)*(x^2 + 1) = 0` | set {1, 1 + 1e-20·i, i}, complete (−i missing) | unverified; never checked | `roots.sturmCount` skipped `inconclusive`: the disk of 1 + 1e-20·i (radius about 3e-20) reaches the real axis, so the claim beside the real root 1 certifies no non-real root and 1 is not counted twice (revision ruling 33) |
| `sin(x) = 0` | set {0}, some | checked | `roots.substitute`; there is no completeness obligation |
| `e^x = -1` | set {}, some (what `solve()` returns for it: `{ kind: 'set', roots: [], complete: false }`) | unverified | nothing is claimed |
| `1/(x - 0.005) = 0` | none (a direct call) | unverified; never refuted | `roots.sturmCount` skipped `unsupported`; `roots.signScan` cannot fail at the sign change beside 0.005 (the cell's enclosure is infinite) and, F not being polynomial, cannot pass |
| `exp(-x) = 0` | set {30, 1000}, some | unverified; never checked | `roots.substitute` skipped `inconclusive`: at 30 abs(F) = T = 9.4e-14 misses the pass tolerance 1e-9·T (no floor, revision ruling 30); at 1000 F = 0 only because exp(−1000) underflowed |
| `exp(-1000*x^2) + 1 = 1` | set {1}, some | unverified; never checked | `roots.substitute` skipped `inconclusive`: F = 0 and T = 2, but exp(−1000) underflowed in the evaluation of F |
| `exp(-x-30) = 0` | `allReals` | refuted; never checked | `roots.identicallyZero` skipped `unsupported`; `roots.allRealsProbe` (interval) at the far probe −100: F = exp(70), certified non-zero above the 1e12 cleanliness bound (controller ruling 79); no window probe is within 1e-9·T |
| `1/((x + 10^-17) - x) = 0` | set {1}, some | unverified; never refuted | `roots.substitute` skipped `inconclusive`: the float divisor is 0 but evalRational gives 10^-17, so `nonFiniteCause` is `unresolved`, not `pole` (revision ruling 31) |
| `sin(x) + 10^9 = 10^9` | set {0.5}, some | unverified; never checked | `roots.substitute` skipped `inconclusive`: abs(F) = 0.48 is within 1e-9·T = 2, but the enclosure of F excludes 0 (revision ruling 36 (a)) |
| `tanh(x) = 1` | `solve()`'s output: 17 values from 25.799075016572118 to about 2.4e8, some | unverified; never checked | `roots.substitute` skipped `inconclusive`: F rounds to 0 at each value with an enclosure that holds 0, but F is not certified non-zero at r ± h(r) either, so no sign change is certified (revision ruling 36 (b), controller rulings 76 and 80); the equation has no solution |
| `x^25 - 1.000000000025 + 17500000 - 17500000 = 0` | set {0.999}, complete | unverified; never checked | `roots.substitute` skipped `inconclusive`: abs(F) = 0.025 is within 1e-9·T = 0.035, but the enclosure excludes 0 (revision ruling 36 (a)); `roots.exactIsolation` and `roots.sturmCount` are skipped `too-large` (degree 25 > 24), and `roots.signScan` passes |
| `sin(x) + 10^20 - 10^20 = 0` | set {0.5}, and set {3}, some | unverified; never checked | `roots.substitute` skipped `inconclusive`: F rounds to 0 and its enclosure holds 0, but F is not certified non-zero at r ± h(r), so no sign change is certified (revision ruling 36 (b), controller rulings 76 and 80) |
| `x - sin(x) = 0` | set {0}, some | checked | `roots.substitute` rule (ii): the enclosure at 0 lies within the exact-zero slack (as for `sin(x) = 0`, `x^2 = 0` and `abs(x-1) = 0` at their exact roots); `x^2 = 2` at 1.4142135623730951 passes by a certified sign change across ±h (controller ruling 80), and `sin(x) = 0` at 3.141592653589793 by rule (iii) (re-derived) |
| `cos(x) = 1` | set {0}, some | unverified; never refuted | controller ruling 76: the double root at 0 has an enclosure [−2.2e-16, 5e-324] wider than the slack, F < 0 on both sides of ±1e-4 and cos(±1e-9) rounds to 1, so neither (ii) nor (iii) locates it |
| `x^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0`, `sin(x)^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0`, `sqrt(x) + 10^-18 + 0.1 - 0.1 = 0` | set {0}, some | unverified; never checked | `roots.substitute` skipped `inconclusive`: F rounds to 0 with an enclosure that holds 0, but F > 0 at both sides of ±1e-4 (or is undefined at −1e-4), so there is no certified sign change (controller ruling 76) |
| `sin(x) + 10^8 - 10^8 = 0` | set {0}, some | unverified | `roots.substitute` skipped `inconclusive`: F rounds to 0 at ±h, so neither (ii) nor (iii) sees a sign (controller ruling 80; it read checked across ±1e-4) |
| `10^9*abs(x-100) + 10^9*x - 10^11 = 0`, `abs(x-100)^5 + (x-100)*abs(x-100)^4 = 0` | `allReals` | refuted | `roots.allRealsProbe` (interval) at 1000, F above 1e12 and certified non-zero (controller ruling 79) |
| `sin(x) + 10^11 - 10^11 = 0` {0.00001}, `abs(x) - 1000000 + 10^17 - 10^17 = 0` {1000010} | some | unverified; never checked | `roots.substitute` skipped `inconclusive`: no certified sign change within h (controller ruling 80); `sin(x) = 0` {0.00001} is refuted |
| `sin(x) + 10^40 - 10^40 = 0`, `x + 10^40*cos(x)^0 - 10^40 = 0` | `allReals` | unverified; never checked | `roots.allRealsProbe` skipped `inconclusive`: enclosures of about ±6e24 exceed the absolute tolerance (controller ruling 81); `sin(x)^2 + cos(x)^2 = 1` stays checked |
| `x - 1 = 0` {1 + 1e-6·i}; `x^2 - 2 = 0` {√2 + 1e-7·i, −√2} | complete | unverified; never refuted | the claim's real part covers the root within w(z) = 1e-4·max(1, abs(z)) in step 6's drop test (controller ruling 84); {1 + 0.01·i} is refuted |
| `sin(x) + 10^9 - sin(x) = 10^9 + 10^-3` | `allReals` | unverified; never checked | `roots.allRealsProbe` skipped `inconclusive`: F = −10^-3 at every probe, within 1e-9·T = 2, but certified non-zero (revision ruling 36 (a)) |
| `abs(x-100) + x - 100 = 0` | `allReals` | refuted | `roots.allRealsProbe` (interval) at the far abscissa 1000: F = 1800 and its enclosure excludes 0 (revision ruling 37; every window probe lies in [−5, 5], where F = 0); `exp(x + 10^20 - 10^20) = 1` allReals is refuted the same way at −10^6 (F rounds to −1) |
| `(x - 10^6)^2 + 1 = 0` | set {1000000.4 + i, 1000000 − i}, complete; set {1000050 + i}, some | unverified; never refuted | `roots.substitute` skipped `inconclusive`: the root disks have radius 0.76 and 50, above 1e-9·abs(z) = 0.001 (revision ruling 38); with complete, `roots.sturmCount` still passes, both claims lying inside the 1e-4·max(1, abs(z)) zone of rulings 62 and 68 |
| `x^2 + 1 = 0` | set {10^-6 + i, −i}, complete | unverified; never refuted | `roots.substitute` skipped `inconclusive` (radius 2e-6 > 1e-9·max(1, abs(z))); `roots.sturmCount` passes (the claim is inside the 1e-4 zone) |
| `x^2 = 0` | set {1e-200·i}, some | checked | `roots.substitute` by the exact disk of G = x (radius 1e-200 ≤ 1e-9): no float underflows in exact arithmetic (revision ruling 38 supersedes the controller ruling 22 reading, which left it undecided; controller ruling 77: the exact disk certifies a root within 1e-9 absolute, the meaning step 5's rung 0 gives a real claim 1e-200) |
| `x^12 - 1 = 0` | set {1, −1 and the ten cos/sin floats of the other roots}, complete | unverified; never refuted | `roots.substitute` passes; `roots.sturmCount` skipped `too-large`: the cross-multiplied disjointness products reach 4841 bits (ledger minor M5 stays open); `x^11 - 1` at its cos/sin floats is checked |

#### 3.6.2 Value, graph and derivative (S3)

```ts
// verify/evaluation.ts
export function verifyEvaluation(
  expression: string,        // variable-free
  claimed: number,           // the engine's evaluate() result, as shown
  options?: VerifyOptions,   // angleUnit must match the producer call
): Receipt;                  // operation 'evaluate', obligation 'value.equals'

// verify/graph.ts
export function verifyGraphSamples(
  expression: string,                        // f of one variable
  variable: string,
  window: readonly [number, number],         // the plotted x range
  claimed: (x: number) => number,            // the closure the plot samples (main thread or worker)
  options?: VerifyOptions,
): Receipt;                                  // operation 'graph', obligation 'graph.samples'

export function verifyRelationSamples(
  relation: string,                          // 'lhs op rhs' in exactly the variables x and y
  window: readonly [number, number],
  yWindow: readonly [number, number],
  claimed: (x: number, y: number) => number, // the engine's compileRelationField (parser/relation.ts)
  options?: VerifyOptions,
): Receipt;                                  // operation 'graph', obligation 'graph.samples'

// verify/calculus.ts
export function verifyDerivative(
  f: string,
  claimed: string,           // the derivative as displayed (after any simplification)
  variable: string,
  options?: VerifyOptions,
): Receipt;                  // operation 'differentiate', obligation 'derivative.equals'
```

| Check | Rule |
|---|---|
| `value.exactRational` (exact) | Applies when the AST has only numeric constants, `+ − × ÷`, unary minus and integer powers with exponent of absolute value ≤ 64 (no functions, no `pi`, no `e`). Evaluate with `evalRational`. Let I be `evalInterval` of the same AST (outward rounded, so I contains q and every correctly rounded float evaluation of this tree, however much rounding the tree accumulates: the float sum of one hundred `0.1` terms is 9.99999999999998 and lies in I). Pass if the claimed value lies in I; the displayed value is then q (3.9.3): its exact decimal, written without an exponent, when that terminates in at most 40 characters, otherwise the shortest decimal of a float within 1 ulp of q (`toNumber`) with the display marked `rounded` (ruling 117), never the engine float as if it were exact. Otherwise fail with witness `value` (expected: the fraction and its decimal, joined by `=` when the decimal is exact and by `≈` when it is rounded, e.g. `7/2 = 3.5`, `1/3 ≈ 0.3333333333333333`; ruling 120): the claimed value is outside every correctly rounded evaluation, an interval contradiction. Fixtures: `0.1 + 0.2` displays 0.3; the sum of one hundred `0.1` terms displays 10; `(10^16 + 1) - 10^16` displays 1; a claim of 3.6 for `7/2` is refuted. Division by zero: skipped `unsupported`. |
| `value.specialAngle` (exact) | Applies when the whole AST is `sin(a)`, `cos(a)` or `tan(a)`, and a is a rational multiple of 15° (deg) or of π/12 (rad: an AST of the form `k*pi/n`, `pi/n` or `k*pi` with integer k, n). The table holds exact values in {0, ±1/2, ±√2/2, ±√3/2, ±1, ±√3, ±√3/3, ±(2 ± √3), ±(√6 ± √2)/4}, evaluated once in float64; tan at odd multiples of 90° (π/2) is "undefined". Let t be the table value in float64 and θ the angle in radians. When abs(θ) > 1e6 rad the table compare is skipped `too-large` (it can only lower a verdict); the structural tan rule is not capped. Pass if abs(claimed − t) ≤ 4·Number.EPSILON·max(1, abs(θ)): the floor is 1 so a table value of 0 is reachable (`Math.sin(Math.PI)` is 1.2246467991473532e-16), and it grows with the angle because argument reduction does (`Math.sin(1000*Math.PI)` is −3.2e-13). Fail with witness `value` (expected: the closed form, e.g. '0' or '√3/2 ≈ 0.8660254038') only when abs(claimed − t) exceeds 1e3 times that tolerance, which puts the claim outside the enclosure [t − 2·ulp(t), t + 2·ulp(t)] of the exact table value; between the tolerance and 1e3 times it the check is skipped `inconclusive` and `value.dualEvaluation` decides (`Math.tan(-8025*(Math.PI/180))` sits about 2 times the tolerance from the table value, so a fail at the tolerance itself would refute a correct engine). For tan at an odd multiple of 90° (π/2) every claim, finite or ±Infinity, fails with witness `value` (expected 'undefined'): a structural contradiction, because the expression is undefined there; in DEG the engine now returns Infinity there (`parser/evaluator.ts:227`). On a pass the value view sets `display.exact` to the closed form and `plain` to the table value, never the engine float, and marks the display `rounded` when the table value is irrational (ruling 117); the receipt shows the engine float as "binary float: …". |
| `value.dualEvaluation` (numeric) | Evaluate with `interp.evalInterval` (3.8), outward-rounded interval arithmetic, because `parser/evaluator.ts` is itself a float64 walker over the same AST calling the same `Math.*` functions, so a plain float re-evaluation would share every rounding error (`sqrt(10^16+1) - 10^8` is 0 in both, while the true value is about 5e-9). Pass if the claim lies in the interval and the interval's width ≤ 1e-9·max(abs(midpoint), Number.MIN_VALUE). Fail with witness `value` (expected: the interval) when the claim lies outside the enclosure by more than 1e-6·max(abs(midpoint), Number.MIN_VALUE), 1e3 times the tolerance: the claimed point and the enclosure are disjoint. A claim outside the enclosure by less is skipped `inconclusive`. Otherwise skipped `unstable`: the float result is not trustworthy to 9 digits. An AST containing `erf` is skipped `unsupported` while the engine's `erf` is the 1.5e-7 approximation (3.8). |
| `graph.samples` (numeric) | 64 abscissae: 8 fixed at lo + j·(hi − lo)/7 for j = 0..7, then 56 seeded draws (3.7). Compare `claimed(x)` with `interp.evalReal` at each; points where either is non-finite are dropped (P3). Pass if at least 8 points are clean and every clean point is counted. A clean point is counted only where the `evalInterval` enclosure [lo, hi] of f at x is localized, with two finite ends and hi − lo ≤ W, W = 1e3·tol·max(1, abs(lo), abs(hi)) and tol the check's tolerance (1e-9 by default; a width rule like that of `value.dualEvaluation`, at 1e3 times the tolerance and with floor 1), and `claimed(x)` lies in [lo − W, hi + W] (ruling 122), and `approxEqual(claimed, reference, tol, T)` holds, with `reference` the `interp.evalReal` value and T the term scale at x (3.7); that last test can only refuse a point, so the term scale T never widens a pass (ruling 124) and keeps only its part in the fail rule below. A clean point that is not counted is a disagreement: it fails the check only by the fail rule below, otherwise the check is skipped `inconclusive` (ruling 116: the plot of 0 for `sin(x + 10^20 - 10^20)`, and of 1 for `exp(x + 10^20 - 10^20)`, whose enclosure has an infinite end, would otherwise read Checked; ruling 122: `10^7*x - 10^7*x` drawn as `0.01*x` and `sin(x) + 10^8 - 10^8` drawn as `sin(x) + 0.1` are not Checked). This is the check's acceptance contract (ruling 120): the true value v lies in [lo, hi], so at every counted point the plotted value is within 2W of v (about 2e-6·max(1, abs(v)) at the default tolerance), and a plot that differs from the truth by less reads Checked. Fail with witness `point` at the first clean abscissa where `approxEqual(claimed, reference, 1e3·tol, T)` is false, with `reference` the `interp.evalReal` value and T the term scale at x (3.7), and the `evalInterval` enclosure of f at x excludes `claimed(x)`; any other disagreement makes the check skipped `inconclusive` (3.7). An AST containing `erf` is skipped `unsupported` (3.8). `evidence` holds the 64 samples for the sparkline. |
| `graph.relationSigns` (numeric) | For `verifyRelationSamples`: 64 seeded (x, y) points in window × yWindow. Compare sign(claimed(x, y)) with the sign of lhs − rhs computed by `interp.ts`. Drop points where either value is non-finite or abs(lhs − rhs) ≤ 1e-9·max(1, abs(lhs), abs(rhs)) (on the boundary). Pass if every clean sign agrees and at least 8 points are clean. A sign agreement counts only where the `evalInterval` enclosures of lhs and rhs at the point are disjoint in the agreed order (lhs above rhs for a positive sign, below it for a negative one; an infinite end is allowed, the comparison stays rigorous); an agreement they do not certify makes the check skipped `inconclusive`, never a fail (ruling 116; the check's acceptance contract, ruling 120). Fail with witness `point` at {x, y} at the first disagreement where abs(lhs − rhs) > 1e-6·max(1, abs(lhs), abs(rhs)) (1e3 times the boundary band) and the `evalInterval` enclosure of lhs − rhs excludes 0 on the side opposite to sign(claimed(x, y)); any other disagreement makes the check skipped `inconclusive`. |
| `derivative.polynomialIdentity` (exact) | Applies when f and the claim are polynomials in all their variables. Pass if `polyDerivative(polyFromAst(f), variable)` equals `polyFromAst(claimed)`. If the normal forms differ, apply the float-literal rule of 3.8 (`polyNearlyEqual`): when every differing coefficient pair agrees within 8·Number.EPSILON relative, the check is skipped `inconclusive` and the numeric check decides. Otherwise fail with witness `point` at the first point of the exact witness search (3.8) where the exact difference exceeds 1e-6·max(1, abs of either side); if the search finds none, or the expressions have more than 3 variables, the check is skipped `inconclusive` and the numeric check decides. |
| `derivative.dualNumber` (numeric) | 24 seeded probes (3.7). At each, evaluate f with dual numbers seeded on `variable` (`interp.evalDual`) and the claim with `interp.evalReal`. Compare only on the domain of f: points where either side is NaN are dropped, at least 8 clean points are required, and the assumption `domain.common` is recorded. Pass if every clean probe is counted. A clean probe is counted only where (1) every node of f and of the claim has an `evalInterval` enclosure at the probe with two finite ends and hi − lo ≤ 1e3·tol·max(1, abs(lo), abs(hi)), tol the check's tolerance (1e-8 by default; `evalIntervalNodes`), and (2) for one of the steps h = 2^-20 and h = 2^-10 times max(1, abs(x)), the interval enclosure [lo, hi] of the central secant slope (F(x + h) − F(x − h)) / (2h) of f has two finite ends and hi − lo ≤ W, W = 1e3·tol·max(1, abs(lo), abs(hi)), and both the dual derivative and the claim's value lie in [lo − W, hi + W] (ruling 122), and (3) `approxEqual(dual, claim, tol, T)` holds, with T the larger term scale of the derivative parts of f's top-level terms and of the claim's terms; (3) can only refuse a probe, so the term scale T never widens a pass (ruling 124). A clean probe that is not counted makes the check skipped `inconclusive` (ruling 116: `sin(x + 10^20 - 10^20)` claimed `1` and `(x + 10^20)*(x - 10^20) + sin(x)` claimed `cos(x)` are not Checked; ruling 122: `sin(x)` claimed `cos(x) + 100 + 10^11 - 10^11` and `10^6*x - 10^6*x + sin(x)` claimed `cos(x) + 0.01` are not Checked). This is the check's acceptance contract (ruling 120): the secant slope lies in [lo, hi], so the dual derivative and the claim's value each lie within 2W of it, and no absorbed term and no cancellation in the float evaluation of f, of its dual part or of the claim can produce a pass; the secant slope differs from f'(x) by a term in h^2 that the check does not bound, so a pass stays numeric evidence (Checked), never a proof. It never fails: a dual number has no interval enclosure in 2.0, so a disagreement of any size makes the check skipped `inconclusive` (3.7). A wrong polynomial derivative is refuted exactly by `derivative.polynomialIdentity`; a wrong non-polynomial derivative ends Unverified (2.1, accepted limitations). |

**Literals the float cannot hold** (rulings 110 a, 111 to 113 and 115). The parser stores a numeric literal as a float, so `10000000000000001 - 10000000000000000` reaches the verifier as 0, and the interval kernel takes the stored float for the typed number (`interp.ts:936`: an integer-valued float up to 2^53 is an exact point, so `9007199254740993 - 9007199254740992` claimed 1 would be refuted). `verifyEvaluation`, `verifyGraphSamples`, `verifyRelationSamples`, `verifyDerivative` and `verifyRoots` (3.6.1) therefore test every text they are given (the expression, the equation, the claimed expression) with `literalsAreExact` (`verify/entry.ts`) before any check runs. A numeric literal is exact when the decimal it spells equals the shortest round-trip decimal of its float: the canonical form of the token (its significant digits with leading and trailing zeros removed, and the power of ten) equals the canonical form of `String(Number(token))`; an input is exact when every literal is. A number the parser reads that is not a plain decimal (digits, an optional fraction, an optional exponent) is never exact: a radix literal (`0x`, `0b` or `0o`, in either case, with or without a fraction or a word-size suffix; `0x20000000000001` is stored as 2^53) makes the input inexact, while an identifier such as `x0b1` and the product `10x` stay exact. Names are skipped whole by the tokenizer's own rule (mathjs `isAlpha`), so the digits of a name are never read and a name ending in `0e` does not take the next literal as its exponent (`x0e+10000000000000001` is inexact: its 17-digit literal is read on its own). A text with a quote (`"` or `'`) is inexact: mathjs decodes escapes in a string, and both kernels read a string constant with `Number`. The helper is held to one contract (ruling 115): when it answers true, every numeric constant the parser produces from the text holds exactly the number typed; `entry.test.ts` pins it as a differential property, the same text parsed by mathjs with `number: 'number'` and with `number: 'BigNumber'` and compared constant by constant on six seeds. So `10000000000000001`, `9007199254740993`, `2.0000000000000001`, `0.30000000000000001` and `1e999` are not exact, and `0.1`, `3.141592653589793`, `0.9000000000000001`, `9007199254740992` and `1e23` are. When a literal is not exact, every check of the receipt is skipped `unsupported`, exact, enclosure and sampled alike (a sampled check would compare two readings of the same wrong number), the verdict is Unverified and `certifiedValue` returns null; on the Line such an input shows no view (P7). An exact literal is safe on every route: the exact-rational route reads the float's shortest decimal, which is then the typed number; the interval route takes an integer-valued float up to 2^53 as exact, and a typed literal whose shortest decimal is that integer is that integer; every other literal is widened by the kernel.

#### 3.6.3 Calculus, factorization and identity (S4)

```ts
// verify/calculus.ts (continued)
export function verifyAntiderivative(
  f: string, claimed: string, variable: string, options?: VerifyOptions,
): Receipt; // operation 'integrate'; the claim excludes "+ C"; assumption 'constant.integration'

export type DefiniteClaim = { readonly kind: 'value'; readonly value: number } | { readonly kind: 'diverges' };
export function verifyDefiniteIntegral(
  f: string, variable: string, a: number, b: number, claimed: DefiniteClaim, options?: VerifyOptions,
): Receipt; // operation 'integrateDefinite'

export type LimitPointArg = number | '+inf' | '-inf';
export type LimitClaim =
  | { readonly kind: 'value'; readonly value: number }
  | { readonly kind: '+inf' } | { readonly kind: '-inf' } | { readonly kind: 'dne' };
export function verifyLimit(
  f: string, variable: string, point: LimitPointArg, direction: 'both' | 'left' | 'right',
  claimed: LimitClaim, options?: VerifyOptions,
): Receipt; // operation 'limit'

// verify/identity.ts
export function verifyFactorization(original: string, factored: string, options?: VerifyOptions): Receipt; // 'factor'
export interface IdentityClaim { readonly equal: boolean }
export function verifyIdentity(
  left: string, right: string, claimed: IdentityClaim, options?: VerifyOptions,
): Receipt; // operation 'identity'
/** Decide equality and produce the claim plus its receipt in one call (used by the Check view). */
export function decideIdentity(left: string, right: string, options?: VerifyOptions): {
  readonly equal: boolean | null;   // null: undecided (receipt unverified)
  readonly witness?: Extract<Witness, { kind: 'point' }>;
  readonly receipt: Receipt;
};
```

**The Riemann enclosure R** (`quadrature.ts`), the one interval route for definite integrals. The 4001 scan points of `definite.poleScan` cut [a, b] into 4000 panels. R is the sum over the panels [xᵢ, xᵢ₊₁] of `evalInterval(f, { vars: { [variable]: { lo: xᵢ, hi: xᵢ₊₁ } } })` times the panel width, added with outward rounding (`InterpContext.vars` accepts an `Interval`, 3.8). A panel enclosure with an infinite bound makes R infinite on that side. R contains the integral whenever the integral exists (a lower bound of +∞ means it diverges to +∞), and a finite R proves f bounded on [a, b], so its integral is finite. On the reference cases: ∫ from 0 to 10^-4 of x gives R = 5e-9 ± 1.3e-12; 1/x² on [0, 1] or [−1, 1] gives a lower bound of about 6.6e3 and an infinite upper bound; 1/x on [0, 1] a lower bound of about 8.87; 1/sqrt(abs(x)) and 10^7/sqrt(x) a lower bound below the true value and an infinite upper bound; 1/(x² + 10^-20) on [−1, 1] a finite R that contains π·10^10.

| Check | Rule |
|---|---|
| `antiderivative.polynomialIdentity` (exact) | f and claim polynomial: pass if `polyDerivative(polyFromAst(claimed), variable)` equals `polyFromAst(f)`; constant offsets are irrelevant by construction. Unequal forms follow the float-literal rule of 3.8 (`polyNearlyEqual`: near-equal coefficients make the check skipped `inconclusive`), else fail with witness `point` from the exact witness search (3.8), as for the derivative. |
| `antiderivative.dualNumber` (numeric) | The dual-number derivative of the claim against f at 24 seeded probes, compared with `approxEqual(·, ·, 1e-8, T)` (3.7) on the domain of the claim F only: points where either side is NaN are dropped, at least 8 clean points are required, and `domain.common` is recorded. Comparing derivatives makes `+ C` irrelevant, and comparing on the common domain makes ln abs(x) versus ln x irrelevant. It never fails (no interval enclosure of a dual number in 2.0, 3.7): a disagreement of any size makes the check skipped `inconclusive`. ∫2ax dx = x² (me-symbolic-04) disagrees here (at a = 1.73, x = −0.41 the claim's derivative is −0.82 and f is −1.4186) and is refuted exactly by `antiderivative.polynomialIdentity`. |
| `definite.poleScan` (numeric) | 4001 points on [a, b], both endpoints included, plus golden-section refinement of local maxima of abs(f). A point p is a singularity when f(p) is ±Infinity, or when abs(f) exceeds 1e8 near p and abs(f(p ∓ d_{j+1})) ≥ 2·abs(f(p ∓ d_j)) for d_j = (b − a)·10^−j, j = 3..8 (from inside the interval at an endpoint, from both sides at a refined interior maximum). A function that is large but bounded at p is not singular: x⁵ on [0, 100] reaches 1e10 at b, but each step toward b changes it by a factor near 1. The scan never discharges `definite.value`: on a pass (no singularity) it carries `obligations: []`. A found singularity p, under either claim kind, makes the check skipped `inconclusive` with p in params, and hands p to `definite.divergence`. |
| `definite.signBound` (numeric) | Carries `obligations: []` on a pass. If every panel enclosure of f has a lower bound ≥ 0 and the claimed value is below −1e-12, it fails with witness `bound` (`samples`: 4000 panels; `min`: the smallest panel lower bound; `max`: the largest panel upper bound; `claim`), symmetric for upper bounds ≤ 0 and a claim above 1e-12: R then excludes the claim (an interval contradiction). If the panel enclosures have one sign and the claim agrees with it, it passes; if they have no common sign, it is skipped `inconclusive`. Not emitted for `diverges` claims. |
| `definite.quadrature` (numeric), `value` claims | Composite 20-point Gauss-Legendre (GL20; nodes and weights as literal constants in `quadrature.ts`, taken from a published table and tested against ∫ from 0 to π of sin = 2 to 1e-13) with 16 and 32 panels, giving Q16 and Q32, and A32 the 32-panel quadrature of abs(f); tolerance τ = max(1e-8·max(abs(Q32), A32), 10·abs(Q32 − Q16)). It fails with witness `value` (expected: R, as '[lo, hi]') only when R excludes the claim, and, if Q32 was computed and is stable, abs(claim − Q32) also exceeds 1e3·τ (the precondition of 3.7). Otherwise: if a singularity was found, skipped `unsupported`; if abs(Q32 − Q16) > 1e-6·max(abs(Q32), A32), skipped `unstable`; pass if abs(claim − Q32) ≤ τ; else skipped `inconclusive`. A pass is sampled evidence: params carry `samples` (640 nodes), `lo` = a, `hi` = b and `panels` (32), and the receipt line states the panel count, because a feature narrower than a panel can be missed (2.1, accepted limitations). |
| `definite.divergence` (numeric) | Runs for both claim kinds, on each side of each singularity p; for a `diverges` claim with no singularity found it consists of the R test below alone. For k = 2..8, integrate [a, p − 10^−k] (and/or [p + 10^−k, b]) on a geometric mesh split at p ∓ 10^−j, j = 0..k, with GL20 and 4 panels per piece, giving Qₖ; let Δₖ = abs(Qₖ − Qₖ₋₁). Uniform panels cannot resolve the pole (32 panels level off near 2.7e4 for 1/x²), hence the mesh. **Diverging:** abs(Qₖ) increases with k, Δ₈ ≥ Δ₇/2, and abs(Q₈) > 1e3·max(1, abs(Q₂)). **Converging:** Δ₈ < Δ₇/2 < Δ₆/4 and Δ₈ ≤ 1e-3·max(1, abs(Q₈)). The diverging and converging tests are mutually exclusive (Δ₈ ≥ Δ₇/2 against Δ₈ < Δ₇/2). Otherwise undecided. A finite R vetoes a diverging result, which then counts as undecided (1/(x² + 10^-20) on [−1, 1] shows pole ratios near 100 and partial integrals near 1e8 but is bounded). On the reference cases: 1/x² diverges (Qₖ = 10^k − 1); 1/x is undecided (Qₖ = k·ln 10, constant Δ); 1/sqrt(abs(x)) and 10^7/sqrt(x) converge (Δ shrinks by 1/sqrt(10) per step). For a `diverges` claim: a finite R fails with witness `value` (expected 'finite, within [lo, hi]'), an interval contradiction, because a bounded integrand has a finite integral; otherwise diverging passes (sampled evidence), and converging or undecided is skipped `inconclusive`, never failed. For a `value` claim it never fails: diverging, converging and undecided are all skipped `inconclusive`, and `definite.quadrature` and `definite.signBound` decide through R. |
| `limit.rational` (exact) | Runs before `limit.sequences`. Applies when f is a polynomial, or a quotient p/q at the top of the AST, with p and q polynomials in the limit variable alone with rational coefficients (`polyFromAst`, `univariate`), and the point is a finite number (read by `rationalFromNumber`) or ±∞; otherwise skipped `unsupported`. Computes the limit exactly with `rationalFunctionLimit` (3.8). At a finite c: divide (x − c)^m out of p and q exactly, then evaluate; when a zero of q remains, take each side's sign from the order of that zero and the sign of the remaining quotient at c (an odd order gives opposite infinities, so the two-sided limit does not exist). At ±∞: compare the degrees and the leading coefficients. A match passes: the claim kind equals the exact kind and, for a finite limit L, abs(claim − L) ≤ 4·Number.EPSILON·abs(L) (the claim must be 0 when L is 0). A mismatch fails with witness `value` (expected: the exact limit, or 'does not exist'), an exact-rational contradiction. Params carry `limit`, the exact limit as plain text. Decides me-symbolic-02 (lim x→0 of 1/x is not +∞), and proves lim x→0 of 1/x = DNE, lim x→0 of x = 0, lim x→+∞ of (2x + 1)/(x − 3) = 2, lim x→+∞ of 10^20/(x + 10^20) = 0 and lim x→0 of 1/(x + 10^-20) = 10^20, which the samples of `limit.sequences` misread. |
| `limit.sequences` (numeric) | Samples: xₖ = p ± uₖ·10^−k (finite p) or ±uₖ·10^k (infinite p), k = 1..10, with uₖ uniform in [1, 10) from the check's stream, one stream per side. A sample is cancelled if any `+` or `−` node in f loses more than 8 digits there (abs(result) < 1e-8·max(abs(left), abs(right))). A finite sample is absorbed if `evalInterval` (3.8) of f at xₖ has width above 1e-6·M, where M is the largest absolute value among the side's finite samples up to and including this one: rounding, absorption or cancellation could have moved it (1 + 1/x² is exactly 1 once x² > 2^53, so (1 + 1/x²)^(x²) jumps from about e to 1, and ln(1 + x³)/x³ drops from about 1 to 0 below x ≈ 5e-6). A ±Infinity sample is usable with that sign; a NaN sample ends the usable run. A side uses only the samples before its first cancelled, absorbed or NaN one. A side converges to L ≠ 0 if its last three usable values agree within 1e-6·abs(mean), and its value L is the last usable sample. It converges to 0 if its last three absolute values do not increase and the last is ≤ 1e-6·(the largest absolute value over the side); exact zeros from underflow (e^(−1/x) as x → 0+) count, and absorbed zeros never reach this test. It diverges to ±∞ if abs(f) is monotone, exceeds 1e8 and keeps a constant sign. Fewer than three usable samples, or none of these: undecided. Let spread be the largest pairwise difference among the side's last three values. A `value` claim v matches when every requested side converges and abs(v − L) ≤ max(1e-6·abs(L), 10·spread), with 1e-12 in place of 1e-6·abs(L) when L = 0. A `+inf` or `-inf` claim matches when every requested side diverges with that sign. A `dne` claim matches when the sides diverge to opposite infinities, when one side converges and the other diverges, or when they converge to L1 and L2 that do not match by the same rule. When a side converges to 0, params carry `scale`, the last usable absolute sample of that side, and the pass line is `witness.checks.limit.sequences.lineZero`, which states that the limit is 0 only down to that size: a nonzero limit smaller than `scale` is not told apart from 0 (lim x→0+ of sin(x) + 10^-8 passes as 0 at scale about 1e-8; 2.1, accepted limitations). Params carry `samples` (the usable samples), `lo` and `hi` (1e-10 and 1 for abs(x − p) at a finite point, 10 and 1e11 for abs(x) at ±∞), so a pass states the range it covers. It never fails (3.7): a mismatch is skipped `inconclusive` (claim +∞ for 1/x at 0, whose left side reaches about −1e10, is refuted by `limit.rational`, not here). Any undecided side also makes the check skipped `inconclusive`. |
| `factor.polynomialIdentity` (exact) | Both polynomial: pass if their normal forms in `poly.ts` are equal. Unequal forms follow the float-literal rule of 3.8; otherwise fail with witness `point` at the first point of the exact witness search (3.8) where they differ exactly (skipped `inconclusive` if it finds none or there are more than 3 variables). Refutes factor(x³ − x² + x − 1) = 1·(x − 1) (me-core-13): x = 0 and x = 1 agree, x = −1 gives −4 against −2. Refutes 2a + 4 claimed as 2(x + 2) (me-symbolic-06), which agree along a = x: with variables (a, x), max-norm 0 gives (0, 0), equal, and max-norm 1 reaches (−1, 0), where 2 differs from 4. |
| `factor.probe` (numeric) | 24 seeded probes through `interp.ts`, `approxEqual(·, ·, 1e-9, T)` (3.7); an equality claim, so the domain-mismatch rule of 3.7 applies. A would-be pass must also pass the interval re-check of `identity.probe`'s equal band; a re-check that cannot confirm it makes the check skipped `inconclusive`. Fail with witness `point` at the first clean probe whose scaled discrepancy (d of `identity.probe`) exceeds 1e-6, 1e3 times the tolerance, and whose `evalInterval` enclosures of the two sides are disjoint; any other disagreement makes the check skipped `inconclusive` (3.7). |
| `identity.polynomial` (exact) | Both polynomial: decide equality exactly, with the float-literal rule of 3.8 for near-equal coefficients (skipped `inconclusive`). For `equal: false` claims, pass when the forms differ beyond that rule and attach the witness point from the exact witness search (3.8) in params (skipped `inconclusive` if it finds none or there are more than 3 variables); fail when they are equal (witness `value`: expected 'identical normal forms'). |
| `identity.probe` (numeric) | 24 seeded probes, an equality claim for the domain-mismatch rule of 3.7. Let d = the largest, over clean probes, of abs(L − R)/max(abs(L), abs(R), T) with T the term scale (3.7). **Equal band:** d ≤ 1e-9, and the interval re-check confirms it at every clean probe: `evalInterval` (3.8) of L and of R gives two intervals that overlap and whose hull has width ≤ 1e-9·max(abs(L), abs(R), Number.MIN_VALUE). The re-check drops the term scale T, so a discrepancy that large cancelling terms hide below the scaled tolerance can never yield Checked-equal. A probe whose intervals are disjoint or whose hull is wider than the bound means the re-check cannot confirm equality: the check is in the middle band, because a difference below the 1e3 margin is never a ground to fail (3.7). **Different band:** d > 1e-6 (1e3 times the 1e-9 tolerance) at a probe x*, and re-evaluating both sides at x* with `evalInterval` (3.8) gives disjoint intervals. x* goes into params as the counterexample. **Middle band:** everything else (1e-9 < d ≤ 1e-6; a large d whose intervals overlap, which is cancellation, not difference; or d ≤ 1e-9 with a re-check that cannot confirm equality). For `equal: true`: the equal band passes, the different band fails with witness `point`, the middle band is skipped `inconclusive`. For `equal: false`: the different band passes; the equal and middle bands are skipped `inconclusive` (agreement at samples cannot refute a claimed difference, C1; only `identity.polynomial` can, exactly). |

`decideIdentity` runs `identity.polynomial` when both sides are polynomial (result `proved` either way, unless the float-literal rule or a failed witness search makes it inconclusive, in which case the bands below decide). Otherwise it uses the three bands of `identity.probe`: the equal band gives `equal: true`, checked; the different band gives `equal: false`, checked, with witness x*; the middle band gives `equal: null` with an `unverified` receipt (`identity.probe` skipped `inconclusive`). It also returns `equal: null` when no method can decide (for example too few clean samples), so an undecided interval re-check gives an Unverified receipt, never Checked-equal. Example of the middle band: `(sin(x)+10^10)^2 - 10^20 ?= sin(x)^2 + 2*10^10*sin(x)` differs by about ulp(1e20) = 16384 under cancellation. Its scaled d is about 1e-16, inside the equal band, but the interval of the left side is about 1e5 wide against values near 1e10, so the re-check cannot decide: it is never decided "not equal" and never Checked equal, and `decideIdentity` returns `equal: null`.

**Convergent improper integrals are always Unverified in 2.0.** When `definite.poleScan` finds a singularity, a `value` claim can only be refuted (by `definite.quadrature` or `definite.signBound`, when R excludes it), never checked: `definite.divergence` is skipped `inconclusive` and `definite.quadrature` is skipped `unsupported`, so the receipt is unverified (∫ from 0 to 1 of 10^7/sqrt(x) dx = 2·10^7 included: R contains 2·10^7, and its partial integrals converge, so the large Q₈ is not read as divergence). Improper-integral receipts are 2.1 (7.1).

### 3.7 Probing, tolerance and seeds (`verify/probe.ts`)

```ts
export interface ProbePlan {
  readonly variables: readonly string[];
  readonly count: number;                      // default DEFAULT_SAMPLES (24)
  readonly window: readonly [number, number];
}
/** Deterministic probe points; one independent stream per check id. */
export function probePoints(
  plan: ProbePlan, seed: string, checkId: CheckId,
): ReadonlyArray<Readonly<Record<string, number>>>;
/** Scaled tolerance: abs(a − b) ≤ tol·max(abs(a), abs(b), scale). `scale` is the term scale T of 3.6.1
 *  at the same point, the larger of T(claim side) and T(reference side); for dual numbers, the sum of the
 *  absolute derivative parts of the top-level terms. Floored at Number.MIN_VALUE. */
export function approxEqual(a: number, b: number, tol: number, scale: number): boolean;
/** Clean means finite and abs(v) ≤ 1e12. */
export function isClean(v: number): boolean;
/** `${operation}|${formatAst(inputAst)}|${claim}` */
export function deriveSeed(operation: Operation, inputAst: ExpressionNode, claim: string): string;
```

The tolerance has no absolute floor of 1: large cancelling terms stay tolerated (`sin(x)^2 + cos(x)^2 - 1` against 0 has scale 2), while a small true value is no longer read as 0 (`sin(10^-10)` claimed 0 fails).

- **Seed.** `Receipt.readAs` is `formatAst` of the parsed input (3.1), and the default seed is `${operation}|${formatAst(inputAst)}|${claim}`.
- **Streams.** Each check draws from `createSeededRandom(seed + '#' + checkId)` (`problems/templates/seeded-rng.ts`). Adding or removing a check never shifts another check's points. Variables are sorted by code point; for point i, then for each variable in that order, `u = rng()` is drawn once.
- **Point layout.** For n = `count`, the last t = min(6, max(1, floor(n/4))) points are tail points, uniform on [0.1, 3) (0.1 + u·2.9, u in [0, 1)), so `sqrt` and `log` inputs still collect clean points; the others are window points, lo + u·(hi − lo). This is the layout `checkEquivalence` uses (`equivalence.ts`), re-implemented here, not imported. Graph checks use fixed abscissae first (3.6.2), then their 56 draws.
- **Windows.** Identity-style checks (`*.dualNumber`, `*.probe`, `roots.allRealsProbe`): [−5, 5]. Root scans: D from 3.6.1. Graph: the plotted window. Definite integrals: [a, b]. A caller's `domain` option overrides all of these except the definite integral.
- **Clean-sample floor.** `MIN_CLEAN_SAMPLES` = 8. Below it the check is skipped `insufficient-samples` (P3).
- **Domain mismatch** depends on the check. (a) Equality claims (`identity.probe`, `factor.probe`): any probe where exactly one side is NaN (a domain error, not an overflow) makes the check skipped `domain-mismatch`, never failed, and `decideIdentity` returns `equal: null`. A threshold on the share of such probes would make verdicts a seed lottery: `ln(x^2) ?= 2*ln(x)`, false over ℝ, would be Checked equal whenever few window probes were negative. (b) `derivative.dualNumber` and `antiderivative.dualNumber` compare only on the domain of the expression being differentiated (f, or the claim F): points where either side is NaN are dropped, `MIN_CLEAN_SAMPLES` clean points are required, and the assumption `domain.common` is recorded. (c) `roots.allRealsProbe` fails on a NaN of F (3.6.1 step 3).
- **Refutation rule (C1, C2): no sampled check may fail.** A check fails only through (a) an exact-rational contradiction, (b) disjoint `evalInterval` (3.8) enclosures at a point, or (c) a structural contradiction. A sampled or float mismatch of any size is skipped `inconclusive`. A numeric pass within its tolerance (table below) remains evidence, and its receipt states the range it covers (P5). The checks apply this as follows.
  - Where a check compares against a float tolerance and `evalInterval` applies (`graph.samples`, `graph.relationSigns`, `roots.allRealsProbe`, `roots.substitute`, `value.dualEvaluation`, `factor.probe`, `identity.probe`): fail at the first clean probe beyond 1e3 times the tolerance whose `evalInterval` enclosures are disjoint (for a residual F against 0, the enclosure of F excludes 0; for a claimed value, the enclosure excludes it). If none qualifies but some probe exceeds the tolerance, the check is skipped `inconclusive`. The 1e3 margin is a precondition for attempting the interval contradiction, never a sufficient ground to fail.
  - Interval routes over a region: `roots.signScan` fails only on an interval-certified sign change (3.6.1 step 7); `definite.quadrature`, `definite.signBound` and the `diverges` branch of `definite.divergence` fail only through the Riemann enclosure R (3.6.3).
  - Checks with no interval enclosure never fail: `derivative.dualNumber`, `antiderivative.dualNumber`, `limit.sequences`, and `definite.divergence` against a `value` claim. A mismatch is skipped `inconclusive`.
  - Exact checks (`*.polynomialIdentity`, `identity.polynomial`, `roots.identicallyZero`, `roots.exactIsolation`, `roots.sturmCount`, `value.exactRational`, `limit.rational`) fail only on an exact contradiction; `value.specialAngle` fails only beyond 1e3 times its tolerance, outside the enclosure of the exact table value.
  - Structural contradictions: a claimed root or an all-reals probe where F has a domain error or a pole proved exactly (`nonFiniteCause`, 3.8; an overflow never counts, and neither does a candidate pole the exact prover cannot prove, cause `unresolved`: revision ruling 31), a value claimed for tan at an odd multiple of 90° (π/2), and a claimed root that is NaN or ±Infinity (`roots.finite`).
  - Agreement at samples never fails a claim of difference (`identity.probe` with `equal: false`, 3.6.3).

  Every fail rule in 3.6 conforms to this rule, and every must-refute fixture of 2.1, 6.1, 6.3 and 6.4 names the exact, interval or structural route that reaches it.
- **Non-analytic functions.** If either side contains `floor`, `ceil` or `round`, a numeric identity check can fail but never pass; a would-be pass becomes skipped `inconclusive` (the reasoning of `NON_ANALYTIC_FUNCTIONS` in `equivalence.ts`).
- **Budget.** `start = now()` at entry. Before each check, if `now() − start >= budgetMs`, that check and every later one is emitted as skipped `budget`. With this rule `budgetMs: 0` skips every check under any clock resolution. A NaN `budgetMs` reads as `DEFAULT_BUDGET_MS`. A `now()` reading that is not finite (the entry reading included), or is earlier than the entry reading, latches the budget as exhausted: every later check is skipped `budget`, and `elapsedMs` is 0 for such a reading, never NaN (review EK-2; `budget.test.ts`). P6 (a budget skip may only lower a verdict): before `combineVerdict`, a numeric check that passed or failed on an obligation whose exact check was skipped `budget` is re-emitted as skipped `budget`, a fail because rule 1a could not weigh it, and a pass because the exact check could have refuted it (controller ruling 63: `x^3 - 3*x^2 + 3*x - 1 = 0` claimed {1.001} passes `roots.substitute` by the term scale and is refuted by `roots.exactIsolation`). A running check finishes; each is bounded (at most 4001 interpreter evaluations plus the 4000 panel enclosures of R, a Sturm computation of degree ≤ 24 together with at most 24 root disks and their pairwise disjointness tests, every value capped at 4096 bits (revision ruling 33, controller ruling 54), or the divergence mesh of 3.6.3). `roots.signScan` makes at most 2001 grid evaluations plus 32 golden-section evaluations for each of at most 62 minima, and one `continuousOver` pass per candidate cell, and for polynomial F (degree at most 64, the `polyFromAst` cap) at most two interval Horner passes per cell over its 2000 cells plus at most 2001 point passes (controller ruling 59; 8 ms measured for degree 64 on 2026-11-17); `roots.sturmCount`'s bisection visits at most 4096 intervals (controller ruling 49, D5); a check that would exceed its bound is skipped `inconclusive`. `verifyRoots` checks at most `MAX_CLAIMS` = 1024 claimed values: above it every step after `roots.finite` is skipped `too-large` (controller ruling 65; 3.6.1 "Entry and size").

| Comparison | Default tolerance |
|---|---|
| Value against the interpreter (`*.probe`; `graph.samples` in a fail, at 1e3 times the tolerance) | `approxEqual(·, ·, 1e-9, T)`; a `graph.samples` pass is measured against the enclosure instead: the plotted value within W = 1e3·tol·max(1, abs(lo), abs(hi)) of a localized enclosure [lo, hi] of f at x, with `approxEqual(·, ·, 1e-9, T)` kept beside it, where it can only refuse a point: the term scale T never widens a pass (3.6.2, rulings 122 and 124) |
| Equality claims passing as equal (`identity.probe`, `factor.probe`) | `approxEqual(·, ·, 1e-9, T)`, then the interval re-check at every clean probe: overlapping `evalInterval` hulls of width ≤ 1e-9·max(abs(L), abs(R), Number.MIN_VALUE), with no term scale (3.6.3) |
| Value against outward-rounded intervals (`value.dualEvaluation`) | claim inside the interval, width ≤ 1e-9·max(abs(midpoint), Number.MIN_VALUE) |
| Derivative and antiderivative through dual numbers | `approxEqual(·, ·, 1e-8, T)` for `antiderivative.dualNumber`; a `derivative.dualNumber` pass is measured against the enclosure of a secant slope instead: the dual derivative and the claim's value within W = 1e3·tol·max(1, abs(lo), abs(hi)) of it, tol 1e-8, with `approxEqual(·, ·, 1e-8, T)` kept beside it, where it can only refuse a probe: the term scale T never widens a pass (3.6.2, rulings 122 and 124) |
| Root residual, to pass (`roots.substitute` (ii), each clean probe of `roots.allRealsProbe`) | the pass tolerance 1e-9·T(r), no floor, finite (a term sum T that overflowed to Infinity would admit every residual), the point enclosure of F at r finite, within ±(1e-9·T(r) + 2^−1022) (controller rulings 35 and 38) and holding 0 (revision ruling 36 (a)), and no operation in the evaluation of F at r underflowed (`underflowsAnywhere`, 3.8; revision ruling 30); for `roots.substitute` also the localization of revision ruling 36 (b) (next row), never for an all-reals probe; an all-reals probe instead also needs the enclosure within ±(1e-9·min(1, T(x)) + 2^−1022), an absolute cap (controller ruling 81). `options.tolerance` replaces 1e-9 here and in the next two rows; it must be finite, positive and at most 1e-6 (controller ruling 37) |
| Root localization, real claim (`roots.substitute` (ii), revision ruling 36 (b), refined by controller rulings 76 and 80) | unless the enclosure at r lies within ±2^−1022 (and no operation underflowed), with d = h(r) = 1e-9·max(1, abs(r)) (`hOf`, controller ruling 80) and r ± d finite floats, the point enclosures of F at r − d and r + d are finite and exclude 0 with opposite signs, and F is certified continuous on [r − d, r + d] (`continuousOver`) |
| Root membership, complex claim (`roots.substitute`, revision ruling 38) | the exact root-disk radius r(z) ≤ tol·max(1, abs(z)), tol = `options.tolerance` ?? 1e-9 read as an exact rational, compared as n²·abs(G(z))² ≤ tol²·max(1, abs(z)²)·abs(G′(z))² (`diskWithin`, 3.8); each produced value capped at 4096 bits (`too-large`); G′(z) = 0 at a non-root is undecided; no float residual (the complex Horner residual of controller rulings 22 and 32 granted a pass until revision ruling 38) |
| Near-root zone (rulings 62 and 68; step 5's fail, step 6's drop test and disk width) | 1e-4·max(1, abs(z)) (r² ≤ 1e-8·max(1, abs(z)²), cross-multiplied in step 6); it never grants membership (revision ruling 38) |
| Far abscissae of `roots.allRealsProbe` (revision ruling 37) | ±10^k for k = 1, 2, 3, 4, 6, 9, 12, 15 (16 points, `FAR_PROBES`), probed after the 24 window probes under the same rules; not counted toward `MIN_CLEAN_SAMPLES`; named by the param `far` |
| Root residual scale, for a fail precondition or an inconclusive trigger (the 1e3 bar of `roots.allRealsProbe` and `roots.substitute` (iv); `roots.signScan` (a), (a′), (b)) | the residual scale 1e-9·max(1, T(r)), absolute (controller ruling 21) |
| Exact rational against the engine float | membership in the outward-rounded interval evaluation of the same AST (3.6.2); no fixed tolerance |
| Special angle against the table | 4·Number.EPSILON·max(1, abs(θ)) |
| Exact polynomial forms with float-literal coefficients | 8·Number.EPSILON relative per coefficient, then inconclusive (3.8) |
| Quadrature | τ = max(1e-8·max(abs(Q32), A32), 10·abs(Q32 − Q16)) to pass; a fail needs R to exclude the claim (3.6.3) |
| Exact rational-function limit (`limit.rational`) | 4·Number.EPSILON·abs(L), relative; exactly 0 when L = 0 |
| Limit convergence and claim match | 3.6.3 `limit.sequences` (pass only) |

### 3.8 The independent kernels: `interp.ts`, `rational.ts`, `poly.ts`

These files are written from the mathematical definitions, not ported from `parser/evaluator.ts`, `symbolic/*` or `cas/*`. A reviewer rejects a diff that copies producer code into them.

```ts
// verify/interp.ts
export interface Interval { readonly lo: number; readonly hi: number }
export interface InterpContext {
  /** A number is a point. An Interval is read only by evalInterval (a panel or grid cell);
   *  evalReal and evalDual give NaN for it. */
  readonly vars: Readonly<Record<string, number | Interval>>;
  readonly angleUnit: AngleUnit;
}
/** NaN on any domain error, unknown symbol or unknown function; never throws. */
export function evalReal(ast: ExpressionNode, ctx: InterpContext): number;
export interface Dual { readonly v: number; readonly d: number }
/** Forward-mode automatic differentiation with respect to `wrt`. */
export function evalDual(ast: ExpressionNode, ctx: InterpContext, wrt: string): Dual;
/** Outward-rounded interval arithmetic. [NaN, NaN] when an argument enclosure lies wholly outside a
 *  function's domain; [−∞, ∞] when it straddles a domain boundary. */
export function evalInterval(ast: ExpressionNode, ctx: InterpContext): Interval;
/** The enclosure evalInterval gives every node (subtree) of `ast`, from one post-order pass: O(n)
 *  interval operations, never throws (controller ruling 40; the continuity certificate of 3.6.1). */
export function evalIntervalNodes(
  ast: ExpressionNode,
  ctx: InterpContext,
): ReadonlyMap<ExpressionNode, Interval>;
/** Why evalReal is not finite at a point: 'domain' (evalInterval meets an argument enclosure wholly
 *  outside a domain); 'pole' only when the singular operand is proved exactly singular (revision
 *  ruling 31); 'unresolved' for a candidate pole the prover cannot prove; else 'overflow'; null when
 *  evalReal is finite. A candidate pole is a divisor's enclosure, or the argument enclosure of tan,
 *  sec, csc, cot, gamma or ln at 0, that contains the singularity, with a finite, non-underflowed
 *  operand under the pole test, and for `/` and `%` a float divisor of exactly 0 (an underflowed or
 *  non-finite operand gives 'overflow'). The prover reads the point x as exactRational(x), the
 *  float's exact binary value (controller ruling 28: the float evalInterval and the 'domain' test
 *  read; literals keep their shortest decimal), and proves the operand u singular only by (a) u is
 *  rational-evaluable and evalRational gives exactly 0 (or the exact singular argument), or (b) a
 *  listed exact identity: f(w) with w proved exactly 0 for f in sin, tan, asin, atan, sinh, tanh,
 *  asinh, sqrt, cbrt, abs and positive integer powers; ln or log of an operand proved exactly 1; a
 *  product with a factor proved exactly 0 whose other factors are finite; degree-mode trig at an
 *  exact multiple by the exact quadrant reduction. It is sound and incomplete by design. Only
 *  'domain' and 'pole' are structural (3.7); 'overflow' and 'unresolved' leave a claim undecided
 *  and drop a probe. */
export function nonFiniteCause(
  ast: ExpressionNode, ctx: InterpContext,
): 'domain' | 'pole' | 'overflow' | 'unresolved' | null;
/** True when some node of `ast` has a finite evalReal value below 2^-1022 in magnitude (0 included)
 *  only because a non-zero value underflowed: exp of a finite argument; a product of finite operands
 *  that are each non-zero or underflowed; a quotient or power of such a left operand by a finite
 *  non-zero right operand; a sum or difference of finite operands that are each 0 or underflowed, one
 *  of them underflowed; a floored modulo of an underflowed operand by a finite non-zero divisor;
 *  unary minus, sqrt, cbrt, abs, sin, tan, asin, atan, sinh or tanh of an underflowed argument; a
 *  subnormal literal; degree-mode sin or tan of a finite argument that is no exact multiple of 90°
 *  (the definition the pole test already uses, applied at every node, one evaluation per node). A
 *  residual reached through it is no evidence for a pass (revision ruling 30); `2*x - 2*x` is 0
 *  exactly and never counts. Like evalReal it recurses in the AST's depth, which the 1024-node
 *  entry cap (3.6.1 "Entry and size") bounds. */
export function underflowsAnywhere(ast: ExpressionNode, ctx: InterpContext): boolean;
/** Compile once and evaluate many times (scans of 2001 to 4001 points). */
export function compileReal(
  ast: ExpressionNode, variable: string, ctx: Omit<InterpContext, 'vars'>,
  extra?: Readonly<Record<string, number>>,
): (x: number) => number;
export const LOG_SEMANTICS = 'natural' as const; // `log(x)` means ln, mirroring the engine today
```

Semantics: constants `pi`, `π`, `e`, `tau`, `τ`, `phi`, `φ`; binary `+ − * / ^ %`; unary `−` and `+`; every name in the `MathFunction` union of `parser/ast.ts` except `Si`, `Ci` and `li` (NaN). With `angleUnit: 'deg'`, the arguments of `sin`, `cos`, `tan`, `sec`, `csc` and `cot` are reduced exactly by quadrant (modulo 360, then the nearest multiple of 90°; exact values at multiples of 90°, NaN at poles) and the results of `asin`, `acos`, `atan`, `asec`, `acsc` and `acot` by 180/π; `sinh`, `cosh` and `tanh` are unaffected (the engine's convention, `parser/evaluator.ts:57-59`). `x^y` with x < 0 and non-integer y is NaN (real domain). A non-finite intermediate never yields a finite result (`1/(1+1/x)` at 0 is NaN); a non-finite result still propagates. The interpreter pins these conventions of the engine, each with a unit test (re-read `parser/evaluator.ts`, which the fix wave edits):
- `acot(x)` is π/2 − atan(x), in (0, π), computed without that subtraction's cancellation (atan(1/x) for x > 0, π + atan(1/x) for x < 0), so `acot(1e16)` is about 1e-16, never 0.
- `round` is `Math.round` (half toward +∞).
- `%` follows me-core-12 as landed. Before it lands, the interpreter uses floored modulo and the value view for an input with `%` and a negative operand is withheld (skipped `unsupported`), never refuted.
- `log(x, b)` is ln x / ln b (the parser accepts arity 1 or 2, `FUNCTION_ARITY` in `parser/parser.ts`).
- `factorial` only for integers 0..170, NaN otherwise; at an integer above 170 the NaN is an overflow (n! exists past the double range), so `nonFiniteCause` reads it as 'overflow', never 'domain', and its enclosure is [`Number.MAX_VALUE`, +∞].
- `erf` to 3e-15 relative (measured maximum 2.38e-15 at x = 5.9076, 90-digit reference, 2026-11-17), by the everywhere-convergent series of Abramowitz and Stegun 7.1.6, cited in the file. While the engine's `erf` is the Abramowitz-Stegun approximation (maximum error 1.5e-7), `value.dualEvaluation` and `graph.samples` report any AST containing `erf` as skipped `unsupported`, and a follow-up issue is filed.

`evalDual` for u^v: if v's derivative part is 0 and v.v is an integer, d = v·u^(v−1)·u′ for any sign of u (this includes u = 0 with integer v ≥ 1). If v's derivative part is 0 and v.v is not an integer, d = v·u^(v−1)·u′ for u > 0 and NaN otherwise. If v depends on `wrt`, d = u^v·(v′·ln u + v·u′/u) for u > 0 and NaN otherwise. So `sin(x)^2` has a defined derivative at every x.

`evalInterval`: each `+ − * /` widens its result by one ulp per side (next float up and down, by `DataView` bit steps); each `Math.*` call widens by two ulp. Constants enter as enclosing intervals: `pi`/`π` [Math.PI, nextUp(Math.PI)], `e` [Math.E, nextUp(Math.E)], `tau`/`τ` [2·Math.PI, nextUp(2·Math.PI)], `phi`/`φ` [nextDown(φ), nextUp(φ)] (Math.PI and Math.E lie below π and e, so each pair encloses the true constant). A literal that is not an integer of magnitude ≤ 2^53 enters as [nextDown(x), nextUp(x)]. Without this, `sin(Math.PI)` = 1.22e-16 widened by two ulp excludes 0, and `csc(pi)` (the engine gives ±8165619676597685, `parser/evaluator.ts:231-233`) would be Checked; with it, sin(pi) contains 0, `csc(pi)` hits a pole and `value.dualEvaluation` is skipped `unstable`. Monotone pieces map endpoints; `sin` and `cos` take the hull up to [−1, 1] across an extremum; a pole inside the interval gives [−∞, ∞]. Division by an enclosure with 0 as an endpoint gives a half-infinite interval (1/[0, w] = [1/w, +∞]) and by one with 0 strictly inside gives [−∞, ∞]; an even power of an enclosure that contains 0 starts at 0, so 1/x² over a panel that touches 0 is [1/w², +∞]. Whether an argument enclosure contains a pole kπ + π/2 of `tan` (and the poles of `sec`, `csc`, `cot`) is decided with the strict facts Math.PI < π < nextUp(Math.PI), so the float nearest π/2, which lies below π/2, is not a pole: `tan` at that point encloses 16331239353195370, while the typed `pi` enters as an enclosure that contains π, so `csc(pi)` and `tan(pi/2)` give [−∞, ∞].

**Exact witness search** (`poly.ts`), used by every exact check that fails with a `point` witness (`derivative.polynomialIdentity`, `antiderivative.polynomialIdentity`, `factor.polynomialIdentity`, `identity.polynomial`): with one variable, k = 0, 1, −1, 2, −2, … up to abs(k) ≤ 10^6. With several variables (sorted by code point), enumerate integer points by increasing max-norm m = 0..8, lexicographic in ascending integer order within each m, for at most 3 variables. Otherwise, or when no point qualifies, the check is skipped `inconclusive`. A single "first integer point" is undefined with several variables, and a diagonal search can miss a difference: 2a + 4 and 2x + 4 agree along a = x.

Tests: the engine's `evaluate('log(e)')` and `evalReal` agree, so a change of the engine's `log` semantics breaks the build instead of silently diverging; a fast-check property cross-checks `evalReal` against mathjs 15.2.0 (already an engine dependency; used here only as a test oracle) over 2000 random ASTs of depth ≤ 4, excluding `acot`, `round`, `%`, `factorial` and `erf` from the generated ASTs (conventions differ: mathjs gives acot(−1) = −0.785, round(−2.5) = −3, −7 % 3 = 2) and expecting NaN wherever mathjs returns a non-number (complex, gamma); dual-number derivatives match centred differences at h = 1e-6 within 1e-5 relative; the dual derivative of `sin(x)^2` at x = −1 equals 2·sin(−1)·cos(−1), and that of `x^3` at x = −2 equals 12; every interval from `evalInterval` contains the `evalReal` value at 2000 random ASTs. That containment test compares against `evalReal`, which also uses Math.PI, so it cannot catch a point constant; `evalInterval(parse('sin(pi)'))` must contain 0, and `csc(pi)`, `cot(pi)` and `1/sin(pi)` are never Checked by `verifyEvaluation` (6.3). The exact witness search visits (0, 0), then the max-norm-1 points of (a, x) starting at (−1, −1), (−1, 0), and stops at m = 8. `evalInterval(tan(x))` at the point Math.PI/2 excludes 0; `nonFiniteCause` gives `domain` for `sqrt(x)^2 - x` at −2, `unresolved` for `1/(x - 0.005)` at 0.005 (the true divisor at that float is about 1e-19, not 0: controller ruling 28), `pole` for the dyadic `1/(x - 0.375)` at 0.375, `overflow` for `exp(x)*(x - 1000)` at 1000 and for `factorial(x)` at 1000; under revision ruling 31 it gives `unresolved`, never `pole`, for the three counter-examples whose float divisor is exactly 0 while the true divisor is not (`1/((x + 10^-17) - x)` at 1, `1/(sqrt(x^2+1) - 1)` at 1e-9, `1/ln(1 + exp(-1/x^2))` at 0.1), and `pole` for `1/(x-1)` at 1, `(x^2-1)/(x-1)` at 1 and `1/sin(x)` at 0; a property checks that whenever it says `pole`, exact rational or identity re-evaluation of the singular operand agrees; `underflowsAnywhere` holds for `exp(-x)` at 1000, `exp(-1000*x^2) + 1 - 1` at 1, `sin(x)` at 5e-324° and a subnormal literal, and not for `2*x - 2*x` at 3 or `sin(x)` at 180°; `evalInterval(1/x^2)` over [0, 2.5e-4] is [1.6e7, +∞]; R of x over [0, 10^-4] contains 5e-9 and excludes 0.

```ts
// verify/rational.ts
export interface Rational { readonly n: bigint; readonly d: bigint } // d > 0 and gcd(n, d) = 1
export function rat(n: bigint, d?: bigint): Rational;
export function add(a: Rational, b: Rational): Rational;
export function sub(a: Rational, b: Rational): Rational;
export function mul(a: Rational, b: Rational): Rational;
export function div(a: Rational, b: Rational): Rational | null;    // null on division by zero
export function powInt(a: Rational, e: number): Rational | null;   // integer e, abs(e) ≤ 64
export function cmp(a: Rational, b: Rational): -1 | 0 | 1;
export function toNumber(a: Rational): number;                     // within 1 ulp
/** The exact value of x's shortest round-trip decimal (String(x)): 0.1 → 1/10. null if not finite. */
export function rationalFromNumber(x: number): Rational | null;
/** Returns null when an intermediate numerator or denominator would exceed 8192 bits. */
export function evalRational(ast: ExpressionNode, vars: Readonly<Record<string, Rational>>): Rational | null;
```

`rationalFromNumber` reads what the user typed: a typed `0.1` is the float whose shortest decimal is `0.1`, so it becomes exactly 1/10. A computed `0.1 + 0.2` has the shortest decimal `0.30000000000000004` and becomes that exact decimal, not 3/10; this is intended and tested.

```ts
// verify/poly.ts: sparse multivariate polynomials with Rational coefficients
export interface Poly { readonly terms: ReadonlyMap<string, Rational> } // key 'x^2*y'; '' for the constant
/** null unless the AST is a polynomial: no function calls, no pi or e, only constant divisors,
 *  only non-negative integer exponents up to 64 on a base that contains a variable. A variable-free
 *  subtree is folded exactly by evalRational, so `10^-10` is the rational 1/10^10. Also null when an
 *  intermediate's total degree exceeds 64, the products of one call would take more than 8192 term
 *  pairs in all, a numerator exceeds 4096 bits, a denominator exceeds 72 bits, or the AST has more
 *  than 1024 nodes. */
export function polyFromAst(ast: ExpressionNode): Poly | null;
/** polyFromAst with the reason for a null (revision ruling 32): 'too-large' exactly when one of the
 *  five caps above fires (an integer exponent above 64 on a base with a variable counts as the degree cap) or
 *  evalRational refuses a constant fold for size (an 8192-bit intermediate, or an integer exponent of
 *  absolute value above 64); 'not-polynomial' otherwise. A size cap is skipped
 *  `too-large` by every exact check that needs the polynomial, never `unsupported`. */
export function polyFromAstChecked(
  ast: ExpressionNode,
): { readonly poly: Poly } | { readonly reason: 'not-polynomial' | 'too-large' };
export function polyAdd(a: Poly, b: Poly): Poly;
export function polySub(a: Poly, b: Poly): Poly;
export function polyMul(a: Poly, b: Poly): Poly;
export function polyDerivative(p: Poly, variable: string): Poly;
export function polyEquals(a: Poly, b: Poly): boolean;
export function polyIsZero(p: Poly): boolean;
export function polyEval(p: Poly, at: Readonly<Record<string, Rational>>): Rational;
/** Dense coefficients a0..an in `variable`; null if another variable appears. */
export function univariate(p: Poly, variable: string): readonly Rational[] | null;
/** The Sturm sequence of the square-free part of coeffs, each entry primitive (denominators cleared, then
 *  divided by the gcd of the numerators). coeffs must not be the zero polynomial. Null as soon as any
 *  numerator or denominator built along the way (each division coefficient, each remainder, the gcd,
 *  every entry) has more than maxBits bits (3.6.1 step 5, 3.7); the default is no cap, and then the
 *  result is never null. */
export function sturmSequence(
  coeffs: readonly Rational[], maxBits?: number,
): readonly (readonly Rational[])[] | null;
/** Distinct real roots in (lo, hi]; a null bound means infinity on that side. */
export function countRealRoots(
  seq: readonly (readonly Rational[])[], lo: Rational | null, hi: Rational | null,
): number;
/** Float Horner evaluation of the polynomial at z. NaN components when a coefficient or any
 *  intermediate is not a finite double (controller ruling 32). No verdict rule reads it: a non-real
 *  claim is a member only by its exact root disk (revision ruling 38, `diskWithin`). */
export function complexHorner(
  coeffs: readonly Rational[], z: { readonly re: number; readonly im: number },
): { readonly re: number; readonly im: number };
/** An exact Gaussian rational re + im·i (revision ruling 33). */
export interface Gaussian { readonly re: Rational; readonly im: Rational }
/** p(z) by exact Horner on (re, im) pairs; null as soon as a produced part has a numerator or
 *  denominator over maxBits bits. */
export function gaussianEval(p: readonly Rational[], z: Gaussian, maxBits: number): Gaussian | null;
/** The squared radius r² = top / bottom, top = n²·abs(G(z))², bottom = abs(G′(z))² (n = deg G), of a
 *  closed disk about z that holds a root of G (G′/G = Σ 1/(z − ζ)), never divided out (revision
 *  ruling 38); top = 0, bottom = 1 when G(z) = 0; `zero-derivative` when G(z) ≠ 0 = G′(z);
 *  `too-large` when a built numerator or denominator is over maxBits bits. Squared magnitudes only. */
export function rootDisk(
  g: readonly Rational[], z: Gaussian, maxBits: number,
): RootDisk;
/** r² = top / bottom, kept as the pair so that no comparison divides (revision ruling 38). */
export interface DiskRadius { readonly top: Rational; readonly bottom: Rational }
export type RootDisk =
  | ({ readonly kind: 'radius' } & DiskRadius)
  | { readonly kind: 'zero-derivative' }
  | { readonly kind: 'too-large' };
/** r² ≤ scale2·max(1, abs(z)²), as top ≤ scale2·max(1, abs(z)²)·bottom. Null over maxBits. */
export function diskWithin(z: Gaussian, disk: DiskRadius, scale2: Rational, maxBits: number): boolean | null;
/** Im(z)² > r², strictly, as Im(z)²·bottom > top: the closed disk misses the real axis. Null over maxBits. */
export function diskOffAxis(z: Gaussian, disk: DiskRadius, maxBits: number): boolean | null;
/** abs(a − b)² > 2·(ra² + rb²), strictly, as abs(a − b)²·bottom_a·bottom_b > 2·(top_a·bottom_b +
 *  top_b·bottom_a): the closed disks are disjoint. Null over maxBits (the products of both bottoms
 *  keep ledger minor M5 open). */
export function disksDisjoint(
  a: Gaussian, da: DiskRadius, b: Gaussian, db: DiskRadius, maxBits: number,
): boolean | null;
/** Float enclosures [lo, hi] of the coefficients, a0 first, each with lo ≤ c ≤ hi checked exactly by
 *  exactRational; the whole line for a coefficient outside the finite floats (controller ruling 59). */
export function denseEnclosure(p: readonly Rational[]): readonly Interval[];
/** Interval Horner over x with every product and sum rounded outward one float step (interp's nextDown
 *  and nextUp), so it holds p(t) for every real t in x; a product by an exact [0, 0] and a sum with an
 *  exactly zero coefficient are not widened (step 7's cell certificate, 3.6.1, controller ruling 59). */
export function hornerEnclosure(coeffs: readonly Interval[], x: Interval): Interval;
/** Monic gcd of two univariate polynomials (dense coefficients). */
/** Null as soon as a coefficient built along the way has more than maxBits bits (default: no cap, never null). */
export function polyGcd(
  a: readonly Rational[], b: readonly Rational[], maxBits?: number,
): readonly Rational[] | null;
/** The float-literal rule: true when every differing coefficient pair (c, c′) satisfies
 *  abs(toNumber(c) − toNumber(c′)) ≤ 8·Number.EPSILON·max(abs(toNumber(c)), abs(toNumber(c′))). */
export function polyNearlyEqual(a: Poly, b: Poly): boolean;
/** The exact witness search (3.8): the first enumerated integer point where `differs` holds, or null
 *  (none found, or more than 3 variables). */
export function findWitnessPoint(
  variables: readonly string[], differs: (at: Readonly<Record<string, Rational>>) => boolean,
): Readonly<Record<string, number>> | null;
export type ExactLimit =
  | { readonly kind: 'value'; readonly value: Rational }
  | { readonly kind: '+inf' } | { readonly kind: '-inf' } | { readonly kind: 'dne' };
/** The exact limit of num/den (dense coefficients) at a rational point or ±∞ (3.6.3 `limit.rational`):
 *  divides out (x − c)^m, then reads the remaining zero order of den per side, or compares degrees and
 *  leading coefficients at ±∞. */
export function rationalFunctionLimit(
  num: readonly Rational[], den: readonly Rational[],
  point: Rational | '+inf' | '-inf', direction: 'both' | 'left' | 'right',
): ExactLimit;
```

**The float-literal rule.** `polyFromAst` reads a claim's float literals as exact decimals, and the engine's `simplify` folds float constants: `simplify(differentiate(parse('0.1*x^3 + 0.2*x^3'), 'x'))` prints `(0.30000000000000004 * (3 * (x)^(2)))`, whose exact value is not 9/10. So when an exact polynomial comparison finds unequal normal forms and `polyNearlyEqual` holds, the exact check is skipped `inconclusive` (the claim equals the answer up to float64 rounding of its literals) and the numeric check decides, so the verdict is at most checked. Only a coefficient difference above that bound fails, and its witness point must be one where the exact difference exceeds 1e-6·max(1, abs of either side).

Each Sturm remainder is made primitive (denominators cleared, then divided by the gcd of the numerators) to bound coefficient growth. Tests: the field axioms of `rational.ts` under fast-check; `polyFromAst(parse('(x-1)^3'))` equals x³ − 3x² + 3x − 1; the Sturm counts of (x−1)(x−2)(x−3) on (−∞, ∞), (1.5, 2.5] and (3, ∞) are 3, 1 and 0; `x^2` (double root) counts 1; `rationalFunctionLimit` gives `dne` for 1/x at 0 both sides and `+inf` from the right, 2 for (x² − 1)/(x − 1) at 1, 2 for (2x + 1)/(x − 3) at +∞, 0 for 10^20/(x + 10^20) at +∞, and 10^20 for 1/(x + 10^-20) at 0.

### 3.9 The intent module for the Line: `packages/math-engine/src/intent/`

| File | Slice | Purpose |
|---|---|---|
| `index.ts` | S3 | Barrel: `normalizeLineInput`, `classifyInput`, `compileFunction1D`, `VIEW_SPECS`, `viewsFor`, `VIEW_IDS`, `LINE_ERROR_CODES`, `REWRITE_REASONS`, `UNSUPPORTED_REASONS`, `KNOWN_FUNCTIONS`, and the types below. |
| `normalize.ts` | S3 | Text rewrites, each reported. |
| `classify.ts` | S3 | Intent classification. |
| `compile.ts` | S3 | `compileFunction1D` (engine `evaluate`, for the plot on the main thread): `export function compileFunction1D(text: string, variable: string, opts: { readonly angleMode: 'rad' \| 'deg' }): (x: number) => number;` |
| `views.ts` | S3 (value, graph, roots, derivative), S4 (exact, check) | `ViewSpec` implementations: thin adapters that call a producer and then a verifier. |
| `*.test.ts` | each slice | Table tests; the classification table below is a test fixture verbatim. |

`intent/` may import producers (it is not a verifier). `verify/` must never import `intent/`.

#### 3.9.1 `normalizeLineInput`

```ts
export const REWRITE_REASONS = ['glyph', 'function-space', 'implicit-multiply', 'definition'] as const;
export type RewriteReason = (typeof REWRITE_REASONS)[number];
export interface Rewrite {
  readonly from: string;
  readonly to: string;
  readonly at: number;          // index in the raw input
  readonly reason: RewriteReason;
}
/** Every name in the MathFunction union of parser/ast.ts, as a runtime set
 *  (typed as Record<MathFunction, true> keys so a new union member fails to compile until listed). */
export const KNOWN_FUNCTIONS: ReadonlySet<string>;
export function normalizeLineInput(raw: string): { readonly text: string; readonly rewrites: readonly Rewrite[] };
```

Rules, applied in this order (installed mathjs 15.2.0 behaviour probed this session is in the last column):

| # | Rule | Example | Why (mathjs 15.2.0 `parse` without the rule) |
|---|---|---|---|
| N1 | Trim; collapse whitespace runs to one space. | | |
| N2 | Glyphs: `×`→`*`, `÷`→`/`, `−` (U+2212)→`-`, `·`→`*`, `π`→`pi`, `√`→`sqrt`, `²`→`^2`, `³`→`^3`. `≤` and `≥` are kept (relation syntax accepts them). Reason `glyph`. | `x²−1` → `x^2-1` | `²` is not an operator |
| N3 | Function definition: a leading `f(x) =` where `f` is a single letter not in `KNOWN_FUNCTIONS` and `x` a single letter is removed; the remainder is the expression. Reason `definition`. | `f(x) = x^2` → `x^2` | parses as a call of an unknown function `f` |
| N4 | Function followed by a space and an atom (a number, a symbol, or `pi`): wrap the atom. Reason `function-space`. | `sin 30` → `sin(30)`; `sqrt 4` → `sqrt(4)` | `sin 30` parses as implicit multiplication (printed `sin (30)`) and fails at evaluation |
| N5 | A single-letter symbol not in `KNOWN_FUNCTIONS`, immediately followed by `(`: insert `*`. Reason `implicit-multiply`. | `x(x-1)(x-2)` → `x*(x-1)(x-2)` | `x(x-1)` parses as a call of a function named `x` (printed `x(x - 1) (x - 2)`) |

Not rewritten, by design: `2x`, `2 pi`, `(x+1)(x-1)`, `pi r^2` (mathjs parses these as implicit multiplication correctly, probed); a decimal comma (`1,5`) is an error with a hint, never a rewrite (section 3.9.2, row 17).

#### 3.9.2 `classifyInput`

```ts
export const LINE_ERROR_CODES = [
  'unexpected-end', 'unexpected-token', 'unbalanced-parens', 'unknown-function', 'decimal-comma', 'generic',
] as const;
export type LineErrorCode = (typeof LINE_ERROR_CODES)[number];

export const UNSUPPORTED_REASONS = ['multiline', 'too-long', 'units', 'matrix', 'complex', 'parameters'] as const;
export type UnsupportedReason = (typeof UNSUPPORTED_REASONS)[number];

/** Plain strings only, so an Intent crosses the worker boundary by structured clone. */
export type Intent =
  | { readonly kind: 'empty' }
  | { readonly kind: 'number'; readonly text: string }
  | { readonly kind: 'function'; readonly text: string; readonly variable: string; readonly params: readonly string[] }
  | { readonly kind: 'equation'; readonly text: string; readonly lhs: string; readonly rhs: string;
      readonly variable: string; readonly params: readonly string[] }
  | { readonly kind: 'relation'; readonly text: string; readonly variables: readonly string[] }
  | { readonly kind: 'check'; readonly left: string; readonly right: string; readonly variables: readonly string[] }
  | { readonly kind: 'error'; readonly code: LineErrorCode; readonly at: number | null; readonly hint?: string }
  | { readonly kind: 'unsupported'; readonly reason: UnsupportedReason };

export interface Classification {
  readonly intent: Intent;
  readonly rewrites: readonly Rewrite[];
  readonly readAs: string;              // astToLatexExact of the parsed input, or '' for empty, error and unsupported
}
export function classifyInput(raw: string): Classification;
```

Procedure: (1) `raw.length > 500` → unsupported `too-long`; a newline → `multiline`; a top-level `[` → `matrix`; a unit word after a number (`3 km`, `20 min`, `in m/s`) → `units`. (2) `normalizeLineInput`. (3) A top-level `?=` splits into a `check`. (4) `isRelationalExpression` → `parseRelationSystem`: one `=` relation is an equation or a relation (rules below); `<`, `>`, `<=`, `>=` or a chain is a `relation`. (5) Otherwise `parse`. (6) Before `extractVariables`, walk the AST: any `SymbolNode` named `i` → unsupported `complex`. The walk exists because `extractVariables` treats `i` as a variable (`i` is not in `BUILTIN_CONSTANTS`, `parser/parser.ts:449-457`), so without it `i^2` would classify as a function of `i`. Free variables then come from `extractVariables`, which drops `pi`, `π`, `e`, `tau`, `τ`, `phi` and `φ` (`BUILTIN_CONSTANTS`); `phi` is a constant for the interpreter too (3.8). (7) Variable choice: `x` if present, else `t`, else `theta` or `θ`, else `n`, else the alphabetically first; the others are `params`. (8) Errors. First, a top-level `/\d,\d/` in the raw text → error `decimal-comma`, with `at` = the comma's index and `hint` = the input with that comma replaced by `.`. Otherwise a `ParseError` → `error`. The engine's `parse` wraps the mathjs error ("Failed to parse expression: …") and keeps it as `cause`, while `parseRelationSystem` rethrows its own conversion errors without a cause (`parser/parser.ts:416-423`; its syntax errors carry one, `:391-395`), so read `((error.cause ?? error) as { char?: number; message?: string })`: `at` = `char − 1` (mathjs counts from 1), mapped back through the rewrites, or `null` when absent. The code comes from that object's `message`: 'Unexpected end of expression' → `unexpected-end`; 'Parenthesis' → `unbalanced-parens`; 'Unexpected' → `unexpected-token`; an unknown function → `unknown-function`; otherwise `generic`.

Equation rules: one variable → `equation`. Two variables with an explicit `y` side (`isExplicitYRelation` in `parser/relation.ts`) → `function` of the other variable with text = that side. Two variables otherwise → `relation` (implicit curve). Three or more → `equation` with params (no view in 2.0 applies; the Line says so).

The classification table is a verbatim test fixture; S3 grows it, never shrinks it. `classify.test.ts` asserts the Raw input, Rewrites and Intent columns only; `views.test.ts` asserts the last column, the views that `viewsFor` runs and that render (verdict proved or checked, and a non-null `run`), in rank order (check 5, value 10, exact 15, graph 20, roots 30, derivative 40):

| # | Raw input | Rewrites | Intent | Views rendered (rank order) |
|---|---|---|---|---|
| 1 | `` (empty) | | empty | none; try-chips shown (the home screen's example run is a separate run of row 10, 4.3) |
| 2 | `2+3*4` | | number | value |
| 3 | `1/3 + 1/6` | | number | value (Proved, 1/2) |
| 4 | `sin(30)` with DEG | | number | value (Proved, special angle) |
| 5 | `sin 30` | N4 at 3 | number | value |
| 6 | `log(100)` | | number | value with assumption `log.natural` |
| 7 | `0.1 + 0.2` | | number | value (Proved: exact decimal sum 3/10 against 0.30000000000000004 inside the interval evaluation; displays 0.3) |
| 8 | `5!` | | number | value (depends on me-core-06) |
| 9 | `2x+3=7` | | equation, x | graph, roots |
| 10 | `x^3 - 3x^2 + 2x` | | function, x | graph, roots, derivative |
| 11 | `x(x-1)(x-2)` | N5 at 1 (the `)(` join is already implicit multiplication) | function, x | exact (S4), graph, roots, derivative |
| 12 | `y = x^2` | | function, x | graph, roots, derivative |
| 13 | `f(x) = x^2 - 4` | N3 at 0 | function, x | graph, roots, derivative |
| 14 | `x^2 + y^2 = 25` | | relation, [x, y] | graph (implicit curve) |
| 15 | `y < 2x + 1` | | relation, [x, y] | graph (region) |
| 16 | `2+` | | error `unexpected-end` at 2 | none |
| 17 | `1,5` | | error `decimal-comma` at 1, hint `1.5` | none |
| 18 | `sin(x)/x` | | function, x | graph, roots (claim `some`), derivative |
| 19 | `e^x` | | function, x | graph, derivative |
| 20 | `x²−1` | N2 at 1, N2 at 2 | function, x | graph, roots, derivative |
| 21 | `2π r` | N2 at 1 | function, r | graph, roots, derivative |
| 22 | `a e^(-b t) cos(w t)` | | function, t, params [a, b, w] | derivative only (graph and roots need parameter values: 2.2 sliders) |
| 23 | `x(x-1) ?= x^2 - x` | N5 at 1 | check, [x] | check (S4) |
| 24 | `x(x-1) ?= x^2 + x` | N5 at 1 | check, [x] | check: not equal, witness |
| 25 | `3 km to m` | | unsupported `units` | none (units are 2.1) |
| 26 | `[[1,2],[3,4]]` | | unsupported `matrix` | none |
| 27 | `i^2` | | unsupported `complex` | none |
| 28 | two lines | | unsupported `multiline` | none |
| 29 | `x + y + z = 1` | | equation, x, params [y, z] | none in 2.0 |
| 30 | `sin(x) = 1/2` | | equation, x | graph, roots (claim `some`); always in radians, with a RAD chip (4.3) |

#### 3.9.3 View specs (`intent/views.ts`)

```ts
import type { Receipt, Verdict, AngleUnit, Witness } from '../verify';
import type { TraceParams, TraceRuleId } from '../trace/step-trace';

export const VIEW_IDS = ['value', 'exact', 'graph', 'roots', 'derivative', 'check'] as const;
export type ViewId = (typeof VIEW_IDS)[number];

export interface SerializedStep {
  readonly ruleId: TraceRuleId;
  readonly params: TraceParams;
  readonly beforeLatex: string;   // astToLatexExact(step.before)
  readonly afterLatex: string;    // astToLatexExact(step.after)
}

export type GraphSpec =
  | { readonly kind: 'function'; readonly text: string; readonly variable: string;
      readonly window: readonly [number, number]; readonly angleUnit: AngleUnit }
  | { readonly kind: 'equation'; readonly lhs: string; readonly rhs: string; readonly variable: string;
      readonly window: readonly [number, number]; readonly angleUnit: AngleUnit }
  | { readonly kind: 'relation'; readonly text: string; readonly angleUnit: AngleUnit;
      readonly window: readonly [number, number]; readonly yWindow: readonly [number, number] };
// No markers: a view cannot see its siblings. graph-view.tsx takes them as a prop (4.2).

export type ViewDisplay =
  | { readonly id: 'value'; readonly plain: string; readonly latex: string; readonly exact?: string; readonly rounded?: true }  // exact: '1/2'; rounded: plain is not the exact value (ruling 117)
  | { readonly id: 'exact'; readonly plain: string; readonly latex: string }
  | { readonly id: 'graph'; readonly spec: GraphSpec }
  | { readonly id: 'roots'; readonly complete: boolean;
      readonly roots: ReadonlyArray<{ readonly plain: string; readonly latex: string; readonly multiplicity?: number }> }
  | { readonly id: 'derivative'; readonly variable: string; readonly plain: string; readonly latex: string }
  | { readonly id: 'check'; readonly equal: boolean; readonly witness?: Extract<Witness, { kind: 'point' }> };

export interface ViewResult {
  readonly id: ViewId;
  readonly verdict: Verdict;
  readonly receipt: Receipt;
  readonly display: ViewDisplay;
  readonly steps?: readonly SerializedStep[];   // roots only, from curateTrace
  readonly elapsedMs: number;
}

export interface ViewContext {
  readonly angleUnit: AngleUnit;
  /** performance.now() value after which the view must stop and return a 'budget'-skipped receipt. */
  readonly softDeadlineAt: number;
  readonly now: () => number;
}

export interface ViewSpec {
  readonly id: ViewId;
  readonly rank: number;                       // ascending; ties broken by VIEW_IDS order
  applies(intent: Intent): boolean;
  /** null: the producer failed or produced nothing worth a view (the Line says nothing). */
  run(intent: Intent, ctx: ViewContext): ViewResult | null;
}

export const VIEW_SPECS: readonly ViewSpec[];
export function viewsFor(intent: Intent): readonly ViewSpec[]; // applicable specs in rank order
```

| View | Rank | Applies to | Producer call | Verifier call | Shown when |
|---|---|---|---|---|---|
| value | 10 | `number` | `evaluate(text, { angleMode })` from `parser/evaluator.ts` (landed field name, 0.3) | `verifyEvaluation(text, value, { angleUnit: angleMode })` | verdict proved or checked; when proved by `value.exactRational`, `display.exact` holds the fraction and `plain` is the exact decimal of q, written without an exponent, when it terminates in at most 40 characters (an integer prints its digits), else the shortest decimal of a float within 1 ulp of q (`toNumber`) with the display marked `rounded` (ruling 117; so `0.1 + 0.2` shows 0.3 with the receipt line "binary float: 0.30000000000000004", `9007199254740992 + 1` shows 9007199254740993, `10^-10` shows 0.0000000001 (ruling 120), and `1/3` shows 0.3333333333333333 ≈ 1/3: the view joins `plain` and `exact` with `≈` when `rounded` is set and `=` when it is not); when proved by `value.specialAngle`, `display.exact` holds the closed form and `plain` the table value, marked `rounded` when the table value is irrational (3.6.2) |
| graph | 20 | `function` with no params; `equation` with one variable; `relation` in exactly the variables {x, y} (any other two-variable relation gets no view in 2.0) | none beyond `compileFunction1D(text, variable, { angleMode: 'rad' })` (engine `evaluate`). For `equation` intents the Graph view plots and verifies F = `(${lhs}) - (${rhs})`: `compileFunction1D` and `verifyGraphSamples` both receive that string, because neither `parse` nor mathjs reads `2x+3=7` as an expression ("Invalid left hand side of assignment operator = (char 5)"). Relations: `compileRelationField` from `parser/relation.ts` | `verifyGraphSamples(text, variable, [−10, 10], compiled, { angleUnit: 'rad' })`, with text = F for equations; relations: `verifyRelationSamples(text, [−10, 10], yWindow, field, { angleUnit: 'rad' })` | checked |
| roots | 30 | `function` (zeros) or `equation`, one variable, no params | `solve(F, variable, { trace })` from `solver/solve.ts` with a `TraceCollector`; steps via `curateTrace` and `astToLatexExact` | `verifyRoots(F, variable, rootsClaimFromSolveResult(result), { angleUnit: 'rad' })`, where `result` is the `SolveResult` of that `solve` call | proved or checked; each root shown with the decimal and multiplicity of `receipt.certifiedRoots`, so a multiplicity appears only when certified (3.6.1) |
| derivative | 40 | `function` (params allowed) | `differentiate(parse(text), variable)` then `simplify` from `symbolic/` | `verifyDerivative(text, astToString(result), variable, { angleUnit: 'rad' })` | proved or checked |
| exact | 15 | `number` or `function` (S4) | `expand(parse(text))` from `symbolic/simplify.ts`; `null` when the result prints the same as the input | `decideIdentity(text, astToString(result))` must return `equal: true` | proved and equal; or checked and equal when at least one side is not a polynomial. A polynomial pair whose `identity.polynomial` is skipped by the float-literal rule is withheld: `run` returns null, so `(x+0.1)^2`, whose `expand` folds 0.1^2 to 0.010000000000000002 (`simplify.ts:871`), shows no Exact view |
| check | 5 | `check` (S4) | none | `decideIdentity(left, right)` | proved or checked (both "equal" and "not equal, differs at …" are answers) |

**What is displayed is what was verified.** The verified claim string is the only source of what is shown. For the derivative and exact views, `display.plain` is the exact string passed to the verifier as the claim, and `display.latex = astToLatexExact(parse(claimString))`, never a LaTeX of the producer's internal AST. `astToLatexExact` (`symbolic/print.ts`) is `astToLatex` with every numeric constant printed as the shortest decimal of its float, never rounded or folded to a fraction, an exponent as `m\times 10^{k}` (`astToLatex` alone prints the claim `2e-10*x` as `0x`; final review A-1, G-1, ruling 153). The engine has two printers (`astToString` and `astToLatex`, `symbolic/print.ts`, re-exported by `series.ts` and `integrate.ts`), and a precedence difference between them would put a Proved seal beside an expression that is not the one verified. The Solver and Symbolic panels follow the same rule in S4: they render the receipt's claim, not the producer AST. Tests in `views.test.ts`: for 200 random ASTs `a` of depth ≤ 4, `verifyIdentity(formatAst(a), astToString(a), { equal: true })` is never refuted (the two printers on the same AST, so a precedence slip in `astToString` reads back as a different expression); and a fixed table pins `astToLatex(parse(s))` for `-x^2`, `(-x)^2`, `a/(b*c)`, `2^(3^x)` and `sin(x)^2` to LaTeX strings a person has checked (for example `-x^2` never renders as `(-x)^{2}`).

**Angle unit.** Only `number` intents use the store's angle mode (4.3): the value view passes it to `evaluate` as `angleMode` and to `verifyEvaluation` as `angleUnit`. The graph, roots, derivative, exact and check views run in radians, because `solve()` and `differentiate()` take no angle option (re-read `solver/solve.ts` and `symbolic/differentiate.ts`); their verifier calls pass `angleUnit: 'rad'`, and `GraphSpec.angleUnit` carries the unit to the main thread, where `graph-view.tsx` compiles with it.

Window for graphs: fixed at [−10, 10] in 2.0 (the relation `yWindow` is [−10, 10] too); `verifyGraphSamples` runs on that window, and roots outside it are listed in the roots view only. Each `run` checks `ctx.now() > ctx.softDeadlineAt` between producer and verifier; if over, it returns a result whose receipt has all checks skipped `budget` (verdict unverified, so the Line withholds it). Every verifier call in a view passes `{ now: ctx.now, budgetMs: Math.max(0, ctx.softDeadlineAt - ctx.now()) }` in addition to the options in the table, so a test that runs a view with `now: () => 0` and a distant `softDeadlineAt` gets the same verdict on any machine.

`expand` prints rows 2, 10 and 20 of the classification table exactly as typed, so their Exact view's `run` returns null and the Views column of 3.9.2 omits it.

## 4. Web contracts

### 4.1 Worker protocol (`apps/web/lib/workers/compute.worker.ts`, `compute-manager.ts`)

Re-read both files first; web-lib-config-11 and web-lib-config-33 change the manager's timeout and fallback behaviour. The existing `evaluate`, `parse` and `simplify` requests stay as they are. The new messages form a second discriminated union on the same worker, keyed by `type` values that cannot collide with the old ones:

```ts
// compute.worker.ts (added)
import type { Classification, ViewId, ViewResult } from '@nextcalc/math-engine/intent';
import type { Operation, Receipt, VerifyOptions } from '@nextcalc/math-engine/verify';

export type LineRequest =
  | { readonly type: 'line.run'; readonly runId: number; readonly input: string;
      readonly angleUnit: 'rad' | 'deg'; readonly viewDeadlineMs: number }      // default 60
  | { readonly type: 'line.cancel'; readonly runId: number }
  | { readonly type: 'verify'; readonly id: string; readonly operation: Operation;
      readonly args: Readonly<Record<string, string | number | boolean>>;
      readonly options?: Omit<VerifyOptions, 'now'> }; // a function cannot be structured-cloned

export type LineEvent =
  | { readonly type: 'line.classified'; readonly runId: number; readonly classification: Classification }
  | { readonly type: 'line.view'; readonly runId: number; readonly view: ViewResult }
  | { readonly type: 'line.withheld'; readonly runId: number; readonly id: ViewId;
      readonly receipt: Receipt | null; readonly reason: 'unverified' | 'refuted' | 'budget' | 'error' }
  | { readonly type: 'line.done'; readonly runId: number; readonly elapsedMs: number }
  | { readonly type: 'verify.result'; readonly id: string; readonly receipt: Receipt }
  | { readonly type: 'verify.error'; readonly id: string; readonly error: string };
```

Worker behaviour for `line.run`:

1. Record `runId` as current. Post `line.classified` with `classifyInput(input)`.
2. For each spec in `viewsFor(intent)`: if a `line.cancel` for this `runId` has arrived, stop without posting `line.done`. Otherwise run the spec with `softDeadlineAt = performance.now() + viewDeadlineMs`. Post `line.view` when the verdict is `proved` or `checked`; otherwise post `line.withheld` with the receipt, with `reason: 'budget'` when the checks were skipped for budget. A thrown producer error posts `line.withheld` with `reason: 'error'` and `receipt: null`.
3. Between views, yield so a `line.cancel` can be received: `await scheduler.yield()` where a dedicated worker has it (verify at implementation), else `await new Promise((resolve) => setTimeout(resolve, 0))`.
4. Post `line.done`.

`verify` requests dispatch on `operation` to the matching `verify*` function with `args`. S4 uses this from the Solver and Symbolic panels.

Manager additions on `ComputeManager`:

```ts
export interface LineRunHandle {
  readonly runId: number;
  cancel(): void;          // posts line.cancel; later events for this runId are dropped
  readonly done: Promise<{ readonly elapsedMs: number } | 'cancelled' | 'timeout'>;
}
runLine(
  input: string,
  opts: { readonly angleUnit: 'rad' | 'deg'; readonly viewDeadlineMs?: number; readonly hardTimeoutMs?: number }, // 60, 2000
  onEvent: (event: LineEvent) => void,
): LineRunHandle;
verify(request: Omit<Extract<LineRequest, { type: 'verify' }>, 'type' | 'id'>): Promise<Receipt>;
```

`runId` increases monotonically per manager. On the hard timeout the manager terminates and respawns the worker (the mechanism web-lib-config-33 adds; if it has not landed, S3 adds it to `compute-manager.ts` as part of this contract) and resolves `done` with `'timeout'`. Views not yet delivered stay silent.

Today `handleMessage` treats every message as a `ComputeResponse` keyed by `id` (`compute-manager.ts:105-118`, `:129-158`), so `line.*` events would be dropped, and `restarts` resets only on a successful response. S3 changes it: `handleMessage` routes `line.*` events by `runId` to that run's `onEvent`, and `verify.result` and `verify.error` by `id`; the existing responses keep their path. `line.done` resets `restarts`. A Line hard timeout recycles the worker without counting toward `MAX_RESTARTS`.

`ComputeManager.verify` and `VerifyRequest` (4.2, `use-receipt.ts`) use the same `Omit<VerifyOptions, 'now'>` type as the `verify` message, and the worker always uses `performance.now`. Tests that need an injected clock call the verifier functions directly, never through the worker or the manager. A compile-time test (`expectTypeOf<VerifyRequest['options']>()` has no `now` key) pins this.

**`runLine` in fallback mode.** When the manager has no worker (the ready signal never came, or the respawn path gave up; re-read `compute-manager.ts`, whose main-thread fallback routes requests through `runOnMainThread`), `runLine` runs the same loop on the main thread: it loads `@nextcalc/math-engine/intent` with a dynamic import, delivers the same `LineEvent` sequence to `onEvent`, and between views yields with `await new Promise((resolve) => setTimeout(resolve, 0))`. `cancel()` sets a flag that is checked between views. The hard timeout resolves `done` with `'timeout'` and terminates nothing; events arriving later are dropped by `runId`.

### 4.2 Components

Paths are under `apps/web/`. Client components unless marked RSC. Union-typed props are written with "or" in this table; the code uses TypeScript unions.

| Path | Slice | Props | States |
|---|---|---|---|
| `components/witness/glyphs.tsx` | S1 | exports `Diamond`, `Check`, `DottedRing`, `Cross` and `Tombstone`; each takes `className?: string` | 1em inline SVG boxes, `aria-hidden`, stroke or fill `currentColor` (4.5) |
| `components/witness/verdict-seal.tsx` | S1 functional, S4 drawn | `verdict`: a `Verdict` or `'pending'`; `summary?: string`; `size?`: `'sm'` or `'md'` | pending (nothing for 150 ms, then a static dotted ring and the word `witness.verdict.pending.label`, "Checking"), proved, checked, unverified, refuted |
| `components/witness/receipt.tsx` | S1 list, S4 full | `receipt: Receipt`; `rejectedOutput?: ReactNode` (the engine output a refutation rejected, rendered struck through inside the receipt only); `defaultOpen?: boolean`; `onWitness?: (at) => void` | collapsed, open; a refuted receipt opens by default |
| `components/witness/receipt-line.tsx` | S4 | `check: CheckOutcome`; `variable?: string` | pass, fail, skipped |
| `components/witness/witness-chip.tsx` | S4 | `witness: Witness`; `onSelect?: (at) => void` | idle, focused |
| `components/witness/evidence-sparkline.tsx` | S4 | `evidence`, `witnessX?: readonly number[]`, `label: string` | static SVG, 120 × 24 |
| `components/witness/copy-as.tsx` | S4 | `value: { plain; latex; mathml? }`, `verdict: Verdict` | closed, open; renders nothing for refuted or unverified |
| `lib/witness/messages.ts` | S1 | `receiptLineMessage(check, t)`, `verdictLabel(receipt, t)` | pure mapping from receipts to `witness.*` keys and ICU values |
| `components/math/math.tsx` | S3 | `tex: string`, `display?: boolean`, `label?: string` | MathML through KaTeX `output: 'mathml'` with `throwOnError: true`; KaTeX HTML fallback, routed per expression and per engine (5.3); a thrown `katex.ParseError` is React text derived during render, never `innerHTML` |
| `components/line/line.tsx` | S3 | `initialInput?: string`, `angleUnit`: `'rad'` or `'deg'` | example (before the first input: the example run's views under the Example label, 4.3), empty, pending, running, settled, error, unsupported |
| `components/line/line-input.tsx` | S3 | `value`, `onChange(v)`, `onCommit()`, `errorAt: number` or `null`, `describedBy: string` | |
| `components/line/read-as.tsx` | S3 | `classification: Classification` or `null` | hidden, shown, error underline |
| `components/line/view-list.tsx` | S3 | `views: readonly ViewResult[]`, `withheld: readonly Withheld[]` | |
| `components/line/views/value-view.tsx`, `roots-view.tsx`, `derivative-view.tsx` | S3 | `view: ViewResult` | |
| `components/line/views/graph-view.tsx` | S3 | `view: ViewResult`; `markers: readonly number[]` | `view-list.tsx` fills `markers` from the real values of the roots `ViewResult` with the same `runId` (`display.roots`, parsed from `plain`) when that view arrives; until then, and when the roots view is withheld, the list is empty. Markers outside [−10, 10] are not drawn. |
| `components/line/views/exact-view.tsx`, `check-view.tsx` | S4 | `view: ViewResult` | |
| `components/line/withheld-note.tsx` | S3 | `withheld: readonly Withheld[]` | hidden when empty; otherwise a disclosure listing view names and reasons, never values |
| `components/line/try-chips.tsx` | S3 | `onPick(input: string)` | |
| `lib/line/use-line.ts` | S3 | hook below | |
| `app/[locale]/trust/page.tsx` (RSC) | S5 | route | |
| `components/layout/site-index.tsx` (RSC) | S6 | `locale: string` | |

```ts
// lib/line/use-line.ts
export interface Withheld {
  readonly id: ViewId;
  readonly reason: 'unverified' | 'refuted' | 'budget' | 'error';
  readonly receipt: Receipt | null;
}
export interface LineState {
  readonly status: 'empty' | 'pending' | 'running' | 'settled' | 'error' | 'unsupported';
  readonly runId: number | null;
  readonly classification: Classification | null;
  readonly views: readonly ViewResult[];   // arrival order
  readonly withheld: readonly Withheld[];
  /** true while the views come from the example run (4.3, Empty); `status` then follows that run like any other.
   *  false from the first input event or chip pick on. */
  readonly example: boolean;
}
export function useLine(opts: { readonly angleUnit: 'rad' | 'deg' }): {
  readonly input: string;
  readonly setInput: (value: string) => void;  // debounced run
  readonly commit: () => void;                 // run now
  readonly state: LineState;
  readonly compositionProps: { readonly onCompositionStart: () => void; readonly onCompositionEnd: () => void };
};
```

The Graph view renders `components/plots/Plot2D.tsx` with a `2d-cartesian` config (`Plot2DCartesianConfig` in `packages/plot-engine/src/types/index.ts`: `functions: Array<{ fn: (x: number) => number; ... }>`). Closures cannot cross the worker boundary, so the main thread compiles `GraphSpec.text` (for an `equation` spec, F = `(${lhs}) - (${rhs})`, the string the worker verified, 3.9.3) with `compileFunction1D(text, variable, { angleMode: spec.angleUnit })` from `@nextcalc/math-engine/intent` (dynamic import, as the Solver panel already does for the engine). Relations use the existing `2d-relation` config path (`relation-config.ts`).

### 4.3 The Line's behaviour

| Aspect | Contract |
|---|---|
| Element | A `<textarea rows="1">` with `field-sizing: content` (verify at implementation; fallback: resize to `scrollHeight` on input), IBM Plex Mono, `spellcheck="false"`, `autocapitalize="off"`, `autocomplete="off"`, `enterkeyhint="go"`, `aria-label` from `line.input.label`, `aria-describedby` pointing at the Read-as line and the status line. Enter never inserts a newline. A paste containing a newline is kept and classified as unsupported `multiline`. |
| Debounce | 80 ms trailing after the last `input` event. No run while an IME composition is active; a run starts 80 ms after `compositionend`. |
| Commit | Enter runs immediately and cancels the pending debounce. |
| Abort | Each new run calls `cancel()` on the previous `LineRunHandle`. The hook drops any event whose `runId` is not current. |
| Deadlines | Per-view soft deadline 60 ms (`viewDeadlineMs`); run hard timeout 2000 ms. |
| Order | Views render in arrival order, each as its event lands; no stagger timers. Within a run, a rendered view never moves. |
| Stale views | When a new run starts, the previous views stay visible, dimmed to `--color-ink-muted` with `aria-busy="true"` (the Graph's box dims with them, at 60 % opacity), until that run's `line.classified` arrives; then the list is replaced. This avoids an empty flash on every keystroke. |
| Read as | `classification.readAs` as MathML in `--color-ink-muted`, after the localized "Read as". Each rewrite gets a hairline underline; its description (`line.rewrites.<reason>` with `{from}` and `{to}`) is in the accessible description. Numeric literals are shown as the decimal the parser read, never rounded or folded to a fraction. |
| Assumptions | Chips under the Read-as line for the angle unit (only when the input has trig) and `log.natural` (only when it has `log`), taken from the first receipt that lists them. |
| Angle unit | Only `number` intents use the calculator store's angle mode (`useCalculatorAngleMode` in `lib/stores/calculator-store.ts`, default `'deg'`), once web-lib-config-02 has landed; before that the Line passes `'rad'` for them and shows a fixed "RAD" chip, so it never shows a DEG answer it cannot compute. Function, equation, relation and check intents always run in radians (3.9.3), and their Read-as chip reads RAD whenever the input contains trig, whatever the store says. |
| Empty | The home screen is never blank. On mount the Line runs the first try-chip, `x^3 - 3x^2 + 2x`, through the normal `line.run` pipeline (the same worker, views and verifiers as typed input; no precomputed result). Its views (Graph, Roots with the drawn Proved seal, Derivative) render under a small-caps `line.example` label ("Example"), while the input stays empty with the expression as its placeholder. The first input event, or a chip pick, replaces the example run; clearing the Line later shows the empty state with the chips and `line.input.placeholder`, not the example. Every colour on screen is still a plotted series or a verdict the verifier earned (5.1). The example run makes no live-region announcement and sets no `line:input` mark, so the performance test (6.3) never counts it. From the first HTML until the example run settles, the example's frame holds its settled space (the label, the Read-as line's height and the views region's height, measured on the production build and rounded down: 717 px for the views, their settled height at every width from 640 px; below 640 px a locale whose Roots or Derivative wraps settles up to 40 px taller, below the fold), so nothing in view moves when the views land; the visitor's first edit releases it and a cleared Line reserves nothing (register row 34). Three try-chips stay below the input: `x^3 - 3x^2 + 2x`, `sin(30)`, `x(x-1) ?= x^2 - x`. S3 shows the first two; the third appears with the check view in S4 (`TRY_CHIPS_SHOWN` in `lib/line/messages.ts`; row 23 of 3.9.2). The expressions are the same in every locale; the chip labels are localized. Picking one sets the input and commits. |
| Error | No views. The Read-as line shows the raw input with a wavy ink underline from `at` to the end (the whole input when `at` is null, ruling 108 f) and the message `line.errors.<code>` (with `{position}`, except `decimal-comma`, which takes `{hint}` only, ruling 109 b; `generic` selects on `position`, `none` when `at` is null, ruling 108 f). An input error is ink, not vermilion (P11). |
| Unsupported | One sentence `line.unsupported.<reason>`; for `units` and `matrix`, a link to the existing tool page. In S3 the links use `Link` from `@/i18n/navigation` with `/units` and `/matrix`; S6 swaps them to `routeById`. |
| Withheld | After `line.done`, if any view was withheld, a quiet disclosure "N results withheld" lists each view name with `line.withheld.<reason>`. Refuted entries add a "Report this" link (S5). No withheld value is displayed (P7). |
| Status line | A visible muted line ("4 results, all checked"; "Checking" only after 300 ms of running) and the polite live region of 4.5. |
| Keyboard | `/` focuses the Line when focus is not in an editable element (bound on `event.code === 'Slash'`). Escape clears a non-empty Line, else blurs it. Tab moves through the view headers and each view's "Receipt" and "Copy as" buttons in DOM order. Ctrl+K or Cmd+K stays the command palette (S6). |
| Performance marks | `performance.mark('line:input:' + n)` on each `input` event (n counts input events), `performance.mark('line:run:' + runId)` at dispatch, and `performance.mark('line:first-view:' + runId)` when the first view renders. |

**Solver panel integration (S1).** In `components/calculator/solver-panel.tsx`, for an equation (`stepSolution.problemType === ProblemType.Equation`, where `stepSolution` is `solveWithSteps(...)` and its `answer` a `SolveResult`, whose rational path can differ from `solve()`, 3.6.1): build `claim = rootsClaimFromSolveResult(stepSolution.answer)` (solve's own claim: `kind`, and `complete` for a set) and `receipt = verifyRoots(equationText, varName, claim, { budgetMs: 40 })`, where `equationText` is the string `buildProblemInput` passes to the solver. In S1 the verifier runs on the main thread inside the existing `startTransition` (the panel already loads the engine there); S4 moves panel verification to the worker's `verify` request. `RenderedSolution` gains `receipt?: Receipt`. Rendering by verdict:

- proved or checked: the answer with the seal beside it;
- unverified: the answer with the "Not checked" seal;
- refuted: the answer slot reads `witness.answer.noVerified` ("No verified answer"), the receipt opens, the engine's output goes to `rejectedOutput` (struck through, inside the receipt only: the `<s>` draws a 1.5 px line on each KaTeX base box in the colour the receipt uses for a failed line, orchestrator ruling 45 (b)), and the step list renders no derivation step, because every step of a refuted answer derives the rejected output (P7; orchestrator ruling 45 (a), which replaces controller ruling 98 for the refuted case).

Shown roots take their decimal and multiplicity from `receipt.certifiedRoots` (3.6.1). The label above the answer is `witness.claim.complete` ("All real solutions") or `witness.claim.some` ("Solutions found"), per P15. The "Check my work" panel keeps working as today; Margin replaces it in 2.1.

### 4.4 i18n

Every key below exists, non-empty, in `apps/web/messages/{en,ru,es,uk,de,fr,ja,zh}.json` in the slice that introduces it (P14). English is authored in the slice; the other seven are translated in the same PR (the repo's existing practice is AI translation, then review). ICU arguments are the plain params of section 3 (P9).

| Namespace | Keys | Slice | Coverage test |
|---|---|---|---|
| `witness` | `verdict.<verdict>.{label,summary}`; `obligations.<obligationId>`; `checks.<checkId>.{title,summary,line,fail}`, plus `checks.roots.{substitute,allRealsProbe}.failUndefined` (a structural fail where F is not defined; arguments `variable` and `x`) and `checks.limit.sequences.lineZero` (S4); `skip.<reason>`; `assumptions.<assumptionId>`; `claim.{complete,completeComplex,some,allReals,none,noSolution,noneFound,qualified}` and `claim.inline.{complete,completeComplex,some}` (`claim.qualified` joins `{maths}` and `{kind}`; the receipt summary shows the claim's maths as notation and its words through these keys); `answer.noVerified`; `receipt.{open,close,rejectedOutput,seed,separator}` (the seed is shown as code after the localized label); `verdict.pending.label`; `witnessKind.<kind>` | S1; S3 and S4 add ids | `test/i18n/witness-keys.test.ts`, driven by the runtime lists `VERDICTS`, `WITNESS_KINDS`, `CHECK_IDS`, `OBLIGATION_IDS`, `SKIP_REASONS`, `ASSUMPTION_IDS` from `@nextcalc/math-engine/verify`, in the pattern of `solver-step-rules.test.ts` |
| `line` | `input.{label,placeholder}`; `example`; `readAs`; `rewrites.<reason>`; `views.<viewId>.title`; `withheld.{summary,<reason>,report}`; `errors.<code>`; `unsupported.<reason>`; `tryChips.<n>.label`; `status.{checking,settled}`; `angle.{rad,deg}` | S3 | `test/i18n/line-keys.test.ts`, driven by the runtime lists `VIEW_IDS`, `LINE_ERROR_CODES`, `REWRITE_REASONS` and `UNSUPPORTED_REASONS` exported from `@nextcalc/math-engine/intent` (TypeScript union types cannot be iterated, hence the `as const` arrays) |
| `trust` | page title and intro, table headers, `operation.<operation>`, `status.{proved,checked,knownRefuted}`, generated-at line, report link | S5 | `test/i18n/trust-keys.test.ts` |
| `siteIndex` | the index heading and one title per registry group | S6 | the S6 registry test |

The coverage tests also check ICU argument names in every locale: every sampling check's `witness.checks.<checkId>.summary` uses `{samples}`, `{lo}` and `{hi}`, and every other check's summary is non-empty (P5); `witness.checks.roots.substitute.fail` uses `{variable}`, `{x}` and `{actual}`; `witness.checks.roots.exactIsolation.fail`, `witness.checks.roots.allRealsProbe.{summary,line,fail}` and `witness.checks.roots.identicallyZero.fail` use `{variable}`, and no check message hard-codes the variable x; each `failUndefined` uses exactly `{variable}` and `{x}`; every ICU plural branch starts with `#` (orchestrator ruling 45 (e)), with the CLDR categories of its locale; `witness.checks.limit.sequences.lineZero` uses `{scale}`; `witness.checks.limit.rational.line` and `.fail` use `{limit}`; `witness.checks.definite.quadrature.line` uses `{panels}`; `line.errors.decimal-comma` uses `{hint}`.

`{variable}` is not an engine param: `apps/web/lib/witness/messages.ts` merges it into the check messages from `receipt.input.variable` (x for a hand-built receipt with none), so the engine emits no new param (orchestrator ruling 45 (d), P10). The engine writes an infinite float param as the JS literal `Infinity` or `-Infinity`; the message layer shows it as ∞ or −∞, and `NaN` is shown as it is.

### 4.5 Accessibility

- **Never colour alone (P12).** Seals pair a glyph with a word: ◆ "Proved"; ✓ "Checked · 24 points"; ◌ "Not checked"; ✕ "Refuted". The glyph is `aria-hidden`; the word is text. Receipt lines start with a pass or fail glyph followed by a sentence. Verdict and receipt glyphs (◆ ✓ ◌ ✕ ∎ ⚠) are inline SVG, never text characters: they lie outside every subset 5.3 loads (the Plex Sans `latin` range stops short of U+2200-27FF), so as text they would render from per-OS symbol fonts or as missing-glyph boxes, and ✕ is absent from STIX Two Math. The glyph shape is the non-colour cue that matters most where colour fails (under tritanopia, Proved and Checked differ by only ΔE_OK 2.5), so it must not vary by platform. The characters shown in this spec name the shapes. `components/witness/glyphs.tsx` (S1) exports `Diamond` (◆), `Check` (✓), `DottedRing` (◌), `Cross` (✕) and `Tombstone` (∎): 1em boxes, `aria-hidden`, stroke or fill `currentColor`. The S4 seal draws its glyph inside its circle; the receipt-line glyph column and the ∎ after Proved summaries use the same set. The ⚠ on destructive actions is lucide `TriangleAlert`. Operators inside sentences (≠, ≤, ≥, ∞) stay text: STIX Two Math is the text fallback after Plex in `--font-sans` and `--font-mono` (5.2). `apps/web/test/i18n/glyph-coverage.test.ts` (S1) scans every `witness.*` and `line.*` value in the 8 locales, and every param and witness string of the fixture receipts, and fails on any code point outside the requested Plex subsets (5.3) plus the STIX list U+2212, U+2260, U+2264, U+2265, U+221E, U+221A and U+2248 (√ and ≈ appear in `value.specialAngle` witnesses; each code point on the list is confirmed in the STIX Two Math cmap at implementation), and, for ja and zh only, U+3000–303F, U+3040–30FF, U+4E00–9FFF and U+FF00–FFEF (Han and kana lie outside every Plex subset and the STIX list; the CJK faces of 5.3 serve them). In every locale it also fails on ◆ ✓ ◌ ✕ ∎ ⚠ appearing as text.
- **Live regions.** The Line has one polite `role="status"` region. It announces once per settled run, at most once per second ("3 results: value, graph, roots", or the error sentence), never per keystroke. The Solver panel announces the verdict sentence politely when a receipt arrives. A refutation is not assertive: it is information, not an alarm.
- **Receipts** are `<details>` elements whose `<summary>` names the verdict and the claim; they work without JavaScript. They print open, in the light scheme: the print rules of `tokens.css` (5.2, S2) force `color-scheme: light`, open `::details-content`, and hide the graph-paper pattern and the nav; `receipt.tsx` (S4) adds a `beforeprint` listener that sets `open` on every closed receipt and records which, and an `afterprint` listener that closes those again, as the fallback where `::details-content` is unsupported (verify at implementation).
- **MathML.** Rendered maths is native `<math>` from KaTeX `output: 'mathml'`, with no `role="math"` and no automatic raw-TeX `aria-label` on the wrapper (design-system-ux-20). Where the KaTeX HTML fallback is active (5.3, per expression and per engine), the output option is `htmlAndMathml`, so the MathML layer remains for assistive technology.
- **Graph view** has a "Show values" toggle that renders an HTML table of 11 evenly spaced samples (x, f(x)) and the verified markers, one table sorted by x in which a marker replaces the sample at its x, so the curve is not canvas-only content.
- **Contrast.** Text at least 4.5:1, UI boundaries and graphics at least 3:1, in both schemes, enforced by the token contrast test (5.2).
- **Focus.** A 2 px `--color-ring` outline at 2 px offset on every interactive element, never clipped by an overflow container (design-system-ux-14).
- **Reduced motion.** Every motion token becomes 0 ms and seals appear already drawn (5.6).
- **Automated check.** Axe through `@axe-core/playwright` on `/`, `/solver` and `/trust`, light and dark: zero violations at the serious and critical levels (S3 for `/` and `/solver`, S5 for `/trust`).

## 5. Visual system: Ink & Light

### 5.1 The idea

**Colour is evidence.** The only saturated colours in NextCalc are the four verdicts and the plot series; everything else is ink on warm paper. A primary button is ink-filled. A link is ink with an underline. A destructive action is ink with a ⚠ glyph (lucide `TriangleAlert`) and a confirmation, because vermilion means "refuted" and nothing else. **The light is the mathematics:** the Line sits on graph paper, and the live WebGPU graph is the single place of spectacle. No gradients, glows, glass on content, aurora, orbs or loops.

### 5.2 The token file, in full: `apps/web/styles/tokens.css`

Imported by `app/globals.css` immediately after `@import 'tailwindcss'` (whether `@theme` works from an imported file is verified by the S2 probe, 0.4; if it does not, the block moves into `globals.css` unchanged). Theme switching keeps the existing `[data-theme]` attribute and the existing `@custom-variant dark`; `color-scheme` makes `light-dark()` follow it (design-system-ux-06; the fix wave may already have added the two `color-scheme` rules, in which case they are not duplicated). The server layout (`app/layout.tsx`), `themeInitScript()` (`lib/theme-constants.ts`) and the toggle (`lib/theme.ts`) also write an inline `style="color-scheme: …"` on `<html>`, which outranks any rule that is not `!important`; the print rule below therefore carries `!important`.

```css
@layer base {
  :root { color-scheme: light; }
  [data-theme='dark'] { color-scheme: dark; }
}

@theme {
  /* surfaces and ink */
  --color-paper:        light-dark(oklch(0.985 0.004 95), oklch(0.17 0.012 260));
  --color-paper-raised: light-dark(oklch(1 0 0),          oklch(0.21 0.013 260)); /* overlays only */
  --color-ink:          light-dark(oklch(0.22 0.015 260), oklch(0.93 0.008 95));
  --color-ink-muted:    light-dark(oklch(0.48 0.012 260), oklch(0.72 0.010 95));
  --color-rule:         light-dark(oklch(0.88 0.006 95),  oklch(0.30 0.012 260)); /* hairlines, decorative */
  --color-field:        light-dark(oklch(0.62 0.010 260), oklch(0.52 0.012 260)); /* input boundaries, 3:1 */
  --color-grid:         color-mix(in oklch, var(--color-ink) 7%, transparent);  /* graph paper, minor lines */
  --color-grid-major:   color-mix(in oklch, var(--color-ink) 12%, transparent); /* every 5th line */
  --color-link:         var(--color-ink); /* links are told from text by the underline, never by hue (5.6) */

  /* verdicts: the only semantic colours in chrome */
  --color-proved:       light-dark(oklch(0.50 0.12 160),  oklch(0.80 0.13 160));
  --color-checked:      light-dark(oklch(0.50 0.11 235),  oklch(0.80 0.09 235));
  --color-unverified:   light-dark(oklch(0.52 0.01 260),  oklch(0.70 0.01 260));
  --color-refuted:      light-dark(oklch(0.53 0.19 30),   oklch(0.75 0.15 30));
  --color-proved-wash:  color-mix(in oklch, var(--color-proved) 9%, transparent);
  --color-refuted-wash: color-mix(in oklch, var(--color-refuted) 9%, transparent);

  /* shadcn roles remapped: components/ui primitives restyle without edits, except those 5.9 step 1 names */
  --color-background: var(--color-paper);
  --color-foreground: var(--color-ink);
  --color-card: var(--color-paper);
  --color-card-foreground: var(--color-ink);
  --color-popover: var(--color-paper-raised);
  --color-popover-foreground: var(--color-ink);
  --color-primary: var(--color-ink);
  --color-primary-foreground: var(--color-paper);
  --color-secondary: color-mix(in oklch, var(--color-ink) 6%, var(--color-paper));
  --color-secondary-foreground: var(--color-ink);
  --color-muted: color-mix(in oklch, var(--color-ink) 6%, var(--color-paper));
  --color-muted-foreground: var(--color-ink-muted);
  --color-accent: color-mix(in oklch, var(--color-ink) 8%, var(--color-paper));
  --color-accent-foreground: var(--color-ink);
  --color-destructive: var(--color-ink);            /* vermilion is reserved for refuted */
  --color-destructive-foreground: var(--color-paper);
  --color-border: var(--color-rule);
  --color-input: var(--color-field);
  --color-ring: var(--color-ink);

  /* calculator keys: ink on paper; the equals key is the one ink-filled key */
  --color-calculator-bg: var(--color-paper);
  --color-calculator-display: var(--color-paper);
  --color-calculator-button: var(--color-paper-raised);
  --color-calculator-button-hover: var(--color-accent);
  --color-calculator-operator: var(--color-ink);
  --color-calculator-operator-hover: color-mix(in oklch, var(--color-ink) 88%, var(--color-paper));
  --color-calculator-equals: var(--color-ink);
  --color-calculator-equals-hover: color-mix(in oklch, var(--color-ink) 88%, var(--color-paper));
  --color-calculator-special: var(--color-ink-muted);
  --color-calculator-special-hover: var(--color-ink);

  /* plot series: alternate lightness (light 0.50/0.62, dark 0.70/0.84) and a dash pattern per index (5.6);
     plot surfaces and legends only */
  --color-series-1: light-dark(oklch(0.50 0.14 264), oklch(0.70 0.12 264));
  --color-series-2: light-dark(oklch(0.62 0.14 70),  oklch(0.84 0.12 70));
  --color-series-3: light-dark(oklch(0.50 0.14 320), oklch(0.70 0.12 320));
  --color-series-4: light-dark(oklch(0.62 0.14 190), oklch(0.84 0.12 190));
  --color-series-5: light-dark(oklch(0.50 0.14 110), oklch(0.70 0.12 110));
  --color-series-6: light-dark(oklch(0.62 0.14 290), oklch(0.84 0.12 290));
  --color-series-7: light-dark(oklch(0.50 0.14 350), oklch(0.70 0.12 350));
  --color-series-8: light-dark(oklch(0.62 0.14 220), oklch(0.84 0.12 220));

  /* type: every next/font variable class is set on <html> in app/layout.tsx (5.3); the CJK classes only for ja or zh */
  --font-cjk:   var(--font-cjk-ja, var(--font-cjk-zh, system-ui));
  --font-sans:  var(--font-plex-sans), var(--font-stix-math), var(--font-cjk), sans-serif; /* STIX: operators in sentences (4.5) */
  --font-serif: var(--font-source-serif), Georgia, var(--font-cjk), serif;
  --font-mono:  var(--font-plex-mono), var(--font-plex-sans), var(--font-stix-math), ui-monospace, monospace;
  --font-math:  var(--font-stix-math), math;

  /* radii: one monotonic scale (design-system-ux-05) */
  --radius-xs: 2px;
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 10px;
  --radius-xl: 10px;
  --radius-2xl: 10px;
  --radius-3xl: 10px;

  /* elevation: overlays only */
  --shadow-overlay: 0 1px 2px oklch(0 0 0 / 0.06), 0 8px 24px oklch(0 0 0 / 0.10);

  /* easing (Tailwind --ease-* namespace) */
  --ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);
}

@layer base {
  :root {
    --line: 1.5rem;          /* 24 px baseline */
    --grid-size: 24px;       /* graph-paper pitch */
    --density: comfortable;  /* comfortable | compact; compact is set per page (5.4), never on <html> */
    --dur-press: 120ms;
    --dur-pop: 180ms;
    --dur-panel: 280ms;
    --dur-page: 420ms;
  }
  @media (prefers-reduced-motion: reduce) {
    :root { --dur-press: 0ms; --dur-pop: 0ms; --dur-panel: 0ms; --dur-page: 0ms; }
  }
  @property --draw { syntax: '<percentage>'; inherits: false; initial-value: 0%; }
  .graph-paper {
    background-image:
      linear-gradient(to right, var(--color-grid-major) 1px, transparent 1px),
      linear-gradient(to bottom, var(--color-grid-major) 1px, transparent 1px),
      linear-gradient(to right, var(--color-grid) 1px, transparent 1px),
      linear-gradient(to bottom, var(--color-grid) 1px, transparent 1px);
    background-size:
      calc(var(--grid-size) * 5) calc(var(--grid-size) * 5),
      calc(var(--grid-size) * 5) calc(var(--grid-size) * 5),
      var(--grid-size) var(--grid-size),
      var(--grid-size) var(--grid-size);
  }
  @media print {
    :root, [data-theme='dark'] { color-scheme: light !important; }
    details::details-content { content-visibility: visible; block-size: auto; }
    .graph-paper { background-image: none; }
    nav, [data-print='hide'] { display: none !important; }
  }
}
```

The `--color-glow-*` tokens and `.shadow-glow-*` utilities are deleted (5.8). The 42 `--color-topic-*` tokens stay, used only inside learning content (topic tags on `/learn` and `/practice`); they leave tool chrome. They move into `tokens.css` as `light-dark()` pairs, or `globals.css` keeps a `[data-theme='dark']` block that declares only `--color-topic-*`. Every other custom property that `tokens.css` defines is deleted from `globals.css`, both from its existing `@theme` block and from its `[data-theme='dark']` block (6.2).

**Measured contrast.** Computed this session with an OKLCH → OKLab → linear sRGB (clipped) → gamma-encoded sRGB → WCAG relative-luminance script. Washes and grid lines are computed as the browser composites them: the token at its alpha (9 % for washes, 7 % and 12 % for the grid) over paper, blended in gamma-encoded sRGB. Light proved and checked, and light series 2, 4, 5 and 8 and dark series 6 and 8, lie slightly outside sRGB (light proved has linear r = −0.007, light checked r = −0.004), so the test measures the sRGB-clipped value and asserts it; the P3 rendering is more saturated at the same lightness. Link has no row: it is ink, and ink on paper covers it.

| Token pair | Light | Dark | Floor |
|---|---|---|---|
| ink on paper | 16.59 | 15.57 | 4.5 |
| ink on paper-raised | 17.31 | 14.42 | 4.5 |
| ink-muted on paper | 6.26 | 7.71 | 4.5 |
| ink-muted on muted surface (ink 6 %) | 5.47 | 7.06 | 4.5 |
| proved on paper | 5.36 | 10.79 | 4.5 |
| checked on paper | 5.61 | 10.40 | 4.5 |
| unverified on paper | 5.28 | 7.16 | 4.5 |
| refuted on paper | 5.57 | 8.09 | 4.5 |
| refuted on refuted-wash | 4.83 | 7.19 | 4.5 |
| proved on proved-wash | 4.73 | 9.28 | 4.5 |
| paper on ink (primary button) | 16.59 | 15.57 | 4.5 |
| field boundary on paper | 3.49 | 3.47 | 3.0 (non-text) |
| field boundary on muted/30 surface (muted at 30 % over paper) | 3.35 | 3.39 | 3.0 (non-text) |
| state indicator (ink outline or underline) on paper or paper-raised | 16.59 | 14.42 | 3.0 (non-text) |
| accent fill (ink 8 %) against paper-raised; muted surface against paper | 1.25 / 1.14 | 1.05 / 1.09 | none: never a state indicator on its own (5.9) |
| series 1-8 on paper | 3.12 to 6.22 | 6.75 to 12.27 | 3.0 (graphics) |
| series sharing a dash pattern (1/8, 2/7, 3/6, 4/5): smallest ΔE_OK × 100 under normal vision and Machado protan, deutan and tritan | 12.30 | 12.90 | 10 (5.6) |
| grid minor line (ink 7 %) on paper | 1.15 | 1.15 | none: decorative |
| grid major line (ink 12 %) on paper | 1.27 | 1.32 | none: decorative |
| rule on paper | 1.37 | 1.40 | none: decorative hairline, never the only boundary of a control |

The primary button at 16.59:1 and 15.57:1 fixes design-system-ux-02 (3.51:1 today) by construction. The contrast test (`apps/web/test/design/contrast.test.ts`, S2) parses `tokens.css`, resolves both branches of every `light-dark()`, composites `color-mix(..., transparent)` washes and grid lines over paper by the rule above (alpha blend in gamma-encoded sRGB of the clipped colour), and asserts every row above against its floor. Its CVD pass simulates protanopia, deuteranopia and tritanopia with the Machado 2009 matrices at severity 1 on linear sRGB and asserts that any two series sharing a dash pattern keep ΔE_OK × 100 ≥ 10 in both schemes. A new token without a row fails the test. A second pass works on built CSS without a build step, because the CI Test job runs no build (`.github/workflows/ci.yml:84-103`; the build is its own job, lines 109-124): the test compiles `app/globals.css` in-process with `compile` from `tailwindcss` (`dist/lib.d.mts`, 0.4), with a `loadStylesheet` that resolves the imports, reads `build([])`, and fails if any colour property that `tokens.css` defines is also declared outside `@layer theme` (an unlayered declaration, such as a surviving `[data-theme='dark']` block in `globals.css`, beats the layered theme variables and would ship old colours while the first pass stays green).

### 5.3 Typography

| Role | Face | Loading (`app/layout.tsx`) | Notes |
|---|---|---|---|
| UI text | IBM Plex Sans, variable | `next/font/google` `IBM_Plex_Sans`, `subsets: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek']`, `axes: ['wdth']`, `variable: '--font-plex-sans'` | Real Cyrillic and Greek; today Inter loads `latin` only. `font-stretch: 85%` for dense matrix and table numerals. |
| Japanese and Chinese UI, headings and results | IBM Plex Sans JP (ja), Noto Sans SC (zh) | At module scope in `app/layout.tsx`, not in `[locale]/layout` (which renders no `<html>`): `IBM_Plex_Sans_JP({ weight: ['400', '500', '600'], preload: false, display: 'swap', variable: '--font-cjk-ja' })` (static font, so `weight` is required, 0.4) and `Noto_Sans_SC({ preload: false, display: 'swap', variable: '--font-cjk-zh' })`. Every next/font variable class goes on `<html>`, not `<body>`; the root layout already has `locale` from `getLocale()`, so the ja class is added only when `locale === 'ja'` and the zh class only when `locale === 'zh'`. | `--font-cjk` resolves on `<html>` and is listed in both `--font-sans` and `--font-serif` (5.2), so ja and zh headings and results do not fall back to an unloaded platform Mincho or Song. CJK glyph delivery with `preload: false` is verify-at-implementation; the S2 screenshots of `/ja` and `/zh` assert the computed font on a Han glyph through `document.fonts.check`. |
| Results and headings | Source Serif 4, variable with `opsz` | `Source_Serif_4`, subsets as Plex Sans, `axes: ['opsz']`, `variable: '--font-source-serif'` | `font-variant-numeric: lining-nums tabular-nums`; the result uses `font-optical-sizing: auto` at display size. |
| Input, code, witnesses | IBM Plex Mono, static 400 and 500 | `IBM_Plex_Mono`, `weight: ['400', '500']`, `subsets: ['latin', 'latin-ext', 'cyrillic']`, `variable: '--font-plex-mono'` | **Plex Mono has no Greek subset** (font data, 0.4): `--font-mono` lists Plex Sans second, so a typed α or θ falls back to Plex Sans, not to a system face. `font-feature-settings: 'zero'` for a slashed zero. |
| Typeset maths | STIX Two Math | `next/font/google` `STIX_Two_Math({ weight: '400', display: 'swap', variable: '--font-stix-math', adjustFontFallback: false })` (grade A, 0.4; the weight is required because the font has no variable axis, and an empty subset list forces `preload: false`). `next/font/local` with the woff2 from the STIX Fonts release, licence file committed beside it, is the alternative when the build-time subset below is wanted | Native MathML with `math { font-family: var(--font-math) }`. Also the text fallback after Plex in `--font-sans` and `--font-mono` for operators in sentences (4.5). Loading cost below. |

Inter and JetBrains Mono are removed in S2. Text drawn outside the cascade (a canvas 2D `font` string, an SVG `fontFamily`, an inline style) names its face through the next/font objects (`plexSans.style.fontFamily`, `plexMono.style.fontFamily`, exported from `apps/web/styles/fonts.ts`) or through the `font-mono` class or a `var(--font-*)` token, never a literal family; `app/global-error.tsx` keeps a system stack because it renders without the root layout. Pinned by `apps/web/test/design/font-families.test.ts` (S2 Task 3; census on 2026-11-17: 68 lines in 22 files, 49 lines in 14 files changed).

**STIX Two Math loading.** STIX Two Math is one 403 KB woff2 with no `unicode-range` slicing, and with `display: swap` the Read-as line and every MathML result reflow when it arrives, inside the P8 latency window. The Line warms it on the first `focus` or `pointerenter` of the input with `document.fonts.load('1em ' + stixMath.style.fontFamily)` (the `style.fontFamily` of the next/font object; verify at implementation), so the file is in flight before the first view. If it is loaded through `next/font/local`, it is subset at build to the code points KaTeX's MathML emits for the S3 parity corpus plus U+0020-007E, U+0391-03C9 and U+2200-22FF (which holds the STIX list of 4.5), and the S3 PR records the subset's size. The S3 performance test records `line:first-view` with a cold font cache as a second number (6.3).

**Maths rendering and the fallback rule.** `components/math/math.tsx` (S3) calls `katex.renderToString(tex, { output: 'mathml', throwOnError: true })` (or `output: 'htmlAndMathml'` where the parity fallback is active) inside `try`/`catch`, and the browser lays out MathML Core in STIX Two Math. On success it injects the returned markup with `dangerouslySetInnerHTML`, the component's only injection. On a thrown `katex.ParseError` it derives the error message during render and renders `<code>{tex}</code>` and the message as React text, so error output never passes through `innerHTML` (with `throwOnError: false` KaTeX would not throw and would return error markup instead, 0.4). Until the parity test passes, a per-engine switch renders `output: 'htmlAndMathml'` with the KaTeX CSS in that engine. Routing is also per expression: KaTeX 0.19.1 MathML emits elements and attributes outside MathML Core (`<menclose>` for `\cancel` and `\boxed`; `columnalign`, `rowspacing` and `columnspacing` on `<mtable>` for `cases` and `pmatrix`), so `Math` checks the rendered string for `<menclose` and `<mtable`, and any TeX that produces either stays on `htmlAndMathml` in every engine until its own parity row passes.

The parity test (`apps/web/e2e/math-parity.spec.ts`, S3) renders 30 corpus expressions in chromium, firefox and webkit. The corpus includes fractions, a nested root, a sum with limits, a `pmatrix`, a `cases` block, `\cancel`, `\boxed`, integrals with bounds and 10 localized step lines. Per expression and per engine it asserts:
- (a) a `toHaveScreenshot` baseline per engine, reviewed by a person once and committed;
- (b) same-engine geometry against the KaTeX HTML reference: the expression is rendered twice in that engine, once as KaTeX HTML (the reference) and once as MathML; the MathML bounding box is within 8 % of the KaTeX HTML box in width and height, and a pixel diff of the two, after scaling to equal width, stays under a threshold fixed when the baseline is first committed;
- (c) no glyph renders as a missing-glyph box (checked by comparing the rendered width of a sentinel string).

Chromium is not exempt: it passes only on this same-engine comparison, never by comparison with itself. An engine passes when all 30 rows hold; only then does that engine switch to MathML-only for expressions without `<menclose>` or `<mtable>`, and those expressions follow their own rows. The global `katex/dist/katex.min.css` import is removed only when every row passes in all three engines. Existing `MathRenderer` call sites migrate to `Math` page by page after that.

**Scale.** Body `1rem/1.5`; UI `0.875rem/1.43`; small `0.75rem`; result `clamp(2rem, 1.5rem + 2vw, 3.25rem)` in Source Serif 4; H1 `clamp(1.75rem, 1.4rem + 1.4vw, 2.5rem)` in Source Serif 4, solid ink, never a gradient; H2 `1.375rem`; H3 `1.125rem`. `h1, h2, h3 { text-wrap: balance }`; `p, li, .receipt-line { text-wrap: pretty }` (long German and Russian lines). Labels of views and rule names in the steps margin use `font-variant-caps: all-small-caps`.

### 5.4 Spacing, density and radii

- 4 px base unit; a 24 px baseline (`--line`). Results, receipt lines and steps sit on the baseline.
- **No cards for content.** Sections are separated by a 1 px `--color-rule` hairline and whitespace. `--color-paper-raised` with `--shadow-overlay` exists only for overlays: popovers, the command palette, dialogs, and the nav once scrolled. The `Card` primitive becomes a hairline section in S2 (5.9 step 1), so every existing Card call site, including the matrix and worksheet pages that keep their layout in 2.0, becomes a ruled section with no page edit.
- **Density.** `--density` is set per page, never on `<html>`: the root layout renders `<html>` once and keeps it across client-side navigation, so a value there would carry over (after `/matrix`, `/solver` would stay compact). The default is `comfortable`, from `:root`. `/matrix`, `/stats` and `/worksheet` render their root element (the outermost element the page renders inside the layout's `<main id="main-content">`) with `style={{ '--density': 'compact' }}` and `data-density="compact"`. Components read it with `@container style(--density: compact)`, which matches through inheritance. Where style queries are unsupported (verify at implementation), the same rules are written against `[data-density='compact'] &`. There is no persistence in 2.0, because there is no UI toggle (6.6). Row heights 36 and 28 px; gutters 12 and 8 px.
- **Container queries.** The result block and view rows use `container-type: inline-size`: under 28rem the seal stacks under the value; the keypad goes from 5 to 4 columns plus a scientific drawer.
- **Radii.** 2, 4, 6, 10 px (`xs`, `sm`, `md`, `lg`; `xl` and above clamp at 10). Seals are circles; keys and inputs use 6 px; overlays 10 px.

### 5.5 Motion

Tokens: `--ease-out` (`cubic-bezier(0.2, 0.8, 0.2, 1)`), `--dur-press` 120 ms, `--dur-pop` 180 ms, `--dur-panel` 280 ms, `--dur-page` 420 ms; all 0 ms under `prefers-reduced-motion: reduce`. Rules:

1. **Motion happens only when the truth of something changes.** Nothing loops; nothing floats; nothing counts up. A changing number swaps in place.
2. **The seal resolves.** Nothing for the first 150 ms of checking; then a static dotted ring with the word "Checking" (never a spinner); when the verdict arrives the seal's stroke draws over `--dur-panel` through the registered `--draw` property driving `stroke-dashoffset`.
3. **Refuted.** In panels, a 1.5 px vermilion line draws left to right across the rejected output inside the receipt (`scale` on x, `--dur-pop`) and the receipt opens. No shake: a refutation is information.
4. **A view enters when its result lands:** `@starting-style { opacity: 0; translate: 0 4px }` over `--dur-pop`.
5. **The graph draws its stroke once** over `--dur-panel` when a new function first appears (the plot engine's own reveal where it exists; otherwise none). Slider-driven redraws do not animate (2.2).
6. **The receipt opens** through `<details>` with `::details-content { block-size: 0; overflow: clip; transition: block-size var(--dur-panel) var(--ease-out), content-visibility var(--dur-panel) allow-discrete }` and `details[open]::details-content { block-size: auto }` (uses the existing `interpolate-size: allow-keywords` on `html`; verify at implementation).
7. **Popovers and dialogs** enter and exit with one `@utility pop` using `@starting-style` and `transition-behavior: allow-discrete`, replacing the inert `animate-in` class strings (design-system-ux-04).
8. **No view transitions in 2.0.** Result-to-history morphs and tool-to-tool continuity are 2.2 (Thread).
9. `<MotionConfig reducedMotion="user">` wraps the remaining `motion` usages (design-system-ux-07, in the fix wave).

### 5.6 Component anatomy

**Result block** (Solver and Symbolic panels, S1 functional, S4 final), top to bottom on the baseline grid:
1. *Read as*: the parsed input as MathML in `--color-ink-muted`, with assumption chips.
2. *Claim label*: "All real solutions" or "Solutions found" (P15), small caps, `--color-ink-muted`.
3. *Result*: Source Serif 4 at the result size, or MathML; `--color-ink`. For a refuted receipt: "No verified answer" in `--color-ink`.
4. *Seal and one-line summary*, e.g. "◆ Proved · each root isolated exactly; none missing ∎".
5. *Receipt*, collapsed unless refuted.
The block's inline-start edge carries a 2 px rule in the verdict colour: the only colour in the block.

**Seal.** A 16 px (sm) or 20 px (md) circle drawn in the verdict colour, glyph inside (◆, ✓, ◌, ✕, drawn as inline SVG like every verdict and receipt glyph, 4.5), word beside it in the verdict colour (all verdict colours pass 4.5:1 as text, 5.2). Checked appends "· N points"; Proved is followed by ∎ (the `Tombstone` glyph) at the end of the summary.

**Links.** Links are ink, underlined: `text-decoration-line: underline; text-decoration-thickness: 1px; text-underline-offset: 0.2em; text-decoration-color: var(--color-ink-muted)`. On hover and focus the underline becomes `var(--color-ink)` at 2 px. Links are told from text by the underline, never by hue, so a link beside a Checked seal never reads as evidence.

**Receipt.** A `<details>`: the summary line restates verdict and claim; then one line per check, each a sentence with maths in it ("Substitute x = 0.5: 0.375 ≠ 0"), a pass ✓ or fail ✕ glyph in a 1.5rem margin column, witness chips in Plex Mono on `--color-refuted-wash` (fail) or `--color-proved-wash` (pass), skipped checks in `--color-ink-muted` with their reason, assumptions as a final muted line, and the seed in small Plex Mono. Numeric checks with `evidence` show a 120 × 24 sparkline in ink with vermilion ticks at witness abscissae.

**Steps.** One numbered column of equalities on the baseline grid. The rule title (from `solver.stepRules.*`) sits in the inline-start margin in small caps; before and after are MathML. No per-step cards and no per-step seals in 2.0.

**Plot surface (Graph view).** No card: the paper continues into the plot, and the `--color-grid` graph paper continues into the canvas. Axes in `--color-ink-muted` at 1.5 and curves at 2 backing-store pixels (`LINE_WIDTHS`, plot-engine `theme.ts`) in `--color-series-n` with the dash pattern of their index; verified roots as open rings in ink. Series are told apart by lightness (alternating, 5.2), hue and dash, never by hue alone: `LineStyle` in `packages/plot-engine/src/types/index.ts` gains `dash?: readonly number[]` (S3), with n1 solid, n2 `[6, 3]`, n3 `[2, 3]`, n4 `[8, 3, 2, 3]`, n5 `[8, 3, 2, 3]`, n6 `[2, 3]`, n7 `[6, 3]`, n8 solid. Series 1 to 4 have four distinct patterns, and the pairs that share one (1/8, 2/7, 3/6, 4/5) keep ΔE_OK × 100 ≥ 10 under normal vision and every simulated colour-vision deficiency (5.2). The legend swatch draws the same dash. Canvas2D dashes with `setLineDash`; the WebGL2 and WebGPU series paths walk the pattern by arc length on the CPU (`dashPattern`, plot-engine `utils/dash.ts`) only inside the frame widened by two cap radii (ruling 118), under the clipped walk's contract (ruling 123): the work is bounded by the number of polyline segments plus the number of dashes that meet the rectangle, for any finite coordinates (`y = 10^18 x` draws in bounded time); without the clip the output is the unclipped walk's; with it every emitted point lies in the rectangle and the drawn length is the unclipped dashes cut to the rectangle (to 1e-6 at ordinary magnitudes); inside the rectangle the walk never emits a vertex of the input, both ends of every piece come from the clamped span, so containment is exact for every finite input (ruling 127); a non-finite coordinate stays a break. The contract is pinned by a property test in `dash.test.ts` (ruling 125): six seeds of random polylines and clips for K2 and K3, and a time-boxed K1 case over magnitudes 1e0 to 1e21. The plot engine reads series and grid colours through `getComputedStyle` on theme change (design-system-ux-28), never hex. The Graph view is the one large field of colour on the page.

Resolving a token for the canvas: a custom property's computed value is the unresolved `light-dark(...)` text, so the Graph view resolves a colour by setting it as `color` on a hidden probe element and reading `getComputedStyle(probe).color`. Whether the plot engine's style parser accepts the returned colour syntax (`oklch(...)` or `color(srgb ...)`) is verify-at-implementation; if not, convert to `rgb()` in the probe helper.

### 5.7 The home screen (`/[locale]`)

Above the fold, nothing else:
1. **Nav** (5.8 removes its dropdowns in S6): wordmark in Source Serif 4, the palette trigger showing Ctrl or ⌘ by platform, locale, theme, account. Glass only once scrolled.
2. **The Line** on the graph-paper field (the `.graph-paper` class of 5.2: 1 px minor lines in `--color-grid`, ink 7 %, at `--grid-size`, and 1 px major lines in `--color-grid-major`, ink 12 %, every 5 cells; ratios in the 5.2 table), about 38 % down the viewport, with the line "Type any maths. Every answer comes with its check." (localized) and the try-chips (S3 shows the first two; the third appears with the check view in S4).
3. **Views** stack under the Line as they arrive; the Graph view spans the column width and is the page's only large colour. Before the first keystroke the views are those of the example run (4.3): the graph of `x^3 - 3x^2 + 2x`, its roots with a drawn Proved seal and its derivative, under the small-caps "Example" label, all computed on the visitor's machine by the same path as typed input. The page is never a blank sheet, and its only colour is still evidence.

Below the fold:
4. **Keypad.** The existing `Calculator` in a disclosure "Keypad", open by default when the page container is under 40rem (touch phones), closed otherwise. `components/calculator/calculator.tsx` is unchanged inside it.
5. **Ledger strip** (S5): "Golden corpus: N problems · N proved · N checked · N known wrong, being fixed" linking `/trust`, from the build-time ledger.
6. **Index** (S6): every tool as a typographic two-column list grouped by the registry's groups, each entry a localized name and a one-line description. No icons in gradient tiles; no bento.
7. **Colophon footer:** stack versions (moved out of the hero) and licences, including the four font licences (SIL OFL 1.1).

The page is an RSC (the fix wave's design-system-ux-29 makes it one) with two client islands: the Line and the keypad. H1 (visually the Line's caption) and description are server-rendered.

### 5.8 The delete list

Files are named as of 2026-11-16; the fix wave may have edited them (design-system-ux-17 converts the `.glass*` utilities to `@utility`), so locate each item by name.

| Item | Where | Slice |
|---|---|---|
| Hero tech-stack pills, mesh gradient, noise layer, floating orbs, gradient H1 with `animate-gradient`, pulsing underline | `apps/web/app/[locale]/page.tsx` | S2 |
| Bento feature grid and its topic-gradient tiles | `apps/web/app/[locale]/page.tsx` | S6 (replaced by the index) |
| `bg-clip-text` gradient text: 29 files, 31 occurrences on 2026-11-17 (21 under `apps/web/app`, 8 under `apps/web/components`; the working tree moves, so recount); and the fix wave's `heading-gradient` utility (`background-clip: text`) with its `--color-heading-*` tokens: 18 uses in 9 files | `git grep -l bg-clip-text -- apps/web/app apps/web/components ':!*.test.*' ':!*.css'`; `git grep -n heading-gradient -- apps/web` | S2 (`heading-gradient` and the feature-accent tokens and utilities retired with the token remap; `bg-clip-text` by codemod; headings become solid ink in Source Serif 4) |
| Shine-sweep span in every Button | `apps/web/components/ui/button.tsx` (the `<span>` at line 63 today) | S2 |
| `.shadow-glow-sm/md/lg`, `--color-glow-*`, coloured hover shadows | `apps/web/app/globals.css` | S2 |
| `.glass`, `.glass-light`, `.glass-heavy` on content (kept only for the scrolled nav and overlays, as one `@utility overlay`; a control that floats over a drawing surface, such as the three controls over the `UnifiedGraphRenderer` canvas, takes an opaque `bg-background` with a `border-border` hairline instead, as the Plot2D annotation toolbar does, so its text never sits on graph lines; pinned by `apps/web/components/algorithms/UnifiedGraphRenderer.controls.test.ts`) | `apps/web/app/globals.css` and their call sites; `backdrop-blur` glass written as utilities goes too: outside the overlay allow-list (the overlay primitives `components/ui/dialog.tsx` and `components/layout/command-palette.tsx`, the two AlertDialog scrims `fixed inset-0 z-50`, the sticky page bars `sticky top-0` of `/plot` and `/templates`, and the floating popovers and menus with a `bg-popover` fill in `graphs-full/page.tsx`, `export-menu.tsx` and `PlotExportToolbar.tsx`) a class string loses every `backdrop-blur*` token and a translucent paper fill on it becomes opaque (`bg-card/NN` -> `bg-card`, `bg-background/NN` -> `bg-background`, a gradient whose stops are all `background/NN` or `card/NN` -> `bg-card`; `bg-muted/NN` and other tints stay). 244 tokens in 66 files on d80c34a; 234 go (`scripts/codemods/remove-content-blur.mjs`, 62 files, plus a hand-edit table), 10 stay in 9 files. Pinned by `no-gradients.test.ts` "blur glass only on the overlay allow-list (ruling 20)" | S2 |
| `.noise`, `.border-gradient`, `.animate-gradient`, `.animate-shimmer`, `.animate-pulse-glow`, `.animate-float`, `.animate-mesh`, `.animate-spin-slow` and their keyframes; inline `animation: 'float ...'` styles | `apps/web/app/globals.css`; `apps/web/app/[locale]/matrix/page.tsx` and other pages found by `git grep -n "float \|animate-"` | S2 |
| The forum aurora (`@property` block and keyframes) | `apps/web/app/globals.css` (the `@property` block at lines 267-335 and the blobs and keyframes at 579-670 on 2026-11-17), `ForumBackground` | S2 |
| Every other fixed decorative backdrop (a `fixed inset-0` layer behind the content holding gradients, orbs, noise, dot grids or SVG texture; widened from the home mesh and noise, the `/matrix` and `/complex` orbs and `ForumBackground`, because a half-migrated look is worse than either state): 27 layers in 22 files on 2026-11-17 besides the home page's two, in `app/[locale]/{complex/page,game-theory/page,gpu-lab/page,graphs-full/page,learn/learn-content,matrix/page,ml-algorithms/page,not-found,pde/3d/pde-3d-client,plot/page,practice/page,problems/problems-page-client,profile/page,settings/page,share/[code]/shared-calculation-view,solver/solver-content,stats/page,symbolic/symbolic-page-client,templates/page,units/units-client,worksheet/page}.tsx` and `components/forum/forum-background.tsx` | `git grep -nE "fixed inset-0" -- apps/web/app apps/web/components ':!*.test.*'` (dialog scrims carry a positive z-index and stay) | S2 (pinned by `no-gradients.test.ts` "no fixed decorative backdrop") |
| Inert `animate-in`, `fade-in-0`, `zoom-in-95`, `slide-in-from-*`, `scrollbar-thin`, `vt-main-content` class strings (8 lines in 6 files on 2026-11-17); and the native entry the fix wave gave the four overlay primitives instead (`transition-[opacity,scale]`, `duration-150`, `ease-out`, `starting:opacity-0`, `starting:scale-95`, `motion-reduce:transition-none`) | `command-palette.tsx`, `[locale]/layout.tsx`, `settings/page.tsx`, `worksheets-page-client.tsx`, `game-theory/page.tsx`, `calculator/history.tsx`; native entry in `components/ui/{dialog,dropdown-menu,select,tooltip}.tsx` | S2 (both replaced by `@utility pop`) |
| Dead files | `apps/web/tailwind.config.ts`, `apps/web/components/ui/code-block.tsx`: already absent from the working tree on 2026-11-16; S2 only confirms that neither exists and nothing imports them | S2 |
| Hex series colours in plot presets | `apps/web/app/[locale]/plot/page.tsx:71-436` | S3 (presets store `series: n`) |
| Nav Tools and Algorithms dropdowns; palette's hard-coded English "Pages" | `components/layout/navigation.tsx`, `components/layout/command-palette.tsx` | S6 |
| Unearned claims: `aggregateRating` JSON-LD (web-routes-a-06, fix wave); "Bulletproofs / zero knowledge" range-proof copy, gone from UI copy (S2 confirms it stays gone; "Bulletproofs" remains only as a cited paper title in `zero-knowledge/page.tsx`; the range-proof demo, the "Range Proof" tab of `components/algorithms/ZKPDemo.tsx`, is labelled "simulation, not zero-knowledge" by S2); "WCAG 2.2 AAA" still claimed in UI copy on 2026-11-17 (`units.badge.accessibility` and `units.feature.accessibleDesc` in all 8 locale files, `de` and `uk` untranslated) and in code comments (`solver-panel.tsx:1109`, `install-pwa.tsx:7`, `eigen-panel.tsx:15`, `unit-converter.tsx:37`, `app/[locale]/stats/page.tsx:27`; recount) | as named | S2 (rewrite the two AAA values in 8 locales; label the range-proof demo; correct the comments; JSON-LD per fix wave) |

### 5.9 Migration approach

1. **Remap, do not edit, the primitives.** S2 lands `tokens.css` with the shadcn roles remapped (5.2). Every `components/ui/*` primitive already uses semantic utilities (`bg-primary`, `border-input`, `outline-ring`, design-system-ux §1), so they restyle with no edit except the deletions above and the two exceptions below. Verified visually by the S2 screenshots of `/`, `/solver`, `/plot` and `/forum` in both themes, and of `/settings` signed in where a test database exists. Exception one, the Card: remapped alone it would keep its `rounded-xl`, `shadow-sm` and a 300 ms hover shadow, and become paper on paper with a 1.37:1 border, against "hairlines only", "elevation: overlays only" and motion rule 5.5.1. S2 edits `components/ui/card.tsx` so that Card is a hairline section: `border-t border-border bg-transparent text-card-foreground`, with no radius, no shadow, no transition and no hover; `CardHeader` becomes `flex flex-col gap-1 py-4` and `CardContent` `pb-4`. Every Card call site then becomes a ruled section with no page edit, which is how "no cards" reaches the matrix and worksheet pages in 2.0. Outside the overlay files, shadows go too: S2 removes `hover:shadow-*` and the sized shadows (`shadow`, `shadow-2xs`, `shadow-xs`, `shadow-(sm|md|lg|xl|2xl)`) from every file except `components/ui/{dialog,dropdown-menu,select,tooltip}.tsx` and `command-palette.tsx` (153 matching lines in 63 files under `apps/web/app` and `apps/web/components` outside those five on 2026-11-17, before the Card, Button and overlay edits; the tree moves, so recount). An element that is itself an overlay (a popover or a tooltip outside those files) gets the `shadow-overlay` utility from `--shadow-overlay` instead; the nav takes it only once scrolled, which is S6's nav work (6.6 Scope). Exception two: state indicators are edited in S2, because an ink-mix fill is never a state indicator on its own (accent against paper-raised is 1.25:1 light and 1.05:1 dark, against the 3:1 floor of WCAG 2.4.7 and 1.4.11, and axe does not measure it). Menu, select and palette items replace `outline-none` with `focus:outline-2 focus:-outline-offset-2 focus:outline-ring`; for the palette, `[&[data-active]]:outline-2 [&[data-active]]:-outline-offset-2 [&[data-active]]:outline-ring`. The accent fill stays as a secondary cue. `TabsList` drops `bg-muted` for `border-b border-border`; `TabsTrigger` uses `border-b-2 border-transparent data-[state=active]:border-foreground` and loses `shadow-sm`. Outlines survive forced-colors mode; box-shadows do not, and every border colour, transparent included, is forced to one system colour, so the selected edge of `TabsTrigger` and `ToggleGroupItem` and the Switch's edge and thumb take system colours under the `forced-colors:` variant (`Highlight` against `Canvas`, `ButtonText`; amended by ruling 81). A unit test asserts that each highlighted or active primitive renders the outline or border class.
2. **Global deletions** in S2 (5.8).
3. **Page-by-page removal of bespoke colour.** Pages paint with 2,514 raw colours in 102 files on 2026-11-17 (1,943 palette utilities, 313 hex and 258 `rgb()`/`rgba()` literals; design-system-ux §1 counted 1,998 and 650). These are not codemodded. A ratchet file `apps/web/test/design/raw-colour-ratchet.json` records the count per file at S2 (at S3 close, ruling 76's wider pattern, it holds 108 files and 2,759 raw colours); the colour-evidence test (P11) fails if any file's count rises, and each later PR that touches a page lowers that page's count to zero. 2.0.0 ships with the ratchet, not with zero.
4. **No look switch.** Rejected: a `data-look` A/B flag (trust.md risk table). Two looks double every screenshot and invite drift; the remap is reversible by reverting one file.

## 6. Slices for 2.0.0

Each slice ships alone, in this order, behind no flag, and leaves the product better if work stops after it. Every slice begins by re-reading the files it touches (0.3) and ends with the math-engine and web Vitest suites, the typecheck, and its own e2e specs green. Run web scripts with `pnpm exec` or a pruned PATH (host fact `user-path-length`).

### 6.1 S1: verify core and root receipts in the Solver

**Scope.** The `verify/` core (types, `combineVerdict`, probes, the three kernels, formatting), `verifyRoots`, the `./verify` export, a functional seal and receipt in the Solver panel's equation mode, `witness.*` messages for the S1 ids in 8 locales. Verification runs on the main thread in this slice.

**Files.**
- Add: `packages/math-engine/src/verify/{index,types,verdict,probe,format,interp,rational,poly,roots}.ts`; tests `verdict.test.ts`, `probe.test.ts`, `interp.test.ts`, `rational.test.ts`, `poly.test.ts`, `roots.test.ts`, `roots.property.test.ts`, `roots.corpus.test.ts`, `roots.timing.test.ts`, `determinism.test.ts`, `budget.test.ts`, `params.test.ts`, `import-fence.test.ts`, `format.test.ts`, `types.test.ts`; `fixtures/audit-2026-11-16.ts`, `fixtures/receipts.ts`, `fixtures/must-refute.test.ts`.
- Change: `packages/math-engine/package.json` (the `./verify` export only).
- Add: `apps/web/components/witness/glyphs.tsx`, `verdict-seal.tsx`, `receipt.tsx`, `verdict-seal.test.tsx`, `verdict-seal-contrast.test.ts`, `receipt.test.tsx`; `apps/web/lib/witness/messages.ts`, `messages.test.ts`, `apps/web/lib/witness/use-witness-translator.ts`, `use-witness-translator.test.tsx` (next-intl's messages are typed from `en.json` by `apps/web/global.d.ts`, so runtime receipt keys go through this adapter); `apps/web/test/i18n/witness-keys.test.ts`, `apps/web/test/i18n/glyph-coverage.test.ts`.
- Change: `apps/web/components/calculator/solver-panel.tsx` (equation branch, `RenderedSolution.receipt`, answer slot and claim label per 4.3), `apps/web/components/calculator/solver-panel.test.tsx`, `apps/web/messages/{en,ru,es,uk,de,fr,ja,zh}.json` (`witness` namespace).

**Contracts introduced.** Sections 3.1 (S1 rows), 3.2, 3.4 (S1 ids), 3.5, 3.6.1, 3.7, 3.8; components `glyphs`, `verdict-seal` and `receipt` per 4.2; the S1 part of 4.4; the glyph rule of 4.5.

**The fixture file.**

```ts
// verify/fixtures/audit-2026-11-16.ts
export interface MustRefute {
  readonly id: string;          // the audit finding id
  readonly operation: Operation;
  readonly args: Readonly<Record<string, string | number>>;
  readonly claim: unknown;      // the wrong output the audit reproduced, in the verifier's claim shape
  readonly decidingCheck: CheckId;
}
export const MUST_REFUTE: readonly MustRefute[];
// S1 rows: me-core-01 (cubic → allReals), me-core-01 (sin(pi*x) → allReals), me-core-02 (ln(x) → [NaN]),
// workers-08 (tan(x) = 0 → ±pi/2). S3 and S4 append rows for me-symbolic-02, -04, -05, -06, me-core-13,
// web-components-calculator-01 (sin 30 in DEG shown as -0.988), web-components-calculator-02 (log(100) shown as base-10 2 while computing ln).
```

The fixtures hold the wrong outputs as data, so they stay meaningful after the fix wave repairs the producers.

**Tests that prove it.**
- Unit: the expected-results table of 3.6.1, row for row, in `roots.test.ts`, including `certifiedRoots` (decimal and multiplicity) for the proved and multiplicity rows; every `fail` in these receipts comes from an exact, interval or structural route (3.7); `MUST_REFUTE` rows for `solve` each yield `refuted` with the named deciding check failing and a witness that re-evaluates (P1); the `combineVerdict` table (3.5); kernel tests (3.8); `probe.test.ts` covers `isClean`, `approxEqual` (`approxEqual(Math.sin(1e-10), 0, 1e-9, 1e-10)` is false) and the point layout; every S1 row of the fixture table of 2.1.
- Property (fast-check, `roots.property.test.ts`): (a) for integer roots r1, r2, r3 in [−8, 8], the expanded `(x−r1)(x−r2)(x−r3) = 0` with the exact distinct roots claimed `complete` is `proved`, 500 runs; (b) dropping one distinct root is always `refuted` by `roots.sturmCount`; (c) for rationals p/q with q ≤ 12, claims of `p/q` for `q·x − p = 0` are `proved`; (d) perturbing one claimed root r to r + 1e-3·max(1, abs(r)) (an absolute floor, so a root at 0 moves) is always `refuted`; (e) for integers r1 ≠ r2 in [−8, 8], `solve()` on the expanded `(x−r1)^2(x−r2) = 0`, verified with solve's own `SolveResult` as the claim (its `kind` and `complete` as solve states them), is never `refuted` (the test may call the producer; the fence excludes `*.test.ts`); (f) for integers r ≠ s in [−6, 6], `solve()` on the expanded `(x−r)^3(x−s) = 0`, verified with solve's own `SolveResult` as the claim (today a quartic comes back as a multi-start set with `complete: false`, so `roots.sturmCount` does not run), is never refuted by `roots.exactIsolation` or `roots.substitute`. An output that lacks a real value within 1e-4·max(1, abs(t)) of t = r or t = s is a wrong answer but is not refuted (an incomplete set claims no missing root, so `roots.sturmCount` does not run); the test counts it and lists it as a producer bug. A thrown producer error gives no claim and is counted and listed the same way; the PR files every listed producer bug, as in the corpus guard.
- Corpus guard (`roots.corpus.test.ts`): the equation `2*x^2 - 3*x - 5 = 0`, copied from `packages/math-engine/test/competitive-accuracy.test.ts` (that file exports nothing and has one equation, `:28`), and every template with `graded.kind === 'solutions'` over seeds `1..200` (via `createDefaultTemplateEngine().generate(id, seed)`; the exported `templateEngine` is constructed empty, `template-engine.ts`, search `export const templateEngine` (:624 on 2026-11-17)) verified against its answer key as a `complete` claim is never `refuted`. The `solutions` answer keys come from `solve()` (`template-engine.ts`, `computeGraded`), so this guard checks the producer's output, not an independent key. A refutation here is either a verifier bug or a real producer bug and blocks the slice until triaged.
- Determinism (`now: () => 0`), budget (an injected stepping clock), params and import-fence tests as in section 2.
- Timing (`roots.timing.test.ts`): 50 runs of `verifyRoots` on the cubic; median below 5 ms locally, below 20 ms when `process.env.CI` is set (CI machines vary). It stays an assertion under `vitest run`: in Vitest 5.1.0 `bench` is an experimental test-context fixture, and the repository's benchmarks run under `vitest bench`, outside the test gate (0.4).
- Web: `verdict-seal.test.tsx` renders the four verdicts plus pending and asserts an SVG glyph from `glyphs.tsx` and the word, and no glyph character in the text; `glyph-coverage.test.ts` (4.5) passes for all 8 locales; `receipt.test.tsx` asserts a refuted receipt is open by default and shows the witness values; `solver-panel.test.tsx` mocks `solveWithSteps` to return `{ kind: 'allReals' }` (the pre-fix output, me-core-01) for the cubic and asserts the answer slot reads "No verified answer" and the seal reads "Refuted", then the correct roots and asserts "Proved" and "All real solutions"; `witness-keys.test.ts` passes for all 8 locales.
- E2E: extend `apps/web/e2e/solver.spec.ts`: enter `x^3 - 3x^2 + 2x = 0`, expect a seal whose accessible name contains "Proved" and the label "All real solutions". This e2e assumes me-core-01 has landed (it is in the fix wave, which precedes S1); if it has not, the e2e expects "Refuted" and "No verified answer" instead, and the PR description says which.

**Acceptance checklist (S1).**
1. `import { verifyRoots } from '@nextcalc/math-engine/verify'` resolves from `apps/web` (typecheck green).
2. Every row of the 3.6.1 expected-results table passes with the exact verdict, deciding check and witness kind stated there; in particular the solver's outputs of the 2026-11-16 build for `x^3 - 4x^2 + 5x - 2 = 0`, `x^3 - 3x + 2 = 0` and the triple root of (x + 5)³(x + 6), held as fixture data, are proved with `certifiedRoots` decimals 1.000000, 1.000000 and −5.00, and today's `solve()` results for the same equations, claimed as solve states them, are proved and never refuted (on 2026-11-18 the exact double root 1 shows 1.0000000, and the quartic's −4.999929508921385, claimed as an incomplete set, shows −5.00); every S1 row of the fixture table of 2.1 holds.
3. Every S1 `MUST_REFUTE` row yields `refuted`; each witness re-evaluates to the stated failure (P1).
4. The corpus guard reports zero refutations, or each one is triaged in the PR as a verifier bug (fixed) or a producer or answer-key bug (filed with its template id).
5. `import-fence.test.ts` fails when a forbidden import is added to any `verify/` file (demonstrated once in the PR by a temporary commit, then reverted).
6. Two calls with the same arguments return deep-equal receipts (determinism), including `seed`.
7. A `budgetMs: 0` call returns `unverified` with every check skipped `budget`, never `proved`.
8. In the Solver panel, a refuted receipt never shows the engine's answer in the answer slot; it appears only struck through inside the open receipt (P7).
9. The claim label reads "Solutions found" for `sin(x) = 0` and "All real solutions" for a polynomial whose `solve()` result is a complete set, such as `x^3 - 3x^2 + 2x = 0` (P15; the label follows solve's own `complete`).
10. `witness-keys.test.ts` and `glyph-coverage.test.ts` pass for all 8 locales; every seal and receipt-line glyph is an inline SVG from `glyphs.tsx`.
11. `verifyRoots` median under 5 ms on the cubic locally (timing test).

**Audit ids.** Refutes the outputs of me-core-01, me-core-02, workers-08 (as fixtures, 3.6.1). Builds on the fix wave's me-core-35 (domain mismatch pattern), me-core-36 to me-core-38 (parser and evaluator behaviour), tests-ci-structure-01 (test layout). Does not re-specify any of them.

**Out of S1.** The Line; the worker; derivative, integral, limit and factorization receipts; the drawn seal and witness chips; the visual tokens (the S1 seal uses the existing `text-green-*`, `text-blue-*`, `text-muted-foreground` and `text-red-*` utilities, replaced in S2); `/trust`. Carried out of S1 by orchestrator ruling 47, each with its owner: the polynomial `roots.signScan` pass line that reads like a sampled scan (S4 receipt UI, with a `lineCertified` key); "receipt" rendered as a payment receipt in ru, uk, fr and ja (an owner question: native review of the product term); step-badge contrast on solved states and the `/de/solver` H1 overflow at 360 px (S2 Tasks 14 and 3; S2 runs the solved-state axe case (`e2e/visual/foundation.spec.ts`, `axe /solver solved`)); a split of `roots.ts` along the spec's steps (when S3 or S4 adds a second user of the shared context); ledger minor M5, disjointness products over 4096 bits for x^n − 1 (S4). Ruling 46 carries controller ruling 78's way back, an exact-value proof of F(r) = 0 for even-multiplicity roots of non-polynomial F, to the S4 plan as an open item.

### 6.2 S2: visual foundation

**Scope.** `tokens.css` with the shadcn remap, the graph-paper class and the print rules, the four font families, global deletions (5.8, S2 rows), the `bg-clip-text` codemod, the Card as a hairline section and the shadow removal (5.9 step 1), control boundaries on the worksheet editors and every form control that drew `border-border` (18 sites in 15 files), one page column (`@utility page-gutter`, design-system-ux-15), per-page density (5.4), the inert-animation replacement with `@utility pop`, the contrast test with its CVD pass, the raw-colour ratchet, the seal restyled to verdict tokens.

**Files.**
- Add: `apps/web/styles/tokens.css`; `apps/web/styles/fonts.ts` and `fonts.test.ts`; `apps/web/app/globals-css.test.ts`; `apps/web/test/design/contrast.test.ts` with its helpers `colour-math.ts` and `tailwind-build.ts`; `apps/web/test/design/colour-evidence.test.ts` (P11); `apps/web/test/design/raw-colour.ts`, `raw-colour-ratchet.json` and `raw-colour-ratchet.test.ts` (the ratchet); `apps/web/test/design/motion.test.ts` (P13); `apps/web/test/design/no-gradients.test.ts`; `apps/web/test/design/control-boundary.test.ts`; `apps/web/test/design/{scan.ts,inert-classes.test.ts,claims-and-dead-files.test.ts,home-decoration.test.ts,font-families.test.ts}`; `apps/web/components/ui/{card,button,state-indicators}.test.tsx`; `apps/web/components/algorithms/UnifiedGraphRenderer.controls.test.ts`; `apps/web/types/react-css-properties.d.ts`; `apps/web/e2e/visual/foundation.spec.ts` with its baselines; `apps/web/e2e/density.spec.ts`; font licence files under `apps/web/public/fonts/LICENSES/` if STIX is loaded locally.
- Change: `apps/web/app/globals.css` (import tokens; delete the utilities and keyframes of 5.8; delete every custom property that `tokens.css` defines, both from the existing `@theme` block and from the `[data-theme='dark']` block: all shadcn roles, `--color-calculator-*`, `--color-glow-*`, `--radius-*`, and the fix wave's `--color-heading-*` and `--color-accent-*` with `@utility heading-gradient` and the accent utilities' call sites; handle `--color-topic-*` as 5.2 says; keep `@custom-variant dark`), `apps/web/app/layout.tsx` (every font variable class, including the CJK faces, on `<html>`, 5.3; the faces are defined in `apps/web/styles/fonts.ts`), `apps/web/components/ui/button.tsx` (shine span, hover shadows, `suppressHydrationWarning`), the dialog, dropdown-menu, select, tooltip and command-palette class strings, the state indicators of 5.9 (`dropdown-menu.tsx`, `select.tsx`, `command-palette.tsx`, `tabs.tsx`), `apps/web/components/ui/card.tsx` (hairline section, 5.9 step 1), the files that carry non-overlay shadows (5.9 step 1), `apps/web/components/worksheet/cell.tsx` (its math and markdown editors use `border-input` and drop `border-border/NN` and `bg-muted/NN`, so their boundary meets 3:1), the root elements of `apps/web/app/[locale]/{matrix,stats,worksheet}/page.tsx` (`--density: compact`, 5.4), the 29 `bg-clip-text` files (2026-11-17), `apps/web/app/[locale]/page.tsx` (hero decoration only; the bento stays until S6), `components/witness/verdict-seal.tsx` and the line glyphs of `components/witness/receipt.tsx` (tokens: pass `text-proved`, fail `text-refuted`, skipped `text-ink-muted`; neither file enters the raw-colour ratchet).
- Delete: `apps/web/components/forum/forum-background.tsx` (5.8 names `ForumBackground`; it renders only the aurora, the noise and a dot grid), and the run-once codemods once reviewed. `apps/web/tailwind.config.ts` and `apps/web/components/ui/code-block.tsx` are already absent.

**The two probes that open S2** (0.4): (a) does `@theme` in an imported `tokens.css` emit utilities under Tailwind 4.3.5 (`bg-paper` present in the built CSS); (b) does Tailwind 4.3.5 keep `light-dark()` intact in `@theme` values through its build (the installed `dist/lib.js` recognises `light-dark`; the probe confirms the output). The probe results go in the PR description.

**Codemod rules (`bg-clip-text`).** In each file, a class string containing `bg-clip-text` and `text-transparent` loses `bg-gradient-to-*`, `bg-linear-*`, `from-*`, `via-*`, `to-*`, `bg-clip-text`, `text-transparent` and `animate-gradient`; it gains `text-foreground`; an `h1` or `h2` also gains `font-serif`. The codemod is a script in the PR (`apps/web/scripts/codemods/remove-gradient-text.mjs`, sharing `class-tokens.mjs` with the other two), run once, its output reviewed, and the script deleted in the same PR. This is a mechanical step suited to a `haiku-worker` with the 29-file list (2026-11-17; recount).

**Codemod rules (shadows).** Outside the five overlay files of 5.9 step 1, a class string loses every `hover:shadow-*` and the sized shadows (`shadow`, `shadow-2xs`, `shadow-xs`, `shadow-(sm|md|lg|xl|2xl)`) token, and any `transition-*` and `duration-*` tokens that only served the shadow. The script (`apps/web/scripts/codemods/remove-shadows.mjs`) follows the same run-review-delete rule. Its output is reviewed by a person for elements that are overlays (popovers, tooltips), which get `shadow-overlay` by hand; the scrolled nav takes it in S6 (6.6 Scope). Arbitrary `shadow-[…]` tokens (glows such as `shadow-[0_0_12px_…]` and elevations; 138 tokens in 29 files on 2026-11-17, any variant) go by the same codemod. Inline `boxShadow` styles and the `box-shadow` declaration in `app/global-error.tsx`'s inline style go too, by hand in the same task (60 lines in 23 files on 2026-11-17), and `no-gradients.test.ts` fails on any arbitrary `shadow-[…]`, `boxShadow` or non-CSS `box-shadow` outside the five overlay files; drawing-surface shadows (canvas 2D `shadowBlur`, WebGL) are not CSS shadows and are out of scope.

**Codemod rules (dark-only text).** Bare `text-<hue>-50` to `-400` palette text is light text that only dark paper carries, a light-theme contrast defect. Outside five canvas-island files whose text sits on fills dark in both themes (`components/chaos/{bifurcation-diagram,logistic-map,lorenz-3d}-renderer.tsx`, `components/fourier/{frequency-spectrum,time-domain}-renderer.tsx`), a class string maps `text-red-*` to `text-destructive`, other hues at 50-300 to `text-foreground` and at 400 to `text-muted-foreground`, dropping any opacity modifier; a conditional literal is edited by hand; the same shades as a `hover:`, `group-hover:` or `data-[state=active]:` state of a bare class are edited by hand to ink, an underline or a muted fill (19 in 9 files after the codemod). A dark fill in a rewritten class string becomes `bg-popover` on a positioned overlay and `bg-muted` in flow. The script (`apps/web/scripts/codemods/ink-text.mjs`) follows the same run-review-delete rule (162 occurrences in 35 files on 2026-11-17; 137 in 30 files converted, 25 in the 5 islands stay on the ratchet until the page sweep (ruling 89)), and `colour-evidence.test.ts` fails on dark-only text outside the islands, bare or under any variant chain that lacks `dark:` (`DARK_ONLY_TEXT` in `apps/web/test/design/raw-colour.ts` captures the chain; the hover, group-hover and active-tab states above are three such chains).

**Tests that prove it.**
- Unit: `contrast.test.ts` (5.2), every row in both schemes, plus the CVD pass over the series; `no-gradients.test.ts` greps `apps/web/app` and `apps/web/components` for `bg-clip-text`, `bg-gradient-to-`, `bg-linear-to-` combined with `text-transparent`, `shadow-glow`, `animate-gradient`, `animate-float`, `animate-mesh` and fails on any hit, and fails on `hover:shadow-` and on the sized shadows (`shadow`, `shadow-2xs`, `shadow-xs`, `shadow-(sm|md|lg|xl|2xl)`) outside `components/ui/{dialog,dropdown-menu,select,tooltip}.tsx` and `command-palette.tsx`; `control-boundary.test.ts` greps `app/` and `components/` (outside the canvas islands) for any `<Input`, `<Textarea`, `<textarea`, `<input`, `<select` or `<SelectTrigger` whose opening tag contains `border-border`, or a bare `border` without `border-input`/`border-field`, and fails on a hit (ruling 79); a `card.test.tsx` asserts that `Card` renders `border-t` with no `rounded-*`, `shadow-*`, `transition-*` or `hover:` class; `raw-colour-ratchet.test.ts` counts, per file under `app/`, `components/` and `lib/` (ruling 76), raw palette utilities (`(text|bg|border(-[trblxyse])?|from|via|to|ring|ring-offset|inset-ring|fill|stroke|outline|divide|accent|caret|decoration|placeholder|shadow|inset-shadow|drop-shadow|text-shadow)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe)-\d{2,3}`) and hex, `rgb(`/`rgba(`, `hsl(`/`hsla(`/`hwb(` and `oklch(` literals, and fails if any file exceeds its recorded count; `UPDATE_RAW_COLOUR_RATCHET=1` rewrites the file only when no count rose and no file is new, `=rebase` records the measured counts after a pattern change.
- Screenshot (Playwright `toHaveScreenshot`, chromium only for baselines, platform-suffixed): `/`, `/solver`, `/plot`, `/forum` in light and dark at 1280 × 800 and 390 × 844, signed out; `/settings` (a protected route) the same, signed in through the `chromium-auth` project where a test database exists. Baselines are reviewed by a person and committed in the PR.
- A11y: axe on the same five pages, light and dark, zero serious or critical.
- E2E: the existing suite stays green (no behaviour change). `density.spec.ts`: `/matrix` renders compact row heights (28 px), and navigating client-side from `/matrix` to `/solver` yields comfortable row heights (36 px) on `/solver`.

**Acceptance checklist (S2).**
1. Both probes recorded; tokens live in the location the probe decided.
2. Contrast test green in both schemes; the primary button measures 16.59:1 (light) and 15.57:1 (dark) in the test output in the arithmetic of 5.2 (16.54:1 and 15.54:1 in `apps/web/test/wcag-contrast.ts`, which also clears every floor).
3. `no-gradients.test.ts` green: zero gradient text, glow shadows or decorative loops in `app/` and `components/`.
4. Inter and JetBrains Mono no longer appear in the built CSS; Plex Sans serves Cyrillic and Greek (a `ru` page and a Greek `α` render in Plex Sans, checked in the screenshot of `/ru/solver`).
5. Neither `tailwind.config.ts` nor `code-block.tsx` exists, and nothing imports them.
6. Every `components/ui/*` primitive renders in ink and paper with no edit other than the 5.8 deletions and the two exceptions of 5.9 step 1 (screenshots); `Card` is a hairline section with no radius, shadow, transition or hover, and none of the sized shadows (`shadow`, `shadow-2xs`, `shadow-xs`, `shadow-(sm|md|lg|xl|2xl)`) or `hover:shadow-` remains outside the five overlay files.
7. Dialogs, popovers, selects and tooltips animate in and out through `@utility pop`, and not at all under reduced motion (e2e with `reducedMotion: 'reduce'`).
8. The ratchet file exists with one entry per file that has raw colours, and the test is green.
9. Axe: zero serious or critical on the five pages, both schemes (`/settings` signed in, where a test database exists).
10. `git grep -nE -- '^\s*--color-(background|foreground|primary|ring|accent|muted|card|popover|border|input|destructive|calculator)[a-z-]*\s*:' apps/web/app/globals.css` prints nothing (it matches declarations only, not `var(--color-border)` uses), and the contrast test's built-CSS pass is green.
11. Menu, select and palette items show an ink outline when highlighted, and the active tab an ink underline (5.9); the unit test for each primitive is green.
12. `/ja` and `/zh` render Han glyphs in the loaded CJK face (`document.fonts.check` in the S2 screenshots).
13. `colour-evidence.test.ts` (including `--color-link` at chroma 0.02 or below) and `motion.test.ts` are green.
14. `control-boundary.test.ts` is green; the worksheet editors and the other form controls draw their boundary with `--color-field` (3.49:1 light, 3.47:1 dark on paper in the arithmetic of 5.2; 3.50:1 and 3.46:1 in `apps/web/test/wcag-contrast.ts`).
15. `density.spec.ts` is green: compact on `/matrix`, `/stats` and `/worksheet` only, never carried to the next page.
16. The contrast test's series rows and CVD pass are green: series 1-8 at least 3:1 on paper, measured minima 3.12:1 (light) and 6.75:1 (dark) to two decimals (3.1187 and 6.7488 in the arithmetic of 5.2; 3.2090 and 6.7387 in `apps/web/test/wcag-contrast.ts`), and series sharing a dash pattern at ΔE_OK × 100 ≥ 10 under every simulated deficiency.

**Audit ids.** Closes design-system-ux-03 (dark-only gradient headings, 1.37:1 to 2.63:1 in light), -04 (inert animation classes), -05 (non-monotonic radius scale), -16 (dead `tailwind.config.ts`) and -18 (dead `code-block.tsx`), both already removed, which S2 confirms, -31 (hero stack pills, Button shine, glass, noise, orbs); the typography finding of design-system-ux section 2 (Inter and JetBrains Mono load `latin` only). design-system-ux-02 (primary contrast 3.51:1) holds by construction whatever the fix wave changed. The `aggregateRating` JSON-LD (design-system-ux-24, web-routes-a-06) is the fix wave's; S2 removes only the copy claims. Builds on the fix wave's design-system-ux-06, -07, -17, -29 and -32; delivers design-system-ux-15 (`page-gutter`) and web-components-rest-46 (Button `suppressHydrationWarning`) from wave C's triage, and retires the fix wave's `heading-gradient` and feature-accent tokens. Where the fix wave already closed one of the ids above, S2 verifies it in the screenshots instead of redoing it.

**Out of S2.** Page-by-page raw colour removal beyond the ratchet, except dark-only palette text, which S2 converts to ink (codemod rules above; 5 canvas-island files stay until the page sweep (ruling 89)); the Line; the bento and nav (S6); the plot engine's theme reading (S3); MathML rendering (S3).

### 6.3 S3: the Line on home (Value, Graph, Roots, Derivative)

**Scope.** The `intent/` module (3.9) with the value, graph, roots and derivative views; `verifyEvaluation`, `verifyGraphSamples`, `verifyRelationSamples` and `verifyDerivative` (3.6.2); the worker protocol (4.1); `useLine` and the Line components (4.2, 4.3); `components/math/math.tsx` and the MathML parity test (5.3); the `line` namespace in 8 locales; the Line placed on home with its example run (4.3, 5.7, items 1 to 4); the STIX Two Math warm-up (5.3); the plot engine reading series and grid tokens and drawing series dash patterns (5.6).

**Order inside S3.** (a) Value and Graph end to end (engine, worker, UI, e2e). (b) Roots, reusing S1's `verifyRoots`. (c) Derivative. Each sub-step lands as its own commit with its tests green.

**Files.**
- Add: `packages/math-engine/src/intent/{index,normalize,classify,compile,views}.ts` and tests `normalize.test.ts`, `classify.test.ts` (the 3.9.2 table verbatim), `views.test.ts`, `classify.property.test.ts`; `packages/math-engine/src/verify/{evaluation,graph,calculus}.ts` and their tests (`calculus.ts` holds only `verifyDerivative` in S3).
- Change: `packages/math-engine/package.json` (the `./intent` export); `packages/math-engine/src/verify/types.ts` (the S3 ids of 3.4), `verify/index.ts` (S3 exports), `verify/fixtures/audit-2026-11-16.ts` (the web-components-calculator-01 and -02 rows).
- Change: `apps/web/lib/workers/compute.worker.ts`, `apps/web/lib/workers/compute-manager.ts` (4.1) and their tests.
- Add: `apps/web/lib/line/use-line.ts` and `use-line.test.tsx`; `apps/web/components/line/*` (4.2, S3 rows); `apps/web/components/math/math.tsx` and `math.test.tsx`; `apps/web/test/i18n/line-keys.test.ts`; `apps/web/e2e/line.spec.ts`; `apps/web/e2e/math-parity.spec.ts`; `apps/web/e2e/fixtures/line-inputs.json`.
- Change: `apps/web/app/[locale]/page.tsx` (Line above the fold, keypad disclosure below); `apps/web/messages/*.json` (`line`, plus new `witness` ids); `apps/web/app/[locale]/plot/page.tsx` (presets carry `series: n`, design-system-ux-28); the Plot2D colour source (`components/plots/Plot2D.tsx` or the plot-engine theme input it passes, whichever holds the hex today); `packages/plot-engine/src/types/index.ts` (`LineStyle.dash`, 5.6), each plot-engine renderer backend the Graph view and `/plot` can select (draw the dash: Canvas2D through `setLineDash`, the WebGL2 and WebGPU line paths by arc length; verify at implementation per backend) and the legend swatch.

**Contracts introduced.** 3.6.2, 3.9, 4.1, 4.2 (S3 rows), 4.3, 4.4 (`line`), 4.5, 5.3 (maths rendering), 5.7 items 1 to 4.

**Tests that prove it.**
- Unit, engine: the 30-row classification table (`classify.test.ts`: raw input, rewrites and intent); every `Rewrite` has the stated `reason` and `at`; `viewsFor` returns the 3.9.3 rank order; a view whose verifier returns unverified is reported as such by `run` (the worker decides to withhold, not the view); `views.test.ts` asserts that for `MUST_REFUTE` rows web-components-calculator-01 (`sin 30` in DEG claimed −0.988) and web-components-calculator-02 (`log(100)` claimed 2 under natural log) the value view's verifier returns refuted. Also in `views.test.ts`: `sqrt(10^16+1) - 10^8` is never checked; `sin(180)` in DEG, `cos(90)` in DEG and `sin(pi)` in RAD are proved and display 0; `tan(90)` in DEG, claimed 16331239353195370 and claimed Infinity, is refuted; `csc(pi)`, `cot(pi)` and `1/sin(pi)` in RAD, claimed the engine's value, are never checked; `sin(10^-10)` claimed 0 is refuted; the display rules of 3.9.3 (200 random ASTs through both printers, never refuted; the `astToLatex` precedence table); every row's Views column of the 3.9.2 table (S3 views only); the equation row 9 graphs and verifies F = `(2x+3) - (7)`; d/dx `sin(x)^2` claimed `2*sin(x)*cos(x)` is checked; every S3 row of the fixture table of 2.1; for random polynomials with coefficients in {k/10 : k = −20..20}, the derivative view is never refuted; `d/dx 0.1*x^3 + 0.2*x^3` through `differentiate` then `simplify` is checked; `d/dx 10^-10*x^2` claimed 0 is refuted (exactly, by `derivative.polynomialIdentity`); `d/dx ln(x)` = `1/x` is checked; d/dx `sin(x)` claimed `-cos(x)` is unverified, never refuted (`derivative.dualNumber` cannot fail, 3.7); `graph.samples` with a claimed closure off by 1e-7 relative is skipped `inconclusive`, never failed (above the tolerance, below the 1e3 margin). In `graph.test.ts`: a relation whose engine field has a flipped sign is refuted by `graph.relationSigns`.
- Property (fast-check, engine): (a) `classifyInput` never throws for any string up to 600 characters; (b) for any generated AST of depth ≤ 4, `classifyInput(astToString(ast)).intent.kind` is `number` or `function` (round trip through the printer); (c) `normalizeLineInput` is idempotent: normalizing its own output yields no rewrites; (d) for random polynomials with integer coefficients, the derivative view's verdict is `proved`.
- Unit, web: `use-line.test.tsx` with a fake manager: stale `runId` events are dropped; a new `setInput` within 80 ms of the last cancels nothing (debounce) but a run after 80 ms cancels the previous; IME composition suppresses runs; withheld events never place a value in `views`; on mount the hook starts the example run with `example: true` and no announcement, and the first `setInput` cancels it and sets `example: false`. `math.test.tsx`: `\frac{1}{2}` renders a `<math>` with no `role="math"`; `\frac{1}{` renders a `<code>` containing the TeX and no `.katex-error` element; `\cancel{x}` and a `cases` block render through `htmlAndMathml` (per-expression routing, 5.3).
- Worker (Vitest with a `MessageChannel` harness or the worker module imported directly): `line.cancel` between views stops the run with no `line.done`; a view exceeding its soft deadline is withheld with `reason: 'budget'`; the hard timeout respawns the worker without counting toward `MAX_RESTARTS`. `compute-manager.test.ts`: `line.*` events reach the `onEvent` of their `runId` and `verify.result` resolves the request with its `id`; `line.done` resets `restarts`. Fallback mode (`use-line.test.tsx` and `compute-manager.test.ts`): with no worker, an input yields `line.classified`, at least one `line.view` and `line.done`.
- A11y: axe on `/` and `/solver`, light and dark; the status region announces once per settled run (Playwright reads the region's text after typing 6 characters quickly and asserts one announcement).
- E2E (`line.spec.ts`, chromium, firefox, webkit): on load, before any keystroke, expect the "Example" label, a Graph view canvas and a Roots view with a Proved seal, and an empty input whose placeholder is `x^3 - 3x^2 + 2x`; type one character and expect the "Example" label gone. Type `x^3 - 3x^2 + 2x`, expect the Graph view canvas, a Roots view listing 0, 1, 2 with a Proved seal, and a Derivative view with a seal named "Proved" (the printed form is the producer's and is not pinned: on 2026-11-16 `simplify` does not fold 3·(2·x)); type `sin 30` and expect the Read-as line with a `function-space` rewrite and a value of 0.5 in DEG (or the RAD chip and −0.988… marked Checked before web-lib-config-02); in DEG, type `sin(x) = 1/2` and expect a RAD chip and roots near 0.5236; type `1,5` and expect the decimal-comma hint and no views; press `/` from the page body and expect focus in the Line; type `2+` then Escape and expect an empty Line.
- Performance (e2e, chromium): over the 20 inputs of `apps/web/e2e/fixtures/line-inputs.json`, the gate is the p75 of `line:first-view` minus the last `line:input` mark before the run (keystroke to first view, debounce included): at most 150 ms (P8), on the CI runner. Three further numbers are benchmarks, reported in the PR and never a merge gate: the p75 of `line:first-view` minus `line:run` (dispatch to first view; the target is 70 ms), and both p75 values again with a cold font cache (STIX Two Math not yet loaded, 5.3). The example run sets no `line:input` mark and is excluded.
- Screenshot: the home screen in light and dark at 1280 × 800 and 390 × 844, before the first keystroke (the example run, showing the graph and the drawn Proved seal) and with a typed input (`2x+3=7`).
- MathML parity: 5.3.

**Acceptance checklist (S3).**
1. Typing in the Line produces views with no request to any server (Playwright route interception asserts zero network requests to API routes during the run).
2. No Unverified or Refuted view is ever displayed; withheld views appear only in the withheld note, by name.
3. Keystrokes never queue work: `use-line.test.tsx` with fake timers: 10 `setInput` calls 20 ms apart give exactly one `runLine` call (debouncing lives in the hook).
4. p75 keystroke to first view at most 150 ms (the gate); the PR also reports p75 dispatch to first view against its 70 ms target and both values with a cold font cache, as benchmarks.
5. Every classification-table row passes; the tables in `classify.test.ts` (intent columns) and `views.test.ts` (Views rendered) equal the table in this spec.
6. `x(x-1)(x-2)` is read as a product, with the rewrite shown and announced.
7. The Graph view's markers are exactly the roots view's verified roots inside [−10, 10], and they appear only after the roots view lands.
8. MathML renders in all engines that passed parity; KaTeX HTML only where a parity row failed in that engine, or where the expression produces `<menclose>` or `<mtable>` and its own row has not passed; the failing rows are listed in the PR.
9. Plot presets contain no hex colour literals; the series follow the theme on toggle without reload; each series draws its dash pattern, and the legend swatch matches it.
10. `line-keys.test.ts` green for 8 locales.
11. Axe: zero serious or critical on `/` and `/solver`, light and dark.
12. The home screen is never blank: before the first keystroke it shows the example run's graph and drawn Proved seal under the "Example" label, computed through `line.run`, and the first input replaces it.

**Audit ids.** Refutes the outputs of web-components-calculator-01 and -02 as fixtures. Closes design-system-ux-20 (wrapper `role="math"` and TeX `aria-label`, for the new `Math` component), design-system-ux-28 (series hex). Builds on web-lib-config-02 (angle unit), web-lib-config-11 and -33 (manager fallback and respawn), workers-02, design-system-ux-01 and web-components-rest-12 (no `innerHTML`), web-components-calculator-13 (engine `astToLatex`).

**Out of S3.** The exact and check views; receipts with witness chips and sparklines (S3 uses the S1 receipt list); verification of the Solver panel through the worker; sliders for parameters; implicit-curve verification beyond the 64-point sign check of `graph.relationSigns`; graph windows other than [−10, 10]; the ledger strip and index on home.

### 6.4 S4: calculus receipts and the receipt UI

**Scope.** The S4 verifiers of 3.6.3 (`verifyAntiderivative`, `verifyDefiniteIntegral`, `verifyLimit`, `verifyFactorization`, `verifyIdentity`, `decideIdentity`) with `quadrature.ts`; the claim adapters below; the Line's Exact and Check views (3.9.3, S4 rows); the full receipt UI (drawn seal, receipt lines, witness chips, evidence sparkline, "Copy as"); receipts in the Solver panel's derivative, integral and limit modes and in the Symbolic panel's Differentiate and Integrate tabs; panel verification moved from the main thread to the worker's `verify` request (4.1); the S4 `witness` ids in 8 locales.

**Order inside S4.** (a) Engine: `quadrature.ts`, then `calculus.ts` (antiderivative, definite, limit), then `identity.ts`, each with its must-refute rows. (b) The receipt UI components, against fixture receipts only. (c) The worker `verify` dispatch and `useReceipt`; the Solver panel's equation mode moves to it. (d) Solver panel derivative, integral and limit modes; Symbolic panel. (e) Exact and Check views on the Line. Each sub-step is its own commit with its tests green.

**Files.**
- Add: `packages/math-engine/src/verify/{quadrature,identity}.ts`; `packages/math-engine/src/verify/corpus/template-sources.ts` (below); tests `quadrature.test.ts`, `calculus.test.ts` (extends the S3 file), `identity.test.ts`, `calculus.property.test.ts`, `identity.property.test.ts`, `calculus.corpus.test.ts`.
- Change: `packages/math-engine/src/verify/calculus.ts` (the S4 functions and adapters), `verify/types.ts` (the S4 ids of 3.4), `verify/index.ts` (barrel), `verify/fixtures/audit-2026-11-16.ts` (S4 rows), `packages/math-engine/src/intent/views.ts` and `views.test.ts` (exact and check views; the Views column of rows 11, 23 and 24 now includes them).
- Add: `apps/web/components/witness/{receipt-line,witness-chip,evidence-sparkline,copy-as}.tsx` and a `*.test.tsx` beside each; `apps/web/lib/witness/use-receipt.ts` and `use-receipt.test.tsx`; `apps/web/components/line/views/{exact-view,check-view}.tsx`; `apps/web/e2e/receipts.spec.ts`.
- Change: `apps/web/components/witness/{verdict-seal,receipt}.tsx` and their tests (drawn seal, full receipt); `apps/web/lib/witness/messages.ts`; `apps/web/lib/workers/compute.worker.ts` (the `verify` dispatch table below); `apps/web/components/calculator/solver-panel.tsx` and `solver-panel.test.tsx`; `apps/web/components/calculator/symbolic-panel.tsx` and its test (add `symbolic-panel.test.tsx` if none exists when the slice starts); `apps/web/components/line/view-list.tsx`; `apps/web/messages/{en,ru,es,uk,de,fr,ja,zh}.json`; `apps/web/e2e/solver.spec.ts`, `symbolic.spec.ts`, `line.spec.ts`.

**Contracts introduced.** 3.3 (S4 rows), 3.4 (S4 ids), 3.6.3, 3.9.3 (exact and check rows), 4.2 (S4 rows), 4.5 (receipts in print), 5.5 rules 2, 3 and 6, 5.6 (receipt anatomy), and the four contracts below.

**Claim adapters** (`verify/calculus.ts`). Like `rootsClaimFromSolveResult`, these are the only functions that know a producer's output encoding; they import the producer's types with `import type` only (P2). Re-read `symbolic/limits.ts` and `symbolic/integrate.ts` when the slice starts: the fix wave edits both (me-symbolic-02, me-symbolic-05).

```ts
import type { LimitPoint, LimitResult } from '../symbolic/limits'; // type-only, allowed by P2

/** LimitPoint today: number | 'infinity' | '-infinity'. */
export function limitPointArg(point: LimitPoint): LimitPointArg;
//   'infinity' → '+inf'; '-infinity' → '-inf'; a number → itself

/** LimitValue today: number | 'infinity' | '-infinity' | 'undefined' | 'DNE'. */
export function limitClaimFromResult(result: Pick<LimitResult, 'value' | 'exists'>): LimitClaim;
//   finite number with exists: true → { kind: 'value', value }
//   'infinity'                      → { kind: '+inf' }   (whatever `exists` says)
//   '-infinity'                     → { kind: '-inf' }
//   'DNE', 'undefined', or a number with exists: false → { kind: 'dne' }

/** integrateDefinite returns a plain number today and throws on divergence (`symbolic/integrate.ts:1467-1500`). */
export function definiteClaimFromNumber(value: number): DefiniteClaim | null;
//   finite → { kind: 'value', value }; anything else → null.
//   A thrown divergence is a producer failure (unverified); a `diverges` claim reaches the verifier only by a direct call.
```

**Worker `verify` dispatch** (`compute.worker.ts`). `args` stays the flat record of 4.1; structured claims travel as one JSON string in `args.claim` and are parsed in the worker. An unknown operation, a missing argument or an unparsable `claim` posts `verify.error` with a fixed code string (`unsupported-operation`, `missing-argument`, `bad-claim`), never a receipt.

| `operation` | `args` | Calls |
|---|---|---|
| `solve` | `equation`, `variable`, `claim` (JSON `RootsClaim`) | `verifyRoots` |
| `evaluate` | `expression`, `claimed` (number) | `verifyEvaluation` |
| `differentiate` | `f`, `claimed`, `variable` | `verifyDerivative` |
| `integrate` | `f`, `claimed`, `variable` | `verifyAntiderivative` |
| `integrateDefinite` | `f`, `variable`, `a`, `b`, `claim` (JSON `DefiniteClaim`) | `verifyDefiniteIntegral` |
| `limit` | `f`, `variable`, `point` (a number, or the strings `+inf` and `-inf`), `direction`, `claim` (JSON `LimitClaim`) | `verifyLimit` |
| `factor` | `original`, `factored` | `verifyFactorization` |
| `identity` | `left`, `right`, `claim` (JSON `IdentityClaim`) | `verifyIdentity` |
| `graph` | none | `verify.error` `unsupported-operation` (a closure cannot cross the boundary; the Graph view verifies inside `line.run`) |

**`useReceipt`** (`lib/witness/use-receipt.ts`).

```ts
export type VerifyRequest = Omit<Extract<LineRequest, { type: 'verify' }>, 'type' | 'id'>;
export interface ReceiptState {
  readonly status: 'idle' | 'checking' | 'done' | 'error';
  readonly receipt: Receipt | null;
}
/** null request → idle. A new request supersedes the previous one; a late response to a superseded
 *  request is dropped. Keyed by JSON.stringify(request). Uses ComputeManager.verify (4.1). */
export function useReceipt(request: VerifyRequest | null): ReceiptState;
```

The panel renders its result as soon as the producer returns; the seal shows `pending` (150 ms of nothing, then the dotted ring and the word "Checking") until the receipt arrives. A `status: 'error'` renders the "Not checked" seal with `witness.skip.unsupported` and never blocks the answer. When the worker is unavailable, `ComputeManager.verify` uses the main-thread fallback the fix wave adds (web-lib-config-11); before that lands, S4 keeps S1's main-thread call for the equation mode and uses it for the new modes too.

**Panel wiring.** Re-read both panels first; line numbers move.

| Surface | Producer call today (2026-11-16) | Claim | Request |
|---|---|---|---|
| Solver panel, `mode === 'equation'` | `solveWithSteps` (S1) | `rootsClaimFromSolveResult` (S1) | `solve`, now through `useReceipt` |
| Solver panel, `mode === 'derivative'` | the derivative branch of the same `startTransition` | the derivative string as displayed | `differentiate` |
| Solver panel, `mode === 'integral'` | `integrate(validated, varName)` from `@nextcalc/math-engine/symbolic` (indefinite only; this mode has no bounds) | `astToString(antiderivative)`, without `+ C` | `integrate` |
| Solver panel, `mode === 'limit'` | `limitWithSteps(validated, varName, { point, direction })`; its `StepSolution.answer` does not carry the `LimitResult` | `limitClaimFromResult(limit(parse(validated), varName, { point, direction }))`: `limit` is deterministic and is what `limitWithSteps` calls; if the landed `StepSolution` exposes the `LimitResult`, use that instead and say so in the PR | `limit`, with `point: limitPointArg(point)` |
| Symbolic panel, Differentiate tab | `differentiate(ast, variable)` then the panel's simplification | the displayed string | `differentiate` |
| Symbolic panel, Integrate tab | `integrate(ast, variable)` | `astToString(integral)` | `integrate` |

Each panel renders the receipt's claim string (its LaTeX through `astToLatexExact(parse(claim))`), never the producer AST (3.9.3). Rendering by verdict follows 4.3 (proved or checked: answer and seal; unverified: answer and "Not checked"; refuted: "No verified answer", the receipt open, the engine output in `rejectedOutput`). The antiderivative is displayed with "+ C" outside the claim, and the receipt carries the assumption `constant.integration`. `mode === 'simplify'` gets no receipt in S4. The "Check my work" panel (`CheckWorkPanel`) stays as it is.

**Receipt UI** (anatomy in 5.6, motion in 5.5).

| Component | Contract |
|---|---|
| `verdict-seal.tsx` (drawn) | An inline SVG circle of radius 7 (sm) or 9 (md), stroke 1.5 px in the verdict token, `stroke-dasharray` equal to its circumference, `stroke-dashoffset` driven by `--draw` from 100 % to 0 % over `--dur-panel`; the verdict's glyph from `glyphs.tsx` is drawn inside the circle, and the word is text beside it (P12). `pending`: nothing for 150 ms, then a static dotted ring in `--color-ink-muted`. The stroke draws only when the verdict changes from `pending` to a verdict; a receipt that arrives already settled (a re-render, reduced motion) renders drawn. `data-verdict` carries the verdict for tests. |
| `receipt.tsx` (full) | A `<details>`; the `<summary>` restates verdict and claim (`verdictLabel`). Body order: Read as; one `ReceiptLine` per check in `receipt.checks` order; assumptions as one muted line; `rejectedOutput` struck through with the 1.5 px vermilion line of 5.5 rule 3; the seed in small Plex Mono (`witness.receipt.seed`). Open by default when refuted. A `beforeprint` listener opens every closed receipt and records which; `afterprint` closes those again (4.5). |
| `receipt-line.tsx` | One `<li>`: a glyph column (`Check` pass, `Cross` fail, `DottedRing` skipped, from `glyphs.tsx`; `aria-hidden`), then the sentence `witness.checks.<checkId>.line` (pass) or `.fail` (fail) with the check's `params`, or `witness.checks.<checkId>.title` plus `witness.skip.<reason>` (skipped, in `--color-ink-muted`). A fail renders its `WitnessChip`. A numeric check with `evidence` renders its `EvidenceSparkline`. |
| `witness-chip.tsx` | A `<button>` in Plex Mono on `--color-refuted-wash`, its text by witness kind: `point` "x = −1: −6 ≠ 0"; `bracket` "root in (2.9999995, 3.0000005)"; `value` "expected 7/2 = 3.5, got 3"; `bound` "f ≥ 0 on 4000 panels; claim −2". Its accessible name is the sentence `witness.witnessKind.<kind>` with the same values. Activating it toggles a popover (invoker command `commandfor` plus `command="toggle-popover"`, verify at implementation; fallback `popovertarget`) anchored to the chip (anchor positioning, verify at implementation; fallback the `@supports not (position-area: block-end)` bottom sheet of 0.4). The popover shows the re-evaluation as two lines (each side's value at the point) and a "Copy point" action. `onSelect` is called with `at` for `point` witnesses. |
| `evidence-sparkline.tsx` | A static `<svg viewBox="0 0 120 24">` with `role="img"` and `aria-label` = `label`. One polyline in `--color-ink` through the evidence pairs sorted by x; the y range is the 5th to 95th percentile of the y values, and points outside it are clamped to the edge. A 1 × 24 vermilion tick at each `witnessX`. No animation, no canvas. |
| `copy-as.tsx` | Renders nothing unless `verdict` is `proved` or `checked` (P7). A button opens a popover (same invoker and anchor contract as the chip) with four actions: value (plain), LaTeX, MathML (KaTeX `output: 'mathml'`), and text with verdict (`witness.copyAs.withVerdict`, e.g. "x = 0, 1, 2 (Proved by NextCalc)"). Writing uses `navigator.clipboard.writeText` (verify at implementation; on rejection the popover shows the text selected for manual copy). Each action announces `witness.copyAs.copied` politely. |

New `witness` keys in S4 beyond the id-driven ones: `copyAs.{trigger,plain,latex,mathml,withVerdict,copied}`, `chip.{reevaluate,copyPoint}`, `sparkline.label` (with `{samples}`, `{lo}`, `{hi}`). `witness-keys.test.ts` lists them explicitly.

**Evidence each numeric check emits** (at most 512 pairs of plain numbers, P9): `graph.samples` (S3) [x, f(x)]; `*.dualNumber` and `*.probe` [x, claim side minus reference side] for the first free variable; `definite.poleScan` [x, f(x)], down-sampled from 4001 points by keeping every eighth point plus each local extremum of abs(f); `limit.sequences` [±k, f(xₖ)] per side, with k as in 3.6.3. Witness ticks use the witness's `at` value for that variable, or the bracket's midpoint.

**Fixture rows appended** to `MUST_REFUTE` (the wrong outputs, held as data):

| id | operation | Wrong claim | Deciding check |
|---|---|---|---|
| me-symbolic-04 | integrate | ∫ 2*a*x dx = x^2 | `antiderivative.polynomialIdentity` (exact; `antiderivative.dualNumber` disagrees but never fails) |
| me-symbolic-05 | integrateDefinite | ∫ from −1 to 1 of 1/x^2 dx = −2 | `definite.signBound` (interval: every panel enclosure of 1/x² is ≥ 0; `definite.quadrature` also fails, R's lower bound being about 6.6e3) |
| me-symbolic-02 | limit | lim x→0 of 1/x = +∞, both sides | `limit.rational` (exact: the two-sided limit does not exist) |
| me-core-13 | factor | x^3 − x^2 + x − 1 = 1*(x − 1) | `factor.polynomialIdentity` |
| me-symbolic-06 | factor | 2*a + 4 (variable x) = 2*(x + 2) | `factor.polynomialIdentity` |

The table is typeset for reading; the fixture `args` hold ASCII engine syntax (`x^3 - x^2 + x - 1`, `2*a*x`).

**Tests that prove it.**
- Unit, engine (`calculus.test.ts`, `identity.test.ts`). Every `MUST_REFUTE` row above yields `refuted` with the named check failing and a witness that re-evaluates (P1). Further must-refute cases, not tied to an audit id, each with its route (3.7): ∫ from 0 to 1 of 1/x² dx = 1 (`definite.quadrature`, interval: R's lower bound is about 6.6e3); ∫ from 0 to 1 of 1/x dx = 5 (`definite.quadrature`, interval: R's lower bound is about 8.87); ∫ from 0 to 10^-4 of x dx = 0 (`definite.quadrature`, interval: R = 5e-9 ± 1.3e-12; the true value is 5e-9); ∫ from −1 to 1 of 1/(x^2 + 10^-20) dx diverges (`definite.divergence`, interval: R is finite); lim x→0+ of x + 10^-8 claimed 0, lim x→+∞ of 10^20/(x + 10^20) = 1 and lim x→0 of 1/(x + 10^-20) = DNE (`limit.rational`, exact). Never-wrong cases: ∫ x·eˣ·sin x dx = x·eˣ − eˣ is never checked (Unverified: `antiderivative.dualNumber` disagrees and cannot fail); lim x→0 of sin(x)/x² = +∞ is never checked (the left side tends to −∞, a mismatch `limit.sequences` cannot fail on); ∫ from −1 to 1 of 1/sqrt(abs(x)) dx diverges is never checked (R is infinite at the pole, so no route refutes it, 2.1); ∫ from −1 to 1 of 1/sqrt(abs(x)) dx = 4 is never refuted and always unverified (a convergent improper integral, 3.6.3); ∫ from 0 to 1 of 1 + 10^8·e^(−((x − 0.3001234)/10^-7)^2) dx = 18.72 and ∫ from −1 to 1 of 1/(x^2 + 10^-20) dx = π·10^10 are never refuted (R contains each); lim x→0 of (1 − cos(x))/x² = 1/2 is never refuted; lim x→0 of sin(pi/x) = 0 and lim x→+∞ of sin(2*pi*x) = 0 are never checked; lim x→+∞ of (1 + 1/x^2)^(x^2) = e, lim x→0 of ln(1 + x^3)/x^3 = 1 and lim x→0 of e^(1/x) = DNE are never refuted (the absorption guard of `limit.sequences`); ∫ from 0 to 1 of 10^7/sqrt(x) dx = 2·10^7 is never refuted and always unverified; lim x→0+ of sin(x) + 10^-8 claimed 0 is never refuted, and a pass carries `scale` and the `lineZero` line; `ln(x^2) ?= 2*ln(x)` is never checked equal; `sqrt(x)` against `sqrt(-x)` through `identity.probe` is skipped `domain-mismatch`, never failed, and `ln(x)` against `ln(x)` with negative probes passes (P3); `(sin(x)+10^10)^2 - 10^20 ?= sin(x)^2 + 2*10^10*sin(x)` is never decided "not equal" and never Checked equal (`decideIdentity` returns `equal: null`: the interval re-check cannot decide). Must-earn cases, verdict exact: ∫ 3x² dx = x³ → proved; factor x² − 5x + 6 = (x − 2)(x − 3) → proved; `x(x-1) ?= x^2 - x` → proved equal; `x(x-1) ?= x^2 + x` → proved not equal, witness x = 1 (0 against 2); d/dx x³ sin x = 3x² sin x + x³ cos x → checked; ∫ x eˣ dx = (x − 1)eˣ → checked; ∫ from 0 to π of sin x dx = 2 → checked; ∫ from 0 to 100 of x^5 dx = 1e12/6 → checked and ∫ from 0 to 20 of e^x dx = e^20 − 1 → checked (large but bounded at b: no singularity); ∫ from −1 to 1 of 1/x² dx diverges → checked (`definite.divergence` passes on the singularity `definite.poleScan` found); ∫ 1/x dx = ln(x) → checked (`domain.common`); lim x→0 of sin(x)/x = 1 → checked; lim x→0 of x = 0 → proved; lim x→0 of 1/x = DNE → proved; lim x→+∞ of (2x + 1)/(x − 3) = 2 → proved; lim x→+∞ of 10^20/(x + 10^20) = 0 → proved; lim x→0 of 1/(x + 10^-20) = 10^20 → proved (the last four by `limit.rational`); `sin(x)^2 + cos(x)^2 ?= 1` → checked equal; factor of `2*a + 4` (variable x) claimed `2*(x + 2)` → refuted by `factor.polynomialIdentity` with witness a = −1, x = 0 (the multivariate witness search, 3.8). In `views.test.ts`: `(x+0.1)^2` shows no Exact view (`run` returns null). Every S4 row of the fixture table of 2.1. The adapters: one test per row of the mapping comments above.
- Unit, quadrature (`quadrature.test.ts`): ∫ from 0 to π of sin = 2 within 1e-13; ∫ from 0 to 1 of x⁵ = 1/6 within 1e-14; the scan of 1/x² on [−1, 1] reports one singularity within 1e-6 of 0; ∫ from 0 to 1 of sqrt(x) never fails (it passes or is skipped `unstable`).
- Property (fast-check, `calculus.property.test.ts`, `identity.property.test.ts`), the false-refute guard, 500 runs each: (a) for random expressions over {polynomial, sin, cos, exp} of depth ≤ 3, `verifyAntiderivative(astToString(differentiate(f)), astToString(f), 'x')` is never refuted (test files may call producers to build inputs; the fence excludes `*.test.ts`); (b) for random polynomials with integer coefficients, the term-wise antiderivative built in the test is `proved`, and for coefficients in {k/10 : k = −20..20} it is never refuted; (c) for rational functions p/q with small integer coefficients and a rational point c with abs(q(c)) > 1e-3, `verifyLimit` with claim `toNumber` of the exact p(c)/q(c) (computed in `rational.ts`) is `proved` by `limit.rational`, and with 1e-6·max(1, abs(claim)) added to that claim it is `refuted`; (d) for integer roots r1..r4 in [−6, 6] and an integer k ≠ 0, `verifyFactorization` of the expanded product against k·Π(x − rᵢ) is `proved`, and against the same product with one nonzero root's sign flipped it is `refuted`; (e) `decideIdentity(e, e)` never returns `equal: false`.
- Corpus guard (`calculus.corpus.test.ts`). A `GradedAnswer` of kind `expression` stores only the answer, never the function it came from (`template-engine.ts`), so the guard needs a table of sources: `verify/corpus/template-sources.ts` exports `TEMPLATE_SOURCES: Readonly<Record<string, (params: TemplateParams) => { readonly kind: 'derivative' | 'antiderivative'; readonly f: string; readonly variable: string }>>`, (`TemplateParams` is what `instance.parameters` holds, `template-engine.ts:24`; each entry reads its numbers through `narrow`, `:38`), with one entry per template whose canonical kind is `expression` (the power-rule entry, for example, narrows to `{ a, n }` and returns `{ kind: 'derivative', f: \`${a}*x^${n}\`, variable: 'x' }`). The guard fails for any such template with no entry. Otherwise, over seeds 1..200 of `createDefaultTemplateEngine().generate(id, seed)`, it calls `verifyDerivative(f, graded.expression, variable)` or `verifyAntiderivative(f, graded.expression, variable)` on `instance.parameters`, and no result may be refuted. A refutation blocks the slice until it is triaged as in S1.
- Determinism, budget, params (P9) and import-fence tests cover the new files with no change (they enumerate `verify/`).
- Unit, web: `receipt-line.test.tsx` (pass, fail and skipped each render glyph plus sentence; skipped shows the reason); `witness-chip.test.tsx` (the accessible name contains the coordinates; activation opens the popover; `onSelect` receives `at`); `evidence-sparkline.test.tsx` (at most 512 polyline points; one tick per `witnessX`; `role="img"` with the label); `copy-as.test.tsx` (renders nothing for refuted and unverified; with a mocked clipboard each action writes the stated text); `verdict-seal.test.tsx` (pending shows nothing before 150 ms under fake timers; a settled seal renders drawn under reduced motion); `use-receipt.test.tsx` (a response to a superseded request is dropped; an error yields `status: 'error'` and no receipt); `solver-panel.test.tsx` (integral mode with `integrate` mocked to return x^2 for `2*a*x` renders "No verified answer" and an open receipt with the struck-through output; limit mode with `limit` mocked to return `{ value: 'infinity', exists: true }` for 1/x at 0 renders "Refuted"); `symbolic-panel.test.tsx` (Differentiate of `x^3` shows a Proved seal).
- E2E (`receipts.spec.ts` and the extended specs; chromium, firefox, webkit): Solver integral mode with `2x` shows `x^2` and a seal named "Proved"; Solver limit mode with `1/x` at 0 shows a Proved seal on DNE (after me-symbolic-02; before it lands, a Refuted seal on +∞, and the PR says which); Symbolic Differentiate of `x^3 sin(x)` shows "Checked · 24 points" and a sparkline; on the Line, `x(x-1) ?= x^2 + x` shows a Check view reading "Not equal" with a witness chip at x = 1, and `(x+1)^2` shows an Exact view `x^2 + 2x + 1` with a Proved seal; the "Copy as" popover of a proved result lies fully inside the viewport in all three engines; with `page.emulateMedia({ media: 'print', colorScheme: 'dark' })` on `/solver` with a collapsed proved receipt, the receipt lines are visible and the computed colour of the result is the light-scheme ink (4.5).
- Screenshot: a proved and a refuted receipt, open, light and dark, at 1280 × 800 and 390 × 844.
- A11y: axe on `/solver` and `/symbolic` with a receipt open, light and dark.

**Acceptance checklist (S4).**
1. Every S4 `MUST_REFUTE` row yields `refuted` with its deciding check failing; each witness re-evaluates (P1).
2. Every must-earn case above returns exactly the stated verdict, and every never-refuted, never-checked and withheld case and every S4 row of the fixture table of 2.1 holds.
3. The five false-refute properties pass at 500 runs each, and the template corpus guard reports zero refutations or triages each in the PR.
4. Nothing transcendental is `proved` (asserted over all must-earn cases).
5. `quadrature.ts` and `identity.ts` pass the import fence; neither imports `symbolic/integrate-numerical.ts`.
6. Solver panel derivative, integral and limit modes and both Symbolic panel tabs show a seal; a refuted result never appears in an answer slot (P7).
7. Panel verification runs through the worker's `verify` request: a test spies on `ComputeManager.verify` and asserts one call per result, and `solver-panel.tsx` and `symbolic-panel.tsx` call no `verify*` function; at runtime they import only `rootsClaimFromSolveResult`, `claimKindLabel`, `limitPointArg`, `limitClaimFromResult` and `definiteClaimFromNumber`, through the existing dynamic import.
8. The seal draws once, only when a verdict arrives, and never under reduced motion; no seal animates on re-render.
9. Every receipt line has a glyph and a sentence; every witness chip has an accessible name with its values (P12).
10. "Copy as" is absent for refuted and unverified results.
11. The Line shows Exact and Check views only when proved or checked, and `x(x-1) ?= x^2 + x` shows its counterexample.
12. `witness-keys.test.ts` green for all 8 locales with the S4 ids and keys; `line-keys.test.ts` still green.
13. Axe: zero serious or critical on `/solver` and `/symbolic`, both schemes, receipts open.
14. Receipts print open and in light-scheme ink from either scheme (the print e2e above); `afterprint` restores each receipt's open or closed state.

**Audit ids.** Refutes the outputs of me-symbolic-02, me-symbolic-04, me-symbolic-05, me-symbolic-06 and me-core-13 as fixtures. Builds on the fix wave's repairs of those producers (the e2e expectations assume they landed and state what to expect otherwise), web-lib-config-11 and -33 (worker fallback and respawn), design-system-ux-01 and web-components-rest-12 (no `innerHTML`), web-components-calculator-13 (engine `astToLatex` in the panels), design-system-ux-04 (`@utility pop`, delivered in S2). Does not re-specify any of them.

**Out of S4.** Per-step seals (`steps.equalityPreserved`, 1.2); merging "Check my work" into receipts (Margin, 2.1); a receipt for the Solver's simplify mode; a factor surface in the web app (none exists: `factor` has no call site under `apps/web`, checked 2026-11-16), so factorization receipts ship in the engine, the worker dispatch and the corpus only; multiple integrals (me-symbolic-07) and series; `/symbolic/taylor`; linear algebra and units receipts (2.1); persisting or sharing receipts (2.2); verification in the edge workers (2.2).

### 6.5 S5: golden corpus, ratchet, and the public trust ledger

**Scope.** A golden corpus of problems run producer-then-verifier (`verify/corpus/`); a ratchet test that fails on any change of a case's verdict until the case is updated on purpose; a committed, generated ledger file; the `/[locale]/trust` page that renders it; the ledger strip on home (5.7 item 5); a "Report a wrong answer" link backed by a GitHub issue form; the `trust` namespace in 8 locales; `/trust` added to `NAV_ROUTES` (so the palette lists it) and to the sitemap's `staticRoutes` (S6 derives the sitemap from the registry).

**Files.**
- Add: `packages/math-engine/src/verify/corpus/{cases,run}.ts`, `corpus/expect-floor.json` (generated by `trust:ledger`, committed), `corpus.test.ts`, `run.test.ts`.
- Change: `packages/math-engine/package.json` (the `./verify/corpus` export of 3.1).
- Add: `apps/web/scripts/trust-ledger.ts` (run as `pnpm exec tsx scripts/trust-ledger.ts` inside `apps/web`, the way `icons:favicons` runs today; package script `trust:ledger`); `apps/web/lib/witness/ledger.generated.json` (committed); `apps/web/lib/witness/ledger.ts` (typed import of that file); `apps/web/lib/witness/report-link.ts` and `report-link.test.ts`; `apps/web/components/witness/{ledger-table,ledger-strip}.tsx` (RSC) with tests; `apps/web/app/[locale]/trust/page.tsx` (RSC); `apps/web/test/trust/ledger-fresh.test.ts`; `apps/web/test/i18n/trust-keys.test.ts`; `apps/web/e2e/trust.spec.ts`; `.github/ISSUE_TEMPLATE/wrong-answer.yml`.
- Change: `apps/web/package.json` (the `trust:ledger` script only); `apps/web/app/[locale]/page.tsx` (ledger strip below the keypad); `apps/web/components/witness/receipt.tsx` (report link on refuted receipts); `apps/web/components/line/withheld-note.tsx` (report link on refuted entries, 4.3); `apps/web/app/sitemap.ts` (one `/trust` entry in `staticRoutes`, `monthly`, 0.6); `apps/web/lib/nav/routes.ts` (one `/trust` entry in `NAV_ROUTES`, section `explore`, keys `nav.trust` and `nav.trustDescription`; `routes.test.ts` stays green); `apps/web/messages/*.json` (`trust`, `nav.trust`, `nav.trustDescription`, plus `witness.receipt.report`).

The ledger components live under `components/witness/` so the verdict colours stay inside the P11 allowlist; the page renders seals only through `VerdictSeal`.

**Contracts introduced.** The four below, 4.4 (`trust`), and 5.7 item 5.

```ts
// verify/corpus/cases.ts
import type { Operation } from '../types';

export type CaseExpect = 'proved' | 'checked' | 'unverified' | 'known-refuted';
export type CaseSource =
  | 'competitive-2026-07'  // packages/math-engine/test/competitive-accuracy.test.ts
  | `audit:${string}`      // an audit finding id, e.g. 'audit:me-core-01'
  | `template:${string}`   // '<templateId>#<seed>'
  | `issue:${number}`      // a reported wrong answer
  | 'spec-2026-11-16';     // the must-earn cases of 3.6.1 and 6.4
export type CorpusOperation = Exclude<Operation, 'graph'>; // a closure cannot be stored as data

export interface GoldenCase {
  readonly id: string;                 // '<operation>.<kebab-slug>', unique
  readonly operation: CorpusOperation;
  readonly input: Readonly<Record<string, string | number>>; // the producer arguments (table below)
  readonly expected?: string;          // the human-verified answer in plain text, when known
  readonly expect: CaseExpect;
  readonly source: CaseSource;
  readonly issue?: number;             // required when expect is 'known-refuted'
}
export const GOLDEN: readonly GoldenCase[];
/** Size floor. A PR may raise it; lowering it is visible in review and needs a reason in the PR. */
export const MIN_GOLDEN_CASES: number;
```

```ts
// verify/corpus/run.ts
import type { CheckId, Verdict, VerifyOptions } from '../types';
import type { CaseExpect, CaseSource, CorpusOperation, GoldenCase } from './cases';
// The `./verify/corpus` export maps to this file, so it re-exports the corpus types (apps/web/lib/nav/routes.ts imports CorpusOperation).
export type { CaseExpect, CaseSource, CorpusOperation, GoldenCase } from './cases';

export interface LedgerRow {
  readonly id: string;
  readonly operation: CorpusOperation;
  readonly expect: CaseExpect;
  readonly verdict: Verdict;
  /** refuted: the first failing check; proved: the first exact pass; checked: the first numeric pass; else null. */
  readonly decidingCheck: CheckId | null;
  readonly readAs: string;
  readonly claim: string;               // the producer output that was checked; '' when the producer threw
  readonly producerError: string | null; // the error's class name only ('ParseError'), never a message or stack
  readonly source: CaseSource;
  readonly issue: number | null;
}
export interface OperationTotals {
  readonly cases: number; readonly proved: number; readonly checked: number;
  readonly unverified: number; readonly refuted: number;
}
export interface Ledger {
  readonly v: 1;
  readonly engineVersion: string;  // the version field of packages/math-engine/package.json
  readonly generatedAt: string;    // 'YYYY-MM-DD', passed in by the caller
  readonly rows: readonly LedgerRow[];
  readonly totals: Readonly<Record<CorpusOperation, OperationTotals>>;
}
export function runCase(c: GoldenCase, options?: VerifyOptions): LedgerRow;
export function runCorpus(opts: {
  readonly generatedAt: string; readonly engineVersion: string; readonly cases?: readonly GoldenCase[];
}): Ledger;
/** Order proved > checked > unverified > refuted ('known-refuted' ranks as refuted). */
export function compareToExpect(row: LedgerRow): 'ok' | 'promote' | 'regression';
```

**Producer, then verifier, per operation** (`runCase`). `corpus/` is exempt from the import fence (P2) because it calls producers. Re-read each producer's signature at S5 start; the fix wave changes several.

| Operation | `input` keys | Producer, then claim | Verifier |
|---|---|---|---|
| `solve` | `equation`, `variable` | `solve()` from `solver/solve.ts`, then `rootsClaimFromSolveResult(result)` (solve's own claim) | `verifyRoots` |
| `evaluate` | `expression`, optional `angleUnit` | `evaluate(expression, { angleMode: angleUnit })` (landed field name, 0.3) | `verifyEvaluation` with `{ angleUnit }` |
| `differentiate` | `f`, `variable` | `astToString(simplify(differentiate(parse(f), variable)))` | `verifyDerivative` |
| `integrate` | `f`, `variable` | `astToString(integrate(f, variable))` | `verifyAntiderivative` |
| `integrateDefinite` | `f`, `variable`, `a`, `b` | `definiteClaimFromNumber(integrateDefinite(f, variable, a, b))`; a `null` claim is a producer failure | `verifyDefiniteIntegral` |
| `limit` | `f`, `variable`, `point` (number, `+inf` or `-inf`), `direction` | `limitClaimFromResult(limit(parse(f), variable, { point, direction }))`, with `+inf` mapped back to `'infinity'` | `verifyLimit` |
| `factor` | `expression`, `variable` | `astToString(factor(parse(expression), variable))` from `symbolic/simplify.ts` | `verifyFactorization` |
| `identity` | `left`, `right` | none: the user's claim is the case; `expected` is `equal` or `not-equal` | `decideIdentity`; a decision that contradicts `expected` makes the row `refuted` with `decidingCheck` set |

A producer that throws gives a row with verdict `unverified`, `claim: ''` and `producerError` set.

**Determinism.** `runCase` passes `now: () => 0` to every verifier, so `budgetMs` never fires and the ledger does not depend on machine speed (each check is still bounded, 3.7). Seeds are the default `deriveSeed`. Two `runCorpus` calls with the same arguments return deep-equal ledgers.

**Seeding the corpus.** (1) Every case of `packages/math-engine/test/competitive-accuracy.test.ts`, re-expressed as a `GoldenCase` (the test file stays); (2) for every `MUST_REFUTE` row, a case with the same operation and input, `source: 'audit:<id>'`, and `expect` set to what the current producer earns when S5 lands (after the fix wave this is usually `proved` or `checked`; the wrong output stays as data in `MUST_REFUTE`); (3) the must-earn cases of 3.6.1 and 6.4; (4) for every template with `graded.kind` of `solutions`, and every template with `graded.kind` of `expression` through its `TEMPLATE_SOURCES` entry (6.4), seeds 1 to 5 (the 200-seed sweeps stay in the corpus guard tests of S1 and S4). `MIN_GOLDEN_CASES` is set to the count at merge.

**The ratchet** (`corpus.test.ts`). For each case, `compareToExpect(runCase(c))` must be `ok`. A `regression` fails with "regression <id>: expected <expect>, got <verdict> (<decidingCheck>)". A `promote` fails with "promote <id>: set expect to <verdict>" (and, for a former `known-refuted` case, "and close issue #<n>"), so the file always states the truth. It also asserts: ids are unique; every `known-refuted` case has an `issue`; every `MUST_REFUTE` id has a case with `source: 'audit:<id>'`; `GOLDEN.length >= MIN_GOLDEN_CASES`; the whole corpus runs in under 15 s locally (30 s when `process.env.CI` is set). It runs in math-engine's existing Vitest job; no CI file changes.

**The expect floor** (`corpus/expect-floor.json`), which stops a PR from lowering an `expect` or deleting a case to keep the ratchet green. `corpus.test.ts` compares `GOLDEN` with `corpus/expect-floor.json`, generated by `trust:ledger`. Any lowered expect or removed id fails unless the floor file's diff carries an `issue` for it. The file maps each id to `{ "expect": CaseExpect, "issue"?: number }`, sorted by id, two-space indented. `trust:ledger` only raises it: for each `GOLDEN` id it writes the higher of the current floor and the case's `expect` (order `proved` > `checked` > `unverified` > `known-refuted`), adds new ids, and keeps the entries of ids no longer in `GOLDEN`; it never lowers or removes an entry. `corpus.test.ts` fails, naming the id, when a floor entry without `issue` has no `GOLDEN` case ("removed <id>: add an issue to its floor entry") or a `GOLDEN` case whose `expect` is below the floor ("lowered <id>: <floor> to <expect>: add an issue to its floor entry"), and when a `GOLDEN` id has no floor entry ("run pnpm trust:ledger in apps/web"). An `issue` is added by hand in the PR that lowers or removes the case, so the diff of the floor file shows it in review. `trust:ledger` leaves an entry that carries `issue` unchanged, and the test exempts it, until the case's `expect` reaches the floor again; that run drops the `issue`.

**The ledger file.** `scripts/trust-ledger.ts` calls `runCorpus({ generatedAt: <today, UTC, YYYY-MM-DD>, engineVersion })` and writes `lib/witness/ledger.generated.json` with two-space indentation and a trailing newline; it also rewrites `packages/math-engine/src/verify/corpus/expect-floor.json` by the raise-only rule above. It is committed and reviewed in PRs. `ledger-fresh.test.ts` (web Vitest job) recomputes `runCorpus` and asserts that `rows`, `totals` and `engineVersion` equal the committed file (it ignores `generatedAt`); on mismatch it prints "run pnpm trust:ledger in apps/web". An engine change that moves any verdict therefore fails CI until the ledger is regenerated and the corpus `expect` is updated in the same PR.

**The page** (`app/[locale]/trust/page.tsx`, RSC). The page exports no `dynamic` setting and renders per request like every page under the nonce CSP: `apps/web/proxy.ts` (`:5-33`, `:107-115`) sets a per-request nonce with `strict-dynamic`, and a prerendered page would carry no nonce and never hydrate (`node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md:38`, `:181`; `app/layout.tsx:137`, `:145`). It imports the JSON at build time through `lib/witness/ledger.ts` and fetches nothing. It calls `setRequestLocale(locale)` as `app/[locale]/layout.tsx` does today. `generateMetadata` reads `trust.meta.*`. Content, top to bottom:
1. H1 `trust.title` and `trust.intro`, which explains the four verdicts with a static `VerdictSeal` for each.
2. The totals table (`LedgerTable`): one row per operation (`trust.operation.<operation>`), columns Cases, Proved, Checked, Not checked, Known wrong, a total row, and a `<caption>`. Numbers are tabular numerals in ink; only the seal glyphs in the header carry colour.
3. Known wrong answers: one entry per row whose verdict is `refuted`, with the operation, the Read-as text in Plex Mono, the engine's output struck through and labelled `trust.knownFailures.rejected` (P7: never in an answer slot), the deciding check's `witness.checks.<id>.title`, and a link to issue #n. When there are none, `trust.knownFailures.empty`.
4. How the checks work: one line per check id that appears in the ledger, `witness.checks.<id>.title`, linking nowhere.
5. `trust.generatedAt` with `{date}` and `{engineVersion}`, and the report link.

**The ledger strip** (`LedgerStrip`, RSC, home item 5): `trust.strip.summary` with `{cases}`, `{proved}`, `{checked}`, `{knownWrong}`, linking `/trust` through `Link` from `@/i18n/navigation`.

**Report a wrong answer.** No backend and no telemetry: the app only builds a link, and nothing is sent unless the user opens it and submits the form on GitHub.

```ts
// lib/witness/report-link.ts
/** 'https://github.com/<owner>/<repo>/issues/new'; the repository is an owner decision (section 9). */
export const REPORT_BASE_URL: string;
export interface ReportContext {
  readonly route: string;   // locale-free path, e.g. '/solver'
  readonly locale: string;
  readonly input: string;   // what the user typed
  readonly shown: string;   // what the UI displayed ('No verified answer' for refuted)
}
/** Deterministic. At most 8000 characters: evidence arrays are always dropped; if still too long,
 *  check params are dropped, then the receipt JSON is cut with the marker '…(truncated)'. */
export function reportLink(receipt: Receipt, ctx: ReportContext): string;
```

Query parameters: `template=wrong-answer.yml`, `title` ("Wrong answer: <operation>: <the first 60 characters of input>"), and one parameter per form field id below. Prefilling issue-form fields by id through the query string is a GitHub feature: verify at implementation; if it does not prefill, the link carries `template` and `title` only and the receipt goes to the clipboard through the S4 copy path. The form `.github/ISSUE_TEMPLATE/wrong-answer.yml` has the fields `route`, `locale`, `expression`, `expected` (what the reporter believes, optional), `shown`, `verdict`, `receipt` (a textarea rendered as JSON), the label `wrong-answer`, and a required checkbox "I understand this issue is public". The link appears on refuted receipts in panels (`witness.receipt.report`), on refuted entries of the Line's withheld note (4.3) and on `/trust`; it opens in a new tab with `rel="noopener noreferrer"`.

**`trust` keys.** `meta.{title,description}`, `title`, `intro`, `table.{caption,operation,cases,proved,checked,unverified,knownWrong,total}`, `operation.<operation>` for every `CorpusOperation`, `status.{proved,checked,unverified,knownRefuted}`, `knownFailures.{title,empty,rejected,issue}`, `methods.title`, `generatedAt` (`{date}`, `{engineVersion}`), `report`, `strip.summary` (`{cases}`, `{proved}`, `{checked}`, `{knownWrong}`). `trust-keys.test.ts` is driven by `OPERATIONS` minus `graph` and checks the ICU argument names in all 8 locales.

**Tests that prove it.**
- Unit, engine: `corpus.test.ts` (the ratchet and its assertions above; the expect floor: against a fixture floor, a lowered case, a removed case and a new id without an entry give exactly the three named failures, and adding an `issue` to the first two entries clears theirs; plus determinism: two `runCorpus` calls deep-equal); `run.test.ts` (one case per operation through `runCase`; a stubbed throwing producer yields `unverified` with `producerError` set to the class name; the `compareToExpect` table over all 4 × 4 expect and verdict pairs).
- Unit, web: `ledger-fresh.test.ts`; `trust-keys.test.ts`; `report-link.test.ts` (a receipt with 512-pair evidence yields a URL of at most 8000 characters with no `evidence` key; the same inputs give the same URL; `template=wrong-answer.yml` is present; a 20 000-character input is cut with the marker); `ledger-table.test.tsx` (totals from a fixture ledger; a refuted row shows the struck-through claim and its issue link; the `<caption>` is present); `ledger-strip.test.tsx`; `receipt.test.tsx` (a refuted fixture receipt renders a report link whose `href` contains `template=wrong-answer.yml`; proved and checked receipts render none).
- E2E (`trust.spec.ts`, chromium, firefox, webkit): `/en/trust` totals equal the committed JSON totals; `/de/trust` shows German headings; loading the page makes no request to `/api` or `/graphql`; the page's report link has `template=wrong-answer.yml` in its `href`. (Producers run in the client worker, so an e2e cannot force a refuted receipt; that path is covered by the unit test above.)
- A11y: axe on `/trust`, light and dark.

**Acceptance checklist (S5).**
1. `corpus.test.ts` green, and changing any one case's `expect` makes it fail with the regression or promote message (shown once in the PR by a temporary commit, then reverted); lowering an `expect` or deleting a case fails until its floor entry carries an `issue`, and running `trust:ledger` never lowers the floor.
2. Every `MUST_REFUTE` id has a golden case; every `known-refuted` case links an issue that exists.
3. Two `runCorpus` runs give deep-equal ledgers, on any machine (no budget skips in the corpus).
4. `ledger.generated.json` is committed, matches `runCorpus` (`ledger-fresh.test.ts` green), and the PR shows its totals.
5. `/[locale]/trust` renders in all 8 locales from the JSON alone and fetches nothing at request time.
6. No refuted output appears on `/trust` except struck through and labelled as rejected (P7).
7. The home ledger strip shows the same totals as `/trust`.
8. The report link is under 8000 characters, deterministic, and sends nothing by itself.
9. `trust-keys.test.ts` green for all 8 locales.
10. Axe: zero serious or critical on `/trust`, both schemes.

**Audit ids.** The initial `expect` of each `audit:` case depends on the fix wave's producer repairs (me-core-01, me-core-02, me-core-13, me-symbolic-02, -04, -05, -06, workers-08, web-components-calculator-01 and -02): a case whose fix has not landed starts as `known-refuted` with an issue. Builds on tests-ci-structure-02 (e2e in CI; until it lands, `trust.spec.ts` runs locally and in the nightly job), web-lib-config-13 (English fallback; every `trust` key still ships in 8 locales). Replaces the claim the fix wave removes with design-system-ux-24 and web-routes-a-06 (the fabricated `aggregateRating`): the ledger is the earned claim, and S5 adds no rating markup.

**Out of S5.** Any telemetry or count metric of user results; an in-app report form or backend; filing issues automatically; a ledger history chart; the ledger in the API or GraphQL; per-tool counts on the index (S6 reads the ledger for that); CI workflow changes.

### 6.6 S6: the route registry, slimmed nav, command palette and the typographic index

**Scope.** The route registry that already feeds the nav and the command palette (`NAV_ROUTES` in `apps/web/lib/nav/routes.ts`) also feeds `sitemap.ts`, the home index and the Line's "unsupported" links; the nav loses its Tools and Algorithms dropdowns; the palette lists the registry, grouped and localized; the home bento is replaced by the typographic index (5.7 item 6); the `siteIndex` namespace and the `nav.*` keys the registry needs, in 8 locales. The nav takes `overlay shadow-overlay` only once the page is scrolled (5.7 item 1; 6.2 shadows rule); S2 leaves it `overlay border-b border-border` in every state (S2 plan Task 10 hand edit 1).

**State on 2026-11-16 (re-read at S6 start).** The registry has landed from the fix wave (web-components-rest-49): `lib/nav/routes.ts` exports `NAV_ROUTES` (28 routes, `as const satisfies readonly NavRoute[]`), `NavRoute`, `NavSection`, `NavMessageKey` (`nav.*` or `commandPalette.pages.*`), `routesIn` and `findActiveHref` (`routes.ts:50-74`, `:310`). `navigation.tsx` builds its four link arrays with `routesIn` (`:18`, `:34-46`), and `command-palette.tsx` lists `NAV_ROUTES` (`:32`); `PAGE_COMMANDS` is gone. Only `app/sitemap.ts` still keeps its own list (`staticRoutes`, `:30`), and it has drifted from the registry: `/gpu-lab` is in `NAV_ROUTES` but not in the sitemap, while `/symbolic/taylor`, the `/algorithms/*` pages, `/problems/number-theory`, `/forum/new` and `/worksheets` are in the sitemap with no registry entry. The ruling's `lib/routes.ts` is this file (0.3). S6 extends `NAV_ROUTES` and `NavRoute` in place; an `APP_ROUTES` beside them would be a second registry, and S6 creates none.

**Files.**
- Change: `apps/web/lib/nav/routes.ts` (`NavRoute` and `NAV_ROUTES` extended as below; `routesIn` removed with its last call sites; `findActiveHref` unchanged) and `routes.test.ts`; `apps/web/components/layout/navigation.tsx`; `apps/web/components/layout/command-palette.tsx` and `command-palette.test.tsx`; `apps/web/app/sitemap.ts`; `apps/web/app/[locale]/page.tsx` (bento removed, index added); `apps/web/components/line/line.tsx` (unsupported links through `routeById`); `apps/web/messages/*.json` (`siteIndex`, new `nav.*` keys); `apps/web/e2e/navigation.spec.ts`.
- Add: `apps/web/components/layout/site-index.tsx` (RSC) and `site-index.test.tsx`; `apps/web/app/sitemap.test.ts`; `apps/web/components/layout/navigation.test.tsx` if none exists.

**Contracts introduced.** The registry extension below, 4.2 (`site-index` row), 4.4 (`siteIndex`), 5.7 items 1 and 6, 5.8 (S6 rows).

```ts
// apps/web/lib/nav/routes.ts: NavRoute and NAV_ROUTES extended in place (findActiveHref unchanged)
import type { LucideIcon } from 'lucide-react'; // already imported for the icons
import type { CorpusOperation } from '@nextcalc/math-engine/verify/corpus'; // type-only (3.1, 6.5)

/** Replaces NavSection: `section` becomes `group` (mapping in "Rules for the data"). */
export const ROUTE_GROUPS = [
  'compute', 'visualize', 'simulate', 'algorithms', 'learn', 'community', 'account',
] as const;
export type RouteGroup = (typeof ROUTE_GROUPS)[number];

export interface SitemapSpec {
  readonly changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  readonly priority: number; // 0..1
}

export interface NavRoute {
  readonly id: string;                    // new: kebab-case, unique, e.g. 'solver-ode'
  readonly href: string;                  // locale-free; '/' is home
  readonly labelKey: NavMessageKey;       // unchanged
  readonly descKey: NavMessageKey;        // unchanged
  readonly icon: LucideIcon;              // unchanged; nav and palette only, never the index
  readonly keywords: readonly string[];   // unchanged; English search terms, kept in every locale
  readonly group: RouteGroup;             // was `section: NavSection`
  readonly placement: { readonly nav: boolean; readonly palette: boolean; readonly index: boolean }; // new
  readonly sitemap: SitemapSpec | null;   // new; null: not in the sitemap
  readonly operations?: readonly CorpusOperation[]; // new; the index shows the ledger's verified count for these
}

export const NAV_ROUTES: readonly NavRoute[]; // the existing list, `as const satisfies`, one entry per static page
/** Throws on an unknown id: every caller passes a literal, and the registry test lists them. */
export function routeById(id: string): NavRoute;
export function routesFor(where: keyof NavRoute['placement'], group?: RouteGroup): readonly NavRoute[];
/** Every registry href, for findActiveHref. */
export const ROUTE_HREFS: readonly string[];
```

**Rules for the data.** Every static page under `app/[locale]` (no dynamic segment, not `~offline`, not `[...rest]`) has exactly one entry; `/trust` (S5) and `/gpu-lab` are included. The `sitemap` values reproduce today's `staticRoutes` exactly for the paths it already lists; `/gpu-lab` gets `weekly` and 0.7, `/trust` gets `monthly` and 0.6. The `account` group holds `/auth/signin`, `/profile` and `/settings` with `index: false`. `operations` is set on `/` (evaluate, solve, differentiate, identity), `/solver` (solve, differentiate, integrate, limit) and `/symbolic` (differentiate, integrate). `group` follows `section` by default: `calculator` and `tools` → `compute`, except plotting and visual pages (`/plot`, `/complex`, `/graphs-full`) → `visualize` and simulations (`/chaos`, `/pde`, `/pde/3d`, `/gpu-lab`) → `simulate`; `algorithms` → `algorithms`; `community` → `community`; `explore` → `learn`; `account` → `account`. The assignment is data, reviewed in the S6 PR. Label keys reuse the keys `NAV_ROUTES` already names (`nav.*` and `commandPalette.pages.*`); each route without one gets `nav.<camelCaseId>` and `nav.<camelCaseId>Description` in all 8 locales. Whether the app declares next-intl's typed messages (`AppConfig`), so the template-literal key types can replace the `as Parameters<typeof t>[0]` casts in `navigation.tsx`, is verify at implementation; if it does not, the casts stay and the registry test guards the keys.

**Consumers.**

| Consumer | Change |
|---|---|
| `navigation.tsx` | The four link arrays and both dropdowns are deleted. The bar shows the wordmark (home), the routes with `placement.nav` (Worksheet and Forum, today's two direct links), an "Index" link to `/#index`, the palette trigger (Ctrl or ⌘ by platform, per web-components-rest-49), locale, theme and account. The mobile sheet shows the same links. `findActiveHref(pathname, ROUTE_HREFS)` replaces `allNavHrefs`. The link row has no `overflow-hidden` (design-system-ux-14). |
| `command-palette.tsx` | The flat `NAV_ROUTES` list becomes one `Command.Group` per `RouteGroup` (heading `siteIndex.groups.<group>`) lists `routesFor('palette', group)`, each item with its localized label and description and its `keywords` passed as today. Navigation stays on `useRouter` from `@/i18n/navigation`, so the locale is kept. The history and action groups are unchanged. |
| `app/sitemap.ts` | `staticRoutes` is derived from `NAV_ROUTES` where `sitemap` is not null; the hard-coded `locales` array is replaced by the locale list exported from `@/i18n/routing` (re-read that file for the export's name). The output (`MetadataRoute.Sitemap` entries, alternates, `x-default`) keeps its shape. |
| `site-index.tsx` (RSC) | Below the ledger strip on home: `<section id="index" aria-labelledby="index-title">`, H2 `siteIndex.title`, then for each group except `account` an H3 `siteIndex.groups.<group>` and a list of `routesFor('index', group)`. Each entry is a link with the localized name (Plex Sans 500, ink) and a one-line description (`--color-ink-muted`); with `operations`, it adds `siteIndex.count` (`{count}` = proved plus checked over those operations in the S5 ledger totals) in small tabular numerals. Two CSS columns; one column when the section's container is under 36rem. No icons, tiles, gradients or cards. |
| `line.tsx` | The unsupported `units` and `matrix` sentences link `routeById('units').href` and `routeById('matrix').href` (4.3). |

**Tests that prove it.**
- Unit (`routes.test.ts`, extended; the `findActiveHref` cases stay): (a) page coverage: walk `app/[locale]` for `page.tsx` files with `node:fs` (`readdirSync` with `recursive: true`; verify at implementation against the installed Node types) and assert every static page path has exactly one `NavRoute` and every `NavRoute.href` has a page; (b) ids and hrefs are unique and `/` appears once; (c) `labelKey`, `descKey` and `siteIndex.groups.<group>` exist, non-empty, in all 8 locales; (d) every group except `account` has at least one index route; (e) every id passed to `routeById` in `apps/web` (found by a grep in the test) exists.
- Unit (`sitemap.test.ts`): `sitemap()` returns (number of routes with a `sitemap` spec) × 8 entries; the set of paths equals the pinned list of the pre-S6 `staticRoutes` (which holds `/trust` from S5) plus `/gpu-lab`; every entry has 8 language alternates plus `x-default`.
- Unit, web: `navigation.test.tsx` (no dropdown trigger renders; the bar renders exactly the `placement.nav` routes plus the Index link; the active link follows `findActiveHref`); `command-palette.test.tsx` (one item per `placement.palette` route; group headings come from `siteIndex.groups.*`; no English literal headings; selecting an item calls the mocked i18n router with the route's href); `site-index.test.tsx` (every index route renders under its group; counts come from a fixture ledger; the section has `id="index"`; no `svg` or `img` inside it).
- E2E (`navigation.spec.ts`, chromium, firefox, webkit): on `/ru/matrix`, Ctrl+K (Meta+K on webkit), type `plot`, Enter, land on `/ru/plot`; the desktop nav has no Tools or Algorithms menu; the Index link reaches `/en#index` with the index in view; every link inside `#index` on `/en` answers with a status below 400 (the drift catch).
- Screenshot: home below the fold (ledger strip, index, colophon), light and dark, 1280 × 800 and 390 × 844.
- A11y: axe on `/`, light and dark.

**Acceptance checklist (S6).**
1. `navigation.tsx`, `command-palette.tsx` and `app/sitemap.ts` contain no route list of their own (a test greps them for `href: '/`).
2. Every static page has exactly one registry entry; `/gpu-lab` and `/trust` are reachable from the palette and the index and listed in the sitemap.
3. The sitemap keeps every path it listed before S6, with the same frequency and priority.
4. The nav has no dropdowns; Worksheet, Forum, Index, palette, locale, theme and account remain; keyboard focus rings are never clipped.
5. The palette navigates without losing the locale (e2e on `/ru`).
6. The home bento is gone; the index renders every tool in its group with localized names, and the counts match the S5 ledger.
7. Every registry and `siteIndex` key exists in all 8 locales.
8. Axe: zero serious or critical on `/`, both schemes.

**Audit ids.** Delivers design-system-ux-27 (in the fix wave's "later" bucket of `plan-a.json`, so not done there) for nav, palette, sitemap and home; `public/manifest.json` and `public/robots.txt` stay static files. Completes web-components-rest-49 (its `NAV_ROUTES` registry and `findActiveHref` landed; S6 extends the registry to the sitemap, the index and the Line). Builds on design-system-ux-14 (focus-ring clipping in the nav), design-system-ux-29 (home as an RSC), web-lib-config-13 (English fallback). Executes the S6 rows of 5.8.

**Out of S6.** The Line docked into the nav or the palette, and "Open in" tool suggestions from the intent (Thread, 2.2); an `accepts` field on routes (added with the Thread); generating `manifest` and `robots` from the registry; a separate atlas page; dynamic routes (forum posts, learn topics, problems) in the sitemap; a density toggle in the UI.

## 7. Roadmap after 2.0.0

Each item below gets its own design spec before planning; the paragraph fixes its place in the order, what it reuses, and what gates it. Nothing here changes a 2.0 contract except by adding ids, views or fields (P10).

### 7.1 Release 2.1: the check reaches the student's own work

**Margin, slice 1 (line-by-line checking in drill mode).** The first slice of classroom.md section 4, rebuilt on the witness machinery: a new `packages/math-engine/src/work/` module with `checkWorkLines(lines, ctx): WorkCheckResult` and a `./work` export, and a `WorkPad` in Infinite Drill behind `?pad=1` on the existing deep link (`/practice?mode=drill&template=…&seed=…&pad=1`). Where classroom.md compares lines with `solve` and `checkEquivalence`, 2.1 decides each step with the 2.0 verifiers: an equation line's root set against the reference through `verifyRoots` (a lost root is a `bracket` or `point` witness), an expression line through `decideIdentity`. A line is `ok` only when its receipt is proved or checked, `wrong` only when refuted (so P1 gives "no red mark without a witness" for free), and `unchecked` when unverified. Diagnosis codes (`lost-solution`, `root-sign-flip`, …) become `margin.diagnosis.<code>` keys covered like `CHECK_IDS`. The "Check my work" panel in the Solver is then retired in favour of the WorkPad. Re-read `equivalence.ts` first: classroom.md planned to export `parseSolutionList` and add `findCounterexample` there, and the fix wave has since changed that file. Server re-grading and points are not in this slice (they need the 2.2 persisted model; web-lib-config-12 covers today's trust bug).

**Linear algebra and units receipts.** trust.md slice 4: `verify/linear.ts` (`verifyInverse`, `verifyLU`, `verifyEigen`, `verifyLinearSolve`) with the scale-aware residual bound ‖R‖_F ≤ 64·n·ε·‖A‖_F·‖X‖_F, the eigenvalue trace and determinant identities, and `verify/units.ts` (`verifyUnitConversion`) with a fixed anchor table (0 °C = 273.15 K, 32 °F = 273.15 K, 1 in = 0.0254 m, 1 lb = 0.45359237 kg) and round trips. New operations, obligations and check ids are appended to the 3.4 lists, with their i18n coverage. Wired into `matrix-panel.tsx`, `eigen-panel.tsx` and `unit-converter.tsx`, and the Line's `units` and `matrix` intents stop being unsupported. Depends on the fix wave's me-numeric-01 (LU factors never stored), me-numeric-03 (absolute singularity tolerance), me-numeric-17 to -19 (temperature offsets) and web-components-calculator-25 (matrix result shape); their wrong outputs become `MUST_REFUTE` rows and golden cases.

**Improper-integral receipts.** In 2.0 a `value` claim for a convergent integral across or up to a singularity is always Unverified (3.6.3). 2.1 lets such a claim be Checked: `quadrature.ts` gains a tail estimate for the geometric mesh that `definite.divergence` already builds, with a stated bound on the remainder beyond 10^−8, and a new check id `definite.improper` (numeric, never Proved) that passes when the claim lies within the partial integral plus that bound. It is appended to the 3.4 lists with its i18n coverage. Gate: the S4 never-wrong cases stay never refuted, ∫ from −1 to 1 of 1/sqrt(abs(x)) dx = 4 becomes checked, ∫ from 0 to 1 of 1/x dx = 5 stays refuted or unverified, and the golden corpus (S5) gains these cases before any UI shows them.

**Honest plots.** trust.md slice 8: the plot engine reports what it could not resolve instead of drawing a confident curve. The samplers emit break markers at poles and invalid samples (plot-engine-09) so tan(x) has no bridges; the implicit field reports its smallest resolvable feature (plot-engine-07) and the overlay hatches unresolved regions with a sentence ("features smaller than 0.42 units may be hidden"); poles are dashed hairlines in ink. The Graph view's `graph.samples` receipt then also compares the drawn polyline, not only the sampling closure. Tests: tan(x) on [−5, 5] gives 4 breaks and 0 bridges; a circle of radius 0.1 is reported unresolved rather than vanishing.

### 7.2 Release 2.2: receipts travel, the Line connects the tools, classrooms persist

**Receipts that travel.** trust.md slice 6. Persist `verdict` and `receipt` as nullable additive columns on `CalculationHistory` and expose `Verdict` and `receipt` in GraphQL; share links carry the verdict and seed and re-verify on open, showing "Verdict changed since this was shared" when the engine now disagrees (switching to base64url per web-lib-config-09); worksheet math cells hold a receipt with a seal and a header tally; the edge workers verify before responding and return `refuted` with the receipt instead of a wrong success (needs the sandboxed evaluator of workers-07). Production uses `db push` today, so the schema change ships with a dated note until migrations exist.

**Thread continuity with view transitions.** instrument.md slice 5. A `Thread` (entries, focus, parameter bindings, slider ranges, angle unit) with `encodeThread` and `decodeThread` (versioned base64url, Zod-validated, capped at 8 KB, numbers clamped) and a persisted thread store; deep tools (`/plot`, `/solver`, `/symbolic`, `/gpu-lab`) accept `?q=`; the Line gains parameter sliders, so row 22 of the classification table gets its Graph and Roots views; the palette becomes the docked Line with "Open in" suggestions, through an `accepts` field added to `NavRoute`. The expression chip morphs between the Line and a tool with React `<ViewTransition name={…}>` and `<Link transitionTypes={…}>` (both verified in installed docs, 0.4; whether the next-intl `Link` from `@/i18n/navigation` forwards `transitionTypes` is verify at implementation), and reduced motion makes the swap instant. E2E asserts destination state, never the animation.

**Classroom (persisted model).** classroom.md slices 3 to 7, which ruling 2 places here and out of 2.0: sets as links first (the demand test, no backend), then persisted sets, class codes and server re-grading of `checkWorkLines` against the instance regenerated from its seed, then the teacher board, fix-ups and CSV export. Points for checked work are computed on the server only (web-lib-config-12). It depends on Margin slice 1 (2.1) and on the 2.2 receipt persistence, and it needs its own data-model spec.

### 7.3 Release 2.3: spectacle and breadth, now that answers carry seals

**The full-bleed GPU stage.** instrument.md slice 7. The Graph view graduates to one full-bleed canvas behind the view stack on home: `function` intents draw cartesian curves with verified root and extremum markers, `relation` intents use the existing WebGPU sign(F) region fill, and later `surface` and `ode` scenes come from existing renderers. Prerequisites are the plot-engine findings on this path: plot-engine-01 (WebGPU MVP written before the view matrix, blank first frame), plot-engine-04 (fallback reuses a canvas holding a WebGPU context), plot-engine-05 (blank PNG export from WebGPU), plus rAF coalescing in `Plot2D.tsx` instead of its trailing debounce. Gate: per-backend screenshot tests (WebGPU, WebGL2 and Canvas2D, each forced) per theme, and a unit test that the first WebGPU frame's MVP is non-zero. Until then the 2.0 inline plot stays.

**Arbitrary precision.** The WASM/MPFR build that `docs/ROADMAP.md` names as the largest scaffolded-but-unbuilt gap. It enters the Witness model as a third strength between `numeric` and `exact` only if its errors are bounded (interval or ball arithmetic), so that a high-precision agreement can never be presented as Proved. Gate: the Emscripten and MPFR toolchain builds reproducibly in CI, and the C shim compiles (me-rest P1 in trust.md section 6). If either fails, the item stays out; the BigInt rational kernel of 2.0 already covers what Proved needs.

**Distribution explorer.** ROADMAP backlog item 7 (PDF and CDF, interval shading, t and χ² tests). Built only on sealed results: each probability carries a receipt (quadrature of the PDF against the CDF, and closed-form table values where they exist), interval shading uses the region fill from the GPU stage, and the inference output follows the receipt anatomy of 5.6. A new `stats.*` family of check ids and a `distribution` intent for the Line, with corpus rows before any UI.

**Embed API.** ROADMAP backlog item 9 (`@nextcalc/embed` and `/embed/[type]`): chrome-less embed routes and a `postMessage` protocol. After receipts travel (2.2), an embed carries its seal and seed, re-verifies on load, and links the receipt back to NextCalc, which turns the backlog item into a trust feature (trust.md section 6). Free for non-commercial use as the backlog states; commercial keys reuse the existing rate limiter (after web-lib-config-10).

## 8. Risks, each with the early test that detects it

| # | Risk | Why it matters | Early test that detects it (slice) |
|---|---|---|---|
| R1 | **False refutation**: the verifier calls a right answer wrong (tolerance, branch cuts, ln x for x < 0, poles near a probe) | One false red seal costs more trust than the feature earns | S1 corpus guard: the competitive-accuracy equation and every `solutions` template over seeds 1..200 must give zero refutations before the seal ships; S1 and S4 fast-check false-refute properties; P3 skip rules tested in `identity.test.ts` (S4) and `roots.test.ts`; the fixture table of 2.1 (C4) |
| R2 | **Common mode**: producer and verifier share a bug | A check that agrees with a wrong answer is worse than no check | S1 `import-fence.test.ts` (P2, demonstrated failing once); the `MUST_REFUTE` fixtures must refute; S1 property test of `evalReal` against mathjs as an oracle; the parser, the one shared stage, is shown to the user as "Read as" |
| R3 | **The fix wave lands different names or behaviour** than 0.3 assumes | Contracts written against a plan, not the code, break at merge | Each slice opens by re-reading its files (0.3); the adapter tests (`rootsClaimFromSolveResult` in S1, `limitClaimFromResult` and `definiteClaimFromNumber` in S4) pin the producer encodings, so a changed encoding fails a test instead of mis-verifying; the typecheck of named imports |
| R4 | **A wall of red** at launch: many Refuted seals read as "the tool is broken" | Users may leave before reading a receipt | S1 prints the refuted count of its corpus guard run; S5's ledger totals per operation are reviewed before S5 merges, and any `known-refuted` case needs an issue; the e2e expectations of S1 and S4 state both the fixed and the unfixed outcome |
| R5 | **Keystroke latency** on the Line | A slow Line loses to Desmos at once | P8 tests: `budget.test.ts` (S1), `roots.timing.test.ts` (S1), the `use-line.test.tsx` debounce count and the p75 first-view measurement in `line.spec.ts` (S3), reported in the PR |
| R6 | **Over-trust of Checked** | Numeric agreement is evidence, not proof | P5 ICU test that every Checked summary states its deciding check's method, with samples and window for every sampling check (S1); P15 claim-label tests (S1, S3); acceptance 4 of S4 asserts nothing transcendental is Proved |
| R7 | **MathML renders differently** across chromium, firefox and webkit | Typeset maths is the product's face | `math-parity.spec.ts` (S3) runs before any KaTeX HTML is removed and compares MathML with KaTeX HTML inside each engine, Chromium included; the fallback is kept per engine and per expression for any row that fails, and `<menclose>` or `<mtable>` output stays on `htmlAndMathml` until its own row passes |
| R8 | **Eight-locale copy** lags | Missing keys render raw; reviewers miss bad translations of the four verdict words | id-driven coverage tests in every slice (P14); the verdict-word glossary of section 9 checked by `witness-keys.test.ts` against a fixed list per locale |
| R9 | **Tailwind 4.3.5 build behaviour**: `@theme` in an imported file, `light-dark()` kept through the build, opacity modifiers over `light-dark()` | The token file is the whole visual migration | The two probes that open S2, recorded in the PR before any migration; the contrast test parses the built values |
| R10 | **WebGPU blanks the first frame** of the Graph view (plot-engine-01) | The one place of spectacle shows nothing | S3 screenshot of the Graph view with WebGPU enabled on day one; if blank, the Graph view forces WebGL2 until 2.3 |
| R11 | **Misreading the input** (`x(…)` as a call, `sin 30`, decimal commas, `e` and `i`) | The Line answers a question the user did not ask | The 30-row classification table as a verbatim fixture and the idempotence and never-throws properties (S3); every rewrite is shown and announced; a reported misreading becomes a new table row |
| R12 | **Playwright does not run in CI** (tests-ci-structure-02 is in the fix wave's "wide" bucket) | S1 to S6 acceptance leans on e2e, axe and screenshots | Until the CI job lands, each slice PR attaches the local three-engine run output and a nightly job runs the full matrix; S1's `solver.spec.ts` extension is the first e2e that asserts a verdict, so its absence from CI is visible at S1 |
| R13 | **Browser feature gaps**: anchor positioning, invoker commands, style queries, `field-sizing`, `scheduler.yield` in workers | A missing feature breaks a popover or the Line's growth | Every use has a named fallback (0.4); S3 e2e checks the Line grows in all three engines; S4 e2e checks the "Copy as" popover lies inside the viewport in all three engines |
| R14 | **Fonts**: STIX Two Math has an empty subset list and is one 403 KB file, CJK faces load with `preload: false`, Plex Mono has no Greek, verdict glyphs lie outside every Plex subset | Tofu or system fallbacks in results; a reflow inside the latency window | S1 `glyph-coverage.test.ts` and SVG glyphs (4.5); S2 screenshots of `/ru/solver` and of `/ja` and `/zh` pages; the S3 parity test's missing-glyph sentinel; the S3 STIX warm-up and the cold-font-cache benchmark (5.3, 6.3) |
| R15 | **The ledger becomes non-deterministic or churns** | A flapping ledger trains reviewers to ignore it | S5 corpus runs with `now: () => 0`; the determinism test runs `runCorpus` twice; `ledger-fresh.test.ts` ignores `generatedAt`; rows are sorted by id so merges conflict only on real changes |
| R16 | **Reports expose user input** on a public issue tracker | A student's homework or a company formula becomes public | The issue form's required "this is public" checkbox; `report-link.test.ts` asserts no evidence arrays and the length cap; the app never sends anything itself (S5) |
| R17 | **Main-thread cost** of verification before S4 moves it to the worker | The Solver panel stutters on large inputs | S1 loads `verify` through the same dynamic import as the engine and its PR records the `/solver` chunk size from the build output; the S1 timing test bounds the cubic; S4 acceptance 7 proves the move |
| R18 | **Route lists drift again** after S6 | Pages disappear from nav, palette and sitemap, as `/gpu-lab` did | S6 page-coverage test (every page has one entry) and the e2e crawl of every index link |
| R19 | **Ink & Light is rejected as too austere** after S2 ships | The restyle is the most visible change in 2.0 | S2 screenshots of five pages in both schemes go to the owner before merge; the restyle is one token file plus deletions, revertible by one commit (5.9) |

## 9. Open questions for the owner

Only decisions this spec cannot make. Each has a recommended default; the plan proceeds on the default unless the owner rules otherwise.

1. **Approve Ink & Light.** It removes the brand gradients, glows, glass, the bento and topic colours from tool chrome across the whole product (5.1, 5.8). *Default:* approve, with the S2 screenshots of five pages in both schemes reviewed by the owner before S2 merges (R19).
2. **Publish known wrong answers.** `/trust` lists every `known-refuted` case with its rejected output and a public issue link. *Default:* yes; a public list of our own known failures is the point of the page, and it replaces the fabricated `aggregateRating`.
3. **Where wrong-answer reports go.** A GitHub issue form makes each report public and needs a GitHub account; an in-app form would need a backend, storage and moderation. *Default:* the issue form on the repository behind this project's `origin` remote, with the required "this is public" checkbox; `REPORT_BASE_URL` is set from that decision. No in-app form in 2.0.
4. **The verdict words in 8 locales.** Proved, Checked, Not checked and Refuted carry the product's meaning, and a loose translation (for example "verified" for Checked) breaks P5. *Default:* the S1 PR carries an AI-drafted glossary of the four words and their one-line meanings per locale; the owner, or a reviewer the owner names per locale, signs it off before S1 merges; `witness-keys.test.ts` then pins the glossary (R8).
5. **Release shape and version numbers.** *Default:* every slice merges to `main` and deploys on its own; all packages move in lockstep (every package is 1.5.2 today) with one minor version per slice; 2.0.0 is tagged when S6 lands, with a CHANGELOG entry that lists the six slices.
6. **Playwright as a required check.** S1 to S6 acceptance relies on e2e, axe and screenshots, and CI does not run Playwright today (tests-ci-structure-02). *Default:* chromium e2e and axe become a required PR check before S3 merges; firefox, webkit and the screenshot suite run nightly and block the 2.0.0 tag, not each PR.
7. **The keypad's place on desktop.** In 2.0 the keypad is a disclosure below the fold, closed when the page container is 40rem or wider (5.7). *Default:* as specified, with the user's last open or closed choice remembered in local storage, so keypad users set it once.
8. **The slimmed nav's direct links.** After S6 the bar keeps Worksheet, Forum and an Index link besides the palette (6.6). *Default:* as specified; every other tool is one Ctrl+K or one scroll away.
9. **A count-only refuted-rate metric.** trust.md suggested a Sentry count of refuted verdicts by operation, with no expressions. This spec ships no telemetry (1.2). *Default:* none in 2.0; the build-time ledger is the public measure, and the question is revisited with 2.2 when receipts persist.
