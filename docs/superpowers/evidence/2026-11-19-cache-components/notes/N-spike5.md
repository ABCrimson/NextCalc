# N-spike5: locale switch as document navigation (spike, nothing committed)

## Step 0
- git status --short at start: empty (head 17391b3); netstat shows nothing on :3005

## Step 1
- git apply spike4.patch: exit 0; the patch deleted apps/web/app/layout.test.ts and apps/web/app/layout.tsx (nothing to move aside; spike5-aside not created)

## Step 2 (edit under test)
- apps/web/i18n/navigation.ts already exports getPathname (line 4: export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing)); no edit there.
- Installed next-intl 4.15.3 (apps/web/node_modules/next-intl/package.json). Type: apps/web/node_modules/next-intl/dist/types/navigation/react-client/createNavigation.d.ts:400-421, getPathname: (args: { href: <string | {pathname, query?}> ; locale: Locale; forcePrefix?: boolean }) => string. routing (apps/web/i18n/routing.ts) sets no localePrefix, so the default 'always' prefixes every locale incl. en.
- Final code, apps/web/components/layout/navigation.tsx:
    line 15: import { getPathname, Link, usePathname } from '@/i18n/navigation';
    function LanguageSwitcher() {
      const locale = useLocale() as Locale;
      const pathname = usePathname();
      const locales = Object.keys(LOCALE_NAMES) as Locale[];
      const handleLocaleChange = (newLocale: Locale) => {
        window.location.assign(getPathname({ href: pathname, locale: newLocale }));
      };
  (useRouter import and const router removed; no other use of router in the file.)
- Typecheck before build: pnpm.exe --filter @nextcalc/web exec tsc --noEmit -> exit 1, 2 errors, both in STALE .next/types from the last build that still had app/layout.tsx (log cc/spike5-tsc.log):
    .next/types/validator.ts(1227,39): error TS2307: Cannot find module '../../app/layout.js' or its corresponding type declarations.
    .next/types/validator.ts(1235,69): error TS2344: Type '__InvalidParamMatchingKeys' does not satisfy the constraint 'never'.
  No error in source files. Re-run after the build regenerates .next/types (below).
- Unit test that mocks the router: apps/web/components/layout/navigation.test.tsx:16-18 mocks '@/i18n/navigation' with usePathname/useRouter/Link, no getPathname (not run; would only fail if a test picks a locale). Not my concern per brief.
- Typecheck after the build regenerated .next/types: pnpm.exe --filter @nextcalc/web exec tsc --noEmit -> exit 0, 0 errors (cc/spike5-tsc2.log).

## Step 3 (plain build, e2e-run.sh export lines + line 19)
- pnpm.exe exec turbo run build --filter=@nextcalc/web... -> exit 0; "Tasks: 2 successful, 2 total", 1m20.03s (cc/spike5-build.log).
- Route table rows per marker (rows incl. "[+6 more paths]" rows, counted by grep "(├|└|┌) <marker> "): ○ 4, ● 1, ƒ 178, ◐ 20. Identical to spike4-build.log (○ 4, ● 1, ƒ 178, ◐ 20).
  ○: /_not-found, /manifest.webmanifest, /robots.txt, /sitemap.xml. ●: /[locale]/opengraph-image/[__metadata_id__]. ◐: [locale]/[...rest], forum/[id], forum/user/[id], problems/[id], share/[code] (4 rows each).
- Warnings in log: 10 lines matching /warn/i (one serwist turbopack WARNING from typecheck task, the rest Upstash-not-configured JSON warnings expected under the e2e env).

## Step 4 (browser spec apps/web/e2e/zz-spike5.spec.ts, untracked)
- Run: E2E_SKIP_BUILD=1 bash .claude/run/2026-11-16/bin/e2e-run.sh cc-spike5 e2e/zz-spike5.spec.ts
  -> "home page rendered error boundaries (expect 0): 0", "chromium exit 0", "chromium expected 2 unexpected 0 flaky 0 skipped 0 duration 13s". Port 3005 not listening after (netstat grep exit 1).
- server.log (e2e/cc-spike5/server.log): lines matching "Next.js encountered" = 0, "unstable value" = 0.
- Snapshot fields: html count, #main-content count, main count, mains with own computed display none, mains in a hidden subtree, data-theme, head <script> total, inline head scripts containing "data-theme" (= the two theme scripts), of which init (reads document.cookie) / colour sync; [data-density] count / visible (checkVisibility); duplicate ids. Raw lines (verbatim):
    SPIKE5 A-back {"url":"/en/solver","lang":"en","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"light","headScriptCount":10,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":0,"duplicateIds":[["examples-heading",2]],"windowMarker":"soft-1","violations":[]}
    SPIKE5 A-errors {"pageErrors":[],"consoleErrors":["Refused to execute script from 'http://localhost:3005/en/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/en/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled."]}
    SPIKE5 A-matrix-load {"url":"/en/matrix","lang":"en","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"light","headScriptCount":10,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":1,"duplicateIds":[],"violations":[]}
    SPIKE5 A-plot {"url":"/en/plot","lang":"en","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"light","headScriptCount":10,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":0,"duplicateIds":[["examples-heading",2]],"windowMarker":"soft-1","violations":[]}
    SPIKE5 A-solver {"url":"/en/solver","lang":"en","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"light","headScriptCount":10,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":0,"duplicateIds":[["examples-heading",2]],"windowMarker":"soft-1","violations":[]}
    SPIKE5 B-after-de {"url":"/de/matrix","lang":"de","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"light","headScriptCount":18,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":1,"duplicateIds":[],"violations":[]}
    SPIKE5 B-after-en {"url":"/en/matrix","lang":"en","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"light","headScriptCount":36,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":1,"duplicateIds":[],"violations":[]}
    SPIKE5 B-before {"url":"/en/matrix","lang":"en","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"light","headScriptCount":10,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":1,"duplicateIds":[],"violations":[]}
    SPIKE5 B-errors-after-de {"pageErrors":[],"consoleErrors":["Refused to execute script from 'http://localhost:3005/en/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/en/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled."]}
    SPIKE5 B-errors-final {"pageErrors":[],"consoleErrors":["Refused to execute script from 'http://localhost:3005/en/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/en/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled."]}
    SPIKE5 Bdark-after-de {"url":"/de/matrix","lang":"de","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"dark","headScriptCount":10,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":1,"duplicateIds":[],"violations":[]}
    SPIKE5 Bdark-after-en {"url":"/en/matrix","lang":"en","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"dark","headScriptCount":36,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":1,"duplicateIds":[],"violations":[]}
    SPIKE5 Bdark-before {"url":"/en/matrix","lang":"en","htmlCount":1,"mainContentCount":1,"mainCount":1,"mainDisplayNone":0,"mainHiddenSubtree":0,"dataTheme":"dark","headScriptCount":24,"headInlineThemeScripts":2,"headThemeInit":1,"headThemeColorSync":1,"densityCount":1,"densityVisible":1,"duplicateIds":[],"violations":[]}
    SPIKE5 Bdark-errors-after-de {"pageErrors":[],"consoleErrors":["Refused to execute script from 'http://localhost:3005/en/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/en/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled."]}
    SPIKE5 Bdark-errors-final {"pageErrors":[],"consoleErrors":["Refused to execute script from 'http://localhost:3005/en/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/en/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled.","Refused to execute script from 'http://localhost:3005/_vercel/speed-insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled."]}

### Test A (ordinary navigation alone, fresh context, OS light, no theme cookie)
| point | html | #main-content | main | main display:none | data-theme | head scripts | inline theme scripts (init/sync) | [data-density] / visible | duplicate ids | marker |
|---|---|---|---|---|---|---|---|---|---|---|
| /en/matrix load | 1 | 1 | 1 | 0 | light | 10 | 2 (1/1) | 1 / 1 | none | - |
| soft -> /en/solver | 1 | 1 | 1 | 0 | light | 10 | 2 (1/1) | 1 / 0 | examples-heading x2 | soft-1 (soft nav proven) |
| soft -> /en/plot | 1 | 1 | 1 | 0 | light | 10 | 2 (1/1) | 1 / 0 | examples-heading x2 | soft-1 |
| goBack -> /en/solver | 1 | 1 | 1 | 0 | light | 10 | 2 (1/1) | 1 / 0 | examples-heading x2 | soft-1 |
- CSP violations 0 at every point; pageerrors 0; console errors 2 (verbatim): "Refused to execute script from 'http://localhost:3005/en/_vercel/insights/script.js' because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled." and the same for /en/_vercel/speed-insights/script.js.
- Reading (inference from the counts + source grep): an ordinary soft navigation keeps html, #main-content, main and data-theme intact and does NOT duplicate the theme scripts. But the left page stays in the DOM, hidden: data-density="compact" exists only on app/[locale]/matrix/page.tsx:36 (also stats, worksheet), yet after leaving /en/matrix one [data-density] element remains, not visible; id examples-heading is rendered by matrix/page.tsx:109 and solver/solver-content.tsx:234 (not by plot), and on /en/solver and /en/plot it occurs twice, i.e. matrix's (and on /en/plot, matrix's plus solver's... count 2 = matrix + solver, plot has none) hidden subtrees stay mounted. So previous routes are kept hidden (consistent with cacheComponents keeping routes in a hidden Activity), giving duplicate ids across pages and a hidden [data-density] (e2e/density.spec.ts:40 and :83 expect toHaveCount(0) of [data-density]; would be at risk after a soft nav from a compact page). Not proven which mechanism; the main element itself is not duplicated (main count 1, it lives in the layout).

### Test B (locale switch as document navigation, fresh context, no cookie)
| point | marker | lang | html | #main-content | main display:none | data-theme | head scripts | inline theme scripts (init/sync) | CSP violations |
|---|---|---|---|---|---|---|---|---|---|
| /en/matrix before | - | en | 1 | 1 | 0 | light | 10 | 2 (1/1) | 0 |
| after Deutsch -> /de/matrix | absent (full load) | de | 1 | 1 | 0 | light | 18 | 2 (1/1) | 0 |
| after English -> /en/matrix | absent (full load) | en | 1 | 1 | 0 | light | 36 | 2 (1/1) | 0 |
- pageerrors 0 throughout. Console errors after de: 4 (verbatim): Refused to execute script from 'http://localhost:3005/en/_vercel/speed-insights/script.js' ..., '.../en/_vercel/insights/script.js' ..., '.../_vercel/insights/script.js' ..., '.../_vercel/speed-insights/script.js' ... (each: "because its MIME type ('text/html') is not executable, and strict MIME type checking is enabled."); final cumulative 6 (two more /_vercel/insights and /_vercel/speed-insights after the switch back). These are the Vercel Analytics/Speed Insights scripts 404ing on a non-Vercel host, not related to the switch.
- data-theme before light, after de light, after en light.
### Test B, theme cookie theme=dark (cookie name THEME_COOKIE='theme', lib/theme-constants.ts:23; values light|dark), new context
| point | marker | lang | html | #main-content | main display:none | data-theme | head scripts | inline theme scripts | CSP |
|---|---|---|---|---|---|---|---|---|---|
| /en/matrix before | - | en | 1 | 1 | 0 | dark | 24 | 2 (1/1) | 0 |
| after Deutsch | absent | de | 1 | 1 | 0 | dark | 10 | 2 (1/1) | 0 |
| after English | absent | en | 1 | 1 | 0 | dark | 36 | 2 (1/1) | 0 |
- pageerrors 0; console errors: same 4 then 6 _vercel MIME lines.
- head <script> total varies by timing (10/18/24/36) while the inline theme-script count stays exactly 2: the extra head scripts are not the theme scripts (likely chunk/prefetch scripts Next appends; not broken down by src in this run).
- Verdict: as a document navigation the locale switch leaves exactly one html, one #main-content, no hidden main, keeps data-theme (light and dark), keeps exactly one copy of each inline theme script, no CSP violation, no pageerror. The spike-4 defects (two #main-content, lost data-theme, duplicated theme scripts) do not occur.
- Clarification of the Test A reading: on /en/solver the 2 examples-heading = matrix (hidden) + solver (shown); on /en/plot the 2 = matrix + solver, both hidden (plot renders none); after goBack the 2 = matrix (hidden) + solver.

## Step 5
- git diff > cc/spike5.patch; git status --short > cc/spike5-status.txt; tree left as is (spike4 patch + navigation.tsx edit + untracked e2e/zz-spike5.spec.ts) for the next agent to restore. Port 3005: nothing in netstat.
- Port check precise: netstat shows only TIME_WAIT sockets on :3005, LISTENING count 0.
- The untracked spec is not in spike5.patch (git diff omits untracked files); a copy is at cc/spike5-new-files/apps/web/e2e/zz-spike5.spec.ts.
