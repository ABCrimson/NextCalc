# Witness S2: the Ink & Light visual foundation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land the Ink & Light visual system in `apps/web`: one token file with the shadcn roles remapped to ink and paper, the four font families, the S2 rows of the delete list (including the fix wave's `heading-gradient` and feature-accent utilities), Card as a hairline section, overlay-only shadows and motion, one page column (`page-gutter`), per-page density, and the design tests (contrast with its CVD pass, colour evidence, motion, gradients, control boundaries, raw-colour ratchet) that keep it that way.

**Architecture:** Everything lives in `apps/web`. Wave A (Tasks 1-4) is CSS and type: `styles/tokens.css` (spec 5.2, verbatim except `!important` on the two print rules, `color-scheme: light` and `nav, [data-print='hide'] { display: none }`: recorded spec deltas) imported by `app/globals.css`, which loses every declaration the token file now owns (the shadcn roles, `--color-calculator-*`, `--color-glow-*`, `--radius-*`, and the fix wave's `--color-heading-*` and `--color-accent-*` with their utilities and call sites, Task 2), gains `@utility pop`, `@utility overlay`, `@utility page-gutter` and the density rules, and loses the decorative utilities and keyframes (Task 4); `styles/fonts.ts` defines IBM Plex Sans, IBM Plex Mono, Source Serif 4, STIX Two Math and the two CJK faces, and `app/layout.tsx` puts every variable class on `<html>`, and canvas and SVG text reads its family from those font objects (ruling 13, guarded by `test/design/font-families.test.ts`) (Task 3). Wave B (Tasks 5-6) edits the primitives the spec allows: Card, the Button shine span and its `suppressHydrationWarning`, the overlay class strings (the fix wave's native entry tokens give way to `pop`) and the state indicators. Wave C (Tasks 7-11) is the sweep through pages: four run-once codemod scripts in `apps/web/scripts/codemods/` (gradient text, shadows, decorative classes, blur glass on content (ruling 20); each with a `--dry-run`, deleted in Task 17) plus hand edits for the home hero, the inline `boxShadow` glows (ruling 14), every fixed decorative backdrop and the forum aurora (ruling 15), the controls floating over the graph canvas (ruling 16), and the worksheet and form controls. Wave D (Tasks 12-16) adds density, the unearned copy claims (with the range-proof demo labelled a simulation), dark-only palette text converted to ink by a fifth run-once codemod (ruling 17), colour evidence and the raw-colour ratchet, the seal and receipt line glyphs in verdict tokens (ruling 19; S1 lands first), and the Playwright foundation suite with screenshots per theme, axe and font checks. Task 17 is wrap-up. Cross-cutting design tests live in `apps/web/test/design/` (ruling 10; spec 6.2 names that folder; the tree has no `__tests__` folders), share the helper modules `colour-math.ts`, `scan.ts`, `tailwind-build.ts` and `raw-colour.ts` there, and run in plain Vitest with no build step, because the CI Test job runs no build (`.github/workflows/ci.yml` jobs Test, lines 84-103, and Build, lines 109-124, are separate). Tests of one module sit beside it (`styles/fonts.test.ts`, `app/globals-css.test.ts`, `components/ui/card.test.tsx`, `components/algorithms/UnifiedGraphRenderer.controls.test.ts`).

**Tech Stack (exact pins as installed on 2026-11-18; plan base commit d80c34a, S1 landed since at 8f9b297):** read them at execution time where they live, never from this line: Node 26.13.1 (`.nvmrc`); `packageManager` and `devDependencies` in the root `package.json` (pnpm 12.22.0, turbo 2.11.13, @biomejs/biome 2.6.8, @vitest/coverage-v8 5.1.1); the `catalog:` block of `pnpm-workspace.yaml` for every manifest entry that says `"catalog:"` (typescript 7.1.0-dev.20261118.1, react and react-dom 19.3.0-canary-6ff25743-20261117, vitest 5.1.1, happy-dom 21.0.4, katex 0.19.1); `apps/web/package.json` for the rest (next 16.5.0-canary.54, next-intl 4.15.1, tailwindcss 4.3.5, @tailwindcss/postcss 4.3.5, radix-ui 1.8.2-rc.1791984254107, modern-cmdk 1.7.2, motion 14.14.0, class-variance-authority 0.7.1, tailwind-merge 3.7.0-dev.a978ad722616ac1086efe18189ca223c14e7e0a1, lucide-react 1.75.0, @types/react 19.3.0, @testing-library/react 16.3.3, @testing-library/jest-dom 7.0.1, @playwright/test 1.66.0-alpha-2026-11-18, @axe-core/playwright 4.14.1-b75ee10.0.sha-b75ee10). Installed copies: `apps/web/node_modules/<name>/package.json` (each matched its pin on 2026-11-18). Fonts come from `next/font/google` (font data shipped in next). This plan adds no dependency.

**Spec:** `docs/superpowers/specs/2026-11-16-witness-line-ink-design.md`. Governing sections: 0.3 (moving tree), 0.4 (graded APIs), 2 (P11, P12, P13, P14), 4.5 (accessibility: glyphs, contrast, focus, reduced motion, print, axe), 5.1-5.9 (the visual system in full), 6.2 (S2 scope, files, probes, codemod rules, tests, acceptance 1-16, audit ids, out of scope).

**Plan series:** Plan 2 of 6 (S2). Independent of Plan 1 (S1, verify core and root receipts) except Task 15, which needs S1's seal (S1 lands before this plan runs) and reads S1's interfaces from the revised S1 plan (`.claude/run/2026-11-16/plans/rev/s1/p6.md`, Task 16). Plan 3 (S3, the Line) builds on the exact interfaces listed per task here: the token names and utilities of Tasks 1, 2 and 4 (`--color-*`, `--font-*`, `--dur-*`, `.graph-paper`, `pop`, `overlay`, `page-gutter`, `shadow-overlay`, `.density-row`), the font variables and objects of Task 3 (`--font-plex-sans`, `--font-plex-mono`, `--font-source-serif`, `--font-stix-math`, `--font-cjk-ja`, `--font-cjk-zh`; `plexSans`, `plexMono`, `sourceSerif`, `stixMath`, `plexSansJp`, `notoSansSc` and `fontVariableClasses(locale)` exported from `styles/fonts.ts`), and the test helpers of Tasks 1, 2 and 6 in `apps/web/test/design/` (`colour-math.ts`, `tailwind-build.ts`, `scan.ts`).

## Global Constraints

These bind every task. A task that cannot meet one stops and reports; it does not route around it.

- **Peak-modern law.** Newest release on any channel, exact pins, no ranges. This plan adds no dependency; if a task finds it needs one, it stops and asks the controller, and the step that adds it resolves the newest version live (`pnpm.exe view <pkg> dist-tags time --json`), pins it exactly and adds a line here. A version a step names is read from the file the Tech Stack line names, not from this plan. Code follows the idioms of the installed versions, grounded in their docs and `.d.ts` files under `node_modules`, never in memory: Tailwind 4.3.5 (`apps/web/node_modules/tailwindcss/dist/lib.d.mts` for `compile`, `apps/web/node_modules/tailwindcss/theme.css` for the default theme keys such as `--container-7xl` and `--font-mono--font-feature-settings`), Next 16.5 (`apps/web/node_modules/next/dist/docs/`; `next/font` in `01-app/03-api-reference/02-components/font.md`, font data in `apps/web/node_modules/next/dist/compiled/@next/font/dist/google/font-data.json`), Radix (`apps/web/node_modules/radix-ui`), modern-cmdk (`apps/web/node_modules/modern-cmdk/dist/react/`), Playwright (`node_modules/.pnpm/playwright@1.66.0-alpha-2026-11-18/node_modules/playwright/types/test.d.ts`; the version is the `@playwright/test` pin in `apps/web/package.json`). `apps/web/AGENTS.md` says this Next.js has breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing Next code. Every comment and doc a task touches is true when the task ends.
- **Host gate procedure.** Every command runs in Git Bash from the repository root after `source C:/Users/alber/Desktop/Projects/NextCalc/.claude/run/2026-11-16/bin/env.sh` (it prunes the over-long PATH, puts the pinned pnpm first and changes to the repo root). Always `pnpm.exe`, never `pnpm run` (host fact `user-path-length`). There is one Vitest config, the root `vitest.config.ts` (one project per package; the web project is `@nextcalc/web`, root `apps/web`); `apps/web/package.json` has `"typecheck": "next typegen && tsc --noEmit"`, `"test": "vitest run --root ../.. --project @nextcalc/web"`, `"build": "next build --webpack"`, `"test:e2e": "playwright test"` and no `lint` script. Per-task commands, each with the `Expected:` its step writes:
  - Unit: `pnpm.exe exec vitest run --project @nextcalc/web <repo-relative paths>`. Exit 0 green; exit 1 on any failing test.
  - Typecheck: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web` (the package script). Exit 0 clean; on a type error tsc 7.1 exits 2 and turbo exits non-zero. The split form some steps write, `pnpm.exe --filter @nextcalc/web exec next typegen && pnpm.exe --filter @nextcalc/web exec tsc --noEmit`, runs the same two programs in `apps/web` and is equivalent.
  - Lint: first `pnpm.exe exec biome check --write <the task's new or edited files>` (the plan's code is not pre-wrapped to Biome's 100-column width or import order; `--write` applies only formatting and safe fixes), then `pnpm.exe exec biome ci --error-on-warnings <same paths>` (or `biome check --error-on-warnings`): exit 0 with no diagnostics. Biome ignores `**/*.css` (`biome.json` `files.includes`) and git-excluded paths (`vcs.useIgnoreFile`), so CSS is checked by the design tests. `biome.json`: `lineWidth` 100, two-space indent, single quotes, semicolons, trailing commas; `useLiteralKeys` off; `noRestrictedImports` forbids `@/app` imports from `apps/web/components/**` and `apps/web/test/**` (D9), so a test that renders an `app/` module sits beside it in `app/`.
  - Browser smoke (every task's verify step; every S2 task changes what the app renders, and the one that renders nothing new, Task 1, still proves the commit builds and serves; Task 14 renders since it converts dark-only text, ruling 17): `bash .claude/run/2026-11-16/bin/e2e-serve.sh build` (Expected: `web build exit 0`), then `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh <label> e2e/smoke.spec.ts <the task's further spec files>` (spec paths relative to `apps/web`). Expected: `home page rendered error boundaries (expect 0): 0`, `chromium exit 0`, `chromium expected <n> unexpected 0 flaky 0 skipped <k> duration <t>s`. This is signed-out Chromium against a production build with every service variable overridden and the database unreachable by design; failures are listed in `.claude/run/2026-11-16/e2e/<label>/chromium-failures.txt`. A run is valid only if port 3005 was free (`e2e-run.sh` prints `PORT 3005 WAS TAKEN` and exits 1 otherwise). If the browsers are missing, `pnpm.exe --filter @nextcalc/web exec playwright install chromium` downloads them and touches no lockfile. Task 16 adds screenshots per theme (light and dark) through the same harness.
  - Full gate (Task 17, and any task that touches more than its own files), exactly:
    `pnpm.exe exec biome ci --error-on-warnings .` (Expected: exit 0, no diagnostics)
    `pnpm.exe exec turbo run typecheck typecheck:root test build` (Expected: exit 0, `21 successful, 21 total`)
    `MSYS_NO_PATHCONV=1 pnpm.exe exec turbo run //#coverage` (Expected: exit 0; the thresholds in `vitest.config.ts` are measured floors and only go up)
    then the browser smoke above with the full signed-out suite (`E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh <label>` with no spec arguments runs `chromium` and `Mobile Chrome`).
- **Clean start (dirty-file rule).** Before Task 1 run `git status --porcelain -- apps/web`. Expected: no output, because the fix wave and the stabilisation pass have committed (true at HEAD d80c34a on 2026-11-17). If it prints anything, stop before Task 1 and report the list. Begin only on a clean `apps/web`. During the run, a file this plan is about to edit that git lists as modified, without an earlier S2 task having edited it, is a stop-and-report.
- **Branch and commits.** Branch `modernize/2026-11-16`, local commits only; implementers never push. Conventional Commits. Each commit message ends with the executing model's own `Co-Authored-By:` trailer exactly as that session's attribution reminder gives it; the commit blocks below show it as a placeholder line, so never copy a model name from this plan. Stage only the task's own files, by path, never with the all-files or current-directory forms of `git add`. Paths containing `[locale]` are staged with git's literal pathspec magic, for example `git add -- ":(literal)apps/web/app/[locale]/page.tsx"`, because `[` is a glob character to git. After each commit `git status --porcelain -- apps/web` prints nothing.
- **Codemods.** A codemod a task commits lives in `apps/web/scripts/codemods/` and is deleted by Task 17 (spec 6.2: run once, output reviewed, script deleted in the same PR); a scratch codemod that is never committed lives in the git-excluded run directory `.claude/run/2026-11-16/scratch/` and Task 17 removes it too. Every codemod step names its script's path, runs a dry run first that writes nothing and prints each file it would change (the committed codemods take `--dry-run` through `DRY_RUN` in `class-tokens.mjs`; Task 2's scratch script is dry by default and writes only with `--write`), and states the expected changed-file count; a different count is a stop-and-report.
- **Contrast arithmetic.** A contrast number a step asserts is computed, not judged by eye. The spec's measured table (5.2) uses its own clipped-gamma arithmetic, which `test/design/colour-math.ts` reproduces; `apps/web/test/wcag-contrast.ts` (`contrast()`, `encoded()`) is the repo's helper, and every floor is asserted in both. The two differ in the second decimal (ink on paper 16.5857 and 15.5667 in the spec's arithmetic, 16.5412 and 15.5424 in `wcag-contrast.ts`; field on paper 3.4967 light and 3.4599 dark in `wcag-contrast.ts`).
- **Tests first in every task.** Write the failing test, run it, see the stated RED, then implement. Never weaken an existing assertion to get green. Zero Biome diagnostics in touched files. No `any`, no non-null assertions, no suppression comment without a stated reason.
- **Backslashes: transcribe byte for byte.** Most of the plan was first written through a shell that collapses doubled backslashes, so most regexes use character classes (`[0-9]`, `[.]`, `[(]`) and lookarounds instead of escapes, and the codemods build whitespace and newline characters with `String.fromCharCode`. Steps revised later contain literal backslashes, and they are meant: Task 2's scratch codemod (`\b`, `\\w` and `\\d` inside template-literal `RegExp` sources) and `\n` split, Task 3's `font-families.test.ts` (`\s`), Task 16's `toHaveClass` and `toHaveURL` regexes and `playwright.config.ts` `testMatch`, and grep alternations (`\|`) or quoted escapes in the prose of Tasks 5, 6, 8 and 13 (22 lines in Tasks 1-17 on 2026-11-17; this bullet quotes them). Write every code block into its file with the Write or Edit tool, never through a shell heredoc (host fact `bash-backslash-collapse`), and do not convert either form into the other.
- **i18n (P14).** Every user-visible string goes through next-intl, with the key present, non-empty and really translated (not an English copy) in all 8 locale files `apps/web/messages/{en,ru,es,uk,de,fr,ja,zh}.json`. Task 13 rewrites the values of two existing keys (`units.badge.accessibility`, `units.feature.accessibleDesc`) and adds one key, `algorithms.zkpDemo.rangeSimulationNote` (spec 5.8: the range-proof demo is labelled "simulation, not zero-knowledge"), in all 8 files with the translations it gives, then runs `pnpm.exe exec biome format --write apps/web/messages`. No other task adds a key.
- **Test location (ruling 10).** A test that scans the whole app (design-system rules, the raw-colour ratchet, no-gradients, motion, font families, contrast of token pairs) lives in `apps/web/test/design/`, and the scan helpers it shares (`colour-math.ts`, `tailwind-build.ts`, `scan.ts`, `raw-colour.ts`) live there too; a test of one module stays beside that module (`styles/fonts.test.ts`, `app/layout.test.ts`, `app/globals-css.test.ts`, `components/ui/card.test.tsx`, `components/algorithms/UnifiedGraphRenderer.controls.test.ts`). No `__tests__` folder is created.
- **Zero glow shadows (ruling 14; acceptance 3).** No task adds a shadow outside the five overlay files (`components/ui/{dialog,dropdown-menu,select,tooltip}.tsx`, `components/layout/command-palette.tsx`) except `shadow-overlay` on an element that floats above the page: no sized or `hover:` shadow token, no arbitrary `shadow-[…]` token, no `shadow-glow*`, no inline `boxShadow` and no `box-shadow` outside `.css`. Task 8 removes the class tokens by codemod and the inline `boxShadow` styles (and `app/global-error.tsx`'s one `box-shadow` declaration) by listed hand edits, and `test/design/no-gradients.test.ts` keeps them out. Drawing-surface shadows (canvas 2D `shadowBlur`, WebGL) are not CSS and are out of scope, and so are the two dark `textShadow` legibility lines (PageRank, Transformer). SVG and CSS filter glows are not (ruling 74): the S2 fix wave deleted PageRank's three blur filters and node halo, MetaLearning's `lineGlow`, the Taylor visualiser's `#glow`, graphs-full's `feDropShadow` and `drop-shadow()` values and the Transformer's pulsing halo, and `no-gradients.test.ts` fails on `inset-shadow-*`, `drop-shadow-*`, `text-shadow-*`, `shadow-(…)`, `drop-shadow(`, `<feDropShadow`, `<feGaussianBlur` and a `box-shadow:` declaration in .css. Arbitrary `shadow-[…]` tokens go in Task 8 with the sized ones (138 tokens in 29 files on 2026-11-17, HEAD d80c34a).
- **No decorative backdrop (ruling 15).** No task adds a fixed full-screen layer behind the content (gradients, orbs, noise, dot grids, SVG texture); a `fixed inset-0` element exists only as a dialog scrim with a positive z-index. Tasks 9 and 10 delete every existing one, because a half-migrated look is worse than either state; `no-gradients.test.ts` "no fixed decorative backdrop" pins it.
- **Dark-only text is a defect (ruling 17).** Bare `text-<hue>-50` to `-400` palette text is a light-theme contrast defect, not only a ratchet entry: no task adds it, Task 14 converts the existing occurrences to ink tokens (codemod with an explicit class map and a dry run, hand edits for conditional literals), and `colour-evidence.test.ts` forbids it outside the five canvas-island files, bare or as a `hover:`, `group-hover:` or `data-[state=active]:` state (`STATE_DARK_TEXT`, hand rows; the S2 fix wave folded it into `DARK_ONLY_TEXT`, which now counts any variant chain without `dark:`, TS-6); the ratchet then freezes what raw colour is left.
- **Evidence limits on this host (ruling 18).** The gate is signed-out Chromium with the database unreachable. `/settings` screenshots and signed-in axe scans are evidenced only where the `chromium-auth` project runs, which needs the owner's test-database decision: a task names what it could not evidence and does not block on it. Visual baselines are `-chromium-win32` only; the nightly keeps skipping a screenshot that has no baseline for its platform, and generating Linux baselines is a follow-up Task 17 lists.
- **S1 lands first.** The S1 slice (verify core, root receipts, the verdict seal) lands on this branch before this plan runs. Before Task 1, re-check every line number this plan quotes in the files S1 touches (the solver panel `components/calculator/solver-panel.tsx`, `apps/web/messages/*.json`, `components/witness/**`): locate each site by its quoted content, and record any shift in the task's report. Task 15 is not conditional: `components/witness/` exists, and its Step 1 stops if it does not.
- **Scratch work uses an export of the base commit (ruling 25).** An implementer who needs a scratch copy of the tree (a codemod dry run off the branch, a census, a measurement) takes it with `git archive <commit> <paths> | tar -x -C <scratch dir>` under the git-excluded run directory or a temp folder, never a copy, junction or symlink of the live working tree, and never writes to the working tree from a scratch script. The plan's own counts come from such an export of d80c34a (`.claude/run/2026-11-16/plans/rev/s2/scratch-run-r3.md`).
- **Blur glass only on overlays (ruling 20).** No task adds a `backdrop-blur*` token outside the overlay allow-list Task 10 pins (`BLUR_OVERLAYS` in `test/design/no-gradients.test.ts`: the overlay primitives, dialog scrims, the sticky top bars of `/plot` and `/templates`, and `bg-popover` popovers and menus); Task 10 removes the other 234 of the 244 tokens by codemod and a hand-edit table, making translucent paper fills opaque. Inline `backdropFilter` styles are the same glass (ruling 26): the S2 fix wave removed all 29 (12 files; ruling 71), and the case "blur glass only on the overlay allow-list" of `no-gradients.test.ts` counts `backdropFilter`, `WebkitBackdropFilter` and `backdrop-filter` outside .css files into the same map, so none may return.
- **Secrets.** Never print or copy values from any `.env` file.
- **Moving tree (spec 0.3).** Fix waves A-C and the structure wave have landed (HEAD d80c34a on 2026-11-17). Re-read every file before editing it. Where this plan quotes a current class string or line and the file now differs, apply the rule the step states to the file as it is, and say so in the report. Censuses were re-run on 2026-11-17 with the grep each task gives: `bg-clip-text` 31 occurrences in 29 files and the fix wave's `heading-gradient` 18 in 9 files (Task 2 retires `heading-gradient`; Task 7 sweeps `bg-clip-text`); sized and hover shadows 153 lines in 63 files outside the five overlay files (Task 8 measures again after Tasks 5-6); inline `boxShadow` 59 lines in 22 files (Task 8); the decorative loops in 21 files, `glass*` in 12 files and the `noise` class in 7 files, and `fixed inset-0` 34 lines (29 decorative layers, 4 dialog scrims, 1 comment; Task 9 takes the home page's 2, Task 10 the other 27 in 22 files) (Task 10); `backdrop-blur*` 244 tokens in 66 files (Task 10 removes 234 by codemod and hand table; 10 in 9 files stay as overlays); ruling 13's font census 68 lines in 22 files (Task 3 changes 49 lines in 14 files); dark-only palette text 162 occurrences in 35 component files (Task 14 converts 137 in 30; 25 in 5 canvas-island files stay); raw colours 2,514 in 102 files, 2,323 in 97 after Task 14's conversion (Task 14); at HEAD 6913ee9, with S1's two witness files, 2,526 in 104 and 2,335 in 99 (2026-11-18), 2,286 in 98 once Task 14 Step 4a clears `components/calculator/solver-panel.tsx` (49). A count that differs at execution is re-measured and written into the commit body; the tests, not the counts, decide green.
- **Spec principles this slice touches (spec section 2), restated:**
  - **P11 Colour is evidence.** "The only saturated colours in chrome are the four verdict tokens and the plot series tokens. Verdict tokens are used only by `components/witness/**` and `components/line/**`. Series tokens are used only by plot surfaces and legends. Links are ink (5.6)." Enforced by `apps/web/test/design/colour-evidence.test.ts` (Task 14).
  - **P12 Verdicts never by colour alone.** "Every seal shows a glyph and a word … Glyphs are inline SVG, never text characters (4.5)." Task 15 keeps this when it moves the seal and the receipt line glyphs to verdict tokens (ruling 19).
  - **P13 Motion only when the truth of something changes.** "No infinite CSS animation in the product … Durations come from motion tokens. `prefers-reduced-motion: reduce` sets them to 0." Enforced by `apps/web/test/design/motion.test.ts` (Task 10): no `infinite` in any `*.css` under `apps/web`, and no `animate-pulse`, `animate-gradient`, `animate-mesh`, `animate-float`, `animate-pulse-glow` class strings in `app/` or `components/`.
  - **P14 Eight locales or it does not ship** (Task 13).
  - **Accessibility (4.5).** Text at least 4.5:1, UI boundaries and graphics at least 3:1, in both schemes, enforced by the token contrast test (5.2); a 2 px `--color-ring` outline at 2 px offset on every interactive element; every motion token 0 ms under reduced motion; receipts print open in the light scheme through the print rules of `tokens.css`; axe zero serious or critical violations.
- **Environment truths.** The web project of the root `vitest.config.ts` (`name: '@nextcalc/web'`, `root: 'apps/web'`) compiles JSX through Oxc (`oxc.jsx`), so `.tsx` tests need no React import; it runs `happy-dom` with `setupFiles: ['./test/setup.ts']`, `restoreMocks: true` and `mockReset: true`, includes `**/*.test.{ts,tsx}` and excludes `.next/**`, `e2e/**` and `**/*.e2e.{ts,tsx}`; helper modules without `.test.` in their name are not collected. Globals are off: every test imports `describe`, `it`, `expect`, `vi` from `vitest`. The `@/` alias resolves to `apps/web`. Design tests run in the web project's `happy-dom` environment and carry no environment docblock: `test/setup.ts` touches `window` when it loads (`Object.defineProperty(window, 'matchMedia', …)`, line 85), so a `// @vitest-environment node` file fails before its first test with `ReferenceError: window is not defined`. `node:fs`, `node:path`, `import.meta.dirname` and the `tailwindcss` compiler all work under `happy-dom`, as `app/globals.test.ts` shows; no web test in the tree uses an environment docblock. `apps/web/node_modules/next/font/google/index.js` is empty (Next's SWC transform compiles the `next/font` calls away), so from Task 3 on `test/setup.ts` mocks `next/font/google` for every web test and any test may import `@/styles/fonts`; `styles/fonts.test.ts` overrides it with a file-level mock to record the loader options. Web test helpers live in `apps/web/test/` (`setup.ts`, `mocks/`, `renderWithIntl.tsx`, `wcag-contrast.ts`) and cross-cutting suites in `apps/web/test/{a11y,contracts,i18n,integration}/` plus this plan's `test/design/`. `apps/web/test/contracts/stack-versions.test.ts` requires `app/[locale]/page.tsx` to contain `STACK_VERSIONS.<key>` for every manifest key and no hard-coded version literal; Task 9 keeps it green. `noPropertyAccessFromIndexSignature` is on (`packages/tsconfig/base.json`, reached through `apps/web/tsconfig.json`), so environment variables are read as `process.env['NAME']`. The theme is the `theme` cookie (`lib/theme-constants.ts` `THEME_COOKIE`): the server layout and `themeInitScript()` set `data-theme` and an inline `style="color-scheme: …"` on `<html>` (`app/layout.tsx`), and the toggle repaints both (`lib/theme.ts` `paint`); e2e specs choose a theme with `context.addCookies`. Playwright (`apps/web/playwright.config.ts`): `chromium`, `firefox`, `webkit` for every spec except `mobile.spec`, `Mobile Chrome` and `Mobile Safari` for `mobile.spec`, and `setup` plus `chromium-auth` (testMatch `(worksheet|forum-new|share|settings|accessibility)`, Task 16 adds `foundation`) only when a test database is configured; the house harness runs `chromium` (and `Mobile Chrome` on a full run) only. Screenshot baselines carry the platform suffix (`-chromium-win32` on this host).

## Review Focus

Spec-implied inputs that no other test exercises, each pinned by a test added to the owning task:

1. A theme chosen by the in-app toggle against the OS scheme (OS light, toggle dark): `light-dark()` must follow the theme the toggle paints (`data-theme` plus the inline `color-scheme` on `<html>`, `lib/theme.ts` `paint`), not the OS scheme, so the body paints dark paper. Owner: Task 16 (`e2e/visual/foundation.spec.ts`, "the toggle beats the OS scheme (Review Focus 1)").
2. Printing from the dark theme: the inline `style="color-scheme: dark"` on `<html>` outranks any rule that is not `!important`, so the print rule of `tokens.css` carries `!important` and the printed body is light paper. Owners: Task 1 (the rule), Task 16 ("print is light (Review Focus 2)").
3. An opacity modifier on a remapped role (`bg-primary/90`, `border-border/50`, `bg-ink/50`): Tailwind must emit a `color-mix` over the `var()` so both schemes survive. Owner: Task 2 (`test/design/contrast.test.ts`, probe (c)).
4. Forced-colors mode: a highlighted palette item keeps a visible indicator because it is an outline, not a box-shadow. Owner: Task 16 ("forced colours keep the item outline (Review Focus 4)").
5. Client-side navigation from a compact page: density never carries over. Owner: Task 12 (`e2e/density.spec.ts`).

## File structure (locked)

Paths are relative to `apps/web/`, except `DEVELOPMENT.md`, `docs/…` and `.claude/…`, which are relative to the repository root (`README.md` here is `apps/web/README.md`). The table is built from the Files blocks of Tasks 1-17 (every path in a Create, Modify, Delete, Sweep or Scratch line) plus the three tooltip files Task 8 Step 4 (a) edits by hand: 201 paths (198 at commit, plus the two that rulings 54 and 55 added to Task 2 and `components/calculator/display.test.tsx`, which ruling 56 added to Task 4). Each path appears in exactly one row, and that row names every task that touches it, in task order, with what each task changes; the tasks run in order, so a later task re-reads the file as the earlier ones left it. A task may not touch a file outside this table without a controller ruling. Sweep lists are those of 2026-11-17 (HEAD d80c34a) with the census command the task gives; at execution the codemod's dry-run file list is the authoritative set for that task, and a different count is a stop-and-report (Codemods constraint). Task 15's four `components/witness/` files and Task 2's `components/witness/verdict-seal-contrast.test.ts` are S1's (S1 lands before this plan runs).

| File | Responsibility | Task |
|---|---|---|
| `styles/tokens.css` | Create: the token file of spec 5.2, verbatim except `!important` on the two print rules (`color-scheme: light`, `nav, [data-print='hide'] { display: none }`; spec delta) | 1 |
| `test/design/colour-math.ts` | Create: OKLCH, sRGB, WCAG, OKLab and Machado CVD maths, the `tokens.css` `@theme` reader, `WEB_ROOT`, `paintOver(paint, under, encode?)` | 1 |
| `test/design/contrast.test.ts` | Task 1 creates it: every 5.2 contrast row in both schemes (spec arithmetic, every floor also in `test/wcag-contrast.ts`), the series minima, the CVD pass, token coverage. Task 2 appends: the built-CSS pass and probes (a), (b), (c). | 1, 2 |
| `test/design/tailwind-build.ts` | Create: in-process Tailwind `compile` of `app/globals.css` (`buildGlobalsCss`), `declarationsOutsideLayer` | 2 |
| `lib/theme-constants.ts`, `lib/theme.test.ts` | `THEME_BACKGROUND` triples follow `--color-paper` | 2 |
| `app/page-contrast.test.ts` | Page surfaces read `tokens.css` paper | 2 |
| `components/plots/AnnotationToolbar.test.tsx` | Active tool and placement hint off the accent utilities; pairs measured on `tokens.css` | 2 |
| `app/[locale]/page.test.tsx`, `app/[locale]/matrix/page.test.tsx`, `app/[locale]/settings/page.theme.test.tsx` | Assertions on the `heading-gradient` look move to `font-serif` / `text-foreground` | 2 |
| `app/[locale]/complex/page.test.tsx` | The badge case expects `text-foreground` on `bg-muted` instead of the template-built accent classes (Step 3 item 9; ruling 55) | 2 |
| `e2e/a11y-settle.ts` | `settleForAxe` waits for a 2 s still window of inline styles (longer than the longest Motion entrance delay, 1.6 s) instead of 15 frames (Step 4; ruling 54) | 2 |
| `app/[locale]/solver/solver-content.test.tsx` | Task 2: assertions on the `heading-gradient` look move to `font-serif`. Task 3: one appended case, the H1 shrinks and wraps at 360 px (Step 6a, WL-8). | 2, 3 |
| `components/witness/verdict-seal-contrast.test.ts` | Created by S1; Task 2 rewrites it to measure the seal tones on `tokens.css` paper and resolve palette and token classes (Step 3 item 14) | 2 |
| `components/calculator/keyboard.test.tsx` | White text on ink fills becomes `text-primary-foreground` | 2 |
| `components/plots/PlotExportToolbar.test.tsx` | `themeBackground()` reads the body's computed background colour | 2 |
| `app/globals.css` | Task 2: import `tokens.css`; delete the remapped roles, `--color-calculator-*`, `--color-glow-*`, `--radius-*`, `--color-heading-*`, `--color-accent-*` and `@utility heading-gradient`. Task 3: `@layer base` typography and `--font-mono--font-feature-settings` in the kept `@theme`. Task 4: delete-list removal; `pop`, `overlay`, `page-gutter`, density rules. | 2, 3, 4 |
| `app/globals.test.ts` | Task 2: old WCAG pair, badge-chip, heading and accent cases removed. Task 4: variants case builds `overlay` instead of glass and noise. | 2, 4 |
| `app/[locale]/settings/page.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 6: the AlertDialog overlay and content take `pop` and `shadow-overlay` instead of the inert entry classes. Task 10: fixed decorative backdrop deleted by hand (ruling 15). | 2, 6, 10 |
| `app/[locale]/complex/page.tsx`, `app/[locale]/ml-algorithms/page.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 8: inline `boxShadow` glows deleted by hand. Task 10: fixed decorative backdrop deleted by hand (ruling 15). | 2, 7, 8, 10 |
| `app/[locale]/units/page.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 8: inline `boxShadow` glows deleted by hand. Task 10: `UnitsBackground` import and element removed; comment wording that names glass reworded. | 2, 7, 8, 10 |
| `app/[locale]/symbolic/symbolic-page-client.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 8: inline `boxShadow` glows deleted by hand. Task 10: fixed decorative backdrop deleted by hand (ruling 15); decorative class tokens removed by codemod. | 2, 7, 8, 10 |
| `app/[locale]/algorithms/page.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 10: decorative class tokens removed by codemod. | 2, 7, 10 |
| `components/calculator/display.tsx` | Task 2: white text on ink fills becomes `text-primary-foreground`. Task 4: the `TabsList` loses `bg-black/20 backdrop-blur-md` and `border-white/5` for `border border-border` over the primitive's `bg-muted` (ruling 56). Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 10: decorative class tokens removed by codemod; `ring-1 ring-white/5` deleted (hand edit 10). Task 16 (ruling 70): the toolbar row gains `flex-wrap` and a row gap, the `Tabs` `min-w-fit`, both `TabsContent` `contain-inline-size`. Final-review fix wave: the `Card` loses `rounded-2xl` (ruling 75) and the row gap is spelled `gap-3` (R16-3, ruling 80). | 2, 4, 7, 10, 16 |
| `components/calculator/display.test.tsx` | Task 4: source-read case: the `TabsList` class string holds no `bg-black/`, `backdrop-blur` or `border-white/` token (ruling 56). Task 16: two source cases for the toolbar row (ruling 70); the row-gap assertion accepts `gap-N` or `gap-y-N` (`/^gap-(?:y-)?\d/`, R16-3) | 4, 16 |
| `app/[locale]/page.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 8: inline `boxShadow` glows deleted by hand. Task 9: hero decoration and its two backdrops removed; stack versions to the footer; `page-gutter`. | 2, 8, 9 |
| `app/[locale]/solver/solver-content.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 3: the H1 becomes `text-3xl sm:text-4xl … wrap-break-word` in a `min-w-0` wrapper (Step 6a, WL-8). Task 8: inline `boxShadow` glows deleted by hand. Task 10: fixed decorative backdrop deleted by hand (ruling 15). | 2, 3, 8, 10 |
| `components/plots/AnnotationToolbar.tsx` | Task 2: active tool and placement hint off the accent utilities; pairs measured on `tokens.css`. Task 10: decorative class tokens removed by codemod. | 2, 10 |
| `app/[locale]/not-found.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 10: fixed decorative backdrop deleted by hand (ruling 15); decorative class tokens removed by codemod. | 2, 10 |
| `app/[locale]/plot/page.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 8: shadows by codemod; by hand the `PresetChip` active ring becomes `border-foreground`, `hover:border-transparent`, the dead `accentGradient` prop and its stale comments go (Step 4 (a2), (b)). Task 10: fixed decorative backdrop deleted by hand (ruling 15); comment wording that names glass reworded (hand edit 4). Task 14: the six mode tabs' active state becomes `bg-muted` and `text-foreground` (Step 4 state rows). | 2, 8, 10, 14 |
| `app/global-error.tsx` | Task 8: the inline `<style>`'s `box-shadow` declaration deleted by hand (Step 4 (d) item 20) | 8 |
| `app/[locale]/forum/page.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 10: `ForumBackground` import and element removed; decorative class tokens removed by codemod. Task 11: control boundary `border-border` to `border-input`. | 2, 10, 11 |
| `app/[locale]/matrix/page.tsx` | Task 2: `heading-gradient` and `*-accent-<feature>` call sites to ink, muted and rule roles. Task 10: fixed decorative backdrop deleted by hand (ruling 15). Task 12: `--density: compact` on the outermost element. | 2, 10, 12 |
| `components/forum/comment-thread.tsx` | Task 2: white text on ink fills becomes `text-primary-foreground`. Task 11: control boundary `border-border` to `border-input`. | 2, 11 |
| `components/install-pwa.tsx` | Task 2: white text on ink fills becomes `text-primary-foreground`. Task 13: "WCAG 2.2 AAA" comment corrected. | 2, 13 |
| `components/calculator/keyboard.tsx` | Task 2: white text on ink fills becomes `text-primary-foreground`. Task 14: dark-only palette text to ink tokens by codemod. | 2, 14 |
| `components/plots/PlotExportToolbar.tsx` | Task 2: `themeBackground()` reads the body's computed background colour. Task 14: dark-only palette text to ink tokens by codemod. | 2, 14 |
| `.claude/run/2026-11-16/scratch/s2-accent-callsites.mjs` | Task 2: scratch accent codemod (git-excluded, never committed; dry by default, `--write` writes). Task 17: remove (`rm -f`; never committed). | 2, 17 |
| `styles/fonts.ts` | Create: the six `next/font/google` faces, `fontVariableClasses(locale)` | 3 |
| `styles/fonts.test.ts` | Create: loader options, variable classes, base typography of the built CSS | 3 |
| `test/design/font-families.test.ts` | Create: whole-app guard, no literal family in canvas `.font =`, `fontFamily` or `font-family` outside `app/global-error.tsx` | 3 |
| `test/setup.ts` | `next/font/google` mock appended at the end (six loaders with `style.fontFamily`) | 3 |
| `app/layout.tsx` | Variable classes on `<html>`; Inter and JetBrains Mono removed | 3 |
| `app/layout.test.ts` | Its own font mock deleted (`test/setup.ts` serves it); `describe('root layout fonts (spec 5.3)')` appended | 3 |
| `components/algorithms/UnifiedGraphRenderer.test.tsx` | Appended describe 'UnifiedGraphRenderer label font (ruling 13)' | 3 |
| `components/algorithms/PageRankGraphRenderer.tsx` | SVG or inline literal families become the `font-mono` class | 3 |
| `app/[locale]/problems/number-theory/page.tsx`, `app/[locale]/solver/ode/page.tsx` | Task 3: canvas families from `plexSans` / `plexMono` (one `@/styles/fonts` import). Task 7: `bg-clip-text` gradient text to solid ink by codemod. | 3, 7 |
| `components/algorithms/TransformerVisualizer.tsx` | Task 3: canvas families from `plexSans` / `plexMono` (one `@/styles/fonts` import). Task 8: inline `boxShadow` glows deleted by hand. | 3, 8 |
| `components/algorithms/MetaLearningPlayground.tsx` | Task 3: canvas families from `plexSans` / `plexMono` (one `@/styles/fonts` import). Task 8: inline `boxShadow` glows deleted by hand. Task 10: comment wording that names glass reworded (hand edit 4). | 3, 8, 10 |
| `components/chaos/bifurcation-diagram-renderer.tsx`, `components/fourier/frequency-spectrum-renderer.tsx`, `components/fourier/time-domain-renderer.tsx` | Task 3: canvas families from `plexSans` / `plexMono` (one `@/styles/fonts` import). Task 8: inline `boxShadow` glows deleted by hand; the hover tooltip gets `shadow-overlay`. | 3, 8 |
| `components/chaos/logistic-map-renderer.tsx` | Task 3: canvas families from `plexSans` / `plexMono` (one `@/styles/fonts` import). Task 8: inline `boxShadow` glows deleted by hand; the hover tooltip gets `shadow-overlay`. Task 10: the "Rendering" badge becomes `bg-black text-white` (hand edit 9, row D). | 3, 8, 10 |
| `components/plots/Annotations.tsx` | Task 3: SVG or inline literal families become the `font-mono` class. Task 8: inline `boxShadow` glows deleted by hand. | 3, 8 |
| `components/math/taylor-series-visualizer.tsx` | Task 3: SVG or inline literal families become the `font-mono` class. Task 8: inline `boxShadow` glows deleted by hand. Task 10: comment wording that names glass reworded. Task 14: dark-only palette text to ink tokens by hand (conditional literals). | 3, 8, 10, 14 |
| `components/algorithms/UnifiedGraphRenderer.tsx` | Task 3: canvas labels in `plexSans.style.fontFamily`. Task 10: the three floating controls get opaque `bg-background border border-border` (ruling 16); decorative class tokens removed by codemod. | 3, 10 |
| `components/calculator/eigen-panel.tsx` | Task 3: SVG or inline literal families become the `font-mono` class. Task 10: decorative class tokens removed by codemod. Task 13: "WCAG 2.2 AAA" comment corrected. | 3, 10, 13 |
| `components/algorithms/ZKPDemo.tsx` | Task 3: SVG or inline literal families become the `font-mono` class. Task 10: the SVG-noise overlay and its glass comment deleted (hand edit 4). Task 13: Range Proof tab labelled a simulation (one line, one test). | 3, 10, 13 |
| `app/globals-css.test.ts` | Create: `pop`, `overlay`, `page-gutter`, density rules present; deleted utilities, keyframes and properties absent | 4 |
| `components/ui/card.tsx` | Card as a hairline section | 5 |
| `components/ui/card.test.tsx` | Create: Card is a hairline section | 5 |
| `components/ui/button.tsx` | Shine span, hover shadows and `suppressHydrationWarning` (both branches) removed | 5 |
| `components/ui/button.test.tsx` | Create: no shine span, no hover shadow, no `suppressHydrationWarning` | 5 |
| `test/design/scan.ts` | Create: source walker, string-literal extraction, class-token helpers | 6 |
| `test/design/inert-classes.test.ts` | Create: no inert `animate-in` family, `scrollbar-*` or `vt-main-content` strings | 6 |
| `components/ui/state-indicators.test.tsx` | Create: outline and underline indicators; `pop` on every overlay | 6 |
| `components/ui/dialog.tsx`, `components/ui/dropdown-menu.tsx`, `components/ui/select.tsx`, `components/ui/tooltip.tsx`, `components/ui/tabs.tsx` | Native entry tokens give way to `pop`; `shadow-overlay`, outline indicators, tab underline | 6 |
| `components/ui/dialog.test.tsx` | Its four cases check `pop` instead of `starting:opacity-0` | 6 |
| `app/[locale]/layout.tsx` | `vt-main-content` removed; the skip link gets `focus-visible:shadow-overlay` | 6 |
| `components/calculator/history.tsx` | Task 6: inert `scrollbar-*` class removed. Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 10: decorative class tokens removed by codemod; the white hairlines become `border-border` with an ink hover border; `ring-1 ring-white/5` goes (hand edit 10). | 6, 7, 10 |
| `app/[locale]/game-theory/page.tsx` | Task 6: inert `scrollbar-*` class removed. Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 10: fixed decorative backdrop deleted by hand (ruling 15); the two `P2` captions `text-[oklch(0.63_0.20_300)]/80` to `text-muted-foreground` (ruling 60); ruling 65: the equilibrium cell fill is flat `bg-muted`. Task 11: control boundary `border-border` to `border-input`. | 6, 7, 10, 11 |
| `app/[locale]/worksheets/worksheets-page-client.tsx` | Task 6: the AlertDialog overlay and content take `pop` and `shadow-overlay` instead of the inert entry classes. Task 11: control boundary `border-border` to `border-input`. | 6, 11 |
| `components/layout/command-palette.tsx` | Task 6: `pop` on `className` and `overlayClassName`, `shadow-overlay`, active-item outline, no `scrollbar-*`. Task 14: dark-only palette text to ink tokens by codemod. | 6, 14 |
| `app/[locale]/auth/signin/page.tsx`, `components/algorithms/AStarVisualizer.tsx`, `components/algorithms/DijkstraVisualizer.tsx`, `components/algorithms/GraphTraversalVisualizer.tsx`, `components/algorithms/MSTVisualizer.tsx`, `components/math/drill-mode.tsx` | `bg-clip-text` gradient text to solid ink by codemod | 7 |
| `app/[locale]/learn/[topic]/page.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 8: the three topic link cards, whose only hover was a shadow, get `hover:bg-accent` and a focus outline (Step 4 (b)). | 7, 8 |
| `app/[locale]/profile/profile-client.tsx` | Inline-style gradient text by hand | 7 |
| `test/design/no-gradients.test.ts` | Task 7 creates it: gradient text. Task 8 appends: shadows and inline `boxShadow` outside the five overlay files. Task 10 appends: glow, decorative loops, glass, noise, inline infinite animation, fixed decorative backdrops, blur glass only on the overlay allow-list (`BLUR_OVERLAYS`). | 7, 8, 10 |
| `app/[locale]/learn/learn-content.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 8: orphaned `transition-shadow` dropped by the shadow codemod. Task 10: fixed decorative backdrop deleted by hand (ruling 15). | 7, 8, 10 |
| `app/[locale]/practice/page.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 8: inline `boxShadow` glows deleted by hand. Task 10: fixed decorative backdrop deleted by hand (ruling 15). | 7, 8, 10 |
| `app/[locale]/problems/problems-page-client.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 8: inline `boxShadow` glows deleted by hand. Task 10: fixed decorative backdrop deleted by hand (ruling 15); comment wording that names glass reworded. | 7, 8, 10 |
| `app/[locale]/stats/page.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 8: inline `boxShadow` glows deleted by hand. Task 10: fixed decorative backdrop deleted by hand (ruling 15); decorative class tokens removed by codemod. Task 12: `--density: compact` on the outermost element. Task 13: "WCAG 2.2 AAA" comment corrected. | 7, 8, 10, 12, 13 |
| `app/[locale]/graphs-full/page.tsx`, `app/[locale]/pde/3d/pde-3d-client.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 8 (`graphs-full/page.tsx` only): a `review` line of the shadow codemod, the context menu gets `shadow-overlay` by hand (Step 4 (a)). Task 10: fixed decorative backdrop deleted by hand (ruling 15). | 7, 8, 10 |
| `app/[locale]/share/[code]/shared-calculation-view.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 10: fixed decorative backdrop deleted by hand (ruling 15); decorative class tokens removed by codemod; the Card's `ring-1 ring-white/5` deleted (hand edit 10). | 7, 10 |
| `components/layout/navigation.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 10: nav uses `overlay`, a `border-border` hairline (gradient bottom line deleted) and `page-gutter`; decorative class tokens removed by codemod. | 7, 10 |
| `app/[locale]/formulas/page.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 10: decorative class tokens removed by codemod. Task 11: control boundary `border-border` to `border-input`. | 7, 10, 11 |
| `app/[locale]/templates/page.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 10: fixed decorative backdrop deleted by hand (ruling 15). Task 11: control boundary `border-border` to `border-input`. | 7, 10, 11 |
| `app/[locale]/fourier/page.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 11: control boundary `border-border` to `border-input`. Task 14: the five preset buttons' hover hue becomes `hover:text-foreground` (Step 4 state rows). | 7, 11, 14 |
| `app/[locale]/pde/page.tsx` | Task 7: `bg-clip-text` gradient text to solid ink by codemod. Task 10: comment wording that names glass reworded (hand edit 4). Task 11: control boundary `border-border` to `border-input`. | 7, 10, 11 |
| `scripts/codemods/class-tokens.mjs` | Task 7 creates it: shared literal rewriter (`rewriteLiterals`, `DRY_RUN`, `codeFiles`, `baseOf`, `WEB_ROOT`). Task 17 deletes it (run once, reviewed). | 7, 17 |
| `scripts/codemods/remove-gradient-text.mjs` | Task 7 creates it: the gradient-text codemod. Task 17 deletes it (run once, reviewed). | 7, 17 |
| `components/algorithms/AlgorithmPage.tsx`, `components/profile/activity-calendar.tsx` | A `review` line of the shadow codemod: the `bg-popover` tooltip gets `shadow-overlay` by hand (Step 4 (a)) | 8 |
| `app/[locale]/opengraph-image.tsx`, `components/algorithms/PageRankExplorer.tsx`, `components/algorithms/QuantumSimulator.tsx` | Inline `boxShadow` glows deleted by hand | 8 |
| `app/[locale]/algorithms/zero-knowledge/zero-knowledge-content.tsx` | Task 8: inline `boxShadow` glows deleted by hand. Task 10: comment wording that names glass reworded (hand edit 4). | 8, 10 |
| `components/calculator/stats-panel.tsx` | Task 8: a `review` line of the shadow codemod: the `bg-popover` tooltip gets `shadow-overlay` by hand (Step 4 (a)). Task 10: comment wording that names glass reworded. | 8, 10 |
| `components/algorithms/ZKPComputeVisualizer.tsx` | Task 8: orphaned `transition-shadow` dropped by the shadow codemod. Task 10: comment wording that names glass reworded (hand edit 4). Task 14: dark-only palette text to ink tokens by codemod, then the conditional literals or parent fill by hand. | 8, 10, 14 |
| `components/layout/theme-toggle.tsx` | Task 8: inline `boxShadow` glows deleted by hand. Task 14: dark-only palette text to ink tokens by hand (conditional literals). | 8, 14 |
| Sweep, not listed by path: the files the shadow codemod changes at Task 8 (census `git grep -lP '(?<![A-Za-z0-9_-])shadow-(?:sm|md|lg|xl|2xl)(?![A-Za-z0-9_-])|hover:shadow-' -- apps/web/app apps/web/components ':!*.test.*'` minus the five overlay files, as Task 8 writes it: 63 files and 153 lines on 2026-11-17 before Tasks 5-6, 58 files at Task 8, and the codemod changes 72: those 58, the two orphaned `transition-shadow` files above, and 12 files whose only shadow is an arbitrary `shadow-[…]` not behind `hover:` (Task 8's Files lists them); its dry-run `changed` list is the authoritative set, and a file another row names may also be in it) | Sized, `hover:` and arbitrary `shadow-[…]` shadow tokens removed outside the overlay files | 8 |
| `scripts/codemods/remove-shadows.mjs` | Task 8 creates it: the shadow codemod. Task 17 deletes it (run once, reviewed). | 8, 17 |
| `test/design/home-decoration.test.ts` | Create: no hero decoration, stack versions in the footer, `page-gutter` | 9 |
| `test/design/motion.test.ts` | Create: P13 | 10 |
| `components/algorithms/UnifiedGraphRenderer.controls.test.ts` | Create: the three floating canvas controls are opaque, contrast pinned (ruling 16) | 10 |
| `components/layout/navigation.test.tsx` | One appended case: the nav is the `overlay` surface and its column is `page-gutter` | 10 |
| `app/[locale]/forum/new/new-post-client.tsx` | `ForumBackground` import and element removed | 10 |
| `app/[locale]/forum/user/[id]/user-profile-client.tsx` | Task 10: `ForumBackground` import and element removed. Task 14: the post title's `group-hover` hue becomes `group-hover:underline` (state row). | 10, 14 |
| `app/[locale]/forum/page.test.tsx`, `app/[locale]/forum/[id]/post-detail-client.test.tsx`, `app/[locale]/forum/[id]/post-detail-client.error.test.tsx` | `forum-background` mock line removed | 10 |
| `app/[locale]/units/units-client.tsx` | Fixed decorative backdrop deleted by hand (ruling 15) | 10 |
| `app/[locale]/gpu-lab/page.tsx` | Task 10: fixed decorative backdrop deleted by hand (ruling 15). Task 14: the card title's `group-hover` hue becomes `group-hover:underline` (state row). | 10, 14 |
| `app/[locale]/profile/page.tsx` | Fixed decorative backdrop deleted by hand (ruling 15); decorative class tokens removed by codemod | 10 |
| `app/[locale]/units/page.test.tsx` | Its mock drops `UnitsBackground` | 10 |
| `components/forum/forum-background.tsx` | Delete (the forum aurora) | 10 |
| `components/calculator/shortcuts-modal.tsx` | Empty conditional arguments left by the codemod removed; decorative class tokens removed by codemod; comment wording that names glass reworded | 10 |
| `app/[locale]/_components/home-calculator.tsx`, `app/[locale]/algorithms/transformers/transformer-visualizer-lazy.tsx`, `app/[locale]/gpu-lab/loading.tsx`, `app/[locale]/learn/[topic]/loading.tsx`, `app/[locale]/problems/[id]/loading.tsx`, `app/[locale]/share/[code]/loading.tsx`, `components/calculator/symbolic-panel.tsx`, `components/ui/skeleton.tsx` | Decorative class tokens removed by codemod | 10 |
| `components/calculator/share-button.tsx` | Task 10: comment wording that names glass reworded; the `ring-1 ring-white/5` argument deleted (hand edit 10). | 10 |
| `app/[locale]/forum/[id]/post-detail-client.tsx` | Task 10: `ForumBackground` import and element removed. Task 11: control boundary `border-border` to `border-input`. Task 14: the author name's hover hue becomes `group-hover/author:underline`, the link's becomes `hover:decoration-2` (state rows). | 10, 11, 14 |
| `components/worksheet/share-dialog.tsx` | Task 10: empty conditional arguments left by the codemod removed; decorative class tokens removed by codemod. Task 11: control boundary `border-border` to `border-input`. Task 14: dark-only palette text to ink tokens by codemod, then the conditional literals or parent fill by hand. | 10, 11, 14 |
| `components/forum/post-form.tsx` | Task 10: comment wording that names glass reworded. Task 11: control boundary `border-border` to `border-input`. Task 14: dark-only palette text to ink tokens by codemod. | 10, 11, 14 |
| `app/[locale]/worksheet/page.tsx` | Task 10: fixed decorative backdrop deleted by hand (ruling 15); decorative class tokens removed by codemod. Task 12: `--density: compact` on the outermost element. | 10, 12 |
| `components/plots/PlotContainer.tsx` | Task 10: decorative class tokens removed by codemod; comment wording that names glass reworded (hand edit 4). Task 14: dark-only palette text to ink tokens by codemod, then the conditional literals or parent fill by hand. | 10, 14 |
| `components/forum/user-profile-card.tsx` | Task 10: comment wording that names glass reworded. Task 14: dark-only palette text to ink tokens by codemod, then the conditional literals or parent fill by hand. | 10, 14 |
| `scripts/codemods/remove-decor-classes.mjs` | Task 10 creates it: the decorative-class codemod. Task 17 deletes it (run once, reviewed). | 10, 17 |
| `scripts/codemods/remove-content-blur.mjs` | Task 10 creates it: the blur-glass codemod (ruling 20; overlay allow-list, opaque paper fills). Task 17 deletes it (run once, reviewed). | 10, 17 |
| Sweep, not listed by path: the files the blur codemod changes at Task 10 (`backdrop-blur*` on content: 62 files on the 2026-11-17 scratch run, 61 after Task 4 took `components/calculator/display.tsx` out (ruling 56); Task 10's Files lists them), with the Step 4 hand edit 9 table (opaque paper fills in sibling strings, opaque `bg-black` under the chaos and heatmap canvas panels, `text-white/70` in four of them, the onboarding hint's `bg-popover`, five emptied strings); its dry-run `changed` list is the authoritative set, and a file another row names may also be in it | `backdrop-blur*` removed outside the overlay allow-list; translucent paper fills opaque | 10 |
| `test/design/control-boundary.test.ts` | Create: controls draw their boundary with `border-input` (`--color-field`) | 11 |
| `components/worksheet/cell.tsx` | Control boundary `border-border` to `border-input` | 11 |
| `components/plot/variable-sliders.tsx` | Task 11: control boundary `border-border` to `border-input`. Task 14: dark-only palette text to ink tokens by codemod. | 11, 14 |
| `components/plots/RelationInput.tsx` | Task 11: control boundary `border-border` to `border-input`. Task 14: dark-only palette text to ink tokens by codemod; the delete button's `hover:text-red-400` becomes `hover:text-foreground` (state row). | 11, 14 |
| `components/plots/FunctionInput.tsx` | Task 11: control boundary `border-border` to `border-input`. Task 14: dark-only palette text to ink tokens by codemod; the delete button's `hover:text-red-400` becomes `hover:text-foreground` (state row). | 11, 14 |
| `types/react-css-properties.d.ts` | Create: types `--density` for React `style` | 12 |
| `e2e/density.spec.ts` | Create: compact rows on three pages, never carried over | 12 |
| `components/calculator/solver-panel.tsx` | Task 13: "WCAG 2.2 AAA" comment deleted. Task 14: the step-category badges become ink chips, the operation line full-strength muted ink, the copy tick ink (Step 4a, WL-7). | 13, 14 |
| `components/calculator/unit-converter.tsx` | "WCAG 2.2 AAA" comment corrected | 13 |
| `components/algorithms/ZKPDemo.test.tsx` | Range Proof tab labelled a simulation (one line, one test) | 13 |
| `messages/en.json`, `messages/ru.json`, `messages/es.json`, `messages/uk.json`, `messages/de.json`, `messages/fr.json`, `messages/ja.json`, `messages/zh.json` | `units.badge.accessibility`, `units.feature.accessibleDesc` rewritten; `algorithms.zkpDemo.rangeSimulationNote` added | 13 |
| `test/design/claims-and-dead-files.test.ts` | Task 13 creates it: unearned claims gone, dead files absent and unimported. Task 17 appends: the run-once codemods are deleted. | 13, 17 |
| `test/design/raw-colour.ts` | Create: raw palette, hex and `rgb(` counts per file (ruling 76 adds `hsl(`, `hwb(`, `oklch(` and `lib/`); `DARK_ONLY_TEXT` (with `STATE_DARK_TEXT`, which the fix wave folded into it), `CANVAS_ISLANDS` | 14 |
| `test/design/colour-evidence.test.ts` | Create: P11 verdict-token allowlist, `--color-link` chroma, no dark-only text, bare or under any variant chain that lacks `dark:`, outside the 5 canvas islands, class-map pairs at least 4.5:1 in both schemes, canvas-island text at least 4.5:1 on black and slate-800 (ruling 21) | 14 |
| `test/design/raw-colour-ratchet.test.ts` | Create: the ratchet | 14 |
| `components/calculator/solver-panel-contrast.test.ts` | Create: the solver step badges and operation line are token utilities at 4.5:1 in both schemes (Step 4a, WL-7) | 14 |
| `components/calculator/export-menu.tsx`, `components/worksheet/simulation-cell.tsx` | Dark-only palette text to ink tokens by codemod | 14 |
| `components/plots/AxisLabels.tsx`, `components/plots/PlotAnalysisPanel.tsx` | Task 10: blur glass by codemod (ruling 20); by hand (ruling 60) the tick labels, the intersections heading and chip and the numerical note to ink by Task 14's class map, and the function label's series colour off its text. Task 14: the remaining dark-only palette text to ink tokens by codemod | 10, 14 |
| `components/plots/AxisLabels.test.tsx`, `components/plots/PlotAnalysisPanel.render.test.tsx`, `app/[locale]/game-theory/page.test.tsx` | Task 10 (ruling 60): one appended case each pins the ink of the sites above and of the game-theory `P2` captions | 10 |
| `components/chaos/lorenz-3d-renderer.contrast.test.ts` | Task 10: three rows follow the badges hand edit 9 D makes opaque `bg-black` | 10 |
| `components/plots/regression/DataTable.tsx` | Task 14: dark-only palette text to ink tokens by codemod; the delete button's `hover:text-red-400` becomes `hover:text-foreground` (state row). | 14 |
| `components/forum/post-card.tsx` | Task 10: comment wording that names glass reworded (hand edit 4). Task 14: dark-only palette text to ink tokens by codemod; the author name's hover hue becomes `hover:underline` (state row). | 10, 14 |
| `components/plots/regression/RegressionModelInput.tsx` | Task 8: hover shadow by codemod; `hover:border-transparent` removed by hand (Step 4 (b)). Task 14: dark-only palette text to ink tokens by codemod. | 8, 14 |
| `components/plots/Plot2D.tsx`, `components/plots/Plot3D.tsx`, `components/plots/PolarAnalysisPanel.tsx`, `components/plots/regression/FitStatsPanel.tsx`, `components/plots/webgpu-heatmap.tsx`, `components/worksheet/worksheet-editor.tsx` | Dark-only palette text to ink tokens by codemod, then the conditional literals or parent fill by hand | 14 |
| `components/plots/webgl-heatmap.tsx` | Task 10: comment wording that names glass reworded (hand edit 4). Task 14: dark-only palette text to ink tokens by codemod, then the conditional literals or parent fill by hand. | 10, 14 |
| `components/plots/PolarAxisLabels.tsx` | Task 10: the decorative `repeat: Number.POSITIVE_INFINITY` origin pulse and its `reducedMotion` hook deleted by hand (hand edit 8). Task 14: dark-only palette text to ink tokens by codemod, then the conditional literals or parent fill by hand. | 10, 14 |
| `components/forum/upvote-button.tsx`, `components/profile/level-utils.ts` | Dark-only palette text to ink tokens by hand (conditional literals) | 14 |
| `test/design/raw-colour-ratchet.json` | Task 14 generates it: per-file raw-colour counts. Task 15: delete the two `components/witness/` entries (S1 lands first, so Task 14 records them: seal 6, receipt 6). | 14, 15 |
| `scripts/codemods/ink-text.mjs` | Task 14 creates it: the dark-only-text codemod (class map: red to `text-destructive`, other hues 50-300 to `text-foreground`, 400 to `text-muted-foreground`; a dark fill to `bg-popover` on a positioned overlay, `bg-muted` in flow). Task 17 deletes it (run once, reviewed). | 14, 17 |
| `components/witness/verdict-seal.tsx`, `components/witness/verdict-seal.test.tsx`, `components/witness/receipt.tsx`, `components/witness/receipt.test.tsx` | Created by S1: seal colours, receipt line-glyph colours and the rejected output's `STRIKE` from verdict tokens (pass `text-proved`, fail and strike `text-refuted`, skipped `text-ink-muted`; ruling 23); S1's 'tones %s' rows and strike assertion move to the tokens | 15 |
| `e2e/visual/foundation.spec.ts` | Create: screenshots per theme, axe (with a solved /solver in both schemes, ruling 51), the /solver 360 px no-overflow check in 8 locales (WL-8), fonts, `pop` under reduced motion, Review Focus 1, 2, 4, and the gate-lane cases of the Tasks 1-11 reviews (hairline, caption and editor colours, the page-gutter edge, the mono zero, print nav and details, overlay elevation and the dropdown and select `pop`), and the cases of rulings 66 (/forum visible under reduced motion) and 70 (the display toolbar at 390 px); the S2 final fix wave adds the cases of rulings 72, 77, 78 and 81 and, for ruling 84, the open browser checks of the Task 10, 13, 14, 15 and 16 reviews | 16 |
| `e2e/visual/foundation.spec.ts-snapshots/` | Create: 19 signed-out `-chromium-win32` baselines (the 4 `/settings` `-chromium-auth-win32` ones only with a test database) | 16 |
| `playwright.config.ts` | `chromium-auth` `testMatch` gains `foundation` | 16 |
| `DEVELOPMENT.md`, `docs/ARCHITECTURE.md`, `README.md`, `components/algorithms/README.md` | Docs true to the tokens, the fonts and the deleted decoration (located by the greps of Step 7) | 17 |
| `components/ui/toggle-group.tsx` | Task 8: `data-[state=on]:shadow-sm` removed by codemod; by hand the selected item gets an ink border (`border border-transparent data-[state=on]:border-foreground`, Step 4 (a3)). | 8 |
| `components/algorithms/AlgorithmCard.tsx` | Task 8: arbitrary glow shadows removed by codemod; by hand the emptied `shadow` field, its type member and the `styles.shadow` argument go (Step 4 (b)). | 8 |
| `app/[locale]/problems/[id]/page.tsx` | Task 8: `hover:shadow-md transition-shadow` removed by codemod; by hand the related-problem link card gets `hover:bg-accent` and a focus outline (Step 4 (b)). | 8 |
| `app/[locale]/chaos/page.tsx` | Task 10: `backdrop-blur` removed by the blur codemod and the `GLASS` constant's sibling string made opaque (hand edit 9, row P); comment wording that names glass reworded (hand edit 4). | 10 |

---

## Task 1: The token file, its colour maths and the contrast test

**Files:**
- Create: `apps/web/styles/tokens.css`, `apps/web/test/design/colour-math.ts`, `apps/web/test/design/contrast.test.ts`

**Tier:** mechanical

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces (used by Task 2's built-CSS pass and its page-contrast and AnnotationToolbar rewrites, Task 3 `font-families.test.ts` (`WEB_ROOT`), Task 6 `scan.ts`, Task 9, Task 10, Task 13 and Task 14 (colour evidence), and Plan 3's plot colour checks):
  - `tokens.css` custom properties exactly as spec 5.2: `--color-{paper,paper-raised,ink,ink-muted,rule,field,grid,grid-major,link}`, `--color-{proved,checked,unverified,refuted}`, `--color-{proved,refuted}-wash`, the shadcn roles, `--color-calculator-*`, `--color-series-1` to `--color-series-8`, `--font-{cjk,sans,serif,mono,math}`, `--radius-{xs,sm,md,lg,xl,2xl,3xl}`, `--shadow-overlay`, `--ease-out`; base-layer `--line`, `--grid-size`, `--density`, `--dur-{press,pop,panel,page}`, `@property --draw`, `.graph-paper` and the print rules.
  - `colour-math.ts` exports: `type Scheme = 0 | 1`, `SCHEMES: readonly Scheme[]`, `SCHEME_NAME: readonly ['light', 'dark']`, `type Oklch`, `type Rgb`, `interface Paint { colour: Oklch; alpha: number }`, `WEB_ROOT: string`, `TOKENS_FILE: string`, `stripComments(css: string): string`, `splitTopLevel(text: string, separator: string): string[]`, `readTheme(css: string): Map<string, string>`, `readTokensTheme(): Map<string, string>`, `resolvePaint(value: string, scheme: Scheme, theme: ReadonlyMap<string, string>): Paint`, `resolveToken(name: string, scheme: Scheme, theme: ReadonlyMap<string, string>): Paint`, `toGamma(colour: Oklch): Rgb`, `clippedLinear(colour: Oklch): Rgb`, `paintOver(paint: Paint, under: Rgb, encode?: (colour: Oklch) => Rgb): Rgb` (encode defaults to `toGamma`; the contrast test passes `encoded` from `apps/web/test/wcag-contrast.ts` for its browser-faithful cross-check), `contrastRatio(a: Rgb, b: Rgb): number`, `linearToOklab(rgb: Rgb): Rgb`, `deltaEOk(a: Rgb, b: Rgb): number`, `MACHADO: Record<'protanopia' | 'deuteranopia' | 'tritanopia', readonly [Rgb, Rgb, Rgb]>`, `simulate(matrix: readonly [Rgb, Rgb, Rgb], linear: Rgb): Rgb`.

The maths below was run against the spec's measured table before this plan was written. It reproduces every 5.2 row (ink on paper 16.5857 light and 15.5667 dark; smallest CVD ΔE_OK × 100 12.30 light and 12.90 dark) except "ink-muted on muted surface" dark, which computes 7.05 against the table's 7.06, a rounding difference well above the 4.5 floor.

Location: the design tests test no single module, so they live in `apps/web/test/design/` beside the existing cross-suite folders (`test/a11y`, `test/i18n`, `test/contracts`), as spec 6.2 names them; the root `vitest.config.ts` web project includes `**/*.test.{ts,tsx}` under `apps/web`, so no config change. Two arithmetics, on purpose: spec 5.2 defines the asserted table with the sRGB-clipped colour and unrounded gamma values (`colour-math.ts`), and acceptance 2 and 16 pin numbers in that arithmetic. `apps/web/test/wcag-contrast.ts` (CSS Color 4 gamut mapping, 8-bit encoding: what the browser paints; used by `app/page-contrast.test.ts`) moves those numbers by at most 0.05 (primary 16.54 light and 15.54 dark; series minima 3.2090 light and 6.7387 dark, which is below the spec's 6.75 pin, so it cannot replace the spec arithmetic), and every floored row still clears its floor in it (smallest margins: proved on proved-wash 4.74 light, field on muted/30 3.36 light, series 4 3.21 light; computed 2026-11-17 with both helpers over this token block). The test asserts every floor in both arithmetics.

- [ ] **Step 1: Failing test.** Create `apps/web/test/design/contrast.test.ts`:

```ts
/**
 * Token contrast (spec 5.2, 4.5): every row of the measured-contrast table in
 * both schemes against its floor, the primary button's exact ratio, the CVD
 * pass over plot series that share a dash pattern, and token coverage (a token
 * without a row fails). Task 2 appends the built-CSS pass.
 */
import { describe, expect, it } from 'vitest';
import { encoded } from '../wcag-contrast';
import {
  clippedLinear,
  contrastRatio,
  deltaEOk,
  linearToOklab,
  MACHADO,
  type Oklch,
  paintOver,
  type Rgb,
  readTokensTheme,
  resolveToken,
  type Scheme,
  SCHEME_NAME,
  SCHEMES,
  simulate,
  toGamma,
} from './colour-math';

const theme = readTokensTheme();
const token = (name: string): string => `--color-${name}`;

interface Bg {
  readonly token: string;
  /** Extra alpha when the surface is itself laid over paper (the "muted/30" row). */
  readonly alpha?: number;
}
interface Row {
  readonly name: string;
  readonly fg: string;
  /** The ratio is the minimum over these surfaces. */
  readonly bgs: readonly Bg[];
  /** null: measured and printed, never asserted (decorative, or "never a state indicator on its own"). */
  readonly floor: number | null;
}

const SERIES_ROWS: readonly Row[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
  name: `series ${n} on paper`,
  fg: `series-${n}`,
  bgs: [{ token: 'paper' }],
  floor: 3,
}));

/** Spec 5.2 "Measured contrast", row for row, plus the two plan-added hover rows at the end. */
const ROWS: readonly Row[] = [
  { name: 'ink on paper', fg: 'ink', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'ink on paper-raised', fg: 'ink', bgs: [{ token: 'paper-raised' }], floor: 4.5 },
  { name: 'ink-muted on paper', fg: 'ink-muted', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'ink-muted on muted surface (ink 6 %)', fg: 'ink-muted', bgs: [{ token: 'muted' }], floor: 4.5 },
  { name: 'proved on paper', fg: 'proved', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'checked on paper', fg: 'checked', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'unverified on paper', fg: 'unverified', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'refuted on paper', fg: 'refuted', bgs: [{ token: 'paper' }], floor: 4.5 },
  { name: 'refuted on refuted-wash', fg: 'refuted', bgs: [{ token: 'refuted-wash' }], floor: 4.5 },
  { name: 'proved on proved-wash', fg: 'proved', bgs: [{ token: 'proved-wash' }], floor: 4.5 },
  { name: 'paper on ink (primary button)', fg: 'primary-foreground', bgs: [{ token: 'primary' }], floor: 4.5 },
  { name: 'field boundary on paper', fg: 'field', bgs: [{ token: 'paper' }], floor: 3 },
  { name: 'field boundary on muted/30 surface', fg: 'field', bgs: [{ token: 'muted', alpha: 0.3 }], floor: 3 },
  {
    name: 'state indicator (ink outline or underline) on paper or paper-raised',
    fg: 'ring',
    bgs: [{ token: 'paper' }, { token: 'paper-raised' }],
    floor: 3,
  },
  { name: 'accent fill (ink 8 %) against paper-raised', fg: 'accent', bgs: [{ token: 'paper-raised' }], floor: null },
  { name: 'muted surface against paper', fg: 'muted', bgs: [{ token: 'paper' }], floor: null },
  ...SERIES_ROWS,
  { name: 'grid minor line (ink 7 %) on paper', fg: 'grid', bgs: [{ token: 'paper' }], floor: null },
  { name: 'grid major line (ink 12 %) on paper', fg: 'grid-major', bgs: [{ token: 'paper' }], floor: null },
  { name: 'rule on paper', fg: 'rule', bgs: [{ token: 'paper' }], floor: null },
  // Plan-added: spec 5.2 says "A new token without a row fails the test", and these two hover tokens have no row.
  {
    name: 'paper on calculator operator hover (ink 88 %)',
    fg: 'paper',
    bgs: [{ token: 'calculator-operator-hover' }],
    floor: 4.5,
  },
  {
    name: 'paper on calculator equals hover (ink 88 %)',
    fg: 'paper',
    bgs: [{ token: 'calculator-equals-hover' }],
    floor: 4.5,
  },
];

/** Tokens no row names and that are not a pure alias, each with the reason it needs no row. */
const NO_ROW: ReadonlyMap<string, string> = new Map([
  [token('secondary'), 'the same ink 6 % mix over paper as --color-muted, whose rows cover it'],
]);

/** Spec 5.2 arithmetic by default; `encoded` (test/wcag-contrast.ts) gives the browser-faithful cross-check. */
function measure(row: Row, scheme: Scheme, encode: (colour: Oklch) => Rgb = toGamma): number {
  const paper = encode(resolveToken(token('paper'), scheme, theme).colour);
  const ratios = row.bgs.map((bg) => {
    const paint = resolveToken(token(bg.token), scheme, theme);
    const surface = paintOver(
      { colour: paint.colour, alpha: paint.alpha * (bg.alpha ?? 1) },
      paper,
      encode,
    );
    const ink = paintOver(resolveToken(token(row.fg), scheme, theme), surface, encode);
    return contrastRatio(ink, surface);
  });
  return Math.min(...ratios);
}

describe('token contrast (spec 5.2)', () => {
  it('prints the measured table', () => {
    for (const row of ROWS) {
      const [light, dark] = SCHEMES.map((scheme) => measure(row, scheme).toFixed(2));
      console.log(`${row.name}: light ${light}, dark ${dark}, floor ${row.floor ?? 'none'}`);
    }
    expect(ROWS.length).toBeGreaterThan(0);
  });

  for (const row of ROWS.filter((r) => r.floor !== null)) {
    for (const scheme of SCHEMES) {
      it(`${row.name} (${SCHEME_NAME[scheme]}) meets ${row.floor}:1`, () => {
        expect(measure(row, scheme)).toBeGreaterThanOrEqual(row.floor ?? 0);
      });
      it(`${row.name} (${SCHEME_NAME[scheme]}) meets ${row.floor}:1 as the browser paints it (test/wcag-contrast.ts)`, () => {
        expect(measure(row, scheme, encoded)).toBeGreaterThanOrEqual(row.floor ?? 0);
      });
    }
  }

  it('the primary button measures 16.59:1 light and 15.57:1 dark (acceptance 2)', () => {
    const primary = ROWS.find((r) => r.name === 'paper on ink (primary button)');
    expect(primary).toBeDefined();
    if (primary === undefined) return;
    expect(measure(primary, 0)).toBeCloseTo(16.59, 2);
    expect(measure(primary, 1)).toBeCloseTo(15.57, 2);
  });

  it('series 1-8 reach the measured minima 3.12 light and 6.75 dark (acceptance 16)', () => {
    const min = (scheme: Scheme): number => Math.min(...SERIES_ROWS.map((row) => measure(row, scheme)));
    expect(Number(min(0).toFixed(2))).toBeGreaterThanOrEqual(3.12);
    expect(Number(min(1).toFixed(2))).toBeGreaterThanOrEqual(6.75);
  });

  it('every --color-* token has a row, aliases a covered token, or is listed with a reason', () => {
    const covered = new Set<string>();
    for (const row of ROWS) {
      covered.add(token(row.fg));
      for (const bg of row.bgs) covered.add(token(bg.token));
    }
    let grew = true;
    while (grew) {
      grew = false;
      for (const [name, value] of theme) {
        const alias = /^var[(](--color-[a-z0-9-]+)[)]$/.exec(value.trim());
        if (alias?.[1] && covered.has(alias[1]) && covered.has(name) === false) {
          covered.add(name);
          grew = true;
        }
      }
    }
    const missing = [...theme.keys()].filter(
      (name) => name.startsWith('--color-') && covered.has(name) === false && NO_ROW.has(name) === false,
    );
    expect(missing).toEqual([]);
  });
});

describe('plot series under colour-vision deficiency (spec 5.2, 5.6)', () => {
  const PAIRS = [
    [1, 8],
    [2, 7],
    [3, 6],
    [4, 5],
  ] as const;
  const MODES = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'] as const;

  function view(n: number, scheme: Scheme, mode: (typeof MODES)[number]): Rgb {
    const linear = clippedLinear(resolveToken(token(`series-${n}`), scheme, theme).colour);
    return linearToOklab(mode === 'normal' ? linear : simulate(MACHADO[mode], linear));
  }

  for (const scheme of SCHEMES) {
    it(`series sharing a dash pattern keep ΔE_OK × 100 ≥ 10 (${SCHEME_NAME[scheme]})`, () => {
      let smallest = Number.POSITIVE_INFINITY;
      for (const [a, b] of PAIRS) {
        for (const mode of MODES) {
          const d = deltaEOk(view(a, scheme, mode), view(b, scheme, mode)) * 100;
          smallest = Math.min(smallest, d);
          expect(d, `series ${a}/${b} under ${mode}`).toBeGreaterThanOrEqual(10);
        }
      }
      console.log(`smallest ΔE_OK × 100 (${SCHEME_NAME[scheme]}): ${smallest.toFixed(2)}`);
    });
  }
});
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/contrast.test.ts` (from the repository root, after `source .claude/run/2026-11-16/bin/env.sh`; every command in this plan runs there)
Expected: FAIL (exit 1) — the import `./colour-math` does not resolve.

- [ ] **Step 2: Implement the colour maths.** Create `apps/web/test/design/colour-math.ts`:

```ts
/**
 * Colour maths for the Ink & Light design tests (spec 5.2): OKLCH to OKLab to
 * linear sRGB (clipped) to gamma-encoded sRGB to WCAG relative luminance; the
 * browser's alpha blend in gamma-encoded sRGB; OKLab distance; the Machado,
 * Oliveira and Fernandes (2009) colour-vision-deficiency matrices at severity 1
 * on linear sRGB; and a reader for the `@theme` block of `styles/tokens.css`.
 * Pure functions, no DOM.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

export type Scheme = 0 | 1;
export const SCHEMES: readonly Scheme[] = [0, 1];
export const SCHEME_NAME = ['light', 'dark'] as const;
export type Oklch = readonly [number, number, number];
export type Rgb = readonly [number, number, number];
export interface Paint {
  readonly colour: Oklch;
  readonly alpha: number;
}

export const WEB_ROOT = path.resolve(import.meta.dirname, '../..');
export const TOKENS_FILE = path.join(WEB_ROOT, 'styles', 'tokens.css');

export function stripComments(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const start = css.indexOf('/*', i);
    if (start === -1) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, start);
    const end = css.indexOf('*/', start + 2);
    i = end === -1 ? css.length : end + 2;
  }
  return out;
}

function matchingBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error('unbalanced braces');
}

/** Splits on `separator` outside parentheses; trims the parts and drops a trailing empty one. */
export function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === separator && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim() !== '') parts.push(current.trim());
  return parts;
}

/** The declarations of the first `@theme` block, in source order. */
export function readTheme(css: string): Map<string, string> {
  const text = stripComments(css);
  const at = text.indexOf('@theme');
  if (at === -1) throw new Error('no @theme block');
  const open = text.indexOf('{', at);
  const close = matchingBrace(text, open);
  const theme = new Map<string, string>();
  for (const declaration of splitTopLevel(text.slice(open + 1, close), ';')) {
    const colon = declaration.indexOf(':');
    if (colon > 0) theme.set(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
  }
  return theme;
}

export function readTokensTheme(): Map<string, string> {
  return readTheme(readFileSync(TOKENS_FILE, 'utf8'));
}

function inner(value: string): string {
  return value.slice(value.indexOf('(') + 1, value.lastIndexOf(')'));
}

/** `color-mix(in oklch, a w%, b)` for two opaque colours; the hue takes the shorter arc. */
function mixOklch(a: Oklch, weightA: number, b: Oklch): Oklch {
  let hueA = a[2];
  let hueB = b[2];
  if (a[1] === 0) hueA = hueB;
  if (b[1] === 0) hueB = hueA;
  let delta = hueB - hueA;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  const weightB = 1 - weightA;
  return [a[0] * weightA + b[0] * weightB, a[1] * weightA + b[1] * weightB, hueA + delta * weightB];
}

export function resolvePaint(value: string, scheme: Scheme, theme: ReadonlyMap<string, string>): Paint {
  const v = value.trim();
  if (v.startsWith('var(')) return resolveToken(inner(v).trim(), scheme, theme);
  if (v.startsWith('light-dark(')) {
    const branch = splitTopLevel(inner(v), ',')[scheme];
    if (branch === undefined) throw new Error(`light-dark without two branches: ${v}`);
    return resolvePaint(branch, scheme, theme);
  }
  if (v.startsWith('oklch(')) {
    const [l, c, h] = inner(v)
      .split(' ')
      .filter((part) => part !== '')
      .map(Number);
    if (l === undefined || c === undefined || h === undefined) throw new Error(`bad oklch: ${v}`);
    return { colour: [l, c, h], alpha: 1 };
  }
  if (v.startsWith('color-mix(')) {
    const [space, first, second] = splitTopLevel(inner(v), ',');
    if (space !== 'in oklch' || first === undefined || second === undefined) {
      throw new Error(`unsupported color-mix: ${v}`);
    }
    const cut = first.lastIndexOf(' ');
    const weight = Number.parseFloat(first.slice(cut + 1)) / 100;
    const a = resolvePaint(first.slice(0, cut), scheme, theme);
    if (second === 'transparent') return { colour: a.colour, alpha: a.alpha * weight };
    const b = resolvePaint(second, scheme, theme);
    return { colour: mixOklch(a.colour, weight, b.colour), alpha: 1 };
  }
  throw new Error(`unsupported colour value: ${v}`);
}

export function resolveToken(name: string, scheme: Scheme, theme: ReadonlyMap<string, string>): Paint {
  const value = theme.get(name);
  if (value === undefined) throw new Error(`unknown token ${name}`);
  return resolvePaint(value, scheme, theme);
}

function oklchToLinear([l, c, h]: Oklch): Rgb {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const lc = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mc = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const sc = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc,
    -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc,
    -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc,
  ];
}

const clip = (c: number): number => Math.min(1, Math.max(0, c));
const encode = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const decode = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function clippedLinear(colour: Oklch): Rgb {
  const [r, g, b] = oklchToLinear(colour);
  return [clip(r), clip(g), clip(b)];
}

export function toGamma(colour: Oklch): Rgb {
  const [r, g, b] = clippedLinear(colour);
  return [encode(r), encode(g), encode(b)];
}

/**
 * The browser's composite: an alpha blend in gamma-encoded sRGB. `encode` defaults to the
 * clipped colour of spec 5.2; pass `encoded` from test/wcag-contrast.ts for the gamut-mapped,
 * 8-bit value the browser paints.
 */
export function paintOver(paint: Paint, under: Rgb, encode: (colour: Oklch) => Rgb = toGamma): Rgb {
  const top = encode(paint.colour);
  const a = paint.alpha;
  return [a * top[0] + (1 - a) * under[0], a * top[1] + (1 - a) * under[1], a * top[2] + (1 - a) * under[2]];
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * decode(r) + 0.7152 * decode(g) + 0.0722 * decode(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function linearToOklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function deltaEOk(a: Rgb, b: Rgb): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Machado, Oliveira and Fernandes (2009), severity 1.0, applied to linear sRGB. */
export const MACHADO: Record<'protanopia' | 'deuteranopia' | 'tritanopia', readonly [Rgb, Rgb, Rgb]> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

export function simulate(matrix: readonly [Rgb, Rgb, Rgb], [r, g, b]: Rgb): Rgb {
  const row = (m: Rgb): number => clip(m[0] * r + m[1] * g + m[2] * b);
  return [row(matrix[0]), row(matrix[1]), row(matrix[2])];
}
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/contrast.test.ts`
Expected: FAIL (exit 1) — `ENOENT` on `styles/tokens.css`.

- [ ] **Step 3: Create the token file.** Create `apps/web/styles/tokens.css` with the block of spec 5.2 (spec lines 1206-1330, byte-identical on 2026-11-17) and two deltas, both in the `@media print` block: (1) `color-scheme: light !important`, because `<html>` carries an inline `style="color-scheme: <theme>"` (`app/layout.tsx:158` in the server render, `themeInitScript` in `lib/theme-constants.ts`, `setTheme` in `lib/theme.ts`) and an inline declaration outranks every rule without `!important`, so a dark page would print dark; (2) `nav, [data-print='hide'] { display: none !important; }`, because the rule sits in `@layer base` and Tailwind's `utilities` layer comes later, so a `flex` utility on a `<nav>` wins over a layered base rule whatever its specificity (on 2026-11-17 `components/problems/problem-browser.tsx:403` and `components/worksheet/worksheet-editor.tsx:215` are `<nav className="flex …">`, and `app/[locale]/problems/page.tsx:100-102` and `components/algorithms/AlgorithmBreadcrumb.tsx:54-56` carry `flex` on a multi-line `<nav>`), so those navs would print. Name both deltas in the commit body. The file in full:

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

The token file is not imported yet; Task 2 wires it.

- [ ] **Step 4: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/contrast.test.ts`
Expected: PASS (exit 0); the printed table shows `paper on ink (primary button): light 16.59, dark 15.57, floor 4.5` and `smallest ΔE_OK × 100 (light): 12.30`, `(dark): 12.90`; the series minima measure 3.1187 light and 6.7488 dark; every "as the browser paints it (test/wcag-contrast.ts)" case passes too (its smallest ratios: proved on proved-wash 4.74 light, field boundary on muted/30 3.36 light, series 4 3.21 light).

Run: `pnpm.exe exec biome check --write apps/web/test/design/colour-math.ts apps/web/test/design/contrast.test.ts`, then `pnpm.exe exec biome check --error-on-warnings apps/web/test/design/colour-math.ts apps/web/test/design/contrast.test.ts`
Expected: exit 0, no diagnostics.

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web` (the package script is `next typegen && tsc --noEmit`; tsc is TypeScript 7.1 dev, which exits 2 on a type error)
Expected: exit 0.

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`, then `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task1 e2e/smoke.spec.ts` (Global Constraints, browser smoke: `tokens.css` is not imported yet, so this proves only that the commit builds and serves)
Expected: `web build exit 0`, then `home page rendered error boundaries (expect 0): 0`, `chromium exit 0` and `chromium expected <n> unexpected 0 flaky 0 skipped <k> duration <t>s` (the scripts' own lines).

```bash
git add -- apps/web/styles/tokens.css apps/web/test/design/colour-math.ts apps/web/test/design/contrast.test.ts
git commit -F - <<'MSG'
feat(web): add the Ink & Light token file with its contrast test

tokens.css is spec 5.2 with two print-rule deltas: color-scheme light
carries !important, since <html> carries an inline color-scheme from the
theme cookie and the init script; nav and [data-print='hide'] get
display: none !important, since a layered base rule loses to the
utilities layer (a flex utility on a nav). The contrast test resolves both branches of
every light-dark() token, composites washes and grid lines over paper, asserts
every measured row against its floor, pins the primary button at 16.59:1 and
15.57:1, and runs the Machado CVD pass over series sharing a dash pattern.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 2: Wire the tokens into globals.css; probes and the built-CSS pass

**Files:**
- Create: `apps/web/test/design/tailwind-build.ts`
- Modify: `apps/web/test/design/contrast.test.ts` (one import line, one appended `describe`), `apps/web/app/globals.css`, `apps/web/app/globals.test.ts` (its old token cases), `apps/web/lib/theme-constants.ts` and `apps/web/lib/theme.test.ts` (the `theme-color` triples), `apps/web/app/page-contrast.test.ts` and `apps/web/components/plots/AnnotationToolbar.test.tsx` (both read role tokens from `globals.css`), and the call sites of the deleted heading and feature-accent utilities (Step 3 item 8): `apps/web/app/[locale]/{algorithms/page,complex/page,forum/page,matrix/page,ml-algorithms/page,not-found,page,plot/page,settings/page,units/page}.tsx`, `apps/web/app/[locale]/solver/solver-content.tsx`, `apps/web/app/[locale]/symbolic/symbolic-page-client.tsx`, `apps/web/components/plots/AnnotationToolbar.tsx`, and the tests that pin that look: `apps/web/app/[locale]/{page,matrix/page}.test.tsx`, `apps/web/app/[locale]/settings/page.theme.test.tsx`, `apps/web/app/[locale]/solver/solver-content.test.tsx`; the white text on ink-filled controls (Step 3 item 12): `apps/web/components/calculator/keyboard.tsx`, `apps/web/components/calculator/keyboard.test.tsx`, `apps/web/components/calculator/display.tsx`, `apps/web/components/forum/comment-thread.tsx`, `apps/web/components/install-pwa.tsx`; the export background read (Step 3 item 13): `apps/web/components/plots/PlotExportToolbar.tsx`, `apps/web/components/plots/PlotExportToolbar.test.tsx`; the S1 seal-contrast test, which reads role tokens from `globals.css` (Step 3 item 14): `apps/web/components/witness/verdict-seal-contrast.test.ts`; the complex page's badge test, which builds the accent class names from a template and so escapes the Step 0 grep (Step 3 item 9, ruling 55): `apps/web/app/[locale]/complex/page.test.tsx`; the axe settle helper, whose 15-frame stillness read a Motion entrance delay as settled once the flat scientific key made the keyboard measurable (Step 4, ruling 54): `apps/web/e2e/a11y-settle.ts`
- Scratch (git-excluded run directory, never committed): `.claude/run/2026-11-16/scratch/s2-accent-callsites.mjs`

**Tier:** integration

**Interfaces:**
- Consumes: `stripComments`, `WEB_ROOT`, `readTokensTheme` (Task 1); in the Step 3 item 10, 11 and 14 test rewrites also `resolveToken`, `paintOver`, `contrastRatio`, `toGamma`, `SCHEMES`, `SCHEME_NAME`, `type Scheme`, and in item 14 `type Oklch` (Task 1).
- Produces (used by Task 3 `styles/fonts.test.ts`, Task 4 `globals-css.test.ts` (which also checks the density rules; Task 12 is e2e only), Plan 3):
  - `buildGlobalsCss(candidates: readonly string[]): Promise<string>` — Tailwind 4.3.5 `compile(css, { base, from, loadStylesheet })` over `app/globals.css`, then `build(candidates)`.
  - `declarationsOutsideLayer(css: string, layer: string, properties: ReadonlySet<string>): string[]` — every declaration of a listed property whose enclosing at-rule stack lacks `@layer <layer>`, as `"<stack> :: <declaration>"`.
  - `app/globals.css` imports `../styles/tokens.css` immediately after `@import 'tailwindcss'` (spec 5.2), and declares no custom property that `tokens.css` defines.
  - `lib/theme-constants.ts` `THEME_BACKGROUND` (defined there; `lib/theme.ts` imports it) equals the two `light-dark()` branches of `--color-paper` (`{ l: 0.985, c: 0.004, h: 95 }` light, `{ l: 0.17, c: 0.012, h: 260 }` dark), so `THEME_COLOR`, the `theme-color` meta and the manifest follow paper.

- [ ] **Step 0: Pre-flight (moving tree).** Run `git status --porcelain -- apps/web`.
Expected: no output (it printed nothing on 2026-11-17). If it lists a file this task edits, stop and report (Global Constraints, dirty-file rule).

Run `git grep -c -E -- '--color-(heading|accent-(plot|symbolic|matrix|solver|units|algorithms|complex))|@utility heading-gradient' apps/web/app/globals.css`.
Expected: `apps/web/app/globals.css:38` (2026-11-17: three `--color-heading-*` and fourteen `--color-accent-<feature>[-fg]` declarations in `@theme`, the same seventeen in `[data-theme='dark']`, `@utility heading-gradient` and the three `var(--color-heading-*)` lines inside it; committed by the stabilisation pass). Spec 5.2 lets `globals.css` keep only `--color-topic-*` per theme, P11 allows no other saturated colour in chrome, and acceptance 3 allows no gradient text, so this task deletes them all (Step 3 items 2, 3, 6) and rewrites their call sites (item 8). Acceptance 10's grep (Step 4) also matches `--color-accent-plot:` and its siblings, so they cannot outlive this task.

Run `git grep -c -E 'heading-gradient|accent-(plot|symbolic|matrix|solver|units|algorithms|complex)' -- apps/web/app apps/web/components ':!apps/web/app/globals.css'`.
Expected (2026-11-17), 19 files: source `app/[locale]/algorithms/page.tsx:4`, `complex/page.tsx:4`, `forum/page.tsx:1`, `matrix/page.tsx:18`, `ml-algorithms/page.tsx:3`, `not-found.tsx:1`, `[locale]/page.tsx:29`, `plot/page.tsx:4`, `settings/page.tsx:1`, `solver/solver-content.tsx:4`, `symbolic/symbolic-page-client.tsx:2`, `units/page.tsx:3`, `components/plots/AnnotationToolbar.tsx:3`; tests `app/globals.test.ts:4`, `app/[locale]/page.test.tsx:3`, `matrix/page.test.tsx:1`, `settings/page.theme.test.tsx:2`, `solver/solver-content.test.tsx:2`, `components/plots/AnnotationToolbar.test.tsx:4` (counts are matching lines; `git grep -c` prints full `apps/web/...` paths). A different list means the tree moved: re-derive item 8's hand edits from the new hits before running the codemod, and name every difference in the commit body.

Spec 6.2 opens S2 with two probes: (a) does `@theme` in an imported `tokens.css` emit utilities under Tailwind 4.3.5 (`bg-paper` present in the built CSS); (b) does Tailwind 4.3.5 keep `light-dark()` intact in `@theme` values through its build. This task makes both permanent tests, adds probe (c) for opacity modifiers (Review Focus 3), and records the results in the commit body (the PR description is assembled from the commits). **If probe (a) fails** after Step 3, the spec's fallback applies: move the `@theme { … }` block (only that block) from `tokens.css` into `globals.css` unchanged, directly after the imports; then change `TOKENS_FILE` in `colour-math.ts` to `path.join(WEB_ROOT, 'app', 'globals.css')` and make `readTheme` read the `@theme` block that contains `--color-paper` (the first block whose body includes that name) instead of the first `@theme`; say so in the report. **If probe (b) fails**, stop and report the emitted value: the token design depends on `light-dark()` and that is a controller ruling. (A scratch compile on 2026-11-17, Tailwind 4.3.5 over a copy of `globals.css` with the import added, passed all three: `bg-paper` emitted, `--color-paper: light-dark(oklch(0.985 0.004 95), oklch(0.17 0.012 260))` intact, `bg-ink/50` emitted as `color-mix(in oklab, var(--color-ink) 50%, transparent)` inside `@supports` with an sRGB fallback.)

- [ ] **Step 1: Failing tests.** In `apps/web/test/design/contrast.test.ts`, add this import after the `./colour-math` import:

```ts
import { buildGlobalsCss, declarationsOutsideLayer } from './tailwind-build';
```

and append at the end of the file:

```ts
describe('built CSS (spec 5.2 second pass; spec 6.2 probes)', () => {
  const colourProperties = new Set([...theme.keys()].filter((name) => name.startsWith('--color-')));

  it('probe (a): @theme in the imported tokens.css emits utilities (bg-paper)', async () => {
    const css = await buildGlobalsCss(['bg-paper']);
    expect(css).toContain('.bg-paper');
    expect(css).toContain('var(--color-paper)');
  });

  it('probe (b): light-dark() reaches the built theme intact', async () => {
    const css = await buildGlobalsCss(['bg-paper']);
    expect(css).toMatch(/--color-paper:[ ]*light-dark[(]oklch[(]0[.]985 0[.]004 95[)], *oklch[(]0[.]17 0[.]012 260[)][)]/);
  });

  it('probe (c): an opacity modifier on a light-dark() token mixes over the variable (bg-ink/50)', async () => {
    const css = await buildGlobalsCss(['bg-ink/50', 'bg-primary/90', 'border-border/50']);
    expect(css).toContain('color-mix(');
    expect(css).toContain('var(--color-ink)');
    expect(css).toContain('var(--color-primary)');
    expect(css).toContain('var(--color-border)');
  });

  it('no colour property that tokens.css defines is declared outside @layer theme (acceptance 10)', async () => {
    const css = await buildGlobalsCss([]);
    expect(declarationsOutsideLayer(css, 'theme', colourProperties)).toEqual([]);
  });
});
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/contrast.test.ts`
Expected: FAIL (exit 1) — the import `./tailwind-build` does not resolve.

Two more failing tests, for the readers that break silently once the roles are ink (Step 3 items 12 and 13):

In `apps/web/components/calculator/keyboard.test.tsx` add `import { readFileSync } from 'node:fs';` and `import { resolve } from 'node:path';` above the `@testing-library/react` import, and append:

```tsx
describe('Keyboard key colours (spec 5.2: the primary, destructive and calculator fills are ink)', () => {
  it('puts no white text on a key filled with an ink token', () => {
    const source = readFileSync(resolve(import.meta.dirname, 'keyboard.tsx'), 'utf8');
    expect(source).not.toMatch(
      /(?:from|bg)-(?:calculator-(?:equals|operator|special)|destructive)\b[^`]*\btext-white\b/,
    );
  });
});
```

In `apps/web/components/plots/PlotExportToolbar.test.tsx` (the setup above `describe('PlotExportToolbar'`, lines 81-102 on 2026-11-17): replace the two-line comment and `const THEME_TOKEN = 'oklch(0.98 0.005 250)';` with

```ts
// In the browser the body background computes to an oklch() colour (light-dark()
// resolved from --color-paper). happy-dom 21 drops oklch() from inline styles, so the
// test sets the rgb() a browser paints for it; happy-dom has no 2D canvas, so the
// context stub returns that pixel.
const BODY_BACKGROUND = 'rgb(250, 250, 252)';
```

in `beforeEach` replace `document.documentElement.style.setProperty('--color-background', THEME_TOKEN);` with `document.body.style.backgroundColor = BODY_BACKGROUND;`, in `afterEach` replace `document.documentElement.style.removeProperty('--color-background');` with `document.body.style.removeProperty('background-color');`, and rename the case 'exports PNG through the renderer with the theme background token' to 'exports PNG through the renderer with the theme page background'. `THEME_HEX` and every assertion stay. (Checked 2026-11-17 against the installed happy-dom 21.0.4: an inline `oklch(…)` background computes to `''`, `rgb(250, 250, 252)` computes to itself.)

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/calculator/keyboard.test.tsx apps/web/components/plots/PlotExportToolbar.test.tsx`
Expected: FAIL (exit 1), 3 failed: 'puts no white text on a key filled with an ink token' (the regex matches `keyboard.tsx:137`), and 'exports SVG over the live viewport, not the seed viewport' and 'exports PNG through the renderer with the theme page background' (expected `'#fafafc'`, received `'#0a0a0f'`: `themeBackground()` still reads `--color-background`, now unset, and returns `FALLBACK_BACKGROUND`).

- [ ] **Step 2: Implement the build helper.** Create `apps/web/test/design/tailwind-build.ts`:

```ts
/**
 * Compiles app/globals.css in-process with Tailwind's own compiler
 * (tailwindcss 4.3.5 `compile`, typed in node_modules/tailwindcss/dist/lib.d.mts),
 * so design tests see the CSS the build ships without running a build: the CI
 * Test job runs no build (spec 5.2).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { compile } from 'tailwindcss';
import { stripComments, WEB_ROOT } from './colour-math';

const GLOBALS = path.join(WEB_ROOT, 'app', 'globals.css');
const TAILWIND_INDEX = path.join(WEB_ROOT, 'node_modules', 'tailwindcss', 'index.css');

interface Stylesheet {
  readonly path: string;
  readonly base: string;
  readonly content: string;
}

function read(file: string): Stylesheet {
  return { path: file, base: path.dirname(file), content: readFileSync(file, 'utf8') };
}

async function loadStylesheet(id: string, base: string): Promise<Stylesheet> {
  if (id === 'tailwindcss') return read(TAILWIND_INDEX);
  // KaTeX's stylesheet declares no theme token; the design tests do not need its bytes.
  if (id.startsWith('katex/')) return { path: id, base, content: '' };
  return read(path.resolve(base, id));
}

export async function buildGlobalsCss(candidates: readonly string[]): Promise<string> {
  const compiler = await compile(readFileSync(GLOBALS, 'utf8'), {
    base: path.dirname(GLOBALS),
    from: GLOBALS,
    loadStylesheet,
  });
  return compiler.build([...candidates]);
}

/**
 * Every declaration of a listed property whose enclosing at-rule and selector
 * stack does not include `@layer <layer>`. An unlayered declaration beats the
 * layered theme variables (spec 5.2), so any hit ships an old colour.
 */
export function declarationsOutsideLayer(
  css: string,
  layer: string,
  properties: ReadonlySet<string>,
): string[] {
  const text = stripComments(css);
  const hits: string[] = [];
  const stack: string[] = [];
  let buffer = '';
  for (const ch of text) {
    if (ch === '{') {
      stack.push(buffer.trim());
      buffer = '';
      continue;
    }
    if (ch === ';' || ch === '}') {
      const declaration = buffer.trim();
      const colon = declaration.indexOf(':');
      if (colon > 0) {
        const name = declaration.slice(0, colon).trim();
        if (properties.has(name) && stack.includes(`@layer ${layer}`) === false) {
          hits.push(`${stack.join(' > ')} :: ${declaration}`);
        }
      }
      buffer = '';
      if (ch === '}') stack.pop();
      continue;
    }
    buffer += ch;
  }
  return hits;
}
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/contrast.test.ts`
Expected: FAIL (exit 1). Probes (a), (b) and (c) fail (`tokens.css` is not imported yet, so `bg-paper` and `bg-ink/50` emit nothing), and the outside-layer test lists the `[data-theme='dark']` declarations of `--color-background` and the other roles.

- [ ] **Step 3: Wire `globals.css`, retire the heading and accent look, and move every reader of the old role tokens.** Re-read `apps/web/app/globals.css` (691 lines on 2026-11-17), then:
  1. Insert `@import '../styles/tokens.css';` on the line after `@import 'tailwindcss';` and before `@import 'katex/dist/katex.min.css';`.
  2. In the `@theme` block delete every declaration `tokens.css` now owns: the nineteen shadcn roles (`--color-background` through `--color-card-foreground`, with `--color-ring` and the "L 0.54 keeps text-primary…" comment), all ten `--color-calculator-*`, the three `--radius-*`, and the three `--color-glow-*` (spec 6.2 lists them with the role deletions). Delete also, per Step 0, `--color-heading-{from,via,to}`, the fourteen `--color-accent-<feature>` and `--color-accent-<feature>-fg`, and the banner comment above them ("Page heading gradient and feature accents …"). Keep `--duration-smooth` with its "Motion:" comment (the `transition-smooth` utility reads it) and every `--color-topic-*` declaration with its banner. Spec 5.2 lets topic tokens stay in `globals.css` with a `[data-theme='dark']` block "that declares only `--color-topic-*`"; this plan takes that branch, because `tokens.css` is spec text (two print-rule deltas, Task 1). Replace the block's header comment "OKLCH Color System - P3 Gamut, 2026 Standard" with: `Topic-tag colours (learning content only, spec 5.2) and the transition-smooth duration. Every other token lives in styles/tokens.css.` and delete the now-empty section comments ("Core palette - OKLCH …", "Calculator-specific colors - vivid P3 gamut", "Border radius", "Glow colors for shadows").
  3. In the `[data-theme='dark']` block delete every declaration except the `--color-topic-*` ones and the comment above them (this removes the roles, calculator, glow, heading and accent overrides with their comments). Replace the block's header comment "Dark Mode - OKLCH with deeper chromas" with `Topic-tag colours, dark scheme: the only custom properties globals.css still declares per theme (spec 5.2).`
  4. In `@layer base` delete the `:root { color-scheme: light; }` and `[data-theme='dark'] { color-scheme: dark; }` rules (`tokens.css` declares both; spec 5.2: "not duplicated"), and replace the comment above them with: `color-scheme lives in styles/tokens.css: light-dark() tokens follow it, and data-theme is on <html> in the server render or set before first paint.`
  5. Delete `@utility heading-gradient` and the comment above it ("Gradient page heading in the theme's heading tokens …"). Do not touch the other decorative utilities, keyframes or `@property` blocks; Task 4 deletes them.
  6. `apps/web/app/globals.test.ts` (296 lines on 2026-11-17) reads `globals.css` and breaks once items 2-5 land (`missing --color-foreground`; the `color-scheme` regexes find nothing; the heading and accent cases test the deleted look). Delete, as tests of tokens or a look that no longer exist (`contrast.test.ts` measures the new tokens, and destructive is ink now): the describes 'contrast helper', 'theme token pairs meet WCAG 2.2 AA', 'page badge chips meet WCAG 2.2 AA text contrast' and 'heading and accent tokens are defined in both themes'; in 'destructive alert panels meet WCAG 2.2 AA' the `for` loop of token cases and the case 'light: destructive text on destructive/10 is below 4.5:1, which rules it out for the message' (keep its two source-scan `it.each` cases, and reword the describe's comment to `Forum and form error panels put their message in text-foreground and keep text-destructive off a destructive/10 panel; contrast.test.ts measures the tokens.`); in 'custom utilities are Tailwind v4 @utility rules' the cases 'heading-gradient clips the theme heading gradient to the text' and 'every feature accent yields text and fill utilities'. Then delete what no remaining case uses: `tokens`, `light`, `dark`, `token`, `ACCENTS`, and the import of `chipContrast`, `contrast` and `Oklch` from `@/test/wcag-contrast`. Give `block()` a source parameter (`block(source: string, opener: string)`, with its error message `no ${opener}`) and pass `css` at the 'prefers-reduced-motion' caller; make 'color-scheme follows the in-app theme' read `styles/tokens.css` (`block(readFileSync(resolve(import.meta.dirname, '../styles/tokens.css'), 'utf8'), '@layer base {')`) with both regexes unchanged. In 'custom utilities are Tailwind v4 @utility rules', whose `loadStylesheet` returns empty content for every id but `tailwindcss` (so after item 2 it also stubs `../styles/tokens.css`), the comment `// Third-party stylesheets (KaTeX) are irrelevant to these assertions.` becomes `// Every other stylesheet (KaTeX, styles/tokens.css) loads empty: these cases read selectors and the transition-smooth rule, not theme tokens.` Change no other assertion.
  7. `apps/web/lib/theme-constants.ts` hard-codes the old `--color-background` triples in `THEME_BACKGROUND` (`{ l: 0.98, c: 0.005, h: 250 }`, `{ l: 0.16, c: 0.02, h: 250 }`), and `lib/theme.test.ts` regex-reads that token from `globals.css` (its `css` constant and `backgroundAfter` helper), which item 2 deletes. In `lib/theme-constants.ts` set `THEME_BACKGROUND` to light `{ l: 0.985, c: 0.004, h: 95 }` and dark `{ l: 0.17, c: 0.012, h: 260 }`, and reword its doc comment to `Page background of each theme: the two light-dark() branches of --color-paper in styles/tokens.css (--color-background aliases it).` In `lib/theme.test.ts` read `join(__dirname, '..', 'styles', 'tokens.css')`, replace `backgroundAfter` with one match of `/--color-paper:[ ]*light-dark[(]oklch[(]([0-9.]+) ([0-9.]+) ([0-9.]+)[)], *oklch[(]([0-9.]+) ([0-9.]+) ([0-9.]+)[)][)]/` that throws `no --color-paper in styles/tokens.css` when absent, compare groups 1-3 (as numbers) with `THEME_BACKGROUND.light` and groups 4-6 with `THEME_BACKGROUND.dark`, and rename the case to 'uses the --color-paper branches of styles/tokens.css'; keep the other cases as they are. Under the probe (a) fallback the `@theme` block lives in `app/globals.css`: read that file instead, with the same regex.
  8. Retire the heading and accent utilities at their call sites (P11: chrome is ink and paper; acceptance 3: no gradient text; the `bg-clip-text` codemod rule of spec 6.2 for headings). Hand edits first, because the codemod below must not see them:
     - `components/plots/AnnotationToolbar.tsx` (the active-tool string, about line 111): `'text-accent-plot-fg border-accent-plot/70 bg-accent-plot/10 shadow-sm shadow-accent-plot/25'` becomes `'text-foreground border-foreground bg-accent shadow-sm'` (an ink border marks the active tool, spec 5.9; Task 8's shadow sweep owns `shadow-sm`). In the same file the placement hint pill's multi-line `className` (about lines 228-230): `text-xs text-accent-plot-fg` becomes `text-xs text-foreground`, and `bg-accent-plot/10 border border-accent-plot/30` becomes `bg-accent border border-border` (ink on the accent fill, the pair item 11 measures). The comment above `const style` (about lines 105-107, "… the active state uses the plot accent.") becomes `// Theme tokens keep each state legible in both themes: the destructive label is foreground text beside a destructive icon; the active tool is ink on the accent fill with an ink border.` (split over lines as Biome formats it).
     - `app/[locale]/matrix/page.tsx`: the λ badge `bg-accent-matrix text-white` becomes `bg-foreground text-background`; `EXAMPLE_CARD_BACKGROUND` becomes `'var(--color-card)'` and its comment `Card surface: the theme card colour (paper).`; the doc comment above `BADGE_ACCENTS` (line 19, "Accent token per feature badge: …") becomes `/** Badge tone per feature (ink on the muted fill): static class names so Tailwind generates them. */` (the codemod below turns those strings into `border-border bg-muted text-foreground`).
     - `app/[locale]/page.tsx`: the seven `glowColor: 'var(--color-accent-<feature>)'` values become `glowColor: 'var(--color-rule)'` (a neutral hairline tone; Task 9 owns the rest of the home decoration).
     - `app/[locale]/solver/solver-content.tsx` (review R2-1; like ruling 55, its `tint`, `edge` and `ink` helpers build `` `var(--color-accent-${accent})` `` and `` `var(--color-accent-${accent}-fg)` `` from a template, so the Step 0 grep and the codemod see only its four heading lines): in the inline styles every `tint(<accent>, <n>)` becomes `'var(--color-muted)'`, every `edge(<accent>, <n>)` in a `borderColor` becomes `'var(--color-border)'`, `edge(…)` in the two `boxShadow` lines becomes `var(--color-border)` (`` `0 0 20px var(--color-border)` ``; Task 8 deletes them, so its census does not move), every `ink(<accent>)` becomes `'var(--color-foreground)'`, and the dot's `` `var(--color-accent-${accent})` `` becomes `'var(--color-muted-foreground)'`. Then delete the helpers, the `Accent` type with its "Theme accents" banner and doc comments, the `accent` member of `FeatureCard`, the `accent` fields of `featureCards`, `featureBadges` and `examples`, and the three `accent` destructures. `solver-content.test.tsx` 'uses the theme tokens, not dark-only literals, for headings and cards' also asserts that the source file does not match `/--color-(accent|heading)-/`.
     Then write the scratch codemod `.claude/run/2026-11-16/scratch/s2-accent-callsites.mjs` (git-excluded; never committed):
     ```js
     // S2 Task 2 item 8: rewrite heading-gradient and feature-accent utilities to ink and paper.
     // Usage: node .claude/run/2026-11-16/scratch/s2-accent-callsites.mjs [--write]
     import { execFileSync } from 'node:child_process';
     import { readFileSync, writeFileSync } from 'node:fs';

     const NAMES = 'plot|symbolic|matrix|solver|units|algorithms|complex';
     const F = `(?:${NAMES})`; // JS group; git grep -E below takes a plain group
     const RULES = [
       [/(?<![\w-])heading-gradient(?![\w-])/g, 'font-serif text-foreground'],
       [new RegExp(`(?<![\\w-])group-hover:bg-accent-${F}/\\d+(?![\\w-])`, 'g'), 'group-hover:bg-accent'],
       [new RegExp(`(?<![\\w:-])bg-accent-${F}/\\d+(?![\\w-])`, 'g'), 'bg-muted'],
       [new RegExp(`(?<![\\w:-])border-accent-${F}/\\d+(?![\\w-])`, 'g'), 'border-border'],
       [new RegExp(`(?<![\\w:-])text-accent-${F}-fg(?![\\w-])`, 'g'), 'text-foreground'],
       [new RegExp(`(?<![\\w:-])text-accent-${F}(?![\\w/-])`, 'g'), 'text-muted-foreground'],
     ];
     const files = execFileSync(
       'git',
       ['grep', '-lE', `heading-gradient|accent-(${NAMES})`, '--', 'apps/web/app', 'apps/web/components',
        ':!apps/web/app/globals.css', ':!*.test.ts', ':!*.test.tsx'],
       { encoding: 'utf8' },
     ).split('\n').filter(Boolean);
     const write = process.argv.includes('--write');
     let changed = 0;
     for (const file of files) {
       const before = readFileSync(file, 'utf8');
       let after = before;
       for (const [pattern, replacement] of RULES) after = after.replaceAll(pattern, replacement);
       if (after === before) continue;
       changed++;
       console.log(file);
       if (write) writeFileSync(file, after);
     }
     console.log(`${changed} files ${write ? 'written' : 'would change'}`);
     ```
     Run (dry run): `node .claude/run/2026-11-16/scratch/s2-accent-callsites.mjs`
     Expected: 12 paths, then `12 files would change`: `apps/web/app/[locale]/{algorithms/page,complex/page,forum/page,matrix/page,ml-algorithms/page,not-found,page,plot/page,settings/page,units/page}.tsx`, `apps/web/app/[locale]/solver/solver-content.tsx`, `apps/web/app/[locale]/symbolic/symbolic-page-client.tsx` (`components/plots/AnnotationToolbar.tsx` is clean after its two hand edits; with only the active-string edit it would print a 13th path for the hint pill). Then run it with `--write`; Expected: the same 12 paths and `12 files written`.
     Run: `git grep -nE 'heading-gradient|accent-(plot|symbolic|matrix|solver|units|algorithms|complex)' -- apps/web/app apps/web/components ':!*.test.ts' ':!*.test.tsx'`
     Expected: no output (exit 1). A hit is a form the census did not have: rewrite it by the same table by hand and name it in the commit body.
     Run: `git grep -nE -- '--color-(accent|heading)-' -- apps/web/app apps/web/components`
     Expected: no output (exit 1). It catches the template-built names (`--color-accent-${…}`) the literal grep above misses (review R2-1).
  9. Update the tests that pin the retired look (each assertion moves to the new classes; none is weakened):
     - `app/[locale]/page.test.tsx`: `expect(h1).toHaveClass('heading-gradient')` becomes `expect(h1).toHaveClass('font-serif', 'text-foreground')`; the two `toHaveClass('text-accent-plot-fg')` and `toHaveClass('text-accent-units-fg')` become `toHaveClass('text-foreground')`.
     - `app/[locale]/matrix/page.test.tsx`: `.heading-gradient` becomes `.font-serif` in both selectors of the heading loop.
     - `app/[locale]/settings/page.theme.test.tsx`: the case title's "uses the heading-gradient H1" becomes "uses the serif ink H1", and `toHaveClass('heading-gradient')` becomes `toHaveClass('font-serif', 'text-foreground')`.
     - `app/[locale]/solver/solver-content.test.tsx`: both `toContain('heading-gradient')` become `toContain('font-serif')`.
     - `app/[locale]/complex/page.test.tsx` (ruling 55; its `` `text-accent-${accent}-fg` `` and `` `bg-accent-${accent}/10` `` are template literals, so the Step 0 grep misses them): the badge case loops over the four badge keys and expects `text-foreground` and `bg-muted` (ink on the muted fill, which the codemod gives the badges; `contrast.test.ts` measures ink-muted on muted), and still expects no inline `style`.
  10. `apps/web/app/page-contrast.test.ts` reads its page surfaces (`background`, `card`) from the `globals.css` `@theme` and dark blocks, which items 2-3 empty. Replace `globals`, `lightTokens` and `darkTokens` with the paper token, which both roles alias now: add `import { readTokensTheme, resolveToken } from '@/test/design/colour-math';`, then
     ```ts
     const tokenTheme = readTokensTheme();
     /** Page and card surfaces are both `--color-paper` (styles/tokens.css): its light and dark branch. */
     const paper = (scheme: 0 | 1): Oklch => resolveToken('--color-paper', scheme, tokenTheme).colour;

     /** Upper bound of the dark tinted panels (the former dark card colour); see the dark loop's comment. */
     const DARK_PANEL_BOUND: Oklch = [0.2, 0.015, 250];

     const THEMES = {
       light: { surfaces: [paper(0)] },
       dark: { surfaces: [paper(1), DARK_PANEL_BOUND] },
     } as const;
     ```
     Keep `palette` and `get` (they read Tailwind's `theme.css`). Every pair there was asserted against the worse of the old surfaces (light 0.98 and 0.99, dark 0.16 and 0.20); paper is 0.985 light and 0.17 dark, and the dark bound stays 0.20, so the run confirms the pairs rather than re-deriving them. Two comments in the file stop being true and change with this item:
     - Above the dark loop of the hue-badge cases ("Dark-theme cards and panels lay a translucent hue tint no lighter than oklch(0.18) over the page (oklch(0.16)); the card token oklch(0.20) …", lines 282-284 on 2026-11-17) the comment becomes `// Dark cards and panels lay a translucent hue tint over paper (oklch(0.17), styles/tokens.css); laid over paper instead of the old oklch(0.16) page it composes no lighter than oklch(0.19), so paper and DARK_PANEL_BOUND (oklch(0.20)) bound every dark surface the text sits on.` Paper alone would not bound them: page and card are both paper now, and a tint over paper is lighter than paper.
     - In 'muted text keeps the full muted-foreground token' (lines 333-334) the comment becomes `// muted-foreground is 4.5:1 only at full strength (test/design/contrast.test.ts); at /70 over paper it measures 3.20:1 light and 4.32:1 dark (test/wcag-contrast.ts). Decorative icons may still fade it.` (measured 2026-11-17 over `tokens.css`; the old 3.02 and 3.59 were the deleted `globals.css` tokens, and `globals.test.ts` no longer measures tokens after item 6).
  11. `apps/web/components/plots/AnnotationToolbar.test.tsx` reads `foreground`, `destructive`, `background`, `card` and `accent-plot` from `globals.css`. Replace its `css`, `tokens`, `light`, `dark` and `token` with the token file, and its pairs with the item 8 look:
     ```ts
     import {
       contrastRatio,
       paintOver,
       readTokensTheme,
       resolveToken,
       SCHEME_NAME,
       SCHEMES,
       type Scheme,
       toGamma,
     } from '@/test/design/colour-math';

     const theme = readTokensTheme();

     /** `text` on `fill` at `alpha` laid over paper (page and card are both paper). */
     function chip(text: string, fill: string, alpha: number, scheme: Scheme): number {
       const paper = toGamma(resolveToken('--color-paper', scheme, theme).colour);
       const paint = resolveToken(`--color-${fill}`, scheme, theme);
       const surface = paintOver({ colour: paint.colour, alpha: paint.alpha * alpha }, paper);
       return contrastRatio(paintOver(resolveToken(`--color-${text}`, scheme, theme), surface), surface);
     }
     ```
     with `pairs` `['foreground', 'destructive', 0.1, 4.5]`, `['foreground', 'destructive', 0.2, 4.5]`, `['destructive', 'destructive', 0.1, 3]`, `['destructive', 'destructive', 0.2, 3]` (Clear All), `['foreground', 'accent', 1, 4.5]` (active tool button and placement hint pill: ink on the accent fill) and `['muted-foreground', 'accent', 1, 4.5]` ("Esc to cancel"), looped `for (const scheme of SCHEMES)` as ``it.each(pairs)(`${SCHEME_NAME[scheme]}: %s on %s/%d over paper ≥ %d:1`, …)`` asserting `chip(text, fill, alpha, scheme) >= min`. Measured 2026-11-17 (light / dark): 13.57 / 12.49, 10.92 / 9.18, 13.57 / 12.49, 10.92 / 9.18, 13.83 / 13.71, 5.22 / 6.79. In 'uses the theme tokens, not dark-only palette colours', `toContain('text-accent-plot-fg border-accent-plot/70 bg-accent-plot/10')` becomes `toContain('text-foreground border-foreground bg-accent')`. Delete the `chipContrast, type Oklch` import from `@/test/wcag-contrast` and the comment header "Colour contrast against the theme tokens in app/globals.css" becomes "Colour contrast against the theme tokens in styles/tokens.css"; keep the `readFileSync` and `resolve` imports (`source` and the Plot2D case still use them).
  12. White text on ink-filled controls. After items 2-3, `primary`, `destructive`, `calculator-equals` and `calculator-operator` are ink and `calculator-special` is ink-muted; in the dark scheme ink is oklch(0.93), so white text on them measures 1.23:1 (ink) and 2.48:1 (ink-muted), and no later S2 task edits these strings (h, p2-p6 and z name none of them). Paper text measures (spec arithmetic; `test/wcag-contrast.ts` within 0.05): on ink 16.59 / 15.57, on ink/80 over paper 8.88 / 10.12, on the hover mix/80 6.71 / 7.74, on destructive/70 6.26 / 7.93, on ink-muted 6.26 / 7.71, on ink-muted/90 4.95 / 6.43, but on ink-muted/80 3.96 light, so the scientific key loses its gradient. Re-read each file; on 2026-11-17:
     - `components/calculator/keyboard.tsx` `getButtonStyle`: in the equals (line 137), operator (140) and clear (143) strings `text-white` becomes `text-primary-foreground`; in the scientific string (146) `bg-linear-to-br/oklab from-calculator-special to-calculator-special/80 hover:from-calculator-special-hover hover:to-calculator-special-hover/80 text-white` becomes `bg-calculator-special hover:bg-calculator-special-hover text-primary-foreground`. The memory (violet) and angle (amber) keys at 149-154 keep their palette fills and `text-white` (raw palette colours that this task does not remap; Task 14's raw-colour ratchet counts them). Every `shadow-*`, `ring-white/10` and the equals, operator and clear gradients stay: this item changes text colour, and the scientific fill only because its gradient end fails 4.5:1.
     - `components/calculator/display.tsx` lines 111 and 117: `data-[state=active]:text-white` becomes `data-[state=active]:text-primary-foreground` (paper on the ink-to-ink-muted tab fill).
     - `components/forum/comment-thread.tsx` line 222 (the reply button, `from-primary to-calculator-special`): `text-white` becomes `text-primary-foreground`.
     - `components/install-pwa.tsx`, the install banner (an ink fill, `from-primary to-calculator-operator`): line 173 `text-white` becomes `text-primary-foreground` and `border-white/10` becomes `border-primary-foreground/10`; line 180 `text-white/90` becomes `text-primary-foreground/90` (13.57 / 12.49); line 189 `text-white hover:bg-white/20` becomes `text-primary-foreground hover:bg-primary-foreground/20`; line 202 `bg-white text-primary hover:bg-white/90` becomes `bg-primary-foreground text-primary hover:bg-primary-foreground/90` (ink on paper over the ink banner: 16.59 / 15.57, at /90 13.57 / 12.49; `text-primary` on `bg-white` would be 1.1:1 in dark); line 210 `text-white/80` becomes `text-primary-foreground/80` (10.92 / 9.18); the three `bg-white/60` bullet dots (212, 216, 220) become `bg-primary-foreground/60`. After the edit `grep -c white apps/web/components/install-pwa.tsx` prints `0`.
     Run: `git grep -nE '(bg|from|to)-(primary|destructive|calculator-[a-z-]+)[^"`]*text-white' -- apps/web ':!*.test.*'`
     Expected: no output (exit 1); on 2026-11-17 before the edit it printed `display.tsx:111,117`, `keyboard.tsx:137,140,143,146`, `comment-thread.tsx:222`, `install-pwa.tsx:173`.
  13. `components/plots/PlotExportToolbar.tsx` `themeBackground()` (lines 278-297 on 2026-11-17) paints `getComputedStyle(document.documentElement).getPropertyValue('--color-background')` into a 2D canvas. After items 2-3 that value is the unresolved `light-dark(oklch(0.985 0.004 95), oklch(0.17 0.012 260))`, which a canvas rejects as `fillStyle` (Chromium 159 probe on 2026-11-17: `fillStyle` stays `#0a0a0f`, pixel `[10,10,15]`), so every export would get the near-black `FALLBACK_BACKGROUND`, light theme included. Replace the read with
     ```ts
     const token = getComputedStyle(document.body).backgroundColor.trim();
     ```
     (the body paints `var(--color-background)` in `@layer base`; its computed colour has `light-dark()` resolved, for example `oklch(0.17 0.012 260)` in dark, which a canvas accepts) and reword the doc comment to:
     ```ts
     /**
      * The active theme's page background as sRGB hex. The body paints
      * var(--color-background), whose light-dark() value a 2D canvas rejects, so
      * this reads the body's computed colour (light-dark() resolved, an oklch()
      * value), paints it to one pixel and reads it back: SVG files stay portable
      * to tools without CSS Color 4 support.
      */
     ```
     The rest of the function (the `typeof document` guard, the `!token` fallback, the canvas round trip) stays.
  14. `apps/web/components/witness/verdict-seal-contrast.test.ts` (S1) reads `background`, `card`, `primary` and `muted-foreground` from the `globals.css` `@theme` and dark blocks, which items 2-3 empty, and its `ink()` throws on a token class (Task 15). Rewrite it with the Write tool (it holds backslashes). Keep its `tones` constant (the `matchAll` over `./verdict-seal.tsx`) and its first case 'reads all four tones from the source' byte for byte; replace the rest so the file reads:

```ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  type Oklch,
  paintOver,
  readTokensTheme,
  resolveToken,
  type Scheme,
  SCHEME_NAME,
  SCHEMES,
  toGamma,
} from '@/test/design/colour-math';
import { parseOklch } from '@/test/wcag-contrast';

/**
 * The seal word is normal-weight-or-medium small text, so each tone needs 4.5:1 in both schemes on
 * every surface it sits on: paper (page and card both alias --color-paper, styles/tokens.css) and the
 * Solver panel's Final-answer section (bg-primary/5 over paper). The tone classes are read from
 * verdict-seal.tsx, so a change of a tone is measured here: a palette class through the installed
 * tailwindcss/theme.css, a token class (text-proved, text-muted-foreground) through tokens.css.
 */
const here = import.meta.dirname;
const read = (path: string) => readFileSync(resolve(here, path), 'utf8');
const theme = readTokensTheme();
const paletteCss = read('../../node_modules/tailwindcss/theme.css');

/** The TONE record of verdict-seal.tsx: verdict -> its Tailwind ink classes. */
const tones = /* S1's expression, unchanged */;

function paletteColour(name: string): Oklch {
  const value = new RegExp(`--color-${name}:[ ]*(oklch[(][^)]*[)])`).exec(paletteCss)?.[1];
  if (value === undefined) throw new Error(`no --color-${name} in tailwindcss/theme.css`);
  return parseOklch(value);
}

/** The colour a tone paints in `scheme` (its `dark:` class wins in the dark scheme). */
function ink(scheme: Scheme, classes: string): Oklch {
  const all = classes.split(' ');
  const plain = all.find((c) => !c.startsWith('dark:'));
  const named =
    scheme === 1 ? (all.find((c) => c.startsWith('dark:'))?.replace(/^dark:/, '') ?? plain) : plain;
  const palette = named?.match(/^text-([a-z]+)-([0-9]+)$/);
  if (palette) return paletteColour(`${palette[1]}-${palette[2]}`);
  const token = named?.match(/^text-([a-z]+(?:-[a-z]+)*)$/);
  if (token) return resolveToken(`--color-${token[1]}`, scheme, theme).colour;
  throw new Error(`unparsed tone ${classes}`);
}

describe('verdict seal tones meet 4.5:1 in both themes on every surface', () => {
  /* 'reads all four tones from the source': S1's case, unchanged */

  it.each(tones)('%s', (_verdict, classes) => {
    for (const scheme of SCHEMES) {
      const paper = toGamma(resolveToken('--color-paper', scheme, theme).colour);
      const primary = resolveToken('--color-primary', scheme, theme);
      const finalAnswer = paintOver({ colour: primary.colour, alpha: primary.alpha * 0.05 }, paper);
      const text = toGamma(ink(scheme, classes));
      expect(contrastRatio(text, paper), `${SCHEME_NAME[scheme]} on paper`).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(text, finalAnswer),
        `${SCHEME_NAME[scheme]} on bg-primary/5`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
```

     Measured 2026-11-18 over Task 1's values (scratch run with the plan's colour-math.ts): S1's raw tones at least 6.15 on paper and 5.57 on bg-primary/5; the verdict tokens Task 15 puts there at least 5.27 and 4.78.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/contrast.test.ts apps/web/app/globals.test.ts apps/web/app/page-contrast.test.ts apps/web/lib/theme.test.ts apps/web/components/plots/AnnotationToolbar.test.tsx apps/web/components/calculator/keyboard.test.tsx apps/web/components/plots/PlotExportToolbar.test.tsx apps/web/components/witness/verdict-seal-contrast.test.ts`
Expected: PASS (exit 0). If probe (a) fails, apply the fallback stated above and rerun; if probe (b) fails, stop.

- [ ] **Step 4: Verify and commit.**

Run: `git grep -nE -- '^[[:space:]]*--color-(background|foreground|primary|ring|accent|muted|card|popover|border|input|destructive|calculator)[a-z-]*[[:space:]]*:' apps/web/app/globals.css`
Expected: no output, exit 1 (git grep's no-match code). This is acceptance 10's command with POSIX classes in place of its backslash escapes.

Run: `pnpm.exe exec vitest run --project @nextcalc/web`
Expected: PASS (exit 0), the whole web project: the call-site tests of item 9, `app/layout.test.ts` and `app/manifest.test.ts` (they read `THEME_COLOR`, so they confirm the paper triples flow through), `components/ui/**` and `test/a11y/**` included.

Run: `pnpm.exe exec biome check --write <paths>`, then `pnpm.exe exec biome check --error-on-warnings <paths>`, where `<paths>` is every file this task changed: `apps/web/test/design/tailwind-build.ts apps/web/test/design/contrast.test.ts apps/web/app/globals.css apps/web/app/globals.test.ts apps/web/app/page-contrast.test.ts apps/web/lib/theme-constants.ts apps/web/lib/theme.test.ts apps/web/components/plots/AnnotationToolbar.tsx apps/web/components/plots/AnnotationToolbar.test.tsx apps/web/components/calculator/keyboard.tsx apps/web/components/calculator/keyboard.test.tsx apps/web/components/calculator/display.tsx apps/web/components/forum/comment-thread.tsx apps/web/components/install-pwa.tsx apps/web/components/plots/PlotExportToolbar.tsx apps/web/components/plots/PlotExportToolbar.test.tsx apps/web/components/witness/verdict-seal-contrast.test.ts apps/web/e2e/a11y-settle.ts` plus the twelve codemod files and the five `app/[locale]` tests of item 9 (quote each `[locale]` path).
Expected: exit 0, no diagnostics.

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0.

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`, then `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task2 e2e/smoke.spec.ts e2e/accessibility.spec.ts`
Expected: `web build exit 0`, then `home page rendered error boundaries (expect 0): 0`, `chromium exit 0` and `chromium expected <n> unexpected 0 flaky 0 skipped <k> duration <t>s` (the scripts' own lines; failures, if any, in `.claude/run/2026-11-16/e2e/s2-task2/chromium-failures.txt`). Axe reports elements on a gradient fill (the equals, operator and clear keys, the display tabs, the reply button, the install banner) as incomplete, not passed, so this run does not prove their contrast; the `keyboard.test.tsx` source check and the measured values of Step 3 item 12 do.

Record the three probe outcomes ("pass" or the observed output) in the commit body, replacing the bracketed line, and list any Step 0 census difference:

```bash
git add -- apps/web/test/design/tailwind-build.ts apps/web/test/design/contrast.test.ts apps/web/app/globals.css apps/web/app/globals.test.ts apps/web/app/page-contrast.test.ts apps/web/lib/theme-constants.ts apps/web/lib/theme.test.ts apps/web/components/plots/AnnotationToolbar.tsx apps/web/components/plots/AnnotationToolbar.test.tsx apps/web/components/calculator/keyboard.tsx apps/web/components/calculator/keyboard.test.tsx apps/web/components/calculator/display.tsx apps/web/components/forum/comment-thread.tsx apps/web/components/install-pwa.tsx apps/web/components/plots/PlotExportToolbar.tsx apps/web/components/plots/PlotExportToolbar.test.tsx apps/web/components/witness/verdict-seal-contrast.test.ts apps/web/e2e/a11y-settle.ts ":(literal)apps/web/app/[locale]/algorithms/page.tsx" ":(literal)apps/web/app/[locale]/complex/page.tsx" ":(literal)apps/web/app/[locale]/complex/page.test.tsx" ":(literal)apps/web/app/[locale]/forum/page.tsx" ":(literal)apps/web/app/[locale]/matrix/page.tsx" ":(literal)apps/web/app/[locale]/matrix/page.test.tsx" ":(literal)apps/web/app/[locale]/ml-algorithms/page.tsx" ":(literal)apps/web/app/[locale]/not-found.tsx" ":(literal)apps/web/app/[locale]/page.tsx" ":(literal)apps/web/app/[locale]/page.test.tsx" ":(literal)apps/web/app/[locale]/plot/page.tsx" ":(literal)apps/web/app/[locale]/settings/page.tsx" ":(literal)apps/web/app/[locale]/settings/page.theme.test.tsx" ":(literal)apps/web/app/[locale]/solver/solver-content.tsx" ":(literal)apps/web/app/[locale]/solver/solver-content.test.tsx" ":(literal)apps/web/app/[locale]/symbolic/symbolic-page-client.tsx" ":(literal)apps/web/app/[locale]/units/page.tsx"
git status --porcelain -- apps/web
git commit -F - <<'MSG'
feat(web): import the token file and remap the shadcn roles to ink and paper

globals.css imports styles/tokens.css right after tailwindcss and no longer
declares any role, calculator, radius or glow token, in @theme or in the dark
block; topic-tag colours stay. The heading-gradient utility and the heading
and feature-accent tokens go too (spec 5.2, P11, acceptance 3): headings are
serif ink, accent text is ink, accent tints are the muted and accent fills.
The contrast test compiles globals.css in-process and fails on any token
colour declared outside @layer theme. globals.test.ts drops its old token
cases (contrast.test.ts measures the new tokens) and reads color-scheme from
tokens.css; page-contrast and the annotation toolbar measure on paper; so
does the verdict seal's contrast test; theme-color follows paper. Text on
the ink-filled keys, tabs, reply
button and install banner is paper instead of white (white on dark-scheme
ink is 1.23:1), and the scientific key is a flat ink-muted fill. Plot
exports read the body's computed background: a canvas rejects the
unresolved light-dark() custom property. The complex page's badge test,
whose accent class names are template literals, expects ink on the muted
fill (ruling 55). The axe settle helper waits for inline styles to stay
still for 2 s instead of 15 frames: the flat scientific key made axe
measure the keyboard, whose keys wait at opacity 0 for up to 0.6 s, and
the longest entrance delay is the /algorithms grid's 1.6 s (ruling 54).

S2 probes (spec 6.2): [(a) @theme in an imported file: pass; (b) light-dark() kept intact: pass; (c) bg-ink/50 mixes over var(): pass]

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```
`git status --porcelain -- apps/web` after `git add` lists only `M`/`A` entries in the index column for the paths above, and prints nothing after the commit.

---

## Task 3: The four families and the CJK faces

**Files:**
- Create: `apps/web/styles/fonts.ts`, `apps/web/styles/fonts.test.ts`, `apps/web/test/design/font-families.test.ts` (ruling 13's whole-app guard; ruling 10 puts whole-app scans in `test/design/`)
- Modify: `apps/web/test/setup.ts` (one `next/font/google` mock appended at the end), `apps/web/app/layout.tsx`, `apps/web/app/layout.test.ts` (its `next/font/google` mock deleted, its `next-intl/server` mock, one import, one appended `describe`), `apps/web/app/globals.css` (`@layer base` typography rules and one `@theme` sub-key only), `apps/web/components/algorithms/UnifiedGraphRenderer.tsx` and `UnifiedGraphRenderer.test.tsx` (one appended `describe`), and the 13 other files of ruling 13's census (Step 5 table): `app/[locale]/problems/number-theory/page.tsx`, `app/[locale]/solver/ode/page.tsx`, `components/algorithms/{MetaLearningPlayground,TransformerVisualizer,PageRankGraphRenderer,ZKPDemo}.tsx`, `components/chaos/{bifurcation-diagram-renderer,logistic-map-renderer}.tsx`, `components/fourier/{frequency-spectrum-renderer,time-domain-renderer}.tsx`, `components/calculator/eigen-panel.tsx`, `components/math/taylor-series-visualizer.tsx`, `components/plots/Annotations.tsx` (their font lines only; the canvas files also gain one `@/styles/fonts` import); and for WL-8 (Step 6a, ruling 47) `apps/web/app/[locale]/solver/solver-content.tsx` (the H1 and its wrapper only) and `apps/web/app/[locale]/solver/solver-content.test.tsx` (one appended case)

**Tier:** mechanical (every edit is listed line by line; no judgment call is left to the implementer)

**Interfaces:**
- Consumes: `buildGlobalsCss` (Task 2, `apps/web/test/design/tailwind-build.ts`, imported as `@/test/design/tailwind-build`); the `--font-*` theme tokens of `tokens.css` (Task 1), which read the variables set here; the `@theme` block Task 2 leaves in `globals.css` (topic tokens and `--duration-smooth`); `WEB_ROOT` (Task 1, `apps/web/test/design/colour-math.ts`, `path.resolve(import.meta.dirname, '../..')`); the module-level helpers of `components/algorithms/UnifiedGraphRenderer.test.tsx` as they are on HEAD d80c34a (`makeContextStub()` at line 45, `flushFrames(limit)`, `getContextSpy`, `IDLE_EDGES`).
- Produces (used by Plan 3's Line font warm-up and math rendering): `styles/fonts.ts` exports `plexSans`, `plexMono`, `sourceSerif`, `stixMath`, `plexSansJp`, `notoSansSc` (the `next/font/google` objects; `stixMath.style.fontFamily` is what spec 5.3's warm-up passes to `document.fonts.load`) and `fontVariableClasses(locale: string): string`, the space-joined `variable` classes for `<html>`, with the ja class only for `'ja'` and the zh class only for `'zh'`. CSS variables on `<html>`: `--font-plex-sans`, `--font-plex-mono`, `--font-source-serif`, `--font-stix-math`, and `--font-cjk-ja` or `--font-cjk-zh`. Theme sub-key `--font-mono--font-feature-settings: 'zero'` (Tailwind applies it in preflight's `code, kbd, samp, pre` rule and in the `font-mono` utility).
- Produces (ruling 13, used by every later task that draws text outside the cascade, and guarded for them): canvas 2D text names its family from the font objects, `` `${size}px ${plexSans.style.fontFamily}` `` or `plexMono.style.fontFamily`, read in the component that owns the canvas; SVG and inline text take the `font-mono` class or `inherit` or a `var(--font-*)` token, never a literal family. `apps/web/test/design/font-families.test.ts` fails on any other `.font =`, `fontFamily` or `font-family` value in `apps/web/{app,components,lib}` source (one allowed file, `app/global-error.tsx`). `apps/web/test/setup.ts` mocks `next/font/google` for every web test: each of the six loaders returns `{ className: 'class-<Name>', variable: 'variable-<Name>', style: { fontFamily: "'<Family>', '<Family> Fallback'" } }` (the shape next/font emits), so any test may import `@/styles/fonts`.

The fonts live in a font definitions file, the pattern `next/font` documents for a font object used in more than one module (`apps/web/node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md`, "Using a font definitions file", line 957, whose example is `styles/fonts.ts`; Next 16.5.0-canary.54 installed on 2026-11-18, the cited lines unchanged from canary.53, read the version from `apps/web/node_modules/next/package.json`); a layout file may not export extra names, and S3 needs `stixMath`. `styles/` is a new top-level folder of `apps/web`; Biome's D9 layering rule (`biome.json` overrides) covers `components/**`, `lib/**` and `test/**` only, and `styles/fonts.ts` imports nothing from `app/`. Options are spec 5.3, checked against the installed `apps/web/node_modules/next/dist/compiled/@next/font/dist/google/font-data.json` (spec 0.4, grade A; re-read 2026-11-17): IBM Plex Sans is variable with axes `wdth` and `wght` and has `greek` and `cyrillic-ext`; IBM Plex Mono is static with no `greek`; Source Serif 4 is variable with `opsz`; STIX Two Math has weight `400` only and an empty subset list, so `weight: '400'` is required (`index.d.ts`: `weight: '400' | Array<'400'>`) and `validate-google-font-function-call.js` sets `preload = false` itself when a font has no subsets; IBM Plex Sans JP is static, so `weight` is required (`index.d.ts`); Noto Sans SC is variable, so `{ preload: false, … }` needs no weight or subsets. `display: 'swap'` is kept on every face (the repo's current setting, and spec 5.3's for STIX and the CJK faces).

The tests follow ruling 10: the whole-app scan of ruling 13 lives in `test/design/font-families.test.ts`, and the module tests sit beside their source: `styles/fonts.test.ts` pins the loader options, `fontVariableClasses` and the base typography of the built CSS; `app/layout.test.ts` pins where the classes land, because nothing outside `app/` imports `app/` (D9). Unit tests mock `next/font/google`, so only `next build` proves the options against Google Fonts: Step 7 runs the production build. The installed `apps/web/node_modules/next/font/google/index.js` is empty (0 bytes on 2026-11-17: Next's SWC transform replaces each loader call at build time), so a test that imports a module reaching `styles/fonts.ts` needs a mock; Step 1 appends one to `test/setup.ts` (at the end, so the line numbers other tasks cite in that file stay true), and `styles/fonts.test.ts` keeps its own file-level mock, which replaces the setup one for that file, to record the options.

Ruling 13 (canvas, SVG and inline text). Inter stops loading here, and text drawn outside the CSS cascade does not follow `--font-sans`: a canvas 2D `font` string must name a family the document has loaded. Census on HEAD d80c34a (2026-11-17), `git grep -nE '\bInter\b|JetBrains|fontFamily|font-family|\.font *=|sans-serif|monospace|Arial|Helvetica|Courier|system-ui|Menlo|Consolas|Roboto|Georgia|Times New|font-\[' -- apps/web ':!apps/web/messages' ':!*.md' ':!apps/web/public' ':!*.test.*'`: 68 lines in 22 files, treated as follows.

| Lines | Where | Treatment |
|---|---|---|
| 37 canvas `font =` lines in 9 files | `UnifiedGraphRenderer.tsx` 4 (`Inter, sans-serif`); `number-theory/page.tsx` 5 and `solver/ode/page.tsx` 1 (`monospace`); `MetaLearningPlayground.tsx` 2, `TransformerVisualizer.tsx` 3, `bifurcation-diagram-renderer.tsx` 5, `logistic-map-renderer.tsx` 6, `frequency-spectrum-renderer.tsx` 6, `time-domain-renderer.tsx` 5 (`system-ui`, `ui-sans-serif, sans-serif`, `ui-monospace, monospace`) | Step 5: the family tail becomes `${plexSans.style.fontFamily}` (sans, system-ui, Inter) or `${plexMono.style.fontFamily}` (monospace), imported from `@/styles/fonts` by the component that owns the canvas |
| 12 SVG or inline literal families in 5 files | `ZKPDemo.tsx:437` (`'Courier New', monospace`), `eigen-panel.tsx` 231, 357, 404, 540, `taylor-series-visualizer.tsx` 992, 1021, 1036, 1047, 1086, `Annotations.tsx:386` (`monospace` / `ui-monospace, monospace`), `PageRankGraphRenderer.tsx:911` (inline `fontFamily: 'monospace'`) | Step 5: the attribute or style key goes and the element takes the `font-mono` class (Tailwind sets `font-family: var(--font-mono)` and the slashed-zero feature settings of Step 6) |
| 3 inline `var(--font-*)` styles | `graphs-full/page.tsx` 2021 (`var(--font-mono, monospace)`), 2212 (`var(--font-sans, system-ui)`), `complex-panel.tsx:401` | Kept: they read the token, which resolves to the loaded faces (the guard allows `var(--font-`) |
| 10 `fontFamily="inherit"` | `ZKPDemo.tsx` 288, 324, 355, 422, 458; `activity-calendar.tsx` 140, 156; `analytics-charts.tsx` 189, 233, 319 | Kept: SVG text inherits the page face |
| 1 | `app/global-error.tsx:27` (`font-family: system-ui, -apple-system, sans-serif` in its inline `<style>`) | Kept and allow-listed by file: global error replaces the root layout, so no next/font variable class is on its `<html>`; it must render with nothing loaded |
| 1 | `app/globals.css:369` (`var(--font-sans, system-ui, -apple-system, sans-serif)` on `body`) | Kept: a token with a fallback (Tasks 1-2 own that rule); the guard scans `.ts`/`.tsx` only |
| 3 | `app/layout.tsx` 4, 18, 24 (`Inter`, `JetBrains_Mono`) | Step 3 deletes them |
| 1 | `components/worksheet/expression-latex.ts:44` | A comment ("monospace text"); not a family |

Canvas 2D `shadowBlur` and WebGL are not CSS and are untouched here. Outside `apps/web`, `packages/plot-engine/src/renderers/canvas-2d.ts:345` and `webgl-3d.ts:182, 201` also hard-code `system-ui, sans-serif` / `sans-serif`; the engine cannot import `next/font`, so passing the family into the engine is a follow-up listed in Task 17, not this task.

- [ ] **Step 1: Failing tests.** Append to the end of `apps/web/test/setup.ts` (after the `motion/react` mock):

```ts
// next/font/google is compiled away by Next's SWC transform (its runtime module is empty), so
// every web test that reaches styles/fonts.ts gets these loaders. style.fontFamily has the shape
// next/font emits: the family, then its metric-matched fallback. styles/fonts.test.ts replaces
// this mock with its own to record the loader options.
vi.mock('next/font/google', () => {
  const loader = (name: string) => () => {
    const family = name.replaceAll('_', ' ');
    return {
      className: `class-${name}`,
      variable: `variable-${name}`,
      style: { fontFamily: `'${family}', '${family} Fallback'` },
    };
  };
  return {
    IBM_Plex_Sans: loader('IBM_Plex_Sans'),
    IBM_Plex_Mono: loader('IBM_Plex_Mono'),
    Source_Serif_4: loader('Source_Serif_4'),
    STIX_Two_Math: loader('STIX_Two_Math'),
    IBM_Plex_Sans_JP: loader('IBM_Plex_Sans_JP'),
    Noto_Sans_SC: loader('Noto_Sans_SC'),
  };
});
```

Create `apps/web/styles/fonts.test.ts`:

```ts
/**
 * Ink & Light typography (spec 5.3): the six next/font faces with their exact
 * options, the CJK class only for its own locale, Inter and JetBrains Mono
 * gone, and the base typography rules of app/globals.css. Where the classes
 * land (<html>, never <body>) is tested beside the layout, in app/layout.test.ts.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildGlobalsCss } from '@/test/design/tailwind-build';
import { fontVariableClasses } from './fonts';

const calls = vi.hoisted(() => new Map<string, unknown>());

vi.mock('next/font/google', () => {
  const loader = (name: string) => (options: unknown) => {
    calls.set(name, options);
    return { className: `class-${name}`, variable: `variable-${name}`, style: { fontFamily: `'${name}'` } };
  };
  return {
    IBM_Plex_Sans: loader('IBM_Plex_Sans'),
    IBM_Plex_Mono: loader('IBM_Plex_Mono'),
    Source_Serif_4: loader('Source_Serif_4'),
    STIX_Two_Math: loader('STIX_Two_Math'),
    IBM_Plex_Sans_JP: loader('IBM_Plex_Sans_JP'),
    Noto_Sans_SC: loader('Noto_Sans_SC'),
  };
});

const LATIN = ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek'];
const LATIN_VARIABLES = [
  'variable-IBM_Plex_Sans',
  'variable-IBM_Plex_Mono',
  'variable-Source_Serif_4',
  'variable-STIX_Two_Math',
];

describe('next/font faces (spec 5.3)', () => {
  it('loads each face with the spec options', () => {
    expect(calls.get('IBM_Plex_Sans')).toEqual({
      subsets: LATIN,
      axes: ['wdth'],
      variable: '--font-plex-sans',
      display: 'swap',
    });
    expect(calls.get('IBM_Plex_Mono')).toEqual({
      weight: ['400', '500'],
      subsets: ['latin', 'latin-ext', 'cyrillic'],
      variable: '--font-plex-mono',
      display: 'swap',
    });
    expect(calls.get('Source_Serif_4')).toEqual({
      subsets: LATIN,
      axes: ['opsz'],
      variable: '--font-source-serif',
      display: 'swap',
    });
    expect(calls.get('STIX_Two_Math')).toEqual({
      weight: '400',
      display: 'swap',
      variable: '--font-stix-math',
      adjustFontFallback: false,
    });
    expect(calls.get('IBM_Plex_Sans_JP')).toEqual({
      weight: ['400', '500', '600'],
      preload: false,
      display: 'swap',
      variable: '--font-cjk-ja',
    });
    expect(calls.get('Noto_Sans_SC')).toEqual({ preload: false, display: 'swap', variable: '--font-cjk-zh' });
  });

  it('adds a CJK class only for its own locale', () => {
    expect(fontVariableClasses('en').split(' ')).toEqual(LATIN_VARIABLES);
    expect(fontVariableClasses('ja').split(' ')).toEqual([...LATIN_VARIABLES, 'variable-IBM_Plex_Sans_JP']);
    expect(fontVariableClasses('zh').split(' ')).toEqual([...LATIN_VARIABLES, 'variable-Noto_Sans_SC']);
    expect(fontVariableClasses('ru').split(' ')).toEqual(LATIN_VARIABLES);
  });

  it('no longer loads Inter or JetBrains Mono', () => {
    for (const file of ['app/layout.tsx', 'styles/fonts.ts']) {
      const source = readFileSync(resolve(import.meta.dirname, '..', file), 'utf8');
      expect(source, file).not.toMatch(/(?<![A-Za-z_])Inter(?![A-Za-z_])/);
      expect(source, file).not.toMatch(/JetBrains/);
    }
  });
});

describe('base typography (spec 5.3 scale)', () => {
  it('balances headings, pretties prose, sets h1 in the serif and maths in the math face', async () => {
    const css = await buildGlobalsCss([]);
    expect(css).toContain('text-wrap: balance');
    expect(css).toContain('text-wrap: pretty');
    expect(css).toContain('font-family: var(--font-math)');
    expect(css).toContain('font-family: var(--font-serif)');
  });

  it('slashes the zero wherever the mono face sets code or numbers', async () => {
    // Tailwind 4.3 reads the --font-mono--font-feature-settings sub-key in preflight's
    // code, kbd, samp, pre rule (through --default-mono-font-feature-settings) and in font-mono.
    const css = await buildGlobalsCss(['font-mono']);
    expect(css).toContain("--font-mono--font-feature-settings: 'zero'");
    expect(css).toContain('--default-mono-font-feature-settings: var(--font-mono--font-feature-settings)');
    expect(css).toMatch(/[.]font-mono [{][^}]*font-feature-settings: var[(]--font-mono--font-feature-settings[)]/);
  });
});
```

Then in `apps/web/app/layout.test.ts`:
  1. Delete the file's `vi.mock('next/font/google', …)` (lines 18-21 today; it returns only `Inter` and `JetBrains_Mono`, and a file-level mock would replace the setup mock above, leaving the six new loaders undefined). The `test/setup.ts` mock now serves this file.
  2. Under `const cspValue = vi.hoisted(…)` add `const localeValue = vi.hoisted(() => ({ locale: 'en' }));` and change the `next-intl/server` mock to `vi.mock('next-intl/server', () => ({ getLocale: async () => localeValue.locale }));`.
  3. Below `import RootLayout, { generateViewport, metadata } from './layout';` add `import { fontVariableClasses } from '@/styles/fonts';` (the `biome check --write` of Step 7 moves it into the sorted import block).
  4. Append (keep every other mock and every existing assertion as it is):

```ts
describe('root layout fonts (spec 5.3)', () => {
  beforeEach(() => {
    cookieValue.theme = undefined;
    localeValue.locale = 'en';
  });

  it.each(['en', 'ja', 'zh', 'de'])(
    'puts every next/font variable class on <html> and none on <body> (%s)',
    async (locale) => {
      localeValue.locale = locale;
      const html = renderToStaticMarkup(await RootLayout({ children: null }));
      expect(html).toMatch(new RegExp(`<html[^>]*class="${fontVariableClasses(locale)}"`));
      expect(html).toContain('<body class="antialiased">');
    },
  );
});
```

Run (Git Bash, repository root, after `source .claude/run/2026-11-16/bin/env.sh`; every later command in this plan runs there too): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/styles/fonts.test.ts apps/web/app/layout.test.ts`
Expected: FAIL (exit 1). Both files fail to load: `styles/fonts.test.ts` cannot resolve `./fonts`, and `app/layout.test.ts` cannot resolve `@/styles/fonts`. No test in either file runs.

- [ ] **Step 2: Implement the definitions file.** Create `apps/web/styles/fonts.ts`:

```ts
/**
 * Font definitions (spec 5.3), loaded once and imported where needed, the
 * pattern next/font documents as "Using a font definitions file". Every
 * `variable` class goes on <html> (app/layout.tsx), so the --font-* tokens of
 * styles/tokens.css resolve at :root. The CJK faces load without preload and
 * get their class only for their own locale.
 */
import {
  IBM_Plex_Mono,
  IBM_Plex_Sans,
  IBM_Plex_Sans_JP,
  Noto_Sans_SC,
  Source_Serif_4,
  STIX_Two_Math,
} from 'next/font/google';

export const plexSans = IBM_Plex_Sans({
  subsets: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek'],
  axes: ['wdth'],
  variable: '--font-plex-sans',
  display: 'swap',
});

/** Static 400 and 500; no Greek subset, so --font-mono lists Plex Sans second (spec 5.3). */
export const plexMono = IBM_Plex_Mono({
  weight: ['400', '500'],
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-plex-mono',
  display: 'swap',
});

export const sourceSerif = Source_Serif_4({
  subsets: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek'],
  axes: ['opsz'],
  variable: '--font-source-serif',
  display: 'swap',
});

/**
 * Weight 400 only and no subsets: the weight is required and next/font turns preload off itself.
 * next/font has no precalculated fallback metrics for STIX Two Math, so the metric-matched
 * fallback is off (left on, every build logs "Failed to find font override values").
 */
export const stixMath = STIX_Two_Math({
  weight: '400',
  display: 'swap',
  variable: '--font-stix-math',
  adjustFontFallback: false,
});

/** Static font, so `weight` is required (spec 0.4). */
export const plexSansJp = IBM_Plex_Sans_JP({
  weight: ['400', '500', '600'],
  preload: false,
  display: 'swap',
  variable: '--font-cjk-ja',
});

export const notoSansSc = Noto_Sans_SC({ preload: false, display: 'swap', variable: '--font-cjk-zh' });

export function fontVariableClasses(locale: string): string {
  const classes = [plexSans.variable, plexMono.variable, sourceSerif.variable, stixMath.variable];
  if (locale === 'ja') classes.push(plexSansJp.variable);
  if (locale === 'zh') classes.push(notoSansSc.variable);
  return classes.join(' ');
}
```

- [ ] **Step 3: Use it in the root layout.** In `apps/web/app/layout.tsx`:
  1. Delete `import { Inter, JetBrains_Mono } from 'next/font/google';` and the `inter` and `jetbrainsMono` constants.
  2. Add `import { fontVariableClasses } from '@/styles/fonts';` in the `@/` import group (Biome sorts imports; Step 7's `biome check --write` reorders it if needed).
  3. On `<html>` add `className={fontVariableClasses(locale)}` (keep `lang`, `suppressHydrationWarning` and the `data-theme` spread as they are).
  4. Change the `<body>` element's template-literal `className` (the two font variables plus `antialiased`) to the plain string `className="antialiased"`; keep its `suppressHydrationWarning`.
  5. Extend the doc comment of `RootLayout` with one sentence: `Every next/font variable class goes on <html> (spec 5.3), so the --font-* tokens resolve at :root; the CJK class is added only for ja or zh.`

- [ ] **Step 4: Failing tests for the families outside the cascade (ruling 13).** Create `apps/web/test/design/font-families.test.ts`:

```ts
/**
 * Ruling 13 (spec 5.3): text drawn outside the CSS cascade names its face
 * through the loaded next/font objects of styles/fonts.ts, never a hard-coded
 * family. A canvas 2D `font` assignment reads `plexSans.style.fontFamily` or
 * `plexMono.style.fontFamily` in the component that owns the canvas; an SVG or
 * inline `fontFamily` / `font-family` is `inherit` or a `var(--font-*)` token
 * (SVG labels take the font-mono class instead). app/global-error.tsx keeps its
 * system stack: it replaces the root layout, so no next/font class is on its
 * <html>.
 */
import { globSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WEB_ROOT } from './colour-math';

const ALLOWED_FILES = new Set(['app/global-error.tsx']);
const SOURCES = globSync('{app,components,lib}/**/*.{ts,tsx}', { cwd: WEB_ROOT })
  .map((file) => file.split(sep).join('/'))
  .filter((file) => !/[.]test[.]tsx?$/.test(file) && !ALLOWED_FILES.has(file))
  .sort();

function hardCodedFamilies(): string[] {
  const offences: string[] = [];
  for (const file of SOURCES) {
    const lines = readFileSync(resolve(WEB_ROOT, file), 'utf8').split('\n');
    for (const [index, line] of lines.entries()) {
      const where = `${file}:${index + 1}`;
      if (/[.]font\s*=[^=]/.test(line) && !line.includes('.style.fontFamily')) offences.push(where);
      const value = /fontFamily\s*[=:]\s*[{]?\s*["'`]([^"'`]*)/.exec(line)?.[1];
      if (value !== undefined && value !== 'inherit' && !value.startsWith('var(--font-')) {
        offences.push(where);
      }
      if (/font-family\s*:/.test(line) && !/font-family\s*:\s*(inherit|var[(]--font-)/.test(line)) {
        offences.push(where);
      }
    }
  }
  return offences;
}

describe('font families outside the cascade (ruling 13)', () => {
  it('scans the web source', () => {
    // 350 non-test .ts/.tsx files under app, components and lib on 2026-11-17.
    expect(SOURCES.length).toBeGreaterThan(300);
  });

  it('names no hard-coded family in canvas, SVG or inline styles', () => {
    expect(hardCodedFamilies()).toEqual([]);
  });
});
```

Append to `apps/web/components/algorithms/UnifiedGraphRenderer.test.tsx` (after the last `describe`), and add `import { plexSans } from '@/styles/fonts';` to its import block (the setup mock serves it):

```tsx
describe('UnifiedGraphRenderer label font (ruling 13)', () => {
  it('sets every canvas font in the loaded Plex Sans family, never Inter', () => {
    const family = plexSans.style.fontFamily;
    const fonts: string[] = [];
    const ctx = makeContextStub();
    let current = '';
    Object.defineProperty(ctx, 'font', {
      get: () => current,
      set: (value: string) => {
        current = value;
        fonts.push(value);
      },
    });
    getContextSpy.mockImplementation((kind: string) => (kind === '2d' ? ctx : null));
    render(
      <UnifiedGraphRenderer
        nodes={[
          { id: 'A', label: 'A', x: 100, y: 100, badge: '(3)', distance: 2 },
          { id: 'B', label: 'B', x: 300, y: 100 },
        ]}
        edges={IDLE_EDGES}
        config={{ enablePhysics: false, showEdgeWeights: true, nodeRadius: 24 }}
        showParticles={false}
      />,
    );
    act(() => {
      flushFrames(5);
    });
    expect(fonts.filter((font) => !font.endsWith(` ${family}`))).toEqual([]);
    expect(fonts).toEqual(
      expect.arrayContaining([`12px ${family}`, `bold 14px ${family}`, `bold 11px ${family}`, `10px ${family}`]),
    );
  });
});
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/font-families.test.ts apps/web/components/algorithms/UnifiedGraphRenderer.test.tsx`
Expected: FAIL (exit 1), 2 failed. `font-families.test.ts` > 'names no hard-coded family in canvas, SVG or inline styles': the received array lists 49 `file:line` entries in 14 files (the 37 canvas and 12 SVG/inline lines of the census table; a scratch run of the same rules over HEAD d80c34a found exactly these); 'scans the web source' passes. `UnifiedGraphRenderer.test.tsx` > 'sets every canvas font in the loaded Plex Sans family, never Inter': `expected [ '12px Inter, sans-serif', 'bold 14px Inter, sans-serif', … ] to deeply equal []`; every earlier case in the file still passes.

- [ ] **Step 5: Read the families from the font objects.** In each file below add `import { plexMono, plexSans } from '@/styles/fonts';` (only the names the file uses; Step 7's `biome check --write` sorts it), then rewrite each listed line. Canvas lines: the trailing family list becomes `${plexSans.style.fontFamily}` (it was `Inter, sans-serif`, `system-ui`, `system-ui, sans-serif` or `ui-sans-serif, sans-serif`) or `${plexMono.style.fontFamily}` (it was `monospace` or `ui-monospace, monospace`), and a plain `'…'` string becomes a template literal; size and weight stay. Line numbers are HEAD d80c34a's (Tasks 1-2 do not touch these files).

| File | Line: today -> after |
|---|---|
| `components/algorithms/UnifiedGraphRenderer.tsx` (`plexSans`) | 546 `ctx.font = '12px Inter, sans-serif';` -> `` ctx.font = `12px ${plexSans.style.fontFamily}`; ``; 593 `'bold 14px Inter, sans-serif'` -> `` `bold 14px ${plexSans.style.fontFamily}` ``; 601 `'bold 11px Inter, sans-serif'` -> `` `bold 11px ${…}` ``; 607 `'10px Inter, sans-serif'` -> `` `10px ${…}` `` (all `plexSans`) |
| `app/[locale]/problems/number-theory/page.tsx` (`plexMono`) | 1193 `` c.font = `bold ${label.length > 4 ? 10 : 13}px monospace`; `` -> `` …px ${plexMono.style.fontFamily}`; ``; 2003 `` `${cellSize >= 20 ? 11 : 8}px monospace` `` -> `` …px ${plexMono.style.fontFamily}` ``; 2925 `'9px monospace'`, 3302 `'11px monospace'`, 3307 `'10px monospace'` -> `` `9px ${plexMono.style.fontFamily}` `` and so on |
| `app/[locale]/solver/ode/page.tsx` (`plexMono`) | 1157 `'11px monospace'` -> `` `11px ${plexMono.style.fontFamily}` `` |
| `components/algorithms/MetaLearningPlayground.tsx` (both) | 666 `` `bold ${labelFontSize}px ui-monospace, monospace` `` -> `plexMono`; 683 `` `${legFontSize}px system-ui, sans-serif` `` -> `plexSans` |
| `components/algorithms/TransformerVisualizer.tsx` (`plexSans`) | 264 `'bold 11px system-ui, sans-serif'`, 460 `'bold 11px system-ui'`, 508 `` `bold ${intensity > 0.5 ? 10 : 9}px system-ui` `` -> `plexSans` |
| `components/chaos/bifurcation-diagram-renderer.tsx` (both) | 755, 771 `'10px ui-monospace, monospace'` and 922 `'bold 10px ui-monospace, monospace'` -> `plexMono`; 877 `'bold 13px ui-sans-serif, sans-serif'`, 893 `'bold 16px ui-sans-serif, sans-serif'` -> `plexSans` |
| `components/chaos/logistic-map-renderer.tsx` (both) | 178, 201 `'10px ui-monospace, monospace'`, 367 `'bold 10px ui-monospace, monospace'` -> `plexMono`; 331, 338 `'bold 13px ui-sans-serif, sans-serif'`, 348 `'bold 15px ui-sans-serif, sans-serif'` -> `plexSans` |
| `components/fourier/frequency-spectrum-renderer.tsx` (both) | 219, 242 `'bold 11px ui-monospace, monospace'`, 386 `'bold 10px ui-monospace, monospace'` -> `plexMono`; 165 `'bold 11px ui-sans-serif, sans-serif'`, 347 `'bold 14px …'`, 363 `'bold 16px …'` -> `plexSans` |
| `components/fourier/time-domain-renderer.tsx` (both) | 164, 188 `'bold 11px ui-monospace, monospace'`, 355 `'bold 10px ui-monospace, monospace'` -> `plexMono`; 320 `'bold 14px ui-sans-serif, sans-serif'`, 336 `'bold 16px …'` -> `plexSans` |
| `components/algorithms/ZKPDemo.tsx` (no import) | 437 `fontFamily="'Courier New', monospace"` deleted; the same `<m.text>`'s `className="fill-foreground"` -> `className="fill-foreground font-mono"` |
| `components/calculator/eigen-panel.tsx` (no import) | 231, 357, 404, 540 `fontFamily="monospace"` -> `className="font-mono"` (none of those `<text>` elements has a `className`) |
| `components/math/taylor-series-visualizer.tsx` (no import) | 992, 1021, 1036, 1047, 1086 `fontFamily="ui-monospace, monospace"` -> `className="font-mono"` (none has a `className`) |
| `components/plots/Annotations.tsx` (no import) | 386 `fontFamily="ui-monospace, monospace"` -> `className="font-mono"` (the `<text>` has no `className`) |
| `components/algorithms/PageRankGraphRenderer.tsx` (no import) | 911: delete the `fontFamily: 'monospace',` key of the zoom badge's inline `style`, and give that `<div>` `className="font-mono"` (it has none today) |

The canvas sizes and the shared label sizes do not change, so text metrics shift only by the face. A canvas draws with whatever face is loaded when it paints: a first frame before Plex Sans arrives uses the metric-matched fallback that `style.fontFamily` lists second, and the next redraw uses Plex (the same first-paint behaviour Inter had; S3's font warm-up, spec 5.3, is where a redraw on `document.fonts` readiness belongs).

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/font-families.test.ts apps/web/components/algorithms apps/web/components/chaos apps/web/components/fourier apps/web/components/calculator/eigen-panel apps/web/components/math/taylor-series-visualizer apps/web/components/plots/Annotations "apps/web/app/[locale]/solver/ode"`
Expected: PASS (exit 0): the guard prints no offence, the label-font case passes, and every existing test of the edited components still passes (they import `@/styles/fonts` through the setup mock).

- [ ] **Step 6: Base typography.** In `apps/web/app/globals.css`, inside the existing `@layer base` block, after the `body { … }` rule, add:

```css
  /* Ink & Light type (spec 5.3): Source Serif 4 headings, balanced headings,
     pretty prose for long German and Russian lines, and maths in STIX Two Math.
     The slashed mono zero is the --font-mono--font-feature-settings sub-key in @theme. */
  h1 {
    font-family: var(--font-serif);
  }

  h1,
  h2,
  h3 {
    text-wrap: balance;
  }

  p,
  li,
  .receipt-line {
    text-wrap: pretty;
  }

  math {
    font-family: var(--font-math);
  }
```

Then, in the `@theme` block of `apps/web/app/globals.css` (after Task 2 it holds the topic tokens and `--duration-smooth`), add after the `--duration-smooth` declaration:

```css
  /* Slashed zero wherever Plex Mono sets code or numbers (spec 5.3). Tailwind
     applies this sub-key in preflight's code, kbd, samp and pre rule and in the
     font-mono utility; --font-mono itself lives in styles/tokens.css. */
  --font-mono--font-feature-settings: 'zero';
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/styles/fonts.test.ts apps/web/app/layout.test.ts`
Expected: PASS (exit 0), both files green.

- [ ] **Step 6a: The /solver H1 fits 360 px in every locale (WL-8, ruling 47).** Append inside `describe('SolverPageContent', ...)` of `apps/web/app/[locale]/solver/solver-content.test.tsx`:

```tsx
  it('lets the H1 shrink and wrap at 360 px instead of widening the page (WL-8)', () => {
    render(<SolverPageContent />);
    const h1 = screen.getByRole('heading', { level: 1 });
    for (const cls of ['text-3xl', 'sm:text-4xl', 'wrap-break-word']) expect(h1).toHaveClass(cls);
    expect(h1).not.toHaveClass('text-4xl');
    expect(h1.parentElement).toHaveClass('min-w-0');
  });
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web "apps/web/app/[locale]/solver/solver-content.test.tsx"`
Expected: FAIL (exit 1), 4 tests, 1 failed and 3 passed (`toHaveClass('text-3xl')`).

In `apps/web/app/[locale]/solver/solver-content.tsx`, the header's bare `<div>` around the H1 and the subtitle becomes `<div className="min-w-0">`, and the H1's class string (`text-4xl font-bold font-serif text-foreground` after Task 2) becomes `text-3xl sm:text-4xl font-bold font-serif text-foreground wrap-break-word` (min-w-0 lets the flex item shrink below its longest word; overflow-wrap breaks that word only if 30 px still does not fit).
Run: the same command. Expected: PASS (exit 0), 4 passed.

- [ ] **Step 7: Verify and commit.** Write the task's 24 paths to a list file once (the quotes keep `[locale]` from globbing). Shell variables do not survive between command blocks (each starts from a fresh `source env.sh`), so every later block reads the list back with `mapfile`:

```bash
T3=(apps/web/styles/fonts.ts apps/web/styles/fonts.test.ts apps/web/test/setup.ts
  apps/web/test/design/font-families.test.ts apps/web/app/layout.tsx apps/web/app/layout.test.ts
  apps/web/app/globals.css apps/web/components/algorithms/UnifiedGraphRenderer.tsx
  apps/web/components/algorithms/UnifiedGraphRenderer.test.tsx
  "apps/web/app/[locale]/problems/number-theory/page.tsx" "apps/web/app/[locale]/solver/ode/page.tsx"
  apps/web/components/algorithms/MetaLearningPlayground.tsx apps/web/components/algorithms/TransformerVisualizer.tsx
  apps/web/components/algorithms/PageRankGraphRenderer.tsx apps/web/components/algorithms/ZKPDemo.tsx
  apps/web/components/chaos/bifurcation-diagram-renderer.tsx apps/web/components/chaos/logistic-map-renderer.tsx
  apps/web/components/fourier/frequency-spectrum-renderer.tsx apps/web/components/fourier/time-domain-renderer.tsx
  apps/web/components/calculator/eigen-panel.tsx apps/web/components/math/taylor-series-visualizer.tsx
  apps/web/components/plots/Annotations.tsx
  "apps/web/app/[locale]/solver/solver-content.tsx" "apps/web/app/[locale]/solver/solver-content.test.tsx")
for p in "${T3[@]}"; do echo "$p"; done > .claude/run/2026-11-16/logs/s2-t3-paths.txt
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web`
Expected: PASS (exit 0): the whole web project, because the setup mock reaches every web test file.

Run: `mapfile -t T3 < .claude/run/2026-11-16/logs/s2-t3-paths.txt; pnpm.exe exec biome check --write "${T3[@]}" && pnpm.exe exec biome check --error-on-warnings "${T3[@]}"`
Expected: exit 0, no diagnostics.

Run: `git grep -nwE 'Inter|JetBrains' -- apps/web ':!*.test.*' ':!*.md'`
Expected: no output, exit 1 (on HEAD d80c34a it prints six lines: `app/layout.tsx` 4 and 18, `UnifiedGraphRenderer.tsx` 546, 593, 601, 607; Steps 3 and 5 remove all six).

Run: `pnpm.exe --filter @nextcalc/web exec next typegen && pnpm.exe --filter @nextcalc/web exec tsc --noEmit`
Expected: exit 0 (the next/font typings accept every option above; a type error here means the installed font data disagrees with spec 0.4: stop and report it).

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`. This is the only check that sends the six option sets to the real next/font loader (it downloads the faces from Google Fonts at build time, so the build needs network); an option error prints `next/font` in the tail and is a stop-and-report.

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task3 e2e/smoke.spec.ts e2e/accessibility.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0` and `chromium exit 0`.

```bash
mapfile -t T3 < .claude/run/2026-11-16/logs/s2-t3-paths.txt
for p in "${T3[@]}"; do git add -- ":(literal)$p"; done
git status --porcelain -- apps/web
git commit -F - <<'MSG'
feat(web): set IBM Plex, Source Serif 4 and STIX Two Math through next/font

Inter and JetBrains Mono (latin only) give way to Plex Sans with Cyrillic and
Greek, Plex Mono, Source Serif 4 and STIX Two Math, plus IBM Plex Sans JP and
Noto Sans SC for ja and zh. Every variable class sits on <html>; headings
balance, prose wraps pretty, maths uses STIX and mono zeros are slashed.
Canvas labels read their family from the loaded font objects and SVG labels
take font-mono, so no drawing surface names a face the page never loads; a
design test keeps it that way. The /solver H1 is text-3xl below sm and may
wrap, so /de/solver no longer widens the page at 360 px (WL-8).

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 4: globals.css delete list; `pop`, `overlay`, `page-gutter` and density rules

**Files:**
- Create: `apps/web/app/globals-css.test.ts` (beside `app/globals.css`, next to the existing `app/globals.test.ts`: it tests one module, so ruling 10 keeps it there; nothing in this task scans the whole app, so nothing goes to `test/design/`)
- Modify: `apps/web/app/globals.css`, `apps/web/app/globals.test.ts` (its variants case only), `apps/web/components/calculator/display.tsx` (the `TabsList` class string only) and `apps/web/components/calculator/display.test.tsx` (one appended source-read case): with `glass-heavy` and `noise` gone the home calculator card is opaque paper, so axe measured the tab list's `bg-black/20` tint under the inactive triggers' `text-muted-foreground` at 3.89:1 on `/` and `/en` (light) in Step 4's smoke (ruling 56)

**Tier:** mechanical

**Interfaces:**
- Consumes: `buildGlobalsCss` (Task 2, `@/test/design/tailwind-build`); `--dur-pop`, `--ease-out`, `--color-paper-raised`, `--shadow-overlay` (Task 1); Tailwind's default `--container-7xl` (`80rem` in `apps/web/node_modules/tailwindcss/theme.css`, Tailwind 4.3.5 installed on 2026-11-17).
- Produces (used by Tasks 6, 8, 9, 10, 12 and Plan 3):
  - `pop` utility: enter through `@starting-style` (opacity 0, `scale: 0.96`) over `var(--dur-pop)` with `var(--ease-out)` and `transition-behavior: allow-discrete`; exit on `[data-state='closed']` through the finite keyframes `pop-out`, because Radix `Presence` keeps a closing element mounted only while a CSS animation runs (it does not wait for transitions).
  - `overlay` utility: the translucent paper-raised surface with a 12 px backdrop blur, for the nav and overlays only (spec 5.8: the `.glass*` utilities become "one `@utility overlay`").
  - `shadow-overlay` utility: generated by Tailwind from `--shadow-overlay` (Task 1); nothing to add.
  - `.density-row`: `min-block-size` 36 px, 28 px under `@container style(--density: compact)` and under a `[data-density='compact']` ancestor (spec 5.4's fallback).
  - `page-gutter` utility (wave C triage, design-system-ux-15): `width: 100%; max-width: var(--container-7xl); margin-inline: auto; padding-inline: clamp(1rem, 3vw, 2rem)`, the one page column. Task 10 replaces `navigation.tsx`'s `container flex h-14 items-center min-w-0` with `page-gutter flex h-14 items-center min-w-0`; Task 9 replaces the home page's `container mx-auto max-w-7xl` with `page-gutter`.

Spec 5.8 S2 rows, located in `apps/web/app/globals.css` (691 lines) on 2026-11-17 by `grep -nE "@utility|@keyframes|@property|forum-aurora|infinite" apps/web/app/globals.css`: the "Animated Custom Properties (CSS @property)" section at lines 252-335 (`@property --gradient-angle` 255, `--glow-opacity` 261, and the twelve `@property --aurora-*` blocks 274-335; only the deleted animations read them); `@utility glass`, `glass-light`, `glass-heavy` (415-432) and `@utility noise` (457-472); inside `@layer components` (opens at 477) the keyframes `gradient`, `shimmer`, `pulse-glow`, `float`, `spin-slow`, `mesh-shift` with their `.animate-gradient`, `.animate-shimmer`, `.animate-pulse-glow`, `.animate-float`, `.animate-spin-slow`, `.animate-mesh` classes (478-517 and 549-577); the forum aurora (579-670: `.forum-aurora-1/2/3`, their `[data-theme='dark']` alpha overrides, `@keyframes aurora-drift-1/2/3` and their reduced-motion block); and `@keyframes shine-sweep` (672-676, the Button shine, Task 5). Line numbers are those of HEAD d80c34a (re-read 2026-11-17; the file is unchanged since 60ac51f, so they match 967082e); each range starts at the item's comment. Tasks 1-3 edit the file first, so locate each item by name. The same grep finds `infinite` on 10 lines today: the nine deleted animations and the reduced-motion comment at 380 that Step 2 rewrites. `.border-gradient` and `.shadow-glow-*` are already absent (`grep -cE "border-gradient|shadow-glow" apps/web/app/globals.css` prints 0); the test still pins them. `@utility heading-gradient` (444-455) is Task 2's deletion (its Step 3 item 5; its item 6 removes the heading and accent cases from `app/globals.test.ts` and gives its `block()` helper a source parameter, leaving the variants case this task's Step 2 edits), not this task's; after Task 2 the file no longer has it, and this task's test only asserts that no deleted name is emitted. Keep `scrollbar-none`, `transition-smooth` and `.animate-slide-up` with its keyframes: they are finite and not on the delete list. (`.animate-fade-in`, `.animate-scale-in`, `.animate-enter` and the `fade-in` and `scale-in` keyframes had no readers after the S2 deletions and were removed by the final-review fix wave, ruling 80.) The class call sites of the deleted utilities stay until Tasks 7-10 sweep them; a class with no rule renders unstyled and fails no test (`git grep` of the web tests and e2e specs for the deleted names finds only `app/globals.test.ts`, which Step 2 edits).

- [ ] **Step 1: Failing test.** Create `apps/web/app/globals-css.test.ts`:

```ts
/**
 * globals.css after the S2 delete list (spec 5.8) and the motion rules of 5.5:
 * no decorative utility, keyframes or animated property survives; `pop`,
 * `overlay`, `shadow-overlay`, `page-gutter` and the density rows exist.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildGlobalsCss } from '@/test/design/tailwind-build';

const SOURCE = readFileSync(resolve(import.meta.dirname, 'globals.css'), 'utf8');
const DELETED_CANDIDATES = [
  'glass',
  'glass-light',
  'glass-heavy',
  'noise',
  'border-gradient',
  'shadow-glow-sm',
  'shadow-glow-md',
  'shadow-glow-lg',
  'animate-gradient',
  'animate-shimmer',
  'animate-pulse-glow',
  'animate-float',
  'animate-mesh',
  'animate-spin-slow',
];
const GONE = [
  '.glass',
  '.noise',
  '.border-gradient',
  '.shadow-glow',
  '.animate-gradient',
  '.animate-shimmer',
  '.animate-pulse-glow',
  '.animate-float',
  '.animate-mesh',
  '.animate-spin-slow',
  'forum-aurora',
  'aurora-drift',
  '--aurora-',
  '--gradient-angle',
  '--glow-opacity',
  'shine-sweep',
  'mesh-shift',
  '--color-glow',
];

describe('globals.css delete list (spec 5.8)', () => {
  it('emits none of the deleted utilities, keyframes or properties, even when asked for', async () => {
    const css = await buildGlobalsCss(DELETED_CANDIDATES);
    for (const gone of GONE) expect(css, gone).not.toContain(gone);
  });

  it('declares no infinite animation (P13)', () => {
    expect(SOURCE).not.toContain('infinite');
  });
});

describe('motion and surface utilities (spec 5.5, 5.8)', () => {
  it('pop enters through @starting-style and exits through finite keyframes, on --dur-pop', async () => {
    const css = await buildGlobalsCss(['pop']);
    expect(css).toContain('.pop');
    // @starting-style may also appear elsewhere, so count, not presence.
    const count = (text: string): number => text.split('@starting-style').length - 1;
    const without = await buildGlobalsCss([]);
    expect(count(css)).toBeGreaterThan(count(without));
    expect(css).toContain('allow-discrete');
    expect(css).toContain('var(--dur-pop)');
    expect(css).toContain('var(--ease-out)');
    expect(css).toContain('@keyframes pop-out');
    expect(css).toMatch(/data-state=["']closed["']/);
  });

  it('overlay is the translucent paper-raised surface', async () => {
    const css = await buildGlobalsCss(['overlay']);
    expect(css).toContain('.overlay');
    expect(css).toContain('var(--color-paper-raised)');
    expect(css).toContain('backdrop-filter');
  });

  it('shadow-overlay comes from the --shadow-overlay token', async () => {
    const css = await buildGlobalsCss(['shadow-overlay']);
    expect(css).toContain('.shadow-overlay');
    expect(css).toContain('box-shadow');
  });

  it('page-gutter centres the page column with a fluid inline gutter', async () => {
    const css = await buildGlobalsCss(['page-gutter']);
    expect(css).toContain('.page-gutter');
    expect(css).toContain('--container-7xl: 80rem');
    expect(css).toContain('max-width: var(--container-7xl)');
    expect(css).toContain('margin-inline: auto');
    expect(css).toContain('padding-inline: clamp(1rem, 3vw, 2rem)');
  });
});

describe('density rows (spec 5.4)', () => {
  it('are 36 px, and 28 px under a compact style query or a compact ancestor', async () => {
    const css = await buildGlobalsCss([]);
    expect(css).toContain('.density-row');
    expect(css).toContain('36px');
    expect(css).toContain('28px');
    expect(css).toMatch(/@container style[(]--density: ?compact[)]/);
    const fallback = ["[data-density='compact'] .density-row", '[data-density="compact"] .density-row'];
    expect(fallback.some((selector) => css.includes(selector))).toBe(true);
  });
});
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/app/globals-css.test.ts`
Expected: FAIL (exit 1) — 6 failed, 1 passed: `.glass` is emitted, `infinite` is present, and `.pop`, `.overlay`, `.page-gutter` and `.density-row` are missing; only the `shadow-overlay` case passes (Task 1's token already generates it).

- [ ] **Step 2: Delete.** In `apps/web/app/globals.css` delete every item listed above this step, with its comments: the "Animated Custom Properties (CSS @property)" section in full (`--gradient-angle`, `--glow-opacity`, all `--aurora-*`), the `glass`, `glass-light`, `glass-heavy` and `noise` utilities, and inside `@layer components` the `gradient`, `shimmer`, `pulse-glow`, `float`, `spin-slow` and `mesh-shift` keyframes with their `.animate-*` classes, the whole forum-aurora block (rules, dark overrides, keyframes, reduced-motion block) and `@keyframes shine-sweep`. Then rewrite the reduced-motion comment in `@layer base` (today lines 379-384, "Reduced motion: every CSS animation and transition (including inline `animation` styles and infinite loops) …"), to: `Reduced motion: every CSS animation and transition, including inline animation styles, runs once in 0.01ms, so it lands on its end state and still fires animationend and transitionend. !important in this earliest layer outranks utilities (even !important ones) and inline styles without !important. The motion tokens of styles/tokens.css drop to 0ms as well; Motion's JS animations follow the same preference through MotionProvider.`

In `apps/web/app/globals.test.ts`, the case 'takes responsive and state variants' builds `md:glass`, `hover:glass-heavy` and `dark:noise`, which this step deletes. Change it to build `['md:overlay', 'hover:overlay', 'dark:overlay', 'md:scrollbar-none']` with `const esc = String.fromCharCode(92);` (the backslash Tailwind puts before a variant colon), expecting `md` to contain `` `.md${esc}:overlay {` ``, `out` to contain `` `.hover${esc}:overlay:hover {` `` and `` `.dark${esc}:overlay:where([data-theme=dark], [data-theme=dark] *) {` ``; keep its `scrollbar-none` line as it is. The case keeps testing the same contract (custom utilities take variants) on a utility that survives.

- [ ] **Step 3: Add the utilities.** In the "Custom Utilities" section, where the glass utilities were, add:

```css
/* Overlay surface (spec 5.8) for the nav and overlays (popovers, the command
   palette, dialogs); the other blurred surfaces are the BLUR_OVERLAYS allow-list
   in test/design/no-gradients.test.ts. Elevation is separate: add
   shadow-overlay, which Tailwind generates from --shadow-overlay. */
@utility overlay {
  background-color: color-mix(in oklch, var(--color-paper-raised) 92%, transparent);
  backdrop-filter: blur(12px);
}

/* The page column shared by the navigation bar and the home page, so their
   edges line up; the other pages adopt it in S3 (design-system-ux-15 is closed
   for the nav and home only). */
@utility page-gutter {
  width: 100%;
  max-width: var(--container-7xl);
  margin-inline: auto;
  padding-inline: clamp(1rem, 3vw, 2rem);
}

/* Popovers and dialogs enter and exit with one utility (spec 5.5 rule 7).
   Entry: @starting-style plus transition-behavior: allow-discrete. Exit: a
   finite keyframe animation on [data-state='closed'], because Radix Presence
   keeps a closing element mounted only while a CSS animation runs. Both read
   --dur-pop, which is 0ms under prefers-reduced-motion (styles/tokens.css). */
@keyframes pop-out {
  to {
    opacity: 0;
    scale: 0.96;
  }
}

@utility pop {
  transition-property: opacity, scale, display, overlay;
  transition-duration: var(--dur-pop);
  transition-timing-function: var(--ease-out);
  transition-behavior: allow-discrete;

  @starting-style {
    opacity: 0;
    scale: 0.96;
  }

  &[data-state='closed'] {
    animation: pop-out var(--dur-pop) var(--ease-out) forwards;
  }
}
```

and at the end of the existing `@layer components` block add:

```css
  /* Density (spec 5.4): set per page root with style="--density: compact" and
     data-density="compact", never on <html>, so it never carries over a
     client-side navigation. The style query matches through inheritance; the
     attribute rule is the fallback where style queries are unsupported. */
  .density-row {
    min-block-size: 36px;
  }

  @container style(--density: compact) {
    .density-row {
      min-block-size: 28px;
    }
  }

  [data-density='compact'] .density-row {
    min-block-size: 28px;
  }
```

A scratch compile with the installed Tailwind 4.3.5 (`compile(css).build(['pop', 'overlay', 'page-gutter', 'md:overlay', 'hover:overlay', 'dark:overlay', 'shadow-overlay'])`, 2026-11-17) kept the nested `@starting-style` and `&[data-state='closed']` inside `.pop`, kept `@container style(--density: compact)` verbatim, emitted `@keyframes pop-out`, and wrote `.overlay` with an sRGB `color-mix` fallback followed by the `in oklch, var(--color-paper-raised)` form under `@supports`; the variant selectors are exactly the three Step 2 names. If the production build (Step 4) still rejects the nested `@starting-style`, write the entry state as a sibling rule instead (`@starting-style { .pop { opacity: 0; scale: 0.96; } }` at top level after the utility) and say so in the report; the test is the contract.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/app/globals-css.test.ts apps/web/app/globals.test.ts`
Expected: PASS (exit 0), both files green.

- [ ] **Step 4: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/app/globals-css.test.ts apps/web/app/globals.test.ts apps/web/styles apps/web/test/design`
Expected: PASS (exit 0).

Run: `pnpm.exe exec biome check --write apps/web/app/globals-css.test.ts apps/web/app/globals.test.ts apps/web/app/globals.css apps/web/components/calculator/display.tsx apps/web/components/calculator/display.test.tsx`, then `pnpm.exe exec biome check --error-on-warnings apps/web/app/globals-css.test.ts apps/web/app/globals.test.ts apps/web/app/globals.css apps/web/components/calculator/display.tsx apps/web/components/calculator/display.test.tsx`
Expected: exit 0, no diagnostics.

Run: `pnpm.exe --filter @nextcalc/web exec next typegen && pnpm.exe --filter @nextcalc/web exec tsc --noEmit`
Expected: exit 0.

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0` (the production CSS pipeline accepts `@utility pop` with its nested `@starting-style` and the style query).

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task4 e2e/smoke.spec.ts e2e/accessibility.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0` and `chromium exit 0` (pages that still carry `glass`, `noise` or the deleted `animate-*` classes render those elements unstyled until Tasks 7-10, with one exception: the home calculator card's `glass-heavy noise` no longer covers its tab list's `bg-black/20` tint, which axe then measured at 3.89:1 under the inactive triggers, so this task gives that `TabsList` `border border-border` over the primitive's `bg-muted` (ruling 56)).

```bash
git add -- apps/web/app/globals.css apps/web/app/globals-css.test.ts apps/web/app/globals.test.ts apps/web/components/calculator/display.tsx apps/web/components/calculator/display.test.tsx
git commit -F - <<'MSG'
feat(web): delete the decorative CSS; add pop, overlay, page-gutter and density rows

The glass and noise utilities, the gradient, shimmer, glow, float, mesh and
slow-spin loops, the forum aurora and the shine sweep leave globals.css. One
pop utility (starting-style entry, finite pop-out exit, --dur-pop) is ready
to replace the overlays' entry classes (Task 6); overlay is the only
translucency; page-gutter is the one page column; density rows read
--density per page. The home calculator's tab list drops its black tint,
blur and white hairline for a rule border on bg-muted, because the now
opaque card let axe measure 3.89:1 under its inactive tabs (ruling 56).

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 5: Card as a hairline section; the Button without its shine

**Files:**
- Create: `apps/web/components/ui/card.test.tsx`, `apps/web/components/ui/button.test.tsx`
- Modify: `apps/web/components/ui/card.tsx`, `apps/web/components/ui/button.tsx`

**Tier:** mechanical

**Interfaces:**
- Consumes: the remapped roles (Task 2): `border-border` is `--color-rule`, `text-card-foreground` is ink.
- Produces (used by Task 8's shadow sweep, Task 16's screenshots, Plan 3): `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` keep their names, props and `data-slot` attributes; only base classes change. `Button` and `buttonVariants` keep their API; the button renders only its children and no longer passes `suppressHydrationWarning` in either branch.

Spec 5.9 step 1, exception one: "S2 edits `components/ui/card.tsx` so that Card is a hairline section: `border-t border-border bg-transparent text-card-foreground`, with no radius, no shadow, no transition and no hover; `CardHeader` becomes `flex flex-col gap-1 py-4` and `CardContent` `pb-4`." `CardFooter` gets `flex items-center pb-4` so it lines up with the header and content once the side padding is gone (plan decision; the spec names only header and content). Spec 5.8: "Shine-sweep span in every Button" is deleted in S2, and coloured hover shadows go (5.8, 6.2 no-gradients rule). Wave C triage (web-components-rest-46, "Blanket suppressHydrationWarning … on every Button. Remove the suppression (fix specific mismatches)") adds one more deletion: `suppressHydrationWarning` comes off both the `Slot.Root` and the `<button>` branch, with a test; a specific hydration mismatch that then shows in the dev overlay is fixed at its source, never by re-suppressing it on the primitive. Nothing else in `button.tsx` changes: the `hover:-translate-y-0.5` lift, the `link` variant's hue, and the base's `relative overflow-hidden group` (only the shine used them, but call sites may position children or use `group-hover:` inside a Button) are not on the S2 lists (see the self-review's follow-ups).

Tree on 2026-11-17 (HEAD d80c34a, `apps/web` clean): `card.tsx` base strings are `'rounded-xl border bg-card text-card-foreground shadow-sm transition-all duration-300 hover:shadow-lg hover:shadow-primary/5'` (line 14), header `'flex flex-col space-y-1.5 p-6'` (line 31), content `'p-6 pt-0'` (line 73), footer `'flex items-center p-6 pt-0'` (line 86). `button.tsx` carries `suppressHydrationWarning` at lines 49 and 59 and the shine `<span>` at lines 63-66. No existing test under `apps/web` asserts the old Card or Button classes (`grep -rln "suppressHydrationWarning\|rounded-xl border bg-card\|hover:shadow" --include=*.test.ts --include=*.test.tsx apps/web/app apps/web/components apps/web/lib apps/web/test` prints nothing); `<Card` appears in 46 files and the Button import in 60 files under `app/` and `components/`, none of which is edited here.

- [ ] **Step 1: Failing tests.** Create `apps/web/components/ui/card.test.tsx`:

```tsx
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card, CardContent, CardFooter, CardHeader } from './card';

function classesOf(element: Element | null): string[] {
  return (element?.getAttribute('class') ?? '').split(' ').filter((c) => c !== '');
}

describe('Card is a hairline section (spec 5.9 step 1)', () => {
  it('renders border-t in the rule colour on transparent paper', () => {
    const { container } = render(<Card>body</Card>);
    const classes = classesOf(container.firstElementChild);
    expect(classes).toEqual(expect.arrayContaining(['border-t', 'border-border', 'bg-transparent', 'text-card-foreground']));
  });

  it('has no rounded-*, shadow-*, transition-*, duration-* or hover: class', () => {
    const { container } = render(<Card>body</Card>);
    const offenders = classesOf(container.firstElementChild).filter(
      (c) =>
        c.startsWith('rounded') ||
        /(^|:)shadow(-|$)/.test(c) ||
        c.startsWith('transition') ||
        c.startsWith('duration-') ||
        c.includes('hover:'),
    );
    expect(offenders).toEqual([]);
  });

  it('spaces header, content and footer vertically only', () => {
    const { container } = render(
      <Card>
        <CardHeader>h</CardHeader>
        <CardContent>c</CardContent>
        <CardFooter>f</CardFooter>
      </Card>,
    );
    const [header, content, footer] = [...(container.firstElementChild?.children ?? [])];
    expect(classesOf(header ?? null)).toEqual(['flex', 'flex-col', 'gap-1', 'py-4']);
    expect(classesOf(content ?? null)).toEqual(['pb-4']);
    expect(classesOf(footer ?? null)).toEqual(['flex', 'items-center', 'pb-4']);
  });
});
```

Create `apps/web/components/ui/button.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button, buttonVariants } from './button';

const VARIANTS = ['default', 'destructive', 'outline', 'secondary', 'ghost', 'link'] as const;

describe('Button (spec 5.8)', () => {
  it('renders only its children: no shine-sweep span', () => {
    render(<Button>Go</Button>);
    const button = screen.getByRole('button', { name: 'Go' });
    expect(button.children).toHaveLength(0);
    expect(button.textContent).toBe('Go');
  });

  for (const variant of VARIANTS) {
    it(`variant ${variant} carries no shadow class`, () => {
      const shadows = buttonVariants({ variant })
        .split(' ')
        .filter((c) => /(^|:)shadow(-|$)/.test(c));
      expect(shadows).toEqual([]);
    });
  }

  it('asChild still renders the child element', () => {
    render(
      <Button asChild>
        <a href="/x">Open the page</a>
      </Button>,
    );
    expect(screen.getByRole('link', { name: 'Open the page' })).toHaveAttribute('data-slot', 'button');
  });

  // suppressHydrationWarning is a React prop, not a DOM attribute, so the element Button returns is
  // inspected directly (Button is a plain function component with no hooks).
  it('does not suppress hydration warnings in either branch (web-components-rest-46)', () => {
    const plain = Button({ children: 'Go' });
    const slotted = Button({ asChild: true, children: <a href="/x">Open the page</a> });
    expect(plain.props).not.toHaveProperty('suppressHydrationWarning');
    expect(slotted.props).not.toHaveProperty('suppressHydrationWarning');
  });
});
```

Run (Git Bash, repository root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/ui/card.test.tsx apps/web/components/ui/button.test.tsx`
Expected: FAIL (exit 1), 10 of 12 tests failing — Card: the first case (no `border-t`, `bg-transparent`), the second (`rounded-xl`, `shadow-sm`, `transition-all`, `duration-300`, `hover:shadow-lg`, `hover:shadow-primary/5`) and the third (header `['flex', 'flex-col', 'space-y-1.5', 'p-6']`); Button: the shine case (one child span), the shadow cases of `default`, `destructive`, `outline`, `secondary` and `ghost`, and the hydration case (`suppressHydrationWarning: true` on both branches). `link` and `asChild` pass.

- [ ] **Step 2: Implement.** In `apps/web/components/ui/card.tsx` change only the base class strings:
  - `Card`: `'border-t border-border bg-transparent text-card-foreground'`
  - `CardHeader`: `'flex flex-col gap-1 py-4'`
  - `CardContent`: `'pb-4'`
  - `CardFooter`: `'flex items-center pb-4'`

In `apps/web/components/ui/button.tsx`:
  - Delete the `<span … aria-hidden="true" />` after `{props.children}` in the non-`asChild` branch (the shine sweep, lines 63-66 on 2026-11-17).
  - Delete the `suppressHydrationWarning` line from the `<Slot.Root>` branch (line 49) and from the `<button>` branch (line 59).
  - In the variants delete every `hover:shadow-*` token: `default` loses `hover:shadow-lg hover:shadow-primary/25`, `destructive` loses `hover:shadow-lg hover:shadow-destructive/25`, `outline` loses `hover:shadow-md`, `secondary` loses `hover:shadow-md`, `ghost` loses `hover:shadow-sm`. Change nothing else.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/ui/card.test.tsx apps/web/components/ui/button.test.tsx`
Expected: PASS (exit 0), 12 tests.

- [ ] **Step 3: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web`
Expected: PASS (exit 0): the whole web project, because Card and Button render inside many component and page tests. An existing test that asserted the old Card or Button classes or the shine span is a test of the deleted look: report it to the controller instead of editing its assertion. A test that now logs a React hydration-mismatch warning names a specific mismatch: report it (file, element) rather than re-adding the suppression.

Run: `pnpm.exe exec biome check --write apps/web/components/ui/card.tsx apps/web/components/ui/button.tsx apps/web/components/ui/card.test.tsx apps/web/components/ui/button.test.tsx`, then `pnpm.exe exec biome ci --error-on-warnings apps/web/components/ui/card.tsx apps/web/components/ui/button.tsx apps/web/components/ui/card.test.tsx apps/web/components/ui/button.test.tsx`
Expected: exit 0, no diagnostics.

Run: `pnpm.exe --filter @nextcalc/web exec next typegen && pnpm.exe --filter @nextcalc/web exec tsc --noEmit`
Expected: exit 0 (tsc 7.1 exits 2 on a type error).

Card and Button render on most pages, so this task runs the signed-out e2e slice against a production build:

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`.

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task5 e2e/smoke.spec.ts e2e/accessibility.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0`, `chromium exit 0`, and `chromium expected N unexpected 0 flaky 0 skipped S duration Ds` with no `  FAIL` lines. A failure that names a Card or Button class, or a hydration mismatch now reported in the server log, is a stop-and-report.

```bash
git add -- apps/web/components/ui/card.tsx apps/web/components/ui/card.test.tsx apps/web/components/ui/button.tsx apps/web/components/ui/button.test.tsx
git commit -F - <<'MSG'
feat(web): make Card a hairline section and drop the Button shine

Card is a top rule on transparent paper with no radius, shadow, transition or
hover, so every call site becomes a ruled section without a page edit. The
Button loses its shine-sweep span, its coloured hover shadows and the blanket
suppressHydrationWarning on both branches (web-components-rest-46).

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 6: Overlays enter through `pop`; state indicators become outlines

**Files:**
- Create: `apps/web/test/design/scan.ts`, `apps/web/test/design/inert-classes.test.ts`, `apps/web/components/ui/state-indicators.test.tsx`
- Modify: `apps/web/components/ui/{dialog,dropdown-menu,select,tooltip,tabs}.tsx`, `apps/web/components/ui/dialog.test.tsx` (its four native-transition assertions), `apps/web/components/layout/command-palette.tsx`, `apps/web/app/[locale]/layout.tsx`, `apps/web/app/[locale]/settings/page.tsx`, `apps/web/app/[locale]/worksheets/worksheets-page-client.tsx`, `apps/web/app/[locale]/game-theory/page.tsx`, `apps/web/components/calculator/history.tsx`

The design helpers and the grep tests that test no single module live in `apps/web/test/design/` (the web project's `include` is `**/*.test.{ts,tsx}` under `apps/web`, root `vitest.config.ts`; the tree has no `__tests__` folders and puts suites that test no single module in `test/`). `scan.ts` sits beside Task 1's `colour-math.ts` in that folder, so `WEB_ROOT` (`path.resolve(import.meta.dirname, '../..')`) is still `apps/web`.

**Tier:** integration

**Interfaces:**
- Consumes: `pop`, `overlay`, `shadow-overlay` (Task 4; `pop` sets its own `transition-property`, `transition-duration: var(--dur-pop)`, `@starting-style` entry and a `[data-state='closed']` `pop-out` exit); `WEB_ROOT` from `apps/web/test/design/colour-math.ts` (Task 1).
- Produces (used by Tasks 7, 8, 10, 11, 13, 14 and their tests): `apps/web/test/design/scan.ts` exports
  - `NL: string` (a newline, built with `String.fromCharCode(10)`),
  - `interface SourceFile { readonly rel: string; readonly text: string }` (`rel` is POSIX, relative to `apps/web`),
  - `sourceFiles(dirs: readonly string[], extensions: readonly string[], options?: { readonly includeTests?: boolean }): SourceFile[]` (skips `node_modules`, `.next`, `playwright-report`, `test-results`, and `*.test.*` unless `includeTests`),
  - `interface Literal { readonly start: number; readonly end: number; readonly body: string }` and `stringLiterals(text: string): Literal[]` (single- and double-quoted literals end at the line; template literals may span lines),
  - `classTokens(body: string): string[]` (split on space, tab, CR and LF),
  - `baseOf(token: string): string` (the utility after the last variant colon outside brackets: `dark:hover:shadow-lg` gives `shadow-lg`; `[&[data-active]]:outline-2` gives `outline-2`),
  - `lineOf(text: string, index: number): number` (1-based).

Spec 5.5 rule 7: "Popovers and dialogs enter and exit with one `@utility pop` … replacing the inert `animate-in` class strings (design-system-ux-04)." The `animate-in` family (`animate-in`, `animate-out`, `fade-in-0`, `fade-out-0`, `zoom-in-95`, `zoom-out-95`, `slide-in-from-*`, `slide-out-to-*`) is inert because no plugin defines it; `scrollbar-thin`, `scrollbar-thumb-*`, `scrollbar-track-*` and `vt-main-content` are inert the same way (spec 5.8 row). Spec 5.9 step 1, exception two: "Menu, select and palette items replace `outline-none` with `focus:outline-2 focus:-outline-offset-2 focus:outline-ring`; for the palette, `[&[data-active]]:outline-2 [&[data-active]]:-outline-offset-2 [&[data-active]]:outline-ring`. The accent fill stays as a secondary cue. `TabsList` drops `bg-muted` for `border-b border-border`; `TabsTrigger` uses `border-b-2 border-transparent data-[state=active]:border-foreground` and loses `shadow-sm`." The five overlay files may keep a shadow; it becomes the token one, `shadow-overlay` (spec 5.4: paper-raised with `--shadow-overlay` exists only for overlays), and dialog content moves from `bg-background` to `bg-popover` (paper-raised) for the same reason.

Tree on 2026-11-17 (HEAD d80c34a). The fix wave already took the inert `animate-in` family out of the four primitives and gave each overlay a native entry instead: `transition-opacity` (dialog overlay) or `transition-[opacity,scale]` (dialog content, dropdown content and sub-content, select content, tooltip content), with `duration-150 ease-out starting:opacity-0` (plus `starting:scale-95` on the scaled ones) and `motion-reduce:transition-none`; `components/ui/dialog.test.tsx` asserts `starting:opacity-0` on five elements in four cases (lines 37, 39, 55, 69, 82). Kept beside `pop`, those tokens would be a second entry mechanism whose `transition-*` and `duration-150` override `pop`'s `transition-property` and `--dur-pop` (spec 5.5 rule 7, P13), so this task deletes them and moves those assertions to `pop` (pre-flight round 2). The inert census, `grep -rnE "(^|[^A-Za-z0-9_-])(animate-in|animate-out|fade-in-0|fade-out-0|zoom-in-95|zoom-out-95|scrollbar-thin|vt-main-content)([^A-Za-z0-9_-]|$)|(^|[^A-Za-z0-9_-])(slide-in-from-|slide-out-to-|scrollbar-thumb-|scrollbar-track-)" apps/web/app apps/web/components --include=*.ts --include=*.tsx --include=*.css | grep -v '\.test\.'`, prints 8 lines in 6 files: `app/[locale]/game-theory/page.tsx:339`, `app/[locale]/layout.tsx:91`, `app/[locale]/settings/page.tsx:171,172`, `app/[locale]/worksheets/worksheets-page-client.tsx:397,398`, `components/calculator/history.tsx:106`, `components/layout/command-palette.tsx:218`; `app/globals.css` defines none of them. The palette's `Command.Dialog` (modern-cmdk 1.7.2, `node_modules/modern-cmdk/dist/react/chunk-dialog.mjs`) passes `className` to Radix `Dialog.Content` and `overlayClassName` to `Dialog.Overlay`, both with `data-state` open or closed, so `pop`'s exit rule applies to it; its `contentClassName` prop styles an inner element and is not used here. No existing test asserts the tab, item, palette, layout or alert-dialog classes this task changes (`grep -rn "vt-main-content\|scrollbar-thin\|animate-in\|starting:opacity\|outline-none" --include=*.test.ts --include=*.test.tsx apps/web/app apps/web/components apps/web/lib apps/web/test` prints only the five `dialog.test.tsx` lines).

- [ ] **Step 1: The scan helper.** Create `apps/web/test/design/scan.ts`:

```ts
/**
 * Source scanning for the design grep tests: a file walker over apps/web,
 * string-literal extraction (the class strings live in literals) and Tailwind
 * class-token helpers. No backslash escapes: whitespace is built from char codes.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { WEB_ROOT } from './colour-math';

export const NL = String.fromCharCode(10);
const WHITESPACE = new Set([' ', String.fromCharCode(9), NL, String.fromCharCode(13)]);
const SKIP_DIRS = new Set(['node_modules', '.next', 'playwright-report', 'test-results']);

export interface SourceFile {
  readonly rel: string;
  readonly text: string;
}

export function sourceFiles(
  dirs: readonly string[],
  extensions: readonly string[],
  options: { readonly includeTests?: boolean } = {},
): SourceFile[] {
  const out: SourceFile[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (extensions.some((ext) => entry.name.endsWith(ext)) === false) continue;
      if (options.includeTests !== true && entry.name.includes('.test.')) continue;
      out.push({ rel: path.relative(WEB_ROOT, full).split(path.sep).join('/'), text: readFileSync(full, 'utf8') });
    }
  };
  for (const dir of dirs) walk(path.join(WEB_ROOT, dir));
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

export interface Literal {
  readonly start: number;
  readonly end: number;
  readonly body: string;
}

/** Quoted and template literals. A quote with no partner on its line (an apostrophe in prose) is skipped. */
export function stringLiterals(text: string): Literal[] {
  const out: Literal[] = [];
  let i = 0;
  while (i < text.length) {
    const quote = text[i];
    if (quote === "'" || quote === '"' || quote === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== quote && (quote === '`' || text[j] !== NL)) j++;
      if (j < text.length && text[j] === quote) {
        out.push({ start: i, end: j + 1, body: text.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
    }
    i++;
  }
  return out;
}

export function classTokens(body: string): string[] {
  const tokens: string[] = [];
  let current = '';
  for (const ch of body) {
    if (WHITESPACE.has(ch)) {
      if (current !== '') tokens.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current !== '') tokens.push(current);
  return tokens;
}

export function baseOf(token: string): string {
  let depth = 0;
  let cut = -1;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === '[') depth++;
    else if (ch === ']') depth--;
    else if (ch === ':' && depth === 0) cut = i;
  }
  return token.slice(cut + 1);
}

export function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === NL) line++;
  return line;
}
```

- [ ] **Step 2: Failing tests.** Create `apps/web/test/design/inert-classes.test.ts`:

```ts
/** No inert class strings (spec 5.5 rule 7, 5.8): the animate-in family, scrollbar-*, vt-main-content. */
import { describe, expect, it } from 'vitest';
import { lineOf, sourceFiles } from './scan';

const INERT =
  /(?<![A-Za-z0-9_-])(?:animate-in|animate-out|fade-in-0|fade-out-0|zoom-in-95|zoom-out-95|scrollbar-thin|vt-main-content)(?![A-Za-z0-9_-])|(?<![A-Za-z0-9_-])(?:slide-in-from-|slide-out-to-|scrollbar-thumb-|scrollbar-track-)/g;

describe('inert class strings (spec 5.5 rule 7)', () => {
  it('none remain in app/ or components/', () => {
    const hits = sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css']).flatMap((file) =>
      [...file.text.matchAll(INERT)].map((m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`),
    );
    expect(hits).toEqual([]);
  });
});
```

Create `apps/web/components/ui/state-indicators.test.tsx`:

```tsx
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { Tabs, TabsList, TabsTrigger } from './tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip';

const FOCUS_OUTLINE = ['focus:outline-2', 'focus:-outline-offset-2', 'focus:outline-ring'];
const INERT = /^(?:.*:)?(?:animate-in|animate-out|fade-(?:in|out)-0|zoom-(?:in|out)-95|slide-(?:in|out)-)/;
// The fix wave's native entry (transition-[opacity,scale] duration-150 ease-out starting:* motion-reduce:*):
// pop owns the transition, its duration (--dur-pop) and reduced motion, so none of these may sit beside it.
const SECOND_ENTRY = /^(?:starting:|motion-reduce:|transition|duration-|ease-)/;

function classesOf(element: Element | null): string[] {
  return (element?.getAttribute('class') ?? '').split(' ').filter((c) => c !== '');
}

function expectPop(element: Element | null): void {
  const classes = classesOf(element);
  expect(classes).toContain('pop');
  expect(classes.filter((c) => INERT.test(c) || SECOND_ENTRY.test(c))).toEqual([]);
}

function expectOverlay(element: Element | null): void {
  expectPop(element);
  const classes = classesOf(element);
  expect(classes).toContain('shadow-overlay');
  expect(classes.filter((c) => /(^|:)shadow-(sm|md|lg|xl|2xl)$/.test(c))).toEqual([]);
}

describe('overlays enter and exit through pop (spec 5.5 rule 7)', () => {
  it('dialog content is paper-raised with the overlay shadow', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <DialogDescription>Description</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    const content = screen.getByRole('dialog');
    expectOverlay(content);
    expect(classesOf(content)).toContain('bg-popover');
    expectPop(document.querySelector('[data-slot="dialog-overlay"]'));
  });

  it('dropdown content, and items with an ink focus outline instead of outline-none', () => {
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>Open</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Alpha</DropdownMenuItem>
          <DropdownMenuCheckboxItem checked>Beta</DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup value="c">
            <DropdownMenuRadioItem value="c">Gamma</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>More</DropdownMenuSubTrigger>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expectOverlay(document.querySelector('[data-slot="dropdown-menu-content"]'));
    for (const [role, name] of [
      ['menuitem', 'Alpha'],
      ['menuitemcheckbox', 'Beta'],
      ['menuitemradio', 'Gamma'],
      ['menuitem', 'More'],
    ] as const) {
      const classes = classesOf(screen.getByRole(role, { name }));
      expect(classes).toEqual(expect.arrayContaining(FOCUS_OUTLINE));
      expect(classes).not.toContain('outline-none');
    }
  });

  it('select content, and options with an ink focus outline', () => {
    render(
      <Select open defaultValue="a">
        <SelectTrigger aria-label="Pick">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
          <SelectItem value="b">B</SelectItem>
        </SelectContent>
      </Select>,
    );
    expectOverlay(document.querySelector('[data-slot="select-content"]'));
    const option = classesOf(document.querySelector('[data-slot="select-item"]'));
    expect(option).toEqual(expect.arrayContaining(FOCUS_OUTLINE));
    expect(option).not.toContain('outline-none');
  });

  it('tooltip content', () => {
    render(
      <TooltipProvider>
        <Tooltip open>
          <TooltipTrigger>t</TooltipTrigger>
          <TooltipContent>tip</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    expectOverlay(document.querySelector('[data-slot="tooltip-content"]'));
  });
});

describe('tabs mark the active tab with an ink underline (spec 5.9 step 1)', () => {
  it('list is a rule, not a muted fill; trigger underlines when active and has no shadow', () => {
    render(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">A</TabsTrigger>
          <TabsTrigger value="b">B</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    const list = classesOf(screen.getByRole('tablist'));
    expect(list).toEqual(expect.arrayContaining(['border-b', 'border-border']));
    expect(list).not.toContain('bg-muted');
    const active = classesOf(screen.getByRole('tab', { name: 'A' }));
    expect(active).toEqual(
      expect.arrayContaining(['border-b-2', 'border-transparent', 'data-[state=active]:border-foreground']),
    );
    expect(active.filter((c) => c.includes('shadow'))).toEqual([]);
  });
});

describe('command palette (spec 5.9 step 1)', () => {
  const source = readFileSync(path.resolve(import.meta.dirname, '../layout/command-palette.tsx'), 'utf8');

  it('outlines the active item in ink', () => {
    for (const token of [
      '[&[data-active]]:outline-2',
      '[&[data-active]]:-outline-offset-2',
      '[&[data-active]]:outline-ring',
    ]) {
      expect(source).toContain(token);
    }
  });

  it('is an overlay with pop and the overlay shadow, and no coloured glow', () => {
    for (const token of ['pop', 'overlay', 'shadow-overlay']) expect(source).toMatch(new RegExp(`['" ]${token}['" ]`));
    expect(source).not.toMatch(/shadow-2xl|shadow-primary|ring-white/);
  });
});
```

Run (Git Bash, repository root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/inert-classes.test.ts apps/web/components/ui/state-indicators.test.tsx`
Expected: FAIL (exit 1), 8 of 8 tests failing. The inert case lists the 8 hits of the census above (`app/[locale]/game-theory/page.tsx:339 scrollbar-thin`, `app/[locale]/layout.tsx:91 vt-main-content`, the `animate-in`/`fade-*`/`zoom-*` tokens of `settings/page.tsx:171-172` and `worksheets-page-client.tsx:397-398`, `components/calculator/history.tsx:106` `scrollbar-thin`, `scrollbar-thumb-`, `scrollbar-track-`, `components/layout/command-palette.tsx:218 scrollbar-thin`). The four overlay cases fail on the missing `pop` (and carry `starting:opacity-0`, `duration-150`, `shadow-lg`/`shadow-md`); the tabs case on `bg-muted` and the missing underline; the two palette cases on the missing `[&[data-active]]:outline-2` and `shadow-overlay`.

- [ ] **Step 3: Implement.** Re-read each file; the line numbers and the "before" strings are from 2026-11-17 (HEAD d80c34a). Each item names the whole class string after the edit; change nothing else in it.
  0. Every overlay class string below loses the fix wave's native entry tokens: `transition-opacity`, `transition-[opacity,scale]`, `duration-150`, `ease-out`, `starting:opacity-0`, `starting:scale-95`, `motion-reduce:transition-none`. `pop` owns the transition, its duration (`--dur-pop`) and reduced motion (`--dur-pop` is 0ms there, Task 1); Task 4's `globals-css.test.ts` pins `pop`'s `@starting-style` entry and its `pop-out` exit. The non-overlay `transition-*` tokens (the dialog close button, menu items, the tabs trigger, palette items) stay.
  1. `components/ui/dialog.tsx`. `DialogOverlay` (line 47) becomes `'fixed inset-0 z-50 bg-background/80 backdrop-blur-sm pop'`. `DialogContent` (line 73) becomes `'fixed left-1/2 top-1/2 z-50 grid w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 border bg-popover p-6 shadow-overlay rounded-lg pop'` (`bg-background` to `bg-popover`, `shadow-lg` to `shadow-overlay`, item 0's tokens out, `pop` in).
  2. `components/ui/dropdown-menu.tsx`. `DropdownMenuSubContent` (line 117) and `DropdownMenuContent` (line 148) both become `'z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-overlay pop'` (`shadow-lg` and `shadow-md` respectively to `shadow-overlay`). In `DropdownMenuSubTrigger` (line 90), `DropdownMenuItem` (line 173), `DropdownMenuCheckboxItem` (line 202) and `DropdownMenuRadioItem` (line 232) replace the one `outline-none` token with `focus:outline-2 focus:-outline-offset-2 focus:outline-ring`. Keep the `focus:bg-accent` fill.
  3. `components/ui/select.tsx`. `SelectContent`'s base string (line 106) becomes `'relative z-50 max-h-96 min-w-[8rem] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-overlay pop'`; its `position === 'popper'` translate string stays. In `SelectItem` (line 155) replace `outline-none` with the three focus-outline tokens.
  4. `components/ui/tooltip.tsx`. `TooltipContent` (line 40) becomes `'z-50 overflow-hidden rounded-md border bg-popover px-3 py-1.5 text-sm text-popover-foreground shadow-overlay pop'`.
  5. `components/ui/tabs.tsx`. `TabsList` (line 23): replace `bg-muted` with `border-b border-border`. `TabsTrigger` (line 41): delete `data-[state=active]:shadow-sm` and append `border-b-2 border-transparent data-[state=active]:border-foreground`.
  6. `components/layout/command-palette.tsx`. `ITEM_CLASS` (lines 68-73): append `'[&[data-active]]:outline-2 [&[data-active]]:-outline-offset-2 [&[data-active]]:outline-ring',` as a new argument of its `cn(…)` call after the `[&[data-active]]:bg-accent/70` line, and extend its doc comment (lines 63-67) with: "The highlighted item is outlined in ink (an outline survives forced colours); the accent fill is a secondary cue." `Command.Dialog` (lines 194-207): its `overlayClassName` becomes `"fixed inset-0 z-[100] bg-background/60 backdrop-blur-sm pop"` (the palette's backdrop enters like the dialog overlay of item 1), and the third argument of its `className` `cn(…)`, `'bg-popover/95 backdrop-blur-xl shadow-2xl shadow-primary/10 ring-1 ring-white/5'`, becomes `'overlay shadow-overlay pop'`. The prop is `className` (modern-cmdk passes it to Radix `Dialog.Content`); there is no `contentClassName` in this file. `Command.List` (line 218): delete ` scrollbar-thin`.
  7. `app/[locale]/layout.tsx`. Line 91, `<main id="main-content" className="vt-main-content">`, becomes `<main id="main-content">`. In the skip link (line 83) replace `focus-visible:shadow-lg` with `focus-visible:shadow-overlay` (a focused skip link floats above the page, so it is an overlay).
  8. `app/[locale]/settings/page.tsx` (lines 171-172) and `app/[locale]/worksheets/worksheets-page-client.tsx` (lines 397-398): each `AlertDialog.Overlay` `className` becomes `"fixed inset-0 z-50 bg-background/80 backdrop-blur-sm pop"`, and each `AlertDialog.Content` `className` becomes `"fixed left-1/2 top-1/2 z-50 grid w-full max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 border border-border bg-popover p-6 shadow-overlay rounded-xl pop"` (the inert `data-[state=…]:animate-*`, `fade-*-0`, `zoom-*-95` tokens out; these two files never had the native entry tokens).
  9. `app/[locale]/game-theory/page.tsx` line 339 becomes `className="space-y-1.5 max-h-[420px] overflow-y-auto pr-0.5"`. `components/calculator/history.tsx` line 106 becomes `className="h-56 overflow-auto pr-4"`.
  10. `components/ui/dialog.test.tsx`. Its four cases at lines 26-84 test the superseded native entry. Rename `'enters with native Tailwind transitions on content and overlay'` to `'enters through pop on content and overlay'` and the three `'… uses native entry transitions'` cases to `'… enters through pop'`. Change each of the five `expect(X?.className).toContain('starting:opacity-0');` (lines 37, 39, 55, 69, 82) to `expect(X?.className.split(' ')).toContain('pop');`, keeping `X` (`content` or `overlay`). Split into tokens because `toContain('pop')` on the class string would also match `bg-popover`. Keep every `not.toMatch(TAILWIND_ANIMATE_PLUGIN_CLASS)` line and the other cases unchanged.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/inert-classes.test.ts apps/web/components/ui/state-indicators.test.tsx apps/web/components/ui/dialog.test.tsx`
Expected: PASS (exit 0), 14 tests (8 new, 6 in `dialog.test.tsx`).

Run: `grep -rnE "(^|[^A-Za-z0-9_-])(animate-in|animate-out|fade-in-0|fade-out-0|zoom-in-95|zoom-out-95|scrollbar-thin|vt-main-content)([^A-Za-z0-9_-]|$)|(^|[^A-Za-z0-9_-])(slide-in-from-|slide-out-to-|scrollbar-thumb-|scrollbar-track-)|starting:opacity-0" apps/web/app apps/web/components --include=*.ts --include=*.tsx --include=*.css | grep -v '\.test\.'`
Expected: no output (exit 1 from grep).

- [ ] **Step 4: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web`
Expected: PASS (exit 0): the whole web project, because the primitives render inside many component and page tests. An existing test that asserted a deleted class is a test of the deleted look: report it to the controller instead of editing its assertion (`dialog.test.tsx` is the one this task edits, item 10).

Run: `pnpm.exe exec biome check --write <paths>`, then `pnpm.exe exec biome ci --error-on-warnings <paths>`, where `<paths>` is `apps/web/test/design/scan.ts apps/web/test/design/inert-classes.test.ts apps/web/components/ui/state-indicators.test.tsx apps/web/components/ui/dialog.test.tsx apps/web/components/ui/dialog.tsx apps/web/components/ui/dropdown-menu.tsx apps/web/components/ui/select.tsx apps/web/components/ui/tooltip.tsx apps/web/components/ui/tabs.tsx apps/web/components/layout/command-palette.tsx "apps/web/app/[locale]/layout.tsx" "apps/web/app/[locale]/settings/page.tsx" "apps/web/app/[locale]/worksheets/worksheets-page-client.tsx" "apps/web/app/[locale]/game-theory/page.tsx" apps/web/components/calculator/history.tsx`
Expected: exit 0, no diagnostics.

Run: `pnpm.exe --filter @nextcalc/web exec next typegen && pnpm.exe --filter @nextcalc/web exec tsc --noEmit`
Expected: exit 0 (tsc 7.1 exits 2 on a type error).

This task changes what every page with a menu, select, tooltip, tab or dialog renders, so it runs the signed-out e2e slice against a production build:

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`.

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task6 e2e/smoke.spec.ts e2e/accessibility.spec.ts e2e/navigation.spec.ts e2e/calculator.spec.ts e2e/settings.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0`, `chromium exit 0`, and `chromium expected N unexpected 0 flaky 0 skipped S duration Ds` with no `  FAIL` lines (`navigation.spec.ts` and `calculator.spec.ts` are among the specs that reach the palette, a dialog or tabs by role or shortcut; `accessibility.spec.ts` runs axe; `settings.spec.ts` covers the page whose alert dialog changes). A failure that names a class this task changed is a stop-and-report.

```bash
git add -- apps/web/test/design/scan.ts apps/web/test/design/inert-classes.test.ts apps/web/components/ui/state-indicators.test.tsx apps/web/components/ui/dialog.test.tsx apps/web/components/ui/dialog.tsx apps/web/components/ui/dropdown-menu.tsx apps/web/components/ui/select.tsx apps/web/components/ui/tooltip.tsx apps/web/components/ui/tabs.tsx apps/web/components/layout/command-palette.tsx apps/web/components/calculator/history.tsx ":(literal)apps/web/app/[locale]/layout.tsx" ":(literal)apps/web/app/[locale]/settings/page.tsx" ":(literal)apps/web/app/[locale]/worksheets/worksheets-page-client.tsx" ":(literal)apps/web/app/[locale]/game-theory/page.tsx"
git commit -F - <<'MSG'
feat(web): animate overlays through pop and outline state indicators in ink

Dialogs, alert dialogs, menus, selects, tooltips and the command palette
lose the inert animate-in class strings and the fix wave's native entry
transitions, and enter and exit through the pop utility, on paper-raised
with the overlay shadow. Highlighted menu, select and palette items get an
ink outline that survives forced colours; the active tab gets an ink
underline. The scrollbar-* and vt-main-content strings, which nothing
defined, are gone.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 7: Gradient text becomes solid ink (codemod)

**Files:**
- Create: `apps/web/scripts/codemods/class-tokens.mjs`, `apps/web/scripts/codemods/remove-gradient-text.mjs`, `apps/web/test/design/no-gradients.test.ts`
- Modify (sweep, 29 files): every non-test file under `apps/web/app` and `apps/web/components` that carries `bg-clip-text` after Task 2. Census: `git grep -l bg-clip-text -- apps/web/app apps/web/components ':!*.test.*' ':!*.css'` prints 29 (31 occurrences; 21 files under `app`, 8 under `components`; HEAD d80c34a on 2026-11-17, and Task 2 does not change it: its accent rewrite touches no `bg-clip-text` literal). The list, relative to `apps/web`: `app/[locale]/{algorithms/page,auth/signin/page,complex/page,formulas/page,fourier/page,game-theory/page,graphs-full/page,learn/[topic]/page,learn/learn-content,ml-algorithms/page,pde/3d/pde-3d-client,pde/page,practice/page,problems/number-theory/page,problems/problems-page-client,share/[code]/shared-calculation-view,solver/ode/page,stats/page,symbolic/symbolic-page-client,templates/page,units/page}.tsx`, `components/algorithms/{AStarVisualizer,DijkstraVisualizer,GraphTraversalVisualizer,MSTVisualizer}.tsx`, `components/calculator/{display,history}.tsx`, `components/layout/navigation.tsx`, `components/math/drill-mode.tsx`. The fix wave's `heading-gradient` class (18 uses in 9 files, 7 of them without `bg-clip-text`: `forum/page`, `matrix/page`, `not-found`, `page`, `plot/page`, `settings/page`, `solver/solver-content`) is Task 2's: its item 8 rewrites every use to `font-serif text-foreground` and its item 9 updates the four tests that pinned it, so Task 7 touches neither.
- Modify (by hand, inline-style gradient text the codemod cannot see): `apps/web/app/[locale]/profile/profile-client.tsx` (its `<h1>`; `complex/page.tsx` is in the sweep list already)

**Tier:** mechanical

**Interfaces:**
- Consumes: `sourceFiles`, `stringLiterals`, `classTokens`, `baseOf`, `lineOf`, `type SourceFile` (Task 6, `apps/web/test/design/scan.ts`); Task 2 item 8 has already rewritten every `heading-gradient` class to `font-serif text-foreground` (and item 5 deleted `@utility heading-gradient` from `app/globals.css`), so the `heading-gradient` case below is a guard that is green from the start.
- Produces (used by Tasks 8 and 10, which append to the same test and reuse the helper module): `apps/web/test/design/no-gradients.test.ts` with a module-level `FILES` (all `.ts`, `.tsx`, `.css` under `app` and `components`, tests excluded) and `hits(pattern: RegExp, files?: readonly SourceFile[]): string[]`; `apps/web/scripts/codemods/class-tokens.mjs` exports `WEB_ROOT`, `DRY_RUN: boolean` (true when the command line carries `--dry-run`), `codeFiles(dirs: string[], skip?: Set<string>): string[]`, `baseOf(token: string): string`, `rewriteLiterals(source: string, edit: (tokens: string[], context: { source: string; start: number }) => { drop: Set<number>; add: string[] } | null): string | null`.

Spec 6.2, codemod rules (`bg-clip-text`): "In each file, a class string containing `bg-clip-text` and `text-transparent` loses `bg-gradient-to-*`, `bg-linear-*`, `from-*`, `via-*`, `to-*`, `bg-clip-text`, `text-transparent` and `animate-gradient`; it gains `text-foreground`; an `h1` or `h2` also gains `font-serif`. The codemod is a script in the PR (`scripts/codemods/remove-gradient-text.mjs`), run once, its output reviewed, and the script deleted in the same PR." The script lives under `apps/web/scripts/codemods/` (the package that owns the files; `apps/web/tsconfig.json` includes only `.ts`/`.tsx`, so `tsc` never sees the `.mjs`) and is deleted in Task 17, so it is in the branch's history for review. Matching is per token after the variant prefix, so `dark:from-blue-400` goes too.

Two tree facts the spec predates (both measured on 2026-11-17): (1) The fix wave replaced many gradient headings with `@utility heading-gradient` (a theme gradient clipped to the text). It is gradient text under another name; Task 2 retires it (utility, tokens, the 18 class uses and the four tests that pinned them), so this codemod sees no `heading-gradient` and handles `bg-clip-text` only. The home H1 is one of Task 2's sites and keeps `animate-gradient bg-[length:200%_auto] drop-shadow-[…]` until Task 9. (2) Headings are also written as Motion elements (`<m.h2` in `solver/solver-content.tsx`), so "an `h1` or `h2`" matches `<h1`, `<h2`, `<m.h1`, `<m.h2`, `<motion.h1`, `<motion.h2`. The gradient sizing tokens `bg-[length:…]` and `bg-[position:…]` (the nav brand's hover sweep) die with the gradient they sized. The result is ink on paper, the 5.2 row Task 1's contrast test pins: 16.54:1 light and 15.54:1 dark by `apps/web/test/wcag-contrast.ts` (16.59 and 15.57 in the spec arithmetic of `test/design/colour-math.ts`; Task 1's test is the contract and asserts the floor in both), which closes design-system-ux-03 and the wave C follow-up "h1 gradient text (bg-clip-text) is dark-only on units/symbolic" (`later/waveC-followups.md`, Web). The other wave C contrast debt, the 33 `components/` files with dark-only palette text, is not gradient text and is not closed here (see Task 14's raw-colour ratchet).

- [ ] **Step 1: Pre-flight.** Run `git status --porcelain -- apps/web/app apps/web/components`.
Expected: no output (the tree was clean at Task 1 and Tasks 2-6 committed). If a file of the sweep list above is listed, stop and report it (Global Constraints, dirty-file rule).

- [ ] **Step 2: Failing test.** Create `apps/web/test/design/no-gradients.test.ts`:

```ts
/**
 * No gradient text, no shadows outside the overlay files, no glow or
 * decorative loops, no glass on content (spec 5.1, 5.8, 5.9 step 1, 6.2).
 * Tasks 8 and 10 append their blocks below.
 */
import { describe, expect, it } from 'vitest';
import { baseOf, classTokens, lineOf, type SourceFile, sourceFiles, stringLiterals } from './scan';

const FILES = sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css']);

function hits(pattern: RegExp, files: readonly SourceFile[] = FILES): string[] {
  return files.flatMap((file) =>
    [...file.text.matchAll(pattern)].map((m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`),
  );
}

describe('gradient text (spec 5.8, 6.2)', () => {
  it('bg-clip-text appears nowhere in app/ or components/', () => {
    expect(hits(/bg-clip-text/g)).toEqual([]);
  });

  it('the heading-gradient utility stays retired (Task 2)', () => {
    expect(hits(/heading-gradient/g)).toEqual([]);
  });

  it('no inline style clips a background to the text', () => {
    expect(hits(/backgroundClip|WebkitBackgroundClip/g)).toEqual([]);
  });

  it('no class string combines a gradient background with text-transparent', () => {
    const found = FILES.flatMap((file) =>
      stringLiterals(file.text)
        .filter((literal) => {
          const bases = classTokens(literal.body).map(baseOf);
          return (
            bases.includes('text-transparent') &&
            bases.some((b) => b.startsWith('bg-gradient-to-') || b.startsWith('bg-linear-to-'))
          );
        })
        .map((literal) => `${file.rel}:${lineOf(file.text, literal.start)}`),
    );
    expect(found).toEqual([]);
  });
});
```

Run (from the repository root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/no-gradients.test.ts`
Expected: FAIL (exit 1): 3 failed, 1 passed. The `heading-gradient` case passes (a guard kept on purpose: Task 2 retired the class, and this case keeps it out). The `bg-clip-text` case lists 31 hits in 29 files, the inline-clip case 8 hits at `app/[locale]/complex/page.tsx:144,145,425,426,507,508` and `app/[locale]/profile/profile-client.tsx:481,482` (`backgroundClip` and `WebkitBackgroundClip` in the `style` of the three `<h2>` that open at complex lines 139, 420 and 502 and of the `<h1>` that opens at profile line 477), and the literal case 28 class strings that pair `text-transparent` with `bg-linear-to-*` (every `bg-clip-text` literal except the three whose gradient sits in an inline `style`: `complex/page.tsx:92`, `problems/problems-page-client.tsx:209`, `stats/page.tsx:69`).

- [ ] **Step 3: The shared codemod helper.** Create `apps/web/scripts/codemods/class-tokens.mjs`:

```js
// Shared helpers for the run-once S2 codemods (spec 6.2). Deleted with them in
// Task 17 of the S2 plan. No backslash escapes: whitespace comes from char codes.
import { readdirSync } from 'node:fs';
import path from 'node:path';

const NL = String.fromCharCode(10);
const BACKSLASH = String.fromCharCode(92);
const WHITESPACE = new Set([' ', String.fromCharCode(9), NL, String.fromCharCode(13)]);

export const WEB_ROOT = path.resolve(import.meta.dirname, '..', '..');

/** `--dry-run` on the command line: report what would change, write nothing. */
export const DRY_RUN = process.argv.includes('--dry-run');

/** .ts and .tsx files (tests excluded) under apps/web-relative dirs, as POSIX paths relative to apps/web. */
export function codeFiles(dirs, skip = new Set()) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.next') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const isCode = entry.name.endsWith('.ts') || entry.name.endsWith('.tsx');
      if (isCode === false || entry.name.includes('.test.')) continue;
      const rel = path.relative(WEB_ROOT, full).split(path.sep).join('/');
      if (skip.has(rel) === false) out.push(rel);
    }
  };
  for (const dir of dirs) walk(path.join(WEB_ROOT, dir));
  return out.sort();
}

/** The utility after the last variant colon outside brackets. */
export function baseOf(token) {
  let depth = 0;
  let cut = -1;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === '[') depth++;
    else if (ch === ']') depth--;
    else if (ch === ':' && depth === 0) cut = i;
  }
  return token.slice(cut + 1);
}

function rewriteBody(body, edit) {
  const runs = [];
  for (const ch of body) {
    const ws = WHITESPACE.has(ch);
    const tail = runs.at(-1);
    if (tail !== undefined && tail.ws === ws) tail.text += ch;
    else runs.push({ ws, text: ch });
  }
  const tokens = runs.filter((run) => run.ws === false).map((run) => run.text);
  const result = edit(tokens);
  if (result === null) return body;
  let out = '';
  let separator = '';
  let index = 0;
  let wrote = false;
  runs.forEach((run, position) => {
    if (run.ws) {
      if (position === 0) out += run.text;
      else separator = run.text;
      return;
    }
    if (result.drop.has(index) === false) {
      out += (wrote ? separator : '') + run.text;
      wrote = true;
    }
    index++;
  });
  for (const token of result.add) {
    out += (wrote ? ' ' : '') + token;
    wrote = true;
  }
  const last = runs.at(-1);
  if (last?.ws && runs.length > 1) out += last.text;
  return out;
}

/**
 * Applies `edit` to the class tokens of every string literal and of every
 * static chunk of a template literal (the text between the backticks and the
 * `${…}` holes; the holes are scanned as code, so nested strings and
 * templates are visited too). Comments are skipped. A double-quoted JSX
 * attribute value (`="…"`) may span lines; any other quoted string ends at
 * its line. `edit(tokens, { source, start })` returns null to leave the
 * literal alone, or `{ drop: Set<index>, add: string[] }`. Returns the new
 * source, or null when nothing changed. Kept tokens keep their spacing.
 */
export function rewriteLiterals(source, edit) {
  const changes = [];
  // A slash after one of these (or after `return`) opens a regular expression literal,
  // whose quotes and backticks are not strings. A slash after `<` closes a JSX tag.
  const regexCanStart = (i) => {
    let k = i - 1;
    while (k >= 0 && WHITESPACE.has(source[k])) k--;
    return k < 0 || '(,=:[!&|?{};'.includes(source[k]) || source.slice(k - 5, k + 1) === 'return';
  };
  // Returns the index after a regex literal's closing slash, or after the opening slash if none.
  const regexEnd = (i) => {
    let inClass = false;
    for (let j = i + 1; j < source.length && source[j] !== NL; j++) {
      if (source[j] === BACKSLASH) j++;
      else if (source[j] === '[') inClass = true;
      else if (source[j] === ']') inClass = false;
      else if (source[j] === '/' && inClass === false) return j + 1;
    }
    return i + 1;
  };
  const visit = (from, to) => {
    const body = source.slice(from, to);
    const next = rewriteBody(body, (tokens) => edit(tokens, { source, start: from - 1 }));
    if (next !== body) changes.push({ from, to, next });
  };
  // Scans code from `i`; inside a template hole (`hole`) stops after the closing brace.
  const code = (i, hole) => {
    let depth = 0;
    while (i < source.length) {
      const ch = source[i];
      const after = source[i + 1];
      if (ch === '/' && after === '/') {
        const end = source.indexOf(NL, i);
        i = end === -1 ? source.length : end;
      } else if (ch === '/' && after === '*') {
        const end = source.indexOf('*/', i + 2);
        i = end === -1 ? source.length : end + 2;
      } else if (ch === '/' && regexCanStart(i)) {
        i = regexEnd(i);
      } else if (ch === "'" || ch === '"') {
        const multiline = ch === '"' && source[i - 1] === '=';
        let j = i + 1;
        while (j < source.length && source[j] !== ch && (multiline || source[j] !== NL)) {
          j += source[j] === BACKSLASH ? 2 : 1;
        }
        if (source[j] === ch) visit(i + 1, j);
        i = j + 1;
      } else if (ch === '`') {
        i = template(i + 1);
      } else if (hole && ch === '{') {
        depth++;
        i++;
      } else if (hole && ch === '}') {
        if (depth === 0) return i + 1;
        depth--;
        i++;
      } else {
        i++;
      }
    }
    return i;
  };
  // Scans a template literal whose body starts at `i`; returns the index after its closing backtick.
  const template = (i) => {
    let chunk = i;
    while (i < source.length) {
      if (source[i] === BACKSLASH) {
        i += 2;
      } else if (source[i] === '`') {
        visit(chunk, i);
        return i + 1;
      } else if (source[i] === '$' && source[i + 1] === '{') {
        visit(chunk, i);
        i = code(i + 2, true);
        chunk = i;
      } else {
        i++;
      }
    }
    return i;
  };
  code(0, false);
  if (changes.length === 0) return null;
  let out = '';
  let last = 0;
  for (const change of changes) {
    out += source.slice(last, change.from) + change.next;
    last = change.to;
  }
  return out + source.slice(last);
}
```

- [ ] **Step 4: The gradient-text codemod.** Create `apps/web/scripts/codemods/remove-gradient-text.mjs`:

```js
// Run once (spec 6.2, codemod rules for bg-clip-text), review the diff, and
// delete in Task 17 of the S2 plan. Prints "changed <path>" per file it rewrites
// (with --dry-run: per file it would rewrite, writing nothing) and
// "manual <path>" for files that still contain bg-clip-text afterwards. The fix
// wave's heading-gradient class was retired by Task 2 of the S2 plan.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

const ALWAYS_DROP = new Set(['animate-gradient']);
// Gradient sizing and position (the hover sweep on the nav brand) die with the gradient.
const ALWAYS_DROP_PREFIX = ['bg-[length:', 'bg-[position:'];
const CLIP_DROP_EXACT = new Set(['bg-clip-text', 'text-transparent']);
const CLIP_DROP_PREFIX = ['bg-gradient-to-', 'bg-linear-', 'from-', 'via-', 'to-'];

function inHeading(source, start) {
  const open = source.lastIndexOf('<', start);
  // <h1>, <h2> and the Motion forms <m.h2> and <motion.h1>.
  return /^<(?:(?:m|motion)[.])?h[12](?![A-Za-z0-9])/.test(source.slice(open, open + 16));
}

const styled = [];

function edit(tokens, { source, start }) {
  const bases = tokens.map(baseOf);
  const clip = bases.includes('bg-clip-text') && bases.includes('text-transparent');
  if (clip === false) return null;
  const drop = new Set();
  bases.forEach((base, k) => {
    if (ALWAYS_DROP.has(base) || ALWAYS_DROP_PREFIX.some((p) => base.startsWith(p))) drop.add(k);
    if (clip && (CLIP_DROP_EXACT.has(base) || CLIP_DROP_PREFIX.some((p) => base.startsWith(p)))) {
      drop.add(k);
    }
  });
  // The three gradients painted through an inline style on 2026-11-17 (complex, problems, stats).
  const tagEnd = source.indexOf('>', start);
  if (source.slice(start, tagEnd).includes('backgroundImage')) styled.push(start);
  const kept = tokens.filter((_token, k) => drop.has(k) === false);
  const add = [];
  if (kept.includes('text-foreground') === false) add.push('text-foreground');
  if (inHeading(source, start) && kept.includes('font-serif') === false) add.push('font-serif');
  return { drop, add };
}

for (const rel of codeFiles(['app', 'components'])) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  styled.length = 0;
  if (source.includes('bg-clip-text') === false) continue;
  const next = rewriteLiterals(source, edit);
  if (next !== null) {
    if (DRY_RUN === false) writeFileSync(file, next);
    console.log(`changed ${rel}`);
  }
  for (const start of styled) {
    const line = source.slice(0, start).split(String.fromCharCode(10)).length;
    console.log(`style ${rel}:${line}`);
  }
  const after = next ?? source;
  if (after.includes('bg-clip-text')) {
    console.log(`manual ${rel}`);
    process.exitCode = 1;
  }
}
```

- [ ] **Step 5: Dry run, run once, review.** From the repository root:

Run: `node apps/web/scripts/codemods/remove-gradient-text.mjs --dry-run; echo "exit=$?"; git status --porcelain -- apps/web/app apps/web/components`
Expected: 29 `changed` lines (the sweep list above) and 3 `style` lines, `style app/[locale]/complex/page.tsx:92`, `style app/[locale]/problems/problems-page-client.tsx:209`, `style app/[locale]/stats/page.tsx:69`; no `manual` line; `exit=0`; `git status` prints nothing (the dry run wrote no file). A different count means the tree moved: stop and report the difference.

Run: `node apps/web/scripts/codemods/remove-gradient-text.mjs > .claude/run/2026-11-16/logs/s2-gradient-text.txt; echo "exit=$?"; grep -c '^changed' .claude/run/2026-11-16/logs/s2-gradient-text.txt`
Expected: `exit=0`, then `29`.

Review every changed literal with `git diff -- apps/web/app apps/web/components` (29 files, one line changed per rewritten literal), then make the hand edits the script cannot:
  1. The three `style` lines: on each element (the `<h1>` in `complex/page.tsx` and `stats/page.tsx`, the `<span>` in `problems/problems-page-client.tsx`), delete the whole `style={{ backgroundImage: 'linear-gradient(…)' }}` prop. It painted the gradient that `bg-clip-text` clipped; left alone it paints a gradient box behind the now-solid text.
  2. Gradient text whose element is a `<span>` inside a heading: add `font-serif` to the heading's class string. On 2026-11-17 these are the `<h1>` at `app/[locale]/learn/[topic]/page.tsx:145`, `app/[locale]/learn/learn-content.tsx:378`, `app/[locale]/practice/page.tsx:516`, `app/[locale]/problems/number-theory/page.tsx:3526`, `app/[locale]/problems/problems-page-client.tsx:207`, `components/math/drill-mode.tsx:529` (six headings; the matrix page's `<h2 id="eigen-section-heading">`, whose span carried `heading-gradient`, already got `font-serif` on that span from Task 2).
  3. `components/layout/navigation.tsx`, the brand `<span className="hidden font-bold sm:inline-block transition-all duration-500 text-foreground">`: delete `transition-all duration-500`; they served only the gradient's hover sweep, which is gone.
  4. Gradient text set entirely in an inline style (`background: 'linear-gradient(…)'`, `backgroundClip: 'text'`, `WebkitBackgroundClip: 'text'`, `color: 'transparent'`), which the class codemod cannot see: the `<h2>` at `app/[locale]/complex/page.tsx:139`, `:420` and `:502` and the `<h1>` at `app/[locale]/profile/profile-client.tsx:477`. Delete each `style={{ … }}` prop and append `text-foreground font-serif` to the element's `className`.
  No test is edited in this task: the four tests that pinned the `heading-gradient` look were moved to `font-serif`/`text-foreground` by Task 2 item 9. A test that fails because it asserted a gradient class is a stop-and-report. After Task 2, `git grep -nE "heading-gradient|bg-clip-text" -- 'apps/web/*.test.ts' 'apps/web/*.test.tsx'` prints one line, `app/[locale]/settings/page.theme.test.tsx:113`, whose `not.toMatch(/from-violet-|via-indigo-|to-sky-|bg-clip-text/)` is a guard that stays green.

Then format the changed files: `mapfile -t CHANGED < <(sed -n 's|^changed |apps/web/|p' .claude/run/2026-11-16/logs/s2-gradient-text.txt); pnpm.exe exec biome check --write "${CHANGED[@]}"`
Expected: exit 0.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/no-gradients.test.ts`
Expected: PASS (exit 0), 4 passed.

- [ ] **Step 6: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web`
Expected: PASS (exit 0).

Run: `pnpm.exe exec biome check --write apps/web/scripts/codemods apps/web/test/design "apps/web/app/[locale]/profile/profile-client.tsx"`, then `mapfile -t CHANGED < <(sed -n 's|^changed |apps/web/|p' .claude/run/2026-11-16/logs/s2-gradient-text.txt); pnpm.exe exec biome check --error-on-warnings apps/web/scripts/codemods apps/web/test/design "apps/web/app/[locale]/profile/profile-client.tsx" "${CHANGED[@]}"` (shell arrays do not survive between steps, so `CHANGED` is read again from the log)
Expected: exit 0, no diagnostics.

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0 (the package's `typecheck` script is `next typegen && tsc --noEmit`; tsc 7.1 exits 2 on a type error).

Headings render on most pages, so this task runs the signed-out e2e slice against a production build:

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`.

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task7 e2e/smoke.spec.ts e2e/accessibility.spec.ts e2e/titles.spec.ts e2e/solver.spec.ts e2e/matrix.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0`, `chromium exit 0`, and `chromium expected N unexpected 0 flaky 0 skipped S duration Ds` with no `  FAIL` lines (failures would be listed in `.claude/run/2026-11-16/e2e/s2-task7/chromium-failures.txt`). A failure that names a heading class is a stop-and-report.

Stage the scripts, the test, the hand-edited profile page and every `changed` file from the log (the hand edits to `changed` files are already in those files):

```bash
git add -- apps/web/scripts/codemods/class-tokens.mjs apps/web/scripts/codemods/remove-gradient-text.mjs apps/web/test/design/no-gradients.test.ts ":(literal)apps/web/app/[locale]/profile/profile-client.tsx"
while IFS= read -r p; do git add -- "$p"; done < <(sed -n 's|^changed |:(literal)apps/web/|p' .claude/run/2026-11-16/logs/s2-gradient-text.txt)
git status --porcelain -- apps/web
git commit -F - <<'MSG'
refactor(web): replace gradient text with solid ink (codemod)

scripts/codemods/remove-gradient-text.mjs strips the gradient, bg-clip-text,
text-transparent and gradient sizing tokens from every class string that
carried gradient text (29 files), adds text-foreground, and adds font-serif
on h1 and h2. Run once; the script is deleted at the end of S2.
By hand: the three inline backgroundImage gradients (complex, problems,
stats), the four inline-style gradient headings (complex, profile),
font-serif on six headings that wrapped a gradient span, and the nav
brand's sweep transition. Closes design-system-ux-03.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```
Expected: before the commit, `git status --porcelain -- apps/web` lists only staged (`M ` or `A `) entries, none with a second-column `M` and no `??`.

---

## Task 8: Shadows only on overlays (codemod)

**Files:**
- Create: `apps/web/scripts/codemods/remove-shadows.mjs`
- Modify: `apps/web/test/design/no-gradients.test.ts` (append one `describe`); sweep: every non-test `.ts`/`.tsx` file under `apps/web/app` and `apps/web/components` outside the five overlay files that carries `hover:shadow-*` or the sized shadows (`shadow`, `shadow-2xs`, `shadow-xs`, `shadow-(sm|md|lg|xl|2xl)`). Census command: `git grep -lP '(?<![A-Za-z0-9_-])shadow-(?:sm|md|lg|xl|2xl)(?![A-Za-z0-9_-])|hover:shadow-' -- apps/web/app apps/web/components ':!*.test.*' ':!apps/web/components/ui/dialog.tsx' ':!apps/web/components/ui/dropdown-menu.tsx' ':!apps/web/components/ui/select.tsx' ':!apps/web/components/ui/tooltip.tsx' ':!apps/web/components/layout/command-palette.tsx'`. On 2026-11-17 (before Tasks 5 and 6) it prints 63 files (153 matching lines; spec 5.9 counted 161 occurrences in 64 files on 2026-11-16). Tasks 5 and 6 clear five of them (`components/ui/{card,button,tabs}.tsx`, `app/[locale]/layout.tsx`, `app/[locale]/settings/page.tsx`) and one line of `worksheets/worksheets-page-client.tsx` (its AlertDialog becomes `shadow-overlay`), so at this task the census prints 58 files with 84 `hover:shadow-` and 119 sized-shadow matches, and the codemod changes 60 files (the 58 plus `app/[locale]/learn/learn-content.tsx` and `components/algorithms/ZKPComputeVisualizer.tsx`, whose only shadow token is an orphaned `transition-shadow`). These counts were measured by running the Step 3 script, before its arbitrary-shadow rule was added, on a scratch copy of `apps/web/{app,components}` after Task 7's codemod and Tasks 5-6's shadow edits. The arbitrary-shadow rule (ruling 14, acceptance 3: every `shadow-[…]` token, any variant) adds 12 files whose only shadow is arbitrary and not behind `hover:`: `app/[locale]/chaos/page.tsx`, `app/[locale]/settings/page.tsx` (Task 6 leaves its six `shadow-[…]` lines), `components/forum/{post-form,upvote-button,user-profile-card}.tsx`, `components/plot/variable-sliders.tsx`, `components/plots/{AxisLabels,PlotAnalysisPanel,PlotContainer,PolarAnalysisPanel,PolarAxisLabels}.tsx`, `components/plots/regression/DataRegressionTab.tsx`, so the codemod changes 72 files. Arbitrary census: `git grep -nP '(?<![A-Za-z0-9_-])shadow-[[]' -- apps/web/app apps/web/components ':!*.test.*'` with the five overlay exclusions above prints 112 lines in 29 files (138 tokens, 36 of them behind `hover:`; 102 tokens in 27 files without it, 46 of those zero-offset glows `shadow-[0_0_…]`) at HEAD d80c34a (2026-11-17); Tasks 1-7 change none of them. The 72 was confirmed by a real dry run of the Step 3 script (arbitrary rule included) on a scratch export of d80c34a after Tasks 2 and 5-7 (`scratch-run-r3.md`, `log-r3.md`: 72 `changed`, 4 `review`); a different count is a stop-and-report (Global Constraints, Codemods).
- Modify (by hand, Step 4 (a) and (b)): `apps/web/components/algorithms/AlgorithmPage.tsx`, `apps/web/components/calculator/stats-panel.tsx`, `apps/web/components/profile/activity-calendar.tsx`, `apps/web/app/[locale]/graphs-full/page.tsx` (each floating `bg-popover` tooltip or menu gets `shadow-overlay`), `apps/web/app/[locale]/plot/page.tsx` (PresetChip: active ring becomes a border, `hover:border-transparent` and the dead `accentGradient` prop go), `apps/web/components/plots/regression/RegressionModelInput.tsx` (`hover:border-transparent` goes), `apps/web/components/algorithms/AlgorithmCard.tsx` (the emptied `shadow` field, its type member and `styles.shadow`), `apps/web/components/ui/toggle-group.tsx` (Step 4 (a3): the selected item's ink border), `apps/web/app/[locale]/learn/[topic]/page.tsx` and `apps/web/app/[locale]/problems/[id]/page.tsx` (link cards whose only hover was a shadow get `hover:bg-accent` and a focus outline); all ten are also in the codemod's `changed` list.
- Modify (by hand, inline `boxShadow`/`box-shadow` styles, ruling 14; Step 4 (d) gives each edit): 23 files, 60 lines (the 59 `boxShadow` lines below plus `apps/web/app/global-error.tsx`, line 37, a `box-shadow` declaration in its inline `<style>` string). Census command: `git grep -n boxShadow -- apps/web/app apps/web/components ':!*.test.*'` prints 59 lines in 22 files on 2026-11-17 (HEAD d80c34a; Tasks 1-7 change none of these lines, though Task 7's hand edits shift line numbers in `complex/page.tsx`, so locate each by its content). Under `apps/web/app/[locale]/`: `algorithms/zero-knowledge/zero-knowledge-content.tsx` (1), `complex/page.tsx` (8), `ml-algorithms/page.tsx` (8), `opengraph-image.tsx` (1), `page.tsx` (1), `practice/page.tsx` (7), `problems/problems-page-client.tsx` (2), `solver/solver-content.tsx` (2), `stats/page.tsx` (1), `symbolic/symbolic-page-client.tsx` (3), `units/page.tsx` (1); under `apps/web/components/`: `algorithms/{MetaLearningPlayground,PageRankExplorer}.tsx` (1 each), `algorithms/{QuantumSimulator,TransformerVisualizer}.tsx` (4 each), `chaos/{bifurcation-diagram-renderer,logistic-map-renderer}.tsx` (2 each), `fourier/{frequency-spectrum-renderer,time-domain-renderer}.tsx` (3 each), `layout/theme-toggle.tsx` (1), `math/taylor-series-visualizer.tsx` (1), `plots/Annotations.tsx` (2).

**Tier:** mechanical

**Interfaces:**
- Consumes: `FILES`, `hits` (Task 7, same test module); `codeFiles`, `baseOf`, `DRY_RUN`, `rewriteLiterals`, `WEB_ROOT` (Task 7, `class-tokens.mjs`); `shadow-overlay` (Task 4); the shadow edits of Tasks 5 (Card, Button) and 6 (tabs, overlays, the two AlertDialogs, the skip link).
- Produces: the invariant "no `hover:shadow-`, none of the sized shadows (`shadow`, `shadow-2xs`, `shadow-xs`, `shadow-(sm|md|lg|xl|2xl)`), no arbitrary `shadow-[…]` and no inline `boxShadow`/`box-shadow` (outside `.css`) outside `components/ui/{dialog,dropdown-menu,select,tooltip}.tsx` and `components/layout/command-palette.tsx`" (acceptance 6, last clause; acceptance 3 "zero glow shadows" for inline styles, ruling 14). For Task 9: the home bento's hover-glow `<div>` (the page's only `boxShadow`) is already gone; `const glow`, the `'--_glow'` style and `glowColor` stay for Task 9.

Ruling 14 (inline glow shadows): the class codemod cannot see a shadow written as a `style` property, so Step 4 (d) deletes all 59 inline `boxShadow` lines and the one `box-shadow` declaration in `app/global-error.tsx` by listed hand edits (a script that deletes object properties across conditional values, Motion `whileHover` objects and imperative `style.boxShadow =` writes is not safe), and the test asserts none remains outside the five overlay files. Shadows drawn on a drawing surface are not CSS shadows and are out of scope: canvas 2D `shadowBlur`/`shadowColor` (in `graphs-full/page.tsx`, `solver/ode/page.tsx`, `MetaLearningPlayground.tsx`, `TransformerVisualizer.tsx`, `UnifiedGraphRenderer.tsx`, the two chaos and the two fourier renderers) and WebGL output stay; so does `textShadow`, which is not `boxShadow`. (The `filter: drop-shadow(…)` values on SVG nodes in `graphs-full/page.tsx` that this paragraph once kept are glows: ruling 74 deleted them in the S2 fix wave with the other SVG filter glows.)

Spec 6.2, codemod rules (shadows): "Outside the five overlay files of 5.9 step 1, a class string loses every `hover:shadow-*` and the sized shadows (`shadow`, `shadow-2xs`, `shadow-xs`, `shadow-(sm|md|lg|xl|2xl)`) token, and any `transition-*` and `duration-*` tokens that only served the shadow. The script (`scripts/codemods/remove-shadows.mjs`) follows the same run-review-delete rule. Its output is reviewed by a person for elements that are overlays (popovers, tooltips, the scrolled nav), which get `shadow-overlay` by hand." The script drops, per literal: sized shadow tokens with any variant and any `/NN` opacity; every shadow token behind a `hover:` variant (including `group-hover:` and arbitrary `hover:shadow-[…]` glows); every arbitrary `shadow-[…]` token under any variant or none (ruling 14: acceptance 3's "zero glow shadows" covers the zero-offset glows `shadow-[0_0_…]` and the arbitrary elevations alike); `transition-shadow`; and, only in a literal where it dropped a sized or arbitrary shadow, the now-orphaned shadow colour tokens (`shadow-primary/10`, `shadow-blue-500/40`, and the theme's `shadow-calculator-equals/30`-style keys in `components/calculator/keyboard.tsx`, whose `--color-calculator-*` names a palette-only pattern would miss). It leaves `transition-all` and `duration-*` alone, because a script cannot tell whether they serve only the shadow; the review step does.

- [ ] **Step 1: Pre-flight.** Run `git status --porcelain -- apps/web/app apps/web/components`, then the census command above piped to `wc -l`.
Expected: no output from `git status` (Tasks 1-7 committed their files; Global Constraints, dirty-file rule), then `58`. A different count means the tree moved: record the number; Step 4's `changed` count moves with it.

Run: `git grep -n boxShadow -- apps/web/app apps/web/components ':!*.test.*' | wc -l; git grep -l boxShadow -- apps/web/app apps/web/components ':!*.test.*' | wc -l`
Expected: `59`, then `22` (the Files list). A different count means the tree moved: stop and report it, since Step 4 (d) lists each line.

Run: `git grep -n box-shadow -- apps/web/app apps/web/components ':!*.css' ':!*.test.*'`
Expected: 3 lines: `app/[locale]/plot/page.tsx:459` (a comment Step 4 (b) deletes), `app/global-error.tsx:37` (Step 4 (d) item 20) and `components/algorithms/TransformerVisualizer.tsx:844` (`transition-[box-shadow,border-color]`, Step 4 (d) item 14).

Run: `git grep -oP '(?<![A-Za-z0-9_-])shadow-[[]' -- apps/web/app apps/web/components ':!*.test.*' ':!apps/web/components/ui/dialog.tsx' ':!apps/web/components/ui/dropdown-menu.tsx' ':!apps/web/components/ui/select.tsx' ':!apps/web/components/ui/tooltip.tsx' ':!apps/web/components/layout/command-palette.tsx' | wc -l`
Expected: `138` (the arbitrary census of the Files list).

- [ ] **Step 2: Failing test.** Append to `apps/web/test/design/no-gradients.test.ts`:

```ts
const OVERLAY_FILES = new Set([
  'components/ui/dialog.tsx',
  'components/ui/dropdown-menu.tsx',
  'components/ui/select.tsx',
  'components/ui/tooltip.tsx',
  'components/layout/command-palette.tsx',
]);
const OUTSIDE_OVERLAYS = FILES.filter((file) => OVERLAY_FILES.has(file.rel) === false);

describe('shadows only on overlays (spec 5.9 step 1)', () => {
  it('no hover:shadow- outside the five overlay files', () => {
    expect(hits(/hover:shadow-/g, OUTSIDE_OVERLAYS)).toEqual([]);
  });

  // The bare `shadow` utility and shadow-2xs / shadow-xs compile to a box-shadow too (ruling 61).
  it('no sized shadow (shadow, shadow-2xs … shadow-2xl) outside the five overlay files', () => {
    expect(
      hits(
        /(?<![A-Za-z0-9_-])shadow(?:-(?:2xs|xs|sm|md|lg|xl|2xl))?(?![A-Za-z0-9_[-])/g,
        OUTSIDE_OVERLAYS,
      ),
    ).toEqual([]);
  });

  // Ruling 14, acceptance 3: arbitrary glows and elevations (shadow-[0_0_…], any variant).
  it('no arbitrary shadow-[…] outside the five overlay files', () => {
    expect(hits(/(?<![A-Za-z0-9_-])shadow-[[]/g, OUTSIDE_OVERLAYS)).toEqual([]);
  });

  // Ruling 14: inline glow and elevation shadows go too. Canvas shadowBlur and WebGL are
  // not CSS and are out of scope (ruling 14); SVG and CSS filter glows are not (ruling 74).
  // .css is excluded here: globals.css keeps box-shadow in transition-property lists.
  it('no inline boxShadow or box-shadow outside the five overlay files', () => {
    const CODE = OUTSIDE_OVERLAYS.filter((file) => file.rel.endsWith('.css') === false);
    expect(hits(/boxShadow|box-shadow/g, CODE)).toEqual([]);
  });
});
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/no-gradients.test.ts`
Expected: FAIL (exit 1): 4 failed, 4 passed. The `hover:shadow-` case lists 84 hits and the sized case 119 (58 files; the counts of Step 1's census); the arbitrary case lists 138 hits in 29 files (36 of them behind `hover:`, which the hover case lists too); the inline case lists 62 hits in 24 files (59 `boxShadow` plus Step 1's three `box-shadow` lines); the gradient block stays green.

- [ ] **Step 3: The shadow codemod.** Create `apps/web/scripts/codemods/remove-shadows.mjs`:

```js
// Run once (spec 6.2, codemod rules for shadows), review the diff, and delete
// in Task 17 of the S2 plan. Drops sized, hover and arbitrary (shadow-[…])
// shadows, transition-shadow and orphaned shadow colours outside the five
// overlay files. Prints "changed <path>" per rewritten file (with
// --dry-run: per file it would rewrite, writing nothing) and "review <path>:<line>"
// for each changed literal that positions its element
// (fixed or absolute with a z-index), so a person can decide whether it is an
// overlay that should get shadow-overlay.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

const OVERLAY_FILES = new Set([
  'components/ui/dialog.tsx',
  'components/ui/dropdown-menu.tsx',
  'components/ui/select.tsx',
  'components/ui/tooltip.tsx',
  'components/layout/command-palette.tsx',
]);
const SIZES = new Set(['shadow-sm', 'shadow-md', 'shadow-lg', 'shadow-xl', 'shadow-2xl']);
const COLOUR =
  /^shadow-(?:primary|secondary|accent|destructive|foreground|background|black|white|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|calculator-[a-z]+)(?:-[0-9]{2,3})?(?:[/][0-9]+)?$/;

function lineAt(source, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

for (const rel of codeFiles(['app', 'components'], OVERLAY_FILES)) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  const reviews = [];
  const next = rewriteLiterals(source, (tokens, { start }) => {
    const bases = tokens.map(baseOf);
    const drop = new Set();
    let droppedSized = false;
    bases.forEach((base, k) => {
      const variants = tokens[k].slice(0, tokens[k].length - base.length);
      const sized = SIZES.has(base.split('/')[0]) || base.startsWith('shadow-[');
      if (sized) droppedSized = true;
      if (
        sized ||
        (base.startsWith('shadow-') && variants.includes('hover:')) ||
        base === 'transition-shadow'
      ) {
        drop.add(k);
      }
    });
    if (droppedSized) {
      bases.forEach((base, k) => {
        if (COLOUR.test(base)) drop.add(k);
      });
    }
    if (drop.size === 0) return null;
    const positioned =
      bases.some((b) => b === 'fixed' || b === 'absolute') && bases.some((b) => b.startsWith('z-'));
    if (positioned) reviews.push(lineAt(source, start));
    return { drop, add: [] };
  });
  if (next === null) continue;
  if (DRY_RUN === false) writeFileSync(file, next);
  console.log(`changed ${rel}`);
  for (const line of reviews) console.log(`review ${rel}:${line}`);
}
```

- [ ] **Step 4: Dry run, run once, review.** From the repository root:

Run: `node apps/web/scripts/codemods/remove-shadows.mjs --dry-run; echo "exit=$?"; git status --porcelain -- apps/web/app apps/web/components`
Expected: 72 `changed` lines and 4 `review` lines, `review app/[locale]/graphs-full/page.tsx:776`, `review components/algorithms/AlgorithmPage.tsx:180`, `review components/calculator/stats-panel.tsx:520`, `review components/profile/activity-calendar.tsx:207` (line numbers at HEAD d80c34a; earlier tasks may shift them); `exit=0`; `git status` prints nothing. (Step 1's census plus 2 plus the 12 arbitrary-only files of the Files list; if Step 1 printed a different number, the `changed` count differs by the same amount.)

Run: `node apps/web/scripts/codemods/remove-shadows.mjs > .claude/run/2026-11-16/logs/s2-shadows.txt; echo "exit=$?"; grep -c '^changed' .claude/run/2026-11-16/logs/s2-shadows.txt`
Expected: `exit=0`, then `72`.

Review with `git diff -- apps/web/app apps/web/components`:
  (a) Each `review` line: if the element floats above the page and is transient or dismissable (a popover, a tooltip, a menu, a toast, a floating toolbar), add `shadow-overlay` by hand; a positioned decoration is not an overlay. On 2026-11-17 all four are overlays: the `role="menu"` node/edge context menu `m.div` in `app/[locale]/graphs-full/page.tsx:776` (`absolute z-50 … bg-popover/95`, whose arbitrary `shadow-[0_8px_32px_…]` the codemod dropped), the `bg-popover` hint under the run button in `AlgorithmPage.tsx:180`, the fixed `bg-popover` hover tooltip of the box plot in `stats-panel.tsx:520`, and the fixed `bg-popover` day tooltip in `activity-calendar.tsx:207`; each gets `shadow-overlay`. The Plot2D annotation toolbar (`components/plots/Plot2D.tsx:601-607`) is persistent, not transient: it keeps `bg-background border border-border` and gets no shadow. Four more transient overlays have their positioning or `z-` on a parent literal, so the script prints no `review` line for them; find them in the diff of dropped shadows and add `shadow-overlay` to each: the share popover (`components/calculator/share-button.tsx`, the `bg-popover` `m.div` inside `PopoverPrimitive.Content`), the onboarding tooltip bubble (`components/calculator/shortcuts-modal.tsx`, `bg-popover/90`), the presets dropdown (`components/chaos/bifurcation-diagram-renderer.tsx`, `role="listbox"`) and the dismissable install prompt (`components/install-pwa.tsx`, the gradient inner div).
  (a2) The plot page's `PresetChip` (`app/[locale]/plot/page.tsx`, the active branch at 461-465 on HEAD d80c34a): its only active boundary was the arbitrary ring `shadow-[0_0_0_1.5px_var(--active-chip-ring),0_0_10px_var(--active-chip-glow)]` beside `border border-transparent`, which the codemod emptied. Replace `'text-foreground bg-background/80 border border-transparent'` with `'text-foreground bg-background/80 border border-foreground'` and delete the emptied `''` element.
  (a3) `components/ui/toggle-group.tsx`, the item string (line 40 on d80c34a): the codemod dropped `data-[state=on]:shadow-sm`, the selected segment's only edge, leaving paper (`data-[state=on]:bg-background`) on the root's `bg-muted` track, 1.15:1 light and 1.09:1 dark, so the state would show only through a text-colour change. Replace `data-[state=on]:bg-background data-[state=on]:text-foreground` with `border border-transparent data-[state=on]:border-foreground data-[state=on]:bg-background data-[state=on]:text-foreground` (the outline rule of Task 6's tabs). An ink border on the muted track is 14.45 light and 14.23 dark (Task 14's pair table, `foreground` on `muted`). This item renders in 10 files at d80c34a (`grep -rl "ui/toggle-group"`): `app/[locale]/{fourier/page,game-theory/page,pde/page,pde/3d/pde-3d-client,solver/ode/page}.tsx`, `components/algorithms/{AStarVisualizer,DijkstraVisualizer,GraphTraversalVisualizer,MSTVisualizer}.tsx`, `components/worksheet/simulation-cell.tsx`.
  (b) In every changed literal, delete `transition-all` or `transition` and its `duration-*` (and `ease-*`) only if the shadow was the only property that changed in that element (no other `hover:`, `focus:`, `group-hover:` or `data-[…]:` token remains); otherwise leave them. Where the script dropped `transition-shadow`, the `duration-*` beside it is now orphaned whenever no other `transition-*` token remains: delete it (on 2026-11-17, for example, `duration-300` in `app/[locale]/symbolic/taylor/page.tsx:120-122` and `app/[locale]/learn/learn-content.tsx`, `'duration-200'` in `components/worksheet/cell.tsx:907`, which then becomes an empty argument of `cn(…)` and is deleted, and `duration-200` in `components/algorithms/ZKPComputeVisualizer.tsx`).
  An interactive element whose only `hover:` token was a shadow gets a fill in its place, so it keeps a hover and a visible focus (`globals.css` has no global `focus-visible` rule): the three topic Links of `app/[locale]/learn/[topic]/page.tsx` (237, 245, 253) and the related-problem Link of `app/[locale]/problems/[id]/page.tsx` (116), each `p-4 border rounded-lg` after the codemod dropped `hover:shadow-md transition-shadow`, become `p-4 border border-border rounded-lg hover:bg-accent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`. Ink on accent is 13.80 light and 13.68 dark (Task 14's pair table).
  Two controls drew their hover ring as a shadow while their border went transparent, so after the codemod they would lose their only boundary on hover: delete `hover:border-transparent` from `app/[locale]/plot/page.tsx` (PresetChip, the literal `'border border-border hover:border-transparent'`, line 469) and from `components/plots/regression/RegressionModelInput.tsx` (the canned-model button, line 110). In `plot/page.tsx` also delete the `accentGradient` field of `PresetChipProps` (443), its destructuring in `PresetChip` (447) and its two uses as array elements (464, 472), the four `accentGradient=""` props the codemod emptied at the `<PresetChip` call sites (945, 1055, 1153, 1317; each value was a `hover:shadow-[…]` string), and the stale comments `// Gradient border trick via pseudo-elements is achieved with a wrapper` / `// approach: we use box-shadow + border for hover glow instead` (458-459) and `// On hover we create a gradient border by using outline + inner shadow` (470). Line numbers are HEAD d80c34a.
  Then list the literals the codemod emptied and delete each: `git diff -U0 -- apps/web/app apps/web/components | grep -nE -e "^[+][[:space:]]*''[,;]?$" -e '=""' -e "^[+].*[:?] '',?$"` prints 32 lines on the scratch run of 2026-11-17 (export of d80c34a after Tasks 2, 5-6 and 7): 24 emptied `''` lines, that is 9 `cn()` arguments (`app/[locale]/settings/page.tsx:106`, `components/calculator/shortcuts-modal.tsx:434, 435, 459`, `components/calculator/stats-panel.tsx:191, 192, 635, 1066`, `components/forum/user-profile-card.tsx:70`), 7 array elements (`app/[locale]/game-theory/page.tsx:819` in a `[…].join(' ')`, the PresetChip arrays `app/[locale]/plot/page.tsx:463, 471`, `components/plot/variable-sliders.tsx:524, 770`, `components/plots/PlotAnalysisPanel.tsx:614`, `components/plots/PolarAnalysisPanel.tsx:590`) and the 8 `shadow:` values of the category styles in `components/algorithms/AlgorithmCard.tsx:48-104`; 3 `'';` tails of a string concatenation (`app/[locale]/algorithms/zero-knowledge/zero-knowledge-content.tsx:14`, `app/[locale]/chaos/page.tsx:50`, `components/algorithms/ZKPComputeVisualizer.tsx:73`); the 4 `accentGradient=""` props of item (b); and 1 ternary branch (`components/profile/profile-overview.tsx:174`, `accent ? 'border-primary/30 bg-primary/5' : ''`; there the `className` array becomes `cn('transition-all duration-200 hover:-translate-y-0.5', accent && 'border-primary/30 bg-primary/5')` with `import { cn } from '@/lib/utils';`, because `.join(' ')` on `accent && …` would print the string `false`). Delete each emptied argument or array element; in `components/algorithms/AlgorithmCard.tsx` delete the `shadow` field of all eight styles, its member of the style type (line 39) and the `styles.shadow,` argument of the card's `cn(…)` (line 155 on d80c34a; without it `turbo run typecheck` fails with TS2339 and exits 2); end each concatenation at the string before its `+ ''` tail; write the ternary as `accent && 'border-primary/30 bg-primary/5'`; delete each emptied prop together with its now-unused parameter. Re-run the command: it prints nothing.
  (c) Any remaining hit the test lists (a sized shadow in a comment, or a class split across literals) is fixed by hand. On the scratch run of 2026-11-17 none remained.
  (d) Inline `boxShadow` (ruling 14), by hand, re-reading each file first. Line numbers are HEAD d80c34a (2026-11-17); earlier tasks shift some of them: Task 3 adds one `@/styles/fonts` import line to `MetaLearningPlayground.tsx`, `TransformerVisualizer.tsx` and the two chaos and two fourier renderers (+1 there), Task 7's hand edits shorten `complex/page.tsx`, `problems/problems-page-client.tsx` and `stats/page.tsx`, and this step's codemod run plus Biome may re-wrap lines; locate each site by the quoted content. The rule: delete the `boxShadow` property; when it was the only key of its `style={{ … }}`, delete the whole `style` prop; add nothing in its place unless the item says so. Paths are relative to `apps/web`.
    1. `app/[locale]/algorithms/zero-knowledge/zero-knowledge-content.tsx:47` (the `TabsList` style): delete the property.
    2. `app/[locale]/complex/page.tsx`: the four feature-card glows (`'0 0 20px oklch(…)'` at 160, 267, 319, 371; each style keeps `background` and `borderColor`) and the four dot glows (`'0 0 8px oklch(…)'` at 182, 289, 341, 393; each keeps `background`): delete the 8 properties.
    3. `app/[locale]/ml-algorithms/page.tsx`: the same pattern, cards at 630, 680, 729, 778 and dots at 652, 702, 751, 800: delete the 8 properties.
    4. `app/[locale]/opengraph-image.tsx:143` (the icon tile of the `next/og` share card): delete the property. The card is rendered to an image, but the invariant has no exceptions outside the overlay files.
    5. `app/[locale]/page.tsx:221-227`: delete the `{/* Animated glow border on hover */}` comment and the `<div className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" style={{ boxShadow: \`inset 0 0 0 1px ${glow}, 0 0 20px ${glow}\` }} />` it labels (the glow was its only purpose). Leave `const glow`, the Link's `'--_glow': glow` style and `glowColor`: Task 9 deletes them.
    6. `app/[locale]/practice/page.tsx` (7 lines): in the topic card (lines 243-259) delete `const hoverGlow = …` (243), the Card's `style={{ '--hover-glow': hoverGlow } as CSSProperties}` prop (248-252; nothing reads `--hover-glow`: `grep -rn "hover-glow" apps/web/app apps/web/components` prints only this file) and its `onMouseEnter`/`onMouseLeave` handlers (254-259), which wrote `style.boxShadow`; then delete `import type { CSSProperties } from 'react';` (line 15; that cast was its only use). Delete the `style={{ boxShadow: … }}` prop of the three Cards at 571-574, 628-631 and 771-773 (the property is their only key) and the `boxShadow` property of the two Buttons at 599 and 827 (they keep `background`).
    7. `app/[locale]/problems/problems-page-client.tsx`: delete the `style={{ boxShadow: … }}` props at 201-204 and 269-272 (only key).
    8. `app/[locale]/solver/solver-content.tsx:118` and `:392` (the `m.div` panels keep `background` and `borderColor`): delete the property.
    9. `app/[locale]/stats/page.tsx:60`: delete the property.
    10. `app/[locale]/symbolic/symbolic-page-client.tsx`: delete the `style={{ boxShadow: … }}` prop of the `Link` at 289-291 (only key) and the property at 342 and 368.
    11. `app/[locale]/units/page.tsx:295`: delete the property.
    12. `components/algorithms/MetaLearningPlayground.tsx:1339`, `QuantumSimulator.tsx:1060`, `TransformerVisualizer.tsx:1154` (the three `TabsList` styles), `TransformerVisualizer.tsx:699` and `:749-750`, `PageRankExplorer.tsx:657-658`: delete the property.
    13. `components/algorithms/QuantumSimulator.tsx:260`, `:317`, `:331` (active-gate glows, `isActive ? … : 'none'`): delete the property.
    14. `components/algorithms/TransformerVisualizer.tsx:855-859` (the attention cell): replace the `boxShadow` ternary with ``outline: isHovered ? `2px solid ${colors.border}` : undefined,`` (the hover ring survives as an outline, which is not a shadow; `undefined` writes no inline outline, so the cell's `focus-visible:outline-*` classes still apply), and in its class list (line 844) replace `'transition-[box-shadow,border-color] duration-200 ease-out'` with `'transition-[border-color] duration-200 ease-out'`.
    15. The four hover tooltips that follow the pointer over a plot (an `absolute pointer-events-none` `m.div` inside `AnimatePresence`, whose `shadow-xl` the codemod just dropped): `components/chaos/bifurcation-diagram-renderer.tsx:1458-1459`, `components/chaos/logistic-map-renderer.tsx:547-548`, `components/fourier/frequency-spectrum-renderer.tsx:529-530`, `components/fourier/time-domain-renderer.tsx:477-478`: delete the property and add `shadow-overlay` to the element's class string (lines 1451, 540, 521 and 469: a transient tooltip is an overlay, rule (a)).
    16. The same four files' reset buttons (`bifurcation-diagram-renderer.tsx:1500`, `logistic-map-renderer.tsx:584`, `frequency-spectrum-renderer.tsx:566`, `time-domain-renderer.tsx:506`) and the two corner stats legends (`frequency-spectrum-renderer.tsx:585`, `time-domain-renderer.tsx:525`): delete the property.
    17. `components/layout/theme-toggle.tsx`: delete the `{/* Glow effect on hover */}` comment and the `<m.div className="absolute inset-0 rounded-md" … whileHover={{ opacity: 1, boxShadow: GLOW[theme] }} … />` below it (lines 106-114), the `GLOW` constant with its `/** Hover glow per preference. */` comment (28-33), and `import { m } from 'motion/react';` (line 4; the deleted element was the file's only `m.` use).
    18. `components/math/taylor-series-visualizer.tsx:1117`: delete the property from `selectedStyle`.
    19. `components/plots/Annotations.tsx:455-457` (the label; its selected state keeps the `ring-2` of its class list) and `:488` (the anchor dot): delete the property.
    20. `app/global-error.tsx:37`: delete the `box-shadow: 0 10px 15px -3px oklch(0 0 0 / 0.1);` declaration from the inline `<style>` string (the error card is not an overlay).
  Count: 35 lines in 11 `app/[locale]` files, 1 in `app/global-error.tsx` and 24 in 11 `components` files, 60 in all (23 files).
Then format. Shell variables do not survive between steps (each command block starts from a fresh `source env.sh`), so this step writes the hand-edited list to a file that Step 5 reads back: `mapfile -t CHANGED < <(sed -n 's|^changed |apps/web/|p' .claude/run/2026-11-16/logs/s2-shadows.txt); HAND=("apps/web/app/global-error.tsx" "apps/web/app/[locale]/algorithms/zero-knowledge/zero-knowledge-content.tsx" "apps/web/app/[locale]/complex/page.tsx" "apps/web/app/[locale]/ml-algorithms/page.tsx" "apps/web/app/[locale]/opengraph-image.tsx" "apps/web/app/[locale]/page.tsx" "apps/web/app/[locale]/practice/page.tsx" "apps/web/app/[locale]/problems/problems-page-client.tsx" "apps/web/app/[locale]/solver/solver-content.tsx" "apps/web/app/[locale]/stats/page.tsx" "apps/web/app/[locale]/symbolic/symbolic-page-client.tsx" "apps/web/app/[locale]/units/page.tsx" "apps/web/components/algorithms/MetaLearningPlayground.tsx" "apps/web/components/algorithms/PageRankExplorer.tsx" "apps/web/components/algorithms/QuantumSimulator.tsx" "apps/web/components/algorithms/TransformerVisualizer.tsx" "apps/web/components/chaos/bifurcation-diagram-renderer.tsx" "apps/web/components/chaos/logistic-map-renderer.tsx" "apps/web/components/fourier/frequency-spectrum-renderer.tsx" "apps/web/components/fourier/time-domain-renderer.tsx" "apps/web/components/layout/theme-toggle.tsx" "apps/web/components/math/taylor-series-visualizer.tsx" "apps/web/components/plots/Annotations.tsx"); for p in "${HAND[@]}"; do echo "$p"; done > .claude/run/2026-11-16/logs/s2-shadows-hand.txt; pnpm.exe exec biome check --write "${CHANGED[@]}" "${HAND[@]}"` (each `[locale]` path is quoted so the shell never treats the brackets as a glob; the Step 4 (a)/(b) files are `changed` files already)
Expected: exit 0 (on the scratch run Biome re-wrapped about 20 of the changed files whose class strings got shorter; no parse error).

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/no-gradients.test.ts`
Expected: PASS (exit 0), 8 passed.

- [ ] **Step 5: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web`
Expected: PASS (exit 0). No test under `apps/web` asserts a sized or hover shadow class or an inline shadow (`git grep -nE "shadow-(sm|md|lg|xl|2xl)|hover:shadow|boxShadow|box-shadow|GLOW|hover-glow" -- 'apps/web/*.test.ts' 'apps/web/*.test.tsx'` printed nothing on 2026-11-17); a failure here is a stop-and-report.

Run: `pnpm.exe exec biome check --write apps/web/scripts/codemods/remove-shadows.mjs apps/web/test/design/no-gradients.test.ts`, then `mapfile -t CHANGED < <(sed -n 's|^changed |apps/web/|p' .claude/run/2026-11-16/logs/s2-shadows.txt); mapfile -t HAND < .claude/run/2026-11-16/logs/s2-shadows-hand.txt; pnpm.exe exec biome check --error-on-warnings apps/web/scripts/codemods apps/web/test/design "${CHANGED[@]}" "${HAND[@]}"`
Expected: exit 0, no diagnostics (an unused `CSSProperties` import in `practice/page.tsx` or `m` import in `theme-toggle.tsx` would be reported here: item (d) 6 and 17 delete them).

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0.

Shadows leave the 72 codemod files and the 23 hand-edited ones across the app, so this task runs the signed-out e2e slice against a production build, smoke first:

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`.

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task8 e2e/smoke.spec.ts e2e/accessibility.spec.ts e2e/algorithms.spec.ts e2e/stats.spec.ts e2e/worksheet.spec.ts e2e/complex.spec.ts e2e/ml-algorithms.spec.ts e2e/practice.spec.ts e2e/symbolic.spec.ts e2e/chaos.spec.ts e2e/fourier.spec.ts e2e/navigation.spec.ts e2e/plot.spec.ts e2e/graphs-full.spec.ts e2e/forum.spec.ts e2e/learn.spec.ts e2e/problems.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0`, `chromium exit 0`, and `chromium expected N unexpected 0 flaky 0 skipped S duration Ds` with no `  FAIL` lines (failures in `.claude/run/2026-11-16/e2e/s2-task8/chromium-failures.txt`).

```bash
mapfile -t HAND < .claude/run/2026-11-16/logs/s2-shadows-hand.txt
git add -- apps/web/scripts/codemods/remove-shadows.mjs apps/web/test/design/no-gradients.test.ts
while IFS= read -r p; do git add -- "$p"; done < <(sed -n 's|^changed |:(literal)apps/web/|p' .claude/run/2026-11-16/logs/s2-shadows.txt)
for p in "${HAND[@]}"; do git add -- ":(literal)$p"; done
git status --porcelain -- apps/web
git commit -F - <<'MSG'
refactor(web): keep shadows on overlays only (codemod)

scripts/codemods/remove-shadows.mjs removes hover shadows, sized shadows,
arbitrary shadow-[...] glows and elevations, transition-shadow and their
orphaned colours outside dialog, dropdown-menu, select, tooltip and
command-palette (72 files). Run once; the script is deleted at the end of
S2. shadow-overlay added by hand to the four floating menus and tooltips
(graphs-full context menu, AlgorithmPage, stats-panel box plot, activity
calendar), the share popover, the onboarding tooltip, the presets
dropdown and the install prompt, and the four plot hover tooltips (chaos,
fourier). The plot
preset chips and regression model buttons keep a border on hover and when
active; the dead accentGradient prop goes. By hand: all 59 inline boxShadow
glows and elevations in 22 files and the global-error box-shadow go
(theme-toggle hover glow, practice hover glow, home bento glow ring
included); canvas shadows are untouched.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```
Expected: before the commit, `git status --porcelain -- apps/web` lists only staged entries.

---

## Task 9: The home hero without its decoration

**Files:**
- Create: `apps/web/test/design/home-decoration.test.ts`
- Modify: `apps/web/app/[locale]/page.tsx`

**Tier:** integration

**Interfaces:**
- Consumes: `WEB_ROOT` (Task 1, `apps/web/test/design/colour-math.ts`); `page-gutter` (Task 4, `app/globals.css`); Tasks 2 and 8 have already rewritten parts of this file (Task 7 does not touch it: no `bg-clip-text` is left in it): after Tasks 2, 7 and 8 the H1 reads `className="text-6xl md:text-7xl font-bold font-serif text-foreground animate-gradient bg-[length:200%_auto] drop-shadow-[0_0_30px_oklch(0.6231_0.188_259.81_/_0.3)]"` (Task 2 item 8 replaced `heading-gradient` in place; page.tsx:139 on 2026-11-17), the seven `glowColor` values read `'var(--color-rule)'` (Task 2 item 8), the underline and the pills have lost their sized and hover shadows and shadow colours, the bento `Link` reads `group relative block h-full p-6 rounded-2xl glass-heavy noise cursor-pointer` / `transition-all duration-500 ease-out` / `hover:-translate-y-1` (Task 8 dropped `hover:shadow-[0_0_30px_var(--_glow)]`), and the bento's `{/* Animated glow border on hover */}` `<div>` with its inline `boxShadow` is gone (Task 8 Step 4 (d) 5), so the page has no `boxShadow` left; `const glow`, the Link's `'--_glow': glow` style and `glowColor` are still there. `app/[locale]/page.test.tsx:71` already asserts `toHaveClass('font-serif', 'text-foreground')` and its title assertions read `toHaveClass('text-foreground')` (Task 2 item 9).
- Produces (used by Plan 3, which replaces the hero with the Line, and Plan 6, which replaces the bento with the index): a home page whose hero is the server-rendered H1 and subtitle only, a bento without glass, noise or glow, and a footer that carries the stack versions (spec 5.7 item 7: "stack versions (moved out of the hero)").

Spec 5.8, S2 row: "Hero tech-stack pills, mesh gradient, noise layer, floating orbs, gradient H1 with `animate-gradient`, pulsing underline" in `apps/web/app/[locale]/page.tsx`; the bento itself stays until S6, but its glass, noise and hover glow are S2 deletions (glass on content, `.noise`, coloured hover shadows). `apps/web/test/contracts/stack-versions.test.ts` (case `the homepage renders the derived constants`) requires the page source to contain `STACK_VERSIONS.<key>` for every key of `STACK_MANIFEST_KEYS` (`typescript`, `tailwind`, `react`, `next` in `apps/web/lib/stack-versions.ts:59-64` on 2026-11-17), and its case `the homepage never hardcodes a stack version literal` forbids version literals: the hero subtitle keeps `react` and `next`, and the footer line carries all four.

- [ ] **Step 1: Pre-flight.** Run `git status --porcelain -- ":(literal)apps/web/app/[locale]/page.tsx"`.
Expected: no output (Global Constraints, dirty-file rule; Tasks 2 and 8 committed their edits to this file).

- [ ] **Step 2: Failing test.** Create `apps/web/test/design/home-decoration.test.ts`:

```ts
/** The home hero without decoration (spec 5.7, 5.8): no mesh, noise, orbs, pills, glow or pulse. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WEB_ROOT } from './colour-math';

const SOURCE = readFileSync(path.join(WEB_ROOT, 'app', '[locale]', 'page.tsx'), 'utf8');

describe('home page decoration (spec 5.8)', () => {
  for (const gone of [
    'animate-mesh',
    'animate-pulse',
    'radial-gradient',
    'noise',
    'glass',
    'drop-shadow-[',
    'bg-[length:',
    'glowColor',
    '--_glow',
    'boxShadow',
    'common.live',
    'rounded-full bg-linear',
    'via-primary/40',
  ]) {
    it(`has no ${gone}`, () => {
      expect(SOURCE).not.toContain(gone);
    });
  }

  it('sets the H1 in solid ink in Source Serif 4', () => {
    expect(SOURCE).toMatch(/<h1 className="[^"]*font-serif[^"]*"/);
    expect(SOURCE).toMatch(/<h1 className="[^"]*text-foreground[^"]*"/);
  });

  it('sets the page column with page-gutter (Task 4, design-system-ux-15)', () => {
    expect(SOURCE).toContain('<div className="page-gutter">');
    expect(SOURCE).not.toContain('container mx-auto');
    expect(SOURCE).not.toMatch(/className="min-h-screen[^"]*\bpx-4\b/);
  });

  it('moves the stack versions into the footer', () => {
    const footer = SOURCE.indexOf('<footer');
    expect(footer).toBeGreaterThan(-1);
    for (const key of ['typescript', 'tailwind', 'react', 'next']) {
      expect(SOURCE.indexOf(`STACK_VERSIONS.${key}`, footer), key).toBeGreaterThan(footer);
    }
  });
});
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/home-decoration.test.ts`
Expected: FAIL (exit 1): 14 failed, 2 passed. Failing: `animate-mesh`, `animate-pulse`, `radial-gradient`, `noise`, `glass`, `drop-shadow-[`, `bg-[length:`, `glowColor`, `--_glow`, `common.live`, `rounded-full bg-linear` (the pills), `via-primary/40` (the footer divider), the page-gutter case (`<div className="container mx-auto max-w-7xl">`, page.tsx:135 on 2026-11-17) and the footer case. Passing: the solid-ink H1 case (Task 2) and the `boxShadow` case (Task 8 deleted the bento glow ring; the case stays as a guard).

- [ ] **Step 3: Implement.** In `apps/web/app/[locale]/page.tsx` (re-read it; Tasks 2 and 8 changed it):
  1. Delete the mesh-gradient `<div className="fixed inset-0 -z-10 animate-mesh" style={{ background: … }} />` and the noise `<div className="fixed inset-0 -z-10 noise pointer-events-none" />` with their comments.
  2. In the header: delete the pulsing underline `<div className="h-1.5 w-full …" />` (line 142 on 2026-11-17) and unwrap the H1 from its `<div className="inline-block mb-4 relative">` wrapper, moving `mb-4` onto the H1; from the H1's class string delete `animate-gradient`, `bg-[length:200%_auto]` and the `drop-shadow-[…]` token, so it reads `text-6xl md:text-7xl font-bold font-serif text-foreground mb-4`; delete the tech-badge block (the `{/* Tech Badges … */}` comment and the `<div className="flex flex-wrap items-center justify-center gap-3 mt-6 text-sm font-medium">` with the Live, TypeScript, Tailwind and Turbopack pills, lines 160-191).
  3. In the bento: the `Link` class string becomes `"group relative block h-full p-6 border-t border-border cursor-pointer"` (delete `rounded-2xl`, `glass-heavy`, `noise`, `transition-all duration-500 ease-out` and `hover:-translate-y-1`: with the lift and glow gone nothing on the tile transitions; `border-t border-border` makes each tile a ruled section like the Card). Delete the `const glow = …` line in the `map` callback and the `style={{ '--_glow': glow } as CSSProperties}` prop (the `{/* Animated glow border on hover */}` `<div>` that read `glow` went in Task 8). Delete the `glowColor` field from the `FeatureCard` interface and from all seven `featureCards` entries. Keep the `CSSProperties` import: `enter()` still returns `CSSProperties`. Keep `titleClass`, `iconClass`, `iconBg`, the staggered `enter()` entrances (finite, not on the delete list) and the grid: the topic tiles are S6's (spec 5.8).
  4. Footer: replace the `{/* Modern minimal footer with gradient divider */}` comment with `{/* Footer: the app line and the stack versions (spec 5.7 item 7) */}`, delete the divider `<div className="h-px w-full bg-linear-to-r/oklab from-transparent via-primary/40 to-transparent mb-6" />`, and give the `<footer>` the classes `mt-16 border-t border-border pt-6`; after the existing `app.footer` paragraph add:

```tsx
          <p className="mt-2 text-center text-xs text-muted-foreground">
            React {STACK_VERSIONS.react} · Next.js {STACK_VERSIONS.next} · TypeScript{' '}
            {STACK_VERSIONS.typescript} · Tailwind CSS {STACK_VERSIONS.tailwind}
          </p>
```

  The product names are proper nouns and are not translated, as the deleted pills were not; if `STACK_MANIFEST_KEYS` has gained a key since 2026-11-17, add it to this line with its product name. The `common.live` message key loses its only caller; the final-review fix wave (ruling 80) deleted it from the eight message files.
  5. Replace the page column wrapper `<div className="container mx-auto max-w-7xl">` with `<div className="page-gutter">` (Task 4's one page column: `max-width: var(--container-7xl)`, centred, fluid inline padding; closes design-system-ux-15 for the home page), and delete `px-4` from the outer `min-h-screen py-12 px-4 relative overflow-hidden` wrapper: page-gutter owns the inline gutter.

- [ ] **Step 4: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/home-decoration.test.ts apps/web/test/contracts/stack-versions.test.ts apps/web/test/design/no-gradients.test.ts "apps/web/app/[locale]/page.test.tsx"`
Expected: PASS (exit 0), 4 files passed.

Run: `pnpm.exe exec biome check --write "apps/web/app/[locale]/page.tsx" apps/web/test/design/home-decoration.test.ts`, then `pnpm.exe exec biome check --error-on-warnings "apps/web/app/[locale]/page.tsx" apps/web/test/design/home-decoration.test.ts`
Expected: exit 0, no diagnostics.

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0.

The home page is what the smoke spec loads first, so this task runs the signed-out e2e slice against a production build:

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`.

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task9 e2e/smoke.spec.ts e2e/accessibility.spec.ts e2e/calculator.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0`, `chromium exit 0`, and `chromium expected N unexpected 0 flaky 0 skipped S duration Ds` with no `  FAIL` lines (failures in `.claude/run/2026-11-16/e2e/s2-task9/chromium-failures.txt`).

```bash
git add -- apps/web/test/design/home-decoration.test.ts ":(literal)apps/web/app/[locale]/page.tsx"
git commit -F - <<'MSG'
feat(web): strip the home hero of mesh, noise, pills, glow and pulse

The hero keeps its server-rendered H1, now solid ink in Source Serif 4, and
its subtitle. The bento loses glass, noise and its hover glow and becomes
ruled tiles until S6 replaces it. Stack versions move to the footer, and
the page column is page-gutter. Closes design-system-ux-31 and
design-system-ux-15 for the home page.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 10: Decorative loops, glass and the forum aurora (codemod plus hand edits); P13

**Files:**
- Create: `apps/web/scripts/codemods/remove-decor-classes.mjs` and `apps/web/scripts/codemods/remove-content-blur.mjs` (ruling 20; both deleted in Task 17), `apps/web/test/design/motion.test.ts`, `apps/web/components/algorithms/UnifiedGraphRenderer.controls.test.ts` (ruling 16: the three floating controls, a test of one module beside it, ruling 10)
- Modify: `apps/web/test/design/no-gradients.test.ts` (append one `describe`), `apps/web/components/layout/navigation.tsx` and `apps/web/components/layout/navigation.test.tsx` (one appended case: the nav is the `overlay` surface and its column is `page-gutter`), `apps/web/app/[locale]/forum/page.tsx`, `apps/web/app/[locale]/forum/[id]/post-detail-client.tsx`, `apps/web/app/[locale]/forum/new/new-post-client.tsx`, `apps/web/app/[locale]/forum/user/[id]/user-profile-client.tsx`, and the three tests that mock the deleted module, `apps/web/app/[locale]/forum/page.test.tsx`, `apps/web/app/[locale]/forum/[id]/post-detail-client.test.tsx`, `apps/web/app/[locale]/forum/[id]/post-detail-client.error.test.tsx`; by hand besides the codemod: every fixed decorative backdrop (ruling 15; Step 4 hand edit 2 gives each), 21 files under `apps/web/app/[locale]/`: `complex/page`, `game-theory/page`, `gpu-lab/page`, `graphs-full/page`, `learn/learn-content`, `matrix/page`, `ml-algorithms/page`, `not-found`, `pde/3d/pde-3d-client`, `plot/page`, `practice/page`, `problems/problems-page-client`, `profile/page`, `settings/page`, `share/[code]/shared-calculation-view`, `solver/solver-content`, `stats/page`, `symbolic/symbolic-page-client`, `templates/page`, `units/units-client`, `worksheet/page` (all `.tsx`), and `units/page.tsx` (the `UnitsBackground` import and element, no layer) and `units/page.test.tsx` (its mock drops `UnitsBackground`), plus `components/forum/forum-background.tsx` (deleted, below); `components/algorithms/UnifiedGraphRenderer.tsx` (ruling 16: the three floating controls get an opaque `bg-background` and a hairline `border border-border`), `components/plots/PolarAxisLabels.tsx` (hand edit 8: the decorative `repeat: Number.POSITIVE_INFINITY` origin pulse), the empty conditional arguments in `components/calculator/shortcuts-modal.tsx` and `components/worksheet/share-dialog.tsx`, and the glass-wording comments in `app/[locale]/{algorithms/zero-knowledge/zero-knowledge-content,chaos/page,forum/page,matrix/page,pde/page,plot/page,problems/problems-page-client,units/page}.tsx`, `components/algorithms/{MetaLearningPlayground,ZKPComputeVisualizer}.tsx`, `components/calculator/{share-button,shortcuts-modal,stats-panel}.tsx`, `components/forum/{post-card,post-form,user-profile-card}.tsx`, `components/math/taylor-series-visualizer.tsx`, `components/plots/{PlotContainer,webgl-heatmap}.tsx` (hand edit 4), with `components/algorithms/ZKPDemo.tsx` (hand edit 4: its SVG-noise overlay goes); the blur hand-edit table (Step 4 hand edit 9), every row of which is in the blur sweep below, plus the logistic map's "Rendering" badge in `components/chaos/logistic-map-renderer.tsx` (in the blur sweep); and the white hairlines of hand edit 10 in `components/calculator/{history,display,share-button}.tsx` and `app/[locale]/share/[code]/shared-calculation-view.tsx`; `components/chaos/lorenz-3d-renderer.contrast.test.ts` (three of its rows follow the badges hand edit 9 D makes opaque `bg-black`: backing alpha 1).
- Modify (second commit, ruling 60: seven sites the deleted backdrops had kept axe `color-contrast` from measuring, settled by Task 14's class map ahead of its codemod): `components/plots/AxisLabels.tsx` (the x and y tick-label spans `text-cyan-300 font-medium` become `font-medium text-foreground`), `components/plots/PlotAnalysisPanel.tsx` (the function label loses `style={{ color: analysis.color }}` for `text-foreground`, the swatch keeps the series colour; the intersections heading `text-amber-300` becomes `text-foreground`; the intersection chip drops `bg-amber-950/40` and `text-amber-200` for `text-foreground bg-muted`; the numerical note `text-muted-foreground/60` becomes `text-muted-foreground`), `app/[locale]/game-theory/page.tsx` (the two `P2` captions `text-[oklch(0.63_0.20_300)]/80` become `text-muted-foreground`), each pinned first by a case in `components/plots/AxisLabels.test.tsx`, `components/plots/PlotAnalysisPanel.render.test.tsx` and `app/[locale]/game-theory/page.test.tsx`.
- Sweep (codemod): every non-test `.ts`/`.tsx` file under `apps/web/app` and `apps/web/components` with an `animate-pulse`, `animate-gradient`, `animate-mesh`, `animate-float`, `animate-pulse-glow`, `animate-shimmer`, `animate-spin-slow`, `glass`, `glass-light`, `glass-heavy` or `noise` class token. Its dry run on a scratch copy of HEAD d80c34a (2026-11-17) printed 27 `changed` paths; Task 9 empties `app/[locale]/page.tsx` of all of them first, so at this task it prints 26: `app/[locale]/{_components/home-calculator,algorithms/page,algorithms/transformers/transformer-visualizer-lazy,formulas/page,forum/page,gpu-lab/loading,learn/[topic]/loading,not-found,problems/[id]/loading,profile/page,share/[code]/loading,share/[code]/shared-calculation-view,stats/page,symbolic/symbolic-page-client,worksheet/page}.tsx`, `components/algorithms/UnifiedGraphRenderer.tsx`, `components/calculator/{display,eigen-panel,history,shortcuts-modal,symbolic-panel}.tsx`, `components/layout/navigation.tsx`, `components/plots/{AnnotationToolbar,PlotContainer}.tsx`, `components/ui/skeleton.tsx`, `components/worksheet/share-dialog.tsx`. (h's union census of 32 files also counts files whose only hit is wording in a comment, which the codemod does not touch and hand edit 4 rewords.)
- Sweep (blur codemod, ruling 20): every non-test `.ts`/`.tsx` file under `apps/web/app` and `apps/web/components` with a `backdrop-blur*` token in a class string that is not on the overlay allow-list. Its dry run on a scratch export of d80c34a after Tasks 2 and 5-9 and this task's decorative-class codemod (2026-11-17, `log-r3.md`) printed 62 `changed` paths (61 on the tree Task 4 leaves: it took `components/calculator/display.tsx` out of the set, ruling 56; the list below no longer names it), under `app/[locale]/`: `{algorithms/zero-knowledge/zero-knowledge-content,chaos/page,formulas/page,forum/[id]/post-detail-client,forum/new/new-post-client,forum/page,forum/user/[id]/user-profile-client,fourier/page,game-theory/page,gpu-lab/page,graphs-full/page,learn/learn-content,matrix/page,ml-algorithms/page,not-found,pde/3d/pde-3d-client,pde/page,plot/page,practice/page,problems/number-theory/page,problems/problems-page-client,settings/page,solver/ode/page,solver/solver-content,symbolic/symbolic-page-client,symbolic/taylor/page,templates/page,units/page,units/units-client,worksheet/client-wrapper,worksheets/worksheets-page-client}.tsx`; under `components/`: `algorithms/{AlgorithmMetadata,AlgorithmPage,CategoryFilter,ZKPComputeVisualizer}.tsx`, `calculator/{history,keyboard,share-button,shortcuts-modal,stats-panel}.tsx`, `chaos/{bifurcation-diagram,logistic-map,lorenz-3d}-renderer.tsx`, `forum/{comment-thread,post-card,post-form,user-profile-card}.tsx`, `install-pwa.tsx`, `math/taylor-series-visualizer.tsx`, `plot/variable-sliders.tsx`, `plots/{AxisLabels,Plot2D,Plot3D,PlotAnalysisPanel,PlotContainer,PlotExportToolbar,PolarAnalysisPanel,PolarAxisLabels,webgl-heatmap,webgpu-heatmap}.tsx`, `plots/regression/DataRegressionTab.tsx`, `worksheet/worksheet-editor.tsx`. (`graphs-full/page.tsx`, `plot/page.tsx`, `settings/page.tsx`, `templates/page.tsx`, `worksheets-page-client.tsx` and `PlotExportToolbar.tsx` keep their allow-listed overlay string and lose the rest.)
- Delete: `apps/web/components/forum/forum-background.tsx`

**Tier:** integration

**Interfaces:**
- Consumes: `FILES`, `hits` (Task 7, `apps/web/test/design/no-gradients.test.ts`); `sourceFiles`, `stringLiterals`, `classTokens`, `baseOf`, `lineOf` (Task 6, `apps/web/test/design/scan.ts`); `codeFiles`, `baseOf`, `DRY_RUN`, `rewriteLiterals`, `WEB_ROOT` (Task 7, `apps/web/scripts/codemods/class-tokens.mjs`); `contrastRatio`, `paintOver`, `readTokensTheme`, `resolveToken`, `SCHEME_NAME`, `SCHEMES`, `toGamma` (Task 1, `apps/web/test/design/colour-math.ts`) and `encoded` (`apps/web/test/wcag-contrast.ts`, existing); `--color-background` (= `var(--color-paper)`), `--color-foreground` (= `var(--color-ink)`) and `--color-border` (= `var(--color-rule)`) in `styles/tokens.css` (Task 1); `overlay` and `page-gutter` (Task 4, `app/globals.css`); the CSS side of the delete list (Task 4: no `infinite` left in `app/globals.css`, no `.glass*` utilities); the home page already free of loops, glass, noise and its two fixed backdrops (Task 9); the inline `boxShadow` sweep (Task 8).
- Produces: the P13 invariant (`motion.test.ts`: no CSS `infinite`, no looping animation class, and an endless Motion `repeat` only in the state-bound files of its allowlist, four after the S2 fix wave with one repeat each, as a per-file count map (ruling 74 removed the Transformer's decorative halo)), "zero gradient text, glow shadows or decorative loops in `app/` and `components/`" (acceptance 3) and "no fixed decorative backdrop" (ruling 15: a fixed full-screen layer exists only as a dialog scrim with a positive z-index), and "blur glass only on true overlays" (ruling 20: `backdrop-blur*` only in the files and counts of `BLUR_OVERLAYS` in `no-gradients.test.ts`). The nav is the one `overlay` user outside the overlay files, and its column is `page-gutter` (pinned by `navigation.test.tsx`); the three controls floating over the `UnifiedGraphRenderer` canvas are opaque `bg-background` panels with a `border-border` hairline, as the Plot2D annotation toolbar already is (`components/plots/Plot2D.tsx:601-606`), pinned by `UnifiedGraphRenderer.controls.test.ts`.

P13 (spec 2): "No infinite CSS animation in the product … `apps/web/test/design/motion.test.ts`: no `infinite` in any `*.css` under `apps/web` and no `animate-pulse`, `animate-gradient`, `animate-mesh`, `animate-float`, `animate-pulse-glow` class strings in `app/` or `components/`." Spec 5.8 S2 rows: the loops and their inline `animation: 'float …'` styles (`matrix/page.tsx` and pages found by grep: `complex/page.tsx` on 2026-11-16), `.glass*` on content ("kept only for the scrolled nav and overlays, as one `@utility overlay`"), and "The forum aurora (`@property` block and keyframes) … `ForumBackground`". The CSS side went in Task 4; this task removes the call sites. `ForumBackground` renders nothing but the aurora, a noise wash and a dot grid, so it is deleted with its four call sites (spec 6.2 says "Delete: nothing", but 5.8 names `ForumBackground` on the delete list; the self-review records this). Loading skeletons lose their pulse and become static muted blocks, as P13 requires; `animate-spin` spinners are not on P13's list and stay.

Decorative backdrops (ruling 15, widening spec 5.8's list, which named the home mesh and noise, the `/matrix` and `/complex` orbs and `ForumBackground`; spec-delta records the widened list): every fixed full-screen layer painted behind a page goes, because a half-migrated look (ink on paper on some pages, orbs and meshes on others) is worse than either state. The list is derived by grep, not by hand: `git grep -nE "fixed inset-0" -- apps/web/app apps/web/components ':!*.test.*'` prints 34 lines on 2026-11-17 (HEAD d80c34a); 29 are decorative layers, four are dialog scrims with `z-50` or `z-[100]` (`settings/page.tsx:171`, `worksheets/worksheets-page-client.tsx:397`, `command-palette.tsx:201`, `ui/dialog.tsx:47`) and one is a comment in `forum-background.tsx:57`. The same 29 come out of the test's rule run over the literals as `scan.ts` reads them. Task 9 deletes the home page's two; the backdrop test below lists the other 27 class strings in 22 files, and Step 4 hand edit 2 deletes each (with `ForumBackground` in hand edit 3). A layer is decorative when it is `fixed inset-0` with no positive z-index: it sits behind the content (`-z-10`, or no z-index and `pointer-events-none`) and holds only gradients, orbs, noise, dot grids or SVG texture; none of the 27 holds text or a control (each was read on 2026-11-17).

Blur glass on content (ruling 20): `backdrop-blur*` on anything that is not a true overlay is the glass the spec retires, spelled as utilities, and a blur over flat paper costs compositing for nothing. After Task 4 the tree holds 244 `backdrop-blur*` tokens in 65 files under `app/` and `components/` (`git grep -oP '(?<![A-Za-z0-9_-])backdrop-blur' -- apps/web/app apps/web/components ':!*.test.*' | wc -l` prints `244`; re-run on 2026-11-18, it prints `245` in 66 files at d80c34a and at adee02d, and Task 4 removes `components/calculator/display.tsx:108`'s `backdrop-blur-md` (ruling 56); Tasks 5-9 change none of them). True overlays keep the blur, as an explicit allow-list the test pins file by file: the overlay primitives (`components/ui/dialog.tsx` `DialogOverlay`, `components/layout/command-palette.tsx`'s overlay), the two AlertDialog scrims (`fixed inset-0 z-50`, `settings/page.tsx`, `worksheets-page-client.tsx`), the sticky top bars of `/plot` (`sticky top-0 z-40` page header) and `/templates` (`sticky top-0 z-20` filter bar), under which the page scrolls as under the nav (which carries `overlay`, not a blur token), and the floating popovers and menus with a `bg-popover` fill (the `graphs-full/page.tsx` node/edge context menu and the three `DropdownMenuContent` overrides in `components/calculator/export-menu.tsx` and `components/plots/PlotExportToolbar.tsx`): 10 tokens in 9 files. Everywhere else `scripts/codemods/remove-content-blur.mjs` drops the token (any variant) and makes a translucent paper fill in the same class string opaque: `bg-card/NN` -> `bg-card`, `bg-background/NN` -> `bg-background`, and a gradient whose every stop is `background/NN` or `card/NN` (the old `GLASS` spelling, `bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60`) -> `bg-card`; `bg-muted/NN` stays (a tint, not glass). Since `--color-card` and `--color-background` are both `--color-paper` (Task 1), paper at any opacity over the paper page composites to paper, so these surfaces look the same and their text contrast is unchanged. Anything the rule cannot decide (another translucent fill, a hue gradient, a fill outside the string) is a `hand` line of the dry run, settled by the table in Step 4 hand edit 9. `share-button.tsx`'s popover panel floats but loses its blur: its fill is opaque `bg-popover`, so the blur painted nothing; the `formulas/page.tsx` sticky side panel (`sticky top-24`) is content. Hand edit 4's `glassPanel` constant in `graphs-full/page.tsx` is a paper-gradient string the codemod makes `border border-border bg-card`.

The complex page's inline colours (wave C input "convert the 69 inline oklch colours", `later/waveC-followups.md`): on 2026-11-17 `app/[locale]/complex/page.tsx` holds 65 lines with `oklch(`; 23 of them are `light-dark()` lines (wave C already paired them), leaving 42 lines of raw `oklch()` (`grep -n "oklch(" … | grep -vc light-dark` prints 42). So no conversion is left to do here. Of the 42: Task 7's hand edits already deleted 4 (the gradient-text styles at lines 95, 143, 424, 506); Task 8 deleted 8 (the inline `boxShadow` glows at 160, 182, 267, 289, 319, 341, 371, 393); this task deletes 3 with the backdrop (the orb gradients at lines 33, 43, 52); the other 27 (the icon badge at 77, 78, 83, the four feature cards' borders, washes and dots at 159-392, the accent border at 468, the panel at 519 and 526) are page decoration that stays for the S3+ page work, and Task 14's raw-colour ratchet counts them. (The S2 fix wave later deleted 8 of the 27, the four feature cards' hover washes and corner orbs, under ruling 73; the section wash stays for S3.)

- [ ] **Step 1: Pre-flight.** `git status --porcelain -- apps/web/app apps/web/components` lists none of the files this task touches (dirty-file rule). Re-check against the codemod's `changed` list after Step 4.

- [ ] **Step 2: Failing tests.** Create `apps/web/test/design/motion.test.ts`:

```ts
/** P13: motion only when the truth of something changes (spec 2, 5.5). */
import { describe, expect, it } from 'vitest';
import { lineOf, sourceFiles } from './scan';

describe('P13 motion', () => {
  it('no *.css file under apps/web says infinite', () => {
    const found = sourceFiles(['.'], ['.css'], { includeTests: true }).flatMap((file) =>
      [...file.text.matchAll(/infinite/g)].map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
    );
    expect(found).toEqual([]);
  });

  // animate-ping and animate-bounce are infinite in Tailwind's theme. share-dialog.tsx
  // pings only while its status is 'connecting', a state that ends, so it is the one
  // allowed site; a new file or a changed count fails (ruling 80).
  it('no looping animation class in app/ or components/ beyond the state-bound ping', () => {
    const pattern =
      /(?<![A-Za-z0-9_-])animate-(?:pulse|ping|bounce|gradient|mesh|float|pulse-glow)(?![A-Za-z0-9_-])/g;
    const counts: Record<string, number> = {};
    for (const file of sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css'])) {
      const n = [...file.text.matchAll(pattern)].length;
      if (n > 0) counts[file.rel] = n;
    }
    expect(counts).toEqual({ 'components/worksheet/share-dialog.tsx': 1 });
  });

  // An endless Motion loop is allowed only where it shows a live state (a running
  // step, an active node, a computing indicator); a decorative one is not. Each entry
  // is a file and the number of endless repeats it keeps (ruling 74); a new file or a
  // changed count fails.
  it('an endless Motion repeat appears only in the state-bound allowlist', () => {
    const STATE_BOUND: Readonly<Record<string, number>> = {
      'components/algorithms/PageRankGraphRenderer.tsx': 1,
      'components/algorithms/QuantumSimulator.tsx': 1,
      'components/algorithms/ZKPComputeVisualizer.tsx': 1,
      'components/chaos/bifurcation-diagram-renderer.tsx': 1,
    };
    const pattern = /repeat:[ ]*(?:Infinity|Number[.]POSITIVE_INFINITY|Number[.]MAX_SAFE_INTEGER)/g;
    const counts: Record<string, number> = {};
    for (const file of sourceFiles(['app', 'components'], ['.ts', '.tsx'])) {
      const n = [...file.text.matchAll(pattern)].length;
      if (n > 0) counts[file.rel] = n;
    }
    expect(counts).toEqual(STATE_BOUND);
  });
});
```

Append to `apps/web/test/design/no-gradients.test.ts`:

```ts
// Ruling 20: blur glass only on true overlays. Each entry is a file and the number of
// backdrop-blur tokens it keeps: the overlay primitives, the two AlertDialog scrims
// (fixed inset-0 z-50), the sticky top bars of /plot and /templates, and the floating
// popovers and menus with a bg-popover fill. A new file or a changed count fails.
const BLUR_OVERLAYS: Readonly<Record<string, number>> = {
  'app/[locale]/graphs-full/page.tsx': 1,
  'app/[locale]/plot/page.tsx': 1,
  'app/[locale]/settings/page.tsx': 1,
  'app/[locale]/templates/page.tsx': 1,
  'app/[locale]/worksheets/worksheets-page-client.tsx': 1,
  'components/calculator/export-menu.tsx': 1,
  'components/layout/command-palette.tsx': 1,
  'components/plots/PlotExportToolbar.tsx': 2,
  'components/ui/dialog.tsx': 1,
};

describe('glow, decorative loops and glass (spec 5.1, 5.8)', () => {
  it('no shadow-glow, animate-gradient, animate-float or animate-mesh', () => {
    expect(hits(/shadow-glow|animate-gradient|animate-float|animate-mesh/g)).toEqual([]);
  });

  it('no inline infinite animation style', () => {
    expect(hits(/animation:[ ]*['"`][^'"`]*infinite/g)).toEqual([]);
  });

  it('no glass utility or glass wording', () => {
    expect(hits(/(?<![A-Za-z0-9_-])glass(?:-light|-heavy)?(?![A-Za-z0-9_-])/gi)).toEqual([]);
  });

  it('no noise utility in a class string', () => {
    const found = FILES.flatMap((file) =>
      stringLiterals(file.text)
        .filter((literal) => {
          const tokens = classTokens(literal.body);
          return tokens.length > 1 && tokens.includes('noise');
        })
        .map((literal) => `${file.rel}:${lineOf(file.text, literal.start)}`),
    );
    expect(found).toEqual([]);
  });

  it('ForumBackground is gone', () => {
    expect(hits(/ForumBackground|forum-background|forum-aurora/g)).toEqual([]);
  });

  // Ruling 15: a fixed full-screen layer is allowed only as a dialog scrim, which
  // stacks above the page (a positive z-index); a fixed layer behind it is decoration.
  it('no fixed decorative backdrop', () => {
    const found = FILES.flatMap((file) =>
      stringLiterals(file.text)
        .filter((literal) => {
          const bases = classTokens(literal.body).map(baseOf);
          return bases.includes('fixed') && bases.includes('inset-0') && bases.some((b) => b.startsWith('z-')) === false;
        })
        .map((literal) => `${file.rel}:${lineOf(file.text, literal.start)}`),
    );
    expect(found).toEqual([]);
  });

  it('blur glass only on the overlay allow-list (ruling 20)', () => {
    const counts: Record<string, number> = {};
    for (const hit of hits(/(?<![A-Za-z0-9_-])backdrop-blur(?![A-Za-z0-9_])/g)) {
      const rel = hit.slice(0, hit.indexOf(':'));
      counts[rel] = (counts[rel] ?? 0) + 1;
    }
    expect(counts).toEqual(BLUR_OVERLAYS);
  });
});
```

Create `apps/web/components/algorithms/UnifiedGraphRenderer.controls.test.ts` (ruling 16):

```ts
/**
 * The three controls that float over the graph canvas (zoom buttons, zoom
 * level, hovered-node hint) are opaque paper panels with a hairline rule, as
 * the Plot2D annotation toolbar is: their text never sits on graph lines, so
 * its contrast is ink on paper, which must reach 4.5:1 in both schemes.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  paintOver,
  readTokensTheme,
  resolveToken,
  SCHEME_NAME,
  SCHEMES,
  toGamma,
} from '@/test/design/colour-math';
import { baseOf, classTokens, stringLiterals } from '@/test/design/scan';
import { encoded } from '@/test/wcag-contrast';

const SOURCE = readFileSync(path.join(import.meta.dirname, 'UnifiedGraphRenderer.tsx'), 'utf8');

/** Each control's class string, found by its position utilities. */
const CONTROLS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['zoom buttons', ['absolute', 'top-4', 'right-4']],
  ['zoom level', ['absolute', 'bottom-4', 'right-4']],
  ['hovered-node hint', ['absolute', 'bottom-4', 'left-4']],
];

function classesOf(position: readonly string[]): string[] {
  const matches = stringLiterals(SOURCE)
    .map((literal) => classTokens(literal.body))
    .filter((tokens) => position.every((token) => tokens.includes(token)));
  expect(matches, position.join(' ')).toHaveLength(1);
  return matches[0] ?? [];
}

describe('UnifiedGraphRenderer floating controls (ruling 16)', () => {
  for (const [name, position] of CONTROLS) {
    it(`the ${name} panel is opaque paper with a hairline border`, () => {
      const classes = classesOf(position);
      expect(classes).toEqual(expect.arrayContaining(['bg-background', 'border', 'border-border']));
      const bases = classes.map(baseOf);
      expect(bases.filter((b) => /^(?:glass|overlay|backdrop-blur|bg-transparent|bg-background[/])/.test(b))).toEqual([]);
    });
  }

  const theme = readTokensTheme();
  for (const scheme of SCHEMES) {
    it(`ink on the controls' paper reaches 4.5:1 (${SCHEME_NAME[scheme]})`, () => {
      const background = resolveToken('--color-background', scheme, theme);
      expect(background.alpha).toBe(1);
      for (const encode of [toGamma, encoded]) {
        const paper = encode(background.colour);
        const ink = paintOver(resolveToken('--color-foreground', scheme, theme), paper, encode);
        expect(contrastRatio(ink, paper)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
```

Append to the `describe('Navigation', …)` block of `apps/web/components/layout/navigation.test.tsx` (its mocks make `t(key)` return the key):

```tsx
  it('is the one overlay surface outside the overlay primitives, with a page-gutter column (Tasks 4, 10)', () => {
    render(<Navigation />);
    const nav = screen.getByRole('navigation', { name: 'accessibility.mainNavigation' });
    expect(nav).toHaveClass('sticky', 'overlay', 'border-b', 'border-border');
    expect(nav).not.toHaveClass('glass-heavy');
    expect(nav.querySelector(':scope > .page-gutter')).not.toBeNull();
    expect(nav.querySelector(':scope > .container')).toBeNull();
  });
```

Run (from the repository root): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/motion.test.ts apps/web/test/design/no-gradients.test.ts apps/web/components/algorithms/UnifiedGraphRenderer.controls.test.ts apps/web/components/layout/navigation.test.tsx`
Expected: FAIL (exit 1): 13 failed, 15 passed: motion 2 failed/1 passed; no-gradients 7 failed, and its 8 cases of Tasks 7-8 pass; the controls test 3 failed (each class string carries `glass-light` or `glass-heavy` and no `bg-background`), 2 passed (ink on paper is 16.54:1 light and 15.54:1 dark by `test/wcag-contrast.ts`, the 5.2 row Task 1 pins, and `--color-background` is opaque); navigation 1 failed (the nav carries `glass-heavy` and `container`), 4 passed. Counted with `git grep` on HEAD d80c34a minus what Task 9 deletes from the home page:
  - motion, looping classes: 25 hits in 20 files (29 lines in 21 files before Task 9), among them `components/ui/skeleton.tsx`, `components/calculator/shortcuts-modal.tsx:440` and `components/worksheet/share-dialog.tsx:89`. The CSS case passes (Task 4 removed every `infinite` from `app/globals.css`).
  - motion, endless Motion repeat (`git grep -nE 'repeat: *(Infinity|Number[.]POSITIVE_INFINITY)' -- apps/web/app apps/web/components ':!*.test.*'` prints 32 lines in 16 files at HEAD d80c34a): the five allowlisted files plus 11 more, the backdrops of `app/[locale]/{graphs-full/page,learn/learn-content,ml-algorithms/page,pde/3d/pde-3d-client,plot/page,practice/page,problems/problems-page-client,settings/page,solver/solver-content,units/units-client}.tsx` (hand edit 2 deletes them) and the decorative origin pulse of `components/plots/PolarAxisLabels.tsx:177` (hand edit 8).
  - `shadow-glow|animate-gradient|animate-float|animate-mesh`: 1 hit, `app/[locale]/share/[code]/shared-calculation-view.tsx:89` (`animate-mesh`).
  - inline infinite animation: 6 hits, the orbs at `app/[locale]/complex/page.tsx:34,44,53` and `app/[locale]/matrix/page.tsx:64,74,83`.
  - glass: 25 hits in 15 files: the classes in `share/[code]/shared-calculation-view.tsx`, `components/algorithms/UnifiedGraphRenderer.tsx` (3), `components/calculator/{display,history}.tsx`, `components/layout/navigation.tsx` (6), and the wording in comments of `forum/page.tsx`, `matrix/page.tsx` (2), `problems/problems-page-client.tsx` (2), `units/page.tsx`, `components/calculator/{share-button,shortcuts-modal,stats-panel}.tsx`, `components/forum/{post-form,user-profile-card}.tsx`, `components/math/taylor-series-visualizer.tsx`.
  - noise class: 7 class strings in 6 files (`profile/page`, `share/[code]/shared-calculation-view` (2), `stats/page`, `worksheet/page`, `components/calculator/{display,history}`).
  - `ForumBackground`: the import and element in the four forum pages and the component file itself (the three test mocks are excluded: `FILES` skips tests).
  - fixed decorative backdrop: 27 class strings in 22 files, under `app/[locale]/`: `complex/page.tsx:24`, `game-theory/page.tsx:235`, `gpu-lab/page.tsx:177`, `graphs-full/page.tsx:1426`, `learn/learn-content.tsx:140`, `matrix/page.tsx:36`, `ml-algorithms/page.tsx:98`, `not-found.tsx:31`, `pde/3d/pde-3d-client.tsx:258`, `plot/page.tsx:807`, `practice/page.tsx:138`, `problems/problems-page-client.tsx:107`, `profile/page.tsx:14,23`, `settings/page.tsx:242`, `share/[code]/shared-calculation-view.tsx:89,97`, `solver/solver-content.tsx:169`, `stats/page.tsx:35,47`, `symbolic/symbolic-page-client.tsx:104`, `templates/page.tsx:1026`, `units/units-client.tsx:53`, `worksheet/page.tsx:29,41,48`; and `components/forum/forum-background.tsx:43`. The four dialog scrims (`z-50`, `z-[100]`) pass.
  - blur glass (ruling 20): the received map names 65 files with 244 `backdrop-blur*` tokens against the allow-list's 9 files and 10 tokens (the 9 files already hold exactly their allowed count among the 244).

- [ ] **Step 3: The decorative-class codemod.** Create `apps/web/scripts/codemods/remove-decor-classes.mjs`:

```js
// Run once (spec 5.8 and P13), review the diff, and delete in Task 17 of the
// S2 plan. Removes looping animation, glass and noise class tokens. A token is
// removed only from a literal that looks like a class string (more than one
// token, or a token with a hyphen), so a lone 'noise' value is left alone.
// Prints "changed <path>" per rewritten file (with --dry-run: per file it
// would rewrite, writing nothing).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

const DROP = new Set([
  'animate-pulse',
  'animate-gradient',
  'animate-mesh',
  'animate-float',
  'animate-pulse-glow',
  'animate-shimmer',
  'animate-spin-slow',
  'glass',
  'glass-light',
  'glass-heavy',
  'noise',
]);

for (const rel of codeFiles(['app', 'components'])) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  const next = rewriteLiterals(source, (tokens) => {
    const drop = new Set();
    tokens.forEach((token, k) => {
      const base = baseOf(token);
      const classLike = tokens.length > 1 || base.includes('-');
      if (classLike && DROP.has(base)) drop.add(k);
    });
    return drop.size === 0 ? null : { drop, add: [] };
  });
  if (next === null) continue;
  if (DRY_RUN === false) writeFileSync(file, next);
  console.log(`changed ${rel}`);
}
```

Then create `apps/web/scripts/codemods/remove-content-blur.mjs` (ruling 20; the overlay allow-list it encodes is the test's `BLUR_OVERLAYS`):

```js
// Run once (ruling 20), review the diff, and delete in Task 17 of the S2 plan.
// Blur glass on content goes. Outside the overlay allow-list, a class string
// loses every backdrop-blur token (any variant), and a translucent paper fill
// in the same string becomes opaque: bg-card/NN -> bg-card, bg-background/NN
// -> bg-background, and a gradient whose stops are all background/NN or
// card/NN -> bg-card. bg-muted/NN stays (a tint, not glass). Prints
// "changed <path>" per rewritten file (with --dry-run: per file it would
// rewrite, writing nothing), "keep <path>:<line>" per allow-listed overlay
// string it leaves alone, and "hand <path>:<line>" per rewritten string whose
// remaining fill it cannot decide (another translucent fill, a hue gradient,
// or no fill in the string): Task 10 Step 4's hand-edit table settles each.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

// Ruling 20's overlay allow-list; test/design/no-gradients.test.ts pins the same files and counts.
const OVERLAY_PRIMITIVES = new Set(['components/ui/dialog.tsx', 'components/layout/command-palette.tsx']);
const OVERLAY_HOSTS = new Set([
  'app/[locale]/graphs-full/page.tsx',
  'app/[locale]/plot/page.tsx',
  'app/[locale]/settings/page.tsx',
  'app/[locale]/templates/page.tsx',
  'app/[locale]/worksheets/worksheets-page-client.tsx',
  'components/calculator/export-menu.tsx',
  'components/plots/PlotExportToolbar.tsx',
]);
const BLUR = /^backdrop-blur(?:-|$)/;
const POSITIVE_Z = /^z-(?:[1-9][0-9]*|[[][1-9][0-9]*])$/;
const PAPER_FILL = /^bg-(?:card|background)[/][0-9]+$/;
const PAPER_STOP = /^(?:from|via|to)-(?:card|background)[/][0-9]+$/;
const STOP = /^(?:from|via|to)-/;
const TRANSLUCENT = /^bg-[a-z].*[/][0-9]+$/;
// A surface token has no variant, or only dark: and breakpoints; hover:, focus: and data-[…]: fills are states.
const SURFACE_VARIANTS = /^(?:(?:dark|sm|md|lg|xl|2xl):)*$/;

/** A true overlay: a dialog scrim, a sticky top bar, or a floating popover or menu. */
function isOverlay(bases) {
  const scrim = bases.includes('fixed') && bases.includes('inset-0') && bases.some((b) => POSITIVE_Z.test(b));
  const stickyBar = bases.includes('sticky') && bases.includes('top-0');
  const popover = bases.some((b) => b === 'bg-popover' || b.startsWith('bg-popover/'));
  return scrim || stickyBar || popover;
}

function lineAt(source, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

for (const rel of codeFiles(['app', 'components'], OVERLAY_PRIMITIVES)) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  const keeps = [];
  const hands = [];
  const next = rewriteLiterals(source, (tokens, { start }) => {
    const bases = tokens.map(baseOf);
    if (bases.some((b) => BLUR.test(b)) === false) return null;
    if (OVERLAY_HOSTS.has(rel) && isOverlay(bases)) {
      keeps.push(lineAt(source, start));
      return null;
    }
    const drop = new Set();
    const add = new Set();
    bases.forEach((base, k) => {
      if (BLUR.test(base)) drop.add(k);
      // Only an unprefixed fill is the element's surface; hover: and dark: fills are states.
      if (tokens[k] === base && PAPER_FILL.test(base)) {
        drop.add(k);
        add.add(base.slice(0, base.indexOf('/')));
      }
    });
    const gradient = bases.findIndex((b, k) => tokens[k] === b && b.startsWith('bg-linear-'));
    const stops = bases.flatMap((b, k) => (STOP.test(b) ? [k] : []));
    const paperGradient =
      gradient !== -1 && stops.length > 0 && stops.every((k) => tokens[k] === bases[k] && PAPER_STOP.test(bases[k]));
    if (paperGradient) {
      drop.add(gradient);
      for (const k of stops) drop.add(k);
      add.add('bg-card');
    }
    const kept = bases.filter(
      (b, k) => drop.has(k) === false && SURFACE_VARIANTS.test(tokens[k].slice(0, tokens[k].length - b.length)),
    );
    for (const token of add) if (kept.includes(token)) add.delete(token);
    const undecided =
      kept.some((b) => TRANSLUCENT.test(b) && b.startsWith('bg-muted/') === false) ||
      kept.some((b) => b.startsWith('bg-linear-') || b.startsWith('bg-radial-')) ||
      (kept.some((b) => b.startsWith('bg-')) === false && add.size === 0);
    if (undecided) hands.push(lineAt(source, start));
    return { drop, add: [...add] };
  });
  for (const line of keeps) console.log(`keep ${rel}:${line}`);
  if (next === null) continue;
  if (DRY_RUN === false) writeFileSync(file, next);
  console.log(`changed ${rel}`);
  for (const line of hands) console.log(`hand ${rel}:${line}`);
}
```

- [ ] **Step 4: Dry run, run once, then the hand edits.** From the repository root:

Run: `node apps/web/scripts/codemods/remove-decor-classes.mjs --dry-run; echo "exit=$?"; git status --porcelain -- apps/web/app apps/web/components`
Expected: 26 `changed` lines (the sweep list above, after Task 9), `exit=0`, and `git status` prints nothing (the dry run wrote no file). A different count means the tree moved: stop and report the paths that differ from the step's list (Global Constraints, Codemods).

Run: `node apps/web/scripts/codemods/remove-decor-classes.mjs > .claude/run/2026-11-16/logs/s2-decor.txt; echo "exit=$?"; grep -c '^changed' .claude/run/2026-11-16/logs/s2-decor.txt`
Expected: `exit=0`, then `26`.

Run: `node apps/web/scripts/codemods/remove-content-blur.mjs --dry-run > .claude/run/2026-11-16/logs/s2-blur-dry.txt; echo "exit=$?"; for k in changed keep hand; do grep -c "^$k" .claude/run/2026-11-16/logs/s2-blur-dry.txt; done; grep '^keep' .claude/run/2026-11-16/logs/s2-blur-dry.txt; git status --porcelain -- apps/web/app apps/web/components`
Expected: `exit=0`, then `61`, `8`, `95` (the scratch run's `62` and `96` less `components/calculator/display.tsx`, whose one blur line Task 4 removed, ruling 56); the eight `keep` lines `app/[locale]/graphs-full/page.tsx:776`, `app/[locale]/plot/page.tsx:835`, `app/[locale]/settings/page.tsx:171`, `app/[locale]/templates/page.tsx:1081`, `app/[locale]/worksheets/worksheets-page-client.tsx:397`, `components/calculator/export-menu.tsx:106`, `components/plots/PlotExportToolbar.tsx:494`, `components/plots/PlotExportToolbar.tsx:519` (line numbers of the 2026-11-17 scratch run; the two overlay primitives are skipped files and print nothing); `git status` lists only the decorative-class codemod's 26 files (the dry run wrote nothing). Measured on a scratch export of d80c34a after Tasks 2, 5-9 and the run above; a different count means the tree moved: stop and report the paths that differ from the step's list (Global Constraints, Codemods); a missing or new `keep` line is a stop as well (the allow-list is the test's).

Run: `node apps/web/scripts/codemods/remove-content-blur.mjs > .claude/run/2026-11-16/logs/s2-blur.txt; echo "exit=$?"; cmp .claude/run/2026-11-16/logs/s2-blur-dry.txt .claude/run/2026-11-16/logs/s2-blur.txt && echo same; git grep -oP '(?<![A-Za-z0-9_-])backdrop-blur' -- apps/web/app apps/web/components ':!*.test.*' | wc -l`
Expected: `exit=0`, `same`, then `10` (234 tokens dropped from the 244 Task 4 leaves; on the scratch run 62 files, +240/-253 lines: 13 lines of multi-line class strings held only the blur token; without `display.tsx:108`, which Task 4 removed (ruling 56), 61 files, +239/-252).

Hand edits (re-read each file first):
  1. `components/layout/navigation.tsx`: the codemod removed `glass-heavy` from the sticky header (it reads `sticky top-0 z-50 w-full` after Task 8 dropped `shadow-sm`) and from the five dropdown contents. Add `overlay border-b border-border` to the sticky header's class string (spec 5.7 item 1: glass only once scrolled; the scroll-dependent state, `overlay` with `shadow-overlay`, is S6's nav work, recorded in spec 6.6). The dropdown contents already get paper-raised and the overlay shadow from `DropdownMenuContent` (Task 6); leave them. Delete the `{/* Subtle gradient border at bottom */}` comment and the `<div className="absolute bottom-0 left-0 right-0 h-px bg-linear-to-r/oklab from-transparent via-primary/30 to-transparent" />` below it (navigation.tsx:167-168): the `border-b border-border` hairline replaces it. In the header's inner wrapper replace `container flex h-14 items-center min-w-0` (navigation.tsx:170 on 2026-11-17) with `page-gutter flex h-14 items-center min-w-0` (Task 4's page column; design-system-ux-15). The new `navigation.test.tsx` case pins all three.
  2. Every fixed decorative backdrop (ruling 15; the backdrop case of Step 2 lists them). Delete each layer with all its children and the `{/* … */}` comment lines directly above it; keep the page wrapper and everything after the layer. Line ranges are HEAD d80c34a (2026-11-17), comment lines included; re-read each file, since earlier tasks re-wrapped some lines. Under `app/[locale]/`:
     - `complex/page.tsx:23-66` (gradient base, the three orbs with `animation: 'float …'`, dot grid). The complex page's other raw `oklch()` lines stay (see the paragraph above Step 1).
     - `game-theory/page.tsx:233-241` (`{/* Background texture */}` and an SVG-noise `<div … />`).
     - `gpu-lab/page.tsx:175-185`, `templates/page.tsx:1024-1035` (ambient gradient `<div … />`s).
     - `graphs-full/page.tsx:1425-1483` (orbs), `matrix/page.tsx:35-96` (gradient base, noise `<svg>`, the three orbs with `animation: 'float …'`, dot grid), `ml-algorithms/page.tsx:97-161`, `not-found.tsx:30-37`, `plot/page.tsx:806-827`, `settings/page.tsx:241-263`, `solver/solver-content.tsx:166-231` (three comment lines 166-168).
     - `pde/3d/pde-3d-client.tsx:257-290`, then the `FloatingOrb` component (lines 88-124 with its three-line `// ---` header and the blank line after it): the backdrop was its only caller.
     - `problems/problems-page-client.tsx:104-186` (the three-line `{/* --- Animated background layer … --- */}` comment and the layer).
     - `profile/page.tsx:13-23` (the gradient layer and the noise layer the codemod emptied), `stats/page.tsx:33-47` (comment, mesh layer, comment, emptied noise layer), `worksheet/page.tsx:27-48` (comment, gradient layer, comment, dot grid, emptied noise layer), `share/[code]/shared-calculation-view.tsx:87-97` (the `{/* Mesh gradient background */}` comment, the mesh layer, now a static radial gradient without `animate-mesh`, and the emptied noise layer; the twin of the home mesh Task 9 removed).
     - Backdrops written as a component: delete the component with its header comment and every element that renders it. `learn/learn-content.tsx`: `AnimatedBackground` (the `// ─── Animated Background Orbs` divider at 87 through the closing brace at 194) and, at 367-368, `{/* Decorative animated background */}` with `<AnimatedBackground shouldReduceMotion={shouldReduceMotion} />` (`shouldReduceMotion` keeps its other uses). `practice/page.tsx`: `AnimatedBackground` (divider 134 through 230) and its two elements at 430 and 482 (`prefersReduced` keeps its other uses). `units/units-client.tsx`: the exported `UnitsBackground` (its doc comment 46-50 through 144); in `units/page.tsx` the import on line 5 becomes `import { UnitsCategories } from './units-client';` and lines 193-194 (`{/* Animated gradient background with floating orbs and noise texture */}`, `<UnitsBackground />`) go; in `units/page.test.tsx:13` the mock becomes `vi.mock('./units-client', () => ({ UnitsCategories: () => null }));` (a mock of a deleted export, not an assertion).
     - `symbolic/symbolic-page-client.tsx`: `AnimatedBackground` (header 98-100, function 102-192) also carries the `<style>` that defines the finite entrance keyframes `symbolic-fade-up` and `symbolic-card-up`, which the header (216, 250, 272) and the cards (343, 424) use. Replace lines 98-192 with the component below (the three `symbolic-orb*` keyframes go with the orbs) and the element at 209 with `<EntranceKeyframes />`:

```tsx
// ---------------------------------------------------------------------------
// Entrance keyframes for the header and the cards (finite, run once)
// ---------------------------------------------------------------------------

function EntranceKeyframes() {
  return (
    <style
      // biome-ignore lint/security/noDangerouslySetInnerHtml: static CSS keyframes only
      dangerouslySetInnerHTML={{
        __html: `
@keyframes symbolic-fade-up {
  from { opacity: 0; transform: translateY(24px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes symbolic-card-up {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
`,
      }}
    />
  );
}
```

     A scan of each deletion for identifiers it leaves unused (2026-11-17) found only `FloatingOrb`; if Biome reports another unused import, constant or hook after these edits, delete it. `components/forum/forum-background.tsx` goes with hand edit 3.
  3. `app/[locale]/forum/page.tsx`, `forum/[id]/post-detail-client.tsx`, `forum/new/new-post-client.tsx`, `forum/user/[id]/user-profile-client.tsx`: delete the `ForumBackground` import and the `<ForumBackground />` element. Then `git rm apps/web/components/forum/forum-background.tsx`. Then delete the line `vi.mock('@/components/forum/forum-background', () => ({ ForumBackground: () => null }));` from `app/[locale]/forum/page.test.tsx`, `app/[locale]/forum/[id]/post-detail-client.test.tsx` and `app/[locale]/forum/[id]/post-detail-client.error.test.tsx` (lines 39, 73 and 35 on 2026-11-17): a mock of a deleted module, not an assertion.
  4. Comments that still name glass (the glass case lists them; on 2026-11-17: `app/[locale]/forum/page.tsx:9`, `matrix/page.tsx:133,152`, `problems/problems-page-client.tsx:192,253`, `units/page.tsx:249`, `components/calculator/share-button.tsx:389`, `shortcuts-modal.tsx:456`, `stats-panel.tsx:609`, `components/forum/post-form.tsx:6`, `user-profile-card.tsx:6`, `components/math/taylor-series-visualizer.tsx:1292`): reword each to what the element now is (for example "glass morphism card wrapper" becomes "ruled section"). The glass case matches `glass` only as a whole word, so then run `git grep -niE "glass[- ]?morph|glassmorphi|glass-pill|backdrop-filter blur" -- apps/web/app apps/web/components ':!*.test.*' ':!*.css'` and reword every line it prints the same way: 25 lines on the scratch export after Tasks 2 and 5-10's codemods, 10 of them listed above, the other 15 (d80c34a lines) `app/[locale]/algorithms/zero-knowledge/zero-knowledge-content.tsx:10`, `chaos/page.tsx:46`, `pde/page.tsx:8`, `plot/page.tsx:5`, `problems/problems-page-client.tsx:32`, `components/algorithms/MetaLearningPlayground.tsx:1068`, `ZKPComputeVisualizer.tsx:21`, `ZKPDemo.tsx:210`, `components/calculator/stats-panel.tsx:164`, `components/forum/post-card.tsx:6`, `components/plots/PlotContainer.tsx:5, 246, 263`, `components/plots/webgl-heatmap.tsx:9, 518`. `ZKPDemo.tsx:210` is not reworded: delete the `{/* Glass-morphism noise overlay */}` comment and the decorative SVG-noise `<div className="pointer-events-none absolute inset-0 rounded-xl opacity-[0.03]" … />` under it (lines 210-218 on d80c34a; an inline `feTurbulence` texture on `/algorithms/zero-knowledge`). Re-run the grep: it prints nothing. The `glassPanel` constant in `graphs-full/page.tsx` keeps its name (the glass case matches `glass` only as a whole word): the blur codemod already turned its value into `border border-border bg-card` (ruling 20).
  5. Any test hit the codemod could not fix (a token split across literals, a lone `'glass'` literal) is fixed by hand under the same rule.
  6. `components/algorithms/UnifiedGraphRenderer.tsx` (ruling 16): the three controls that float over the graph canvas lost `glass-light`/`glass-heavy` and now have no background, so their text and buttons sit on graph lines. Give each an opaque `bg-background border border-border`, as the Plot2D annotation toolbar has (`components/plots/Plot2D.tsx:601-606`): `absolute top-4 right-4 flex flex-col gap-2 rounded-lg p-2` (line 1125 on 2026-11-17; Task 3's `@/styles/fonts` import moves these three lines down by one) becomes `absolute top-4 right-4 flex flex-col gap-2 rounded-lg p-2 bg-background border border-border`, `absolute bottom-4 right-4 rounded-lg px-3 py-1.5 text-sm font-medium` (1164) becomes `absolute bottom-4 right-4 rounded-lg px-3 py-1.5 text-sm font-medium bg-background border border-border`, and `absolute bottom-4 left-4 rounded-lg px-4 py-2 text-sm` (1176) becomes `absolute bottom-4 left-4 rounded-lg px-4 py-2 text-sm bg-background border border-border`. Not `overlay` (translucent with a blur: graph lines show through it), not `bg-transparent`, not `bg-background/90`. The controls test pins it.
  7. Conditional `cn()` arguments the codemod emptied: delete `showOnboarding && '',` (`components/calculator/shortcuts-modal.tsx:440`) and `status === 'live' && '',` (`components/worksheet/share-dialog.tsx:89`); in `components/calculator/eigen-panel.tsx:1023` `className={cn('w-full sm:w-auto', isPending && '')}` becomes `className="w-full sm:w-auto"` (the file has four other `cn(` calls, so its `cn` import stays).
  8. `components/plots/PolarAxisLabels.tsx` (P13: a decorative loop written as a Motion transition, which no class codemod sees): delete the origin marker's pulse, the `{!reducedMotion && ( <m.div className="absolute inset-0 rounded-full bg-cyan-400/30" … transition={{ duration: 2, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }} /> )}` block (lines 168-180 at HEAD d80c34a), then `const reducedMotion = useReducedMotion();` (109; the block was its only use) and `useReducedMotion` from the `motion/react` import (13), which becomes `import { m } from 'motion/react';`. The marker `m.div` itself stays. The motion test's allowlist case pins the five state-bound loops that remain (`components/algorithms/{PageRankGraphRenderer,QuantumSimulator,TransformerVisualizer,ZKPComputeVisualizer}.tsx`, `components/chaos/bifurcation-diagram-renderer.tsx`: a computing spinner, an active quantum gate, a `verifying` ZKP cell, and the PageRank node and attention-cell highlights, each rendered from component state; a new file in that list fails the test).
  9. Blur glass the rule cannot decide (ruling 20): the 95 `hand` lines of the blur dry run, in four groups (96 on the scratch run; Task 4 removed the T line `components/calculator/display.tsx:108`, ruling 56). Line numbers are the 2026-11-17 scratch run's (Task 3's `@/styles/fonts` import moves the chaos lines down by one); locate each by content. Every one of these strings already lost its blur token.
     - P, a paper fill in a sibling string of the same element (10): `app/[locale]/algorithms/zero-knowledge/zero-knowledge-content.tsx:13`, `app/[locale]/chaos/page.tsx:49`, `components/algorithms/ZKPComputeVisualizer.tsx:72` (the `GLASS` / `GLASS_CARD` constants; the paper gradient is the string on the line above), `components/calculator/stats-panel.tsx:190, 634, 1064`, `components/plot/variable-sliders.tsx:769`, `components/plots/PlotAnalysisPanel.tsx:613`, `components/plots/PolarAnalysisPanel.tsx:589`: in the sibling string replace `bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60` with `bg-card`. `components/plots/PolarAxisLabels.tsx:209` (the angular tick labels): in the non-cardinal branch replace `bg-background/80` with `bg-background`.
     - O, already opaque (1): `components/calculator/share-button.tsx:390`: its sibling string carries opaque `bg-popover`; only the emptied string (below) and the `// glass-heavy from globals.css` comment above it (hand edit 4) change.
     - D, floating over a drawing surface (26; ruling 16's kind): `components/chaos/bifurcation-diagram-renderer.tsx:1124, 1146, 1192, 1209, 1358, 1383, 1409, 1430`, `components/chaos/logistic-map-renderer.tsx:500, 521`, `components/chaos/lorenz-3d-renderer.tsx:722, 743, 757, 772, 788, 805, 830, 833, 840`, `components/plots/webgl-heatmap.tsx:519, 525, 552`, `components/plots/webgpu-heatmap.tsx:877, 889, 921`: the translucent fill (`bg-black/40` to `bg-black/85`, and `bg-orange-500/20` on the two heatmap warnings) becomes opaque `bg-black`; borders and text stay, so their light text no longer sits on plot lines and the canvas islands keep light-on-dark (ruling 21). Inside the four panels whose children use `text-muted-foreground` (bifurcation 1358 and 1383, webgl 525, webgpu 889) those children become `text-white/70`: ink-muted on black measures 3.22:1 in the light scheme, `text-white/70` on black 9.96:1 in both. `components/calculator/shortcuts-modal.tsx:255` (the onboarding hint inside the shortcuts dialog): `bg-popover/90` becomes `bg-popover`. One panel of the same kind carries no blur token, so the dry run does not print it: the logistic map's "Rendering" badge (`components/chaos/logistic-map-renderer.tsx:626` on d80c34a, inside the `isPending` overlay over the dark canvas) is `bg-black/60 text-foreground`, theme ink on black (1.22:1 in the light scheme); `bg-black/60 text-foreground` becomes `bg-black text-white` (21:1 in both schemes, the island's light-on-dark of ruling 21).
     - T, a tint that stays (57; the 58th hand line, `components/calculator/history.tsx:41`, is hand edit 10): the translucent fill is a tint over paper, not glass, so nothing more changes: the `bg-destructive/10` error boxes (`app/[locale]/forum/[id]/post-detail-client.tsx:255, 267`, `forum/page.tsx:351`, `forum/user/[id]/user-profile-client.tsx:77, 89`); hue tint chips and badges (`pde/3d/pde-3d-client.tsx:319`, `pde/page.tsx:275`, `problems/number-theory/page.tsx:2519, 2523, 3540`, `solver/ode/page.tsx:1656`); hue-gradient cards and badges (`forum/new/new-post-client.tsx:62`, `forum/page.tsx:213, 444`, `learn/learn-content.tsx:464`, `ml-algorithms/page.tsx:307, 487`, `pde/page.tsx:659, 667, 675, 684`, `solver/ode/page.tsx:2278, 2291, 2304, 2317`, `components/plots/PlotContainer.tsx:147`, and the opaque `components/install-pwa.tsx:173`); gradients whose stops come from a variable (`forum/page.tsx:430`, `game-theory/page.tsx:818`, `units/units-client.tsx:163`, `components/forum/post-card.tsx:38`, `components/forum/post-form.tsx:154`, `components/chaos/bifurcation-diagram-renderer.tsx:1337`); fills in an inline `style` or a template hole (`matrix/page.tsx:210`, `ml-algorithms/page.tsx:625, 675, 724, 773`, `solver/solver-content.tsx:114, 343, 388`, `units/page.tsx:290`, `problems/number-theory/page.tsx:893`, `solver/ode/page.tsx:831, 1064, 1257`); `bg-muted/NN` tints in sibling strings (`pde/page.tsx:440, 448, 456, 464, 472, 480, 488, 496, 504, 512`); and `components/calculator/keyboard.tsx:132` (a fill from a sibling string).
     Then delete the five string arguments the blur codemod emptied (`'backdrop-blur-md',` became `'',`): `app/[locale]/game-theory/page.tsx:818` (an array element), `components/calculator/share-button.tsx:390`, `components/calculator/stats-panel.tsx:190, 634, 1064` (`cn()` arguments). Re-run `git diff -U0 -- apps/web/app apps/web/components | grep -nE "^[+][[:space:]]*''[,;]?$"`: it prints nothing.
     Contrast of every element that loses translucency (ruling 20), measured on the scratch run with the arithmetic of `test/wcag-contrast.ts` (`encoded`, `composite`, `luminanceOfEncoded`) and Task 1's token values, both schemes, every text colour class in the element's JSX subtree (the whole file for a class constant): 148 elements, the codemod's 113 opaque paper fills plus rows P and D (`C:/Users/alber/.claude-tmp/plan-rev/r3/blur-contrast.mjs`, output `t10-blur-contrast.txt` beside it). The paper fills change no contrast: `bg-card/NN` and `bg-background/NN` over the paper page composite to paper, the colour the opaque fill now paints. 116 elements reach 4.5:1 for every text colour in both schemes. Of the 32 flagged, 4 are the D panels the `text-white/70` edit above fixes; the other 28 were as low before this task and each falls under one of: dark-only palette text (`text-cyan-100` to `-400`, `text-indigo-300`/`-400`, `text-blue-400`, `text-amber-200` to `-400`, `text-purple-400`), which fails in the light scheme only and which Task 14 converts (ruling 17); white or `primary-foreground` text on a nested element with its own fill (a subtree-scan artefact: the text is not on the paper); reduced-alpha muted hints and icons (`text-muted-foreground/30` to `/70`, `text-primary/60` at 4.48:1), which the final fix wave then converted to solid tokens (ruling 79; `colour-evidence.test.ts` pins them).
  10. The white hairlines that were the glass's edge. The decor codemod dropped `glass` from the calculator history entry, the only thing that gave it a visible edge; what remains, `border border-white/10 … ring-1 ring-white/5 hover:ring-white/10`, is white on paper (1.00:1 light, 1.29 dark), and the hover ring is invisible in light. `components/calculator/history.tsx:41`: replace `border border-white/10 transition-all duration-300 group ring-1 ring-white/5 hover:ring-white/10` with `border border-border transition-colors duration-200 group hover:border-foreground`. Delete `ring-1 ring-white/5` from `history.tsx:97` and `display.tsx:101` (both in `components/calculator/`) and from the shared-calculation Card (`app/[locale]/share/[code]/shared-calculation-view.tsx:123`, `p-8 rounded-2xl ring-1 ring-white/5`), and delete the `'ring-1 ring-white/5',` argument at `components/calculator/share-button.tsx:388`. Contrast: the `border` rule hairline is 1.38 light and 1.40 dark (as on every Card); the ink hover border 16.54 light and 15.54 dark. Then `git grep -n "ring-white/5" -- apps/web/app apps/web/components` prints nothing.
Then format: `mapfile -t CHANGED < <(sed -n 's|^changed |apps/web/|p' .claude/run/2026-11-16/logs/s2-decor.txt); mapfile -t BLUR < <(sed -n 's|^changed |apps/web/|p' .claude/run/2026-11-16/logs/s2-blur.txt); BACKDROPS=("apps/web/app/[locale]/complex/page.tsx" "apps/web/app/[locale]/game-theory/page.tsx" "apps/web/app/[locale]/gpu-lab/page.tsx" "apps/web/app/[locale]/graphs-full/page.tsx" "apps/web/app/[locale]/learn/learn-content.tsx" "apps/web/app/[locale]/matrix/page.tsx" "apps/web/app/[locale]/ml-algorithms/page.tsx" "apps/web/app/[locale]/not-found.tsx" "apps/web/app/[locale]/pde/3d/pde-3d-client.tsx" "apps/web/app/[locale]/plot/page.tsx" "apps/web/app/[locale]/practice/page.tsx" "apps/web/app/[locale]/problems/problems-page-client.tsx" "apps/web/app/[locale]/profile/page.tsx" "apps/web/app/[locale]/settings/page.tsx" "apps/web/app/[locale]/share/[code]/shared-calculation-view.tsx" "apps/web/app/[locale]/solver/solver-content.tsx" "apps/web/app/[locale]/stats/page.tsx" "apps/web/app/[locale]/symbolic/symbolic-page-client.tsx" "apps/web/app/[locale]/templates/page.tsx" "apps/web/app/[locale]/units/units-client.tsx" "apps/web/app/[locale]/units/page.tsx" "apps/web/app/[locale]/worksheet/page.tsx"); for p in "${BACKDROPS[@]}"; do echo "$p"; done > .claude/run/2026-11-16/logs/s2-decor-backdrops.txt; pnpm.exe exec biome check --write "${CHANGED[@]}" "${BLUR[@]}" "${BACKDROPS[@]}" apps/web/components/plots/PolarAxisLabels.tsx apps/web/components/layout/navigation.tsx apps/web/components/layout/navigation.test.tsx apps/web/components/algorithms/UnifiedGraphRenderer.tsx apps/web/components/algorithms/UnifiedGraphRenderer.controls.test.ts "apps/web/app/[locale]/forum" apps/web/components/forum apps/web/components/calculator apps/web/components/math/taylor-series-visualizer.tsx apps/web/components/algorithms/MetaLearningPlayground.tsx apps/web/components/algorithms/ZKPDemo.tsx`
Expected: exit 0.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design apps/web/components/algorithms/UnifiedGraphRenderer.controls.test.ts apps/web/components/layout/navigation.test.tsx`
Expected: PASS (exit 0), every design suite green (motion 3 passed, no-gradients 15 passed), controls 5 passed, navigation 5 passed.

- [ ] **Step 5: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web`
Expected: PASS (exit 0). No test under `apps/web` asserts a looping, glass or noise class (`git grep -nE "animate-(pulse|gradient|mesh|float|shimmer|spin-slow)|glass" -- 'apps/web/*.test.ts' 'apps/web/*.test.tsx'` prints only absence assertions, in `app/globals-css.test.ts` and `components/calculator/display.test.tsx` (Task 4), `test/design/home-decoration.test.ts` (Task 9), and `test/design/no-gradients.test.ts`, `components/layout/navigation.test.tsx` and `components/algorithms/UnifiedGraphRenderer.controls.test.ts` (this task)), and the only tests that name a backdrop component are the four mocks hand edits 2 and 3 update (`git grep -nE "ForumBackground|AnimatedBackground|UnitsBackground|FloatingOrb" -- 'apps/web/*.test.ts' 'apps/web/*.test.tsx'` printed exactly those four lines on 2026-11-17); a failure that names one is a stop-and-report.

Run: `pnpm.exe exec biome check --write apps/web/scripts/codemods apps/web/test/design`, then `mapfile -t CHANGED < <(sed -n 's|^changed |apps/web/|p' .claude/run/2026-11-16/logs/s2-decor.txt); mapfile -t BLUR < <(sed -n 's|^changed |apps/web/|p' .claude/run/2026-11-16/logs/s2-blur.txt); mapfile -t BACKDROPS < .claude/run/2026-11-16/logs/s2-decor-backdrops.txt; pnpm.exe exec biome check --error-on-warnings apps/web/scripts/codemods apps/web/test/design "${CHANGED[@]}" "${BLUR[@]}" "${BACKDROPS[@]}" "apps/web/app/[locale]/units/page.test.tsx" apps/web/components/plots/PolarAxisLabels.tsx` plus every other hand-edited path of Step 4 (shell arrays do not survive between steps, so both lists are read back from the logs Step 4 wrote)
Expected: exit 0, no diagnostics (an import, constant or hook that only a deleted backdrop used would be reported here as unused).

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0 (tsc 7.1 exits 2 on a type error; a leftover `ForumBackground`, `UnitsBackground` or `AnimatedBackground` reference would fail here).

Glass, blur glass (61 files), skeletons, the nav, the graph controls, four forum pages and the 22 pages that lose their backdrop change on screen, so this task runs the signed-out e2e slice against a production build, smoke first:

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`.

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task10 e2e/smoke.spec.ts e2e/accessibility.spec.ts e2e/navigation.spec.ts e2e/forum.spec.ts e2e/forum-detail.spec.ts e2e/forum-new.spec.ts e2e/matrix.spec.ts e2e/complex.spec.ts e2e/game-theory.spec.ts e2e/graphs-full.spec.ts e2e/learn.spec.ts e2e/ml-algorithms.spec.ts e2e/pde-3d.spec.ts e2e/plot.spec.ts e2e/practice.spec.ts e2e/problems.spec.ts e2e/share.spec.ts e2e/solver.spec.ts e2e/stats.spec.ts e2e/symbolic.spec.ts e2e/units.spec.ts e2e/worksheet.spec.ts e2e/algorithms.spec.ts e2e/chaos.spec.ts e2e/fourier.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0`, `chromium exit 0`, and `chromium expected N unexpected 0 flaky 0 skipped S duration Ds` with no `  FAIL` lines (failures in `.claude/run/2026-11-16/e2e/s2-task10/chromium-failures.txt`).

```bash
mapfile -t BACKDROPS < .claude/run/2026-11-16/logs/s2-decor-backdrops.txt
git add -- apps/web/scripts/codemods/remove-decor-classes.mjs apps/web/scripts/codemods/remove-content-blur.mjs apps/web/components/plots/PolarAxisLabels.tsx apps/web/test/design/motion.test.ts apps/web/test/design/no-gradients.test.ts apps/web/components/layout/navigation.tsx apps/web/components/layout/navigation.test.tsx apps/web/components/algorithms/UnifiedGraphRenderer.tsx apps/web/components/algorithms/UnifiedGraphRenderer.controls.test.ts ":(literal)apps/web/app/[locale]/units/page.test.tsx" ":(literal)apps/web/app/[locale]/forum/page.tsx" ":(literal)apps/web/app/[locale]/forum/[id]/post-detail-client.tsx" ":(literal)apps/web/app/[locale]/forum/new/new-post-client.tsx" ":(literal)apps/web/app/[locale]/forum/user/[id]/user-profile-client.tsx" ":(literal)apps/web/app/[locale]/forum/page.test.tsx" ":(literal)apps/web/app/[locale]/forum/[id]/post-detail-client.test.tsx" ":(literal)apps/web/app/[locale]/forum/[id]/post-detail-client.error.test.tsx"
while IFS= read -r p; do git add -- "$p"; done < <(sed -n 's|^changed |:(literal)apps/web/|p' .claude/run/2026-11-16/logs/s2-decor.txt)
while IFS= read -r p; do git add -- "$p"; done < <(sed -n 's|^changed |:(literal)apps/web/|p' .claude/run/2026-11-16/logs/s2-blur.txt)
for p in "${BACKDROPS[@]}"; do git add -- ":(literal)$p"; done
git add -- apps/web/components/calculator/share-button.tsx apps/web/components/calculator/stats-panel.tsx apps/web/components/forum/post-form.tsx apps/web/components/forum/user-profile-card.tsx apps/web/components/math/taylor-series-visualizer.tsx apps/web/components/algorithms/MetaLearningPlayground.tsx apps/web/components/algorithms/ZKPDemo.tsx
git status --porcelain -- apps/web
git commit -F - <<'MSG'
refactor(web): remove decorative loops, glass and the forum aurora

scripts/codemods/remove-decor-classes.mjs strips the pulse, gradient, mesh,
float, glow, shimmer and slow-spin loops and the glass and noise utilities
from class strings (26 files); skeletons become static. The nav keeps the
one overlay surface and its column is page-gutter; the three controls over
the graph canvas become opaque paper with a hairline rule. Every fixed
decorative backdrop goes (27 layers in 22 files: orbs, meshes, noise, dot
grids, ForumBackground), so no page keeps the old look; the polar plot's
decorative origin pulse goes too. scripts/codemods/remove-content-blur.mjs
drops backdrop-blur from content (61 files) and makes translucent paper
fills opaque; true overlays keep it (10 tokens in 9 files, pinned by
no-gradients.test.ts); panels over the chaos and heatmap canvases become
opaque black. motion.test.ts enforces P13 and pins
the five state-bound Motion loops that remain. Closes design-system-ux-31 and design-system-ux-15 for the nav.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```
Expected: before the commit, `git status --porcelain -- apps/web` lists only staged entries (`M `, `A `, and `D ` for `components/forum/forum-background.tsx`, which `git rm` staged in Step 4), none with a second-column `M` and no `??`.

Ruling 60 (a second commit, `fix(web): ink for the plot tick labels, the analysis panel and the game-theory captions`): the browser smoke on the commit above gave 183 passed and 4 axe `color-contrast` failures (`/game-theory`, `/plot`, `/en/plot` light and dark) on the seven sites of the second Modify line of Files, which the deleted backdrops had kept axe from measuring. Tests first (`pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/plots/AxisLabels.test.tsx apps/web/components/plots/PlotAnalysisPanel.render.test.tsx "apps/web/app/[locale]/game-theory/page.test.tsx"`: RED 3 failed, 14 passed; GREEN 17 passed), then the edits, then `pnpm.exe exec biome check --write` and `pnpm.exe exec biome ci --error-on-warnings` on the six files and this plan, the full web Vitest project, the web typecheck, the build and the smoke above with the label `s2-task10b` (expected `unexpected 0`). Stage: `git add -- apps/web/components/plots/AxisLabels.tsx apps/web/components/plots/AxisLabels.test.tsx apps/web/components/plots/PlotAnalysisPanel.tsx apps/web/components/plots/PlotAnalysisPanel.render.test.tsx ":(literal)apps/web/app/[locale]/game-theory/page.tsx" ":(literal)apps/web/app/[locale]/game-theory/page.test.tsx" docs/superpowers/plans/2026-11-16-witness-s2-ink-and-light-foundation.md`.
---

## Task 11: Control boundaries on the worksheet editors

**Files:**
- Create: `apps/web/test/design/control-boundary.test.ts`
- Modify (the 18 sites in 15 files the test lists on 2026-11-17, Step 2 table): `apps/web/components/worksheet/cell.tsx`, `apps/web/components/worksheet/share-dialog.tsx`, `apps/web/components/forum/comment-thread.tsx`, `apps/web/components/forum/post-form.tsx`, `apps/web/components/plot/variable-sliders.tsx`, `apps/web/components/plots/FunctionInput.tsx`, `apps/web/components/plots/RelationInput.tsx`, `apps/web/app/[locale]/formulas/page.tsx`, `apps/web/app/[locale]/forum/page.tsx`, `apps/web/app/[locale]/forum/[id]/post-detail-client.tsx`, `apps/web/app/[locale]/fourier/page.tsx`, `apps/web/app/[locale]/game-theory/page.tsx`, `apps/web/app/[locale]/pde/page.tsx`, `apps/web/app/[locale]/templates/page.tsx`, `apps/web/app/[locale]/worksheets/worksheets-page-client.tsx`

**Tier:** mechanical

**Interfaces:**
- Consumes: `sourceFiles`, `lineOf` (Task 6, `apps/web/test/design/scan.ts`); `--color-input` = `--color-field` (Task 1).
- Produces: the invariant "no `<Input`, `<Textarea`, `<textarea` or `<input` whose opening tag contains `border-border`" (acceptance 14).

Spec 6.2: "`apps/web/components/worksheet/cell.tsx` (its math and markdown editors use `border-input` and drop `border-border/NN` and `bg-muted/NN`, so their boundary meets 3:1)" and "`control-boundary.test.ts` greps `app/` and `components/` for any `<Input`, `<Textarea`, `<textarea` or `<input` whose `className` contains `border-border` and fails on a hit". `--color-field` on `--color-paper` (spec 5.2 values `oklch(0.62 0.010 260)` on `oklch(0.985 0.004 95)` light, `oklch(0.52 0.012 260)` on `oklch(0.17 0.012 260)` dark) measures 3.497:1 light and 3.460:1 dark by `contrast()` of `apps/web/test/wcag-contrast.ts` (spec 5.2 prints 3.49 and 3.47); both clear 3:1. The `Input` and `Textarea` primitives (`components/ui/input.tsx:14`, `components/ui/textarea.tsx:13`) already draw `border border-input`, so at a primitive call site deleting the `border-border` override is enough; a raw `<input>` needs `border-input` written in. On 2026-11-17 the two worksheet editors' second class strings are `'bg-muted/30 border-border/50 hover:border-border focus-visible:border-primary/60'` (math, `cell.tsx:267`) and `'bg-muted/20 border-border/40 hover:border-border focus-visible:border-emerald-500/60'` (markdown, `cell.tsx:426`). Census (the test's own scan, run as a scratch Node copy over `app` and `components`, `.tsx`, tests excluded, 2026-11-17): 96 text controls in 216 files, 18 of them carry `border-border`; Tasks 7-10 run first and do not touch `border-border` tokens, so the same 18 sites are red at Step 1.

- [ ] **Step 1: Failing test.** Create `apps/web/test/design/control-boundary.test.ts`:

```ts
/** Text controls draw their boundary in --color-field, never the decorative rule (spec 5.2, 6.2). */
import { describe, expect, it } from 'vitest';
import { lineOf, sourceFiles } from './scan';

const CONTROL = /<(?:Input|Textarea|textarea|input)(?![A-Za-z0-9_])/g;

/** The opening tag from `start` to its closing `>`, skipping `>` inside braces and quotes. */
function openingTag(text: string, start: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start + 1; i < text.length; i++) {
    const ch = text[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '>' && depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

describe('control boundaries (spec 6.2, acceptance 14)', () => {
  it('no text control uses border-border', () => {
    const found = sourceFiles(['app', 'components'], ['.tsx']).flatMap((file) =>
      [...file.text.matchAll(CONTROL)]
        .filter((m) => openingTag(file.text, m.index).includes('border-border'))
        .map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
    );
    expect(found).toEqual([]);
  });
});
```

Run (repo root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/control-boundary.test.ts`
Expected: FAIL (exit 1), 1 test failed; the `found` array lists the 18 `file:line` entries of the Step 2 table (line numbers may have moved with Tasks 7-10's edits; the file set and the count are the check).

- [ ] **Step 2: Implement.** Edit only the tokens named; leave every other class (including whatever Tasks 7-10 left) alone. Rule: in the opening tag of each listed control, `border-border` and `border-border/NN` become `border-input`, except at a `<Input`/`<Textarea` primitive call site, where they are deleted (the primitive already draws `border border-input`); `hover:border-border` and `hover:border-border/NN` are deleted. Sites (2026-11-17 line of the control's `<`):

| File (under `apps/web/`) | Line | Control | Edit |
|---|---|---|---|
| `components/worksheet/cell.tsx` | 258 | `<Textarea` math editor | replace the second class string `'bg-muted/30 border-border/50 hover:border-border focus-visible:border-primary/60'` with `'focus-visible:border-ring'` |
| `components/worksheet/cell.tsx` | 416 | `<Textarea` markdown editor | replace `'bg-muted/20 border-border/40 hover:border-border focus-visible:border-emerald-500/60'` with `'focus-visible:border-ring'` (the emerald focus colour goes: colour is evidence, P11) |
| `components/worksheet/share-dialog.tsx` | 347 | `<Input` | delete `border-border/50` |
| `components/forum/comment-thread.tsx` | 210 | `<Textarea` | delete `border-border` |
| `components/forum/post-form.tsx` | 114 | `<Input` | delete `border-border` |
| `components/forum/post-form.tsx` | 129 | `<Textarea` | delete `border-border` |
| `app/[locale]/forum/page.tsx` | 270 | `<Input` | delete `border-border` |
| `app/[locale]/forum/[id]/post-detail-client.tsx` | 436 | `<Textarea` | delete `border-border` |
| `app/[locale]/fourier/page.tsx` | 342 | `<Input` | delete `border-border` |
| `app/[locale]/game-theory/page.tsx` | 113 | `<Input` | delete `border-border/50` |
| `app/[locale]/game-theory/page.tsx` | 127 | `<Input` | delete `border-border/50` |
| `components/plot/variable-sliders.tsx` | 315 | `<input` | `'bg-muted border border-border text-foreground'` becomes `'bg-muted border border-input text-foreground'` |
| `components/plots/FunctionInput.tsx` | 205 | `<input type="color"` | `border-2 border-border` becomes `border-2 border-input` |
| `components/plots/RelationInput.tsx` | 188 | `<input type="color"` | `border-2 border-border` becomes `border-2 border-input` |
| `app/[locale]/formulas/page.tsx` | 953 | `<input` search | `border border-border` becomes `border border-input` |
| `app/[locale]/pde/page.tsx` | 616 | `<input type="checkbox"` | `rounded border-border` becomes `rounded border-input` |
| `app/[locale]/templates/page.tsx` | 769 | `<input` | `'w-full rounded-md border border-border bg-background'` becomes `'w-full rounded-md border border-input bg-background'`; delete the string `'hover:border-border/80',` |
| `app/[locale]/worksheets/worksheets-page-client.tsx` | 165 | `<input` search | `border border-border` becomes `border border-input` |

The worksheet editors' muted fill (`bg-muted/NN`) goes with the spec's words; other `bg-*` tokens are out of this task. If the Step 1 run lists a site not in this table (a later commit added one), apply the same rule to it and name it in the commit body.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/control-boundary.test.ts`
Expected: PASS (exit 0), 1 test passed.

- [ ] **Step 3: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design apps/web/components/worksheet apps/web/components/forum apps/web/components/plot apps/web/components/plots`
Expected: PASS (exit 0).

Run: `pnpm.exe exec biome check --write <paths>`, then `pnpm.exe exec biome ci --error-on-warnings <paths>`, where `<paths>` is `apps/web/test/design/control-boundary.test.ts` followed by the 15 modified files of the Files list (quote the bracketed paths in Git Bash: `"apps/web/app/[locale]/forum/[id]/post-detail-client.tsx"`)
Expected: exit 0, no diagnostics.

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0.

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`, then `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task11 e2e/smoke.spec.ts e2e/worksheet.spec.ts e2e/forum.spec.ts e2e/fourier.spec.ts e2e/game-theory.spec.ts e2e/pde.spec.ts e2e/plot.spec.ts`
Expected: `web build exit 0`, then `home page rendered error boundaries (expect 0): 0`, `chromium exit 0` and `chromium expected <n> unexpected 0 flaky 0 skipped <k> duration <t>s`. Evidence limits on this host (ruling 18): the run is signed out with the database unreachable. `/worksheets` and `/forum/new` are protected routes (`lib/auth/protected-routes.ts:10`), a forum post needs the database, and no spec opens the worksheet's "Share & Collaborate" dialog (`components/worksheet/collab-bar.tsx:272`; `e2e/share.spec.ts` shares a calculation, signed in). So the controls of `worksheets-page-client.tsx`, `post-form.tsx`, `post-detail-client.tsx`, `comment-thread.tsx` and `share-dialog.tsx` render in no spec here (the signed-in `worksheet.spec` cases skip and count in `<k>`). For those the control-boundary test is the evidence. Their rendered check runs where the `chromium-auth` project runs, which needs the owner's test-database decision; this task does not wait for it.

```bash
git add -- apps/web/test/design/control-boundary.test.ts apps/web/components/worksheet/cell.tsx apps/web/components/worksheet/share-dialog.tsx apps/web/components/forum/comment-thread.tsx apps/web/components/forum/post-form.tsx apps/web/components/plot/variable-sliders.tsx apps/web/components/plots/FunctionInput.tsx apps/web/components/plots/RelationInput.tsx ":(literal)apps/web/app/[locale]/formulas/page.tsx" ":(literal)apps/web/app/[locale]/forum/page.tsx" ":(literal)apps/web/app/[locale]/forum/[id]/post-detail-client.tsx" ":(literal)apps/web/app/[locale]/fourier/page.tsx" ":(literal)apps/web/app/[locale]/game-theory/page.tsx" ":(literal)apps/web/app/[locale]/pde/page.tsx" ":(literal)apps/web/app/[locale]/templates/page.tsx" ":(literal)apps/web/app/[locale]/worksheets/worksheets-page-client.tsx"
git commit -F - <<'MSG'
fix(web): draw text-control boundaries in the 3:1 field colour

The worksheet math and markdown editors drop the decorative rule colour and
the muted fill for the primitive's border-input (3.50:1 light, 3.46:1 dark
on paper); sixteen more text controls in forum, plots, formulas, fourier,
game theory, pde, templates and worksheets do the same. A design test
forbids border-border on any text control.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 12: Per-page density

**Files:**
- Create: `apps/web/types/react-css-properties.d.ts`, `apps/web/e2e/density.spec.ts`
- Modify: `apps/web/app/[locale]/matrix/page.tsx`, `apps/web/app/[locale]/stats/page.tsx`, `apps/web/app/[locale]/worksheet/page.tsx`

**Tier:** integration

**Interfaces:**
- Consumes: `.density-row` and the `--density` base token (Tasks 1, 4).
- Produces (used by Plan 3 and later page work): `React.CSSProperties` accepts `'--density'?: 'comfortable' | 'compact'`; the three page roots render `style={{ '--density': 'compact' }}` and `data-density="compact"`.

Spec 5.4: "`--density` is set per page, never on `<html>` … `/matrix`, `/stats` and `/worksheet` render their root element (the outermost element the page renders inside the layout's `<main id="main-content">`) with `style={{ '--density': 'compact' }}` and `data-density="compact"`. Components read it with `@container style(--density: compact)` … Where style queries are unsupported, the same rules are written against `[data-density='compact'] &`. … Row heights 36 and 28 px." Spec 6.2: "`density.spec.ts`: `/matrix` renders compact row heights (28 px), and navigating client-side from `/matrix` to `/solver` yields comfortable row heights (36 px) on `/solver`." React's `CSSProperties` is closed over csstype and says to use "type assertion or module augmentation" for custom properties (`apps/web/node_modules/@types/react/index.d.ts:2571-2574`, @types/react 19.3.0 on 2026-11-17); this plan augments, so no cast is needed. `apps/web/types/` already holds ambient declarations (`css.d.ts`, `webgpu.d.ts`) and `apps/web/tsconfig.json` includes `**/*.ts`, so the new file is picked up with no config edit. The page roots on 2026-11-17 (pre-flight defect 5, re-read: matrix no longer returns a `<main>`): `app/[locale]/matrix/page.tsx:34` `<div className="relative min-h-screen">`, `app/[locale]/stats/page.tsx:32` `<div className="min-h-screen bg-background relative overflow-hidden">`, `app/[locale]/worksheet/page.tsx:26` `<section className="min-h-screen relative" aria-label={t('editorLabel')}>`; each sits inside the locale layout's `<main id="main-content">` (`app/[locale]/layout.tsx:91`). The Playwright run is the house harness (Global Constraints, e2e): signed-out Chromium against a production build, so the RED run needs a build of the unchanged pages and the GREEN run a second build. The spec measures a row height but no S2 component carries `.density-row` yet (adoption is page by page, later slices), so the e2e test measures a probe element with that class inside each page root: it proves the mechanism and the scoping, which is what S2 lands.

- [ ] **Step 1: Pre-flight.** `git status --porcelain -- ":(literal)apps/web/app/[locale]/matrix/page.tsx" ":(literal)apps/web/app/[locale]/stats/page.tsx" ":(literal)apps/web/app/[locale]/worksheet/page.tsx"` prints nothing.

- [ ] **Step 2: Failing test.** Create `apps/web/e2e/density.spec.ts`:

```ts
import { expect, type Page, test } from '@playwright/test';
import { en } from './nav-locators';

const COMPACT_ROOT = '#main-content [data-density="compact"]';

/** Height of a `.density-row` probe appended inside `selector`; the probe is removed again. */
async function rowHeightIn(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const host = document.querySelector(sel);
    if (host === null) throw new Error(`no element matches ${sel}`);
    const probe = document.createElement('div');
    probe.className = 'density-row';
    host.append(probe);
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return height;
  }, selector);
}

test.describe('per-page density (spec 5.4, acceptance 15)', () => {
  for (const route of ['/matrix', '/stats', '/worksheet']) {
    test(`${route} renders compact rows (28 px)`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator(COMPACT_ROOT)).toHaveCount(1);
      expect(await rowHeightIn(page, COMPACT_ROOT)).toBe(28);
      expect(await page.evaluate(() => document.documentElement.hasAttribute('data-density'))).toBe(false);
    });
  }

  test('/solver renders comfortable rows (36 px)', async ({ page }) => {
    await page.goto('/solver');
    await expect(page.locator('#main-content')).toBeVisible();
    await expect(page.locator('[data-density]')).toHaveCount(0);
    expect(await rowHeightIn(page, '#main-content')).toBe(36);
  });

  // No data-density attribute anywhere on this host: only the
  // @container style(--density: compact) rule can make the row 28 px.
  test('the style query alone gives compact rows', async ({ page }) => {
    await page.goto('/solver');
    await expect(page.locator('#main-content')).toBeVisible();
    const height = await page.evaluate(() => {
      const host = document.createElement('div');
      host.style.setProperty('--density', 'compact');
      const probe = document.createElement('div');
      probe.className = 'density-row';
      host.append(probe);
      document.querySelector('#main-content')?.append(host);
      const h = probe.getBoundingClientRect().height;
      host.remove();
      return h;
    });
    expect(height).toBe(28);
  });

  test('compact never carries over a client-side navigation from /matrix to /solver', async ({ page }) => {
    await page.goto('/matrix');
    await expect(page.locator(COMPACT_ROOT)).toHaveCount(1);
    await page.evaluate(() => document.documentElement.setAttribute('data-nav-marker', 'kept'));
    // The palette's keydown listener attaches on hydration, and the shortcut toggles it:
    // press again only while the dialog is still closed.
    await expect(async () => {
      await page.keyboard.press('ControlOrMeta+k');
      await expect(page.getByRole('dialog')).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await page.keyboard.type(en.nav.solver);
    const option = new RegExp(`^${en.nav.solver} ?${en.nav.solverDescription}$`);
    await page.getByRole('option', { name: option }).click();
    await page.waitForURL(/[/]solver$/);
    // The marker survives only a client-side navigation; a full load would drop it.
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-nav-marker'))).toBe('kept');
    await expect(page.locator('[data-density]')).toHaveCount(0);
    const density = await page.evaluate(() =>
      getComputedStyle(document.querySelector('#main-content') ?? document.body).getPropertyValue('--density').trim(),
    );
    expect(density).toBe('comfortable');
    expect(await rowHeightIn(page, '#main-content')).toBe(36);
  });
});
```

The option name comes from `messages/en.json` (`nav.solver` = "Solver", `nav.solverDescription` = "Equation solving", lines 16-17 on 2026-11-17), read through `en` of `e2e/nav-locators.ts` (`export const en = messages`), and the palette renders each page item as its label then its description (`components/layout/command-palette.tsx:225-241`, `NAV_ROUTES`). Ctrl/Cmd+K toggles the palette (`command-palette.tsx:113-115`, `setOpen((prev) => !prev)`), and its listener attaches only after hydration, which is why the spec retries the press with `toPass` instead of pressing once (`e2e/navigation.spec.ts` waits for a hydrated keypad on `/` for the same reason; `/matrix` has no keypad).

Run (repo root, after `source .claude/run/2026-11-16/bin/env.sh`): `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`, then `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh t12-density-red e2e/density.spec.ts`
Expected: `web build exit 0`; then `chromium exit 1` and `chromium expected 2 unexpected 4 flaky 0 skipped 0 duration <t>s`. The three compact tests and the client-side navigation test find no `[data-density="compact"]` element on their compact page; '/solver renders comfortable rows (36 px)' and 'the style query alone gives compact rows' pass (they need only Task 4's `.density-row` rules and the `:root` `--density: comfortable` of Task 1). This RED run is density-only so its counts stay exact; the smoke spec joins the GREEN run below (h Global Constraints asks it of the verify step).

- [ ] **Step 3: Implement.** Create `apps/web/types/react-css-properties.d.ts`:

```ts
/**
 * React's CSSProperties is closed over csstype, so a custom property in a
 * `style` prop needs module augmentation (@types/react's own advice). Density
 * is set per page root, never on <html> (spec 5.4).
 */
export {};

declare module 'react' {
  interface CSSProperties {
    '--density'?: 'comfortable' | 'compact';
  }
}
```

In each of `app/[locale]/matrix/page.tsx`, `app/[locale]/stats/page.tsx` and `app/[locale]/worksheet/page.tsx`, add to the page's root element (the outermost element the page component returns: `<div className="relative min-h-screen">` in matrix/page.tsx, `<div className="min-h-screen bg-background relative overflow-hidden">` in stats/page.tsx, `<section className="min-h-screen relative" aria-label={t('editorLabel')}>` in worksheet/page.tsx on 2026-11-17; Tasks 7-10 may have changed their classes, not the element) the props `style={{ '--density': 'compact' }}` and `data-density="compact"`. Keep its other props.

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`, then `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task12 e2e/smoke.spec.ts e2e/density.spec.ts e2e/matrix.spec.ts e2e/stats.spec.ts e2e/navigation.spec.ts`
Expected: `web build exit 0`; then `home page rendered error boundaries (expect 0): 0`, `chromium exit 0` and `chromium expected <n> unexpected 0 flaky 0 skipped <k> duration <t>s` (density.spec contributes 6). On the page roots both of Task 4's rules match, so the three 28 px page cases pass through either; the style-only case proves the `@container style(--density: compact)` query (Chromium supports style queries); the `[data-density='compact']` attribute fallback for engines without them is pinned by Task 4's `apps/web/app/globals-css.test.ts` ('density rows (spec 5.4)': fallback selector present in the built CSS). If a 28 px case fails, fix Task 4's rule, not the test.

- [ ] **Step 4: Verify and commit.**

Run: `pnpm.exe exec biome check --write <paths>`, then `pnpm.exe exec biome ci --error-on-warnings <paths>`, where `<paths>` is `apps/web/types/react-css-properties.d.ts apps/web/e2e/density.spec.ts "apps/web/app/[locale]/matrix/page.tsx" "apps/web/app/[locale]/stats/page.tsx" "apps/web/app/[locale]/worksheet/page.tsx"`
Expected: exit 0, no diagnostics.

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0 (the web `typecheck` script is `next typegen && tsc --noEmit`; without the augmentation the three `style` props fail with TS2353 and exit 2).

```bash
git add -- apps/web/types/react-css-properties.d.ts apps/web/e2e/density.spec.ts ":(literal)apps/web/app/[locale]/matrix/page.tsx" ":(literal)apps/web/app/[locale]/stats/page.tsx" ":(literal)apps/web/app/[locale]/worksheet/page.tsx"
git commit -F - <<'MSG'
feat(web): set compact density on the matrix, stats and worksheet pages

Each page root carries --density: compact and data-density, never <html>,
so density rows are 28 px there and 36 px elsewhere, and a client-side
navigation away never carries compact over. CSSProperties is augmented for
the custom property.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 13: Unearned claims and dead files

**Files:**
- Create: `apps/web/test/design/claims-and-dead-files.test.ts`
- Modify: `apps/web/components/calculator/solver-panel.tsx`, `apps/web/components/calculator/eigen-panel.tsx`, `apps/web/components/calculator/unit-converter.tsx`, `apps/web/components/install-pwa.tsx`, `apps/web/app/[locale]/stats/page.tsx` (one comment line each); `apps/web/components/algorithms/ZKPDemo.tsx` (one line: the range-proof label), `apps/web/components/algorithms/ZKPDemo.test.tsx` (one test); `apps/web/messages/{en,ru,es,uk,de,fr,ja,zh}.json` (two values changed and one key added each)

**Tier:** mechanical

**Interfaces:**
- Consumes: `WEB_ROOT` (Task 1); `sourceFiles`, `lineOf` (Task 6); `openRange()` (existing helper, `components/algorithms/ZKPDemo.test.tsx:83`); the `next-intl` mock of `apps/web/test/setup.ts:186` (`useTranslations` echoes the key).
- Produces: the invariants of acceptance 5 (neither dead file exists or is imported) and of the spec's "Unearned claims" row, including the range-proof demo's label; message key `algorithms.zkpDemo.rangeSimulationNote` in all 8 locales (no consumer outside this task).

Spec 5.8 row "Unearned claims": "'WCAG AAA' and 'Bulletproofs / zero knowledge' range-proof copy, already gone from UI copy on 2026-11-16 (S2 confirms both stay gone; a range-proof demo is labelled 'simulation, not zero-knowledge'); 'WCAG 2.2 AAA' still claimed in code comments (`solver-panel.tsx:1091`, `install-pwa.tsx:7`, `eigen-panel.tsx:15`, `unit-converter.tsx:24`, `app/[locale]/stats/page.tsx:20`; recount) … S2 (confirm the copy; correct the comments; JSON-LD per fix wave)". Recount on 2026-11-17 with `git grep -nE "WCAG( 2[.][0-9])? AAA" -- apps/web/app apps/web/components apps/web/lib`: the same five, now at `solver-panel.tsx:1109`, `install-pwa.tsx:7`, `eigen-panel.tsx:15`, `unit-converter.tsx:37`, `app/[locale]/stats/page.tsx:27`; `apps/web/e2e/calculator.spec.ts:270` says "(WCAG AAA)" about the 44 px target size it asserts, which is outside the scanned folders and is a test's description, not a product claim. The tree disagrees with "already gone from UI copy": on 2026-11-17 every locale file (`git grep -n "AAA" -- apps/web/messages`: 16 hits, lines 1531 and 1549 of each of the 8 files) still has `units.badge.accessibility` = "WCAG 2.2 AAA" and `units.feature.accessibleDesc` ending in a WCAG claim, and the `uk` and `de` values are English copies. The tree wins for existing code: this task replaces both values with a claim the product can keep, really translated (P14). "Bulletproofs" appears only in `app/[locale]/algorithms/zero-knowledge/page.tsx:71` (and in no message file) as the title of a cited paper, which is a citation and not a claim. The range-proof demo the spec row means is the "Range Proof" tab of `components/algorithms/ZKPDemo.tsx` (`renderRangeProof`, line 1384; its `<CardDescription>` at 1389-1391 says "Prove a value is in range [0, 2^n - 1] without revealing it"), rendered on `/algorithms/zero-knowledge` through `zero-knowledge-content.tsx`; on 2026-11-17 it carries no simulation label (the only "simulat" in the file, line 1942, explains the Schnorr protocol's zero-knowledge property). This task adds the label as a translated message under the component's existing namespace (`const t = useTranslations('algorithms.zkpDemo')`, line 633; that namespace holds `toggleSecret`, `soundnessDemoNote`, `soundnessSecurityNote` at line 1318 of every locale file). The solver panel's comment is deleted rather than reworded: the panel paints its step types in raw palette pairs (37 lines match `(text|bg|border)-<hue>-NNN`, for example `text-sky-700 dark:text-sky-300` at line 138), which no token contrast test measures, so no contrast claim is true there. Acceptance 5: "Neither `tailwind.config.ts` nor `code-block.tsx` exists, and nothing imports them." Both were absent on 2026-11-17 and `git grep -nE "(tailwind[.]config|ui[/]code-block)" -- apps/web` printed nothing (design-system-ux-16 and -18); this task makes that permanent. The JSON-LD of `app/[locale]/layout.tsx:77` carries no accessibility claim (`git grep -n "accessibilityFeature\|accessibilitySummary" -- apps/web` prints nothing), so "JSON-LD per fix wave" needs no edit here.

- [ ] **Step 1: Failing test.** Create `apps/web/test/design/claims-and-dead-files.test.ts`:

```ts
/** Unearned claims stay gone and dead files stay dead (spec 5.8 "Unearned claims", 6.2 acceptance 5). */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WEB_ROOT } from './colour-math';
import { lineOf, sourceFiles } from './scan';

const LOCALES = ['en', 'ru', 'es', 'uk', 'de', 'fr', 'ja', 'zh'] as const;
type Locale = (typeof LOCALES)[number];

const COPY: Record<Locale, {
  readonly accessibility: string;
  readonly accessibleDesc: string;
  readonly rangeSimulationNote: string;
}> = {
  en: {
    accessibility: 'Keyboard accessible',
    accessibleDesc: 'Full keyboard navigation and screen reader support',
    rangeSimulationNote: 'Simulation, not zero-knowledge',
  },
  ru: {
    accessibility: 'Доступно с клавиатуры',
    accessibleDesc: 'Полная навигация с клавиатуры и поддержка экранных чтецов',
    rangeSimulationNote: 'Симуляция, а не доказательство с нулевым разглашением',
  },
  es: {
    accessibility: 'Accesible con teclado',
    accessibleDesc: 'Navegación completa por teclado y soporte para lectores de pantalla',
    rangeSimulationNote: 'Simulación, no conocimiento cero',
  },
  uk: {
    accessibility: 'Доступно з клавіатури',
    accessibleDesc: 'Повна навігація з клавіатури та підтримка екранних читачів',
    rangeSimulationNote: 'Симуляція, а не доведення з нульовим розголошенням',
  },
  de: {
    accessibility: 'Per Tastatur bedienbar',
    accessibleDesc: 'Vollständige Tastaturnavigation und Unterstützung für Screenreader',
    rangeSimulationNote: 'Simulation, kein Zero-Knowledge-Beweis',
  },
  fr: {
    accessibility: 'Accessible au clavier',
    accessibleDesc: "Navigation complète au clavier et prise en charge des lecteurs d'écran",
    rangeSimulationNote: 'Simulation, pas une preuve à divulgation nulle de connaissance',
  },
  ja: {
    accessibility: 'キーボード操作対応',
    accessibleDesc: '完全なキーボードナビゲーションとスクリーンリーダー対応',
    rangeSimulationNote: 'シミュレーションであり、ゼロ知識証明ではありません',
  },
  zh: {
    accessibility: '支持键盘操作',
    accessibleDesc: '完整的键盘导航和屏幕阅读器支持',
    rangeSimulationNote: '模拟演示，并非零知识证明',
  },
};

interface ClaimCopy {
  readonly units: {
    readonly badge: { readonly accessibility: string };
    readonly feature: { readonly accessibleDesc: string };
  };
  readonly algorithms: { readonly zkpDemo: { readonly rangeSimulationNote: string } };
}

function rawMessages(locale: Locale): string {
  return readFileSync(path.join(WEB_ROOT, 'messages', `${locale}.json`), 'utf8');
}

describe('dead files (acceptance 5)', () => {
  it('tailwind.config.ts and components/ui/code-block.tsx do not exist', () => {
    expect(existsSync(path.join(WEB_ROOT, 'tailwind.config.ts'))).toBe(false);
    expect(existsSync(path.join(WEB_ROOT, 'components', 'ui', 'code-block.tsx'))).toBe(false);
  });

  it('nothing imports or configures them', () => {
    const pattern = /(?:tailwind[.]config|ui[/]code-block)(?:[.][cm]?[jt]sx?)?['"]/g;
    const found = sourceFiles(['.'], ['.ts', '.tsx', '.mjs', '.js', '.css']).flatMap((file) =>
      [...file.text.matchAll(pattern)].map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
    );
    expect(found).toEqual([]);
  });
});

describe('unearned claims (spec 5.8)', () => {
  it('no source comment or string claims WCAG AAA', () => {
    const found = sourceFiles(['app', 'components', 'lib'], ['.ts', '.tsx', '.css']).flatMap((file) =>
      [...file.text.matchAll(/WCAG(?: 2[.][0-9])? AAA/g)].map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
    );
    expect(found).toEqual([]);
  });

  for (const locale of LOCALES) {
    it(`${locale}: no AAA or Bulletproofs claim, earned accessibility copy, range proof labelled a simulation`, () => {
      const raw = rawMessages(locale);
      expect(raw).not.toMatch(/AAA/);
      expect(raw).not.toMatch(/Bulletproofs/);
      const parsed = JSON.parse(raw) as ClaimCopy;
      expect(parsed.units.badge.accessibility).toBe(COPY[locale].accessibility);
      expect(parsed.units.feature.accessibleDesc).toBe(COPY[locale].accessibleDesc);
      expect(parsed.algorithms.zkpDemo.rangeSimulationNote).toBe(COPY[locale].rangeSimulationNote);
    });
  }
});
```

Run (repo root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/claims-and-dead-files.test.ts`
Expected: FAIL (exit 1), 11 tests, 9 failed and 2 passed: "no source comment or string claims WCAG AAA" lists the five comment sites, and each of the eight locale tests fails on `/AAA/`; the two dead-file tests pass (they pin a state the fix wave reached).

Append to `apps/web/components/algorithms/ZKPDemo.test.tsx` (after the last `describe`; `openRange` is the file's module-level helper at line 83, and `test/setup.ts` mocks `useTranslations` to return the key):

```tsx
describe('ZKPDemo range proof label (spec 5.8)', () => {
  it('labels the range proof a simulation, not zero-knowledge', async () => {
    await openRange();
    expect(screen.getByText('rangeSimulationNote')).toBeInTheDocument();
  });
});
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/algorithms/ZKPDemo.test.tsx`
Expected: FAIL (exit 1), 17 tests, 1 failed and 16 passed: `TestingLibraryElementError: Unable to find an element with the text: rangeSimulationNote`.

- [ ] **Step 2: Implement.** Re-read each file first (moving tree); the line numbers are 2026-11-17's. In `components/algorithms/ZKPDemo.tsx` Task 10 (hand edit 4) deletes the nine lines 210-218 (the SVG-noise overlay) and Task 3 deletes one line at 437, so after both `renderRangeProof` (1384 on d80c34a) sits at 1374, the `</CardDescription>` of item 7 (1391) at 1381 and the `useTranslations` line (633) at 624; locate each by content.
  1. `components/calculator/solver-panel.tsx` (line 1109): delete the line ` * - WCAG 2.2 AAA color contrast on all text`. No contrast claim replaces it: the panel's step-type colours are raw palette pairs (`text-sky-700 dark:text-sky-300` and the like, lines 138-174), which no token contrast test measures.
  2. `components/calculator/eigen-panel.tsx` (line 15) ` * - WCAG 2.2 AAA accessibility throughout` becomes ` * - Keyboard operable, with labelled controls`.
  3. `components/calculator/unit-converter.tsx` (line 37) ` * - WCAG 2.2 AAA compliant` becomes ` * - Keyboard operable, with labelled controls`.
  4. `components/install-pwa.tsx` (line 7): delete the sentence `Follows WCAG 2.2 AAA standards.` and keep the rest of the line.
  5. `app/[locale]/stats/page.tsx` (line 27) ` * Fully accessible with WCAG 2.2 AAA compliance.` becomes ` * Keyboard operable, with labelled controls.`
  If any of items 2-5 is not in fact keyboard operable with labelled controls when you read it, delete the line instead of rewording it: a comment states only what the code does.
  6. In each `messages/<locale>.json`, set `units.badge.accessibility` and `units.feature.accessibleDesc` to the `COPY` values of the test, editing the two lines in place (keep key order and formatting; do not re-serialise the file).
  7. In each `messages/<locale>.json`, add `"rangeSimulationNote": "<COPY[locale].rangeSimulationNote>"` as the last key of `algorithms.zkpDemo` (after `soundnessSecurityNote`, line 1321 on 2026-11-17; put a comma after that line's value). In `components/algorithms/ZKPDemo.tsx` `renderRangeProof` (line 1384), directly after the `</CardDescription>` that closes "Prove a value is in range [0, 2^n - 1] without revealing it" (line 1391), add `<p className="text-xs text-muted-foreground">{t('rangeSimulationNote')}</p>` inside the same `<CardHeader>` (`t` is the component's `useTranslations('algorithms.zkpDemo')`, line 633).

Run: `pnpm.exe exec biome format --write apps/web/messages` (the house step after any message edit; in-place edits leave nothing to reformat)
Expected: exit 0.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/claims-and-dead-files.test.ts apps/web/components/algorithms/ZKPDemo.test.tsx`
Expected: PASS (exit 0), 28 passed (11 + 17).

- [ ] **Step 3: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design apps/web/test/i18n`
Expected: PASS (exit 0); the i18n parity tests (`test/i18n/parity.test.ts`, `message-parity.test.ts`, `real-messages.test.tsx`) stay green because the one added key, `algorithms.zkpDemo.rangeSimulationNote`, is in all eight locales.

Run: `pnpm.exe exec biome check --write apps/web/test/design/claims-and-dead-files.test.ts apps/web/components/algorithms/ZKPDemo.test.tsx apps/web/components/algorithms/ZKPDemo.tsx`, then `pnpm.exe exec biome ci --error-on-warnings apps/web/test/design/claims-and-dead-files.test.ts apps/web/components/algorithms/ZKPDemo.test.tsx apps/web/components/algorithms/ZKPDemo.tsx apps/web/components/calculator/solver-panel.tsx apps/web/components/calculator/eigen-panel.tsx apps/web/components/calculator/unit-converter.tsx apps/web/components/install-pwa.tsx "apps/web/app/[locale]/stats/page.tsx" apps/web/messages`
Expected: exit 0, no diagnostics.

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0 (`ZKPDemo.tsx` and `solver-panel.tsx` changed; tsc 7.1 exits 2 on a type error).

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`, then `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task13 e2e/smoke.spec.ts e2e/units.spec.ts e2e/stats.spec.ts e2e/algorithms.spec.ts`
Expected: `web build exit 0`, then `home page rendered error boundaries (expect 0): 0`, `chromium exit 0` and `chromium expected <n> unexpected 0 flaky 0 skipped <k> duration <t>s` (the units page renders the new badge and feature copy; `algorithms.spec.ts` covers `/algorithms/zero-knowledge`, which renders the new label).

```bash
git add -- apps/web/test/design/claims-and-dead-files.test.ts apps/web/components/algorithms/ZKPDemo.tsx apps/web/components/algorithms/ZKPDemo.test.tsx apps/web/components/calculator/solver-panel.tsx apps/web/components/calculator/eigen-panel.tsx apps/web/components/calculator/unit-converter.tsx apps/web/components/install-pwa.tsx ":(literal)apps/web/app/[locale]/stats/page.tsx" apps/web/messages/en.json apps/web/messages/ru.json apps/web/messages/es.json apps/web/messages/uk.json apps/web/messages/de.json apps/web/messages/fr.json apps/web/messages/ja.json apps/web/messages/zh.json
git commit -F - <<'MSG'
fix(web): drop the unearned WCAG AAA claims from copy and comments

The units page badge and feature line claim keyboard and screen reader
support, really translated in all eight locales (uk and de were English
copies). Of the five code comments that claimed WCAG 2.2 AAA, four now
state what the code does and one is deleted. The zero-knowledge demo's range
proof tab is labelled "Simulation, not zero-knowledge" in all eight locales.
A design test keeps the claims gone and confirms tailwind.config.ts and
code-block.tsx stay deleted and unimported (design-system-ux-16, -18).

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 14: Colour is evidence; dark-only text becomes ink; the raw-colour ratchet

**Files:**
- Create: `apps/web/test/design/raw-colour.ts`, `apps/web/test/design/colour-evidence.test.ts`, `apps/web/test/design/raw-colour-ratchet.test.ts`, `apps/web/test/design/raw-colour-ratchet.json` (generated), `apps/web/scripts/codemods/ink-text.mjs` (run once; deleted in Task 17), `apps/web/components/calculator/solver-panel-contrast.test.ts` (Step 4a, WL-7)
- Modify (codemod, 26 files on d80c34a; Step 3), relative to `apps/web/components/`: `algorithms/ZKPComputeVisualizer.tsx`, `calculator/export-menu.tsx`, `calculator/keyboard.tsx`, `forum/post-card.tsx`, `forum/post-form.tsx`, `forum/user-profile-card.tsx`, `layout/command-palette.tsx`, `plot/variable-sliders.tsx`, `plots/AxisLabels.tsx`, `plots/FunctionInput.tsx`, `plots/Plot2D.tsx`, `plots/Plot3D.tsx`, `plots/PlotAnalysisPanel.tsx`, `plots/PlotContainer.tsx`, `plots/PlotExportToolbar.tsx`, `plots/PolarAnalysisPanel.tsx`, `plots/PolarAxisLabels.tsx`, `plots/RelationInput.tsx`, `plots/regression/DataTable.tsx`, `plots/regression/FitStatsPanel.tsx`, `plots/regression/RegressionModelInput.tsx`, `plots/webgl-heatmap.tsx`, `plots/webgpu-heatmap.tsx`, `worksheet/share-dialog.tsx`, `worksheet/simulation-cell.tsx`, `worksheet/worksheet-editor.tsx`
- Modify (by hand, Step 4): 16 of those files again (`ZKPComputeVisualizer.tsx`, `user-profile-card.tsx`, `PolarAnalysisPanel.tsx`, `PolarAxisLabels.tsx`, `share-dialog.tsx`, `worksheet-editor.tsx`, `Plot2D.tsx`, `Plot3D.tsx`, `PlotContainer.tsx`, `FitStatsPanel.tsx`, `webgl-heatmap.tsx`, `webgpu-heatmap.tsx`, and for the state rows `FunctionInput.tsx`, `RelationInput.tsx`, `regression/DataTable.tsx`, `forum/post-card.tsx`) and four the codemod leaves alone because every hit in them is conditional: `components/forum/upvote-button.tsx`, `components/layout/theme-toggle.tsx`, `components/math/taylor-series-visualizer.tsx`, `components/profile/level-utils.ts`. State rows only (Step 4), under `apps/web/app/[locale]/`: `plot/page.tsx`, `fourier/page.tsx`, `gpu-lab/page.tsx`, `forum/user/[id]/user-profile-client.tsx`, `forum/[id]/post-detail-client.tsx`. Step 4a (WL-7, ruling 47): `apps/web/components/calculator/solver-panel.tsx` (the step-category badges, the operation line and the copy tick). In all, 31 component files and 5 app files change.
- Not modified (the canvas islands, kept on the ratchet): `components/chaos/{bifurcation-diagram-renderer,logistic-map-renderer,lorenz-3d-renderer}.tsx`, `components/fourier/{frequency-spectrum-renderer,time-domain-renderer}.tsx`.

**Tier:** mechanical (every rewrite is a map entry or a row of the Step 4 table)

**Interfaces:**
- Consumes: `WEB_ROOT`, `readTokensTheme`, `resolveToken`, `SCHEMES`, `SCHEME_NAME`, `type Scheme`, and in Step 4a also `contrastRatio`, `paintOver`, `toGamma`, `type Paint`, `type Rgb` (Task 1, `test/design/colour-math.ts`); `contrast`, `chipContrast`, `parseOklch`, `type Oklch` (existing, `apps/web/test/wcag-contrast.ts`); `sourceFiles`, `lineOf` (Task 6); `codeFiles`, `baseOf`, `DRY_RUN`, `rewriteLiterals`, `WEB_ROOT` (Task 7, `apps/web/scripts/codemods/class-tokens.mjs`); `variant="outline"` of `components/ui/button.tsx` (existing).
- Produces (used by every later slice that touches a page): `raw-colour.ts` exports `PALETTE: RegExp`, `HEX: RegExp`, `RGB: RegExp`, `VERDICT_USE: RegExp`, `DARK_ONLY_TEXT: RegExp`, `CANVAS_ISLANDS: readonly string[]`, `rawColourCount(text: string): number`, `verdictUses(text: string): number`, `rawColourCounts(): Record<string, number>` (files under `app` and `components` with a count above 0, tests excluded), `RATCHET_FILE: string` (the S2 fix wave, ruling 76, removed `STATE_DARK_TEXT` and added `HSL`, `OKLCH`, `SCAN_ROOTS`, `DARK_ONLY_OKLCH_TEXT`, `OPACITY_DIMMED_TEXT`, `DYNAMIC_COLOUR_CLASS`, `risenOrNew` and `ratchetUpdate`; `rawColourCounts` reads `SCAN_ROOTS`). The invariant "no dark-only palette text outside `CANVAS_ISLANDS`" (consumed by S3, which owns the plot surfaces and removes the islands). The ratchet: a later PR may lower a file's count and must delete the entry of a file that reaches 0; it may never raise one. `ink-text.mjs` (consumed by Task 17, which deletes it).

Spec P11 test cell: "`apps/web/test/design/colour-evidence.test.ts`: greps `app/` and `components/` for `refuted`, `proved`, `checked`, `unverified` colour utilities or variables outside the allowlist; parses `tokens.css` and fails if `--color-link` resolves to any colour with OKLCH chroma above 0.02 in either scheme; a ratchet file records the current count of raw palette utilities (`text-blue-400` and so on) per file". Spec 6.2: "`raw-colour-ratchet.test.ts` counts raw palette utilities (`(text|bg|border|from|via|to|ring|fill|stroke)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-[0-9]{2,3}`, the spec's digit class written as `[0-9]` here) and hex or `rgb(` literals per file and fails if any file exceeds its recorded count." Spec 7 item 3: "A ratchet file … records the count per file at S2; the colour-evidence test (P11) fails if any file's count rises … 2.0.0 ships with the ratchet, not with zero." Acceptance 8: "The ratchet file exists with one entry per file that has raw colours, and the test is green." The spec says `colour-evidence.test.ts` "owns" the ratchet file and also lists a separate `raw-colour-ratchet.test.ts`; this plan puts the counting in `raw-colour-ratchet.test.ts` and the P11 allowlist and link chroma in `colour-evidence.test.ts`, both reading one helper (self-review, judgment calls). The palette pattern adds a left boundary and digits-only right boundary to the spec's pattern so `text-blue-4000` or `context-red-500` cannot count; `rgb(` also counts `rgba(`. This task runs after the sweeps of Tasks 7-11, so the recorded counts are the post-sweep counts. Census on 2026-11-17, before any S2 task, with this task's own `PALETTE`, `HEX` and `RGB` over the files `rawColourCounts()` reads (a scratch Node copy of the helper; 276 `.ts`/`.tsx`/`.css` files under `app` and `components`, tests excluded): 2,514 raw colours in 102 files (1,943 palette utilities, 313 hex, 258 `rgb(`/`rgba(`), against the spec's 2,648 counted on an older tree; the largest are `app/[locale]/plot/page.tsx` 162, `app/[locale]/units/page.tsx` 152, `app/[locale]/solver/ode/page.tsx` 130. With this task's conversion applied to that tree (the codemod and every Step 4 row, run on a scratch copy), the same count is 2,323 raw colours in 97 files (1,752 palette, 313 hex, 258 `rgb(`/`rgba(`): five files reach 0 and get no ratchet entry (`calculator/export-menu.tsx`, `forum/upvote-button.tsx`, `layout/command-palette.tsx`, `plots/webgl-heatmap.tsx`, `plots/webgpu-heatmap.tsx`). At HEAD 6913ee9 (S1 landed, 2026-11-18) the same scan reads 279 files and 2,526 raw colours in 104 files (1,955 palette, 313 hex, 258 `rgb(`/`rgba(`): S1 added `components/witness/verdict-seal.tsx` 6 and `components/witness/receipt.tsx` 6; with this task's codemod and state and hand rows that is 2,335 in 99, and 2,286 in 98 once Step 4a takes `components/calculator/solver-panel.tsx` from 49 to 0. `VERDICT_USE` has 0 hits anywhere in `app` and `components` on that tree (no `components/witness/` yet; S1's verdict seal creates it and is allowlisted). `--color-link` is `var(--color-ink)` in spec 5.2 (`oklch(0.22 0.015 260)` light, `oklch(0.93 0.008 95)` dark): chroma 0.015 and 0.008.

Ruling 76 (S2 final fix wave, after this task landed; it supersedes the pattern, the scan roots and the regeneration step above and the code blocks below where they differ): the ratchet now counts over `app/`, `components/` and `lib/` (`SCAN_ROOTS`); `PALETTE`'s prefix group is `text|bg|border(?:-[trblxyse])?|from|via|to|ring|ring-offset|inset-ring|fill|stroke|outline|divide|accent|caret|decoration|placeholder|shadow|inset-shadow|drop-shadow|text-shadow` and its hues add Tailwind 4.3's `mauve|olive|mist|taupe`; `HSL` (`hsl(`, `hsla(`, `hwb(`) and `OKLCH` (`oklch(`) literals count too. `UPDATE_RAW_COLOUR_RATCHET=1` writes only when no file's count rose and no file is new (`ratchetUpdate`, `risenOrNew`); `UPDATE_RAW_COLOUR_RATCHET=rebase` records the measured counts after a pattern change. The fix wave rebased once, after its text and opacity edits: 91 files and 2,113 raw colours before, 113 files and 2,909 after. `DARK_ONLY_TEXT` is now one matcher with the variant chain captured, and `colour-evidence.test.ts` drops a hit whose chain carries `dark:`, so `md:`, `focus:`, `aria-*:` and `data-[…]:` shades count as the old `STATE_DARK_TEXT` states did (`STATE_DARK_TEXT` is gone, TS-6). `VERDICT_USE` adds `ring-offset`, `inset-ring`, `inset-shadow`, `drop-shadow` and `text-shadow`, scans `lib/` too, and `DYNAMIC_COLOUR_CLASS` fails on a colour utility built from a template hole outside `components/witness` and `components/line` (TS-7).

Dark-only palette text (wave C's "33 files in components/ with dark-only palette text") is a light-theme contrast defect, so this task converts it to ink before the ratchet freezes what is left. Dark-only means a bare (no variant prefix) `text-<hue>-50|100|200|300|400`, light text written for a dark page; a `dark:`-prefixed shade is the dark half of a pair and is not touched. Census on d80c34a (2026-11-17): `git grep -lP "(?<![:A-Za-z0-9_-])text-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-(200|300|400)(?![0-9])" -- apps/web/components ':!*.test.*'` lists 35 files (34 `.tsx` plus `components/profile/level-utils.ts`; the same grep over `apps/web/app` lists none) with 157 occurrences (`-ohP … | wc -l`); the bare 50 and 100 shades add 5 occurrences in files already listed (`plots/AxisLabels.tsx:129`, `plots/PlotContainer.tsx:187`, `plots/PolarAxisLabels.tsx:202`, `:216`, `:236`): 162 in 35 files. After ruling 60 (Task 10's second commit takes `text-cyan-300` twice from `plots/AxisLabels.tsx` and `text-amber-300` and `text-amber-200` from `plots/PlotAnalysisPanel.tsx`, by this task's class map) the same grep lists 34 files (`AxisLabels.tsx` keeps only its shade-100 hit) with 153 occurrences, and 158 in 35 files with the 50 and 100 shades. Dark-only means bare palette text in shades 50 to 400 (ruling 22: `DARK_ONLY_TEXT` matches a bare `text-<hue>-50` through `-400`, with no variant prefix, with or without `/NN`). Five of those files are canvas islands (ruling 21): their light text sits on a fill that is dark in both themes, so ink there would fail in the light theme; they keep it, and `colour-evidence.test.ts` "canvas-island text keeps 4.5:1 on the islands' dark panel fills (ruling 21)" pins every island text colour on black and on slate-800. `chaos/lorenz-3d-renderer.tsx` overlays a canvas that clears to `#050912` in both themes, and `chaos/lorenz-3d-renderer.contrast.test.ts` pins its `text-cyan-400/80 font-mono bg-black/80` pairs against it. `chaos/bifurcation-diagram-renderer.tsx`, `chaos/logistic-map-renderer.tsx`, `fourier/frequency-spectrum-renderer.tsx` and `fourier/time-domain-renderer.tsx` draw their tooltips and readouts on inline dark `background:` rgba gradients (for example `bifurcation-diagram-renderer.tsx:1455`, `time-domain-renderer.tsx:521`). Those 25 occurrences stay on the ratchet (`CANVAS_ISLANDS`) until S3 makes the plot surfaces read the theme (design-system-ux-28). The other 137 occurrences in 30 files are converted (133 in 30 after ruling 60). 95 sit in unconditional literals (91 after ruling 60), which the codemod rewrites by the class map (Step 3). 42 sit in literals chosen per state (a ternary branch, an object value, a `return`, an `&&` operand), and those are hand edits (Step 4), because mapping them blindly could leave two states that only colour told apart. Each hand row names the cue that tells the states apart without hue, or adds one.

The same light shades written as a state of a bare class (`hover:`, `group-hover:`, `group-hover/<name>:`, `data-[state=active]:`; a `dark:hover:` pair is the dark half of a pair and stays) show on the light page too: the active tab of `/plot` (`data-[state=active]:text-cyan-100` on `from-cyan-900/50` over paper) measures 2.36:1 in the light scheme, `hover:text-red-400` on paper 2.77, `group-hover:text-cyan-300` 1.38. `STATE_DARK_TEXT` matches them. Measured by that pattern on a scratch export of d80c34a after Tasks 2 and 5-10 (`C:/Users/alber/.claude-tmp/plan-rev/r3/fix/state.mjs`, 2026-11-17): 22 in 11 files before this task; the codemod drops the three in literals it rewrites (`plot/variable-sliders.tsx:426`, `:485`, `plots/PlotContainer.tsx:187`), and the other 19 in 9 files are the state rows of Step 4.

The class map, applied to the class after an optional opacity modifier, which is dropped because the pairs are measured opaque:

| Dark-only class | Becomes | Why |
|---|---|---|
| `text-red-50` … `text-red-400` | `text-destructive` | Error text; spec 5.2 sets `--color-destructive` to ink ("vermilion is reserved for refuted") |
| any other hue, shade 50, 100, 200 or 300 | `text-foreground` | The bright emphasis text of the dark design |
| any other hue, shade 400 | `text-muted-foreground` | The secondary text and icons of the dark design |

In a literal the codemod rewrites, it also drops any variant-prefixed palette text recolour (`hover:text-cyan-100`; the ink text needs no hover hue). It replaces a dark fill written for the light text (`bg-black/NN`, `bg-<hue>-900/NN`, `bg-<hue>-950/NN`) with `bg-popover` when the literal is positioned (`absolute` or `fixed`: an overlay on a canvas, and `tokens.css` keeps paper-raised for overlays only) and with `bg-muted` otherwise (an in-flow chip), and `border-white/NN` with `border-border`. Fills in parent elements and the coloured tints of hand rows are Step 4's.

Contrast of every pair the map produces, by `apps/web/test/wcag-contrast.ts` (`contrast`, and `chipContrast` for a translucent tint over paper) on the spec 5.2 values, with Tailwind 4.3.5's palette from `apps/web/node_modules/tailwindcss/theme.css` (scratch run 2026-11-17). The muted and accent fills are the spec's `color-mix(in oklch, ink 6 % / 8 %, paper)`, interpolated in OKLCH for this table. Every pair clears 4.5:1 in both schemes:

| Text | On | Light | Dark | Where it lands |
|---|---|---|---|---|
| `foreground`, `destructive` (ink) | `background`, `card` (paper) | 16.54 | 15.54 | most sites |
| `foreground` | `popover` (paper-raised) | 17.27 | 14.48 | the canvas tooltips the codemod moves to `bg-popover` |
| `foreground` | `muted` | 14.45 | 14.23 | hand-row chips (`bg-muted`), the two `PlotAnalysisPanel` chips moved to `bg-muted` (the codemod moves the `:564` one; after ruling 60 Task 10 moved the intersection chip by the same rule) |
| `foreground` | `accent` | 13.80 | 13.68 | hover fills |
| `muted-foreground` | `background` (paper) | 6.24 | 7.72 | icons, secondary text |
| `muted-foreground` | `popover` | 6.51 | 7.19 | heatmap tooltip rows |
| `muted-foreground` | `muted` | 5.45 | 7.07 | hand-row chips |
| `muted-foreground` | `amber-500` at 10 % over paper | 5.79 | 6.70 | `forum/post-card.tsx:151`, `regression/FitStatsPanel.tsx:85` |
| `muted-foreground` | `green-500` at 10 % over paper | 5.72 | 6.72 | `regression/FitStatsPanel.tsx:81` |
| `foreground` | `cyan-500` at 20 % over paper | 13.85 | 11.19 | `plot/variable-sliders.tsx:802` and the `hover:bg-cyan-500/20` of `:426`, `:485` |
| `background` (paper) | `foreground` (inverted chip) | 16.54 | 15.54 | upvoted button, cardinal polar labels, hand rows |

Step 1's test pins the paper, paper-raised and tint rows in both schemes; the `muted` rows are pinned by Task 1's 'ink-muted on muted surface (ink 6 %)' row (ink is further from the muted fill than ink-muted is, in each scheme). The gradient-text headings of the same wave C note are closed by Task 2 (`heading-gradient`) and Task 7 (`bg-clip-text`), not here.

- [ ] **Step 1: Failing tests.** Create `apps/web/test/design/colour-evidence.test.ts`:

```ts
/** P11: colour is evidence (spec 2, 5.2, 5.6). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  chipContrast,
  composite,
  contrast,
  encoded,
  luminanceOfEncoded,
  type Oklch,
  parseOklch,
} from '@/test/wcag-contrast';
import { readTokensTheme, resolveToken, type Scheme, SCHEME_NAME, SCHEMES, WEB_ROOT } from './colour-math';
import { CANVAS_ISLANDS, DARK_ONLY_TEXT, STATE_DARK_TEXT, VERDICT_USE, verdictUses } from './raw-colour';
import { lineOf, sourceFiles } from './scan';

const ALLOWED = ['components/witness/', 'components/line/'];

/** Ink pairs the dark-only text conversion produces: [text token, the fill it lands on]. */
const INK_PAIRS = [
  ['foreground', 'background'],
  ['foreground', 'popover'],
  ['destructive', 'background'],
  ['destructive', 'popover'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'popover'],
  ['background', 'foreground'],
] as const;

/** Ink text on the palette tints that stay under it: [text token, Tailwind colour, fill alpha]. */
const INK_ON_TINTS = [
  ['muted-foreground', 'amber-500', 0.1],
  ['muted-foreground', 'green-500', 0.1],
  ['foreground', 'cyan-500', 0.2],
] as const;

/**
 * Ruling 21: the light text the five canvas islands keep: [Tailwind colour, text alpha]. Their
 * panels are dark in both schemes: opaque black (Task 10 makes the chaos and heatmap panels
 * `bg-black`) up to slate-800, the lightest stop of the fourier and chaos legend gradients.
 */
const ISLAND_TEXT = [
  ['amber-300', 1],
  ['cyan-300', 1],
  ['cyan-400', 1],
  ['cyan-400', 0.7],
  ['emerald-300', 1],
  ['indigo-200', 1],
  ['indigo-300', 1],
  ['purple-300', 1],
] as const;

/** WCAG ratio of text at `alpha` over an opaque fill, composited in gamma-encoded sRGB. */
function textOnFill(text: Oklch, alpha: number, fill: Oklch): number {
  const fg = luminanceOfEncoded(composite(text, alpha, fill));
  const bg = luminanceOfEncoded(encoded(fill));
  return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
}

/** A palette colour from the installed Tailwind theme, so the test follows the dependency. */
function tailwindColour(name: string): Oklch {
  const css = readFileSync(path.join(WEB_ROOT, 'node_modules', 'tailwindcss', 'theme.css'), 'utf8');
  const value = new RegExp(`--color-${name}: (oklch[(][^)]*[)])`).exec(css)?.[1];
  if (value === undefined) throw new Error(`no --color-${name} in tailwindcss/theme.css`);
  return parseOklch(value);
}

describe('dark-only palette text becomes ink (spec 5.2, P11)', () => {
  it('no bare text-<hue>-50…400 outside the canvas islands', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx'])
      .filter((file) => CANVAS_ISLANDS.includes(file.rel) === false)
      .flatMap((file) =>
        [...file.text.matchAll(DARK_ONLY_TEXT)].map((m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`),
      );
    expect(found).toEqual([]);
  });

  it('no hover, group-hover or active-tab light shade outside the canvas islands', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx'])
      .filter((file) => CANVAS_ISLANDS.includes(file.rel) === false)
      .flatMap((file) =>
        [...file.text.matchAll(STATE_DARK_TEXT)].map((m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`),
      );
    expect(found).toEqual([]);
  });

  const theme = readTokensTheme();
  const ink = (name: string, scheme: Scheme): Oklch => resolveToken(`--color-${name}`, scheme, theme).colour;
  for (const scheme of SCHEMES) {
    it(`every pair of the class map reaches 4.5:1 (${SCHEME_NAME[scheme]})`, () => {
      const measured = [
        ...INK_PAIRS.map(([text, under]) => [`${text} on ${under}`, contrast(ink(text, scheme), ink(under, scheme))] as const),
        ...INK_ON_TINTS.map(
          ([text, tint, alpha]) =>
            [
              `${text} on ${tint}/${alpha * 100}`,
              chipContrast(ink(text, scheme), tailwindColour(tint), alpha, ink('background', scheme)),
            ] as const,
        ),
      ];
      const low = measured.filter(([, ratio]) => ratio < 4.5).map(([pair, ratio]) => `${pair}: ${ratio.toFixed(2)}`);
      expect(low).toEqual([]);
    });
  }

  it("canvas-island text keeps 4.5:1 on the islands' dark panel fills (ruling 21)", () => {
    const black: Oklch = [0, 0, 0];
    const fills = [
      ['black', black],
      ['slate-800', tailwindColour('slate-800')],
    ] as const;
    const low = ISLAND_TEXT.flatMap(([name, alpha]) =>
      fills.flatMap(([fillName, fill]) => {
        const ratio = textOnFill(tailwindColour(name), alpha, fill);
        return ratio < 4.5 ? [`${name}/${alpha * 100} on ${fillName}: ${ratio.toFixed(2)}`] : [];
      }),
    );
    expect(low).toEqual([]);
  });
});

describe('P11 colour is evidence', () => {
  it('the verdict matcher sees utilities and variables, not state variants', () => {
    expect(verdictUses('text-refuted dark:bg-proved-wash/50 border-x-unverified var(--color-checked)')).toBe(4);
    expect(verdictUses('peer-checked:bg-primary data-[state=checked]:bg-primary aria-checked:outline-2')).toBe(0);
  });

  it('verdict colours are used only in components/witness and components/line', () => {
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css'])
      .filter((file) => ALLOWED.some((prefix) => file.rel.startsWith(prefix)) === false)
      .flatMap((file) =>
        [...file.text.matchAll(VERDICT_USE)].map((m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`),
      );
    expect(found).toEqual([]);
  });

  const theme = readTokensTheme();
  for (const scheme of SCHEMES) {
    it(`--color-link is ink, chroma at most 0.02 (${SCHEME_NAME[scheme]})`, () => {
      const [, chroma] = resolveToken('--color-link', scheme, theme).colour;
      expect(chroma).toBeLessThanOrEqual(0.02);
    });
  }
});
```

Create `apps/web/test/design/raw-colour-ratchet.test.ts`:

```ts
/**
 * The raw-colour ratchet (spec 6.2, 7 item 3). Counts only fall. Regenerate
 * after lowering counts with UPDATE_RAW_COLOUR_RATCHET=1; never to raise one.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RATCHET_FILE, rawColourCount, rawColourCounts } from './raw-colour';
import { NL } from './scan';

const counts = rawColourCounts();

// Bracket access: tsconfig sets noPropertyAccessFromIndexSignature.
if (process.env['UPDATE_RAW_COLOUR_RATCHET'] === '1') {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(RATCHET_FILE, `${JSON.stringify(sorted, null, 2)}${NL}`);
}

describe('raw-colour ratchet', () => {
  it('counts palette utilities, hex and rgb literals, and nothing else', () => {
    expect(rawColourCount('text-blue-400 dark:bg-slate-900/50 #fff #a1b2c3 rgba(0, 0, 0, 0.1) rgb(1 2 3)')).toBe(6);
    expect(rawColourCount('text-foreground border-border #main-content &#123; text-blue-4000 bg-ink/50')).toBe(0);
  });

  it('the ratchet file exists', () => {
    expect(existsSync(RATCHET_FILE)).toBe(true);
  });

  const ratchet = existsSync(RATCHET_FILE)
    ? (JSON.parse(readFileSync(RATCHET_FILE, 'utf8')) as Record<string, number>)
    : {};

  it('no file rises above its recorded count', () => {
    const risen = Object.entries(counts)
      .filter(([file, count]) => count > (ratchet[file] ?? 0))
      .map(([file, count]) => `${file}: ${count} > ${ratchet[file] ?? 0}`);
    expect(risen).toEqual([]);
  });

  it('holds one positive entry per file that still has raw colours', () => {
    const stale = Object.entries(ratchet)
      .filter(([file, recorded]) => Number.isInteger(recorded) === false || recorded <= 0 || (counts[file] ?? 0) === 0)
      .map(([file]) => file);
    expect(stale).toEqual([]);
  });
});
```

Run (repo root, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/colour-evidence.test.ts apps/web/test/design/raw-colour-ratchet.test.ts`
Expected: FAIL (exit 1). Both files fail to load with `Error: Failed to resolve import "./raw-colour" from "apps/web/test/design/<file>.test.ts". Does the file exist?`; `Test Files 2 failed (2)`, `Tests no tests` (Vitest 5.1.1's wording at execution on 2026-11-18; the 2026-11-17 scratch run under 5.1.0 printed `Cannot find module './raw-colour' imported from …`).

- [ ] **Step 2: The helper.** Create `apps/web/test/design/raw-colour.ts`:

```ts
/** Raw-colour and verdict-colour matchers for the P11 and ratchet tests (spec 6.2). */
import path from 'node:path';
import { WEB_ROOT } from './colour-math';
import { sourceFiles } from './scan';

const HUES =
  'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone';

export const PALETTE = new RegExp(
  `(?<![A-Za-z0-9_-])(?:text|bg|border|from|via|to|ring|fill|stroke)-(?:${HUES})-[0-9]{2,3}(?![0-9])`,
  'g',
);
export const HEX = /(?<![&A-Za-z0-9_])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9A-Za-z_-])/g;
export const RGB = /(?<![A-Za-z0-9_-])rgba?[(]/g;

/** Dark-only palette text: a bare (no variant prefix) light shade, written for a dark page. */
export const DARK_ONLY_TEXT = new RegExp(
  `(?<![:A-Za-z0-9_-])text-(?:${HUES})-(?:50|100|200|300|400)(?![0-9])`,
  'g',
);

/**
 * The same light shades as a hover, group-hover or active-tab state of a bare
 * (non-`dark:`) class: the light page shows them too. A `dark:hover:` pair is
 * the dark half of a pair, so a `:` before the variant does not count. The `.`
 * after `active` stands for the closing bracket: in a JavaScript pattern `[]]`
 * is an empty class, not a bracket.
 */
export const STATE_DARK_TEXT = new RegExp(
  `(?<![:A-Za-z0-9_-])(?:hover|group-hover(?:[/][a-z]+)?|data-[[]state=active.):text-(?:${HUES})-(?:50|100|200|300|400)(?![0-9])`,
  'g',
);

/**
 * Overlays on drawing surfaces that are dark in both themes (a canvas cleared to a fixed
 * dark colour, tooltips on inline dark backgrounds): their light text is correct there, so
 * it stays on the ratchet until S3 makes the plot surfaces read the theme. The codemod
 * `scripts/codemods/ink-text.mjs` skips the same list.
 */
export const CANVAS_ISLANDS: readonly string[] = [
  'components/chaos/bifurcation-diagram-renderer.tsx',
  'components/chaos/logistic-map-renderer.tsx',
  'components/chaos/lorenz-3d-renderer.tsx',
  'components/fourier/frequency-spectrum-renderer.tsx',
  'components/fourier/time-domain-renderer.tsx',
];

/** A verdict colour as a utility (any variant prefix) or as a custom property. */
export const VERDICT_USE =
  /(?<![A-Za-z0-9_-])(?:text|bg|border(?:-[trblxyse])?|fill|stroke|ring|outline|decoration|from|via|to|shadow|accent|caret|divide|placeholder)-(?:proved|checked|unverified|refuted)(?:-wash)?(?![A-Za-z0-9_-])|--color-(?:proved|checked|unverified|refuted)(?![A-Za-z0-9_])/g;

export const RATCHET_FILE = path.join(WEB_ROOT, 'test', 'design', 'raw-colour-ratchet.json');

function count(text: string, pattern: RegExp): number {
  return [...text.matchAll(pattern)].length;
}

export function rawColourCount(text: string): number {
  return count(text, PALETTE) + count(text, HEX) + count(text, RGB);
}

export function verdictUses(text: string): number {
  return count(text, VERDICT_USE);
}

export function rawColourCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const file of sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css'])) {
    const n = rawColourCount(file.text);
    if (n > 0) counts[file.rel] = n;
  }
  return counts;
}
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/colour-evidence.test.ts apps/web/test/design/raw-colour-ratchet.test.ts`
Expected: FAIL (exit 1), 13 tests, 4 failed and 9 passed (the canvas-island case of ruling 21 is green from the start: its lowest pair, `cyan-400/70` on slate-800, measures 4.71:1 by `test/wcag-contrast.ts` on the 2026-11-17 scratch run). "no bare text-<hue>-50…400 outside the canvas islands" fails with 137 `file:line class` entries in 30 files (the census above; 133 in 30 after ruling 60), "no hover, group-hover or active-tab light shade outside the canvas islands" fails with 22 entries in 11 files, and "the ratchet file exists" and "no file rises above its recorded count" fail because there is no file yet. The two matcher tests, the verdict allowlist, both link-chroma cases and both class-map contrast cases pass. If the verdict allowlist lists a hit outside `components/witness` and `components/line`, stop and report it: that is an S1 or fix-wave question, not this task's to move. If a class-map contrast case fails, stop and report the pair: Task 1's tokens changed under this plan.

- [ ] **Step 3: The codemod (dry run, then run once).** Create `apps/web/scripts/codemods/ink-text.mjs`:

```js
// Run once (spec 5.2 and P11; S2 plan Task 14), review the diff, and delete in
// Task 17 of the S2 plan. Dark-only palette text (a bare text-<hue>-50…400 with
// no variant prefix: light text written for a dark page) fails contrast on light
// paper; this rewrites it to ink tokens by the class map in inkFor(). In a
// literal it rewrites, it also drops variant-prefixed palette text recolours and
// moves a dark fill written for the light text to bg-popover (positioned) or
// bg-muted (in flow). Literals that pick
// a colour per state (a ternary branch, an object value, a `return`, an `&&`
// operand) are left alone and printed as `hand <path>:<line> <classes>`; a person
// rewrites those (Task 14 Step 4). Prints `changed <path>` per rewritten file
// (with --dry-run: per file it would rewrite, writing nothing).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

const HUES =
  'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone';
const DARK_ONLY = new RegExp(`^text-(${HUES})-(50|100|200|300|400)(?:[/][0-9]+)?$`);
const PALETTE_TEXT = new RegExp(`^text-(?:${HUES})-[0-9]{2,3}(?:[/][0-9]+)?$`);
const DARK_FILL = new RegExp(`^bg-(?:black|(?:${HUES})-(?:900|950))(?:[/][0-9]+)?$`);
const WHITE_RULE = /^border-white(?:[/][0-9]+)?$/;
const WHITESPACE = new Set([' ', String.fromCharCode(9), String.fromCharCode(10), String.fromCharCode(13)]);

// Overlays on drawing surfaces that are dark in both themes; the same list as
// CANVAS_ISLANDS in apps/web/test/design/raw-colour.ts.
const CANVAS_ISLANDS = new Set([
  'components/chaos/bifurcation-diagram-renderer.tsx',
  'components/chaos/logistic-map-renderer.tsx',
  'components/chaos/lorenz-3d-renderer.tsx',
  'components/fourier/frequency-spectrum-renderer.tsx',
  'components/fourier/time-domain-renderer.tsx',
]);

/**
 * The class map. Red is error text: text-destructive, which spec 5.2 sets to ink
 * (vermilion is reserved for refuted). Shades 50 to 300 were the bright emphasis
 * text: text-foreground. Shade 400 was secondary text and icons:
 * text-muted-foreground. An opacity modifier is dropped: the pairs are measured
 * opaque (colour-evidence.test.ts).
 */
function inkFor(base) {
  const m = DARK_ONLY.exec(base);
  if (m === null) return null;
  if (m[1] === 'red') return 'text-destructive';
  return m[2] === '400' ? 'text-muted-foreground' : 'text-foreground';
}

/** True when the literal whose opening quote is at `start` is chosen per state. */
function conditional(source, start) {
  let k = start - 1;
  while (k >= 0 && WHITESPACE.has(source[k])) k--;
  if (source[k] === '?' || source[k] === ':') return true;
  if (source[k] === '&' && source[k - 1] === '&') return true;
  return source.slice(k - 5, k + 1) === 'return';
}

function lineAt(source, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

for (const rel of codeFiles(['app', 'components'], CANVAS_ISLANDS)) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  const hand = [];
  const next = rewriteLiterals(source, (tokens, { start }) => {
    const bases = tokens.map(baseOf);
    const hits = tokens.flatMap((token, k) => (token === bases[k] && inkFor(token) !== null ? [k] : []));
    if (hits.length === 0) return null;
    if (conditional(source, start)) {
      hand.push(`${lineAt(source, start)} ${hits.map((k) => tokens[k]).join(' ')}`);
      return null;
    }
    const drop = new Set(hits);
    const add = [];
    const gain = (token) => {
      if (tokens.includes(token) === false && add.includes(token) === false) add.push(token);
    };
    for (const k of hits) gain(inkFor(tokens[k]));
    tokens.forEach((token, k) => {
      const variants = token.slice(0, token.length - bases[k].length);
      if (variants !== '' && PALETTE_TEXT.test(bases[k])) {
        drop.add(k);
      } else if (variants === '' && DARK_FILL.test(token)) {
        // Paper-raised is for overlays only (tokens.css): a positioned element
        // floats over a canvas and takes it; an in-flow chip takes the muted tint.
        drop.add(k);
        gain(bases.some((b) => b === 'absolute' || b === 'fixed') ? 'bg-popover' : 'bg-muted');
      } else if (variants === '' && WHITE_RULE.test(token)) {
        drop.add(k);
        gain('border-border');
      }
    });
    return { drop, add };
  });
  for (const entry of hand) console.log(`hand ${rel}:${entry}`);
  if (next === null) continue;
  if (DRY_RUN === false) writeFileSync(file, next);
  console.log(`changed ${rel}`);
}
```

The helper's `rewriteLiterals` keeps every kept token in place and appends the added ones at the end of the literal, so a mapped class moves to the end of its class string (`"text-sm text-red-400 mt-2"` becomes `"text-sm mt-2 text-destructive"`). Biome's formatter re-wraps; it does not sort classes.

Run (repo root): `node apps/web/scripts/codemods/ink-text.mjs --dry-run > .claude/run/2026-11-16/logs/s2-ink-text-dry.txt; echo "exit=$?"; grep -c '^changed' .claude/run/2026-11-16/logs/s2-ink-text-dry.txt; grep -c '^hand' .claude/run/2026-11-16/logs/s2-ink-text-dry.txt; git status --porcelain -- apps/web/app apps/web/components`
Expected: `exit=0`, then `26`, then `42`; `git status` prints nothing (the dry run writes no file). The 26 `changed` paths are the codemod list of Files. The 42 `hand` lines are the conditional rows of the Step 4 table, in 10 files: `ZKPComputeVisualizer.tsx` 13 (two on line 724), `level-utils.ts` 11, `worksheet-editor.tsx` 5, `user-profile-card.tsx` 4, `taylor-series-visualizer.tsx` 3, `PolarAxisLabels.tsx` 2, and one each in `upvote-button.tsx`, `theme-toggle.tsx`, `PolarAnalysisPanel.tsx` and `share-dialog.tsx` (scratch run on an export of d80c34a after Tasks 2 and 5-10, `scratch-run-r3.md` Task 14, 2026-11-17, re-run with the positioned-fill rule in `log-r3-fix.md`; there the two ZKPComputeVisualizer sites the plan places on line 724 sit on line 723, because Task 8 removed a line above them). If Tasks 7-11 moved a site, the line numbers differ; a different count means a dark-only class was added or removed since: stop and report the paths that differ from the step's list (Global Constraints, Codemods).

Run: `node apps/web/scripts/codemods/ink-text.mjs > .claude/run/2026-11-16/logs/s2-ink-text.txt; echo "exit=$?"; grep -c '^changed' .claude/run/2026-11-16/logs/s2-ink-text.txt`
Expected: `exit=0`, then `26`.

Review with `git diff -- apps/web/components`. Every changed literal lost its dark-only class and gained the mapped token at its end. A `hover:text-<hue>-NNN` beside it is gone (`plot/variable-sliders.tsx:426` and `:485` keep only `hover:bg-cyan-500/20`). The canvas-bound tooltips of `plots/webgl-heatmap.tsx:519` and `plots/webgpu-heatmap.tsx:877` (absolutely positioned) now read `border … text-muted-foreground bg-popover border-border` in place of the `bg-black border border-white/10 … text-emerald-400` Task 10 left, the low-FPS notes at `:552` and `:921` gained `text-foreground bg-popover` for `bg-black … text-orange-300`, and the in-flow chip of `plots/PlotAnalysisPanel.tsx:564` swapped `bg-orange-950/40` for `bg-muted` (after ruling 60 the `:783` chip already reads `text-foreground bg-muted`: Task 10 applied this rule to it by hand, so the codemod no longer touches it; the dry run still prints 26 and 42 on the tree after that commit). No file outside the Files list is in the diff.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/colour-evidence.test.ts`
Expected: FAIL (exit 1), 9 tests, 2 failed and 7 passed: the dark-only case now lists 42 entries, exactly the `hand` lines, and the state case 19 entries in 9 files (the state rows of Step 4).

- [ ] **Step 4: Hand edits.** Re-read each file first; the lines are d80c34a's, and where Tasks 7-11 changed a literal (for example Task 8 dropping a `shadow-lg`), apply the row to the literal as it is. A hand row rewrites the whole branch literal: its palette fill and border go with the text, so the branch reads as one ink chip. The cue column says what still tells the states apart without hue.

| File (under `apps/web/components/`) | Line | Old | New | Cue without hue |
|---|---|---|---|---|
| `algorithms/ZKPComputeVisualizer.tsx` | 310 | `return 'text-emerald-300';` | `return 'text-foreground';` | the round badge's word (`{cell.state}`) and the verdict sentence |
| same | 312 | `return 'text-red-400';` | `return 'text-destructive';` | same |
| same | 314 | `return 'text-indigo-300';` | `return 'text-muted-foreground';` | same; in progress reads quieter |
| same | 394 | `'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'` | `'bg-muted border-border text-foreground'` | Zap or Cpu icon, and the pill's `aria-label` |
| same | 395 | `'bg-amber-500/15 border-amber-500/35 text-amber-300'` | `'border-border text-muted-foreground'` | same |
| same | 568-570 | `color: 'text-emerald-400' }`, `color: 'text-red-400' }`, `color: 'text-indigo-300' }` | `color: 'text-foreground' }`, `color: 'text-destructive' }`, `color: 'text-muted-foreground' }` | the `<dt>` label of each stat |
| same | 687 | `'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'` | `'bg-muted border-border text-foreground'` | the badge's word |
| same | 689 | `'bg-red-500/15 border-red-500/40 text-red-300'` | `'bg-background border-foreground text-destructive'` | the word, and the ink outline marks a failed round |
| same | 690 | `'bg-indigo-500/15 border-indigo-500/40 text-indigo-300'` | `'bg-muted border-border text-muted-foreground'` | the word |
| same | 724 | `'text-emerald-300' : 'text-red-400'` | `'text-foreground' : 'text-destructive'` | the sentence ("proof accepted" or "proof rejected") |
| `forum/upvote-button.tsx` | 113 | the upvoted branch `'bg-linear-to-b/oklab from-orange-500/20 to-orange-600/10 text-orange-400 shadow-[…]'` (whatever Tasks 7-10 left of it) | `'bg-foreground text-background'` | inverted ink fill, and the `aria-label` switches to `removeUpvoteAria` |
| `forum/user-profile-card.tsx` | 25, 30, 35, 46 | `'bg-amber-500/20 border-amber-500/40 text-amber-400'`, the purple and the two blue `className` values | `'bg-muted border-border text-foreground'` (all four) | the role label and its icon (Crown, Shield, User) |
| `layout/theme-toggle.tsx` | 20 | `className: 'text-blue-300'` | `className: 'text-foreground'` | the icon shape (Moon); only the active icon shows. The light entry's `text-amber-500` is not dark-only and stays on the ratchet |
| `math/taylor-series-visualizer.tsx` | 1213, 1215, 1216 | `'text-green-400'`, `'text-yellow-400'`, `'text-red-400'` | `'text-muted-foreground'`, `'text-foreground'`, `'text-destructive font-semibold'` | the error value printed in the cell; the worst band is bold |
| `plots/PolarAnalysisPanel.tsx` | 551 | `'bg-purple-950/50 border-purple-500/40 text-purple-200'` | `'bg-muted border-border text-foreground'` | the active badge's series-colour left border (`style`) and its active-only content |
| `plots/PolarAxisLabels.tsx` | 216 | `'text-cyan-100 bg-linear-to-br/oklab from-cyan-900/90 to-cyan-800/90 border-2 border-cyan-400/60 font-semibold'` | `'text-background bg-foreground border-2 border-foreground font-semibold'` | inverted fill, 2 px border and weight mark the cardinal angles |
| same | 217 | `'text-cyan-300/90 bg-background/80 border border-cyan-500/30 font-medium'` | `'text-foreground bg-background border border-border font-medium'` | (opaque over the plot, as ruling 16 does for floating controls) |
| `profile/level-utils.ts` | 87-177 | the 11 `textClass: 'text-<hue>-400'` / `'text-amber-300'` values | `textClass: 'text-foreground'` (all 11) | the tier name, which is the text this class colours (`profile/profile-overview.tsx:900`) |
| `worksheet/share-dialog.tsx` | 145 | `'bg-emerald-500/15 text-emerald-400'` | `'bg-muted text-foreground'` | the icon swap and `aria-label` "Copied!" |
| `worksheet/worksheet-editor.tsx` | 122 | `isPublished ? 'text-cyan-400' : undefined` | `isPublished ? 'text-foreground' : undefined` | `aria-pressed` and the label (published or publish) |
| same | 473-491 | `color: 'text-blue-400'`, `'text-emerald-400'`, `'text-purple-400'`, `'text-cyan-400'` | `color: 'text-muted-foreground'` (all four) | each cell kind's own icon and label |

Fills the light text was written for that sit in a parent element (no dark-only class in their literal, so the codemod did not see them). Without these rows the converted ink text would sit on a dark fill in the light theme:

| File (under `apps/web/components/`) | Line | Old tokens | New tokens |
|---|---|---|---|
| `plots/Plot2D.tsx` | 680 | `bg-red-950/90 rounded-lg border border-red-800` | `bg-background rounded-lg border border-foreground` |
| `plots/Plot3D.tsx` | 263 | `bg-red-950/90 rounded-lg border border-red-800` | `bg-background rounded-lg border border-foreground` |
| `plots/PlotContainer.tsx` | 150-151 | `bg-linear-to-br/oklab from-red-950/40 via-red-900/30 to-red-950/40` and `border-red-800/50` | `bg-background` and `border-foreground` |
| same | 168 | `bg-red-900/50 border-2 border-red-500/50` | `bg-muted border-2 border-foreground` |
| same | 181-190 | the retry `<Button>`'s whole `className` (red gradient, red borders, the codemod's `text-destructive`, `focus-visible:outline-red-500`) | delete the `className` prop and pass `variant="outline"` |
| `plots/regression/FitStatsPanel.tsx` | 58 | `border border-red-500/40 bg-red-950/40` | `border border-foreground bg-background` |
| `plots/webgl-heatmap.tsx` | 525, label spans 532, 535, 538 | panel `bg-black border border-white/10 … text-white` (Task 10 row D); spans `text-white/70` (Task 10 row D) | panel `bg-popover border border-border … text-foreground`; spans `text-muted-foreground` (the codemod already moved the panel's icon, label and value to `text-muted-foreground`; grey ink on black would be 3.22:1 in the light scheme) |
| `plots/webgpu-heatmap.tsx` | 889, label spans 899, 902, 905 | the same panel and spans | the same |
| `plots/webgl-heatmap.tsx` | 552 | `border border-orange-500/30 … text-foreground bg-popover` (what Task 10 and the codemod left) | `bg-popover border border-border … text-foreground` (the low-FPS note floats over a canvas that clears to `(0.05, 0.05, 0.1)` in both themes) |
| `plots/webgpu-heatmap.tsx` | 921 | `border border-orange-500/30 … text-foreground bg-popover` | `bg-popover border border-border … text-foreground` |

The two heatmap panel rows land on the pairs `foreground` on `popover` (17.27 light, 14.48 dark) and `muted-foreground` on `popover` (6.51 light, 7.19 dark), both pinned by `INK_PAIRS`.

State rows (the 19 `STATE_DARK_TEXT` hits the codemod leaves; lines are d80c34a's, paths under `apps/web/`). Each state keeps a cue without hue:

| File | Line | Old | New | Cue without hue |
|---|---|---|---|---|
| `app/[locale]/plot/page.tsx` | 885, 891, 897, 903, 909, 915 (the six `TabsTrigger`s) | every `data-[state=active]:` token of the literal: `bg-linear-to-br/oklab`, `from-<hue>-900/50`, `to-<hue>-900/50`, `text-<hue>-100`, `border`, `border-<hue>-500/50` (Task 8 already dropped the `shadow-[…]` one) | `data-[state=active]:bg-muted data-[state=active]:text-foreground` (`transition-all duration-200` stays) | the ink underline Task 6 gives every active `TabsTrigger` and the muted fill; ink on muted is 14.45 light, 14.23 dark |
| `components/plots/FunctionInput.tsx` | 269 | `hover:text-red-400` | `hover:text-foreground` | the delete icon and its `aria-label`; `hover:bg-muted` stays |
| `components/plots/RelationInput.tsx` | 256 | `hover:text-red-400` | `hover:text-foreground` | same |
| `components/plots/regression/DataTable.tsx` | 235 | `hover:text-red-400` | `hover:text-foreground` | same |
| `app/[locale]/fourier/page.tsx` | 302, 309, 316, 323, 330 | `hover:text-emerald-400`, `hover:text-cyan-400`, `hover:text-indigo-400`, `hover:text-purple-400`, `hover:text-pink-400` | `hover:text-foreground` (each) | the button's word and its `hover:bg-<hue>-500/10` tint, which stays |
| `app/[locale]/gpu-lab/page.tsx` | 133 | `group-hover:text-cyan-300` | `group-hover:underline` | an underline on the card title |
| `app/[locale]/forum/user/[id]/user-profile-client.tsx` | 161 | `group-hover:text-indigo-400` | `group-hover:underline` | same |
| `app/[locale]/forum/[id]/post-detail-client.tsx` | 216 | `group-hover/author:text-indigo-400` | `group-hover/author:underline` | an underline on the author name |
| same | 480 | `hover:text-indigo-300` | `hover:decoration-2` | the link is already underlined; hover thickens it |
| `components/forum/post-card.tsx` | 188 | `hover:text-indigo-400` | `hover:underline` | an underline on the author name |

Ink on paper is 16.54 light and 15.54 dark (the first row of the pair table). Before these rows, the hostile scan of 2026-11-17 measured with `test/wcag-contrast.ts` arithmetic: the active `/plot` tab 2.36:1 in light (`cyan-100` on `cyan-900/50` over paper), `red-400` on paper 2.77, `indigo-400` 3.00, `cyan-300` 1.38. No test asserts any of these classes (`git grep -nE "hover:text-(red|indigo|emerald|cyan|purple|pink)-[34]00|state=active[]]:(text|from|to|border|bg)|group-hover(/author)?:text-|hover:text-indigo-300" -- 'apps/web/*.test.ts' 'apps/web/*.test.tsx'` printed nothing on the scratch export).

No test pins any class these rows or the codemod change: `git grep -nE "bg-red-950|bg-red-900|bg-orange-500/20|bg-orange-950|bg-amber-950|bg-purple-950|from-cyan-900|bg-emerald-500/15|bg-amber-500/20|bg-purple-500/20|bg-blue-500/20|from-orange-500|bg-black/40|textClass|border-white/10|border-red-800" -- 'apps/web/*.test.ts' 'apps/web/*.test.tsx'` printed only `components/chaos/lorenz-3d-renderer.contrast.test.ts:53` on d80c34a (`:54` after Task 10; the zoom-readout row, a canvas-island file the codemod skips); after ruling 60 it also prints one absence check, `components/plots/PlotAnalysisPanel.render.test.tsx`'s `not.toMatch(/bg-amber-950|text-amber-/)`, which this task's edits keep green, and the only test naming a dark-only class is `chaos/lorenz-3d-renderer.contrast.test.ts`, whose file is a canvas island.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/colour-evidence.test.ts`
Expected: PASS (exit 0), 9 passed.

Run: `git grep -cP "(?<![:A-Za-z0-9_-])text-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-(50|100|200|300|400)(?![0-9])" -- apps/web/app apps/web/components ':!*.test.*'`
Expected: exactly five lines, the canvas islands: `apps/web/components/chaos/bifurcation-diagram-renderer.tsx:10`, `apps/web/components/chaos/logistic-map-renderer.tsx:3`, `apps/web/components/chaos/lorenz-3d-renderer.tsx:2`, `apps/web/components/fourier/frequency-spectrum-renderer.tsx:5`, `apps/web/components/fourier/time-domain-renderer.tsx:5` (matching lines; 25 occurrences).

Run: `git grep -nP "(?<![:A-Za-z0-9_-])(?:hover|group-hover(?:[/][a-z]+)?|data-[[]state=active[]]):text-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-(50|100|200|300|400)(?![0-9])" -- apps/web/app apps/web/components ':!*.test.*' ':!apps/web/components/chaos' ':!apps/web/components/fourier'`
Expected: no output (exit 1).

- [ ] **Step 4a: The solver step badges and the operation line (WL-7, ruling 47).** Create `apps/web/components/calculator/solver-panel-contrast.test.ts`:

```ts
/**
 * WL-7 (S1 final review, ruling 47): axe failed colour contrast on every solved /solver state because
 * of the step-category badges and the operation line. Each badge's fill and text, read from
 * CATEGORY_STYLES and DEFAULT_CATEGORY_STYLE in solver-panel.tsx, must be token utilities (P11: no
 * category hue) and reach 4.5:1 in both schemes on every surface a step header paints: paper
 * (bg-card), the final step's bg-primary/5, and bg-muted/40 (expanded) or bg-muted/20 (hover) over
 * either. The operation line sits on the card.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  type Paint,
  paintOver,
  readTokensTheme,
  resolveToken,
  type Rgb,
  type Scheme,
  SCHEME_NAME,
  SCHEMES,
  toGamma,
} from '@/test/design/colour-math';

const source = readFileSync(resolve(import.meta.dirname, 'solver-panel.tsx'), 'utf8');
const theme = readTokensTheme();

/** Every `bg`/`text` pair of CATEGORY_STYLES and DEFAULT_CATEGORY_STYLE. */
const BADGES = [...source.matchAll(/bg: '([^']+)',[^']*text: '([^']+)',/g)].map(
  ([, bg, text]) => [bg ?? '', text ?? ''] as const,
);

/** The text class of the expanded step's "Operation:" line. */
const OPERATION =
  (/className="([^"]*)">[^<]*Operation:/.exec(source)?.[1] ?? '')
    .split(' ')
    .find((cls) => cls.startsWith('text-') && cls !== 'text-xs') ?? '';

/** A token utility `<prefix>-<token>[/<alpha>]` as paint; null for anything else (a palette class). */
function paint(cls: string, prefix: 'bg' | 'text', scheme: Scheme): Paint | null {
  const m = new RegExp(`^${prefix}-([a-z]+(?:-[a-z]+)*)(?:/([0-9]+))?$`).exec(cls);
  const token = m?.[1];
  const percent = m?.[2];
  if (token === undefined || theme.has(`--color-${token}`) === false) return null;
  const p = resolveToken(`--color-${token}`, scheme, theme);
  return { colour: p.colour, alpha: p.alpha * (percent === undefined ? 1 : Number(percent) / 100) };
}

function over(cls: string, under: Rgb, scheme: Scheme): Rgb {
  const p = paint(cls, 'bg', scheme);
  if (p === null) throw new Error(`not a token fill: ${cls}`);
  return paintOver(p, under);
}

function cards(scheme: Scheme): Rgb[] {
  const paper = toGamma(resolveToken('--color-paper', scheme, theme).colour);
  return [paper, over('bg-primary/5', paper, scheme)];
}

function headers(scheme: Scheme): Rgb[] {
  return cards(scheme).flatMap((card) => [
    card,
    over('bg-muted/40', card, scheme),
    over('bg-muted/20', card, scheme),
  ]);
}

describe('solver step badges and operation line on ink tokens (WL-7, P11)', () => {
  it('reads every category style and the operation line from the source', () => {
    expect(BADGES.length).toBe(15);
    expect(OPERATION).not.toBe('');
  });

  for (const scheme of SCHEMES) {
    it(`every badge and the operation line reach 4.5:1 (${SCHEME_NAME[scheme]})`, () => {
      const low: string[] = [];
      for (const [bg, text] of BADGES) {
        const fill = paint(bg, 'bg', scheme);
        const ink = paint(text, 'text', scheme);
        if (fill === null || ink === null) {
          low.push(`${text} on ${bg}: not a token utility`);
          continue;
        }
        for (const surface of headers(scheme)) {
          const under = paintOver(fill, surface);
          const ratio = contrastRatio(paintOver(ink, under), under);
          if (ratio < 4.5) low.push(`${text} on ${bg}: ${ratio.toFixed(2)}`);
        }
      }
      const op = paint(OPERATION, 'text', scheme);
      for (const surface of cards(scheme)) {
        const ratio = op === null ? 0 : contrastRatio(paintOver(op, surface), surface);
        if (ratio < 4.5) low.push(`operation ${OPERATION}: ${ratio.toFixed(2)}`);
      }
      expect([...new Set(low)]).toEqual([]);
    });
  }
});
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/calculator/solver-panel-contrast.test.ts`
Expected: FAIL (exit 1), 3 tests, 2 failed and 1 passed: each scheme lists 12 `text-<hue>-700 dark:text-<hue>-300 on bg-<hue>-500/10: not a token utility` entries and `operation text-muted-foreground/70` (light 3.20 and 3.03, dark 4.31 and 4.10; scratch run 2026-11-18 over Task 1's tokens).

Then, in `apps/web/components/calculator/solver-panel.tsx` (re-read it first):
  1. In `CATEGORY_STYLES`, each of the 12 hue entries (Identification, Simplification, Differentiation, Integration, Rearrangement, Isolation, Factorization, Formula, Substitution, Expansion, Evaluation, Limit) becomes `bg: 'bg-muted', text: 'text-foreground', border: 'border-border',` keeping its `label`; `Identity`, `FinalAnswer` and `DEFAULT_CATEGORY_STYLE` stay. Cue without hue: the badge's word (`stepCategories.*` or `label`).
  2. The expanded body's `mt-2 text-xs text-muted-foreground/70 font-mono` ("Operation:" line) becomes `mt-2 text-xs text-muted-foreground font-mono`.
  3. The copy-confirmation icon `<Check className="size-4 text-green-500" aria-hidden="true" />` becomes `<Check className="size-4 text-foreground" aria-hidden="true" />` (the icon swap is the cue; green-500 on paper is about 2.3:1 for a 3:1 graphic).
Run: the same command. Expected: PASS (exit 0), 3 passed.
Run: `git grep -cE '(text|bg|border)-(sky|blue|violet|emerald|amber|yellow|pink|indigo|teal|orange|cyan|fuchsia|green)-[0-9]' -- apps/web/components/calculator/solver-panel.tsx`
Expected: no output (exit 1); the file gets no ratchet entry.

- [ ] **Step 5: Record the ratchet.**

Run: `UPDATE_RAW_COLOUR_RATCHET=1 pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/raw-colour-ratchet.test.ts`
Expected: PASS (exit 0), 4 passed, and `apps/web/test/design/raw-colour-ratchet.json` written (the write runs at module load, before the tests read it).

Run: `node -e "const r=require('./apps/web/test/design/raw-colour-ratchet.json');const v=Object.values(r);console.log(v.length+' files, '+v.reduce((a,b)=>a+b,0)+' raw colours')"`
Expected: one line, `<N> files, <M> raw colours`, with N at most 98 and M at most 2,286. On d80c34a, with this task's conversion applied, the tree measured 97 files and 2,323 (2,514 in 102 files before it; the spec's 2,648 was counted on an older tree; the state rows of Step 4 only delete raw colours, so the bound holds). Step 4a takes `components/calculator/solver-panel.tsx` from 49 to 0 (one file and 49 colours fewer). S1's two witness files landed first and add 2 files and 12 colours: `components/witness/verdict-seal.tsx: 6` and `components/witness/receipt.tsx: 6` (4 in `LineGlyph`, 2 in `STRIKE`; census 2026-11-18). Task 15 moves the seal's, the receipt's `LineGlyph` and its `STRIKE` colours to verdict tokens (ruling 19), which takes both entries to 0 and out of the file. The sweeps of Tasks 7-11 only delete raw colours (Task 11 drops `focus-visible:border-emerald-500/60` from `cell.tsx`), so a higher N or M means an S2 task added raw colour: stop and report the files whose count rose. Put the line in the commit body. Recorded at execution (2026-11-18, on 64f5d84 plus this task): `93 files, 2149 raw colours`, below the bound because Tasks 10-13 and their fix commits removed more raw colour than the scratch projection assumed.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design`
Expected: PASS (exit 0), without the environment variable.

- [ ] **Step 6: Verify and commit.**

Run: `pnpm.exe exec vitest run --project @nextcalc/web`
Expected: PASS (exit 0). The component and page tests of the 36 changed files stay green: none asserts a class this task changes (Step 4's two `git grep`s; no test asserts the solver-panel classes of Step 4a), and `chaos/lorenz-3d-renderer.contrast.test.ts` reads a file the task does not touch.

Run: `mapfile -t CHANGED < <(sed -n 's|^changed |apps/web/|p' .claude/run/2026-11-16/logs/s2-ink-text.txt); HAND=(apps/web/components/forum/upvote-button.tsx apps/web/components/layout/theme-toggle.tsx apps/web/components/math/taylor-series-visualizer.tsx apps/web/components/profile/level-utils.ts "apps/web/app/[locale]/plot/page.tsx" "apps/web/app/[locale]/fourier/page.tsx" "apps/web/app/[locale]/gpu-lab/page.tsx" "apps/web/app/[locale]/forum/user/[id]/user-profile-client.tsx" "apps/web/app/[locale]/forum/[id]/post-detail-client.tsx"); OWN=(apps/web/scripts/codemods/ink-text.mjs apps/web/test/design/raw-colour.ts apps/web/test/design/colour-evidence.test.ts apps/web/test/design/raw-colour-ratchet.test.ts apps/web/test/design/raw-colour-ratchet.json apps/web/components/calculator/solver-panel.tsx apps/web/components/calculator/solver-panel-contrast.test.ts); pnpm.exe exec biome check --write "${OWN[@]}" "${CHANGED[@]}" "${HAND[@]}" && pnpm.exe exec biome ci --error-on-warnings "${OWN[@]}" "${CHANGED[@]}" "${HAND[@]}"`
Expected: exit 0, no diagnostics (42 paths). `--write` re-wraps the class strings the codemod shortened and the lines past 100 columns; the bracketed `process.env['…']` raises nothing because `biome.json` sets `useLiteralKeys` to `off`. If `--write` reformatted the JSON, rerun `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design`; Expected: PASS (exit 0).

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0 (with `process.env.UPDATE_RAW_COLOUR_RATCHET` it would be TS4111 and exit 2: `noPropertyAccessFromIndexSignature` is on in `packages/tsconfig/base.json:12`, which `apps/web/tsconfig.json` reaches through `@nextcalc/tsconfig/next.json`).

Run (the task changes what 31 component files and 5 pages render): `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`, then `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task14 e2e/smoke.spec.ts e2e/accessibility.spec.ts e2e/calculator.spec.ts e2e/navigation.spec.ts e2e/plot.spec.ts e2e/plot-export.spec.ts e2e/symbolic.spec.ts e2e/pde.spec.ts e2e/algorithms.spec.ts e2e/forum.spec.ts e2e/forum-detail.spec.ts e2e/fourier.spec.ts e2e/worksheet.spec.ts e2e/solver.spec.ts`
Expected: `web build exit 0`, then `home page rendered error boundaries (expect 0): 0`, `chromium exit 0` and `chromium expected <n> unexpected 0 flaky 0 skipped <k> duration <t>s`. The specs cover where the changed components render: the calculator display's export menu, the command palette, the plot page (its mode tabs, function and relation inputs, analysis panels, axis labels, variable sliders, export toolbar), `/fourier` (the preset buttons), `/forum/[id]` (the author link, as far as the signed-out spec renders it), `/symbolic/taylor`, `/pde` (the heatmap), `/algorithms/zero-knowledge` (ZKPComputeVisualizer), `/forum`, `/worksheet` and `/solver` (the step badges and the operation line of a solved equation, Step 4a). Evidence limits on this host (ruling 18): the run is signed out with the database unreachable. The forum list renders no post cards, the signed-in `worksheet.spec` cases skip (they count in `<k>`), the profile and forum-user views (`level-utils.ts`, `user-profile-card.tsx`, `upvote-button.tsx`) need the database, no spec opens the worksheet share dialog (`share-dialog.tsx`), and no spec opens `/gpu-lab` or a forum user page (`gpu-lab/page.tsx`, `user-profile-client.tsx`), so those six have only the design test and the component tests as evidence here. Their rendered check runs where the `chromium-auth` project runs, which needs the owner's test-database decision; this task does not wait for it.

```bash
git add -- apps/web/scripts/codemods/ink-text.mjs apps/web/test/design/raw-colour.ts apps/web/test/design/colour-evidence.test.ts apps/web/test/design/raw-colour-ratchet.test.ts apps/web/test/design/raw-colour-ratchet.json apps/web/components/calculator/solver-panel.tsx apps/web/components/calculator/solver-panel-contrast.test.ts apps/web/components/forum/upvote-button.tsx apps/web/components/layout/theme-toggle.tsx apps/web/components/math/taylor-series-visualizer.tsx apps/web/components/profile/level-utils.ts ":(literal)apps/web/app/[locale]/plot/page.tsx" ":(literal)apps/web/app/[locale]/fourier/page.tsx" ":(literal)apps/web/app/[locale]/gpu-lab/page.tsx" ":(literal)apps/web/app/[locale]/forum/user/[id]/user-profile-client.tsx" ":(literal)apps/web/app/[locale]/forum/[id]/post-detail-client.tsx"
while IFS= read -r p; do git add -- "$p"; done < <(sed -n 's|^changed |:(literal)apps/web/|p' .claude/run/2026-11-16/logs/s2-ink-text.txt)
git status --porcelain -- apps/web
git commit -F - <<'MSG'
fix(web): dark-only palette text becomes ink; enforce colour as evidence

Light palette text written for a dark page failed contrast on light paper.
A run-once codemod (scripts/codemods/ink-text.mjs, deleted at the end of
S2) rewrote 26 files by an explicit class map: red to text-destructive
(ink), shades 50-300 to text-foreground, 400 to text-muted-foreground. 42
conditional literals and 10 parent fills were rewritten by hand, each state
kept apart by a word, icon, weight or inverted fill instead of hue; so were
19 hover and active-tab light shades in 9 files (the /plot mode tabs take
the muted fill under Task 6's ink underline, hovers go to ink or an
underline). Five
canvas islands, whose text sits on a fill dark in both themes, stay on the
ratchet until the plot surfaces read the theme. The solver's step-category badges become one ink chip each, told apart by their word, and its operation line and copy tick are full-strength ink (WL-7).

colour-evidence.test.ts keeps the verdict colours inside components/witness
and components/line, holds --color-link at OKLCH chroma 0.02 or below, finds
no dark-only text (bare or as a hover or active state) outside the islands, and measures every pair of the map at
4.5:1 or more in both schemes. raw-colour-ratchet.json records the per-file
count of raw palette utilities and hex or rgb literals after the S2 sweeps;
a count may only fall.

<N> files, <M> raw colours.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```
Expected: before the commit, `git status --porcelain -- apps/web` lists only staged `M ` and `A ` entries, none with a second-column `M` and no `??`.

---

## Task 15: The verdict seal and the receipt line glyphs in verdict tokens

**Files:**
- Modify (S1 created them; S1 lands before this plan runs, Global Constraints): `apps/web/components/witness/verdict-seal.tsx`, `apps/web/components/witness/verdict-seal.test.tsx`, `apps/web/components/witness/receipt.tsx`, `apps/web/components/witness/receipt.test.tsx` (its S1 strike-class assertion too, Step 2); `apps/web/test/design/raw-colour-ratchet.json` (Task 14; only to delete the seal's and the receipt's entries once their counts reach 0)

**Tier:** judgment

**Interfaces:**
- Consumes: `--color-{proved,checked,unverified,refuted}`, `--color-{proved,refuted}-wash`, `--color-ink-muted` (Task 1; their contrast as text on paper and on the washes is pinned by Task 1's `contrast.test.ts` rows "proved on paper", "refuted on paper", "proved on proved-wash", "refuted on refuted-wash"); the raw-colour ratchet and the P11 allowlist (Task 14: `apps/web/test/design/raw-colour-ratchet.{test.ts,json}`, `colour-evidence.test.ts`); the S1 seal as the revised S1 plan writes it (`.claude/run/2026-11-16/plans/rev/s1/p6.md`, Task 16): `VerdictSealProps { readonly verdict: Verdict | 'pending'; readonly summary?: string; readonly size?: 'sm' | 'md' }`, `VerdictSeal(props): ReactElement | null`, a module-level `TONE: Readonly<Record<Verdict, string>>` holding `text-green-800 dark:text-green-400`, `text-blue-700 dark:text-blue-400`, `text-muted-foreground`, `text-red-700 dark:text-red-400`, a pending branch that returns `null` for 150 ms and then an `<output aria-busy="true">` with `text-muted-foreground` around `<DottedRing />`, glyphs from `glyphs.tsx` drawn with `fill="currentColor"` / `stroke="currentColor"`, and a test file that renders through `renderWithIntl` from `@/test/renderWithIntl` after `vi.unmock('next-intl')`; the S1 receipt of the same task (Step 4): `ReceiptProps { readonly receipt: Receipt; readonly rejectedOutput?: ReactNode; readonly defaultOpen?: boolean; readonly onWitness?: (at: Readonly<Record<string, number>>) => void }`, `ReceiptView(props): ReactElement`, a module-private `LineGlyph({ check }: { readonly check: CheckOutcome })` returning `<Check className="mt-0.5 shrink-0 text-green-700 dark:text-green-400" />` (pass), `<Cross className="mt-0.5 shrink-0 text-red-700 dark:text-red-400" />` (fail), `<DottedRing className="mt-0.5 shrink-0 text-muted-foreground" />` (skipped), a module-level `STRIKE` class string (`relative text-red-700 dark:text-red-400 ` plus `[&_.katex-base]:after:*` classes) on the `<s>` around the rejected output (S1's final review, ruling 45 b), one `<li data-check={check.checkId}>` per check, and `receipt.test.tsx` (Step 1) whose `describe('ReceiptView (4.2, 4.5, P7)', …)` builds `refuted = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS)` and `proved = verifyRoots('x^2 = 2', 'x', { kind: 'set', … complete: true }, OPTS)` and imports only `verifyRoots` from `@nextcalc/math-engine/verify`; the types `CheckOutcome` and `Receipt` (`rev/s1/p1.md:316-340`: a skipped outcome is `CheckBase & { status: 'skipped'; reason: SkipReason }`, and `'budget'` is a `SkipReason`, `p1.md:252`).
- Produces: a seal, receipt line glyphs and a struck rejected output whose colours come only from the verdict tokens, so both pass the P11 allowlist (Task 14) and hold no entry in the raw-colour ratchet. Consumers: S1 Task 17 (the solver panel renders both; it needs no change, the props are untouched) and Plans 3 and 4 (the S4 drawn seal and full receipt start from tokens).

Spec 6.2 "Change" ends with "`components/witness/verdict-seal.tsx` (tokens)". On 2026-11-17 `apps/web/components/witness/` does not exist (`git ls-files -- apps/web/components/witness` prints nothing): Plan 1 (S1) creates it and lands on this branch before this plan runs (Global Constraints, "S1 lands first"). P12 binds the restyle: "Every seal shows a glyph and a word … Glyphs are inline SVG, never text characters (4.5)." Merge order: S1 lands before Task 14, so the ratchet records `"components/witness/verdict-seal.tsx": 6` (the six palette utilities of S1's `TONE`, `rev/s1/p6.md` Task 16 Step 3) and `"components/witness/receipt.tsx": 6` (the four of its `LineGlyph` and the two of `STRIKE`, the struck rejected output of S1's final review). This task removes both entries: the seal's (spec 6.2 "`verdict-seal.tsx` (tokens)") and the receipt's (ruling 19: the four `LineGlyph` and two `STRIKE` utilities move to verdict tokens here, not into the ratchet). The receipt line colours follow spec 5.6 "Receipt" and the 6.4 `receipt-line.tsx` row (spec lines 1423 and 1705 on 2026-11-17): a pass line pairs with `--color-proved-wash`, a fail line with `--color-refuted-wash`, and a skipped line is `--color-ink-muted`, so the pass `Check` takes `text-proved` (S1's green is the proved hue), the fail `Cross` `text-refuted`, the skipped `DottedRing` `text-ink-muted`. Nothing else in `receipt.tsx` changes except `STRIKE` (its `border-border`, `bg-muted/30` and `text-muted-foreground` are roles, not raw colours; the full receipt is S4's).

- [ ] **Step 1: Gate.** Run `git ls-files -- apps/web/components/witness/verdict-seal.tsx apps/web/components/witness/receipt.tsx`.
Expected: both paths. S1 lands on this branch before this plan runs (Global Constraints, "S1 lands first"), so this task is not conditional; at d80c34a, before S1, `git ls-files -- apps/web/components/witness` prints nothing. **If nothing or only one path prints:** stop and report it: S1 has not landed (or landed partly; S1 Task 16 creates both in one commit), and this task does not run until it has. **When both print:** read `verdict-seal.tsx`, `receipt.tsx`, their tests, `components/witness/glyphs.tsx` and the S1 contracts above before editing. Where a landed file differs from its contract (for example S4's drawn seal or full receipt has replaced it), apply the rule of Step 3 to the file as it is and say so in the report.

- [ ] **Step 2: Failing test.** Inside the existing `describe('VerdictSeal (4.2, P4, P12)', …)` of `verdict-seal.test.tsx`, after its last `it`, append the block below. In the file's second describe, `describe('VerdictSeal fix round 1', …)`, the `it.each` table of 'tones %s' pins S1's palette strings; change its four rows to `['proved', 'text-proved']`, `['checked', 'text-checked']`, `['unverified', 'text-unverified']`, `['refuted', 'text-refuted']`. Keep every other S1 assertion as it is. It uses only what the S1 file already imports (`act` from `@testing-library/react`; `expect`, `it`, `vi` from `vitest`; `renderWithIntl`; `VerdictSeal`); the S1 `afterEach` restores real timers.

```tsx
  const TOKEN_CLASS: Readonly<Record<'proved' | 'checked' | 'unverified' | 'refuted', string>> = {
    proved: 'text-proved',
    checked: 'text-checked',
    unverified: 'text-unverified',
    refuted: 'text-refuted',
  };
  const RAW_COLOUR =
    /(?:text|bg|border|ring|fill|stroke)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-[0-9]{2,3}|#[0-9a-fA-F]{3,8}|rgba?[(]/;

  for (const verdict of ['proved', 'checked', 'unverified', 'refuted'] as const) {
    it(`paints the ${verdict} seal in its verdict token only`, () => {
      const { container } = renderWithIntl(<VerdictSeal verdict={verdict} />);
      const html = container.innerHTML;
      expect(html).toContain(TOKEN_CLASS[verdict]);
      expect(html).not.toMatch(RAW_COLOUR);
    });
  }

  it('paints the pending ring in muted ink, not a verdict colour', () => {
    vi.useFakeTimers();
    const { container } = renderWithIntl(<VerdictSeal verdict="pending" />);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector('svg')?.getAttribute('data-glyph')).toBe('dotted-ring');
    expect(container.innerHTML).toContain('text-ink-muted');
    expect(container.innerHTML).not.toMatch(/(?:proved|checked|unverified|refuted)(?![A-Za-z])/);
    expect(container.innerHTML).not.toMatch(RAW_COLOUR);
  });
```

The pending case advances the 150 ms first: before it the seal renders nothing, and an empty `innerHTML` would pass every negative assertion.

In `receipt.test.tsx`, widen the one import from the verify barrel to `import { type CheckOutcome, type Receipt, verifyRoots } from '@nextcalc/math-engine/verify';` and, inside the existing `describe('ReceiptView (4.2, 4.5, P7)', …)`, after its last `it`, append (keep every S1 assertion as it is, except the strike case below):

```tsx
  const GLYPH_TOKEN: Readonly<Record<string, string>> = {
    check: 'text-proved',
    cross: 'text-refuted',
    'dotted-ring': 'text-ink-muted',
  };
  const RAW_COLOUR =
    /(?:text|bg|border|ring|fill|stroke)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-[0-9]{2,3}|#[0-9a-fA-F]{3,8}|rgba?[(]/;
  const skipped: Receipt = {
    ...proved,
    verdict: 'unverified',
    checks: proved.checks.map(
      (check): CheckOutcome => ({
        checkId: check.checkId,
        obligations: check.obligations,
        strength: check.strength,
        params: check.params,
        status: 'skipped',
        reason: 'budget',
      }),
    ),
  };

  it.each([
    ['pass', proved, 'check'],
    ['fail', refuted, 'cross'],
    ['skipped', skipped, 'dotted-ring'],
  ] as const)('paints %s line glyphs in their verdict token only (ruling 19)', (_status, receipt, glyph) => {
    const { container } = renderWithIntl(<ReceiptView receipt={receipt} />);
    const glyphs = [...container.querySelectorAll('li[data-check] svg[data-glyph]')];
    expect(glyphs.some((svg) => svg.getAttribute('data-glyph') === glyph)).toBe(true);
    for (const svg of glyphs) {
      const token = GLYPH_TOKEN[svg.getAttribute('data-glyph') ?? ''] ?? 'unmapped glyph';
      expect(svg.getAttribute('class') ?? '').toContain(token);
    }
    expect(container.innerHTML).not.toMatch(RAW_COLOUR);
  });
```

The skipped receipt re-emits the proved receipt's checks as skipped with their own ids (unique `key`s), the way the engine's internal `skippedFrom` does (`rev/s1/p1.md:382-395`); it is a render fixture, not an engine result. Each case first asserts that its glyph is present, so a receipt without that line kind cannot pass vacuously; every glyph in the list is checked against its token (the refuted receipt's pass lines too).

In the S1 case 'strikes the rejected engine output through, inside the receipt only', replace the list entries `'text-red-700',` and `'dark:text-red-400',` with one entry, `'text-refuted',`. After the appended it.each, append:

```tsx
  it('strikes the rejected output in the refuted token, not a palette red (ruling 19)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} rejectedOutput="x ∈ ℝ" />);
    expect(container.querySelector('details > p s')).toHaveClass('text-refuted');
    expect(container.innerHTML).not.toMatch(RAW_COLOUR);
  });
```

Run (repository root, Git Bash, after `source .claude/run/2026-11-16/bin/env.sh`): `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/witness/verdict-seal.test.tsx apps/web/components/witness/receipt.test.tsx`
Expected: FAIL (exit 1), 37 tests, 14 failed and 23 passed (seal 18 with 9 failed; receipt 19 with 5 failed). Against the S1 seal, all five new seal cases fail: `proved`, `checked` and `refuted` on `toContain('text-<verdict>')` (their `TONE` is `text-green-800 …`, `text-blue-700 …`, `text-red-700 …`), `unverified` on `toContain('text-unverified')` (its `TONE` is `text-muted-foreground`), pending on `toContain('text-ink-muted')`. Against the S1 receipt, all three new receipt cases fail on `toContain`: pass on `'text-proved'` (class `mt-0.5 shrink-0 text-green-700 dark:text-green-400`), fail on `'text-refuted'` (`… text-red-700 dark:text-red-400`; the refuted receipt's pass lines, if any, fail first on `'text-proved'`), skipped on `'text-ink-muted'` (`… text-muted-foreground`). The four rewritten 'tones %s' rows also fail on `toContain`, and so do the rewritten S1 strike case (`toHaveClass('text-refuted')`) and the new strike case. The other 23 S1 cases (seal 9 of 13, receipt 14 of 15) still pass. If all 14 of these cases already pass, S1 already painted in tokens: commit nothing and report "Task 15: seal and receipt already on verdict tokens"; if only one file's cases pass, do Step 3 for the other file only.

- [ ] **Step 3: Implement.** In `verdict-seal.tsx`, replace the `TONE` values with the verdict tokens and nothing else:

```tsx
const TONE: Readonly<Record<Verdict, string>> = {
  proved: 'text-proved',
  checked: 'text-checked',
  unverified: 'text-unverified',
  refuted: 'text-refuted',
};
```

In the pending branch, change `text-muted-foreground` to `text-ink-muted` in the `<output>` class string. S1's seal draws no filled box, so no `bg-proved-wash` / `bg-refuted-wash` is added; if the landed seal draws one, its fill takes `bg-proved-wash` (proved) or `bg-refuted-wash` (refuted) and nothing for the other two. The glyphs already draw with `currentColor` (`glyphs.tsx`), so the one text class colours the whole seal; a border, if the landed seal has one, takes `border-current`. Keep the glyph, the word, the `<output>` element and every accessible name exactly as S1 wrote them (P12).

In `receipt.tsx`, replace the three `LineGlyph` colour classes and the `STRIKE` colours, and nothing else:

```tsx
function LineGlyph({ check }: { readonly check: CheckOutcome }) {
  if (check.status === 'pass') return <Check className="mt-0.5 shrink-0 text-proved" />;
  if (check.status === 'fail') return <Cross className="mt-0.5 shrink-0 text-refuted" />;
  return <DottedRing className="mt-0.5 shrink-0 text-ink-muted" />;
}
```

In `STRIKE`, replace `relative text-red-700 dark:text-red-400 ` with `relative text-refuted ` and nothing else. Its doc comment ('The colour is that of a failed line (see LineGlyph)') stays true. `verdict-seal-contrast.test.ts` needs no edit: after Task 2 item 14 it resolves `text-<verdict>` from `styles/tokens.css` (lowest 4.78, unverified on the light Final-answer section).

The line glyphs are graphics (4.5: at least 3:1) on the receipt's `bg-muted/30` over paper, a lighter fill than `bg-muted`, where every verdict token measures at least 4.60 (below); S1 Task 17 places the receipt in the solver's Final answer area (`rev/s1/p6.md:1163-1164`), not in a `bg-accent` row; if the landed panel puts it on `bg-accent`, report it as in the seal rule below.

The verdict tokens meet 4.5:1 as text on paper, on `bg-muted` and on the washes, but not on `bg-accent` (`color-mix(in oklch, var(--color-ink) 8%, var(--color-paper))`, the hover and active row fill). Measured with `contrast()` of `apps/web/test/wcag-contrast.ts` over Task 1's values, light scheme: on paper proved 5.38, checked 5.59, unverified 5.27, refuted 5.59, ink-muted 6.24; on muted (ink 6%) every one at least 4.60; on accent proved 4.49, unverified 4.40 (checked 4.66, refuted 4.66); dark scheme at least 6.3 everywhere. Never place a seal on a `bg-accent` or `hover:bg-accent` surface; if the landed seal sits in such a row, report it instead of restyling.

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/components/witness apps/web/test/design`
Expected: PASS (exit 0), with the 14 red cases green (37 passed in the two component files). S1 landed before Task 14, so the ratchet holds the two witness entries and `raw-colour-ratchet.test.ts` fails only in "holds one positive entry per file that still has raw colours", its `stale` array holding exactly `components/witness/verdict-seal.tsx` and `components/witness/receipt.tsx` (in the JSON file's key order): the seal's count fell from 6 to 0 and the receipt's from 6 to 0. Delete those two entries from `apps/web/test/design/raw-colour-ratchet.json` by hand (a count may fall, never rise; never regenerate the file) and run the command again for PASS (exit 0). Any other stale or risen file is not this task's: stop and report it.

- [ ] **Step 4: Verify and commit.**

Run: `pnpm.exe exec biome check --write apps/web/components/witness/verdict-seal.tsx apps/web/components/witness/verdict-seal.test.tsx apps/web/components/witness/receipt.tsx apps/web/components/witness/receipt.test.tsx`, then `pnpm.exe exec biome ci --error-on-warnings apps/web/components/witness apps/web/test/design/raw-colour-ratchet.json`
Expected: exit 0, no diagnostics (Biome reads the root `biome.json`; `apps/web` has none; `ci --error-on-warnings` is the gate's own form, so a warning fails here, not later).

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`.

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task15 e2e/smoke.spec.ts e2e/solver.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0`, then `chromium exit 0` and `chromium expected <n> unexpected 0 flaky 0 skipped <k> …` (S1's solver panel renders the seal and the receipt on the signed-out /solver: the 'Proved seal' case shows the token-painted seal, and the 'refuted quartic carries a visible strike' case shows that the strike's ::after line still paints, `bg-current` now being the refuted token).

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0 (the package's `typecheck` script is `next typegen && tsc --noEmit`).

```bash
git add -- apps/web/components/witness/verdict-seal.tsx apps/web/components/witness/verdict-seal.test.tsx apps/web/components/witness/receipt.tsx apps/web/components/witness/receipt.test.tsx apps/web/test/design/raw-colour-ratchet.json
git commit -F - <<'MSG'
feat(web): paint the verdict seal and receipt glyphs in the verdict tokens

Each seal takes its colour from --color-proved, -checked, -unverified or
-refuted through currentColor, and the pending ring from muted ink; the
glyph and the word are unchanged (P12). Receipt line glyphs follow: pass
in proved, fail in refuted, skipped in muted ink. Neither file keeps a
raw-colour ratchet entry.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 16: The foundation suite: screenshots, axe, fonts, `pop`, Review Focus 1, 2 and 4

**Files:**
- Create: `apps/web/e2e/visual/foundation.spec.ts`, its baselines under `apps/web/e2e/visual/foundation.spec.ts-snapshots/`
- Modify: `apps/web/playwright.config.ts` (one regex: the `chromium-auth` project's `testMatch` gains `foundation`, so the signed-in `/settings` cases of this suite run there)
- Modify (ruling 70, its own commit before the suite's): `apps/web/components/calculator/display.tsx` (the toolbar row wraps with a row gap; the tabs `min-w-fit`, both panels `contain-inline-size`) and `apps/web/components/calculator/display.test.tsx` (source assertions)

**Tier:** integration

**Interfaces:**
- Consumes: everything of Tasks 1-15 (the print rules and `color-scheme` of Task 1's `styles/tokens.css`; the font variables `--font-plex-sans`, `--font-cjk-ja`, `--font-cjk-zh` of Task 3; `pop` and `--dur-pop` of Tasks 1 and 4; the palette class strings of Task 6; the /solver H1 of Task 3 Step 6a, the step badges of Task 14 Step 4a and the seal and receipt of Task 15, which the solved-state and overflow cases reach); the theme as the tree sets it: the `theme` cookie (`THEME_COOKIE = 'theme'`, `apps/web/lib/theme-constants.ts:23`), read by the server for `data-theme` and an inline `style="color-scheme: …"` on `<html>` (`app/layout.tsx:145-158`) and by `themeInitScript()` (`lib/theme-constants.ts:97-98`: cookie `light|dark`, else `prefers-color-scheme`; it sets `data-theme` and `style.colorScheme`), and painted by the toggle through `lib/theme.ts:42-46` (the same attribute and inline `color-scheme`); the palette's Ctrl/Cmd+K listener (`components/layout/command-palette.tsx:110-119`, a toggle) and its `[data-active]` item (`role="option"` from modern-cmdk 1.7.2); existing e2e helpers `settleForAxe` (`apps/web/e2e/a11y-settle.ts`), `en` (`apps/web/e2e/nav-locators.ts`), `message` (`apps/web/e2e/messages.ts`), `AUTH_TAG`, `hasAuthEnv`, `AUTH_ENV_SKIP_REASON` (`apps/web/e2e/auth-state.ts`).
- Produces: the screenshot, axe and font evidence of acceptance 4, 6, 7, 9 and 12 for the four signed-out spec pages and the `/ru`, `/ja`, `/zh` font pages, and a solved /solver state (seal, receipt open, step badges) in both schemes (WL-7, ruling 51), the /solver 360 px no-overflow check in all 8 locales (WL-8, ruling 52), and the Review Focus tests 1, 2 and 4; the `/settings` screenshots and signed-in axe scans as suite cases whose evidence exists only where `chromium-auth` runs (ruling 18). Consumers: Task 17 (full gate and the Linux-baseline follow-up), the nightly e2e.

Spec 6.2 tests: "Screenshot (Playwright `toHaveScreenshot`, chromium only for baselines): `/`, `/solver`, `/plot`, `/settings`, `/forum` in light and dark at 1280 × 800 and 390 × 844. Baselines are reviewed by a person and committed in the PR." "A11y: axe on the same five pages, light and dark, zero serious or critical." Acceptance 4: "Plex Sans serves Cyrillic and Greek (a `ru` page and a Greek `α` render in Plex Sans, checked in the screenshot of `/ru/solver`)". Acceptance 7: "Dialogs, popovers, selects and tooltips animate in and out through `@utility pop`, and not at all under reduced motion (e2e with `reducedMotion: 'reduce'`)." Acceptance 12: "`/ja` and `/zh` render Han glyphs in the loaded CJK face (`document.fonts.check` in the S2 screenshots)." `document.fonts.check` alone returns true when no face matches the family, so the font tests also require `document.fonts.load` to return at least one loaded face for the sample text. The `pop` class on every overlay primitive is pinned by Task 6's unit test; this suite measures it live on the palette, where `--dur-pop` is 180ms and, under reduced motion, `--dur-pop` is 0ms (`tokens.css`) and the reduced-motion rule of `globals.css` (`transition-duration: 0.01ms !important`, `app/globals.css:385-391` on 2026-11-17) caps every transition. The suite runs on Chromium desktop only (`isMobile` false), as the spec's baselines are chromium only.

Facts of the tree that shape the suite (2026-11-17):
- **The theme is a cookie, not `localStorage`.** The suite sets `theme=<scheme>` with `context.addCookies`, as `e2e/accessibility.spec.ts:91-97` does, and emulates the OS scheme separately.
- **`/settings` is protected.** Signed out it redirects to `/en/auth/signin?callbackUrl=%2Fen%2Fsettings` (`e2e/settings.spec.ts:4-8`, `proxy.ts`). Its screenshots and axe scans are tagged `@auth` (`AUTH_TAG`) and run only in the `chromium-auth` project, which exists only when `E2E_DATABASE=1` declares a seeded test database (`playwright.config.ts`, `e2e/database.ts`). The host gate (`bin/e2e-run.sh`) is signed out with the database unreachable by design, so it runs the other four pages; the nightly (`.github/workflows/e2e-nightly.yml`) sets only `AUTH_SECRET`, no `E2E_DATABASE` or `DATABASE_URL`, so `chromium-auth` does not exist there either. Evidence limit (ruling 18): the `/settings` screenshots and the signed-in axe scans are evidenced only by a run where `chromium-auth` runs, which needs the owner's decision on a test database; the plan does not block on them, the cases stay in the suite, and the report says "not produced" until such a run exists (Step 3).
- **Platform-suffixed baselines.** The installed Playwright (1.66.0-alpha-2026-11-18) names a screenshot `{testFileName}-snapshots/{arg}{-projectName}{-snapshotSuffix}{ext}` with `snapshotSuffix = process.platform` (`playwright/lib/worker/workerProcessEntry.js:1254`, `lib/index.js:354`): this host writes `home-light-desktop-chromium-win32.png`. The nightly e2e (`.github/workflows/e2e-nightly.yml`) runs on `ubuntu-latest` with `CI` set and would find no `-linux` baseline. The suite's `shot()` helper therefore skips a screenshot under `CI` when its platform baseline is absent, naming the missing path; locally (`e2e-run.sh` unsets `CI`) a missing baseline is written and the test fails, Playwright's `'default'` `updateSnapshots` mode. Baselines in this plan are `-chromium-win32` only (ruling 18); generating the `-linux` set (for example in the WSL Ubuntu distro, reviewed like these) is a follow-up that Task 17 lists, and until then the nightly keeps skipping every screenshot that has no baseline for its platform.
- **Hydration before the shortcut.** The palette listener attaches after hydration; the suite waits for the calculator keypad on `/` first, as `e2e/navigation.spec.ts:21-29` does.
- **Overlap.** `e2e/accessibility.spec.ts` already scans `/en`, `/en/matrix`, `/en/solver`, `/en/forum`, `/en/plot` in both themes with zero violations of any impact. This suite's axe cases are the spec's acceptance evidence for the five spec pages (adding `/settings`) at the spec's "zero serious or critical" bar; they do not replace the stricter scan. Of the wave C contrast debts (`.claude/run/2026-11-16/later/waveC-followups.md`, "Web"): the dark-only gradient headings are closed by Task 7's codemod, and this suite's screenshots show the result on the four signed-out pages; the component files with dark-only palette text (35 under `components/`, none under `app/`, by the `git grep -lP` of z.md's audit paragraph on d80c34a; the follow-up said 33) have their text colours converted to ink tokens by Task 14 (ruling 17; its ratchet freezes what is left), and axe here does not measure them (no scanned route shows them in a failing state); the never-run signed-in axe scans stay open unless a test database is provided (ruling 18; Step 3 runs `/settings` then).

- [ ] **Step 1: Write the suite.** Create `apps/web/e2e/visual/foundation.spec.ts`:

```ts
import { existsSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Locator, type Page, test } from '@playwright/test';
import { settleForAxe } from '../a11y-settle';
import { AUTH_ENV_SKIP_REASON, AUTH_TAG, hasAuthEnv } from '../auth-state';
import { localeMessage, message, messagePattern } from '../messages';
import { en } from '../nav-locators';

/** The spec's five pages (6.2); `/settings` is protected, so it runs signed in (see below). */
const SIGNED_OUT_PAGES = ['/', '/solver', '/plot', '/forum'] as const;
const SCHEMES = ['light', 'dark'] as const;
type Scheme = (typeof SCHEMES)[number];
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
] as const;
const SHOT = { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.01 } as const;
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function slug(route: string): string {
  return route === '/' ? 'home' : route.slice(1).replaceAll('/', '-');
}

/**
 * The stored theme is the `theme` cookie (lib/theme-constants.ts): the server reads it for
 * `data-theme` and the inline `color-scheme`, and the init script falls back to the OS scheme
 * only without it. `os` is the emulated `prefers-color-scheme`.
 */
async function useScheme(
  context: BrowserContext,
  page: Page,
  baseURL: string | undefined,
  stored: Scheme,
  os: Scheme = stored,
): Promise<void> {
  if (!baseURL) throw new Error('playwright.config.ts must set use.baseURL');
  await context.addCookies([{ name: 'theme', value: stored, url: baseURL }]);
  await page.emulateMedia({ colorScheme: os });
}

/** Paints a theme the way the toggle does (lib/theme.ts): `data-theme` and the inline `color-scheme`. */
async function paintTheme(page: Page, theme: Scheme): Promise<void> {
  await page.evaluate((value) => {
    document.documentElement.setAttribute('data-theme', value);
    document.documentElement.style.colorScheme = value;
  }, theme);
}

/**
 * Screenshot against a reviewed baseline. Baselines carry the platform suffix; under CI a
 * platform with no reviewed baseline skips, naming the missing file, instead of writing one.
 */
async function shot(page: Page, name: string): Promise<void> {
  const baseline = test.info().snapshotPath(name, { kind: 'screenshot' });
  test.skip(
    Boolean(process.env['CI']) && !existsSync(baseline),
    `no reviewed baseline: ${baseline}`,
  );
  await expect(page).toHaveScreenshot(name, SHOT);
}

async function severeViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id} (${violation.impact}): ${violation.nodes.length} nodes`);
}

interface FaceReport {
  readonly family: string;
  readonly loadedFaces: number;
  readonly check: boolean;
}

/** Loads `sample` in the first family of a next/font variable and reports what covered it. */
async function faceFor(page: Page, variable: string, sample: string): Promise<FaceReport> {
  return page.evaluate(
    async ([name, text]) => {
      const family =
        getComputedStyle(document.documentElement)
          .getPropertyValue(name)
          .split(',')
          .at(0)
          ?.trim() ?? '';
      if (family === '') return { family, loadedFaces: 0, check: false };
      const font = `16px ${family}`;
      const faces = await document.fonts.load(font, text);
      return {
        family,
        loadedFaces: faces.filter((face) => face.status === 'loaded').length,
        check: document.fonts.check(font, text),
      };
    },
    [variable, sample] as const,
  );
}

function unquote(family: string): string {
  return family.replaceAll('"', '').replaceAll("'", '').trim();
}

async function bodyPaint(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

/** Opens the palette on a hydrated home page (the keypad mounts client-side). */
async function openPalette(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('group', { name: en.calc.keyboard, exact: true })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('dialog')).toBeVisible();
}

/** Longest transition duration on the open palette surface, in ms. */
async function paletteTransitionMs(page: Page): Promise<number> {
  await openPalette(page);
  return popTransitionMs(page.getByRole('dialog'));
}

/** Longest transition duration on an open overlay surface that carries `pop`, in ms. */
async function popTransitionMs(surface: Locator): Promise<number> {
  await expect(surface).toHaveClass(/(?:^|\s)pop(?:\s|$)/);
  return surface.evaluate((el) =>
    Math.max(
      ...getComputedStyle(el)
        .transitionDuration.split(',')
        .map((part) => part.trim())
        .map((part) =>
          part.endsWith('ms') ? Number.parseFloat(part) : Number.parseFloat(part) * 1000,
        ),
    ),
  );
}

/**
 * The computed value a CSS colour expression resolves to on this page, read from a probe
 * element, so a rendered colour is compared with a token in the same serialisation.
 */
async function tokenColour(page: Page, expression: string): Promise<string> {
  return page.evaluate((value) => {
    const probe = document.createElement('div');
    probe.style.color = value;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }, expression);
}

/** WCAG 2 contrast ratio of two opaque computed colours, rasterised to sRGB through a canvas. */
async function contrastOf(page: Page, foreground: string, background: string): Promise<number> {
  return page.evaluate(
    ([fg, bg]) => {
      const context = document.createElement('canvas').getContext('2d', {
        willReadFrequently: true,
      });
      if (!context) throw new Error('no 2d canvas');
      const luminance = (colour: string): number => {
        context.fillStyle = '#010203';
        context.fillStyle = colour;
        if (context.fillStyle === '#010203') throw new Error(`canvas cannot parse ${colour}`);
        context.clearRect(0, 0, 1, 1);
        context.fillRect(0, 0, 1, 1);
        const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
        const linear = (channel: number): number => {
          const c = channel / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      };
      const [high, low] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
      return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
    },
    [foreground, background] as const,
  );
}

/** The opacity an element is painted with: its own times every ancestor's. */
function effectiveOpacity(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    let product = 1;
    for (let node: Element | null = el; node; node = node.parentElement) {
      product *= Number.parseFloat(getComputedStyle(node).opacity);
    }
    return product;
  });
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function computed(locator: Locator, property: 'borderTopColor' | 'backgroundColor') {
  return locator.evaluate((el, key) => getComputedStyle(el)[key], property);
}

test.describe('S2 foundation (spec 6.2)', () => {
  test.skip(
    ({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
    'baselines and font checks are chromium desktop only (spec 6.2)',
  );

  for (const scheme of SCHEMES) {
    for (const route of SIGNED_OUT_PAGES) {
      for (const viewport of VIEWPORTS) {
        test(`screenshot ${route} ${scheme} ${viewport.name}`, async ({
          context,
          page,
          baseURL,
        }) => {
          await useScheme(context, page, baseURL, scheme);
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await page.goto(route);
          await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
          await expect(page.locator('#main-content')).toBeVisible();
          await settleForAxe(page);
          await shot(page, `${slug(route)}-${scheme}-${viewport.name}.png`);
        });
      }

      test(`axe ${route} ${scheme}: no serious or critical violation`, async ({
        context,
        page,
        baseURL,
      }) => {
        await useScheme(context, page, baseURL, scheme);
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        await expect(page.locator('#main-content')).toBeVisible();
        await settleForAxe(page);
        expect(await severeViolations(page)).toEqual([]);
      });
    }

    test(`axe /solver solved ${scheme}: no serious or critical violation (spec 4.5, WL-7)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/solver');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      const panel = page.getByRole('tabpanel');
      await panel.getByRole('textbox').fill('x^3 - 3*x^2 + 2*x = 0');
      await panel.getByRole('button', { name: message('solver.showSteps'), exact: true }).click();
      await expect(
        page.getByRole('status', { name: new RegExp(message('witness.verdict.proved.label')) }),
      ).toBeVisible({ timeout: 15_000 });
      await page.locator('details:has(li[data-check]) > summary').click();
      await settleForAxe(page);
      expect(await severeViolations(page)).toEqual([]);
    });

    test(`/solver hairlines are the rule token and the card dot ink-muted, ${scheme} (Task 2 review)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/solver');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      await settleForAxe(page);
      const rule = await tokenColour(page, 'var(--color-rule)');
      const ink = await tokenColour(page, 'var(--color-ink)');
      const main = page.locator('#main-content');
      const hairlines = {
        card: main.locator('div.group.border').first(),
        badge: main.locator('div.group.border p.rounded-full.border').first(),
        tips: main.locator('section[aria-labelledby="tips-heading"] div.border').first(),
      };
      for (const [name, element] of Object.entries(hairlines)) {
        expect(await computed(element, 'borderTopColor'), name).toBe(rule);
      }
      expect(rule).not.toBe(ink);
      const dot = main.locator('div.group.border div.size-2.rounded-full').first();
      expect(await computed(dot, 'backgroundColor')).toBe(
        await tokenColour(page, 'var(--color-ink-muted)'),
      );
    });

    test(`/game-theory equilibrium P2 caption reads at 4.5:1 on its cell, ${scheme} (Task 10 review)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/game-theory');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      await page.getByRole('button', { name: message('gameTheory.findNashEquilibrium') }).click();
      const cell = page.getByLabel(/, Nash equilibrium$/).first();
      await expect(cell).toBeVisible({ timeout: 10_000 });
      await settleForAxe(page);
      const caption = cell.getByText(message('gameTheory.player2Short'), { exact: true });
      const ink = await caption.evaluate((el) => getComputedStyle(el).color);
      const fill = await computed(cell, 'backgroundColor');
      expect(await contrastOf(page, ink, fill)).toBeGreaterThanOrEqual(4.5);
    });

    test(`/worksheet editors draw the field boundary and an ink border on focus, ${scheme} (Task 11 review)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/worksheet');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      await settleForAxe(page);
      const field = await tokenColour(page, 'var(--color-field)');
      const ring = await tokenColour(page, 'var(--color-ring)');
      const paper = await tokenColour(page, 'var(--color-background)');
      // The math editor at rest, then focused (a textarea matches :focus-visible on focus).
      const math = page.getByRole('textbox', { name: / input$/ }).first();
      await expect(math).toBeVisible();
      await expect(math).toHaveCSS('border-top-color', field);
      await expect(math).toHaveCSS('background-color', paper);
      await math.focus();
      await expect(math).toHaveCSS('border-top-color', ring);
      // The markdown editor mounts focused and unmounts on blur (components/worksheet/cell.tsx),
      // so it is read in its focused state; it is the same Textarea primitive as the math editor.
      await page
        .getByRole('toolbar', { name: 'Add cell after cell 1', exact: true })
        .getByRole('button', { name: 'Add text cell after current cell', exact: true })
        .click();
      const markdown = page.getByRole('textbox', { name: / — markdown editor$/ }).first();
      if (!(await markdown.isVisible())) {
        await page
          .getByRole('button', { name: / — edit$/ })
          .first()
          .click();
      }
      await expect(markdown).toBeFocused();
      await expect(markdown).toHaveCSS('border-top-color', ring);
      await expect(markdown).toHaveCSS('background-color', paper);
      expect(field).not.toBe(ring);
    });
  }

  for (const width of [375, 1024, 1440]) {
    test(`home content and nav share the page-gutter edge at ${width} px (Task 9 and 10 reviews)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expect(page.locator('#main-content')).toBeVisible();
      await settleForAxe(page);
      const edges = await page.evaluate(() => {
        const inner = (el: Element | null): number => {
          if (!el) return Number.NaN;
          return (
            el.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(el).paddingLeft)
          );
        };
        return {
          nav: inner(document.querySelector('nav .page-gutter')),
          content: document.querySelector('#main-content header')?.getBoundingClientRect().left,
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth,
        };
      });
      expect(edges.content, 'hero header left edge').toBeCloseTo(edges.nav, 1);
      expect(edges.scroll, 'no horizontal scroll').toBeLessThanOrEqual(edges.client);
    });
  }

  test('the display toolbar keeps the format tabs and the actions apart at 390 px (ruling 70)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const display = page.getByRole('region', { name: message('calc.display'), exact: true });
    // Page-rooted on purpose: a `has` locator is resolved inside each candidate element.
    const exportButton = page.getByRole('button', { name: message('calc.exportLabel') });
    const shareButton = page.getByRole('button', {
      name: message('calc.sharePanel.triggerLabel'),
    });
    await expect(display.getByRole('button', { name: message('calc.exportLabel') })).toBeVisible();
    await settleForAxe(page);
    const tabs = await display.getByRole('tablist').boundingBox();
    // The action group: the innermost box that holds both the Export and the Share trigger.
    const actions = await display
      .locator('div')
      .filter({ has: exportButton })
      .filter({ has: shareButton })
      .last()
      .boundingBox();
    if (!tabs || !actions) throw new Error('the tab list or the action group has no box');
    const overlap =
      tabs.x < actions.x + actions.width &&
      actions.x < tabs.x + tabs.width &&
      tabs.y < actions.y + actions.height &&
      actions.y < tabs.y + tabs.height;
    expect(overlap, `tabs ${JSON.stringify(tabs)} actions ${JSON.stringify(actions)}`).toBe(false);
  });

  test('/forum shows its header, filter bar and aside under reduced motion from load (ruling 66)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/forum');
    const parts = {
      header: page.getByRole('heading', { level: 1, name: message('forum.title'), exact: true }),
      filter: page.getByRole('searchbox', { name: message('forum.search'), exact: true }),
      aside: page.getByText(message('forum.popularTopics'), { exact: true }),
    };
    for (const [name, part] of Object.entries(parts)) {
      await expect(part, name).toBeVisible();
      // The opacity the part is painted with: its own times every ancestor's. Reduced motion
      // keeps Motion's opacity fade (MotionConfig reducedMotion="user"), so the entrance is
      // polled to its end; before 3fbcdbb it stayed at the server's inline opacity 0.
      await expect
        .poll(
          () =>
            part.evaluate((el) => {
              let product = 1;
              for (let node: Element | null = el; node; node = node.parentElement) {
                product *= Number.parseFloat(getComputedStyle(node).opacity);
              }
              return product;
            }),
          { message: name, timeout: 5_000 },
        )
        .toBe(1);
    }
  });

  test('/algorithms/dijkstra shows its title and visualizer under reduced motion from load (ruling 72)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/algorithms/dijkstra');
    const parts = {
      title: page.getByRole('heading', { level: 1 }),
      visualizer: page.locator('section').filter({
        has: page.getByRole('heading', {
          level: 2,
          name: message('algorithms.page.tryItYourself'),
          exact: true,
        }),
      }),
    };
    for (const [name, part] of Object.entries(parts)) {
      await expect(part, name).toHaveCount(1);
      // Polled: MotionConfig reducedMotion="user" keeps the opacity fade, so 1 is its end.
      // A part whose entrance props were dropped on the client keeps the server's opacity 0.
      await expect.poll(() => effectiveOpacity(part), { message: name, timeout: 5_000 }).toBe(1);
    }
  });

  test('/plot: no horizontal overflow at 360 px; the plot-type tabs scroll inside themselves (ruling 77)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/plot');
    await expect(page.locator('#main-content')).toBeVisible();
    await settleForAxe(page);
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, '/plot scrollWidth').toBeLessThanOrEqual(client);
    // Every trigger stays reachable by keyboard: End moves focus to the last one, which the
    // strip scrolls into its own visible box.
    const list = page.getByRole('tablist').first();
    await list.getByRole('tab', { selected: true }).focus();
    await page.keyboard.press('End');
    const last = list.getByRole('tab').last();
    await expect(last).toBeFocused();
    await expect
      .poll(async () => {
        const [strip, tab] = [await list.boundingBox(), await last.boundingBox()];
        if (!strip || !tab) return 'no box';
        return tab.x >= strip.x - 1 && tab.x + tab.width <= strip.x + strip.width + 1
          ? 'inside'
          : `tab ${JSON.stringify(tab)} strip ${JSON.stringify(strip)}`;
      })
      .toBe('inside');
  });

  for (const width of [390, 768, 1024, 1280]) {
    test(`/ at ${width} px: the shortcuts button and its tip cover no keypad key (rulings 78, 85)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      const keypad = page.getByRole('group', { name: message('calc.keyboard'), exact: true });
      await expect(keypad.getByRole('button').first()).toBeVisible();
      await settleForAxe(page);
      // A hidden button has no box and covers nothing (`includeHidden` still finds it).
      const button = await page
        .getByRole('button', {
          name: message('calc.shortcuts.openLabel'),
          exact: true,
          includeHidden: true,
        })
        .boundingBox();
      const keys = await keypad.getByRole('button').evaluateAll((els) =>
        els.map((el) => {
          const { x, y, width: w, height: h } = el.getBoundingClientRect();
          return { name: el.getAttribute('aria-label') ?? '', x, y, width: w, height: h };
        }),
      );
      const covered = button ? keys.filter((key) => intersects(button, key)) : [];
      expect(
        covered.map((key) => key.name),
        `button ${JSON.stringify(button)}`,
      ).toEqual([]);
      if (width >= 1024) {
        // The first-visit tip mounts 1.5 s after load (settleForAxe has emulated reduced motion,
        // so it only fades) and unmounts 6 s later; measured while mounted. A tip hidden by its
        // breakpoint has no box and covers nothing (ruling 85).
        const tip = page.getByRole('status', {
          name: message('calc.shortcuts.tipLabel'),
          exact: true,
          includeHidden: true,
        });
        await expect(tip).toBeAttached();
        if (await tip.boundingBox()) await expect.poll(() => effectiveOpacity(tip)).toBe(1);
        const tipBox = await tip.boundingBox();
        const underTip = tipBox ? keys.filter((key) => intersects(tipBox, key)) : [];
        expect(
          underTip.map((key) => key.name),
          `tip ${JSON.stringify(tipBox)}`,
        ).toEqual([]);
      }
      if (width === 390) {
        // The `?` key still opens the dialog where the button is hidden.
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
        await page.keyboard.press('?');
        await expect(
          page.getByRole('dialog', { name: message('calc.shortcuts.title'), exact: true }),
        ).toBeVisible();
      }
    });
  }

  test('/ at 1280 px: the onboarding tip and its dismiss button lie inside the viewport (ruling 78)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    // The tip shows 1.5 s after load on a first visit and hides itself 6 s later.
    const tip = page.getByRole('status', { name: message('calc.shortcuts.tipLabel'), exact: true });
    await expect(tip).toBeVisible();
    const dismiss = page.getByRole('button', {
      name: message('calc.shortcuts.dismissTip'),
      exact: true,
    });
    const inside = (box: Box | null): string => {
      if (!box) return 'no box';
      return box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 800
        ? 'inside'
        : JSON.stringify(box);
    };
    await expect
      .poll(async () => inside(await tip.boundingBox()), { message: 'tip' })
      .toBe('inside');
    await expect
      .poll(async () => inside(await dismiss.boundingBox()), { message: 'dismiss' })
      .toBe('inside');
  });

  test('forced colours keep the selected tab apart from the others (ruling 81)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/plot');
    const list = page.getByRole('tablist').first();
    const active = list.locator('[role="tab"][data-state="active"]');
    const inactive = list.locator('[role="tab"][data-state="inactive"]').first();
    await expect(active).toBeVisible();
    const edge = (tab: Locator) => tab.evaluate((el) => getComputedStyle(el).borderBottomColor);
    const [on, off] = [await edge(active), await edge(inactive)];
    expect(on, `active ${on}, inactive ${off}`).not.toBe(off);
  });

  test('forced colours keep the Switch thumb apart from its track (ruling 81)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/algorithms/transformers');
    const root = page.getByRole('switch', {
      name: message('algorithms.transformer.config.heatmapToggleLabel'),
      exact: true,
    });
    await expect(root).toBeVisible();
    const thumb = root.locator('[data-slot="switch-thumb"]');
    const fill = (el: Locator) => el.evaluate((node) => getComputedStyle(node).backgroundColor);
    const [track, knob] = [await fill(root), await fill(thumb)];
    expect(knob, `thumb ${knob}, track ${track}`).not.toBe(track);
  });

  // Ruling 84: the browser-only checks the S2 task reviews left open.

  test('/algorithms/zero-knowledge Range Proof says it is a simulation in en, de and ja (Task 13 review)', async ({
    page,
  }) => {
    for (const locale of ['en', 'de', 'ja'] as const) {
      await page.goto(`/${locale}/algorithms/zero-knowledge`);
      // The protocol tab labels are the component's own copy, not catalogue strings.
      await page.getByRole('tab', { name: 'Range Proof', exact: true }).click();
      await expect(
        page.getByText(localeMessage(locale, 'algorithms.zkpDemo.rangeSimulationNote'), {
          exact: true,
        }),
        locale,
      ).toBeVisible();
    }
  });

  for (const locale of ['ru', 'de'] as const) {
    test(`/${locale}/units: the feature badges fit their row at 375 px (Task 13 review)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(`/${locale}/units`);
      const first = page.getByText(localeMessage(locale, 'units.badge.categories'), {
        exact: true,
      });
      await expect(first).toBeVisible();
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      const row = first.locator('..');
      const rowBox = await row.boundingBox();
      if (!rowBox) throw new Error('the badge row has no box');
      for (const key of ['categories', 'units', 'precision', 'accessibility']) {
        const badge = row.getByText(localeMessage(locale, `units.badge.${key}`), { exact: true });
        const box = await badge.boundingBox();
        const fits =
          box !== null &&
          box.x >= rowBox.x - 0.5 &&
          box.x + box.width <= rowBox.x + rowBox.width + 0.5 &&
          (await badge.evaluate((el) => el.scrollWidth <= el.clientWidth));
        expect(fits, `${key} ${JSON.stringify(box)} row ${JSON.stringify(rowBox)}`).toBe(true);
      }
      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(scroll, `/${locale}/units scrollWidth`).toBeLessThanOrEqual(client);
    });
  }

  for (const scheme of SCHEMES) {
    test(`/plot: the active mode tab is the muted fill over a 2 px ink edge, ${scheme} (Task 14 review)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, scheme);
      await page.goto('/plot');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      const list = page.getByRole('tablist').first();
      const active = list.getByRole('tab', { selected: true });
      const inactive = list.getByRole('tab', { selected: false }).first();
      await expect(active).toBeVisible();
      // toHaveCSS retries: the triggers transition their colours for 200 ms.
      await expect(active).toHaveCSS(
        'background-color',
        await tokenColour(page, 'var(--color-muted)'),
      );
      await expect(active).toHaveCSS(
        'border-bottom-color',
        await tokenColour(page, 'var(--color-foreground)'),
      );
      await expect(active).toHaveCSS('border-bottom-width', '2px');
      await expect(inactive).not.toHaveCSS(
        'border-bottom-color',
        await tokenColour(page, 'var(--color-foreground)'),
      );
    });

    for (const { verdict, equation } of [
      { verdict: 'proved', equation: 'x^3 - 3*x^2 + 2*x = 0' },
      { verdict: 'refuted', equation: 'x^4 - 4*x^3 + 6*x^2 - 4*x + 1 = 0' },
    ] as const) {
      test(`/solver ${verdict} solve paints the seal and the receipt lines in their verdict tokens, ${scheme} (Task 15 review)`, async ({
        context,
        page,
        baseURL,
      }) => {
        await useScheme(context, page, baseURL, scheme);
        await page.goto('/solver');
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        const panel = page.getByRole('tabpanel');
        await panel.getByRole('textbox').fill(equation);
        await panel.getByRole('button', { name: message('solver.showSteps'), exact: true }).click();
        const seal = page.getByRole('status', {
          name: new RegExp(`^${message(`witness.verdict.${verdict}.label`)}`),
        });
        await expect(seal).toBeVisible({ timeout: 15_000 });
        const tone = {
          proved: await tokenColour(page, 'var(--color-proved)'),
          refuted: await tokenColour(page, 'var(--color-refuted)'),
          inkMuted: await tokenColour(page, 'var(--color-ink-muted)'),
        };
        expect(tone.proved).not.toBe(tone.refuted);
        await expect(seal).toHaveCSS('color', tone[verdict]);
        // A refuted receipt opens by default; a proved one is opened here.
        const receipt = page.locator('details:has(li[data-check])');
        if (verdict === 'proved') await receipt.locator('> summary').click();
        await expect(receipt.locator('li[data-check]').first()).toBeVisible();
        // Each line glyph's colour by its shape: pass, fail, inconclusive.
        const glyphs = await receipt
          .locator('li[data-check] > svg[data-glyph]')
          .evaluateAll((els) =>
            els.map((el) => ({
              glyph: el.getAttribute('data-glyph'),
              colour: getComputedStyle(el).color,
            })),
          );
        const expected: Readonly<Record<string, string>> = {
          check: tone.proved,
          cross: tone.refuted,
          'dotted-ring': tone.inkMuted,
        };
        for (const { glyph, colour } of glyphs) {
          expect(colour, `${glyph} glyph`).toBe(
            expected[glyph ?? ''] ?? `a known glyph, not ${glyph}`,
          );
        }
        const lineGlyph = verdict === 'proved' ? 'check' : 'cross';
        expect(
          glyphs.some(({ glyph }) => glyph === lineGlyph),
          `a ${lineGlyph} line`,
        ).toBe(true);
        if (verdict === 'refuted') {
          // The struck output: each KaTeX base draws a 1.5 px line in the refuted ink (P7).
          const struck = receipt.locator('p > s');
          await expect(struck).toHaveCSS('color', tone.refuted);
          const strike = await struck
            .locator('.katex-base')
            .first()
            .evaluate((el) => {
              const after = getComputedStyle(el, '::after');
              return { height: after.height, background: after.backgroundColor };
            });
          expect(strike).toEqual({ height: '1.5px', background: tone.refuted });
          await settleForAxe(page);
          expect(await severeViolations(page)).toEqual([]);
        }
      });
    }
  }

  for (const route of ['/practice', '/forum/new']) {
    test(`${route} shows its text and controls at full opacity under reduced motion (Task 10 review)`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(route);
      await expect(page.locator('#main-content')).toBeVisible();
      // Signed out, /forum/new sends the visitor to sign-in: the page that loads is the one read.
      if (route === '/forum/new') await expect(page).toHaveURL(/\/en\/auth\/signin\?/);
      await settleForAxe(page);
      // Every rendered element with its own text or a control role, painted with its own opacity
      // times every ancestor's; a disabled control is dimmed on purpose and is left out.
      const faded = await page.locator('#main-content').evaluate((root) => {
        const controls =
          'a[href], button, input, select, textarea, [role="button"], [role="tab"], [role="link"], [role="combobox"], [role="checkbox"], [role="radio"], [role="switch"]';
        const found: string[] = [];
        for (const el of root.querySelectorAll('*')) {
          const hasText = Array.from(el.childNodes).some(
            (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '',
          );
          if (!hasText && !el.matches(controls)) continue;
          if (el.matches(':disabled, [aria-disabled="true"]') || el.getClientRects().length === 0) {
            continue;
          }
          let product = 1;
          for (let node: Element | null = el; node; node = node.parentElement) {
            product *= Number.parseFloat(getComputedStyle(node).opacity);
          }
          if (product < 1)
            found.push(`${el.tagName} "${(el.textContent ?? '').trim().slice(0, 40)}" ${product}`);
        }
        return found;
      });
      expect(faded).toEqual([]);
    });
  }

  for (const { route, name } of [
    { route: '/', name: message('nav.home') },
    { route: '/auth/signin', name: message('auth.goHome') },
  ]) {
    test(`the ${route === '/' ? 'nav' : 'sign-in'} logo has no glow on hover (Task 10 review)`, async ({
      page,
    }) => {
      await page.goto(route);
      const logo = page.getByRole('link', { name, exact: true }).first();
      await expect(logo).toBeVisible();
      await logo.hover();
      // Polled past the hover transitions (300 ms): the link and everything inside it.
      await expect
        .poll(() =>
          logo.evaluate((el) =>
            [el, ...el.querySelectorAll('*')]
              .map((node) => getComputedStyle(node))
              .filter((style) => style.boxShadow !== 'none' || style.filter !== 'none')
              .map((style) => `${style.boxShadow} | ${style.filter}`),
          ),
        )
        .toEqual([]);
    });
  }

  test('/ at 390 px: a long result scrolls inside the display, never the page (Task 16 review)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const keypad = page.getByRole('group', { name: message('calc.keyboard'), exact: true });
    await expect(keypad.getByRole('button').first()).toBeVisible();
    await page.keyboard.type('2^300');
    await page.keyboard.press('Enter');
    const display = page.getByRole('region', { name: message('calc.display'), exact: true });
    const result = display.getByRole('group', { name: messagePattern('calc.result') });
    await expect(result).toBeVisible();
    await settleForAxe(page);
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, 'page scrollWidth').toBeLessThanOrEqual(client);
    // Wider than its box, the result scrolls inside it to its last digit.
    const reach = await result.evaluate((el) => {
      const wider = el.scrollWidth > el.clientWidth;
      el.scrollLeft = el.scrollWidth;
      return {
        wider,
        overflowX: getComputedStyle(el).overflowX,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
      };
    });
    expect(reach).toEqual({ wider: true, overflowX: 'auto', end: true });
  });

  for (const locale of ['en', 'ru', 'es', 'uk', 'de', 'fr', 'ja', 'zh'] as const) {
    test(`/${locale}/solver: no horizontal overflow at 360 px (WL-8)`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(`/${locale}/solver`);
      await expect(page.locator('#main-content')).toBeVisible();
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      await settleForAxe(page);
      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(scroll, `/${locale}/solver scrollWidth`).toBeLessThanOrEqual(client);
    });
  }

  test('/ru/solver sets Cyrillic and Greek in IBM Plex Sans (acceptance 4)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.goto('/ru/solver');
    for (const sample of ['Д', 'α']) {
      const report = await faceFor(page, '--font-plex-sans', sample);
      expect(report.family, sample).not.toBe('');
      expect(report.loadedFaces, sample).toBeGreaterThan(0);
      expect(report.check, sample).toBe(true);
    }
    const plex = await faceFor(page, '--font-plex-sans', 'Д');
    const bodyFirst = await page.evaluate(
      () => getComputedStyle(document.body).fontFamily.split(',').at(0) ?? '',
    );
    expect(unquote(bodyFirst)).toBe(unquote(plex.family));
    await settleForAxe(page);
    await shot(page, 'ru-solver-light-desktop.png');
  });

  for (const { locale, variable, han } of [
    { locale: 'ja', variable: '--font-cjk-ja', han: '漢' },
    { locale: 'zh', variable: '--font-cjk-zh', han: '汉' },
  ] as const) {
    test(`/${locale} renders Han in the loaded CJK face (acceptance 12)`, async ({
      context,
      page,
      baseURL,
    }) => {
      await useScheme(context, page, baseURL, 'light');
      await page.goto(`/${locale}`);
      const report = await faceFor(page, variable, han);
      expect(report.family).not.toBe('');
      expect(report.loadedFaces).toBeGreaterThan(0);
      expect(report.check).toBe(true);
      await settleForAxe(page);
      await shot(page, `${locale}-home-light-desktop.png`);
    });
  }

  test('kbd sets the slashed mono zero (spec 5.3; Task 3 review)', async ({ page }) => {
    await page.goto('/');
    const kbd = page.locator('kbd').first();
    await expect(kbd).toBeVisible();
    expect(await kbd.evaluate((el) => getComputedStyle(el).fontFeatureSettings)).toContain('zero');
  });

  test('overlays pop on --dur-pop (acceptance 7)', async ({ context, page, baseURL }) => {
    await useScheme(context, page, baseURL, 'light');
    expect(await paletteTransitionMs(page)).toBeCloseTo(180, 3);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('overlays do not animate under reduced motion (acceptance 7)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await paletteTransitionMs(page)).toBeLessThan(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('the share popover and the palette are elevated; the export menu pops and unmounts (Tasks 6 and 8 reviews)', async ({
    page,
  }) => {
    await openPalette(page);
    expect(
      await page.getByRole('dialog').evaluate((el) => getComputedStyle(el).boxShadow),
    ).not.toBe('none');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // An expression enables the Share and Export triggers (both are disabled while it is empty).
    await page.keyboard.type('2+3');
    await page.keyboard.press('Enter');
    const display = page.getByRole('region', { name: message('calc.display'), exact: true });
    await display.getByRole('button', { name: message('calc.sharePanel.triggerLabel') }).click();
    const popover = page.getByRole('dialog');
    await expect(popover).toBeVisible();
    // The popover paints its shadow on the panel inside the Radix content (share-button.tsx).
    const shadows = await popover.evaluate((el) =>
      [el, ...el.querySelectorAll('*')]
        .map((node) => getComputedStyle(node).boxShadow)
        .filter((shadow) => shadow !== 'none'),
    );
    expect(shadows.length).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    await display.getByRole('button', { name: message('calc.exportLabel') }).click();
    const menu = page.getByRole('menu');
    expect(await popTransitionMs(menu)).toBeCloseTo(180, 3);
    await page.keyboard.press('ArrowDown');
    const item = menu.locator('[role="menuitem"]:focus');
    await expect(item).toHaveCSS('outline-style', 'solid');
    await expect(item).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('the select content pops and unmounts (Task 6 review)', async ({ page }) => {
    await page.goto('/solver/ode');
    const trigger = page.locator('#ode-method');
    await expect(trigger).toBeVisible();
    await trigger.click();
    const listbox = page.getByRole('listbox');
    expect(await popTransitionMs(listbox)).toBeCloseTo(180, 3);
    await page.keyboard.press('ArrowDown');
    const option = listbox.locator('[role="option"]:focus');
    await expect(option).toHaveCSS('outline-style', 'solid');
    await expect(option).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Escape');
    await expect(listbox).toHaveCount(0);
  });

  test('the toggle beats the OS scheme (Review Focus 1)', async ({ context, page, baseURL }) => {
    await useScheme(context, page, baseURL, 'dark', 'light');
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const chosenDark = await bodyPaint(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    const osDark = await bodyPaint(page);
    await paintTheme(page, 'light');
    const chosenLight = await bodyPaint(page);
    expect(chosenDark).toBe(osDark);
    expect(chosenDark).not.toBe(chosenLight);
  });

  test('print is light (Review Focus 2)', async ({ context, page, baseURL }) => {
    await useScheme(context, page, baseURL, 'dark');
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const screenDark = await bodyPaint(page);
    await page.emulateMedia({ media: 'print' });
    const printed = await bodyPaint(page);
    await page.emulateMedia({ media: 'screen' });
    await paintTheme(page, 'light');
    const screenLight = await bodyPaint(page);
    expect(printed).toBe(screenLight);
    expect(printed).not.toBe(screenDark);
  });

  test('print hides the nav and opens closed details (spec 4.5; Task 1 review)', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('nav').first()).toBeVisible();
    await page.evaluate(() => {
      const details = document.createElement('details');
      details.id = 'print-probe';
      const summary = document.createElement('summary');
      summary.textContent = 'probe';
      const paragraph = document.createElement('p');
      paragraph.textContent = 'receipt body';
      details.append(summary, paragraph);
      document.body.append(details);
    });
    // The closed body's own box still lays out under content-visibility, so the open state is
    // read on the details box: taller than its summary only when ::details-content shows.
    const probe = page.locator('#print-probe');
    const openHeight = () =>
      probe.evaluate((el) => {
        const summary = el.querySelector('summary');
        if (!summary) throw new Error('probe has no summary');
        return el.getBoundingClientRect().height - summary.getBoundingClientRect().height;
      });
    expect(await openHeight()).toBe(0);
    await page.emulateMedia({ media: 'print' });
    expect(await openHeight()).toBeGreaterThan(0);
    const shown = await page.evaluate(
      () =>
        Array.from(document.querySelectorAll('nav')).filter(
          (nav) => getComputedStyle(nav).display !== 'none',
        ).length,
    );
    expect(shown).toBe(0);
  });

  test('forced colours keep the item outline (Review Focus 4)', async ({
    context,
    page,
    baseURL,
  }) => {
    await useScheme(context, page, baseURL, 'light');
    await page.emulateMedia({ forcedColors: 'active' });
    await openPalette(page);
    await page.keyboard.type(en.nav.solver);
    const active = page.locator('[role="option"][data-active]').first();
    await expect(active).toBeVisible();
    // toHaveCSS retries: typing re-filters the list, so a one-shot read can hit a detached item.
    await expect(active).toHaveCSS('outline-style', 'solid');
    await expect(active).toHaveCSS('outline-width', '2px');
  });

  // /settings is protected (proxy.ts): it runs only in the signed-in `chromium-auth` project.
  test.describe('/settings, signed in', { tag: AUTH_TAG }, () => {
    test.skip(!hasAuthEnv, AUTH_ENV_SKIP_REASON);

    for (const scheme of SCHEMES) {
      for (const viewport of VIEWPORTS) {
        test(`screenshot /settings ${scheme} ${viewport.name}`, async ({
          context,
          page,
          baseURL,
        }) => {
          await useScheme(context, page, baseURL, scheme);
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await page.goto('/settings');
          await expect(page).toHaveURL(/\/en\/settings$/);
          await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
          await settleForAxe(page);
          await shot(page, `settings-${scheme}-${viewport.name}.png`);
        });
      }

      test(`axe /settings ${scheme}: no serious or critical violation`, async ({
        context,
        page,
        baseURL,
      }) => {
        await useScheme(context, page, baseURL, scheme);
        await page.goto('/settings');
        await expect(page).toHaveURL(/\/en\/settings$/);
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        await settleForAxe(page);
        expect(await severeViolations(page)).toEqual([]);
      });
    }
  });
});
```

`settleForAxe` emulates reduced motion, waits for `document.fonts.ready`, finishes finite animations and waits for Motion's inline styles to stop changing, so a screenshot captures resting colours. The font and Review Focus cases navigate before any settle, so they see the full-motion page where it matters (the `pop` case measures without reduced motion; its twin emulates it).

In `apps/web/playwright.config.ts`, change the `chromium-auth` project's `testMatch` from `/(worksheet|forum-new|share|settings|accessibility)\.spec\.ts$/` to `/(worksheet|forum-new|share|settings|accessibility|foundation)\.spec\.ts$/`. Nothing else in the config changes: its `grep: AUTH_GREP` keeps every untagged case of this suite out of that project, and the signed-out projects' `grepInvert` keeps the `@auth` cases out of `chromium`.

- [ ] **Step 2: First run (RED for the baselines).** From the repository root in Git Bash, build once and run the suite signed out against the production build (database unreachable by design; the script unsets `CI`, starts `next start` on 3005, runs `--project=chromium` with the paths given, stops the server and prints a summary):

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`.

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-foundation-red e2e/visual/foundation.spec.ts`
Expected: `home page rendered error boundaries (expect 0): 0`, then `chromium exit 1`, then `chromium expected 38 unexpected 19 flaky 0 skipped 0 …`. The 57 signed-out cases are 16 page screenshots (4 pages × 2 schemes × 2 viewports), 8 axe scans, 2 solved /solver axe scans, 8 /solver 360 px overflow cases, 3 font cases, 2 `pop` cases, 3 Review Focus cases, 2 cases of rulings 66 and 70 (/forum header, filter bar and aside at painted opacity 1 under reduced motion from load; the home display toolbar's tab list and Export/Share group not intersecting at 390 x 844) and 13 gate-lane cases added by Task 16 from the Tasks 1-11 reviews (orchestrator note task-16.md: the /solver hairline and dot colours and the /game-theory equilibrium caption contrast and the /worksheet editor boundaries, each in both schemes; the page-gutter edge at 375, 1024 and 1440 px; the slashed mono zero on `kbd`; print hiding the nav and opening closed details; the palette and the calculator Share popover elevated (a computed `box-shadow`), the export dropdown and the /solver/ode select content on `pop` at 180ms and unmounted after Escape); the two `pop` cases also check the palette unmounts after Escape; the six `/settings` cases carry `@auth` and are left out of `chromium` by its `grepInvert`. The 19 unexpected are exactly the 16 page screenshots and the 3 font cases, each failing on its screenshot with "A snapshot doesn't exist at …, writing actual." (the default `updateSnapshots` mode, `'default'`: missing snapshots are created and the tests that create them fail, `playwright/types/test.d.ts:2131-2139` in 1.66.0-alpha-2026-11-18); `.claude/run/2026-11-16/e2e/s2-foundation-red/chromium-failures.txt` lists them. The run writes 19 PNGs under `apps/web/e2e/visual/foundation.spec.ts-snapshots/`, named `<page>-<scheme>-<viewport>-chromium-win32.png` for the pages `home`, `solver`, `plot`, `forum`, plus `ru-solver-light-desktop-chromium-win32.png`, `ja-home-light-desktop-chromium-win32.png` and `zh-home-light-desktop-chromium-win32.png`. The 38 axe, overflow, `pop`, Review Focus, ruling and gate-lane cases pass (an overflow failure is Task 3 Step 6a's; a solved-state axe failure is Task 14 Step 4a's or Task 15's). Any of those that fails is a defect in Tasks 1-15: fix it in the owning file (re-running that task's tests), never by loosening this suite. "print is light" fails if the print rule of `tokens.css` loses to the inline `style="color-scheme: dark"` that `app/layout.tsx:158` and `themeInitScript()` put on `<html>` (an inline declaration outranks any rule that is not `!important`); that is a Task 1 defect (see the cross-part note to Task 1). If axe reports a serious or critical violation, fix its cause; if the cause is outside this plan's file table, stop and report it.

- [ ] **Step 3: Baselines, read by the implementer and the task reviewer (ruling 67).**

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-foundation-green e2e/visual/foundation.spec.ts` (the Step 2 command with a new label, no flags), twice.
Expected: `chromium exit 0` and `chromium expected 57 unexpected 0 flaky 0 skipped 0 …` both times, against the 19 PNGs Step 2 wrote. If a page differs between runs (a relative time, a WebGL plot, a server-rendered error notice on `/forum` with the database unreachable), add a `mask: [locator]` for exactly that element to the screenshot options of that route (give `shot` an optional `mask` parameter passed as `{ ...SHOT, mask }`), delete only that baseline, run once more to rewrite it (that run fails for it, as in Step 2), then run twice more for `chromium exit 0`, and name the masked element in the commit body.

The `/settings` baselines need the signed-in project, which exists only with a seeded test database: `E2E_DATABASE=1` plus `DATABASE_URL` and `AUTH_SECRET` shared by the server and the shell (`apps/web/e2e/database.ts`, `apps/web/e2e/auth-state.ts`). This host's gate has none, and the nightly has none. Ruling 18: this step does not wait for one. If the controller provides one, start the server against it and run `pnpm.exe --filter @nextcalc/web exec playwright test e2e/visual/foundation.spec.ts --project=chromium-auth` once (Expected: exit 1, the four `settings-<scheme>-<viewport>-chromium-auth-win32.png` written, the two `/settings` axe cases passing), then twice more (Expected: exit 0, 6 passed). Without a test database, record "Task 16: /settings screenshots and signed-in axe not evidenced (chromium-auth needs the owner's test database decision; ruling 18)" in the report and go on; the `/settings` cases stay in the suite and run wherever `chromium-auth` exists. Under `CI` their `shot()` skips while no `settings-*-chromium-auth-<platform>.png` exists, as for every other page.

Then read every PNG with the Read tool and write one line per image in the run's `report.md`: what is on it, and as yes or no: ink on paper in both schemes; no gradient text; no glow, halo, glass or orb; the Card as a hairline section; legible Cyrillic, Greek and Han where the page has them. Gradient and hue fills that remain (the forum's New Post button, topic chips and guidelines panel; the keypad's coloured keys) are Task 14's ratchet and the S3 page sweep's, not failures here: list each one seen. Ruling 67 replaces the wait for a person (spec 6.2: "Baselines are reviewed by a person"): the implementer's lines and the task reviewer's independent reading stand in, and the owner's review is a ship-gate item. Go on to Step 4. The baselines are `-chromium-win32` ones only (ruling 18): the Linux nightly (`.github/workflows/e2e-nightly.yml`, `ubuntu-latest`; GitHub Actions sets `CI`) skips each screenshot whose `-linux` baseline is absent and names it in the skip reason, while every other assertion of the suite still runs there. Generating and reviewing the `-linux` baselines is the follow-up Task 17 lists; this task does not produce them.

- [ ] **Step 4: Verify and commit.**

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-task16-full`
Expected: `chromium exit 0` and `mobile exit 0`, with `unexpected 0` on both summary lines: the existing signed-out suite, `density.spec.ts` (Task 12) and this suite.

Run: `pnpm.exe exec biome check --write apps/web/e2e/visual/foundation.spec.ts apps/web/playwright.config.ts`, then `pnpm.exe exec biome ci --error-on-warnings apps/web/e2e apps/web/playwright.config.ts`
Expected: exit 0, no diagnostics. (The suite code above was checked against the repository's `biome.json` with the installed Biome on 2026-11-17: no lint diagnostic, already formatted. The solved-state axe and 360 px overflow cases and the `message` import were added by the pre-flight patch of 2026-11-18 without a Biome or tsc run, so `--write` may re-wrap them.)

Run: `pnpm.exe exec turbo run typecheck --filter=@nextcalc/web`
Expected: exit 0 (`apps/web/tsconfig.json` includes `**/*.ts`, so the e2e files are type-checked; the suite code above compiled clean under the shared `next.json` options against `@playwright/test` 1.66.0-alpha-2026-11-17 (1.66.0-alpha-2026-11-18 installed on 2026-11-18, `types/test.d.ts` unchanged) and `@axe-core/playwright` types on 2026-11-17).

```bash
git add -- apps/web/e2e/visual/foundation.spec.ts apps/web/e2e/visual/foundation.spec.ts-snapshots apps/web/playwright.config.ts
git commit -F - <<'MSG'
test(web): add the S2 foundation suite with reviewed baselines

Screenshots of /, /solver, /plot and /forum in both schemes at 1280x800
and 390x844, plus /ru/solver, /ja and /zh; axe with no serious or
critical violation on the same pages and on a solved /solver (seal,
open receipt, step badges) in both schemes; /solver without horizontal
overflow at 360 px in all eight locales; Plex Sans covering
Cyrillic and Greek and the CJK faces covering Han; pop at 180ms and none
under reduced motion; the toggle over the OS scheme, light print, and the
palette outline under forced colours. Baselines are chromium-win32 only;
under CI a platform without baselines skips its screenshots. Baselines
read by the implementer (one line each in the run's report) and by the
task reviewer; the owner's review is a ship-gate item (ruling 67). The /settings cases run signed in, in chromium-auth only:
<"baselines included" if Step 3 had a test database, else "not yet
evidenced: no test database">.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

---

## Task 17: Wrap-up: delete the codemods, the full gate, the built-CSS font check, docs

**Files:**
- Delete: `apps/web/scripts/codemods/class-tokens.mjs`, `apps/web/scripts/codemods/remove-gradient-text.mjs`, `apps/web/scripts/codemods/remove-shadows.mjs`, `apps/web/scripts/codemods/remove-decor-classes.mjs`, `apps/web/scripts/codemods/remove-content-blur.mjs`, `apps/web/scripts/codemods/ink-text.mjs` (committed by Tasks 7, 8, 10 and 14); remove (never committed, git-excluded): `.claude/run/2026-11-16/scratch/s2-accent-callsites.mjs` (Task 2)
- Modify: `apps/web/test/design/claims-and-dead-files.test.ts` (append one test); the docs that describe the visual system, located by content in Step 7 because the docs folder is being consolidated: the contributor guide's styling section (`DEVELOPMENT.md` on 2026-11-17), the architecture overview's styling system section (`docs/ARCHITECTURE.md`), the web app README's tech stack and tree (`apps/web/README.md`) and the algorithms component README's styling example (`apps/web/components/algorithms/README.md`)

**Tier:** mechanical

**Interfaces:**
- Consumes: every earlier task; `WEB_ROOT` (Task 1, `apps/web/test/design/colour-math.ts`); the `describe('dead files (acceptance 5)', …)` block and the `existsSync` and `path` imports of `apps/web/test/design/claims-and-dead-files.test.ts` (Task 13).
- Produces: the finished S2 branch state for the controller's final review and ledger entry.

Spec 6.2, codemod rules: each script is "run once, its output reviewed, and the script deleted in the same PR". Acceptance 4 (first clause): "Inter and JetBrains Mono no longer appear in the built CSS". Acceptance 10: the declaration grep over `globals.css` prints nothing. The spec writes that grep with a whitespace escape class; here it is written with the equivalent POSIX class `[[:space:]]`, which `git grep -E` accepts. Every command runs from the repository root after `source .claude/run/2026-11-16/bin/env.sh` (Global Constraints).

- [ ] **Step 1: Failing test.** Append to `apps/web/test/design/claims-and-dead-files.test.ts`, inside `describe('dead files (acceptance 5)', …)`, after its last `it`:

```ts
  it('the run-once S2 codemods are deleted (spec 6.2 codemod rules)', () => {
    for (const script of ['class-tokens', 'remove-gradient-text', 'remove-shadows', 'remove-decor-classes', 'remove-content-blur', 'ink-text']) {
      expect(existsSync(path.join(WEB_ROOT, 'scripts', 'codemods', `${script}.mjs`)), script).toBe(false);
    }
  });
```

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/claims-and-dead-files.test.ts`
Expected: FAIL (exit 1), `1 failed | 11 passed (12)`: the new case fails on `class-tokens` (the six scripts exist); Task 13's 11 cases pass.

- [ ] **Step 2: Delete them.**

Run: `git rm -- apps/web/scripts/codemods/class-tokens.mjs apps/web/scripts/codemods/remove-gradient-text.mjs apps/web/scripts/codemods/remove-shadows.mjs apps/web/scripts/codemods/remove-decor-classes.mjs apps/web/scripts/codemods/remove-content-blur.mjs apps/web/scripts/codemods/ink-text.mjs`
Expected: six lines, `rm 'apps/web/scripts/codemods/class-tokens.mjs'` and the five others (git removes the then-empty `scripts/codemods/` folder).

Run: `rm -f .claude/run/2026-11-16/scratch/s2-accent-callsites.mjs; git ls-files -- apps/web/scripts/codemods; ls .claude/run/2026-11-16/scratch/s2-accent-callsites.mjs`
Expected: no `git ls-files` output, then `ls: cannot access '.claude/run/2026-11-16/scratch/s2-accent-callsites.mjs': No such file or directory` (exit 2).

Run: `pnpm.exe exec vitest run --project @nextcalc/web apps/web/test/design/claims-and-dead-files.test.ts`
Expected: PASS (exit 0), `12 passed (12)`.

Run: `pnpm.exe exec biome check --write apps/web/test/design/claims-and-dead-files.test.ts`, then `pnpm.exe exec biome ci --error-on-warnings apps/web/test/design/claims-and-dead-files.test.ts`
Expected: exit 0, no diagnostics.

- [ ] **Step 3: Acceptance 10.**

Run: `git grep -nE -- '^[[:space:]]*--color-(background|foreground|primary|ring|accent|muted|card|popover|border|input|destructive|calculator)[a-z-]*[[:space:]]*:' apps/web/app/globals.css`
Expected: no output (exit 1, git grep's "no match").

- [ ] **Step 4: The full gate (Global Constraints, exactly).**

Run: `pnpm.exe exec biome ci --error-on-warnings .`
Expected: exit 0, no diagnostics.

Run: `pnpm.exe exec turbo run typecheck typecheck:root test build`
Expected: exit 0, `21 successful, 21 total`; every web suite passes, including `apps/web/test/design/*`, `apps/web/app/globals.test.ts`, `apps/web/app/globals-css.test.ts`, `apps/web/styles/fonts.test.ts` and `apps/web/lib/theme.test.ts`.

Run: `MSYS_NO_PATHCONV=1 pnpm.exe exec turbo run //#coverage`
Expected: exit 0; no threshold in `vitest.config.ts` fails (they are measured floors; this plan lowers none).

If any of these fails in a file this plan did not touch, re-run it once; if it fails again, stop and report the failing package and its first error.

- [ ] **Step 5: Acceptance 4 in the built CSS.** Build the production web app the browser harness serves, then read its CSS.

Run: `bash .claude/run/2026-11-16/bin/e2e-serve.sh build`
Expected: `web build exit 0`.

Run: `grep -rhoE --include='*.css' 'font-family:[^;}]*' apps/web/.next/static | grep -cwE 'Inter|JetBrains'`
Expected: `0` (grep exits 1 on a zero count; that is the pass).

Run: `grep -rhoE --include='*.css' 'font-family:[^;}]*' apps/web/.next/static | grep -cE 'IBM Plex Sans|IBM_Plex_Sans'`
Expected: a number above 0 (the positive control: the first command searched real CSS).

- [ ] **Step 6: The browser suites once more.**

Run: `E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh s2-final`
Expected: `home page rendered error boundaries (expect 0): 0`, `chromium exit 0`, `mobile exit 0`, and both summary lines with `unexpected 0`: the existing signed-out suite, `e2e/density.spec.ts` (Task 12) and `e2e/visual/foundation.spec.ts` (Task 16) against its reviewed `-chromium-win32` baselines in light and dark. Its `/settings` cases run only where `chromium-auth` exists (a test database; Task 16).

- [ ] **Step 7: Docs true to the tokens, the fonts and the deleted decoration.** The docs folder is being consolidated while this plan runs, so locate each doc by what it says, not by path.

Run: `git grep -lE 'Glass Morphism|OKLCH color system|OKLCH design tokens|custom theme colors [(]globals[.]css[)]' -- '*.md' ':!docs/superpowers' ':!CHANGELOG.md'`
Expected on 2026-11-17: `DEVELOPMENT.md` (the contributor guide), `apps/web/README.md` (the web app README), `apps/web/components/algorithms/README.md` (the algorithms component README), `docs/ARCHITECTURE.md` (the architecture overview); after consolidation the same four docs under whatever paths it prints.

Run: `git grep -nwE 'Inter|JetBrains' -- '*.md' ':!docs/superpowers' ':!CHANGELOG.md'`
Expected: no output (true on 2026-11-17: no doc names the old fonts). For any line it prints, rewrite it to name the families as `styles/fonts.ts` loads them.

Rewrite, in the docs the first grep printed:
  1. The contributor guide's styling section (heading `### Styling (OKLCH + Tailwind 4)` on 2026-11-17): colour tokens are defined in `apps/web/styles/tokens.css` as `light-dark()` OKLCH pairs, with the shadcn roles remapped to ink and paper, and imported by `apps/web/app/globals.css` (which keeps the topic tokens, `pop`, `overlay`, `page-gutter` and the density rows); fonts come from `apps/web/styles/fonts.ts` (IBM Plex Sans, IBM Plex Mono, Source Serif 4, STIX Two Math, IBM Plex Sans JP and Noto Sans SC for `ja` and `zh`); shadows only on overlays (`shadow-overlay`), overlays enter through `pop`; colour is evidence (raw palette utilities are frozen per file by `apps/web/test/design/raw-colour-ratchet.json`). Delete the line "`text-white` on gradient backgrounds is intentional contrast": no gradient background remains.
  2. The architecture overview's styling system section: the same facts; replace the `@theme` example with three lines of `tokens.css` (`--color-paper`, `--color-ink`, `--color-background: var(--color-paper);`); replace layer 4 "Glass Morphism" with "Overlays: `@utility overlay` (raised paper with a backdrop blur) on the scrolled nav and overlays only, `shadow-overlay`, entry through `pop`"; the Radix line names the unified `radix-ui` package without a version (its pin lives in `apps/web/package.json`). Leave the favicon paragraph: it describes the icon's artwork, which S2 does not change.
  3. The web app README: the Styling line says "Tailwind CSS 4 with `light-dark()` OKLCH tokens in `styles/tokens.css`"; in the tree, `globals.css` is described as "imports `styles/tokens.css`; utilities and base layer", and a `styles/` entry lists `tokens.css` and `fonts.ts`.
  4. The algorithms component README's styling example: replace the `@theme { --color-primary: … }` override (a role that `tokens.css` owns and acceptance 10 forbids in `globals.css`) with a `className` example that uses the semantic utilities (`text-foreground`, `border-border`).

Run: `git grep -nwiE 'glass[- ]?morphism|text-white|radix-ui@1[.]7' -- DEVELOPMENT.md apps/web/README.md apps/web/components/algorithms/README.md docs/ARCHITECTURE.md` (paths as the first grep printed them)
Expected: exactly one line, the architecture overview's favicon paragraph ("Custom geometric crystal favicon using the OKLCH glass-morphism design language …").

Run: `git grep -nE 'defined in .apps/web/app/globals[.]css|tokens in .globals[.]css|OKLCH design tokens|--color-primary: oklch' -- DEVELOPMENT.md apps/web/README.md apps/web/components/algorithms/README.md docs/ARCHITECTURE.md`
Expected: no output (exit 1).

- [ ] **Step 8: Commit.**

```bash
git add -- apps/web/test/design/claims-and-dead-files.test.ts DEVELOPMENT.md apps/web/README.md apps/web/components/algorithms/README.md docs/ARCHITECTURE.md
git commit -F - <<'MSG'
chore(web): delete the run-once S2 codemods; docs follow Ink & Light

The gradient-text, shadow, decorative-class, content-blur and dark-only-text
codemods (with their shared class-tokens.mjs helper) ran once and were
reviewed in their own commits; a design test keeps all six scripts deleted. The
contributor guide, the architecture overview and the web READMEs now name
styles/tokens.css, styles/fonts.ts, overlay-only shadows and pop. Full gate
green (biome ci, typecheck, test, build, coverage); Inter and JetBrains Mono
are absent from the built CSS.

Co-Authored-By: <the trailer your session's attribution reminder gives>
MSG
```

Stage the doc paths the Step 7 grep printed if consolidation moved them. The `git rm` of Step 2 already staged the six deletions. Run `git status --porcelain -- apps/web`. Expected: no output (the tree was clean at Task 1). The controller writes the plan's ledger entry and the PR description from the commit bodies (probe results from Task 2, ratchet totals from Task 14, the reviewer of Task 16's baselines, Task 15's outcome, and whether the `/settings` baselines exist).

- [ ] **Step 9: Report the follow-ups.** The task's report (and so the PR description) lists, as open follow-ups, not as done:
  1. Ruling 18: generate and review `-linux` baselines for `e2e/visual/foundation.spec.ts` (19 signed-out screenshots; the nightly skips a screenshot without a baseline for its platform until then).
  2. Ruling 18: the `/settings` screenshots (4 `-chromium-auth-win32` baselines) and the signed-in axe scans (Task 16's `@auth` cases and the signed-in scans of `e2e/accessibility.spec.ts`) need a `chromium-auth` run, that is, the owner's test-database decision; until then they are not evidenced.
  3. Ruling 15: the page decoration that is not a fixed backdrop stays for the page slices: the 27 raw `oklch()` lines of `app/[locale]/complex/page.tsx` (icon badge, feature-card borders, washes and dots, accent border, panel; counted by Task 14's ratchet; ruling 73 has since deleted the 8 lines of the feature cards' hover washes and corner orbs, and `no-gradients.test.ts` "no decorative hover or corner layers" forbids both spellings in `app/` and `components/`; the fix wave deleted three layers by hand (commit 7fa0ac1): the AlgorithmCard layer was invisible to the test because its classes are split across `cn()` literals, which the test still does not see; the learn topic-card layer (`group-hover:opacity-8`) was missed by the predicate's `group-hover:opacity-100` spelling, which the fix widened to any `group-hover[/name]:opacity-<non-zero>` token; the keypad shine sweep is a Motion `x` sweep (`initial={{ x: '-100%' }}`, `whileHover={{ x: '100%' }}`) with no opacity classes, which the predicate matches neither before nor after the widening) and the home bento with its topic-gradient tiles (S6).
  4. Ruling 17: the 5 canvas-island files with dark-only text (`components/chaos/{bifurcation-diagram,logistic-map,lorenz-3d}-renderer.tsx`, `components/fourier/{frequency-spectrum,time-domain}-renderer.tsx`, 25 occurrences on fills dark in both themes) stay on the ratchet until S3 restyles the plot surfaces.
  5. Ruling 24 (out of S2): `packages/plot-engine/src/renderers/canvas-2d.ts` (`10px system-ui, sans-serif`) and `webgl-3d.ts` (`bold …px sans-serif`) hard-code canvas families and cannot import `next/font`; the Line slice (S3) gives plot-engine a font option so the web passes the family in; canvases paint once before Plex loads and keep the fallback until their next redraw, so S3's font warm-up (spec 5.3) should request a redraw when `document.fonts` is ready.
  6. Ruling 20 is done (Task 10: `backdrop-blur*` is gone from content; the 10 tokens left in 9 files are the overlay allow-list `no-gradients.test.ts` pins). What stays for the page slices is the translucent tint the blur sat on where it is a tint, not glass (hand-edit table rows T: `bg-muted/NN`, `bg-destructive/10`, the hue washes and hue gradients, the inline-style washes), and the pre-existing low-contrast text the Task 10 contrast check flagged that Task 14 did not convert: the S2 final fix wave (rulings 76 and 79) took it, so every `text-muted-foreground/NN`, `text-foreground/40` and `/50` and `text-primary/60` is now a solid token and `colour-evidence.test.ts` pins the class, as it pins `text-[oklch(...)]` of lightness 0.56 and above. Inline `backdropFilter: 'blur(…)'` styles are the same glass (ruling 26): the S2 fix wave removed all 29 lines in 12 files (ruling 71; the algorithm TabsLists and the two QuantumSimulator Cards lost their dark style prop, the forum detail and profile cards take `bg-card`, the MetaLearning stat tiles take `bg-muted border border-border`, and the panels over dark drawings keep their fill for S3), and the case "blur glass only on the overlay allow-list" of `no-gradients.test.ts` now counts the inline spelling outside .css files.

---

## Planner self-review

Revised 2026-11-17 after fix wave C and the structure wave and the six revised slices `p1.md`-`p6.md`, re-walked after the second slice round for rulings 13-19 (logs `log-r2-*.md`), then re-based on d80c34a for rulings 20-25 (log `log-r3.md`): `apps/web` at d80c34a differs from the earlier census commits 5ec7a72 and 967082e only in `proxy.ts` and `proxy.test.ts`, which this plan does not touch, and `git diff --stat 56aefa7 d80c34a -- apps/web` is empty, so every census is stated at d80c34a. The plan's codemods were run in order on a scratch export of d80c34a (`scratch-run-r3.md`): every `Expected:` count matched; two example lines of Task 8 Step 4 were wrong (corrected), and three codemod gaps it found are closed (the shadow codemod's orphaned `shadow-calculator-*` colours, the emptied-literal grep that missed `'';` tails and ternary branches, ruling 20's blur glass, now Task 10's second codemod with counts from its own dry run). Two hostile scans then closed 17 findings (`log-r3-fix.md`): Task 14's codemod puts a dark fill on `bg-popover` only when the element is positioned (re-run on a fresh export: same 26 `changed` and 42 `hand`, only the two `PlotAnalysisPanel` chips differ) and its test now also forbids hover, group-hover and active-tab light shades (19 hand rows); Task 8 gains the toggle-group item border, the link-card hover fills and the `styles.shadow` argument; Task 10 gains the white-hairline edit, the wider glass-wording grep with the ZKPDemo noise overlay, and the logistic badge; Task 14 gains the two heatmap panel rows.

### Spec coverage

| Acceptance (spec 6.2) | Task(s) | Pinned by |
|---|---|---|
| 1. Both probes recorded; tokens where the probe decided | 2 | `test/design/contrast.test.ts` probes (a), (b), (c); Task 2 commit body |
| 2. Contrast green both schemes; primary button 16.59:1 / 15.57:1 | 1 | `test/design/contrast.test.ts` "the primary button measures 16.59:1 light and 15.57:1 dark (acceptance 2)" (spec arithmetic: 16.5857 / 15.5667; every floor also in `test/wcag-contrast.ts` arithmetic, where ink on paper is 16.5412 / 15.5424) |
| 3. `no-gradients.test.ts` green: zero gradient text, glow shadows or decorative loops | 2, 7, 8, 10 | Task 2 retires `heading-gradient`; `test/design/no-gradients.test.ts`: gradient text (Task 7), sized, `hover:` and arbitrary `shadow-[…]` shadows (138 tokens in 29 files on HEAD d80c34a, glows such as `shadow-[0_0_15px_oklch(…)]` included) and inline `boxShadow`/non-CSS `box-shadow` outside the five overlay files (Task 8, ruling 14), `shadow-glow`, loops, inline infinite animation, glass, noise and fixed decorative backdrops (Task 10, ruling 15); `motion.test.ts` (CSS `infinite`, looping classes, and endless Motion `repeat` only in the state-bound files, four with one repeat each after ruling 74) and SVG and CSS filter glows (ruling 74: `drop-shadow`, `inset-shadow`, `text-shadow`, `shadow-(…)`, `<feDropShadow`, `<feGaussianBlur`). blur glass on content (ruling 20, Task 10's `remove-content-blur.mjs`: 234 of the 244 `backdrop-blur*` tokens go; `no-gradients.test.ts` "blur glass only on the overlay allow-list (ruling 20)" pins the 10 left in 9 files) |
| 4. No Inter or JetBrains Mono in built CSS; Plex serves Cyrillic and Greek | 3, 16, 17 | `styles/fonts.test.ts`; `app/layout.test.ts` "root layout fonts (spec 5.3)"; `test/design/font-families.test.ts` and `UnifiedGraphRenderer.test.tsx` "UnifiedGraphRenderer label font (ruling 13)" (text outside the cascade); `foundation.spec.ts` "/ru/solver sets Cyrillic and Greek in IBM Plex Sans (acceptance 4)"; Task 17 Step 5 (built CSS) |
| 5. `tailwind.config.ts` and `code-block.tsx` absent and unimported | 13 | `test/design/claims-and-dead-files.test.ts` "dead files (acceptance 5)" |
| 6. Primitives in ink and paper; Card a hairline section; no sized or hover shadows outside overlays | 5, 6, 8, 16 | `card.test.tsx`, `button.test.tsx`, `no-gradients.test.ts` shadow block, screenshots |
| 7. Overlays animate through `pop`, not under reduced motion | 4, 6, 16 | `app/globals-css.test.ts`, `state-indicators.test.tsx`, `dialog.test.tsx`, `foundation.spec.ts` "overlays pop on --dur-pop (acceptance 7)" and "overlays do not animate under reduced motion (acceptance 7)" |
| 8. Ratchet file, one entry per file with raw colours, green | 14, 15 | `test/design/raw-colour-ratchet.test.ts`; Task 15 removes the two `components/witness/` entries (S1 lands first; ruling 19) |
| 9. Axe zero serious or critical, five pages, both schemes | 14, 16 | `foundation.spec.ts` axe cases: `/`, `/solver`, `/plot`, `/forum` signed out, plus a solved `/solver` (seal, open receipt, step badges; WL-7, ruling 51) whose badge contrast Task 14's `solver-panel-contrast.test.ts` also computes; `/settings` only in `chromium-auth` with a test database, so on this host four of the five pages are evidenced (ruling 18; judgment call 11; Task 17 Step 9 follow-up 2) |
| 10. Declaration grep over `globals.css` prints nothing; built-CSS pass green | 2, 17 | `contrast.test.ts` built-CSS pass; Task 17 Step 3 |
| 11. Ink outline on highlighted items, ink underline on the active tab | 6 | `state-indicators.test.tsx`; `foundation.spec.ts` "forced colours keep the item outline (Review Focus 4)", "forced colours keep the selected tab apart from the others (ruling 81)" and "forced colours keep the Switch thumb apart from its track (ruling 81)" |
| 12. `/ja` and `/zh` Han in the loaded CJK face | 3, 16 | `styles/fonts.test.ts`; `foundation.spec.ts` CJK cases |
| 13. `colour-evidence.test.ts` (link chroma 0.02 or below) and `motion.test.ts` green | 10, 14 | those two tests in `test/design/`; `colour-evidence.test.ts` also forbids dark-only text (bare, or under any variant chain that lacks `dark:`) outside the 5 canvas islands and pins the class-map pairs at 4.5:1 or more (ruling 17) |
| 14. `control-boundary.test.ts` green; editors on `--color-field` | 1, 11 | `test/design/control-boundary.test.ts`; field rows of `contrast.test.ts` (3.4967 light, 3.4599 dark in `wcag-contrast.ts`; the spec prints 3.49 and 3.47) |
| 15. `density.spec.ts` green, never carried over | 4, 12 | `app/globals-css.test.ts` density rows (style query and `[data-density]` fallback); `e2e/density.spec.ts` "compact never carries over a client-side navigation from /matrix to /solver" (Chromium through the harness) |
| 16. Series rows and CVD pass green; series 1-8 at least 3:1 on paper, measured minima 3.12:1 light and 6.75:1 dark to two decimals | 1 | `contrast.test.ts` series rows, "series 1-8 reach the measured minima 3.12 light and 6.75 dark (acceptance 16)" (asserts the minimum rounded to two places: 3.1187 and 6.7488 in spec arithmetic, so the spec's "at least 3.12:1" holds only after rounding; `spec-delta.md` entry 23 rewords the acceptance line), the CVD cases |

Audit ids: design-system-ux-03 (Tasks 2 and 7), -04 (Task 6; the fix wave had already replaced the inert classes on the four primitives with a native entry, which Task 6 replaces with `pop`), -05 (Task 1's monotonic radius scale, Task 2's removal of the old one), -15 (`page-gutter`: Task 4, consumed by Tasks 9 and 10), -16 and -18 (Task 13 confirms), -31 (Task 5 for the Button shine, Tasks 9 and 10 for pills, glass, noise, orbs and every fixed backdrop), web-components-rest-46 (Task 5, `suppressHydrationWarning`), the typography finding (Tasks 3 and 17); -02 holds by construction in Task 1's primary-button row. Wave C contrast debts (`later/waveC-followups.md`, "Web"): the dark-only gradient headings are closed by Task 2 (`heading-gradient`, 18 uses in 9 files) and Task 7 (`bg-clip-text`, 29 files); hover-state shadows go in Task 8; the component files with dark-only palette text (35 files under `components/` and none under `app/` on 2026-11-17, 162 occurrences of bare `text-<hue>-50` to `-400`; the follow-up said 33) are closed by Task 14 (137 occurrences in 30 files to ink by class map and hand edits, ruling 17) except 5 canvas-island files (`chaos/{bifurcation-diagram,logistic-map,lorenz-3d}-renderer.tsx`, `fourier/{frequency-spectrum,time-domain}-renderer.tsx`, 25 occurrences on fills dark in both themes) that stay on the ratchet until S3. S1 final-review items carried to S2 (rulings 47, 51, 52): WL-7, the solved-state contrast of the solver step badges (Task 14 Step 4a; Task 16's solved-state axe cases), and WL-8, the /de/solver overflow at 360 px (Task 3 Step 6a; Task 16's overflow cases for all 8 locales). Spec principles: P11 (Task 14, and Task 11's field colour), P12 (Task 15: the seal and the receipt line glyphs keep glyph plus word, colours from verdict tokens, ruling 19), P13 (Tasks 4 and 10), P14 (Task 13). Out of S2 and untouched here, as spec 6.2 says: page-by-page raw colour removal beyond the ratchet (except the dark-only text of ruling 17), the Line, the bento and nav (S6; Task 9 only strips the bento's decoration and Task 10 only swaps the nav's glass for `overlay`, a hairline and `page-gutter`), the plot engine's theme reading and presets (S3, design-system-ux-28), MathML rendering (S3).

### Step scan

Every step names exact paths, carries complete code where it creates or replaces code, and ends with a command and an `Expected:` line; browser runs give the harness's own printed lines (`web build exit 0`, `home page rendered error boundaries (expect 0): 0`, `chromium exit 0`, the `chromium expected … unexpected 0` summary), and every task's verify step runs the harness (Tasks 1-15 start their spec list with `e2e/smoke.spec.ts`; Task 16 runs its own suite and Task 17 the full signed-out suite). Placeholders are only the execution-time values a commit body records (`<N> files, <M> raw colours`, `<reviewer>`, hand-edit lists) and the attribution trailer. Commands are the root forms of Global Constraints (one root `vitest.config.ts`, `--project @nextcalc/web`); the split typecheck form that Tasks 3, 4, 5 and 6 still write is equivalent. Censuses were re-run on 2026-11-17 with each task's own grep and are written with their file lists (Tasks 2, 3, 6, 7, 8, 10, 11, 13, 14). Codemod steps name their script, a dry run and an expected changed-file count (Task 2: 12, scratch; Task 7: 29; Task 8: 72; Task 10: 26 after Task 9, then the blur codemod 61 `changed`, 8 `keep`, 95 `hand` (62 and 96 on the scratch run, before Task 4 took `display.tsx:108` out, ruling 56); Task 14: 26 `changed` and 42 `hand`), each measured by a real dry run on a scratch export of d80c34a after the earlier tasks' codemods (`scratch-run-r3.md`, `log-r3.md`). Most of the plan avoids backslashes (character classes and lookarounds in regexes, `[[:space:]]` in shell commands, character codes for whitespace in the committed codemods), but 22 lines of Tasks 1-17 carry literal ones that are meant (Tasks 2, 3, 5, 6, 8, 13 and 16; the Global Constraints bullet "Backslashes: transcribe byte for byte" lists them and says to write code with the Write or Edit tool, never a heredoc). The plan's code is not pre-wrapped to Biome's 100-column width, so every lint step runs `biome check --write` on that task's own files before the read-only check. Existing tests that read what this plan deletes or renames are edited by the task that breaks them: `app/globals.test.ts` (Tasks 2 and 4), `lib/theme.test.ts` with `lib/theme-constants.ts`, `app/page-contrast.test.ts`, `components/plots/AnnotationToolbar.test.tsx`, `components/calculator/keyboard.test.tsx`, `components/plots/PlotExportToolbar.test.tsx`, S1's `components/witness/verdict-seal-contrast.test.ts` and the four `heading-gradient` tests (Task 2), `app/layout.test.ts` (its font mock moves to `test/setup.ts`, Task 3), `components/ui/dialog.test.tsx` (Task 6), the three forum tests that mock `forum-background` and `units/page.test.tsx`'s `UnitsBackground` mock (Task 10), `components/algorithms/ZKPDemo.test.tsx` (Task 13), S1's 'tones %s' rows of `verdict-seal.test.tsx` and strike case of `receipt.test.tsx` (Task 15). Cross-part items are closed: Task 10's Files lists `app/[locale]/worksheet/page.tsx` (frame r2 line, applied in r3) and Task 8's Files names its Step 4 (a) and (b) hand-edit files (final fix pass). Shell arrays never cross a step: Tasks 7, 8 and 10 read `CHANGED`, `HAND` and `BACKDROPS` back from their logs in each block that uses them.

Task order, walked: every file state and helper a task assumes is produced by an earlier task. `colour-math.ts` (`WEB_ROOT`, the contrast functions) comes from Task 1 before its first importers (Tasks 2, 3, 6, 9, 10, 13, 14); `tailwind-build.ts` from Task 2 before Tasks 3 and 4; the `test/setup.ts` font mock from Task 3 in the same commit that adds the `@/styles/fonts` imports; `pop`, `overlay` and `page-gutter` from Task 4 before Task 6 (`pop`), Task 9 (`page-gutter`) and Task 10 (`overlay`, `page-gutter`); `scan.ts` from Task 6 before Task 7's `no-gradients.test.ts` and every later scan test (Task 3's `font-families.test.ts` imports only `WEB_ROOT`, so it does not need it); `class-tokens.mjs` from Task 7 before the codemods of Tasks 8, 10 and 14. The censuses are taken where their tasks run: Task 2 rewrites the 18 `heading-gradient` uses before Task 7's codemod, whose 29-file count Task 2 cannot move (no literal carries both); Tasks 5-6 clear five shadow files before Task 8 counts 58; Task 8 deletes the home bento's glow ring and Task 9 empties the home page of loops, glass, noise and its two backdrops before Task 10's codemod counts 26; Task 3's line shifts in 14 files are noted by Tasks 8, 10, 13 and 14, which locate by content. Task 14's codemod counts (26 `changed`, 42 `hand`, 137 entries in 30 files) were measured on d80c34a without Tasks 2-13; on the tree those tasks leave, the same literals keep their dark-only token (Tasks 2, 6, 8, 10 and 11 edit other tokens or other lines of the shared files: `keyboard.tsx`, `command-palette.tsx`, `theme-toggle.tsx`, `PlotExportToolbar.tsx`, `PlotContainer.tsx`, `share-dialog.tsx`, `post-form.tsx`, `variable-sliders.tsx`, `FunctionInput.tsx`, `RelationInput.tsx`), so the counts hold, and its hand table locates rows by content. Task 14's ratchet bound (at most 98 files, 2,286 raw colours with S1's two witness files, 12 colours, and Step 4a's clearing of `solver-panel.tsx`, 49) is an upper bound that the earlier sweeps only lower. Task 15 runs after Task 14 (the ratchet); S1 landed before Task 1 (Global Constraints). No ordering defect found.

### Type consistency

Walked across the slices on 2026-11-17 after the second round (every `import … from './colour-math' | './scan' | './tailwind-build' | './raw-colour' | './class-tokens.mjs' | '@/test/design/…' | '@/styles/fonts'` against the producing task's exports; 34 import statements, every name found; the pre-flight patch of 2026-11-18 adds two `@/test/design/colour-math` imports, Task 2 item 14 and Task 14 Step 4a, 36 in all):
- `test/design/colour-math.ts` (Task 1) exports `Scheme`, `SCHEMES`, `SCHEME_NAME`, `Oklch`, `Rgb`, `Paint`, `WEB_ROOT` (`path.resolve(import.meta.dirname, '../..')`, i.e. `apps/web`), `TOKENS_FILE`, `stripComments`, `splitTopLevel`, `readTheme`, `readTokensTheme`, `resolvePaint`, `resolveToken` (full `--color-*` name), `clippedLinear`, `toGamma`, `paintOver(paint, under, encode = toGamma)`, `contrastRatio`, `linearToOklab`, `deltaEOk`, `MACHADO`, `simulate`. Consumers: Task 2 (`tailwind-build.ts`, `page-contrast.test.ts`, `AnnotationToolbar.test.tsx` through `@/test/design/colour-math`), Task 3 `font-families.test.ts` (`WEB_ROOT`), Task 6 `scan.ts`, Task 9, Task 10 `UnifiedGraphRenderer.controls.test.ts` (`contrastRatio`, `paintOver`, `readTokensTheme`, `resolveToken`, `SCHEME_NAME`, `SCHEMES`, `toGamma`), Task 13 and Task 14 (with `solver-panel-contrast.test.ts`: `contrastRatio`, `Paint`, `paintOver`, `readTokensTheme`, `resolveToken`, `Rgb`, `Scheme`, `SCHEME_NAME`, `SCHEMES`, `toGamma`), and Task 2 item 14's `verdict-seal-contrast.test.ts` (`contrastRatio`, `Oklch`, `paintOver`, `readTokensTheme`, `resolveToken`, `Scheme`, `SCHEME_NAME`, `SCHEMES`, `toGamma`): every imported name exists with the signature used. The interfaces index still shows the two-argument `paintOver`; the optional third argument keeps every call compatible.
- `test/design/tailwind-build.ts` (Task 2) exports `buildGlobalsCss(candidates: readonly string[]): Promise<string>` and `declarationsOutsideLayer(css, layer, properties): string[]`; Tasks 3 and 4 import `buildGlobalsCss` from `@/test/design/tailwind-build` (allowed: `app/` and `styles/` may import `test/`; only `components/` and `test/` are fenced from `app/`). Consistent.
- `test/design/scan.ts` (Task 6) exports `NL`, `SourceFile`, `sourceFiles(dirs, extensions, options?)`, `Literal`, `stringLiterals`, `classTokens`, `baseOf`, `lineOf`; Tasks 7, 10 (including `UnifiedGraphRenderer.controls.test.ts` through `@/test/design/scan`), 11, 13 and 14 import only these names. Consistent.
- `scripts/codemods/class-tokens.mjs` (Task 7) exports `WEB_ROOT`, `DRY_RUN`, `codeFiles(dirs, skip?)`, `baseOf`, `rewriteLiterals(source, edit)` with `edit(tokens, { source, start })` returning `null` or `{ drop, add }`. Tasks 8, 10 and 14 (`ink-text.mjs`) import all five and honour `DRY_RUN`. Consistent.
- `test/design/raw-colour.ts` (Task 14) exports `PALETTE`, `HEX`, `RGB`, `DARK_ONLY_TEXT`, `CANVAS_ISLANDS`, `VERDICT_USE`, `RATCHET_FILE` (`test/design/raw-colour-ratchet.json`), `rawColourCount`, `verdictUses`, `rawColourCounts` (the S2 fix wave replaced `STATE_DARK_TEXT` with the unified `DARK_ONLY_TEXT` and added `HSL`, `OKLCH`, `SCAN_ROOTS`, `DYNAMIC_COLOUR_CLASS`, `risenOrNew` and `ratchetUpdate`, ruling 76); consumed by Task 14's two tests, and Task 15 names the ratchet test's title and file. Consistent.
- `styles/fonts.ts` (Task 3) exports `plexSans`, `plexMono`, `sourceSerif`, `stixMath`, `plexSansJp`, `notoSansSc`, `fontVariableClasses(locale: string): string`; consumed by `app/layout.tsx`, `app/layout.test.ts`, `styles/fonts.test.ts`, the nine canvas files of Task 3 and `UnifiedGraphRenderer.test.tsx` (`plexSans`), and Plan 3. Every web test reaches them through the `test/setup.ts` mock (`{ className, variable, style: { fontFamily } }`). Consistent.
- `@utility page-gutter` (Task 4 Produces): consumed by Task 9 (the home column, pinned by `home-decoration.test.ts`) and Task 10 (the nav column, pinned by `navigation.test.tsx`). Consistent. `@utility overlay`: the nav is its only user outside the overlay primitives; the three `UnifiedGraphRenderer` controls are opaque `bg-background border border-border` (ruling 16), so no slice names them as `overlay` users.
- `heading-gradient` call sites and their four tests: owned by Task 2 alone; Task 7's no-gradients case for it is a guard that is green from the start. Consistent.
- `pop` on the palette: Task 6 puts it on the `className` that `Command.Dialog` hands to Radix `Dialog.Content` (`role="dialog"`), which is what Task 16 asserts. Consistent. The `!important` print rules (Task 1) are what Task 16's "print is light (Review Focus 2)" needs. Consistent.
- Task 15 consumes S1's `verdict-seal.tsx`, `receipt.tsx` and their tests as `rev/s1/p6.md` Task 16 defines them (`ReceiptProps`, `LineGlyph` classes, the `CheckOutcome` and `Receipt` types and the `'budget'` skip reason of `rev/s1/p1.md`), and produces pass `text-proved`, fail `text-refuted`, skipped `text-ink-muted`, and `STRIKE` in `text-refuted`; no S2 text says the receipt keeps a ratchet entry.
- The `React.CSSProperties` augmentation (Task 12) types `'--density'` as `'comfortable' | 'compact'`, matching the base token value and the `[data-density='compact']` fallback of Task 4.

### Review Focus

Five items, each owned by one task and pinned by a named test: 1, 2 and 4 in `e2e/visual/foundation.spec.ts` (Task 16: "the toggle beats the OS scheme (Review Focus 1)", "print is light (Review Focus 2)", "forced colours keep the item outline (Review Focus 4)"; item 2 also depends on Task 1's two `!important` print rules), 3 in Task 2's "probe (c): an opacity modifier on a light-dark() token mixes over the variable (bg-ink/50)", 5 in `e2e/density.spec.ts` (Task 12). None duplicates an acceptance test: each is an input the acceptance list does not exercise (the toggle against the OS scheme, print from dark under an inline `color-scheme`, an opacity modifier on a remapped role, forced colours, client-side navigation). Items 1, 2 and 4 run signed out, so ruling 18 does not limit them.

### Proportion

17 tasks: 10 mechanical (1, 3, 4, 5, 7, 8, 11, 13, 14, 17), 6 integration (2, 6, 9, 10, 12, 16), 1 judgment (15). Task 2 (the heading and accent retirement and the ink-fill fixes, 33 repository files with their tests, plus a scratch codemod) and Task 3 (24 files: ruling 13's 22, 14 of them font edits, and WL-8's two) are the widest commits before the sweeps. The four codemod tasks carry the bulk of the diff (29, 72, 26 + 62 and 26 files by script; Task 10 runs two scripts; Task 10 also deletes the backdrops of 22 files by hand, 21 pages and `forum-background.tsx`, and Task 14 edits four more files by hand, 30 in all) but are mechanical by design: a script, its dry run, its review, and a grep test. The heaviest review load sits in Task 16 (19 baselines a person must open, 4 more with a test database), Task 10's backdrop deletions, Task 8's inline-shadow edits and overlay review (four floating menus and tooltips, plus the plot preset chips), and Task 2's call-site rewrite.

### Known judgment calls

Tree against spec (the tree wins for existing code, the spec for new contracts; `spec-delta.md` lists the spec lines to change):
1. next is pinned at 16.5.0-canary.54 and the spec names canary.54 (spec-delta entry 1). The plan follows the tree and adds no pin.
2. Spec 5.8 says the AAA and Bulletproofs copy is already gone from the UI; on 2026-11-17 all eight locale files still claim WCAG 2.2 AAA (16 hits, `uk` and `de` English copies). Task 13 replaces the copy.
3. Spec 6.2 says "Delete: nothing", but 5.8 names `ForumBackground` on the delete list, and it renders only the aurora, noise and dot grid. Task 10 deletes the file and its four call sites.
4. The spec names `scripts/codemods/…` without a package; the scripts live in `apps/web/scripts/codemods/` and are deleted in Task 17, so they stay in the branch history for review. Task 2's accent codemod is scratch in the git-excluded run directory and never committed.
5. The spec says `colour-evidence.test.ts` "owns" the ratchet file and also lists `raw-colour-ratchet.test.ts`; the counting lives in the latter, the P11 allowlist, link chroma and the dark-only rule in the former, all through `raw-colour.ts`. The palette regex gains boundaries the spec's pattern lacks.
6. Fonts live in `styles/fonts.ts` (the next/font definitions-file pattern), not in `app/layout.tsx`, because a layout may not export `stixMath` for S3; their tests split into `styles/fonts.test.ts` and an appended `describe` in `app/layout.test.ts`, because a test under `test/` may not import `@/app` (D9).
7. The fix wave's `--color-heading-*`, `--color-accent-*`, `@utility heading-gradient` and the accent utilities are committed and used (18 `heading-gradient` uses in 9 files; accent utilities in 7 source files). Spec 5.2, P11 and acceptance 3 decide: Task 2 deletes the tokens, the utility, their `globals.test.ts` cases and rewrites every call site; there is no controller stop (pre-flight round 2, defect 4, corrected against the tree).
8. Two print rules of `tokens.css` carry `!important` (spec 5.2 has none): `color-scheme: light`, because `app/layout.tsx`, `themeInitScript()` and the toggle put an inline `color-scheme` on `<html>`, which outranks a normal rule; and `nav, [data-print='hide'] { display: none }`, because the rule sits in `@layer base` and a `flex` utility on a `<nav>` would win over it (spec-delta entries 4 and 4a).
9. Design tests live in `apps/web/test/design/` (spec 6.2's own folder, ruling 10), not the draft's `__tests__/design/`; tests of one module sit beside it.
10. Contrast numbers differ by arithmetic in the second decimal (Global Constraints, Contrast arithmetic); the spec's numbers are asserted in the spec's arithmetic and every floor in both. Token-pair tests live in `test/design/contrast.test.ts`, as the spec names, rather than in `app/page-contrast.test.ts` (wave C's follow-up suggested that file); Task 2 rebases `page-contrast.test.ts` onto `tokens.css` paper and keeps it for page surfaces.
11. Ruling 13: Inter stops loading in Task 3, so every canvas `font` string and every literal SVG or inline family (49 lines in 14 files) reads its family from the next/font objects or the `font-mono` class; `app/global-error.tsx` keeps a system stack because it renders without the root layout (spec-delta 4b).
12. Ruling 15: Task 10 deletes every fixed decorative backdrop (27 layers in 22 files besides the home page's two), not only the spec's list; dialog scrims (positive z-index) stay (spec-delta 7a).
13. Ruling 16: the three controls over the `UnifiedGraphRenderer` canvas take an opaque `bg-background` with a hairline instead of `overlay`, as the Plot2D toolbar already has (spec-delta 6a).
14. Ruling 17: Task 14 converts dark-only palette text to ink (spec 6.2 had put all raw-colour removal beyond the ratchet out of S2; spec-delta 18a and 24a). The 5 canvas-island files keep their light text because it sits on fills dark in both themes; converting it would put ink on a dark fill in light theme.
15. Ruling 19: Task 15 also moves the receipt's line glyphs to verdict tokens; the spec names no glyph hue for pass, and the plan uses the proved hue (S1 drew it green) (spec-delta 15a).
16a. Ruling 20: blur glass goes in Task 10 by a second codemod (`remove-content-blur.mjs`), not by widening `remove-decor-classes.mjs`, so each has its own dry run and count. Beyond the ruling's two fill rewrites it also makes a translucent paper gradient (every stop `background/NN` or `card/NN`, the old `GLASS` spelling) opaque `bg-card`: paper over paper composites to paper, so the look is unchanged and 44 strings leave the hand table. The sticky page bars of `plot/page.tsx` and `templates/page.tsx` count as overlays (content scrolls under them, like the nav); the `formulas/page.tsx` sticky side panel does not. `share-button.tsx`'s popover panel loses its blur although it floats: its fill is opaque `bg-popover`, so the blur painted nothing (spec-delta 7b).
16. Spec 5.8's range-proof label: Task 13 labels the "Range Proof" tab of `components/algorithms/ZKPDemo.tsx` "simulation, not zero-knowledge" through the new key `algorithms.zkpDemo.rangeSimulationNote` (spec-delta 9).

Left to the controller:
17. Closed by ruling 14: acceptance 3's arbitrary `shadow-[…]` class glows and elevations (138 tokens in 29 files at d80c34a) go in Task 8 with the sized ones and its test pins them (Spec coverage, row 3).
18. Ruling 18: acceptance 9 on `/settings` and the `/settings` screenshots need a signed-in run, which needs a seeded test database; this host's gate has none, and the nightly sets no database either. Task 16 keeps the `/settings` cases tagged `@auth` (run by `chromium-auth`), records whether the baselines were produced and does not block; Task 17 Step 9 lists it.
19. S1 lands before this plan runs (Global Constraints, "S1 lands first"), so Task 15 is not conditional; its Step 1 stops if `verdict-seal.tsx` or `receipt.tsx` is missing.
20. Ruling 18: screenshot baselines are made on this Windows host (`-chromium-win32` suffix). Task 16's `shot()` skips a screenshot under `CI` when its platform baseline is absent, so the nightly Linux job stays green without Linux baselines; generating them (for example in the WSL Ubuntu distro) is the follow-up Task 17 Step 9 lists. This plan edits no CI file.
21. `/forum` and `/plot` may need masks for live data; Task 16 allows exactly-targeted masks and names them in the commit.
22. Density: no S2 component carries `.density-row`, so `density.spec.ts` measures an injected probe. The harness runs Chromium only, which supports style queries; the `[data-density='compact']` fallback is pinned by `app/globals-css.test.ts`, and Firefox and WebKit are not run by this gate.
23. Task 4's test requires both the `@container style(--density: compact)` rule and the attribute fallback in the compiled CSS. If the production build drops or rejects the style query, the executor stops and reports; shipping the attribute rule alone is a controller ruling, not a weakened test.
24. Topic tokens (`--color-topic-*`) stay in `globals.css`, handled as spec 5.2 says (Task 2).
25. The `pop` exit uses the finite `pop-out` keyframes, because Radix Presence waits for animations, not transitions.
26. The ratchet records post-sweep counts (Task 14 runs after Tasks 7-11); before the sweeps the tree held 2,514 raw colours in 102 files on 2026-11-17, below the spec's pre-S2 figure of 2,648, and after Task 14's conversion alone the same tree measures 2,323 in 97 files; at HEAD 6913ee9 (S1 landed, 2026-11-18) 2,526 in 104 before and 2,335 in 99 after it, 2,286 in 98 with Step 4a.
27. The complex page's inline colours were made `light-dark()` pairs by wave C (23 pairs); its remaining 42 raw `oklch()` lines are decoration. Of the 42, Task 7 deletes 4 (gradient-text styles), Task 8 deletes 8 (inline `boxShadow` glows), Task 10 deletes 3 (backdrop orbs); 27 stay as page decoration for S3+ and Task 14's ratchet counts them.
28. Rulings 47 and 51-53 (pre-flight after S1, 2026-11-18): WL-7 lands in Task 14 (Step 4a: the solver step badges, operation line and copy tick on ink, with a computed contrast test); WL-8 in Tasks 3 and 16 (Task 3 Step 6a: the /solver H1 shrinks and wraps; Task 16: the 360 px no-overflow case in all 8 locales); Task 16 gains the solved-state axe cases for /solver in both schemes (option A, ruling 51); Task 15 puts the strike on the refuted rejected output (`STRIKE`, S1 ruling 45 b) in the refuted token with the line glyphs. Where the two pre-flight seats gave text for the same lines, seat pf-s1's was applied (ruling 53).

Follow-ups (noticed, not in this plan; Task 17 Step 9 reports the ruling-bound ones): `animate-spin` spinners remain (not on P13's list); the Button's `hover:-translate-y-0.5` lift and its kept `relative overflow-hidden group` base; applying the typography scale page by page (S3); `packages/plot-engine/src/renderers/canvas-2d.ts:345` (`10px system-ui, sans-serif`) and `webgl-3d.ts:182, 201` (`bold …px sans-serif`) hard-code canvas families and cannot import `next/font` (ruling 24: S3 gives plot-engine a font option; Task 17 Step 9 item 5); canvases paint once before Plex loads and keep the fallback until their next redraw, so S3's font warm-up (spec 5.3) should request a redraw when `document.fonts` is ready; `common.live` becomes unused after Task 9 and no test catches unused keys; the 5 canvas-island files with dark-only text (S3, with the plot surfaces); the complex page's 27 decoration lines and the home bento (S3+, S6); `-linux` baselines and the signed-in evidence (ruling 18); series-token confinement to plot surfaces (P11's second clause) has no test in S2 because the spec assigns none; the calculator keyboard's entrance stagger (`components/calculator/keyboard.tsx`, opacity 0 with a 0.3 s delay per key) is motion without a change of truth (P13) and stays until S3 applies the page-by-page pass (ruling 54). Carried from the task reviews (Waves B-D, each recorded, none fixed in S2): the `units.*` keys of `messages/uk.json` and `messages/de.json` hold 21 English values beside the two Task 13 translated, and the /ru solver panel copy is mostly English (P14, the i18n sweep of a later slice); `app/[locale]/game-theory/page.tsx` kept arbitrary `text-[oklch(...)]` player-hue literals that the raw-colour ratchet did not count (14 arbitrary `oklch()` class literals under `app` and `components` at 97e0531): the S2 final fix wave widened the ratchet to `oklch(` and `hsl(` literals and `lib/` (ruling 76) and moved the light-scheme text off them (DS-4); the density mechanism (`data-density`, the `--density` tokens, `.density-row`) ships in S2 and no product row reads the class yet: S3 applies `.density-row` to the matrix, stats and worksheet rows when it rebuilds them (ruling 82), and `e2e/density.spec.ts` measures a probe element until then; the gradient and hue fills the Task 16 baselines show (the forum New Post button, topic chips and guidelines panel, the keypad coloured keys, the plot canvas drawn black in the light scheme) wait for the S3 page sweep (ruling 67); the scroll-dependent nav state (ruling 64) is S6; the S2 final fix wave hides the floating shortcuts button below `lg`, where it covered keypad keys (ruling 78; the `?` key still opens the dialog), and its first-visit tip below `xl`, where at 1024 px it covered the `e` key (ruling 85: the tip shows from xl up, the button from lg up), and S3's home rebuild decides where a touch launcher goes; /plot's plot-type tab strip scrolls inside itself on phones (ruling 77) until S3 rebuilds the plot surface; the signed-in surfaces with no browser evidence on this host (the `/settings` baselines and axe cases, the forum and worksheet-sharing controls, the six surfaces Task 14 review lists) wait on the owner test-database decision (ruling 18); `e2e/a11y-settle.ts` waits 2 s of unchanged inline styles, sized to the longest entrance start delay on a scanned route (1.6 s on /algorithms), so index-based staggers on unscanned views (QuantumSimulator, practice mode) can exceed it with long lists: recheck the window when a later slice scans such a view. Task 16's gate lane left these UNSETTLED (its report): the /solver example card's `--color-rule` border (T2-r1); canvas-page labels in Plex Mono after `document.fonts.ready` on /chaos or /fourier (T3-3); the `overlay` utility's fill at runtime (T4-2); a dev-mode pass with no hydration warnings (T5-2); the tooltip's `pop` entry and exit, and the dropdown and select unmount under reduced motion (T6-1); no undimmed edge band on the backdrops during the 180 ms scale (T6-2); menu and select item outlines under forced colours (T6-3); the hero headings of /complex, /units, /symbolic, /stats, /profile and /problems in solid serif ink with their axe contrast, and the display, history and share-result states (T7); the elevation of the shortcuts onboarding tip, the bifurcation Presets dropdown and the PWA install prompt (T8-1); the toggle-group selected segment's ink border on /fourier and /pde (T8-2); the PresetChip active and hover borders on /plot (T8-3); the bento tiles and footer below the viewport-only home screenshot (T9-2); the /solver/ode switch thumbs without a shadow (T8-r1). The S2 final fix wave (ruling 84) settled the other open browser checks as `foundation.spec.ts` cases (the Range Proof simulation line, the /ru and /de units badge row at 375 px, the /plot active mode tab, the proved and refuted /solver seal, receipt glyphs, struck output and refuted axe, /practice and the signed-out /forum/new landing under reduced motion, the nav and sign-in logo hover, the 2^300 result at 390 px) and recorded the rest: the pending seal renders on no route (the solver verifies synchronously and passes only a final verdict); the checked and unverified seal colours have no committed case (the fix wave's brief asked for a proved and a refuted solve; no /solver input reaching those verdicts was tried), and a forum post detail and /problems show the error boundary with the database unreachable (owner test-database decision, ruling 18); `messages/de.json` `units.badge.*` is English too (P14). The close-out lane (rulings 85-87): ruling 85 hides the shortcut tip below xl (the tip shows from xl up; the button from lg up); ruling 86 passes the six negated `{...(!<reduced> ? { <motion prop>: ... } : {})}` spreads (graphs-full `exit` three times and `whileHover`, the shortcuts button's `whileHover` and `whileTap`) as plain props, the app-wide `MotionConfig reducedMotion="user"` making their transform and height changes instant (only opacity still animates), and `motion.test.ts` forbids the negated spelling; ruling 87 assigns the fix wave's leftovers:
- S3 (the page rebuild and fill sweep, rulings 21 and 67): Card call sites that carry a fill or an accent stripe and are not boxed (`bg-card`, `bg-muted/30`, gradient fills; `border-l-4 border-l-<hue>` on practice-mode and six number-theory Cards): ruling 75 covers re-boxing (border, radius, shadow) only; `units/page.tsx`'s `hover:border-indigo-400/70` that its inline `borderColor` defeats; the two info boxes left with no hover feedback (plot 3D-surface "Features", units features: both non-interactive); PageRank's radial-gradient node fills and specular ellipse; the error boundary's gradient "Try again" button; the unit-converter arrow's missing `aria-hidden`; spec line 1620's census (historical, predates ruling 76).
- The i18n sweep (P14): `messages/de.json` `units.badge.*` in English; the ZKP protocol tab labels hard-coded in English.
- The owner's test-database decision (ruling 18): the forum post detail under reduced motion and the `/problems` error boundary (recorded with screenshots under `fixwave/browser/shots/`).
- S4 (the solver's verdict surfaces): the checked and unverified seal colours have no browser case; the pending seal ring renders on no route.
