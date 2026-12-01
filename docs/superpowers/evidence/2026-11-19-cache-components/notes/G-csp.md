# G: CSP nonce and the prerendered shell (sonnet-scout, read 2026-11-19; condensed by the controller from the scout's return)

Installed: next 16.5.0-canary.56. `D:` = apps/web/node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md, `S:` = apps/web/node_modules/next/dist/server/.

## 1. What the installed CSP guide says
- D:38 "you must use dynamic rendering to add nonces". D:181 "To use a nonce, your page must be dynamically rendered ... Static pages are generated at build time, when no request or response headers exist, so no nonce can be injected." D:391 "When you use nonces in your CSP, all pages must be dynamically rendered." D:395-397 "Static optimization and Incremental Static Regeneration (ISR) are disabled ... Partial Prerendering (PPR) is incompatible with nonce-based CSP since static shell scripts won't have access to the nonce".
- The guide never names `cacheComponents` (grep: no match).
- "Without Nonces" (D:417-452): `script-src 'self' 'unsafe-inline'`, `style-src 'self' 'unsafe-inline'`, set in `next.config` `headers()`.
- SRI (D:458-540): "experimental support for hash-based CSP using Subresource Integrity ... allows you to maintain static generation while still having a strict CSP"; recommended `script-src 'self'`; D:538 "Build-time only: Cannot handle dynamically generated scripts". Works under webpack: `S:../build/webpack-config.js:1823` adds `SubresourceIntegrityPlugin` (inferred from code, not run).
- SRI covers external script files only: `S:app-render/required-scripts.js:32-43` sets `integrity` on bootstrap and preinit scripts; the inline flight scripts get none (`S:app-render/use-flight-response.js:193` emits `<script nonce=...>` or a bare `<script>`).

## 2. Upstream, vercel/next.js (gh, 2026-11-19)
- Issue 95354 (open): with `script-src 'self'` plus SRI "inline flight scripts carry none ... the page never hydrates".
- PR 98332 (open): proposes `experimental.inlineScriptHashes`; that option is absent from the installed config schema (grep count 0).
- PR 101953 (merged 2026-11-17, in canary.54) "Preserve CSP nonces on static fallback bootstrap scripts": covers the static fallback shell of a dynamic route with unknown params only; the nonce comes from the request header (`S:route-modules/app-page/parse-request-headers.js:44`, `S:app-render/get-script-nonce-from-header.js:24-45`); at build prerender there is no request, so the nonce is undefined. `S:app-render/app-render.js:5180-5185`: the shell is "prerendered without a request and so can't carry a CSP nonce".
- PR 101381 (open, docs only) "docs: clarify CSP nonces with Cache Components": "Request-time framework scripts can receive the nonce, while scripts already in a prerendered shell are not rewritten."; "`connection()` does not remove the shell with Cache Components enabled"; "For the policy shown in the CSP guide, recommend disabling Cache Components and opting the affected pages into dynamic rendering."
- Issue 89754 (open): with `cacheComponents: true`, reading `headers()` for the nonce in the root layout fails the build (the pattern of apps/web/app/layout.tsx:141).
- Issue 99800 (closed 2026-10-29): Turbopack shared runtime inlined a bootstrap into the shell without a nonce; fixed. Not relevant to a webpack build.

## 3. This app's policy (apps/web/proxy.ts:37-75)
`scriptSrc`: 'self', the per-request nonce, 'unsafe-eval' in dev only; no 'strict-dynamic'. `styleSrc`: 'self', 'unsafe-inline'. nosecone 1.16.0 offers no hash mode (directives are overridable by hand; it computes no hashes).

## 4. Options
| Option | Next documents | In this app | Unknown |
|---|---|---|---|
| A. Keep the nonce; every document rendered per request | D:391-397; PR 101381 | routes are declared blocking; no prerendered shell | whether every script of a blocking route carries the nonce under the flag (the spike's browser run answers it) |
| B. Static shell with `script-src 'self'` and SRI | D:458-538 | inline flight scripts are blocked (issue 95354); needs `inlineScriptHashes` (PR 98332, not shipped) | whether PR 98332 lands |
| C. `'unsafe-inline'` for scripts | D:417-452 | gives up the strict policy | none |
| D. Nonce on request-time scripts, shell without inline scripts | not documented; PR 101381 says it does not establish compatibility | the two theme scripts are part of the shell | which inline scripts a webpack shell contains |
