# Witness S1: verify core and root receipts in the Solver — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the `@nextcalc/math-engine/verify` core (types, `combineVerdict`, seeded probes, the three independent kernels, formatting) with `verifyRoots`, and show its functional seal and receipt in the Solver panel's equation mode, with `witness.*` messages in all 8 locales.

**Architecture:** Wave A builds `packages/math-engine/src/verify/` bottom-up: `types.ts` and `verdict.ts` (Task 1), `rational.ts` (Task 2), `format.ts` (Task 3), `probe.ts` (Task 4), `interp.ts` real and dual evaluation (Task 5) and interval evaluation (Task 6), `poly.ts` algebra (Task 7) and Sturm, gcd and limits (Task 8), then `roots.ts` in two halves (Tasks 9 and 10). The verify core is a second, independent implementation: it has its own interpreter, rationals and polynomials and shares only the parser and the AST node types with the solver (Global Constraint 13), so it never reuses `solver/polynomial.ts`. Wave B pins the guarantees with fixtures and cross-cutting tests (Tasks 11 to 13). Wave C is the web: the `witness` message namespace in 8 locales with its key test (Task 14), `lib/witness/messages.ts`, the `useWitnessTranslator` hook and the glyph-coverage test (Task 15), the glyphs, seal and receipt components (Task 16), the Solver panel integration, which claims exactly what `solve()` states (Task 17, Global Constraint 14), and the e2e (Task 18). Task 19 is the wrap-up. Verification runs on the main thread in this slice; nothing touches the worker. Internal packages are consumed from source (`exports` point at `./src/*.ts`): there is no engine build and no `dist`.

**Tech Stack (exact pins as installed on 2026-11-18).** Where to read them: shared pins live once in the `catalog:` block of `pnpm-workspace.yaml` (manifests say `"catalog:"`); the others are exact versions in the root `package.json` and `apps/web/package.json`; the installed version of any package is `<workspace>/node_modules/<name>/package.json` `version`. Root: pnpm 12.22.0 (`packageManager`), Node >=26.0.0 (`engines`; v26.13.1 on this host, as `.nvmrc` pins), turbo 2.11.12, TypeScript 7.1.0-dev.20261118.1 (catalog), Biome 2.6.8, Vitest 5.1.1 (catalog) with @vitest/coverage-v8 5.1.1. `@nextcalc/math-engine`: mathjs 15.2.0, fast-check 4.10.2, @types/node 26.6.6 (all catalog). `@nextcalc/web`: next 16.5.0-canary.54, react and react-dom 19.3.0-canary-a8342585-20261117 (catalog), @types/react 19.3.0, next-intl 4.15.1, happy-dom 21.0.4 (catalog), @testing-library/react 16.3.3, @testing-library/user-event 14.6.12, @testing-library/jest-dom 7.0.1, @playwright/test 1.66.0-alpha-2026-11-18, lucide-react 1.75.0. No new dependency is added by this plan (Global Constraint 2).

**Spec:** `docs/superpowers/specs/2026-11-16-witness-line-ink-design.md` (the docs folder is being consolidated; if that path is gone, locate the spec with `git ls-files '*witness-line-ink-design.md'`). Governing sections: 0.3 (moving tree), 2 (principles P1-P7, P9, P10, P12, P14, P15), 2.1 (soundness contract C1-C4 and fixture rows 1-9 and 40 to 43), 3.1 (S1 rows), 3.2, 3.4 (S1 ids), 3.5, 3.6 (preamble) and 3.6.1, 3.7, 3.8, 4.2 (S1 rows: `glyphs`, `verdict-seal`, `receipt`, `lib/witness/messages.ts`), 4.3 ("Solver panel integration (S1)"), 4.4 (the `witness` row), 4.5 (glyph rule, live regions), 6.1 (scope, files, tests, acceptance 1-11). Where the spec still names the all-reals `Infinity` sentinel, `rootsClaimFromSolutions`, `isPolynomialEquation` or the rule "complete = isPolynomialEquation", Global Constraints 13 and 14 win; the spec lines that change are listed in `.claude/run/2026-11-16/plans/rev/s1/spec-delta.md`.

**Plan series:** Plan 1 of 6 (S1). Plans 2-6 are written separately: S2 visual foundation, S3 the Line, S4 calculus receipts, S5 corpus and trust ledger, S6 route registry. S3 and S4 consume the exact interfaces written in each task's **Produces** block here (the `verify/index.ts` barrel, `interp.ts`, `rational.ts`, `poly.ts`, `probe.ts`, `format.ts`, `combineVerdict`, `rootsClaimFromSolveResult`, `lib/witness/messages.ts`, `useWitnessTranslator`, `VerdictSeal`, `ReceiptView`); they must not re-derive them from the spec.

## Global Constraints

These bind every task. A task that cannot meet one stops and reports.

1. **Moving tree (spec 0.3).** Fix wave C and the structure wave have landed, and another agent may still be finishing repository hygiene and the docs consolidation in parallel. Before editing any existing file, re-read it from disk; line numbers cited in this plan are anchors as of 2026-11-17, so search for the quoted text. Other files may be modified and uncommitted (`git status --short`). Stage only the files your task names, by path. Never `git add -A`, `git add .`, `git commit -a`, `git stash`, or a checkout or restore of a file you did not create.
2. **Peak-modern law.** Newest release on any channel, exact pins, no ranges, resolved live at execution time. This plan adds no dependency. If a step finds it needs one, it stops: a new dependency is added only by a step that resolves its newest version live (`pnpm.exe view <pkg> dist-tags time --json`), pins it exactly (in the `catalog:` of `pnpm-workspace.yaml` when two or more workspaces use it) and adds a line here. A plan line that names a version also says where the installed one is read (Tech Stack). Code is written at the idioms of the installed versions, grounded in `node_modules` docs and `.d.ts` files, never in memory. Every comment and doc you touch must be true to the code.
3. **Host environment and gate.** Every command runs in Git Bash from the repository root after `source .claude/run/2026-11-16/bin/env.sh` (absolute: `C:/Users/alber/Desktop/Projects/NextCalc/.claude/run/2026-11-16/bin/env.sh`; it prunes PATH, puts the `packageManager` pnpm first, sets `TURBO_UI=false` and `FORCE_COLOR=0`, and changes to the repository root). Always `pnpm.exe`, through `pnpm.exe exec ...` or `pnpm.exe --filter <pkg> exec ...`; never `pnpm run` (the host PATH is too long for cmd.exe). Paths below are repository-relative.
   - **Tests** sit beside their source (`foo.ts` + `foo.test.ts`; no `__tests__` folders). Web test helpers live in `apps/web/test/` (`setup.ts`, `renderWithIntl.tsx`, `wcag-contrast.ts`, `i18n/`), Playwright specs and helpers in `apps/web/e2e/` (`messages.ts`, `a11y-settle.ts`). All Vitest suites run from ONE root config, `vitest.config.ts` (`test.projects`, one project per package, named like the package: `@nextcalc/math-engine`, `@nextcalc/web`). Vitest globals are off: every test file imports `describe`, `it`, `expect`, `vi` from `vitest`. Run files: `pnpm.exe exec vitest run --project @nextcalc/math-engine <repo-relative paths>` (or `--project @nextcalc/web`). The package `test` script is `vitest run --root ../.. --project <name>`.
   - **math-engine typecheck** (the package's `typecheck` script, `tsc -b` over `tsconfig.src.json`, `types: []`, and `tsconfig.test.json`, `types: ["node"]`): `pnpm.exe exec tsc -b packages/math-engine`, equivalently `pnpm.exe --filter @nextcalc/math-engine exec tsc -b`. Expected: exit 0, no output. There is no engine build and no `dist`: a new subpath export is one `exports` entry pointing at source.
   - **web typecheck** (its `typecheck` script, `next typegen && tsc --noEmit`): `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`.
   - **Biome** is a root devDependency only (packages have no `lint` script; `lineWidth` is 100, `biome.json`): format and apply safe fixes with `pnpm.exe exec biome check --write <paths>`, then gate with `pnpm.exe exec biome ci --error-on-warnings <paths>` (a slice may write `biome check --error-on-warnings <paths>`, which reports the same diagnostics). After editing message files: `pnpm.exe exec biome format --write apps/web/messages`. Layering is enforced at error level: nothing outside `apps/web/app/` imports from `app/`, and `apps/web/lib/` never imports `apps/web/components/`.
   - **Full gate** (Task 19, and any task that asks for it):
     `pnpm.exe exec biome ci --error-on-warnings .`
     `pnpm.exe exec turbo run typecheck typecheck:root test build` (21 tasks)
     `MSYS_NO_PATHCONV=1 pnpm.exe exec turbo run //#coverage` (the per-package thresholds in `vitest.config.ts` are measured floors; they only go up, never lower one)
   - **e2e** (any task that changes what the web app renders): `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`, then `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh <label> <spec files>`: signed-out Chromium against a production build on port 3005 with the database unreachable by design (tests tagged `@db` are excluded). Stop first: a browser run is valid only if port 3005 was free. `e2e-run.sh` stops any server on 3005 itself (`bin/e2e-stop.ps1`, by command line, then by port) and aborts with `PORT 3005 WAS TAKEN` if another server answered; to stop one by hand, `bash .claude/run/2026-11-16/bin/e2e-serve.sh stop`. Never use `pnpm dev` or a dev server for e2e. The script prints `chromium exit <code>` and `chromium expected <n> unexpected <n> flaky <n> skipped <n> duration <n>s`; failures are listed in `.claude/run/2026-11-16/e2e/<label>/chromium-failures.txt`.
   - **Exit codes** of the installed tools: Vitest exits 1 on a failing or erroring test file and 0 when green; `tsc` 7.1 exits 2 on type errors and 0 when clean; Biome exits 1 on any error (and on warnings under `--error-on-warnings`) and 0 otherwise. Read exact `Expected:` output from the installed tool, never from memory. A command that did not start is not a result: report it as BLOCKED with its error.
4. **Branch and commits.** Branch `modernize/2026-11-16`, local commits only; implementers never push. Conventional Commits. Each commit message ends with the executing model's own `Co-Authored-By:` trailer exactly as that session's attribution reminder gives it, never a model name fixed in the plan: the commit blocks below write `Co-Authored-By: <trailer from your session's attribution reminder>` and you replace the angle-bracket text with that line. The repository has no git hooks, so a commit runs no gate: run the task's checks before committing. Commit after every green task.
5. **Tests first in every task.** Write the failing test, run it, see it fail for the stated reason, then implement. Never weaken, delete or skip an existing assertion to get green. If a test written in this plan is wrong about the mathematics, stop and report it with the counterexample; do not edit it silently.
6. **Code rules.** Zero Biome warnings in touched files. No `any`, no non-null assertions, no `@ts-ignore`, `@ts-expect-error` or `biome-ignore` without a stated reason in the same comment. The shared base `packages/tsconfig/base.json` (extended by every workspace) sets `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature` and `verbatimModuleSyntax`: index records with brackets (`params['samples']`), spread optional fields conditionally, and use `import type` for types.
7. **Backslashes.** This host's Bash heredocs collapse a doubled backslash. The code in this plan avoids backslashes on purpose (regexes use character classes such as `[0-9]` and `[.]`; a literal backslash character is `String.fromCharCode(92)`). Keep it that way in any file you write through the shell.
8. **i18n (P14).** Every user-visible string goes through next-intl. New keys exist, non-empty, in all 8 locale files `apps/web/messages/{en,ru,es,uk,de,fr,ja,zh}.json`, as real translations, not English copies. ICU argument names are identical across locales.
9. **Secrets.** Never print or copy values from `.env` files.
10. **Principles that bind this slice (spec section 2, restated).**
    - **P1** No red verdict without a witness: `fail` requires a `Witness` at the type level; `refuted` arises only from a `fail`.
    - **P2** Import fence (Task 12 pins it; see also Global Constraint 13): files under `packages/math-engine/src/verify/` import at runtime only `../parser/parser`, `../parser/ast`, `../problems/templates/seeded-rng` (`createSeededRandom`, for `probe.ts`; the one allowed import besides the parser and the AST, revision ruling 6: allowed because it is a dependency-free leaf that imports nothing, so it brings in no code from a forbidden source, not because nothing else uses it) and other `verify/` files (from `verify/fixtures/` the same targets one directory further up). `import type` is allowed from anywhere, because the compiler erases it. Never `solver/`, `symbolic/`, `cas/`, `parser/evaluator`, `equivalence/` or `trace/` at runtime. Test files are exempt. The kernels are written from the mathematical definitions; a diff that copies producer code into `verify/` is rejected (3.8).
    - **P3** A skipped probe is never a failure: an overflow or a magnitude above `1e12` is dropped; fewer than 8 clean points is skipped `insufficient-samples`; the all-reals root claim is the one place a domain error fails.
    - **P4** Honest Unverified: all-skipped obligations are `unverified`, shown as "Not checked" with the skip reason.
    - **P5** Verdicts are categorical; a Checked summary states its deciding check's method; sampling checks always carry `samples`, `lo` and `hi` in params.
    - **P6** Deterministic: the same inputs and options give a byte-identical receipt except `elapsedMs`; a budget skip may only lower a verdict.
    - **P7** Refuted is never an answer: the Solver answer slot reads "No verified answer"; the engine output appears only struck through inside the receipt; no copy action yields it.
    - **P9** Params and witness fields are plain strings or numbers: no LaTeX, no backslash, no braces.
    - **P10** Additive engine APIs: no existing exported engine signature changes.
    - **P12** Never colour alone: each seal shows an inline-SVG glyph and a word; glyphs are never text characters.
    - **P15** Claims match copy: "All real solutions" only for `complete` claims (solve's own `complete: true`, Global Constraint 14), "Solutions found" for `some`.
11. **Soundness contract (spec 2.1, restated for S1).** C1: a `fail` comes only from an exact-rational contradiction, disjoint `evalInterval` enclosures, or a structural contradiction; any sampled or float mismatch resolves to a skip, hence Unverified. C2: every Refuted witness reproduces by its route. C3: Proved only from exact rational or interval certificates; `roots.finite` certifies only `roots.wellFormed`. C4: the fixture rows are the acceptance; S1 owns rows 1-9 and 40 to 43 of the 2.1 table. Root residuals (revision rulings 30 to 32, controller rulings 21 to 24): a residual passes only within the pass tolerance 1e-9·T with no floor and no underflow in the evaluation of F, while every fail precondition and inconclusive trigger keeps the residual scale 1e-9·max(1, T); a pole is structural only when proved exactly (`nonFiniteCause` gives `unresolved` otherwise, which never fails); a null from a size cap is skipped `too-large`, never `unsupported`.
12. **Known pre-existing noise.** If a gate fails in a file this plan does not touch, record its first error line in the task report and continue; the agent finishing the tree owns it. Do not fix it here.
13. **Independence (binding ruling; overrides any note that says "reuse `solver/polynomial.ts`").** The verify core never imports, at runtime, from `solver/`, `symbolic/`, `cas/` or any module the solver uses to produce answers. It has its own interpreter (`interp.ts`), rationals (`rational.ts`) and polynomials (`poly.ts`); that duplication is the design: two implementations that must agree. The parser (`parser/parser.ts`) and the AST node types (`parser/ast.ts`) are the only shared input. The one other runtime import the verify core may make outside `verify/` is `problems/templates/seeded-rng.ts` (`createSeededRandom`, used by `probe.ts`, Task 4; revision ruling 6). It is allowed because it is a dependency-free leaf: it imports nothing, so importing it brings no code from `solver/`, `symbolic/`, `cas/` or `equivalence/` into the verify core, and a seeded PRNG carries no answer-producing logic. It is not exclusive to the verify core: on 2026-11-17 its runtime importers are `symbolic/integrate-multi.ts`, `equivalence/equivalence.ts`, `problems/templates/template-engine.ts` and the `problems/templates/index.ts` barrel (plus test files, `solver/solve.test.ts` among them); no runtime file under `solver/` imports it (`grep -rn "seeded-rng" packages/math-engine/src --include=*.ts`). The fence forbids `solver/`, `symbolic/`, `cas/` and `equivalence/` (with `parser/evaluator` and `trace/`) as sources and allow-lists this one file by path, with that reason in its comment. `solver/polynomial.ts` (the solver's exact structural polynomial extraction from wave C) is the producer's code and is never imported or copied. Task 12's `import-fence.test.ts` pins this rule.
14. **The claim is solve's own claim (binding ruling).** The panel, and every test that verifies a solver output, builds the claim from `solve()`'s result as solve states it: `solve()` returns `SolveResult = { kind: 'set'; roots; complete } | { kind: 'allReals' } | { kind: 'none' }` (`packages/math-engine/src/solver/solve.ts`, search `export type SolveResult`), and `kind` and `complete` are solve's claim, passed through `rootsClaimFromSolveResult` (Task 9) or directly (a `SolveResult` is assignable to `RootsClaim`). `verifyRoots` never trusts `complete`: completeness is established only by its own exact isolation and Sturm count. A set that solve reports with `complete: false` (for example a quartic solved by multi-start) is claimed as an incomplete set ("Solutions found"); the receipt may still prove each member. No plan line may rely on an `Infinity` sentinel, on `rootsClaimFromSolutions` or on `isPolynomialEquation`.

## Review Focus

Spec-implied inputs that no single task's tests would otherwise exercise; each line's pinning test is written in the task named (test names as the slices write them).

1. **An equation with a second free variable** (`x + a = 0` solved for `x`): every check except `roots.finite` is skipped `unsupported`, the receipt is `unverified`, never refuted (Task 9, `roots.test.ts` "a second free variable skips everything but roots.finite (Review Focus 1)").
2. **A NaN claim beside good roots** (`x^2 = 1` claimed `{1, NaN, -1}` complete): only `roots.finite` fails; the other checks treat the NaN claim as undecided and nothing throws (Task 10, "a NaN beside good roots fails only roots.finite and leaves the rest undecided (Review Focus 2)").
3. **A parse error** (`verifyRoots('x^^2 = 1', 'x', ...)`): the only check is `roots.finite` skipped `unsupported`, `readAs` is the raw text, verdict `unverified`, no throw (Task 9, "a parse error returns one skipped check and never throws (Review Focus 3)").
4. **A Sturm count at an endpoint that is itself a root** (bisection midpoints of (x-1)(x-2)(x-3) hit 2 exactly): `countRealRoots` counts the half-open interval `(lo, hi]` correctly (Task 8, "counts a root at the right end and not at the left end: (lo, hi]").
5. **A zero polynomial claimed as a set** (`x - x = 0` with claim `{1}` complete): `roots.exactIsolation` and `roots.sturmCount` are skipped `unsupported` instead of looping or dividing by zero, and no `roots.signScan` is emitted (Task 10, "the zero polynomial skips the exact kernels (Review Focus 5)").

## File structure (locked)

Every path is repository-relative. `V/` abbreviates `packages/math-engine/src/verify/`. This table lists every file the tasks create or modify (each task's **Files:** block names the same set); a file outside it is out of scope.

| File | Responsibility | Task |
|---|---|---|
| `V/types.ts` | S1 id lists, `Verdict`, `Witness`, `CheckOutcome`, `Receipt`, `VerifyOptions`, constants (3.4) | 1 |
| `V/verdict.ts` | `combineVerdict` (3.5), `skippedFrom` helper | 1 |
| `V/index.ts` | Public barrel (3.1); grows in Task 3 (`formatAst`) and Task 9 (`RootClaim`, `RootsClaim`, `claimKindLabel`, `rootsClaimFromSolveResult`, `verifyRoots`) | 1, 3, 9 |
| `V/verdict.test.ts` | `combineVerdict` table (3.5); the P1 witness sweep is appended in Task 11 | 1, 11 |
| `V/types.test.ts` | Type-level tests (witness kinds; `fail` requires a witness) | 1 |
| `packages/math-engine/package.json` | The `./verify` exports entry only (source export, `./src/verify/index.ts`) | 1 |
| `V/rational.ts` | Exact BigInt rationals (3.8) plus `exactRational`, `bitLength`, `gcdBig` | 2 |
| `V/rational.test.ts` | Field axioms, conversions, `evalRational` | 2 |
| `V/format.ts` | `formatNumber`, `formatRational`, `formatAst` (3.1); Task 12 Step 6 adds a forbidden import in one commit and reverts it in the next (net no change) | 3, 12 |
| `V/format.test.ts` | Round trip and pinned output | 3 |
| `V/probe.ts` | `probePoints`, `approxEqual`, `isClean`, `deriveSeed`, `startBudget`, `BudgetClock` (3.7) | 4 |
| `V/probe.test.ts` | Point layout, tolerance, cleanliness (2.1 row 9) | 4 |
| `V/interp.ts` | `evalReal`, `evalDual`, `compileReal`, `LOG_SEMANTICS`, `INTERP_CONSTANTS`, `containsFunction`, `Interval`, `InterpContext`, `Dual` (Task 5); `evalInterval`, `nonFiniteCause`, `nextUp`, `nextDown`, `piMultiplesIn`, `excludesZero` (Task 6); the ruling-31 pole prover, `nonFiniteCause`'s `'unresolved'` and `underflowsAnywhere` (Step A2, the amendment after Task 6) | 5, 6, A2 |
| `V/interp.test.ts` | Conventions, mathjs oracle, dual numbers, `containsFunction` (19 tests after Task 5); interval facts and containment (36 after Task 6); the prover and `underflowsAnywhere` (40 after Step A2, 43 after its fix round 1) | 5, 6, A2 |
| `V/poly.ts` | Sparse polynomials, `univariate`, `polyNearlyEqual`, `findWitnessPoint`, `polyVariables` (Task 7); `polyFromAstChecked` (its reason for a null), `sturmSequence`, `countRealRoots`, `complexHorner` (read by no verdict rule since the Task 10 Step C amendment), `polyGcd`, `rationalFunctionLimit`, the dense helpers and `STURM_*` limits (Task 8) | 7, 8 |
| `V/poly.test.ts` | Kernel tests (3.8): 23 after Task 7, 35 after Task 8, 44 after the Task 10 fix rounds (the root-disk and interval Horner kernels), 46 after its Step C amendment (the cross-multiplied disk predicates) | 7, 8, 10 |
| `V/roots.ts` | `rootsClaimFromSolveResult`, `claimKindLabel`, `readEquation`, `verifyRoots` steps 1-4 (Task 9); steps 5-7, `certifiedRoots` and `certifiedDecimal` (Task 10) | 9, 10 |
| `V/roots.test.ts` | The 3.6.1 expected-results table and the S1 rows of the 2.1 table (22 tests after Task 9, 43 after Task 10 as first planned; 74 after its fix rounds, the `verify/` directory 251; 91 after its Step C amendment and fix rounds 1 to 3, the `verify/` directory 391 with Tasks 11 to 13 landed) | 9, 10 |
| `V/fixtures/audit-2026-11-16.ts` | `MUST_REFUTE`, S1 rows (6.1) | 11 |
| `V/fixtures/receipts.ts` | `S1_FIXTURE_CALLS`: the 3.6.1 rows as call data shared by the cross-cutting tests | 11 |
| `V/fixtures/must-refute.test.ts` | Every S1 `MUST_REFUTE` row is refuted by its deciding check | 11 |
| `V/params.test.ts` | P9 | 11 |
| `V/determinism.test.ts` | P6 | 12 |
| `V/budget.test.ts` | P8 budget rule, and a budget skip never turns rule 1a's unverified into refuted (P6) | 12 |
| `V/import-fence.test.ts` | P2 and Global Constraint 13 | 12 |
| `V/roots.timing.test.ts` | Median timing (6.1) | 12 |
| `V/roots.property.test.ts` | Properties (a)-(f) (6.1) | 13 |
| `V/roots.corpus.test.ts` | Corpus guard (6.1) | 13 |
| `apps/web/messages/{en,ru,es,uk,de,fr,ja,zh}.json` | The top-level `witness` namespace in all 8 locales in one task (the parity tests need all 8 at once) | 14 |
| `apps/web/test/i18n/witness-keys.test.ts` | P5 and P14 coverage for `witness.*` | 14 |
| `apps/web/lib/witness/messages.ts` | `receiptLineMessage`, `verdictLabel`, `witnessMessage`, `assumptionMessage`, `claimMessage`, `WitnessTranslator` | 15 |
| `apps/web/lib/witness/messages.test.ts` | Mapping tests | 15 |
| `apps/web/lib/witness/use-witness-translator.ts` | `useWitnessTranslator(): WitnessTranslator` (runtime keys over next-intl's typed messages) | 15 |
| `apps/web/lib/witness/use-witness-translator.test.tsx` | Hook tests | 15 |
| `apps/web/test/i18n/glyph-coverage.test.ts` | The 4.5 code point rule | 15 |
| `apps/web/components/witness/glyphs.tsx` | `Diamond`, `Check`, `DottedRing`, `Cross`, `Tombstone` | 16 |
| `apps/web/components/witness/verdict-seal.tsx` | Functional seal (S1) | 16 |
| `apps/web/components/witness/receipt.tsx` | S1 receipt list, exported as `ReceiptView` | 16 |
| `apps/web/components/witness/verdict-seal.test.tsx` | Seal tests | 16 |
| `apps/web/components/witness/receipt.test.tsx` | Receipt tests | 16 |
| `apps/web/test/design/raw-colour-ratchet.json` | Conditional: only if S2 Task 14 (the raw-colour ratchet) has landed first, two hand-added entries for the seal and the receipt (absent on 2026-11-17) | 16 |
| `apps/web/components/calculator/solver-panel.tsx` | Equation branch, `RenderedSolution.receipt` and `claimKind`, answer slot, claim label, live region, `receiptRootsLatex` (4.3) | 17 |
| `apps/web/components/calculator/solver-panel.test.tsx` | Refuted, proved and some-claim panel tests; arrange-only input changes to the existing tests that click the copy button (assertions unchanged) | 17 |
| `apps/web/e2e/solver.spec.ts` | Proved seal e2e; the two certified-decimal regexes of the existing x^2 - 5x + 6 test | 18 |
| `packages/math-engine/src/scratch-e2e-outcome.test.ts` | Scratch probe of the e2e outcome: created, run and deleted in Task 18 Step 1, never staged or committed | 18 |
| The docs that list the math-engine subpaths or modules (today `packages/math-engine/README.md` Module Index, `README.md`, `docs/ARCHITECTURE.md`, `docs/wiki/Math-Engine.md`; located by the grep of Task 19 Step 1) | One `verify` row each; the root README's subpath count | 19 |

Not in this plan by design: the worker protocol and `ComputeManager.verify` (S3/S4), `evaluation.ts`, `graph.ts`, `calculus.ts`, `quadrature.ts`, `identity.ts` (S3/S4), the drawn seal, witness chips, sparklines, `receipt-line.tsx`, `copy-as.tsx` (S4), tokens and fonts (S2), the corpus runner and `/trust` (S5), the route registry (S6), Margin (2.1).

---

## Task 1: Verify types, `combineVerdict`, the barrel and the `./verify` export

**Files:**
- Create: `packages/math-engine/src/verify/types.ts`, `verify/verdict.ts`, `verify/index.ts`, `verify/verdict.test.ts`, `verify/types.test.ts`
- Modify: `packages/math-engine/package.json` (the `exports` map only)

**Tier:** mechanical

**Interfaces:**
- Consumes: `TraceParams` (type only) from `packages/math-engine/src/trace/step-trace.ts:112` (`Readonly<Record<string, string | number>>`). The import is `import type`, which the compiler erases, so `verify/` never loads `trace/` (whose `step-trace.ts` imports `symbolic/simplify` at runtime); P2 and ruling 1 allow type-only imports.
- Produces (used by every later task, by Plan 3 S3 and Plan 4 S4): everything in `types.ts` below, verbatim; `combineVerdict(checks, obligations): { verdict; obligations; checks }`; `skippedFrom(check, reason): CheckOutcome` (internal, not in the barrel); the barrel `@nextcalc/math-engine/verify` exporting the id lists, the types and `combineVerdict`.

Spec 3.5 writes the return type of `combineVerdict` as `{ verdict; obligations }`. Rule 1a requires the re-emitted check list, so the return type gains a third field, `checks`: the input checks with the rule-1a re-emissions applied. Every receipt stores `checks` from this return value, never its own input list.

- [ ] **Step 1: Failing tests.** Create `packages/math-engine/src/verify/types.test.ts`:

```ts
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  ASSUMPTION_IDS,
  CHECK_IDS,
  type CheckOutcome,
  DEFAULT_BUDGET_MS,
  DEFAULT_SAMPLES,
  MIN_CLEAN_SAMPLES,
  OBLIGATION_IDS,
  OPERATIONS,
  SKIP_REASONS,
  VERDICTS,
  WITNESS_KINDS,
  type Witness,
} from './types';

describe('verify/types (spec 3.4, S1 ids only)', () => {
  it('lists exactly the S1 ids', () => {
    expect(VERDICTS).toEqual(['proved', 'checked', 'unverified', 'refuted']);
    expect(OPERATIONS).toEqual([
      'solve', 'evaluate', 'graph', 'differentiate', 'integrate',
      'integrateDefinite', 'limit', 'factor', 'identity',
    ]);
    expect(OBLIGATION_IDS).toEqual([
      'roots.wellFormed', 'roots.members', 'roots.complete', 'roots.identity',
    ]);
    expect(CHECK_IDS).toEqual([
      'roots.finite', 'roots.substitute', 'roots.exactIsolation', 'roots.signScan',
      'roots.sturmCount', 'roots.allRealsProbe', 'roots.identicallyZero',
    ]);
    expect(SKIP_REASONS).toEqual([
      'insufficient-samples', 'domain-mismatch', 'budget', 'unsupported',
      'too-large', 'inconclusive', 'unstable',
    ]);
    expect(ASSUMPTION_IDS).toEqual([
      'angle.radians', 'angle.degrees', 'log.natural', 'domain.real',
      'domain.window', 'domain.common', 'precision.float64', 'constant.integration', 'claim.some',
    ]);
    expect(WITNESS_KINDS).toEqual(['point', 'bracket', 'value', 'bound']);
  });

  it('pins the numeric defaults', () => {
    expect(MIN_CLEAN_SAMPLES).toBe(8);
    expect(DEFAULT_SAMPLES).toBe(24);
    expect(DEFAULT_BUDGET_MS).toBe(40);
  });

  it('keeps Witness kinds and WITNESS_KINDS in step, and makes a fail carry a witness (P1)', () => {
    expectTypeOf<Witness['kind']>().toEqualTypeOf<(typeof WITNESS_KINDS)[number]>();
    expectTypeOf<Extract<CheckOutcome, { status: 'fail' }>['witness']>().toEqualTypeOf<Witness>();
    expectTypeOf<Extract<CheckOutcome, { status: 'pass' }>>().not.toHaveProperty('witness');
  });
});
```

Create `packages/math-engine/src/verify/verdict.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { CheckId, CheckOutcome, ObligationId, SkipReason, Strength, Witness } from './types';
import { combineVerdict } from './verdict';

const WITNESS: Witness = { kind: 'value', expected: 'a finite number', actual: 'NaN' };

function pass(checkId: CheckId, obligations: readonly ObligationId[], strength: Strength): CheckOutcome {
  return { checkId, obligations, strength, params: {}, status: 'pass' };
}
function fail(checkId: CheckId, obligations: readonly ObligationId[], strength: Strength): CheckOutcome {
  return { checkId, obligations, strength, params: { x: '1' }, samples: 12, status: 'fail', witness: WITNESS };
}
function skip(
  checkId: CheckId,
  obligations: readonly ObligationId[],
  strength: Strength,
  reason: SkipReason = 'inconclusive',
): CheckOutcome {
  return { checkId, obligations, strength, params: {}, status: 'skipped', reason };
}

const SET_COMPLETE: readonly ObligationId[] = ['roots.wellFormed', 'roots.members', 'roots.complete'];

describe('combineVerdict (spec 3.5)', () => {
  it('all exact passes give proved', () => {
    const r = combineVerdict(
      [
        pass('roots.finite', ['roots.wellFormed'], 'exact'),
        pass('roots.exactIsolation', ['roots.members'], 'exact'),
        pass('roots.sturmCount', ['roots.complete'], 'exact'),
      ],
      SET_COMPLETE,
    );
    expect(r.verdict).toBe('proved');
    expect(r.obligations.map((o) => o.verdict)).toEqual(['proved', 'proved', 'proved']);
  });

  it('an exact pass on one obligation and a numeric pass on another give checked', () => {
    const r = combineVerdict(
      [
        pass('roots.finite', ['roots.wellFormed'], 'exact'),
        pass('roots.substitute', ['roots.members'], 'numeric'),
      ],
      ['roots.wellFormed', 'roots.members'],
    );
    expect(r.verdict).toBe('checked');
    expect(r.obligations).toEqual([
      { id: 'roots.wellFormed', verdict: 'proved' },
      { id: 'roots.members', verdict: 'checked' },
    ]);
  });

  it('an obligation with only skipped checks is unverified, and so is the receipt', () => {
    const r = combineVerdict(
      [
        pass('roots.finite', ['roots.wellFormed'], 'exact'),
        skip('roots.substitute', ['roots.members'], 'numeric'),
      ],
      ['roots.wellFormed', 'roots.members'],
    );
    expect(r.verdict).toBe('unverified');
    expect(r.obligations[1]).toEqual({ id: 'roots.members', verdict: 'unverified' });
  });

  it('any fail anywhere gives refuted, even beside exact passes on other obligations', () => {
    const r = combineVerdict(
      [
        fail('roots.finite', ['roots.wellFormed'], 'exact'),
        pass('roots.exactIsolation', ['roots.members'], 'exact'),
        pass('roots.sturmCount', ['roots.complete'], 'exact'),
      ],
      SET_COMPLETE,
    );
    expect(r.verdict).toBe('refuted');
    expect(r.obligations.map((o) => o.verdict)).toEqual(['refuted', 'proved', 'proved']);
  });

  it('rule 1a: an exact pass and a numeric fail on one obligation re-emit the fail as skipped unstable', () => {
    const r = combineVerdict(
      [
        pass('roots.finite', ['roots.wellFormed'], 'exact'),
        pass('roots.sturmCount', ['roots.complete'], 'exact'),
        fail('roots.signScan', ['roots.complete'], 'numeric'),
      ],
      ['roots.wellFormed', 'roots.complete'],
    );
    expect(r.verdict).toBe('unverified');
    expect(r.obligations[1]).toEqual({ id: 'roots.complete', verdict: 'unverified' });
    expect(r.checks[2]).toEqual({
      checkId: 'roots.signScan',
      obligations: ['roots.complete'],
      strength: 'numeric',
      params: { x: '1' },
      samples: 12,
      status: 'skipped',
      reason: 'unstable',
    });
    expect(r.checks.slice(0, 2)).toEqual([
      pass('roots.finite', ['roots.wellFormed'], 'exact'),
      pass('roots.sturmCount', ['roots.complete'], 'exact'),
    ]);
  });

  it('an exact fail beside an exact pass on one obligation stays refuted', () => {
    const r = combineVerdict(
      [
        pass('roots.exactIsolation', ['roots.members'], 'exact'),
        fail('roots.sturmCount', ['roots.members'], 'exact'),
      ],
      ['roots.members'],
    );
    expect(r.verdict).toBe('refuted');
  });

  it('a numeric fail with no exact pass on its obligation refutes', () => {
    const r = combineVerdict([fail('roots.substitute', ['roots.members'], 'numeric')], ['roots.members']);
    expect(r.verdict).toBe('refuted');
    expect(r.checks[0]?.status).toBe('fail');
  });

  it('empty checks give unverified', () => {
    expect(combineVerdict([], ['roots.wellFormed']).verdict).toBe('unverified');
    expect(combineVerdict([], []).verdict).toBe('unverified');
  });

  it('a check whose obligations list is empty never decides anything', () => {
    const r = combineVerdict(
      [pass('roots.finite', [], 'exact'), skip('roots.substitute', ['roots.members'], 'numeric')],
      ['roots.members'],
    );
    expect(r.verdict).toBe('unverified');
  });
});
```

- [ ] **Step 2: Run, expect RED.** Every command in this plan runs from the repository root in Git Bash after `source .claude/run/2026-11-16/bin/env.sh` (it prunes PATH and puts the pinned pnpm first).
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/types.test.ts packages/math-engine/src/verify/verdict.test.ts`
  Expected: FAIL (exit 1), `Test Files  2 failed (2)`, `Tests  no tests`; the suites error with `Error: Cannot find module './types' imported from .../src/verify/types.test.ts` and `Error: Cannot find module './verdict' imported from .../src/verify/verdict.test.ts` (Vitest 5.1.0 wording; `verdict.test.ts` imports `./types` as types only, which is erased, so its first runtime failure is `./verdict`).

- [ ] **Step 3: Implement `types.ts`.** Create `packages/math-engine/src/verify/types.ts`:

```ts
/**
 * Exported types and id lists of the verify layer (spec 3.4). Each list holds the ids of the slices
 * that have shipped; a later slice appends its own ids, never earlier, so each slice's i18n coverage
 * test covers exactly what that slice ships.
 */
import type { TraceParams } from '../trace/step-trace'; // type-only, allowed by the import fence (P2)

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
] as const;
export type ObligationId = (typeof OBLIGATION_IDS)[number];

export const CHECK_IDS = [
  // S1
  'roots.finite', 'roots.substitute', 'roots.exactIsolation', 'roots.signScan',
  'roots.sturmCount', 'roots.allRealsProbe', 'roots.identicallyZero',
] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export const SKIP_REASONS = [
  'insufficient-samples', // fewer than MIN_CLEAN_SAMPLES clean probe points
  'domain-mismatch', // an equality claim whose sides are defined on different probe points (3.7)
  'budget', // budgetMs was exhausted before this check ran
  'unsupported', // the method does not apply (e.g. non-polynomial input to an exact check)
  'too-large', // degree or coefficient size beyond the exact kernel's limits (3.8)
  'inconclusive', // the method ran and could neither pass nor fail
  'unstable', // two refinements of one numeric method disagree with each other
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

export const WITNESS_KINDS = ['point', 'bracket', 'value', 'bound'] as const;

/** Evidence that a claim is false. Every field is a plain, pre-formatted value (P9). */
export type Witness =
  | {
      /** The claim fails at this point: re-evaluate both sides there. */
      readonly kind: 'point';
      readonly at: Readonly<Record<string, number>>;
      readonly expected: string;
      readonly actual: string;
    }
  | {
      /** A root lies strictly inside (lo, hi) and no claim does. */
      readonly kind: 'bracket';
      readonly variable: string;
      readonly lo: number;
      readonly hi: number;
      readonly fLo: string;
      readonly fHi: string;
    }
  | {
      /** The claim is wrong as a value, independent of any point (a NaN root, a wrong count). */
      readonly kind: 'value';
      readonly expected: string;
      readonly actual: string;
    }
  | {
      /** Interval enclosures contradict the claim (3.6.3; produced from S4 on). */
      readonly kind: 'bound';
      readonly samples: number;
      readonly min: string;
      readonly max: string;
      readonly claim: string;
    };

interface CheckBase {
  readonly checkId: CheckId;
  readonly obligations: readonly ObligationId[]; // what a pass discharges
  readonly strength: Strength;
  readonly params: TraceParams; // ICU arguments for witness.checks.<checkId>.line and .fail
  readonly samples?: number; // clean probe count; numeric checks only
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
    /** The certified decimal to display; null when the receipt is not proved or roots.exactIsolation found no bracket for this claim. */
    readonly decimal: string | null;
    /** The claim's multiplicity when it equals the certified one; null (show none) otherwise, and whenever roots.exactIsolation did not pass for this claim. */
    readonly multiplicity: number | null;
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

- [ ] **Step 4: Implement `verdict.ts`.** Create `packages/math-engine/src/verify/verdict.ts`:

```ts
/**
 * combineVerdict (spec 3.5): the only place verdicts are computed.
 */
import type { CheckOutcome, ObligationId, ObligationOutcome, SkipReason, Verdict } from './types';

/** Re-emit `check` as skipped with `reason`, keeping id, obligations, strength, params, samples and evidence. */
export function skippedFrom(check: CheckOutcome, reason: SkipReason): CheckOutcome {
  return {
    checkId: check.checkId,
    obligations: check.obligations,
    strength: check.strength,
    params: check.params,
    ...(check.samples === undefined ? {} : { samples: check.samples }),
    ...(check.evidence === undefined ? {} : { evidence: check.evidence }),
    status: 'skipped',
    reason,
  };
}

const RANK: Readonly<Record<Exclude<Verdict, 'refuted'>, number>> = {
  proved: 2,
  checked: 1,
  unverified: 0,
};

export function combineVerdict(
  checks: readonly CheckOutcome[],
  obligations: readonly ObligationId[],
): {
  readonly verdict: Verdict;
  readonly obligations: readonly ObligationOutcome[];
  readonly checks: readonly CheckOutcome[];
} {
  const hasExactPass = (id: ObligationId): boolean =>
    checks.some((c) => c.status === 'pass' && c.strength === 'exact' && c.obligations.includes(id));

  // Rule 1a: a numeric fail on an obligation that also has an exact pass is re-emitted as skipped
  // `unstable`, and that obligation becomes unverified.
  const disputed = new Set<ObligationId>();
  const settled = checks.map((c) => {
    if (c.status !== 'fail' || c.strength !== 'numeric') return c;
    const shadowed = c.obligations.filter(hasExactPass);
    if (shadowed.length === 0) return c;
    for (const id of shadowed) disputed.add(id);
    return skippedFrom(c, 'unstable');
  });

  const outcomes = obligations.map((id): ObligationOutcome => {
    const covering = settled.filter((c) => c.obligations.includes(id));
    if (covering.some((c) => c.status === 'fail')) return { id, verdict: 'refuted' };
    if (disputed.has(id)) return { id, verdict: 'unverified' };
    if (covering.some((c) => c.status === 'pass' && c.strength === 'exact')) {
      return { id, verdict: 'proved' };
    }
    if (covering.some((c) => c.status === 'pass')) return { id, verdict: 'checked' };
    return { id, verdict: 'unverified' };
  });

  if (outcomes.some((o) => o.verdict === 'refuted')) {
    return { verdict: 'refuted', obligations: outcomes, checks: settled };
  }
  let verdict: Exclude<Verdict, 'refuted'> = outcomes.length === 0 ? 'unverified' : 'proved';
  for (const o of outcomes) {
    if (o.verdict !== 'refuted' && RANK[o.verdict] < RANK[verdict]) verdict = o.verdict;
  }
  return { verdict, obligations: outcomes, checks: settled };
}
```

- [ ] **Step 5: The barrel.** Create `packages/math-engine/src/verify/index.ts`:

```ts
/**
 * @nextcalc/math-engine/verify: independent checks of engine results (spec section 3).
 * Not re-exported from the package root (see the tree-shaking note in src/index.ts). Each name
 * lands with the slice that adds it; nothing else is exported from here (spec 3.1).
 */
export type {
  AngleUnit,
  Assumption,
  AssumptionId,
  CheckId,
  CheckOutcome,
  ObligationId,
  ObligationOutcome,
  Operation,
  Receipt,
  SkipReason,
  Strength,
  Verdict,
  VerifyOptions,
  Witness,
} from './types';
export {
  ASSUMPTION_IDS,
  CHECK_IDS,
  OBLIGATION_IDS,
  OPERATIONS,
  SKIP_REASONS,
  VERDICTS,
  WITNESS_KINDS,
} from './types';
export { combineVerdict } from './verdict';
```

- [ ] **Step 6: The export entry.** Re-read `packages/math-engine/package.json` (another wave may have changed it since this plan was written). Internal packages are consumed from source, so the entry points at `./src/verify/index.ts` like every other subpath; there is no build step. Add this entry to `exports` directly after the `"./trace"` entry (today the last one, so add a comma after the `"./trace"` object's closing brace), in the same multi-line shape as its neighbours (spec 3.1). Do not touch any other field and do not add `./verify` to `src/index.ts`.

```json
    "./verify": {
      "types": "./src/verify/index.ts",
      "default": "./src/verify/index.ts"
    }
```

- [ ] **Step 7: Verify and commit.**
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/types.test.ts packages/math-engine/src/verify/verdict.test.ts`
  Expected: PASS (exit 0), `Test Files  2 passed (2)`, `Tests  12 passed (12)` (types 3, verdict 9).
  Run: `pnpm.exe exec tsc -b packages/math-engine`
  Expected: exit 0, no output. This is the package's own `typecheck` script (`tsc -b` over `tsconfig.src.json` and `tsconfig.test.json`); the test project checks the `expectTypeOf` assertions. A type error exits 2 (TypeScript 7.1 dev). `tsc --noEmit` at the package root checks nothing: `tsconfig.json` is a solution file with `"files": []`.
  Run: `pnpm.exe exec biome check --write packages/math-engine/src/verify packages/math-engine/package.json`, then `pnpm.exe exec biome check --error-on-warnings packages/math-engine/src/verify packages/math-engine/package.json`
  Expected: the first reflows the id lists and the long test helpers into Biome's 100-column format (formatting only; the plan's code has no lint diagnostic); the second prints `Checked 6 files in <n>ms. No fixes applied.` and exits 0. Biome is a root devDependency, so it runs from the root, not through `--filter`.

```bash
git add packages/math-engine/src/verify/types.ts packages/math-engine/src/verify/verdict.ts packages/math-engine/src/verify/index.ts packages/math-engine/src/verify/types.test.ts packages/math-engine/src/verify/verdict.test.ts packages/math-engine/package.json
git diff --cached packages/math-engine/package.json
```

Expected: one hunk, the `./verify` entry in `exports`. If it shows any other hunk (uncommitted edits from another agent), run `git restore --staged packages/math-engine/package.json`, commit the other five files with the block below, and report the overlap to the controller.

```bash
git commit -F - <<'MSG'
feat(math-engine): add verify types, combineVerdict and the ./verify export

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 2: Exact rationals (`rational.ts`)

**Files:**
- Create: `packages/math-engine/src/verify/rational.ts`, `packages/math-engine/src/verify/rational.test.ts`

**Tier:** mechanical

**Interfaces:**
- Consumes: `ExpressionNode` (type), `isConstantNode`, `isOperatorNode`, `isSymbolNode`, `isUnaryOperatorNode` from `../parser/ast` (runtime import allowed by P2); `parse` from `../parser/parser` (tests only). The parser flattens parentheses (`parser.ts:97-99`) and `NodeType` has no `ParenthesisNode` (`ast.ts:20-30`; `ast.test.ts` asserts it is an unknown node type), so no verify module unwraps parentheses. `ConstantNode.value` is `number | bigint | string` (`ast.ts:62`).
- Produces (used by Tasks 3, 6, 7, 8, 9, 10 and Plan 3/4 `value.exactRational`, `limit.rational`): the 3.8 signatures verbatim, plus three additive helpers:

```ts
export interface Rational { readonly n: bigint; readonly d: bigint } // d > 0 and gcd(n, d) = 1
export function rat(n: bigint, d?: bigint): Rational;               // throws RangeError on d = 0
export function add(a: Rational, b: Rational): Rational;
export function sub(a: Rational, b: Rational): Rational;
export function mul(a: Rational, b: Rational): Rational;
export function div(a: Rational, b: Rational): Rational | null;    // null on division by zero
export function powInt(a: Rational, e: number): Rational | null;   // integer e, abs(e) <= 64
export function cmp(a: Rational, b: Rational): -1 | 0 | 1;
export function toNumber(a: Rational): number;                     // within 1 ulp
export function rationalFromNumber(x: number): Rational | null;    // the exact value of String(x)
export function evalRational(ast: ExpressionNode, vars: Readonly<Record<string, Rational>>): Rational | null;
// additive (not in the barrel):
export function exactRational(x: number): Rational | null;         // the exact binary value of the float x
export function bitLength(x: bigint): number;                      // bits of abs(x); 0 for 0
export function gcdBig(a: bigint, b: bigint): bigint;              // non-negative gcd
```

`rationalFromNumber` reads what the user typed (3.8): `0.1` becomes exactly 1/10, and a computed `0.1 + 0.2` becomes the exact decimal `0.30000000000000004`. `exactRational` is the float's binary value; Task 6 needs it to compare a float with multiples of pi without the shortest-decimal rounding.

- [ ] **Step 1: Confirm the fast-check API.** Read the installed version with `node -p "require('./packages/math-engine/node_modules/fast-check/package.json').version"` (the pin is the `fast-check` line of the `catalog:` in `pnpm-workspace.yaml`; 4.10.2 when this plan was revised). Run `grep -nE "declare function (bigInt|double|integer)[(]" packages/math-engine/node_modules/fast-check/lib/fast-check.d.ts | head` and `grep -c "bigInt, boolean" packages/math-engine/node_modules/fast-check/lib/fast-check.d.ts`. Expected (4.10.2): overloads of `bigInt` (lines 1665-1693; declared `declare function bigInt` and exported through the `export { ... }` list), `double` (2027) and `integer` (2198) from the first command, and `1` from the second. If `bigInt` is missing in the installed version, build the numerator as `fc.integer({ min: -1e9, max: 1e9 }).map(BigInt)` and the denominator as `fc.integer({ min: 1, max: 1e9 }).map(BigInt)` (never 0: `rat(n, 0n)` throws), and say so in the report.

- [ ] **Step 2: Failing tests.** Create `packages/math-engine/src/verify/rational.test.ts`:

```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser';
import {
  add,
  bitLength,
  cmp,
  div,
  evalRational,
  exactRational,
  mul,
  powInt,
  type Rational,
  rat,
  rationalFromNumber,
  sub,
  toNumber,
} from './rational';

const rational = fc
  .tuple(fc.bigInt({ min: -(10n ** 12n), max: 10n ** 12n }), fc.bigInt({ min: 1n, max: 10n ** 12n }))
  .map(([n, d]) => rat(n, d));
const eq = (a: Rational, b: Rational): boolean => cmp(a, b) === 0;

describe('rat', () => {
  it('normalises sign and gcd', () => {
    expect(rat(2n, -4n)).toEqual({ n: -1n, d: 2n });
    expect(rat(0n, 5n)).toEqual({ n: 0n, d: 1n });
    expect(rat(6n)).toEqual({ n: 6n, d: 1n });
    expect(() => rat(1n, 0n)).toThrow(RangeError);
  });
});

describe('field axioms (fast-check)', () => {
  it('add and mul are commutative and associative, mul distributes over add', () => {
    fc.assert(
      fc.property(rational, rational, rational, (a, b, c) => {
        expect(eq(add(a, b), add(b, a))).toBe(true);
        expect(eq(mul(a, b), mul(b, a))).toBe(true);
        expect(eq(add(add(a, b), c), add(a, add(b, c)))).toBe(true);
        expect(eq(mul(mul(a, b), c), mul(a, mul(b, c)))).toBe(true);
        expect(eq(mul(a, add(b, c)), add(mul(a, b), mul(a, c)))).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it('identities, inverses and the order', () => {
    fc.assert(
      fc.property(rational, rational, (a, b) => {
        expect(eq(sub(a, a), rat(0n))).toBe(true);
        expect(eq(mul(a, rat(1n)), a)).toBe(true);
        const q = div(mul(a, b), b);
        if (b.n === 0n) expect(q).toBeNull();
        else expect(q !== null && eq(q, a)).toBe(true);
        expect(cmp(a, b) + cmp(b, a)).toBe(0);
        expect(cmp(add(a, rat(1n)), a)).toBe(1);
      }),
      { numRuns: 500 },
    );
  });
});

describe('powInt', () => {
  it('handles negative, zero and out-of-range exponents', () => {
    expect(powInt(rat(2n), -2)).toEqual({ n: 1n, d: 4n });
    expect(powInt(rat(-3n, 2n), 3)).toEqual({ n: -27n, d: 8n });
    expect(powInt(rat(0n), 0)).toEqual({ n: 1n, d: 1n });
    expect(powInt(rat(0n), -1)).toBeNull();
    expect(powInt(rat(2n), 65)).toBeNull();
    expect(powInt(rat(2n), 1.5)).toBeNull();
  });
});

describe('conversions', () => {
  it('rationalFromNumber reads the shortest decimal', () => {
    expect(rationalFromNumber(0.1)).toEqual({ n: 1n, d: 10n });
    const sum = rationalFromNumber(0.1 + 0.2);
    expect(sum !== null && eq(sum, rat(30000000000000004n, 10n ** 17n))).toBe(true);
    expect(rationalFromNumber(1e-10)).toEqual({ n: 1n, d: 10n ** 10n });
    expect(rationalFromNumber(-2.5e21)).toEqual({ n: -25n * 10n ** 20n, d: 1n });
    expect(rationalFromNumber(-0)).toEqual({ n: 0n, d: 1n });
    expect(rationalFromNumber(Number.NaN)).toBeNull();
    expect(rationalFromNumber(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('exactRational reads the binary value', () => {
    expect(exactRational(0.1)).toEqual({ n: 3602879701896397n, d: 2n ** 55n });
    expect(exactRational(Number.MIN_VALUE)).toEqual({ n: 1n, d: 2n ** 1074n });
    expect(exactRational(-3)).toEqual({ n: -3n, d: 1n });
    expect(exactRational(Number.NaN)).toBeNull();
  });

  it('toNumber round-trips every float through exactRational', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (x) => {
        const r = exactRational(x);
        expect(r).not.toBeNull();
        if (r !== null) expect(Object.is(toNumber(r), x === 0 ? 0 : x)).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });

  it('toNumber is correct for huge and tiny quotients', () => {
    expect(toNumber(rat(1n, 3n))).toBe(1 / 3);
    expect(toNumber(rat(-(10n ** 400n), 3n * 10n ** 399n))).toBe(-10 / 3);
    expect(toNumber(rat(1n, 10n ** 400n))).toBe(0);
    expect(toNumber(rat(10n ** 400n))).toBe(Number.POSITIVE_INFINITY);
  });

  it('bitLength', () => {
    expect(bitLength(0n)).toBe(0);
    expect(bitLength(-8n)).toBe(4);
    expect(bitLength(2n ** 4096n)).toBe(4097);
  });
});

describe('evalRational', () => {
  const ev = (s: string, vars: Readonly<Record<string, Rational>> = {}) => evalRational(parse(s), vars);

  it('folds rational arithmetic exactly', () => {
    expect(ev('(10^16 + 1) - 10^16')).toEqual({ n: 1n, d: 1n });
    expect(ev('0.1 + 0.2')).toEqual({ n: 3n, d: 10n });
    expect(ev('7/2')).toEqual({ n: 7n, d: 2n });
    expect(ev('2^-3')).toEqual({ n: 1n, d: 8n });
    expect(ev('10^-10')).toEqual({ n: 1n, d: 10n ** 10n });
    expect(ev('-(3 - 5)')).toEqual({ n: 2n, d: 1n });
    expect(ev('x^2 + 1', { x: rat(1n, 2n) })).toEqual({ n: 5n, d: 4n });
  });

  it('returns null outside rational arithmetic', () => {
    expect(ev('1/0')).toBeNull();
    expect(ev('pi')).toBeNull();
    expect(ev('e')).toBeNull();
    expect(ev('sin(1)')).toBeNull();
    expect(ev('2^0.5')).toBeNull();
    expect(ev('2^65')).toBeNull();
    expect(ev('5 % 3')).toBeNull();
    expect(ev('x')).toBeNull();
    expect(ev('constructor')).toBeNull();
  });

  it('keeps a 4096-bit power', () => {
    expect(ev('(2^64)^64')).toEqual({ n: 2n ** 4096n, d: 1n });
  });

  it('returns null for a power beyond 8192 bits', () => {
    expect(ev('((2^64)^64)^64')).toBeNull();
  });

  it('returns null, without throwing, for a tower of powers', () => {
    expect(ev('((((2^64)^64)^64)^64)^64')).toBeNull();
  });

  it('returns null, fast, for a quotient of huge operands', () => {
    expect(ev('(((3^64)^64)^64+1)/(((2^64)^64)^64+1)')).toBeNull();
  });
});
```

- [ ] **Step 3: Run, expect RED.**
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/rational.test.ts`
  Expected: FAIL (exit 1), `Test Files  1 failed (1)`, `Error: Cannot find module './rational' imported from .../src/verify/rational.test.ts`.

- [ ] **Step 4: Implement.** Create `packages/math-engine/src/verify/rational.ts`:

```ts
/**
 * Exact BigInt rationals (spec 3.8). Written from the definitions; no producer code.
 */
import type { ExpressionNode } from '../parser/ast';
import { isConstantNode, isOperatorNode, isSymbolNode, isUnaryOperatorNode } from '../parser/ast';

export interface Rational {
  readonly n: bigint;
  readonly d: bigint;
}

function absBig(a: bigint): bigint {
  return a < 0n ? -a : a;
}

/** Non-negative gcd; gcdBig(0, 0) is 0. */
export function gcdBig(a: bigint, b: bigint): bigint {
  let x = absBig(a);
  let y = absBig(b);
  while (y !== 0n) {
    const r = x % y;
    x = y;
    y = r;
  }
  return x;
}

/** Bits of abs(x); 0 for 0. */
export function bitLength(x: bigint): number {
  const v = absBig(x);
  return v === 0n ? 0 : v.toString(2).length;
}

export function rat(n: bigint, d = 1n): Rational {
  if (d === 0n) throw new RangeError('rat: zero denominator');
  const sign = d < 0n ? -1n : 1n;
  const g = gcdBig(n, d);
  return { n: (sign * n) / g, d: (sign * d) / g };
}

export function add(a: Rational, b: Rational): Rational {
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function sub(a: Rational, b: Rational): Rational {
  return rat(a.n * b.d - b.n * a.d, a.d * b.d);
}

export function mul(a: Rational, b: Rational): Rational {
  return rat(a.n * b.n, a.d * b.d);
}

export function div(a: Rational, b: Rational): Rational | null {
  if (b.n === 0n) return null;
  return rat(a.n * b.d, a.d * b.n);
}

export function powInt(a: Rational, e: number): Rational | null {
  if (!Number.isInteger(e) || Math.abs(e) > 64) return null;
  if (e < 0) {
    if (a.n === 0n) return null;
    const k = BigInt(-e);
    return rat(a.d ** k, a.n ** k);
  }
  const k = BigInt(e);
  return rat(a.n ** k, a.d ** k);
}

export function cmp(a: Rational, b: Rational): -1 | 0 | 1 {
  const s = a.n * b.d - b.n * a.d;
  return s < 0n ? -1 : s > 0n ? 1 : 0;
}

/** Multiply by 2^k without overflowing the intermediate power. */
function scalePow2(x: number, k: number): number {
  let v = x;
  let e = k;
  while (e > 1000) {
    v *= 2 ** 1000;
    e -= 1000;
  }
  while (e < -1000) {
    v *= 2 ** -1000;
    e += 1000;
  }
  return v * 2 ** e;
}

/** Within 1 ulp: the integer quotient carries at least 66 bits and is rounded to a float once (twice when the result is subnormal). */
export function toNumber(a: Rational): number {
  if (a.n === 0n) return 0;
  const num = absBig(a.n);
  const shift = 66 - (bitLength(num) - bitLength(a.d));
  const q = shift >= 0 ? (num << BigInt(shift)) / a.d : num / (a.d << BigInt(-shift));
  const value = scalePow2(Number(q), -shift);
  return a.n < 0n ? -value : value;
}

const DECIMAL = /^(-?)([0-9]+)(?:[.]([0-9]+))?(?:e([-+]?[0-9]+))?$/;

/** The exact value of x's shortest round-trip decimal (String(x)): 0.1 is 1/10. null if not finite. */
export function rationalFromNumber(x: number): Rational | null {
  if (!Number.isFinite(x)) return null;
  const m = DECIMAL.exec(String(x));
  if (m === null) return null;
  const sign = m[1] === '-' ? -1n : 1n;
  const intPart = m[2] ?? '0';
  const fracPart = m[3] ?? '';
  const exponent = Number(m[4] ?? '0');
  const digits = sign * BigInt(intPart + fracPart);
  const scale = fracPart.length - exponent;
  return scale >= 0 ? rat(digits, 10n ** BigInt(scale)) : rat(digits * 10n ** BigInt(-scale));
}

/** The exact binary value of the float x. null if not finite. */
export function exactRational(x: number): Rational | null {
  if (!Number.isFinite(x)) return null;
  if (x === 0) return rat(0n);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const sign = bits >> 63n === 1n ? -1n : 1n;
  const biased = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & 0xfffffffffffffn;
  const mantissa = biased === 0 ? fraction : fraction | 0x10000000000000n;
  const e = (biased === 0 ? 1 : biased) - 1075; // x = mantissa * 2^e
  return e >= 0 ? rat(sign * (mantissa << BigInt(e))) : rat(sign * mantissa, 1n << BigInt(-e));
}

function ownRational(vars: Readonly<Record<string, Rational>>, name: string): Rational | null {
  return Object.hasOwn(vars, name) ? (vars[name] ?? null) : null;
}

/** Largest numerator or denominator evalRational builds, in bits; beyond it the fold is null.
 *  Euclid's gcd is quadratic: 16k-bit products cost about 17 ms on V8. */
const EVAL_MAX_BITS = 8192;
const tooBig = (r: Rational): boolean =>
  bitLength(r.n) > EVAL_MAX_BITS || bitLength(r.d) > EVAL_MAX_BITS;

/**
 * Rational arithmetic only: numbers, + - * /, unary minus and plus, integer powers with abs(e) <= 64,
 * and results of at most 8192 bits (a larger numerator or denominator gives null).
 */
export function evalRational(
  ast: ExpressionNode,
  vars: Readonly<Record<string, Rational>>,
): Rational | null {
  // The parser flattens parentheses, so there is no parenthesis node to unwrap.
  if (isConstantNode(ast)) {
    const v = ast.value;
    if (typeof v === 'bigint') return rat(v);
    if (typeof v === 'number') return rationalFromNumber(v);
    return v.trim() === '' ? null : rationalFromNumber(Number(v));
  }
  if (isSymbolNode(ast)) return ownRational(vars, ast.name);
  if (isUnaryOperatorNode(ast)) {
    const inner = evalRational(ast.args[0], vars);
    if (inner === null) return null;
    return ast.op === '-' ? rat(-inner.n, inner.d) : inner;
  }
  if (isOperatorNode(ast)) {
    const left = evalRational(ast.args[0], vars);
    if (left === null) return null;
    const right = evalRational(ast.args[1], vars);
    if (right === null) return null;
    let result: Rational | null = null;
    switch (ast.op) {
      case '+':
        result = add(left, right);
        break;
      case '-':
        result = sub(left, right);
        break;
      case '*':
        result = mul(left, right);
        break;
      case '/':
        result = div(left, right);
        break;
      case '^': {
        if (right.d !== 1n || absBig(right.n) > 64n) return null;
        const e = Number(right.n);
        // x < 2^b implies x^e < 2^(e*b): the size is decided before any power is built.
        if (Math.abs(e) * Math.max(bitLength(left.n), bitLength(left.d)) > EVAL_MAX_BITS)
          return null;
        result = powInt(left, e);
        break;
      }
      case '%':
        return null;
    }
    return result !== null && tooBig(result) ? null : result;
  }
  return null;
}
```

- [ ] **Step 5: Verify and commit.**
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/rational.test.ts`
  Expected: PASS (exit 0), `Tests  15 passed (15)`.
  Run: `pnpm.exe exec tsc -b packages/math-engine`
  Expected: exit 0, no output.
  Run: `pnpm.exe exec biome check --write packages/math-engine/src/verify`, then `pnpm.exe exec biome check --error-on-warnings packages/math-engine/src/verify`
  Expected: the first wraps the long `fc.tuple(...)` and `ev` lines of `rational.test.ts` (formatting only); the second prints `Checked 7 files in <n>ms. No fixes applied.` and exits 0.

```bash
git add packages/math-engine/src/verify/rational.ts packages/math-engine/src/verify/rational.test.ts
git commit -F - <<'MSG'
feat(math-engine): add exact BigInt rationals for the verify kernels

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 3: Plain-text formatting (`format.ts`)

**Files:**
- Create: `packages/math-engine/src/verify/format.ts`, `packages/math-engine/src/verify/format.test.ts`
- Modify: `packages/math-engine/src/verify/index.ts` (add `formatAst`)

**Tier:** mechanical

**Interfaces:**
- Consumes: `Rational` (Task 2), `rat` (Task 2, tests only); `ExpressionNode` (type) and the guards `isConstantNode`, `isFunctionNode`, `isOperatorNode`, `isRelationalNode`, `isSymbolNode`, `isUnaryOperatorNode` from `../parser/ast` (no `NodeType`: the parser flattens parentheses, see Task 2); `parse(expression: string): ExpressionNode` (`parser.ts:75`) and `parseRelationSystem(expression: string): RelationalNode[]` (`parser.ts:387`) from `../parser/parser` (tests only).
- Produces (used by Tasks 4, 9, 10, 11 and Plans 3/4):

```ts
export function formatNumber(x: number): string;      // String(x), with -0 printed as '0'
export function formatRational(r: Rational): string;  // '7/2', '-3'
export function formatAst(node: ExpressionNode): string; // plain text, minimal parentheses (3.1); in the barrel
```

Spec 3.1: `formatAst` prints minimal parentheses by precedence, `^` right-associative, `name(args)` for calls, `formatNumber` for constants. Precedences: `+ -` 1, `* / %` 2, unary `- +` 3, `^` 4, atoms 5. Spacing: `+`, `-` and `%` with one space on each side, `*`, `/` and `^` without spaces, `, ` between call arguments, ` = ` (or the relation operator) between the sides of a relation. Because seeds depend on this output (3.7), the table below pins it; a change to it is a change to every seed.

- [ ] **Step 1: Failing tests.** Create `packages/math-engine/src/verify/format.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { ExpressionNode } from '../parser/ast';
import { parse, parseRelationSystem } from '../parser/parser';
import { formatAst, formatNumber, formatRational } from './format';
import { rat } from './rational';

const read = (s: string): ExpressionNode => {
  if (s.includes('=')) {
    const [relation] = parseRelationSystem(s);
    if (relation === undefined) throw new Error(`no relation in ${s}`);
    return relation;
  }
  return parse(s);
};

/** Input, then the pinned formatAst output. Seeds depend on these strings (spec 3.7). */
const PINNED: ReadonlyArray<readonly [string, string]> = [
  ['x^3 - 3x^2 + 2x', 'x^3 - 3*x^2 + 2*x'],
  ['x^3 - 3x^2 + 2x = 0', 'x^3 - 3*x^2 + 2*x = 0'],
  ['x^3 - 4x^2 + 5x - 2 = 0', 'x^3 - 4*x^2 + 5*x - 2 = 0'],
  ['x^4 + 21x^3 + 165x^2 + 575x + 750 = 0', 'x^4 + 21*x^3 + 165*x^2 + 575*x + 750 = 0'],
  ['sqrt(x)^2 = x', 'sqrt(x)^2 = x'],
  ['sin((x + 10^11) - 10^11) = sin(x)', 'sin(x + 10^11 - 10^11) = sin(x)'],
  ['(x-2)(x-3) = 0', '(x - 2)*(x - 3) = 0'],
  ['(x - 2.00052)^3 = 0', '(x - 2.00052)^3 = 0'],
  ['x^2 + 1e-10 = 0', 'x^2 + 1e-10 = 0'],
  ['1/(x - 0.005) = 0', '1/(x - 0.005) = 0'],
  ['e^x = -1', 'e^x = -1'],
  ['-(x + 1)', '-(x + 1)'],
  ['(-x)^2', '(-x)^2'],
  ['-x^2', '-x^2'],
  ['x^-2', 'x^(-2)'],
  ['a - (b - c)', 'a - (b - c)'],
  ['a / (b * c)', 'a/(b*c)'],
  ['2^3^2', '2^3^2'],
  ['(2^3)^2', '(2^3)^2'],
  ['log(x, 2)', 'ln(x)/ln(2)'],
  ['tan(x) = 0', 'tan(x) = 0'],
  ['"-2"^2', '"-2"^2'],
  ['"3" + x', '"3" + x'],
];

describe('formatAst (spec 3.1)', () => {
  it.each(PINNED)('pins the output for %s', (input, expected) => {
    expect(formatAst(read(input))).toBe(expected);
  });

  it.each(PINNED)('round-trips %s structurally', (input) => {
    const ast = read(input);
    expect(read(formatAst(ast))).toEqual(ast);
  });
});

describe('formatAst nested relations', () => {
  it('keeps the grouping of a relation inside a relation', () => {
    const relations = parseRelationSystem('(a == b) == c');
    expect(relations).toHaveLength(1);
    const [relation] = relations;
    if (relation === undefined) throw new Error('no relation');
    expect(parseRelationSystem(formatAst(relation))).toEqual(relations);
  });
});

describe('formatNumber and formatRational (P9)', () => {
  it('prints plain shortest decimals', () => {
    expect(formatNumber(-0)).toBe('0');
    expect(formatNumber(1e-10)).toBe('1e-10');
    expect(formatNumber(16331239353195370)).toBe('16331239353195370');
    expect(formatNumber(0.1 + 0.2)).toBe('0.30000000000000004');
    expect(formatNumber(Number.NaN)).toBe('NaN');
    expect(formatNumber(Number.NEGATIVE_INFINITY)).toBe('-Infinity');
  });

  it('prints fractions with a slash', () => {
    expect(formatRational(rat(-7n, 2n))).toBe('-7/2');
    expect(formatRational(rat(3n))).toBe('3');
  });
});
```

- [ ] **Step 2: Run, expect RED.**
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/format.test.ts`
  Expected: FAIL (exit 1), `Test Files  1 failed (1)`, `Error: Cannot find module './format' imported from .../src/verify/format.test.ts`.

- [ ] **Step 3: Implement.** Create `packages/math-engine/src/verify/format.ts`:

```ts
/**
 * Plain-text formatting for receipts (spec 3.1, P9). Own code: not formatTraceNumber, astToString or
 * astToLatex, which live behind the import fence.
 */
import type { ExpressionNode } from '../parser/ast';
import {
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isRelationalNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import type { Rational } from './rational';

export function formatNumber(x: number): string {
  return Object.is(x, -0) ? '0' : String(x);
}

export function formatRational(r: Rational): string {
  return r.d === 1n ? r.n.toString() : `${r.n.toString()}/${r.d.toString()}`;
}

const BINARY_PRECEDENCE = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 4 } as const;
const UNARY_PRECEDENCE = 3;
const ATOM_PRECEDENCE = 5;

// The parser flattens parentheses (parser.ts), so every node printed here is a real operation and
// the printer decides alone where parentheses go.
function precedence(node: ExpressionNode): number {
  if (isOperatorNode(node)) return BINARY_PRECEDENCE[node.op];
  if (isUnaryOperatorNode(node)) return UNARY_PRECEDENCE;
  if (isRelationalNode(node)) return 0;
  if (isConstantNode(node) && typeof node.value === 'number' && node.value < 0) {
    return UNARY_PRECEDENCE;
  }
  return ATOM_PRECEDENCE;
}

const wrap = (ast: ExpressionNode): string => `(${formatAst(ast)})`;

export function formatAst(node: ExpressionNode): string {
  if (isConstantNode(node)) {
    if (typeof node.value === 'number') return formatNumber(node.value);
    // A mathjs string literal parses back to the same string constant; bare text would not.
    return typeof node.value === 'string' ? JSON.stringify(node.value) : String(node.value);
  }
  if (isSymbolNode(node)) return node.name;
  if (isUnaryOperatorNode(node)) {
    const [arg] = node.args;
    return `${node.op}${precedence(arg) <= UNARY_PRECEDENCE ? wrap(arg) : formatAst(arg)}`;
  }
  if (isOperatorNode(node)) {
    const [left, right] = node.args;
    const p = BINARY_PRECEDENCE[node.op];
    const pl = precedence(left);
    const pr = precedence(right);
    const l = pl < p || (node.op === '^' && pl === p) ? wrap(left) : formatAst(left);
    const r = pr < p || (node.op !== '^' && pr === p) ? wrap(right) : formatAst(right);
    const symbol = node.op === '+' || node.op === '-' || node.op === '%' ? ` ${node.op} ` : node.op;
    return `${l}${symbol}${r}`;
  }
  if (isFunctionNode(node)) return `${node.fn}(${node.args.map(formatAst).join(', ')})`;
  if (isRelationalNode(node)) {
    const [left, right] = node.args;
    const side = (n: ExpressionNode): string => (isRelationalNode(n) ? wrap(n) : formatAst(n));
    return `${side(left)} ${node.op} ${side(right)}`;
  }
  return '';
}
```

Add to `packages/math-engine/src/verify/index.ts` as its first export statement, directly after the doc comment and before `export type { ... } from './types'` (Biome's `organizeImports` orders re-exports by source, `./format` < `./types` < `./verdict`; appended at the end, `biome check` reports `assist/source/organizeImports`):

```ts
export { formatAst } from './format';
```

If a pinned row fails because the parser reads the printed form differently (for example `'-x*y'`), the printer is wrong, not the table: add the parentheses the parser needs, keep every other row green, and report the rule you changed. Do not change a pinned string without a controller ruling.

- [ ] **Step 4: Verify and commit.**
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/format.test.ts`
  Expected: PASS (exit 0), `Tests  49 passed (49)` (23 pinned rows, 23 round trips, 1 nested-relation test, 2 number tests).
  Run: `pnpm.exe exec tsc -b packages/math-engine`
  Expected: exit 0, no output.
  Run: `pnpm.exe exec biome check --error-on-warnings packages/math-engine/src/verify`
  Expected: `Checked 9 files in <n>ms. No fixes applied.`, exit 0. If it reports only formatting or `organizeImports`, run it once with `--write` instead of `--error-on-warnings`, then re-run it.

```bash
git add packages/math-engine/src/verify/format.ts packages/math-engine/src/verify/format.test.ts packages/math-engine/src/verify/index.ts
git commit -F - <<'MSG'
feat(math-engine): add the verify plain-text formatter

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 4: Probes, tolerance, seeds and the budget clock (`probe.ts`)

**Files:**
- Create: `packages/math-engine/src/verify/probe.ts`, `packages/math-engine/src/verify/probe.test.ts`

**Tier:** mechanical

**Interfaces:**
- Consumes: `createSeededRandom(seed: string): () => number` from `../problems/templates/seeded-rng` (`packages/math-engine/src/problems/templates/seeded-rng.ts`, search `export function createSeededRandom(`, :52 on 2026-11-17; the module's other export is `randomSeedString`, which `probe.ts` does not use). This is the one runtime import of the verify core outside `verify/` other than the parser (`../parser/parser`) and the AST (`../parser/ast`) (revision ruling 6, Global Constraint 13, spec P2's allowlist): `seeded-rng.ts` is allowed because it is a dependency-free leaf that imports nothing, so it brings in no code from a forbidden source (`symbolic/integrate-multi.ts` and `equivalence/equivalence.ts` import it too; sharing a seeded PRNG shares no answer-producing logic). Task 12's import fence names it in its allow-list); `ExpressionNode` (type) from `../parser/ast`; `formatAst` (Task 3); `CheckId`, `Operation` (Task 1); `parse` from `../parser/parser` (tests only).
- Produces (used by Tasks 9, 10, 12 and Plans 3/4): the 3.7 signatures verbatim, plus the budget clock:

```ts
export interface ProbePlan {
  readonly variables: readonly string[];
  readonly count: number;                      // default DEFAULT_SAMPLES (24)
  readonly window: readonly [number, number];
}
export function probePoints(plan: ProbePlan, seed: string, checkId: CheckId): ReadonlyArray<Readonly<Record<string, number>>>;
export function approxEqual(a: number, b: number, tol: number, scale: number): boolean;
export function isClean(v: number): boolean;   // finite and abs(v) <= 1e12
export function deriveSeed(operation: Operation, inputAst: ExpressionNode, claim: string): string;
// additive:
export interface BudgetClock { exhausted(): boolean; elapsed(): number }
export function startBudget(budgetMs: number, now: () => number): BudgetClock;
```

Rules (3.7, quoted): each check draws from `createSeededRandom(seed + '#' + checkId)`; "Variables are sorted by code point; for point i, then for each variable in that order, `u = rng()` is drawn once." "For n = `count`, the last t = min(6, max(1, floor(n/4))) points are tail points, uniform on (0.1, 3] (0.1 + u·2.9) ...; the others are window points, lo + u·(hi − lo)." Tolerance: "abs(a − b) ≤ tol·max(abs(a), abs(b), scale)", "Floored at Number.MIN_VALUE". Budget: "`start = now()` at entry. Before each check, if `now() − start >= budgetMs`, that check and every later one is emitted as skipped `budget`." `startBudget` calls `now()` once when created; `exhausted()` and `elapsed()` each call it once per call.

- [ ] **Step 1: Failing tests.** Create `packages/math-engine/src/verify/probe.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import { approxEqual, deriveSeed, isClean, probePoints, startBudget } from './probe';

describe('isClean (P3)', () => {
  it('accepts finite values up to 1e12 in magnitude', () => {
    expect(isClean(1e12)).toBe(true);
    expect(isClean(-5)).toBe(true);
    expect(isClean(1e12 + 1)).toBe(false);
    expect(isClean(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isClean(Number.NaN)).toBe(false);
  });
});

describe('approxEqual (3.7)', () => {
  it('has no absolute floor of 1 (2.1 row 9)', () => {
    expect(approxEqual(Math.sin(1e-10), 0, 1e-9, 1e-10)).toBe(false);
    expect(approxEqual(1e-300, 0, 1e-9, 0)).toBe(false);
  });

  it('tolerates cancellation at the term scale', () => {
    expect(approxEqual(2.220446049250313e-16, 0, 1e-9, 2)).toBe(true);
    expect(approxEqual(1, 1 + 1e-10, 1e-9, 0)).toBe(true);
    expect(approxEqual(0, 0, 1e-9, 0)).toBe(true);
  });

  it('never matches NaN', () => {
    expect(approxEqual(Number.NaN, 0, 1e-9, 1)).toBe(false);
    expect(approxEqual(Number.NaN, Number.NaN, 1e-9, 1)).toBe(false);
  });
});

describe('probePoints (3.7 layout)', () => {
  const plan = { variables: ['y', 'x'], count: 24, window: [-5, 5] } as const;

  it('draws u once per variable in code-point order, window points first', () => {
    const rng = createSeededRandom('s#roots.allRealsProbe');
    const points = probePoints(plan, 's', 'roots.allRealsProbe');
    expect(points).toHaveLength(24);
    const x0 = -5 + rng() * 10;
    const y0 = -5 + rng() * 10;
    expect(points[0]).toEqual({ x: x0, y: y0 });
  });

  it('puts the last min(6, max(1, floor(n/4))) points on [0.1, 3]', () => {
    const points = probePoints(plan, 's', 'roots.allRealsProbe');
    for (const p of points.slice(18)) {
      for (const v of Object.values(p)) {
        expect(v).toBeGreaterThanOrEqual(0.1);
        expect(v).toBeLessThanOrEqual(3);
      }
    }
    const tails = (count: number) =>
      probePoints({ variables: ['x'], count, window: [100, 200] }, 's', 'roots.substitute').filter(
        (p) => (p['x'] ?? 0) < 100,
      ).length;
    expect(tails(1)).toBe(1);
    expect(tails(4)).toBe(1);
    expect(tails(24)).toBe(6);
    expect(tails(40)).toBe(6);
  });

  it('is deterministic per seed and independent per check id', () => {
    const a = probePoints(plan, 's', 'roots.allRealsProbe');
    expect(probePoints(plan, 's', 'roots.allRealsProbe')).toEqual(a);
    expect(probePoints(plan, 's', 'roots.signScan')).not.toEqual(a);
    expect(probePoints(plan, 't', 'roots.allRealsProbe')).not.toEqual(a);
  });
});

describe('deriveSeed and the budget clock', () => {
  it('joins operation, formatAst and claim with |', () => {
    expect(deriveSeed('solve', parse('x^2 - 2'), 'x = 1')).toBe('solve|x^2 - 2|x = 1');
  });

  it('is exhausted once now() - start >= budgetMs', () => {
    let t = 0;
    const clock = startBudget(25, () => {
      const v = t;
      t += 10;
      return v;
    });
    expect(clock.exhausted()).toBe(false); // reads 10
    expect(clock.exhausted()).toBe(false); // reads 20
    expect(clock.exhausted()).toBe(true); // reads 30
    expect(startBudget(0, () => 0).exhausted()).toBe(true);
  });
});

describe('hardening (fix round 1)', () => {
  it('never matches non-finite inputs', () => {
    expect(approxEqual(Number.POSITIVE_INFINITY, 1, 1e-9, 0)).toBe(false);
    expect(approxEqual(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e-9, 0)).toBe(false);
    expect(approxEqual(0, 5, 1e-9, Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('keeps a variable named __proto__ as an own data property', () => {
    const points = probePoints(
      { variables: ['__proto__'], count: 2, window: [0, 1] },
      's',
      'roots.substitute',
    );
    expect(points).toHaveLength(2);
    for (const p of points) {
      expect(Object.hasOwn(p, '__proto__')).toBe(true);
      expect(typeof Object.getOwnPropertyDescriptor(p, '__proto__')?.value).toBe('number');
    }
  });

  it('latches the budget once exhausted', () => {
    const reads = [100, 110, 101];
    let i = 0;
    const clock = startBudget(5, () => reads[i++] ?? 0);
    expect(clock.exhausted()).toBe(true); // reads 110
    expect(clock.exhausted()).toBe(true); // reads 101, still latched
  });

  it('clamps the point count to 4000 (spec 3.7)', () => {
    const points = probePoints(
      { variables: ['x'], count: 5000, window: [0, 1] },
      's',
      'roots.substitute',
    );
    expect(points).toHaveLength(4000);
  });
});
```

- [ ] **Step 2: Run, expect RED.**
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/probe.test.ts`
  Expected: FAIL (exit 1), `Test Files  1 failed (1)`, `Error: Cannot find module './probe' imported from .../src/verify/probe.test.ts`.

- [ ] **Step 3: Implement.** Create `packages/math-engine/src/verify/probe.ts`:

```ts
/**
 * Probing, tolerance and seeds (spec 3.7). The point layout re-implements the one checkEquivalence
 * uses (equivalence.ts); it is not imported (P2). `seeded-rng` is the one runtime import outside
 * verify/ besides the parser and the AST: a dependency-free leaf that imports nothing, so it brings
 * in no code from a forbidden source (the import fence allows exactly it).
 */
import type { ExpressionNode } from '../parser/ast';
import { createSeededRandom } from '../problems/templates/seeded-rng';
import { formatAst } from './format';
import type { CheckId, Operation } from './types';

export interface ProbePlan {
  readonly variables: readonly string[];
  readonly count: number;
  readonly window: readonly [number, number];
}

/**
 * Per-check bound on probe points: spec 3.7 bounds one check at 4001 interpreter evaluations, so a
 * larger `count` (or Infinity) is clamped instead of looping without end.
 */
const MAX_PROBE_POINTS = 4000;

const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function probePoints(
  plan: ProbePlan,
  seed: string,
  checkId: CheckId,
): ReadonlyArray<Readonly<Record<string, number>>> {
  const rng = createSeededRandom(`${seed}#${checkId}`);
  const variables = [...plan.variables].sort(byCodePoint);
  const n = Math.min(MAX_PROBE_POINTS, Math.max(0, Math.floor(plan.count)));
  const tail = Math.min(6, Math.max(1, Math.floor(n / 4)));
  const [lo, hi] = plan.window;
  const points: Array<Readonly<Record<string, number>>> = [];
  for (let i = 0; i < n; i++) {
    const isTail = i >= n - tail;
    // Own data properties via fromEntries: assigning `point['__proto__']` would run the setter and drop the variable.
    const entries: Array<[string, number]> = [];
    for (const v of variables) {
      const u = rng();
      entries.push([v, isTail ? 0.1 + u * 2.9 : lo + u * (hi - lo)]);
    }
    points.push(Object.fromEntries(entries));
  }
  return points;
}

/**
 * Scaled comparison: abs(a - b) <= tol * max(abs(a), abs(b), scale, Number.MIN_VALUE). Non-finite
 * inputs never match; a false result is the safe one (C1).
 */
export function approxEqual(a: number, b: number, tol: number, scale: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(scale)) return false;
  const s = Math.max(Math.abs(a), Math.abs(b), scale, Number.MIN_VALUE);
  return Math.abs(a - b) <= tol * s;
}

export function isClean(v: number): boolean {
  return Number.isFinite(v) && Math.abs(v) <= 1e12;
}

export function deriveSeed(operation: Operation, inputAst: ExpressionNode, claim: string): string {
  return `${operation}|${formatAst(inputAst)}|${claim}`;
}

export interface BudgetClock {
  exhausted(): boolean;
  elapsed(): number;
}

export function startBudget(budgetMs: number, now: () => number): BudgetClock {
  const start = now();
  let spent = false; // latched: once the budget is hit, it stays hit (spec 3.7)
  return {
    exhausted: () => {
      const hit = now() - start >= budgetMs; // read once per call, even when already latched
      spent ||= hit;
      return spent;
    },
    elapsed: () => now() - start,
  };
}
```

- [ ] **Step 4: Verify and commit.**
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/probe.test.ts`
  Expected: PASS (exit 0), `Tests  13 passed (13)`.
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify`
  Expected: PASS (exit 0), `Test Files  5 passed (5)`, `Tests  89 passed (89)` (Tasks 1-4 together).
  Run: `pnpm.exe exec tsc -b packages/math-engine`
  Expected: exit 0, no output.
  Run: `pnpm.exe exec biome check --error-on-warnings packages/math-engine/src/verify`
  Expected: `Checked 11 files in <n>ms. No fixes applied.`, exit 0.

```bash
git add packages/math-engine/src/verify/probe.ts packages/math-engine/src/verify/probe.test.ts
git commit -F - <<'MSG'
feat(math-engine): add seeded probes, scaled tolerance and the budget clock

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 5: The independent interpreter, real and dual (`interp.ts`, part 1)

**Files:**
- Create: `packages/math-engine/src/verify/interp.ts`, `packages/math-engine/src/verify/interp.test.ts`

**Tier:** integration (complete code below; the tests include a mathjs oracle property that may expose a convention gap)

**Interfaces:**
- Consumes: `ExpressionNode` and the guards `isConstantNode`, `isSymbolNode`, `isOperatorNode`, `isUnaryOperatorNode`, `isFunctionNode` from `../parser/ast` (`packages/math-engine/src/parser/ast.ts`; `NodeType` has no `ParenthesisNode`: the parser flattens parentheses, `parser/parser.ts:97-99`, so no unwrap step exists); `AngleUnit` from `./types` (Task 1). Tests also use the AST builders and `MathFunction`, `Operator` from `../parser/ast`, `parse` from `../parser/parser`, `evaluate` from `../parser/evaluator` (tests are outside the fence), `formatAst` from `./format` (Task 3), `fast-check` (devDependency) and `create`, `all` from `mathjs` (a dependency of the package, `mathjs: catalog:`; read the installed version from `packages/math-engine/node_modules/mathjs/package.json`, 15.2.0 at revision time; used only as a test oracle, spec 3.8).
- Produces (used by Tasks 6, 9, 10 and Plans 3/4):

```ts
export interface Interval { readonly lo: number; readonly hi: number }
export interface InterpContext {
  readonly vars: Readonly<Record<string, number | Interval>>;
  readonly angleUnit: AngleUnit;
}
export function evalReal(ast: ExpressionNode, ctx: InterpContext): number;          // NaN on any domain error, unknown symbol or function; never throws
export interface Dual { readonly v: number; readonly d: number }
export function evalDual(ast: ExpressionNode, ctx: InterpContext, wrt: string): Dual;
export function compileReal(
  ast: ExpressionNode, variable: string, ctx: Omit<InterpContext, 'vars'>,
  extra?: Readonly<Record<string, number>>,
): (x: number) => number;
export const LOG_SEMANTICS = 'natural' as const;
export const INTERP_CONSTANTS: ReadonlyMap<string, number>; // pi, π, e, tau, τ, phi, φ (additive)
export function containsFunction(ast: ExpressionNode, names: ReadonlySet<string>): boolean; // additive helper
```

Semantics (3.8, quoted): constants `pi`, `π`, `e`, `tau`, `τ`, `phi`, `φ`; binary `+ − * / ^ %`; unary `−` and `+`; every name in `MathFunction` except `Si`, `Ci` and `li` (NaN), which now includes the two-argument `nCr` and `nPr` (added by the fix wave, `parser/parser.ts` `FUNCTION_ARITY`). With `angleUnit: 'deg'` the arguments of `sin`, `cos`, `tan`, `sec`, `csc`, `cot` are reduced exactly by quadrant (modulo 360, then the nearest multiple of 90°, so tiny negative angles keep their precision; exact values at multiples of 90°, NaN at poles such as tan(90°), never a huge finite number) and the results of `asin`, `acos`, `atan`, `asec`, `acsc`, `acot` by 180/π; `sinh`, `cosh`, `tanh` are unaffected. `x^y` with x < 0 and non-integer y is NaN. Pinned conventions: `acot(x)` is π/2 − atan(x); `round` is `Math.round`; `%` is floored modulo (me-core-12 has landed: `parser/evaluator.ts:155-161`); `log(x, b)` is ln x / ln b (the parser already rewrites a typed `log(x, b)` to `ln(x)/ln(b)`, `parser/parser.ts` `convertFunctionNode`, so only a hand-built AST reaches the two-argument case); `factorial` only for integers 0..170, from the exact BigInt product rounded once; `nCr(n, r)` and `nPr(n, r)` only for integers 0 ≤ r ≤ n (the engine's domain, `parser/evaluator.ts` `combinatoric`), exact in BigInt and rounded once, Infinity past the double range; `cot` is 1/tan (the engine and mathjs both compute it so; cos/sin differs in the last ulp, which the oracle amplifies through ill-conditioned compositions); `erf` from the series of Abramowitz and Stegun 7.1.6, within 3e-15 relative on (0, 6) (measured maximum 2.38e-15 at x = 5.9076, 90-digit reference, 2026-11-17), which meets spec 3.8's requirement as ruling 13 restates it ("3e-15 relative"; spec-delta entry 24, raised to 3e-15 by ruling 13; the spec's earlier 1e-15 was short of what the series reaches); the test pins 2e-15 at x = 0.5, -1 and 2 only, and Task 6 widens erf enclosures by 1e-14, which still encloses the true value. A variable binding shadows a constant of the same name, as in the engine. A symbol is looked up with `Object.hasOwn`, so `constructor` is an unknown symbol. A non-finite operand or argument never yields a finite result (ruling 10): `1/(1+1/x)` at 0 is NaN, not 0; a non-finite result still propagates. `evalDual` follows the same rule, and a NaN derivative stays NaN through a zero inner derivative (ruling 11: `sqrt(x^2)` at 0 has derivative NaN; a 0 there would be a wrong value, a NaN is fail-safe). `abs` at 0, `floor` and `ceil` at integers and `round` at half-integers have a NaN derivative (ruling 13). The mathjs oracle skips a case where evalReal is NaN, mathjs is not NaN and a proper subtree is non-finite in both evaluators (mathjs lets 1/Infinity be 0).

`evalDual` for u^v (3.8): if v's derivative part is 0 and v.v is an integer, d = v·u^(v−1)·u′ for any sign of u (d = 0 when v.v = 0); if v's derivative part is 0 and v.v is not an integer, the same formula for u > 0 and NaN otherwise; if v depends on `wrt`, d = u^v·(v′·ln u + v·u′/u) for u > 0 and NaN otherwise.

- [ ] **Step 1: Failing tests.** Create `packages/math-engine/src/verify/interp.test.ts`:

```ts
import fc from 'fast-check';
import { all, create } from 'mathjs';
import { describe, expect, it } from 'vitest';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  type ExpressionNode,
  type MathFunction,
  type Operator,
} from '../parser/ast';
import { evaluate as engineEvaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { formatAst } from './format';
import { compileReal, containsFunction, evalDual, evalReal, type InterpContext } from './interp';

// mathjs 15.2.0 types its factory map as `Record<string, FactoryFunctionMap>` members, so under
// noUncheckedIndexedAccess `all` reads as possibly undefined; the guard narrows it without a `!`.
if (all === undefined) throw new Error('mathjs exports no `all` factory map');
/** predictable: true makes mathjs return NaN instead of a Complex (sqrt(-1), acos(2)), so abs() of a complex intermediate is NaN, as in evalReal. */
const mathjs = create(all, { predictable: true });

const rad = (vars: InterpContext['vars'] = {}): InterpContext => ({ vars, angleUnit: 'rad' });
const deg = (vars: InterpContext['vars'] = {}): InterpContext => ({ vars, angleUnit: 'deg' });
const at = (s: string, x?: number, ctx: (v: InterpContext['vars']) => InterpContext = rad) =>
  evalReal(parse(s), ctx(x === undefined ? {} : { x }));
const relClose = (a: number, b: number, tol: number) =>
  Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

/** True when some proper subtree of `ast` is non-finite at `x` in both evalReal and mathjs. */
function sharedNonFiniteProperSubtree(ast: ExpressionNode, x: number): boolean {
  return (ast.args ?? []).some((child) => {
    const theirs: unknown = mathjs.evaluate(formatAst(child), { x });
    const theirsNonFinite = typeof theirs !== 'number' || !Number.isFinite(theirs);
    return (
      (!Number.isFinite(evalReal(child, rad({ x }))) && theirsNonFinite) ||
      sharedNonFiniteProperSubtree(child, x)
    );
  });
}

/** Random ASTs of depth <= maxDepth over x (spec 3.8 property tests). */
function astArbitrary(
  functions: readonly MathFunction[],
  ops: readonly Operator[],
  maxDepth: number,
) {
  const leaf = fc.oneof(
    fc.constant(createSymbolNode('x')),
    fc.integer({ min: 1, max: 5 }).map((n) => createConstantNode(n)),
    fc.integer({ min: 1, max: 49 }).map((n) => createConstantNode(n / 10)),
  );
  const tree = fc.letrec<{ node: ExpressionNode }>((tie) => ({
    node: fc.oneof(
      { depthSize: 'small', maxDepth },
      leaf,
      fc
        .tuple(fc.constantFrom(...ops), tie('node'), tie('node'), fc.integer({ min: 1, max: 3 }))
        .map(([op, l, r, e]) =>
          createOperatorNode(op, op, [l, op === '^' ? createConstantNode(e) : r]),
        ),
      tie('node').map((a) => createUnaryOperatorNode('-', 'unaryMinus', [a])),
      fc
        .tuple(fc.constantFrom(...functions), tie('node'))
        .map(([fn, a]) => createFunctionNode(fn, [a])),
    ),
  }));
  return tree.node;
}

describe('evalReal conventions (3.8)', () => {
  it('pins the engine conventions', () => {
    expect(at('acot(-1)')).toBeCloseTo((3 * Math.PI) / 4, 15);
    expect(at('round(-2.5)')).toBe(-2);
    expect(at('(-7) % 3')).toBe(2);
    expect(at('7 % (-3)')).toBe(-2);
    expect(at('5 % 0')).toBeNaN();
    expect(
      evalReal(createFunctionNode('log', [createConstantNode(8), createConstantNode(2)]), rad()),
    ).toBeCloseTo(3, 15);
    expect(at('log(8, 2)')).toBeCloseTo(3, 15);
    expect(at('factorial(5)')).toBe(120);
    expect(at('factorial(171)')).toBeNaN();
    expect(at('factorial(2.5)')).toBeNaN();
    expect(at('factorial(-1)')).toBeNaN();
    expect(evalReal(createFunctionNode('Si', [createConstantNode(1)]), rad())).toBeNaN();
    expect(evalReal(createFunctionNode('Ci', [createConstantNode(1)]), rad())).toBeNaN();
    expect(evalReal(createFunctionNode('li', [createConstantNode(2)]), rad())).toBeNaN();
  });

  it('computes nCr and nPr exactly on 0 <= r <= n', () => {
    expect(at('nCr(5, 2)')).toBe(10);
    expect(at('nPr(5, 2)')).toBe(20);
    expect(at('nCr(52, 5)')).toBe(2598960);
    expect(at('nCr(5, 0)')).toBe(1);
    expect(at('nCr(2, 3)')).toBeNaN();
    expect(at('nCr(2.5, 1)')).toBeNaN();
    expect(at('nPr(2000, 1000)')).toBe(Number.POSITIVE_INFINITY);
    expect(evalDual(parse('nCr(5, 2) * x'), rad({ x: 1 }), 'x')).toEqual({ v: 10, d: 10 });
    expect(evalDual(parse('nCr(x, 2)'), rad({ x: 5 }), 'x').d).toBeNaN();
  });

  it('computes erf to 2e-15 relative at 0.5, -1 and 2', () => {
    expect(relClose(at('erf(0.5)'), 0.5204998778130465, 2e-15)).toBe(true);
    expect(relClose(at('erf(-1)'), -0.8427007929497149, 2e-15)).toBe(true);
    expect(relClose(at('erf(2)'), 0.9953222650189527, 2e-15)).toBe(true);
    expect(at('erf(10)')).toBe(1);
  });

  it('converts angles in DEG and leaves hyperbolics alone', () => {
    expect(Math.abs(at('sin(30)', undefined, deg) - 0.5)).toBeLessThan(1e-15);
    expect(at('asin(1)', undefined, deg)).toBeCloseTo(90, 12);
    expect(at('sinh(1)', undefined, deg)).toBe(Math.sinh(1));
  });

  it('keeps the real domain and the variable rules', () => {
    expect(at('x^0.5', -4)).toBeNaN();
    expect(at('(-8)^(1/3)')).toBeNaN();
    expect(at('(-2)^3')).toBe(-8);
    expect(at('sqrt(x)', -1)).toBeNaN();
    expect(at('y + 1')).toBeNaN();
    expect(at('constructor')).toBeNaN();
    expect(evalReal(parse('e'), rad({ e: 2 }))).toBe(2);
    expect(evalReal(parse('x'), rad({ x: { lo: 0, hi: 1 } }))).toBeNaN();
  });

  it('never resolves an inherited member as a variable (controller ruling 9)', () => {
    for (const name of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      const ast = createOperatorNode('+', '+', [createSymbolNode(name), createConstantNode(1)]);
      expect(evalReal(ast, rad())).toBeNaN();
      expect(evalDual(ast, rad(), 'x').v).toBeNaN();
      expect(evalReal(createSymbolNode(name), rad({ x: 1 }))).toBeNaN();
    }
    expect(evalReal(parse('toString + 1'), rad())).toBeNaN();
  });

  it('never returns a finite value from a non-finite intermediate (ruling 10)', () => {
    for (const s of ['1/(1+1/x)', 'exp(-1/x^2)', 'atan(1/x) - pi/2', 'ln(2)/ln(x)']) {
      expect(Number.isNaN(at(s, 0))).toBe(true);
    }
    expect(evalDual(parse('1/(1+1/x)'), rad({ x: 0 }), 'x').v).toBeNaN();
    expect(evalDual(parse('exp(-1/x^2)'), rad({ x: 0 }), 'x').v).toBeNaN();
    // A non-finite result still propagates, so Task 6 can classify it.
    expect(at('1/x', 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it('reduces degree angles exactly and gives NaN at poles (ruling 10)', () => {
    for (const s of ['tan(90)', 'sec(90)', 'csc(180)', 'cot(180)']) {
      expect(at(s, undefined, deg)).toBeNaN();
    }
    expect(Math.abs(at('sin(30)', undefined, deg) - 0.5)).toBeLessThan(1e-15);
    expect(at('sin(180)', undefined, deg)).toBe(0);
    expect(at('cos(90)', undefined, deg)).toBe(0);
    expect(
      Math.abs(at('cos(1e17)', undefined, deg) - Math.cos((280 * Math.PI) / 180)),
    ).toBeLessThan(1e-12);
    expect(at('tan(x)*cos(x) - 1', 90, deg)).toBeNaN();
    expect(evalDual(parse('tan(x)'), deg({ x: 90 }), 'x').d).toBeNaN();
  });

  it('reduces small and near-quadrant degree angles without rounding (ruling 13)', () => {
    const slope = Math.PI / 180;
    for (const x of [1e-15, -1e-15]) {
      expect(relClose(at('sin(x)/x', x, deg), slope, 1e-12)).toBe(true);
    }
    expect(relClose(at('cos(x)/(x+90)', -90 - 1.4210854715202004e-14, deg), slope, 1e-12)).toBe(
      true,
    );
    const small = at('sin(x)', -1e-10, deg);
    const truth = Math.sin((-1e-10 * Math.PI) / 180);
    expect(Math.abs(small - truth)).toBeLessThanOrEqual(1e-15 * Math.abs(truth));
  });

  it('agrees with the engine on log (a semantics change must break the build)', () => {
    for (const s of ['log(e)', 'log(100)', 'log(8, 2)']) {
      const r = engineEvaluate(parse(s), { variables: {} });
      expect(r.success).toBe(true);
      if (r.success) expect(evalReal(parse(s), rad())).toBe(Number(r.value));
    }
  });

  it('cross-checks mathjs 15.2.0 over 2000 random ASTs of depth <= 4', () => {
    const functions: readonly MathFunction[] = [
      'sin',
      'cos',
      'tan',
      'sec',
      'csc',
      'cot',
      'asin',
      'acos',
      'atan',
      'asec',
      'acsc',
      'sinh',
      'cosh',
      'tanh',
      'sqrt',
      'cbrt',
      'exp',
      'log',
      'log10',
      'log2',
      'abs',
    ];
    fc.assert(
      fc.property(
        astArbitrary(functions, ['+', '-', '*', '/', '^'], 4),
        fc.double({ min: -5, max: 5, noNaN: true }),
        (ast, x) => {
          const mine = evalReal(ast, rad({ x }));
          const theirs: unknown = mathjs.evaluate(formatAst(ast), { x });
          // Convention exclusion (rulings 10 and 13): evalReal never turns a non-finite operand into a
          // finite value, while mathjs lets 1/Infinity be 0 and goes on from there (even to
          // +-Infinity). A NaN here is the documented difference only when a proper subtree is
          // non-finite in both evaluators; one-sided non-finiteness stays a real disagreement.
          if (
            Number.isNaN(mine) &&
            typeof theirs === 'number' &&
            !Number.isNaN(theirs) &&
            sharedNonFiniteProperSubtree(ast, x)
          ) {
            return;
          }
          if (typeof theirs !== 'number' || Number.isNaN(theirs)) {
            expect(Number.isFinite(mine)).toBe(false);
          } else if (!Number.isFinite(theirs)) {
            expect(mine).toBe(theirs);
          } else {
            expect(relClose(mine, theirs, 1e-9)).toBe(true);
          }
        },
      ),
      { numRuns: 2000 },
    );
  }, 60_000);
});

describe('evalDual (3.8)', () => {
  it('pins the two kernel values', () => {
    expect(evalDual(parse('sin(x)^2'), rad({ x: -1 }), 'x').d).toBe(
      2 * Math.sin(-1) * Math.cos(-1),
    );
    expect(evalDual(parse('x^3'), rad({ x: -2 }), 'x').d).toBe(12);
  });

  it('applies the power rules', () => {
    expect(evalDual(parse('x^0'), rad({ x: 0 }), 'x')).toEqual({ v: 1, d: 0 });
    expect(evalDual(parse('x^2'), rad({ x: 0 }), 'x').d).toBe(0);
    expect(evalDual(parse('x^0.5'), rad({ x: -1 }), 'x').d).toBeNaN();
    expect(evalDual(parse('2^x'), rad({ x: 3 }), 'x').d).toBeCloseTo(8 * Math.log(2), 14);
    expect(evalDual(parse('x^x'), rad({ x: -1 }), 'x').d).toBeNaN();
  });

  it('keeps a NaN derivative through a zero inner derivative (ruling 11, fail-safe)', () => {
    // sqrt(x^2) = abs(x) is not differentiable at 0: a derivative of 0 there would be a wrong value.
    expect(Number.isNaN(evalDual(parse('sqrt(x^2)'), rad({ x: 0 }), 'x').d)).toBe(true);
    expect(Number.isNaN(evalDual(parse('sqrt(0) + x'), rad({ x: 2 }), 'x').d)).toBe(true);
  });

  it('gives NaN derivatives at the jumps of abs, floor, ceil and round (ruling 13)', () => {
    const d = (s: string, x: number) => evalDual(parse(s), rad({ x }), 'x').d;
    expect(d('abs(x)', 0)).toBeNaN();
    expect(d('abs(x)', -2)).toBe(-1);
    expect(d('floor(x)', 2)).toBeNaN();
    expect(d('floor(x)', 2.5)).toBe(0);
    expect(d('ceil(x)', 2)).toBeNaN();
    expect(d('ceil(x)', 2.5)).toBe(0);
    expect(d('round(x)', 2.5)).toBeNaN();
    expect(d('round(x)', -0.5)).toBeNaN();
    expect(d('round(x)', 2.4)).toBe(0);
  });

  it('matches the centred difference on every differentiable row', () => {
    const h = 1e-6;
    const check = (ast: ExpressionNode, x: number) => {
      const f = compileReal(ast, 'x', { angleUnit: 'rad' });
      const central = (f(x + h) - f(x - h)) / (2 * h);
      expect(relClose(evalDual(ast, rad({ x }), 'x').d, central, 1e-6)).toBe(true);
    };
    const rows = ['sec', 'csc', 'cot', 'asin', 'acos', 'acot', 'cosh', 'sqrt', 'cbrt', 'ln'];
    for (const fn of [...rows, 'log10', 'log2', 'erf']) check(parse(`${fn}(x)`), 0.6);
    for (const fn of ['asec', 'acsc']) check(parse(`${fn}(x)`), 1.7);
    check(parse('abs(x)'), -0.6);
    check(parse('x % 0.25'), 0.6);
    check(createFunctionNode('log', [createSymbolNode('x'), createConstantNode(3)]), 0.6);
  });

  it('matches centred differences at h = 1e-6 within 1e-5 relative', () => {
    const smooth: readonly MathFunction[] = ['sin', 'cos', 'exp', 'atan', 'sinh', 'tanh'];
    fc.assert(
      fc.property(
        astArbitrary(smooth, ['+', '-', '*', '^'], 3),
        fc.double({ min: -2, max: 2, noNaN: true }),
        (ast, x) => {
          const f = compileReal(ast, 'x', { angleUnit: 'rad' });
          const fx = f(x);
          if (!Number.isFinite(fx) || Math.abs(fx) > 1e6) return;
          const h = 1e-6;
          const central = (f(x + h) - f(x - h)) / (2 * h);
          const { d } = evalDual(ast, rad({ x }), 'x');
          expect(relClose(d, central, 1e-5)).toBe(true);
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('compileReal', () => {
  it('binds the variable and the extra values', () => {
    const f = compileReal(parse('x^2 + a'), 'x', { angleUnit: 'rad' }, { a: 1 });
    expect(f(3)).toBe(10);
    expect(f(-1)).toBe(2);
  });
});

describe('containsFunction', () => {
  it('finds a call at any depth', () => {
    const names: ReadonlySet<string> = new Set(['floor', 'round']);
    expect(containsFunction(parse('x + 2*floor(x/2)'), names)).toBe(true);
    expect(containsFunction(parse('sin(x)^2 + 1'), names)).toBe(false);
  });
});
```

Task 6 appends its interval tests to this same file and reuses `astArbitrary`. mathjs runs with `predictable: true`: under the default config `abs(sqrt(-1))` is the real number 1 while `evalReal` gives NaN, which fails the property (4 of 6 runs failed in the pre-flight). The `all === undefined` guard exists only for the type checker: mathjs 15.2.0 declares its factory maps as members of a `Record<string, FactoryFunctionMap>` destructuring, so with `noUncheckedIndexedAccess` `all` is possibly undefined, and the house rules forbid a `!`. The `^` exponent is forced to a small integer 1 to 3 so powers stay moderate; the oracle excludes `acot`, `round`, `%`, `factorial` and `erf` (spec 3.8) and also `ln` (mathjs has no `ln`), `ceil` and `floor` (mathjs rounds within its configured epsilon, a convention, not an error). If the oracle property fails, read the shrunk counterexample: a convention difference not listed here is a bug in `interp.ts` or a new exclusion to report to the controller, never a reason to loosen 1e-9.

- [ ] **Step 2: Run, expect RED.** From the repository root, in Git Bash after `source .claude/run/2026-11-16/bin/env.sh`:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/interp.test.ts`
  Expected: FAIL (exit 1); the file fails to load with `Error: Cannot find module './interp' imported from .../packages/math-engine/src/verify/interp.test.ts`, and the summary reads `Test Files  1 failed (1)` and `Tests  no tests`.

- [ ] **Step 3: Implement.** Create `packages/math-engine/src/verify/interp.ts`. Written from the definitions; do not copy `parser/evaluator.ts`.

```ts
/**
 * Independent float64 interpreter over ExpressionNode (spec 3.8): real values, forward-mode dual
 * numbers and (Task 6) outward-rounded intervals. Written from the mathematical definitions, not
 * ported from parser/evaluator.ts, symbolic/* or cas/* (import fence, P2).
 */
import type { ExpressionNode } from '../parser/ast';
import {
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isSymbolNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import type { AngleUnit } from './types';

export interface Interval {
  readonly lo: number;
  readonly hi: number;
}

export interface InterpContext {
  /**
   * A number is a point. An Interval is read only by evalInterval; evalReal and evalDual give NaN for it.
   * Looked up by own property only. evalReal and evalDual never turn a non-finite intermediate into
   * a finite result.
   */
  readonly vars: Readonly<Record<string, number | Interval>>;
  readonly angleUnit: AngleUnit;
}

export interface Dual {
  readonly v: number;
  readonly d: number;
}

/** `log(x)` means ln, mirroring the engine today. */
export const LOG_SEMANTICS = 'natural' as const;

const PHI = (1 + Math.sqrt(5)) / 2;

export const INTERP_CONSTANTS: ReadonlyMap<string, number> = new Map([
  ['pi', Math.PI],
  ['π', Math.PI],
  ['e', Math.E],
  ['tau', 2 * Math.PI],
  ['τ', 2 * Math.PI],
  ['phi', PHI],
  ['φ', PHI],
]);

const ANGLE_IN: ReadonlySet<string> = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot']);
const ANGLE_OUT: ReadonlySet<string> = new Set(['asin', 'acos', 'atan', 'asec', 'acsc', 'acot']);

function lookup(ctx: InterpContext, name: string): number | Interval | undefined {
  return Object.hasOwn(ctx.vars, name) ? ctx.vars[name] : undefined;
}

/** True when the AST calls any function in `names`. */
export function containsFunction(ast: ExpressionNode, names: ReadonlySet<string>): boolean {
  if (isFunctionNode(ast) && names.has(ast.fn)) return true;
  return (ast.args ?? []).some((child) => containsFunction(child, names));
}

/** Floored modulo: the sign follows the divisor. NaN for a zero divisor. */
function flooredMod(a: number, b: number): number {
  if (b === 0) return Number.NaN;
  const r = a % b;
  return r !== 0 && r < 0 !== b < 0 ? r + b : r;
}

/** 2^1024: `Number()` of any bigint at or above it is Infinity. */
const BEYOND_DOUBLE = 2n ** 1024n;

/**
 * n! for integers 0..170, from the exact BigInt product; `Number()` of a bigint rounds to nearest,
 * so the result is within half an ulp of the true value (Task 6 widens it by two ulp).
 */
function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) return Number.NaN;
  let p = 1n;
  for (let k = 2n; k <= BigInt(n); k++) p *= k;
  return Number(p);
}

/**
 * nPr = n!/(n−r)! and nCr = n!/(r!(n−r)!) for integers 0 ≤ r ≤ n (the domain the engine accepts),
 * from exact BigInt products rounded once; Infinity when the value is past the double range.
 * After j factors, num/den is P(n, j) or C(n, j), both non-decreasing in j up to the k used here,
 * so the first value past the double range proves the final one is too.
 */
function choose(fn: 'nCr' | 'nPr', n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || r > n) return Number.NaN;
  const k = fn === 'nCr' ? Math.min(r, n - r) : r;
  const bigN = BigInt(n);
  let num = 1n;
  let den = 1n;
  for (let j = 0n; j < BigInt(k); j++) {
    num *= bigN - j;
    if (fn === 'nCr') den *= j + 1n;
    if (num / den >= BEYOND_DOUBLE) return Number.POSITIVE_INFINITY;
  }
  return Number(num / den);
}

/**
 * erf by the everywhere-convergent series of Abramowitz and Stegun 7.1.6:
 * erf(x) = (2/sqrt(pi)) * exp(-x^2) * sum over n >= 0 of 2^n x^(2n+1) / (1*3*...*(2n+1)).
 * All terms are positive, so there is no cancellation; erf(x) rounds to +-1 for abs(x) >= 6.
 */
function erf(x: number): number {
  if (Number.isNaN(x)) return Number.NaN;
  const ax = Math.abs(x);
  if (ax >= 6) return Math.sign(x);
  const twoX2 = 2 * ax * ax;
  let term = ax;
  let sum = ax;
  for (let n = 1; n < 400; n++) {
    term *= twoX2 / (2 * n + 1);
    sum += term;
    if (term <= sum * 1e-17) break;
  }
  // The rounding of the sum can carry the value a few ulp past 1 (up to 1 + 1e-15 near abs(x) = 6);
  // erf(x) < 1 for every finite x, so clamp.
  const value = Math.min(1, (2 / Math.sqrt(Math.PI)) * Math.exp(-ax * ax) * sum);
  return x < 0 ? -value : value;
}

function constantValue(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') return value.trim() === '' ? Number.NaN : Number(value);
  return Number.NaN;
}

const QUAD_SIN = [0, 1, 0, -1] as const;
const QUAD_COS = [1, 0, -1, 0] as const;

/**
 * sin and cos of an angle in degrees, reduced by quadrant. `a % 360` is exact on doubles, `q` is
 * the nearest multiple of 90, and the leftover angle `e = r - 90q` (|e| <= 45) is exact (e = r
 * when q is 0, Sterbenz's lemma otherwise), so nothing is rounded before the one radian
 * conversion of `e`; a tiny angle of either sign keeps its relative precision, and a pole such
 * as tan(90) is a true zero cosine. Non-finite angles give NaN.
 */
function degSinCos(a: number): { readonly s: number; readonly c: number } {
  const r = a % 360;
  const q = Math.round(r / 90);
  const e = r - 90 * q;
  const quadrant = ((q % 4) + 4) % 4;
  if (e === 0) {
    return { s: QUAD_SIN[quadrant] ?? Number.NaN, c: QUAD_COS[quadrant] ?? Number.NaN };
  }
  const t = (e * Math.PI) / 180;
  const se = Math.sin(t);
  const ce = Math.cos(t);
  switch (quadrant) {
    case 0:
      return { s: se, c: ce };
    case 1:
      return { s: ce, c: -se };
    case 2:
      return { s: -se, c: -ce };
    case 3:
      return { s: -ce, c: se };
    default:
      return { s: Number.NaN, c: Number.NaN };
  }
}

/** The six angle-input functions from sin and cos of the reduced angle; NaN at a pole. */
function trigFromSinCos(fn: string, s: number, c: number): number {
  switch (fn) {
    case 'sin':
      return s;
    case 'cos':
      return c;
    case 'tan':
      return c === 0 ? Number.NaN : s / c;
    case 'sec':
      return c === 0 ? Number.NaN : 1 / c;
    case 'csc':
      return s === 0 ? Number.NaN : 1 / s;
    case 'cot':
      return s === 0 ? Number.NaN : c / s;
    default:
      return Number.NaN;
  }
}

function applyReal(fn: string, args: readonly number[], unit: AngleUnit): number {
  const a = args[0];
  if (a === undefined) return Number.NaN;
  if (unit === 'deg' && ANGLE_IN.has(fn)) {
    const { s, c } = degSinCos(a);
    return trigFromSinCos(fn, s, c);
  }
  const out = unit === 'deg' && ANGLE_OUT.has(fn) ? 180 / Math.PI : 1;
  const t = a;
  switch (fn) {
    case 'sin':
      return Math.sin(t);
    case 'cos':
      return Math.cos(t);
    case 'tan':
      return Math.tan(t);
    case 'sec':
      return 1 / Math.cos(t);
    case 'csc':
      return 1 / Math.sin(t);
    case 'cot':
      return 1 / Math.tan(t);
    case 'asin':
      return Math.asin(a) * out;
    case 'acos':
      return Math.acos(a) * out;
    case 'atan':
      return Math.atan(a) * out;
    case 'asec':
      return Math.acos(1 / a) * out;
    case 'acsc':
      return Math.asin(1 / a) * out;
    case 'acot':
      return (Math.PI / 2 - Math.atan(a)) * out;
    case 'sinh':
      return Math.sinh(a);
    case 'cosh':
      return Math.cosh(a);
    case 'tanh':
      return Math.tanh(a);
    case 'sqrt':
      return Math.sqrt(a);
    case 'cbrt':
      return Math.cbrt(a);
    case 'exp':
      return Math.exp(a);
    case 'log': {
      const base = args[1];
      return base === undefined ? Math.log(a) : Math.log(a) / Math.log(base);
    }
    case 'ln':
      return Math.log(a);
    case 'log10':
      return Math.log10(a);
    case 'log2':
      return Math.log2(a);
    case 'abs':
      return Math.abs(a);
    case 'ceil':
      return Math.ceil(a);
    case 'floor':
      return Math.floor(a);
    case 'round':
      return Math.round(a);
    case 'factorial':
      return factorial(a);
    case 'nCr':
    case 'nPr': {
      const r = args[1];
      return r === undefined ? Number.NaN : choose(fn, a, r);
    }
    case 'erf':
      return erf(a);
    default:
      return Number.NaN; // Si, Ci, li and unknown names
  }
}

function binaryReal(op: string, a: number, b: number): number {
  switch (op) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return a / b;
    case '^':
      return a ** b;
    case '%':
      return flooredMod(a, b);
    default:
      return Number.NaN;
  }
}

/**
 * NaN on any domain error, unknown symbol or unknown function; never throws. A non-finite operand
 * or argument never yields a finite result (1/(1+1/x) at 0 is NaN, not 0, because the pole at 1/x
 * must not be absorbed by the outer operation); a non-finite result (NaN or +-Infinity) propagates.
 */
export function evalReal(ast: ExpressionNode, ctx: InterpContext): number {
  const node = ast;
  if (isConstantNode(node)) return constantValue(node.value);
  if (isSymbolNode(node)) {
    const bound = lookup(ctx, node.name);
    if (typeof bound === 'number') return bound;
    if (bound !== undefined) return Number.NaN;
    return INTERP_CONSTANTS.get(node.name) ?? Number.NaN;
  }
  if (isUnaryOperatorNode(node)) {
    const v = evalReal(node.args[0], ctx);
    return node.op === '-' ? -v : v;
  }
  if (isOperatorNode(node)) {
    const a = evalReal(node.args[0], ctx);
    const b = evalReal(node.args[1], ctx);
    const value = binaryReal(node.op, a, b);
    return Number.isFinite(value) && !(Number.isFinite(a) && Number.isFinite(b))
      ? Number.NaN
      : value;
  }
  if (isFunctionNode(node)) {
    const args = node.args.map((arg) => evalReal(arg, ctx));
    const value = applyReal(node.fn, args, ctx.angleUnit);
    return Number.isFinite(value) && !args.every((v) => Number.isFinite(v)) ? Number.NaN : value;
  }
  return Number.NaN;
}

function powDual(u: Dual, w: Dual): Dual {
  const v = u.v ** w.v;
  if (w.d === 0) {
    if (Number.isInteger(w.v)) return { v, d: w.v === 0 ? 0 : w.v * u.v ** (w.v - 1) * u.d };
    return { v, d: u.v > 0 ? w.v * u.v ** (w.v - 1) * u.d : Number.NaN };
  }
  return { v, d: u.v > 0 ? v * (w.d * Math.log(u.v) + (w.v * u.d) / u.v) : Number.NaN };
}

const NAN_DUAL: Dual = { v: Number.NaN, d: Number.NaN };

/** An angle-input function in degrees: exact reduction, NaN value and derivative at a pole. */
function degTrigDual(fn: string, a: Dual): Dual {
  const { s, c } = degSinCos(a.v);
  const v = trigFromSinCos(fn, s, c);
  if (Number.isNaN(v)) return NAN_DUAL;
  // Radian derivative at the reduced angle, then the chain factor pi/180 of the degree conversion.
  let factor: number;
  switch (fn) {
    case 'sin':
      factor = c;
      break;
    case 'cos':
      factor = -s;
      break;
    case 'tan':
      factor = 1 / (c * c);
      break;
    case 'sec':
      factor = s / (c * c);
      break;
    case 'csc':
      factor = -c / (s * s);
      break;
    case 'cot':
      factor = -1 / (s * s);
      break;
    default:
      return NAN_DUAL;
  }
  return { v, d: factor * ((a.d * Math.PI) / 180) };
}

function applyDual(fn: string, args: readonly Dual[], unit: AngleUnit): Dual {
  const a = args[0];
  if (a === undefined) return NAN_DUAL;
  if (unit === 'deg' && ANGLE_IN.has(fn)) return degTrigDual(fn, a);
  const out = unit === 'deg' && ANGLE_OUT.has(fn) ? 180 / Math.PI : 1;
  const t = a.v;
  switch (fn) {
    case 'sin':
      return { v: Math.sin(t), d: Math.cos(t) * a.d };
    case 'cos':
      return { v: Math.cos(t), d: -Math.sin(t) * a.d };
    case 'tan': {
      const v = Math.tan(t);
      return { v, d: (1 + v * v) * a.d };
    }
    case 'sec': {
      const c = Math.cos(t);
      return { v: 1 / c, d: (Math.sin(t) / (c * c)) * a.d };
    }
    case 'csc': {
      const s = Math.sin(t);
      return { v: 1 / s, d: (-Math.cos(t) / (s * s)) * a.d };
    }
    case 'cot': {
      const s = Math.sin(t);
      return { v: 1 / Math.tan(t), d: (-1 / (s * s)) * a.d };
    }
    case 'asin':
      return { v: Math.asin(a.v) * out, d: (out * a.d) / Math.sqrt(1 - a.v * a.v) };
    case 'acos':
      return { v: Math.acos(a.v) * out, d: (-out * a.d) / Math.sqrt(1 - a.v * a.v) };
    case 'atan':
      return { v: Math.atan(a.v) * out, d: (out * a.d) / (1 + a.v * a.v) };
    case 'asec':
      return {
        v: Math.acos(1 / a.v) * out,
        d: (out * a.d) / (Math.abs(a.v) * Math.sqrt(a.v * a.v - 1)),
      };
    case 'acsc':
      return {
        v: Math.asin(1 / a.v) * out,
        d: (-out * a.d) / (Math.abs(a.v) * Math.sqrt(a.v * a.v - 1)),
      };
    case 'acot':
      return { v: (Math.PI / 2 - Math.atan(a.v)) * out, d: (-out * a.d) / (1 + a.v * a.v) };
    case 'sinh':
      return { v: Math.sinh(a.v), d: Math.cosh(a.v) * a.d };
    case 'cosh':
      return { v: Math.cosh(a.v), d: Math.sinh(a.v) * a.d };
    case 'tanh': {
      const v = Math.tanh(a.v);
      return { v, d: (1 - v * v) * a.d };
    }
    case 'sqrt': {
      const v = Math.sqrt(a.v);
      return { v, d: a.d / (2 * v) };
    }
    case 'cbrt': {
      const v = Math.cbrt(a.v);
      return { v, d: a.d / (3 * v * v) };
    }
    case 'exp': {
      const v = Math.exp(a.v);
      return { v, d: v * a.d };
    }
    case 'log':
    case 'ln': {
      const lnA: Dual = { v: Math.log(a.v), d: a.d / a.v };
      const base = fn === 'log' ? args[1] : undefined;
      if (base === undefined) return lnA;
      const lnB: Dual = { v: Math.log(base.v), d: base.d / base.v };
      return { v: lnA.v / lnB.v, d: (lnA.d * lnB.v - lnA.v * lnB.d) / (lnB.v * lnB.v) };
    }
    case 'log10':
      return { v: Math.log10(a.v), d: a.d / (a.v * Math.LN10) };
    case 'log2':
      return { v: Math.log2(a.v), d: a.d / (a.v * Math.LN2) };
    case 'abs':
      // abs has a corner at 0: no derivative there (ruling 13).
      return { v: Math.abs(a.v), d: a.v === 0 ? Number.NaN : Math.sign(a.v) * a.d };
    case 'ceil':
      // Piecewise constant: a jump at every integer, so no derivative there (ruling 13).
      return { v: Math.ceil(a.v), d: Number.isInteger(a.v) ? Number.NaN : 0 };
    case 'floor':
      return { v: Math.floor(a.v), d: Number.isInteger(a.v) ? Number.NaN : 0 };
    case 'round':
      // Math.round jumps at every k + 0.5.
      return { v: Math.round(a.v), d: Math.abs(a.v % 1) === 0.5 ? Number.NaN : 0 };
    case 'factorial':
      return { v: factorial(a.v), d: a.d === 0 ? 0 : Number.NaN };
    case 'nCr':
    case 'nPr': {
      const r = args[1];
      if (r === undefined) return NAN_DUAL;
      // Defined only at integers: constant in x when both arguments are, otherwise no derivative.
      return { v: choose(fn, a.v, r.v), d: a.d === 0 && r.d === 0 ? 0 : Number.NaN };
    }
    case 'erf':
      return { v: erf(a.v), d: (2 / Math.sqrt(Math.PI)) * Math.exp(-a.v * a.v) * a.d };
    default:
      return NAN_DUAL;
  }
}

/** Forward-mode automatic differentiation with respect to `wrt`. */
export function evalDual(ast: ExpressionNode, ctx: InterpContext, wrt: string): Dual {
  const node = ast;
  if (isConstantNode(node)) return { v: constantValue(node.value), d: 0 };
  if (isSymbolNode(node)) {
    const bound = lookup(ctx, node.name);
    if (typeof bound === 'number') return { v: bound, d: node.name === wrt ? 1 : 0 };
    if (bound !== undefined) return NAN_DUAL;
    const c = INTERP_CONSTANTS.get(node.name);
    return c === undefined ? NAN_DUAL : { v: c, d: 0 };
  }
  if (isUnaryOperatorNode(node)) {
    const a = evalDual(node.args[0], ctx, wrt);
    return node.op === '-' ? { v: -a.v, d: -a.d } : a;
  }
  if (isOperatorNode(node)) {
    const a = evalDual(node.args[0], ctx, wrt);
    const b = evalDual(node.args[1], ctx, wrt);
    return finiteFromFinite(binaryDual(node.op, a, b), [a, b]);
  }
  if (isFunctionNode(node)) {
    const args = node.args.map((arg) => evalDual(arg, ctx, wrt));
    return finiteFromFinite(applyDual(node.fn, args, ctx.angleUnit), args);
  }
  return NAN_DUAL;
}

function binaryDual(op: string, a: Dual, b: Dual): Dual {
  switch (op) {
    case '+':
      return { v: a.v + b.v, d: a.d + b.d };
    case '-':
      return { v: a.v - b.v, d: a.d - b.d };
    case '*':
      return { v: a.v * b.v, d: a.d * b.v + a.v * b.d };
    case '/':
      return { v: a.v / b.v, d: (a.d * b.v - a.v * b.d) / (b.v * b.v) };
    case '^':
      return powDual(a, b);
    case '%':
      return { v: flooredMod(a.v, b.v), d: a.d - Math.floor(a.v / b.v) * b.d };
    default:
      return NAN_DUAL;
  }
}

/** The evalReal rule on the value part: a finite value from a non-finite operand is NaN. */
function finiteFromFinite(result: Dual, operands: readonly Dual[]): Dual {
  return Number.isFinite(result.v) && !operands.every((o) => Number.isFinite(o.v))
    ? NAN_DUAL
    : result;
}

/** Compile once, evaluate many times (scans of 2001 to 4001 points). */
export function compileReal(
  ast: ExpressionNode,
  variable: string,
  ctx: Omit<InterpContext, 'vars'>,
  extra: Readonly<Record<string, number>> = {},
): (x: number) => number {
  const vars: Record<string, number> = { ...extra };
  const context: InterpContext = { vars, angleUnit: ctx.angleUnit };
  return (x: number) => {
    vars[variable] = x;
    return evalReal(ast, context);
  };
}
```

- [ ] **Step 4: Verify and commit.** From the repository root, after `source .claude/run/2026-11-16/bin/env.sh`:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/interp.test.ts`
  Expected: PASS (exit 0), `Tests  19 passed (19)`.
  Run: `pnpm.exe --filter @nextcalc/math-engine exec tsc -b` (the package's `typecheck` script: `tsconfig.src.json` checks `interp.ts` with no ambient types, `tsconfig.test.json` checks the test)
  Expected: exit 0, no output (TypeScript 7.1 dev exits 2 on any error).
  Run: `pnpm.exe exec biome check --error-on-warnings packages/math-engine/src/verify`
  Expected: exit 0, `Checked N files in ...ms. No fixes applied.` and no diagnostics. The code above is already in Biome 2.6.8's format; if your Biome reports formatting only, run the same command with `--write` and re-run it.

```bash
git add packages/math-engine/src/verify/interp.ts packages/math-engine/src/verify/interp.test.ts
git commit -F - <<'MSG'
feat(math-engine): add the independent real and dual-number interpreter

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 6: Outward-rounded intervals and `nonFiniteCause` (`interp.ts`, part 2)

**Files:**
- Modify: `packages/math-engine/src/verify/interp.ts` (append), `packages/math-engine/src/verify/interp.test.ts` (append)

**Tier:** judgment (outward rounding and the pole test against pi are where a subtle error turns into a false Refuted). The code below is complete and was run against these tests at revision time; the judgment is in reviewing it against the rules, not in writing it.

**Interfaces:**
- Consumes: Task 5, exported (`Interval`, `InterpContext`, `evalReal`) and module-private in the same file (`lookup`, `constantValue`, `flooredMod`, `factorial`, `choose`, `erf`, `ANGLE_IN`, `ANGLE_OUT`, `PHI`); `exactRational`, `rat`, `mul`, `cmp`, `Rational` from `./rational` (Task 2); the guards from `../parser/ast` already imported by Task 5. No `unwrap` exists (the parser flattens parentheses).
- Produces (used by Tasks 9, 10 and Plans 3/4 for every interval route of C1):

```ts
export function nextUp(x: number): number;    // next float toward +Infinity (DataView bit step)
export function nextDown(x: number): number;  // -nextUp(-x)
/** Outward-rounded interval arithmetic. [NaN, NaN] when an argument enclosure lies wholly outside a
 *  function's domain; [-Infinity, Infinity] when it straddles a domain boundary or meets a pole. */
export function evalInterval(ast: ExpressionNode, ctx: InterpContext): Interval;
/** Why evalReal is not finite at a point: 'domain', 'pole', else 'overflow'; null when finite. */
export function nonFiniteCause(ast: ExpressionNode, ctx: InterpContext): 'domain' | 'pole' | 'overflow' | null;
/** Integers k with (k + offset)*pi possibly inside [lo, hi], decided exactly from Math.PI < pi < nextUp(Math.PI). */
export function piMultiplesIn(lo: number, hi: number, offset: 0 | 0.5): { readonly ks: readonly number[]; readonly unbounded: boolean };
export function excludesZero(i: Interval): boolean; // i.lo > 0 or i.hi < 0 (false for [NaN, NaN])
```

**Rules (3.8, quoted where marked).**

1. "each `+ − * /` widens its result by one ulp per side (next float up and down, by `DataView` bit steps); each `Math.*` call widens by two ulp." `**` and `%` count as `Math.*` calls (two ulp).
2. Constants: "`pi`/`π` [Math.PI, nextUp(Math.PI)], `e` [Math.E, nextUp(Math.E)], `tau`/`τ` [2·Math.PI, nextUp(2·Math.PI)], `phi`/`φ` [nextDown(φ), nextUp(φ)]". "A literal that is not an integer of magnitude ≤ 2^53 enters as [nextDown(x), nextUp(x)]." A bound variable that is a number enters as the point [x, x]; an `Interval` variable enters as itself; an unknown symbol gives [−∞, ∞] (no information, never structural).
3. Division: "by an enclosure with 0 as an endpoint gives a half-infinite interval (1/[0, w] = [1/w, +∞]) and by one with 0 strictly inside gives [−∞, ∞]"; division by [0, 0] gives [−∞, ∞]. Multiplication uses 0·(±∞) = 0.
4. Integer powers (exponent enclosure is a point integer n): n = 0 gives [1, 1]; odd n maps endpoints; "an even power of an enclosure that contains 0 starts at 0" (lower bound exactly 0, not widened below); n < 0 is 1 divided by the power −n under rule 3. Any other exponent enclosure e: a base wholly below 0 gives [NaN, NaN] when e contains no integer (`Math.ceil(e.lo) > e.hi`) and [−∞, ∞] when it contains one (`0.3/0.1` is 3 as typed, though its float is 2.9999999999999996); a base straddling 0 gives [−∞, ∞]; a base ≥ 0 takes the hull of `**` at the four corners (x^y is monotone in each argument on x ≥ 0), widened two ulp, lower bound clamped at 0; a NaN corner (`1 ** Infinity`) gives [−∞, ∞].
5. "Monotone pieces map endpoints; `sin` and `cos` take the hull up to [−1, 1] across an extremum; a pole inside the interval gives [−∞, ∞]." Extrema and poles are found with `piMultiplesIn`, so "the float nearest π/2, which lies below π/2, is not a pole", "while the typed `pi` enters as an enclosure that contains π, so `csc(pi)` and `tan(pi/2)` give [−∞, ∞]". In DEG the argument is first multiplied by the enclosure [nextDown(nextDown(Math.PI/180)), nextUp(nextUp(Math.PI/180))]; inverse-trig results by [nextDown(nextDown(180/Math.PI)), nextUp(nextUp(180/Math.PI))].
6. Per function (argument enclosure a, after the DEG scaling where it applies; "up2"/"down2" mean two ulp outward):

| Function | Enclosure |
|---|---|
| `sin` | ks = `piMultiplesIn(lo, hi, 0.5)`; `unbounded`, a non-finite end, or `hi − lo ≥ 7` gives [−1, 1]; else lo = −1 if some k is odd, else down2(min(sin lo, sin hi)); hi = 1 if some k is even, else up2(max(...)); clamp to [−1, 1] |
| `cos` | the same with offset 0 (cos(kπ) = (−1)^k: k even is a maximum, odd a minimum) |
| `tan`, `sec` | any k in `piMultiplesIn(lo, hi, 0.5)` or `unbounded` gives [−∞, ∞]; else tan maps endpoints (increasing), sec = 1 / cos(a) by rule 3 |
| `csc`, `cot` | any k in `piMultiplesIn(lo, hi, 0)` or `unbounded` gives [−∞, ∞]; else csc = 1 / sin(a); cot = 1/tan (Task 5) is decreasing: [down2(cot hi), up2(cot lo)] |
| `asin`, `acos` | a wholly outside [−1, 1] gives [NaN, NaN]; partly outside gives [−∞, ∞]; else map endpoints (asin increasing, acos decreasing) |
| `atan`, `sinh`, `tanh`, `cbrt`, `exp` | increasing: map endpoints (exp lower bound clamped at 0) |
| `asec`, `acsc` | acos(1/a) and asin(1/a) through rule 3 and the row above |
| `acot` | [Math.PI/2, nextUp(Math.PI/2)] − atan(a) by interval subtraction (rule 1). Not down2/up2 of the float difference: near 0 it cancels, and acot(1e20) = 1e-20 would fall outside [−2·5e-324, 2·5e-324] |
| `cosh` | containing 0: [1, up2(max(cosh lo, cosh hi))]; else map abs endpoints |
| `sqrt` | hi < 0: [NaN, NaN]; lo < 0 ≤ hi: [−∞, ∞]; else [max(0, down2(sqrt lo)), up2(sqrt hi)] |
| `log` (one argument), `ln`, `log10`, `log2` | hi < 0: [NaN, NaN]; lo < 0 or hi = 0: [−∞, ∞]; lo = 0 < hi: [−∞, up2(f hi)]; else map endpoints. `log(a, b)` is ln(a) / ln(b) by rule 3 |
| `abs` | the usual three cases |
| `floor`, `ceil`, `round` | [f(lo), f(hi)] (monotone, exact) |
| `factorial` | point integer 0..170: down2/up2 of the value (Task 5 rounds the exact BigInt product once, so this encloses n!); point otherwise or hi < 0: [NaN, NaN]; non-point: [−∞, ∞] |
| `nCr`, `nPr` | both arguments points: down2/up2 of the value, [NaN, NaN] outside 0 ≤ r ≤ n integers; otherwise [−∞, ∞] |
| `erf` | increasing: map endpoints, then also widen by 1e-14 times the magnitude; clamp to [−1, 1] (Task 5 clamps its value at 1) |
| `Si`, `Ci`, `li`, unknown | [−∞, ∞] |

7. `%`: two point operands give [down2(r), up2(r)] around the floored modulo r; a divisor enclosure containing 0 gives [−∞, ∞]; otherwise [0, b.hi] for a positive divisor and [b.lo, 0] for a negative one.
8. Any [NaN, NaN] operand propagates [NaN, NaN].

**`piMultiplesIn(lo, hi, offset)` algorithm.** If an end is not finite, abs(lo) or abs(hi) exceeds 2^50, or hi − lo ≥ 8, return `{ ks: [], unbounded: true }`. (Past 2^50 the estimate lo / Math.PI is no longer within a fraction of 1 of lo/π, and past 2^53 `k++` no longer changes k, so `sin(1e20)` would loop forever. A wider enclosure holds multiples of both parities for either offset: sin and cos already return [−1, 1] from width 7, and tan, sec, csc and cot give [−∞, ∞] either way; without the bound, `tan(1000000*x)` over the cell [0, 1] scans 318k multiples, about 0.4 s, which breaks the bounded-check premise of 3.7.) `nonFiniteCause` reads an unbounded scan as no pole (null), the side that never counts. Let P0 = `exactRational(Math.PI)`, P1 = `exactRational(nextUp(Math.PI))`; the true π lies strictly between. For k from `Math.floor(lo / Math.PI - offset) - 1` to `Math.ceil(hi / Math.PI - offset) + 1`: let m = k + offset as a rational (`rat(BigInt(2 * k + 2 * offset), 2n)`). If m = 0 the multiple is exactly 0: keep k when lo ≤ 0 ≤ hi. Otherwise let A and B be the smaller and larger of m·P0 and m·P1 (exact); the true m·π lies strictly inside (A, B). Discard k when B ≤ exactRational(lo) or A ≥ exactRational(hi); otherwise keep it. This is the only place π is compared, and it is exact.

**`nonFiniteCause(ast, ctx)` algorithm.** (a) If `evalReal(ast, ctx)` is finite, return null. (b) Return `cause(ast) ?? 'overflow'`, where `cause(node)` returns null when `evalReal(node)` is finite, else the first non-null `cause(child)` over the children left to right, else the node's own structural cause from the enclosures of its arguments: `/` or `%` whose divisor enclosure contains 0 gives 'pole'; `^` with a point negative integer exponent and a base containing 0 gives 'pole'; with any other exponent, a base wholly below 0 gives 'domain' only when the exponent enclosure contains no integer, else null, and a base containing 0 with an exponent enclosure below 0 gives 'pole'; `sqrt` with hi < 0 gives 'domain'; the log family with hi < 0 gives 'domain' and containing 0 gives 'pole' (and `log(a, b)` with ln b containing 0 gives 'pole'); `asin`, `acos` wholly outside [−1, 1], and `asec`, `acsc` wholly inside (−1, 1), give 'domain'; `tan`, `sec` containing an odd multiple of π/2, and `csc`, `cot` containing a multiple of π, give 'pole' (the argument enclosure is DEG-scaled first, as in rule 5); `factorial` at a point that is not an integer in 0..170 gives 'domain'; `nCr`, `nPr` at two points outside 0 ≤ r ≤ n integers give 'domain'; anything else (including unknown symbols and functions) gives null. An operand that underflowed gives null in place of 'pole' (the divisor of `/` and `%`, the base of `^`, the argument of the log family, `csc` and `cot`): `underflowed(node)` holds when `evalReal(node)` is below 2^−1022 in magnitude only because a non-zero value rounded toward 0 (`exp` of a finite argument; `*`, `/`, `^` of finite operands that are non-zero or themselves underflowed, with a non-zero right operand for `/` and `^`; `+`, `-` of finite operands that are each 0 or underflowed, at least one underflowed; `%` of an underflowed left operand by a finite non-zero divisor; unary minus, `sqrt`, `cbrt`, `abs`, `sin`, `tan`, `asin`, `atan`, `sinh`, `tanh` of an underflowed argument). Without it `ln(exp(x)) - x` at x = −800 reads as a pole, and an all-reals probe of that true identity would be Refuted; underflow, like overflow, never counts. Likewise an operand that is itself not finite gives null in place of 'pole' (an overflow fed into a reciprocal, 1/Inf = 0, is no zero: `ln(1/(x^2+1)^300) + 300*ln(x^2+1)` at x = 5 is a true identity), and the divisor of `/` and `%` must also be exactly 0 as a float, not merely enclosed with 0 (ruling 14). A pole needs a finite, non-underflowed operand under the pole test, and for `/` and `%` a float divisor of exactly 0; otherwise the cause is overflow. Only 'domain' and 'pole' are structural (3.7).

- [ ] **Step 1: Failing tests.** In `packages/math-engine/src/verify/interp.test.ts`, replace the import from `./interp` with the multi-line import below (Biome sorts the names), then append the test block after the last `describe`:

```ts
import {
  compileReal,
  containsFunction,
  evalDual,
  evalInterval,
  evalReal,
  excludesZero,
  type InterpContext,
  nextDown,
  nextUp,
  nonFiniteCause,
  piMultiplesIn,
} from './interp';
```

```ts
describe('nextUp and nextDown', () => {
  it('step by one float', () => {
    expect(nextUp(1)).toBe(1 + Number.EPSILON);
    expect(nextDown(1)).toBe(1 - Number.EPSILON / 2);
    expect(nextUp(0)).toBe(Number.MIN_VALUE);
    expect(nextUp(-Number.MIN_VALUE) === 0).toBe(true);
    expect(nextUp(Number.MAX_VALUE)).toBe(Number.POSITIVE_INFINITY);
    expect(nextDown(-Number.MAX_VALUE)).toBe(Number.NEGATIVE_INFINITY);
    expect(nextUp(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('piMultiplesIn (exact pole and extremum test)', () => {
  it('does not treat the float nearest pi/2 as a pole', () => {
    expect(piMultiplesIn(Math.PI / 2, Math.PI / 2, 0.5).ks).toEqual([]);
  });
  it('finds pi inside the enclosure of the typed pi', () => {
    expect(piMultiplesIn(Math.PI, nextUp(Math.PI), 0).ks).toEqual([1]);
  });
  it('finds 0 exactly and reports huge ranges as unbounded', () => {
    expect(piMultiplesIn(-1, 1, 0).ks).toEqual([0]);
    expect(piMultiplesIn(0, 2 ** 21, 0).unbounded).toBe(true);
    expect(piMultiplesIn(0, 7.5, 0).ks).toEqual([0, 1, 2]);
    expect(piMultiplesIn(0, 8, 0).unbounded).toBe(true);
    expect(piMultiplesIn(1e20, 1e20, 0.5).unbounded).toBe(true);
  });
});

describe('evalInterval (3.8)', () => {
  const iv = (s: string, vars: InterpContext['vars'] = {}) => evalInterval(parse(s), rad(vars));
  const all: readonly MathFunction[] = [
    'sin',
    'cos',
    'tan',
    'sec',
    'csc',
    'cot',
    'asin',
    'acos',
    'atan',
    'asec',
    'acsc',
    'acot',
    'sinh',
    'cosh',
    'tanh',
    'sqrt',
    'cbrt',
    'exp',
    'log',
    'ln',
    'log10',
    'log2',
    'abs',
    'ceil',
    'floor',
    'round',
    'factorial',
    'erf',
  ];

  it('encloses point constants so sin(pi) contains 0', () => {
    const s = iv('sin(pi)');
    expect(s.lo <= 0 && 0 <= s.hi).toBe(true);
  });

  it('keeps tan at the float nearest pi/2 finite and away from 0', () => {
    const t = iv('tan(x)', { x: Math.PI / 2 });
    expect(excludesZero(t)).toBe(true);
    expect(t.lo <= 16331239353195370 && 16331239353195370 <= t.hi).toBe(true);
  });

  it('meets the poles of the typed pi', () => {
    for (const s of ['csc(pi)', 'cot(pi)', '1/sin(pi)', 'tan(pi/2)']) {
      expect(iv(s)).toEqual({ lo: Number.NEGATIVE_INFINITY, hi: Number.POSITIVE_INFINITY });
    }
  });

  it('gives a half-infinite enclosure for 1/x^2 over a panel touching 0', () => {
    const r = iv('1/x^2', { x: { lo: 0, hi: 2.5e-4 } });
    expect(r.hi).toBe(Number.POSITIVE_INFINITY);
    expect(r.lo).toBeLessThanOrEqual(1.6e7);
    expect(r.lo).toBeGreaterThan(1.6e7 * (1 - 1e-12));
  });

  it('marks domain errors empty and straddles whole', () => {
    expect(Number.isNaN(iv('sqrt(x)', { x: -2 }).lo)).toBe(true);
    expect(iv('sqrt(x)', { x: { lo: -1, hi: 1 } })).toEqual({
      lo: Number.NEGATIVE_INFINITY,
      hi: Number.POSITIVE_INFINITY,
    });
    expect(excludesZero({ lo: Number.NaN, hi: Number.NaN })).toBe(false);
    const p = iv('x^(4/2)', { x: -3 });
    expect(p.lo <= 9 && 9 <= p.hi).toBe(true);
    expect(Number.isNaN(iv('nCr(x, 2)', { x: 2.5 }).lo)).toBe(true);
    const c = iv('nCr(52, 5)');
    expect(c.lo <= 2598960 && 2598960 <= c.hi).toBe(true);
  });

  it('encloses acot(x) = pi/2 - atan(x) past the cancellation near 0', () => {
    const r = iv('acot(x)', { x: 1e20 });
    expect(r.lo <= 1e-20 && 1e-20 <= r.hi).toBe(true);
  });

  it('keeps the rounding of sin((x + 10^11) - 10^11) - sin(x) inside an enclosure of 0 (2.1 row 40)', () => {
    for (const x of [-4.2, -1.234, 0.5, 3.3]) {
      const r = iv('sin((x + 10^11) - 10^11) - sin(x)', { x });
      expect(r.lo <= 0 && 0 <= r.hi).toBe(true);
    }
  });

  it('contains the evalReal value at 2000 random ASTs', () => {
    fc.assert(
      fc.property(
        astArbitrary(all, ['+', '-', '*', '/', '^', '%'], 4),
        fc.double({ min: -5, max: 5, noNaN: true }),
        (ast, x) => {
          const v = evalReal(ast, rad({ x }));
          if (!Number.isFinite(v)) return;
          const r = evalInterval(ast, rad({ x }));
          expect(r.lo <= v && v <= r.hi).toBe(true);
        },
      ),
      { numRuns: 2000 },
    );
  }, 60_000);

  it('contains the evalReal value at 2000 random ASTs in DEG', () => {
    fc.assert(
      fc.property(
        astArbitrary(all, ['+', '-', '*', '/', '^', '%'], 4),
        fc.oneof(
          fc.double({ min: -720, max: 720, noNaN: true }),
          fc.integer({ min: -720, max: 720 }),
        ),
        (ast, x) => {
          const v = evalReal(ast, deg({ x }));
          if (!Number.isFinite(v)) return;
          const r = evalInterval(ast, deg({ x }));
          expect(r.lo <= v && v <= r.hi).toBe(true);
        },
      ),
      { numRuns: 2000 },
    );
  }, 60_000);
});

describe('nonFiniteCause (3.8)', () => {
  const cause = (s: string, x: number) => nonFiniteCause(parse(s), rad({ x }));

  it('classifies the three reference cases', () => {
    expect(cause('sqrt(x)^2 - x', -2)).toBe('domain');
    expect(cause('1/(x - 0.005)', 0.005)).toBe('pole');
    expect(cause('exp(x)*(x - 1000)', 1000)).toBe('overflow');
  });

  it('classifies the other structural causes and is null when finite', () => {
    expect(cause('x^2', 3)).toBeNull();
    expect(cause('tan(x)', Math.PI / 2)).toBeNull();
    expect(cause('ln(x)', 0)).toBe('pole');
    expect(cause('asin(x)', 2)).toBe('domain');
    expect(cause('x^0.5', -1)).toBe('domain');
    expect(cause('y + x', 1)).toBe('overflow');
    expect(cause('x^(0.3/0.1)', -2)).toBe('overflow');
    expect(cause('nCr(x, 2)', 2.5)).toBe('domain');
    // An operand that underflowed is no zero of the true expression, so no pole.
    expect(cause('ln(exp(x)) - x', -800)).toBe('overflow');
    expect(cause('ln(x^2)', 1e-170)).toBe('overflow');
    expect(cause('1/(2*exp(x)^2)', -400)).toBe('overflow');
    expect(cause('cot(exp(x))', -800)).toBe('overflow');
    expect(cause('x^(-2)', 0)).toBe('pole');
    expect(cause('1/(0*x)', 1)).toBe('pole');
  });

  it('reads a pole only through a finite, non-underflowed operand and a float divisor of 0 (ruling 14)', () => {
    expect(cause('ln(1/exp(x)) + x', 710)).toBe('overflow');
    expect(cause('1/(1/exp(x))', 800)).toBe('overflow');
    expect(cause('ln(1/(x^2+1)^300) + 300*ln(x^2+1)', 5)).toBe('overflow');
    expect(cause('ln(exp(x) + exp(x)) - x', -800)).toBe('overflow');
    expect(cause('ln(exp(x) % 1) - x', -800)).toBe('overflow');
    expect(cause('exp(1000)/(x - 0.1)', nextUp(0.1))).toBe('overflow');
    // The genuine poles stay poles.
    expect(cause('exp(-1/x^2)', 0)).toBe('pole');
    expect(nonFiniteCause(parse('tan(x)'), deg({ x: 90 }))).toBe('pole');
    expect(nonFiniteCause(parse('csc(x)'), deg({ x: 180 }))).toBe('pole');
  });

  it('tests a long sum of underflowed terms for underflow in polynomial time (ruling 16)', () => {
    // Revision ruling 8 forbids real-clock tests that hang on a time budget; this one times only our
    // own call, with a generous bound: an underflow test that recurses twice per operand takes
    // minutes on this 30-term chain (2.5 to 4 s already at 22 terms), the fixed one milliseconds.
    const n = 30;
    const terms = [
      ...Array.from({ length: n / 2 }, () => '+ exp(-745)'),
      ...Array.from({ length: n / 2 }, () => '- exp(-745)'),
    ];
    const ast = parse(`ln(0 ${terms.join(' ')})`);
    const start = performance.now();
    const c = nonFiniteCause(ast, rad({ x: 0 }));
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(1000);
    expect(c).not.toBe('pole');
    expect(c).not.toBe('domain');
  });
});
```

- [ ] **Step 2: Run, expect RED.** From the repository root, after `source .claude/run/2026-11-16/bin/env.sh`:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/interp.test.ts`
  Expected: FAIL (exit 1), `Tests  17 failed | 19 passed (36)`. The 19 Task 5 tests pass; each new test fails with `TypeError: nextUp is not a function` (or the same message for `piMultiplesIn`, `evalInterval` or `nonFiniteCause`). Vitest inlines source modules, so a missing named export reads as undefined; there is no SyntaxError.

- [ ] **Step 3: Implement (literal code).** In `packages/math-engine/src/verify/interp.ts`, add `import { cmp, exactRational, mul as mulRat, type Rational, rat } from './rational';` above `import type { AngleUnit } from './types';`, change the file's header comment from "numbers and (Task 6) outward-rounded intervals." to "numbers, outward-rounded intervals and the non-finite cause of a point value.", then append:

```ts
const BITS = new DataView(new ArrayBuffer(8));

export function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Number.POSITIVE_INFINITY) return x;
  if (x === 0) return Number.MIN_VALUE;
  BITS.setFloat64(0, x);
  const bits = BITS.getBigUint64(0);
  BITS.setBigUint64(0, x > 0 ? bits + 1n : bits - 1n);
  return BITS.getFloat64(0);
}

export function nextDown(x: number): number {
  return -nextUp(-x);
}

const down2 = (x: number): number => nextDown(nextDown(x));
const up2 = (x: number): number => nextUp(nextUp(x));
const EMPTY: Interval = { lo: Number.NaN, hi: Number.NaN };
const WHOLE: Interval = { lo: Number.NEGATIVE_INFINITY, hi: Number.POSITIVE_INFINITY };
const isEmpty = (i: Interval): boolean => Number.isNaN(i.lo) || Number.isNaN(i.hi);
const point = (x: number): Interval => (Number.isNaN(x) ? EMPTY : { lo: x, hi: x });

export function excludesZero(i: Interval): boolean {
  return i.lo > 0 || i.hi < 0;
}

/** 0 * (+-Infinity) is 0 in interval products. */
const times = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : a * b);

function addI(a: Interval, b: Interval): Interval {
  if (isEmpty(a) || isEmpty(b)) return EMPTY;
  const lo = a.lo + b.lo;
  const hi = a.hi + b.hi;
  return {
    lo: Number.isNaN(lo) ? Number.NEGATIVE_INFINITY : nextDown(lo),
    hi: Number.isNaN(hi) ? Number.POSITIVE_INFINITY : nextUp(hi),
  };
}

function negI(a: Interval): Interval {
  return { lo: -a.hi, hi: -a.lo };
}

function mulI(a: Interval, b: Interval): Interval {
  if (isEmpty(a) || isEmpty(b)) return EMPTY;
  const p = [times(a.lo, b.lo), times(a.lo, b.hi), times(a.hi, b.lo), times(a.hi, b.hi)];
  return { lo: nextDown(Math.min(...p)), hi: nextUp(Math.max(...p)) };
}

function recipI(b: Interval): Interval {
  if (isEmpty(b)) return EMPTY;
  if (b.lo > 0 || b.hi < 0) return { lo: nextDown(1 / b.hi), hi: nextUp(1 / b.lo) };
  if (b.lo === 0 && b.hi === 0) return WHOLE;
  if (b.lo === 0) return { lo: nextDown(1 / b.hi), hi: Number.POSITIVE_INFINITY };
  if (b.hi === 0) return { lo: Number.NEGATIVE_INFINITY, hi: nextUp(1 / b.lo) };
  return WHOLE;
}

function divI(a: Interval, b: Interval): Interval {
  if (isEmpty(a) || isEmpty(b)) return EMPTY;
  if (b.lo <= 0 && b.hi >= 0 && !(b.lo === 0 || b.hi === 0)) return WHOLE;
  if (b.lo === 0 && b.hi === 0) return WHOLE;
  return mulI(a, recipI(b));
}

/** Integers k with (k + offset)*pi possibly in [lo, hi]; exact, from Math.PI < pi < nextUp(Math.PI). */
export function piMultiplesIn(
  lo: number,
  hi: number,
  offset: 0 | 0.5,
): { readonly ks: readonly number[]; readonly unbounded: boolean } {
  // Past 2^50, lo / Math.PI is no longer within a fraction of 1 of lo/pi, and k++ stops counting
  // past 2^53; a width of 8 or more holds multiples of both parities for either offset, so the scan
  // would decide nothing: report such enclosures as unbounded (sin, cos give [-1, 1]; tan, sec,
  // csc, cot give [-inf, inf]).
  if (
    !Number.isFinite(lo) ||
    !Number.isFinite(hi) ||
    Math.abs(lo) > 2 ** 50 ||
    Math.abs(hi) > 2 ** 50 ||
    hi - lo >= 8
  ) {
    return { ks: [], unbounded: true };
  }
  const loR = exactRational(lo);
  const hiR = exactRational(hi);
  const p0 = exactRational(Math.PI);
  const p1 = exactRational(nextUp(Math.PI));
  if (loR === null || hiR === null || p0 === null || p1 === null)
    return { ks: [], unbounded: true };
  const ks: number[] = [];
  const first = Math.floor(lo / Math.PI - offset) - 1;
  const last = Math.ceil(hi / Math.PI - offset) + 1;
  for (let k = first; k <= last; k++) {
    const m: Rational = rat(BigInt(2 * k + 2 * offset), 2n);
    if (m.n === 0n) {
      if (lo <= 0 && 0 <= hi) ks.push(k);
      continue;
    }
    const x0 = mulRat(m, p0);
    const x1 = mulRat(m, p1);
    const a = cmp(x0, x1) < 0 ? x0 : x1;
    const b = cmp(x0, x1) < 0 ? x1 : x0;
    if (cmp(b, loR) <= 0 || cmp(a, hiR) >= 0) continue;
    ks.push(k);
  }
  return { ks, unbounded: false };
}

const ONE: Interval = { lo: 1, hi: 1 };
const UNIT: Interval = { lo: -1, hi: 1 };
const PI_I: Interval = { lo: Math.PI, hi: nextUp(Math.PI) };
const TAU_I: Interval = { lo: 2 * Math.PI, hi: nextUp(2 * Math.PI) };
const PHI_I: Interval = { lo: nextDown(PHI), hi: nextUp(PHI) };
/** Math.PI / 2 is exact (a halving) and lies below pi/2. */
const HALF_PI_I: Interval = { lo: Math.PI / 2, hi: nextUp(Math.PI / 2) };
const DEG_IN: Interval = { lo: down2(Math.PI / 180), hi: up2(Math.PI / 180) };
const DEG_OUT: Interval = { lo: down2(180 / Math.PI), hi: up2(180 / Math.PI) };

/** Enclosures of the named constants (rule 2); the names are those of INTERP_CONSTANTS. */
const CONSTANT_ENCLOSURES: ReadonlyMap<string, Interval> = new Map([
  ['pi', PI_I],
  ['π', PI_I],
  ['e', { lo: Math.E, hi: nextUp(Math.E) }],
  ['tau', TAU_I],
  ['τ', TAU_I],
  ['phi', PHI_I],
  ['φ', PHI_I],
]);

const containsZero = (i: Interval): boolean => i.lo <= 0 && 0 <= i.hi;
const isPoint = (i: Interval): boolean => i.lo === i.hi;

function subI(a: Interval, b: Interval): Interval {
  return addI(a, negI(b));
}

/** a^n for an integer n >= 1 (rule 4). */
function intPowI(a: Interval, n: number): Interval {
  const lo = a.lo ** n;
  const hi = a.hi ** n;
  if (n % 2 === 1) return { lo: down2(lo), hi: up2(hi) };
  if (a.lo >= 0) return { lo: Math.max(0, down2(lo)), hi: up2(hi) };
  if (a.hi <= 0) return { lo: Math.max(0, down2(hi)), hi: up2(lo) };
  return { lo: 0, hi: up2(Math.max(lo, hi)) };
}

/** Rule 4. */
function powI(a: Interval, e: Interval): Interval {
  if (isEmpty(a) || isEmpty(e)) return EMPTY;
  if (isPoint(e) && Number.isInteger(e.lo)) {
    const n = e.lo;
    if (n === 0) return ONE;
    return n > 0 ? intPowI(a, n) : divI(ONE, intPowI(a, -n));
  }
  if (a.hi < 0) return Math.ceil(e.lo) > e.hi ? EMPTY : WHOLE;
  if (a.lo < 0) return WHOLE;
  const corners = [a.lo ** e.lo, a.lo ** e.hi, a.hi ** e.lo, a.hi ** e.hi];
  // 1 ** Infinity is NaN in JavaScript: no information, never empty.
  if (corners.some(Number.isNaN)) return WHOLE;
  return { lo: Math.max(0, down2(Math.min(...corners))), hi: up2(Math.max(...corners)) };
}

/** Rule 7. */
function modI(a: Interval, b: Interval): Interval {
  if (isEmpty(a) || isEmpty(b)) return EMPTY;
  if (containsZero(b)) return WHOLE;
  if (isPoint(a) && isPoint(b)) {
    const r = flooredMod(a.lo, b.lo);
    return Number.isNaN(r) ? EMPTY : { lo: down2(r), hi: up2(r) };
  }
  return b.lo > 0 ? { lo: 0, hi: b.hi } : { lo: b.lo, hi: 0 };
}

/** Map an increasing (or decreasing) function over the endpoints, two ulp outward. */
function monotoneI(a: Interval, f: (x: number) => number, increasing: boolean): Interval {
  const fl = f(a.lo);
  const fh = f(a.hi);
  return increasing ? { lo: down2(fl), hi: up2(fh) } : { lo: down2(fh), hi: up2(fl) };
}

/** True when the argument enclosure may hold a multiple (k + offset)*pi, or is too wide to tell. */
function meetsPiMultiple(a: Interval, offset: 0 | 0.5): boolean {
  const { ks, unbounded } = piMultiplesIn(a.lo, a.hi, offset);
  return unbounded || ks.length > 0;
}

/** sin (offset 0.5) and cos (offset 0): extrema at (k + offset)*pi, a maximum for even k. */
function sinCosI(a: Interval, offset: 0 | 0.5, f: (x: number) => number): Interval {
  if (a.hi - a.lo >= 7) return UNIT;
  const { ks, unbounded } = piMultiplesIn(a.lo, a.hi, offset);
  if (unbounded) return UNIT;
  const fl = f(a.lo);
  const fh = f(a.hi);
  return {
    lo: ks.some((k) => k % 2 !== 0) ? -1 : Math.max(-1, down2(Math.min(fl, fh))),
    hi: ks.some((k) => k % 2 === 0) ? 1 : Math.min(1, up2(Math.max(fl, fh))),
  };
}

function asinAcosI(a: Interval, increasing: boolean, f: (x: number) => number): Interval {
  if (a.hi < -1 || a.lo > 1) return EMPTY;
  if (a.lo < -1 || a.hi > 1) return WHOLE;
  return monotoneI(a, f, increasing);
}

/** ln, log10, log2 and one-argument log. */
function logI(a: Interval, f: (x: number) => number): Interval {
  if (a.hi < 0) return EMPTY;
  if (a.lo < 0 || a.hi === 0) return WHOLE;
  if (a.lo === 0) return { lo: Number.NEGATIVE_INFINITY, hi: up2(f(a.hi)) };
  return monotoneI(a, f, true);
}

function applyInterval(fn: string, args: readonly Interval[], unit: AngleUnit): Interval {
  const raw = args[0];
  if (raw === undefined) return EMPTY;
  const a = unit === 'deg' && ANGLE_IN.has(fn) ? mulI(raw, DEG_IN) : raw;
  const inner = applyIntervalRad(fn, a, args[1]);
  return unit === 'deg' && ANGLE_OUT.has(fn) ? mulI(inner, DEG_OUT) : inner;
}

function applyIntervalRad(fn: string, a: Interval, b: Interval | undefined): Interval {
  switch (fn) {
    case 'sin':
      return sinCosI(a, 0.5, Math.sin);
    case 'cos':
      return sinCosI(a, 0, Math.cos);
    case 'tan':
      return meetsPiMultiple(a, 0.5) ? WHOLE : monotoneI(a, Math.tan, true);
    case 'sec':
      return meetsPiMultiple(a, 0.5) ? WHOLE : divI(ONE, sinCosI(a, 0, Math.cos));
    case 'csc':
      return meetsPiMultiple(a, 0) ? WHOLE : divI(ONE, sinCosI(a, 0.5, Math.sin));
    case 'cot':
      return meetsPiMultiple(a, 0) ? WHOLE : monotoneI(a, (x) => 1 / Math.tan(x), false);
    case 'asin':
      return asinAcosI(a, true, Math.asin);
    case 'acos':
      return asinAcosI(a, false, Math.acos);
    case 'asec':
      return asinAcosI(divI(ONE, a), false, Math.acos);
    case 'acsc':
      return asinAcosI(divI(ONE, a), true, Math.asin);
    case 'atan':
      return monotoneI(a, Math.atan, true);
    case 'acot':
      // pi/2 - atan(a) by interval subtraction: near 0 the float subtraction cancels, so two ulp of
      // the result would not cover the error of Math.PI / 2.
      return subI(HALF_PI_I, monotoneI(a, Math.atan, true));
    case 'sinh':
      return monotoneI(a, Math.sinh, true);
    case 'tanh':
      return monotoneI(a, Math.tanh, true);
    case 'cbrt':
      return monotoneI(a, Math.cbrt, true);
    case 'exp': {
      const r = monotoneI(a, Math.exp, true);
      return { lo: Math.max(0, r.lo), hi: r.hi };
    }
    case 'cosh': {
      if (containsZero(a)) return { lo: 1, hi: up2(Math.max(Math.cosh(a.lo), Math.cosh(a.hi))) };
      const m = Math.min(Math.abs(a.lo), Math.abs(a.hi));
      const M = Math.max(Math.abs(a.lo), Math.abs(a.hi));
      return { lo: Math.max(1, down2(Math.cosh(m))), hi: up2(Math.cosh(M)) };
    }
    case 'sqrt':
      if (a.hi < 0) return EMPTY;
      if (a.lo < 0) return WHOLE;
      return { lo: Math.max(0, down2(Math.sqrt(a.lo))), hi: up2(Math.sqrt(a.hi)) };
    case 'log':
      return b === undefined ? logI(a, Math.log) : divI(logI(a, Math.log), logI(b, Math.log));
    case 'ln':
      return logI(a, Math.log);
    case 'log10':
      return logI(a, Math.log10);
    case 'log2':
      return logI(a, Math.log2);
    case 'abs':
      if (a.lo >= 0) return a;
      if (a.hi <= 0) return negI(a);
      return { lo: 0, hi: Math.max(-a.lo, a.hi) };
    case 'ceil':
      return { lo: Math.ceil(a.lo), hi: Math.ceil(a.hi) };
    case 'floor':
      return { lo: Math.floor(a.lo), hi: Math.floor(a.hi) };
    case 'round':
      return { lo: Math.round(a.lo), hi: Math.round(a.hi) };
    case 'factorial': {
      if (a.hi < 0) return EMPTY;
      if (!isPoint(a)) return WHOLE;
      const v = factorial(a.lo);
      return Number.isNaN(v) ? EMPTY : { lo: down2(v), hi: up2(v) };
    }
    case 'nCr':
    case 'nPr': {
      if (b === undefined) return EMPTY;
      if (!isPoint(a) || !isPoint(b)) return WHOLE;
      const v = choose(fn, a.lo, b.lo);
      return Number.isNaN(v) ? EMPTY : { lo: down2(v), hi: up2(v) };
    }
    case 'erf': {
      const lo = erf(a.lo);
      const hi = erf(a.hi);
      return {
        lo: Math.max(-1, down2(lo - 1e-14 * Math.abs(lo))),
        hi: Math.min(1, up2(hi + 1e-14 * Math.abs(hi))),
      };
    }
    default:
      return WHOLE; // Si, Ci, li and unknown names: no information
  }
}

/** Outward-rounded interval arithmetic (spec 3.8). */
export function evalInterval(ast: ExpressionNode, ctx: InterpContext): Interval {
  if (isConstantNode(ast)) {
    const v = constantValue(ast.value);
    if (Number.isNaN(v)) return EMPTY;
    return Number.isInteger(v) && Math.abs(v) <= 2 ** 53
      ? point(v)
      : { lo: nextDown(v), hi: nextUp(v) };
  }
  if (isSymbolNode(ast)) {
    const bound = lookup(ctx, ast.name);
    if (typeof bound === 'number') return point(bound);
    if (bound !== undefined) return bound;
    return CONSTANT_ENCLOSURES.get(ast.name) ?? WHOLE;
  }
  if (isUnaryOperatorNode(ast)) {
    const a = evalInterval(ast.args[0], ctx);
    return ast.op === '-' ? negI(a) : a;
  }
  if (isOperatorNode(ast)) {
    const a = evalInterval(ast.args[0], ctx);
    const b = evalInterval(ast.args[1], ctx);
    switch (ast.op) {
      case '+':
        return addI(a, b);
      case '-':
        return subI(a, b);
      case '*':
        return mulI(a, b);
      case '/':
        return divI(a, b);
      case '^':
        return powI(a, b);
      case '%':
        return modI(a, b);
    }
  }
  if (isFunctionNode(ast)) {
    const args = ast.args.map((arg) => evalInterval(arg, ctx));
    if (args.some(isEmpty)) return EMPTY;
    return applyInterval(ast.fn, args, ctx.angleUnit);
  }
  return WHOLE; // a RelationalNode has no value: no information
}

type Structural = 'domain' | 'pole';

/** The smallest normal float; below it a float may be a non-zero value rounded toward 0. */
const MIN_NORMAL = 2 ** -1022;
/**
 * Functions whose value is below MIN_NORMAL only when their argument is (f(t) is 0 at 0 and tiny
 * near it: c*t for most, t^(1/2) and t^(1/3) for sqrt and cbrt).
 */
const TINY_AT_TINY: ReadonlySet<string> = new Set([
  'sqrt',
  'cbrt',
  'abs',
  'sin',
  'tan',
  'asin',
  'atan',
  'sinh',
  'tanh',
]);

/**
 * True when evalReal(node) is below MIN_NORMAL only because a non-zero value underflowed: exp of a
 * finite argument; a product, quotient or power of finite operands that are non-zero or themselves
 * underflowed; a sum or difference of finite operands that are each 0 or underflowed, at least one
 * underflowed; a floored modulo of an underflowed operand by a finite non-zero divisor. Such a node
 * is not known to be a zero of the true expression, so it is no pole of the node above it (3.7:
 * overflow never counts, and neither does underflow).
 */
function underflowed(node: ExpressionNode, ctx: InterpContext): boolean {
  if (!(Math.abs(evalReal(node, ctx)) < MIN_NORMAL)) return false;
  const nonZero = (child: ExpressionNode): boolean => {
    const v = evalReal(child, ctx);
    return Number.isFinite(v) && (v !== 0 || underflowed(child, ctx));
  };
  if (isUnaryOperatorNode(node)) return underflowed(node.args[0], ctx);
  if (isOperatorNode(node)) {
    const [left, right] = node.args;
    if (node.op === '*') return nonZero(left) && nonZero(right);
    if (node.op === '+' || node.op === '-') {
      // One underflow test per operand: testing twice doubles the work at every term of a chain.
      const flags = [left, right].map((c) => {
        const v = evalReal(c, ctx);
        return { ok: Number.isFinite(v), zero: v === 0, under: underflowed(c, ctx) };
      });
      return flags.every((f) => f.ok && (f.zero || f.under)) && flags.some((f) => f.under);
    }
    const r = evalReal(right, ctx);
    if (node.op === '%') return underflowed(left, ctx) && Number.isFinite(r) && r !== 0;
    if (node.op !== '/' && node.op !== '^') return false;
    return nonZero(left) && Number.isFinite(r) && r !== 0;
  }
  if (!isFunctionNode(node)) return false;
  const arg = node.args[0];
  if (arg === undefined) return false;
  if (node.fn === 'exp') return Number.isFinite(evalReal(arg, ctx));
  return TINY_AT_TINY.has(node.fn) && underflowed(arg, ctx);
}

/**
 * The structural cause a node itself adds, read from the enclosures of its arguments. A pole needs
 * a finite, non-underflowed operand under the pole test, and for `/` and `%` a float divisor of
 * exactly 0 (ruling 14): an overflowed operand (1/Inf is 0) or a divisor whose enclosure merely
 * touches 0 is not a proven pole, so the cause falls through to overflow.
 */
function ownCause(ast: ExpressionNode, ctx: InterpContext): Structural | null {
  const finite = (node: ExpressionNode): boolean => Number.isFinite(evalReal(node, ctx));
  if (isOperatorNode(ast)) {
    const [left, right] = ast.args;
    const a = evalInterval(left, ctx);
    const b = evalInterval(right, ctx);
    if (ast.op === '/' || ast.op === '%') {
      return containsZero(b) &&
        finite(right) &&
        evalReal(right, ctx) === 0 &&
        !underflowed(right, ctx)
        ? 'pole'
        : null;
    }
    if (ast.op !== '^') return null;
    if (isPoint(b) && Number.isInteger(b.lo)) {
      return b.lo < 0 && containsZero(a) && finite(left) && !underflowed(left, ctx) ? 'pole' : null;
    }
    if (a.hi < 0) return Math.ceil(b.lo) > b.hi ? 'domain' : null;
    return containsZero(a) && b.hi < 0 && finite(left) && !underflowed(left, ctx) ? 'pole' : null;
  }
  if (!isFunctionNode(ast)) return null;
  const raw = ast.args[0];
  if (raw === undefined) return null;
  const scaled = evalInterval(raw, ctx);
  const a = ctx.angleUnit === 'deg' && ANGLE_IN.has(ast.fn) ? mulI(scaled, DEG_IN) : scaled;
  const second = ast.args[1];
  switch (ast.fn) {
    case 'sqrt':
      return a.hi < 0 ? 'domain' : null;
    case 'log':
    case 'ln':
    case 'log10':
    case 'log2': {
      if (a.hi < 0) return 'domain';
      if (containsZero(a)) return finite(raw) && !underflowed(raw, ctx) ? 'pole' : null;
      if (second === undefined) return null;
      const base = evalInterval(second, ctx);
      if (base.hi < 0) return 'domain';
      return containsZero(logI(base, Math.log)) && finite(second) ? 'pole' : null;
    }
    case 'asin':
    case 'acos':
      return a.hi < -1 || a.lo > 1 ? 'domain' : null;
    case 'asec':
    case 'acsc':
      return a.lo > -1 && a.hi < 1 ? 'domain' : null;
    case 'tan':
    case 'sec':
      return finite(raw) && piMultiplesIn(a.lo, a.hi, 0.5).ks.length > 0 ? 'pole' : null;
    case 'csc':
    case 'cot':
      return finite(raw) && piMultiplesIn(a.lo, a.hi, 0).ks.length > 0 && !underflowed(raw, ctx)
        ? 'pole'
        : null;
    case 'factorial':
      return isPoint(a) && Number.isNaN(factorial(a.lo)) ? 'domain' : null;
    case 'nCr':
    case 'nPr': {
      if (second === undefined) return null;
      const r = evalInterval(second, ctx);
      return isPoint(a) && isPoint(r) && Number.isNaN(choose(ast.fn, a.lo, r.lo)) ? 'domain' : null;
    }
    default:
      return null;
  }
}

/** null when evalReal(node) is finite; else the first structural cause found below, else the node's own. */
function structuralCause(ast: ExpressionNode, ctx: InterpContext): Structural | null {
  if (Number.isFinite(evalReal(ast, ctx))) return null;
  for (const child of ast.args ?? []) {
    const c = structuralCause(child, ctx);
    if (c !== null) return c;
  }
  return ownCause(ast, ctx);
}

/** Why evalReal is not finite at a point: 'domain', 'pole', else 'overflow'; null when finite. */
export function nonFiniteCause(
  ast: ExpressionNode,
  ctx: InterpContext,
): 'domain' | 'pole' | 'overflow' | null {
  if (Number.isFinite(evalReal(ast, ctx))) return null;
  return structuralCause(ast, ctx) ?? 'overflow';
}
```

Review it against the rules before committing: every `Math.*` result passes through `down2`/`up2` (or a `monotoneI` that does), every `+ - * /` through `nextDown`/`nextUp` (inside `addI`, `mulI`, `recipI`), every pole and extremum test goes through `piMultiplesIn`, and `CONSTANT_ENCLOSURES` names the same constants as `INTERP_CONSTANTS`.

- [ ] **Step 4: Verify and commit.** From the repository root, after `source .claude/run/2026-11-16/bin/env.sh`:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/interp.test.ts`
  Expected: PASS (exit 0), `Tests  36 passed (36)`. If either 2000-AST containment property fails, the shrunk counterexample names an operation whose enclosure misses the float that `evalReal` computes: widen that operation as rule 1 says, never the test.
  Run: `pnpm.exe --filter @nextcalc/math-engine exec tsc -b`
  Expected: exit 0, no output.
  Run: `pnpm.exe exec biome check --error-on-warnings packages/math-engine/src/verify`
  Expected: exit 0, `Checked N files in ...ms. No fixes applied.` and no diagnostics (the code above is in Biome 2.6.8's format).

```bash
git add packages/math-engine/src/verify/interp.ts packages/math-engine/src/verify/interp.test.ts
git commit -F - <<'MSG'
feat(math-engine): add outward-rounded interval evaluation and nonFiniteCause

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

### Amendment: Step A2 (revision rulings 30 and 31; controller rulings 23 and 24, ruling 23 replaced by 28 in fix round 1), landed after Task 6

Task 6's steps above are its history and stay as they were run. The exact pole prover and the underflow test landed after Task 6, in Step A2, which edits `interp.ts` and `interp.test.ts` only; where Task 6's Produces line, its `nonFiniteCause` algorithm or its doc comment says 'pole' or 'overflow', this block wins, and Tasks 9 to 11 consume this contract.

**Produces (additive; P10 keeps every existing signature except the widened return union):**

```ts
/** Why evalReal is not finite at a point: 'domain'; 'pole' only when proved exactly (ruling 31);
 *  'unresolved' for a candidate pole the prover cannot prove; else 'overflow'; null when finite. */
export function nonFiniteCause(
  ast: ExpressionNode,
  ctx: InterpContext,
): 'domain' | 'pole' | 'overflow' | 'unresolved' | null;
/** True when some node of `ast` underflowed (Task 6's internal `underflowed`, applied at every node). */
export function underflowsAnywhere(ast: ExpressionNode, ctx: InterpContext): boolean;
```

**Contract.**
1. **Candidate poles are Task 6's poles.** A node whose own cause Task 6's `ownCause` gives as 'pole' (a finite, non-underflowed operand under the pole test, and for `/` and `%` a float divisor of exactly 0) is a candidate pole. Everything Task 6 reads as 'overflow' (an underflowed or non-finite operand, a divisor that is not exactly 0 as a float, unknown symbols, an unbounded `piMultiplesIn` scan) stays 'overflow', so the Task 6 tests keep their expectations. 'domain' is unchanged.
2. **The prover (ruling 31, quoted).** A candidate pole is 'pole' only when its singular operand u is "PROVED exactly singular by a small sound prover inside verify/: (a) the operand subtree is rational-evaluable and `evalRational` at the point (a float is a rational) gives exactly 0 (or the exact singular argument); (b) a listed exact identity: f(u) with u proved exactly 0 for f in sin, tan, asin, atan, sinh, tanh, asinh, sqrt, cbrt, abs and positive integer powers; ln/log of an operand proved exactly 1; a product with a factor proved exactly 0 whose other factors are finite; degree-mode trig at an exact multiple by the existing exact quadrant reduction." The singular operand is the divisor of `/` and `%`, the base of `^` with a negative exponent, the argument of the log family (singular at 0; the base of `log(a, b)` is singular when b is exactly 1), and the argument of `tan`, `sec`, `csc`, `cot` (radian mode: only `csc` and `cot` at an argument proved exactly 0 are provable, since no other multiple of π is rational; degree mode: Task 5's exact quadrant reduction of an argument read exactly). Anything else non-finite at a candidate pole is 'unresolved': like 'overflow' it is non-structural, so a claim with it is undecided and a probe with it is dropped, never failed.
3. **The reading of the point (controller ruling 28, replacing controller ruling 23).** The prover reads each variable's point x as `exactRational(x)`, the float's exact binary value ("a float is a rational"), the same float that `evalInterval` and the 'domain' test read; literals keep `evalRational`'s reading, their shortest decimal (Task 2), the value `readAs` prints. So `1/(x - 0.1)` at 0.1 and `1/(x - 0.005)` at 0.005 are 'unresolved' (the true divisor at the float is about 5.6e-18 and 1e-19, not 0), while `1/(x - 0.5)` at 0.5 and `1/(x - 0.375)` at 0.375 (dyadic points) are 'pole'. Under ruling 23's decimal reading, `sqrt(2e-16 - (x - 1))` at 1.0000000000000002 was 'domain' at the float but an exact root at the decimal (Step A3).
4. **`underflowsAnywhere(ast, ctx)` (ruling 30, controller ruling 24 (b)).** True when some node of `ast` has a finite `evalReal` value whose magnitude is below 2^−1022 (0 included) while Task 6's `underflowed` holds for it: exp of a finite argument; a product of finite operands each non-zero or underflowed; a quotient or power of such a left operand by a finite non-zero right operand; a sum or difference of finite operands each 0 or underflowed, one underflowed; a floored modulo of an underflowed operand by a finite non-zero divisor; unary minus, `sqrt`, `cbrt`, `abs`, `sin`, `tan`, `asin`, `atan`, `sinh`, `tanh` of an underflowed argument; since fix round 1 also a subnormal literal (0 < abs(v) < 2^−1022: fewer than 53 bits) and degree-mode `sin` and `tan` of a finite argument that is no exact multiple of 90° (the leftover angle's conversion to radians underflowed; `sin(x)` at 5e-324° is true, at 180° false). Bounded: one evaluation per node (memoise the node values of one call); the node walk is a loop, but the memoised evaluation and underflow test recurse in the AST's depth, so the 1024-node entry cap of Task 9 contract 2a bounds them (an AST thousands of levels deep exhausts the stack). Task 9 passes a residual only when this is false.
5. Imports stay inside the fence: the prover uses `evalRational` and `exactRational` from `./rational` (Task 2), nothing outside `verify/` but the parser AST guards and builders.
6. **Fix round 1 (Step A3 findings; controller rulings 27 to 30).** `factorial` at an integer above 170 is overflow, not domain (n! exists; spec 3.7): `ownCause` reads 'domain' only for a negative or non-integer point argument, and `evalInterval` gives [`Number.MAX_VALUE`, +∞] there instead of [NaN, NaN] (`nCr`/`nPr` give NaN only outside 0 ≤ r ≤ n or at non-integers, so they had no such defect). `acot` is computed without the cancellation π/2 − atan(x): atan(1/x) for x > 0, π + atan(1/x) for x < 0, π/2 at 0, in `evalReal` and in `evalDual`'s value; `evalInterval` keeps the enclosing subtraction, which still contains it (tested at 1e16, 1e300, −1e16).

**Tests (appended to `interp.test.ts`; 36 after Task 6, 40 after Step A2, 43 after fix round 1, which adds "computes acot without the pi/2 - atan(x) cancellation (A3)", "reads factorial above 170 as overflow, not domain (A3; spec 3.7)" and "underflowsAnywhere counts subnormal literals and degree-mode sin and tan (A3)"):**
- "gives unresolved, never pole, for a float divisor of 0 whose true divisor is not 0 (ruling 31)": `1/((x + 10^-17) - x)` at 1, `1/(sqrt(x^2+1) - 1)` at 1e-9, `1/ln(1 + exp(-1/x^2))` at 0.1 (on 2026-11-17 Task 6's code gives 'pole' for all three: `C:/Users/alber/.claude-tmp/s1/c2/a1/rederive-output.txt`).
- "proves the poles 1/(x-1) at 1, (x^2-1)/(x-1) at 1 and 1/sin(x) at 0 (ruling 31)", which since fix round 1 asserts 'unresolved' for `1/(x - 0.1)` at 0.1 and 'pole' for the dyadic `1/(x - 0.5)` at 0.5 and `1/(x - 0.375)` at 0.375 (controller ruling 28).
- "whenever it says pole, exact re-evaluation of the singular operand agrees (ruling 31 property)": fast-check (3000 runs) over random rational-evaluable divisors at decimal, dyadic and random float points, wrapped to reach every prover route (plain, unary minus, square, cube, sin, tan, asin, atan, sinh, tanh, sqrt, cbrt, abs, products with exp(x) and cos(x), ln/log10/log2 of 1 + d, degree sin, tan, cos, cot at multiples of 90°); the re-check is the test's own BigInt oracle at the float's exact binary value, independent of `evalRational`, and every route must prove at least one pole. With the prover broken to accept a float-zero operand it fails after 2 runs.
- "underflowsAnywhere flags exp underflow and not exact cancellation (ruling 30)": true for `exp(-x)` at 1000 and `exp(-1000*x^2) + 1 - 1` at 1; false for `2*x - 2*x` at 3 and `exp(-x)` at 30.

The Task 6 tests that expect 'pole' (`ln(x)` at 0, `x^(-2)` at 0, `1/(0*x)` at 1, `exp(-1/x^2)` at 0, `tan(x)` at 90° and `csc(x)` at 180°) are all provable, and `1/(x - 0.005)` at 0.005 became 'unresolved' in fix round 1 (`interp.test.ts:494`, controller ruling 28: the true divisor at the float is about 1e-19): the four radian ones by (a) (the scratch run of 2026-11-17 proves each with `evalRational`, `rederive-output.txt`, section "nonFiniteCause and the ruling-31 prover"), the two degree ones by the degree-mode rule; Task 6's 'overflow' tests have no candidate pole (Task 6 already reads them as 'overflow'). As landed, the degree-mode rule also proves zeros (sin, cos, tan, cot exactly 0 at an exact multiple of 90° by `degSinCos`, so `1/sin(x)` at 180° is 'pole'), and the parser rewrites `log(u, b)` to `ln(u)/ln(b)`, so a quotient with a proved-zero numerator stays unproved ('unresolved'). Commit: `fix(math-engine): a pole is structural only with an exact proof`.

---

## Task 7: Sparse polynomials (`poly.ts`, part 1)

**Files:**
- Create: `packages/math-engine/src/verify/poly.ts`, `packages/math-engine/src/verify/poly.test.ts`

**Tier:** mechanical

**Interfaces:**
- Consumes: Task 2 (`Rational`, `rat`, `add`, `mul`, `div`, `cmp`, `bitLength`, `toNumber`, `evalRational`); `INTERP_CONSTANTS` (Task 5); from the tree: `type ExpressionNode`, `isOperatorNode`, `isSymbolNode`, `isUnaryOperatorNode` (`packages/math-engine/src/parser/ast.ts`) and, in the test only, `parse(expression: string): ExpressionNode` (`packages/math-engine/src/parser/parser.ts`). `ExpressionNode` is a closed union of six node kinds with no `ParenthesisNode` (`ast.ts`, `NodeType`): the parser flattens parentheses (`convertMathJSNode` in `parser.ts`), so no unwrapping is needed. `OperatorNode.args` is `readonly [ExpressionNode, ExpressionNode]` and `Operator` is `'+' | '-' | '*' | '/' | '^' | '%'`, so the `switch` in `polyFromAst` is exhaustive. Imports stay inside the P2 fence (`../parser/ast`, `./interp`, `./rational`); nothing from `solver/` (its `polynomial.ts` is the producer's extraction, and this is the independent one).
- Produces (used by Tasks 8, 9, 10 and Plans 3/4 `*.polynomialIdentity`, `identity.polynomial`):

```ts
export interface Poly { readonly terms: ReadonlyMap<string, Rational> } // key 'x^2*y'; '' for the constant
export function polyFromAst(ast: ExpressionNode): Poly | null;
export function polyAdd(a: Poly, b: Poly): Poly;
export function polySub(a: Poly, b: Poly): Poly;
export function polyMul(a: Poly, b: Poly): Poly;
export function polyDerivative(p: Poly, variable: string): Poly;
export function polyEquals(a: Poly, b: Poly): boolean;
export function polyIsZero(p: Poly): boolean;
export function polyEval(p: Poly, at: Readonly<Record<string, Rational>>): Rational; // RangeError if a variable of p is missing from `at`
export function univariate(p: Poly, variable: string): readonly Rational[] | null;  // dense a0..an; [0] for the zero polynomial
export function polyNearlyEqual(a: Poly, b: Poly): boolean;
export function findWitnessPoint(
  variables: readonly string[], differs: (at: Readonly<Record<string, Rational>>) => boolean,
): Readonly<Record<string, number>> | null;
// additive:
export function polyVariables(p: Poly): readonly string[]; // sorted by code point
```

Rules (3.8, quoted): `polyFromAst` is "null unless the AST is a polynomial: no function calls, no pi or e, only constant divisors, only non-negative integer exponents up to 64 on a base that contains a variable. A variable-free subtree is folded exactly by evalRational, so `10^-10` is the rational 1/10^10." Monomial keys list variables in code-point order, an exponent of 1 is omitted (`'x^2*y'`). The float-literal rule: `polyNearlyEqual` is "true when every differing coefficient pair (c, c′) satisfies abs(toNumber(c) − toNumber(c′)) ≤ 8·Number.EPSILON·max(abs(toNumber(c)), abs(toNumber(c′)))". The exact witness search: "with one variable, k = 0, 1, −1, 2, −2, … up to abs(k) ≤ 10^6. With several variables (sorted by code point), enumerate integer points by increasing max-norm m = 0..8, lexicographic in ascending integer order within each m, for at most 3 variables. Otherwise, or when no point qualifies," return null.

- [ ] **Step 1: Failing tests.** Create `packages/math-engine/src/verify/poly.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  type ExpressionNode,
} from '../parser/ast';
import { parse } from '../parser/parser';
import {
  findWitnessPoint,
  type Poly,
  polyDerivative,
  polyEquals,
  polyEval,
  polyFromAst,
  polyMul,
  polyNearlyEqual,
  polySub,
  polyVariables,
  univariate,
} from './poly';
import { cmp, mul, type Rational, rat } from './rational';

const P = (s: string): Poly => {
  const p = polyFromAst(parse(s));
  if (p === null) throw new Error(`not a polynomial: ${s}`);
  return p;
};
const coeff = (p: Poly, key: string): Rational | undefined => p.terms.get(key);

describe('polyFromAst (3.8)', () => {
  it('expands (x-1)^3', () => {
    const p = P('(x-1)^3');
    expect(coeff(p, 'x^3')).toEqual(rat(1n));
    expect(coeff(p, 'x^2')).toEqual(rat(-3n));
    expect(coeff(p, 'x')).toEqual(rat(3n));
    expect(coeff(p, '')).toEqual(rat(-1n));
    expect(polyEquals(p, P('x^3 - 3*x^2 + 3*x - 1'))).toBe(true);
  });

  it('folds variable-free subtrees exactly and keys monomials by code point', () => {
    expect(coeff(P('10^-10*x^2'), 'x^2')).toEqual(rat(1n, 10n ** 10n));
    expect(coeff(P('x/2'), 'x')).toEqual(rat(1n, 2n));
    expect(coeff(P('x*a'), 'a*x')).toEqual(rat(1n));
    const sq = P('(x + y)^2');
    expect([...sq.terms.keys()].sort()).toEqual(['x*y', 'x^2', 'y^2']);
    expect(coeff(sq, 'x*y')).toEqual(rat(2n));
    expect(polyVariables(sq)).toEqual(['x', 'y']);
  });

  it('rejects everything that is not a polynomial', () => {
    for (const s of [
      'sin(x)',
      'pi*x',
      'e^x',
      'x^0.5',
      'x^65',
      '1/x',
      'x % 2',
      'x^x',
      '2^x',
      'x/(1-1)',
    ]) {
      expect(polyFromAst(parse(s))).toBeNull();
    }
  });
});

describe('derivative, evaluation and the dense form', () => {
  it('differentiates term by term', () => {
    expect(polyEquals(polyDerivative(P('x^3*y + y'), 'x'), P('3*x^2*y'))).toBe(true);
  });

  it('evaluates exactly', () => {
    expect(polyEval(P('x^2 + 1'), { x: rat(1n, 2n) })).toEqual(rat(5n, 4n));
    expect(() => polyEval(P('x + y'), { x: rat(1n) })).toThrow(RangeError);
  });

  it('gives dense coefficients a0..an', () => {
    expect(univariate(P('x^3 - 2*x'), 'x')).toEqual([rat(0n), rat(-2n), rat(0n), rat(1n)]);
    expect(univariate(P('x*y'), 'x')).toBeNull();
    expect(univariate(P('x - x'), 'x')).toEqual([rat(0n)]);
    expect(univariate(P('7'), 'x')).toEqual([rat(7n)]);
  });
});

describe('polyNearlyEqual (the float-literal rule)', () => {
  it('accepts float64 rounding of literals only', () => {
    expect(polyNearlyEqual(P('0.30000000000000004*x'), P('0.3*x'))).toBe(true);
    expect(polyNearlyEqual(P('0.3*x'), P('0.31*x'))).toBe(false);
    expect(polyNearlyEqual(P('x'), P('2*x'))).toBe(false);
    expect(polyNearlyEqual(P('x + 1'), P('x'))).toBe(false);
    expect(polyNearlyEqual(P('x^2 + 1'), P('x^2 + 1'))).toBe(true);
  });
});

describe('findWitnessPoint (the exact witness search)', () => {
  it('visits 0, 1, -1, 2, -2 for one variable', () => {
    const seen: number[] = [];
    const found = findWitnessPoint(['x'], (at) => {
      const k = Number(at['x']?.n ?? 0n);
      seen.push(k);
      return k === -2;
    });
    expect(seen).toEqual([0, 1, -1, 2, -2]);
    expect(found).toEqual({ x: -2 });
  });

  it('finds x = 5001 for the derivative of 10^-10 x^2 claimed 0 (2.1 row 17)', () => {
    const threshold = rat(1n, 10n ** 6n);
    const found = findWitnessPoint(['x'], (at) => {
      const x = at['x'] ?? rat(0n);
      const diff = mul(rat(2n, 10n ** 10n), x);
      return cmp(diff.n < 0n ? rat(-diff.n, diff.d) : diff, threshold) > 0;
    });
    expect(found).toEqual({ x: 5001 });
  });

  it('enumerates (a, x) by max-norm, lexicographically, up to m = 8', () => {
    const seen: string[] = [];
    const none = findWitnessPoint(['x', 'a'], (at) => {
      seen.push(`${at['a']?.n ?? 'none'},${at['x']?.n ?? 'none'}`);
      return false;
    });
    expect(none).toBeNull();
    expect(seen.slice(0, 3)).toEqual(['0,0', '-1,-1', '-1,0']);
    expect(seen).toHaveLength(17 * 17);
  });

  it('separates 2a + 4 from 2x + 4 at (a, x) = (-1, 0) (me-symbolic-06)', () => {
    const left = P('2*a + 4');
    const right = P('2*x + 4');
    const found = findWitnessPoint(
      ['a', 'x'],
      (at) => cmp(polyEval(left, at), polyEval(right, at)) !== 0,
    );
    expect(found).toEqual({ a: -1, x: 0 });
  });

  it('gives up above 3 variables', () => {
    expect(findWitnessPoint(['a', 'b', 'c', 'd'], () => true)).toBeNull();
  });
});

describe('polyEval raises powers exactly (fix round 1, C1)', () => {
  it('does not fall back to zero for exponents above 64', () => {
    expect(polyEval(polyMul(P('x^64'), P('x')), { x: rat(2n) })).toEqual(rat(2n ** 65n));
    const x66 = polyMul(P('x^33'), P('x^33'));
    expect(polyEval(polySub(x66, P('x^2')), { x: rat(1n) })).toEqual(rat(0n));
  });
});

describe('polyFromAst bounds (fix round 1, I1)', () => {
  it('returns null for a degree bomb and an over-degree product, and quickly', () => {
    expect(polyFromAst(parse('((x+1)^64)^64'))).toBeNull();
    expect(polyFromAst(parse('x*x^64'))).toBeNull();
  });

  it('still accepts every plan need', () => {
    for (const s of ['x^25', '(x-1)^3*(x-2)', '10^-10*x^2', 'x + 10^20', '(x+1)^64']) {
      expect(polyFromAst(parse(s))).not.toBeNull();
    }
  });
});

describe('polyFromAst per-call budget and constant caps (fix round 2)', () => {
  const PRIMES = [
    3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97,
    101, 103, 107, 109, 113, 127, 131, 137, 139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193,
    197, 199, 211, 223, 227, 229, 233, 239, 241, 251, 257, 263, 269, 271, 277, 281, 283, 293, 307,
    311, 313, 317, 331, 337, 347, 349, 353, 359, 367, 373, 379, 383, 389, 397, 401, 409, 419, 421,
    431, 433, 439, 443, 449, 457, 461, 463, 467, 479, 487, 491, 499, 503, 509, 521, 523,
  ];
  // p^k with every exponent at most 64 so that evalRational folds it: (p^a)^b
  const bigPow = (p: number, bits: number): string => {
    const k = Math.max(1, Math.floor(bits / Math.log2(p)));
    const a = Math.min(64, k);
    return `(${p}^${a})^${Math.max(1, Math.floor(k / a))}`;
  };

  it('returns null for a 64-term sum with ~1950-bit rational coefficients, squared', () => {
    // Stopped by the 72-bit denominator cap at the first folded coefficient, within the default timeout.
    const terms = Array.from(
      { length: 64 },
      (_, i) => `${bigPow(PRIMES[2 * i] ?? 3, 1950)}/${bigPow(PRIMES[2 * i + 1] ?? 5, 1950)}*a${i}`,
    );
    expect(polyFromAst(parse(`(${terms.join(' + ')})^2`))).toBeNull();
  });

  it('returns null once the cumulative pairs of one call exceed 8192', () => {
    // 100 distinct variables squared: 100 * 100 = 10000 pairs, over POLY_MAX_PAIRS (degree is only 2).
    const sum = Array.from({ length: 100 }, (_, i) => `a${i}`).join('+');
    expect(polyFromAst(parse(`(${sum})^2`))).toBeNull();
  });

  it('returns null for a denominator over 72 bits', () => {
    expect(polyFromAst(parse('(x/7+1)^30'))).toBeNull();
    // The upper edge: 2^-71 has a 72-bit denominator (accepted), 2^-72 a 73-bit one, 10^-22 a 74-bit one.
    expect(polyFromAst(parse('x + 1/(2^64*2^7)'))).not.toBeNull();
    expect(polyFromAst(parse('x + 1/(2^64*2^8)'))).toBeNull();
    expect(polyFromAst(parse('x + 10^-22'))).toBeNull();
  });

  it('caps numerators at 4096 bits', () => {
    expect(polyFromAst(parse('(2^64)^64*x'))).toBeNull();
    expect(polyFromAst(parse('(2^64)^63*x'))).not.toBeNull();
  });
});

describe('polyFromAst node cap and 72-bit denominators (fix round 3)', () => {
  // Built node by node, left-deep: parse() itself overflows the stack on thousands of terms.
  const sumOf = (n: number): ExpressionNode => {
    let node: ExpressionNode = createSymbolNode('a0');
    for (let i = 1; i < n; i++) {
      node = createOperatorNode('+', 'add', [node, createSymbolNode(`a${i}`)]);
    }
    return node;
  };

  it('admits 10^-20 (67 bits) as a constant term', () => {
    const p = polyFromAst(parse('x + 10^-20'));
    expect(p).not.toBeNull();
    expect(p?.terms.get('')).toEqual(rat(1n, 10n ** 20n));
  });

  it('returns null for an 8000-term sum without a stack overflow', () => {
    expect(polyFromAst(sumOf(8000))).toBeNull();
  });

  it('returns null for a 4000-term sum', () => {
    expect(polyFromAst(sumOf(4000))).toBeNull();
    // The upper edge of the 1024-node cap: a sum of n symbols has 2n - 1 nodes, so 512 terms are 1023
    // nodes (accepted), the negation of that sum is exactly 1024 nodes (accepted), and 513 terms are
    // 1025 nodes (null).
    expect(polyFromAst(sumOf(512))?.terms.size).toBe(512);
    const negated = createUnaryOperatorNode('-', 'unaryMinus', [sumOf(512)]);
    expect(polyFromAst(negated)?.terms.size).toBe(512);
    expect(polyFromAst(sumOf(513))).toBeNull();
  });

  it('still accepts a 500-variable sum', () => {
    expect(polyFromAst(sumOf(500))?.terms.size).toBe(500);
  });
});
```

- [ ] **Step 2: Run, expect RED.** From the repository root (Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`):
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/poly.test.ts`
  Expected: FAIL (exit 1), the file fails to load with `Error: Cannot find module './poly' imported from .../packages/math-engine/src/verify/poly.test.ts`; "Tests  no tests".

- [ ] **Step 3: Implement.** Create `packages/math-engine/src/verify/poly.ts`:

```ts
/**
 * Sparse multivariate polynomials with exact rational coefficients (spec 3.8). Written from the
 * definitions; never from symbolic/* or cas/* (P2).
 */
import type { ExpressionNode } from '../parser/ast';
import { isOperatorNode, isSymbolNode, isUnaryOperatorNode } from '../parser/ast';
import { INTERP_CONSTANTS } from './interp';
import {
  add,
  bitLength,
  cmp,
  div,
  evalRational,
  mul,
  type Rational,
  rat,
  toNumber,
} from './rational';

export interface Poly {
  readonly terms: ReadonlyMap<string, Rational>;
}

const ZERO = rat(0n);
const ONE = rat(1n);
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function parseKey(key: string): Map<string, number> {
  const m = new Map<string, number>();
  if (key === '') return m;
  for (const part of key.split('*')) {
    const [name = '', exp] = part.split('^');
    m.set(name, exp === undefined ? 1 : Number(exp));
  }
  return m;
}

function keyOf(m: ReadonlyMap<string, number>): string {
  return [...m.entries()]
    .filter(([, e]) => e > 0)
    .sort(([a], [b]) => byCodePoint(a, b))
    .map(([v, e]) => (e === 1 ? v : `${v}^${e}`))
    .join('*');
}

function build(entries: Iterable<readonly [string, Rational]>): Poly {
  const terms = new Map<string, Rational>();
  for (const [k, c] of entries) {
    const prev = terms.get(k);
    const sum = prev === undefined ? c : add(prev, c);
    if (sum.n === 0n) terms.delete(k);
    else terms.set(k, sum);
  }
  return { terms };
}

const polyConst = (c: Rational): Poly => build([['', c]]);
const polyVar = (name: string): Poly => build([[name, ONE]]);

export function polyAdd(a: Poly, b: Poly): Poly {
  return build([...a.terms, ...b.terms]);
}

export function polySub(a: Poly, b: Poly): Poly {
  return build([
    ...a.terms,
    ...[...b.terms].map(([k, c]): [string, Rational] => [k, rat(-c.n, c.d)]),
  ]);
}

export function polyMul(a: Poly, b: Poly): Poly {
  const out: Array<[string, Rational]> = [];
  for (const [ka, ca] of a.terms) {
    const ma = parseKey(ka);
    for (const [kb, cb] of b.terms) {
      const m = new Map(ma);
      for (const [v, e] of parseKey(kb)) m.set(v, (m.get(v) ?? 0) + e);
      out.push([keyOf(m), mul(ca, cb)]);
    }
  }
  return build(out);
}

export function polyDerivative(p: Poly, variable: string): Poly {
  const out: Array<[string, Rational]> = [];
  for (const [k, c] of p.terms) {
    const m = parseKey(k);
    const e = m.get(variable) ?? 0;
    if (e === 0) continue;
    m.set(variable, e - 1);
    out.push([keyOf(m), mul(c, rat(BigInt(e)))]);
  }
  return build(out);
}

export function polyIsZero(p: Poly): boolean {
  return p.terms.size === 0;
}

export function polyEquals(a: Poly, b: Poly): boolean {
  return polyIsZero(polySub(a, b));
}

export function polyVariables(p: Poly): readonly string[] {
  const vars = new Set<string>();
  for (const k of p.terms.keys()) for (const v of parseKey(k).keys()) vars.add(v);
  return [...vars].sort(byCodePoint);
}

export function polyEval(p: Poly, at: Readonly<Record<string, Rational>>): Rational {
  let sum = ZERO;
  for (const [k, c] of p.terms) {
    let term = c;
    for (const [v, e] of parseKey(k)) {
      const value = Object.hasOwn(at, v) ? at[v] : undefined;
      if (value === undefined) throw new RangeError(`polyEval: no value for ${v}`);
      // The exponent comes from the polynomial's own keys (a non-negative integer), so the power is
      // exact by construction; there is deliberately no fallback (powInt returns null above 64, and any fallback would be a wrong value).
      term = mul(term, rat(value.n ** BigInt(e), value.d ** BigInt(e)));
    }
    sum = add(sum, term);
  }
  return sum;
}

export function univariate(p: Poly, variable: string): readonly Rational[] | null {
  let degree = 0;
  for (const k of p.terms.keys()) {
    const m = parseKey(k);
    for (const v of m.keys()) if (v !== variable) return null;
    degree = Math.max(degree, m.get(variable) ?? 0);
  }
  const dense: Rational[] = Array.from({ length: degree + 1 }, () => ZERO);
  for (const [k, c] of p.terms) dense[parseKey(k).get(variable) ?? 0] = c;
  return dense;
}

export function polyNearlyEqual(a: Poly, b: Poly): boolean {
  const keys = new Set([...a.terms.keys(), ...b.terms.keys()]);
  for (const k of keys) {
    const ca = a.terms.get(k) ?? ZERO;
    const cb = b.terms.get(k) ?? ZERO;
    if (cmp(ca, cb) === 0) continue;
    const x = toNumber(ca);
    const y = toNumber(cb);
    if (!(Math.abs(x - y) <= 8 * Number.EPSILON * Math.max(Math.abs(x), Math.abs(y)))) return false;
  }
  return true;
}

/**
 * polyFromAst limits (spec 3.7: every check is bounded); above any of them polyFromAst returns null.
 * Degree: the total degree of every intermediate (deg(l)+deg(r) before '*', deg(base)*e before '^').
 * Pairs: the term pairs |l|*|r| summed over every product of one polyFromAst call (a per-call budget,
 * checked before each product is built). Bits: a folded constant's or running coefficient's
 * numerator has at most POLY_MAX_BITS bits and its denominator at most POLY_MAX_DEN_BITS bits
 * (72 admits 10^-21, so 10^-20 is a legal constant). Nodes: the AST has at most POLY_MAX_NODES nodes,
 * counted iteratively before any recursion, so a deep sum returns null instead of overflowing the
 * stack.
 */
const POLY_MAX_DEGREE = 64;
const POLY_MAX_PAIRS = 8192;
const POLY_MAX_BITS = 4096;
const POLY_MAX_DEN_BITS = 72;
const POLY_MAX_NODES = 1024;

const tooBig = (c: Rational): boolean =>
  bitLength(c.n) > POLY_MAX_BITS || bitLength(c.d) > POLY_MAX_DEN_BITS;

/** The pair budget of one polyFromAst call. */
interface Budget {
  pairs: number;
}

/** Like build, but null as soon as a running coefficient exceeds POLY_MAX_BITS. */
function buildChecked(entries: Iterable<readonly [string, Rational]>): Poly | null {
  const terms = new Map<string, Rational>();
  for (const [k, c] of entries) {
    const prev = terms.get(k);
    const sum = prev === undefined ? c : add(prev, c);
    if (tooBig(sum)) return null;
    if (sum.n === 0n) terms.delete(k);
    else terms.set(k, sum);
  }
  return { terms };
}

function totalDegree(p: Poly): number {
  let d = 0;
  for (const k of p.terms.keys()) {
    let sum = 0;
    for (const e of parseKey(k).values()) sum += e;
    d = Math.max(d, sum);
  }
  return d;
}

function mulChecked(a: Poly, b: Poly, budget: Budget): Poly | null {
  if (totalDegree(a) + totalDegree(b) > POLY_MAX_DEGREE) return null;
  const pairs = a.terms.size * b.terms.size;
  if (budget.pairs + pairs > POLY_MAX_PAIRS) return null;
  budget.pairs += pairs;
  const out: Array<[string, Rational]> = [];
  for (const [ka, ca] of a.terms) {
    const ma = parseKey(ka);
    for (const [kb, cb] of b.terms) {
      const m = new Map(ma);
      for (const [v, e] of parseKey(kb)) m.set(v, (m.get(v) ?? 0) + e);
      out.push([keyOf(m), mul(ca, cb)]);
    }
  }
  return buildChecked(out);
}

const CONSTANT_NAMES: ReadonlySet<string> = new Set(INTERP_CONSTANTS.keys());

/** The parser flattens parentheses (parser.ts convertMathJSNode), so no parenthesis node wraps another. */
function hasVariable(ast: ExpressionNode): boolean {
  if (isSymbolNode(ast)) return !CONSTANT_NAMES.has(ast.name);
  return (ast.args ?? []).some(hasVariable);
}

export function polyFromAst(ast: ExpressionNode): Poly | null {
  if (nodeCountExceeds(ast, POLY_MAX_NODES)) return null;
  return fromAst(ast, { pairs: 0 });
}

/** True when the AST has more than limit nodes. Explicit stack, no recursion; stops past the limit. */
function nodeCountExceeds(ast: ExpressionNode, limit: number): boolean {
  const stack: ExpressionNode[] = [ast];
  let count = 0;
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (++count > limit) return true;
    for (const child of node.args ?? []) stack.push(child);
  }
  return false;
}

function fromAst(ast: ExpressionNode, budget: Budget): Poly | null {
  if (!hasVariable(ast)) {
    const c = evalRational(ast, {});
    return c === null || tooBig(c) ? null : polyConst(c);
  }
  if (isSymbolNode(ast)) return polyVar(ast.name);
  if (isUnaryOperatorNode(ast)) {
    const inner = fromAst(ast.args[0], budget);
    if (inner === null) return null;
    return ast.op === '-' ? polySub(polyConst(ZERO), inner) : inner;
  }
  if (!isOperatorNode(ast)) return null;
  const [leftAst, rightAst] = ast.args;
  switch (ast.op) {
    case '+':
    case '-': {
      const l = fromAst(leftAst, budget);
      const r = fromAst(rightAst, budget);
      if (l === null || r === null) return null;
      return buildChecked([
        ...l.terms,
        ...[...r.terms].map(([k, c]): [string, Rational] => [
          k,
          ast.op === '-' ? rat(-c.n, c.d) : c,
        ]),
      ]);
    }
    case '*': {
      const l = fromAst(leftAst, budget);
      const r = fromAst(rightAst, budget);
      return l === null || r === null ? null : mulChecked(l, r, budget);
    }
    case '/': {
      if (hasVariable(rightAst)) return null;
      const l = fromAst(leftAst, budget);
      const c = evalRational(rightAst, {});
      const inv = c === null ? null : div(ONE, c);
      if (l === null || inv === null || tooBig(inv)) return null;
      return mulChecked(l, polyConst(inv), budget);
    }
    case '^': {
      if (hasVariable(rightAst)) return null;
      const e = evalRational(rightAst, {});
      if (e === null || e.d !== 1n || e.n < 0n || e.n > 64n) return null;
      const base = fromAst(leftAst, budget);
      if (base === null) return null;
      if (totalDegree(base) * Number(e.n) > POLY_MAX_DEGREE) return null;
      let result: Poly | null = polyConst(ONE);
      for (let i = 0n; i < e.n && result !== null; i++) result = mulChecked(result, base, budget);
      return result;
    }
    case '%':
      return null;
  }
}

/** All integer tuples in [-m, m]^n in lexicographic ascending order. */
function* box(n: number, m: number): Generator<number[]> {
  if (n === 0) {
    yield [];
    return;
  }
  for (let first = -m; first <= m; first++) {
    for (const rest of box(n - 1, m)) yield [first, ...rest];
  }
}

export function findWitnessPoint(
  variables: readonly string[],
  differs: (at: Readonly<Record<string, Rational>>) => boolean,
): Readonly<Record<string, number>> | null {
  const vars = [...variables].sort(byCodePoint);
  if (vars.length > 3) return null;
  const asRational = (coords: readonly number[]) =>
    Object.fromEntries(vars.map((v, i) => [v, rat(BigInt(coords[i] ?? 0))]));
  const asNumber = (coords: readonly number[]) =>
    Object.fromEntries(vars.map((v, i) => [v, coords[i] ?? 0]));
  if (vars.length <= 1) {
    for (let m = 0; m <= 1_000_000; m++) {
      for (const k of m === 0 ? [0] : [m, -m]) {
        const coords = vars.length === 0 ? [] : [k];
        if (differs(asRational(coords))) return asNumber(coords);
        if (vars.length === 0) return null;
      }
    }
    return null;
  }
  for (let m = 0; m <= 8; m++) {
    for (const coords of box(vars.length, m)) {
      if (Math.max(...coords.map(Math.abs)) !== m) continue;
      if (differs(asRational(coords))) return asNumber(coords);
    }
  }
  return null;
}
```

- [ ] **Step 4: Verify and commit.** From the repository root:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/poly.test.ts`
  Expected: PASS (exit 0), "Tests  23 passed (23)".
  Run: `pnpm.exe --filter @nextcalc/math-engine exec tsc -b` (the package `typecheck` script: `tsconfig.src.json` and `tsconfig.test.json`)
  Expected: exit 0, no output.
  Run: `pnpm.exe exec biome ci --error-on-warnings packages/math-engine/src/verify`
  Expected: exit 0, "No fixes applied." and no diagnostics. (The code above is already in Biome 2.6.8 format at line width 100.)

```bash
git add packages/math-engine/src/verify/poly.ts packages/math-engine/src/verify/poly.test.ts
git commit -F - <<'MSG'
feat(math-engine): add exact sparse polynomials and the exact witness search

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 8: Sturm sequences, gcd, complex Horner and exact rational limits (`poly.ts`, part 2)

**Files:**
- Modify: `packages/math-engine/src/verify/poly.ts` (replace `polyFromAst`, `nodeCountExceeds` and `fromAst` with the `polyFromAstChecked` block of Step 3, then append), `packages/math-engine/src/verify/poly.test.ts` (append)

**Tier:** mechanical

**Interfaces:**
- Consumes: Task 2 (`Rational`, `rat`, `add`, `sub`, `mul`, `div`, `cmp`, `toNumber`, `gcdBig`, `bitLength`; `rationalFromNumber` in the test only); Task 7 (`univariate`, the `P` test helper, the `ZERO` and `ONE` module constants; for `polyFromAstChecked` the module-private `Budget`, `POLY_MAX_*`, `tooBig`, `buildChecked`, `mulChecked`, `totalDegree`, `hasVariable`, `polyConst`, `polyVar`, `polySub` and the `isOperatorNode`, `isSymbolNode`, `isUnaryOperatorNode` guards already imported); `parse` (already imported by the test file). Nothing from `solver/` or `cas/` (ruling 1: the verify core keeps its own polynomial algebra, and the import-fence test pins it).
- Produces (used by Task 9, Task 10 and Plan 4 `limit.rational`):

```ts
// revision ruling 32, controller ruling 24 (a); used by Tasks 9 and 10. polyFromAst keeps its behaviour.
export function polyFromAstChecked(
  ast: ExpressionNode,
): { readonly poly: Poly } | { readonly reason: 'not-polynomial' | 'too-large' };
export type Dense = readonly Rational[]; // a0..an; [] or [0] is the zero polynomial
export function sturmSequence(coeffs: Dense, maxBits?: number): readonly Dense[] | null; // of the square-free part, each entry primitive; coeffs must not be the zero polynomial; null once a built coefficient exceeds maxBits (default: no cap, never null)
export function countRealRoots(seq: readonly Dense[], lo: Rational | null, hi: Rational | null): number; // distinct roots in (lo, hi]
export function complexHorner(coeffs: Dense, z: { readonly re: number; readonly im: number }): { readonly re: number; readonly im: number }; // NaN components when the float evaluation is not finite (no pass rule may accept it)
export function polyGcd(a: Dense, b: Dense, maxBits?: number): Dense | null; // monic; [0] when both are zero; null once a built coefficient exceeds maxBits (default: no cap, never null)
export type ExactLimit =
  | { readonly kind: 'value'; readonly value: Rational }
  | { readonly kind: '+inf' } | { readonly kind: '-inf' } | { readonly kind: 'dne' };
export function rationalFunctionLimit(
  num: Dense, den: Dense, point: Rational | '+inf' | '-inf', direction: 'both' | 'left' | 'right',
): ExactLimit;
// additive helpers (Task 10):
export function denseTrim(p: Dense): readonly Rational[];          // trailing zeros removed; [] for zero
export function denseDegree(p: Dense): number;                     // -1 for the zero polynomial
export function denseEval(p: Dense, x: Rational): Rational;
export function denseDerivative(p: Dense): readonly Rational[];
export function denseDivide(a: Dense, b: Dense): { readonly q: readonly Rational[]; readonly r: readonly Rational[] }; // RangeError if b is zero
export function maxCoefficientBits(seq: readonly Dense[]): number; // max bitLength over numerators and denominators
export const STURM_MAX_DEGREE = 24;
export const STURM_MAX_BITS = 4096;
```

Rules (3.8, quoted): "Each Sturm remainder is made primitive (denominators cleared, then divided by the gcd of the numerators) to bound coefficient growth." Primitive scaling multiplies only by positive numbers, so signs, and hence sign variations, are kept. The sequence is built from the square-free part F / gcd(F, F′), so `x^2` counts 1 (3.8) and a root that is an interval end is counted on the half-open side: V(lo) − V(hi) counts the distinct roots in (lo, hi] (at a root c of a square-free p, V(c) equals the count just right of c). `STURM_MAX_DEGREE` and `STURM_MAX_BITS` are the 3.6.1 step-5 limits ("above degree 24 or when an intermediate coefficient exceeds 4096 bits"). The bit limit stops the work (fix round 1, controller ruling 33, spec 3.7 "every check is bounded"): `sturmSequence(coeffs, STURM_MAX_BITS)` and `polyGcd(a, b, STURM_MAX_BITS)` return null as soon as any numerator or denominator they build (each long-division coefficient, each remainder after `primitive`, the square-free gcd, every entry) exceeds the cap, so a degree-24 input with 1024-bit coefficients stops in milliseconds (the whole test, building the input and both calls, took 23 ms) instead of the 13 s (256 bits), 66 s (512 bits) and over 240 s (1024 bits) that measuring `maxCoefficientBits` after an unbounded build took. Without a cap the result is never null and is bit-identical to the unbounded build. `complexHorner` returns `{ re: NaN, im: NaN }` when a coefficient or any intermediate is not a finite double (controller ruling 32: Task 9's pass rule would otherwise read Infinity ≤ Infinity as a pass); `x^2 + 1` at 1e200 + 1e200i and `2^1100*x^2 + 2^1100` at 1 + i are the pinned repros.

`polyFromAstChecked` (revision ruling 32: "A null from a size cap reads as skipped `too-large` (never `unsupported`)"; controller ruling 24 (a)) tells `polyFromAst`'s null apart: 'too-large' is exactly the five caps of spec 3.8 (degree 64, the 8192 term-pair budget, 4096 numerator bits, 72 denominator bits, 1024 nodes; an integer exponent above 64 is the degree cap) and a constant fold that `evalRational` refuses for size (an 8192-bit intermediate, or an exponent above 64); everything else is 'not-polynomial', and a part that is not a polynomial outranks a part that is too large (`x^65 + sin(x)` is 'not-polynomial'). `polyFromAst(ast)` becomes `'poly' in r ? r.poly : null` over it, unchanged in behaviour: the 23 Task 7 tests pass on the new code unchanged (run on a scratch copy on 2026-11-17, 25 passed with the two tests below: `C:/Users/alber/.claude-tmp/s1/c2/a1/poly/run-poly.log`).

- [ ] **Step 1: Failing tests.** In `packages/math-engine/src/verify/poly.test.ts`, replace the `./poly` and `./rational` imports with these (sorted the way Biome's `organizeImports` wants them; any other order fails `biome ci`):

```ts
import {
  complexHorner,
  countRealRoots,
  type Dense,
  denseDerivative,
  denseDivide,
  findWitnessPoint,
  type Poly,
  polyDerivative,
  polyEquals,
  polyEval,
  polyFromAst,
  polyFromAstChecked,
  polyGcd,
  polyMul,
  polyNearlyEqual,
  polySub,
  polyVariables,
  rationalFunctionLimit,
  STURM_MAX_BITS,
  sturmSequence,
  univariate,
} from './poly';
import { cmp, mul, type Rational, rat, rationalFromNumber } from './rational';
```

Then append to the end of the file:

```ts
const D = (s: string): Dense => {
  const u = univariate(P(s), 'x');
  if (u === null) throw new Error(`not univariate: ${s}`);
  return u;
};
const R = (x: number): Rational => {
  const r = rationalFromNumber(x);
  if (r === null) throw new Error(`not finite: ${x}`);
  return r;
};

/** sturmSequence without a cap cannot return null; a null here would be a test-setup error. */
const seqOf = (c: Dense): readonly Dense[] => {
  const seq = sturmSequence(c);
  if (seq === null) throw new Error('sturmSequence returned null without a cap');
  return seq;
};

describe('Sturm counts (3.8)', () => {
  const cubic = seqOf(D('(x-1)*(x-2)*(x-3)'));

  it('counts the three roots of (x-1)(x-2)(x-3) per interval', () => {
    expect(countRealRoots(cubic, null, null)).toBe(3);
    expect(countRealRoots(cubic, R(1.5), R(2.5))).toBe(1);
    expect(countRealRoots(cubic, R(3), null)).toBe(0);
  });

  it('counts a root at the right end and not at the left end: (lo, hi]', () => {
    expect(countRealRoots(cubic, R(1), R(2))).toBe(1);
    expect(countRealRoots(cubic, R(0), R(1))).toBe(1);
    expect(countRealRoots(cubic, R(2), R(3))).toBe(1);
    expect(countRealRoots(cubic, R(2), R(2))).toBe(0);
  });

  it('counts distinct roots: x^2 counts 1, (x-1)^3*(x+2)^2 counts 2', () => {
    expect(countRealRoots(seqOf(D('x^2')), null, null)).toBe(1);
    expect(countRealRoots(seqOf(D('(x-1)^3*(x+2)^2')), null, null)).toBe(2);
  });

  it('counts no real roots of x^2 + 1 and of a nonzero constant', () => {
    expect(countRealRoots(seqOf(D('x^2 + 1')), null, null)).toBe(0);
    expect(countRealRoots(seqOf(D('7')), null, null)).toBe(0);
  });

  it('isolates the solver double root 1.000000001379327 at h1 = 1e-8 (3.6.1)', () => {
    const seq = seqOf(D('x^3 - 4*x^2 + 5*x - 2'));
    const r = 1.000000001379327;
    expect(countRealRoots(seq, R(r - 1e-9), R(r + 1e-9))).toBe(0);
    expect(countRealRoots(seq, R(r - 1e-8), R(r + 1e-8))).toBe(1);
  });
});

describe('gcd, division and complex Horner', () => {
  it('gives the monic gcd', () => {
    const f = D('(x-1)^2*(x-2)');
    const g = polyGcd(f, D('3*x^2 - 8*x + 5'));
    expect(g).toEqual([rat(-1n), rat(1n)]);
    expect(polyGcd(D('2*x + 4'), D('0'))).toEqual([rat(2n), rat(1n)]);
    expect(polyGcd(D('0'), D('0'))).toEqual([rat(0n)]);
  });

  it('divides exactly', () => {
    const { q, r } = denseDivide(D('x^3 - 1'), D('x - 1'));
    expect(q).toEqual([rat(1n), rat(1n), rat(1n)]);
    expect(r).toEqual([]);
    expect(() => denseDivide(D('x'), D('0'))).toThrow(RangeError);
  });

  it('evaluates x^2 + 1 at i to 0', () => {
    expect(complexHorner(D('x^2 + 1'), { re: 0, im: 1 })).toEqual({ re: 0, im: 0 });
    expect(complexHorner(D('x^2 + 1'), { re: 1, im: 0 })).toEqual({ re: 2, im: 0 });
    // Overflow (ruling 32): NaN components, so no pass rule can read the value as zero. The first
    // repro overflows inside the evaluation (re*re - im*im = Infinity - Infinity), the second has a
    // coefficient (2^1100) that is not a finite double.
    const huge = complexHorner(D('x^2 + 1'), { re: 1e200, im: 1e200 });
    expect([Number.isNaN(huge.re), Number.isNaN(huge.im)]).toEqual([true, true]);
    const bigCoeff = complexHorner(D('(2^55)^20*x^2 + (2^55)^20'), { re: 1, im: 1 });
    expect([Number.isNaN(bigCoeff.re), Number.isNaN(bigCoeff.im)]).toEqual([true, true]);
  });
});

describe('the bit cap stops the work (fix round 1, I1)', () => {
  // A deterministic 64-bit LCG over BigInt (no Math.random): 16 outputs make one 1024-bit coefficient.
  const dense1024 = (): Dense => {
    let state = 0x9e3779b97f4a7c15n;
    const mask = (1n << 64n) - 1n;
    const next = (): bigint => {
      state = (state * 6364136223846793005n + 1442695040888963407n) & mask;
      return state;
    };
    return Array.from({ length: 25 }, () => {
      let n = 0n;
      for (let i = 0; i < 16; i++) n = (n << 64n) | next();
      return rat(n | (1n << 1023n)); // the top bit set: exactly 1024 bits
    });
  };

  it('returns null from sturmSequence and polyGcd for degree 24 at 1024 bits, each under 1000 ms', () => {
    const p = dense1024();
    const startSturm = performance.now();
    const seq = sturmSequence(p, STURM_MAX_BITS);
    const sturmMs = performance.now() - startSturm;
    const startGcd = performance.now();
    const g = polyGcd(p, denseDerivative(p), STURM_MAX_BITS);
    const gcdMs = performance.now() - startGcd;
    expect([seq, g]).toEqual([null, null]);
    expect(sturmMs).toBeLessThan(1000);
    expect(gcdMs).toBeLessThan(1000);
  });

  it('gives the same result with and without a cap that is not reached', () => {
    const f = D('(x-1)^2*(x-2)*(x^2+1)');
    expect(sturmSequence(f, STURM_MAX_BITS)).toEqual(sturmSequence(f));
    expect(polyGcd(f, denseDerivative(f), STURM_MAX_BITS)).toEqual(polyGcd(f, denseDerivative(f)));
    expect(sturmSequence(D('x^3 - 3*x + 1'), 2)).toBeNull();
  });
});

describe('rationalFunctionLimit (3.8)', () => {
  it('pins the six reference limits', () => {
    expect(rationalFunctionLimit(D('1'), D('x'), rat(0n), 'both')).toEqual({ kind: 'dne' });
    expect(rationalFunctionLimit(D('1'), D('x'), rat(0n), 'right')).toEqual({ kind: '+inf' });
    expect(rationalFunctionLimit(D('x^2 - 1'), D('x - 1'), rat(1n), 'both')).toEqual({
      kind: 'value',
      value: rat(2n),
    });
    expect(rationalFunctionLimit(D('2*x + 1'), D('x - 3'), '+inf', 'both')).toEqual({
      kind: 'value',
      value: rat(2n),
    });
    expect(rationalFunctionLimit(D('10^20'), D('x + 10^20'), '+inf', 'both')).toEqual({
      kind: 'value',
      value: rat(0n),
    });
    expect(rationalFunctionLimit(D('1'), D('x + 10^-20'), rat(0n), 'both')).toEqual({
      kind: 'value',
      value: rat(10n ** 20n),
    });
  });

  it('reads one-sided signs from the zero order of the denominator', () => {
    expect(rationalFunctionLimit(D('1'), D('x'), rat(0n), 'left')).toEqual({ kind: '-inf' });
    expect(rationalFunctionLimit(D('1'), D('x^2'), rat(0n), 'both')).toEqual({ kind: '+inf' });
    expect(rationalFunctionLimit(D('x^3'), D('x'), '-inf', 'both')).toEqual({ kind: '+inf' });
    expect(rationalFunctionLimit(D('x^3'), D('x^2'), '-inf', 'both')).toEqual({ kind: '-inf' });
    expect(rationalFunctionLimit(D('x'), D('0'), rat(0n), 'both')).toEqual({ kind: 'dne' });
  });
});

describe('polyFromAstChecked (ruling 32)', () => {
  const reason = (s: string): string => {
    const built = polyFromAstChecked(parse(s));
    return 'poly' in built ? 'poly' : built.reason;
  };

  it('reads what is no polynomial as not-polynomial, as polyFromAst reads it as null', () => {
    for (const s of ['sin(x)', 'x^0.5', 'x^-1', '1/x', 'x/0', 'x % 2', 'pi*x', 'x^65 + sin(x)']) {
      expect([s, reason(s)]).toEqual([s, 'not-polynomial']);
      expect(polyFromAst(parse(s))).toBeNull();
    }
    expect(reason('(x-1)^3')).toBe('poly');
  });

  it('reads each size cap as too-large, never as not-polynomial', () => {
    const sum = (n: number): string => Array.from({ length: n }, () => 'x').join(' + ');
    for (const s of [
      'x^65', // degree: an integer exponent above 64
      '(x^8)^9', // degree: 72 before the power is built
      'x^40*x^40', // degree: 80 before the product is built
      '(x + y + z + w + 1)^10', // the 8192 term-pair budget
      '(2^64*x)^64', // a 4097-bit numerator
      '10^-22*x', // a 74-bit denominator
      sum(513), // 1025 nodes
      '((2^64)^64)^2*x', // a constant fold over 8192 bits
    ]) {
      expect([s.slice(0, 32), reason(s)]).toEqual([s.slice(0, 32), 'too-large']);
      expect(polyFromAst(parse(s))).toBeNull();
    }
    expect(reason('(x + y + z + w + 1)^9')).toBe('poly');
    expect(reason(sum(512))).toBe('poly');
  });
});
```

- [ ] **Step 2: Run, expect RED.** From the repository root:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/poly.test.ts`
  Expected: FAIL (exit 1). `poly.test.ts` fails while tests are being collected with `TypeError: sturmSequence is not a function` (the `Sturm counts` describe body calls it); "Tests  no tests", so no test in the file reports a pass. Vitest inlines source modules, so a missing named export reads as `undefined`; there is no SyntaxError. (The `polyFromAstChecked` describe body only defines its helper, so it adds no collection error of its own.)

- [ ] **Step 3: Implement.** Replace the `./rational` import of `poly.ts` with this one (Biome breaks it over lines at width 100):

```ts
import {
  add,
  bitLength,
  cmp,
  div,
  evalRational,
  gcdBig,
  mul,
  type Rational,
  rat,
  sub,
  toNumber,
} from './rational';
```

Then replace everything from `export function polyFromAst(` through the closing brace of `fromAst` (the `/** All integer tuples` comment of `box` follows it) with this block (Biome 2.6.8-clean at width 100 on the scratch copy):

```ts
/** A built polynomial, or why there is none (ruling 32: a size cap is never "not a polynomial"). */
type Built = { readonly poly: Poly } | { readonly reason: 'not-polynomial' | 'too-large' };

const TOO_LARGE = { reason: 'too-large' } as const;
const NOT_POLYNOMIAL = { reason: 'not-polynomial' } as const;
const sized = (p: Poly | null): Built => (p === null ? TOO_LARGE : { poly: p });

/** The first failed part, 'not-polynomial' ahead of 'too-large'; null when every part was built. */
function failure(...parts: readonly Built[]): Built | null {
  let found: Built | null = null;
  for (const part of parts) {
    if ('poly' in part) continue;
    if (part.reason === 'not-polynomial') return part;
    found = part;
  }
  return found;
}

/**
 * Why evalRational gives null for a variable-free subtree: 'too-large' when it refused a size (an
 * integer exponent of absolute value above 64, or a numerator or denominator over 8192 bits), else
 * 'not-polynomial' (a function, a constant name such as pi, `%`, a division by zero, a non-integer
 * exponent). It descends into the first operand that does not fold, so it classifies the node whose
 * operands fold.
 */
function foldReason(ast: ExpressionNode): 'not-polynomial' | 'too-large' {
  if (isUnaryOperatorNode(ast)) return foldReason(ast.args[0]);
  if (!isOperatorNode(ast) || ast.op === '%') return 'not-polynomial';
  const [leftAst, rightAst] = ast.args;
  const left = evalRational(leftAst, {});
  if (left === null) return foldReason(leftAst);
  const right = evalRational(rightAst, {});
  if (right === null) return foldReason(rightAst);
  if (ast.op === '/') return right.n === 0n ? 'not-polynomial' : 'too-large';
  if (ast.op === '^' && (right.d !== 1n || (right.n < 0n && left.n === 0n))) {
    return 'not-polynomial';
  }
  return 'too-large';
}

/**
 * polyFromAst with the reason for a null (ruling 32, controller ruling 24): 'too-large' exactly when
 * one of the five caps above fires (degree 64, the 8192-pair budget, 4096 numerator bits, 72
 * denominator bits, 1024 nodes; an integer exponent above 64 on a base with a variable is the
 * degree cap) or evalRational
 * refuses a constant fold for size; 'not-polynomial' otherwise. A part that is not a polynomial
 * outranks a part that is too large.
 */
export function polyFromAstChecked(
  ast: ExpressionNode,
): { readonly poly: Poly } | { readonly reason: 'not-polynomial' | 'too-large' } {
  if (nodeCountExceeds(ast, POLY_MAX_NODES)) return TOO_LARGE;
  return fromAst(ast, { pairs: 0 });
}

export function polyFromAst(ast: ExpressionNode): Poly | null {
  const built = polyFromAstChecked(ast);
  return 'poly' in built ? built.poly : null;
}

/** True when the AST has more than limit nodes. Explicit stack, no recursion; stops past the limit. */
function nodeCountExceeds(ast: ExpressionNode, limit: number): boolean {
  const stack: ExpressionNode[] = [ast];
  let count = 0;
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (++count > limit) return true;
    for (const child of node.args ?? []) stack.push(child);
  }
  return false;
}

function fromAst(ast: ExpressionNode, budget: Budget): Built {
  if (!hasVariable(ast)) {
    const c = evalRational(ast, {});
    if (c === null) return { reason: foldReason(ast) };
    return tooBig(c) ? TOO_LARGE : { poly: polyConst(c) };
  }
  if (isSymbolNode(ast)) return { poly: polyVar(ast.name) };
  if (isUnaryOperatorNode(ast)) {
    const inner = fromAst(ast.args[0], budget);
    if (!('poly' in inner)) return inner;
    return { poly: ast.op === '-' ? polySub(polyConst(ZERO), inner.poly) : inner.poly };
  }
  if (!isOperatorNode(ast)) return NOT_POLYNOMIAL;
  const [leftAst, rightAst] = ast.args;
  switch (ast.op) {
    case '+':
    case '-': {
      const l = fromAst(leftAst, budget);
      const r = fromAst(rightAst, budget);
      if (!('poly' in l) || !('poly' in r)) return failure(l, r) ?? TOO_LARGE;
      return sized(
        buildChecked([
          ...l.poly.terms,
          ...[...r.poly.terms].map(([k, c]): [string, Rational] => [
            k,
            ast.op === '-' ? rat(-c.n, c.d) : c,
          ]),
        ]),
      );
    }
    case '*': {
      const l = fromAst(leftAst, budget);
      const r = fromAst(rightAst, budget);
      if (!('poly' in l) || !('poly' in r)) return failure(l, r) ?? TOO_LARGE;
      return sized(mulChecked(l.poly, r.poly, budget));
    }
    case '/': {
      if (hasVariable(rightAst)) return NOT_POLYNOMIAL;
      const l = fromAst(leftAst, budget);
      const c = evalRational(rightAst, {});
      const inv = c === null ? null : div(ONE, c);
      const divisor: Built =
        c === null
          ? { reason: foldReason(rightAst) }
          : inv === null
            ? NOT_POLYNOMIAL
            : tooBig(inv)
              ? TOO_LARGE
              : { poly: polyConst(inv) };
      if (!('poly' in l) || !('poly' in divisor)) return failure(l, divisor) ?? TOO_LARGE;
      return sized(mulChecked(l.poly, divisor.poly, budget));
    }
    case '^': {
      if (hasVariable(rightAst)) return NOT_POLYNOMIAL;
      const e = evalRational(rightAst, {});
      const exponent: Built =
        e === null
          ? { reason: foldReason(rightAst) }
          : e.d !== 1n || e.n < 0n
            ? NOT_POLYNOMIAL
            : e.n > 64n
              ? TOO_LARGE
              : { poly: polyConst(e) };
      const base = fromAst(leftAst, budget);
      if (e === null || !('poly' in exponent) || !('poly' in base)) {
        return failure(exponent, base) ?? TOO_LARGE;
      }
      if (totalDegree(base.poly) * Number(e.n) > POLY_MAX_DEGREE) return TOO_LARGE;
      let result: Poly | null = polyConst(ONE);
      for (let i = 0n; i < e.n && result !== null; i++) {
        result = mulChecked(result, base.poly, budget);
      }
      return sized(result);
    }
    case '%':
      return NOT_POLYNOMIAL;
  }
}

```

`foldReason` and `fromAst` recurse only below the 1024-node check, so their depth is bounded. Then append to the end of the file:

```ts
/** Dense coefficients a0..an; [] or [0] is the zero polynomial. */
export type Dense = readonly Rational[];

/** The degree above which the exact Sturm kernels do not run (spec 3.6.1 step 5). */
export const STURM_MAX_DEGREE = 24;
/** The bit size above which an intermediate coefficient stops the Sturm and gcd work (spec 3.6.1 step 5). */
export const STURM_MAX_BITS = 4096;

const signOf = (r: Rational): -1 | 0 | 1 => (r.n > 0n ? 1 : r.n < 0n ? -1 : 0);

/** The coefficients with trailing zeros removed; [] for the zero polynomial. */
export function denseTrim(p: Dense): readonly Rational[] {
  let n = p.length;
  while (n > 0 && (p[n - 1]?.n ?? 0n) === 0n) n--;
  return p.slice(0, n);
}

/** The degree; -1 for the zero polynomial. */
export function denseDegree(p: Dense): number {
  return denseTrim(p).length - 1;
}

/** p(x) by exact Horner. */
export function denseEval(p: Dense, x: Rational): Rational {
  let acc = ZERO;
  for (let i = p.length - 1; i >= 0; i--) acc = add(mul(acc, x), p[i] ?? ZERO);
  return acc;
}

/** The derivative, trimmed. */
export function denseDerivative(p: Dense): readonly Rational[] {
  return denseTrim(p.slice(1).map((c, i) => mul(c, rat(BigInt(i + 1)))));
}

/** True when a numerator or a denominator of c has more than maxBits bits. */
const over = (c: Rational, maxBits: number): boolean =>
  bitLength(c.n) > maxBits || bitLength(c.d) > maxBits;

/** True when no coefficient of p is over maxBits. */
const fits = (p: Dense, maxBits: number): boolean => !p.some((c) => over(c, maxBits));

/**
 * Long division with a bit cap: null as soon as a produced quotient coefficient or running remainder
 * coefficient is over maxBits, so one division cannot run away (spec 3.7: every check is bounded).
 * Throws RangeError when b is the zero polynomial.
 */
function divideBounded(
  a: Dense,
  b: Dense,
  maxBits: number,
): { readonly q: readonly Rational[]; readonly r: readonly Rational[] } | null {
  const divisor = denseTrim(b);
  const lead = divisor.at(-1);
  if (lead === undefined) throw new RangeError('denseDivide: division by the zero polynomial');
  const db = divisor.length - 1;
  const r = [...denseTrim(a)];
  const q: Rational[] = Array.from({ length: Math.max(0, r.length - db) }, () => ZERO);
  while (r.length > db) {
    const shift = r.length - 1 - db;
    const c = div(r[r.length - 1] ?? ZERO, lead) ?? ZERO;
    if (over(c, maxBits)) return null;
    q[shift] = c;
    for (let i = 0; i <= db; i++) {
      const v = sub(r[shift + i] ?? ZERO, mul(c, divisor[i] ?? ZERO));
      if (over(v, maxBits)) return null;
      r[shift + i] = v;
    }
    r.pop();
    while (r.length > 0 && (r[r.length - 1]?.n ?? 0n) === 0n) r.pop();
  }
  return { q: denseTrim(q), r };
}

/** Exact polynomial division a = q·b + r with deg r < deg b; throws RangeError when b is zero. */
export function denseDivide(
  a: Dense,
  b: Dense,
): { readonly q: readonly Rational[]; readonly r: readonly Rational[] } {
  const out = divideBounded(a, b, Number.POSITIVE_INFINITY);
  // With an infinite cap `over` is never true, so null cannot occur; a throw states the invariant.
  if (out === null) throw new RangeError('denseDivide: unreachable, the cap is infinite');
  return out;
}

/**
 * Clear denominators, then divide by the gcd of the numerators: positive scaling only. Null when a
 * result coefficient is over maxBits.
 */
function primitive(p: Dense, maxBits: number): readonly Rational[] | null {
  const t = denseTrim(p);
  if (t.length === 0) return [];
  let l = 1n;
  for (const c of t) l = (l / gcdBig(l, c.d)) * c.d;
  const ints = t.map((c) => (c.n * l) / c.d);
  let g = 0n;
  for (const v of ints) g = gcdBig(g, v);
  const out = ints.map((v) => rat(v / g));
  return fits(out, maxBits) ? out : null;
}

/**
 * Monic gcd of two univariate polynomials (dense coefficients); [0] when both are zero. Null as soon
 * as an intermediate coefficient is over maxBits (spec 3.6.1 step 5, 3.7); with the default, infinite
 * cap it never returns null.
 */
export function polyGcd(a: Dense, b: Dense, maxBits = Number.POSITIVE_INFINITY): Dense | null {
  let x = denseTrim(a);
  let y = denseTrim(b);
  if (!fits(x, maxBits) || !fits(y, maxBits)) return null;
  while (y.length > 0) {
    const division = divideBounded(x, y, maxBits);
    if (division === null) return null;
    const next = primitive(division.r, maxBits);
    if (next === null) return null;
    x = y;
    y = next;
  }
  const lead = x.at(-1);
  if (lead === undefined) return [ZERO];
  const monic = x.map((c) => div(c, lead) ?? ZERO);
  return fits(monic, maxBits) ? monic : null;
}

/**
 * The Sturm sequence of the square-free part of coeffs, each entry primitive. Precondition: coeffs is
 * not the zero polynomial (it has every real as a root, and the sequence [[0]] counts none); the
 * caller handles F = 0 before. Null as soon as any coefficient built along the way (the square-free
 * gcd, its quotient, every remainder, every entry) is over maxBits (spec 3.6.1 step 5, 3.7); with the
 * default, infinite cap it never returns null.
 */
export function sturmSequence(
  coeffs: Dense,
  maxBits = Number.POSITIVE_INFINITY,
): readonly Dense[] | null {
  const p = denseTrim(coeffs);
  if (!fits(p, maxBits)) return null;
  if (p.length <= 1) {
    const only = p.length === 0 ? [ZERO] : primitive(p, maxBits);
    return only === null ? null : [only];
  }
  const g = polyGcd(p, denseDerivative(p), maxBits);
  if (g === null) return null;
  const squareFreeDivision = divideBounded(p, g, maxBits);
  if (squareFreeDivision === null) return null;
  const squareFree = squareFreeDivision.q;
  const head = primitive(squareFree, maxBits);
  const slope = primitive(denseDerivative(squareFree), maxBits);
  if (head === null || slope === null) return null;
  const seq: Dense[] = [head, slope];
  for (;;) {
    const prev = seq[seq.length - 2] ?? [];
    const last = seq[seq.length - 1] ?? [];
    if (denseDegree(last) <= 0) break;
    const division = divideBounded(prev, last, maxBits);
    if (division === null) return null;
    if (division.r.length === 0) break;
    const next = primitive(
      division.r.map((c) => rat(-c.n, c.d)),
      maxBits,
    );
    if (next === null) return null;
    seq.push(next);
  }
  return seq;
}

function signAt(p: Dense, at: Rational | '-inf' | '+inf'): -1 | 0 | 1 {
  const t = denseTrim(p);
  const lead = t.at(-1);
  if (lead === undefined) return 0;
  if (at === '+inf') return signOf(lead);
  if (at === '-inf') return signOf((t.length - 1) % 2 === 0 ? lead : rat(-lead.n, lead.d));
  return signOf(denseEval(t, at));
}

function variations(seq: readonly Dense[], at: Rational | '-inf' | '+inf'): number {
  let count = 0;
  let previous: -1 | 0 | 1 = 0;
  for (const p of seq) {
    const s = signAt(p, at);
    if (s === 0) continue;
    if (previous !== 0 && s !== previous) count++;
    previous = s;
  }
  return count;
}

/** Distinct real roots in (lo, hi]; a null bound means infinity on that side. */
export function countRealRoots(
  seq: readonly Dense[],
  lo: Rational | null,
  hi: Rational | null,
): number {
  if (lo !== null && hi !== null && cmp(lo, hi) >= 0) return 0;
  return variations(seq, lo ?? '-inf') - variations(seq, hi ?? '+inf');
}

/** The largest bit length over the numerators and denominators of a sequence. */
export function maxCoefficientBits(seq: readonly Dense[]): number {
  let bits = 0;
  for (const p of seq) for (const c of p) bits = Math.max(bits, bitLength(c.n), bitLength(c.d));
  return bits;
}

/**
 * Float Horner evaluation of the polynomial at z. NaN components when the float evaluation is not
 * finite (a coefficient, or any intermediate real or imaginary part, is not a finite double): no pass
 * rule may accept it (ruling 32).
 */
export function complexHorner(
  coeffs: Dense,
  z: { readonly re: number; readonly im: number },
): { readonly re: number; readonly im: number } {
  let re = 0;
  let im = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) {
    const c = toNumber(coeffs[i] ?? ZERO);
    const nextRe = re * z.re - im * z.im + c;
    const nextIm = re * z.im + im * z.re;
    if (!Number.isFinite(c) || !Number.isFinite(nextRe) || !Number.isFinite(nextIm)) {
      return { re: Number.NaN, im: Number.NaN };
    }
    re = nextRe;
    im = nextIm;
  }
  return { re, im };
}

export type ExactLimit =
  | { readonly kind: 'value'; readonly value: Rational }
  | { readonly kind: '+inf' }
  | { readonly kind: '-inf' }
  | { readonly kind: 'dne' };

const infinity = (sign: number): ExactLimit => (sign > 0 ? { kind: '+inf' } : { kind: '-inf' });

/** Divide out (x - c) while p(c) = 0; returns the quotient and how many factors were removed. */
function deflate(
  p: Dense,
  c: Rational,
): { readonly rest: readonly Rational[]; readonly order: number } {
  let rest = denseTrim(p);
  let order = 0;
  const linear: Dense = [rat(-c.n, c.d), ONE];
  while (rest.length > 1 && denseEval(rest, c).n === 0n) {
    rest = denseDivide(rest, linear).q;
    order++;
  }
  return { rest, order };
}

/**
 * The exact limit of num/den (dense coefficients) at a rational point or +-infinity (3.6.3
 * `limit.rational`): divides out (x - c)^m, then reads the remaining zero order of den per side, or
 * compares degrees and leading coefficients at +-infinity.
 */
export function rationalFunctionLimit(
  num: Dense,
  den: Dense,
  point: Rational | '+inf' | '-inf',
  direction: 'both' | 'left' | 'right',
): ExactLimit {
  const n = denseTrim(num);
  const d = denseTrim(den);
  const leadD = d.at(-1);
  if (leadD === undefined) return { kind: 'dne' };
  const leadN = n.at(-1);
  if (leadN === undefined) return { kind: 'value', value: ZERO };
  if (point === '+inf' || point === '-inf') {
    const gap = n.length - 1 - (d.length - 1);
    if (gap < 0) return { kind: 'value', value: ZERO };
    const ratio = div(leadN, leadD) ?? ZERO;
    if (gap === 0) return { kind: 'value', value: ratio };
    const flip = point === '-inf' && gap % 2 === 1 ? -1 : 1;
    return infinity(signOf(ratio) * flip);
  }
  const top = deflate(n, point);
  const bottom = deflate(d, point);
  const common = Math.min(top.order, bottom.order);
  const excess = bottom.order - common;
  const nAt = denseEval(top.rest, point);
  const dAt = denseEval(bottom.rest, point);
  if (excess === 0 || top.order > bottom.order) {
    if (top.order > bottom.order) return { kind: 'value', value: ZERO };
    return { kind: 'value', value: div(nAt, dAt) ?? ZERO };
  }
  const right = signOf(nAt) * signOf(dAt);
  const left = excess % 2 === 0 ? right : -right;
  if (direction === 'right') return infinity(right);
  if (direction === 'left') return infinity(left);
  return right === left ? infinity(right) : { kind: 'dne' };
}
```

`deflate` only removes factors while the remaining polynomial has degree ≥ 1, so `dAt` is nonzero whenever `excess` is 0, and `nAt` is nonzero whenever `excess` is positive.

- [ ] **Step 4: Verify and commit.** From the repository root:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/poly.test.ts`
  Expected: PASS (exit 0), "Tests  37 passed (37)" (23 from Task 7, 10 Sturm, gcd and limit tests, 2 `polyFromAstChecked` tests, 2 bit-cap tests; the whole `verify/` directory, run with `src/verify`, shows 7 files and 169 tests at this step).
  Run: `pnpm.exe --filter @nextcalc/math-engine exec tsc -b`
  Expected: exit 0, no output.
  Run: `pnpm.exe exec biome ci --error-on-warnings packages/math-engine/src/verify`
  Expected: exit 0, "No fixes applied." and no diagnostics.

```bash
git add packages/math-engine/src/verify/poly.ts packages/math-engine/src/verify/poly.test.ts
git commit -F - <<'MSG'
feat(math-engine): add Sturm counts, polynomial gcd and exact rational-function limits

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 9: `verifyRoots`, part 1: claims, parsing, the check pipeline and steps 1 to 4 (`roots.ts`)

**Files:**
- Create: `packages/math-engine/src/verify/roots.ts`, `packages/math-engine/src/verify/roots.test.ts`
- Modify: `packages/math-engine/src/verify/index.ts` (add the roots exports); `packages/math-engine/src/verify/interp.ts` and `interp.test.ts` (fix round 2, controller ruling 40: the additive export `evalIntervalNodes(ast: ExpressionNode, ctx: InterpContext): ReadonlyMap<ExpressionNode, Interval>`, every node's enclosure from one post-order pass, with `evalInterval` and it sharing one per-node rule, `intervalStep`; a fast-check property that the map equals `evalInterval` of each subtree)

**Tier:** judgment (the pipeline shape, the claim adapter, the claim text and the per-check params are contracts that Tasks 10 to 17 and Plan 3 consume)

**Interfaces:**
- Consumes: `parse`, `parseRelationSystem`, `isRelationalExpression`, `extractVariables` from `../parser/parser` (`parser.ts:75`, `:387`, `:374`, `:464`; `parseRelationSystem` returns `RelationalNode[]` and throws `ParseError` on anything that is not a relation; `extractVariables` accepts an AST and returns a `Set<string>` without the built-in constants); `createOperatorNode`, `createConstantNode` (`ast.ts:170`), `isRelationalNode`, `isOperatorNode`, `isUnaryOperatorNode`, `isFunctionNode`, `ExpressionNode` from `../parser/ast` (the parser flattens parentheses, `parser.ts:97-99`, and `NodeType` has no `ParenthesisNode`, `ast.ts:20-30`, so no code here unwraps one). The parser and the AST types are the only inputs shared with the solver (independence ruling): nothing here imports from `solver/`, `symbolic/` or `cas/`, and the claim type is declared here, not imported; Task 1 (types, `combineVerdict`, `skippedFrom`, `DEFAULT_BUDGET_MS`, `DEFAULT_SAMPLES`, `MIN_CLEAN_SAMPLES`); Task 2 (`rationalFromNumber`, `formatRational` via Task 3); Task 3 (`formatAst`, `formatNumber`, `formatRational`); Task 4 (`probePoints`, `isClean`, `deriveSeed`, `startBudget`, `BudgetClock`); Task 5 (`compileReal`, `evalReal`, `containsFunction`, `INTERP_CONSTANTS`); Task 6 (`evalInterval`, `excludesZero`, `nonFiniteCause`); Step A2 (interp.ts) (`underflowsAnywhere(ast: ExpressionNode, ctx: InterpContext): boolean`, and `nonFiniteCause`'s fourth, non-structural cause `'unresolved'`: the amendment after Task 6); Task 7 (`polyIsZero`, `polyEval`, `univariate`, `findWitnessPoint`, `Poly`); Task 8 (`polyFromAstChecked`, `Dense`, `complexHorner`).
- Produces (used by Task 10, Tasks 11 to 13, Task 17 and Plan 3 `roots` view):

```ts
export interface RootClaim {
  /** Structurally compatible with `Solution` from solver/solve.ts:64 (its `Complex` class has real and imag). */
  readonly value: number | { readonly real: number; readonly imag: number };
  readonly multiplicity?: number;
}
/** Structurally the same union as `SolveResult` (solver/solve.ts:79), so a SolveResult is assignable to it. */
export type RootsClaim =
  | { readonly kind: 'set'; readonly roots: readonly RootClaim[]; readonly complete: boolean }
  | { readonly kind: 'allReals' }
  | { readonly kind: 'none' };
/** The only function that knows solve()'s output encoding: copies a SolveResult as solve states it. */
export function rootsClaimFromSolveResult(result: RootsClaim): RootsClaim;
export function verifyRoots(equation: string, variable: string, claim: RootsClaim, options?: VerifyOptions): Receipt;
// additive, used by Task 17 and Plan 3 to pick the label (P15):
export function claimKindLabel(claim: RootsClaim): 'complete' | 'completeComplex' | 'some' | 'allReals' | 'none';
// additive, not in the barrel; rule 2 below, used by Task 11 to re-evaluate witnesses:
export function readEquation(text: string): { readonly lhs: ExpressionNode; readonly rhs: ExpressionNode; readonly F: ExpressionNode } | null;
```

The barrel gains: `export type { RootClaim, RootsClaim } from './roots';` and `export { claimKindLabel, rootsClaimFromSolveResult, verifyRoots } from './roots';`.

There is no `isPolynomialEquation` (ruling 2 of the revision: `complete` is solve's own claim, never derived by the verifier) and no `Infinity` sentinel: `solve()` returns `SolveResult = { kind: 'set'; roots; complete } | { kind: 'allReals' } | { kind: 'none' }` (`solver/solve.ts:79-82`), and `solveWithSteps` returns the same value as `answer` when `problemType === ProblemType.Equation` (value `'Equation'`; `symbolic/step-solver.ts:135`, a const object at `:149`, member `Equation` at `:151`).

**Contracts this task fixes (spec 3.6, 3.6.1, 3.7; decisions marked D are listed under Known judgment calls).**

1. **The claim is solve's own statement** (revision ruling 2; replaces the spec 3.6 sentinel table and its rule `complete = isPolynomialEquation(...)`). `rootsClaimFromSolveResult(result)` copies the result as solve states it: `allReals` and `none` unchanged; `set` keeps `complete` and the roots in order, each root as a plain object `{ value, multiplicity? }` whose complex value becomes the plain `{ real, imag }` (so a claim survives structured cloning to a worker in S4), with `multiplicity` present only when the result has it. It reads no flag of its own and decides nothing. `verifyRoots` never trusts `complete`: a `set` with `complete: true` only adds the `roots.complete` obligation, which steps 6 and 7 (Task 10) establish by exact isolation and the Sturm count or refute; a `set` with `complete: false` (for example the quartic below, which the multi-start solver returns incomplete) is claimed as an incomplete set, and the receipt may still prove each member. Re-read `solver/solve.ts:64-82` when the slice starts; the adapter test below pins the encoding against the live `solve()`, so a changed encoding fails a test (spec R3).
2. **Reading the input** (the same reading as solve's `toZeroForm`, `solver/solve.ts:764-774`). If `isRelationalExpression(text)`, call `parseRelationSystem(text)`; it must return exactly one `RelationalNode` with `op === '='`, else the input is unreadable (`parseRelationSystem` normalises a lone `=` to `==` itself). For a relation, lhs and rhs are the `RelationalNode`'s args and F = `createOperatorNode('-', 'subtract', [lhs, rhs])`. Otherwise F = `parse(text)` (not wrapped in a subtraction), lhs = F and rhs = `createConstantNode(0)` (from `../parser/ast`, `ast.ts:170`). `readEquation` implements this reading and returns null instead of throwing; empty or blank text (`text.trim() === ''`) is unreadable too (controller ruling 37). The variable is validated first: unless `parse(variable)` is a `SymbolNode` whose name is exactly `variable` (so `'\theta'` and `'{x}'` are rejected), the input is unreadable (controller ruling 37). A null gives the parse-error receipt (3.6): `readAs` is the raw text, the only check is `roots.finite` skipped `unsupported` with params `{ count }`, assumptions `[domain.real]`, the obligations of the claim kind, verdict from `combineVerdict` (so `unverified`), seed `options.seed ?? 'solve|' + text + '|' + claimText`. `verifyRoots` never throws.
2a. **Entry gates** (revision ruling 32: "`verifyRoots` caps the AST at 1024 nodes at entry (the polyFromAst cap) and returns the well-formedness check skipped `too-large`, so no recursive evaluator can overflow the stack; `tol` options are validated (finite, positive) at entry"). After a successful read, in this order: (1) F has more than 1024 nodes, counted with an explicit stack and never recursively (as `poly.ts` counts them; the count includes the subtraction node of contract 2, so `x + x + ... + x = 0` with 512 terms has 1025 nodes and with 511 terms 1023): the receipt's checks are every check that applies to the claim kind, in step order, each skipped `too-large` with its skip params (contract 11); (2) `options.tolerance` is present and `!(Number.isFinite(t) && t > 0 && t <= 1e-6)` (controller ruling 37: a looser pass tolerance is no evidence), or `options.domain` is present and is not a finite window (`[lo, hi]` with lo and hi finite, lo < hi and hi − lo finite, controller ruling 37; `[-1.7e308, 1.7e308]` fails the last test): the same receipt with reason `unsupported`. Chosen design (the brief left it open): every applicable check is skipped with the gate's reason, so the receipt lists the same checks a normal call would; nothing evaluates F (no `formatAst`, `polyFromAstChecked`, `extractVariables` or interpreter call), so `readAs` is the raw text and the seed is `options.seed ?? 'solve|' + text + '|' + claimText`, as for the parse error; assumptions `[domain.real]`; obligations of the claim kind; verdict `unverified` from `combineVerdict`; `elapsedMs` from the clock. The applicable checks are decided as in contract 9 with `poly` and `dense` null: `set` gives `roots.finite`, `roots.substitute` and (Task 10) `roots.exactIsolation`, plus `roots.sturmCount` and `roots.signScan` when complete; `allReals` gives `roots.finite`, `roots.identicallyZero`, `roots.allRealsProbe`; `none` gives `roots.finite`, `roots.sturmCount`, `roots.signScan` (whose skip window is then the non-polynomial D of Task 10). `verifyRoots` never throws.
3. **`input`** is `{ equation, variable }` with the raw strings. **`readAs`** is `formatAst(lhs) + ' = ' + formatAst(rhs)` (an implicit `= 0` reads `formatAst(F) + ' = 0'`, and the seed uses that unwrapped F). **Seed** (3.7): `options.seed ?? deriveSeed('solve', F, claimText)`.
4. **Claim text** (D): set: `x = v1, v2, ...` where a real value is `formatNumber(v)` and a complex value is `formatNumber(re) + ' + ' + formatNumber(im) + 'i'` (or ` - ` with the absolute imaginary part; a zero real part prints only the imaginary term, `1i`, `-1i`), followed by ` (all real solutions)` when complete with real values only, ` (all solutions, complex included)` when complete with a complex value, ` (solutions found)` when not complete; an empty `some` set reads `x: none found (solutions found)`; `allReals` reads `every real x`; `none` reads `no real solution`; an empty set with `complete: true` reads `x: no solution (all real solutions)` (with the actual variable name in place of x everywhere), and `claimKindLabel` gives it `complete`. A value object with `imag === 0` is the real claim `real` everywhere in this file.
5. **`claimKindLabel`**: `set` complete with a complex value gives `completeComplex`; `set` complete otherwise gives `complete`; `set` not complete gives `some`; `allReals` and `none` give their own kind.
6. **Free variables** (D): `extractVariables(F)` minus `variable`. If any remain, every check except `roots.finite` is emitted as skipped `unsupported`, with its params as below. **Claim cap** (controller ruling 65): with more than `MAX_CLAIMS` = 1024 claimed values (exported), every check except `roots.finite` is emitted as skipped `too-large` (free variables still give `unsupported` first), so 130000 claims neither overflow the stack nor run unbounded; `distinctReals` groups in O(n log n) (a Fenwick tree over the claims sorted by value; only the nearest earlier distinct claim below and above is tested, which is exact because rounding is monotone), so even the skip params stay bounded.
7. **Assumptions** (3.6 preamble), in `ASSUMPTION_IDS` order, each with params `{}` unless stated: `angle.radians` (or `angle.degrees` when `options.angleUnit === 'deg'`) when F calls `sin cos tan sec csc cot asin acos atan asec acsc acot`; `log.natural` when F calls `log`; `domain.real` always; `domain.window` with `{ lo, hi }` when `roots.signScan` ran (Task 10); `precision.float64` when a numeric check ran (status `pass` or `fail`, or skipped with `inconclusive`, `insufficient-samples` or `unstable`); `claim.some` when the claim is a `set` that is not complete.
8. **Numbers** (3.6.1; revision ruling 30, controller rulings 21 and 22): h(r) = 1e-9·max(1, abs(r)). T(x), the term scale: flatten the top-level `+` and binary `−` chain of lhs and of rhs (no expansion; unary minus is not flattened), evaluate each term with `evalReal` at x and sum the absolute values. Two quantities, named apart in the code (`passTol`, `resScale`) and never interchanged:
   - the **pass tolerance** passTol(x) = `(options.tolerance ?? 1e-9)`·T(x), with no floor, governs every rule where a small residual is evidence for a pass (step 3's pass and its "exceeded" bookkeeping, step 4 rule (ii)), always together with `!underflowsAnywhere(ctx.F, { vars: { [ctx.variable]: x }, angleUnit: ctx.angleUnit })` (Step A2): a residual that is small only because an operation underflowed is no evidence; passTol(x) must be finite (recorded by the Task 9 implementer: when the term sum overflows to Infinity, as in `1.7e308*x - 1.7e308*x + 5 = 0` at 1 where F = 5, abs(F) ≤ Infinity would pass a false claim); and the point enclosure E = `evalInterval(ctx.F, { vars: { [ctx.variable]: x }, angleUnit: ctx.angleUnit })` must be finite with max(abs(E.lo), abs(E.hi)) ≤ passTol(x) + 2^−1022 (controller ruling 35, which revises ledger rulings 29 and 31; the 2^−1022 slack is controller ruling 38: `evalInterval` widens an exact 0 by a few subnormal ulps, and at an exact root F = T = 0 makes passTol 0, so without the slack `x^2 = 0` at 0, `(x-1)^2 = 0` at 1, `abs(x-1) = 0` at 1, `acos(x) = 0` at 1 and `x - sin(x) = 0` at 0 would lose their pass; an exact root at a domain edge, `sqrt(x - 1) = 0` at 1, where x − 1 encloses to ±5e-324, has an enclosure that is not finite and stays Unverified; an approximate root at a float near a non-dyadic root of even multiplicity, `(x-0.1)^2 = 0` at 0.1, is Unverified, which C1 allows): E encloses the true F at the float x, so a pass certifies the true residual, not only the rounded one (`2*(x + 10^20 - 10^20) = 0` at 5000 rounds to F = 0, but its enclosure is about ±1.6e5); and E must hold 0 (`E.lo <= 0 <= E.hi`, revision ruling 36 (a), Step C amendment of Task 10: a residual certified away from 0 is no zero however small against T, as `sin(x) + 10^9 = 10^9` at 0.5, abs(F) = 0.48 within passTol = 2). `withinPassTol(ctx, v, x)` returns E when all of this holds, else null;
   - the **residual scale** resScale(x) = `(options.tolerance ?? 1e-9)`·max(1, T(x)) governs every fail precondition (the 1e3 bar of steps 3 and 4 (iv), Task 10 step 7 rule 2) and every inconclusive trigger (Task 10 step 7 rules 2a and 3). Ruling 30 rewrites only the pass rule: dropping the floor from a fail precondition would newly interval-refute solver approximations near 0 that 2.1 row 3 and property (f) require never refuted (controller ruling 21).
   - A non-real claim (step 4) is a member only by its exact root disk (revision ruling 38, Step C amendment of Task 10): r(z) ≤ tol·max(1, abs(z)) with tol = `options.tolerance` ?? 1e-9 read by `exactRational`, compared cross-multiplied by `diskWithin`. The complex Horner pass of controller rulings 22, 32 and 37 is gone: no float residual grants a pass.
   `options.tolerance` is validated at entry (contract 2a: finite, positive, at most 1e-6).
9. **The pipeline and the budget** (3.7 "Budget"). `const clock = startBudget(options.budgetMs ?? DEFAULT_BUDGET_MS, options.now ?? (() => performance.now()))` calls `now()` once at entry. The checks run in step order (1 to 7). Before each check that applies to the claim kind, if `clock.exhausted()` (one `now()` call), that check and every later applicable check is emitted as `skippedFrom(<the check with its skip params>, 'budget')`, and nothing more runs. `elapsedMs` is `clock.elapsed()` (one final `now()` call). After the pipeline and before `combineVerdict`: if any check was emitted skipped `budget`, re-emit every numeric `fail` or `pass` whose obligations include an obligation of a budget-skipped `exact` check as `skippedFrom(check, 'budget')`, so a budget skip never chooses between rule 1a's unverified and refuted, and never leaves a numeric pass standing where the cut exact check could have refuted (P6: a budget skip may only lower a verdict; controller ruling 63: `x^3 - 3*x^2 + 3*x - 1 = 0` claimed {1.001} some is refuted by exactIsolation, and with the budget out before step 5 its term-scale substitute pass read checked). Example: `x^2 - 2 = 0` claimed `{-1.41422, 1.41422}` complete is unverified without a budget (exactIsolation passes at j = 4, substitute fails by interval, rule 1a) and must stay unverified when the budget cuts exactIsolation; Task 12's budget test pins it. Represent the pipeline as an ordered array so Task 10 inserts steps 5 to 7 after `roots.substitute` without touching steps 1 to 4:

```ts
interface RootsContext {
  readonly F: ExpressionNode;
  readonly variable: string;
  readonly claim: RootsClaim;
  readonly options: VerifyOptions;
  readonly angleUnit: AngleUnit;
  readonly seed: string;
  readonly f: (x: number) => number;              // compileReal(F, variable, { angleUnit })
  readonly termScale: (x: number) => number;      // T
  readonly poly: Poly | null;                     // polyFromAstChecked(F).poly, or null
  readonly polyReason: 'not-polynomial' | 'too-large' | null; // its reason when poly is null (ruling 32)
  readonly dense: Dense | null;                   // univariate(poly, variable) when poly is univariate in variable
  readonly freeVariables: readonly string[];      // rule 6
  readonly claimText: string;
}
interface PipelineState {
  readonly outcomes: Map<CheckId, CheckOutcome>;
  /** Task 10: the chosen step-5 bracket per distinct real claim, keyed by the claim's index in claim order. */
  readonly brackets: Map<number, { readonly lo: Rational; readonly hi: Rational }>;
}
interface RootsStep {
  readonly id: CheckId;
  readonly obligations: readonly ObligationId[];
  readonly strength: Strength;
  readonly applies: (ctx: RootsContext, state: PipelineState) => boolean;
  readonly skipParams: (ctx: RootsContext) => TraceParams; // the params of a skipped outcome
  readonly run: (ctx: RootsContext, state: PipelineState) => CheckOutcome;
}
const ROOT_STEPS: readonly RootsStep[] = [finiteStep, identicallyZeroStep, allRealsProbeStep, substituteStep];
```

10. **Obligations** (3.6.1, quoted): "`set`: `roots.wellFormed` and `roots.members`, plus `roots.complete` when `complete` is true. `allReals`: `roots.wellFormed` and `roots.identity`. `none`: `roots.wellFormed` and `roots.complete`." The receipt's `checks` are `combineVerdict(...).checks`.
11. **Params per check** (P5, P9, 4.4; D). Line params are present on every outcome of the check; a `fail` adds the fail params. Counts are numbers; every other value is a string from `formatNumber`, `formatRational`, or the literal `'undefined'`. A skipped outcome (budget, unsupported, free variables, or any skip before the check computed its value) carries its line params with these values: `count` = number of claimed values, `claims` = distinct real claims, `roots: 0`, `samples: 0`, `lo`/`hi` = `formatNumber` of the window the check would use (allRealsProbe: `options.domain ?? [-5, 5]`; signScan: window D of Task 10), `halfWidth: '0'` (P5: sampling checks always carry `samples`, `lo` and `hi`, which the ICU summaries of Tasks 14 and 15 need). When `options.tolerance` is given, `roots.allRealsProbe` and `roots.substitute` also carry `tolerance` = `formatNumber(options.tolerance)` on every outcome (controller ruling 37, P5), so the receipt shows the tolerance a pass used; absent the option there is no `tolerance` param. It is an extra ICU argument present only when the option is given, so no message names it: an ICU message ignores an argument it does not name, Tasks 14 and 15 need no new key, and Task 14's test "uses only the params a check emits" keeps its line-param lists without `tolerance` (a message naming it would miss the argument on every default call). The receipt object carries it, so the tolerance a pass used is on record (P5).

| Check | Line params | Added on fail | Witness on fail |
|---|---|---|---|
| `roots.finite` | `count` (claimed values; 0 for `allReals`, `none`, parse error) | `value` | `value`: expected `'a finite number'`, actual `formatNumber(v)` |
| `roots.identicallyZero` | none | `x`, `actual` | `point` at `{ [variable]: k }`, expected `'0'`, actual `formatRational(F(k))` |
| `roots.allRealsProbe` | `samples`, `lo`, `hi`, `far` (the far abscissae string `'±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15'`; revision ruling 37, controller ruling 87), plus `tolerance` when the option is given | `x`, `actual` | `point`, expected `'0'`, actual `'undefined'` (structural) or `formatNumber(F(x))` |
| `roots.substitute` | `count`, plus `tolerance` when the option is given | `x`, `actual` | `point`, expected `'0'`, actual `'undefined'` or `formatNumber(F(r))` |
| `roots.exactIsolation` (Task 10) | `count`, `halfWidth` | `x`, `actual` | `point`, expected `'0'`, actual `formatRational(F(r))` exact |
| `roots.sturmCount` (Task 10) | `roots`, `claims` | none | `value` (expected D0, actual distinct claims) or `bracket` |
| `roots.signScan` (Task 10) | `samples`, `lo`, `hi` | `a`, `b` | `bracket` |

**Algorithm, steps 1 to 4** (3.6.1 table, quoted rules in quotation marks):

1. `roots.finite` (exact, obligation `roots.wellFormed`; every claim kind). For `set`, walk the claimed values in order (a complex value contributes both parts). Fail (structural) at the first claimed real value or complex part that is NaN or ±Infinity, with the witness of the table. Otherwise pass. `allReals` and `none` always pass with `count: 0`.
2. `roots.identicallyZero` (exact, `roots.identity`; `allReals` only). `ctx.poly === null` gives skipped `too-large` when `ctx.polyReason === 'too-large'` (ruling 32: a size cap is never `unsupported`) and skipped `unsupported` otherwise. `polyIsZero` gives pass. Otherwise `findWitnessPoint([variable], at => polyEval(poly, at).n !== 0n)`: a point gives the fail of the table (k = 0, 1, −1, 2, −2, ...); null gives skipped `inconclusive`.
3. `roots.allRealsProbe` (numeric, `roots.identity`; `allReals` only). Window `options.domain ?? [-5, 5]` (3.7 "Windows"), points `probePoints({ variables: [variable], count: options.samples ?? DEFAULT_SAMPLES, window }, seed, 'roots.allRealsProbe')`. For each point in order: v = f(x). If v is not finite, `nonFiniteCause(F, { vars: { [variable]: x }, angleUnit })`: `domain` or `pole` fails at once (structural; a pole is proved exactly, Step A2); `overflow` and `unresolved` drop the point. Then (controller ruling 79, Step C fix round 2 of Task 10) fail at once if abs(v) > 1e3·resScale(x) and the point enclosure excludes 0, at any finite magnitude (interval route); only then, if `!isClean(v)`, drop it. Superseded order, kept as history: if `!isClean(v)` drop it. Else the point is clean: if abs(v) > 1e3·resScale(x) and `excludesZero(evalInterval(ctx.F, { vars: { [ctx.variable]: x }, angleUnit: ctx.angleUnit }))`, fail at once (interval route); else if the probe does not pass by the pass tolerance of contract 8 (abs(v) ≤ passTol(x) with passTol finite, the point enclosure within ±(passTol(x) + 2^−1022) (controller rulings 35 and 38), and no `underflowsAnywhere(ctx.F, { vars: { [ctx.variable]: x }, angleUnit: ctx.angleUnit })`), remember "exceeded" (that probe is no evidence for the pass, ruling 30: `exp(-x-30) = 0` has abs(F) = T at every probe; ruling 35: `sin(x + 10^20 - 10^20) = 0` rounds to F = 0 at every probe while its enclosures are wide; revision ruling 36 (a): the enclosure must also hold 0, so `sin(x) + 10^9 - sin(x) = 10^9 + 10^-3` is exceeded at every probe; no localization for an identity probe). After the window points, the 16 far abscissae `FAR_PROBES` = ±10^k for k = 1, 2, 3, 4, 6, 9, 12, 15 (+ before −) run through the same rules (revision ruling 37, Step C amendment of Task 10: `abs(x-100) + x - 100 = 0` fails at 1000) but never count as clean samples. After the loop: fewer than `MIN_CLEAN_SAMPLES` clean points gives skipped `insufficient-samples`; "exceeded" gives skipped `inconclusive`; F calling `floor`, `ceil` or `round` gives skipped `inconclusive` (3.7 "Non-analytic functions"); otherwise pass. `samples` (outcome field and param) is the clean count of the window points; the param `far` (the string `FAR_PARAM`, '±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15') follows `lo` and `hi` on every outcome of the step that ran its probes.
4. `roots.substitute` (numeric, `roots.members`; `set` only). An empty claim gives skipped `unsupported` (D). F not polynomial with any complex claim gives skipped `unsupported` (3.6.1), or `too-large` when `ctx.polyReason === 'too-large'` (ruling 32). For each claim in order, decide pass, fail or undecided:
   - a non-finite real claim or complex part is undecided (D; `roots.finite` already failed it);
   - real r: "(i) Structural: fail if F is not finite at r because of a domain error or a pole (an overflow ... leaves this claim undecided)": `nonFiniteCause` `domain` or `pole` fails (a pole is proved exactly, Step A2), `overflow` and `unresolved` leave the claim undecided (ruling 31). (ii) Pass if abs(F(r)) ≤ passTol(r) (finite), the point enclosure of F at r is finite and within ±(passTol(r) + 2^−1022) (controller rulings 35 and 38), and `!underflowsAnywhere(ctx.F, { vars: { [ctx.variable]: r }, angleUnit: ctx.angleUnit })` (ruling 30: no floor, and no underflow anywhere in F's evaluation at r), and (revision ruling 36, Step C amendment of Task 10) (a) the point enclosure holds 0 and (b) unless it lies within ±2^−1022 (`withinSlack`), `localized(ctx, r)` (controller ruling 76, refining revision ruling 36 (b)): with d = `hOf(r)` = 1e-9·max(1, abs(r)) (controller ruling 80) and r ± d finite floats, `evalInterval` of F at r − d and r + d is finite and excludes 0 with opposite signs, and `continuousOver(ctx, r − d, r + d)` (`tanh(x) = 1` at solve's 25.8 to 2.4e8 rounds F to 0 everywhere near, and fails (b)). A claim that fails (ii) can still pass by (iii). "(iii) Pass if F(r − h) and F(r + h) are finite with opposite signs and abs(F) grows away from r: max(abs F(r − h), abs F(r + h)) ≤ min(abs F(r − 4h), abs F(r + 4h))", the signs certified by the point enclosures (`eb = evalInterval(F)` at r − h and `ea` at r + h, pass only when `(eb.hi < 0 && ea.lo > 0) || (eb.lo > 0 && ea.hi < 0)`; controller ruling 58: `(1 - cos(x))/x^2 = 0.50001` at 0.000001007437 changes sign in floats only), and F is certified continuous on the cell X = [r − 4h, r + 4h] (controller ruling 34): F calls none of `floor`, `ceil`, `round`, `factorial`, `nCr`, `nPr` (the discontinuous members of the `MathFunction` union, `parser/ast.ts`; module constant `DISCONTINUOUS_FUNCTIONS`) and has no `%` operator, and `evalInterval` with the variable bound to X is finite (not NaN) at every node of F, and no `^` node has base and exponent enclosures that both hold 0 unless the exponent's is a single point (`lo === hi`; controller ruling 57: powI's finite corner hull hides the jump of u^v at 0^0, so `x + 0^abs(x) = 0` claimed {0} read checked and `0^x = 0.5` claimed `none` refuted; x^2 and x^0 stay certified), read from one post-order pass per cell (`evalIntervalNodes`, controller ruling 40: O(n) interval operations, so 40 claims on a 1003-node F stay bounded; a per-node `evalInterval` walk is O(n²) and took 20 s there) (an argument enclosure partly outside a domain, a divisor meeting 0 and a tangent argument meeting a pole all give an infinite enclosure). A whole-F enclosure is not enough: `floor(x) - 0.5` over a cell around 1 is [−0.5, 0.5] and `atan(1/(x-1)) + 2*(x-1)` is bounded around 1, yet both jump there and have no root. "(iv) Fail if abs(F(r)) > 1e3·tol(r) and the `evalInterval` enclosure of F at r excludes 0", and the enclosure of F with the variable bound to [r − h, r + h] excludes 0, or is unbounded while F(r − h) and F(r + h) are both finite and abs(F(r)) > max(abs(F(r − h)), abs(F(r + h))) (controller rulings 39 and 41; this is a refutation condition, not a proof of a pole: interval dependency also makes a cell enclosure unbounded, and `(x - 10000.000001)/(x^2 - 20000*x + 100000000.001) = 0` at 10000, 1e-6 from its root with a denominator that never vanishes, is undecided because F is not largest at the claim (dependency with F peaking at the claim can still refute: 2.1 accepted limitations), while the float nearest π/2 for tan has abs(F) = 1.6e16 against about 6.4e8 at both ends and is refuted; a domain edge inside the cell leaves one end undefined, and the claim is undecided, as for `sqrt(x - 1) = 0` at 1 + 1e-11, `sqrt(2 - x) = 0` at 2 − 1e-11, `sqrt(x^2 - 2) = 0` at √2 + 1e-12, `sqrt(x)*1e6 = 0` at 1e-20 and `x^(1/4) = 0` at 1e-16, each within 1e-11 of a root) (controller ruling 36: with a root within h, as the solver's −9.499999999227446 for `sin(10^10*x) = 0` 3.1e-13 from one, the claim is undecided; the non-finite branch keeps 2.1 row 4, whose cell holds tan's pole). "(v) Otherwise the claim is undecided", where tol(r) of (iv) is resScale(r), the residual scale with its floor of 1 (controller ruling 21) (the point enclosure in (i), (ii) and (iv) is `evalInterval(ctx.F, { vars: { [ctx.variable]: r }, angleUnit: ctx.angleUnit })`). A simple root at an inexact float passes by (iii) (`sin(x) = 0` at `Math.PI`: abs(F) = T = 1.2e-16 misses (ii), the certified sign change passes; `sin(x) = 0` at 0 has F = T = 0 but the point enclosure ±1e-323, wider than passTol = 0, so it too passes by (iii); `ln(1 + x) = 0` at 1e-17 likewise passes by (iii), its true root 0 lying within h); an even-multiplicity root at an inexact float that neither rule reaches is undecided, which C1 allows;
   - complex z = (re, im) with polynomial F, since revision ruling 38 (Step C amendment of Task 10; the rest of this bullet is the superseded Task 9 rule, kept as history): `decideComplex(ctx.squareFree(), re, im, tol)` passes iff `rootDisk` gives a radius with `diskWithin(z, disk, tol², STURM_MAX_BITS)` true; `zero-derivative`, a wider disk or a null square-free part is undecided; a cap hit is undecided `too-large`. Superseded: w = `complexHorner(dense, z)`; pass if `Math.hypot(w.re, w.im)` ≤ `(options.tolerance ?? 1e-9)`·Σ abs(aᵢ)·abs(z)ⁱ (controller ruling 37), with no floor (ruling 30), and every term abs(aᵢ)·abs(z)ⁱ with aᵢ ≠ 0 and i ≥ 1 is exactly 0 only when z = 0 and otherwise at least 2^−1022 (controller ruling 22: for `x^2 = 0` claimed 1e-200·i both sides underflow to 0, and 0 ≤ 0 would pass) (with `abs(z) = Math.hypot(re, im)` and abs(aᵢ) from `toNumber`), and `Number.isFinite(Math.hypot(w.re, w.im))` and the term sum Σ abs(aᵢ)·abs(z)ⁱ is finite (ruling 32: `complexHorner` returns NaN components when a coefficient or an intermediate of its float evaluation is not finite, and Infinity ≤ Infinity must never pass), and (controller ruling 62) `rootDisk(G, z, STURM_MAX_BITS)` about the square-free part G = F / gcd(F, F′) (`ctx.squareFree()`, computed once per call and shared with step 6; null for the zero polynomial or a gcd over the cap) gives r² ≤ 1e-8·max(1, abs(z)²) with abs(z)² exact from the `exactRational` parts (the step-5 ladder's top relative width applied to a non-real claim: `((x-3)^2+1)^6 = 0` claimed 3.5 + i passed the term-sum tolerance with r² = 0.85); otherwise undecided, never a fail.
   The first failing claim makes the check fail with its witness (rule 3 of 3.5); otherwise any undecided claim makes it skipped `inconclusive` (since the Step C amendment, `too-large` when every claim is non-real and every undecided one hit the bit cap); otherwise pass.

- [ ] **Step 1: Failing tests.** Create `packages/math-engine/src/verify/roots.test.ts`. Every call passes `now: () => 0` (P6).

```ts
import { describe, expect, it } from 'vitest';
import { solve } from '../solver/solve';
import { claimKindLabel, type RootsClaim, rootsClaimFromSolveResult, verifyRoots } from './roots';
import type { CheckId, CheckOutcome, Receipt } from './types';

const OPTS = { now: () => 0 } as const;
const set = (
  values: ReadonlyArray<number | { real: number; imag: number }>,
  complete: boolean,
): RootsClaim => ({
  kind: 'set',
  roots: values.map((value) => ({ value })),
  complete,
});
const check = (r: Receipt, id: CheckId): CheckOutcome | undefined =>
  r.checks.find((c) => c.checkId === id);
const status = (r: Receipt, id: CheckId) => check(r, id)?.status;
const reason = (r: Receipt, id: CheckId) => {
  const c = check(r, id);
  return c?.status === 'skipped' ? c.reason : undefined;
};
const witness = (r: Receipt, id: CheckId) => {
  const c = check(r, id);
  return c?.status === 'fail' ? c.witness : undefined;
};

describe('rootsClaimFromSolveResult (the claim is what solve() states)', () => {
  it('copies the live solve() result kind, roots and complete flag as plain data', () => {
    // A test file may import the solver (the import fence of Task 12 scans non-test files only).
    expect(rootsClaimFromSolveResult(solve('x - x', 'x'))).toStrictEqual({ kind: 'allReals' });
    expect(rootsClaimFromSolveResult(solve('x - x + 3', 'x'))).toStrictEqual({ kind: 'none' });
    expect(rootsClaimFromSolveResult(solve('e^x = -1', 'x'))).toStrictEqual({
      kind: 'set',
      roots: [],
      complete: false,
    });
    expect(rootsClaimFromSolveResult(solve('x^2 + 1 = 0', 'x'))).toStrictEqual({
      kind: 'set',
      roots: [
        { value: { real: 0, imag: 1 }, multiplicity: 1 },
        { value: { real: 0, imag: -1 }, multiplicity: 1 },
      ],
      complete: true,
    });
    expect(
      rootsClaimFromSolveResult({ kind: 'set', roots: [{ value: 2 }], complete: false }),
    ).toStrictEqual({
      kind: 'set',
      roots: [{ value: 2 }],
      complete: false,
    });
  });

  it('labels each claim kind (P15)', () => {
    expect(claimKindLabel(set([0, 1], true))).toBe('complete');
    expect(claimKindLabel(set([{ real: 0, imag: 1 }], true))).toBe('completeComplex');
    expect(claimKindLabel(set([{ real: 2, imag: 0 }], true))).toBe('complete');
    expect(claimKindLabel(set([0], false))).toBe('some');
    expect(claimKindLabel({ kind: 'allReals' })).toBe('allReals');
    expect(claimKindLabel({ kind: 'none' })).toBe('none');
  });
});

describe('verifyRoots: the receipt envelope', () => {
  it('reads the input back, states the claim and seeds from it', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(r.v).toBe(1);
    expect(r.operation).toBe('solve');
    expect(r.input).toEqual({ equation: 'x^3 - 3x^2 + 2x = 0', variable: 'x' });
    expect(r.readAs).toBe('x^3 - 3*x^2 + 2*x = 0');
    expect(r.claim).toBe('every real x');
    expect(r.seed).toBe('solve|x^3 - 3*x^2 + 2*x - 0|every real x');
    expect(r.elapsedMs).toBe(0);
  });

  it('writes the claim text per kind', () => {
    expect(verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', set([0, 1, 2], true), OPTS).claim).toBe(
      'x = 0, 1, 2 (all real solutions)',
    );
    expect(
      verifyRoots(
        'x^2 + 1 = 0',
        'x',
        set(
          [
            { real: 0, imag: 1 },
            { real: 0, imag: -1 },
          ],
          true,
        ),
        OPTS,
      ).claim,
    ).toBe('x = 1i, -1i (all solutions, complex included)');
    expect(verifyRoots('sin(x) = 0', 'x', set([0], false), OPTS).claim).toBe(
      'x = 0 (solutions found)',
    );
    expect(verifyRoots('e^x = -1', 'x', set([], false), OPTS).claim).toBe(
      'x: none found (solutions found)',
    );
    expect(verifyRoots('x^2 + 1 = 0', 'x', { kind: 'none' }, OPTS).claim).toBe('no real solution');
  });

  it('records the assumptions in ASSUMPTION_IDS order', () => {
    const tan = verifyRoots('tan(x) = 0', 'x', set([-Math.PI / 2, Math.PI / 2], false), OPTS);
    expect(tan.assumptions.map((a) => a.id)).toEqual([
      'angle.radians',
      'domain.real',
      'precision.float64',
      'claim.some',
    ]);
    const cubic = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(cubic.assumptions.map((a) => a.id)).toEqual(['domain.real', 'precision.float64']);
    const log = verifyRoots('log(x) = 0', 'x', set([1], false), OPTS);
    expect(log.assumptions.map((a) => a.id)).toContain('log.natural');
  });
});

describe('verifyRoots: the 3.6.1 rows decided by steps 1 to 4', () => {
  it('refutes the pre-fix cubic allReals output by identicallyZero at x = -1 (me-core-01)', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.identicallyZero')).toEqual({
      kind: 'point',
      at: { x: -1 },
      expected: '0',
      actual: '-6',
    });
    expect(check(r, 'roots.identicallyZero')?.params).toEqual({ x: '-1', actual: '-6' });
    expect(status(r, 'roots.allRealsProbe')).toBe('fail');
    expect(r.obligations).toEqual([
      { id: 'roots.wellFormed', verdict: 'proved' },
      { id: 'roots.identity', verdict: 'refuted' },
    ]);
  });

  it('refutes ln(x) = 0 claimed [NaN] by roots.finite (me-core-02)', () => {
    const r = verifyRoots('ln(x) = 0', 'x', set([Number.NaN], false), OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.finite')).toEqual({
      kind: 'value',
      expected: 'a finite number',
      actual: 'NaN',
    });
    expect(check(r, 'roots.finite')?.params).toEqual({ count: 1, value: 'NaN' });
    expect(reason(r, 'roots.substitute')).toBe('inconclusive');
  });

  it('refutes tan(x) = 0 claimed +-pi/2 by substitute step (iv) (workers-08, 2.1 row 4)', () => {
    const r = verifyRoots('tan(x) = 0', 'x', set([-Math.PI / 2, Math.PI / 2], false), OPTS);
    expect(r.verdict).toBe('refuted');
    const w = witness(r, 'roots.substitute');
    expect(w?.kind).toBe('point');
    if (w?.kind === 'point') {
      expect(w.at).toEqual({ x: -Math.PI / 2 });
      expect(w.expected).toBe('0');
      expect(Math.abs(Number(w.actual))).toBeGreaterThan(1e16);
    }
    expect(check(r, 'roots.substitute')?.params['x']).toBe(String(-Math.PI / 2));
  });

  it('proves 2x - 2x = 0 claimed allReals by identicallyZero', () => {
    const r = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('proved');
    expect(status(r, 'roots.identicallyZero')).toBe('pass');
    // Controller ruling 81: at 10^15 the enclosure of 2x - 2x is about ±0.5, beyond the absolute
    // tolerance 1e-9, so the probe is no evidence; the exact step proves the claim.
    expect(reason(r, 'roots.allRealsProbe')).toBe('inconclusive');
    // Revision ruling 37: the range line also names the far abscissae.
    expect(check(r, 'roots.allRealsProbe')?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: '±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15',
    });
  });

  it('refutes sqrt(x)^2 = x claimed allReals by the structural probe route (2.1 row 7)', () => {
    const r = verifyRoots('sqrt(x)^2 = x', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('refuted');
    expect(reason(r, 'roots.identicallyZero')).toBe('unsupported');
    const w = witness(r, 'roots.allRealsProbe');
    expect(w?.kind).toBe('point');
    if (w?.kind === 'point') {
      expect(w.actual).toBe('undefined');
      expect(w.at['x']).toBeLessThan(0);
    }
  });

  it('never refutes sin((x + 10^11) - 10^11) = sin(x) claimed allReals (2.1 row 40)', () => {
    const r = verifyRoots('sin((x + 10^11) - 10^11) = sin(x)', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.identicallyZero')).toBe('unsupported');
    expect(reason(r, 'roots.allRealsProbe')).toBe('inconclusive');
  });

  it('checks sin(x) = 0 claimed {0} as some', () => {
    const r = verifyRoots('sin(x) = 0', 'x', set([0], false), OPTS);
    expect(r.verdict).toBe('checked');
    expect(status(r, 'roots.substitute')).toBe('pass');
    expect(r.obligations.map((o) => o.id)).toEqual(['roots.wellFormed', 'roots.members']);
  });

  it('leaves e^x = -1 with an empty some set unverified', () => {
    const r = verifyRoots('e^x = -1', 'x', set([], false), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.substitute')).toBe('unsupported');
  });
});

describe('verifyRoots: Review Focus inputs', () => {
  it('a parse error returns one skipped check and never throws (Review Focus 3)', () => {
    const r = verifyRoots('x^^2 = 1', 'x', set([1, -1], true), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(r.readAs).toBe('x^^2 = 1');
    expect(r.checks).toEqual([
      {
        checkId: 'roots.finite',
        obligations: ['roots.wellFormed'],
        strength: 'exact',
        params: { count: 2 },
        status: 'skipped',
        reason: 'unsupported',
      },
    ]);
    expect(r.assumptions.map((a) => a.id)).toEqual(['domain.real']);
    // Ruling 37 (M7, M9): a variable that is not a plain symbol, and empty input, read as a parse error.
    for (const [equation, variable] of [
      ['x^2 = 1', '\\theta'],
      ['x^2 = 1', '{x}'],
      ['', 'x'],
      ['   ', 'x'],
    ] as const) {
      const bad = verifyRoots(equation, variable, set([1, -1], true), OPTS);
      expect([equation, variable, bad.verdict, bad.readAs]).toEqual([
        equation,
        variable,
        'unverified',
        equation,
      ]);
      expect(bad.checks.map((c) => [c.checkId, c.status === 'skipped' && c.reason])).toEqual([
        ['roots.finite', 'unsupported'],
      ]);
    }
  });

  it('a second free variable skips everything but roots.finite (Review Focus 1)', () => {
    const r = verifyRoots('x + a = 0', 'x', set([0], true), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(status(r, 'roots.finite')).toBe('pass');
    for (const c of r.checks.filter((c) => c.checkId !== 'roots.finite')) {
      expect(c.status === 'skipped' && c.reason).toBe('unsupported');
    }
  });

  it('accepts a plain expression as "= 0"', () => {
    const r = verifyRoots('x^2 - 4', 'x', set([2, -2], false), OPTS);
    expect(r.readAs).toBe('x^2 - 4 = 0');
    expect(status(r, 'roots.substitute')).toBe('pass');
    expect(r.obligations.map((o) => o.id)).toEqual(['roots.wellFormed', 'roots.members']);
  });
});

describe('verifyRoots: revision rulings 30 to 32', () => {
  it('never checks exp(-x) = 0 claimed {30, 1000}: no floor, no underflow (ruling 30, 2.1 row 42)', () => {
    // At 30, abs(F) = T = 9.4e-14 > 1e-9*T; at 1000, F = 0 only because exp(-1000) underflowed.
    const r = verifyRoots('exp(-x) = 0', 'x', set([30, 1000], false), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.substitute')).toBe('inconclusive');
  });

  it('never checks exp(-x-30) = 0 claimed allReals (ruling 30, step 3, 2.1 row 42)', () => {
    const r = verifyRoots('exp(-x-30) = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.identicallyZero')).toBe('unsupported');
    expect(reason(r, 'roots.allRealsProbe')).toBe('inconclusive');
  });

  it('passes neither rule (ii) nor complex Horner on a zero reached by underflow or a non-finite evaluation (rulings 30, 32, controller ruling 22)', () => {
    const real = verifyRoots('exp(-1000*x^2) + 1 = 1', 'x', set([1], false), OPTS); // F = 0, T = 2
    expect(real.verdict).toBe('unverified');
    expect(reason(real, 'roots.substitute')).toBe('inconclusive');
    const complex = verifyRoots('x^2 = 0', 'x', set([{ real: 0, imag: 1e-200 }], false), OPTS);
    expect(complex.verdict).toBe('unverified');
    expect(reason(complex, 'roots.substitute')).toBe('inconclusive');
    // Ruling 32: a non-finite float evaluation is never a pass. `x^2 + 1` at 1e200 + 1e200i overflows
    // inside complexHorner (NaN components); `(2^55)^20*x^2 + (2^55)^20` (2^1100) has a coefficient
    // that is no finite double.
    for (const [equation, z] of [
      ['x^2 + 1 = 0', { real: 1e200, imag: 1e200 }],
      ['(2^55)^20*x^2 + (2^55)^20 = 0', { real: 1, imag: 1 }],
    ] as const) {
      const overflow = verifyRoots(equation, 'x', set([z], false), OPTS);
      expect([equation, overflow.verdict]).toEqual([equation, 'unverified']);
      expect(reason(overflow, 'roots.substitute')).toBe('inconclusive');
    }
    // Ruling 37 (M4): a term sum that overflows to Infinity is no pass tolerance (F = 5 at 1). F is
    // exactly the constant 5, so Task 10's exact isolation finds no root near 1 and refutes.
    const sumOverflow = verifyRoots('1.7e308*x - 1.7e308*x + 5 = 0', 'x', set([1], false), OPTS);
    expect(reason(sumOverflow, 'roots.substitute')).toBe('inconclusive');
    expect(sumOverflow.verdict).toBe('refuted');
    expect(status(sumOverflow, 'roots.exactIsolation')).toBe('fail');
  });

  it('never refutes where only the float divisor is 0, and still refutes a proved pole (ruling 31, 2.1 row 43)', () => {
    for (const [equation, at] of [
      ['1/((x + 10^-17) - x) = 0', 1],
      ['1/(sqrt(x^2+1) - 1) = 0', 1e-9],
      ['1/ln(1 + exp(-1/x^2)) = 0', 0.1],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, r.verdict, reason(r, 'roots.substitute')]).toEqual([
        equation,
        'unverified',
        'inconclusive',
      ]);
    }
    const pole = verifyRoots('1/(x-1) = 0', 'x', set([1], false), OPTS);
    expect(pole.verdict).toBe('refuted');
    expect(witness(pole, 'roots.substitute')).toEqual({
      kind: 'point',
      at: { x: 1 },
      expected: '0',
      actual: 'undefined',
    });
  });

  it('skips an F over 1024 nodes as too-large at entry and reads a polynomial size cap as too-large (ruling 32)', () => {
    const sum = (n: number): string => Array.from({ length: n }, () => 'x').join(' + ');
    const big = verifyRoots(`${sum(512)} = 0`, 'x', set([0], false), OPTS); // F has 1025 nodes
    expect(big.verdict).toBe('unverified');
    expect(big.readAs).toBe(`${sum(512)} = 0`);
    expect(big.checks.length).toBeGreaterThan(0);
    expect(big.checks.every((c) => c.status === 'skipped' && c.reason === 'too-large')).toBe(true);
    expect(check(big, 'roots.finite')?.params).toEqual({ count: 1 });
    expect(status(verifyRoots(`${sum(511)} = 0`, 'x', set([0], false), OPTS), 'roots.finite')).toBe(
      'pass',
    ); // 1023 nodes
    const capped = verifyRoots('10^-22*x - 10^-22*x = 0', 'x', { kind: 'allReals' }, OPTS); // a 74-bit denominator
    expect(reason(capped, 'roots.identicallyZero')).toBe('too-large');
  });

  it('skips every check as unsupported when the tolerance is not a finite positive number at most 1e-6, or the domain is not a finite window (rulings 32, 37)', () => {
    for (const tolerance of [Number.NaN, 0, -1e-9, Number.POSITIVE_INFINITY, 1e-5]) {
      const r = verifyRoots('x^2 = 1', 'x', set([1, -1], true), { ...OPTS, tolerance });
      expect(r.verdict).toBe('unverified');
      expect(r.checks.every((c) => c.status === 'skipped' && c.reason === 'unsupported')).toBe(
        true,
      );
      expect(check(r, 'roots.finite')?.params).toEqual({ count: 2 });
    }
    const loose = verifyRoots('x^2 = 1', 'x', set([1, -1], true), { ...OPTS, tolerance: 1e-6 });
    expect(status(loose, 'roots.substitute')).toBe('pass');
    // Ruling 37 (M5): a given tolerance is shown on the checks it governs.
    expect(check(loose, 'roots.substitute')?.params).toEqual({ count: 2, tolerance: '0.000001' });
    const probe = verifyRoots(
      '2x - 2x = 0',
      'x',
      { kind: 'allReals' },
      { ...OPTS, tolerance: 1e-6 },
    );
    expect(check(probe, 'roots.allRealsProbe')?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: '±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15',
      tolerance: '0.000001',
    });
    // Ruling 37 (M6): the complex pass uses the given tolerance (residual about 2e-7, term sum 2).
    const near = set([{ real: 1e-7, imag: 1 }], false);
    expect(reason(verifyRoots('x^2 + 1 = 0', 'x', near, OPTS), 'roots.substitute')).toBe(
      'inconclusive',
    );
    expect(
      status(
        verifyRoots('x^2 + 1 = 0', 'x', near, { ...OPTS, tolerance: 1e-6 }),
        'roots.substitute',
      ),
    ).toBe('pass');
    // Ruling 37 (M8): the probe window must be finite with lo < hi and a finite width.
    for (const domain of [
      [-1.7e308, 1.7e308],
      [1, 0],
      [Number.NaN, 1],
      [0, Number.POSITIVE_INFINITY],
    ] as const) {
      const r = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, { ...OPTS, domain });
      expect([domain, r.verdict]).toEqual([domain, 'unverified']);
      expect(r.checks.every((c) => c.status === 'skipped' && c.reason === 'unsupported')).toBe(
        true,
      );
    }
  });
});

describe('verifyRoots: rulings 34 to 36', () => {
  it('never checks a sign change across a jump or a pole: rule (iii) needs a continuity certificate (ruling 34)', () => {
    const justAbove1 = 1.0000000000000002;
    for (const [equation, at] of [
      ['floor(x) - 0.5 = 0', 1],
      ['round(x) - 0.5 = 0', 0.5],
      ['ceil(x) - 0.5 = 0', 0],
      ['abs(x-1)/(x-1) = 0', justAbove1],
      ['(x-1)/abs(x-1) = 0', justAbove1],
      ['sqrt((x-1)^2)/(x-1) + (x-1) = 0', justAbove1],
      ['atan(1/(x-1)) + 2*(x-1) = 0', justAbove1],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
    }
    // The quotients by x - 1 are about +-1 at 1 + 2^-52 and at r + h alike, so abs(F(r)) is not the
    // peak of the cell and rule (iv) leaves them undecided: never checked (controller ruling 41).
    for (const equation of [
      'abs(x-1)/(x-1) = 0',
      '(x-1)/abs(x-1) = 0',
      'sqrt((x-1)^2)/(x-1) + (x-1) = 0',
    ]) {
      const r = verifyRoots(equation, 'x', set([justAbove1], false), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
    }
    // A simple root of a continuous F still passes by (iii): F = T = 1.2e-16 at the float pi.
    expect(
      status(verifyRoots('sin(x) = 0', 'x', set([Math.PI], false), OPTS), 'roots.substitute'),
    ).toBe('pass');
  });

  it('never checks a residual whose point enclosure exceeds the pass tolerance (ruling 35)', () => {
    for (const [equation, claim] of [
      ['2*(x + 10^20 - 10^20) = 0', set([5000], false)],
      ['sin(x + 10^20 - 10^20) = 0', set([3], false)],
      ['sin(x + 10^20 - 10^20) = 0', { kind: 'allReals' }],
      ['exp(x + 10^20 - 10^20) = 1', { kind: 'allReals' }],
    ] as const) {
      const r = verifyRoots(equation, 'x', claim, OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
      expect([equation, r.verdict]).not.toEqual([equation, 'proved']);
    }
    // Ruling 29 revised: F = T = 0 in float at 1e-17 but the enclosure is wider, so (ii) no longer
    // passes; the true root 0 lies within h and F is continuous there, so (iii) passes instead.
    expect(
      status(verifyRoots('ln(1 + x) = 0', 'x', set([1e-17], false), OPTS), 'roots.substitute'),
    ).toBe('pass');
    // Controller ruling 38: an exact zero keeps its pass (the enclosure gets a 2^-1022 slack); an
    // approximate double root at a float near a non-dyadic root stays undecided by substitution.
    // Task 10: a polynomial claim is also isolated exactly, so the polynomial rows are proved.
    for (const [equation, at, verdict] of [
      ['x^2 = 0', 0, 'proved'],
      ['(x-1)^2 = 0', 1, 'proved'],
      ['abs(x-1) = 0', 1, 'checked'],
      ['acos(x) = 0', 1, 'checked'],
      ['x - sin(x) = 0', 0, 'checked'],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, status(r, 'roots.substitute'), r.verdict]).toEqual([
        equation,
        'pass',
        verdict,
      ]);
    }
    const nearDouble = verifyRoots('(x-0.1)^2 = 0', 'x', set([0.1], false), OPTS);
    expect(reason(nearDouble, 'roots.substitute')).toBe('inconclusive');
    // The bracket (0.1 - 1e-9, 0.1 + 1e-9] holds exactly one root, 1/10: exact isolation proves it.
    expect(nearDouble.verdict).toBe('proved');
  });

  it('refutes by rule (iv) only when no root is within h, or the cell is unbounded with F finite at both ends and peaking at the claim (rulings 36, 39, 41)', () => {
    // Controller ruling 39: a claim within h of a root at a domain edge is never refuted (the cell's
    // enclosure is unbounded, but F is undefined at one end).
    for (const [equation, at] of [
      ['sqrt(x - 1) = 0', 1 + 1e-11],
      ['sqrt(2 - x) = 0', 2 - 1e-11],
      ['sqrt(x^2 - 2) = 0', Math.SQRT2 + 1e-12],
      ['sqrt(x)*1e6 = 0', 1e-20],
      ['x^(1/4) = 0', 1e-16],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'refuted']);
    }
    // Controller ruling 41: interval dependency alone makes these cells unbounded (the denominator
    // (x - c)^2 + eps never vanishes) and a root lies 1e-6 or 1e-5 away; F does not peak at the
    // claim, so (iv) does not refute. The float nearest pi/2 (2.1 row 4) peaks and stays refuted.
    for (const [equation, at] of [
      ['(x - 10000.000001)/(x^2 - 20000*x + 100000000.001) = 0', 10000],
      ['(x - 100000.00001)/(x^2 - 200000*x + 10000000000.01) = 0', 100000],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([at], false), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'refuted']);
    }
    expect(verifyRoots('tan(x) = 0', 'x', set([Math.PI / 2], false), OPTS).verdict).toBe('refuted');
    // The solver's root of sin(10^10*x) = 0, 3.1e-13 from a true root: never refuted.
    const near = verifyRoots('sin(10^10*x) = 0', 'x', set([-9.499999999227446], false), OPTS);
    expect(near.verdict).not.toBe('refuted');
    expect(reason(near, 'roots.substitute')).toBe('inconclusive');
    // 1.41422 is 6e-6 from sqrt(2), far beyond h: rule (iv) still fails it. Task 10's exact isolation
    // passes it at j = 4 on the same obligation, so combineVerdict rule 1a re-emits that numeric fail
    // as skipped `unstable` and the receipt is unverified (plan contract 9, the P6 example).
    const far = verifyRoots('x^2 = 2', 'x', set([1.41422], false), OPTS);
    expect(reason(far, 'roots.substitute')).toBe('unstable');
    expect(status(far, 'roots.exactIsolation')).toBe('pass');
    expect(far.verdict).toBe('unverified');
  });

  it('certifies continuity in one pass per cell: 40 claims on a 1003-node F stay bounded (ruling 40)', () => {
    // A bounded-computation test of our own pure call (the ruling-16 pattern), not a time budget:
    // 334 sin(x) terms give F 1003 nodes; each claim k*pi passes by rule (iii), which certifies the
    // cell. The O(n^2) per-node walk took seconds here.
    const equation = `${Array.from({ length: 334 }, () => 'sin(x)').join(' + ')} = 0`;
    const claims = set(
      Array.from({ length: 40 }, (_, k) => (k + 1) * Math.PI),
      false,
    );
    const start = performance.now();
    const r = verifyRoots(equation, 'x', claims, OPTS); // now() is 0: the budget never cuts the check
    const elapsed = performance.now() - start;
    expect(status(r, 'roots.substitute')).toBe('pass');
    expect(elapsed).toBeLessThan(1000);
  });
});
```

Every expectation of this block was derived on 2026-11-17 by a scratch model of steps 3 and 4 over the landed kernels (`C:/Users/alber/.claude-tmp/s1/c2/a1/rederive-output.txt` and `extra-output.txt`): `exp(-x)` at 30 F = T = 9.36e-14, at 1000 F = 0 with an underflowed `exp`; `exp(-1000*x^2) + 1 = 1` at 1 F = 0, T = 2, underflowed; `exp(-x-30) = 0` misses the pass tolerance at all 24 clean probes and never reaches the 1e3 bar; `x^2 = 0` at 1e-200·i has a zero term sum; Task 6's `nonFiniteCause` gives 'pole' for the three divisors that Step A2 turns into 'unresolved'; `10^-22*x - 10^-22*x` has no polynomial (74-bit denominator) and its probe passes, so its verdict is `checked` (not asserted here). The block is the committed file after fix round 1 (controller rulings 34 to 37, 2026-11-17; Biome-formatted), whose new rows were re-derived through the real code: the seven ruling-34 repros (`floor(x) - 0.5 = 0` {1}, `round(x) - 0.5 = 0` {0.5}, `ceil(x) - 0.5 = 0` {0}, and `abs(x-1)/(x-1)`, `(x-1)/abs(x-1)`, `sqrt((x-1)^2)/(x-1) + (x-1)`, `atan(1/(x-1)) + 2*(x-1)`, each `= 0` at 1.0000000000000002) were checked by the sign rule and are now unverified, except the three whose cell around 1 is not finite and whose point enclosure excludes 0 (`abs(x-1)/(x-1)`, `(x-1)/abs(x-1)`, `sqrt((x-1)^2)/(x-1) + (x-1)`: F is about ±1 there), which rule (iv) now refutes, correctly; the four ruling-35 repros were checked and are now unverified (`2*(x + 10^20 - 10^20)` at 5000 has F = 0 but the enclosure ±163840; `sin(x + 10^20 - 10^20)` at 3 has the enclosure [−1, 1]); `sin(10^10*x) = 0` at −9.499999999227446 was refuted and is now unverified (ruling 36); `ln(1 + x) = 0` at 1e-17 stays checked, now by the certified sign change (iii) instead of (ii). No row of the 3.6.1 "Expected results" table changes its deciding outcome for `roots.substitute` or `roots.allRealsProbe`. Fix round 2 (controller rulings 38 to 40) changes none of those rows either, nor any finding repro of round 1 (re-run through the real code): it restores the pass of the five exact roots of ruling 38 (Checked again), spares the five domain-edge claims of ruling 39 (no longer refuted), and keeps 40 claims on a 1003-node F at about 140 ms where the per-node walk took 20 s. Fix round 3 (controller ruling 41) changes four repro outcomes and no 3.6.1 or 2.1 row: the three quotients by x − 1 at 1 + 2^−52 move from refuted to unverified (F is about ±1 at the claim and at r + h, so it does not peak at the claim), and `tan(x) = 10^15` at 1.5707963267948957 (the accepted-limitation example of ruling 36) moves from refuted to unverified; the two dependency repros of ruling 41 are no longer refuted, and 2.1 row 4 and `x^2 = 2` at 1.41422 stay refuted.

- [ ] **Step 2: Run, expect RED.** From the repository root (Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`):
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/roots.test.ts`
  Expected: FAIL (exit 1). The file errors before any test runs: `Error: Cannot find module './roots' imported from <repo>/packages/math-engine/src/verify/roots.test.ts`, and the summary reads `Tests  no tests` (Vitest 5.1.0 on the Vite 8 module runner; there is no "Failed to resolve import" message).

- [ ] **Step 3: Implement** `roots.ts` by the contracts and algorithm above. Literal code for the parts later tasks parse:

```ts
/** The only function that knows solve()'s output encoding (solver/solve.ts:64-82). */
export function rootsClaimFromSolveResult(result: RootsClaim): RootsClaim {
  if (result.kind !== 'set') return { kind: result.kind };
  return {
    kind: 'set',
    roots: result.roots.map(({ value, multiplicity }) => ({
      value: typeof value === 'number' ? value : { real: value.real, imag: value.imag },
      ...(multiplicity === undefined ? {} : { multiplicity }),
    })),
    complete: result.complete,
  };
}

/** A value object with imag === 0 is the real claim `real`. */
function asParts(v: RootClaim['value']): { readonly re: number; readonly im: number } {
  return typeof v === 'number' ? { re: v, im: 0 } : { re: v.real, im: v.imag };
}

function formatClaimValue(v: RootClaim['value']): string {
  const { re, im } = asParts(v);
  if (im === 0) return formatNumber(re);
  const imag = `${formatNumber(Math.abs(im))}i`;
  if (re === 0) return im < 0 ? `-${imag}` : imag;
  return `${formatNumber(re)} ${im < 0 ? '-' : '+'} ${imag}`;
}
```

Keep the module's public surface to the Produces block; `RootsContext`, `PipelineState`, `RootsStep` and `ROOT_STEPS` stay internal (Task 10 edits this same file).

- [ ] **Step 4: Barrel.** In `packages/math-engine/src/verify/index.ts` insert the two lines directly after `export { formatAst } from './format';` and before `export type { ... } from './types';`, type line first (Biome `assist/source/organizeImports` orders re-exports by source, `./format` < `./roots` < `./types` < `./verdict`; appended at the end, `biome ci` reports "Sort these exports", which `biome format --write` does not fix):

```ts
export type { RootClaim, RootsClaim } from './roots';
export { claimKindLabel, rootsClaimFromSolveResult, verifyRoots } from './roots';
```

- [ ] **Step 5: Verify and commit.** From the repository root:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/roots.test.ts`
  Expected: PASS (exit 0), `Tests  26 passed (26)` (16 for steps 1 to 4 and the Review Focus inputs, 6 for revision rulings 30 to 32, 4 for controller rulings 34 to 36 and 40; the ruling-37, 38 and 39 rows sit inside existing tests). The whole `verify/` directory (`src/verify`) shows 8 files and 196 tests at this step; run it too: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify` (`interp.test.ts` gains the `evalIntervalNodes` property test of controller ruling 40).
  Run: `pnpm.exe --filter @nextcalc/math-engine exec tsc -b` (the package's `typecheck` script: the solution `tsconfig.json` builds `tsconfig.src.json` and `tsconfig.test.json`)
  Expected: exit 0, no output (TypeScript 7.1 exits 2 on a type error).
  Run: `pnpm.exe exec biome check --write packages/math-engine/src/verify/roots.ts packages/math-engine/src/verify/roots.test.ts packages/math-engine/src/verify/index.ts packages/math-engine/src/verify/interp.ts packages/math-engine/src/verify/interp.test.ts` (`check`, not `format`: the formatter alone does not apply `assist/source/organizeImports` to the named imports of the new file, and `biome ci` then reports "Sort the imported names"), then `pnpm.exe exec biome ci --error-on-warnings packages/math-engine/src/verify`
  Expected: exit 0, `Checked <n> files in <t>ms. No fixes applied.`

```bash
git add packages/math-engine/src/verify/roots.ts packages/math-engine/src/verify/roots.test.ts packages/math-engine/src/verify/index.ts packages/math-engine/src/verify/interp.ts packages/math-engine/src/verify/interp.test.ts
git commit -F - <<'MSG'
feat(math-engine): add verifyRoots with the finite, identity, probe and substitution checks

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 10: `verifyRoots`, part 2: exact isolation, Sturm count, sign scan, multiplicity and displayed digits

**Files:**
- Modify: `packages/math-engine/src/verify/roots.ts`, `packages/math-engine/src/verify/roots.test.ts` (append)
- Modify (fix round 3, revision ruling 33): `packages/math-engine/src/verify/poly.ts` (additive kernels `Gaussian`, `gaussianEval`, `rootDisk`, `diskOffAxis`, `disksDisjoint`; not in the barrel), `packages/math-engine/src/verify/poly.test.ts` (append)

**Tier:** judgment (the bisection witness, the claim merging and the digit rule decide Proved; an error here is a false Proved or a false Refuted)

**Interfaces:**
- Consumes: Task 9 (`RootsContext` with `polyReason`, `PipelineState`, `RootsStep`, `ROOT_STEPS`, h, T, `resScale` (contract 8; steps 5 to 7 never use `passTol`), the continuity certificate `continuousOver(ctx, lo, hi)` and `DISCONTINUOUS_FUNCTIONS` (step 4 (iii), controller ruling 34; internal to `roots.ts`; one `evalIntervalNodes` pass per call, controller ruling 40), the entry gates of contract 2a, the params table); Task 2 (`rationalFromNumber`, `exactRational`, `toNumber`, `cmp`, `rat`, `sub`, `add`, `mul`); Task 3 (`formatNumber`, `formatRational`); Task 5 (`containsFunction`, `compileReal`); Task 6 (`evalInterval`, `excludesZero`); Task 8 (`sturmSequence`, `countRealRoots`, `polyGcd`, `denseDivide`, `denseDerivative`, `denseDegree`, `denseEval`, `maxCoefficientBits`, `STURM_MAX_DEGREE`, `STURM_MAX_BITS`; fix round 3 adds `Gaussian`, `rootDisk`, `diskOffAxis` and `disksDisjoint` to `poly.ts`); Task 1 (`MIN_CLEAN_SAMPLES`); Task 4 (`isClean`); Task 2 also `div` (the exact Cauchy bound of step 6 rule 2 and the step-7 window).
- Produces (used by Task 11 to 13, Task 17 and Plan 3): `Receipt.certifiedRoots` filled per the rules below; additive export `certifiedDecimal(lo: Rational, hi: Rational): string` (not in the barrel).

**Shared rules for steps 5 to 7.**
- Real claims are the finite real values in claim order; a non-finite value or part is undecided in every step (D): a step that would pass is skipped `inconclusive` instead, and a step may still fail on another claim.
- Distinct real claims: walk the real claims in order; a claim within h(r) of an earlier distinct claim joins it (3.6.1 "Merge claims within h of each other"). Complex claims (im ≠ 0) are never merged by distance (revision ruling 33): only an exactly repeated (re, im) is one claim (controller ruling 52).
- The exact kernels apply when `ctx.dense !== null` and F is not the zero polynomial (D: the zero polynomial gives skipped `unsupported` in steps 5 and 6, Review Focus 5). `denseDegree(dense) > STURM_MAX_DEGREE` gives skipped `too-large`, and so does `sturmSequence(dense, STURM_MAX_BITS) === null` (controller ruling 33: the kernel stops as soon as a coefficient it builds exceeds 4096 bits, so a null is a stop and never a size measured after an unbounded build; `maxCoefficientBits` is no longer the cap test). Compute the Sturm sequence once with that call and keep it on the context; the D0 gcd of step 6 and the multiplicity chain below call `polyGcd(..., STURM_MAX_BITS)` and read a null the same way (step 6 skipped `too-large`; the chain gives `multiplicity` null). Order matters: the zero-polynomial test comes first, so `sturmSequence` is never called on F = 0 (its precondition). When `ctx.poly` is null because `ctx.polyReason === 'too-large'` (a `polyFromAstChecked` size cap), steps 5 and 6 are skipped `too-large` where they would read "F not univariate polynomial" as `unsupported` (revision ruling 32), and step 7 applies (`ctx.dense === null`), as for a degree above 24.

**Step 5, `roots.exactIsolation`** (exact, `roots.members`; `set` only). Skipped `unsupported` for an empty claim, any complex claim, F not univariate polynomial, or the zero polynomial; `too-large` as above. Otherwise:
1. For each distinct real claim r in order, for j = 0..5: hⱼ = `10 ** j * 1e-9 * Math.max(1, Math.abs(r))` (this exact float expression, which the halfWidth test reproduces); lo = `rationalFromNumber(r - hⱼ)`, hi = `rationalFromNumber(r + hⱼ)`. Choose the first j whose `countRealRoots(seq, lo, hi)` is exactly 1 and whose (lo, hi] is disjoint from every bracket already chosen (disjoint: `cmp(hi, other.lo) <= 0 || cmp(lo, other.hi) >= 0`). Record it in `state.brackets` under the claim's index.
2. If every distinct claim has a bracket and no claim is undecided: pass, params `{ count: distinctCount, halfWidth: formatNumber(max hⱼ used) }`.
3. Else, for the first claim whose j = 5 bracket counts 0: fail, witness `point` at r, expected `'0'`, actual `formatRational(denseEval(dense, rationalFromNumber(r)))` (never `'0'`: a zero at r would lie in the bracket); params add `x: formatNumber(r)`, `actual`.
4. Else skipped `inconclusive` with `halfWidth` the largest hⱼ chosen so far, or `'0'`.

**Step 6, `roots.sturmCount`** (exact, `roots.complete`; `set` with `complete: true`, or `none`). Skipped `unsupported` when F is not univariate polynomial or is the zero polynomial; `too-large` as above. Otherwise, with N = `countRealRoots(seq, null, null)` and D0 = `denseDegree(G)` with G = `ctx.squareFree()` = `denseDivide(dense, g).q` and `g = polyGcd(dense, denseDerivative(dense), STURM_MAX_BITS)` (computed once per call and shared with step 4's complex pass, controller ruling 62; a null G, the gcd over the cap, gives skipped `too-large`), R = the number of distinct real claims (0 for `none`), G = `denseDivide(dense, g).q` (the square-free part, of degree D0), U = the number of pairwise different claimed values (exact equality of (re, im); nothing is merged), and the brackets of step 5's ladder over the distinct real claims (`isolateGroups(groups, seq)`, shared with step 5, controller ruling 46; run here as well when complex claims made step 5 skip `unsupported`; when step 5 ran its ladder, its `state.brackets` is that same result and is reused):
1. If the claim contains a complex value and U < D0: fail, witness `value`, expected `String(D0)`, actual `String(U)` (3.6.1: "a root is certainly missing").
2. If R < N: search for an unclaimed root by bisection. Let k be the least integer ≥ 0 with 2^k ≥ the Cauchy bound B = 1 + max over i < n of abs(aᵢ/aₙ) (computed exactly), and start from (−2^k, 2^k], which holds every real root (all ends are dyadic). Depth-first, left half first, skipping intervals with count 0: an interval (lo, hi] with count c = 1 and hi − lo ≤ 1e-6 is the witness interval when no claimed position r lies in [lo − w(r), hi + w(r)], with w(r) = h(r) for every finite real claim, merged or not (controller ruling 70: a merged claim can sit up to h from its group's first claim, outside that claim's rung-0 bracket; `(x-1)*(x-1.0000000018) = 0` claimed {1, 1.0000000009} read refuted), widened to the ladder's top half-width 1e-4·max(1, abs(r)) when its group has no step-5 bracket (controller ruling 60: `(x-1)*(x-1.0000000001)*(x+5)^3*(x+5.0003) = 0` claimed {1, 1.0000000001, −4.999929508921385, −5.0003} was refuted at −5, whose claim had no bracket because 1 and 1 + 1e-10 merge and −5.0003 shares its j = 5 bracket; and controller ruling 69 keeps the width to claims without a bracket: a claim certified to isolate its own root never stands for a second root, so `(x-1)*(x-1.00005) = 0` claimed {1} and `(x-1)*(x-1.0002) = 0` claimed {1} are both refuted), the claimed positions (`ClaimedPosition` = `{ at, width }`, exported with `findUnclaimedRoot`) being every finite real claim with its width (`realGroups`' `ownerOf`, the first claim index of the group a claim joined, says whether its group has a bracket) and the real part of every finite non-real claim z with abs(Im z) ≤ h(Re z) with the ladder's top half-width, as an unbracketed claim (`claimedPositions`, controller ruling 61, this drop test only: `x^2 - 1 = 0` claimed {1 + 1e-17·i, −1} was refuted at 1), and it meets no step-5 bracket b in a part that holds a root (with lo₂ = max(lo, b.lo) and hi₂ = min(hi, b.hi): lo₂ < hi₂ and `countRealRoots(seq, lo₂, hi₂) >= 1`, controller ruling 48: that one root is b's isolated, claimed root), and is dropped when either holds (the same test applies to the centred interval below); every other interval with c ≥ 1 is split at its midpoint into (lo, mid] and (mid, hi]. (Dropping a wider c = 1 interval because a claim lies in it would lose a root beside a claim: for (x − 2)(x − 3) claimed {2}, the interval (2, 4] holds 3 and touches the claim 2.) If the exact F(hi) is 0 for the witness interval, replace it by (hi − w, hi + w] with w = hi − lo and re-check that its count is 1 and that it holds no claim. If both ends survive `exactRational(toNumber(end))` equal to the end (they are dyadic, so they do unless B exceeds about 2^33), fail with witness `bracket` `{ variable, lo: toNumber(lo), hi: toNumber(hi), fLo: formatRational(F(lo)), fHi: formatRational(F(hi)) }`. Any other outcome of the search gives skipped `inconclusive`, and so does a search that visits more than `MAX_BISECTION_INTERVALS` = 4096 intervals (3.7: every check is bounded; `findUnclaimedRoot` is exported with an optional cap for the test that pins it). The float comparison of the claim test may use rounded ends far out (about 2^33 and beyond); a fail never does, because the float-exact test gates the witness.
3. Else, if any claim is undecided: skipped `inconclusive`.
4. Else pass when R = N, every real group has its own step-5 bracket (`brackets.size === R`, controller ruling 46: two claims h apart around one root, as `x^2 - 4x + 3 = 0` claimed {1, 1.000000003}, count R = N = 2 while the root 3 is unclaimed) and, if the claim contains a complex value, the disk certificate below holds. Any other disagreement gives skipped `inconclusive` (3.6.1: "more real claims than N, which `roots.exactIsolation` judges per claim").

**The disk certificate of rule 4** (revision ruling 33, controller rulings 52 to 54; `complexCover` in `roots.ts`, the kernels in `poly.ts`). The non-real claims are the finite claims with im ≠ 0, each part read by `exactRational` (the float's exact binary value, ledger Ruling 28), an exactly repeated (re, im) kept once (controller ruling 52). Their count must equal D0 − N, checked before any disk is built; otherwise skipped `inconclusive` (a count below may hide a disk holding two roots; a count above cannot happen). Each point z gets `rootDisk(G, z, STURM_MAX_BITS)`: r² = n²·abs(G(z))² / abs(G′(z))² with n = D0, kept since the Step C amendment as the pair top = n²·abs(G(z))², bottom = abs(G′(z))² (`DiskRadius`) and compared cross-multiplied (G′/G = Σ 1/(z − ζ), so min abs(z − ζ) ≤ n·abs(G(z))/abs(G′(z)): the closed disk holds a root of G), 0 when G(z) = 0, `zero-derivative` when G′(z) = 0 at a non-root, `too-large` as soon as a built numerator or denominator exceeds 4096 bits (controller ruling 54, checked as each value is produced). Every disk must lie within the ladder width r² ≤ 1e-8·max(1, abs(z)²) (`diskWithin(z, disk, LADDER_TOP_SQUARED, …)` since the Step C amendment, `withinLadder` before; controller ruling 62; otherwise skipped `inconclusive`, `too-large` when abs(z)² passes the cap), be certified off the real axis (`diskOffAxis`: Im(z)² > r², strictly, as Im(z)²·bottom > top) and every pair certified disjoint (`disksDisjoint`: abs(z_j − z_k)² > 2·(r_j² + r_k²), strictly, as abs(z_j − z_k)²·bottom_j·bottom_k > 2·(top_j·bottom_k + top_k·bottom_j), which implies abs(z_j − z_k) > r_j + r_k). Then each disk holds its own non-real root, and the D0 − N disks cover them all: pass. A zero derivative or a failed off-axis or disjointness test gives skipped `inconclusive` (an overlap does not prove two claims are one root); a cap gives skipped `too-large`; the certificate never fails. Rule 1 (U < D0, controller ruling 53), rule 2, rule 3 and their order are unchanged. All exact, on squared magnitudes (no square root, no float); no float-distance merging of complex claims remains.
Params always `{ roots: N, claims: R }` (`{ roots: 0, claims: R }` when skipped before N is known).

**Step 7, `roots.signScan`** (numeric, `roots.complete`). Emitted only for `set` with `complete: true` or `none`, and only when the exact kernel cannot be built: step 6 skipped `unsupported` because F is not univariate polynomial, or `too-large` because of the degree or the Sturm sequence; not when step 6 is skipped `too-large` later by the gcd or a disk value (controller ruling 64: that only leaves `roots.complete` unverified). Its `applies` is decided statically, so a budget skip never changes it: the claim kind matches and (`ctx.dense === null`, or the degree exceeds `STURM_MAX_DEGREE`, or `sturmSequence(dense, STURM_MAX_BITS)` is null); when the budget runs out before step 6, step 7 is emitted as skipped `budget` exactly when it applies. Window D (3.6.1): the Cauchy bound [−B, B] for polynomial F; otherwise [−10, 10], widened to [−1.1·m, 1.1·m] when the largest claimed absolute real root m exceeds 10; `options.domain` overrides (3.7). Record the assumption `domain.window` with `{ lo: formatNumber(lo), hi: formatNumber(hi) }`. The window's m is a loop maximum (controller ruling 65: `Math.max(...spread)` over 130000 claims overflowed the stack).
0. A claim holding a non-real value: skipped `unsupported` with the skip params, before any evaluation (controller ruling 56: a real-axis scan is no evidence about non-real roots; `x^26 + 1 = 0` claimed {i, −i} complete read checked).
1. Evaluate F at the 2001 points xᵢ = lo + i·(hi − lo)/2000 with `ctx.f`. Fewer than `MIN_CLEAN_SAMPLES` clean values: skipped `insufficient-samples`.
2. For each neighbour pair (a, b) of clean values with strictly opposite signs and no real claim in [a − h(a), b + h(b)]: it is certified when abs(F(a)) > 1e3·resScale(a) and abs(F(b)) > 1e3·resScale(b) (the residual scale, never the pass tolerance: controller ruling 21), F is certified continuous on the cell [a, b] by Task 9's continuity certificate `continuousOver(ctx, a, b)`, called once per candidate cell (one post-order `evalIntervalNodes` pass, O(n) interval operations per cell, controller ruling 40: up to 2000 cells, so a per-node `evalInterval` walk would be unbounded in practice) (controller ruling 34: F calls none of `DISCONTINUOUS_FUNCTIONS` (`floor`, `ceil`, `round`, `factorial`, `nCr`, `nPr`) and has no `%`, every node's enclosure with the variable bound to [a, b] is finite and not NaN, and no `^` fails the 0^0 test of controller ruling 57; a finite whole-F cell enclosure is not enough, since `atan(1/(x-1)) + 2*(x-1)` is bounded across its jump at 1 and has no root), and the point enclosures at a and at b exclude 0 with opposite signs. The first certified pair fails with witness `bracket` `{ variable, lo: a, hi: b, fLo: formatNumber(F(a)), fHi: formatNumber(F(b)) }`, params add `a`, `b`. Neighbour pairs are adjacent clean grid points (D3). An uncertified pair marks the scan inconclusive (D2, controller ruling 49: 3.6.1's pole exemption, abs F rising toward the gap, could only change the outcome for a polynomial, the one F that can pass, and a polynomial has no pole).
Rules 2a, 3 and the pass concern polynomial F only (controller ruling 49): for F not polynomial (`ctx.poly === null`) the scan returns skipped `inconclusive` after rule 2. A polynomial also returns skipped `inconclusive` there unless every one of the 2001 values is clean (controller ruling 47: `10^12*(x-1.9)^2*(x^23 - 0.5^23) = 0` claimed {0.5} hides its double root 1.9 where abs F > 1e12, with 401 clean samples) and the window contains its Cauchy window [−B, B] (D4).
2a. A clean grid point xᵢ with abs(F(xᵢ)) ≤ resScale(xᵢ) (spec-delta 25 writes 1e-9·max(1, T(xᵢ)); they agree unless `options.tolerance` is set; an inconclusive trigger keeps the floor, controller ruling 21) and no real claim within Δ + h(xᵢ) of it (Δ = (hi − lo)/2000, the grid step) marks the scan inconclusive; it never fails. (A zero that lands exactly on a grid point gives no strictly opposite pair for rule 2 and, when F changes sign across it, no minimum without a sign change for rule 3: for `x^25 - x = 0` on [−2, 2] the point x₅₀₀ is exactly −1 with F = 0, and without this rule the scan would pass with −1 unclaimed.)
3. The candidates are `scanMinima(values, clean)`: each maximal run [from, to] of clean grid values with equal abs F whose clean neighbours x_(from−1) and x_(to+1) both have larger abs F and do not change sign (a single point is "abs F(xᵢ) ≤ both clean neighbours"; a plateau of float ties, as abs F = 1 around 0 for `x^25 - 1`, is one candidate, and a run falling on one side is none). More than `MAX_SCAN_MINIMA` = 62 candidates marks the scan inconclusive (controller ruling 49: 2001 grid values plus 32 golden-section evaluations per candidate stay within the 4001 interpreter evaluations of 3.7). Otherwise refine abs F by 30 golden-section steps on [x_(from−1), x_(to+1)]; if the minimum is ≤ 1e-9·max(1, T(x*)) (the residual scale), mark the scan inconclusive (3.6.1 (b)), whether or not a claim lies near x* (controller ruling 51). Rule 3 is a numeric search, not a certificate: one refined minimum per candidate span can miss a second dip in the same span.
4. If marked, or the cell certificate below fails: skipped `inconclusive`. **The cell certificate** (controller ruling 59; `cellsCertified` in `roots.ts`, `denseEnclosure` and `hornerEnclosure` in `poly.ts`): the grid must reach −B and B at its ends, and every cell [a, b] between neighbouring grid points must be certified with outward-rounded interval Horner on the exact coefficients of F and F′ (`denseDerivative`): (A) the enclosure of F over [a, b] excludes 0 (no root); or (B) the enclosure of F′ over [a, b] excludes 0 (F strictly monotone, at most one root), and then the point enclosures at a and b decide: certified opposite signs (exactly one root) need a real claim in [a − h(a), b + h(b)], the claim exemption of rule 2, which excuses a sign-change cell only here; certified equal signs mean no root; an end whose enclosure holds 0 needs a real claim within h of that end. Rules 2a and 3 stay as searches; the pass rests on the certificate, so a polynomial pass of step 7 is certified, not sampled evidence (it answers the question Ruling 51 left open; revision ruling 34's sampled meaning applies to non-polynomial F). It is bounded: 2000 cells, each one or two Horner passes of degree at most 64, plus at most 2001 point passes (8 ms for `x^64 - 0.5 = 0` on 2026-11-17). Before it, `(x-0.2990)*(x-0.2992)*(x-0.2994)*(x^24+0.5) = 0` claimed {0.2992} read checked (rule 2's exemption excused a cell holding three roots) and so did `10^6*(x-0.3001)*(x-0.3004)*(x^24+0.5) = 0` claimed `none` (rule 3's search missed both roots). (F not polynomial, `ctx.poly === null` whatever `ctx.polyReason` — `too-large` only names why the polynomial was not built, and `x^(2^-70)` reads `too-large` without being a polynomial, so a decision "F is a polynomial" never reads `polyReason` — was already skipped `inconclusive` above: 3.6.1 (c), "can fail but never pass".) Else pass. Params `{ samples: cleanCount, lo, hi }`; the outcome's `samples` is the clean count.

**Multiplicity and `certifiedRoots`** (3.6.1). Present when the claim is a `set` and `ctx.dense` is non-null, one entry per distinct real claim in claim order, `value` the first claim of the group (so `[]`, never undefined, for such a set with no real claim). When `roots.exactIsolation` passed for the claim's group and the receipt verdict is `proved`: `decimal` = `certifiedDecimal(bracket.lo, bracket.hi)`; otherwise `decimal` is null (3.6.1: "A root whose `decimal` is null (its receipt is not Proved) is shown as the claim gives it"; Task 1's doc comment on `decimal` states the same rule). Compute `certifiedRoots` after `combineVerdict`, since the decimal needs the verdict. The multiplicity rule needs only the step-5 bracket: when `roots.exactIsolation` passed, the certified multiplicity = 1 + the number of i ≥ 1 for which gᵢ = `polyGcd(gᵢ₋₁, denseDerivative(gᵢ₋₁), STURM_MAX_BITS)` (g₀ = dense, stopping when degree < 1) has a root in the bracket (`countRealRoots(sturmSequence(gᵢ, STURM_MAX_BITS), lo, hi) >= 1`; a null from either call makes `multiplicity` null); `multiplicity` = the claim's own multiplicity when it equals the certified value, else null. When step 5 did not pass: `decimal` and `multiplicity` are null.

**`certifiedDecimal(lo, hi)`** (3.6.1 "Displayed digits"; literal code):

```ts
export function certifiedDecimal(lo: Rational, hi: Rational): string {
  const a = toNumber(lo);
  const b = toNumber(hi);
  for (let d = 17; d >= 1; d--) {
    const s = a.toPrecision(d);
    if (s === b.toPrecision(d) && !(a < 0 && 0 < b)) return s;
  }
  const unsign = (s: string): string => (/^-0[.]?0*$/.test(s) ? s.slice(1) : s);
  for (let f = 17; f >= 0; f--) {
    const s = unsign(a.toFixed(f));
    if (s === unsign(b.toFixed(f))) return s;
  }
  return `[${formatNumber(a)}, ${formatNumber(b)}]`;
}
```

- [ ] **Step 1: Failing tests.** Append to `packages/math-engine/src/verify/roots.test.ts`. Add `certifiedDecimal` as the first name in the `./roots` import, and insert `import { rat } from './rational';` on its own line directly above the `./roots` import, so the imports read `vitest`, `../solver/solve`, `./rational`, `./roots`, `./types` (Biome 2.6.8 `assist/source/organizeImports` rejects any other order at Step 4). The `./roots` import then reads:

```ts
import {
  certifiedDecimal,
  claimKindLabel,
  type RootsClaim,
  rootsClaimFromSolveResult,
  verifyRoots,
} from './roots';
```

(The repository's Biome `lineWidth` is 100, so the formatter keeps this import wrapped.) The appended tests:

```ts
describe('verifyRoots: the 3.6.1 rows decided by steps 5 to 7', () => {
  it('proves the cubic {0, 1, 2} complete by exact isolation and the Sturm count', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', set([0, 1, 2], true), OPTS);
    expect(r.verdict).toBe('proved');
    expect(status(r, 'roots.exactIsolation')).toBe('pass');
    expect(check(r, 'roots.sturmCount')?.params).toEqual({ roots: 3, claims: 3 });
    expect(r.certifiedRoots?.map((c) => c.decimal)).toEqual(['0.00000000', '1.0000000', '2.00000000']);
  });

  it('refutes (x-2)(x-3) = 0 claimed {2} complete with a bracket around 3', () => {
    const r = verifyRoots('(x-2)(x-3) = 0', 'x', set([2], true), OPTS);
    expect(r.verdict).toBe('refuted');
    const w = witness(r, 'roots.sturmCount');
    expect(w?.kind).toBe('bracket');
    if (w?.kind === 'bracket') {
      expect(w.variable).toBe('x');
      expect(w.lo < 3 && 3 <= w.hi).toBe(true);
      expect(w.hi - w.lo).toBeLessThanOrEqual(2e-6);
    }
    // exactIsolation passed for the claim 2, but the receipt is not proved, so no decimal (3.6.1).
    expect(r.certifiedRoots?.[0]?.decimal).toBeNull();
  });

  it('proves x^2 = 2 claimed +-sqrt(2) complete', () => {
    const r = verifyRoots('x^2 = 2', 'x', set([-Math.SQRT2, Math.SQRT2], true), OPTS);
    expect(r.verdict).toBe('proved');
    expect(check(r, 'roots.sturmCount')?.params).toEqual({ roots: 2, claims: 2 });
    expect(verifyRoots('x^2 - 4', 'x', set([2, -2], false), OPTS).verdict).toBe('proved');
  });

  it("proves today's closed-form output for (x - 1)^2(x - 2) with certified multiplicities", () => {
    // solve('x^3 - 4x^2 + 5x - 2 = 0', 'x') on the 2026-11-17 tree (closed form since fix wave C).
    const claim: RootsClaim = {
      kind: 'set',
      roots: [
        { value: 1, multiplicity: 2 },
        { value: 2, multiplicity: 1 },
      ],
      complete: true,
    };
    const r = verifyRoots('x^3 - 4x^2 + 5x - 2 = 0', 'x', claim, OPTS);
    expect(r.verdict).toBe('proved');
    expect(r.certifiedRoots).toEqual([
      { value: 1, decimal: '1.0000000', multiplicity: 2 },
      { value: 2, decimal: '2.00000000', multiplicity: 1 },
    ]);
  });

  it('proves the pre-fix solver double roots and shows 1.000000 (2.1 rows 1 and 2)', () => {
    // The 2026-11-16 multi-start outputs, kept as direct claims (spec 3.6.1 rows); today's solve()
    // returns the exact 1 with multiplicity 2 for both equations.
    const a = verifyRoots('x^3 - 4x^2 + 5x - 2 = 0', 'x', set([1.000000001379327, 2], true), OPTS);
    expect(a.verdict).toBe('proved');
    expect(check(a, 'roots.exactIsolation')?.params['halfWidth']).toBe(String(10 ** 1 * 1e-9 * Math.max(1, Math.abs(1.000000001379327))));
    expect(a.certifiedRoots?.[0]?.decimal).toBe('1.000000');
    const b = verifyRoots('x^3 - 3x + 2 = 0', 'x', set([-2, 1.0000000045317594], true), OPTS);
    expect(b.verdict).toBe('proved');
    expect(b.certifiedRoots?.[1]?.decimal).toBe('1.000000');
  });

  it('proves the triple root of (x + 5)^3(x + 6) and shows -5.00 (2.1 row 3)', () => {
    const eq = 'x^4 + 21x^3 + 165x^2 + 575x + 750 = 0';
    const spec = verifyRoots(eq, 'x', set([-4.999929508921385, -6], true), OPTS);
    expect(spec.verdict).toBe('proved');
    expect(spec.certifiedRoots?.[0]?.decimal).toBe('-5.00');
    // solve(eq, 'x') on the 2026-11-17 tree: these two values with complete: false (a quartic goes
    // to the multi-start search). An incomplete claim still gets each member proved.
    const tree = verifyRoots(eq, 'x', set([-5.999999999998961, -4.999929508921385], false), OPTS);
    expect(tree.verdict).toBe('proved');
    expect(tree.certifiedRoots?.[1]?.decimal).toBe('-5.00');
  });

  it("proves today's solve() output for the acceptance-2 equations (spec-delta 10)", () => {
    // Live, not a snapshot: a solver change that this verifier cannot prove fails here.
    for (const eq of ['x^3 - 4x^2 + 5x - 2 = 0', 'x^3 - 3x + 2 = 0', 'x^4 + 21x^3 + 165x^2 + 575x + 750 = 0']) {
      expect(verifyRoots(eq, 'x', rootsClaimFromSolveResult(solve(eq, 'x')), OPTS).verdict).toBe('proved');
    }
  });

  it('proves (x - 2.00052)^3 = 0 claimed {2.000496} and shows 2.00 (2.1 row 41)', () => {
    const r = verifyRoots('(x - 2.00052)^3 = 0', 'x', set([2.000496], true), OPTS);
    expect(r.verdict).toBe('proved');
    expect(r.certifiedRoots?.[0]?.decimal).toBe('2.00');
    // Ruling 30: abs(F) = T = 1.4e-14 misses the pass tolerance 1e-9*T, so exact isolation alone decides.
    expect(reason(r, 'roots.substitute')).toBe('inconclusive');
  });

  it('shows a multiplicity only when it is certified (2.1 row 8)', () => {
    const eq = 'x^3 - 4x^2 + 5x - 2 = 0';
    const withMultiplicity = (m: number): RootsClaim => ({
      kind: 'set',
      roots: [{ value: 1, multiplicity: m }, { value: 2 }],
      complete: true,
    });
    expect(verifyRoots(eq, 'x', withMultiplicity(2), OPTS).certifiedRoots?.map((c) => c.multiplicity)).toEqual([2, null]);
    expect(verifyRoots(eq, 'x', withMultiplicity(1), OPTS).certifiedRoots?.[0]?.multiplicity).toBeNull();
    expect(verifyRoots(eq, 'x', withMultiplicity(3), OPTS).certifiedRoots?.[0]?.multiplicity).toBeNull();
  });

  it('checks x^2 + 1 = 0 claimed {i, -i} complete', () => {
    const r = verifyRoots('x^2 + 1 = 0', 'x', set([{ real: 0, imag: 1 }, { real: 0, imag: -1 }], true), OPTS);
    expect(r.verdict).toBe('checked');
    expect(status(r, 'roots.substitute')).toBe('pass');
    expect(status(r, 'roots.sturmCount')).toBe('pass');
    expect(reason(r, 'roots.exactIsolation')).toBe('unsupported');
    expect(claimKindLabel(set([{ real: 0, imag: 1 }, { real: 0, imag: -1 }], true))).toBe('completeComplex');
  });

  it('checks x^2 + 1e-10 = 0 with the solver complex pair and never refutes (2.1 row 6)', () => {
    const r = verifyRoots('x^2 + 1e-10 = 0', 'x', set([{ real: 0, imag: 1e-5 }, { real: 0, imag: -1e-5 }], true), OPTS);
    expect(r.verdict).toBe('checked');
    expect(status(r, 'roots.sturmCount')).toBe('pass');
  });

  it('fails a complete complex claim that lists fewer values than D0', () => {
    const r = verifyRoots('x^2 + 1 = 0', 'x', set([{ real: 0, imag: 1 }], true), OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.sturmCount')).toEqual({ kind: 'value', expected: '2', actual: '1' });
  });

  it('never refutes 1/(x - 0.005) = 0 claimed none (2.1 row 5)', () => {
    const r = verifyRoots('1/(x - 0.005) = 0', 'x', { kind: 'none' }, OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.sturmCount')).toBe('unsupported');
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
    expect(r.assumptions.map((a) => a.id)).toContain('domain.window');
  });

  it('never refutes atan(1/(x-1)) + 2*(x-1) = 0 claimed none: a jump is no root (controller ruling 34)', () => {
    // F is bounded across its jump at 1 and has no real root; only a continuity certificate over the
    // cell (every node finite: 1/(x - 1) is not) keeps the sign change there from refuting.
    const r = verifyRoots('atan(1/(x-1)) + 2*(x-1) = 0', 'x', { kind: 'none' }, OPTS);
    expect(r.verdict).not.toBe('refuted');
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
  });

  it('proves none for x^2 + 1 = 0 and refutes none for x^2 - 1 = 0', () => {
    expect(verifyRoots('x^2 + 1 = 0', 'x', { kind: 'none' }, OPTS).verdict).toBe('proved');
    const r = verifyRoots('x^2 - 1 = 0', 'x', { kind: 'none' }, OPTS);
    expect(r.verdict).toBe('refuted');
    const w = witness(r, 'roots.sturmCount');
    expect(w?.kind === 'bracket' && w.lo < -1 && -1 <= w.hi).toBe(true);
  });

  it('refutes a root moved by 1e-3 through exactIsolation', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', set([0, 1.001, 2], true), OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.exactIsolation')?.kind).toBe('point');
    expect(check(r, 'roots.exactIsolation')?.params['x']).toBe('1.001');
  });
});

describe('verifyRoots: Review Focus inputs for steps 5 to 7', () => {
  it('a NaN beside good roots fails only roots.finite and leaves the rest undecided (Review Focus 2)', () => {
    const r = verifyRoots('x^2 = 1', 'x', set([1, Number.NaN, -1], true), OPTS);
    expect(r.verdict).toBe('refuted');
    expect(r.checks.filter((c) => c.status === 'fail').map((c) => c.checkId)).toEqual(['roots.finite']);
    expect(reason(r, 'roots.substitute')).toBe('inconclusive');
    expect(reason(r, 'roots.exactIsolation')).toBe('inconclusive');
    expect(reason(r, 'roots.sturmCount')).toBe('inconclusive');
  });

  it('the zero polynomial skips the exact kernels (Review Focus 5)', () => {
    const r = verifyRoots('x - x = 0', 'x', set([1], true), OPTS);
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.exactIsolation')).toBe('unsupported');
    expect(reason(r, 'roots.sturmCount')).toBe('unsupported');
    expect(check(r, 'roots.signScan')).toBeUndefined();
  });

  it('a non-polynomial complete claim runs the sign scan instead of the Sturm count', () => {
    const r = verifyRoots('sin(x) = 0', 'x', set([0], true), OPTS);
    expect(reason(r, 'roots.sturmCount')).toBe('unsupported');
    expect(status(r, 'roots.signScan')).toBe('fail');
    expect(witness(r, 'roots.signScan')?.kind).toBe('bracket');
  });

  it('a polynomial above degree 24 skips the exact kernels and the sign scan passes on the Cauchy window', () => {
    const r = verifyRoots('x^25 - 1 = 0', 'x', set([1], true), OPTS);
    expect(reason(r, 'roots.exactIsolation')).toBe('too-large');
    expect(reason(r, 'roots.sturmCount')).toBe('too-large');
    expect(status(r, 'roots.signScan')).toBe('pass');
    expect(r.assumptions.find((a) => a.id === 'domain.window')?.params).toEqual({ lo: '-2', hi: '2' });
    expect(r.verdict).toBe('checked');
  });

  it('a zero exactly on a sign-scan grid point is never passed over (rule 2a)', () => {
    // Window [-2, 2], step 0.002: grid point 500 is exactly -1, where F = 0 and F changes sign.
    const r = verifyRoots('x^25 - x = 0', 'x', set([0, 1], true), OPTS);
    expect(status(r, 'roots.signScan')).not.toBe('pass');
    expect(r.verdict).not.toBe('checked');
  });
});

describe('certifiedDecimal (3.6.1 displayed digits)', () => {
  it('keeps the digits both ends agree on, else fixed point, else the bracket', () => {
    expect(certifiedDecimal(rat(99999999138n, 10n ** 11n), rat(100000001138n, 10n ** 11n))).toBe('1.000000');
    expect(certifiedDecimal(rat(-500043n, 100000n), rat(-499943n, 100000n))).toBe('-5.00');
    expect(certifiedDecimal(rat(200030n, 100000n), rat(200070n, 100000n))).toBe('2.00');
    expect(certifiedDecimal(rat(-1n, 10n ** 9n), rat(1n, 10n ** 9n))).toBe('0.00000000');
    expect(certifiedDecimal(rat(-1n), rat(1n))).toBe('[-1, 1]');
  });
});
```

Notes the implementer must not "fix" in the tests: the cubic's `0` claim has the bracket (−1e-9, 1e-9], which contains 0, so its decimal comes from the fixed-point rule (`0.00000000`), and the brackets of 1 and 2 at h₀ ((0.999999999, 1.000000001] and (1.999999998, 2.000000002]) agree to 8 and 9 significant digits (`1.0000000`, `2.00000000`). `sin(x) = 0` claimed `{0}` as complete is a direct call (the UI never sends it): the scan on [−10, 10] meets unclaimed sign changes at the nonzero multiples of π, the first in grid order near −3π, and those are interval-certified, so it fails. `certifiedDecimal(rat(-1n), rat(1n))` reaches the bracket form because every `toFixed(f)` of −1 and 1 differs. `(x - 2.00052)^3 = 0` claimed 2.000496 has a single term, so T = abs(F) = 1.38e-14: rule (ii) has no floor (revision ruling 30) and no sign change lies within h of the claim, so `roots.substitute` is skipped `inconclusive` while `roots.exactIsolation` passes and the verdict stays `proved` (`rederive-output.txt`).

- [ ] **Step 2: Run, expect RED.** From the repository root:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/roots.test.ts`
  Expected: FAIL (exit 1) in a single run. The 26 Task 9 tests pass. The `certifiedDecimal` test fails with `TypeError: certifiedDecimal is not a function` (Vitest inlines source modules, so a missing named export reads as undefined; there is no SyntaxError). The new `verifyRoots` rows fail their assertions because `roots.exactIsolation`, `roots.sturmCount` and `roots.signScan` are absent from the receipts (status undefined) and `certifiedRoots` is undefined. A row whose assertions all hold before Task 10 (for example a `refuted` verdict already reached by `roots.substitute`) may pass; the summary reads `Tests  <f> failed | <p> passed (48)` with f ≥ 1.

- [ ] **Step 3: Implement** steps 5 to 7, `certifiedRoots` and `certifiedDecimal` by the rules above, inserting the three steps into `ROOT_STEPS` after `substituteStep` in the order exactIsolation, sturmCount, signScan. The obligations of Task 9 do not change.

  Implementer deviations (2026-11-17, recorded for review). (1) Three Task 9 tests asserted verdicts reached before step 5 existed; with step 5 they change as 3.6.1 and contract 9 specify, so their assertions were amended in the Task 9 block above (count unchanged at 48): `1.7e308*x - 1.7e308*x + 5 = 0` {1} unverified → refuted (F is exactly 5; `roots.exactIsolation` fails); `x^2 = 0` {0} and `(x-1)^2 = 0` {1} checked → proved, `(x-0.1)^2 = 0` {0.1} unverified → proved (each bracket at h₀ holds exactly one root; `roots.substitute` still passes, resp. stays `inconclusive`); `x^2 = 2` {1.41422} refuted → unverified (exact isolation passes at j = 4, rule 1a re-emits the substitute fail as `unstable`, as contract 9's P6 example states). (2) Step 7 rule 2: an uncertified pair always marks the scan inconclusive (fix round 1, controller ruling 49, which dropped the then-dead `ctx.poly === null` pole branch): the pole test (abs F rising toward the gap) could only change the outcome for a polynomial, which has no pole, and ignoring a sign change there could pass with a root unclaimed (a false Checked). (3) Step 7 rule 2 pairs neighbouring clean values (adjacent in the list of clean grid points), so a sign change across unclean grid points is still seen; with no unclean point between them this is the grid-neighbour rule. (4) Step 7 rule 4: a polynomial passes only when the window contains its Cauchy window [−B, B], so an `options.domain` narrower than B (3.7) gives skipped `inconclusive`, never a completeness pass over part of ℝ. (5) Step 6 rule 2: the bisection visits at most 4096 intervals (3.7: every check is bounded), then gives skipped `inconclusive`; a centred witness interval whose re-check fails is dropped and the search continues.

  Fix round 1 (2026-11-17, review of 3edca35; controller rulings 45 to 49). Code: `isolateGroups` (step 5's ladder, shared by steps 5 and 6), step 6 rule 4's bracket test and rule 2's bracket drop, step 7's clean-sample requirement, `scanMinima` with `MAX_SCAN_MINIMA` = 62, the dropped pole branch, and the exported `findUnclaimedRoot` (optional cap) and `MAX_BISECTION_INTERVALS` (all in the contract above). Tests: the imports gain `import { sturmSequence } from './poly';` above `./rational`, `cmp` beside `rat` from `./rational`, and `findUnclaimedRoot`, `MAX_BISECTION_INTERVALS`, `MAX_SCAN_MINIMA` and `scanMinima` in the `./roots` import (Biome order: `certifiedDecimal`, `claimKindLabel`, `findUnclaimedRoot`, `MAX_BISECTION_INTERVALS`, `MAX_SCAN_MINIMA`, `type RootsClaim`, `rootsClaimFromSolveResult`, `scanMinima`, `verifyRoots`), and this block is appended after the `certifiedDecimal` block (7 tests; the file then has 55, the `verify/` directory 225). RED against 3edca35: `Tests  5 failed | 50 passed (55)` (rulings 46, 47 and 48 fail their assertions, ruling 49 and D5 on the missing exports; the D2 and D4 pins already held). D5 is pinned with a stubbed cap: `polyFromAst` caps a denominator at 72 bits, so no deep cluster such as `2^-2100` can be written as input.

```ts
describe('verifyRoots: Task 10 fix round 1 (controller rulings 45 to 49)', () => {
  it('passes a complete count only when the R real groups sit at R different roots (ruling 46)', () => {
    // Two claims h apart around one root and none at the other: R = N = 2, but one root is unclaimed.
    for (const [equation, roots] of [
      ['x^2 - 4x + 3 = 0', [1, 1.000000003]],
      ['x^2 - 201x + 10100 = 0', [100, 100.00002]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([...roots], true), OPTS);
      expect([equation, reason(r, 'roots.sturmCount')]).toEqual([equation, 'inconclusive']);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
      expect([equation, r.verdict]).not.toEqual([equation, 'proved']);
    }
    // A complex claim skips step 5, yet step 6 still isolates the real groups: x^3 + x {0, +-i}.
    const mixed = set([0, { real: 0, imag: 1 }, { real: 0, imag: -1 }], true);
    expect(status(verifyRoots('x^3 + x = 0', 'x', mixed, OPTS), 'roots.sturmCount')).toBe('pass');
  });

  it('passes a polynomial sign scan only when every sample is clean (ruling 47)', () => {
    // The double root 1.9 hides where abs(F) > 1e12: only 401 of 2001 samples are clean.
    const r = verifyRoots('10^12*(x-1.9)^2*(x^23 - 0.5^23) = 0', 'x', set([0.5], true), OPTS);
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
    expect(r.verdict).not.toBe('checked');
  });

  it('never bisects to a root that a step-5 bracket already isolates (ruling 48)', () => {
    // The claim -4.999929508921385 is 7e-5 from the triple root -5: its j = 5 bracket isolates it.
    const r = verifyRoots(
      '(x+5)^3*(x+6)*(x-1) = 0',
      'x',
      set([-4.999929508921385, -6], true),
      OPTS,
    );
    expect(status(r, 'roots.exactIsolation')).toBe('pass');
    expect(r.verdict).toBe('refuted');
    const w = witness(r, 'roots.sturmCount');
    expect(w?.kind === 'bracket' && w.lo < 1 && 1 <= w.hi).toBe(true);
    // Every root listed (1 and 1 + 1e-10 merge into one group within h): never refuted.
    const listed = verifyRoots(
      '(x+5)^3*(x-1)*(x-1-10^-10) = 0',
      'x',
      set([-4.999929508921385, 1, 1.0000000001], true),
      OPTS,
    );
    expect(listed.verdict).not.toBe('refuted');
    // A root 5e-5 beyond the only claim's bracket is still found: a claim whose bracket isolates its own
    // root never stands for a second one (controller ruling 69, refining ruling 60).
    expect(verifyRoots('(x-1)*(x-1.00005) = 0', 'x', set([1], true), OPTS).verdict).toBe('refuted');
    expect(verifyRoots('(x-1)*(x-1.0002) = 0', 'x', set([1], true), OPTS).verdict).toBe('refuted');
    // A merged claim of a bracketed group belongs to that group: it gets h, never the 1e-4 width.
    expect(
      verifyRoots('(x-1)*(x-1.00005) = 0', 'x', set([1, 1.0000000005], true), OPTS).verdict,
    ).toBe('refuted');
  });

  it('bounds the sign scan: rule 3 refines at most MAX_SCAN_MINIMA minima (ruling 49)', () => {
    // At most 2001 grid values plus 32 golden-section evaluations per minimum.
    expect(2001 + MAX_SCAN_MINIMA * 32).toBeLessThanOrEqual(4001);
    // A plateau of equal abs(F) bounded by larger values is one minimum; a run falling on one side is none.
    const values = [5, 3, 3, 3, 4, 2, 2, 1, 6];
    expect(
      scanMinima(
        values,
        values.map(() => true),
      ),
    ).toEqual([
      { from: 1, to: 3 },
      { from: 7, to: 7 },
    ]);
    // An unclean neighbour, or a sign change across the run, rules a point out.
    expect(scanMinima([5, 1, 5], [true, true, false])).toEqual([]);
    expect(scanMinima([5, 1, -5], [true, true, true])).toEqual([]);
    // x^25 - 1 on its Cauchy window [-2, 2]: abs(F) = 1 on a plateau around 0 that falls toward 1.
    const xs = Array.from({ length: 2001 }, (_, i) => -2 + (i * 4) / 2000);
    const flat = xs.map((x) => x ** 25 - 1);
    expect(
      scanMinima(
        flat,
        flat.map((v) => Math.abs(v) <= 1e12),
      ).length,
    ).toBeLessThanOrEqual(MAX_SCAN_MINIMA);
    // The 1605-character non-polynomial F of the review: rules 2a and 3 never run for it.
    const terms = Array.from({ length: 110 }, (_, k) => `cos(${k + 50}*x)^2`).join(' + ');
    const start = performance.now();
    const slow = verifyRoots(`${terms} + 1 = 0`, 'x', { kind: 'none' }, OPTS);
    const elapsed = performance.now() - start;
    expect(reason(slow, 'roots.signScan')).toBe('inconclusive');
    expect(elapsed).toBeLessThan(1000);
  });

  it('pins D2: a polynomial sign change that is not interval-certified is never passed over', () => {
    // Root 1e-4 between the grid points 0 and 0.002: abs(F(0)) = 1e-7 is under the 1e3 bar.
    const r = verifyRoots('x^25 + 0.001*x - 0.0000001 = 0', 'x', { kind: 'none' }, OPTS);
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
  });

  it('pins D4: a domain narrower than the Cauchy window gives no completeness pass', () => {
    const empty = set([], true);
    const r = verifyRoots('x^25 - 1 = 0', 'x', empty, { ...OPTS, domain: [-0.5, 0.5] });
    expect(reason(r, 'roots.signScan')).toBe('inconclusive');
    expect(r.verdict).not.toBe('checked');
  });

  it('pins D5: the bisection gives up at its interval cap (a stubbed cap)', () => {
    // (x - 2)(x - 3) claimed {2}: the search reaches the root 3 in a few dozen intervals; a stubbed cap
    // of 10 stops it first, and a null search is skipped `inconclusive` by roots.sturmCount (rule 2).
    const dense = [rat(6n), rat(-5n), rat(1n)];
    const seq = sturmSequence(dense) ?? [];
    expect(MAX_BISECTION_INTERVALS).toBe(4096);
    const found = findUnclaimedRoot(dense, seq, [{ at: 2, width: 2e-4 }], []);
    expect(found !== null && cmp(found.lo, rat(3n)) < 0 && cmp(rat(3n), found.hi) <= 0).toBe(true);
    expect(findUnclaimedRoot(dense, seq, [{ at: 2, width: 2e-4 }], [], 10)).toBeNull();
  });
});
```

  Row changes of fix round 1 (the 58-row table of the first round, re-run): one row changes, and its verdict does not: `x^3 - 3x^2 + 2x = 0` {0, 1.001, 2} complete keeps `refuted` (exactIsolation fails), and its `roots.sturmCount` goes from pass to skipped `inconclusive` (1.001 has no bracket). Every spec 3.6.1 Expected row is unchanged; `x^2 + 1` {±i}, `x^3 + x` {0, ±i} and the complex `solve()` outputs keep their `roots.sturmCount` pass.

  Fix round 2 (2026-11-17, re-review of 9c480d8; controller ruling 51). Step 7 rule 3 loses its claim exemption: two roots between the same two grid points share one candidate span, and the one refined minimum could land on the claimed root while the other root was missing (`(x - 0.3001)*(x - 0.3004)*(x^24 + 0.5) = 0` {0.3001} complete read checked). Accepted cost: a claimed root of a polynomial that reaches step 7 without a grid sign change reads unverified. One test (appended to `roots.test.ts` as its own block):

```ts
describe('verifyRoots: Task 10 fix round 2 (controller ruling 51)', () => {
  it('never exempts a near-zero scan minimum because a claim lies beside it (ruling 51)', () => {
    // 0.3001 and 0.3004 fall between the same two grid points: no sign change, one minimum span.
    for (const roots of [[0.3001], [0.3004]]) {
      const r = verifyRoots(
        '(x - 0.3001)*(x - 0.3004)*(x^24 + 0.5) = 0',
        'x',
        set(roots, true),
        OPTS,
      );
      expect([roots, reason(r, 'roots.signScan')]).toEqual([roots, 'inconclusive']);
      expect([roots, r.verdict]).not.toEqual([roots, 'checked']);
    }
    // The root 1 of x^25 - 1 sits on a grid sign change; its plateau minimum is 1: still checked.
    expect(verifyRoots('x^25 - 1 = 0', 'x', set([1], true), OPTS).verdict).toBe('checked');
  });
});
```

  Row changes of fix round 2: none in the 58-row table, the fix-round-1 rows, any spec 3.6.1 Expected row or any S1 row of 2.1. The reviewer's repros change from checked to unverified: {0.3001}, {0.3001, 0.3004}, {0.3002}, {0.3002, 0.3003}, {0.7008}, {0.7001, 0.7008}, {−0.2496} and {−0.25, −0.2496} of the four two-root products, and the `(−1e-8 + c·(x(x − 0.001953125))^2)·(x^22 + 0.5)` claims of its four roots (indexed in ascending order) {0, 1, 3}, {0, 2, 3} and {0, 1, 2, 3}, for both probed c.

  Fix round 3 (2026-11-17, revision ruling 33; controller rulings 52 to 54). Step 6 rule 4 merged complex claims by float distance (`Math.hypot` ≤ 1e-9), so `x^4 + 5x^2 + 4 = 0` claimed {i, 1.0000000015i, 2i, −2i} complete read checked with −i missing. The merge is removed; rule 4 needs the disk certificate above for non-real claims. `poly.ts` gains the exact kernels (appended to `poly.test.ts`):

```ts
describe('root disks for complex completeness (revision ruling 33)', () => {
  const z = (re: Rational, im: Rational): Gaussian => ({ re, im });
  const i = z(rat(0n), rat(1n));

  it('evaluates a polynomial at a Gaussian rational exactly', () => {
    // (1 + 2i)^2 + 1 = -2 + 4i.
    expect(gaussianEval(D('x^2 + 1'), z(rat(1n), rat(2n)), STURM_MAX_BITS)).toEqual(
      z(rat(-2n), rat(4n)),
    );
    // 3z^2 - z + 1/2 at z = 1/2 + i/3: 3z^2 = 5/12 + i, so the value is 5/12 + 2i/3.
    expect(gaussianEval(D('3*x^2 - x + 1/2'), z(rat(1n, 2n), rat(1n, 3n)), STURM_MAX_BITS)).toEqual(
      z(rat(5n, 12n), rat(2n, 3n)),
    );
    expect(gaussianEval(D('x^2 + 1'), i, STURM_MAX_BITS)).toEqual(z(rat(0n), rat(0n)));
  });

  it("gives r^2 = n^2 abs(G(z))^2 / abs(G'(z))^2, and 0 at an exact root", () => {
    expect(rootDisk(D('x^2 + 1'), i, STURM_MAX_BITS)).toEqual({ kind: 'radius', r2: rat(0n) });
    // G(2i) = -3, G'(2i) = 4i: r^2 = 4 * 9 / 16; the root i lies 1 <= 3/2 away.
    expect(rootDisk(D('x^2 + 1'), z(rat(0n), rat(2n)), STURM_MAX_BITS)).toEqual({
      kind: 'radius',
      r2: rat(9n, 4n),
    });
  });

  it('reports a vanishing derivative at a non-root', () => {
    // G = x^3 + 3x: G(i) = 2i, G'(i) = 3i^2 + 3 = 0.
    expect(rootDisk(D('x^3 + 3*x'), i, STURM_MAX_BITS)).toEqual({ kind: 'zero-derivative' });
  });

  it('stops at the bit cap (too-large), never a radius', () => {
    // The real part 5e-324 = 2^-1074: its fourth power has a 4296-bit denominator.
    const tiny = exactRational(5e-324);
    if (tiny === null) throw new Error('5e-324 is finite');
    expect(gaussianEval(D('x^4 + 1'), z(tiny, rat(1n)), STURM_MAX_BITS)).toBeNull();
    expect(rootDisk(D('x^4 + 1'), z(tiny, rat(1n)), STURM_MAX_BITS)).toEqual({
      kind: 'too-large',
    });
    expect(rootDisk(D('1000*x^2 + 1'), z(rat(0n), rat(2n)), 8)).toEqual({ kind: 'too-large' });
  });

  it('certifies off-axis and disjoint disks only by strict inequalities', () => {
    expect(diskOffAxis(i, rat(1n), STURM_MAX_BITS)).toBe(false); // Im^2 = r^2: touches the axis
    expect(diskOffAxis(i, rat(99n, 100n), STURM_MAX_BITS)).toBe(true);
    expect(diskOffAxis(z(rat(0n), rat(-1n)), rat(99n, 100n), STURM_MAX_BITS)).toBe(true);
    const zero = z(rat(0n), rat(0n));
    const two = z(rat(2n), rat(0n));
    // abs(z1 - z2)^2 = 4 = 2 * (1 + 1): not certified (the disks touch).
    expect(disksDisjoint(zero, rat(1n), two, rat(1n), STURM_MAX_BITS)).toBe(false);
    expect(disksDisjoint(zero, rat(99n, 100n), two, rat(99n, 100n), STURM_MAX_BITS)).toBe(true);
    // True exactly, false in floats (1 - 2^-60 rounds to 1): the predicates never use toNumber.
    expect(diskOffAxis(i, rat(2n ** 60n - 1n, 2n ** 60n), STURM_MAX_BITS)).toBe(true);
    expect(disksDisjoint(zero, rat(2n ** 60n - 1n, 2n ** 60n), two, rat(1n), STURM_MAX_BITS)).toBe(
      true,
    );
    // abs(z1 - z2) = 2 > 1.4 + 0.5 = r1 + r2, yet 4 <= 2 * (1.96 + 0.25): the sufficient test declines.
    expect(disksDisjoint(zero, rat(49n, 25n), two, rat(1n, 4n), STURM_MAX_BITS)).toBe(false);
    // A built value over the cap: null (the caller reads too-large).
    expect(diskOffAxis(z(rat(0n), rat(1000n)), rat(1n), 8)).toBeNull();
    expect(disksDisjoint(zero, rat(1n), z(rat(1000n), rat(0n)), rat(1n), 8)).toBeNull();
  });
});
```

  and `roots.test.ts` gains one block (import `createSeededRandom` from `../problems/templates/seeded-rng`; the property draws 240 seeded quartics, a third of them one complex pair times one real pair; a repeated factor makes D0 smaller, and the correct claim lists each distinct root once, so its size follows D0):

```ts
describe('verifyRoots: complex completeness by disjoint root disks (revision ruling 33)', () => {
  type Value = number | { real: number; imag: number };
  const c = (real: number, imag: number): Value => ({ real, imag });

  it('never checks x^4 + 5x^2 + 4 claimed {i, 1.0000000015i, 2i, -2i} with -i missing', () => {
    const start = performance.now();
    const r = verifyRoots(
      'x^4 + 5x^2 + 4 = 0',
      'x',
      set([c(0, 1), c(0, 1.0000000015), c(0, 2), c(0, -2)], true),
      OPTS,
    );
    const elapsed = performance.now() - start;
    expect(r.verdict).toBe('unverified');
    expect(reason(r, 'roots.sturmCount')).toBe('inconclusive');
    expect(elapsed).toBeLessThan(1000);
    // The complete set {+-i, +-2i} stays checked.
    const full = verifyRoots(
      'x^4 + 5x^2 + 4 = 0',
      'x',
      set([c(0, 1), c(0, -1), c(0, 2), c(0, -2)], true),
      OPTS,
    );
    expect([full.verdict, status(full, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });

  it("keeps x^2 + 1 {i, -i} and x^2 + 10^-10 at the solver's output checked", () => {
    const unit = verifyRoots('x^2 + 1 = 0', 'x', set([c(0, 1), c(0, -1)], true), OPTS);
    expect([unit.verdict, status(unit, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
    const solved = rootsClaimFromSolveResult(solve('x^2 + 10^-10 = 0', 'x'));
    const small = verifyRoots('x^2 + 10^-10 = 0', 'x', solved, OPTS);
    expect([small.verdict, status(small, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });

  it('never counts a claim with a tiny imaginary part beside a real root as a non-real root', () => {
    // (x - 1)(x^2 + 1): the disk of 1 + 1e-20i reaches the real axis, so it certifies no non-real root.
    for (const roots of [
      [1, c(1, 1e-20), c(0, 1)], // -i missing: only the off-axis test catches it
      [1, c(1, 1e-20), c(0, 1), c(0, -1)],
    ]) {
      const r = verifyRoots('(x - 1)*(x^2 + 1) = 0', 'x', set(roots, true), OPTS);
      expect([roots.length, reason(r, 'roots.sturmCount')]).toEqual([roots.length, 'inconclusive']);
      expect([roots.length, r.verdict]).toEqual([roots.length, 'unverified']);
    }
    const exact = verifyRoots(
      '(x - 1)*(x^2 + 1) = 0',
      'x',
      set([1, c(0, 1), c(0, -1)], true),
      OPTS,
    );
    expect([exact.verdict, status(exact, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });

  it('needs D0 - N disks: a near-duplicate real claim does not stand in for -i (fix round 1, I1)', () => {
    // U = 3 = D0 and R = 1 = N (1 and 1 + 1e-12 are one group within h): only the count sees -i missing.
    const r = verifyRoots('(x - 1)*(x^2 + 1) = 0', 'x', set([1, 1 + 1e-12, c(0, 1)], true), OPTS);
    expect([r.verdict, reason(r, 'roots.sturmCount')]).toEqual(['unverified', 'inconclusive']);
  });

  it('skips the step too-large when a disk value passes the 4096-bit cap (fix round 1, I2)', () => {
    // 1e-300 has a 1049-bit denominator; abs(G(z))^2 at 1e-300 + i needs about 4196 bits.
    const r = verifyRoots('x^2 + 1 = 0', 'x', set([c(1e-300, 1), c(0, 1.0000000001)], true), OPTS);
    expect([r.verdict, reason(r, 'roots.sturmCount')]).toEqual(['unverified', 'too-large']);
  });

  it("skips the step when G' vanishes at a claim that is not a root (fix round 1, M3)", () => {
    // x^3 + 3x at i: G(i) = 2i, G'(i) = 0, so i gets no disk; the root i*sqrt(3) is unclaimed.
    const r = verifyRoots('x^3 + 3*x = 0', 'x', set([0, c(0, 1), c(0, -Math.sqrt(3))], true), OPTS);
    expect(reason(r, 'roots.sturmCount')).toBe('inconclusive');
  });

  it('reads an exactly repeated non-real claim as one disk (controller ruling 52)', () => {
    const r = verifyRoots('x^2 + 1 = 0', 'x', set([c(0, 1), c(0, 1), c(0, -1)], true), OPTS);
    expect([r.verdict, status(r, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });

  it('property: random quartics with Gaussian-rational roots (seeded, 240 cases)', () => {
    const rng = createSeededRandom('witness-s1#revision-ruling-33');
    const halfInt = (): number => (Math.floor(rng() * 13) - 6) / 2; // -3, -2.5, ..., 3
    const nonZero = (): number => ((rng() < 0.5 ? -1 : 1) * (1 + Math.floor(rng() * 6))) / 2;
    const pair = (p: number, q: number): { text: string; roots: Value[] } => ({
      text: `(x^2 + (${-2 * p})*x + (${p * p + q * q}))`,
      roots: [c(p, q), c(p, -q)],
    });
    const key = (v: Value): string => (typeof v === 'number' ? `${v},0` : `${v.real},${v.imag}`);
    const bad: string[] = [];
    const start = performance.now();
    for (let n = 0; n < 240; n++) {
      const first = pair(halfInt(), nonZero());
      let text: string;
      let all: Value[];
      if (n % 3 === 0) {
        // One complex pair and one real pair (a = b gives a double real root).
        const a = halfInt();
        const b = halfInt();
        text = `${first.text}*(x + (${-a}))*(x + (${-b}))`;
        all = [...first.roots, a, b];
      } else {
        // Two complex pairs ((p, abs(q)) = (s, abs(t)) gives F = Q^2, D0 = 2).
        const second = pair(halfInt(), nonZero());
        text = `${first.text}*${second.text}`;
        all = [...first.roots, ...second.roots];
      }
      // The correct complete claim lists each distinct root once, so its size is D0.
      const distinct = [...new Map(all.map((v) => [key(v), v])).values()];
      const equation = `${text} = 0`;
      const sturm = (roots: readonly Value[]) =>
        status(verifyRoots(equation, 'x', set(roots, true), OPTS), 'roots.sturmCount');
      if (sturm(distinct) !== 'pass') bad.push(`complete ${equation}`);
      // The counter-example's shape: drop a non-real root, add a perturbed copy of another one.
      const nonReal = distinct.filter(
        (v): v is { real: number; imag: number } => typeof v !== 'number',
      );
      const source = nonReal[0];
      const dropped = nonReal.at(-1);
      if (source === undefined || dropped === undefined || source === dropped) {
        bad.push(`no two non-real roots ${equation}`);
        continue;
      }
      const shifted = c(source.real, source.imag + 1.5e-9 * Math.max(1, Math.abs(source.imag)));
      if (sturm([...distinct.filter((v) => v !== dropped), shifted]) === 'pass') {
        bad.push(`perturbed ${equation}`);
      }
      const drop = Math.floor(rng() * distinct.length);
      if (sturm(distinct.filter((_, k) => k !== drop)) === 'pass') {
        bad.push(`dropped ${drop} ${equation}`);
      }
    }
    const elapsed = performance.now() - start;
    expect(bad).toEqual([]);
    expect(elapsed).toBeLessThan(4000);
  });
});
```

  Row changes of fix round 3: none in the 58-row table, the fix-round-1 and fix-round-2 rows, or any S1 row of 2.1; no existing assertion changes. The spec 3.6.1 Expected rows `x^2 + 1` {±i} and `x^2 + 1e-10` (the solver's ±1e-5·i) keep checked with new deciding-check wording, and two rows are added: the counter-example {i, 1.0000000015i, 2i, −2i} and `(x - 1)*(x^2 + 1)` {1, 1 + 1e-20·i, i}, both unverified with `roots.sturmCount` skipped `inconclusive`. `x^3 + x` {0, ±i} keeps its pass, and an exactly repeated claim {i, i, −i} of `x^2 + 1` is checked (controller ruling 52).

  Fix round 4 (2026-11-17, the independent whole-file soundness pass on roots.ts at 48939e9; controller rulings 56 to 66). Code: step 7 skips `unsupported` for a claim with a non-real value (56); the continuity certificate's `^` test (57); rule (iii)'s certified signs (58); step 7's cell certificate `cellsCertified` (59); the 1e-4 drop width of `findUnclaimedRoot` (60) and `claimedPositions` (61); the disk width `withinLadder` in step 4 and `complexCover`, with G computed once as `ctx.squareFree()` (62); the budget re-emission of a numeric pass (63); `MAX_CLAIMS` = 1024, the loop maximum of `scanWindow` and the O(n log n) `distinctReals` (65), all in the contracts above. `poly.ts` gains `denseEnclosure` and `hornerEnclosure` (spec 3.8), outward-rounded with interp's exported `nextDown` and `nextUp`, tested in `poly.test.ts` (2 tests: the file then has 44):

```ts
describe('interval Horner (step 7 cell certificate, controller ruling 59)', () => {
  /** v lies in e, compared exactly (an infinite end bounds nothing). */
  const holds = (e: Interval, v: Rational): boolean => {
    const lo = exactRational(e.lo);
    const hi = exactRational(e.hi);
    return (lo === null || cmp(lo, v) <= 0) && (hi === null || cmp(v, hi) <= 0);
  };

  it('encloses every coefficient exactly, and p(t) at every point of the cell (seeded, 300 cases)', () => {
    const rng = createSeededRandom('witness-s1#controller-ruling-59');
    const bad: string[] = [];
    for (let n = 0; n < 300; n++) {
      const degree = 1 + Math.floor(rng() * 30);
      const p: Dense = Array.from({ length: degree + 1 }, () =>
        rat(BigInt(Math.floor(rng() * 101) - 50), BigInt(1 + Math.floor(rng() * 9))),
      );
      const coeffs = denseEnclosure(p);
      p.forEach((c, i) => {
        if (!holds(coeffs[i] ?? { lo: 0, hi: 0 }, c)) bad.push(`coefficient ${n}:${i}`);
      });
      const a = (rng() - 0.5) * 4;
      const width = rng() * 10 ** -Math.floor(rng() * 6);
      const cell = { lo: a, hi: a + width };
      const over = hornerEnclosure(coeffs, cell);
      for (const t of [cell.lo, cell.hi, a + width / 3, a + width / 2]) {
        const exact = exactRational(t);
        if (exact === null) continue;
        const v = denseEval(p, exact);
        if (!holds(over, v)) bad.push(`cell ${n} at ${t}`);
        if (!holds(hornerEnclosure(coeffs, { lo: t, hi: t }), v)) bad.push(`point ${n} at ${t}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('never reads an underflowed product as 0, and stays tight at an exact root', () => {
    // x^2 at 1e-200 is 1e-400, which underflows to 0 as a float: the enclosure still holds it.
    const square = hornerEnclosure(denseEnclosure([rat(0n), rat(0n), rat(1n)]), {
      lo: 1e-200,
      hi: 1e-200,
    });
    expect(square.hi).toBeGreaterThan(0);
    const unit = hornerEnclosure(denseEnclosure([rat(-1n), rat(0n), rat(1n)]), { lo: 1, hi: 1 });
    expect(unit.lo <= 0 && 0 <= unit.hi && unit.hi - unit.lo < 1e-15).toBe(true);
    // A coefficient outside the floats encloses to the whole line.
    expect(denseEnclosure([rat(10n ** 400n)])).toEqual([
      { lo: Number.NEGATIVE_INFINITY, hi: Number.POSITIVE_INFINITY },
    ]);
  });
});
```

  `roots.test.ts` imports `MAX_CLAIMS` from `./roots` (after `MAX_BISECTION_INTERVALS`), adds a `(x-1)*(x-1.0002) = 0` {1} assertion (`refuted`) to the ruling-48 test in the fix round 1 block above (fix round 4 first moved the `(x-1)*(x-1.00005)` {1} assertion to `unverified` under ruling 60; fix round 5 restored `refuted` under ruling 69) and appends one block (9 tests: the file then has 73, the `verify/` directory 250). RED against 48939e9: `Tests  9 failed | 64 passed (73)`, each new test failing its first assertion that the fix changes (the ruling-65 test on the missing `MAX_CLAIMS` export):

```ts
describe('verifyRoots: the whole-file soundness pass (controller rulings 56 to 65)', () => {
  type Value = number | { real: number; imag: number };
  const c = (real: number, imag: number): Value => ({ real, imag });
  const verdictOf = (equation: string, claim: RootsClaim): string =>
    verifyRoots(equation, 'x', claim, OPTS).verdict;

  it('never passes the sign scan for a claim that holds a non-real value (ruling 56)', () => {
    // x^26 + 1: degree 26 skips the exact kernels; a real-axis scan says nothing about i and -i.
    for (const roots of [[c(0, 1), c(0, -1)], [c(0, 1)]]) {
      const r = verifyRoots('x^26 + 1 = 0', 'x', set(roots, true), OPTS);
      expect([roots.length, reason(r, 'roots.signScan')]).toEqual([roots.length, 'unsupported']);
      expect([roots.length, r.verdict]).toEqual([roots.length, 'unverified']);
    }
    expect(verdictOf('x^26 + 1 = 0', { kind: 'none' })).toBe('checked');
  });

  it('certifies no continuity across the jump of ^ at base 0 and exponent 0 (ruling 57)', () => {
    for (const [equation, claim] of [
      ['x + 0^abs(x) = 0', set([0], false)], // F(0) = 1, F(+-h) = +-h: a false Checked by rule (iii)
      ['0^(x^2) + x = 0', set([0], false)],
      ['0^x = 0.5', { kind: 'none' }], // a false Refuted by step 7 rule 2
      ['0^abs(x) = 0.5', { kind: 'none' }],
      ['((abs(x) - x)^2)^abs(x) = 0.5', { kind: 'none' }],
    ] as const) {
      expect([equation, verdictOf(equation, claim)]).toEqual([equation, 'unverified']);
    }
    // A point exponent stays certified: rule (iii) passes 1.000001e-12 (F = 1e-18 misses the pass
    // tolerance 2e-21) over a cell where the base x of x^2 encloses 0.
    expect(verdictOf('x^2 + sin(x) = 10^-12', set([1.000001e-12], false))).toBe('checked');
  });

  it('passes rule (iii) only on certified opposite signs, never on float noise (ruling 58)', () => {
    for (const [equation, root] of [
      ['(1 - cos(x))/x^2 = 0.50001', 0.000001007437], // the left side is at most 1/2
      ['(sin(x)^2 + cos(x)^2 - 1)/10^-16 = 0.3', 3.0326250000000003],
      ['ln(sin(x)^2 + cos(x)^2) = 10^-20', 3.0326250000000003],
    ] as const) {
      expect([equation, verdictOf(equation, set([root], false))]).toEqual([equation, 'unverified']);
    }
  });

  it('passes a polynomial sign scan only when every grid cell is certified (ruling 59)', () => {
    for (const [equation, claim] of [
      ['(x-0.2990)*(x-0.2992)*(x-0.2994)*(x^24+0.5) = 0', set([0.2992], true)],
      ['(x-0.2990)*(x-0.2992)*(x-0.2994)*(x^24+0.5) = 0', set([0.299], true)],
      ['10^6*(x-0.3001)*(x-0.3004)*(x^24+0.5) = 0', { kind: 'none' }],
      ['10^6*(x-0.3001)*(x-0.3004)*(x+1)*(x^24+0.5) = 0', set([-1], true)],
      // A monotone cell with a sign change and no claim within h of it (the no-claim guard).
      ['x^25 - 1.000000000025 + 17500000 - 17500000 = 0', set([1.001], true)],
      // A monotone cell whose end enclosure holds 0 with no claim within h of that end.
      ['x^25 - 1 + 17500000 - 17500000 = 0', set([1.001], true)],
    ] as const) {
      const r = verifyRoots(equation, 'x', claim, OPTS);
      expect([equation, reason(r, 'roots.signScan')]).toEqual([equation, 'inconclusive']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
    // Monotone cells around a claimed root and root-free cells elsewhere: still checked.
    expect(verdictOf('x^25 - 1 = 0', set([1], true))).toBe('checked');
    expect(verdictOf('x^26 + 1 = 0', { kind: 'none' })).toBe('checked');
    // Degree 64, the polyFromAst cap (B = 1.5, so every sample is clean): the certificate stays bounded.
    const root = 0.5 ** (1 / 64);
    const start = performance.now();
    const wide = verifyRoots('x^64 - 0.5 = 0', 'x', set([root, -root], true), OPTS);
    const elapsed = performance.now() - start;
    expect([wide.verdict, status(wide, 'roots.signScan')]).toEqual(['checked', 'pass']);
    expect(elapsed).toBeLessThan(1000);
  });

  it('never refutes a root within the ladder top 1e-4 relative of a claim whose group has no bracket (ruling 60)', () => {
    const r = verifyRoots(
      '(x-1)*(x-1.0000000001)*(x+5)^3*(x+5.0003) = 0',
      'x',
      set([1, 1.0000000001, -4.999929508921385, -5.0003], true),
      OPTS,
    );
    expect(status(r, 'roots.sturmCount')).not.toBe('fail');
    expect(r.verdict).toBe('unverified');
  });

  it('never refutes a real root claimed with a negligible imaginary part (ruling 61)', () => {
    for (const [equation, roots] of [
      ['(x - 1)*(x^2 + 1) = 0', [c(1, 1e-20), c(0, 1), c(0, -1)]],
      ['x^2 - 1 = 0', [c(1, 1e-17), -1]],
      // 1.00001 is 1e-5 from the root 1: a near-real claim claims the ladder's top 1e-4, not h.
      ['x^2 - 1 = 0', [c(1.00001, 1e-17), -1]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([...roots], true), OPTS);
      expect([equation, status(r, 'roots.sturmCount')]).not.toEqual([equation, 'fail']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
  });

  it('needs a non-real root disk within the ladder top 1e-4 relative (ruling 62)', () => {
    // The disk of 3.5 + i about G = (x-3)^2 + 1 has r^2 = 0.85, above 1e-8 * abs(z)^2 = 1.3e-7.
    for (const [equation, roots] of [
      ['((x-3)^2+1)^6 = 0', [c(3.5, 1), c(3.5, -1)]],
      ['((x-10)^2+1)^4 = 0', [c(10.5, 1), c(10, -1)]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([...roots], true), OPTS);
      expect([equation, reason(r, 'roots.substitute')]).toEqual([equation, 'inconclusive']);
      expect([equation, reason(r, 'roots.sturmCount')]).toEqual([equation, 'inconclusive']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
    // Ruling 62's width is relative to abs(z): about 1e6 + i it is 100, and these disks are inside it
    // (r = 0.76 about 1000000.4 + i; r = 50 about 1000050 + i), as a real claim 50 from a simple root
    // at 10^6 gets a j = 5 bracket. The rule reads them checked (reported to the controller).
    expect(verdictOf('(x - 10^6)^2 + 1 = 0', set([c(1000000.4, 1), c(1000000, -1)], true))).toBe(
      'checked',
    );
    expect(verdictOf('(x - 10^6)^2 + 1 = 0', set([c(1000050, 1)], false))).toBe('checked');
  });

  it('re-emits a numeric pass whose obligation lost its exact check to the budget (ruling 63)', () => {
    expect(verdictOf('x^3 - 3*x^2 + 3*x - 1 = 0', set([1.001], false))).toBe('refuted');
    for (const equation of ['x^3 - 3*x^2 + 3*x - 1 = 0', 'x + 10^9 = 10^9 + 1']) {
      let calls = 0;
      const now = (): number => (calls++ < 3 ? 0 : 1000); // the budget runs out before step 5
      const claim = set([equation.startsWith('x^3') ? 1.001 : 2], false);
      const r = verifyRoots(equation, 'x', claim, { now, budgetMs: 40 });
      expect([equation, reason(r, 'roots.exactIsolation')]).toEqual([equation, 'budget']);
      expect([equation, reason(r, 'roots.substitute')]).toEqual([equation, 'budget']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
  });

  it('skips every step after roots.finite as too-large above MAX_CLAIMS claims (ruling 65)', () => {
    expect(MAX_CLAIMS).toBe(1024);
    const many = Array.from({ length: 2000 }, (_, k) => k / 7);
    for (const equation of ['x^2 - 2 = 0', 'sin(x) = 2']) {
      const r = verifyRoots(equation, 'x', set(many, true), OPTS);
      expect(status(r, 'roots.finite')).toBe('pass');
      const rest = r.checks.filter((k) => k.checkId !== 'roots.finite');
      expect(rest.length).toBeGreaterThan(0);
      expect(rest.every((k) => k.status === 'skipped' && k.reason === 'too-large')).toBe(true);
      expect(r.verdict).toBe('unverified');
    }
    // The O(n log n) grouping counts the groups the 3.6.1 walk counts (seeded clusters a few h wide).
    const rng = createSeededRandom('witness-s1#controller-ruling-65');
    const naive = (values: readonly number[]): number => {
      const groups: number[] = [];
      for (const v of values) {
        if (!groups.some((g) => Math.abs(v - g) <= 1e-9 * Math.max(1, Math.abs(v)))) groups.push(v);
      }
      return groups.length;
    };
    for (let n = 0; n < 40; n++) {
      const centres = [-3, 0, 1, 7, 1e6];
      const values = Array.from({ length: 1 + Math.floor(rng() * 300) }, () => {
        const centre = centres[Math.floor(rng() * centres.length)] ?? 0;
        return centre + Math.floor(rng() * 8) * 0.6e-9 * Math.max(1, Math.abs(centre));
      });
      const scan = verifyRoots('sin(x) = 0', 'x', set(values, true), OPTS);
      expect([n, check(scan, 'roots.sturmCount')?.params['claims']]).toEqual([n, naive(values)]);
    }
    // 130000 claims threw RangeError from a spread in scanWindow; the grouping stays near-linear.
    const huge = Array.from({ length: 130_000 }, (_, k) => 20 + k);
    const start = performance.now();
    const r = verifyRoots('sin(x) = 2', 'x', set(huge, true), OPTS);
    const elapsed = performance.now() - start;
    expect(r.verdict).toBe('unverified');
    expect(elapsed).toBeLessThan(3000);
  });
});
```

  Fix round 5 (2026-11-17, Opus re-review of 6b35618; controller ruling 69). The ruling-59 test gains two rows that pin the cell certificate's guards (each reads checked with its guard deleted: `x^25 - 1.000000000025 + 17500000 - 17500000 = 0` {1.001} the no-claim guard, `x^25 - 1 + 17500000 - 17500000 = 0` {1.001} the end-holds-0 guard; both shown above). Ruling 69 narrows ruling 60's 1e-4 width to real claims whose group has no step-5 bracket (`claimedPositions(claim, brackets)` with `realGroups`), so `(x-1)*(x-1.00005) = 0` {1} reads refuted again (assertion restored above); the ruling-60 row stays unverified and the ruling-48 and `(x-1)*(x-1.0002)` rows stay refuted. Counts unchanged (73 and 250). RED against f0dcf2f: `Tests  1 failed | 72 passed (73)` (the restored assertion); the two guard rows pass at f0dcf2f and fail against their mutants.

  Fix round 6 (2026-11-17, controller review of 1918eae; controller ruling 70). Ruling 69 had removed a bracketed group's claims from the drop test, merged claims included, and a merged claim can sit up to h from its group's first claim, outside that claim's rung-0 bracket: `(x-1)*(x-1.0000000018) = 0` claimed {1, 1.0000000009} complete read refuted at 1.0000000018, which lies within h of the claim 1.0000000009. Every finite real claim now keeps its own h; the 1e-4 widening is withheld only from claims whose group owns a bracket; near-real non-real claims keep the 1e-4 widening (they have no group and so no bracket, the unbracketed rule). `findUnclaimedRoot` takes `readonly ClaimedPosition[]` (the D5 cap test passes `[{ at: 2, width: 2e-4 }]`, the width {2} had). One test is added after the ruling-60 test (the file then has 74, the `verify/` directory 251); it also pins a claim within h of two distinct claims, which joins the lower group:

```ts
  it('keeps every claim its own h in the unclaimed-root test, merged or bracketed (ruling 70)', () => {
    // 1.0000000009 merges into 1's group (1's rung-0 bracket isolates 1); the root 1.0000000018 is
    // within h of that merged claim, so it is claimed (3.6.1 step 6: "no claim within h").
    // A claim within h of two distinct claims joins the lower group; either way no root is unclaimed.
    // 2.9999999985 merges into 3's bracketed group; the root 2.99999999625 lies within h of it but
    // outside 3's own h: the merged claim keeps its own h, never 0 and never dropped.
    for (const [equation, roots] of [
      ['(x-1)*(x-1.0000000018) = 0', [1, 1.0000000009]],
      ['(x-1)*(x-1.0000000018) = 0', [1, 1.0000000018, 1.0000000009]],
      ['(x-1)*(x-1.0000000018) = 0', [1.0000000018, 1, 1.0000000009]],
      ['(x - 3)*(x - 2.99999999625) = 0', [3, 2.9999999985]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([...roots], true), OPTS);
      expect([roots, status(r, 'roots.sturmCount')]).not.toEqual([roots, 'fail']);
      expect([roots, r.verdict]).toEqual([roots, 'unverified']);
    }
  });
```

  RED against 1918eae: `Tests  1 failed | 73 passed (74)` ({1, 1.0000000009} reads `fail`). `(x-1)*(x-1.00005)` {1}, the ruling-48 row and `(x-1)*(x-1.0002)` {1} stay refuted; the ruling-60 row stays unverified.

  Fix round 7 (2026-11-17, Opus re-review of 484bf3f; tests only, no logic change). Three assertions pin the widths, each killing its mutant (count unchanged, 74 and 251): the ruling-70 test gains `(x - 3)*(x - 2.99999999625) = 0` {3, 2.9999999985} (unverified, never a sturmCount fail: fails when a bracketed group's merged claims are dropped or get width 0); the ruling-61 test gains `x^2 - 1 = 0` {1.00001 + 1e-17·i, −1} (unverified: fails when a near-real claim gets h instead of 1e-4); the ruling-48 test gains `(x-1)*(x-1.00005) = 0` {1, 1.0000000005} (refuted: fails when a merged claim's `ownerOf` is its own index or −1). The ruling-60 test is retitled "... of a claim whose group has no bracket (ruling 60)". All three blocks above show the final text.

  Row changes of fix round 4: no spec 3.6.1 Expected row and no S1 row of 2.1 changes verdict (all re-run green); the 29 calls of Task 11's `S1_FIXTURE_CALLS` and its four `MUST_REFUTE` rows keep their verdicts (re-run in scratch); Task 13's properties (a), (b), (d), (e) and (f) re-run exhaustively over their whole ranges hold. Task 12's first budget test changes: `roots.substitute` is now skipped `budget` (ruling 63), amended there. Two reviewer rows of ruling 62 stay checked as the ruling's formula reads them: `(x - 10^6)^2 + 1 = 0` claimed {1000000.4 + i, 1000000 − i} complete (r = 0.76) and {1000050 + i} some (r = 50) both lie within 1e-4·abs(z) = 100 of a root; the test pins them and the report names them to the controller.

  Step C amendment (2026-11-17, Step C1 of the S1 revision; revision rulings 36 to 38: what a Checked residual means). A residual pass has to locate a root. Rule (ii) of step 4 keeps every condition of contract 8 and adds two: (a) the point enclosure E(r) holds 0, and (b) unless E(r) lies within ±2^−1022 (with the no-underflow guard), with d = `hOf(r)` = 1e-9·max(1, abs(r)) (controller ruling 80; 1e-4·max(1, abs(r)) before it) and r ± d finite floats, the point enclosures of F at r − d and r + d are finite and exclude 0 with opposite signs, and F is certified continuous on [r − d, r + d] by rule (iii)'s cell certificate (`continuousOver`) (revision ruling 36; controller ruling 76 (refines revision ruling 36 (b)) replaced the first reading, "certified non-zero on each side, or a domain error there", which let a positive minimum below the enclosure width read Checked: `x^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0` at 0). A claim that fails (ii) can still pass by (iii); otherwise it is undecided; (iv) is unchanged. Step 3 applies (a) to every clean probe (no localization for an identity probe) and, after the window points, probes the 16 far abscissae ±10^k, k = 1, 2, 3, 4, 6, 9, 12, 15, under the same rules; they never count toward `MIN_CLEAN_SAMPLES`, and the param `far` names them (revision ruling 37). A non-real claim is a member only by certificate: n²·abs(G(z))² ≤ tol²·max(1, abs(z)²)·abs(G′(z))² with tol = `options.tolerance` ?? 1e-9 read as an exact rational, no quotient and no square root, every produced value capped at `STURM_MAX_BITS` (`too-large`); G′(z) = 0 at a non-root or a cap hit is undecided, and the complex Horner residual grants nothing (revision ruling 38). The 1e-4 zone of rulings 62 and 68 stays only as "near a root: not refuted, not counted as a missing root". Step 6's width, off-axis and disjointness comparisons are cross-multiplied (`DiskRadius` = {top, bottom}; ledger minor M5). M5 is not retired by this: re-derived by running, the disjointness products of `x^12 - 1 = 0` claimed complete at the cos/sin floats reach 4841 bits (n = 16: 6515; n = 19 to 24: 4161 to 9881), as the quotients did, so those rows stay skipped `too-large`; the single comparisons fit.

  Code, `poly.ts` (replaces the r²-quotient `RootDisk`, `diskOffAxis` and `disksDisjoint` of fix round 3; adds `diskWithin`):

```ts
/**
 * The squared radius of a root disk as the fraction r^2 = top / bottom, never divided out (revision
 * ruling 38, ledger minor M5): a single comparison (diskWithin, diskOffAxis) then multiplies one part
 * by the other side instead of building the reduced quotient. disksDisjoint still multiplies both
 * bottoms, as many bits as the quotients took, so M5 stays open for it. bottom > 0.
 */
export interface DiskRadius {
  readonly top: Rational;
  readonly bottom: Rational;
}

/** A root disk about a point (revision ruling 33): its squared radius, or why there is none. */
export type RootDisk =
  | ({ readonly kind: 'radius' } & DiskRadius)
  | { readonly kind: 'zero-derivative' }
  | { readonly kind: 'too-large' };

/** a·b, or null when the product has a numerator or denominator over maxBits bits. */
function capped(a: Rational, b: Rational, maxBits: number): Rational | null {
  const p = mul(a, b);
  return over(p, maxBits) ? null : p;
}

/**
 * A closed disk about z that holds at least one root of G, n = deg G (revision ruling 33), with
 * r^2 = top / bottom, top = n^2·abs(G(z))^2 and bottom = abs(G'(z))^2 (revision ruling 38: the
 * comparisons cross-multiply, so the quotient is never built). The bound: G'/G = Σ 1/(z − ζ) over the
 * n roots ζ of G with multiplicity, so abs(G'(z)/G(z)) <= n / min abs(z − ζ), that is
 * min abs(z − ζ) <= n·abs(G(z)) / abs(G'(z)). Exact rational arithmetic on squared magnitudes only (no
 * square root, no float). top = 0 and bottom = 1 (r = 0) when G(z) = 0 (z is a root);
 * `zero-derivative` when G(z) ≠ 0 and G'(z) = 0 (no bound); `too-large` as soon as a built numerator
 * or denominator is over maxBits bits.
 */
export function rootDisk(g: Dense, z: Gaussian, maxBits: number): RootDisk {
  const value = gaussianEval(g, z, maxBits);
  if (value === null) return { kind: 'too-large' };
  if (value.re.n === 0n && value.im.n === 0n) return { kind: 'radius', top: ZERO, bottom: ONE };
  const slope = gaussianEval(denseDerivative(g), z, maxBits);
  if (slope === null) return { kind: 'too-large' };
  const n = BigInt(Math.max(0, denseDegree(g)));
  const value2 = absSquared(value, maxBits);
  const bottom = absSquared(slope, maxBits);
  if (value2 === null || bottom === null) return { kind: 'too-large' };
  if (bottom.n === 0n) return { kind: 'zero-derivative' };
  const top = capped(rat(n * n), value2, maxBits);
  return top === null ? { kind: 'too-large' } : { kind: 'radius', top, bottom };
}

/**
 * True when the disk's radius is within the relative bound sqrt(scale2)·max(1, abs(z)): r^2 <=
 * scale2·max(1, abs(z)^2), compared as top <= scale2·max(1, abs(z)^2)·bottom (revision ruling 38; no
 * quotient, no square root). Step 4 reads scale2 = tol^2 (membership), step 6 reads 1e-8 (the step-5
 * ladder's top relative width, controller ruling 62). Null when a built numerator or denominator is
 * over maxBits bits.
 */
export function diskWithin(
  z: Gaussian,
  disk: DiskRadius,
  scale2: Rational,
  maxBits: number,
): boolean | null {
  const abs2 = absSquared(z, maxBits);
  if (abs2 === null) return null;
  const bound = capped(scale2, cmp(abs2, ONE) > 0 ? abs2 : ONE, maxBits);
  const reach = bound === null ? null : capped(bound, disk.bottom, maxBits);
  return reach === null ? null : cmp(disk.top, reach) <= 0;
}

/**
 * True when the closed disk about z misses the real axis: Im(z)^2 > r^2, strictly, compared as
 * Im(z)^2·bottom > top (revision ruling 33, cross-multiplied by revision ruling 38; a disk that touches
 * the axis certifies nothing). Null when a built numerator or denominator is over maxBits bits.
 */
export function diskOffAxis(z: Gaussian, disk: DiskRadius, maxBits: number): boolean | null {
  const im2 = capped(z.im, z.im, maxBits);
  const height = im2 === null ? null : capped(im2, disk.bottom, maxBits);
  return height === null ? null : cmp(height, disk.top) > 0;
}

/**
 * True when the closed disks about a and b are certified disjoint: abs(a − b)^2 > 2·(ra^2 + rb^2),
 * strictly (revision ruling 33), compared cross-multiplied by revision ruling 38 as
 * abs(a − b)^2·bottom_a·bottom_b > 2·(top_a·bottom_b + top_b·bottom_a). Sufficient, as
 * (ra + rb)^2 <= 2·(ra^2 + rb^2) gives abs(a − b) > ra + rb. Null when a built numerator or
 * denominator is over maxBits bits.
 */
export function disksDisjoint(
  a: Gaussian,
  da: DiskRadius,
  b: Gaussian,
  db: DiskRadius,
  maxBits: number,
): boolean | null {
  const d = { re: sub(a.re, b.re), im: sub(a.im, b.im) };
  if (over(d.re, maxBits) || over(d.im, maxBits)) return null;
  const gap = absSquared(d, maxBits);
  const bottoms = capped(da.bottom, db.bottom, maxBits);
  const left = gap === null || bottoms === null ? null : capped(gap, bottoms, maxBits);
  const ta = capped(da.top, db.bottom, maxBits);
  const tb = capped(db.top, da.bottom, maxBits);
  if (left === null || ta === null || tb === null) return null;
  const sum = add(ta, tb);
  const reach = over(sum, maxBits) ? null : capped(rat(2n), sum, maxBits);
  return reach === null ? null : cmp(left, reach) > 0;
}
```

  Code, `roots.ts`: rule (ii)'s shared pass and its localization (`decideReal` (ii) now reads `const e = withinPassTol(ctx, v, r); if (e !== null && (withinSlack(e) || localized(ctx, r))) return PASS;`):

```ts
/**
 * The shared part of rule (ii) and step 3's pass (revision ruling 30, controller ruling 35, revision
 * ruling 36 (a)): abs(F(x)) within the pass tolerance passTol(x) = tol * T(x), no floor; the point
 * enclosure E of F at x finite, inside [-passTol, passTol], so the true residual at the float x is
 * within it, not only the rounded one (`2*(x + 10^20 - 10^20)` at 5000 rounds to 0), and holding 0
 * (revision ruling 36 (a): a residual certified away from 0 is no zero, however small against the
 * term scale: `sin(x) + 10^9 = 10^9` at 0.5); and no operation of F underflowed at x. A non-finite
 * passTol (the term sum overflowed) is no evidence: Infinity would admit every residual. The
 * enclosure bound has a slack of 2^-1022 (controller ruling 38): evalInterval widens an exact 0 by a
 * few subnormal ulps, and at an exact root F = T = 0 makes passTol 0 (`x^2 = 0` at 0). Returns E when
 * every condition holds, else null; rule (ii) adds the localization of revision ruling 36 (b).
 */
function withinPassTol(ctx: RootsContext, v: number, x: number): Interval | null {
  const passTol = tolOf(ctx) * ctx.termScale(x);
  if (!Number.isFinite(passTol) || Math.abs(v) > passTol) return null;
  const e = evalInterval(ctx.F, pointAt(ctx, x));
  return isFiniteInterval(e) &&
    Math.max(Math.abs(e.lo), Math.abs(e.hi)) <= passTol + MIN_NORMAL &&
    holdsZero(e) &&
    !underflowsAnywhere(ctx.F, pointAt(ctx, x))
    ? e
    : null;
}

/**
 * The localization of rule (ii) (revision ruling 36 (b), refined by controller rulings 76 and 80): a
 * pass at r locates a root only through a certified sign change of a continuous F within d = h(r) =
 * 1e-9·max(1, abs(r)), the width of rule (iii) and of a non-real claim's membership radius (the 1e-4
 * zone only keeps a claim from being refuted: `sin(x) + 10^11 - 10^11 = 0` at 1e-5 changes sign
 * across +-1e-4 and is no root): r - d and r + d are finite floats, the point
 * enclosures of F there are finite and exclude 0 with opposite signs, and F is certified continuous
 * on [r - d, r + d] (continuousOver, the cell certificate of rule (iii)). Same-sign sides locate
 * nothing (`x^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0` at 0 has a positive minimum below its enclosure
 * width), and a domain-edge side gives no sign (`sqrt(x) + 10^-18 + 0.1 - 0.1 = 0` at 0). A residual
 * that is small only against cancelling terms, or zero only because the floats cannot see F
 * (`sin(x) + 10^20 - 10^20 = 0`, `tanh(x) = 1` at 25.8), stays unsigned beside r too.
 */
function localized(ctx: RootsContext, r: number): boolean {
  const d = hOf(r);
  const lo = r - d;
  const hi = r + d;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return false;
  const below = evalInterval(ctx.F, pointAt(ctx, lo));
  const above = evalInterval(ctx.F, pointAt(ctx, hi));
  if (!isFiniteInterval(below) || !isFiniteInterval(above)) return false;
  const signChange = (below.hi < 0 && above.lo > 0) || (below.lo > 0 && above.hi < 0);
  return signChange && continuousOver(ctx, lo, hi);
}

/**
 * Step 3's pass at a clean probe x: withinPassTol, and the point enclosure within the absolute
 * tolerance tol·min(1, T(x)) (controller ruling 81). An all-reals claim has no localization, so a
 * residual small only against large cancelling terms locates nothing: `sin(x) + 10^40 - 10^40 = 0`
 * rounds to 0 at every probe with an enclosure of about ±6e24, within 1e-9·T = 2e31. The slack of
 * 2^-1022 is controller ruling 38's.
 */
function identityPass(ctx: RootsContext, v: number, x: number): boolean {
  const e = withinPassTol(ctx, v, x);
  const cap = tolOf(ctx) * Math.min(1, ctx.termScale(x));
  return e !== null && Math.max(Math.abs(e.lo), Math.abs(e.hi)) <= cap + MIN_NORMAL;
}

/** E lies within the exact-zero slack [-2^-1022, 2^-1022] (controller ruling 38). */
const withinSlack = (e: Interval): boolean =>
  Math.max(Math.abs(e.lo), Math.abs(e.hi)) <= MIN_NORMAL;
```

  Step 3 with the far abscissae:

```ts
/**
 * Revision ruling 37: the fixed far abscissae +-10^k, k = 1, 2, 3, 4, 6, 9, 12, 15, that step 3 probes
 * besides its seeded window points (`abs(x-100) + x - 100 = 0` holds on [-5, 5] and fails at 1000).
 * They never count toward MIN_CLEAN_SAMPLES.
 */
const FAR_EXPONENTS = [1, 2, 3, 4, 6, 9, 12, 15] as const;
const FAR_PROBES: readonly number[] = FAR_EXPONENTS.flatMap((k) => [10 ** k, -(10 ** k)]);

/** The range line's name for the far probes (P5, P9: a plain string). */
const FAR_PARAM = FAR_EXPONENTS.map((k) => `±10^${k}`).join(', ');

/** Step 3: F vanishes at every clean probe point of the window and at every clean far probe. */
const allRealsProbeStep: RootsStep = {
  id: 'roots.allRealsProbe',
  obligations: ['roots.identity'],
  strength: 'numeric',
  applies: (ctx) => ctx.claim.kind === 'allReals',
  skipParams: (ctx) => {
    const [lo, hi] = probeWindow(ctx);
    return {
      samples: 0,
      lo: formatNumber(lo),
      hi: formatNumber(hi),
      far: FAR_PARAM,
      ...toleranceParam(ctx),
    };
  },
  run(ctx) {
    const window = probeWindow(ctx);
    const lo = formatNumber(window[0]);
    const hi = formatNumber(window[1]);
    const tolerance = toleranceParam(ctx);
    const points = probePoints(
      { variables: [ctx.variable], count: ctx.options.samples ?? DEFAULT_SAMPLES, window },
      ctx.seed,
      allRealsProbeStep.id,
    );
    let clean = 0;
    let exceeded = false;
    /** One probe under step 3's rules: a fail, or null after counting a clean window probe. */
    const probe = (x: number, inWindow: boolean): CheckOutcome | null => {
      const v = ctx.f(x);
      const fail = (actual: string): CheckOutcome =>
        failed(
          allRealsProbeStep,
          { samples: clean, lo, hi, far: FAR_PARAM, ...tolerance, x: formatNumber(x), actual },
          { kind: 'point', at: { [ctx.variable]: x }, expected: '0', actual },
          clean,
        );
      if (!Number.isFinite(v)) {
        const cause = nonFiniteCause(ctx.F, pointAt(ctx, x));
        // 'overflow' and 'unresolved' are non-structural: the point is dropped
        return cause === 'domain' || cause === 'pole' ? fail('undefined') : null;
      }
      // Controller ruling 79: a certified non-zero fails at any finite magnitude, before the
      // cleanliness drop (`10^9*abs(x-100) + 10^9*x - 10^11` is 1.8e12 at 1000); only a non-finite
      // value is dropped. A clean window probe still counts before its fail, as it always did.
      const cleanValue = isClean(v);
      if (cleanValue && inWindow) clean++;
      if (
        Math.abs(v) > 1e3 * resScale(ctx, x) &&
        excludesZero(evalInterval(ctx.F, pointAt(ctx, x)))
      ) {
        return fail(formatNumber(v));
      }
      if (!cleanValue) return null;
      if (!identityPass(ctx, v, x)) exceeded = true;
      return null;
    };
    for (const point of points) {
      const failure = probe(point[ctx.variable] ?? Number.NaN, true);
      if (failure !== null) return failure;
    }
    for (const x of FAR_PROBES) {
      const failure = probe(x, false);
      if (failure !== null) return failure;
    }
    const params = { samples: clean, lo, hi, far: FAR_PARAM, ...tolerance };
    if (clean < MIN_CLEAN_SAMPLES)
      return skipped(allRealsProbeStep, params, 'insufficient-samples', clean);
    if (exceeded || containsFunction(ctx.F, NON_ANALYTIC)) {
      return skipped(allRealsProbeStep, params, 'inconclusive', clean);
    }
    return passed(allRealsProbeStep, params, clean);
  },
};
```

  Step 4's decisions, `decideComplex` and the step's tally (`withinLadder` is gone; `complexHorner` is read again by `floatAdmits`, the pre-filter of Step C fix round 3):

```ts
type Decision =
  | { readonly kind: 'pass' }
  | { readonly kind: 'undecided'; readonly reason: 'inconclusive' | 'too-large' }
  | { readonly kind: 'fail'; readonly actual: string };

const PASS: Decision = { kind: 'pass' };
const UNDECIDED: Decision = { kind: 'undecided', reason: 'inconclusive' };
/** Undecided because an exact value passed STURM_MAX_BITS (revision ruling 38, controller ruling 54). */
const TOO_LARGE: Decision = { kind: 'undecided', reason: 'too-large' };

/** Step 4 rules (i) to (v) for a finite real claim r. */
function decideReal(ctx: RootsContext, r: number): Decision {
  const v = ctx.f(r);
  if (!Number.isFinite(v)) {
    // (i) Structural only with a domain error or a proved pole (ruling 31).
    const cause = nonFiniteCause(ctx.F, pointAt(ctx, r));
    return cause === 'domain' || cause === 'pole'
      ? { kind: 'fail', actual: 'undefined' }
      : UNDECIDED;
  }
  // (ii) The residual passes (withinPassTol, its enclosure holding 0: revision ruling 36 (a)) and
  // locates a root: an enclosure within the exact-zero slack, or a certified sign change of a
  // continuous F across [r - h, r + h] (revision ruling 36 (b), controller rulings 76 and 80). A
  // claim that misses it can still pass by (iii).
  const e = withinPassTol(ctx, v, r);
  if (e !== null && (withinSlack(e) || localized(ctx, r))) return PASS;
  // (iii) A certified sign change within h on both sides (the point enclosures at r - h and r + h
  // exclude 0 with opposite signs, controller ruling 58: a float sign change can be rounding noise),
  // with abs(F) growing away from r, over a cell [r - 4h, r + 4h] on which F is certified continuous
  // (controller ruling 34).
  const h = 1e-9 * Math.max(1, Math.abs(r));
  const below = ctx.f(r - h);
  const above = ctx.f(r + h);
  const eb = evalInterval(ctx.F, pointAt(ctx, r - h));
  const ea = evalInterval(ctx.F, pointAt(ctx, r + h));
  if (
    Number.isFinite(below) &&
    Number.isFinite(above) &&
    ((eb.hi < 0 && ea.lo > 0) || (eb.lo > 0 && ea.hi < 0)) &&
    Math.max(Math.abs(below), Math.abs(above)) <=
      Math.min(Math.abs(ctx.f(r - 4 * h)), Math.abs(ctx.f(r + 4 * h))) &&
    continuousOver(ctx, r - 4 * h, r + 4 * h)
  ) {
    return PASS;
  }
  // (iv) Refute when abs(F(r)) is above 1e3 times the residual scale, the point enclosure excludes
  // 0, and the enclosure over the cell [r - h, r + h] excludes 0 (controller ruling 36) or is
  // unbounded with F finite at both r - h and r + h and largest in absolute value at r (rulings 39
  // and 41). An unbounded cell enclosure does not prove a pole: interval dependency overestimates
  // too. A domain edge leaves one end undefined (`sqrt(x - 1) = 0` at 1 + 1e-11), and dependency
  // with a root nearby leaves F smaller at r than at an end; both stay undecided. The float nearest
  // pi/2 for tan peaks at 1.6e16 against about 6e8 at the ends and is refuted.
  if (Math.abs(v) > 1e3 * resScale(ctx, r) && excludesZero(evalInterval(ctx.F, pointAt(ctx, r)))) {
    const near = evalInterval(ctx.F, {
      vars: { [ctx.variable]: { lo: r - h, hi: r + h } },
      angleUnit: ctx.angleUnit,
    });
    const peaksAtClaim =
      !isFiniteInterval(near) &&
      Number.isFinite(below) &&
      Number.isFinite(above) &&
      Math.abs(v) > Math.max(Math.abs(below), Math.abs(above));
    if (excludesZero(near) || peaksAtClaim) {
      return { kind: 'fail', actual: formatNumber(v) };
    }
  }
  return UNDECIDED; // (v)
}

/**
 * Step 4 for a non-real claim z with F polynomial (revision ruling 38): a member only by certificate.
 * The root disk of z about the square-free part G (rootDisk, shared with step 6) has radius
 * r(z) <= tol·max(1, abs(z)), tol = options.tolerance ?? 1e-9 (controller ruling 37) read as its exact
 * rational, compared cross-multiplied on squared magnitudes (diskWithin with scale2 = tol^2: no
 * quotient, no square root, every built value capped at STURM_MAX_BITS). A float residual is no
 * evidence: the complex Horner residual of `(x-10^6)^2 + 1` at 1000000.4 + i passed against a term
 * sum of 4e12. A zero derivative at a non-root (`zero-derivative`), a disk wider than the radius
 * (even inside the 1e-4 zone of a root, which only keeps a claim from being refuted or counted as a
 * missing root) and a part with no exact reading are undecided; a value over the cap is undecided
 * `too-large`. Never a fail.
 */
function decideComplex(squareFree: Dense | null, re: number, im: number, tol: number): Decision {
  const z = { re: exactRational(re), im: exactRational(im) };
  const t = exactRational(tol);
  if (squareFree === null || z.re === null || z.im === null || t === null) return UNDECIDED;
  const at = { re: z.re, im: z.im };
  const disk = rootDisk(squareFree, at, STURM_MAX_BITS);
  if (disk.kind === 'too-large') return TOO_LARGE;
  if (disk.kind !== 'radius') return UNDECIDED;
  const scale2 = mul(t, t);
  const member = diskWithin(at, disk, scale2, STURM_MAX_BITS);
  return member === null ? TOO_LARGE : member ? PASS : UNDECIDED;
}

/** 1e-8 = (1e-4)^2, the squared top relative half-width of the step-5 ladder. */
const LADDER_TOP_SQUARED = rat(1n, 100_000_000n);

/** Step 4: substitute each claimed root. */
const substituteStep: RootsStep = {
  id: 'roots.substitute',
  obligations: ['roots.members'],
  strength: 'numeric',
  applies: (ctx) => ctx.claim.kind === 'set',
  skipParams: (ctx) => ({ count: claimValues(ctx.claim).length, ...toleranceParam(ctx) }),
  run(ctx) {
    const values = claimValues(ctx.claim);
    const line = substituteStep.skipParams(ctx);
    if (values.length === 0) return skipped(substituteStep, line, 'unsupported');
    const { dense } = ctx;
    if (dense === null && values.some(isComplexValue)) {
      return skipped(
        substituteStep,
        line,
        ctx.polyReason === 'too-large' ? 'too-large' : 'unsupported',
      );
    }
    let inconclusive = false;
    let tooLarge = false;
    for (const v of values) {
      const { re, im } = asParts(v);
      if (!Number.isFinite(re) || !Number.isFinite(im)) {
        inconclusive = true; // roots.finite already failed it
        continue;
      }
      // Controller ruling 83 (a): the exact disk of a non-real claim is the costly part (about 15 ms
      // at degree 24), so the budget clock is read before each one; an exhausted budget skips the
      // check `budget`, which only lowers the verdict (P6).
      const admitted = im !== 0 && dense !== null && floatAdmits(dense, re, im, tolOf(ctx));
      if (admitted && ctx.exhausted()) return skipped(substituteStep, line, 'budget');
      const decision =
        im === 0
          ? decideReal(ctx, re)
          : admitted
            ? decideComplex(ctx.squareFree(), re, im, tolOf(ctx))
            : UNDECIDED;
      if (decision.kind === 'fail') {
        return failed(
          substituteStep,
          { ...line, x: formatNumber(re), actual: decision.actual },
          {
            kind: 'point',
            at: { [ctx.variable]: re },
            expected: '0',
            actual: decision.actual,
          },
        );
      }
      if (decision.kind === 'undecided') {
        if (decision.reason === 'too-large') tooLarge = true;
        else inconclusive = true;
      }
    }
    // An undecided claim reads `inconclusive`. `too-large` only when every undecided claim hit the cap
    // and every claim is non-real, so nothing here computed in floats (contract 7: precision.float64
    // follows a check that ran).
    if (inconclusive || (tooLarge && !values.every(isComplexValue))) {
      return skipped(substituteStep, line, 'inconclusive');
    }
    return tooLarge ? skipped(substituteStep, line, 'too-large') : passed(substituteStep, line);
  },
};
```

  Step 6's cover with the cross-multiplied kernels:

```ts
/**
 * Revision ruling 33: the non-real claims cover every non-real root of G (the square-free part, of
 * degree D0, with N distinct real roots) when their root disks (rootDisk, controller ruling 54) are each
 * certified off the real axis, are pairwise certified disjoint, and number D0 - N: each disk then holds
 * its own non-real root, and there are D0 - N of them. `inconclusive` for a count other than D0 - N (a
 * count below may hide a disk holding two roots; a count above cannot happen; the count is checked
 * before any disk is built), a zero derivative, a disk wider than the step-5 ladder's top relative
 * width (diskWithin at 1e-8 = (1e-4)^2, controller ruling 62: a far claim's disk can be certified off
 * the axis and disjoint while it names no root to 1e-4), or a failed off-axis or disjointness test (an
 * overlap does not prove two claims are one root); `too-large` as soon as a built value exceeds
 * STURM_MAX_BITS. Every comparison is cross-multiplied on the disk's top and bottom (revision ruling
 * 38, ledger minor M5: no r^2 quotient, whose bit growth lost `x^n - 1` at the cos/sin floats). Never
 * a fail.
 */
function complexCover(
  g: Dense,
  points: readonly Gaussian[],
  nonRealRoots: number,
): 'certified' | 'inconclusive' | 'too-large' {
  if (points.length !== nonRealRoots) return 'inconclusive';
  const disks: { readonly z: Gaussian; readonly disk: DiskRadius }[] = [];
  for (const z of points) {
    const disk = rootDisk(g, z, STURM_MAX_BITS);
    if (disk.kind !== 'radius') return disk.kind === 'too-large' ? 'too-large' : 'inconclusive';
    const width = diskWithin(z, disk, LADDER_TOP_SQUARED, STURM_MAX_BITS);
    if (width === null) return 'too-large';
    if (!width) return 'inconclusive';
    const off = diskOffAxis(z, disk, STURM_MAX_BITS);
    if (off === null) return 'too-large';
    if (!off) return 'inconclusive';
    for (const other of disks) {
      const apart = disksDisjoint(z, disk, other.z, other.disk, STURM_MAX_BITS);
      if (apart === null) return 'too-large';
      if (!apart) return 'inconclusive';
    }
    disks.push({ z, disk });
  }
  return 'certified';
}
```

  Tests appended to `poly.test.ts` (2 tests; the fix-round-3 `rootDisk` expectations become `{ kind: 'radius', top: rat(0n), bottom: rat(1n) }` at i and `{ kind: 'radius', top: rat(36n), bottom: rat(16n) }` at 2i, and its off-axis and disjointness test passes each former r² as `r2(q)` = `{ top: q, bottom: rat(1n) }`, every truth value unchanged):

```ts
describe('cross-multiplied disk predicates (revision ruling 38, ledger minor M5)', () => {
  const z = (re: Rational, im: Rational): Gaussian => ({ re, im });
  const i = z(rat(0n), rat(1n));

  it('admits a disk exactly at the membership radius and refuses one a 2^-60 ratio beyond it', () => {
    // G = x^2 + 1 at 2i: top = n^2 abs(G)^2 = 4 * 9, bottom = abs(G')^2 = 16 (r^2 = 9/4, never divided).
    const two = z(rat(0n), rat(2n));
    const disk = rootDisk(D('x^2 + 1'), two, STURM_MAX_BITS);
    expect(disk).toEqual({ kind: 'radius', top: rat(36n), bottom: rat(16n) });
    if (disk.kind !== 'radius') throw new Error('x^2 + 1 has a disk about 2i');
    // r^2 <= scale2 * max(1, abs(z)^2) read as top <= scale2 * 4 * bottom: 36 <= (9/16) * 4 * 16.
    expect(diskWithin(two, disk, rat(9n, 16n), STURM_MAX_BITS)).toBe(true);
    expect(diskWithin(two, disk, rat(9n * 2n ** 60n - 1n, 16n * 2n ** 60n), STURM_MAX_BITS)).toBe(
      false,
    );
    // Inside the unit disk max(1, abs(z)^2) is 1: about i/2, G = 3/4 and G' = i, so r^2 = 4 * 9/16 / 1.
    const half = z(rat(0n), rat(1n, 2n));
    const inner = rootDisk(D('x^2 + 1'), half, STURM_MAX_BITS);
    if (inner.kind !== 'radius') throw new Error('x^2 + 1 has a disk about i/2');
    expect(diskWithin(half, inner, rat(9n, 4n), STURM_MAX_BITS)).toBe(true);
    expect(diskWithin(half, inner, rat(9n * 2n ** 60n - 1n, 4n * 2n ** 60n), STURM_MAX_BITS)).toBe(
      false,
    );
    // An exact root has top 0 and passes at any scale; a built value over the cap is null.
    const root = rootDisk(D('x^2 + 1'), i, STURM_MAX_BITS);
    if (root.kind !== 'radius') throw new Error('i is a root of x^2 + 1');
    expect(diskWithin(i, root, rat(1n, 10n ** 30n), STURM_MAX_BITS)).toBe(true);
    expect(diskWithin(z(rat(0n), rat(1000n)), { top: rat(1n), bottom: rat(1n) }, rat(1n), 8)).toBe(
      null,
    );
  });

  it('decides off-axis without the quotient top / bottom; disjointness needs the products (M5)', () => {
    // Each part fits in 40 bits; the quotient r^2 = top / bottom needs 73-bit parts, so a 64-bit cap
    // on r^2 lost this disk before the comparisons were cross-multiplied.
    const disk = { top: rat(3n ** 24n, 2n ** 39n + 1n), bottom: rat(5n ** 16n, 2n ** 38n + 5n) };
    for (const part of [disk.top.n, disk.top.d, disk.bottom.n, disk.bottom.d]) {
      expect(bitLength(part)).toBeLessThanOrEqual(40);
    }
    const quotient = div(disk.top, disk.bottom);
    expect(quotient !== null && Math.max(bitLength(quotient.n), bitLength(quotient.d))).toBe(73);
    // r^2 = 0.925: Im(i)^2 * bottom > top, so the disk about i misses the axis, while about i/2 it
    // reaches it. Both are decided under the 64-bit cap.
    expect(diskOffAxis(i, disk, 64)).toBe(true);
    expect(diskOffAxis(z(rat(0n), rat(1n, 2n)), disk, 64)).toBe(false);
    // Disjointness multiplies two bottoms (77 bits here), as many bits as the old sum of two
    // quotients: under 64 bits it stops (null), and with room the disks about 0 and 2 are disjoint
    // (4 * bottom^2 > 2 * (top * bottom + top * bottom)) while those about 0 and 1 are not certified.
    const zero = z(rat(0n), rat(0n));
    expect(disksDisjoint(zero, disk, z(rat(2n), rat(0n)), disk, 64)).toBeNull();
    expect(disksDisjoint(zero, disk, z(rat(2n), rat(0n)), disk, 160)).toBe(true);
    expect(disksDisjoint(zero, disk, z(rat(1n), rat(0n)), disk, 160)).toBe(false);
    // The same answers with no cap: the cap only stops the work, never flips an answer.
    expect(diskOffAxis(i, disk, Number.POSITIVE_INFINITY)).toBe(true);
    expect(disksDisjoint(zero, disk, z(rat(2n), rat(0n)), disk, Number.POSITIVE_INFINITY)).toBe(
      true,
    );
  });
});
```

  Tests appended to `roots.test.ts` (6 tests; `import { witnessReproduces } from './fixtures/receipts';` is added):

```ts
describe('verifyRoots: a Checked residual locates a root (revision rulings 36 to 38)', () => {
  type Value = number | { real: number; imag: number };
  const c = (real: number, imag: number): Value => ({ real, imag });
  const ALL_REALS: RootsClaim = { kind: 'allReals' };

  it('never checks a residual that is small only against cancelling terms, or zero only in floats (revision ruling 36)', () => {
    // solve() reads tanh(x) = 1 as 17 claims from 25.8 to 2.4e8, a some set; tanh(x) < 1 for every
    // real x, so the equation has no solution, yet F rounds to 0 at every claim.
    const tanh = rootsClaimFromSolveResult(solve('tanh(x) = 1', 'x'));
    expect(tanh.kind).toBe('set');
    const rows: ReadonlyArray<readonly [string, RootsClaim]> = [
      ['sin(x) + 10^9 = 10^9', set([0.5], false)], // abs(F) = 0.48 <= 1e-9*T = 2, enclosure away from 0
      ['tanh(x) = 1', tanh],
      ['x^25 - 1.000000000025 + 17500000 - 17500000 = 0', set([0.999], true)], // abs(F) = 0.025 <= 0.035
      ['sin(x) + 10^20 - 10^20 = 0', set([0.5], false)], // F = 0 in floats at every x near the claim
      ['sin(x) + 10^20 - 10^20 = 0', set([3], false)],
    ];
    for (const [equation, claim] of rows) {
      const r = verifyRoots(equation, 'x', claim, OPTS);
      expect([equation, r.claim, r.verdict]).toEqual([equation, r.claim, 'unverified']);
      expect([equation, r.claim, status(r, 'roots.substitute')]).not.toEqual([
        equation,
        r.claim,
        'pass',
      ]);
    }
  });

  it('keeps exact roots and simple float roots checked or better (revision ruling 36)', () => {
    // Controller ruling 76: `cos(x) = 1` at 0 (a double root) has an enclosure [-2.2e-16, 5e-324],
    // wider than the slack, and F < 0 on both sides of 0 +- 1e-4: no sign change, and cos(1e-9)
    // rounds to 1, so rule (iii) has none either. It now reads unverified (recorded, not forced).
    const even = verifyRoots('cos(x) = 1', 'x', set([0], false), OPTS);
    expect([even.verdict, reason(even, 'roots.substitute')]).toEqual([
      'unverified',
      'inconclusive',
    ]);
    for (const [equation, root] of [
      ['x - sin(x) = 0', 0], // a triple root at 0: F = 0 and the enclosure is within the slack
      ['x^2 = 2', Math.SQRT2],
      ['sin(x) = 0', 0],
      ['sin(x) = 0', Math.PI], // abs(F) = 1.2e-16 with an enclosure away from 0: rule (iii) passes it
    ] as const) {
      const r = verifyRoots(equation, 'x', set([root], false), OPTS);
      expect([equation, root, status(r, 'roots.substitute')]).toEqual([equation, root, 'pass']);
      expect([equation, root, r.verdict === 'checked' || r.verdict === 'proved']).toEqual([
        equation,
        root,
        true,
      ]);
    }
  });

  it('passes an allReals probe only when its enclosure holds 0 (revision ruling 36)', () => {
    // F = -10^-3 at every probe: within 1e-9*T = 2, far below the 1e3 bar, and certified non-zero.
    const r = verifyRoots('sin(x) + 10^9 - sin(x) = 10^9 + 10^-3', 'x', ALL_REALS, OPTS);
    expect(reason(r, 'roots.identicallyZero')).toBe('unsupported');
    expect(reason(r, 'roots.allRealsProbe')).toBe('inconclusive');
    expect(r.verdict).toBe('unverified');
  });

  it('probes the 16 far abscissae +-10^k besides the window, and names them (revision ruling 37)', () => {
    const FAR = '±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15';
    // The solutions are x <= 100; every window probe lies in [-5, 5]. At 1000, F = 1800 against a
    // 1e3 bar of 1e3 * 1e-9 * T(1000) = 0.002, and the enclosure of F excludes 0.
    const equation = 'abs(x-100) + x - 100 = 0';
    const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
    expect(r.verdict).toBe('refuted');
    expect(witness(r, 'roots.allRealsProbe')).toEqual({
      kind: 'point',
      at: { x: 1000 },
      expected: '0',
      actual: '1800',
    });
    const probe = check(r, 'roots.allRealsProbe');
    expect(probe?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: FAR,
      x: '1000',
      actual: '1800',
    });
    expect(probe !== undefined && witnessReproduces(equation, 'x', ALL_REALS, probe)).toBe(true);
    // True identities keep their verdicts with the far probes.
    const square = verifyRoots('(x+1)^2 = x^2 + 2x + 1', 'x', ALL_REALS, OPTS);
    expect([square.verdict, status(square, 'roots.identicallyZero')]).toEqual(['proved', 'pass']);
    // Controller ruling 81: the enclosures at 10^12 and 10^15 exceed the absolute tolerance.
    expect(reason(square, 'roots.allRealsProbe')).toBe('inconclusive');
    const pythagoras = verifyRoots('sin(x)^2 + cos(x)^2 = 1', 'x', ALL_REALS, OPTS);
    expect([pythagoras.verdict, status(pythagoras, 'roots.allRealsProbe')]).toEqual([
      'checked',
      'pass',
    ]);
    // The far probes do not count toward the clean samples; the params name them.
    expect(check(pythagoras, 'roots.allRealsProbe')?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: FAR,
    });
  });

  it('reads a non-real polynomial claim as a member only by its certified disk radius (revision ruling 38)', () => {
    // The float Horner residual at 1000000.4 + i passed against a term scale of 4e12; its disk has
    // r = 0.76, above 1e-9 * abs(z) = 0.001. Never refuted: there is no complex fail route.
    const far = verifyRoots(
      '(x - 10^6)^2 + 1 = 0',
      'x',
      set([c(1000000.4, 1), c(1000000, -1)], true),
      OPTS,
    );
    expect([far.verdict, reason(far, 'roots.substitute')]).toEqual(['unverified', 'inconclusive']);
    expect(far.checks.some((k) => k.status === 'fail')).toBe(false);
    const unit = verifyRoots('x^2 + 1 = 0', 'x', set([c(0, 1), c(0, -1)], true), OPTS);
    expect([unit.verdict, status(unit, 'roots.substitute')]).toEqual(['checked', 'pass']);
    const solved = rootsClaimFromSolveResult(solve('x^2 + 10^-10 = 0', 'x'));
    const small = verifyRoots('x^2 + 10^-10 = 0', 'x', solved, OPTS);
    expect([small.verdict, status(small, 'roots.substitute')]).toEqual(['checked', 'pass']);
    // 1e-6 + i is 1e-6 from the root i: inside the 1e-4 zone (its disk, r = 2e-6, certifies the
    // count), outside the membership radius 1e-9. Undecided, so unverified, and never refuted.
    const zone = verifyRoots('x^2 + 1 = 0', 'x', set([c(1e-6, 1), c(0, -1)], true), OPTS);
    expect([zone.verdict, reason(zone, 'roots.substitute')]).toEqual([
      'unverified',
      'inconclusive',
    ]);
    expect(status(zone, 'roots.sturmCount')).toBe('pass');
    expect(zone.checks.some((k) => k.status === 'fail')).toBe(false);
  });

  it('keeps x^12 - 1 complete at the cos/sin floats unverified: the cross-multiplied products still pass 4096 bits (ledger minor M5 stays open)', () => {
    // Re-derived on 2026-11-17: each claim's membership fits (top up to 2541 bits, bottom 2336), but
    // the disjointness products reach 4841 bits (abs(z_j - z_k)^2 * bottom_j * bottom_k), so step 6 is
    // skipped too-large, as before the cross-multiplication. Never refuted.
    const unity = (n: number): Value[] =>
      Array.from({ length: n }, (_, k) =>
        k === 0
          ? 1
          : n % 2 === 0 && k === n / 2
            ? -1
            : c(Math.cos((2 * Math.PI * k) / n), Math.sin((2 * Math.PI * k) / n)),
      );
    const r = verifyRoots('x^12 - 1 = 0', 'x', set(unity(12), true), OPTS);
    expect([r.verdict, status(r, 'roots.substitute'), reason(r, 'roots.sturmCount')]).toEqual([
      'unverified',
      'pass',
      'too-large',
    ]);
    // Where the products fit (x^11 - 1: up to 2283 bits), the same certificate reads checked.
    const eleven = verifyRoots('x^11 - 1 = 0', 'x', set(unity(11), true), OPTS);
    expect([eleven.verdict, status(eleven, 'roots.sturmCount')]).toEqual(['checked', 'pass']);
  });
});

describe('verifyRoots: localization needs a certified sign change (controller ruling 76)', () => {
  it('never checks a positive minimum below the enclosure width, nor a domain-edge side', () => {
    for (const equation of [
      'x^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0',
      'x^2 + 10^-18 + 0.1*exp(0*x) - 0.1 = 0',
      'sin(x)^2 + 10^-18 + 0.1*cos(x)^0 - 0.1 = 0', // no real root at all
      'sqrt(x) + 10^-18 + 0.1 - 0.1 = 0', // positive on its whole domain; the side 0 - 1e-4 is a domain error
    ]) {
      const r = verifyRoots(equation, 'x', set([0], false), OPTS);
      expect([equation, status(r, 'roots.substitute')]).not.toEqual([equation, 'pass']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
  });

  it('leaves a true even-multiplicity root unverified when its enclosure is wider than the slack', () => {
    // sin(x - 1)^2 has a double root at 1; F rounds to 0 with an enclosure about 1e-16 wide and is
    // positive on both sides, so neither (ii) nor (iii) locates it (the cost ruling 76 accepts).
    const r = verifyRoots('sin(x - 1)^2 + 0.5 - 0.5 = 0', 'x', set([1], false), OPTS);
    expect([r.verdict, reason(r, 'roots.substitute')]).toEqual(['unverified', 'inconclusive']);
  });

  it('leaves a simple root unverified where the floats cannot sign F within h (controller ruling 80)', () => {
    // Beside 10^8 the float spacing is 1.5e-8: at 0 +- 1e-9 F rounds to 0, so neither rule (iii) nor
    // the localization of rule (ii), both at h since controller ruling 80, has a sign (at +-1e-4 it
    // had one, and read checked).
    const r = verifyRoots('sin(x) + 10^8 - 10^8 = 0', 'x', set([0], false), OPTS);
    expect([r.verdict, reason(r, 'roots.substitute')]).toEqual(['unverified', 'inconclusive']);
  });
});

describe('verifyRoots: the step C review (controller rulings 79 to 84)', () => {
  const ALL_REALS: RootsClaim = { kind: 'allReals' };
  const c = (real: number, imag: number) => ({ real, imag });

  it('fails an allReals probe on a certified non-zero at any finite magnitude (ruling 79)', () => {
    // At 1000 F = 1.8e12 and 9e14: above the 1e12 cleanliness bound, certified non-zero all the same.
    for (const equation of [
      '10^9*abs(x-100) + 10^9*x - 10^11 = 0',
      'abs(x-100)^5 + (x-100)*abs(x-100)^4 = 0',
    ]) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      const probe = check(r, 'roots.allRealsProbe');
      expect([equation, r.verdict, probe?.status]).toEqual([equation, 'refuted', 'fail']);
      expect([
        equation,
        probe !== undefined && witnessReproduces(equation, 'x', ALL_REALS, probe),
      ]).toEqual([equation, true]);
    }
  });

  it('localizes rule (ii) within h, not within the 1e-4 zone (ruling 80)', () => {
    // Each claim is certified off its root by the same F without the cancelling terms.
    expect(verifyRoots('sin(x) = 0', 'x', set([0.00001], false), OPTS).verdict).toBe('refuted');
    for (const [equation, root] of [
      ['sin(x) + 10^11 - 10^11 = 0', 0.00001],
      ['abs(x) - 1000000 + 10^17 - 10^17 = 0', 1000010],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([root], false), OPTS);
      expect([equation, status(r, 'roots.substitute')]).not.toEqual([equation, 'pass']);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
    }
  });

  it('passes an allReals probe only within an absolute tolerance too (ruling 81)', () => {
    for (const equation of ['sin(x) + 10^40 - 10^40 = 0', 'x + 10^40*cos(x)^0 - 10^40 = 0']) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, status(r, 'roots.allRealsProbe')]).not.toEqual([equation, 'pass']);
      expect([equation, r.verdict]).not.toEqual([equation, 'checked']);
    }
    expect(verifyRoots('sin(x)^2 + cos(x)^2 = 1', 'x', ALL_REALS, OPTS).verdict).toBe('checked');
    // exp(-x-30) = 0 stays never checked; controller ruling 79 refutes it at -100 (exp(70)).
    expect(verifyRoots('exp(-x-30) = 0', 'x', ALL_REALS, OPTS).verdict).toBe('refuted');
  });

  it('records true identities the far abscissae leave unverified (ruling 82)', () => {
    // Interval trig is wide at 10^12 and 10^15; exp underflows at -10^3 and below.
    for (const equation of ['sin(2*x) = 2*sin(x)*cos(x)', 'exp(x)^2 = exp(2*x)']) {
      const r = verifyRoots(equation, 'x', ALL_REALS, OPTS);
      expect([equation, r.verdict, reason(r, 'roots.allRealsProbe')]).toEqual([
        equation,
        'unverified',
        'inconclusive',
      ]);
    }
  });

  it('refuses a far non-real claim by the float residual without its exact disk (ruling 83 (b))', () => {
    // 1024 points on the unit circle, none a root of x^24 - 1: each is refused by the float
    // pre-filter, so no exact disk is built (they took about 20 s by exact disks alone).
    const circle = Array.from({ length: 1024 }, (_, k) =>
      c(Math.cos(2.399963 * k + 0.1), Math.sin(2.399963 * k + 0.1)),
    );
    const r = verifyRoots('x^24 - 1 = 0', 'x', set(circle, false), OPTS);
    expect([r.verdict, reason(r, 'roots.substitute')]).toEqual(['unverified', 'inconclusive']);
    expect(verifyRoots('x^2 + 1 = 0', 'x', set([c(0, 1), c(0, -1)], true), OPTS).verdict).toBe(
      'checked',
    );
  });

  it('skips the non-real membership step on budget between claims (ruling 83 (a))', () => {
    // 1024 claims at the cos/sin floats of the 24th roots of unity: each passes the float pre-filter
    // and needs a degree-24 exact disk (about 15 ms each, 15 s in all). The clock runs out once step 4
    // has started (readings: entry, the roots.finite gate, the roots.substitute gate, then one per
    // claim), so step 4 stops at its first claim instead of overrunning the budget; without the
    // per-claim reading this test runs past vitest's timeout.
    const roots = Array.from({ length: 1024 }, (_, k) =>
      c(Math.cos((Math.PI * (k % 24)) / 12), Math.sin((Math.PI * (k % 24)) / 12)),
    );
    let calls = 0;
    const now = (): number => (calls++ < 3 ? 0 : 1000);
    const r = verifyRoots('x^24 - 1 = 0', 'x', set(roots, false), { now, budgetMs: 40 });
    expect([r.verdict, reason(r, 'roots.substitute')]).toEqual(['unverified', 'budget']);
  });

  it('lets a non-real claim in the 1e-4 zone of a real root cover it in the drop test (ruling 84)', () => {
    for (const [equation, claim] of [
      ['x - 1 = 0', [c(1, 1e-6)]],
      ['x^2 - 2 = 0', [c(Math.SQRT2, 1e-7), -Math.SQRT2]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set(claim, true), OPTS);
      expect([equation, r.verdict]).not.toEqual([equation, 'refuted']);
    }
    expect(verifyRoots('x - 1 = 0', 'x', set([c(1, 0.01)], true), OPTS).verdict).toBe('refuted');
  });
});
```

  Existing tests changed by the rulings (final text): the step-3 identity row gains `far` (revision ruling 37); the ruling-30/32 test is retitled and `x^2 = 0` claimed 1e-200·i moves from unverified to checked (revision ruling 38: the exact disk of G = x has r = 1e-200; controller ruling 22's float reading no longer applies); the tolerance test's probe params gain `far`; the ruling-62 rows `(x - 10^6)^2 + 1 = 0` {1000000.4 + i, 1000000 − i} complete and {1000050 + i} some move from checked to unverified (revision ruling 38); the ruling-63 rows {1.001} and {2} now skip `roots.substitute` `inconclusive` (revision ruling 36 (a): their enclosures exclude 0), and, since controller ruling 76, `x^2 = 2` at its float root carries the re-emission (proved without a budget; `x^2 + 0.1 - 0.1 + 10^-18 = 0` {0}, which carried it in the first round, no longer passes step 4 and is still refuted by step 5); the checked-or-better test pins `cos(x) = 1` {0} as unverified (controller ruling 76: no sign change about its double root, recorded, not forced).

```ts

  it('proves 2x - 2x = 0 claimed allReals by identicallyZero', () => {
    const r = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(r.verdict).toBe('proved');
    expect(status(r, 'roots.identicallyZero')).toBe('pass');
    // Controller ruling 81: at 10^15 the enclosure of 2x - 2x is about ±0.5, beyond the absolute
    // tolerance 1e-9, so the probe is no evidence; the exact step proves the claim.
    expect(reason(r, 'roots.allRealsProbe')).toBe('inconclusive');
    // Revision ruling 37: the range line also names the far abscissae.
    expect(check(r, 'roots.allRealsProbe')?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: '±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15',
    });
  });

  it('passes rule (ii) on no zero reached by underflow, and decides a non-real claim exactly (rulings 30, 32, controller ruling 22, revision ruling 38)', () => {
    const real = verifyRoots('exp(-1000*x^2) + 1 = 1', 'x', set([1], false), OPTS); // F = 0, T = 2
    expect(real.verdict).toBe('unverified');
    expect(reason(real, 'roots.substitute')).toBe('inconclusive');
    // Revision ruling 38: no float underflows in the exact disk. About 1e-200i the disk of G = x has
    // r = 1e-200, within 1e-9 * max(1, abs(z)), so the claim is a member (controller ruling 22 read
    // it unverified when the float Horner value and term sum underflowed to 0).
    const complex = verifyRoots('x^2 = 0', 'x', set([{ real: 0, imag: 1e-200 }], false), OPTS);
    expect(complex.verdict).toBe('checked');
    expect(status(complex, 'roots.substitute')).toBe('pass');
    // Ruling 32 named these for overflowing float evaluations (`x^2 + 1` at 1e200 + 1e200i, and the
    // coefficient 2^1100 of `(2^55)^20*x^2 + (2^55)^20`); revision ruling 38 reads them exactly, and
    // each disk is far wider than 1e-9 * max(1, abs(z)) (r about 1.4e200 and 1.6), so neither passes.
    for (const [equation, z] of [
      ['x^2 + 1 = 0', { real: 1e200, imag: 1e200 }],
      ['(2^55)^20*x^2 + (2^55)^20 = 0', { real: 1, imag: 1 }],
    ] as const) {
      const overflow = verifyRoots(equation, 'x', set([z], false), OPTS);
      expect([equation, overflow.verdict]).toEqual([equation, 'unverified']);
      expect(reason(overflow, 'roots.substitute')).toBe('inconclusive');
    }
    // Ruling 37 (M4): a term sum that overflows to Infinity is no pass tolerance (F = 5 at 1). F is
    // exactly the constant 5, so Task 10's exact isolation finds no root near 1 and refutes.
    const sumOverflow = verifyRoots('1.7e308*x - 1.7e308*x + 5 = 0', 'x', set([1], false), OPTS);
    expect(reason(sumOverflow, 'roots.substitute')).toBe('inconclusive');
    expect(sumOverflow.verdict).toBe('refuted');
    expect(status(sumOverflow, 'roots.exactIsolation')).toBe('fail');
  });

  it('skips every check as unsupported when the tolerance is not a finite positive number at most 1e-6, or the domain is not a finite window (rulings 32, 37)', () => {
    for (const tolerance of [Number.NaN, 0, -1e-9, Number.POSITIVE_INFINITY, 1e-5]) {
      const r = verifyRoots('x^2 = 1', 'x', set([1, -1], true), { ...OPTS, tolerance });
      expect(r.verdict).toBe('unverified');
      expect(r.checks.every((c) => c.status === 'skipped' && c.reason === 'unsupported')).toBe(
        true,
      );
      expect(check(r, 'roots.finite')?.params).toEqual({ count: 2 });
    }
    const loose = verifyRoots('x^2 = 1', 'x', set([1, -1], true), { ...OPTS, tolerance: 1e-6 });
    expect(status(loose, 'roots.substitute')).toBe('pass');
    // Ruling 37 (M5): a given tolerance is shown on the checks it governs.
    expect(check(loose, 'roots.substitute')?.params).toEqual({ count: 2, tolerance: '0.000001' });
    const probe = verifyRoots(
      '2x - 2x = 0',
      'x',
      { kind: 'allReals' },
      { ...OPTS, tolerance: 1e-6 },
    );
    expect(check(probe, 'roots.allRealsProbe')?.params).toEqual({
      samples: 24,
      lo: '-5',
      hi: '5',
      far: '±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15',
      tolerance: '0.000001',
    });
    // Ruling 37 (M6): the complex pass uses the given tolerance (revision ruling 38: the disk about
    // 1e-7 + i has r = 2e-7, outside 1e-9 and inside 1e-6).
    const near = set([{ real: 1e-7, imag: 1 }], false);
    expect(reason(verifyRoots('x^2 + 1 = 0', 'x', near, OPTS), 'roots.substitute')).toBe(
      'inconclusive',
    );
    expect(
      status(
        verifyRoots('x^2 + 1 = 0', 'x', near, { ...OPTS, tolerance: 1e-6 }),
        'roots.substitute',
      ),
    ).toBe('pass');
    // Ruling 37 (M8): the probe window must be finite with lo < hi and a finite width.
    for (const domain of [
      [-1.7e308, 1.7e308],
      [1, 0],
      [Number.NaN, 1],
      [0, Number.POSITIVE_INFINITY],
    ] as const) {
      const r = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, { ...OPTS, domain });
      expect([domain, r.verdict]).toEqual([domain, 'unverified']);
      expect(r.checks.every((c) => c.status === 'skipped' && c.reason === 'unsupported')).toBe(
        true,
      );
    }
  });

  it('needs a non-real root disk within the ladder top 1e-4 relative (ruling 62)', () => {
    // The disk of 3.5 + i about G = (x-3)^2 + 1 has r^2 = 0.85, above 1e-8 * abs(z)^2 = 1.3e-7.
    for (const [equation, roots] of [
      ['((x-3)^2+1)^6 = 0', [c(3.5, 1), c(3.5, -1)]],
      ['((x-10)^2+1)^4 = 0', [c(10.5, 1), c(10, -1)]],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([...roots], true), OPTS);
      expect([equation, reason(r, 'roots.substitute')]).toEqual([equation, 'inconclusive']);
      expect([equation, reason(r, 'roots.sturmCount')]).toEqual([equation, 'inconclusive']);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
    // Ruling 62's width is relative to abs(z): about 1e6 + i it is 100, and these disks are inside it
    // (r = 0.76 about 1000000.4 + i; r = 50 about 1000050 + i), so they are near a root (not refuted,
    // not a missing root). Revision ruling 38: membership needs r <= 1e-9 * abs(z) = 0.001, so step 4
    // leaves both undecided and they read unverified.
    expect(verdictOf('(x - 10^6)^2 + 1 = 0', set([c(1000000.4, 1), c(1000000, -1)], true))).toBe(
      'unverified',
    );
    expect(verdictOf('(x - 10^6)^2 + 1 = 0', set([c(1000050, 1)], false))).toBe('unverified');
  });

  it('re-emits a numeric pass whose obligation lost its exact check to the budget (ruling 63)', () => {
    expect(verdictOf('x^3 - 3*x^2 + 3*x - 1 = 0', set([1.001], false))).toBe('refuted');
    // Revision ruling 36 (a): x^3 - 3x^2 + 3x - 1 at 1.001 (F = 1e-9 <= 1e-9 * T) and x + 10^9 at 2
    // (F = 1 <= 2) have enclosures away from 0, so step 4 no longer passes them: skipped
    // `inconclusive`, nothing to re-emit. Controller ruling 76: x^2 + 0.1 - 0.1 + 10^-18 at 0 (F = 1e-8
    // at +-1e-4 on both sides, no sign change) no longer passes rule (ii) either; step 5 still refutes
    // it. A real numeric pass now locates a root within 1e-4 relative, so the re-emission is pinned on
    // x^2 = 2 at its float root (a certified sign change across +-1.4e-4), whose exact check lost to
    // the budget.
    expect(verdictOf('x^2 + 0.1 - 0.1 + 10^-18 = 0', set([0], false))).toBe('refuted');
    for (const [equation, root, substitute] of [
      ['x^3 - 3*x^2 + 3*x - 1 = 0', 1.001, 'inconclusive'],
      ['x + 10^9 = 10^9 + 1', 2, 'inconclusive'],
      ['x^2 + 0.1 - 0.1 + 10^-18 = 0', 0, 'inconclusive'],
      ['x^2 = 2', Math.SQRT2, 'budget'],
    ] as const) {
      let calls = 0;
      const now = (): number => (calls++ < 3 ? 0 : 1000); // the budget runs out before step 5
      const r = verifyRoots(equation, 'x', set([root], false), { now, budgetMs: 40 });
      expect([equation, reason(r, 'roots.exactIsolation')]).toEqual([equation, 'budget']);
      expect([equation, reason(r, 'roots.substitute')]).toEqual([equation, substitute]);
      expect([equation, r.verdict]).toEqual([equation, 'unverified']);
    }
    expect(verdictOf('x^2 = 2', set([Math.SQRT2], false))).toBe('proved');
  });

```

  Step C fix round 2 (2026-11-17, the Step C2 soundness review; controller rulings 79 to 84). (79) Step 3 fails a probe, window or far, whose finite F exceeds the 1e3 bar with a point enclosure that excludes 0, before the 1e12 cleanliness drop; only a non-finite value is dropped (`10^9*abs(x-100) + 10^9*x - 10^11 = 0` allReals is refuted at 1000, and so is `exp(-x-30) = 0` allReals at −100, F = exp(70), which read unverified; `exp(abs(x-100)) - exp(100-x) = 0` and `abs(x - 10^16) + x - 10^16 = 0` stay checked as accepted limitations (they read Unverified under controller ruling 81; see fix round 3)). (80) Rule (ii)'s localization runs at d = h(r) = 1e-9·max(1, abs(r)), not 1e-4 (`sin(x) + 10^8 - 10^8 = 0` {0} drops to unverified). (81) A clean all-reals probe also needs its enclosure within ±(tol·min(1, T(x)) + 2^−1022) (`identityPass`); true identities with large terms lose the probe's pass (`2x - 2x = 0` and `(x+1)^2 = x^2 + 2x + 1` keep proved by `roots.identicallyZero`). (82) No code change: `sin(2*x) = 2*sin(x)*cos(x)` and `exp(x)^2 = exp(2*x)` allReals are pinned unverified. (83) Step 4 reads the budget clock before each non-real claim's exact disk (`RootsContext.exhausted`) and refuses, without the disk, a claim whose float complex Horner residual is not finite or exceeds 1e-6 of the term sum (`floatAdmits`; fix round 3 replaces that bound by the mean-value bound of controller ruling 86); 1024 claims of `x^24 - 1 = 0` went from 20 s to 5 ms. (84) In step 6's drop test a non-real claim with abs(Im z) ≤ w(z) = 1e-4·max(1, abs(z)) stands for Re z with width w(z); the Task 11 re-check (`claimedPositions` in `fixtures/receipts.ts`) uses the same width, so it stays at least as strict.

```ts
/**
 * Step 3's pass at a clean probe x: withinPassTol, and the point enclosure within the absolute
 * tolerance tol·min(1, T(x)) (controller ruling 81). An all-reals claim has no localization, so a
 * residual small only against large cancelling terms locates nothing: `sin(x) + 10^40 - 10^40 = 0`
 * rounds to 0 at every probe with an enclosure of about ±6e24, within 1e-9·T = 2e31. The slack of
 * 2^-1022 is controller ruling 38's.
 */
function identityPass(ctx: RootsContext, v: number, x: number): boolean {
  const e = withinPassTol(ctx, v, x);
  const cap = tolOf(ctx) * Math.min(1, ctx.termScale(x));
  return e !== null && Math.max(Math.abs(e.lo), Math.abs(e.hi)) <= cap + MIN_NORMAL;
}


/**
 * The positions rule 2's drop test reads (the fail path only). Every finite real claim r, merged or
 * not, claims h(r) (3.6.1 step 6: "no claim within h"; controller ruling 70: a merged claim can sit up
 * to h from its group's first claim, outside that claim's rung-0 bracket); a claim whose group has no
 * step-5 bracket claims the ladder's top half-width 1e-4·max(1, abs(r)) instead (controller ruling 60:
 * close roots can merge into one group without a bracket), which a bracketed group never gets
 * (controller ruling 69: a claim certified to isolate its own root never stands for a second root).
 * The real part of every finite non-real claim z with abs(Im z) <= h(Re z), a real root claimed with a
 * negligible imaginary part (controller ruling 61), has no group and so no bracket, and claims the
 * ladder's top half-width like any unbracketed claim. R, the brackets and every pass rule still read
 * the real claims alone.
 */
function claimedPositions(
  claim: RootsClaim,
  brackets: ReadonlyMap<number, Bracket>,
): readonly ClaimedPosition[] {
  const { ownerOf } = realGroups(claim);
  return claimValues(claim).flatMap((v, index) => {
    const { re, im } = asParts(v);
    if (!Number.isFinite(re) || !Number.isFinite(im)) return [];
    if (im === 0) {
      const bracketed = brackets.has(ownerOf[index] ?? -1);
      return [{ at: re, width: bracketed ? hOf(re) : ladderTop(re) }];
    }
    if (Math.abs(im) <= hOf(re)) return [{ at: re, width: ladderTop(re) }];
    // Controller ruling 84: a claim in the 1e-4 zone of a real root, w(z) = 1e-4·max(1, abs(z)), is
    // near it, so it is not counted as missing (revision ruling 38: "for real and non-real claims
    // alike"). The drop test only, never a pass.
    const w = ladderTop(Math.hypot(re, im));
    return Math.abs(im) <= w ? [{ at: re, width: w }] : [];
  });
}

// fixtures/receipts.ts
const claimedPositions = (claim: RootsClaim): { at: number; width: number }[] =>
  claimedValues(claim)
    .filter((p) => Number.isFinite(p.re) && Number.isFinite(p.im))
    .flatMap((p) => {
      // The ladder top about abs(z), never narrower than about Re z: a real claim, a claim within h
      // of the axis (ruling 61) and a non-real claim in the 1e-4 zone (controller ruling 84) alike.
      const width = ladderTop(Math.hypot(p.re, p.im));
      return Math.abs(p.im) <= Math.max(h(p.re), width) ? [{ at: p.re, width }] : [];
    });

// roots.timing.test.ts (appended inside its describe)
  it('decides 1024 far non-real claims of x^24 - 1 and of a degree-60 polynomial under 1000 ms each (controller ruling 83)', () => {
    // The float pre-filter refuses each claim without its exact disk (about 15 ms each at degree 24;
    // 20 s and 220 s in all before ruling 83). The budget clock is injected and never runs out.
    const circle = Array.from({ length: 1024 }, (_, k) => ({
      value: { real: Math.cos(2.399963 * k + 0.1), imag: Math.sin(2.399963 * k + 0.1) },
    }));
    const claim = { kind: 'set', roots: circle, complete: false } as const;
    for (const equation of ['x^24 - 1 = 0', 'x^60 + 3*x^31 - 7*x^17 + x - 1/3 = 0']) {
      const start = performance.now();
      const r = verifyRoots(equation, 'x', claim, { now: () => 0 });
      const elapsed = performance.now() - start;
      expect([equation, r.verdict, elapsed < 1000]).toEqual([equation, 'unverified', true]);
    }
  });
```

  Changed assertions of fix round 2: `2x - 2x = 0` and `(x+1)^2 = x^2 + 2x + 1` allReals: `roots.allRealsProbe` pass → skipped `inconclusive` (81); `exp(-x-30) = 0` allReals unverified → refuted (79), in `roots.test.ts` (two tests) and in `S1_FIXTURE_CALLS` ("no floor for a probe (2.1 row 42)"); `sin(x) + 10^8 - 10^8 = 0` {0} checked → unverified, its test retitled (80). Row changes against 5dd5b29 over every `verifyRoots` call of the `verify/` suite: 2 verdicts move (those two); 154 calls keep their verdict while a check moves (146 + 4 proved near-multiple-root claims, `roots.substitute` pass → `inconclusive`; 4 proved identities, `roots.allRealsProbe` pass → `inconclusive`). Counts: `roots.test.ts` 90, `roots.timing.test.ts` 2, the `verify/` directory 390.
  Step C fix round 3 (2026-11-17, re-review round 2 findings N1 to N3; controller ruling 86). The pre-filter refuses only above the mean-value bound B(z) = 1e3·ρ·D(abs(z) + ρ) + 64·2^−52·(term sum), ρ = tol·max(1, abs(z)), D(s) = Σ i·abs(aᵢ)·s^(i−1) (`floatAdmits`, now taking tol), which never refuses a member, except when the float term sum or the bound is not finite (|z| around 10^15 or more at degree 21 and above), which refuses by design; the rounding allowance 64·2^-52 of the term sum is measured (worst 2.16·2^-53 over 60,167 roots up to degree 60), not proved beyond degree about 22; the 1e-6·term-sum bound refused members near the origin. The new `floatAdmits` and the test appended to `roots.test.ts`:

```ts
/**
 * A float pre-filter that can only refuse (controller ruling 83 (b), with the bound of controller
 * ruling 86). With rho = tol·max(1, abs(z)), the membership radius, a non-real z is undecided without
 * its exact disk when its float complex Horner residual abs(F(z)) exceeds
 *   B(z) = 1e3·rho·D(abs(z) + rho) + 64·2^-52·Σ abs(a_i)·abs(z)^i,  D(s) = Σ i·abs(a_i)·s^(i-1),
 * or when the residual or B is not finite. It never refuses a member, except when the float term sum or B
 * is not finite (|z| around 1e15 or more at degree 21 and above), which refuses by design; the rounding
 * allowance is measured (worst 2.16·2^-53 over 60,167 roots up to degree 60), not proved beyond degree
 * about 22. A root ζ within rho of z gives
 * abs(F(z)) = abs(F(z) - F(ζ)) <= rho·max over the disk of abs(F') <= rho·D(abs(z) + rho), and the
 * factor 1e3 and the rounding term absorb the float error of computing the residual, D and B. (The
 * 1e-6·term-sum bound of ruling 83 refused members near the origin, `x^2 = 0` at 1e-9·i, because
 * the radius keeps an absolute floor while the term sum shrinks with abs(z).)
 */
function floatAdmits(dense: Dense, re: number, im: number, tol: number): boolean {
  const w = complexHorner(dense, { re, im });
  const modulus = Math.hypot(re, im);
  const rho = tol * Math.max(1, modulus);
  const reach = modulus + rho;
  let terms = 0;
  let slope = 0;
  dense.forEach((a, i) => {
    const size = Math.abs(toNumber(a));
    terms += size * modulus ** i;
    if (i > 0) slope += i * size * reach ** (i - 1);
  });
  const bound = 1e3 * rho * slope + 64 * Number.EPSILON * terms;
  const residual = Math.hypot(w.re, w.im);
  return Number.isFinite(residual) && Number.isFinite(bound) && residual <= bound;
}

describe('verifyRoots: a pre-filter that never refuses a member (controller ruling 86)', () => {
  it('admits members near the origin, whose residual is tiny against a tiny term sum', () => {
    // Each exact disk lies within the membership radius 1e-9·max(1, abs(z)); the 1e-6 term-sum
    // filter of ruling 83 (b) refused them, while the mean-value bound admits them.
    for (const [equation, z] of [
      ['x^2 = 0', { real: 0, imag: 1e-9 }],
      ['x^20 = 0', { real: 0, imag: 5e-10 }],
      ['x^2 + 10^-12 = 0', { real: 4e-10, imag: 1e-6 }],
    ] as const) {
      const r = verifyRoots(equation, 'x', set([z], false), OPTS);
      expect([equation, r.verdict, status(r, 'roots.substitute')]).toEqual([
        equation,
        'checked',
        'pass',
      ]);
    }
  });
});
```

  No verdict of the `verify/` suite moves against aa6312f (3385 calls re-run); the three rows above move from unverified to checked; the 1024-claim cases keep their verdicts (30 to 60 ms). Recorded by ruling 81 and revision ruling 37 together: an identity reads Unverified when the point enclosure of F at some far abscissa (±10^k) exceeds the absolute tolerance of controller ruling 81 (1e-9·min(1, T)); x encloses to about ±0.125 at 10^15 and x^2 to about ±1e14 there, so identities whose enclosures stay tight at the far abscissae (`exp(x)*exp(-x) = 1`, `abs(x) - abs(-x) = 0`, `log(exp(x)) = x`) stay checked, while `sqrt(x^2) = abs(x)`, `x*sin(x)^2 + x*cos(x)^2 = x`, `sqrt(x^2+1)^2 = x^2+1`, `abs(x*2) = 2*abs(x)` and the listed trig/exp identities read Unverified (re-run 2026-11-17, each `roots.allRealsProbe` skipped `inconclusive`): `sqrt(x^2) = abs(x)`, `abs(x)^2 = x^2`, `cbrt(x)^3 = x`, `sqrt(x^4) = x^2`, `cosh(x) - sinh(x) = exp(-x)`, `exp(log(x^2+1)) = x^2 + 1`, `cosh(x)^2 - sinh(x)^2 = 1`, `10^40*(sin(x)^2 + cos(x)^2 - 1) = 0` (their enclosures at the far abscissae exceed the absolute tolerance of controller ruling 81), and `sin(2*x) = 2*sin(x)*cos(x)`, `cos(x)^2 - sin(x)^2 = cos(2*x)`, `sin(x + pi) = -sin(x)`, `tan(atan(x)) = x` (interval trig is wide at 10^12 and 10^15), `exp(x)^2 = exp(2*x)`, `sqrt(exp(x)) = exp(x/2)` (exp underflows at −10^3 and below); bounded identities such as `sin(x)^2 + cos(x)^2 = 1` stay checked. Routed to the S3/S4 identity slices: their identity probes must decide large-magnitude points by an exact or symbolic route; the float far probes cannot. `exp(abs(x-100)) - exp(100-x) = 0` and `abs(x - 10^16) + x - 10^16 = 0` allReals read unverified (ruling 81 closed their false Checked). Counts: `roots.test.ts` 91, the `verify/` directory 391.

  Step C fix round 1 (2026-11-17, controller rulings 76 and 77). Localization needs a certified sign change of a continuous F (ruling 76, above); the domain-edge alternative is removed. Three tests are added (above). Re-run over every `verifyRoots` call of the `verify/` suite against the first round (33935d3): one verdict moves, `cos(x) = 1` {0} checked → unverified; 371 calls keep their verdict while `roots.substitute` moves from pass to skipped `inconclusive` (342 proved and 28 refuted calls whose claims are even-multiplicity or exact roots with an enclosure wider than the slack, decided by steps 5 and 6, and one budget row). Ruling 77 records that `x^2 = 0` {1e-200·i} reading checked is revision ruling 38 as written. Counts: `roots.test.ts` 83, the `verify/` directory 382.

  Row changes of the Step C amendment (re-run on 2026-11-17 over every `verifyRoots` call of the `verify/` suite, 3347 calls at the base 6cc9de6 against 3363 after, and over the 3.6.1 and 2.1 rows): 4 calls change verdict, all pinned above (`x^2 = 0` {1e-200·i} unverified → checked; `exp(x + 10^20 - 10^20) = 1` allReals unverified → refuted, by the far abscissa −10^6 (2.1 row 45, whose test asserts only "never checked"); the two ruling-62 rows checked → unverified). 194 calls change a check but not the verdict: `roots.substitute` pass → skipped `inconclusive` for perturbed or near-duplicate claims that were already unverified or refuted (191 in the corpus and property files, 3 in `roots.test.ts`), budget → inconclusive for the two ruling-63 rows, and inconclusive → `too-large` for `x^2 + 1 = 0` {1e-300 + i, 1.0000000001i}. Spec 3.6.1 moves `x^4 + 5x^2 + 4 = 0` {i, 1.0000000015i, 2i, −2i} (step 4 now skipped `inconclusive`; verdict unverified as before). Task 11's `S1_FIXTURE_CALLS` and `MUST_REFUTE` rows, Task 12's budget and determinism tests and Task 13's properties (a) to (f) and corpus guard keep their verdicts and counts.

- [ ] **Step 4: Verify and commit.** From the repository root:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/roots.test.ts`
  Expected: PASS (exit 0), `Tests  91 passed (91)` since the Step C amendment and its fix rounds 1 to 3 (6 + 3 + 7 + 1 tests; the whole `verify/` directory then shows 16 files and 391 tests, `poly.test.ts` 46, `roots.timing.test.ts` 2). Before it: `Tests  74 passed (74)` (26 from Task 9, 22 here, 7 from fix round 1, 1 from fix round 2, 8 from fix round 3: 5, then 3 pinning the count, cap and zero-derivative paths, 9 from fix round 4, 1 from fix round 6); the whole `verify/` directory (`src/verify`) shows 8 files and 251 tests (fix round 3 adds 5 to `poly.test.ts`, and its pinning round adds the two exact-not-float boundary assertions to one of them; fix round 4 adds 2 to `poly.test.ts`).
  Run: `pnpm.exe --filter @nextcalc/math-engine exec tsc -b`
  Expected: exit 0, no output.
  Run: `pnpm.exe exec biome format --write packages/math-engine/src/verify/roots.ts packages/math-engine/src/verify/roots.test.ts`, then `pnpm.exe exec biome ci --error-on-warnings packages/math-engine/src/verify`
  Expected: exit 0, `Checked <n> files in <t>ms. No fixes applied.`

```bash
git add packages/math-engine/src/verify/roots.ts packages/math-engine/src/verify/roots.test.ts
git commit -F - <<'MSG'
feat(math-engine): certify roots by exact isolation, Sturm counts and sign scans

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 11: Fixtures, must-refute rows, the P1 witness sweep and plain params

**Files:**
- Create: `packages/math-engine/src/verify/fixtures/audit-2026-11-16.ts`, `packages/math-engine/src/verify/fixtures/receipts.ts`, `packages/math-engine/src/verify/fixtures/must-refute.test.ts`, `packages/math-engine/src/verify/params.test.ts`
- Modify: `packages/math-engine/src/verify/verdict.test.ts` (append the P1 sweep)

**Tier:** integration

**Interfaces:**
- Consumes: Task 9 and 10 (`verifyRoots`, `readEquation`, `RootsClaim`, `RootClaim`; the witness rules of Task 10 steps 6 and 7: U, h(r) and the claim exclusion of a bracket); Task 6 (`evalInterval`, `excludesZero`, `nonFiniteCause`, whose `'unresolved'` from Step A2 is non-structural, so a structural witness reproduces only on `'domain'` or an exactly proved `'pole'`); Task 7 (`polyFromAst`, `polyEval`, `univariate`); Task 8 (`sturmSequence`, `countRealRoots`, `polyGcd`, `denseDivide`, `denseDerivative`, `denseDegree`); Task 2 (`rationalFromNumber`, `exactRational`); Task 1 types (`CheckId`, `Operation`, `CheckOutcome`, `Receipt`, `Verdict`).
- Produces (used by Task 12 and by Plans 3 and 4, which append rows to both arrays; not exported from the `verify/index.ts` barrel, so nothing outside `packages/math-engine/src/verify/` imports it; Task 15's `glyph-coverage.test.ts` builds its own receipts with `verifyRoots` from `@nextcalc/math-engine/verify`):

```ts
// fixtures/audit-2026-11-16.ts (6.1, verbatim interface)
export interface MustRefute {
  readonly id: string;
  readonly operation: Operation;
  readonly args: Readonly<Record<string, string | number>>;
  readonly claim: unknown;
  readonly decidingCheck: CheckId;
}
export const MUST_REFUTE: readonly MustRefute[];
// fixtures/receipts.ts
export interface FixtureCall {
  readonly name: string;
  readonly equation: string;
  readonly variable: string;
  readonly claim: RootsClaim;
  readonly verdict: Verdict;
}
export const S1_FIXTURE_CALLS: readonly FixtureCall[];
export function s1FixtureReceipts(): ReadonlyArray<{ readonly call: FixtureCall; readonly receipt: Receipt }>;
export function isRootsClaim(value: unknown): value is RootsClaim;
export function witnessReproduces(equation: string, variable: string, claim: RootsClaim, check: CheckOutcome): boolean;
```

`witnessReproduces` takes the claim because a witness is only valid against it (Task 1 `Witness`: a `bracket` holds a root "and no claim does"; Task 10 step 6 rule 1: a `value` witness's `actual` is U, the number of pairwise different claimed values). A bracket that holds a claimed root, or a value witness whose `actual` is not U, does not reproduce.

`fixtures/receipts.ts` and `fixtures/audit-2026-11-16.ts` are not test files, so the import fence (Task 12) applies to them: they import only `verify/` files (the fence would also allow `../../parser/parser` and `../../parser/ast`, which they do not need: `readEquation` from `../roots` does the parsing). Like every non-test file under `src/`, they are compiled by `packages/math-engine/tsconfig.src.json` (`lib: ESNext, WebWorker`, `types: []`), so they use no Node global.

- [ ] **Step 1: The fixture data.** Create `packages/math-engine/src/verify/fixtures/audit-2026-11-16.ts`:

```ts
/**
 * Wrong outputs the 2026-11-16 audit reproduced, kept as data so they stay meaningful after the fix
 * wave repairs the producers (spec 6.1). S3 and S4 append rows.
 */
import type { CheckId, Operation } from '../types';

export interface MustRefute {
  readonly id: string; // the audit finding id
  readonly operation: Operation;
  readonly args: Readonly<Record<string, string | number>>;
  readonly claim: unknown; // the wrong output the audit reproduced, in the verifier's claim shape
  readonly decidingCheck: CheckId;
}

export const MUST_REFUTE: readonly MustRefute[] = [
  {
    id: 'me-core-01',
    operation: 'solve',
    args: { equation: 'x^3 - 3x^2 + 2x = 0', variable: 'x' },
    claim: { kind: 'allReals' },
    decidingCheck: 'roots.identicallyZero',
  },
  {
    id: 'me-core-01',
    operation: 'solve',
    args: { equation: 'sin(pi*x) = 0', variable: 'x' },
    claim: { kind: 'allReals' },
    decidingCheck: 'roots.allRealsProbe',
  },
  {
    id: 'me-core-02',
    operation: 'solve',
    args: { equation: 'ln(x) = 0', variable: 'x' },
    claim: { kind: 'set', roots: [{ value: Number.NaN }], complete: false },
    decidingCheck: 'roots.finite',
  },
  {
    id: 'workers-08',
    operation: 'solve',
    args: { equation: 'tan(x) = 0', variable: 'x' },
    claim: { kind: 'set', roots: [{ value: -Math.PI / 2 }, { value: Math.PI / 2 }], complete: false },
    decidingCheck: 'roots.substitute',
  },
];
```

- [ ] **Step 2: The shared calls and the witness re-evaluation.** Create `packages/math-engine/src/verify/fixtures/receipts.ts`:

```ts
/**
 * The S1 fixture calls (a chosen subset: the S1 rows of the 3.6.1 expected-results table and of the 2.1 table) and the
 * route-by-route witness re-evaluation of C2. Shared by the cross-cutting tests.
 */
import type { ExpressionNode } from '../../parser/ast';
import { isFunctionNode, isOperatorNode } from '../../parser/ast';
import {
  evalInterval,
  evalIntervalNodes,
  excludesZero,
  type Interval,
  nonFiniteCause,
} from '../interp';
import {
  countRealRoots,
  denseDegree,
  denseDerivative,
  denseDivide,
  polyEval,
  polyFromAst,
  polyGcd,
  STURM_MAX_BITS,
  sturmSequence,
  univariate,
} from '../poly';
import { exactRational, rationalFromNumber } from '../rational';
import { type RootClaim, type RootsClaim, readEquation, verifyRoots } from '../roots';
import type { CheckOutcome, Receipt, Verdict } from '../types';

export interface FixtureCall {
  readonly name: string;
  readonly equation: string;
  readonly variable: string;
  readonly claim: RootsClaim;
  readonly verdict: Verdict;
}

const real = (values: readonly number[], complete: boolean): RootsClaim => ({
  kind: 'set',
  roots: values.map((value) => ({ value })),
  complete,
});
const complexPair = (im: number): RootsClaim => ({
  kind: 'set',
  roots: [{ value: { real: 0, imag: im } }, { value: { real: 0, imag: -im } }],
  complete: true,
});
const withMultiplicity = (m: number): RootsClaim => ({
  kind: 'set',
  roots: [{ value: 1, multiplicity: m }, { value: 2 }],
  complete: true,
});
const ALL_REALS: RootsClaim = { kind: 'allReals' };
const NONE: RootsClaim = { kind: 'none' };
const TRIPLE = 'x^4 + 21x^3 + 165x^2 + 575x + 750 = 0';

export const S1_FIXTURE_CALLS: readonly FixtureCall[] = [
  {
    name: 'cubic allReals (me-core-01)',
    equation: 'x^3 - 3x^2 + 2x = 0',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'refuted',
  },
  {
    name: 'cubic {0, 1, 2}',
    equation: 'x^3 - 3x^2 + 2x = 0',
    variable: 'x',
    claim: real([0, 1, 2], true),
    verdict: 'proved',
  },
  {
    name: 'ln(x) [NaN] (me-core-02)',
    equation: 'ln(x) = 0',
    variable: 'x',
    claim: real([Number.NaN], false),
    verdict: 'refuted',
  },
  {
    name: 'tan(x) +-pi/2 (workers-08, 2.1 row 4)',
    equation: 'tan(x) = 0',
    variable: 'x',
    claim: real([-Math.PI / 2, Math.PI / 2], false),
    verdict: 'refuted',
  },
  {
    name: '(x-2)(x-3) {2}',
    equation: '(x-2)(x-3) = 0',
    variable: 'x',
    claim: real([2], true),
    verdict: 'refuted',
  },
  {
    name: 'x^2 = 2',
    equation: 'x^2 = 2',
    variable: 'x',
    claim: real([-Math.SQRT2, Math.SQRT2], true),
    verdict: 'proved',
  },
  {
    name: 'double root (2.1 row 1)',
    equation: 'x^3 - 4x^2 + 5x - 2 = 0',
    variable: 'x',
    claim: real([1.000000001379327, 2], true),
    verdict: 'proved',
  },
  {
    name: 'double root (2.1 row 2)',
    equation: 'x^3 - 3x + 2 = 0',
    variable: 'x',
    claim: real([-2, 1.0000000045317594], true),
    verdict: 'proved',
  },
  {
    name: 'triple root, spec values (2.1 row 3)',
    equation: TRIPLE,
    variable: 'x',
    claim: real([-4.999929508921385, -6], true),
    verdict: 'proved',
  },
  {
    name: 'triple root, tree values (2.1 row 3)',
    equation: TRIPLE,
    variable: 'x',
    claim: real([-5.999999999998961, -4.999929508921385], false),
    verdict: 'proved',
  },
  {
    name: 'digits across a boundary (2.1 row 41)',
    equation: '(x - 2.00052)^3 = 0',
    variable: 'x',
    claim: real([2.000496], true),
    verdict: 'proved',
  },
  {
    name: 'multiplicity 2 (2.1 row 8)',
    equation: 'x^3 - 4x^2 + 5x - 2 = 0',
    variable: 'x',
    claim: withMultiplicity(2),
    verdict: 'proved',
  },
  {
    name: 'multiplicity 1 (2.1 row 8)',
    equation: 'x^3 - 4x^2 + 5x - 2 = 0',
    variable: 'x',
    claim: withMultiplicity(1),
    verdict: 'proved',
  },
  {
    name: 'multiplicity 3 (2.1 row 8)',
    equation: 'x^3 - 4x^2 + 5x - 2 = 0',
    variable: 'x',
    claim: withMultiplicity(3),
    verdict: 'proved',
  },
  {
    name: '2x - 2x allReals',
    equation: '2x - 2x = 0',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'proved',
  },
  {
    name: 'sqrt(x)^2 = x allReals (2.1 row 7)',
    equation: 'sqrt(x)^2 = x',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'refuted',
  },
  {
    name: 'rounding above the margin (2.1 row 40)',
    equation: 'sin((x + 10^11) - 10^11) = sin(x)',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'unverified',
  },
  {
    name: 'x^2 + 1 {i, -i}',
    equation: 'x^2 + 1 = 0',
    variable: 'x',
    claim: complexPair(1),
    verdict: 'checked',
  },
  {
    name: 'x^2 + 1e-10 solver pair (2.1 row 6)',
    equation: 'x^2 + 1e-10 = 0',
    variable: 'x',
    claim: complexPair(1e-5),
    verdict: 'checked',
  },
  {
    name: 'sin(x) {0} some',
    equation: 'sin(x) = 0',
    variable: 'x',
    claim: real([0], false),
    verdict: 'checked',
  },
  {
    name: 'e^x = -1 empty some',
    equation: 'e^x = -1',
    variable: 'x',
    claim: real([], false),
    verdict: 'unverified',
  },
  {
    name: '1/(x - 0.005) none (2.1 row 5)',
    equation: '1/(x - 0.005) = 0',
    variable: 'x',
    claim: NONE,
    verdict: 'unverified',
  },
  {
    name: 'sin(pi*x) allReals (me-core-01)',
    equation: 'sin(pi*x) = 0',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'refuted',
  },
  {
    name: 'x^2 - 1 none',
    equation: 'x^2 - 1 = 0',
    variable: 'x',
    claim: NONE,
    verdict: 'refuted',
  },
  {
    name: 'x^2 + 1 {i} complete',
    equation: 'x^2 + 1 = 0',
    variable: 'x',
    claim: { kind: 'set', roots: [{ value: { real: 0, imag: 1 } }], complete: true },
    verdict: 'refuted',
  },
  {
    name: 'no residual floor (2.1 row 42)',
    equation: 'exp(-x) = 0',
    variable: 'x',
    claim: real([30, 1000], false),
    verdict: 'unverified',
  },
  {
    name: 'zero only through underflow (2.1 row 42)',
    equation: 'exp(-1000*x^2) + 1 = 1',
    variable: 'x',
    claim: real([1], false),
    verdict: 'unverified',
  },
  {
    name: 'no floor for a probe (2.1 row 42)',
    equation: 'exp(-x-30) = 0',
    variable: 'x',
    claim: ALL_REALS,
    verdict: 'unverified',
  },
  {
    name: 'float divisor 0, true divisor not (2.1 row 43)',
    equation: '1/((x + 10^-17) - x) = 0',
    variable: 'x',
    claim: real([1], false),
    verdict: 'unverified',
  },
];

export function s1FixtureReceipts(): ReadonlyArray<{
  readonly call: FixtureCall;
  readonly receipt: Receipt;
}> {
  return S1_FIXTURE_CALLS.map((call) => ({
    call,
    receipt: verifyRoots(call.equation, call.variable, call.claim, { now: () => 0 }),
  }));
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === 'object' && v !== null;

export function isRootsClaim(value: unknown): value is RootsClaim {
  if (!isRecord(value)) return false;
  if (value['kind'] === 'allReals' || value['kind'] === 'none') return true;
  return (
    value['kind'] === 'set' &&
    Array.isArray(value['roots']) &&
    typeof value['complete'] === 'boolean'
  );
}

const parts = (v: RootClaim['value']): { readonly re: number; readonly im: number } =>
  typeof v === 'number' ? { re: v, im: 0 } : { re: v.real, im: v.imag };
const claimedValues = (claim: RootsClaim) =>
  claim.kind === 'set' ? claim.roots.map((root) => parts(root.value)) : [];
/** The finite real claims (a complex value with imag 0 counts as its real part), as Task 10 reads them. */
const realClaims = (claim: RootsClaim): number[] =>
  claimedValues(claim)
    .filter((p) => p.im === 0 && Number.isFinite(p.re))
    .map((p) => p.re);
/** U of Task 10 step 6: pairwise different claimed values before any merging (exact (re, im) equality). */
const distinctClaimed = (claim: RootsClaim): number =>
  new Set(claimedValues(claim).map((p) => `${p.re}|${p.im}`)).size;
const h = (r: number): number => 1e-9 * Math.max(1, Math.abs(r));
const ladderTop = (r: number): number => 1e-4 * Math.max(1, Math.abs(r));
/** True for a claim that asserts completeness: none, or a set with complete. */
const assertsComplete = (claim: RootsClaim): boolean =>
  claim.kind === 'none' || (claim.kind === 'set' && claim.complete);
/**
 * The positions a sturmCount bracket must keep clear of: every finite real claim, plus Re z of every
 * finite non-real claim with abs(Im z) <= h(Re z) (rulings 60, 61, 69, 70).
 */
const claimedPositions = (claim: RootsClaim): number[] =>
  claimedValues(claim)
    .filter((p) => Number.isFinite(p.re) && Number.isFinite(p.im) && Math.abs(p.im) <= h(p.re))
    .map((p) => p.re);

/**
 * The functions of the parser's MathFunction union (parser/ast.ts) that jump inside their domain,
 * and `%` besides (spec 3.6.1 step 7, ruling 34). Listed here on purpose, not imported from
 * roots.ts: the re-check stays independent of the producer.
 */
const JUMPING_FUNCTIONS: ReadonlySet<string> = new Set([
  'floor',
  'ceil',
  'round',
  'factorial',
  'nCr',
  'nPr',
]);

const isFiniteEnclosure = (i: Interval): boolean => Number.isFinite(i.lo) && Number.isFinite(i.hi);
const holdsZero = (i: Interval): boolean => i.lo <= 0 && 0 <= i.hi;

/**
 * Re-certifies continuity of F over [lo, hi] as the step-7 producer does (rulings 34, 43, 57): F
 * calls no jumping function and has no `%`; every node's enclosure over the cell is finite and not
 * NaN; no `^` node has base and exponent enclosures that both hold 0 with a non-point exponent.
 */
function continuousOver(F: ExpressionNode, variable: string, lo: number, hi: number): boolean {
  const stack: ExpressionNode[] = [F];
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (isFunctionNode(node) && JUMPING_FUNCTIONS.has(node.fn)) return false;
    if (isOperatorNode(node) && node.op === '%') return false;
    stack.push(...(node.args ?? []));
  }
  const nodes = evalIntervalNodes(F, { vars: { [variable]: { lo, hi } }, angleUnit: 'rad' });
  for (const [node, enclosure] of nodes) {
    if (!isFiniteEnclosure(enclosure)) return false;
    if (isOperatorNode(node) && node.op === '^') {
      const base = nodes.get(node.args[0]);
      const exponent = nodes.get(node.args[1]);
      if (base === undefined || exponent === undefined) return false;
      if (holdsZero(base) && holdsZero(exponent) && exponent.lo !== exponent.hi) return false;
    }
  }
  return true;
}

/** C2: re-evaluate a fail's witness by its route (exact, interval or structural), against the claim it refutes. */
export function witnessReproduces(
  equation: string,
  variable: string,
  claim: RootsClaim,
  check: CheckOutcome,
): boolean {
  if (check.status !== 'fail') return false;
  const w = check.witness;
  const read = readEquation(equation);
  const poly = read === null ? null : polyFromAst(read.F);
  if (w.kind === 'value') {
    if (check.checkId === 'roots.finite') {
      // The claim must hold a non-finite part, and the witness must name a non-finite value.
      const holdsNonFinite = claimedValues(claim).some(
        (p) => !Number.isFinite(p.re) || !Number.isFinite(p.im),
      );
      return holdsNonFinite && !Number.isFinite(Number(w.actual));
    }
    if (check.checkId !== 'roots.sturmCount' || !assertsComplete(claim)) return false;
    // roots.sturmCount rule 1: re-derive D0 (the degree of the square-free part) through poly.ts,
    // never from the witness's own strings, so a wrong D0 cannot reproduce (P1, C2); `actual` must be
    // the claim's own U, so a miscounted claim cannot reproduce either.
    const dense = poly === null ? null : univariate(poly, variable);
    if (dense === null) return false;
    const g = polyGcd(dense, denseDerivative(dense), STURM_MAX_BITS);
    if (g === null) return false;
    const d0 = denseDegree(denseDivide(dense, g).q);
    const u = distinctClaimed(claim);
    return w.expected === String(d0) && w.actual === String(u) && u < d0;
  }
  if (read === null) return false;
  if (w.kind === 'point') {
    const x = w.at[variable];
    if (x === undefined) return false;
    if (check.checkId === 'roots.identicallyZero' || check.checkId === 'roots.allRealsProbe') {
      if (claim.kind !== 'allReals') return false; // the witness refutes an allReals claim only
    } else if (check.checkId === 'roots.substitute' || check.checkId === 'roots.exactIsolation') {
      // The witness must sit at one of this claim's own finite real values.
      if (claim.kind !== 'set' || !realClaims(claim).includes(x)) return false;
    } else {
      return false;
    }
    if (check.checkId === 'roots.identicallyZero' || check.checkId === 'roots.exactIsolation') {
      const r = rationalFromNumber(x);
      return poly !== null && r !== null && polyEval(poly, { [variable]: r }).n !== 0n;
    }
    const ctx = { vars: { [variable]: x }, angleUnit: 'rad' as const };
    const cause = nonFiniteCause(read.F, ctx);
    if (cause === 'domain' || cause === 'pole') return w.actual === 'undefined';
    return w.actual !== 'undefined' && excludesZero(evalInterval(read.F, ctx));
  }
  if (w.kind === 'bracket') {
    // Both bracket routes refute a completeness claim (a none claim or a complete set).
    if (!assertsComplete(claim)) return false;
    const reals = realClaims(claim);
    if (check.checkId === 'roots.sturmCount') {
      // Task 10 step 6 rule 2 (rulings 48, 60, 61, 69, 70): the producer drops an interval within its
      // claim's width of a claimed position, h(r) or up to the ladder top 1e-4*max(1, abs(r)). This
      // re-check uses the ladder top for every position (real claims, and the real part of a non-real
      // claim within h of the axis), so it is at least as strict as the producer. The known cost: a
      // ruling-69 refute inside 1e-4 of a bracketed claim would not reproduce; S1 has none.
      const near = claimedPositions(claim).some(
        (p) => w.lo - ladderTop(p) <= p && p <= w.hi + ladderTop(p),
      );
      if (near) return false;
      const dense = poly === null ? null : univariate(poly, variable);
      const lo = exactRational(w.lo);
      const hi = exactRational(w.hi);
      const seq = dense === null ? null : sturmSequence(dense, STURM_MAX_BITS);
      return seq !== null && lo !== null && hi !== null && countRealRoots(seq, lo, hi) === 1;
    }
    if (check.checkId !== 'roots.signScan') return false;
    // Task 10 step 7 rule 2: no real claim lies in [lo - h(lo), hi + h(hi)].
    if (!reals.every((r) => r < w.lo - h(w.lo) || r > w.hi + h(w.hi))) return false;
    if (!continuousOver(read.F, variable, w.lo, w.hi)) return false;
    const at = (x: number) => evalInterval(read.F, { vars: { [variable]: x }, angleUnit: 'rad' });
    const a = at(w.lo);
    const b = at(w.hi);
    return excludesZero(a) && excludesZero(b) && a.lo > 0 !== b.lo > 0;
  }
  return false; // 'bound' witnesses arrive with S4
}
```

- [ ] **Step 3: Failing tests.** Create `packages/math-engine/src/verify/fixtures/must-refute.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { type RootsClaim, verifyRoots } from '../roots';
import type { CheckOutcome } from '../types';
import { MUST_REFUTE } from './audit-2026-11-16';
import { isRootsClaim, s1FixtureReceipts, witnessReproduces } from './receipts';

describe('MUST_REFUTE, S1 rows (6.1 acceptance 3)', () => {
  const solveRows = MUST_REFUTE.filter((row) => row.operation === 'solve');

  it('holds the four S1 rows', () => {
    expect(solveRows.map((row) => `${row.id}:${row.decidingCheck}`)).toEqual([
      'me-core-01:roots.identicallyZero',
      'me-core-01:roots.allRealsProbe',
      'me-core-02:roots.finite',
      'workers-08:roots.substitute',
    ]);
  });

  it.each(solveRows)(
    '$id ($args.equation) is refuted by $decidingCheck with a reproducing witness',
    (row) => {
      const equation = String(row.args['equation']);
      const variable = String(row.args['variable']);
      if (!isRootsClaim(row.claim)) throw new Error(`fixture ${row.id} has no roots claim`);
      const receipt = verifyRoots(equation, variable, row.claim, { now: () => 0 });
      expect(receipt.verdict).toBe('refuted');
      const deciding = receipt.checks.find((c) => c.checkId === row.decidingCheck);
      expect(deciding?.status).toBe('fail');
      if (deciding !== undefined) {
        expect(witnessReproduces(equation, variable, row.claim, deciding)).toBe(true);
      }
    },
  );
});

describe('S1 fixture calls (C4)', () => {
  it.each(
    s1FixtureReceipts().map(({ call, receipt }) => ({
      name: call.name,
      want: call.verdict,
      got: receipt.verdict,
    })),
  )('$name gives $want', ({ want, got }) => {
    expect(got).toBe(want);
  });
});

describe('witnessReproduces judges a witness against the claim (C2)', () => {
  it('a sturmCount bracket around the claimed root does not reproduce', () => {
    const equation = '(x-2)(x-3) = 0';
    const claim: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: true };
    const receipt = verifyRoots(equation, 'x', claim, { now: () => 0 });
    const fail = receipt.checks.find((c) => c.checkId === 'roots.sturmCount');
    if (fail?.status !== 'fail' || fail.witness.kind !== 'bracket') {
      throw new Error('expected a sturmCount bracket');
    }
    expect(witnessReproduces(equation, 'x', claim, fail)).toBe(true);
    // (1.5, 2.5] holds exactly one root, so only the claim check rejects it: it is the claimed 2.
    const onClaim = { ...fail, witness: { ...fail.witness, lo: 1.5, hi: 2.5 } };
    expect(witnessReproduces(equation, 'x', claim, onClaim)).toBe(false);
  });
});

/** A hand-made bracket fail of `checkId` on `lo`, `hi` (variable x). */
function bracketFail(
  checkId: 'roots.signScan' | 'roots.sturmCount',
  lo: number,
  hi: number,
): CheckOutcome {
  return {
    checkId,
    obligations: ['roots.complete'],
    status: 'fail',
    strength: 'exact',
    params: {},
    witness: { kind: 'bracket', variable: 'x', lo, hi, fLo: '0', fHi: '0' },
  };
}
const signScanFail = (lo: number, hi: number): CheckOutcome =>
  bracketFail('roots.signScan', lo, hi);
const sturmFail = (lo: number, hi: number): CheckOutcome => bracketFail('roots.sturmCount', lo, hi);

/** A hand-made point fail of `checkId` at x = `at`. */
function pointFail(
  checkId: 'roots.substitute' | 'roots.exactIsolation' | 'roots.allRealsProbe',
  at: number,
  actual: string,
): CheckOutcome {
  return {
    checkId,
    obligations: ['roots.members'],
    status: 'fail',
    strength: 'exact',
    params: {},
    witness: { kind: 'point', at: { x: at }, expected: '0', actual },
  };
}

/** The producer's own fail of `checkId` for a call; throws when there is none. */
function producerFail(
  equation: string,
  claim: RootsClaim,
  checkId: CheckOutcome['checkId'],
): CheckOutcome {
  const receipt = verifyRoots(equation, 'x', claim, { now: () => 0 });
  const fail = receipt.checks.find((c) => c.checkId === checkId);
  if (fail?.status !== 'fail') throw new Error(`no ${checkId} fail for ${equation}`);
  return fail;
}

describe('witnessReproduces re-certifies continuity over a step-7 bracket (rulings 43, 57)', () => {
  const none: RootsClaim = { kind: 'none' };

  it('a bracket across floor(x) jump does not reproduce, a continuous one does', () => {
    expect(witnessReproduces('floor(x) - 0.5 = 0', 'x', none, signScanFail(0.9, 1.1))).toBe(false);
    expect(witnessReproduces('x - 0.5 = 0', 'x', none, signScanFail(0.4, 0.6))).toBe(true);
  });

  it('a bracket across 0^x - 0.5 at [0, 0.01] does not reproduce', () => {
    expect(witnessReproduces('0^x - 0.5 = 0', 'x', none, signScanFail(0, 0.01))).toBe(false);
  });

  it('a bracket across a pole does not reproduce, though atan keeps the whole enclosure finite', () => {
    expect(witnessReproduces('atan(1/(x - 1)) = 0', 'x', none, signScanFail(0.5, 1.5))).toBe(false);
  });
});

describe('nonFiniteCause reads a point exactly (rulings 28, 30)', () => {
  const tanClaim: RootsClaim = { kind: 'set', roots: [{ value: Math.PI / 2 }], complete: false };

  it('tan(x) at Math.PI/2 is a rule (iv) point witness, not a pole', () => {
    const fail = producerFail('tan(x) = 0', tanClaim, 'roots.substitute');
    expect(fail.status).toBe('fail');
    expect(fail).toMatchObject({ witness: { kind: 'point', at: { x: Math.PI / 2 } } });
    expect(fail).not.toMatchObject({ witness: { actual: 'undefined' } });
    expect(witnessReproduces('tan(x) = 0', 'x', tanClaim, fail)).toBe(true);
  });

  it('1/(x-3) at 3 is a pole: the producer witness is undefined and reproduces', () => {
    const claim: RootsClaim = { kind: 'set', roots: [{ value: 3 }], complete: false };
    const fail = producerFail('1/(x-3) = 0', claim, 'roots.substitute');
    expect(fail.status).toBe('fail');
    expect(fail).toMatchObject({ witness: { kind: 'point', actual: 'undefined' } });
    expect(witnessReproduces('1/(x-3) = 0', 'x', claim, fail)).toBe(true);
  });

  it('a point that is not structural but claims undefined does not reproduce', () => {
    const fake = pointFail('roots.substitute', Math.PI / 2, 'undefined');
    expect(witnessReproduces('tan(x) = 0', 'x', tanClaim, fake)).toBe(false);
  });
});

describe('point and value witnesses are tied to the claim (fix round 1, I1)', () => {
  const sqrt2: RootsClaim = {
    kind: 'set',
    roots: [{ value: -Math.SQRT2 }, { value: Math.SQRT2 }],
    complete: true,
  };

  it('a substitute witness moved off the claimed values does not reproduce (mutation A)', () => {
    const claim: RootsClaim = {
      kind: 'set',
      roots: [{ value: -Math.PI / 2 }, { value: Math.PI / 2 }],
      complete: false,
    };
    const fail = producerFail('tan(x) = 0', claim, 'roots.substitute');
    expect(witnessReproduces('tan(x) = 0', 'x', claim, fail)).toBe(true);
    expect(fail).toMatchObject({ witness: { kind: 'point' } });
    const moved = pointFail('roots.substitute', -Math.PI / 2 + 1, '1');
    expect(witnessReproduces('tan(x) = 0', 'x', claim, moved)).toBe(false);
  });

  it('substitute and exactIsolation witnesses at 0 for x^2 = 2 {+-sqrt 2} do not reproduce', () => {
    expect(witnessReproduces('x^2 = 2', 'x', sqrt2, pointFail('roots.substitute', 0, '-2'))).toBe(
      false,
    );
    expect(
      witnessReproduces('x^2 = 2', 'x', sqrt2, pointFail('roots.exactIsolation', 0, '-2')),
    ).toBe(false);
  });

  it('an allRealsProbe witness reproduces against allReals only, not against a set claim', () => {
    const allReals: RootsClaim = { kind: 'allReals' };
    const probe = producerFail('sin(pi*x) = 0', allReals, 'roots.allRealsProbe');
    expect(witnessReproduces('sin(pi*x) = 0', 'x', allReals, probe)).toBe(true);
    const set: RootsClaim = { kind: 'set', roots: [{ value: 0 }], complete: false };
    expect(witnessReproduces('sin(pi*x) = 0', 'x', set, probe)).toBe(false);
  });

  it('a roots.finite witness against an all-finite claim does not reproduce', () => {
    const finite: RootsClaim = { kind: 'set', roots: [{ value: 1 }], complete: false };
    const nan: RootsClaim = { kind: 'set', roots: [{ value: Number.NaN }], complete: false };
    const fail = producerFail('ln(x) = 0', nan, 'roots.finite');
    expect(witnessReproduces('ln(x) = 0', 'x', nan, fail)).toBe(true);
    expect(witnessReproduces('ln(x) = 0', 'x', finite, fail)).toBe(false);
  });
});

describe('completeness witnesses need a claim that asserts completeness (fix round 1, I2)', () => {
  it('a sturmCount bracket against {2} with complete: false does not reproduce', () => {
    const equation = '(x-2)*(x-3) = 0';
    const some: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: false };
    const complete: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: true };
    expect(witnessReproduces(equation, 'x', complete, sturmFail(2.9999995, 3.0000005))).toBe(true);
    expect(witnessReproduces(equation, 'x', some, sturmFail(2.9999995, 3.0000005))).toBe(false);
  });

  it('a signScan bracket and a sturmCount value witness are gated the same way', () => {
    const some: RootsClaim = { kind: 'set', roots: [], complete: false };
    expect(witnessReproduces('x - 0.5 = 0', 'x', some, signScanFail(0.4, 0.6))).toBe(false);
    const complete: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: true };
    const fail = producerFail('(x-2)(x-3) = 0', complete, 'roots.sturmCount');
    expect(witnessReproduces('(x-2)(x-3) = 0', 'x', complete, fail)).toBe(true);
    const some2: RootsClaim = { kind: 'set', roots: [{ value: 2 }], complete: false };
    expect(witnessReproduces('(x-2)(x-3) = 0', 'x', some2, fail)).toBe(false);
  });
});

describe('the sturmCount claim exclusion is at least as strict as the producer (fix round 1, I3)', () => {
  const real = (values: readonly number[]): RootsClaim => ({
    kind: 'set',
    roots: values.map((value) => ({ value })),
    complete: true,
  });
  const triple = 'x^4 + 21x^3 + 165x^2 + 575x + 750 = 0';

  it.each([
    ['spec values', real([-4.999929508921385, -6])],
    ['tree values', real([-5.999999999998961, -4.999929508921385])],
  ])(
    'triple root, %s: a bracket around -5 beside a claim within 1e-4 does not reproduce',
    (_name, claim) => {
      expect(witnessReproduces(triple, 'x', claim, sturmFail(-5.0000005, -4.9999995))).toBe(false);
    },
  );

  it('spec 2.1 row 52: a bracket beside the close claims does not reproduce', () => {
    const claim = real([1, 1.0000000001, -4.999929508921385, -5.0003]);
    const eq = '(x-1)*(x-1.0000000001)*(x+5)^3*(x+5.0003) = 0';
    expect(witnessReproduces(eq, 'x', claim, sturmFail(-5.0000005, -4.9999995))).toBe(false);
    expect(witnessReproduces(eq, 'x', claim, sturmFail(0.9999995, 1.0000005))).toBe(false);
  });

  it('spec 2.1 row 53: a near-real complex claim holds its real part', () => {
    const first: RootsClaim = {
      kind: 'set',
      roots: [
        { value: { real: 1, imag: 1e-20 } },
        { value: { real: 0, imag: 1 } },
        { value: { real: 0, imag: -1 } },
      ],
      complete: true,
    };
    const eq1 = '(x - 1)*(x^2 + 1) = 0';
    expect(witnessReproduces(eq1, 'x', first, sturmFail(0.9999995, 1.0000005))).toBe(false);
    const second: RootsClaim = {
      kind: 'set',
      roots: [{ value: { real: 1, imag: 1e-17 } }, { value: -1 }],
      complete: true,
    };
    expect(witnessReproduces('x^2 - 1 = 0', 'x', second, sturmFail(0.9999995, 1.0000005))).toBe(
      false,
    );
  });
});
```

The last block pins the claim parameter: without it a roots.ts bug that bracketed the claimed 2 instead of the missing 3 would still count as reproduced (P1, C2).

Append to `packages/math-engine/src/verify/verdict.test.ts`:

```ts
import { s1FixtureReceipts, witnessReproduces } from './fixtures/receipts';

describe('P1 and C2: every fail in every fixture receipt carries a reproducing witness', () => {
  const all = s1FixtureReceipts();

  it('re-evaluates every witness by its route', () => {
    for (const { call, receipt } of all) {
      for (const check of receipt.checks.filter((c) => c.status === 'fail')) {
        expect({ name: call.name, check: check.checkId, ok: witnessReproduces(call.equation, call.variable, call.claim, check) }).toEqual({
          name: call.name,
          check: check.checkId,
          ok: true,
        });
      }
    }
  });

  it('a refuted receipt always holds a fail, and only a refuted one does', () => {
    for (const { receipt } of all) {
      expect(receipt.checks.some((c) => c.status === 'fail')).toBe(receipt.verdict === 'refuted');
    }
  });
});
```

(Move the new `import` line to the top of the file with the others; Biome's import sorting requires it.)

Create `packages/math-engine/src/verify/params.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { s1FixtureReceipts } from './fixtures/receipts';
import { verifyRoots } from './roots';

const BACKSLASH = String.fromCharCode(92);
const FORBIDDEN = [BACKSLASH, '{', '}'];

function strings(receipt: ReturnType<typeof s1FixtureReceipts>[number]['receipt']): string[] {
  const out: string[] = [receipt.claim, receipt.readAs];
  for (const check of receipt.checks) {
    for (const value of Object.values(check.params)) out.push(String(value));
    if (check.status === 'fail') {
      for (const value of Object.values(check.witness)) {
        if (typeof value === 'string') out.push(value);
      }
    }
  }
  for (const assumption of receipt.assumptions) for (const value of Object.values(assumption.params)) out.push(String(value));
  for (const root of receipt.certifiedRoots ?? []) if (root.decimal !== null) out.push(root.decimal);
  return out;
}

describe('P9: params and witness fields are plain values', () => {
  it('no param, witness, claim or decimal string holds a backslash or a brace', () => {
    for (const { call, receipt } of s1FixtureReceipts()) {
      for (const s of strings(receipt)) {
        expect({ name: call.name, s, bad: FORBIDDEN.some((c) => s.includes(c)) }).toEqual({ name: call.name, s, bad: false });
      }
    }
  });

  it('every param value is a string or a finite number', () => {
    for (const { receipt } of s1FixtureReceipts()) {
      for (const check of receipt.checks) {
        for (const value of Object.values(check.params)) {
          expect(typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))).toBe(true);
        }
      }
    }
  });
});

describe('P9: a string constant carrying a quote and a backslash (Task 3 minor)', () => {
  // The equation text is: x + "a\"b\c" = 0 (a string constant holding a, a quote, b, a backslash, c).
  const BS = String.fromCharCode(92);
  const equation = `x + "a${BS}"b${BS}${BS}c" = 0`;
  const receipt = verifyRoots(
    equation,
    'x',
    { kind: 'set', roots: [{ value: 1 }], complete: false },
    { now: () => 0 },
  );

  it('keeps every check param and witness plain, and the verdict unverified', () => {
    expect(receipt.verdict).toBe('unverified');
    for (const check of receipt.checks) {
      for (const value of Object.values(check.params)) {
        expect(typeof value === 'number' || !String(value).includes(BS)).toBe(true);
      }
    }
  });

  it('shows the constant in readAs through JSON.stringify escapes, so readAs holds backslashes', () => {
    // Observed on 2026-11-17: format.ts prints a string constant with JSON.stringify, which adds a
    // backslash before the quote and before the backslash. readAs is the one receipt string that is
    // not plain for such an input; this pins that behaviour as a known gap, it does not bless it.
    expect(receipt.readAs).toBe(equation);
    expect(receipt.readAs.includes(BS)).toBe(true);
  });
});
```

- [ ] **Step 4: Run.** The fixture code is complete, so these tests go green at once if Tasks 9 and 10 are right; a failure here is a verifier bug in `roots.ts` (or a wrong row), which you fix in `roots.ts` and report, never by editing a row's verdict.
  Run (Git Bash, repository root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/fixtures/must-refute.test.ts packages/math-engine/src/verify/verdict.test.ts packages/math-engine/src/verify/params.test.ts`
  Expected: PASS (exit 0), 3 files, 66 tests (must-refute.test.ts 51: 1 + 4 + 29 + 1 + 3 continuity + 3 exact point reading and pole + 10 claim-binding tests of fix round 1 (ruling 72); verdict.test.ts 11: the 9 of Task 1 + 2; params.test.ts 4: 2 + 2 for the string constant holding a quote and a backslash). The last four fixture calls are the 2.1 rows 42 and 43 of revision rulings 30 and 31; none holds a fail, so the P1 sweep adds no witness for them.

- [ ] **Step 5: Verify and commit.**
  Run: `pnpm.exe exec tsc -b packages/math-engine` (the package's `typecheck` script is `tsc -b`: it checks `tsconfig.src.json`, which compiles the two fixture files, and `tsconfig.test.json`, which compiles the tests)
  Expected: exit 0, no output (TypeScript 7.1 exits 2 on a type error).
  Run: `pnpm.exe exec biome check --error-on-warnings packages/math-engine/src/verify`
  Expected: exit 0, no diagnostics. As written, every file of this task has lines over the 100-column `lineWidth` of `biome.json` (the fixture table most of all), so Biome reports `format` diagnostics and nothing else (checked on 2026-11-17 with Biome 2.6.8 on a scratch copy of this task's code under the repository's `biome.json`): run `pnpm.exe exec biome check --write packages/math-engine/src/verify` and re-run the check.

```bash
git add packages/math-engine/src/verify/fixtures/audit-2026-11-16.ts packages/math-engine/src/verify/fixtures/receipts.ts packages/math-engine/src/verify/fixtures/must-refute.test.ts packages/math-engine/src/verify/verdict.test.ts packages/math-engine/src/verify/params.test.ts
git commit -F - <<'MSG'
test(math-engine): pin the S1 must-refute rows, witness reproduction and plain params

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 12: Determinism, budget, the import fence and timing

**Files:**
- Create: `packages/math-engine/src/verify/determinism.test.ts`, `packages/math-engine/src/verify/budget.test.ts`, `packages/math-engine/src/verify/import-fence.test.ts`, `packages/math-engine/src/verify/roots.timing.test.ts`
- Modify, then revert (Step 6, net no change): `packages/math-engine/src/verify/format.ts` (one forbidden import committed, then reverted in the next commit)

**Tier:** mechanical

**Interfaces:**
- Consumes: `verifyRoots`, `RootsClaim` (Tasks 9, 10; the budget rule is Task 9 contract 9, including its budget re-emission of a numeric `fail` whose obligation lost its exact check to the budget); `Receipt` (Task 1); `S1_FIXTURE_CALLS` (Task 11); `node:fs`, `node:path` and `import.meta.dirname` (`ImportMeta.dirname` in `@types/node/web-globals/importmeta.d.ts`; the idiom `apps/web/app/page-contrast.test.ts` and the root `vitest.config.ts` use) (types from `@types/node`, pinned in the `catalog` of `pnpm-workspace.yaml`; read the installed version in `packages/math-engine/node_modules/@types/node/package.json`, 26.6.6 on 2026-11-17; `tsconfig.test.json` sets `types: ["node"]`, while `tsconfig.src.json` sets `types: []`, so only test files may use them).
- Produces: the P2, P6 and P8 gates every later `verify/` change must pass. Plans 3 and 4 extend `determinism.test.ts` with their verifiers.

- [ ] **Step 1: Determinism (P6, acceptance 6).** Create `packages/math-engine/src/verify/determinism.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { S1_FIXTURE_CALLS } from './fixtures/receipts';
import { verifyRoots } from './roots';
import type { Receipt } from './types';

const stable = (r: Receipt): string => JSON.stringify({ ...r, elapsedMs: 0 });

describe('P6: two calls with the same arguments give the same receipt', () => {
  it.each(S1_FIXTURE_CALLS)('$name', (call) => {
    const a = verifyRoots(call.equation, call.variable, call.claim, { now: () => 0 });
    const b = verifyRoots(call.equation, call.variable, call.claim, { now: () => 0 });
    expect(stable(a)).toBe(stable(b));
    expect(a.seed).toBe(b.seed);
  });

  it('a caller seed changes only the seed and the probe points', () => {
    const a = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, { now: () => 0, seed: 's1' });
    expect(a.seed).toBe('s1');
    expect(a.verdict).toBe('proved');
    const plain = verifyRoots('2x - 2x = 0', 'x', { kind: 'allReals' }, { now: () => 0 });
    expect(plain.seed).not.toBe('s1');
    expect(a.verdict).toBe(plain.verdict);
    const idsAndStatuses = (r: Receipt) => r.checks.map((c) => [c.checkId, c.status]);
    expect(idsAndStatuses(a)).toEqual(idsAndStatuses(plain));
  });
});
```

- [ ] **Step 2: Budget (P8, acceptance 7).** Create `packages/math-engine/src/verify/budget.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { type RootsClaim, verifyRoots } from './roots';

/** A clock that advances 10 ms on every call: 0, 10, 20, ... */
function steppingClock(): { readonly now: () => number; readonly calls: () => number } {
  let t = -10;
  let n = 0;
  return {
    now: () => {
      n++;
      t += 10;
      return t;
    },
    calls: () => n,
  };
}

const CUBIC = 'x^3 - 3x^2 + 2x = 0';
const COMPLETE: RootsClaim = {
  kind: 'set',
  roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
  complete: true,
};

describe('budget (3.7, P8)', () => {
  it('skips every check from the first one that starts after the deadline', () => {
    const clock = steppingClock();
    const r = verifyRoots(CUBIC, 'x', COMPLETE, { now: clock.now, budgetMs: 25 });
    // roots.substitute reads skipped 'budget': its pass on roots.members lost roots.exactIsolation
    // to the budget, and verifyRoots re-emits such a numeric pass as a budget skip (ruling 63).
    expect(r.checks.map((c) => [c.checkId, c.status === 'skipped' ? c.reason : c.status])).toEqual([
      ['roots.finite', 'pass'],
      ['roots.substitute', 'budget'],
      ['roots.exactIsolation', 'budget'],
      ['roots.sturmCount', 'budget'],
    ]);
    expect(r.verdict).toBe('unverified');
    expect(r.elapsedMs).toBe(40);
    expect(clock.calls()).toBe(5);
  });

  it('latches: now() is read at entry, once per step until the budget hits, and at the end', () => {
    // Four steps apply to the cubic with a complete set (roots.finite, roots.substitute,
    // roots.exactIsolation, roots.sturmCount). The counts are asserted for the cubic because the
    // number of applicable steps depends on the claim and the equation. `budgetHit ||=
    // clock.exhausted()` short-circuits, so once the budget latches no read happens before the
    // final elapsed().
    const readsFor = (budgetMs: number): number => {
      const clock = steppingClock();
      verifyRoots(CUBIC, 'x', COMPLETE, { now: clock.now, budgetMs });
      return clock.calls();
    };
    expect(readsFor(0)).toBe(3); // entry, the first step (hits), the end
    expect(readsFor(25)).toBe(5); // entry, three steps (the third hits at 30), the end
    expect(readsFor(Number.POSITIVE_INFINITY)).toBe(6); // entry, four steps, the end
  });

  it('never passes a check after a budget skip', () => {
    for (const budgetMs of [5, 15, 25, 35, 45]) {
      const r = verifyRoots(CUBIC, 'x', COMPLETE, { now: steppingClock().now, budgetMs });
      const first = r.checks.findIndex((c) => c.status === 'skipped' && c.reason === 'budget');
      if (first >= 0) {
        expect(
          r.checks.slice(first).every((c) => c.status === 'skipped' && c.reason === 'budget'),
        ).toBe(true);
      }
    }
  });

  it.each<[string, RootsClaim]>([
    ['a complete set', COMPLETE],
    ['allReals', { kind: 'allReals' }],
    ['none', { kind: 'none' }],
  ])('budgetMs 0 skips every check of %s and is never proved (acceptance 7)', (_name, claim) => {
    const r = verifyRoots(CUBIC, 'x', claim, { now: () => 0, budgetMs: 0 });
    expect(r.checks.length).toBeGreaterThan(0);
    expect(r.checks.every((c) => c.status === 'skipped' && c.reason === 'budget')).toBe(true);
    expect(r.verdict).toBe('unverified');
  });

  it('a budget skip of an exact check never turns rule 1a unverified into refuted (P6)', () => {
    const c: RootsClaim = {
      kind: 'set',
      roots: [{ value: -1.41422 }, { value: 1.41422 }],
      complete: true,
    };
    expect(verifyRoots('x^2 - 2 = 0', 'x', c, { now: () => 0 }).verdict).toBe('unverified');
    const clock = steppingClock();
    expect(verifyRoots('x^2 - 2 = 0', 'x', c, { now: clock.now, budgetMs: 25 }).verdict).toBe(
      'unverified',
    );
  });
});
```

Every budget test injects its clock (`now`) and its budget (`budgetMs`), and every other `verifyRoots` call in Tasks 12 and 13 passes `now: () => 0` (revision ruling 8: no unit test relies on the real clock). The timing test of Step 4 is the one test that reads `performance.now()`: its receipts take `now: () => 0`, so no verdict or receipt depends on the real clock, but its pass or fail depends on wall time. It stays by the S1 controller's pre-flight ruling (spec 6.1 acceptance 11 requires the median assertion, and ruling 8 exists so that no verdict depends on the clock); like the two known load-sensitive tests, a failure of it under a loaded gate (`turbo run test`, `//#coverage`) is re-run once alone before it counts. The stepping clock is read once at entry (0), once before each applicable check (10 for `roots.finite`, 20 for `roots.substitute`, 30 for `roots.exactIsolation`, which is past 25), and once at the end (40): five calls (the latch test pins 3, 5 and 6 reads at `budgetMs` 0, 25 and unbounded: `budgetHit ||= clock.exhausted()` stops reading once the budget latches). If the implementation reads the clock more often, the first test names the difference; fix the implementation to the 3.7 rule, not the test.

The last test pins P6 ("a budget skip may only lower a verdict") against rule 1a. Without a budget, `x^2 - 2 = 0` claimed {-1.41422, 1.41422} is `unverified`: `roots.substitute` fails by the interval route (F(1.41422) = 1.82e-5 > 1e3·tol), `roots.exactIsolation` passes at j = 4 on the same obligation `roots.members`, and rule 1a re-emits the numeric fail as skipped `unstable`. Under the stepping clock with `budgetMs: 25`, `roots.exactIsolation` is skipped `budget`, so rule 1a has no exact pass to apply; Task 9 contract 9 therefore re-emits every numeric `fail` or `pass` whose obligations include an obligation of a budget-skipped exact check as `skippedFrom(check, 'budget')` before `combineVerdict`, and the verdict stays `unverified`. The same rule (controller ruling 63) is why the first test reads `roots.substitute` as skipped `budget`: its pass on `roots.members` lost `roots.exactIsolation` to the budget (amended 2026-11-17 by Task 10 fix round 4; it read `pass` before). If this test fails with `refuted`, that re-emission is missing from `roots.ts`: fix `roots.ts`, not the test.

- [ ] **Step 3: The import fence (P2, acceptance 5).** Create `packages/math-engine/src/verify/import-fence.test.ts`:

```ts
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const VERIFY_DIR = import.meta.dirname;
const SRC_DIR = resolve(VERIFY_DIR, '..');
const NEWLINE = String.fromCharCode(10);

/**
 * Runtime import targets allowed besides verify/ itself, relative to src/ without extension (P2).
 * Every other target outside verify/ is forbidden: solver/, symbolic/, cas/, equivalence/ first.
 * The parser and the AST are the one shared input. seeded-rng is the one other allowed import
 * (revision ruling 6), used by probe.ts for createSeededRandom. It is allowed because it is a
 * dependency-free leaf (it imports nothing, so it brings in no code from a forbidden source), not
 * because nothing else uses it: symbolic/integrate-multi.ts and equivalence/equivalence.ts import
 * it too.
 */
const ALLOWED = new Set([
  'parser/parser',
  'parser/ast',
  'problems/templates/seeded-rng', // dependency-free leaf: imports nothing
]);

/** The specifier reported for `import(` with an argument that is not a plain quoted string. */
const NON_LITERAL_IMPORT = '<non-literal import()>';

/**
 * Comments become a space in one left-to-right pass that keeps every string literal whole, so a
 * comment opener inside a string (`'/*'`, `"http://x"`) never hides the code after it. A quote cannot
 * span a line, except in a template literal.
 */
const STRINGS_AND_COMMENTS =
  /('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

/**
 * Runtime module specifiers of a source text; `import type` and `export type` are skipped. A
 * default import named `type` is a runtime import. A dynamic import whose argument is not a plain
 * quoted string is reported as NON_LITERAL_IMPORT, which allowed() rejects.
 */
export function runtimeSpecifiers(source: string): string[] {
  const noComments = source.replace(
    STRINGS_AND_COMMENTS,
    (_m, str: string | undefined) => str ?? ' ',
  );
  const flat = noComments.replace(/\s/g, ' ').replace(/[^ -~]/g, ' ');
  const found: string[] = [];
  for (const m of flat.matchAll(
    /(import|export)([ ]+type(?![ ]+from[ ]*['"])[ {*])?[^;'"]*?from[ ]*['"]([^'"]+)['"]/g,
  )) {
    if (m[2] === undefined && m[3] !== undefined) found.push(m[3]);
  }
  for (const m of flat.matchAll(/import[ ]*[(][ ]*['"]([^'"]+)['"]/g)) {
    if (m[1] !== undefined) found.push(m[1]);
  }
  for (const m of flat.matchAll(/import[ ]*['"]([^'"]+)['"]/g)) {
    if (m[1] !== undefined) found.push(m[1]);
  }
  for (const _m of flat.matchAll(/import[ ]*[(][ ]*(?!['"])/g)) found.push(NON_LITERAL_IMPORT);
  return found;
}

function allowed(fromFile: string, specifier: string): boolean {
  if (!specifier.startsWith('.')) return false;
  const target = relative(SRC_DIR, resolve(dirname(fromFile), specifier))
    .split(sep)
    .join('/')
    .replace(/[.]ts$/, '');
  return target.startsWith('verify/') || ALLOWED.has(target);
}

function verifySources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...verifySources(path)); // corpus/ included: a source there is scanned too
    } else if (
      /[.](ts|mts|cts|tsx)$/.test(entry.name) &&
      !/[.]test[.](ts|mts|cts|tsx)$/.test(entry.name)
    ) {
      out.push(path);
    }
  }
  return out;
}

describe('the scanner', () => {
  it('finds runtime imports and skips type-only ones and comments', () => {
    const src = [
      "import type { Solution } from '../solver/solve';",
      "export type { Receipt } from './types';",
      '// import { solve } from "../solver/solve";',
      '/* import { simplify } from "../symbolic/simplify"; */',
      'import {',
      '  parse,',
      "} from '../parser/parser';",
      "import { type Foo, bar } from '../symbolic/simplify';",
      "export { verifyRoots } from './roots';",
      "const m = await import('../cas/cas');",
    ].join(NEWLINE);
    expect(runtimeSpecifiers(src)).toEqual([
      '../parser/parser',
      '../symbolic/simplify',
      './roots',
      '../cas/cas',
    ]);
  });

  it('reports a dynamic import whose argument is not a plain string literal', () => {
    // allowed() rejects the marker because it does not start with a dot.
    expect(runtimeSpecifiers('const n = import(`../cas/cas`);')).toEqual([
      '<non-literal import()>',
    ]);
    expect(runtimeSpecifiers('const n = import(path);')).toEqual(['<non-literal import()>']);
    expect(allowed(join(VERIFY_DIR, 'roots.ts'), '<non-literal import()>')).toBe(false);
  });

  it('does not take a comment opener inside a string literal for a comment', () => {
    const src = `const g = '/*'; import { solve } from '../solver/solve'; const h = '*/';`;
    expect(runtimeSpecifiers(src)).toEqual(['../solver/solve']);
    const line = `const u = "http://x"; import { solve } from '../solver/solve';`;
    expect(runtimeSpecifiers(line)).toEqual(['../solver/solve']);
  });

  it('treats a default import named type as a runtime import', () => {
    expect(runtimeSpecifiers("import type from '../solver/solve';")).toEqual(['../solver/solve']);
    expect(runtimeSpecifiers("import type, { a } from '../solver/solve';")).toEqual([
      '../solver/solve',
    ]);
    expect(runtimeSpecifiers("import type * as S from '../solver/solve';")).toEqual([]);
  });

  it('applies the allowlist relative to src/', () => {
    const file = join(VERIFY_DIR, 'roots.ts');
    expect(allowed(file, '../parser/parser')).toBe(true);
    expect(allowed(file, '../parser/ast')).toBe(true);
    expect(allowed(file, '../problems/templates/seeded-rng')).toBe(true);
    expect(allowed(file, './poly')).toBe(true);
    expect(allowed(file, '../parser/evaluator')).toBe(false);
    expect(allowed(file, '../solver/solve')).toBe(false);
    expect(allowed(file, 'mathjs')).toBe(false);
    expect(allowed(join(VERIFY_DIR, 'fixtures', 'receipts.ts'), '../../parser/parser')).toBe(true);
    expect(allowed(join(VERIFY_DIR, 'fixtures', 'receipts.ts'), '../roots')).toBe(true);
  });
});

describe('P2: verify/ imports at runtime only the allowlist', () => {
  const files = verifySources(VERIFY_DIR);

  it('scans the verify sources', () => {
    expect(files.map((f) => relative(VERIFY_DIR, f).split(sep).join('/'))).toEqual(
      expect.arrayContaining([
        'types.ts',
        'verdict.ts',
        'roots.ts',
        'interp.ts',
        'poly.ts',
        'fixtures/receipts.ts',
      ]),
    );
  });

  it.each(files.map((f) => [relative(VERIFY_DIR, f).split(sep).join('/'), f]))(
    '%s',
    (_name, file) => {
      const bad = runtimeSpecifiers(readFileSync(file, 'utf8')).filter((s) => !allowed(file, s));
      expect(bad).toEqual([]);
    },
  );
});
```

`runtimeSpecifiers` is exported only so the file reads as a module; nothing imports it. The scanner strips comments in one pass that keeps string literals whole, treats `import type from` as a runtime import, and reports a dynamic `import(` with a non-literal argument as `<non-literal import()>` (which `allowed()` rejects); it scans every `.ts`, `.mts`, `.cts` and `.tsx` non-test file under `verify/`, `corpus/` included (Task 12 fix round 1). The allow-list holds exactly three targets: the parser, the AST and `problems/templates/seeded-rng` (revision ruling 6, Global Constraint 13). `seeded-rng.ts` is allowed because it imports nothing (a dependency-free leaf), not because the verify core is its only user: on 2026-11-17 its runtime importers are `problems/templates/template-engine.ts`, `problems/templates/index.ts`, `equivalence/equivalence.ts` and `symbolic/integrate-multi.ts`, and several test files (`solver/solve.test.ts` among them) import it; no runtime file under `solver/` does (`grep -rn "seeded-rng" packages/math-engine/src --include=*.ts`). `probe.ts` (Task 4) is its only importer under `verify/`. Adding any other target to `ALLOWED` needs a new ruling.

- [ ] **Step 4: Timing (6.1, acceptance 11).** Create `packages/math-engine/src/verify/roots.timing.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { verifyRoots } from './roots';

describe('verifyRoots timing (6.1)', () => {
  it('has a median under 5 ms on the cubic (20 ms when CI is set)', () => {
    const claim = {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    } as const;
    // Ruling 8: the budget clock is injected (it never runs out), so only the measurement below
    // reads the real clock; the receipt itself never depends on it.
    const opts = { now: () => 0 } as const;
    for (let i = 0; i < 5; i++) verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', claim, opts);
    const times: number[] = [];
    for (let i = 0; i < 50; i++) {
      const start = performance.now();
      verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', claim, opts);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    const median = ((times[24] ?? 0) + (times[25] ?? 0)) / 2;
    expect(median).toBeLessThan(process.env['CI'] ? 20 : 5);
  });

  // The linear-cost bounds are not repeated here: roots.test.ts holds the continuity certificate's
  // (ruling 40: 334 sin terms, 40 claims, under 1000 ms), the sign scan's, the Sturm count's and the
  // degree-64 polynomial cell certificate's (ruling 59), each under 1000 ms.
});
```

Spec 6.1 says to replace this with the Vitest 5 benchmark API "once verified (0.4)". Verified against the installed Vitest 5.1.1 (`packages/math-engine/node_modules/vitest/package.json`) on 2026-11-17: `bench` is a test-context fixture marked `@experimental` (`test(name, async ({ bench }) => { await bench(name, fn).run(); })`, types in `node_modules/vitest/dist/chunks/config.d.*.d.ts`, `interface TestBenchmark` and `BenchmarkProvider`), and the repository runs its benchmarks as `packages/math-engine/benchmarks/*.bench.ts` under the root `bench` script (`vitest bench`, project `@nextcalc/math-engine (bench)`), outside the `turbo run test` gate. Acceptance 11 must hold in the gate, so keep this assertion test under `vitest run`; do not add a `.bench.ts` in this slice. Record in the task report that the replacement stays deferred while `bench` is experimental and outside the gate.

- [ ] **Step 5: Run.**
  Run (Git Bash, repository root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/determinism.test.ts packages/math-engine/src/verify/budget.test.ts packages/math-engine/src/verify/import-fence.test.ts packages/math-engine/src/verify/roots.timing.test.ts`
  Expected: PASS (exit 0), 4 files. Counts: determinism 30 (29 fixture calls + 1), budget 7 (2 + 1 latch + 3 + 1), import fence 6 plus one per scanned non-test file (`index.ts`, `types.ts`, `verdict.ts`, `rational.ts`, `format.ts`, `probe.ts`, `interp.ts`, `poly.ts`, `roots.ts`, `fixtures/audit-2026-11-16.ts`, `fixtures/receipts.ts`: 11, so 17), timing 1; 55 tests in all (amended in Task 12 fix round 1: the latch test and the scanner evasion tests).

- [ ] **Step 6: Demonstrate the fence (acceptance 5; run after Step 7).** Add the line `import { solve } from '../solver/solve';` at the top of `packages/math-engine/src/verify/format.ts`, then run:
  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/import-fence.test.ts`
  Expected: FAIL (exit 1), the `format.ts` case reports `['../solver/solve']`. (The repository has no git hooks, so the commit below runs no gate.)
  Commit that state (no other gate runs on it), then revert it:

```bash
git add packages/math-engine/src/verify/format.ts
git commit -F - <<'MSG'
test(math-engine): demonstrate the verify import fence (reverted in the next commit)

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
git revert --no-commit HEAD
git commit -F - <<'MSG'
revert: remove the import-fence demonstration from verify/format.ts

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

  Run: `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/import-fence.test.ts`
  Expected: PASS (exit 0). Record both commit shas in the task report for the PR description.

- [ ] **Step 7: Verify and commit.**
  Run: `pnpm.exe exec tsc -b packages/math-engine`
  Expected: exit 0, no output.
  Run: `pnpm.exe exec biome check --error-on-warnings packages/math-engine/src/verify`
  Expected: exit 0, no diagnostics. The code blocks above are already Biome-formatted; if Biome reports `format` only, run `pnpm.exe exec biome check --write packages/math-engine/src/verify` and re-run the check.

```bash
git add packages/math-engine/src/verify/determinism.test.ts packages/math-engine/src/verify/budget.test.ts packages/math-engine/src/verify/import-fence.test.ts packages/math-engine/src/verify/roots.timing.test.ts
git commit -F - <<'MSG'
test(math-engine): add determinism, budget, import-fence and timing gates for verify

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

Run Step 7 before Step 6, so the four gate files are committed before the demonstration commit and its revert.

---

## Task 13: Property tests (a) to (f) and the corpus guard

**Files:**
- Create: `packages/math-engine/src/verify/roots.property.test.ts`, `packages/math-engine/src/verify/roots.corpus.test.ts`
- Modify (Step 5 only, and only when a coverage floor is missed): the `verify/` test files of Tasks 1 to 12 that own the uncovered source (tests added, no assertion changed)

**Tier:** integration (the tests call the producers, so a failure may be a producer bug to triage, not a verifier bug)

**Interfaces:**
- Consumes: `verifyRoots`, `RootsClaim` (Tasks 9, 10); `solve` from `../solver/solve` (signature `solve(equation: string | ExpressionNode, variable = 'x', options: { method?: 'auto' | 'numerical'; initialGuess?: number; trace?: TraceCollector } = {}): SolveResult`, search `export function solve(` in `packages/math-engine/src/solver/solve.ts`, :803 on 2026-11-17; `SolveResult` is `{ kind: 'set'; roots: readonly Solution[]; complete: boolean } | { kind: 'allReals' } | { kind: 'none' }` at :79-82, and `Solution.value` is `number | Complex` with `Complex`'s `readonly real` and `readonly imag`, so a `SolveResult` is assignable to `RootsClaim` as it stands; test files are outside the fence, 6.1); `createDefaultTemplateEngine` from `../problems/templates` (`problems/templates/index.ts:36`), `TemplateEngine.getAll()` (search `getAll(): ProblemTemplate[]`, :592), `generate(templateId: string, seed: string | number): ProblemInstance` (:280), `ProblemTemplate.canonical?: (params: TemplateParams) => CanonicalSpec` (:247), `ProblemInstance.parameters` (:151) and `ProblemInstance.graded?: GradedAnswer` (:157), whose `solutions` variant is `{ kind: 'solutions'; equation: string; variable: string; values: ReadonlyArray<number> }` (real values only; search `export type GradedAnswer` in `problems/templates/template-engine.ts`, :122-128 on 2026-11-17); fast-check (`fc.assert`, `fc.property`, `fc.integer`, `fc.nat`; pinned in the `pnpm-workspace.yaml` catalog, installed version in `packages/math-engine/node_modules/fast-check/package.json`, 4.10.2 on 2026-11-17).
- Claims (revision rulings 2 and 7): properties (e) and (f) verify `solve()`'s own `SolveResult` as the claim, passed to `verifyRoots` unchanged (`kind` and `complete` are solve's claim; neither is overridden to `complete: true`); the template answer keys, which carry no `complete` flag, are verified as `complete` claims (spec 6.1, corpus guard).
- Produces: nothing consumed later; the report lists every producer bug found (acceptance 4).

- [ ] **Step 1: Property tests.** Create `packages/math-engine/src/verify/roots.property.test.ts`:

```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type SolveResult, solve } from '../solver/solve';
import { type RootsClaim, verifyRoots } from './roots';

const OPTS = { now: () => 0 } as const;
/** Fixed fast-check seed (the repository's property-test convention), so every run draws the same cases. */
const SEED = 20261116;

/** Integer coefficients a0..an of the product of (x - r). */
function expand(roots: readonly number[]): number[] {
  let c = [1];
  for (const r of roots) {
    const next = Array.from({ length: c.length + 1 }, () => 0);
    c.forEach((a, i) => {
      next[i + 1] = (next[i + 1] ?? 0) + a;
      next[i] = (next[i] ?? 0) - r * a;
    });
    c = next;
  }
  return c;
}

/** The expanded equation text, e.g. 'x^3 + (-3)*x^2 + (2)*x = 0'. */
function equationText(roots: readonly number[]): string {
  const c = expand(roots);
  const terms: string[] = [];
  for (let k = c.length - 1; k >= 0; k--) {
    const a = c[k] ?? 0;
    if (a === 0) continue;
    const power = k === 1 ? 'x' : `x^${k}`;
    terms.push(k === 0 ? `(${a})` : a === 1 ? power : `(${a})*${power}`);
  }
  return `${terms.join(' + ')} = 0`;
}

const distinct = (xs: readonly number[]): number[] => [...new Set(xs)];
const claimOf = (values: readonly number[]): RootsClaim => ({
  kind: 'set',
  roots: values.map((value) => ({ value })),
  complete: true,
});
const r8 = fc.integer({ min: -8, max: 8 });

describe('roots properties (6.1)', () => {
  it('(a) the exact distinct roots of an integer cubic are proved', () => {
    fc.assert(
      fc.property(r8, r8, r8, (a, b, c) => {
        const r = verifyRoots(equationText([a, b, c]), 'x', claimOf(distinct([a, b, c])), OPTS);
        expect(r.verdict).toBe('proved');
      }),
      { seed: SEED, numRuns: 500 },
    );
  }, 60_000);

  it('(b) dropping one distinct root is refuted by roots.sturmCount', () => {
    fc.assert(
      fc.property(r8, r8, r8, fc.nat(), (a, b, c, k) => {
        const roots = distinct([a, b, c]);
        const kept = roots.filter((_, i) => i !== k % roots.length);
        const r = verifyRoots(equationText([a, b, c]), 'x', claimOf(kept), OPTS);
        expect(r.verdict).toBe('refuted');
        expect(r.checks.find((x) => x.checkId === 'roots.sturmCount')?.status).toBe('fail');
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 60_000);

  it('(c) p/q is proved for q*x - p = 0 with q <= 12', () => {
    fc.assert(
      fc.property(fc.integer({ min: -60, max: 60 }), fc.integer({ min: 1, max: 12 }), (p, q) => {
        const r = verifyRoots(`${q}*x - (${p}) = 0`, 'x', claimOf([p / q]), OPTS);
        expect(r.verdict).toBe('proved');
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 60_000);

  it('(d) a root moved by 1e-3 * max(1, abs(r)) is refuted', () => {
    fc.assert(
      fc.property(r8, r8, r8, fc.nat(), (a, b, c, k) => {
        const roots = distinct([a, b, c]);
        const i = k % roots.length;
        const moved = roots.map((r, j) => (j === i ? r + 1e-3 * Math.max(1, Math.abs(r)) : r));
        expect(verifyRoots(equationText([a, b, c]), 'x', claimOf(moved), OPTS).verdict).toBe('refuted');
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 60_000);

  it('(e) solve() on every (x - r1)^2 (x - r2) with r1 != r2 in [-8, 8] is never refuted', () => {
    const refuted: string[] = [];
    for (let r1 = -8; r1 <= 8; r1++) {
      for (let r2 = -8; r2 <= 8; r2++) {
        if (r1 === r2) continue;
        const equation = equationText([r1, r1, r2]);
        // Rulings 2 and 7: the claim is solve()'s own SolveResult (its kind and complete).
        const receipt = verifyRoots(equation, 'x', solve(equation, 'x'), OPTS);
        if (receipt.verdict === 'refuted') refuted.push(`${equation} -> ${receipt.claim}`);
      }
    }
    expect(refuted).toEqual([]);
  }, 60_000);

  it('(f) solve() on every (x - r)^3 (x - s) is never refuted by exactIsolation or substitute', () => {
    const verifierBugs: string[] = [];
    const producerBugs: string[] = [];
    for (let r = -6; r <= 6; r++) {
      for (let s = -6; s <= 6; s++) {
        if (r === s) continue;
        const equation = equationText([r, r, r, s]);
        let result: SolveResult;
        try {
          result = solve(equation, 'x');
        } catch (error) {
          producerBugs.push(`${equation}: solve threw ${String(error)}`);
          continue;
        }
        const receipt = verifyRoots(equation, 'x', result, OPTS);
        if (result.kind === 'set') {
          for (const t of [r, s]) {
            const near = result.roots.some(({ value }) => typeof value === 'number' && Math.abs(value - t) <= 1e-4 * Math.max(1, Math.abs(t)));
            if (!near) producerBugs.push(`${equation} -> ${receipt.claim}: no value near ${t}`);
          }
        } else {
          producerBugs.push(`${equation} -> ${receipt.claim}: ${result.kind}, no value near ${r} or ${s}`);
        }
        for (const check of receipt.checks.filter((c) => c.status === 'fail')) {
          const line = `${equation} -> ${receipt.claim}: ${check.checkId}`;
          if (check.checkId === 'roots.exactIsolation' || check.checkId === 'roots.substitute') verifierBugs.push(line);
          else producerBugs.push(line);
        }
      }
    }
    if (producerBugs.length > 0) process.stdout.write(`producer bugs (file each one):${String.fromCharCode(10)}${producerBugs.join(String.fromCharCode(10))}${String.fromCharCode(10)}`);
    expect(verifierBugs).toEqual([]);
  }, 60_000);
});
```

Spec 6.1 phrases (e) and (f) over "integers r1 ≠ r2" and "r ≠ s"; this plan enumerates every pair (272 and 156 cases) instead of sampling them, which covers the same set exhaustively. Spec 6.1 also says each output is "verified as a `complete` claim"; revision ruling 7 (ruling 2 applied to the property tests) replaces that with solve's own claim: (e) and (f) verify `solve()`'s own `SolveResult` as the claim, so the tests pass it to `verifyRoots` unchanged (spec-delta entry 23 carries the matching 6.1 wording). For (e), a cubic with integer coefficients takes solve's closed form, which reports `complete: true` when every root passes its back-substitution check and `complete: false` otherwise (`solve.ts`, the doc comment of `solve`); either claim must not be refuted, and a `complete: true` claim that misses a root is refuted by `roots.sturmCount`. For (f), a quartic is not a closed-form case (degree ≤ 3 only), so solve returns its multi-start set with `complete: false`: the receipt judges each member, `roots.sturmCount` does not run, and a missing root is not a refutation (an incomplete set claims none), so (f) counts it itself (controller Ruling 74, spec 6.1): a set with no real value within 1e-4·max(1, abs(t)) of t = r or t = s is listed as a producer bug (`no value near t`), and a result that is not a set (`allReals` or `none`) is listed once as `<kind>, no value near r or s` (controller Ruling 75). These checks are not vacuous: with solve's multi-start set mutated to `.slice(1)`, (f) lists all 156 cases; with solve mutated to return `{ kind: 'none' }` for r = 1, s = 2, it lists exactly that case; on the 2026-11-17 solver it lists none. A thrown error, an `allReals` or `none` result, or a fail of any check other than `roots.exactIsolation` and `roots.substitute` is listed as a producer bug. If (e) fails, read each listed claim: a solver output that misses a root is a producer bug (file it with the equation and stop, per Global Constraint 5); a refutation of a correct claim is a verifier bug in `roots.ts`. Revision ruling 30 can only lower a pass (every fail precondition keeps the residual scale, controller ruling 21), so it cannot add a refutation; on the 2026-11-17 solver it changes no `roots.substitute` outcome of (e) or (f) at all: all 544 real claims of (e) and all 312 of (f) pass `roots.substitute` under both the old and the new rules (`C:/Users/alber/.claude-tmp/s1/c2/a1/census-output.txt`). Properties (a) to (d) run on the fixed fast-check seed `SEED = 20261116`, the repository's property-test convention, so every run draws the same cases (Task 13 carry note 5: fixed seeds).

- [ ] **Step 2: The corpus guard.** Create `packages/math-engine/src/verify/roots.corpus.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createDefaultTemplateEngine } from '../problems/templates';
import { solve } from '../solver/solve';
import { verifyRoots } from './roots';

const OPTS = { now: () => 0 } as const;

describe('corpus guard (6.1): verified answer keys are never refuted', () => {
  it('2*x^2 - 3*x - 5 = 0 from test/competitive-accuracy.test.ts (test 01a)', () => {
    const equation = '2*x^2 - 3*x - 5 = 0';
    const r = verifyRoots(equation, 'x', solve(equation, 'x'), OPTS);
    expect(r.verdict).not.toBe('refuted');
  });

  it('every solutions template over seeds 1..200', () => {
    const engine = createDefaultTemplateEngine();
    const ids = engine
      .getAll()
      .filter((t) => t.canonical !== undefined && t.canonical(engine.generate(t.id, 1).parameters).kind === 'solutions')
      .map((t) => t.id);
    expect(ids.length).toBeGreaterThan(0);
    const refuted: string[] = [];
    let verified = 0;
    for (const id of ids) {
      for (let seed = 1; seed <= 200; seed++) {
        const graded = engine.generate(id, seed).graded;
        if (graded?.kind !== 'solutions') continue;
        verified++;
        const claim = { kind: 'set', roots: graded.values.map((value) => ({ value })), complete: true } as const;
        const r = verifyRoots(graded.equation, graded.variable, claim, OPTS);
        if (r.verdict === 'refuted') {
          const failing = r.checks.filter((c) => c.status === 'fail').map((c) => c.checkId);
          refuted.push(`${id} seed ${seed}: ${graded.equation} -> ${r.claim} (${failing.join(', ')})`);
        }
      }
    }
    expect(verified).toBeGreaterThan(0);
    expect(refuted).toEqual([]);
  }, 120_000);
});
```

The first case verifies `solve()`'s own result (ruling 2), as in (e); its source is `packages/math-engine/test/competitive-accuracy.test.ts`, test `01a` (search `solve('2*x^2 - 3*x - 5 = 0')`; the `it` is at :27 and that call at :28 on 2026-11-17). The `solutions` answer keys come from `solve()` (the `case 'solutions'` branch of `computeGraded` in `problems/templates/template-engine.ts`; search `const result = solve(spec.equation, spec.variable)`, about :363 on 2026-11-17): a key exists only when solve returned a non-empty `set` (complete or not), and a complex root with abs(imag) ≤ 1e-9 enters as its real part, while any other complex root drops the key. The key does not record solve's `complete` flag, so it is verified as a `complete` claim (spec 6.1: the grader treats the key as the whole answer). On 2026-11-17 the four `solutions` templates are polynomial (`problems/templates/algebra-templates.ts`): `linear-equation-basic` (`a*x + b = c`, :89), `quadratic-equation-basic` (`a*x^2 + b*x + c = 0`, :183), `absolute-value-equation` (keyed as the expanded quadratic `x^2 + 2a*x + (a^2 - b^2) = 0`, for example `x^2 + -16*x + 0 = 0`, :529) and `radical-equation-square` (`x + a = b^2` written with the square evaluated, for example `x + 2 = 16`, :586), so the exact kernels (`roots.exactIsolation`, `roots.sturmCount`) apply to every key. A refutation here is a verifier bug or a real producer bug, and it blocks the slice until triaged (6.1 acceptance 4): fix a verifier bug in `roots.ts`; report a producer or answer-key bug with its template id and seed and stop.

- [ ] **Step 3: Run.**
  Run (Git Bash, repository root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/verify/roots.property.test.ts packages/math-engine/src/verify/roots.corpus.test.ts`
  Expected: PASS (exit 0), 2 files, 8 tests (property 6, corpus 2). Copy any "producer bugs" lines that (f) printed into the task report.

- [ ] **Step 4: Verify and commit.**
  Run: `pnpm.exe exec tsc -b packages/math-engine`
  Expected: exit 0, no output.
  Run: `pnpm.exe exec biome check --error-on-warnings packages/math-engine/src/verify`
  Expected: exit 0, no diagnostics. The drafts above keep long lines, and Biome wraps every line past the 100-column `lineWidth`. In `roots.property.test.ts` that is the `expect(verifyRoots(...)).toBe('refuted')` line of (d), and in (f) the `const near = result.roots.some(...)` line, the `else` branch's `producerBugs.push(...)` line, the `if (check.checkId === ...) verifierBugs.push(line)` line and the `process.stdout.write(...)` line. (f)'s 103-column `it(...)` title stays, because Biome does not break a string literal. In `roots.corpus.test.ts` it is the `.filter(...)` call, the `const claim = {...} as const` object and the `refuted.push(...)` call. If Biome reports only formatting, run `pnpm.exe exec biome check --write packages/math-engine/src/verify` and re-run the check.

```bash
git add packages/math-engine/src/verify/roots.property.test.ts packages/math-engine/src/verify/roots.corpus.test.ts
git commit -F - <<'MSG'
test(math-engine): add root-verifier properties and the solutions corpus guard

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

- [ ] **Step 5: Coverage checkpoint** (the engine's floors have thin margins: branches 81.27 measured against a floor of 81, functions 93.74 against 93; the verify core adds about 3,000 branch-dense lines). From the repository root in Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`:
  Run: `MSYS_NO_PATHCONV=1 pnpm.exe exec turbo run //#coverage --force` (`--force` bypasses Turbo's cache: without it a cache hit replays a stored log, so nothing runs and no new coverage is measured)
  Expected: exit 0, and no Vitest line `ERROR: Coverage for <metric> (<n>%) does not meet "packages/math-engine/**" threshold (<floor>%)` (floors 91 / 93 / 81 / 90 for lines / functions / branches / statements in root `vitest.config.ts`; measured 91.50 / 93.74 / 81.27 / 90.23 on 2026-11-17). If a floor is missed, read the text-reporter rows under `packages/math-engine/src/verify/` (the `text` reporter prints uncovered line numbers per file), add tests for the uncovered branches to the test file of the task that owns the source file (for example `roots.ts` branches the 43 tests of Tasks 9 and 10 leave uncovered, in `roots.test.ts` (Task 10's x^25 tests already cover `too-large` and the polynomial `roots.signScan`), `evalDual` and `evalInterval` rows the oracle does not draw in `interp.test.ts`), commit them (`test(math-engine): cover <file> branches`), and re-run. Never edit a threshold (`vitest.config.ts` is not in this plan). A floor still missed after that is BLOCKED, reported with Vitest's line.

---

## Task 14: The `witness` message namespace in 8 locales and its coverage test

**Files:**
- Modify: `apps/web/messages/en.json`, `ru.json`, `es.json`, `uk.json`, `de.json`, `fr.json`, `ja.json`, `zh.json` (add the top-level `witness` object only)
- Create: `apps/web/test/i18n/witness-keys.test.ts`

**Tier:** integration (seven translations; the existing `apps/web/test/i18n/parity.test.ts` and `apps/web/test/i18n/message-parity.test.ts` require every en key, with the same top-level ICU argument names, in all 8 files at once, so the namespace lands in all 8 locales in this one task. `apps/web/global.d.ts` types next-intl's `Messages` from `messages/en.json`, so the en object below also becomes the compile-time key set every `witness` translator call is checked against)

**Interfaces:**
- Consumes: the runtime lists `VERDICTS`, `WITNESS_KINDS`, `CHECK_IDS`, `OBLIGATION_IDS`, `SKIP_REASONS`, `ASSUMPTION_IDS` from `@nextcalc/math-engine/verify` (Task 1); the params table of Task 9 (ICU argument names).
- Produces (used by Tasks 15 to 17; S3 and S4 append ids): the `witness` namespace below. Ids with dots nest (next-intl reads `checks.roots.finite.title` as nested objects), so `roots.finite` is `checks.roots.finite`, `angle.radians` is `assumptions.angle.radians`.

Rules for every locale (4.4, 4.5, P9, P14): the same keys and the same ICU argument names as en; real translations, not English copies (the code names `log`, `x`, and the bracket notation `[{lo}, {hi}]` stay); no ASCII apostrophe anywhere in a message (ICU treats it as a quote character next to `{` or `#`): French uses U+2019, Ukrainian uses U+02BC or avoids the word; no glyph characters ◆ ✓ ◌ ✕ ∎ ⚠ as text; only code points the glyph-coverage test of Task 15 allows (Latin, Latin Extended, Cyrillic, Greek, General Punctuation U+2000-206F, and for ja and zh the CJK and kana blocks and fullwidth forms). Plural messages use each language's CLDR categories (ru and uk: `one`, `few`, `many`, `other`; ja and zh: `other` only).

- [ ] **Step 1: Failing test.** Create `apps/web/test/i18n/witness-keys.test.ts`:

```ts
/**
 * i18n coverage for the witness namespace (spec 4.4, P5, P14), driven by the runtime id lists of
 * @nextcalc/math-engine/verify in the pattern of test/i18n/solver-step-rules.test.ts.
 */
import {
  ASSUMPTION_IDS,
  CHECK_IDS,
  OBLIGATION_IDS,
  SKIP_REASONS,
  VERDICTS,
  WITNESS_KINDS,
} from '@nextcalc/math-engine/verify';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import fr from '@/messages/fr.json';
import ja from '@/messages/ja.json';
import ru from '@/messages/ru.json';
import uk from '@/messages/uk.json';
import zh from '@/messages/zh.json';

// test/setup.ts mocks next-intl; the ICU check below needs the real createTranslator.
vi.unmock('next-intl');

const LOCALES = { en, de, es, fr, ja, ru, uk, zh } as const;

/** The sampling checks of P5 that S1 ships; S3 and S4 append theirs. */
const SAMPLING_CHECKS: readonly string[] = ['roots.allRealsProbe', 'roots.signScan'];

function lookup(root: unknown, dotted: string): unknown {
  return dotted.split('.').reduce<unknown>((node, segment) => {
    if (typeof node === 'object' && node !== null && Object.hasOwn(node, segment)) {
      return (node as Readonly<Record<string, unknown>>)[segment];
    }
    return undefined;
  }, root);
}

function args(message: string): string[] {
  return [...message.matchAll(/[{]([A-Za-z0-9_]+)/g)].map((m) => m[1] ?? '');
}

function requiredKeys(): string[] {
  const keys: string[] = [];
  for (const v of VERDICTS) keys.push(`verdict.${v}.label`, `verdict.${v}.summary`);
  for (const id of OBLIGATION_IDS) keys.push(`obligations.${id}`);
  for (const id of CHECK_IDS)
    for (const part of ['title', 'summary', 'line', 'fail']) keys.push(`checks.${id}.${part}`);
  for (const r of SKIP_REASONS) keys.push(`skip.${r}`);
  for (const id of ASSUMPTION_IDS) keys.push(`assumptions.${id}`);
  for (const k of WITNESS_KINDS) keys.push(`witnessKind.${k}`);
  // Controller ruling 88: the engine's roots.finite value witness (expected 'a finite number').
  keys.push('witnessKind.notFinite');
  // Controller ruling 90: the engine's English 'undefined' (the `actual` of a domain or pole point).
  keys.push('witnessKind.undefinedValue');
  keys.push('claim.complete', 'claim.completeComplex', 'claim.some', 'answer.noVerified');
  // Controller ruling 92: the engine's English claim constants (verify/roots.ts claimTextOf).
  keys.push('claim.allReals', 'claim.none', 'claim.noSolution', 'claim.noneFound');
  // Controller ruling 94: the pending seal shows a word; VERDICTS has no 'pending'.
  keys.push('verdict.pending.label');
  keys.push(
    'receipt.open',
    'receipt.close',
    'receipt.rejectedOutput',
    'receipt.seed',
    'receipt.separator',
  );
  return keys;
}

describe.each(Object.entries(LOCALES))('witness messages: %s', (locale, messages) => {
  const witness = lookup(messages, 'witness');

  it('has every key, non-empty', () => {
    const missing = requiredKeys().filter((key) => {
      const value = lookup(witness, key);
      return typeof value !== 'string' || value.trim() === '';
    });
    expect(missing).toEqual([]);
  });

  it('is translated, not copied, and has no ASCII apostrophe (P14)', () => {
    /** Keys whose correct translation is spelled exactly as in English. */
    const SAME_OK = new Set(['fr:verdict.checked.summary']);
    const enWitness = lookup(en, 'witness');
    const copied = requiredKeys().filter((key) => {
      const value = String(lookup(witness, key));
      return (
        locale !== 'en' &&
        !SAME_OK.has(`${locale}:${key}`) &&
        value === String(lookup(enWitness, key)) &&
        /[A-Za-z]{4}/.test(value)
      );
    });
    expect(copied).toEqual([]);
    expect(requiredKeys().filter((key) => String(lookup(witness, key)).includes("'"))).toEqual([]);
  });

  it('states the range of every sampling check (P5)', () => {
    for (const id of SAMPLING_CHECKS) {
      const summary = String(lookup(witness, `checks.${id}.summary`));
      expect(args(summary)).toEqual(expect.arrayContaining(['samples', 'lo', 'hi']));
      // Controller ruling 87: the allRealsProbe range line also names the far probes it checked.
      if (id === 'roots.allRealsProbe') expect(args(summary)).toContain('far');
    }
  });

  it('names x and actual in roots.substitute.fail (4.4)', () => {
    expect(args(String(lookup(witness, 'checks.roots.substitute.fail')))).toEqual(
      expect.arrayContaining(['x', 'actual']),
    );
  });

  it('uses only the params a check emits (Task 9 params table)', () => {
    const lineParams: Readonly<Record<string, readonly string[]>> = {
      'roots.finite': ['count'],
      'roots.identicallyZero': [],
      'roots.allRealsProbe': ['samples', 'lo', 'hi', 'far'],
      'roots.substitute': ['count'],
      'roots.exactIsolation': ['count', 'halfWidth'],
      'roots.sturmCount': ['roots', 'claims'],
      'roots.signScan': ['samples', 'lo', 'hi'],
    };
    const failParams: Readonly<Record<string, readonly string[]>> = {
      'roots.finite': ['value'],
      'roots.identicallyZero': ['x', 'actual'],
      'roots.allRealsProbe': ['x', 'actual'],
      'roots.substitute': ['x', 'actual'],
      'roots.exactIsolation': ['x', 'actual'],
      'roots.sturmCount': [],
      'roots.signScan': ['a', 'b'],
    };
    for (const id of CHECK_IDS) {
      const line = lineParams[id] ?? [];
      const fail = [...line, ...(failParams[id] ?? [])];
      for (const part of ['summary', 'line']) {
        for (const a of args(String(lookup(witness, `checks.${id}.${part}`))))
          expect({ id, part, a, ok: line.includes(a) }).toEqual({ id, part, a, ok: true });
      }
      for (const a of args(String(lookup(witness, `checks.${id}.fail`))))
        expect({ id, a, ok: fail.includes(a) }).toEqual({ id, a, ok: true });
    }
  });

  it('every message formats, and plurals use exactly the CLDR categories of the locale', () => {
    const t = createTranslator({
      // Reason for the cast: Object.entries widens the LOCALES keys to string; they are the locales.
      locale: locale as keyof typeof LOCALES,
      messages,
      namespace: 'witness',
      onError: (error) => {
        throw error;
      },
    });
    const params = {
      count: 3,
      value: 'NaN',
      x: '1',
      actual: '2',
      halfWidth: '1e-9',
      samples: 2001,
      lo: '-5',
      hi: '5',
      far: '±10^1',
      a: '1',
      b: '2',
      roots: 2,
      claims: 2,
      seed: 's',
      at: 'x = 1',
      expected: '0',
      variable: 'x',
      fLo: '-1',
      fHi: '1',
      min: '0',
      max: '1',
      claim: '2',
    };
    const cldr = new Set(new Intl.PluralRules(locale).resolvedOptions().pluralCategories);
    // CLDR 'many' selects only millions and compact forms in es and fr; no sample count reaches it.
    if (locale === 'es' || locale === 'fr') cldr.delete('many');
    for (const key of requiredKeys()) {
      // Reason for the casts: the key is a runtime string from the id lists, and next-intl types
      // keys and values from en.json, which a dynamic key and a shared params bag cannot satisfy.
      expect(() => t(key as never, params as never)).not.toThrow();
      const message = String(lookup(witness, key));
      if (!message.includes(', plural,')) continue;
      const categories = new Set(
        [...message.matchAll(/(zero|one|two|few|many|other)[ ]*[{]/g)].map((m) => m[1]),
      );
      expect({ key, categories: [...categories].sort() }).toEqual({
        key,
        categories: [...cldr].sort(),
      });
    }
  });
});
```

  Run (Git Bash at the repository root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/i18n/witness-keys.test.ts`
  Expected: FAIL (exit 1), `Tests  31 failed | 9 passed (40)`: for all 8 locales "has every key" (lists every key as missing), "states the range of every sampling check" and "names x and actual" fail (no `witness` namespace yet); "is translated, not copied" fails for the 7 non-en locales (a missing key reads as the string `undefined` in both catalogues, so it counts as copied); "uses only the params" (8) and en's P14 test pass.

- [ ] **Step 2: English.** Add this object as the top-level `"witness"` member of `apps/web/messages/en.json` (keep the file's existing key order; append it after the last top-level member, `"unitConverter"`):

```json
"witness": {
  "verdict": {
    "proved": { "label": "Proved", "summary": "Proved by exact computation" },
    "checked": { "label": "Checked", "summary": "{samples, plural, one {# point} other {# points}}" },
    "unverified": { "label": "Not checked", "summary": "The checks could not decide this answer" },
    "refuted": { "label": "Refuted", "summary": "A check found a counterexample" },
    "pending": { "label": "Checking" }
  },
  "obligations": {
    "roots": {
      "wellFormed": "The claimed values are numbers",
      "members": "Each claimed value is a solution",
      "complete": "No solution is missing",
      "identity": "Every real number is a solution"
    }
  },
  "checks": {
    "roots": {
      "finite": {
        "title": "Finite values",
        "summary": "Every claimed value is a finite number",
        "line": "Claimed values checked: {count}",
        "fail": "A claimed value is {value}, not a finite number"
      },
      "substitute": {
        "title": "Substitution",
        "summary": "Each claimed value satisfies the equation within rounding",
        "line": "Substituted {count} claimed values",
        "fail": "At x = {x} the equation gives {actual}, not 0"
      },
      "exactIsolation": {
        "title": "Exact isolation",
        "summary": "Each claimed value has exactly one true root within {halfWidth}",
        "line": "Each of {count} claimed values has exactly one root within {halfWidth}",
        "fail": "No root lies near x = {x}; the equation there gives {actual}"
      },
      "signScan": {
        "title": "Sign scan",
        "summary": "Scanned {samples} points on [{lo}, {hi}] for sign changes",
        "line": "No unclaimed sign change at {samples} points on [{lo}, {hi}]",
        "fail": "An unclaimed root lies between {a} and {b}"
      },
      "sturmCount": {
        "title": "Root count",
        "summary": "A Sturm sequence counts {roots} real roots",
        "line": "A Sturm sequence counts {roots} real roots; the answer lists {claims}",
        "fail": "A Sturm sequence counts {roots} real roots, but the answer lists {claims}"
      },
      "allRealsProbe": {
        "title": "All real numbers",
        "summary": "Checked at {samples} points on [{lo}, {hi}] and at x = {far}",
        "line": "The equation holds at {samples} points on [{lo}, {hi}] and at x = {far}",
        "fail": "At x = {x} the difference is {actual}, not 0"
      },
      "identicallyZero": {
        "title": "Exact identity",
        "summary": "Exact polynomial arithmetic reduces the equation to 0 = 0",
        "line": "The equation reduces exactly to 0 = 0",
        "fail": "At x = {x} the two sides differ by {actual}"
      }
    }
  },
  "skip": {
    "insufficient-samples": "Too few usable sample points",
    "domain-mismatch": "The two sides are defined at different points",
    "budget": "Out of time before this check ran",
    "unsupported": "This check does not apply to this input",
    "too-large": "Too large for exact arithmetic",
    "inconclusive": "The check could not decide",
    "unstable": "Two methods disagreed"
  },
  "assumptions": {
    "angle": { "radians": "Angles in radians", "degrees": "Angles in degrees" },
    "log": { "natural": "log means the natural logarithm" },
    "domain": {
      "real": "Real numbers only",
      "window": "Searched on [{lo}, {hi}]",
      "common": "Compared where both sides are defined"
    },
    "precision": { "float64": "Numeric checks use 64-bit floating point" },
    "constant": { "integration": "Equal up to a constant of integration" },
    "claim": { "some": "The answer lists solutions found, not necessarily all" }
  },
  "claim": {
    "complete": "All real solutions",
    "completeComplex": "All solutions, complex included",
    "some": "Solutions found",
    "allReals": "every real {variable}",
    "none": "no real solution",
    "noSolution": "{variable}: no solution",
    "noneFound": "{variable}: none found"
  },
  "answer": { "noVerified": "No verified answer" },
  "receipt": {
    "open": "Show receipt",
    "close": "Hide receipt",
    "rejectedOutput": "Rejected engine output",
    "seed": "Seed",
    "separator": ": "
  },
  "witnessKind": {
    "point": "At {at}: expected {expected}, got {actual}",
    "bracket": "A root of {variable} lies between {lo} and {hi}, where the values are {fLo} and {fHi}",
    "value": "Expected {expected}, got {actual}",
    "bound": "Over {samples} samples the values lie in [{min}, {max}], not {claim}",
    "notFinite": "Expected a finite number, got {actual}",
    "undefinedValue": "undefined"
  }
}
```

- [ ] **Step 3: The seven translations.** Add the same `"witness"` object, translated, as the last top-level member of `ru.json`, `es.json`, `uk.json`, `de.json`, `fr.json`, `ja.json` and `zh.json`, following the rules above. Use these fixed terms, so the seal reads the same everywhere:

| Key | ru | uk | es | de | fr | ja | zh |
|---|---|---|---|---|---|---|---|
| `verdict.proved.label` | Доказано | Доведено | Demostrado | Bewiesen | Démontré | 証明済み | 已证明 |
| `verdict.checked.label` | Проверено | Перевірено | Comprobado | Geprüft | Vérifié | 確認済み | 已核验 |
| `verdict.unverified.label` | Не проверено | Не перевірено | No comprobado | Nicht geprüft | Non vérifié | 未確認 | 未核验 |
| `verdict.refuted.label` | Опровергнуто | Спростовано | Refutado | Widerlegt | Réfuté | 反証済み | 已反驳 |
| `claim.complete` | Все действительные решения | Усі дійсні корені | Todas las soluciones reales | Alle reellen Lösungen | Toutes les solutions réelles | すべての実数解 | 所有实数解 |
| `claim.completeComplex` | Все решения, включая комплексные | Усі корені, включно з комплексними | Todas las soluciones, incluidas las complejas | Alle Lösungen, auch komplexe | Toutes les solutions, complexes comprises | 複素数解を含むすべての解 | 所有解（含复数解） |
| `claim.some` | Найденные решения | Знайдені корені | Soluciones encontradas | Gefundene Lösungen | Solutions trouvées | 見つかった解 | 已找到的解 |
| `claim.allReals` | любое действительное {variable} | будь-яке дійсне {variable} | todo {variable} real | jedes reelle {variable} | tout {variable} réel | すべての実数{variable} | 任意实数{variable} |
| `claim.none` | действительных решений нет | дійсних коренів немає | ninguna solución real | keine reelle Lösung | aucune solution réelle | 実数解なし | 无实数解 |
| `claim.noSolution` | {variable}: решений нет | {variable}: коренів немає | {variable}: sin solución | {variable}: keine Lösung | {variable} : aucune solution | {variable}: 解なし | {variable}：无解 |
| `claim.noneFound` | {variable}: не найдено | {variable}: не знайдено | {variable}: ninguna encontrada | {variable}: keine gefunden | {variable} : aucune trouvée | {variable}: 見つかりません | {variable}：未找到 |
| `verdict.pending.label` | Проверка | Перевірка | Comprobando | Wird geprüft | Vérification | 確認中 | 核验中 |
| `receipt.separator` | `: ` | `: ` | `: ` | `: ` | ` : ` | `: ` | `：` |
| `receipt.seed` | Начальное значение | Початкове значення | Semilla | Startwert | Graine | シード | 种子 |
| `answer.noVerified` | Нет проверенного ответа | Немає перевіреної відповіді | Ninguna respuesta verificada | Keine verifizierte Antwort | Aucune réponse vérifiée | 検証済みの答えはありません | 没有经过验证的答案 |

Controller ruling 87 (Step C: `roots.allRealsProbe` also emits `far`, a plain string naming the 16 far abscissae it probes besides the window, such as `±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15`, and revision ruling 37 requires the range line to name them): every locale's `checks.roots.allRealsProbe.summary` and `.line` use `{far}` next to `{samples}`, `{lo}` and `{hi}` (translated, with `x = {far}` kept), the test lists `far` among the `roots.allRealsProbe` line params, and "states the range of every sampling check" asserts that this summary names `far`. The test count is unchanged (40). The fr title of `checks.roots.substitute` is "Substitution des valeurs": the bare French word "Substitution" is spelled exactly as the English one, and the "translated, not copied" test, which this task does not loosen, rejects a four-letter-word copy. ru and uk write sample counts as `plural` sub-messages (accusative in the summaries, locative in the lines), keeping `{lo}`, `{hi}` and `{far}` outside the branches so that the top-level ICU argument names equal en's.

Review round 1 of Task 14 (fixes in the same files): the ICU test "every message formats, and plurals use exactly the CLDR categories of the locale" formats every required key with next-intl's real `createTranslator` (the file calls `vi.unmock('next-intl')`, as `real-messages.test.tsx` does) and requires each plural to use exactly the categories of `Intl.PluralRules(locale)` (es and fr without `many`), so the test count is 48 (6 per locale). Controller ruling 88: the engine's `roots.finite` value witness carries the English constant `expected: 'a finite number'` (`roots.ts`), so the namespace has one more key, `witnessKind.notFinite` (single argument `{actual}`; en "Expected a finite number, got {actual}", translated in the other 7), and Task 15 renders a value witness whose `expected` is exactly that constant through it. Task 15 fix round 1 (controller ruling 90): the engine also emits the English literal `actual: 'undefined'` (roots.allRealsProbe and roots.substitute fail params, and point witnesses), so the namespace has one more key, `witnessKind.undefinedValue` (no ICU argument; en "undefined", de "nicht definiert", es "no definido", fr "non défini", ja "未定義", ru "не определено", uk "не визначено", zh "未定义"), which Task 15 substitutes for an `actual` exactly equal to `'undefined'`; the required-keys list of `witness-keys.test.ts` includes it. Wording fixes: ru signScan summary "Смена знака проверена в {samples, plural, …} на [{lo}, {hi}]", ru "64-битные числа с плавающей точкой", de "nicht behauptet", zh 核验 for every check noun and "种子：{seed}".

`verdict.checked.summary` per locale: ru `{samples, plural, one {# точка} few {# точки} many {# точек} other {# точки}}`; uk `{samples, plural, one {# точка} few {# точки} many {# точок} other {# точки}}`; es `{samples, plural, one {# punto} other {# puntos}}`; de `{samples, plural, one {# Punkt} other {# Punkte}}`; fr `{samples, plural, one {# point} other {# points}}`; ja `{samples, plural, other {#点}}`; zh `{samples, plural, other {#个点}}`.

- [ ] **Step 4: Verify and commit.** All commands from the repository root in Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`.
  Run: `pnpm.exe exec biome format --write apps/web/messages`
  Expected: exit 0 (the 8 catalogues in Biome's JSON format).
  Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/i18n/witness-keys.test.ts apps/web/test/i18n/parity.test.ts apps/web/test/i18n/message-parity.test.ts apps/web/test/i18n/real-messages.test.tsx`
  Expected: PASS (exit 0); witness-keys 40 tests (5 per locale), and the three existing files green.
  Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
  Expected: exit 0 (`next typegen && tsc --noEmit`; the web app reads `@nextcalc/math-engine/verify` from source through the package `exports` entry of Task 1, so there is no engine build step; this is acceptance 1: `@nextcalc/math-engine/verify` resolves from `apps/web`).
  Run: `pnpm.exe exec biome check --write apps/web/test/i18n/witness-keys.test.ts apps/web/messages` (formats and applies safe fixes only), then `pnpm.exe exec biome ci --error-on-warnings apps/web/test/i18n/witness-keys.test.ts apps/web/messages`
  Expected: the second command exits 0 with no diagnostics.

```bash
git add apps/web/messages/en.json apps/web/messages/ru.json apps/web/messages/es.json apps/web/messages/uk.json apps/web/messages/de.json apps/web/messages/fr.json apps/web/messages/ja.json apps/web/messages/zh.json apps/web/test/i18n/witness-keys.test.ts
git commit -F - <<'MSG'
feat(web): add the witness message namespace in all 8 locales

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 15: `lib/witness/messages.ts`, the witness translator hook and the glyph-coverage test

**Files:**
- Create: `apps/web/lib/witness/messages.ts`, `apps/web/lib/witness/messages.test.ts`, `apps/web/lib/witness/use-witness-translator.ts`, `apps/web/lib/witness/use-witness-translator.test.tsx`, `apps/web/test/i18n/glyph-coverage.test.ts`

**Tier:** mechanical

**Interfaces:**
- Consumes: types `Assumption`, `CheckOutcome`, `Receipt`, `Witness` and the function `verifyRoots` from `@nextcalc/math-engine/verify` (Tasks 1, 9, 10); the `witness` namespace (Task 14); `useTranslations`, `useMessages` and the types `MessageKeys`, `Messages`, `NestedKeyOf` from `next-intl` (installed 4.15.1, read `apps/web/node_modules/next-intl/package.json`); `renderWithIntl` from `@/test/renderWithIntl` (tests).
- Produces (used by Task 16 components, Task 17 and Plan 3 Line views):

```ts
export type WitnessTranslator = (
  key: string,
  values?: Readonly<Record<string, string | number>>,
) => string;
export interface ReceiptLineText { readonly title: string; readonly text: string }
export interface VerdictText {
  readonly word: string;            // witness.verdict.<v>.label
  readonly summary: string;         // the deciding check's sentence (P5), or the verdict summary
  readonly points: string | null;   // "24 points" when the deciding check has samples (checked only)
}
export function receiptLineMessage(check: CheckOutcome, t: WitnessTranslator): ReceiptLineText;
export function verdictLabel(receipt: Receipt, t: WitnessTranslator): VerdictText;
export function witnessMessage(witness: Witness, t: WitnessTranslator): string;
export function assumptionMessage(assumption: Assumption, t: WitnessTranslator): string;
export function claimMessage(receipt: Receipt, t: WitnessTranslator): string; // fix round 1, ruling 92
// use-witness-translator.ts
export function useWitnessTranslator(): WitnessTranslator;
```

`apps/web/global.d.ts` types next-intl's `Messages` from `messages/en.json`, so `useTranslations('witness')` accepts only the literal keys of the en catalogue and cannot be passed where a `(key: string) => string` is expected. The receipt keys are built at runtime from engine ids (`checks.${checkId}.line`), so `useWitnessTranslator` adapts the typed translator the way `solver-panel.tsx` does for `solver.stepRules` (`isSolverMessageKey`, solver-panel.tsx:85): each runtime key is narrowed against the loaded `witness` catalogue before it reaches `t`, and an unknown key comes back as itself, as next-intl renders a missing message. The pure mapping functions take the structural `WitnessTranslator`, so their tests need no provider. Deciding check (P5): for `refuted`, the first `fail`; for `checked`, the first numeric `pass` covering an obligation whose verdict is `checked`; for `unverified` (controller ruling 89), the first `skipped` check covering an `unverified` obligation whose reason is not `unsupported`, falling back to the first such skipped check when all are `unsupported`, and its skip reason is the summary (P4: "Not checked" with the skip reason of the check that applied, never of an exact check that did not apply: for `e^x = 2` the Sturm count is `unsupported` and the sign scan is `inconclusive`). Controller ruling 90: an `actual` exactly equal to the engine literal `'undefined'` renders as `t('witnessKind.undefinedValue')`, in fail-line params, the refuted summary and point and value witnesses, through one helper.

- [ ] **Step 1: Failing tests.** Create `apps/web/lib/witness/messages.test.ts`:

```ts
import { type Receipt, verifyRoots } from '@nextcalc/math-engine/verify';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import ru from '@/messages/ru.json';
import {
  assumptionMessage,
  claimMessage,
  receiptLineMessage,
  verdictLabel,
  type WitnessTranslator,
  witnessMessage,
} from './messages';

/** The values as JSON with sorted keys, so no expectation depends on the order Task 9 builds params in. */
const sorted = (v: Readonly<Record<string, string | number>>) =>
  JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))));
/** Echoes the key and its values, so the mapping is visible without ICU. */
const t: WitnessTranslator = (key, values) =>
  values === undefined ? key : `${key} ${sorted(values)}`;
const OPTS = { now: () => 0 } as const;

// test/setup.ts mocks next-intl; the ru rows below need the real createTranslator.
vi.unmock('next-intl');
/** The real ru catalogue as a WitnessTranslator; a missing key or ICU argument throws. */
const tRu: WitnessTranslator = (key, values) =>
  createTranslator({
    locale: 'ru',
    messages: ru,
    namespace: 'witness',
    onError: (error) => {
      throw error;
    },
    // Reason for the casts: the key is a runtime string and the values a shared bag; next-intl types
    // both from en.json, which a WitnessTranslator argument cannot satisfy.
  })(key as never, values as never);

describe('witness message mapping', () => {
  it('maps a refuted receipt to its failing check', () => {
    const r = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.refuted.label',
      summary: 'checks.roots.identicallyZero.fail {"actual":"-6","x":"-1"}',
      points: null,
    });
  });

  it('maps a checked receipt to its deciding numeric check', () => {
    const some = verifyRoots(
      'sin(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: 0 }], complete: false },
      OPTS,
    );
    expect(verdictLabel(some, t)).toEqual({
      word: 'verdict.checked.label',
      summary: 'checks.roots.substitute.summary {"count":1}',
      points: null,
    });
  });

  it('maps an unverified receipt to the skip reason (P4)', () => {
    const r = verifyRoots('e^x = -1', 'x', { kind: 'set', roots: [], complete: false }, OPTS);
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.unverified.label',
      summary: 'skip.unsupported',
      points: null,
    });
  });

  it('maps a proved receipt to the proved summary', () => {
    const r = verifyRoots(
      'x^2 = 2',
      'x',
      {
        kind: 'set',
        roots: [{ value: -Math.SQRT2 }, { value: Math.SQRT2 }],
        complete: true,
      },
      OPTS,
    );
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.proved.label',
      summary: 'verdict.proved.summary',
      points: null,
    });
  });

  it('maps each check status to its line, fail or skip message', () => {
    const r = verifyRoots(
      'ln(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: Number.NaN }], complete: false },
      OPTS,
    );
    const [finite, substitute] = r.checks;
    if (finite === undefined || substitute === undefined) throw new Error('expected two checks');
    expect(receiptLineMessage(finite, t)).toEqual({
      title: 'checks.roots.finite.title',
      text: 'checks.roots.finite.fail {"count":1,"value":"NaN"}',
    });
    expect(receiptLineMessage(substitute, t)).toEqual({
      title: 'checks.roots.substitute.title',
      text: 'skip.inconclusive',
    });
  });

  it('formats witnesses and assumptions with plain values', () => {
    expect(witnessMessage({ kind: 'point', at: { x: -1 }, expected: '0', actual: '-6' }, t)).toBe(
      'witnessKind.point {"actual":"-6","at":"x = -1","expected":"0"}',
    );
    expect(
      witnessMessage(
        { kind: 'bracket', variable: 'x', lo: 2.5, hi: 3.5, fLo: '-0.25', fHi: '0.75' },
        t,
      ),
    ).toBe('witnessKind.bracket {"fHi":"0.75","fLo":"-0.25","hi":"3.5","lo":"2.5","variable":"x"}');
    expect(witnessMessage({ kind: 'value', expected: 'zero', actual: '1' }, t)).toBe(
      'witnessKind.value {"actual":"1","expected":"zero"}',
    );
    expect(assumptionMessage({ id: 'domain.window', params: { lo: '-10', hi: '10' } }, t)).toBe(
      'assumptions.domain.window {"hi":"10","lo":"-10"}',
    );
  });

  it('renders the engine finite-number witness through witnessKind.notFinite (controller ruling 88)', () => {
    // The witness is built by the engine, so a change of its 'a finite number' constant breaks this row.
    const r = verifyRoots(
      'ln(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: Number.NaN }], complete: false },
      OPTS,
    );
    const failing = r.checks.find((c) => c.status === 'fail');
    if (failing === undefined || failing.status !== 'fail')
      throw new Error('expected a failing check');
    expect(failing.witness).toEqual({ kind: 'value', expected: 'a finite number', actual: 'NaN' });
    expect(witnessMessage(failing.witness, t)).toBe('witnessKind.notFinite {"actual":"NaN"}');
  });

  it('names the reason a check that applied could not decide, not an exact check that never applied (Ruling 89)', () => {
    // e^x = 2 with {ln 2} complete: sturmCount is unsupported, signScan ran and was inconclusive.
    const solved = verifyRoots(
      'e^x = 2',
      'x',
      { kind: 'set', roots: [{ value: Math.LN2 }], complete: true },
      OPTS,
    );
    expect(verdictLabel(solved, t)).toEqual({
      word: 'verdict.unverified.label',
      summary: 'skip.inconclusive',
      points: null,
    });
    const none = verifyRoots('1/(x - 0.005) = 0', 'x', { kind: 'none' }, OPTS);
    expect(verdictLabel(none, t)).toEqual({
      word: 'verdict.unverified.label',
      summary: 'skip.inconclusive',
      points: null,
    });
    const identity = verifyRoots('sin(2*x) = 2*sin(x)*cos(x)', 'x', { kind: 'allReals' }, OPTS);
    expect(verdictLabel(identity, t).summary).not.toBe('skip.unsupported');
  });

  it('maps an allReals checked receipt to its sampling summary, far and points (P5)', () => {
    const r = verifyRoots('sin(x)^2 + cos(x)^2 = 1', 'x', { kind: 'allReals' }, OPTS);
    expect(verdictLabel(r, t)).toEqual({
      word: 'verdict.checked.label',
      summary:
        'checks.roots.allRealsProbe.summary {"far":"±10^1, ±10^2, ±10^3, ±10^4, ±10^6, ±10^9, ±10^12, ±10^15","hi":"5","lo":"-5","samples":24}',
      points: 'verdict.checked.summary {"samples":24}',
    });
  });

  it('decides by the obligation filter and strength, not by check order', () => {
    const base = verifyRoots(
      'x^2 + 1 = 0',
      'x',
      { kind: 'set', roots: [{ value: { real: 0, imag: 1 } }], complete: false },
      OPTS,
    );
    const [first] = base.checks;
    if (first === undefined) throw new Error('expected a check');
    const receipt: Receipt = {
      ...base,
      verdict: 'checked',
      obligations: [
        { id: 'roots.members', verdict: 'proved' },
        { id: 'roots.complete', verdict: 'checked' },
      ],
      checks: [
        // A numeric pass on a proved obligation comes first: the obligation filter skips it.
        {
          ...first,
          status: 'pass',
          checkId: 'roots.substitute',
          strength: 'numeric',
          obligations: ['roots.members'],
          params: { count: 1 },
          samples: 5,
        },
        // An exact pass on the checked obligation: the strength filter skips it.
        {
          ...first,
          status: 'pass',
          checkId: 'roots.exactIsolation',
          strength: 'exact',
          obligations: ['roots.complete'],
          params: { roots: 1 },
        },
        {
          ...first,
          status: 'pass',
          checkId: 'roots.signScan',
          strength: 'numeric',
          obligations: ['roots.complete'],
          params: { samples: 2001, lo: '-5', hi: '5' },
          samples: 2001,
        },
      ],
    };
    expect(verdictLabel(receipt, t)).toEqual({
      word: 'verdict.checked.label',
      summary: 'checks.roots.signScan.summary {"hi":"5","lo":"-5","samples":2001}',
      points: 'verdict.checked.summary {"samples":2001}',
    });
    // The unverified rule filters by obligation too: a skipped check on a proved obligation is no reason.
    const unverified: Receipt = {
      ...receipt,
      verdict: 'unverified',
      obligations: [
        { id: 'roots.members', verdict: 'proved' },
        { id: 'roots.complete', verdict: 'unverified' },
      ],
      checks: [
        {
          ...first,
          status: 'skipped',
          checkId: 'roots.substitute',
          obligations: ['roots.members'],
          reason: 'budget',
        },
        {
          ...first,
          status: 'skipped',
          checkId: 'roots.signScan',
          obligations: ['roots.complete'],
          reason: 'inconclusive',
        },
      ],
    };
    expect(verdictLabel(unverified, t).summary).toBe('skip.inconclusive');
  });

  it('never shows the engine English literal "undefined" in another locale (Ruling 90)', () => {
    const everywhere = (r: Receipt) => {
      const texts = [verdictLabel(r, tRu).summary];
      for (const c of r.checks) {
        texts.push(receiptLineMessage(c, tRu).text);
        if (c.status === 'fail') texts.push(witnessMessage(c.witness, tRu));
      }
      return texts.join('\n');
    };
    const sqrt = verifyRoots('sqrt(x)^2 = x', 'x', { kind: 'allReals' }, OPTS);
    const tan = verifyRoots(
      'tan(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: Math.PI / 2 }], complete: false },
      OPTS,
    );
    const ln = verifyRoots(
      'ln(x) = 0',
      'x',
      { kind: 'set', roots: [{ value: -1 }], complete: false },
      OPTS,
    );
    for (const r of [sqrt, tan, ln]) {
      expect(r.checks.some((c) => c.status === 'fail')).toBe(true);
      expect(everywhere(r)).not.toContain('undefined');
    }
    expect(everywhere(sqrt)).toContain('не определено');
    // en keeps the word, through the key.
    expect(
      witnessMessage({ kind: 'point', at: { x: 1 }, expected: '0', actual: 'undefined' }, t),
    ).toBe('witnessKind.point {"actual":"witnessKind.undefinedValue","at":"x = 1","expected":"0"}');
  });
});

describe('claimMessage (controller ruling 92)', () => {
  const set = (roots: readonly number[], complete: boolean) =>
    ({ kind: 'set', roots: roots.map((value) => ({ value })), complete }) as const;
  const rows = [
    {
      name: 'set, complete',
      receipt: verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', set([0, 1], true), OPTS),
      engine: 'x = 0, 1 (all real solutions)',
      mapped: 'x = 0, 1 (claim.complete)',
    },
    {
      name: 'set, some',
      receipt: verifyRoots('sin(x) = 0', 'x', set([0], false), OPTS),
      engine: 'x = 0 (solutions found)',
      mapped: 'x = 0 (claim.some)',
    },
    {
      name: 'set, complete, complex values',
      receipt: verifyRoots(
        'x^2 + 1 = 0',
        'x',
        {
          kind: 'set',
          roots: [{ value: { real: 0, imag: -1 } }, { value: { real: 0, imag: 1 } }],
          complete: true,
        },
        OPTS,
      ),
      engine: 'x = -1i, 1i (all solutions, complex included)',
      mapped: 'x = -1i, 1i (claim.completeComplex)',
    },
    {
      name: 'all reals',
      receipt: verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS),
      engine: 'every real x',
      mapped: 'claim.allReals {"variable":"x"}',
    },
    {
      name: 'none',
      receipt: verifyRoots('x^2 = -1', 'x', { kind: 'none' }, OPTS),
      engine: 'no real solution',
      mapped: 'claim.none',
    },
    {
      name: 'empty set, complete',
      receipt: verifyRoots('x^2 = -1', 'x', set([], true), OPTS),
      engine: 'x: no solution (all real solutions)',
      mapped: 'claim.noSolution {"variable":"x"} (claim.complete)',
    },
    {
      name: 'empty set, some',
      receipt: verifyRoots('x^2 = -1', 'x', set([], false), OPTS),
      engine: 'x: none found (solutions found)',
      // Ruling 96: an empty set claims nothing, so it carries no 'Solutions found' label.
      mapped: 'claim.noneFound {"variable":"x"}',
    },
  ] as const;

  it.each(rows)('pins the engine wording and maps it: $name', ({ receipt, engine, mapped }) => {
    // A change of the engine's claimTextOf constants breaks this row.
    expect(receipt.claim).toBe(engine);
    expect(claimMessage(receipt, t)).toBe(mapped);
  });

  it('leaves an unrecognised claim unchanged', () => {
    const r = verifyRoots('x^2 = -1', 'x', { kind: 'none' }, OPTS);
    expect(claimMessage({ ...r, claim: 'something else' }, t)).toBe('something else');
  });

  it('puts no English claim word into ru', () => {
    for (const { receipt } of rows) {
      expect(claimMessage(receipt, tRu).replace(/[xi]/g, '')).not.toMatch(/[A-Za-z]/);
    }
    expect(claimMessage(rows[3].receipt, tRu)).toBe('любое действительное x');
  });
});
```

Create `apps/web/lib/witness/use-witness-translator.test.tsx` (it lifts the global echo mock of `test/setup.ts` and renders through the real provider, whose `onError` throws on a missing key):

```tsx
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { useWitnessTranslator } from './use-witness-translator';

vi.unmock('next-intl');

function Probe({ id, values }: { readonly id: string; readonly values?: Record<string, number> }) {
  const t = useWitnessTranslator();
  return <p>{t(id, values)}</p>;
}

describe('useWitnessTranslator', () => {
  it('translates a runtime-built witness key with its ICU values', () => {
    renderWithIntl(<Probe id="checks.roots.substitute.line" values={{ count: 3 }} />);
    expect(screen.getByText('Substituted 3 claimed values')).toBeInTheDocument();
  });

  it('returns an unknown key unchanged instead of asking next-intl for it', () => {
    renderWithIntl(<Probe id="checks.roots.noSuchCheck.line" />);
    expect(screen.getByText('checks.roots.noSuchCheck.line')).toBeInTheDocument();
  });
});
```

Create `apps/web/test/i18n/glyph-coverage.test.ts`:

```ts
/**
 * The 4.5 code point rule: every witness.* and line.* message in the 8 locales, and every param and
 * witness string of the S1 receipts, uses only code points the requested Plex subsets (5.3) or the
 * STIX list cover; CJK blocks only in ja and zh. The ranges are the unicode-range lines the Google
 * Fonts CSS2 API returned for IBM Plex Sans on 2026-11-16; S2 owns the font files, and a subset
 * change there must change these ranges in the same PR.
 */
import { type Receipt, verifyRoots } from '@nextcalc/math-engine/verify';
import { describe, expect, it } from 'vitest';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import fr from '@/messages/fr.json';
import ja from '@/messages/ja.json';
import ru from '@/messages/ru.json';
import uk from '@/messages/uk.json';
import zh from '@/messages/zh.json';

type Range = readonly [number, number];
const r = (lo: number, hi: number = lo): Range => [lo, hi];

const LATIN: readonly Range[] = [
  r(0x0000, 0x00ff),
  r(0x0131),
  r(0x0152, 0x0153),
  r(0x02bb, 0x02bc),
  r(0x02c6),
  r(0x02da),
  r(0x02dc),
  r(0x0304),
  r(0x0308),
  r(0x0329),
  r(0x2000, 0x206f),
  r(0x20ac),
  r(0x2122),
  r(0x2191),
  r(0x2193),
  r(0x2212),
  r(0x2215),
  r(0xfeff),
  r(0xfffd),
];
const LATIN_EXT: readonly Range[] = [
  r(0x0100, 0x02ba),
  r(0x02bd, 0x02c5),
  r(0x02c7, 0x02cc),
  r(0x02ce, 0x02d7),
  r(0x02dd, 0x02ff),
  r(0x0304),
  r(0x0308),
  r(0x0329),
  r(0x1d00, 0x1dbf),
  r(0x1e00, 0x1e9f),
  r(0x1ef2, 0x1eff),
  r(0x2020),
  r(0x20a0, 0x20ab),
  r(0x20ad, 0x20c4),
  r(0x2113),
  r(0x2c60, 0x2c7f),
  r(0xa720, 0xa7ff),
];
const CYRILLIC: readonly Range[] = [
  r(0x0301),
  r(0x0400, 0x045f),
  r(0x0490, 0x0491),
  r(0x04b0, 0x04b1),
  r(0x2116),
];
const CYRILLIC_EXT: readonly Range[] = [
  r(0x0460, 0x052f),
  r(0x1c80, 0x1c8a),
  r(0x20b4),
  r(0x2de0, 0x2dff),
  r(0xa640, 0xa69f),
  r(0xfe2e, 0xfe2f),
];
const GREEK: readonly Range[] = [
  r(0x0370, 0x0377),
  r(0x037a, 0x037f),
  r(0x0384, 0x038a),
  r(0x038c),
  r(0x038e, 0x03a1),
  r(0x03a3, 0x03ff),
];
const STIX: readonly Range[] = [
  r(0x2212),
  r(0x2260),
  r(0x2264),
  r(0x2265),
  r(0x221e),
  r(0x221a),
  r(0x2248),
];
const CJK: readonly Range[] = [
  r(0x3000, 0x303f),
  r(0x3040, 0x30ff),
  r(0x4e00, 0x9fff),
  r(0xff00, 0xffef),
];
/** ◆ ✓ ◌ ✕ ∎ ⚠ must be inline SVG, never text (4.5). */
const GLYPHS = [0x25c6, 0x2713, 0x25cc, 0x2715, 0x220e, 0x26a0];

const BASE = [...LATIN, ...LATIN_EXT, ...CYRILLIC, ...CYRILLIC_EXT, ...GREEK, ...STIX];
const LOCALES = { en, de, es, fr, ja, ru, uk, zh } as const;

function strings(tree: unknown, out: string[] = []): string[] {
  if (typeof tree === 'string') out.push(tree);
  else if (typeof tree === 'object' && tree !== null)
    for (const v of Object.values(tree)) strings(v, out);
  return out;
}

function outside(text: string, ranges: readonly Range[]): string[] {
  const bad: string[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (GLYPHS.includes(cp) || !ranges.some(([lo, hi]) => cp >= lo && cp <= hi)) {
      bad.push(`U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  }
  return bad;
}

const OPTS = { now: () => 0 } as const;
const RECEIPTS: readonly Receipt[] = [
  verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS),
  verifyRoots(
    'x^3 - 3x^2 + 2x = 0',
    'x',
    { kind: 'set', roots: [{ value: 0 }, { value: 1 }, { value: 2 }], complete: true },
    OPTS,
  ),
  verifyRoots(
    'ln(x) = 0',
    'x',
    { kind: 'set', roots: [{ value: Number.NaN }], complete: false },
    OPTS,
  ),
  verifyRoots(
    'tan(x) = 0',
    'x',
    { kind: 'set', roots: [{ value: -Math.PI / 2 }, { value: Math.PI / 2 }], complete: false },
    OPTS,
  ),
  verifyRoots('(x-2)(x-3) = 0', 'x', { kind: 'set', roots: [{ value: 2 }], complete: true }, OPTS),
  verifyRoots('sqrt(x)^2 = x', 'x', { kind: 'allReals' }, OPTS),
  verifyRoots('1/(x - 0.005) = 0', 'x', { kind: 'none' }, OPTS),
  verifyRoots(
    'x^2 + 1 = 0',
    'x',
    {
      kind: 'set',
      roots: [{ value: { real: 0, imag: 1 } }, { value: { real: 0, imag: -1 } }],
      complete: true,
    },
    OPTS,
  ),
];

describe.each(Object.entries(LOCALES))('glyph coverage: %s', (locale, messages) => {
  const ranges = locale === 'ja' || locale === 'zh' ? [...BASE, ...CJK] : BASE;

  it('every witness.* and line.* message stays inside the loaded subsets', () => {
    const tree = messages as Readonly<Record<string, unknown>>;
    const texts = [...strings(tree['witness']), ...strings(tree['line'])];
    expect(texts.length).toBeGreaterThan(0);
    const bad = texts.flatMap((s) => outside(s, ranges).map((cp) => `${cp} in "${s}"`));
    expect(bad).toEqual([]);
  });
});

describe('glyph coverage: receipt strings', () => {
  it('every param, witness, claim and decimal string of the S1 receipts stays inside the base subsets', () => {
    const texts: string[] = [];
    for (const receipt of RECEIPTS) {
      texts.push(receipt.claim, receipt.readAs);
      for (const check of receipt.checks) {
        texts.push(...Object.values(check.params).map(String));
        if (check.status === 'fail') texts.push(...strings(check.witness));
      }
      for (const root of receipt.certifiedRoots ?? [])
        if (root.decimal !== null) texts.push(root.decimal);
    }
    expect(texts.flatMap((s) => outside(s, BASE))).toEqual([]);
  });
});
```

  Run (repository root, Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/lib/witness apps/web/test/i18n/glyph-coverage.test.ts`
  Expected: FAIL (exit 1): `messages.test.ts` and `use-witness-translator.test.tsx` fail with `Failed to resolve import "./messages"` and `Failed to resolve import "./use-witness-translator"`; `glyph-coverage.test.ts` may already pass (it tests Task 14's data); if it fails, the listed code points name a translation to fix in Task 14's files, which this task may then edit and stage.

- [ ] **Step 2: Implement.** Create `apps/web/lib/witness/messages.ts`:

```ts
/**
 * Pure mapping from verify receipts to witness.* message keys and plain ICU values (spec 4.2, P5).
 * In components `t` is useWitnessTranslator() (./use-witness-translator).
 */
import type { Assumption, CheckOutcome, Receipt, Witness } from '@nextcalc/math-engine/verify';

export type WitnessTranslator = (
  key: string,
  values?: Readonly<Record<string, string | number>>,
) => string;

export interface ReceiptLineText {
  readonly title: string;
  readonly text: string;
}

export interface VerdictText {
  readonly word: string;
  readonly summary: string;
  readonly points: string | null;
}

type Failed = Extract<CheckOutcome, { status: 'fail' }>;
type Skipped = Extract<CheckOutcome, { status: 'skipped' }>;
const isFail = (c: CheckOutcome): c is Failed => c.status === 'fail';
const isSkipped = (c: CheckOutcome): c is Skipped => c.status === 'skipped';

/**
 * The `expected` text of the engine's roots.finite witness (packages/math-engine/src/verify/roots.ts),
 * an English constant that must not reach the user (controller ruling 88). messages.test.ts builds the
 * witness with verifyRoots, so a change of the engine constant breaks the test.
 */
const FINITE_EXPECTED = 'a finite number';

/**
 * The `actual` text of a point the expression is not defined at (roots.ts, roots.allRealsProbe and
 * roots.substitute), the sibling English constant of FINITE_EXPECTED (controller ruling 90).
 * messages.test.ts builds receipts with verifyRoots that carry it.
 */
const UNDEFINED_ACTUAL = 'undefined';

/** The one place an `actual` string reaches a message: the engine's English literal becomes a key. */
function actualText(actual: string, t: WitnessTranslator): string {
  return actual === UNDEFINED_ACTUAL ? t('witnessKind.undefinedValue') : actual;
}

/** A fail line's params with `actual` localized (Ruling 90); every other param is passed as it is. */
function failParams(
  params: Readonly<Record<string, string | number>>,
  t: WitnessTranslator,
): Readonly<Record<string, string | number>> {
  const actual = params['actual'];
  return typeof actual === 'string' ? { ...params, actual: actualText(actual, t) } : params;
}

export function receiptLineMessage(check: CheckOutcome, t: WitnessTranslator): ReceiptLineText {
  const title = t(`checks.${check.checkId}.title`);
  switch (check.status) {
    case 'pass':
      return { title, text: t(`checks.${check.checkId}.line`, check.params) };
    case 'fail':
      return { title, text: t(`checks.${check.checkId}.fail`, failParams(check.params, t)) };
    case 'skipped':
      return { title, text: t(`skip.${check.reason}`) };
  }
}

export function verdictLabel(receipt: Receipt, t: WitnessTranslator): VerdictText {
  const word = t(`verdict.${receipt.verdict}.label`);
  const withVerdict = (v: string) =>
    new Set(receipt.obligations.filter((o) => o.verdict === v).map((o) => o.id));
  switch (receipt.verdict) {
    case 'refuted': {
      const failing = receipt.checks.find(isFail);
      const summary = failing
        ? t(`checks.${failing.checkId}.fail`, failParams(failing.params, t))
        : t('verdict.refuted.summary');
      return { word, summary, points: null };
    }
    case 'checked': {
      const ids = withVerdict('checked');
      const deciding = receipt.checks.find(
        (c) =>
          c.status === 'pass' && c.strength === 'numeric' && c.obligations.some((o) => ids.has(o)),
      );
      if (deciding === undefined) return { word, summary: word, points: null };
      return {
        word,
        summary: t(`checks.${deciding.checkId}.summary`, deciding.params),
        points:
          deciding.samples === undefined
            ? null
            : t('verdict.checked.summary', { samples: deciding.samples }),
      };
    }
    case 'unverified': {
      const ids = withVerdict('unverified');
      const covering = receipt.checks
        .filter(isSkipped)
        .filter((c) => c.obligations.some((o) => ids.has(o)));
      // Controller ruling 89 (P4): name the reason a check that applied could not decide; 'unsupported'
      // only when no covering check applied, since an exact check that never applied says nothing.
      const skipped = covering.find((c) => c.reason !== 'unsupported') ?? covering[0];
      return {
        word,
        summary: skipped ? t(`skip.${skipped.reason}`) : t('verdict.unverified.summary'),
        points: null,
      };
    }
    case 'proved':
      return { word, summary: t('verdict.proved.summary'), points: null };
  }
}

export function witnessMessage(witness: Witness, t: WitnessTranslator): string {
  switch (witness.kind) {
    case 'point': {
      const at = Object.entries(witness.at)
        .map(([name, value]) => `${name} = ${String(value)}`)
        .join(', ');
      return t('witnessKind.point', {
        at,
        expected: witness.expected,
        actual: actualText(witness.actual, t),
      });
    }
    case 'bracket':
      return t('witnessKind.bracket', {
        variable: witness.variable,
        lo: String(witness.lo),
        hi: String(witness.hi),
        fLo: witness.fLo,
        fHi: witness.fHi,
      });
    case 'value':
      return witness.expected === FINITE_EXPECTED
        ? t('witnessKind.notFinite', { actual: actualText(witness.actual, t) })
        : t('witnessKind.value', {
            expected: witness.expected,
            actual: actualText(witness.actual, t),
          });
    case 'bound':
      return t('witnessKind.bound', {
        samples: witness.samples,
        min: witness.min,
        max: witness.max,
        claim: witness.claim,
      });
  }
}

export function assumptionMessage(assumption: Assumption, t: WitnessTranslator): string {
  return t(`assumptions.${assumption.id}`, assumption.params);
}

/**
 * The English constants claimTextOf (packages/math-engine/src/verify/roots.ts) puts in `Receipt.claim`
 * (controller ruling 92), which must not reach the user. The maths between them ("x = 0, 1") is
 * notation and stays as it is. messages.test.ts builds one receipt per claim form with verifyRoots,
 * so a change of the engine's wording breaks the test.
 */
const EVERY_REAL = 'every real ';
const NO_REAL_SOLUTION = 'no real solution';
const NO_SOLUTION = ': no solution';
const NONE_FOUND = ': none found';
const CLAIM_SUFFIXES = [
  [' (all real solutions)', 'complete'],
  [' (all solutions, complex included)', 'completeComplex'],
  [' (solutions found)', 'some'],
] as const;

/** `receipt.claim` with the engine's English wording replaced by witness.claim.* messages. */
export function claimMessage(receipt: Receipt, t: WitnessTranslator): string {
  const text = receipt.claim;
  if (text.startsWith(EVERY_REAL)) {
    return t('claim.allReals', { variable: text.slice(EVERY_REAL.length) });
  }
  if (text === NO_REAL_SOLUTION) return t('claim.none');
  const found = CLAIM_SUFFIXES.find(([suffix]) => text.endsWith(suffix));
  if (found === undefined) return text;
  const [suffix, kind] = found;
  const head = text.slice(0, -suffix.length);
  const variableOf = (marker: string) => head.slice(0, -marker.length);
  const maths = head.endsWith(NO_SOLUTION)
    ? t('claim.noSolution', { variable: variableOf(NO_SOLUTION) })
    : head.endsWith(NONE_FOUND)
      ? t('claim.noneFound', { variable: variableOf(NONE_FOUND) })
      : head;
  // Ruling 96: an empty incomplete set claims nothing, so "none found" carries no 'Solutions found'.
  if (kind === 'some' && head.endsWith(NONE_FOUND)) return maths;
  return `${maths} (${t(`claim.${kind}`)})`;
}
```

Create `apps/web/lib/witness/use-witness-translator.ts`:

```ts
/**
 * useTranslations('witness') as a WitnessTranslator. global.d.ts types next-intl's keys against
 * messages/en.json, and receipt keys are built at runtime from engine ids, so each key is narrowed
 * against the loaded witness catalogue first (as solver-panel.tsx does for solver.stepRules); an
 * unknown key comes back unchanged, as next-intl renders a missing message.
 */
import {
  type MessageKeys,
  type Messages,
  type NestedKeyOf,
  useMessages,
  useTranslations,
} from 'next-intl';
import { useCallback } from 'react';
import type { WitnessTranslator } from './messages';

type WitnessMessageKey = MessageKeys<Messages['witness'], NestedKeyOf<Messages['witness']>>;

function isWitnessMessageKey(witnessMessages: unknown, key: string): key is WitnessMessageKey {
  let node = witnessMessages;
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, segment)) return false;
    node = Reflect.get(node, segment);
  }
  return typeof node === 'string';
}

export function useWitnessTranslator(): WitnessTranslator {
  const t = useTranslations('witness');
  const witnessMessages = useMessages().witness;
  return useCallback<WitnessTranslator>(
    (key, values) => (isWitnessMessageKey(witnessMessages, key) ? t(key, values) : key),
    [t, witnessMessages],
  );
}
```

- [ ] **Step 3: Verify and commit.** All commands from the repository root in Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`.
  Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/lib/witness apps/web/test/i18n/glyph-coverage.test.ts`
  Expected: PASS (exit 0), 22 tests (messages 11, translator hook 2, glyph coverage 8 + 1).
  Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
  Expected: exit 0. If `tsc` rejects `t(key, values)` in the hook, read the `useTranslations` return type in `apps/web/node_modules/next-intl/dist/types/` and match the solver panel's working call `t(titleKey, params)` (solver-panel.tsx:722), whose `params` has the same `Readonly<Record<string, string | number>>` type.
  Run: `pnpm.exe exec biome check --write apps/web/lib/witness apps/web/test/i18n/glyph-coverage.test.ts` (formats and applies safe fixes only), then `pnpm.exe exec biome ci --error-on-warnings apps/web/lib/witness apps/web/test/i18n/glyph-coverage.test.ts`
  Expected: the second command exits 0 with no diagnostics.

```bash
git add apps/web/lib/witness/messages.ts apps/web/lib/witness/messages.test.ts apps/web/lib/witness/use-witness-translator.ts apps/web/lib/witness/use-witness-translator.test.tsx apps/web/test/i18n/glyph-coverage.test.ts
git commit -F - <<'MSG'
feat(web): map verify receipts to witness messages and guard glyph coverage

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```


**Fix round 1 for Task 16 (controller rulings 92-94).** `messages.ts` also exports `claimMessage(receipt, t)`, which maps the engine's English claim constants of `claimTextOf` (`every real <v>`, `no real solution`, `<v>: no solution`, `<v>: none found` and the three suffixes `(all real solutions)`, `(all solutions, complex included)`, `(solutions found)`) to `claim.allReals`, `claim.none`, `claim.noSolution`, `claim.noneFound` and the existing `claim.complete|completeComplex|some`, leaving the maths as notation; `messages.test.ts` pins each form with a `verifyRoots` row. The witness namespace gained `claim.{allReals,none,noSolution,noneFound}`, `verdict.pending.label`, `receipt.separator`, and `receipt.seed` lost its `{seed}` argument (now the label only); `witness-keys.test.ts` requires them in all 8 locales.

---

## Task 16: Glyphs, the functional seal and the S1 receipt

**Files:**
- Create: `apps/web/components/witness/glyphs.tsx`, `verdict-seal.tsx`, `receipt.tsx`, `verdict-seal.test.tsx`, `receipt.test.tsx` (all under `apps/web/components/witness/`)
- Modify (only if S2 Task 14 has landed on the branch, that is if `apps/web/test/design/raw-colour-ratchet.json` exists; absent on 2026-11-17): `apps/web/test/design/raw-colour-ratchet.json` (two entries by hand, Step 5)

**Tier:** mechanical

**Interfaces:**
- Consumes: `Verdict`, `Receipt`, `CheckOutcome` types and `verifyRoots` (tests) from `@nextcalc/math-engine/verify`; Task 15 (`receiptLineMessage(check, t)`, `witnessMessage(witness, t)`, `assumptionMessage(assumption, t)` from `@/lib/witness/messages` and `useWitnessTranslator(): WitnessTranslator` from `@/lib/witness/use-witness-translator`; `verdictLabel` is not used here); `cn` from `@/lib/utils` (exists, `apps/web/lib/utils.ts:7`); `renderWithIntl` from `@/test/renderWithIntl` (`apps/web/test/renderWithIntl.tsx`) with `vi.unmock('next-intl')`, which lifts the global echo mock of `apps/web/test/setup.ts:164`.
- Produces (used by Task 17, and by Plan 3 and Plan 4, which draw the S4 seal over the same props):

```ts
// glyphs.tsx
// (return types are React's ReactElement: React 19 has no global JSX namespace)
export interface GlyphProps { readonly className?: string | undefined }
export function Diamond(props: GlyphProps): ReactElement;    // proved
export function Check(props: GlyphProps): ReactElement;      // checked, pass line
export function DottedRing(props: GlyphProps): ReactElement; // unverified, pending, skipped line
export function Cross(props: GlyphProps): ReactElement;      // refuted, fail line
export function Tombstone(props: GlyphProps): ReactElement;  // end of a Proved summary (S4)
// verdict-seal.tsx
export interface VerdictSealProps {
  readonly verdict: Verdict | 'pending';
  readonly summary?: string;        // appended after a middle dot, e.g. "24 points"
  readonly size?: 'sm' | 'md';
}
export function VerdictSeal(props: VerdictSealProps): ReactElement | null;
// receipt.tsx
export interface ReceiptProps {
  readonly receipt: Receipt;
  readonly rejectedOutput?: ReactNode;
  readonly defaultOpen?: boolean;   // default: open when refuted
  readonly onWitness?: (at: Readonly<Record<string, number>>) => void;
}
export function ReceiptView(props: ReceiptProps): ReactElement;
```

The receipt component is exported as `ReceiptView` so it does not shadow the `Receipt` type in files that use both. Spec 4.2 states and colours: seal pending shows nothing for 150 ms, then a static dotted ring (no animation, P13); proved, checked, unverified, refuted use `text-green-800 dark:text-green-400` (green-800: the word sits on the Solver panel's `bg-primary/5` Final-answer surface, where green-700 is 4.47:1; Task 17 fix round 1, controller review I1), `text-blue-700 dark:text-blue-400`, `text-muted-foreground`, `text-red-700 dark:text-red-400` (6.1 "Out of S1": the existing `text-green-*` utilities until S2; the spec names no shade). The 700 shade is used for every hue because the repo bans `text-<hue>-500/600` for text (`apps/web/app/page-contrast.test.ts:104-107`) and requires 4.5:1: on white, green-600 is 3.22:1 (fails), green-700 4.94:1 (Tailwind 4.3.5 `theme.css:76-77`). The seal is an `<output>` (implicit role `status`, a polite live region, 4.5) whose accessible name is the word plus the summary.

**Fix round 1 (controller rulings 92-94, review 5692f54).** The code blocks below are the committed files. Changes against the first commit: the summary claim goes through `claimMessage` (Task 15) so no English claim word reaches another locale (ruling 92), and is struck through when the receipt is refuted (P7); the pending seal shows the dotted ring and the word `witness.verdict.pending.label` ("Checking"), which is also its accessible name (ruling 94), and a second pending waits its 150 ms again; the summary and the witness button carry the repo's focus ring (`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`, as `components/ui/button.tsx`); the label separator comes from `witness.receipt.separator` (fr " : ", zh "：") instead of a hard-coded ": "; the seed is shown as `<code translate="no">` after the localized label `witness.receipt.seed` (now "Seed", no argument; ruling 93); words in the summary and the seal are separated by a space. `ReceiptProps.receipt` documents that callers key the component by receipt identity (React's reset-by-key idiom) because `defaultOpen` is initial only. The test brief's assertions changed accordingly: `'every real x'` is now the whole summary text `'Refuted: every real x Hide receipt'`, and `Seed: <seed>` is asserted on the `<code>` element and its paragraph. `Math.SQRT2` replaces the literal `1.4142135623730951` (biome `noApproximativeNumericConstant`).

- [ ] **Step 1: Failing tests.** Create `apps/web/components/witness/verdict-seal.test.tsx`:

```tsx
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { VerdictSeal } from './verdict-seal';

vi.unmock('next-intl');

const GLYPH_CHARS = [0x25c6, 0x2713, 0x25cc, 0x2715, 0x220e, 0x26a0].map((cp) =>
  String.fromCodePoint(cp),
);

describe('VerdictSeal (4.2, P4, P12)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['proved', 'Proved', 'diamond'],
    ['checked', 'Checked', 'check'],
    ['unverified', 'Not checked', 'dotted-ring'],
    ['refuted', 'Refuted', 'cross'],
  ] as const)('renders %s as an SVG glyph and the word', (verdict, word, glyph) => {
    const { container } = renderWithIntl(<VerdictSeal verdict={verdict} />);
    expect(screen.getByRole('status')).toHaveAccessibleName(word);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('data-glyph')).toBe(glyph);
    const text = container.textContent ?? '';
    expect(text).toContain(word);
    for (const ch of GLYPH_CHARS) expect(text.includes(ch)).toBe(false);
  });

  it('appends the summary after a middle dot', () => {
    renderWithIntl(<VerdictSeal verdict="checked" summary="24 points" />);
    expect(screen.getByRole('status')).toHaveAccessibleName('Checked · 24 points');
  });

  it('shows nothing while pending for 150 ms, then a static dotted ring', () => {
    vi.useFakeTimers();
    const { container } = renderWithIntl(<VerdictSeal verdict="pending" />);
    expect(container.querySelector('svg')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector('svg')?.getAttribute('data-glyph')).toBe('dotted-ring');
    expect(container.querySelector('[class*="animate-"]')).toBeNull();
  });
});

describe('VerdictSeal fix round 1', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['proved', 'text-green-800 dark:text-green-400'],
    ['checked', 'text-blue-700 dark:text-blue-400'],
    ['unverified', 'text-muted-foreground'],
    ['refuted', 'text-red-700 dark:text-red-400'],
  ] as const)('tones %s', (verdict, tone) => {
    renderWithIntl(<VerdictSeal verdict={verdict} />);
    expect(screen.getByRole('status').className).toContain(tone);
  });

  it('shows the pending word beside the ring and names the status with it (ruling 94)', () => {
    vi.useFakeTimers();
    renderWithIntl(<VerdictSeal verdict="pending" />);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    const status = screen.getByRole('status');
    expect(status).toHaveAccessibleName('Checking');
    expect(status.textContent).toBe('Checking');
    expect(status.getAttribute('aria-busy')).toBe('true');
  });

  it('shows nothing again for 150 ms on a second pending (M1)', () => {
    vi.useFakeTimers();
    const { container, rerender } = renderWithIntl(<VerdictSeal verdict="pending" />);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector('svg')).not.toBeNull();
    rerender(<VerdictSeal verdict="proved" />);
    rerender(<VerdictSeal verdict="pending" />);
    expect(container.querySelector('svg')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(149);
    });
    expect(container.querySelector('svg')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('keeps the word and the summary apart in the text (M4)', () => {
    const { container } = renderWithIntl(<VerdictSeal verdict="checked" summary="24 points" />);
    expect(container.textContent).toBe('Checked · 24 points');
  });
});
```

Create `apps/web/components/witness/receipt.test.tsx`:

```tsx
import { verifyRoots } from '@nextcalc/math-engine/verify';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ru from '@/messages/ru.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { ReceiptView } from './receipt';

vi.unmock('next-intl');

const OPTS = { now: () => 0 } as const;
const GLYPH_CHARS = [0x25c6, 0x2713, 0x25cc, 0x2715, 0x220e, 0x26a0].map((cp) =>
  String.fromCodePoint(cp),
);
const GLYPH_OF = { pass: 'check', fail: 'cross', skipped: 'dotted-ring' } as const;
const FOCUS = [
  'focus-visible:outline-2',
  'focus-visible:outline-offset-2',
  'focus-visible:outline-ring',
];

describe('ReceiptView (4.2, 4.5, P7)', () => {
  const refuted = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
  const proved = verifyRoots(
    'x^2 = 2',
    'x',
    {
      kind: 'set',
      roots: [{ value: -Math.SQRT2 }, { value: Math.SQRT2 }],
      complete: true,
    },
    OPTS,
  );
  // A zero budget skips every check that reads the clock: the receipt is unverified (P4).
  const unverified = verifyRoots(
    'x^3 - 3x^2 + 2x = 0',
    'x',
    {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    },
    { ...OPTS, budgetMs: 0 },
  );

  it('opens a refuted receipt by default and shows the witness values', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    expect(container.querySelector('details')?.open).toBe(true);
    expect(screen.getByText('At x = -1 the two sides differ by -6')).toBeInTheDocument();
    expect(screen.getByText('At x = -1: expected 0, got -6')).toBeInTheDocument();
  });

  it('names the verdict and the localized claim in the summary, claim struck when refuted (P7)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    const summary = container.querySelector('summary');
    expect(summary?.textContent).toBe('Refuted: every real x Hide receipt');
    expect(summary?.querySelector('s')?.textContent).toBe('every real x');
  });

  it('does not strike the claim of a proved receipt', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={proved} />);
    const summary = container.querySelector('summary');
    expect(summary?.querySelector('s')).toBeNull();
    expect(summary?.textContent).toBe(
      'Proved: x = -1.4142135623730951, 1.4142135623730951 (All real solutions) Show receipt',
    );
  });

  it('keeps the words of the summary apart in its accessible name (M4)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    const summary = container.querySelector('summary');
    // jsdom's name computation spaces inline elements itself, so the exact text is pinned above (textContent).
    expect(summary).toHaveAccessibleName(/^Refuted ?: every real x Hide receipt$/);
    expect(summary?.textContent).toContain('x Hide');
  });

  it('renders no English claim word in ru', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />, {
      locale: 'ru',
      messages: ru,
    });
    const summary = container.querySelector('summary');
    expect(summary?.textContent).toContain('любое действительное x');
    expect(summary?.textContent).not.toMatch(/every|real/);
  });

  it('strikes the rejected engine output through, inside the receipt only', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} rejectedOutput="x ∈ ℝ" />);
    const struck = container.querySelector('details > p s');
    expect(struck?.textContent).toBe('x ∈ ℝ');
    expect(screen.getByText(/Rejected engine output/)).toBeInTheDocument();
  });

  it('keeps a proved receipt closed and marks every line with an SVG glyph, never a glyph character', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={proved} />);
    expect(container.querySelector('details')?.open).toBe(false);
    const items = container.querySelectorAll('li[data-check]');
    expect(items.length).toBe(proved.checks.length);
    for (const li of items) expect(li.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    for (const ch of GLYPH_CHARS) expect((container.textContent ?? '').includes(ch)).toBe(false);
  });

  it('shows the seed as a code identifier after a localized label (ruling 93)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={proved} />);
    const code = container.querySelector('code');
    expect(code?.textContent).toBe(proved.seed);
    expect(code?.getAttribute('translate')).toBe('no');
    expect(code?.parentElement?.textContent).toBe(`Seed: ${proved.seed}`);
  });

  it('uses the cross for a failed line, the tick for a passed one, the ring for a skipped one', () => {
    for (const receipt of [refuted, proved, unverified]) {
      const { container, unmount } = renderWithIntl(<ReceiptView receipt={receipt} />);
      for (const check of receipt.checks) {
        const li = container.querySelector(`li[data-check="${check.checkId}"]`);
        expect(li?.querySelector('svg')?.getAttribute('data-glyph')).toBe(GLYPH_OF[check.status]);
      }
      unmount();
    }
    expect(refuted.checks.some((c) => c.status === 'fail')).toBe(true);
    expect(unverified.checks.length).toBeGreaterThan(0);
    expect(unverified.checks.every((c) => c.status === 'skipped')).toBe(true);
  });

  it('shows each line title and sentence with the catalogue separator', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    const li = container.querySelector('li[data-check="roots.identicallyZero"]');
    expect(li?.textContent).toContain('Exact identity: At x = -1 the two sides differ by -6');
  });

  it('renders every assumption', () => {
    expect(proved.assumptions.length).toBeGreaterThan(0);
    const { container } = renderWithIntl(<ReceiptView receipt={proved} defaultOpen />);
    const items = container.querySelectorAll('ul:not(:has(li[data-check])) > li');
    expect(items.length).toBe(proved.assumptions.length);
    for (const li of items) expect((li.textContent ?? '').trim()).not.toBe('');
  });

  it('honours defaultOpen in both directions', () => {
    const closed = renderWithIntl(<ReceiptView receipt={refuted} defaultOpen={false} />);
    expect(closed.container.querySelector('details')?.open).toBe(false);
    closed.unmount();
    const open = renderWithIntl(<ReceiptView receipt={proved} defaultOpen />);
    expect(open.container.querySelector('details')?.open).toBe(true);
  });

  it('renders a point witness as a button that calls onWitness, and as text without it', () => {
    const onWitness = vi.fn();
    const withHandler = renderWithIntl(<ReceiptView receipt={refuted} onWitness={onWitness} />);
    const button = screen.getByRole('button', { name: 'At x = -1: expected 0, got -6' });
    for (const cls of FOCUS) expect(button.className).toContain(cls);
    fireEvent.click(button);
    expect(onWitness).toHaveBeenCalledWith({ x: -1 });
    withHandler.unmount();
    renderWithIntl(<ReceiptView receipt={refuted} />);
    expect(screen.queryByRole('button', { name: /expected 0/ })).toBeNull();
  });

  it('gives the summary a visible focus ring (4.5)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    for (const cls of FOCUS) expect(container.querySelector('summary')?.className).toContain(cls);
  });
});
```

  Run (repository root, Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/witness`
  Expected: FAIL (exit 1), `Failed to resolve import "./verdict-seal"` and `Failed to resolve import "./receipt"`.

- [ ] **Step 2: Glyphs.** Create `apps/web/components/witness/glyphs.tsx`:

```tsx
/**
 * Verdict and receipt glyphs as inline SVG (spec 4.5): 1em boxes, aria-hidden, currentColor. The
 * shapes are never text characters, so they do not depend on platform symbol fonts.
 */
import type { ReactNode } from 'react';

export interface GlyphProps {
  readonly className?: string | undefined;
}

function Glyph({
  name,
  className,
  children,
}: GlyphProps & { readonly name: string; readonly children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
      data-glyph={name}
      className={className}
    >
      {children}
    </svg>
  );
}

export function Diamond({ className }: GlyphProps) {
  return (
    <Glyph name="diamond" className={className}>
      <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" fill="currentColor" />
    </Glyph>
  );
}

export function Check({ className }: GlyphProps) {
  return (
    <Glyph name="check" className={className}>
      <path
        d="M3 8.5 6.5 12 13 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Glyph>
  );
}

export function DottedRing({ className }: GlyphProps) {
  return (
    <Glyph name="dotted-ring" className={className}>
      <circle
        cx="8"
        cy="8"
        r="5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="1.5 2"
      />
    </Glyph>
  );
}

export function Cross({ className }: GlyphProps) {
  return (
    <Glyph name="cross" className={className}>
      <path
        d="M4 4 12 12M12 4 4 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Glyph>
  );
}

export function Tombstone({ className }: GlyphProps) {
  return (
    <Glyph name="tombstone" className={className}>
      <rect x="4" y="3" width="8" height="10" fill="currentColor" />
    </Glyph>
  );
}
```

`className?: string | undefined` lets each glyph forward an absent className to `Glyph` and to the `<svg>` under `exactOptionalPropertyTypes` (set by the shared tsconfig the web app extends); React's `SVGProps` already declares `className?: string | undefined`. With `className?: string` the four forwarding call sites fail `tsc` with TS2379.

- [ ] **Step 3: The seal.** Create `apps/web/components/witness/verdict-seal.tsx`:

```tsx
'use client';

/**
 * Functional verdict seal (S1; the drawn seal arrives in S4): an inline-SVG glyph and the verdict
 * word, never colour alone (P12). Pending shows nothing for 150 ms, then a static dotted ring and
 * the word "Checking" (controller ruling 94).
 */
import type { Verdict } from '@nextcalc/math-engine/verify';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useWitnessTranslator } from '@/lib/witness/use-witness-translator';
import { Check, Cross, Diamond, DottedRing } from './glyphs';

export interface VerdictSealProps {
  readonly verdict: Verdict | 'pending';
  readonly summary?: string;
  readonly size?: 'sm' | 'md';
}

const TONE: Readonly<Record<Verdict, string>> = {
  proved: 'text-green-800 dark:text-green-400',
  checked: 'text-blue-700 dark:text-blue-400',
  unverified: 'text-muted-foreground',
  refuted: 'text-red-700 dark:text-red-400',
};

const GLYPH = { proved: Diamond, checked: Check, unverified: DottedRing, refuted: Cross } as const;

export function VerdictSeal({ verdict, summary, size = 'md' }: VerdictSealProps) {
  const t = useWitnessTranslator();
  const [showPending, setShowPending] = useState(false);

  useEffect(() => {
    if (verdict !== 'pending') return;
    const timer = setTimeout(() => setShowPending(true), 150);
    return () => {
      clearTimeout(timer);
      // A later pending starts its 150 ms again instead of showing the ring at once.
      setShowPending(false);
    };
  }, [verdict]);

  const text = size === 'sm' ? 'text-xs' : 'text-sm';
  if (verdict === 'pending') {
    if (!showPending) return null;
    return (
      <output
        aria-busy="true"
        aria-label={t('verdict.pending.label')}
        className={cn('inline-flex items-center gap-1.5 text-muted-foreground', text)}
      >
        <DottedRing />
        <span>{t('verdict.pending.label')}</span>
      </output>
    );
  }
  const word = t(`verdict.${verdict}.label`);
  const label = summary === undefined ? word : `${word} · ${summary}`;
  const Glyph = GLYPH[verdict];
  return (
    <output
      aria-label={label}
      className={cn('inline-flex items-center gap-1.5 font-medium', TONE[verdict], text)}
    >
      <Glyph />
      <span>{word}</span>
      {summary === undefined ? null : (
        <>
          {' '}
          <span className="font-normal text-muted-foreground">· {summary}</span>
        </>
      )}
    </output>
  );
}
```

`cn` is the shadcn helper at `apps/web/lib/utils.ts:7`, imported as `@/lib/utils` across the repo's components (for example `solver-panel.tsx:47`).

- [ ] **Step 4: The receipt.** Create `apps/web/components/witness/receipt.tsx`:

```tsx
'use client';

/**
 * S1 receipt (spec 4.2, 4.5): a <details> whose <summary> names the verdict and the claim. A refuted
 * receipt opens by default; the engine output it rejected appears only here, struck through (P7),
 * and so does the refuted claim in the summary.
 */
import type { CheckOutcome, Receipt } from '@nextcalc/math-engine/verify';
import { type ReactNode, useState } from 'react';
import {
  assumptionMessage,
  claimMessage,
  receiptLineMessage,
  witnessMessage,
} from '@/lib/witness/messages';
import { useWitnessTranslator } from '@/lib/witness/use-witness-translator';
import { Check, Cross, DottedRing } from './glyphs';

/** The repo's focus ring (components/ui/button.tsx): 2 px --color-ring outline at 2 px offset (4.5). */
const FOCUS_RING =
  'rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export interface ReceiptProps {
  /** The open state is initial only: callers key the component by receipt identity (React's reset-by-key idiom). */
  readonly receipt: Receipt;
  readonly rejectedOutput?: ReactNode;
  /** Initial open state; default: open when the receipt is refuted. */
  readonly defaultOpen?: boolean;
  readonly onWitness?: (at: Readonly<Record<string, number>>) => void;
}

function LineGlyph({ check }: { readonly check: CheckOutcome }) {
  if (check.status === 'pass')
    return <Check className="mt-0.5 shrink-0 text-green-700 dark:text-green-400" />;
  if (check.status === 'fail')
    return <Cross className="mt-0.5 shrink-0 text-red-700 dark:text-red-400" />;
  return <DottedRing className="mt-0.5 shrink-0 text-muted-foreground" />;
}

export function ReceiptView({ receipt, rejectedOutput, defaultOpen, onWitness }: ReceiptProps) {
  const t = useWitnessTranslator();
  const [open, setOpen] = useState(defaultOpen ?? receipt.verdict === 'refuted');
  const separator = t('receipt.separator');
  const claim = claimMessage(receipt, t);

  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-lg border border-border bg-muted/30 p-3 text-sm"
    >
      <summary className={`cursor-pointer select-none ${FOCUS_RING}`}>
        <span className="font-medium">{t(`verdict.${receipt.verdict}.label`)}</span>
        <span className="text-muted-foreground">
          {separator}
          {receipt.verdict === 'refuted' ? <s>{claim}</s> : claim}
        </span>{' '}
        <span className="ml-2 text-xs text-muted-foreground">
          {open ? t('receipt.close') : t('receipt.open')}
        </span>
      </summary>
      {rejectedOutput === undefined ? null : (
        <p className="mt-2">
          {t('receipt.rejectedOutput')}
          {separator}
          <s>{rejectedOutput}</s>
        </p>
      )}
      <ul className="mt-2 space-y-1.5">
        {receipt.checks.map((check) => {
          const line = receiptLineMessage(check, t);
          const witness = check.status === 'fail' ? check.witness : null;
          return (
            <li key={check.checkId} data-check={check.checkId} className="flex gap-2">
              <LineGlyph check={check} />
              <div className="min-w-0 wrap-anywhere">
                <span className="font-medium">{line.title}</span>
                {separator}
                <span>{line.text}</span>
                {witness === null ? null : witness.kind === 'point' && onWitness ? (
                  <button
                    type="button"
                    className={`block underline ${FOCUS_RING}`}
                    onClick={() => onWitness(witness.at)}
                  >
                    {witnessMessage(witness, t)}
                  </button>
                ) : (
                  <p>{witnessMessage(witness, t)}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <ul className="mt-2 text-xs text-muted-foreground">
        {receipt.assumptions.map((a) => (
          <li key={a.id}>{assumptionMessage(a, t)}</li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">
        {t('receipt.seed')}
        {separator}
        {/* The seed is the engine's reproduction key, an identifier and not prose (ruling 93). */}
        <code translate="no" className="font-mono">
          {receipt.seed}
        </code>
      </p>
    </details>
  );
}
```

- [ ] **Step 5: Verify and commit.** All commands from the repository root in Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`.
  Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/witness`
  Expected: PASS (exit 0), 27 tests (seal 13, receipt 14) after fix round 1 (the first commit had 10: seal 6, receipt 4).
  Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
  Expected: exit 0.
  Run: `pnpm.exe exec biome check --write apps/web/components/witness` (formats and applies safe fixes only), then `pnpm.exe exec biome ci --error-on-warnings apps/web/components/witness`
  Expected: the second command exits 0 with no diagnostics (`noSvgWithoutTitle` and `useSemanticElements` are `warn` in `biome.json`, which `--error-on-warnings` makes fatal: the SVGs are `aria-hidden="true"`, which `noSvgWithoutTitle` exempts, and the live regions are `<output>` elements, which `useSemanticElements` asks for).
  Only if `apps/web/test/design/raw-colour-ratchet.json` exists (S2 Task 14, the raw-colour ratchet, has landed): add `"components/witness/verdict-seal.tsx": 6` and `"components/witness/receipt.tsx": 4` to it by hand (never regenerate the file; S2 Task 15 later removes the seal entry), then
  Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/raw-colour-ratchet.test.ts`
  Expected: PASS (exit 0); without the two entries it fails "no file rises above its recorded count". Stage the JSON file in the commit below (append its path to the `git add` line). If the file does not exist, skip this paragraph.

```bash
git add apps/web/components/witness/glyphs.tsx apps/web/components/witness/verdict-seal.tsx apps/web/components/witness/receipt.tsx apps/web/components/witness/verdict-seal.test.tsx apps/web/components/witness/receipt.test.tsx
git commit -F - <<'MSG'
feat(web): add witness glyphs, the functional verdict seal and the S1 receipt

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 17: Root receipts in the Solver panel

**Files:**
- Modify: `apps/web/components/calculator/solver-panel.tsx`, `apps/web/components/calculator/solver-panel.test.tsx`

**Tier:** integration (an existing 1750-line client component; re-read it from disk first, Global Constraint 1)

**Interfaces:**
- Consumes: `rootsClaimFromSolveResult`, `verifyRoots`, `claimKindLabel` and the types `Receipt`, `RootsClaim` from `@nextcalc/math-engine/verify` (Tasks 1, 9, 10), the functions loaded with a dynamic `import()` inside the existing `startTransition` callback, as the panel already loads `@nextcalc/math-engine/symbolic` (`solver-panel.tsx:1227`); `VerifyOptions.budgetMs` and `VerifyOptions.now` (Task 1; the panel passes `budgetMs: 40` and leaves `now` to the default real clock, the test injects `now: () => 0`, ruling 8); the type `SolveResult` from `@nextcalc/math-engine/solver` (`packages/math-engine/src/solver/solve.ts:79`, re-exported by `solver/index.ts`; the panel already imports `Solution` from there at `solver-panel.tsx:4`); `VerdictSeal`, `ReceiptView` (Task 16); `verdictLabel` from `@/lib/witness/messages` and `useWitnessTranslator` from `@/lib/witness/use-witness-translator` (Task 15); the `witness` namespace (Task 14).
- Produces: nothing consumed by later plans (S4 moves this verification to the worker and replaces the receipt UI).

Key the receipt view by receipt identity (`key={receipt.seed}`) and keep the seal's green word off `muted/30` surfaces (Task 16 review).

Anchors in today's file (line numbers drift; search for the text): `interface RenderedSolution` (:120), `function solutionToLatex(sol: Solution)` (:346; it prints a number or a `Complex`, there is no string branch), `function ResultsPanel` (:911) with the "Final answer" `<section aria-label="Final answer">` (:1025-1074) and its copy button (:1042), the `CheckWorkPanel` block (:1077-1082), `handleCopyAnswer` (:1188), `handleSolve` (:1210-1387) with `buildProblemInput(validated, mode, varName)` (:1330), `solveWithSteps` (:1331), `buildFinalLatex(...)` (:1341), the `finalRaw` block (:1352-1370) and `setSolution` for the equation, simplify and derivative modes (:1374), `function latexText` (:1676), `function buildFinalLatex` (:1685), `function assertNever` (:1723).

**The claim (ruling 2).** For an equation, `stepSolution.answer` is solve's `SolveResult` (`symbolic/step-solver.ts:135`): `{ kind: 'set'; roots; complete } | { kind: 'allReals' } | { kind: 'none' }`, with `roots` of `Solution { value: number | Complex; multiplicity?: number }` and `Complex` carrying `readonly real` and `readonly imag` (`solver/solve.ts:38-66`). That is structurally a `RootsClaim`, so the panel claims exactly what solve states (`kind`, and `complete` for a set) through Task 9's `rootsClaimFromSolveResult(result: RootsClaim): RootsClaim`, which copies the kind, the roots in order as plain `{ value, multiplicity? }` (a `Complex` instance becomes a plain `{ real, imag }`) and solve's own `complete`. There is no sentinel mapping, no `isPolynomialEquation`, no guard over `unknown` elements. If passing `stepSolution.answer` fails `tsc`, the `RootsClaim` of Task 9 has drifted from `SolveResult`: stop and report (do not cast). `verifyRoots` decides completeness by its own checks; it never trusts `complete`.

**Algorithm (spec 4.3 "Solver panel integration (S1)").**

1. Imports: extend `import type { Solution } from '@nextcalc/math-engine/solver';` to `import type { Solution, SolveResult } from '@nextcalc/math-engine/solver';`; add `import type { claimKindLabel, Receipt, RootsClaim } from '@nextcalc/math-engine/verify';`, `import { ReceiptView } from '@/components/witness/receipt';`, `import { VerdictSeal } from '@/components/witness/verdict-seal';`, `import { verdictLabel } from '@/lib/witness/messages';`, `import { useWitnessTranslator } from '@/lib/witness/use-witness-translator';` (let `biome check --write` order them).
2. `RenderedSolution` gains `readonly receipt?: Receipt;` and `readonly claimKind?: ClaimKind;`, with `type ClaimKind = ReturnType<typeof claimKindLabel>;` declared beside it.
3. In `handleSolve`, right after `const stepSolution = solveWithSteps(...)` and `const elapsed = ...` (literal code):

```ts
        // The Witness (spec 4.3): an equation's answer is checked by the independent verifier,
        // claimed exactly as solve states it (kind, and `complete` for a set).
        let receipt: Receipt | undefined;
        let claimKind: ClaimKind | undefined;
        if (stepSolution.problemType === ProblemType.Equation) {
          const verify = await import('@nextcalc/math-engine/verify');
          const claim: RootsClaim = verify.rootsClaimFromSolveResult(stepSolution.answer);
          receipt = verify.verifyRoots(problemInput, varName, claim, { budgetMs: 40 });
          // An empty incomplete set claims nothing, so it carries no claim label (ruling 96).
          if (!(claim.kind === 'set' && claim.roots.length === 0 && !claim.complete)) {
            claimKind = verify.claimKindLabel(claim);
          }
        }
```

   `problemInput` is the string `buildProblemInput` passed to the solver (4.3). Then replace the `const finalLatex = buildFinalLatex(...)` line with:

```ts
        const finalLatex =
          receipt !== undefined && stepSolution.problemType === ProblemType.Equation
            ? receiptRootsLatex(stepSolution.answer, receipt, varName, t('noSolutions'))
            : buildFinalLatex(stepSolution, varName, astToLatex, t('noSolutions'));
```

4. The displayed answer (3.6.1: "every surface that shows roots ... reads the decimal and the multiplicity from there and from nowhere else"). Add this module-private helper after `buildFinalLatex` (literal code):

```ts
/**
 * Final-answer LaTeX of an equation whose answer has a receipt (spec 3.6.1): the receipt's
 * certified real roots in claim order, each with its certified decimal (the claimed value when the
 * decimal is null) and its multiplicity only when certified, then the complex claims without
 * multiplicity. Without certified roots no multiplicity is shown.
 */
function receiptRootsLatex(
  answer: SolveResult,
  receipt: Receipt,
  variable: VariableName,
  noSolutionsText: string,
): string {
  switch (answer.kind) {
    case 'allReals':
      return `${variable} \\in \\mathbb{R}`;
    case 'none':
      return latexText(noSolutionsText);
    case 'set': {
      const plain = (sol: Solution) => `${variable} = ${solutionToLatex({ value: sol.value })}`;
      const shown =
        receipt.certifiedRoots === undefined
          ? answer.roots.map(plain)
          : [
              ...receipt.certifiedRoots.map((entry) => {
                const mult =
                  entry.multiplicity !== null && entry.multiplicity > 1
                    ? ` \\; (\\text{multiplicity } ${entry.multiplicity})`
                    : '';
                const value = entry.decimal ?? solutionToLatex({ value: entry.value });
                return `${variable} = ${value}${mult}`;
              }),
              ...answer.roots
                .filter((sol) => typeof sol.value !== 'number' && sol.value.imag !== 0)
                .map(plain),
            ];
      return shown.length === 0 ? latexText(noSolutionsText) : shown.join(' \\;,\\quad ');
    }
    default:
      return assertNever(answer);
  }
}
```

   A certified decimal is a plain decimal string, so it goes into the LaTeX unchanged. Other modes keep `buildFinalLatex` and change nothing.
5. Pass `receipt` and `claimKind` into the equation/simplify/derivative `setSolution` call with conditional spreads (`exactOptionalPropertyTypes`): `...(receipt === undefined ? {} : { receipt })`, `...(claimKind === undefined ? {} : { claimKind })`.
6. In `ResultsPanel`: `const tw = useWitnessTranslator();`, `const receipt = solution.receipt;`, `const refuted = receipt?.verdict === 'refuted';` (declared at the top of the component, before the hooks, with `shownSteps`: see the step-list bullet below), `const label = receipt === undefined ? null : verdictLabel(receipt, tw);`. Inside the Final answer `<section>`:
   - Under the "Final Answer" heading, when `solution.claimKind` is `complete`, `completeComplex` or `some`, a `<p className="mb-1 text-xs text-muted-foreground">` with `` tw(`claim.${solution.claimKind}`) `` ("All real solutions", "All solutions, complex included", "Solutions found"); nothing for `allReals` and `none` (P15).
   - When a receipt exists (`receipt` and `label` both non-null), beside the answer: `<VerdictSeal verdict={receipt.verdict} {...(label.points === null ? {} : { summary: label.points })} />` followed by `<p className="text-xs text-muted-foreground">{label.summary}</p>` (P4, P5: the deciding check's sentence, or the skip reason for Not checked).
   - Refuted (P7, acceptance 8): the answer slot renders `<p className="text-lg font-medium">{tw('answer.noVerified')}</p>` instead of the `MathRenderer`; the copy button is not rendered; the `CheckWorkPanel` block is not rendered; below the section (inside the results `m.div`, outside the `<section>`, so the slot never holds the engine's answer) a `ReceiptView` renders with `receipt={receipt}` and `rejectedOutput={<MathRenderer expression={solution.finalLatex} displayMode={false} />}`; it opens by default because the verdict is refuted.
   - Otherwise: the answer, the seal, the copy button as today, and a closed `ReceiptView` (`receipt={receipt}`) below the section when a receipt exists.
   - Refuted (P7): the step list leaves out every step whose `category === 'FinalAnswer'` (the step solver's last step states the answer, for example `x \in \mathbb{R}` for `allReals`, `symbolic/step-solver.ts:1073-1082`). Compute it at the top of `ResultsPanel`, before the hooks, right after `refuted`: `const shownSteps = refuted ? solution.steps.filter((s) => s.category !== 'FinalAnswer') : solution.steps;`. Use `shownSteps` wherever the step list reads `solution.steps` (the `useState` default, `expandAll`, `allExpanded`, the "Solution — N steps" header, the `<ol>` and its `aria-label` count, its `.map` and `isLast`), so the refuted answer appears only struck through inside the receipt.
7. In `SolverPanel`: `const tw = useWitnessTranslator();` beside the existing `const t = useTranslations('solver');` (:1123), and, as a sibling after the results area that is always mounted, `<p className="sr-only" aria-live="polite">{liveVerdict}</p>` with `const receiptLabel = solution?.receipt === undefined ? null : verdictLabel(solution.receipt, tw);` and `` const liveVerdict = receiptLabel === null ? '' : `${receiptLabel.word}: ${receiptLabel.summary}`; `` (spec 4.5 "Live regions", 5.6 item 4: a newly mounted `<output>` is often not announced, the always-mounted region is).
8. `handleCopyAnswer` returns early when `solution.receipt?.verdict === 'refuted'` (no copy action yields a refuted value, P7).

- [ ] **Step 1: Failing tests.** Edit `apps/web/components/calculator/solver-panel.test.tsx`. This file's own `next-intl` mock (:20-82) resolves any namespace of `messages/en.json`, interpolates `{name}` arguments (not ICU plurals) and returns the whole catalogue from `useMessages`, so `useWitnessTranslator` works under it. The real verifier runs on the panel's input text, but no test may depend on the real clock (revision ruling 8): `verifyRoots` already takes an injected clock (`VerifyOptions.now`, Task 1; Task 9 contract 9 reads `options.now ?? (() => performance.now())`), so the test wraps the real `verifyRoots` and adds `now: () => 0` to whatever options the panel passes. The panel keeps `{ budgetMs: 40 }` on the real clock in production (no signature or default changes), and one test asserts that it passes that budget. The solve button is named "Show Steps" (`solver-panel.test.tsx:210`) and the input's accessible name is "Solve Equation input" (`solver-panel.tsx:1480`, `MODE_META.equation.label` at :293).

   a. Imports: `import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';` and `import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';`.
   b. After the `vi.mock('@nextcalc/math-engine/symbolic', ...)` block, wrap the real verifier with a deterministic clock (ruling 8; the same `importOriginal` pattern as this file's `next-intl` mock), then warm it once, so no test's 1 s `waitFor` includes the cold load of the verify graph (parser, mathjs; `vitest.config.ts` records that a cold math-engine import can pass testing-library's 1 s poll window). With `now: () => 0` the panel's 40 ms budget never runs out under test, whatever the machine's speed:

```tsx
vi.mock('@nextcalc/math-engine/verify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nextcalc/math-engine/verify')>();
  return {
    ...actual,
    // Ruling 8: the real verifier on an injected clock; the panel's options (budgetMs) pass through.
    verifyRoots: vi.fn<typeof actual.verifyRoots>((equation, variable, claim, options) =>
      actual.verifyRoots(equation, variable, claim, { ...options, now: () => 0 }),
    ),
  };
});

beforeAll(async () => {
  const { verifyRoots } = await import('@nextcalc/math-engine/verify');
  verifyRoots('x^2 - 4 = 0', 'x', {
    kind: 'set',
    roots: [{ value: -2 }, { value: 2 }],
    complete: true,
  });
}, 30_000);
```

   The wrapper's implementation is passed to `vi.fn` itself, so the web project's `mockReset: true` (root `vitest.config.ts`, project `@nextcalc/web`) resets it back to the wrapper, with its call log cleared, before every test (the idiom `apps/web/test/setup.ts` uses for `matchMedia`). `verifyRoots` is the only override; every other export of `@nextcalc/math-engine/verify` is the real one.

   c. Existing tests whose mocked answer is not a correct answer of the panel's default input `x^2 - 4 = 0` would now be refuted, which hides the copy button they click. Their assertions do not change; only their arranged input does (a sanctioned arrange-only change, record it in the task report):
      - `SolverPanel — async hygiene` › `leaves no copy-feedback timer behind when the panel unmounts`: after `const view = render(<SolverPanel />);` add `fireEvent.change(screen.getByLabelText('Solve Equation input'), { target: { value: '2*x + 3 = 7' } });` (the mocked answer `{2}` is its complete root set).
      - `SolverPanel — equation final answer follows the SolveResult kind`: give each `it.each` row a third element, the equation the mocked answer is true of, and type it before the click:

```tsx
  it.each([
    [{ kind: 'allReals' }, String.raw`x \in \mathbb{R}`, '0*x = 0'],
    [{ kind: 'none' }, String.raw`\text{No solutions found}`, 'x^2 + 1 = 0'],
    [
      { kind: 'set', roots: [], complete: false },
      String.raw`\text{No solutions found}`,
      'x^2 + 1 = 0',
    ],
    [
      {
        kind: 'set',
        roots: [
          { value: 1, multiplicity: 1 },
          { value: 3, multiplicity: 1 },
        ],
        complete: false,
      },
      String.raw`x = 1 \;,\quad x = 3`,
      '(x - 1)*(x - 3)*sin(x) = 0',
    ],
  ])('renders %j as %s', async (answer, expected, equation) => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    mockSolveWithSteps.mockReturnValue(equationWith(answer));
    render(<SolverPanel />);
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: equation },
    });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));
    const copy = await screen.findByRole('button', { name: 'Copy final answer to clipboard' });
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(writeText).toHaveBeenCalledWith(expected);
  });
```

        The fourth equation is not polynomial, so its receipt has no `certifiedRoots` and the copied LaTeX keeps the claimed values; the third is a polynomial with no real root, so its empty certified list still reads "No solutions found".
   d. Append the new block:

```tsx
describe('SolverPanel — root receipts (S1, P4, P5, P7, P15)', () => {
  beforeEach(() => {
    mockSolveWithSteps.mockReset();
    mockLimitWithSteps.mockReset();
  });

  const finalStep = {
    stepNumber: 1,
    description: 'Final answer',
    explanation: 'Solved.',
    operation: 'Final Answer',
    category: 'FinalAnswer',
    latex: String.raw`x \in \mathbb{R}`,
    to: null,
  };

  async function solve(equation: string, answer: unknown) {
    const user = userEvent.setup();
    mockSolveWithSteps.mockReturnValue({
      problem: equation,
      problemType: 'Equation',
      steps: [finalStep],
      answer,
      timeMs: 1,
    });
    render(<SolverPanel />);
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: equation },
    });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));
  }

  it('refutes an all-reals claim for the cubic: no verified answer, Refuted, no copy', async () => {
    await solve('x^3 - 3*x^2 + 2*x = 0', { kind: 'allReals' });
    await waitFor(() => expect(screen.getByText('No verified answer')).toBeInTheDocument());
    expect(screen.getByRole('status', { name: /Refuted/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Copy final answer to clipboard' }),
    ).not.toBeInTheDocument();
    const slot = screen.getByRole('region', { name: 'Final answer' });
    expect(slot.querySelector('.math-renderer')).toBeNull();
    expect(within(slot).queryByText(/every real/)).not.toBeInTheDocument();
    const details = document.querySelector('details');
    expect(details?.open).toBe(true);
    expect(details?.querySelector('s')).not.toBeNull();
    // P7: the step list drops the FinalAnswer step (the only step here), by role and name.
    expect(screen.getByRole('list', { name: '0 solution steps' })).toBeInTheDocument();
    // The engine's rejected output reaches the receipt, struck through (not only the summary's claim).
    await waitFor(() => expect(details?.querySelector('p > s .math-renderer')).not.toBeNull());
    // No raw LaTeX as text in the answer slot.
    expect(slot.textContent).not.toContain('\\');
    expect(slot.textContent).not.toContain('mathbb');
    // Ruling 97: the live region names the verdict and the deciding check, without the witness value.
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'Refuted: A check found a counterexample',
    );
  });

  it('proves the correct roots of the cubic and labels the claim complete', async () => {
    await solve('x^3 - 3*x^2 + 2*x = 0', {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    });
    await waitFor(() => expect(screen.getByRole('status', { name: /Proved/ })).toBeInTheDocument());
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent(/^Proved: /);
    expect(screen.getByText('All real solutions')).toBeInTheDocument();
    expect(screen.queryByText('No verified answer')).not.toBeInTheDocument();
    const { verifyRoots } = await import('@nextcalc/math-engine/verify');
    expect(vi.mocked(verifyRoots)).toHaveBeenCalledWith(
      expect.any(String),
      'x',
      expect.objectContaining({ kind: 'set' }),
      { budgetMs: 40 },
    );
    expect(
      screen.getByRole('button', { name: 'Copy final answer to clipboard' }),
    ).toBeInTheDocument();
  });

  it('never shows the previous receipt after a new solve', async () => {
    const user = userEvent.setup();
    await solve('x^3 - 3*x^2 + 2*x = 0', {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    });
    await waitFor(() => expect(screen.getByRole('status', { name: /Proved/ })).toBeInTheDocument());
    mockSolveWithSteps.mockReturnValue({
      problem: 'x^3 - 3*x^2 + 2*x = 0',
      problemType: 'Equation',
      steps: [finalStep],
      answer: { kind: 'allReals' },
      timeMs: 1,
    });
    await user.click(screen.getByRole('button', { name: 'Show Steps' }));
    await waitFor(() => expect(screen.getByText('No verified answer')).toBeInTheDocument());
    expect(screen.queryByRole('status', { name: /Proved/ })).not.toBeInTheDocument();
    // A new receipt starts from its own default: the refuted one opens (receipt identity keys the view).
    expect(document.querySelector('details')?.open).toBe(true);
  });

  it('shows the certified decimals and only certified multiplicities (3.6.1, row 8)', async () => {
    const user = userEvent.setup();
    await solve('x^3 - 4*x^2 + 5*x - 2 = 0', {
      kind: 'set',
      // The solver states multiplicity 3 for 2; only the double root 1 is certified with its multiplicity.
      roots: [
        { value: 1, multiplicity: 2 },
        { value: 2, multiplicity: 3 },
      ],
      complete: true,
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const copy = await screen.findByRole('button', { name: 'Copy final answer to clipboard' });
    await user.click(copy);
    expect(writeText).toHaveBeenCalledWith(
      String.raw`x = 1.0000000 \; (\text{multiplicity } 2) \;,\quad x = 2.00000000`,
    );
  });

  it('claims nothing for an empty incomplete set: no "Solutions found" label (ruling 96)', async () => {
    await solve('e^x = -1', { kind: 'set', roots: [], complete: false });
    await waitFor(() =>
      expect(screen.getByRole('status', { name: /Not checked/ })).toBeInTheDocument(),
    );
    expect(screen.queryByText('Solutions found')).not.toBeInTheDocument();
    expect(document.querySelector('details')?.textContent).not.toContain('Solutions found');
  });

  it('clears the answer, seal, receipt and live region when the variable changes (ruling 95)', async () => {
    const user = userEvent.setup();
    await solve('x^3 - 3*x^2 + 2*x = 0', {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    });
    await waitFor(() => expect(screen.getByRole('status', { name: /Proved/ })).toBeInTheDocument());
    await user.click(screen.getByRole('combobox', { name: 'Variable to solve for' }));
    await user.click(await screen.findByRole('option', { name: 'y' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Final answer' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(document.querySelector('details')).toBeNull();
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe('');
  });

  it('labels an incomplete non-polynomial answer "Solutions found" and names its check (acceptance 9, P5)', async () => {
    await solve('sin(x) = 0', { kind: 'set', roots: [{ value: 0 }], complete: false });
    await waitFor(() => expect(screen.getByText('Solutions found')).toBeInTheDocument());
    expect(screen.getByRole('status', { name: /Checked/ })).toBeInTheDocument();
    expect(
      screen.getByText('Each claimed value satisfies the equation within rounding'),
    ).toBeInTheDocument();
  });
});
```

  Run (repository root, Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/calculator/solver-panel.test.tsx`
  Expected: FAIL (exit 1): the three new tests fail in `waitFor` (`Unable to find an element with the text: No verified answer`, and the `status` role lookups); the 12 existing tests still pass (the arrange-only input changes do not affect today's panel).

- [ ] **Step 2: Implement** steps 1 to 8 above. Keep every existing behaviour of the other modes and of the step list. The two `SolverPanel — ruleId localization` tests keep the default input `x^2 - 4 = 0` with the mocked answer `{2}`, which is now refuted (−2 is missing from a complete claim); they assert only the step text, which still renders, so do not change them. If any `it.each` row of c. renders without a copy button, its equation was refuted: read that receipt (log `receipt.checks` in a scratch run) and report it rather than change the expectation.

- [ ] **Step 3: Verify and commit.** All commands from the repository root in Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`.
  Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/calculator apps/web/components/witness`
  Expected: PASS (exit 0); `solver-panel.test.tsx` 19 tests (12 existing + the 3 above and the 4 that fix round 1 added, as committed), `solver-panel.steps.test.tsx` green, witness components 10 tests.
  Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
  Expected: exit 0.
  Run: `pnpm.exe exec biome check --write apps/web/components/calculator/solver-panel.tsx apps/web/components/calculator/solver-panel.test.tsx` (formats and applies safe fixes only), then `pnpm.exe exec biome ci --error-on-warnings apps/web/components/calculator/solver-panel.tsx apps/web/components/calculator/solver-panel.test.tsx`
  Expected: the second command exits 0 with no diagnostics.

```bash
git add apps/web/components/calculator/solver-panel.tsx apps/web/components/calculator/solver-panel.test.tsx
git commit -F - <<'MSG'
feat(web): verify solver roots and show the seal and receipt in equation mode

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

**Fix round 1 for Task 17 (controller rulings 95 to 98; the committed files are authoritative).** (1) `VerdictSeal` proved ink is `text-green-800 dark:text-green-400` and `verdict-seal-contrast.test.ts` measures every seal tone from `verdict-seal.tsx` against the background, the card and `bg-primary/5` over each, in both themes (4.5:1); the receipt's line body is `min-w-0 wrap-anywhere` and the panel's summary `<p>` carries `wrap-anywhere`, so an unbreakable witness wraps inside its line. (2) Ruling 95: changing the solve variable clears the solution (answer, seal, receipt, live region) as an equation edit does. (3) Ruling 96: an empty incomplete set claims nothing, so the panel sets no `claimKind` for it and `claimMessage` omits the `(Solutions found)` suffix after "none found" (spec P15: the label `some` is shown only for a non-empty incomplete set). (4) Ruling 97: the always-mounted live region reads the verdict word and the deciding check's sentence, except for a refuted receipt, where it reads `witness.verdict.refuted.summary` instead of the witness-quoting sentence; the visible receipt keeps the witness. (5) Ruling 98: the step list is the solver's own derivation, not an answer surface: spec 3.6.1's "every surface that shows roots" means the answer slot and the receipt, so the step list keeps the engine's own roots (a refuted receipt still drops the `FinalAnswer` step, P7). (6) The panel tests now assert the refuted step list by role and name (`0 solution steps`), the struck rejected output (`p > s .math-renderer`), no raw LaTeX in the refuted slot, the certified decimals and certified-only multiplicities for `x^3 - 4*x^2 + 5*x - 2 = 0` claimed `{1 (x2), 2 (x3)}` (copied `x = 1.0000000 \; (\text{multiplicity } 2) \;,\quad x = 2.00000000`), the open refuted receipt after a new solve, the live-region text (proved, refuted, cleared), the empty-set label and the variable change; each of seven mutants (steps shown, rejected output not passed, uncertified answer text, claimed multiplicity, no receipt key, empty live region, raw LaTeX slot) fails a test. The receipt test of (1), in `apps/web/components/witness/receipt.test.tsx`:

```tsx
  it('lets an unbreakable witness wrap inside its line instead of widening the page (I2)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    const body = container.querySelector('li[data-check] > div');
    expect(body?.className).toContain('min-w-0');
    expect(body?.className).toContain('wrap-anywhere');
  });
```

- [ ] **Step 4: Coverage checkpoint** (`apps/web/**` branches are 61.08 measured against a floor of 61, a margin of 0.08). From the repository root in Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`:
  Run: `MSYS_NO_PATHCONV=1 pnpm.exe exec turbo run //#coverage`
  Expected: exit 0, and no Vitest line `ERROR: Coverage for <metric> (<n>%) does not meet "apps/web/**" threshold (<floor>%)` nor one for `"packages/math-engine/**"` (web floors 71 / 66 / 61 / 69 for lines / functions / branches / statements in root `vitest.config.ts`; measured 71.09 / 66.96 / 61.08 / 69.39 on 2026-11-17). If a floor is missed, read the text-reporter rows under `apps/web/components/witness/`, `apps/web/lib/witness/` and `apps/web/components/calculator/solver-panel.tsx`, add tests for the uncovered branches to the test file of the task that owns the source file (for example `VerdictSeal` with `size="sm"` and `ReceiptView`'s `onWitness` in the component tests of Task 16, and a `bound` witness in `apps/web/lib/witness/messages.test.ts` of Task 15), commit them (`test(web): cover <file> branches`), and re-run. Never edit a threshold. A floor still missed after that is BLOCKED, reported with Vitest's line.

---

## Task 18: The solver e2e

**Files:**
- Modify: `apps/web/e2e/solver.spec.ts`
- Create and delete (scratch, Step 1; never staged or committed): `packages/math-engine/src/scratch-e2e-outcome.test.ts`

**Tier:** integration (a production build of `apps/web` served on port 3005 by the run-dir e2e scripts, signed out, with the database unreachable by design)

**Interfaces:**
- Consumes: Task 17 in the running app; the `witness` and `solver` messages through `message()` from `apps/web/e2e/messages.ts` (the helper the spec file already imports); `@playwright/test` as installed (read the version from `apps/web/node_modules/@playwright/test/package.json`; 1.66.0-alpha-2026-11-18 on 2026-11-18); `.claude/run/2026-11-16/bin/e2e-serve.sh` and `e2e-run.sh` (production build, `next start --port 3005`, project `chromium`); for Step 1, `solveWithSteps` and `ProblemType` from `packages/math-engine/src/symbolic/index.ts` and `verifyRoots` and `rootsClaimFromSolveResult` (Tasks 9, 10) from `packages/math-engine/src/verify/index.ts`.
- Produces: nothing consumed later.

`apps/web/e2e/solver.spec.ts` has 3 tests today (`page loads with heading visible`, `equation input field exists and accepts an equation`, `solves x^2 - 5x + 6 = 0 to x = 2 and x = 3`), all inside `test.describe('Equation Solver Page', ...)`; the solve button's accessible name is `message('solver.showSteps')` ("Show Steps") and the input is the textbox of the active tab panel.

- [ ] **Step 1: Decide the outcome before writing the test.** Spec 6.1: "This e2e assumes me-core-01 has landed ...; if it has not, the e2e expects 'Refuted' and 'No verified answer' instead, and the PR description says which." The panel verifies what `solveWithSteps` returns, so ask it directly. Create the scratch file `packages/math-engine/src/scratch-e2e-outcome.test.ts` (outside `verify/`, so Task 12's import fence never sees it; do not commit it):

```ts
import { expect, it } from 'vitest';
import { ProblemType, solveWithSteps } from './symbolic';
import { rootsClaimFromSolveResult, verifyRoots } from './verify';

it('prints the outcome the solver e2e must expect', () => {
  const equation = 'x^3 - 3*x^2 + 2*x = 0';
  const solved = solveWithSteps(equation, ProblemType.Equation, { variable: 'x' });
  if (solved.problemType !== ProblemType.Equation) throw new Error('not an equation');
  const receipt = verifyRoots(equation, 'x', rootsClaimFromSolveResult(solved.answer), { now: () => 0 });
  console.log(JSON.stringify({ answer: solved.answer, verdict: receipt.verdict }));
  expect(receipt.verdict).toBeDefined();
});
```

  Run (repository root, Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/math-engine packages/math-engine/src/scratch-e2e-outcome.test.ts`, then delete the file (`rm packages/math-engine/src/scratch-e2e-outcome.test.ts`).
  Expected: exit 0 and one printed line with `"verdict":"proved"` (wave C's solver returns the roots in the order `[2, 1, 0]`, each with multiplicity 1, and `complete: true` for this cubic). `proved` means the Proved expectation of Step 2; `refuted` means the Refuted variant. Any other verdict, or `proved` here but "Not checked" in the browser in Step 3 (a budget skip under the panel's 40 ms), is BLOCKED: report the printed line and do not write either expectation.

- [ ] **Step 2: Failing test.** Append inside the existing `test.describe('Equation Solver Page', ...)` block of `apps/web/e2e/solver.spec.ts`:

```ts
  test('a polynomial equation earns a Proved seal and the complete-claim label (S1)', async ({
    page,
  }) => {
    const panel = page.getByRole('tabpanel');
    await panel.getByRole('textbox').fill('x^3 - 3*x^2 + 2*x = 0');
    await panel.getByRole('button', { name: message('solver.showSteps'), exact: true }).click();
    await expect(
      page.getByRole('status', { name: new RegExp(message('witness.verdict.proved.label')) }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(message('witness.claim.complete'), { exact: true })).toBeVisible();
  });
```

  For the Refuted variant (Step 1 printed `refuted`), name the test `a polynomial equation with a wrong engine answer reads Refuted (S1)` and assert `message('witness.verdict.refuted.label')` for the status and `message('witness.answer.noVerified')` for the text instead; record the variant in the task report for the PR description.

  Task 17 shows certified decimals (spec 3.6.1), so for a proved receipt the existing test `solves x^2 - 5x + 6 = 0 to x = 2 and x = 3` now sees the certified form of each root (for example `x = 2.00000000`), which its regexes `/x\s*=\s*2(?![\d.])/` and `/x\s*=\s*3(?![\d.])/` reject. Update those two assertions to accept the certified form; this is a sanctioned, spec-driven change, record it in the task report:

```ts
    await expect(answer).toContainText(/x\s*=\s*2(?:[.]0+)?(?![\d.])/);
    await expect(answer).toContainText(/x\s*=\s*3(?:[.]0+)?(?![\d.])/);
```

- [ ] **Step 3: Run.** From the repository root in Git Bash:
  Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
  Expected: the script prints `web build exit 0` (a production `next build --webpack` of `apps/web`; the script itself always exits 0 because `tail` is its last command, so read the printed number). Any other number: report BLOCKED with the last lines of `.claude/run/2026-11-16/logs/e2e-webbuild.log` and do not run `e2e-run.sh` (a failed build leaves the old `.next` behind, which `E2E_SKIP_BUILD=1` would test).
  Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh witness-s1 e2e/solver.spec.ts`
  Expected: the script prints `chromium exit 0` and `chromium expected 4 unexpected 0 flaky 0 skipped 0 duration <n>s` (3 existing tests + 1 new). If the server does not answer on port 3005 or the script prints `PORT 3005 WAS TAKEN`, report BLOCKED with that line; do not mark the task done. Failures are listed in `.claude/run/2026-11-16/e2e/witness-s1/chromium-failures.txt`.

- [ ] **Step 4: Verify and commit.**
  Run: `pnpm.exe exec biome check --write apps/web/e2e/solver.spec.ts` (formats and applies safe fixes only), then `pnpm.exe exec biome ci --error-on-warnings apps/web/e2e/solver.spec.ts`
  Expected: the second command exits 0 with no diagnostics.
  Run: `git status --short packages/math-engine/src/scratch-e2e-outcome.test.ts`
  Expected: no output (the Step 1 scratch file is gone; the path is narrowed to that file because other agents may hold uncommitted edits elsewhere under `packages/math-engine/src`).

```bash
git add apps/web/e2e/solver.spec.ts
git commit -F - <<'MSG'
test(web): expect a Proved seal for a polynomial equation in the solver e2e

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Task 19: Wrap-up: module index, full gate, acceptance walk

**Files:**
- Modify: every Markdown doc that lists the math-engine subpaths or module folders (one `verify` row each) and every doc that states the number of subpath exports. The docs folder is being consolidated, so the paths are located by the greps of Steps 1 and 2; on 2026-11-17 they were `packages/math-engine/README.md` (the `## Module Index` table), `README.md` (the `packages/math-engine` table and its summary line), `docs/ARCHITECTURE.md` (the math-engine module table) and `docs/wiki/Math-Engine.md` (the `## Modules` table and its first paragraph).

**Tier:** mechanical

**Interfaces:**
- Consumes: everything above; the `./verify` entry of `packages/math-engine/package.json` `exports` (Task 1).
- Produces: the S1 evidence list for the PR description; the controller copies the task reports into the ledger (that copy is the controller's job, not a subagent's).

All commands run in Git Bash from the repository root after `source .claude/run/2026-11-16/bin/env.sh` (Global Constraint 3).

- [ ] **Step 1: Add the `verify` row to every module listing.** Locate the tables by their `trace` row:
  Run: ``git grep -n -E '(\./|math-engine/)trace`|`trace/`' -- '*.md' ':!docs/superpowers'``
  Expected: one line per module table. On 2026-11-17 it printed four: `README.md:255`, `docs/ARCHITECTURE.md:101`, `docs/wiki/Math-Engine.md:27` and `packages/math-engine/README.md:40`. Line numbers drift while the docs are consolidated; a moved or merged doc appears under its new path, and you edit what the grep prints. Re-read each file from disk (Global Constraint 1), then insert one row directly after its `trace` row, in that table's own format:
  - `packages/math-engine/README.md` (padded columns; every row of the table is 236 characters, and this row is padded to match):

```markdown
| `./verify`             | Witness: independent checks of engine results, with receipts (`verifyRoots`, `combineVerdict`, the verdict and check id lists)                                                                                  |
```

  - `README.md`:

```markdown
| `verify/` | Witness: independent checks of engine results, with receipts (`verifyRoots`) |
```

  - `docs/ARCHITECTURE.md`:

```markdown
| `verify/` | Independent checks of engine results, with receipts (Witness) | `verifyRoots()`, `combineVerdict()` |
```

  - `docs/wiki/Math-Engine.md`:

```markdown
| Verify | `@nextcalc/math-engine/verify` | Witness: independent checks of engine results, with receipts (`verifyRoots`, `combineVerdict`) |
```

  A table at a path not listed here gets a row in the format of its own `trace` row, with the same description.

- [ ] **Step 2: Correct the stated number of subpaths.**
  Run: `node -e "console.log(Object.keys(require('./packages/math-engine/package.json').exports).filter((k) => k !== '.').length)"`
  Expected: `24` (23 before Task 1 added `./verify`).
  Run: `git grep -n 'subpath export modules' -- '*.md' ':!docs/superpowers'`
  Expected (2026-11-17): `README.md:235` and `docs/wiki/Math-Engine.md:3`, each saying `23 subpath export modules`. In every line the grep prints, replace `23` by the number the first command printed.
  Run: ``git grep -n -E '(\./|math-engine/)verify`|`verify/`' -- '*.md' ':!docs/superpowers'``
  Expected: one line per table found in Step 1, each the row you added.

- [ ] **Step 3: The full gate** (Global Constraint 3).
  Run: `pnpm.exe exec biome ci --error-on-warnings .`
  Expected: exit 0, `Checked <n> files in <t>ms. No fixes applied.`, no diagnostics.
  Run: `pnpm.exe exec turbo run typecheck typecheck:root test build`
  Expected: exit 0; turbo's summary reads `21 successful, 21 total`, and the `@nextcalc/math-engine#test` and `@nextcalc/web#test` logs list every test file of Tasks 1 to 17 among the passes.
  Run: `MSYS_NO_PATHCONV=1 pnpm.exe exec turbo run //#coverage`
  Expected: exit 0, no Vitest `does not meet` threshold error. The thresholds in `vitest.config.ts` are measured floors that only go up: never lower one (that file is not in this plan); a shortfall is BLOCKED, reported with Vitest's line.
  A failure in a file this plan does not touch is pre-existing noise (Global Constraint 12): record its first error line and continue. A failure in a file of this plan goes back to the task that owns the file.

- [ ] **Step 4: The signed-out browser suite** (S1 changes what `/solver` renders).
  Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
  Expected: `web build exit 0`.
  Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh witness-s1-final`
  Expected: `chromium exit 0` and `mobile exit 0`, and `unexpected 0` on both summary lines (`chromium expected <n> unexpected 0 ...`, `mobile expected <n> unexpected 0 ...`); with no spec files the script runs the whole signed-out suite on both projects. `PORT 3005 WAS TAKEN`, or a server that never answers, makes the run invalid: report BLOCKED with that line. Failures are listed in `.claude/run/2026-11-16/e2e/witness-s1-final/chromium-failures.txt` and `mobile-failures.txt`; a failure in `apps/web/e2e/solver.spec.ts` or on the solver page belongs to this plan (Tasks 17, 18), any other one is recorded as pre-existing noise (Global Constraint 12).

- [ ] **Step 5: Walk the acceptance checklist (6.1) and write the evidence into the task report**, one line each, naming the test and its result line:
  1. `verifyRoots` resolves from `apps/web`: Task 14 Step 4 `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web` exit 0, and `apps/web/test/i18n/glyph-coverage.test.ts` (Task 15), which imports `verifyRoots` from `@nextcalc/math-engine/verify` at run time.
  2. `packages/math-engine/src/verify/roots.test.ts` and `fixtures/must-refute.test.ts`: the solver outputs of the 2026-11-16 build, held as fixture data, proved with the decimals 1.000000, 1.000000 and −5.00; today's closed-form output `{1 with multiplicity 2, 2}` proved, and today's live `solve()` results for the three equations proved by "proves today's solve() output for the acceptance-2 equations (spec-delta 10)" (Task 10).
  3. `fixtures/must-refute.test.ts`.
  4. `roots.corpus.test.ts` and `roots.property.test.ts`, with every producer bug that property (e), property (f) or the corpus guard printed, listed for filing with its equation or template id.
  5. The two commit shas of Task 12 Step 6.
  6. `determinism.test.ts`.
  7. `budget.test.ts`.
  8. `apps/web/components/calculator/solver-panel.test.tsx`, "refutes an all-reals claim for the cubic: no verified answer, Refuted, no copy".
  9. The same file, "labels an incomplete non-polynomial answer "Solutions found" and names its check (acceptance 9, P5)" and "proves the correct roots of the cubic and labels the claim complete".
  10. `apps/web/test/i18n/witness-keys.test.ts`, `apps/web/test/i18n/glyph-coverage.test.ts`, `apps/web/components/witness/verdict-seal.test.tsx`.
  11. `roots.timing.test.ts` with the observed median, and the note that the Vitest `bench` replacement stays deferred (Task 12 Step 4).
  Also state which outcome the Task 18 e2e expects (Proved or Refuted) with the line Task 18 Step 1 printed, and list the sanctioned test changes recorded by Tasks 17 and 18 (the arrange-only inputs of the existing panel tests, the certified-decimal regexes of the existing e2e test).

- [ ] **Step 6: Commit.** Stage exactly the docs Steps 1 and 2 changed, by path (on 2026-11-17 these four; use the paths the greps printed):

```bash
git add packages/math-engine/README.md README.md docs/ARCHITECTURE.md docs/wiki/Math-Engine.md
git commit -F - <<'MSG'
docs: list the math-engine ./verify subpath in the module indexes

Co-Authored-By: <trailer from your session's attribution reminder>
MSG
```

---

## Final review

The S1 final whole-branch review (2026-11-18, tree at b00b4d1; seven lenses, each critical or important finding re-run by an independent refuter) ended in orchestrator rulings 40 to 47 (the run's revision brief), applied by one fix wave of lanes and recorded in the spec (0.2, 2.1 rows 61 to 64 and the accepted limitations, 3.6.1 step 3):

- 40: a sampled all-reals pass stays evidence; a claim false only between the stated points, or by less than float64 resolution, is an accepted limitation of 2.1 (`tanh(x - 30)^2 = 1`, `10^-280*(x^2+1)^33 + 1 - 1 = 0`).
- 41: `roots.allRealsProbe` passes only an F total by construction (2.1 row 62); abs and cbrt stay total.
- 42: a variable-free F that `roots.identicallyZero` leaves open never passes `roots.allRealsProbe` (2.1 row 63).
- 43: the producer answers the empty incomplete set for an all-reals residual with a domain denominator or a variable base under a non-natural exponent, and for an inexact polynomial that is 0 within rounding.
- 44: `divI` encloses a quotient to the whole line when the numerator and divisor enclosures both hold 0 (2.1 row 64).
- 45: the web rulings: (a) a refuted receipt renders no derivation steps; (b) the strike on every KaTeX base box; (c) a JS exponent string typeset as a power of ten; (d) `{variable}` merged in `messages.ts`; (e) every ICU plural branch starts with `#`; (f) a pure-imaginary root keeps its sign.
- 46: the controller's rulings 76-86 and 87-100 are ratified, 98 as amended by 45 (a); ruling 78's way back is an open item of the S4 plan.
- 47, carried, not fixed in S1, each with its owner: the polynomial `roots.signScan` pass line that reads like a sampled scan (S4 receipt UI, a `lineCertified` key); "receipt" read as a payment receipt in ru, uk, fr and ja (owner question); step-badge contrast on solved states and the `/de/solver` H1 overflow at 360 px (S2 Tasks 14 and 3; S3 adds a solved-state row to `accessibility.spec.ts`); a split of `roots.ts` along the spec's steps (when S3 or S4 adds a second user of the shared context); ledger minor M5 (S4).

A fresh-eyes re-review of the fix wave (2026-11-18, b00b4d1..cb2bc2d; engine, web and docs) ended in orchestrator rulings 48 and 49, applied by one polish round and recorded in the spec (0.2, P3, 2.1 rows 62 and 63, 3.6.1 step 3):

- 48: ruling 41 extended: F is also not total by construction when a `^` has the variable in its exponent and a base that is not a positive constant (a positive number literal, or e or pi; `isPositiveConstant` in `roots.ts`): `0^(abs(x) - 0^abs(x)) = 0` and `0^(x^2 - 0^(x^2)) = 0`, claimed all reals, read Unverified, while `2^x*2^(-x) = 1` stays Checked (2.1 row 62).
- 49: a step the solver shows is localized like every other: the undecided step of ruling 43 (b) is `linear.undecided` and the neighbouring unconfirmed-root step `equation.rootUnconfirmed` (`trace/step-trace.ts` `RULE_IDS`, `solver.stepRules.*`); the undecided step appears only when the polynomial has no coefficient left (the variable cancels), never for a degree-1 equation whose root overflows, as `10^-300*x + 10^300 = 0` (2.1 row 63).

---

## Planner self-review

Re-filled on 2026-11-17 for the revised plan (slices p1 to p6 after the wave C and structure-wave revision).

### Spec coverage

| Spec item | Task |
|---|---|
| 0.3 moving tree | Global Constraint 1; every task re-reads its files |
| 6.1 acceptance 1: `verifyRoots` resolves from `apps/web` | 1 (source `exports` entry), 14 Step 4 (web typecheck; no engine build exists), 15 (glyph-coverage imports it at run time) |
| 6.1 acceptance 2: every 3.6.1 row; the 2026-11-16 solver double and triple roots proved with 1.000000, 1.000000, −5.00; S1 rows of 2.1 | 9, 10 (`roots.test.ts`, 91 tests after the Task 10 Step C amendment and its fix rounds 1 to 3), 11 (`S1_FIXTURE_CALLS`, 29 calls) |
| 6.1 acceptance 3: `MUST_REFUTE` rows refuted, witnesses reproduce | 11 |
| 6.1 acceptance 4: corpus guard | 13 |
| 6.1 acceptance 5: import fence fails on a forbidden import, demonstrated | 12 (Step 6) |
| 6.1 acceptance 6: determinism | 12 |
| 6.1 acceptance 7: `budgetMs: 0` | 12 |
| 6.1 acceptance 8: refuted never in the answer slot | 17 |
| 6.1 acceptance 9: claim labels | 9 (`claimKindLabel`), 17 |
| 6.1 acceptance 10: witness keys, glyph coverage, SVG glyphs | 14, 15, 16 |
| 6.1 acceptance 11: median under 5 ms | 12 |
| 6.1 tests: properties (a) to (f); e2e | 13; 18 |
| 3.6.1 claim types and the claim adapter (`rootsClaimFromSolveResult`, replacing `rootsClaimFromSolutions` and `isPolynomialEquation`, Global Constraint 14) | 9; consumed by 13 (passes the `SolveResult` directly), 17, 18 Step 1 |
| 3.6.1 expected-results table, 23 rows (19, plus the four rows of revision rulings 30 and 31) | 9 and 10 (`roots.test.ts`); again as call data in 11 |
| Revision rulings 30 to 32 and controller rulings 21 to 24 (pass tolerance without a floor and without underflow; residual scale for fail and inconclusive rules; exact-proof poles and `unresolved`; size caps read `too-large`; entry gates) | Step A2 (`interp.ts`: prover, `underflowsAnywhere`), 8 (`polyFromAstChecked`), 9 (contracts 2a and 8, steps 2 to 4, six tests), 10 (shared rules, step 7 residual scale, row 41's `roots.substitute`), 11 (four fixture calls) |
| Revision rulings 36 to 38 (a Checked residual locates a root: enclosure holds 0 and localization in step 4 (ii); far abscissae in step 3; non-real membership by the exact disk only; cross-multiplied disk comparisons, ledger minor M5 left open) | 10 (Step C amendment: `roots.ts`, `poly.ts`, 6 tests in `roots.test.ts`, 2 in `poly.test.ts`) |
| 3.6.1 multiplicity, displayed digits, `certifiedRoots` (decimal null unless proved) | 10; displayed by 17 (`receiptRootsLatex`) |
| 2.1 rows 1, 2, 3, 5, 6, 8, 41 | 10; row 3 also 13 (f) |
| 2.1 rows 4, 7, 40 | 9 (row 40 also 6, the interval containment) |
| 2.1 rows 42, 43 | 9 (`roots.test.ts`), 11 (fixture calls); row 43 also Step A2 (`interp.test.ts`) |
| 2.1 row 9 | 4 (`probe.test.ts`) |
| 2.1 row 18, S1 part (kernel values) | 5 |
| 3.1 S1 rows, 3.2, 3.4 S1 ids | 1, 3, 9, 12 |
| 3.5 | 1; the budget re-emission under rule 1a in 9 (contract 9), pinned by 12 |
| 3.6 preamble (parse errors, assumptions, budget) | 9 |
| 3.7 | 4, 9, 10, 12 |
| 3.8 | 2, 5, 6, Step A2, 7, 8 |
| 4.2 S1 rows | 15, 16 |
| 4.3 Solver panel integration (S1) | 17 |
| 4.4 `witness` row | 14 |
| 4.5 glyph rule, live regions | 15, 16 (`<output>`), 17 (an always-mounted polite live region in `SolverPanel`) |
| P1, P5, P9 | 1, 11, 14, 15 |
| P2 and the independence ruling (Global Constraint 13) | 12 (`import-fence.test.ts`); every verify task's Consumes line |
| P3 | 9 (`roots.allRealsProbe`), 10 (`roots.signScan`) |
| P4, P12 | 1, 15, 16, 17 (the deciding check's sentence under the seal) |
| P6, P8 | 9, 12 |
| P7, P15 | 17 |
| P10 | 1 (a new subpath only), 19 (full typecheck) |
| P14 | 14 |
| Module index docs | 19 |

Not in this plan by design: the worker and `ComputeManager.verify` (S3, S4), the value, graph, derivative and calculus verifiers (S3, S4), the drawn seal, receipt lines, witness chips, sparklines and copy-as (S4), tokens and fonts (S2), the corpus runner and `/trust` (S5), the route registry (S6), Margin and the release CHANGELOG entry (2.0.0 release). The spec lines that still name the sentinel or the removed adapter are listed in `.claude/run/2026-11-16/plans/rev/s1/spec-delta.md`; the spec is edited separately.

### Step scan

Every step names its files and one action, with each command followed by its `Expected:` line; a grep of the six slices for `TBD`, `TODO`, `fill in` and `similar to Task` finds nothing. Tiers: mechanical 1, 2, 3, 4, 7, 8, 12, 15, 16, 19; integration 5, 11, 13, 14, 17, 18; judgment 6, 9, 10. Mechanical tasks carry complete code; Task 5 (integration) and Task 6 (judgment) also carry complete literal code, which their revisers ran against the plan's tests. Tasks 9 and 10 carry signatures, numbered contracts quoted from the spec, complete tests, and literal code where a later task depends on the exact output (`rootsClaimFromSolveResult`, claim formatting, `certifiedDecimal`). Commands are uniform: `pnpm.exe` only, the root `vitest run --project <name> <repo-relative paths>`, and the two equivalent spellings of the math-engine typecheck and of the Biome gate that Global Constraint 3 names. The remaining named alternatives are: a `biome check --write` (or `biome format --write`) step before the Biome gate where a slice says its code reflows to the 100-column `lineWidth` (Tasks 1, 2, 9 to 18), and Task 18's Proved or Refuted variant, which Step 1 decides from a deterministic scratch run (`now: () => 0`) before any test is written. Task 16's former `className` alternative is gone (`className?: string | undefined`).

### Type consistency

Walked edges (producer task, then consumers, from the slices' Interfaces blocks): `combineVerdict` returns `{ verdict, obligations, checks }` (1), and 9 stores `checks` from it; `skippedFrom` (1) serves 9's budget rule and its rule-1a re-emission. `exactRational`, `rationalFromNumber`, `gcdBig`, `bitLength` (2) feed 6, 8, 10, 11. `formatNumber`, `formatRational`, `formatAst` (3) feed 4, 9, 10. `probePoints`, `isClean`, `deriveSeed`, `startBudget`/`BudgetClock` (4) feed 9 and 10; 12 exercises the budget clock only through `verifyRoots`. `Interval`, `InterpContext`, `evalReal`, `compileReal`, `containsFunction`, `INTERP_CONSTANTS` (5) feed 6, 7, 9, 10; `evalInterval`, `excludesZero`, `nonFiniteCause` (6; its `'unresolved'` from Step A2) feed 9, 10, 11; `underflowsAnywhere` (Step A2) feeds 9; `polyFromAstChecked` (8) feeds 9 and, through `polyReason`, 10. `polyFromAst`, `polyIsZero`, `polyEval`, `univariate`, `findWitnessPoint` (7) feed 9, 11; `Dense`, `sturmSequence`, `countRealRoots`, `polyGcd`, `denseDivide`, `denseDerivative`, `denseDegree`, `denseEval`, `maxCoefficientBits`, `STURM_*`, `complexHorner` (8) feed 9, 10, 11 under those names. `RootClaim`/`RootsClaim` (9) stay structurally assignable from `SolveResult` (`solver/solve.ts:79-82`), which 13 relies on by passing `solve()`'s result directly and 17 and 18 rely on through `rootsClaimFromSolveResult(result: RootsClaim): RootsClaim`. `readEquation` (9) feeds 11; `claimKindLabel` (9) feeds 17. `certifiedRoots` (10: decimal null unless the receipt is proved; `[]` for a polynomial set with no real claim; absent for non-polynomial F) feeds 17's `receiptRootsLatex`. `S1_FIXTURE_CALLS` (11) feeds 12. The id lists (1) and the params table (9) are the key and ICU argument contract of 14. `WitnessTranslator`, `receiptLineMessage`, `verdictLabel` (`{ word, summary, points }`), `witnessMessage`, `assumptionMessage` and `useWitnessTranslator` (15) feed 16 and 17. `VerdictSeal` and `ReceiptView` (16) feed 17. Module dependency order has no cycle: rational, format, probe, interp (imports rational and types), poly (imports interp and rational), roots (imports all), fixtures (import roots); on the web, `lib/witness` imports no component, the components import `lib/witness`, and the panel imports both.

Mismatches found by this walk, all applied in this revision: the Task 1 `decimal` doc comment (null when the receipt is not proved, Task 10's rule); the Task 11 "triple root, tree values" row now claims `complete: false`; Task 18's Consumes names `rootsClaimFromSolveResult`; Task 18 Step 4 checks only the scratch path (`git status --short packages/math-engine/src/scratch-e2e-outcome.test.ts`); Task 9 names `ProblemType.Equation` (`'Equation'`).

### Review Focus

All five lines carry a pinning test in the owning task, named in the Review Focus section: line 1 and line 3 in Task 9 (`describe('verifyRoots: Review Focus inputs')`), line 2 and line 5 in Task 10 (`describe('verifyRoots: Review Focus inputs for steps 5 to 7')`), line 4 in Task 8 ("counts a root at the right end and not at the left end: (lo, hi]").

### Proportion

Mechanical tasks keep complete code (house exception). Task 6, judgment by risk, now carries complete code because "implement by the rules" left a fresh implementer with design questions; the judgment tasks 9 and 10 carry signatures, contracts and tests, plus literal code only where a later task parses the output (`rootsClaimFromSolveResult`, claim formatting, `certifiedDecimal`). Integration tasks 11, 13, 14, 17 and 18 carry complete test code because the tests are the contract; Task 17 gives the panel algorithm, one literal claim block and one literal display helper (`receiptRootsLatex`), not a rewrite of the 1750-line component.

### Known judgment calls (controller rulings allowed)

Disagreements between spec and tree (the tree wins for existing code; the spec text is corrected through `spec-delta.md`):
1. next is `16.5.0-canary.53` in the tree; the spec quotes `.52`.
2. The solver outputs that spec 3.6.1 and 2.1 rows 1 to 3 quote are those of the 2026-11-16 build; today's `solve()` returns exact closed forms for the cubics and, for (x + 5)³(x + 6), the multi-start set [−5.999999999998961, −4.999929508921385] with `complete: false`. The 2026-11-16 values are pinned as fixture data (Tasks 10, 11), today's outputs as solve states them (Task 10).
3. Spec 3.8 asks for `erf` "from a published rational approximation"; Task 5 uses the published Abramowitz and Stegun 7.1.6 series, without a coefficient table. Measured against a 90-digit reference on 2026-11-17 (200k-point scan of [4.5, 6)) it is within 3e-15 relative on (0, 6) (maximum 2.38e-15 at x = 5.9076), short of the spec's 1e-15; ruling 13 changes the spec wording to "3e-15 relative" (spec-delta entry 24, raised to 3e-15 by ruling 13), which the series meets (Task 5's test pins 2e-15 at three points), and Task 6 widens erf enclosures by 1e-14, which still encloses the true value. The series is clamped at 1 because the series rounds up to 1.000000000000001 at some points of [0, 6).
4. The claim adapter is `rootsClaimFromSolveResult(result: RootsClaim): RootsClaim`, a copy of solve's own claim (Global Constraint 14); the spec's `rootsClaimFromSolutions` and `isPolynomialEquation` do not exist.
5. `Receipt.certifiedRoots[i].decimal` is null unless the receipt is proved (spec 3.6.1 line 529, over the narrower comment at 3.4 line 414).

Decisions for new contracts (the spec wins; each is a plan-level choice the controller may overrule):
6. `combineVerdict` also returns `checks` (rule 1a needs the re-emitted list).
7. When a check is skipped `budget`, every numeric `fail` whose obligation lost its exact check to the budget is re-emitted as skipped `budget`, so a budget skip never chooses between rule 1a's unverified and refuted (P6; Task 9 contract 9, Task 12).
8. Additive exports outside the spec signatures: `exactRational`, `bitLength`, `gcdBig`, `formatNumber`, `formatRational`, `startBudget`, `BudgetClock`, `INTERP_CONSTANTS`, `containsFunction`, `nextUp`, `nextDown`, `piMultiplesIn`, `excludesZero`, `polyVariables`, the dense helpers and `STURM_*` limits, `claimKindLabel`, `readEquation`, `certifiedDecimal`; on the web, `useWitnessTranslator`. Only `claimKindLabel` and `formatAst` enter the barrel besides the spec names and `rootsClaimFromSolveResult`; `MIN_CLEAN_SAMPLES` and the other constants stay out of it.
9. The interpreter follows the tree's `MathFunction`: `nCr` and `nPr` are exact (BigInt), `factorial` is the exact product rounded once, `cot` is `1/tan` (as the engine and mathjs compute it); `piMultiplesIn` reports `unbounded` (no multiples listed) when an end is not finite, abs(lo) or abs(hi) exceeds 2^50, or the enclosure is 8 or more wide; otherwise it lists every k whose multiple (k + offset)·π may lie in [lo, hi]: 0 exactly when lo ≤ 0 ≤ hi, else the exact rational bracket of (k + offset)·π built from `Math.PI` and nextUp(`Math.PI`) overlaps [lo, hi]; sin and cos read `unbounded` as [−1, 1], tan, sec, csc and cot as [−∞, ∞], and `nonFiniteCause` as no pole (Tasks 5, 6).
10. `roots.allRealsProbe` draws on [−5, 5] (3.7 "Windows") rather than D (3.6.1 says D "is used only to draw the points").
11. Claim text, `readAs`, `input` and seed formats (Task 9); the seed formats F = lhs − rhs.
12. The per-check params table, including fail params beyond the two 4.4 names and the line params of skipped outcomes (Task 9 contract 11).
13. A parse error emits only `roots.finite` skipped `unsupported` with `{ count }`; a second free variable skips every check but `roots.finite` as `unsupported`.
14. Non-finite claims are undecided in steps 4 to 7; an empty set skips `roots.substitute` and `roots.exactIsolation` as `unsupported`; the zero polynomial skips steps 5 and 6 as `unsupported` and emits no step 7.
15. Step 6's "fewer pairwise different claimed values than D₀" fails only when the claim contains a complex value (a real-only complete claim of a polynomial with complex roots is correct). Its pass with complex values needs the disk certificate of revision ruling 33 (each non-real claim's root disk from G = F / gcd(F, F′) certified off the axis, pairwise disjoint, D₀ − N of them; exact duplicates are one disk, controller ruling 52; every value capped at 4096 bits, controller ruling 54); complex claims are never merged by float distance.
16. `sturmSequence` works on the square-free part; bisection witnesses are dyadic and become `inconclusive` if a bracket end is not float-exact.
17. `roots.signScan` applicability is static (decided before step 6 runs), so a budget skip cannot change which checks appear. Rule 2a (spec-delta entry 25): a clean grid point with abs(F) ≤ tol and no real claim within Δ + h makes the scan inconclusive, never a fail, so a zero exactly on a grid point (`x^25 - x = 0`, x₅₀₀ = −1) cannot be passed over.
18. Unknown symbols in `evalInterval` give [−∞, ∞], and `nonFiniteCause` treats them as overflow (never structural); a negative base under a non-point exponent enclosure that contains an integer is overflow, not domain; an operand that underflowed (below 2^−1022 in magnitude only because a non-zero value rounded toward 0, for example `ln(exp(x))` at x = −800) is read as no pole, so the cause is 'overflow', never structural (Task 6). A pole needs a finite, non-underflowed operand under the pole test, and for `/` and `%` a float divisor of exactly 0; otherwise the cause is overflow (ruling 14). Since revision ruling 31 (Step A2) such a candidate is 'pole' only when the exact prover proves its singular operand singular at the point read as `exactRational(x)`, the float's exact binary value (controller ruling 28, replacing ruling 23's decimal reading); an unproved candidate is 'unresolved', non-structural like 'overflow'. `factorial` at an integer above 170 is overflow, not domain (Step A2 fix round 1).
19. `certifiedRoots` lists distinct real claims only; the panel appends complex claims without multiplicity and shows the claimed value where `decimal` is null; a claim without a multiplicity shows none.
20. `certifiedDecimal` applies `toPrecision`/`toFixed` to the float bracket ends and prints `0.00000000`, not `-0.00000000`.
21. `witness.verdict.checked.summary` is the plural "N points" suffix; the other verdict summaries are fallback sentences; the pending seal has no word (the spec defines no pending key).
22. Ids with dots nest in the message files (`checks.roots.finite.title`).
23. The glyph-coverage ranges are hard-coded from the Google Fonts CSS2 API response of 2026-11-16; S2, which owns the fonts, must change them with any subset change.
24. The `witness` namespace lands in all 8 locales in one task (Task 14) because the existing parity tests require it; Task 14 also enforces "translated, not copied" and "no ASCII apostrophe".
25. `useWitnessTranslator` adapts next-intl's typed translator (`apps/web/global.d.ts` types `Messages` from `en.json`) to runtime receipt keys, as `solver-panel.tsx` does for `solver.stepRules`.
26. Extra test files beyond 6.1's list: `types.test.ts`, `format.test.ts`, `fixtures/receipts.ts` (support), `fixtures/must-refute.test.ts`, `lib/witness/messages.test.ts`, `lib/witness/use-witness-translator.test.tsx`.
27. Properties (e) and (f) enumerate every pair instead of sampling and verify solve's own claim (Global Constraint 14) rather than a forced `complete` claim; the corpus guard verifies template answer keys, which carry no `complete` flag, as complete claims (6.1); (f) and the corpus guard print producer bugs for filing.
28. The mathjs oracle runs with `predictable: true` and additionally excludes `ln` (absent in mathjs), `ceil` and `floor` (mathjs rounds within its epsilon).
29. The timing test stays an assertion: Vitest 5.1.0 `bench` is an experimental test-context fixture, and the repository's benchmarks run outside the test gate.
30. Acceptance 5 is demonstrated by a local commit and its revert (Task 12 Step 6); the repository has no git hooks.
31. A refuted panel answer also hides "Check my work" and the copy action (P7); the existing panel tests that click the copy button get arrange-only input changes, and the existing e2e test's two regexes accept certified decimals (Tasks 17, 18).
32. The receipt component is exported as `ReceiptView` to avoid shadowing the `Receipt` type.
33. Task 18 decides Proved or Refuted from a deterministic scratch run of `solveWithSteps` and `verifyRoots` (never committed) before writing the e2e, instead of watching a browser run.
34. Revision rulings 30 to 32 (2026-11-17, after Tasks 1 to 7) and controller rulings 21 to 24, applied by Step A1 to this plan and the spec: the pass tolerance 1e-9·T has no floor and needs no underflow in F's evaluation (step 3's pass, step 4 rule (ii); the complex Horner pass also needs normal terms), while every fail precondition and inconclusive trigger keeps the residual scale 1e-9·max(1, T); a pole is structural only when proved exactly, else `nonFiniteCause` gives the non-structural 'unresolved' (prover and `underflowsAnywhere` in Step A2); `polyFromAstChecked` (Task 8) tells a size cap from "not a polynomial", and a size cap is skipped `too-large`; `verifyRoots` gates an F over 1024 nodes (`too-large`) and a tolerance that is not finite and positive (`unsupported`) by skipping every applicable check (Task 9 contract 2a). Re-derived by running the landed kernels: no expected verdict in the 2.1 or 3.6.1 tables changes; row 41's `roots.substitute` becomes skipped `inconclusive`; 2.1 rows 42 and 43 and four 3.6.1 rows are added.
